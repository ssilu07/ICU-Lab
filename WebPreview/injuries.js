/**
 * Blood that flows and the per-case injuries painted on the patient.
 *
 * A blood sheet stores, per texel, WHEN blood gets there (red, 0..1) plus a noise value (green).
 * Raising the `uFlow` uniform makes the sheet creep outward along those paths, so streams run down
 * the thigh and the pool grows with an uneven, wet edge instead of a scaled sprite.
 */
import * as THREE from 'three';
import { ANCHORS, HEAD_ORIGIN, drapedPatch } from './patientBody.js';

export const MATTRESS_TOP = 0.9405;        // world Y of the table surface blood lies on
const TABLE_Y = MATTRESS_TOP - 0.94;       // same height in patient space

function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3 + 5) * 0.17;

/** arrival(u, v) -> 0..1, or > 1 where blood never gets. Half floats keep the wet edge free of 8-bit steps. */
function arrivalTexture(w, h, arrival, grain) {
  const half = THREE.DataUtils.toHalfFloat, px = new Uint16Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = (i + 0.5) / w, v = (j + 0.5) / h, o = (j * w + i) * 4;
    px[o] = half(Math.max(0, Math.min(1.3, arrival(u, v))));
    px[o + 1] = half(fbm(u * grain, v * grain));
    px[o + 3] = half(1);
  }
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Wet blood: thin edges read dark red, deep areas almost black, with a raised glossy rim. */
function flowMaterial(map) {
  const uniforms = { uBlood: { value: map }, uFlow: { value: 0 }, uDry: { value: 0 } };
  const m = new THREE.MeshPhysicalMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.2, metalness: 0,
    envMapIntensity: 0.16, specularIntensity: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBloodUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBloodUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vBloodUv; uniform sampler2D uBlood; uniform float uFlow; uniform float uDry; float bloodThick;
        float bloodHeight(vec2 uv) { return smoothstep(0.0, 0.16, uFlow - texture2D(uBlood, uv).r); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 bl = texture2D(uBlood, vBloodUv);
        float since = uFlow - bl.r;
        if (since <= 0.0) discard;
        bloodThick = clamp(smoothstep(0.0, 0.20, since) * (0.66 + 0.50 * bl.g), 0.0, 1.0);
        diffuseColor.rgb = mix(vec3(0.095, 0.0030, 0.0028), vec3(0.026, 0.0007, 0.0009), bloodThick);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.036, 0.0050, 0.0035), uDry * 0.6);
        diffuseColor.a = smoothstep(0.0, 0.030, since) * mix(0.86, 0.98, clamp(bloodThick * 1.6, 0.0, 1.0));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.40, 0.21, bloodThick) + uDry * 0.34;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 dx = dFdx(vBloodUv), dy = dFdy(vBloodUv);
          float h0 = bloodHeight(vBloodUv), hx = (bloodHeight(vBloodUv + dx) - h0) * 0.0016, hy = (bloodHeight(vBloodUv + dy) - h0) * 0.0016;
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
          vec3 r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1);
          vec3 bent = abs(det) * normal - sign(det) * (hx * r1 + hy * r2);
          float len2 = dot(bent, bent);
          if (len2 > 1e-24) normal = bent * inversesqrt(len2); }`);
  };
  return { material: m, uniforms };
}

/**
 * Sheet wrapped around the right thigh. Rays from the thigh's axis find the real skin, so streams follow
 * the outer curve and tuck underneath instead of hanging off its silhouette.
 */
function thighWrap(bodyGeo, x0, w, axis, a0, a1, nu, nv, origin) {
  const P = bodyGeo.attributes.aRest.array, I = bodyGeo.index.array, tris = [];
  for (let t = 0; t < I.length; t += 3) {
    const xs = [P[I[t] * 3], P[I[t + 1] * 3], P[I[t + 2] * 3]], zs = [P[I[t] * 3 + 2], P[I[t + 1] * 3 + 2], P[I[t + 2] * 3 + 2]];
    if (Math.max(...xs) < x0 - 0.002 || Math.min(...xs) > x0 + w + 0.002 || Math.min(...zs) < 0) continue;
    tris.push([I[t], I[t + 1], I[t + 2]].map((k) => new THREE.Vector3().fromArray(P, k * 3)));
  }
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, x = x0 + u * w, a = a0 + (a1 - a0) * v;
    ray.origin.set(x, axis[0], axis[1]);
    ray.direction.set(0, Math.cos(a), Math.sin(a));
    let r = 0;
    for (const t of tris) if (ray.intersectTriangle(t[0], t[1], t[2], false, hit)) r = Math.max(r, hit.distanceTo(ray.origin));
    r = (r || 0.07) + 0.0009;
    pos.push(x - origin[0], Math.max(TABLE_Y + 0.001, axis[0] + Math.cos(a) * r) - origin[1], axis[1] + Math.sin(a) * r - origin[2]);
    uv.push(u, v);
    if (i < nu && j < nv) { const k = j * (nu + 1) + i; idx.push(k, k + nu + 1, k + 1, k + 1, k + nu + 1, k + nu + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Streams that well out of the thigh wound, run over the outer thigh and reach the mattress. Parent: wound socket. */
export function buildThighBleed(bodyGeo) {
  const a = ANCHORS.thighWound, x0 = a[0] - 0.085, w = 0.17, axis = [0.078, a[2] - 0.006], R = 0.078;
  const a0 = -0.42, a1 = 2.55, mid = Math.atan2(a[2] - axis[1], a[1] - axis[0]);
  const streams = [[-0.026, 0.0030, 0.62, 1.3], [-0.011, 0.0046, 1.30, 4.1], [0.001, 0.0036, 1.0, 2.2], [0.013, 0.0052, 1.55, 0.4], [0.029, 0.0026, 0.50, 5.0]];
  const arrival = (u, v) => {
    const dx = x0 + u * w - a[0], s = (a0 + (a1 - a0) * v - mid) * R, n = fbm(dx * 170 + 40, s * 170 + 40);
    const blob = Math.hypot(dx / 0.040, s / 0.0125) * (0.62 + 0.76 * n);
    let t = blob < 1.35 ? 0.02 + 0.20 * blob : 2;
    if (s > 0) for (const [sx, half, speed, ph] of streams) {
      const path = sx + 0.0042 * Math.sin(s * 62 + ph) + 0.0018 * Math.sin(s * 190 + ph * 2) + (n - 0.5) * 0.002;
      const e = Math.abs(dx - path) / (half * (0.62 + 0.8 * fbm(s * 60 + ph * 9, ph)));
      if (e < 1.25) t = Math.min(t, 0.16 + (s / 0.17) * 0.62 / speed + e * e * 0.12);
    }
    return t;
  };
  const { material, uniforms } = flowMaterial(arrivalTexture(320, 384, arrival, 26));
  const mesh = new THREE.Mesh(thighWrap(bodyGeo, x0, w, axis, a0, a1, 30, 44, a), material);
  mesh.name = 'Thigh_Blood_Streams';
  mesh.renderOrder = 2;
  return { mesh, uniforms };
}

/** Pool on the mattress beside the right thigh. Parent: scene. */
export function buildBloodPool() {
  const w = 0.66, d = 0.42, cx = 0.47, cz = 0.135, src = [0.44, 0.165];
  const arrival = (u, v) => {
    const x = cx + (u - 0.5) * w, z = cz + (v - 0.5) * d, dx = x - src[0], dz = z - src[1];
    const lobes = fbm(x * 15 + 3, z * 15 + 7), fine = fbm(x * 70, z * 70);
    const t = Math.hypot(dx / 0.30, dz / 0.165) * (0.62 + 0.74 * lobes) + (fine - 0.5) * 0.035;
    return z > 0.338 ? 2 : Math.max(0.01, t);
  };
  const { material, uniforms } = flowMaterial(arrivalTexture(384, 256, arrival, 20));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), material);
  // PlaneGeometry's v runs towards -z once laid flat; the arrival map runs towards +z
  const uv = mesh.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  mesh.position.set(cx, MATTRESS_TOP + 0.0012, cz);
  material.specularIntensity = 0.13; // lying flat it would otherwise mirror the red alarm light
  mesh.name = 'Blood_Pool';
  mesh.renderOrder = 1;
  return { mesh, uniforms };
}

// ---------------------------------------------------------------------------
// SKIN INJURIES (road rash, bruises)
// ---------------------------------------------------------------------------
function canvasTexture(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** Soft irregular mask, 1 in the middle and 0 before the sheet's border. */
const patchMask = (u, v, seed) => {
  const r = Math.hypot(u - 0.5, v - 0.5) * 2 * (0.72 + 0.7 * fbm(u * 5 + seed, v * 5 + seed));
  const t = Math.max(0, Math.min(1, (0.92 - r) / 0.5));
  return t * t * (3 - 2 * t);
};
function paintPixels(ctx, S, fn) {
  const img = ctx.createImageData(S, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) img.data.set(fn((i + 0.5) / S, (j + 0.5) / S), (j * S + i) * 4);
  ctx.putImageData(img, 0, 0);
}
const roadRash = (seed) => canvasTexture(256, (ctx, S) => {
  // Raw pink base, hundreds of fine near-parallel scratches, then pinpoint bleeding
  paintPixels(ctx, S, (u, v) => [150, 58, 48, 255 * patchMask(u, v, seed) * (0.22 + 0.24 * fbm(u * 9 + seed, v * 9))]);
  let k = seed * 100;
  const rnd = () => hash(k++, seed);
  ctx.lineCap = 'round';
  for (let i = 0; i < 520; i++) {
    const u = rnd(), v = rnd(), m = patchMask(u, v, seed);
    if (rnd() > m) continue;
    const dark = rnd(), len = 5 + 26 * rnd() * rnd(), ang = 0.38 + (rnd() - 0.5) * 0.22;
    if (i % 4) {
      ctx.strokeStyle = `rgba(${96 + 50 * dark | 0},${14 + 20 * dark | 0},${12 + 14 * dark | 0},${0.25 + 0.45 * rnd()})`;
      ctx.lineWidth = 0.7 + 1.5 * rnd();
      ctx.beginPath(); ctx.moveTo(u * S, v * S); ctx.lineTo(u * S + Math.cos(ang) * len, v * S + Math.sin(ang) * len); ctx.stroke();
    } else {
      ctx.fillStyle = `rgba(74,6,8,${0.5 + 0.4 * rnd()})`;
      ctx.beginPath(); ctx.arc(u * S, v * S, 0.8 + 2 * rnd() * rnd(), 0, 7); ctx.fill();
    }
  }
});
const bruise = (seed) => canvasTexture(256, (ctx, S) => paintPixels(ctx, S, (u, v) => {
  const m = patchMask(u, v, seed), n = fbm(u * 7 + seed, v * 7), core = Math.max(0, Math.min(1, m * 1.5 - 0.35 + (n - 0.5) * 0.9));
  // yellow-green rim -> red-violet -> blue-black core
  const mix = (p, q) => p + (q - p) * core;
  return [mix(120, 62), mix(84, 30), mix(52, 62), 255 * m * (0.30 + 0.42 * core)];
}));

/**
 * The scanned body has inflamed skin baked into its vertex colours around each wound.
 * Returns setWounded(on), which swaps that patch with the colour of the healthy skin around it.
 */
function woundRedness(geo, [ax, ay, az], radius) {
  const rest = geo.attributes.aRest.array, color = geo.attributes.color, col = color.array, inside = [], ring = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < rest.length / 3; i++) {
    const d = Math.hypot(rest[i * 3] - ax, rest[i * 3 + 1] - ay, rest[i * 3 + 2] - az) / radius;
    if (d < 1) inside.push([i, Math.min(1, (1 - d) * 4)]);
    else if (d < 1.35) { n++; for (let k = 0; k < 3; k++) ring[k] += col[i * 3 + k]; }
  }
  if (!n) return () => {};
  const sore = inside.map(([i]) => [col[i * 3], col[i * 3 + 1], col[i * 3 + 2]]);
  let state = true;
  return (on) => {
    if (on === state) return;
    state = on;
    inside.forEach(([i, w], j) => { for (let k = 0; k < 3; k++) col[i * 3 + k] = on ? sore[j][k] : sore[j][k] + (ring[k] / n - sore[j][k]) * w; });
    color.needsUpdate = true;
  };
}

/**
 * Adds every injury and returns { update(sim, hidden) } that shows only the ones the open case describes.
 * `attachChest(mesh, anchor)` parents a sheet to the breathing trunk.
 */
export function buildInjuries({ bodyGeo, bodyHeight, headHeight, headGroup, armRight, armOrigin, legRight, legOrigin, attachChest, thighWound, armWound }) {
  const sheet = (map, x, z, w, d, origin, height = bodyHeight) => {
    const mesh = new THREE.Mesh(
      drapedPatch(18, 18, (u, v) => [x + (u - 0.5) * w, z + (v - 0.5) * d], height, () => 0.0016, origin),
      new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.58, envMapIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    );
    mesh.receiveShadow = true;
    return mesh;
  };
  const crash = [], fall = [];
  const add = (list, parent, mesh) => { parent.add(mesh); list.push(mesh); };

  add(crash, armRight, sheet(roadRash(3), -0.02, 0.272, 0.120, 0.052, armOrigin));
  add(crash, legRight, sheet(roadRash(11), 0.68, 0.105, 0.150, 0.060, legOrigin));
  const face = [HEAD_ORIGIN[0] - 0.046, HEAD_ORIGIN[1], 0.026];
  add(crash, headGroup, sheet(roadRash(23), face[0], face[2], 0.034, 0.040, HEAD_ORIGIN, headHeight));
  const chest = [-0.12, 0.17, 0.085], flank = [0.03, 0.16, -0.075];
  crash.push(attachChest(sheet(bruise(5), chest[0], chest[2], 0.170, 0.115, chest), chest));
  fall.push(attachChest(sheet(bruise(17), flank[0], flank[2], 0.170, 0.110, flank), flank));
  add(fall, armRight, sheet(bruise(31), -0.02, 0.272, 0.090, 0.050, armOrigin));

  const sore = [woundRedness(bodyGeo, ANCHORS.thighWound, 0.085), woundRedness(bodyGeo, ANCHORS.armWound, 0.045)];
  const show = (list, on) => list.forEach((m) => { m.visible = on; });
  return {
    update(sim, hidden) {
      const id = sim.activeCase?.id;
      show(crash, !hidden && id === 'case_01_motorcycle');
      show(fall, !hidden && id === 'case_05_fall');
      const trauma = id === 'case_01_motorcycle' || id === 'case_05_fall';
      sore[0](sim.initialExtBleed > 0);
      sore[1](trauma);
      thighWound.visible = !hidden && sim.initialExtBleed > 0;
      armWound.visible = !hidden && trauma;
    }
  };
}
