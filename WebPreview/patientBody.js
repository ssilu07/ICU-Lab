/**
 * Runtime side of the sculpted patient: decodes the baked meshes (patientBodyData.js, produced by
 * tools/bakePatient.mjs), builds the skin shader, hair/brow/lash strands, eyes, and helpers that
 * let clinical attachments sit exactly on the skin.
 *
 * Coordinates are bodyBounceGroup metres: x head -> feet, y up, z = patient's right (+).
 */
import * as THREE from 'three';
import { BODY_DATA } from './patientBodyData.js';

export const { anchors: ANCHORS, nails: NAILS, tnails: TOENAILS, head: HEAD_ORIGIN, eye: EYE } = BODY_DATA;

function rng32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

function bytes(b64) {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// ---------------------------------------------------------------------------
// GEOMETRY
// ---------------------------------------------------------------------------
/** Decodes one baked part. `origin` is subtracted so the part can live under a pivot; `mirror` builds the left limb. */
export function decodePart(name, origin = [0, 0, 0], mirror = false) {
  const d = BODY_DATA.parts[name], n = d.n;
  const P = new Uint16Array(bytes(d.p).buffer), N = new Int8Array(bytes(d.nr).buffer), C = bytes(d.c), M = bytes(d.m);
  const src = new Uint16Array(bytes(d.i).buffer);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), ao = new Float32Array(n), rest = new Float32Array(n * 3);
  const sz = mirror ? -1 : 1;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const f = k === 2 ? sz : 1, w = (d.lo[k] + (P[i * 3 + k] / 65535) * (d.hi[k] - d.lo[k])) * f;
      rest[i * 3 + k] = w;
      pos[i * 3 + k] = w - origin[k];
      nor[i * 3 + k] = (N[i * 3 + k] / 127) * f;
      col[i * 3 + k] = toLinear(C[i * 4 + k] / 255);
    }
    ao[i] = C[i * 4 + 3] / 255;
  }
  const idx = new Uint16Array(src);
  if (mirror) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aMask', new THREE.BufferAttribute(M, 4, true));
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  g.setAttribute('aRest', new THREE.BufferAttribute(rest, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.userData.rig = d.w ? bytes(d.w) : null;
  return g;
}

/** Gives an ordinary geometry the attributes the skin shader expects. */
export function asSkin(geo, srgb = [0.72, 0.5, 0.4], ao = 1) {
  const p = geo.attributes.position, n = p.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) col[i * 3 + k] = toLinear(srgb[k]);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aMask', new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true));
  geo.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(n).fill(ao), 1));
  geo.setAttribute('aRest', p.clone());
  return geo;
}

/** Bones: 0 thorax, 1 body, 2 armL, 3 armR, 4 legL, 5 legR, 6 head */
export function addSkinning(geo) {
  const W = geo.userData.rig, rest = geo.attributes.aRest.array, n = rest.length / 3;
  const si = new Uint8Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const right = rest[i * 3 + 2] >= 0;
    const arm = W[i * 4] / 255, leg = W[i * 4 + 1] / 255, head = W[i * 4 + 2] / 255, pel = W[i * 4 + 3] / 255;
    si.set([arm > head ? (right ? 3 : 2) : 6, right ? 5 : 4, 1, 0], i * 4);
    const a = Math.max(arm, head), sum = Math.max(1, a + leg + pel);
    sw.set([a / sum, leg / sum, pel / sum, Math.max(0, 1 - (a + leg + pel) / sum)], i * 4);
  }
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
}

/** Highest skin point under (x, z), read from the decoded mesh so attachments touch the real surface. */
export function makeHeightField(geo) {
  const p = geo.attributes.aRest.array, idx = geo.index.array, cell = 0.02, bins = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const x0 = Math.floor(Math.min(p[a], p[b], p[c]) / cell), x1 = Math.floor(Math.max(p[a], p[b], p[c]) / cell);
    const z0 = Math.floor(Math.min(p[a + 2], p[b + 2], p[c + 2]) / cell), z1 = Math.floor(Math.max(p[a + 2], p[b + 2], p[c + 2]) / cell);
    for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) { const key = i * 4096 + k; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(a, b, c); }
  }
  return (x, z, fallback = 0) => {
    const l = bins.get(Math.floor(x / cell) * 4096 + Math.floor(z / cell));
    let best = -1;
    if (l) for (let i = 0; i < l.length; i += 3) {
      const a = l[i], b = l[i + 1], c = l[i + 2];
      const d = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2]);
      if (Math.abs(d) < 1e-14) continue;
      const u = ((p[b + 2] - p[c + 2]) * (x - p[c]) + (p[c] - p[b]) * (z - p[c + 2])) / d;
      const v = ((p[c + 2] - p[a + 2]) * (x - p[c]) + (p[a] - p[c]) * (z - p[c + 2])) / d;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      best = Math.max(best, u * p[a + 1] + v * p[b + 1] + (1 - u - v) * p[c + 1]);
    }
    return best < 0 ? fallback : best;
  };
}

/** Outermost skin radius around an x-directed axis (cy, cz) at station x and angle th (y = sin, z = cos). */
export function ringRadius(geo, x, cy, cz, th, limit = 0.2, dx = 0.008) {
  const p = geo.attributes.aRest.array;
  let r = 0;
  for (let i = 0; i < p.length; i += 3) {
    if (Math.abs(p[i] - x) > dx) continue;
    const y = p[i + 1] - cy, z = p[i + 2] - cz, l = Math.hypot(y, z);
    if (l > limit || l < r) continue;
    let a = Math.atan2(y, z) - th; a = Math.atan2(Math.sin(a), Math.cos(a));
    if (Math.abs(a) < 0.2) r = l;
  }
  return r;
}

/** Sheet geometry draped on a height function. map(u,v) -> [x, z], lift(u,v) -> metres above skin. */
export function drapedPatch(nu, nv, map, height, lift, origin) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, [x, z] = map(u, v);
    pos.push(x - origin[0], height(x, z, origin[1]) + lift(u, v) - origin[1], z - origin[2]); uv.push(u, v);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(Math.floor(g.attributes.normal.count / 2)) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx); g.computeVertexNormals();
  }
  return g;
}

/** Curved keratin nail plates merged into one geometry. Each row: position, tip direction, up, half-width, half-length. */
export function buildNails(rows, origin, mirror) {
  const pos = [], idx = [], nu = 6, nv = 6, s = mirror ? -1 : 1;
  for (const r of rows) {
    const o = new THREE.Vector3(r[0] - origin[0], r[1] - origin[1], r[2] * s - origin[2]);
    const d = new THREE.Vector3(r[3], r[4], r[5] * s).normalize(), up = new THREE.Vector3(r[6], r[7], r[8] * s).normalize();
    const side = new THREE.Vector3().crossVectors(d, up).normalize(), base = pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      let a = (i / nu) * 2 - 1, b = (j / nv) * 2 - 1;
      const x = a * Math.sqrt(1 - b * b * 0.42), y = b * Math.sqrt(1 - a * a * 0.32);   // rounded rectangle
      const h = 0.0026 - r[9] * (1 - Math.sqrt(Math.max(0, 1 - x * x * 0.72))) - 0.0009 * Math.max(0, -y - 0.55);
      const v = o.clone().addScaledVector(side, x * r[9]).addScaledVector(d, y * r[10] - 0.003).addScaledVector(up, h);
      pos.push(v.x, v.y, v.z);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1; idx.push(a, b, c, b, c + 1, c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// HAIR (real strands, merged into one draw call)
// ---------------------------------------------------------------------------
class Strands {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; }
  /** p root, n surface normal, t growth direction, len, width, lift 0..1 = how much it stands off the skin */
  add(p, n, t, len, width, lift, shade, segs = 2) {
    const side = new THREE.Vector3().crossVectors(t, n).normalize().multiplyScalar(width * 0.5), base = this.pos.length / 3;
    const nn = new THREE.Vector3().copy(n).addScaledVector(t, 0.25).normalize();
    for (let s = 0; s <= segs; s++) {
      const f = s / segs, w = 1 - f * 0.92;
      const c = p.clone().addScaledVector(t, len * f).addScaledVector(n, len * lift * (f - 0.45 * f * f));
      for (const k of [-1, 1]) {
        this.pos.push(c.x + side.x * k * w, c.y + side.y * k * w, c.z + side.z * k * w);
        this.nor.push(nn.x, nn.y, nn.z);
        const q = shade * (0.55 + 0.6 * f); this.col.push(q, q * 0.86, q * 0.76);
      }
      if (s) { const b = base + s * 2; this.idx.push(b - 2, b - 1, b, b - 1, b + 1, b); }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

export function buildScalpHair(headGeo, count) {
  const r = rng32(7717), P = headGeo.attributes.position.array, N = headGeo.attributes.normal.array, M = headGeo.attributes.aMask.array, I = headGeo.index.array;
  const cum = []; let total = 0;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (let t = 0; t < I.length; t += 3) {
    const m = (M[I[t] * 4 + 2] + M[I[t + 1] * 4 + 2] + M[I[t + 2] * 4 + 2]) / 765;
    A.fromArray(P, I[t] * 3); B.fromArray(P, I[t + 1] * 3).sub(A); C.fromArray(P, I[t + 2] * 3).sub(A);
    total += B.cross(C).length() * m; cum.push(total);
  }
  const out = new Strands(), p = new THREE.Vector3(), n = new THREE.Vector3(), g = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const q = r() * total; let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < q) lo = mid + 1; else hi = mid; }
    let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = [1 - u - v, u, v]; p.set(0, 0, 0); n.set(0, 0, 0); let m = 0;
    for (let k = 0; k < 3; k++) { const j = I[lo * 3 + k]; p.x += P[j * 3] * w[k]; p.y += P[j * 3 + 1] * w[k]; p.z += P[j * 3 + 2] * w[k]; n.x += N[j * 3] * w[k]; n.y += N[j * 3 + 1] * w[k]; n.z += N[j * 3 + 2] * w[k]; m += (M[j * 4 + 2] / 255) * w[k]; }
    n.normalize();
    // Whorl at the crown: hair falls forward on top, down the sides and nape.
    g.set(p.x + 0.105, p.y + 0.045, p.z * 1.0 + 0.012);
    g.x += 0.030 * smooth(0.0, 0.06, Math.abs(p.z)); g.z += 0.03 * smooth(0.03, 0.07, p.y);
    g.x += (r() - 0.5) * 0.05; g.y += (r() - 0.5) * 0.05; g.z += (r() - 0.5) * 0.05;
    g.addScaledVector(n, -g.dot(n)).normalize();
    const edge = 0.45 + 0.55 * m, top = smooth(-0.03, 0.05, p.y) * smooth(-0.02, -0.07, p.x);
    out.add(p.addScaledVector(n, -0.0006), n, g, (0.007 + 0.011 * top + 0.004 * r()) * edge * edge, 0.00095, (0.16 + 0.30 * r()) * (0.45 + 0.55 * m), 0.020 + 0.035 * r() * r());
  }
  return out.geometry();
}

export function buildBrows(height) {
  const r = rng32(311), out = new Strands();
  for (const s of [-1, 1]) for (let i = 0; i < 520; i++) {
    const t = Math.pow(r(), 0.85), band = (r() - 0.5) * (0.0085 - 0.0055 * t);
    const x = -0.0205 - 0.0065 * Math.sin(Math.min(1, t / 0.68) * Math.PI * 0.5) + 0.0085 * Math.max(0, t - 0.68) / 0.32 + band, z = s * (0.0125 + 0.0385 * t);
    const h = (dx, dz) => height(x + HEAD_ORIGIN[0] + dx, z + dz) - HEAD_ORIGIN[1], e = 0.002, y = h(0, 0);
    const n = new THREE.Vector3(-(h(e, 0) - h(-e, 0)) / (2 * e), 1, -(h(0, e) - h(0, -e)) / (2 * e)).normalize();
    const up = 1 - smooth(0.0, 0.35, t);
    const g = new THREE.Vector3(-0.35 - 1.1 * up + 0.55 * smooth(0.55, 1, t) - band * 60 + (r() - 0.5) * 0.35, 0, s * (1 - 0.55 * up));
    g.addScaledVector(n, -g.dot(n)).normalize();
    out.add(new THREE.Vector3(x, y + 0.0003, z), n, g, 0.0036 + 0.0030 * r(), 0.00030, 0.08 + 0.10 * r(), 0.018 + 0.02 * r());
  }
  return out.geometry();
}

/** Lashes along a lid margin at polar angle `a` of a sphere (radius R) centred on the eyeball. */
export function buildLashes(R, a, dirX, count, len) {
  const r = rng32(97 + count), out = new Strands();
  for (let i = 0; i < count; i++) {
    const u = ((i + r() * 0.6) / count) * 2 - 1, z = u * 0.0112, rho = Math.sqrt(R * R - z * z), x = Math.sin(a) * rho;
    const y = Math.cos(a) * rho, p = new THREE.Vector3(x, y, z), n = p.clone().normalize();
    out.add(p, n, new THREE.Vector3(dirX, 0.55, u * 0.55).normalize(), len * (0.75 + 0.4 * r()) * (1 - 0.35 * Math.abs(u)), 0.00034, 0.35, 0.012, 3);
  }
  return out.geometry();
}

// ---------------------------------------------------------------------------
// SKIN SHADER
// ---------------------------------------------------------------------------
/** Tiling micro-relief: RG = slope of pores and crease lines, B = cavity, A = soft blotchiness. */
function createSkinTile() {
  const S = 256, r = rng32(5309), H = new Float32Array(S * S), L = new Float32Array(S * S);
  const W = (v) => ((v % S) + S) % S;
  // Voronoi plates give skin its fine criss-cross creases, with a pore at some of the junctions.
  const cells = 26, pts = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) pts.push([(i + 0.15 + 0.7 * r()) * (S / cells), (j + 0.15 + 0.7 * r()) * (S / cells)]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const ci = Math.floor(x / (S / cells)), cj = Math.floor(y / (S / cells)); let a = 1e9, b = 1e9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const p = pts[((cj + j + cells) % cells) * cells + ((ci + i + cells) % cells)];
      let dx = Math.abs(p[0] - x), dy = Math.abs(p[1] - y); dx = Math.min(dx, S - dx); dy = Math.min(dy, S - dy);
      const d = Math.hypot(dx, dy); if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    H[y * S + x] = Math.min(1, (b - a) / 3.2) * 0.75;
  }
  for (let i = 0; i < 190; i++) {
    const cx = r() * S, cy = r() * S, R = 1.3 + r() * 1.3;
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) H[W(Math.round(cy) + y) * S + W(Math.round(cx) + x)] -= 0.9 * Math.exp(-(x * x + y * y) / (R * R));
  }
  for (let i = 0; i < 260; i++) {
    const cx = r() * S, cy = r() * S, R = 7 + r() * 22, s = r() < 0.5 ? -1 : 1, e = Math.ceil(R * 2);
    for (let y = -e; y <= e; y++) for (let x = -e; x <= e; x++) L[W(Math.round(cy) + y) * S + W(Math.round(cx) + x)] += s * 0.16 * Math.exp(-(x * x + y * y) / (R * R));
  }
  const px = new Uint8Array(S * S * 4), c8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = (y * S + x) * 4;
    px[o] = c8(0.5 + (H[y * S + W(x + 1)] - H[y * S + W(x - 1)]) * 0.42);
    px[o + 1] = c8(0.5 + (H[W(y + 1) * S + x] - H[W(y - 1) * S + x]) * 0.42);
    px[o + 2] = c8(0.35 + H[y * S + x] * 0.8);
    px[o + 3] = c8(0.5 + L[y * S + x]);
  }
  const t = new THREE.DataTexture(px, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * Living skin: triplanar pores, blotchiness, beard shadow, lips driven by a shared colour (so cyanosis
 * shows on them), local sweat, and red light bleeding through at the shadow edge.
 * Returns the uniforms the physiology loop animates.
 */
export function createSkinSystem(lipColor) {
  const u = {
    uTile: { value: createSkinTile() }, uLip: { value: lipColor }, uSweat: { value: 0 }, uHives: { value: 0 },
    uSSSWrap: { value: 0.42 }, uSSSColor: { value: new THREE.Color(0xc23a22) }, uSSSStrength: { value: 0.48 }
  };
  const make = (name) => {
    const m = new THREE.MeshPhysicalMaterial({ name, color: 0xffffff, vertexColors: true, roughness: 0.63, metalness: 0, specularIntensity: 0.58, sheen: 0.16, sheenRoughness: 0.62, sheenColor: new THREE.Color(0xc98a70), envMapIntensity: 0.45 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aMask; attribute float aAO; attribute vec3 aRest;
          varying vec4 vMask; varying float vAO; varying vec3 vRest; varying vec3 vRestN;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vMask = aMask; vAO = aAO; vRest = aRest; vRestN = normal;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uTile; uniform vec3 uLip; uniform float uSweat; uniform float uHives;
          uniform float uSSSWrap; uniform vec3 uSSSColor; uniform float uSSSStrength;
          uniform mat3 normalMatrix;
          varying vec4 vMask; varying float vAO; varying vec3 vRest; varying vec3 vRestN;
          vec4 skX, skY, skZ, skFine; vec3 skW;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          skW = pow(abs(normalize(vRestN)), vec3(4.0)); skW /= skW.x + skW.y + skW.z;
          vec3 skP = vRest * 33.0;
          skX = texture2D(uTile, skP.yz); skY = texture2D(uTile, skP.xz); skZ = texture2D(uTile, skP.xy);
          skFine = skX * skW.x + skY * skW.y + skZ * skW.z;
          vec3 skQ = vRest * 5.3 + 0.37;
          float blotch = dot(skW, vec3(texture2D(uTile, skQ.yz).a, texture2D(uTile, skQ.xz).a, texture2D(uTile, skQ.xy).a)) - 0.5;
          diffuseColor.rgb *= vec3(1.0) + blotch * vec3(0.20, 0.40, 0.42) + (skFine.a - 0.5) * vec3(0.12, 0.19, 0.19);
          diffuseColor.rgb *= mix(0.93, 1.02, clamp(skFine.b, 0.0, 1.0));
          // urticaria: raised red welts with a paler centre
          if (uHives > 0.01) {
            vec3 hq = vRest * 8.7 + 0.13;
            float hv = dot(skW, vec3(texture2D(uTile, hq.yz).a, texture2D(uTile, hq.xz).a, texture2D(uTile, hq.xy).a));
            float welt = smoothstep(0.56 - 0.05 * uHives, 0.74 - 0.05 * uHives, hv);
            diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.98, 0.56, 0.54), vec3(1.03, 0.74, 0.70), smoothstep(0.74, 0.88, hv)), welt * 0.85 * uHives * (1.0 - vMask.z));
          }
          // beard shadow: a blue-grey cast plus individual cut hairs
          vec3 skB = vRest * 61.0;
          float dots = dot(skW, vec3(texture2D(uTile, skB.yz).b, texture2D(uTile, skB.xz).b, texture2D(uTile, skB.xy).b));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.50, 0.55, 0.62), vMask.y * 0.50);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.030, 0.024, 0.022), vMask.y * 0.62 * smoothstep(0.62, 0.36, dots));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.020, 0.015, 0.012), vMask.z * 0.90);
          diffuseColor.rgb = mix(diffuseColor.rgb, uLip * mix(0.78, 1.05, skFine.b), vMask.x * 0.88);
          diffuseColor.rgb *= pow(vec3(clamp(vAO, 0.0, 1.0)), vec3(0.72, 1.0, 1.08));`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          float brow = vMask.w, chest = exp(-dot((vRest.xz - vec2(-0.36, 0.0)) * vec2(11.0, 12.0), (vRest.xz - vec2(-0.36, 0.0)) * vec2(11.0, 12.0)));
          float wet = uSweat * clamp(brow * 1.2 + chest, 0.0, 1.0);
          roughnessFactor += (0.5 - skFine.b) * 0.16 - 0.07 * brow - 0.16 * vMask.x + 0.25 * vMask.z - wet * (0.22 + 0.14 * step(0.62, skFine.a));
          roughnessFactor = clamp(roughnessFactor, 0.16, 1.0);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec3 g = vec3(0.0, skX.xy - 0.5) * skW.x + vec3(skY.x - 0.5, 0.0, skY.y - 0.5) * skW.y + vec3(skZ.xy - 0.5, 0.0) * skW.z;
            normal = normalize(normal - normalMatrix * g * (0.23 + 0.30 * vMask.x) * (1.0 - vMask.z)); }`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float sssLum = clamp(dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
          float term = smoothstep(0.005, 0.10, sssLum) * (1.0 - smoothstep(0.10, 0.36, sssLum));
          reflectedLight.directDiffuse += uSSSColor * (term * uSSSStrength * uSSSWrap * 0.42) * vAO;
          reflectedLight.indirectSpecular *= vAO; reflectedLight.directSpecular *= mix(0.35, 1.0, vAO);`);
    };
    return m;
  };
  return { uniforms: u, make };
}
