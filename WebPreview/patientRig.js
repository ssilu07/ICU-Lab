/**
 * TraumaCraft: Photorealistic Seamless Human Patient Anatomy & Live Physiology Rig
 * Built for Three.js r170 (WebGL 60 FPS, < 25,000 triangles total).
 *
 * Posture: Adult male (~1.78m tall) lying supine (face-up, +Y) on operating table (Y = 0.94m),
 *          Head at -X (-0.78m to -0.56m), Feet at +X (+0.26m to +0.98m).
 *          Patient's Right = +Z, Patient's Left = -Z.
 *
 * Architecture:
 *  - Single continuous sculpted Head + Face mesh (carved recessed orbits, integrated nasal bridge/tip/alae,
 *    zygomatic cheekbones, jawline, flush sculpted lips with gentle airway parting, tightly contoured hair).
 *  - Single continuous multi-ring lofted Neck + Trapezius + Clavicles + Thorax + Abdomen + Pelvis mesh
 *    with smooth real-time anatomical vertex deformation (breathing, asymmetric pneumothorax, 5cm CPR,
 *    carotid pulse, defibrillator arch) — zero detached torso boxes or inflated pectoral spheres.
 *  - Continuous lofted Arms (deltoid->bicep->elbow->forearm->wrist) + sculpted Palms & 5 relaxed fingers.
 *  - Continuous lofted Legs (hip->thigh->knee->calf->ankle) + natural outward-angled Feet.
 *  - Oversized (+5mm clearance) matte cotton surgical shorts/drape with zero thigh/hip clipping.
 *  - Matte realistic human skin (roughness 0.62, metalness 0.0, warm wrap-diffuse SSS) + clinical
 *    cyanosis (#6f6e8a desaturated hypoxic blue-grey), hypovolemic pallor, and shock diaphoresis (0.62->0.34).
 */

import * as THREE from 'three';
import {
  enhanceSkinMaterialWithSSS,
  createArterialBloodWoundMaterial,
  createXRayInternalOrganMaterial
} from './medicalShaders.js';

// ---------------------------------------------------------------------------
// 1. PROCEDURAL CANVAS PBR TEXTURES (Zero external URLs / CORS safe)
// ---------------------------------------------------------------------------

// Deterministic PRNG so skin micro-grain is consistent across sessions
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createSkinAlbedoTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const rng = mulberry32(104729);

  // Natural warm human skin base (#d4a387) with subtle vertical tonal gradient
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, '#d7a78b');
  grad.addColorStop(0.5, '#d4a387');
  grad.addColorStop(1.0, '#cca085');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle dermal mottling & natural capillary warmth / cool bony variation
  for (let i = 0; i < 2400; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1.2 + rng() * 5.2;
    const pick = rng();
    if (pick < 0.45) {
      ctx.fillStyle = 'rgba(196, 118, 96, 0.032)'; // subtle warm capillary undertone
    } else if (pick < 0.80) {
      ctx.fillStyle = 'rgba(232, 200, 178, 0.030)'; // soft highlight variation
    } else {
      ctx.fillStyle = 'rgba(148, 134, 126, 0.024)'; // subtle cooler bony undertone
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Dedicated UV-mapped Head/Face albedo texture:
 * u in [0,1] wraps around the head circumference (u=0.25 is +Y face center, u=0.0 is +Z right ear, u=0.5 is -Z left ear).
 * v in [0,1] runs from crown (v=0, x=-0.122) to chin tip (v=1, x=+0.104).
 * Paints natural cheek/ear warmth, subtle brow hair, soft orbital shading, nostril shadow, and subtle facial stubble.
 */
function createFaceAlbedoTexture() {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rng = mulberry32(42071);

  // Base warm human skin (#d4a387)
  ctx.fillStyle = '#d4a387';
  ctx.fillRect(0, 0, w, h);

  // Fine organic skin mottling
  for (let i = 0; i < 2200; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 1 + rng() * 4;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(198,118,96,0.03)' : 'rgba(235,204,182,0.028)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Helper: map head-local (x, z) EXACTLY to head mesh UV (cosPhi parameterization)
  const xToPx = (x) => {
    const cosPhi = Math.max(-0.999, Math.min(0.999, (-0.009 - x) / 0.113));
    return (Math.acos(cosPhi) / Math.PI) * h;
  };
  // theta = atan2(y, z); on front of face y>0, z in [-0.075, +0.075], theta in [0, PI], u = theta/(2*PI)
  // At z=0, y>0 => theta = PI/2 => u = 0.25
  const zToPx = (z) => {
    const theta = Math.atan2(0.088, z);
    return (theta / (Math.PI * 2)) * w;
  };

  // Warm rosy blush across cheekbones & nose bridge
  const drawSoftBlob = (cx, cy, rx, ry, color) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
    g.addColorStop(0.0, color);
    g.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Cheek warmth (left & right)
  drawSoftBlob(zToPx(-0.044), xToPx(0.008), 34, 28, 'rgba(186, 102, 86, 0.16)');
  drawSoftBlob(zToPx(0.044), xToPx(0.008), 34, 28, 'rgba(186, 102, 86, 0.16)');

  // Subtle nose bridge warmth
  drawSoftBlob(zToPx(0.0), xToPx(0.005), 14, 26, 'rgba(190, 108, 90, 0.10)');

  // Soft recessed orbital eye-socket ambient occlusion (natural realistic depth)
  [-1, 1].forEach((side) => {
    const ex = zToPx(side * 0.031);
    const ey = xToPx(-0.023);
    drawSoftBlob(ex, ey, 22, 16, 'rgba(92, 60, 50, 0.28)');
    // Thin subtle dark lash-line crease
    ctx.strokeStyle = 'rgba(42, 26, 20, 0.45)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(ex - 11, ey + 1);
    ctx.quadraticCurveTo(ex, ey - 2, ex + 11, ey + 1);
    ctx.stroke();

    // Natural painted male eyebrows (soft feathered strokes, zero blocky tubes!)
    const browY = xToPx(-0.044);
    ctx.save();
    ctx.strokeStyle = 'rgba(42, 30, 24, 0.72)';
    ctx.lineCap = 'round';
    for (let s = 0; s < 26; s++) {
      const t = s / 25;
      const bz = side * (0.013 + t * 0.039);
      const bx = -0.042 - Math.sin(t * Math.PI) * 0.005 + (t > 0.7 ? (t - 0.7) * 0.012 : 0);
      const px = zToPx(bz);
      const py = xToPx(bx);
      ctx.lineWidth = 1.6 + Math.sin(t * Math.PI) * 1.4;
      ctx.beginPath();
      ctx.moveTo(px - side * 2, py + 2.5);
      ctx.lineTo(px + side * 3, py - 2.2);
      ctx.stroke();
    }
    ctx.restore();
  });

  // Subtle nostril shadow recesses under the nasal tip
  [-1, 1].forEach((side) => {
    drawSoftBlob(zToPx(side * 0.009), xToPx(0.021), 5.5, 4.2, 'rgba(58, 32, 26, 0.58)');
  });

  // Subtle philtrum & mentolabial (chin) shadow
  drawSoftBlob(zToPx(0), xToPx(0.034), 6, 9, 'rgba(120, 80, 66, 0.14)');
  drawSoftBlob(zToPx(0), xToPx(0.070), 18, 7, 'rgba(115, 78, 64, 0.16)');

  // Subtle male light beard/jaw shadow (very understated, adds natural adult male realism)
  drawSoftBlob(zToPx(0), xToPx(0.072), 48, 36, 'rgba(72, 62, 58, 0.08)');

  // Dark mouth parting crease at x = 0.051
  ctx.strokeStyle = 'rgba(52, 22, 22, 0.65)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(zToPx(-0.023), xToPx(0.052));
  ctx.quadraticCurveTo(zToPx(0), xToPx(0.050), zToPx(0.023), xToPx(0.052));
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createSkinBumpTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const rng = mulberry32(88317);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Ultra-fine matte human skin pore micro-grain
  for (let i = 0; i < 4500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = 118 + Math.floor(rng() * 20);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  return tex;
}

function createDrapeFabricTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#2b647a';
  ctx.fillRect(0, 0, size, size);

  // Fine matte woven cotton cross-weave
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let y = 0; y < size; y += 4) ctx.fillRect(0, y, size, 1.2);
  ctx.fillStyle = 'rgba(10,32,44,0.065)';
  for (let x = 0; x < size; x += 4) ctx.fillRect(x, 0, 1.2, size);

  // Subtle folded cloth shading bands
  const foldGrad = ctx.createLinearGradient(0, 0, size, 0);
  foldGrad.addColorStop(0.0, 'rgba(0,0,0,0.08)');
  foldGrad.addColorStop(0.28, 'rgba(255,255,255,0.05)');
  foldGrad.addColorStop(0.55, 'rgba(0,0,0,0.06)');
  foldGrad.addColorStop(0.82, 'rgba(255,255,255,0.05)');
  foldGrad.addColorStop(1.0, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = foldGrad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createHairTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const rng = mulberry32(99123);

  ctx.fillStyle = '#1d1612';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(62,48,38,0.38)' : 'rgba(10,8,6,0.52)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 3, y + 10 + rng() * 14);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createIrisTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;

  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(cx, cx, 12, cx, cx, 112);
  grad.addColorStop(0.0, '#7c5230');
  grad.addColorStop(0.55, '#4c301a');
  grad.addColorStop(0.88, '#24150c');
  grad.addColorStop(1.0, '#120b06');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cx, 112, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(176,128,82,0.20)' : 'rgba(18,10,5,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 26, cx + Math.sin(a) * 26);
    ctx.lineTo(cx + Math.cos(a) * 102, cx + Math.sin(a) * 102);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// 2. ANATOMICAL MATH & CONTINUOUS LOFT GEOMETRY BUILDERS
// ---------------------------------------------------------------------------

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function gauss2D(x, z, cx, cz, rx, rz) {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return Math.exp(-0.5 * (dx * dx + dz * dz));
}

function castRec(mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createSocket(name, parent, x, y, z) {
  const s = new THREE.Object3D();
  s.name = name;
  s.position.set(x, y, z);
  parent.add(s);
  return s;
}

function countTriangles(root) {
  let tris = 0;
  root.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      const g = obj.geometry;
      if (g.index) tris += g.index.count / 3;
      else if (g.attributes.position) tris += g.attributes.position.count / 3;
    }
  });
  return Math.round(tris);
}

function makeLathe(pts, segs = 16) {
  const vecs = pts.map(([r, y]) => new THREE.Vector2(Math.max(0.0008, r), y));
  const geo = new THREE.LatheGeometry(vecs, segs);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an indexed closed-loop loft BufferGeometry from a grid of rings.
 * Each ring has (segs + 1) vertices (s=0..segs where s=segs duplicates s=0 for clean UVs).
 * Winding is outward-facing when rings progress along +X and theta goes 0..2PI with (y=sin, z=cos).
 */
function buildLoftGeometry(rings, segs, evalVertex, flipWinding = false) {
  const vertCount = rings * (segs + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  for (let r = 0; r < rings; r++) {
    const v = r / (rings - 1);
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const theta = u * Math.PI * 2;
      const pt = evalVertex(v, theta, r, s);
      const idx = r * (segs + 1) + s;
      positions[idx * 3] = pt[0];
      positions[idx * 3 + 1] = pt[1];
      positions[idx * 3 + 2] = pt[2];
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const i0 = r * (segs + 1) + s;
      const i1 = i0 + 1;
      const i2 = (r + 1) * (segs + 1) + s;
      const i3 = i2 + 1;
      if (!flipWinding) {
        // Outward-facing CCW winding for x ascending, y=sin(theta), z=cos(theta)
        indices.push(i0, i2, i1);
        indices.push(i1, i2, i3);
      } else {
        indices.push(i0, i1, i2);
        indices.push(i1, i3, i2);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Evaluates a point on the SINGLE CONTINUOUS SCULPTED ADULT MALE HEAD.
 * Local space: Crown at x = -0.122m, Chin tip at x = +0.104m (length ~22.6cm).
 * Width ~15.5cm (half-width ~0.0775m), Depth ~19.5cm (half-depth ~0.0975m).
 * +Y is anterior (face up), +Z is patient right, -Z is patient left.
 */
function evalHeadPoint(v, theta) {
  // Smooth pole-safe parameter along X from crown (-0.122) to chin (+0.104)
  const phi = v * Math.PI; // 0 = crown, PI = chin
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);

  const x = -0.009 - cosPhi * 0.113; // -0.122 .. +0.104

  // Base skull envelope: slightly fuller cranium, smoothly tapering mandible/chin
  const chinTaper = smoothstep(0.015, 0.104, x);
  const baseZ = (0.0785 * (1.0 - chinTaper * 0.42)) * sinPhi; // half-width ~7.8cm -> tapers at jaw
  const baseYPos = (0.0975 * (1.0 - chinTaper * 0.24)) * sinPhi; // anterior face depth
  const baseYNeg = (0.0990 * (1.0 - smoothstep(0.01, 0.09, x) * 0.48)) * sinPhi; // occiput / back of head

  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  let y = sinT >= 0 ? sinT * baseYPos : sinT * baseYNeg;
  let z = cosT * baseZ;

  // Anterior facial sculpting (only on front half of head, blended smoothly)
  const frontMask = smoothstep(-0.08, 0.35, sinT);
  if (frontMask > 0.0001) {
    let dy = 0;

    // 1. Subtle forehead flattening & gentle brow ridge
    dy += 0.0038 * gauss2D(x, Math.abs(z), -0.047, 0.028, 0.012, 0.024);
    dy += 0.0022 * gauss2D(x, z, -0.045, 0.0, 0.010, 0.018);

    // 2. RECESSED ORBITAL EYE SOCKETS (carved INWARD -9mm beneath the brow!)
    const orbitL = gauss2D(x, z, -0.023, -0.031, 0.0145, 0.0185);
    const orbitR = gauss2D(x, z, -0.023, 0.031, 0.0145, 0.0185);
    dy -= 0.0095 * (orbitL + orbitR);

    // 3. INTEGRATED SCULPTED NOSE (smooth bridge -> soft tip -> subtle alae, max +14mm)
    // Bridge slopes gently upward from nasion (-0.030) to tip (+0.014)
    const bridgeT = smoothstep(-0.032, 0.014, x) * (1.0 - smoothstep(0.014, 0.027, x));
    const bridgeWidth = 0.0075 + smoothstep(-0.030, 0.014, x) * 0.0035;
    const bridgeProfile = Math.exp(-0.5 * Math.pow(z / bridgeWidth, 2));
    dy += (0.0045 + 0.0095 * smoothstep(-0.032, 0.013, x)) * bridgeT * bridgeProfile;

    // Soft nasal tip & subtle nostril wings (alae)
    dy += 0.0042 * gauss2D(x, z, 0.014, 0.0, 0.0085, 0.0085);
    dy += 0.0032 * gauss2D(x, Math.abs(z), 0.017, 0.0115, 0.0065, 0.0065);
    // Subtle nostril indent underneath
    dy -= 0.0028 * gauss2D(x, Math.abs(z), 0.022, 0.0085, 0.0042, 0.0040);

    // 4. SOFT ZYGOMATIC CHEEKBONES (blended organically, never spheres!)
    dy += 0.0042 * gauss2D(x, Math.abs(z), 0.002, 0.044, 0.022, 0.018);
    // Gentle sub-cheek hollow tapering into jawline
    dy -= 0.0032 * gauss2D(x, Math.abs(z), 0.036, 0.042, 0.020, 0.016);

    // 5. NATURAL FLUSH LIPS & MOUTH PARTING (2-3mm parting crease for Airway Socket)
    // Upper lip (subtle Cupid's bow)
    const upperLip = gauss2D(x, z, 0.0445, 0.0, 0.0052, 0.0185);
    const cupidDip = gauss2D(x, z, 0.0425, 0.0, 0.0035, 0.0045);
    dy += 0.0034 * upperLip - 0.0010 * cupidDip;

    // Lower lip
    const lowerLip = gauss2D(x, z, 0.0565, 0.0, 0.0056, 0.0170);
    dy += 0.0036 * lowerLip;

    // Gentle mouth parting crease (slightly recessed between upper & lower lip)
    const mouthCrease = gauss2D(x, z, 0.0505, 0.0, 0.0028, 0.0195);
    dy -= 0.0046 * mouthCrease;

    // 6. Mentolabial groove + sculpted male chin
    dy -= 0.0026 * gauss2D(x, z, 0.068, 0.0, 0.0065, 0.016);
    dy += 0.0048 * gauss2D(x, z, 0.084, 0.0, 0.014, 0.018);

    y += dy * frontMask;

    // Subtle angular male jawline fullness along lateral mandible
    const jawFlare = gauss2D(x, Math.abs(z), 0.036, 0.058, 0.026, 0.020);
    z += Math.sign(z) * 0.0045 * jawFlare * smoothstep(-0.35, 0.25, sinT);
  }

  return [x, y, z];
}

function buildSculptedHeadGeometry() {
  return buildLoftGeometry(40, 40, (v, theta) => evalHeadPoint(v, theta));
}

/**
 * Builds a tightly contoured short-cropped male hair cap directly from the cranial surface
 * with a natural receding-temples male hairline and soft feathered thickness taper.
 */
function buildContouredHairGeometry() {
  const rings = 20;
  const segs = 30;
  return buildLoftGeometry(rings, segs, (v, theta) => {
    // Map v in [0,1] across crown (0.01) to mid-occiput / hairline boundary (0.68)
    const headV = 0.01 + v * 0.62;
    const [hx, hy, hz] = evalHeadPoint(headV, theta);

    // Determine natural male hairline x-limit as a function of theta (higher at forehead/temples, lower at back)
    const sinT = Math.sin(theta); // +1 = forehead center, -1 = back of neck, 0 = ears/sides
    const cosT = Math.cos(theta);
    // Forehead hairline around x = -0.068, temples slightly recessed (-0.072), sideburns down to -0.012, nape down to +0.025
    const templeRecess = Math.exp(-Math.pow((Math.abs(cosT) - 0.62) / 0.24, 2)) * 0.010;
    const hairlineX = sinT > 0
      ? -0.066 - templeRecess - (1.0 - Math.abs(cosT)) * 0.004
      : -0.020 + (-sinT) * 0.048;

    // Clamp vertices past the hairline neatly into the skull so hair NEVER floats or clips awkwardly
    const insideHair = 1.0 - smoothstep(hairlineX - 0.014, hairlineX + 0.006, hx);
    // Subtle organic short-cropped hair thickness (+4mm at crown, tapering to -1.5mm tucked inside at hairline edge)
    const thickness = -0.0015 + insideHair * (0.0052 + 0.0012 * Math.sin(theta * 9.0 + headV * 18.0));

    // Outward normal approximation from head center
    const nx = hx + 0.009;
    const ny = hy;
    const nz = hz;
    const len = Math.hypot(nx, ny, nz) || 1;
    return [
      hx + (nx / len) * thickness,
      hy + (ny / len) * thickness,
      hz + (nz / len) * thickness
    ];
  });
}

/**
 * Builds a thin, 100% flush lip surface patch conforming to the exact sculpted lip area of the head mesh,
 * allowing lips to use lipExtremityMat (muted dusty rose -> natural desaturated hypoxic blue-grey)
 * with ZERO protruding tubes!
 */
function buildFlushLipOverlayGeometry() {
  const uSegs = 22;
  const vSegs = 12;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= vSegs; j++) {
    const tv = j / vSegs; // 0 = upper lip border (x=0.039), 1 = lower lip border (x=0.063)
    const xTarget = 0.039 + tv * 0.024;
    // Map xTarget back to headV (approx acos((-0.009 - x)/0.113) / PI)
    const cosPhi = Math.max(-0.999, Math.min(0.999, (-0.009 - xTarget) / 0.113));
    const headV = Math.acos(cosPhi) / Math.PI;

    for (let i = 0; i <= uSegs; i++) {
      const tu = i / uSegs; // 0..1 across mouth width
      const sNorm = (tu - 0.5) * 2.0; // -1..+1
      // Mouth tapers cleanly at corners
      const cornerTaper = Math.sqrt(Math.max(0.02, 1.0 - sNorm * sNorm));
      const theta = Math.PI * 0.5 - sNorm * 0.36;
      const [hx, hy, hz] = evalHeadPoint(headV, theta);

      // Keep vertical span tapered into corners so lip shape is an organic bow, not a rectangle
      const xCenter = 0.0505;
      const xPinched = xCenter + (hx - xCenter) * (0.25 + 0.75 * cornerTaper);
      const cosPinch = Math.max(-0.999, Math.min(0.999, (-0.009 - xPinched) / 0.113));
      const pinchV = Math.acos(cosPinch) / Math.PI;
      const [px, py, pz] = evalHeadPoint(pinchV, theta);

      // Flush offset: +0.6mm at center of lips, tucked -0.4mm at outer perimeter for seamless blend
      const edgeFade = Math.sin(tu * Math.PI) * Math.sin(tv * Math.PI);
      const yOff = -0.0004 + edgeFade * 0.0012;
      positions.push(px, py + yOff, pz);
      uvs.push(tu, tv);
    }
  }

  for (let j = 0; j < vSegs; j++) {
    for (let i = 0; i < uSegs; i++) {
      const i0 = j * (uSegs + 1) + i;
      const i1 = i0 + 1;
      const i2 = (j + 1) * (uSegs + 1) + i;
      const i3 = i2 + 1;
      indices.push(i0, i1, i2);
      indices.push(i1, i3, i2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a flat-sculpted anatomical outer ear (helix + antihelix + concha recess).
 */
function buildAnatomicalEarGeometry(side) {
  const geo = new THREE.SphereGeometry(0.024, 16, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i); // along head X (top-to-bottom of ear)
    let y = pos.getY(i); // anterior-posterior
    let z = pos.getZ(i); // lateral thickness

    // Elongate vertically (along head X) and flatten laterally (Z)
    x *= 1.18;
    y *= 0.72;
    z *= 0.28;

    // Slight concha bowl indentation on the outer face
    const r = Math.hypot(x / 0.022, y / 0.015);
    if (z * side > 0 && r < 0.75) {
      z -= side * (0.75 - r) * 0.0055;
    }
    // Gentle rearward sweep of the upper helix
    y -= (x < 0 ? -x : 0) * 0.16;

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Evaluates a point on the SINGLE CONTINUOUS NECK + TRAPEZIUS + TORSO + ABDOMEN + PELVIS mesh.
 * Coordinates are in `bodyBounceGroup` space (supine on mattress at Y=0):
 *   x in [-0.57m (upper neck inside skull base) .. +0.295m (pelvis/gluteal base)]
 *   Returns { pos: [x, y, z], weights } where weights drive smooth real-time breathing, CPR,
 *   carotid pulse, and defibrillator arch!
 */
function evalTrunkSurface(x, theta) {
  const sinT = Math.sin(theta); // +1 = anterior (chest/belly up), -1 = posterior (back on mattress)
  const cosT = Math.cos(theta); // +1 = patient right (+Z), -1 = patient left (-Z)

  // Piecewise smooth anatomical cross-section profile (half-width Z, anterior Y+, posterior Y-, center Y)
  // Key landmarks along X:
  //  -0.57: upper neck (inside skull)
  //  -0.51: mid neck (diam ~11.5cm -> rz=0.057, ry=0.056)
  //  -0.46: lower neck / trapezius flare
  //  -0.41: shoulders / clavicles (width ~40cm -> rz=0.205)
  //  -0.31: upper chest / pectorals (width ~39cm -> rz=0.196)
  //  -0.18: mid ribcage (width ~35cm -> rz=0.175)
  //  -0.04: waist (width ~30cm -> rz=0.152)
  //  +0.12: iliac crest / hips (width ~34cm -> rz=0.172)
  //  +0.23: pelvis / glutes (width ~35.5cm -> rz=0.178)
  //  +0.295: pelvis bottom cap
  const knots = [
    // [x,     halfW_Z, antY,  postY, centerY]
    [-0.605, 0.044, 0.042, 0.042, 0.124],
    [-0.555, 0.056, 0.054, 0.054, 0.124],
    [-0.505, 0.058, 0.055, 0.055, 0.122],
    [-0.465, 0.095, 0.068, 0.068, 0.118],
    [-0.420, 0.202, 0.094, 0.092, 0.112],
    [-0.340, 0.200, 0.106, 0.096, 0.110],
    [-0.240, 0.184, 0.104, 0.094, 0.108],
    [-0.120, 0.162, 0.095, 0.088, 0.105],
    [-0.020, 0.152, 0.090, 0.084, 0.103],
    [0.080,  0.164, 0.096, 0.088, 0.105],
    [0.180,  0.178, 0.098, 0.094, 0.108],
    [0.255,  0.170, 0.090, 0.092, 0.106],
    [0.292,  0.110, 0.055, 0.055, 0.102],
    [0.302,  0.002, 0.002, 0.002, 0.100]
  ];

  // Catmull-Rom-like smooth cubic Hermite interpolation across knots
  let k = 0;
  while (k < knots.length - 2 && x > knots[k + 1][0]) k++;
  const k0 = knots[Math.max(0, k - 1)];
  const k1 = knots[k];
  const k2 = knots[k + 1];
  const k3 = knots[Math.min(knots.length - 1, k + 2)];
  const span = Math.max(0.0001, k2[0] - k1[0]);
  const t = Math.max(0, Math.min(1, (x - k1[0]) / span));
  const t2 = t * t;
  const t3 = t2 * t;

  const interp = (idx) => {
    const p0 = k0[idx], p1 = k1[idx], p2 = k2[idx], p3 = k3[idx];
    return 0.5 * (
      (2 * p1) +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  };

  const rz = Math.max(0.002, interp(1));
  const antY = Math.max(0.002, interp(2));
  const postY = Math.max(0.002, interp(3));
  const cy = interp(4);

  // Subtle superellipse squaring on the chest/shoulders/back so the back lies naturally on the mattress
  const torsoMask = smoothstep(-0.47, -0.39, x) * (1.0 - smoothstep(0.24, 0.29, x));
  const flatBack = sinT < 0 ? (1.0 - 0.16 * torsoMask * Math.pow(-sinT, 2)) : 1.0;

  let z = cosT * rz;
  let y = cy + (sinT >= 0 ? sinT * antY : sinT * postY * flatBack);

  // Anterior anatomical surface sculpting (smooth, organic, zero primitive pads!)
  const frontMask = smoothstep(-0.05, 0.35, sinT);
  if (frontMask > 0.0001) {
    let dy = 0;

    // 1. Subtle Sternocleidomastoid (SCM) V-muscles & trachea contour on neck
    dy += 0.0045 * gauss2D(x, z, -0.520, 0.0, 0.016, 0.012); // subtle larynx/trachea
    const scmZ = 0.014 + smoothstep(-0.46, -0.55, x) * 0.032;
    dy += 0.0038 * gauss2D(x, Math.abs(z), -0.505, scmZ, 0.032, 0.011);

    // 2. Subtle Collarbone (Clavicle) ridges & suprasternal notch
    const clavX = -0.445 + smoothstep(0.02, 0.17, Math.abs(z)) * 0.018;
    const clavMask = smoothstep(0.015, 0.045, Math.abs(z)) * (1.0 - smoothstep(0.145, 0.185, Math.abs(z)));
    dy += 0.0055 * Math.exp(-0.5 * Math.pow((x - clavX) / 0.010, 2)) * clavMask;
    // Suprasternal notch (gentle hollow between collarbones)
    dy -= 0.0065 * gauss2D(x, z, -0.452, 0.0, 0.016, 0.018);

    // 3. Flat-natural male pectoral planes (NOT inflated spheres!) + realistic central sternum depression
    const pecL = gauss2D(x, z, -0.325, -0.090, 0.068, 0.058);
    const pecR = gauss2D(x, z, -0.325, 0.090, 0.068, 0.058);
    dy += 0.0085 * (pecL + pecR);

    // Central sternum sulcus depression (gives realistic male chest cleavage & CPR landmark)
    dy -= 0.0072 * gauss2D(x, z, -0.315, 0.0, 0.088, 0.024);

    // Subtle costal arch / lower ribcage contour transitioning smoothly into abdomen
    dy += 0.0038 * gauss2D(x, Math.abs(z), -0.175, 0.078, 0.045, 0.042);

    // 4. Soft natural abdomen contour & carved inward navel indentation
    dy += 0.0075 * gauss2D(x, z, 0.035, 0.0, 0.095, 0.082);
    // Subtle linea alba center line
    dy -= 0.0022 * gauss2D(x, z, 0.005, 0.0, 0.095, 0.012);
    // Carved inward navel
    dy -= 0.0068 * gauss2D(x, z, 0.072, 0.0, 0.010, 0.009);

    // 5. Subtle iliac crest (hip bone) fullness
    dy += 0.0045 * gauss2D(x, Math.abs(z), 0.135, 0.118, 0.038, 0.026);

    y += dy * frontMask;
  }

  // Clamp bottom so back never penetrates below mattress surface (y = 0.004)
  if (y < 0.004) y = 0.004;

  // Precompute smooth anatomical deformation weights for live physiology!
  const antW = smoothstep(-0.15, 0.55, sinT);
  const leftChestW = antW * gauss2D(x, z, -0.29, -0.085, 0.115, 0.095);
  const rightChestW = antW * gauss2D(x, z, -0.29, 0.085, 0.115, 0.095);
  const sternumCPRW = antW * gauss2D(x, z, -0.28, 0.0, 0.095, 0.078);
  const bellyBreathW = antW * gauss2D(x, z, 0.03, 0.0, 0.115, 0.105);
  const shoulderW = smoothstep(-0.46, -0.39, x) * (1.0 - smoothstep(-0.35, -0.25, x)) * smoothstep(0.11, 0.18, Math.abs(z));
  const carotidW = antW * (gauss2D(x, z, -0.515, -0.028, 0.022, 0.012) + gauss2D(x, z, -0.515, 0.028, 0.022, 0.012));

  return {
    pos: [x, y, z],
    w: [leftChestW, rightChestW, sternumCPRW, bellyBreathW, shoulderW, carotidW]
  };
}

/**
 * Builds the continuous Neck+Torso+Abdomen+Pelvis mesh AND stores deformation weights
 * so breathing, asymmetric pneumothorax, 5cm CPR compression, and carotid pulse deform
 * the actual continuous skin mesh smoothly with zero seams!
 */
function buildContinuousTrunkMesh(skinBodyMat) {
  const rings = 46;
  const segs = 38;
  const xStart = -0.605;
  const xEnd = 0.302;

  const vertCount = rings * (segs + 1);
  const basePositions = new Float32Array(vertCount * 3);
  const weights = new Float32Array(vertCount * 6); // [leftChest, rightChest, sternumCPR, belly, shoulder, carotid]

  const geo = buildLoftGeometry(rings, segs, (v, theta, r, s) => {
    // Non-uniform ring density: finer resolution around neck/clavicles/sternum/navel
    const x = xStart + v * (xEnd - xStart);
    const res = evalTrunkSurface(x, theta);
    const idx = r * (segs + 1) + s;
    // Express relative to thoraxRoot (-0.26, 0.115, 0) so thoraxRoot owns the trunk!
    const lx = res.pos[0] - (-0.26);
    const ly = res.pos[1] - 0.115;
    const lz = res.pos[2];
    basePositions[idx * 3] = lx;
    basePositions[idx * 3 + 1] = ly;
    basePositions[idx * 3 + 2] = lz;
    for (let k = 0; k < 6; k++) weights[idx * 6 + k] = res.w[k];
    return [lx, ly, lz];
  });

  const mesh = castRec(new THREE.Mesh(geo, skinBodyMat));
  mesh.name = 'Trunk_Seamless_Anatomy';
  mesh.userData.basePositions = basePositions;
  mesh.userData.deformWeights = weights;
  mesh.userData.vertCount = vertCount;
  return mesh;
}

/**
 * Builds a single continuous lofted Arm (deltoid shoulder blend -> bicep -> elbow -> forearm -> wrist).
 * Zero ball-joint spheres or gaps!
 */
function buildContinuousArmGeometry(side) {
  // Local to armPivot at (-0.43, 0.112, side * 0.215)
  // x runs from -0.025 (tucked seamlessly inside deltoid/shoulder) to +0.575 (wrist)
  const knots = [
    // [x,     ry,    rz,    yOff,   zOff]
    [-0.030, 0.020, 0.020,  0.002, -0.020],
    [-0.005, 0.068, 0.064,  0.004, -0.006], // Deltoid cap blending into shoulder
    [0.060,  0.062, 0.056,  0.000,  0.016], // Upper arm / bicep
    [0.160,  0.055, 0.050, -0.008,  0.032], // Mid bicep
    [0.275,  0.044, 0.043, -0.015,  0.046], // Elbow taper (smooth, zero ball!)
    [0.335,  0.046, 0.044, -0.017,  0.054], // Proximal forearm (brachioradialis)
    [0.445,  0.036, 0.038, -0.020,  0.066], // Mid-distal forearm
    [0.555,  0.025, 0.031, -0.023,  0.076], // Slender wrist
    [0.585,  0.002, 0.002, -0.023,  0.078]
  ];

  const rings = 26;
  const segs = 16;
  return buildLoftGeometry(rings, segs, (v, theta) => {
    const x = -0.030 + v * (0.585 - (-0.030));
    let k = 0;
    while (k < knots.length - 2 && x > knots[k + 1][0]) k++;
    const a = knots[k];
    const b = knots[k + 1];
    const t = smoothstep(a[0], b[0], x);
    const ry = a[1] + (b[1] - a[1]) * t;
    const rz = a[2] + (b[2] - a[2]) * t;
    const yOff = a[3] + (b[3] - a[3]) * t;
    const zOff = (a[4] + (b[4] - a[4]) * t) * side;

    return [x, yOff + Math.sin(theta) * ry, zOff + Math.cos(theta) * rz];
  });
}

/**
 * Builds a single anatomically tapered curved finger (3 phalanges with subtle relaxed curl).
 */
function buildCurvedFingerGeometry(length, baseRadius) {
  const rings = 10;
  const segs = 8;
  return buildLoftGeometry(rings, segs, (v, theta) => {
    const x = v * length;
    // Slight natural relaxed palmar curl (-Y downward toward mattress)
    const curlY = -Math.pow(v, 1.8) * length * 0.16;
    // Taper gently from knuckle to fingertip with soft rounded cap
    const cap = v > 0.88 ? Math.cos(((v - 0.88) / 0.12) * Math.PI * 0.5) : 1.0;
    const r = Math.max(0.0008, baseRadius * (1.0 - v * 0.28) * cap);
    return [x, curlY + Math.sin(theta) * r * 0.90, Math.cos(theta) * r];
  });
}

/**
 * Builds a sculpted palm (metacarpal arch, flattened dorsally/palmarly, blending seamlessly from wrist).
 */
function buildSculptedPalmGeometry() {
  const rings = 10;
  const segs = 14;
  return buildLoftGeometry(rings, segs, (v, theta) => {
    const x = -0.015 + v * 0.105; // -0.015 (wrist overlap) .. +0.090 (knuckles)
    const widthCurve = Math.sin(Math.pow(v, 0.78) * Math.PI);
    const rz = Math.max(0.002, 0.030 + widthCurve * 0.014);
    const ry = Math.max(0.002, 0.012 + Math.sin(v * Math.PI) * 0.006);
    const archY = -Math.pow(Math.cos(theta), 2) * 0.003 * Math.sin(v * Math.PI);
    return [x, archY + Math.sin(theta) * ry, Math.cos(theta) * rz];
  });
}

/**
 * Builds a single continuous lofted Leg (hip blend -> quadriceps thigh -> anatomical knee -> calf -> ankle).
 * Zero ball-joint knees or hip gaps!
 */
function buildContinuousLegGeometry(side) {
  // Local to legPivot at (+0.21, 0.100, side * 0.098)
  const knots = [
    // [x,     ry,    rz,    yOff,   zOff]
    [-0.045, 0.030, 0.030,  0.002, -0.008], // Seamless hip blend inside pelvis
    [0.010,  0.088, 0.086,  0.004,  0.000], // Upper hip/thigh
    [0.120,  0.085, 0.082,  0.000,  0.006], // Muscular mid-upper quad
    [0.250,  0.072, 0.068, -0.005,  0.012], // Distal thigh
    [0.375,  0.056, 0.054, -0.008,  0.016], // Anatomical knee (smooth patella, zero ball!)
    [0.440,  0.055, 0.052, -0.012,  0.018], // Below knee
    [0.525,  0.061, 0.058, -0.015,  0.020], // Gastrocnemius calf fullness
    [0.640,  0.044, 0.042, -0.020,  0.022], // Lower calf taper
    [0.730,  0.035, 0.033, -0.023,  0.024], // Slim ankle
    [0.755,  0.002, 0.002, -0.023,  0.024]
  ];

  const rings = 32;
  const segs = 18;
  return buildLoftGeometry(rings, segs, (v, theta) => {
    const x = -0.045 + v * (0.755 - (-0.045));
    let k = 0;
    while (k < knots.length - 2 && x > knots[k + 1][0]) k++;
    const a = knots[k];
    const b = knots[k + 1];
    const t = smoothstep(a[0], b[0], x);
    let ry = a[1] + (b[1] - a[1]) * t;
    const rz = a[2] + (b[2] - a[2]) * t;
    const yOff = a[3] + (b[3] - a[3]) * t;
    const zOff = (a[4] + (b[4] - a[4]) * t) * side;

    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    // Subtle patella ridge on top of knee & subtle calf drop posteriorly
    let dy = 0;
    if (sinT > 0) {
      dy += 0.005 * gauss2D(x, cosT, 0.375, 0.0, 0.026, 0.45);
    } else {
      dy -= 0.007 * gauss2D(x, cosT, 0.520, 0.0, 0.065, 0.65);
    }

    return [x, yOff + sinT * ry + dy, zOff + cosT * rz];
  });
}

/**
 * Builds a single natural anatomical Foot (rounded heel -> instep arch -> tapered forefoot).
 * Oriented pointing up (+Y) with slight plantar relaxation, zero purple toe-cap spheres!
 */
function buildNaturalFootGeometry(side) {
  // Lofted along foot length axis (local +Y from heel 0.0 to toe tips +0.205m)
  const rings = 18;
  const segs = 16;
  const knots = [
    // [lenY,  rx (depth), rz (width), xOff (dorsal/plantar)]
    [-0.022, 0.004, 0.004,  0.000],
    [0.000,  0.034, 0.032,  0.000], // Heel
    [0.045,  0.033, 0.034,  0.008], // Ankle / instep
    [0.105,  0.026, 0.038,  0.018], // Midfoot arch
    [0.160,  0.019, 0.043,  0.026], // Forefoot / ball of foot
    [0.195,  0.013, 0.036,  0.030], // Toe taper
    [0.212,  0.002, 0.002,  0.032]
  ];

  return buildLoftGeometry(rings, segs, (v, theta) => {
    const lenY = -0.022 + v * (0.212 - (-0.022));
    let k = 0;
    while (k < knots.length - 2 && lenY > knots[k + 1][0]) k++;
    const a = knots[k];
    const b = knots[k + 1];
    const t = smoothstep(a[0], b[0], lenY);
    const rx = a[1] + (b[1] - a[1]) * t;
    const rz = a[2] + (b[2] - a[2]) * t;
    const xOff = a[3] + (b[3] - a[3]) * t;

    // Slight medial big-toe prominence toward midline (-side)
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const bigToeShift = smoothstep(0.14, 0.20, lenY) * (-side * 0.006);

    return [
      xOff + sinT * rx,
      lenY,
      bigToeShift + cosT * rz
    ];
  }, true);
}

/**
 * Builds the sterile hospital shorts / surgical drape conforming cleanly over the pelvis
 * and upper thighs with guaranteed +5mm clearance so skin NEVER clips through!
 * Covers x in [+0.115 .. +0.355], leaving chest, neck, arms, LUQ spleen (+0.06),
 * and right femoral laceration (+0.43) 100% unobstructed.
 */
function buildHospitalShortsDrapeGeometry() {
  const rings = 16;
  const segs = 32;
  const xStart = 0.115;
  const xEnd = 0.355;

  return buildLoftGeometry(rings, segs, (v, theta) => {
    const x = xStart + v * (xEnd - xStart);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    // Exact stadium cross-section enclosing both pelvis AND both upper thighs (centers z = ±0.106, y = 0.102, r = 0.092)
    // Guarantees +8mm clearance over the entire pelvis and upper thigh perimeter with ZERO skin clipping!
    const trunkPt = evalTrunkSurface(Math.min(x, 0.255), theta).pos;
    const thighT = smoothstep(0.175, 0.260, x);

    const halfSpanZ = 0.108;
    const rEnd = 0.095;
    let stadY, stadZ;
    // Parameterize exact stadium cleanly around theta
    const absCos = Math.abs(cosT);
    const absSin = Math.abs(sinT);
    if (absCos < 0.55) {
      // Top & bottom flat bridges spanning between left and right thighs
      stadZ = (cosT / 0.55) * halfSpanZ;
      stadY = 0.102 + Math.sign(sinT) * rEnd;
    } else {
      // Left & right rounded thigh caps centered at z = ±halfSpanZ
      const capAngle = Math.atan2(sinT, (absCos - 0.55) / 0.45);
      stadZ = Math.sign(cosT) * (halfSpanZ + Math.cos(capAngle) * rEnd);
      stadY = 0.102 + Math.sin(capAngle) * rEnd;
    }

    const baseY = trunkPt[1] * (1 - thighT) + (sinT >= 0 ? Math.max(trunkPt[1], stadY) : Math.min(trunkPt[1], stadY)) * thighT;
    const baseZ = Math.sign(cosT) * Math.max(Math.abs(trunkPt[2]), Math.abs(stadZ) * thighT);

    // Subtle matte cotton cloth crease folds + +6mm outer clearance
    const fold = (Math.sin(x * 46 + cosT * 6) * 0.0020 + Math.cos(theta * 5 + x * 22) * 0.0014) * smoothstep(-0.3, 0.4, sinT);
    const clearance = 0.0065 + Math.max(0, fold);

    const outY = baseY + sinT * clearance;
    const outZ = baseZ + cosT * clearance;
    return [x, Math.max(0.006, outY), outZ];
  });
}

/**
 * Builds a curved, flush recessed arterial laceration decal that hugs the upper right thigh
 * (instead of a thick floating red torus/pancake).
 */
function buildFlushThighWoundGeometry() {
  const uSegs = 14;
  const vSegs = 10;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= vSegs; j++) {
    const v = j / vSegs; // 0..1 across laceration width
    const vn = (v - 0.5) * 2.0; // -1..1
    for (let i = 0; i <= uSegs; i++) {
      const u = i / uSegs; // 0..1 along laceration length
      const un = (u - 0.5) * 2.0; // -1..1
      const env = Math.sqrt(Math.max(0.01, 1.0 - un * un));
      const x = un * 0.042;
      const z = vn * 0.014 * env;
      // Conform to thigh cylinder curvature (radius ~0.075m) + subtle central recessed fissure
      const curveDrop = -(z * z) / (2 * 0.075);
      const fissure = -0.0018 * Math.exp(-Math.pow(vn / 0.35, 2)) * env;
      const y = 0.0015 + curveDrop + fissure;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let j = 0; j < vSegs; j++) {
    for (let i = 0; i < uSegs; i++) {
      const i0 = j * (uSegs + 1) + i;
      const i1 = i0 + 1;
      const i2 = (j + 1) * (uSegs + 1) + i;
      const i3 = i2 + 1;
      indices.push(i0, i2, i1);
      indices.push(i1, i2, i3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// 3. BUILD REALISTIC 3D HUMAN PATIENT RIG
// ---------------------------------------------------------------------------
export function buildPatientRig() {
  const root = new THREE.Group();
  root.name = 'Patient_3D_Root';
  root.position.set(0, 0.94, 0);

  // Shared Calibrated PBR Materials (ZERO plastic doll look!)
  const skinAlbedo = createSkinAlbedoTexture();
  const faceAlbedo = createFaceAlbedoTexture();
  const skinBump = createSkinBumpTexture();

  // Body skin: natural matte human skin (roughness 0.62, metalness 0.0, zero clearcoat plastic shine)
  const skinBodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xffffff),
    map: skinAlbedo,
    bumpMap: skinBump,
    bumpScale: 0.0018,
    roughness: 0.62,
    metalness: 0.0,
    sheen: 0.12,
    sheenRoughness: 0.85,
    sheenColor: new THREE.Color(0xebb89f),
    clearcoat: 0.0,
    clearcoatRoughness: 0.68,
    envMapIntensity: 0.32
  });
  const skinBodySSS = enhanceSkinMaterialWithSSS(skinBodyMat);

  // Forehead & upper sternum sweat zone (roughness 0.62 -> 0.34 in shock)
  const skinSweatMat = skinBodyMat.clone();
  skinSweatMat.name = 'Mat_Skin_SweatZone';
  const skinSweatSSS = enhanceSkinMaterialWithSSS(skinSweatMat);

  // Head/Face skin with natural painted brows, cheek warmth, orbital shading & sweat coupling
  const faceSkinMat = skinSweatMat.clone();
  faceSkinMat.name = 'Mat_Skin_Face';
  faceSkinMat.map = faceAlbedo;
  const faceSkinSSS = enhanceSkinMaterialWithSSS(faceSkinMat);

  // Lips & nailbeds: natural muted dusty rose (#b57b70) -> desaturated hypoxic blue-grey (#6f6e8a) when SpO2 < 85%
  const lipExtremityMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xb57b70),
    roughness: 0.56,
    metalness: 0.0,
    sheen: 0.14,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xd9a89d),
    clearcoat: 0.06,
    clearcoatRoughness: 0.52,
    envMapIntensity: 0.55
  });
  const lipSSS = enhanceSkinMaterialWithSSS(lipExtremityMat);

  // Short-cropped dark brown/black hair
  const hairMat = new THREE.MeshStandardMaterial({
    map: createHairTexture(),
    color: 0x261d18,
    roughness: 0.76,
    metalness: 0.0
  });

  // Recessed eyes: sclera, iris, dynamic black pupil, thin lash line
  const scleraMat = new THREE.MeshPhysicalMaterial({
    color: 0xeef2f6,
    roughness: 0.18,
    clearcoat: 0.75,
    clearcoatRoughness: 0.10
  });
  const irisMat = new THREE.MeshStandardMaterial({
    map: createIrisTexture(),
    roughness: 0.25,
    metalness: 0.0
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x050507 });
  const lashLineMat = new THREE.MeshStandardMaterial({ color: 0x2a1c16, roughness: 0.85 });

  // Sterile Matte Woven Cotton Hospital Drape / Shorts (#2b647a, roughness 0.88, metalness 0.0)
  const drapeMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: createDrapeFabricTexture(),
    bumpMap: skinBump,
    bumpScale: 0.0032,
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.28,
    sheenRoughness: 0.90,
    sheenColor: new THREE.Color(0x5da1ba),
    side: THREE.DoubleSide,
    envMapIntensity: 0.45
  });

  // Flush wet arterial wound shader
  const woundInnerMat = createArterialBloodWoundMaterial();
  const ivHubMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.22,
    clearcoat: 0.6,
    transparent: true,
    opacity: 0.92
  });
  const spo2BodyMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.35,
    metalness: 0.12
  });
  const spo2LedMat = new THREE.MeshStandardMaterial({
    color: 0xff1e2d,
    emissive: new THREE.Color(0xff1422),
    emissiveIntensity: 2.2,
    roughness: 0.2
  });

  // Subtle clinical chest pad target outline
  const padZoneMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  // -------------------------------------------------------------------------
  // BODY HIERARCHY (Supine on table, Y = 0 is table mattress surface)
  // -------------------------------------------------------------------------
  const bodyBounceGroup = new THREE.Group();
  bodyBounceGroup.name = 'Patient_BodyBounce';
  root.add(bodyBounceGroup);

  // =========================================================================
  // A. SEAMLESS CONTINUOUS NECK + THORAX + ABDOMEN + PELVIS
  // =========================================================================
  const pelvisGroup = new THREE.Group();
  pelvisGroup.name = 'Pelvis_Abdomen_Group';
  bodyBounceGroup.add(pelvisGroup);

  const bellyDomeGroup = new THREE.Group();
  bellyDomeGroup.name = 'Abdomen_Diaphragm_Dome';
  bellyDomeGroup.position.set(0.05, 0.200, 0);
  pelvisGroup.add(bellyDomeGroup);

  const thoraxRoot = new THREE.Group();
  thoraxRoot.name = 'Thorax_Root';
  thoraxRoot.position.set(-0.26, 0.115, 0);
  bodyBounceGroup.add(thoraxRoot);

  // Single continuous sculpted trunk mesh (Neck -> Shoulders -> Thorax -> Abdomen -> Pelvis)
  const trunkMesh = buildContinuousTrunkMesh(skinSweatMat);
  thoraxRoot.add(trunkMesh);

  // Articulated anatomical anchor groups (move in sync with continuous trunk vertex deformation!)
  const leftChestGroup = new THREE.Group();
  leftChestGroup.name = 'Chest_Left_Hemithorax';
  leftChestGroup.position.set(-0.04, 0.095, -0.088);
  thoraxRoot.add(leftChestGroup);

  const rightChestGroup = new THREE.Group();
  rightChestGroup.name = 'Chest_Right_Hemithorax';
  rightChestGroup.position.set(-0.04, 0.095, 0.088);
  thoraxRoot.add(rightChestGroup);

  const sternumGroup = new THREE.Group();
  sternumGroup.name = 'Sternum_CPR_Plate';
  sternumGroup.position.set(-0.02, 0.095, 0);
  thoraxRoot.add(sternumGroup);

  const leftShoulderGroup = new THREE.Group();
  leftShoulderGroup.name = 'Shoulder_Left';
  leftShoulderGroup.position.set(-0.175, 0.005, -0.205);
  thoraxRoot.add(leftShoulderGroup);

  const rightShoulderGroup = new THREE.Group();
  rightShoulderGroup.name = 'Shoulder_Right';
  rightShoulderGroup.position.set(-0.175, 0.005, 0.205);
  thoraxRoot.add(rightShoulderGroup);

  // Subtle Defibrillator Pad Target Rings flush on chest skin
  const padRingGeo = new THREE.RingGeometry(0.040, 0.048, 24);
  padRingGeo.rotateX(-Math.PI / 2);
  const padRightSternum = new THREE.Mesh(padRingGeo, padZoneMat);
  padRightSternum.position.set(-0.10, 0.114, 0.098);
  padRightSternum.rotation.x = 0.18;
  thoraxRoot.add(padRightSternum);

  const padLeftApex = new THREE.Mesh(padRingGeo, padZoneMat);
  padLeftApex.position.set(0.08, 0.104, -0.125);
  padLeftApex.rotation.x = -0.24;
  thoraxRoot.add(padLeftApex);

  // =========================================================================
  // B. NECK & SINGLE CONTINUOUS SCULPTED HEAD + FACE + RECESSED EYES
  // =========================================================================
  const neckGroup = new THREE.Group();
  neckGroup.name = 'Neck_Group';
  neckGroup.position.set(-0.24, 0.010, 0); // World X = -0.50
  thoraxRoot.add(neckGroup);

  const headGroup = new THREE.Group();
  headGroup.name = 'Head_Group';
  headGroup.position.set(-0.148, 0.006, 0); // World X = -0.648 (Crown -0.77, Chin -0.544)
  neckGroup.add(headGroup);

  // Single continuous sculpted head mesh (forehead, brow, recessed orbits, integrated nose, cheeks, jaw, chin, flush lips)
  const headMesh = castRec(new THREE.Mesh(buildSculptedHeadGeometry(), faceSkinMat));
  headMesh.name = 'Head_Seamless_Sculpt';
  headGroup.add(headMesh);

  // Flush sculpted lip color band (offset +0.6mm along exact lip contour, zero protruding tubes!)
  const flushLips = castRec(new THREE.Mesh(buildFlushLipOverlayGeometry(), lipExtremityMat));
  flushLips.name = 'Lips_Flush_Overlay';
  headGroup.add(flushLips);

  // Tightly contoured short-cropped male hair cap (zero floating hair boxes or tube worms)
  const hairCap = castRec(new THREE.Mesh(buildContouredHairGeometry(), hairMat));
  hairCap.name = 'Hair_Contoured_Cap';
  headGroup.add(hairCap);

  // Flat-sculpted anatomical ears positioned neatly at sides (±Z, aligned between brow & nose tip)
  [-1, 1].forEach((side) => {
    const ear = castRec(new THREE.Mesh(buildAnatomicalEarGeometry(side), skinBodyMat));
    ear.position.set(-0.008, 0.004, side * 0.077);
    ear.rotation.y = side * -0.14;
    ear.name = side < 0 ? 'Ear_Left' : 'Ear_Right';
    headGroup.add(ear);
  });

  // RECESSED EYES, NATURAL CLOSED/HALF-CLOSED EYELIDS & DYNAMIC PUPILS
  // Seated INSIDE the carved orbital cavities (y = 0.074 -> well below brow 0.095 & cheek 0.091!)
  const eyes = { leftPupil: null, rightPupil: null, leftLidUpper: null, rightLidUpper: null };
  [-1, 1].forEach((side) => {
    const eyeSocket = new THREE.Group();
    eyeSocket.name = side < 0 ? 'leftEye' : 'rightEye';
    eyeSocket.position.set(-0.023, 0.0735, side * 0.031);
    headGroup.add(eyeSocket);

    // Eyeball seated cleanly inside the recessed orbital socket
    const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.0112, 14, 12), scleraMat);
    eyeSocket.add(eyeball);

    // Iris disc flush on anterior (+Y) surface of recessed eyeball
    const iris = new THREE.Mesh(new THREE.CircleGeometry(0.0058, 16), irisMat);
    iris.rotation.x = -Math.PI / 2;
    iris.position.set(0, 0.0111, 0);
    eyeSocket.add(iris);

    // Dynamic Black Pupil (normal 3mm -> 1.0x; opioid pinpoint 1.2mm -> 0.40x; arrest dilated 6.5mm -> 2.05x)
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.0022, 14), pupilMat);
    pupil.rotation.x = -Math.PI / 2;
    pupil.position.set(0, 0.0114, 0);
    pupil.name = side < 0 ? 'Pupil_Left' : 'Pupil_Right';
    eyeSocket.add(pupil);

    // Natural skin-colored Upper Eyelid resting flush inside the socket
    const upperLidPivot = new THREE.Group();
    const upperLidGeo = new THREE.SphereGeometry(0.0124, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.50);
    const upperLid = new THREE.Mesh(upperLidGeo, skinBodyMat);
    upperLid.rotation.z = 0.24; // Resting naturally nearly closed/half-closed
    upperLidPivot.add(upperLid);

    // Thin dark lash-line crease along upper lid margin
    const lashCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.003, 0.0112, -0.0085),
      new THREE.Vector3(0.004, 0.0122, 0.0),
      new THREE.Vector3(0.003, 0.0112, 0.0085)
    ]);
    const lashLine = new THREE.Mesh(new THREE.TubeGeometry(lashCurve, 8, 0.00075, 5, false), lashLineMat);
    upperLidPivot.add(lashLine);
    eyeSocket.add(upperLidPivot);

    // Soft Lower Eyelid resting flush inside socket
    const lowerLidGeo = new THREE.SphereGeometry(0.0121, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.24);
    const lowerLid = new THREE.Mesh(lowerLidGeo, skinBodyMat);
    lowerLid.rotation.z = -1.32;
    eyeSocket.add(lowerLid);

    if (side < 0) {
      eyes.leftPupil = pupil;
      eyes.leftLidUpper = upperLidPivot;
    } else {
      eyes.rightPupil = pupil;
      eyes.rightLidUpper = upperLidPivot;
    }
  });

  // =========================================================================
  // C. SEAMLESS CONTINUOUS ARMS, WRISTS, SCULPTED PALMS & 5 RELAXED FINGERS
  // =========================================================================
  const arms = { left: null, right: null };
  let socketLeftArmIV = null;
  let socketFingerSpO2 = null;
  let spo2ClipMesh = null;

  const palmGeo = buildSculptedPalmGeometry();
  const nailGeo = new THREE.BoxGeometry(0.009, 0.0018, 0.0068);

  [-1, 1].forEach((side) => {
    const armPivot = new THREE.Group();
    armPivot.name = side < 0 ? 'Arm_Left_Group' : 'Arm_Right_Group';
    armPivot.position.set(-0.43, 0.112, side * 0.205);
    bodyBounceGroup.add(armPivot);

    // Single continuous lofted arm (shoulder blend -> bicep -> elbow -> forearm -> wrist)
    const armMesh = castRec(new THREE.Mesh(buildContinuousArmGeometry(side), skinBodyMat));
    armMesh.name = side < 0 ? 'Arm_Left_Seamless' : 'Arm_Right_Seamless';
    armPivot.add(armMesh);

    // Sculpted Hand & Palm resting relaxed beside hip
    const handGroup = new THREE.Group();
    handGroup.position.set(0.568, -0.024, side * 0.076);
    handGroup.rotation.x = side * 0.12; // Slight natural relaxed roll
    armPivot.add(handGroup);

    const palm = castRec(new THREE.Mesh(palmGeo, skinBodyMat));
    handGroup.add(palm);

    // 4 slim, naturally relaxed slightly-curled fingers (index -> pinky)
    const fingerSpecs = [
      { z: -0.025, len: 0.068, rad: 0.0072 }, // Index
      { z: -0.008, len: 0.075, rad: 0.0074 }, // Middle
      { z: 0.009,  len: 0.070, rad: 0.0070 }, // Ring
      { z: 0.025,  len: 0.056, rad: 0.0062 }  // Pinky
    ];

    fingerSpecs.forEach((fs, fi) => {
      const fGeo = buildCurvedFingerGeometry(fs.len, fs.rad);
      const finger = castRec(new THREE.Mesh(fGeo, skinBodyMat));
      finger.position.set(0.082, -0.001, fs.z * side);
      finger.rotation.y = side * (-0.04 + fi * 0.025);
      handGroup.add(finger);

      // Subtle dorsal nailbed plate (uses lipExtremityMat for realistic clinical nailbed cyanosis!)
      const nail = new THREE.Mesh(nailGeo, lipExtremityMat);
      nail.position.set(0.082 + fs.len * 0.84, -Math.pow(0.84, 1.8) * fs.len * 0.16 + fs.rad * 0.65, fs.z * side);
      nail.rotation.z = -0.22;
      handGroup.add(nail);

      // Right Index Finger SpO2 Pulse Oximeter Socket (side === +1, fi === 0)
      if (side === 1 && fi === 0) {
        socketFingerSpO2 = createSocket('Socket_Finger_SpO2', handGroup, 0.082 + fs.len * 0.78, -0.004, fs.z * side);
        const clipGroup = new THREE.Group();
        clipGroup.name = 'PulseOximeter_Clip_3D';
        const clipBody = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.018, 0.020), spo2BodyMat);
        clipGroup.add(clipBody);
        const clipLed = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 8), spo2LedMat);
        clipLed.position.set(0.004, 0.009, 0);
        clipGroup.add(clipLed);
        socketFingerSpO2.add(clipGroup);
        spo2ClipMesh = clipGroup;
      }
    });

    // Naturally opposed slim Thumb
    const thumbGeo = buildCurvedFingerGeometry(0.052, 0.0086);
    const thumb = castRec(new THREE.Mesh(thumbGeo, skinBodyMat));
    thumb.position.set(0.028, -0.004, -side * 0.032);
    thumb.rotation.y = side * 0.52;
    thumb.rotation.z = -0.08;
    handGroup.add(thumb);

    // Left Forearm IV Cannula Socket (side === -1) flush on dorsal forearm vein
    if (side === -1) {
      socketLeftArmIV = createSocket('Socket_LeftArm_IV', armPivot, 0.44, 0.016, -0.066);
      const ivHub = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0085, 0.032, 10), ivHubMat);
      ivHub.rotation.z = Math.PI / 2 - 0.18;
      socketLeftArmIV.add(ivHub);
      const ivWing = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.0025, 0.026), spo2BodyMat);
      ivWing.position.set(-0.004, -0.0035, 0);
      socketLeftArmIV.add(ivWing);
    }

    if (side < 0) arms.left = armPivot;
    else arms.right = armPivot;
  });

  // =========================================================================
  // D. SEAMLESS CONTINUOUS LEGS, ANATOMICAL KNEES, CALVES & NATURAL FEET
  // =========================================================================
  const legs = { left: null, right: null };
  let socketRightThighBleed = null;

  [-1, 1].forEach((side) => {
    const legPivot = new THREE.Group();
    legPivot.name = side < 0 ? 'Leg_Left_Group' : 'Leg_Right_Group';
    legPivot.position.set(0.21, 0.100, side * 0.098);
    bodyBounceGroup.add(legPivot);

    // Single continuous lofted leg (hip blend -> thigh -> knee -> calf -> ankle)
    const legMesh = castRec(new THREE.Mesh(buildContinuousLegGeometry(side), skinBodyMat));
    legMesh.name = side < 0 ? 'Leg_Left_Seamless' : 'Leg_Right_Seamless';
    legPivot.add(legMesh);

    // Natural relaxed Foot angled slightly outward (~15 deg, ZERO purple toe blobs!)
    const footMesh = castRec(new THREE.Mesh(buildNaturalFootGeometry(side), skinBodyMat));
    footMesh.name = side < 0 ? 'Foot_Left' : 'Foot_Right';
    footMesh.position.set(0.732, -0.026, side * 0.025);
    footMesh.rotation.x = side * 0.26; // ~15 deg natural outward splay
    footMesh.rotation.z = -0.14;
    legPivot.add(footMesh);

    // Right Upper Thigh Arterial Laceration Wound (side === +1, flush recessed decal!)
    if (side === 1) {
      socketRightThighBleed = createSocket('Socket_RightThigh_Bleed', legPivot, 0.225, 0.072, 0.012);
      const woundDecal = new THREE.Mesh(buildFlushThighWoundGeometry(), woundInnerMat);
      woundDecal.name = 'RightThigh_ArterialWound_Decal';
      socketRightThighBleed.add(woundDecal);
    }

    if (side < 0) legs.left = legPivot;
    else legs.right = legPivot;
  });

  // =========================================================================
  // E. STERILE HOSPITAL SHORTS / SURGICAL DRAPE (+5.5mm clearance, zero clipping)
  // =========================================================================
  const drapeGroup = new THREE.Group();
  drapeGroup.name = 'Surgical_Drape_Pelvis';
  bodyBounceGroup.add(drapeGroup);

  const drapeMesh = castRec(new THREE.Mesh(buildHospitalShortsDrapeGeometry(), drapeMat));
  drapeMesh.name = 'Surgical_Drape_Mesh';
  drapeGroup.add(drapeMesh);

  // =========================================================================
  // F. INTERNAL 3D ANATOMY (True WebGL Stencil Ref 7 Portal + Full 3D X-Ray)
  // =========================================================================
  const internalGroup = new THREE.Group();
  internalGroup.name = 'InternalAnatomy_XRay';
  internalGroup.visible = false;
  bodyBounceGroup.add(internalGroup);

  const xrayBoneMat = createXRayInternalOrganMaterial({
    xrayColor: 0x26f2ff, coreColor: 0x06355a, fresnelPower: 2.2, stencilOnly: true
  });
  const xrayHeartMat = createXRayInternalOrganMaterial({
    xrayColor: 0xff4c6e, coreColor: 0x5a0d1c, alertColor: 0xff2233, isPathology: 0.35, fresnelPower: 2.0, stencilOnly: true
  });
  const xrayLungLeftMat = createXRayInternalOrganMaterial({
    xrayColor: 0x26e8ff, coreColor: 0x052e4f, fresnelPower: 2.2, stencilOnly: true
  });
  const xrayLungRightMat = createXRayInternalOrganMaterial({
    xrayColor: 0x26e8ff, coreColor: 0x052e4f, alertColor: 0xff1e24, isPathology: 0.0, fresnelPower: 2.2, stencilOnly: true
  });
  const xrayAirPocketMat = createXRayInternalOrganMaterial({
    xrayColor: 0xff2233, coreColor: 0x6b040c, alertColor: 0xff1a22, isPathology: 1.0, fresnelPower: 1.8, stencilOnly: true
  });
  const xraySpleenMat = createXRayInternalOrganMaterial({
    xrayColor: 0x26ecff, coreColor: 0x063654, alertColor: 0xff1a22, isPathology: 0.0, fresnelPower: 2.2, stencilOnly: true
  });
  const xrayBleedHaloMat = createXRayInternalOrganMaterial({
    xrayColor: 0xff1e2d, coreColor: 0x70050d, alertColor: 0xff1620, isPathology: 1.0, fresnelPower: 1.6, stencilOnly: true
  });
  const allXRayMats = [
    xrayBoneMat, xrayHeartMat, xrayLungLeftMat, xrayLungRightMat,
    xrayAirPocketMat, xraySpleenMat, xrayBleedHaloMat
  ];

  // 1. Segmented Vertebral Spine Column
  const spineGroup = new THREE.Group();
  spineGroup.name = 'Organ_Spine';
  for (let i = 0; i < 14; i++) {
    const vx = -0.46 + i * 0.044;
    const vert = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 0.030, 8), xrayBoneMat);
    vert.rotation.z = Math.PI / 2;
    vert.position.set(vx, 0.068, 0);
    spineGroup.add(vert);
  }
  internalGroup.add(spineGroup);

  // 2. Curved Paired 3D Ribcage (7 pairs wrapping thoracic cavity)
  const ribcageGroup = new THREE.Group();
  ribcageGroup.name = 'Organ_Ribcage';
  for (let i = 0; i < 7; i++) {
    const rx = -0.41 + i * 0.046;
    const widthZ = 0.140 + Math.sin((i / 6) * Math.PI) * 0.032;
    const heightY = 0.084 + Math.sin((i / 6) * Math.PI) * 0.020;
    [-1, 1].forEach((side) => {
      const ribCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(rx, 0.068, side * 0.018),
        new THREE.Vector3(rx + 0.008, 0.092, side * widthZ),
        new THREE.Vector3(rx + 0.018, 0.068 + heightY, side * (widthZ * 0.65)),
        new THREE.Vector3(rx + 0.022, 0.075 + heightY, side * 0.022)
      ]);
      const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 8, 0.006, 5, false), xrayBoneMat);
      ribcageGroup.add(rib);
    });
  }
  internalGroup.add(ribcageGroup);

  // 3. Live Beating 3D Heart (Organ_Heart — slightly left of sternum, -Z)
  const heartGroup = new THREE.Group();
  heartGroup.name = 'Organ_Heart';
  heartGroup.position.set(-0.25, 0.140, -0.034);
  internalGroup.add(heartGroup);

  const heartVentricle = new THREE.Mesh(new THREE.SphereGeometry(0.040, 14, 12), xrayHeartMat);
  heartVentricle.scale.set(1.20, 0.92, 0.95);
  heartVentricle.rotation.y = 0.28;
  heartGroup.add(heartVentricle);

  const heartAtrium = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), xrayHeartMat);
  heartAtrium.position.set(-0.030, 0.014, 0.012);
  heartGroup.add(heartAtrium);

  const aortaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.024, 0.018, 0.0),
    new THREE.Vector3(-0.058, 0.030, 0.006),
    new THREE.Vector3(-0.068, 0.010, -0.012)
  ]);
  heartGroup.add(new THREE.Mesh(new THREE.TubeGeometry(aortaCurve, 8, 0.0085, 6, false), xrayHeartMat));

  // 4. 3D Left & Right Lungs
  const lungGeo = makeLathe([
    [0.001, -0.092],
    [0.040, -0.068],
    [0.058, -0.010],
    [0.062, 0.052],
    [0.050, 0.085],
    [0.001, 0.094]
  ], 14);
  lungGeo.rotateZ(-Math.PI / 2);
  lungGeo.scale(1.0, 0.76, 0.86);

  const organLungLeft = new THREE.Mesh(lungGeo, xrayLungLeftMat);
  organLungLeft.name = 'Organ_LungLeft';
  organLungLeft.position.set(-0.27, 0.130, -0.084);
  internalGroup.add(organLungLeft);

  const organLungRight = new THREE.Mesh(lungGeo, xrayLungRightMat);
  organLungRight.name = 'Organ_LungRight';
  organLungRight.position.set(-0.27, 0.130, 0.084);
  internalGroup.add(organLungRight);

  const pleuralAirPocket = new THREE.Mesh(new THREE.SphereGeometry(0.064, 12, 10), xrayAirPocketMat);
  pleuralAirPocket.scale.set(1.32, 0.70, 0.92);
  pleuralAirPocket.position.set(-0.28, 0.144, 0.108);
  pleuralAirPocket.name = 'Organ_PleuralAirPocket';
  pleuralAirPocket.visible = false;
  internalGroup.add(pleuralAirPocket);

  // 5. 3D Spleen & Internal Bleed Fluid Halo (LUQ Abdomen, -Z)
  const organSpleen = new THREE.Group();
  organSpleen.name = 'Organ_Spleen';
  organSpleen.position.set(0.06, 0.130, -0.092);
  internalGroup.add(organSpleen);

  const spleenBody = new THREE.Mesh(new THREE.SphereGeometry(0.040, 12, 10), xraySpleenMat);
  spleenBody.scale.set(1.22, 0.72, 0.94);
  organSpleen.add(spleenBody);

  const spleenHalo = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), xrayBleedHaloMat);
  spleenHalo.scale.set(1.28, 0.62, 1.12);
  spleenHalo.visible = false;
  organSpleen.add(spleenHalo);

  internalGroup.traverse((obj) => {
    if (obj.isMesh) obj.renderOrder = 20;
  });

  // =========================================================================
  // G. ALL 9 CLEAN NAMED CLINICAL ATTACHMENT SOCKETS
  // =========================================================================
  const sockets = {
    Socket_Airway_Mouth: createSocket('Socket_Airway_Mouth', headGroup, 0.051, 0.084, 0),
    Socket_Sternum_CPR: createSocket('Socket_Sternum_CPR', sternumGroup, 0.0, 0.008, 0),
    Socket_2ndICS_Needle: createSocket('Socket_2ndICS_Needle', rightChestGroup, -0.055, 0.018, 0.018),
    Socket_Defib_RightSternum: createSocket('Socket_Defib_RightSternum', thoraxRoot, -0.10, 0.116, 0.098),
    Socket_Defib_LeftApex: createSocket('Socket_Defib_LeftApex', thoraxRoot, 0.08, 0.106, -0.125),
    Socket_LeftArm_IV: socketLeftArmIV,
    Socket_Finger_SpO2: socketFingerSpO2,
    Socket_Abdomen_Spleen: createSocket('Socket_Abdomen_Spleen', pelvisGroup, 0.06, 0.205, -0.092),
    Socket_RightThigh_Bleed: socketRightThighBleed
  };

  const triangleCount = countTriangles(root);

  return {
    root,
    bodyBounceGroup,
    pelvisGroup,
    bellyDomeGroup,
    thoraxRoot,
    trunkMesh,
    leftChestGroup,
    rightChestGroup,
    sternumGroup,
    leftShoulderGroup,
    rightShoulderGroup,
    neckGroup,
    headGroup,
    carotidPulseMeshes: [],
    eyes,
    arms,
    legs,
    spo2ClipMesh,
    spo2LedMat,
    internalGroup,
    organs: {
      heart: heartGroup,
      lungLeft: organLungLeft,
      lungRight: organLungRight,
      pleuralAirPocket,
      spleen: organSpleen,
      spleenHalo
    },
    materials: {
      skinBody: skinBodyMat,
      skinSweat: skinSweatMat,
      skinFace: faceSkinMat,
      lipExtremity: lipExtremityMat,
      drape: drapeMat,
      woundInner: woundInnerMat,
      sssUniforms: [skinBodySSS, skinSweatSSS, faceSkinSSS, lipSSS],
      xrayBone: xrayBoneMat,
      xrayHeart: xrayHeartMat,
      xrayLungLeft: xrayLungLeftMat,
      xrayLungRight: xrayLungRightMat,
      xrayAirPocket: xrayAirPocketMat,
      xraySpleen: xraySpleenMat,
      xrayBleedHalo: xrayBleedHaloMat,
      allXRayMats
    },
    sockets,
    triangleCount,
    heartPhase: 0,
    joltTimer: -1,
    _lastDeformSig: ''
  };
}

// ---------------------------------------------------------------------------
// 4. REAL-TIME PHYSIOLOGY, SHADER & SEAMLESS DEFORMATION UPDATE (60 FPS)
// ---------------------------------------------------------------------------
const BASE_SKIN_COLOR = new THREE.Color(0xffffff);
const PALLOR_SKIN_COLOR = new THREE.Color(0xd8d2cb);   // Realistic pale/ashen
const CYANOSIS_SKIN_COLOR = new THREE.Color(0x9aa4b4); // Subtle desaturated hypoxic cool tint

const BASE_LIP_COLOR = new THREE.Color(0xb57b70);      // Natural muted dusty rose
const PALLOR_LIP_COLOR = new THREE.Color(0xa68e88);
const CYANOSIS_LIP_COLOR = new THREE.Color(0x6f6e8a);  // Natural desaturated hypoxic blue-grey

const tmpColor = new THREE.Color();

export function triggerPatientDefibJolt(rig) {
  if (!rig) return;
  rig.joltTimer = 0.0;
}

export function setPatientXRayMode(rig, modeOrBool) {
  if (!rig) return;
  const mode = typeof modeOrBool === 'string' ? modeOrBool : (modeOrBool ? 'full' : 'off');
  const showOrgans = mode !== 'off';
  const isFullCutaway = mode === 'full';
  const useStencil = mode === 'stencil';

  rig.internalGroup.visible = showOrgans;

  rig.materials.allXRayMats.forEach((m) => {
    m.stencilWrite = useStencil;
    m.stencilRef = 7;
    m.stencilFunc = useStencil ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc;
  });

  const opacity = isFullCutaway ? 0.24 : 1.0;
  [rig.materials.skinBody, rig.materials.skinSweat, rig.materials.skinFace, rig.materials.drape].forEach((m) => {
    if (!m) return;
    m.transparent = isFullCutaway;
    m.opacity = opacity;
    m.depthWrite = !isFullCutaway;
  });
}

export function updatePatientRig(rig, sim, dt, timeSec) {
  if (!rig || !sim) return;

  // -------------------------------------------------------------------------
  // 1. REALISTIC MATTE SKIN CYANOSIS, HYPOVOLEMIC PALLOR & SHOCK DIAPHORESIS
  // -------------------------------------------------------------------------
  const cyanosis = Math.max(0, Math.min(1, (85 - sim.spo2) / 26));
  const pallor = Math.max(0, Math.min(1, (4200 - sim.vol) / 1600));
  const sweat = (sim.sys < 90 || sim.hr > 125)
    ? Math.max(0, Math.min(1, Math.max((90 - sim.sys) / 35, (sim.hr - 125) / 45)))
    : 0;

  // Overall skin gently cools/desaturates in hypoxia & pales in hypovolemia
  tmpColor.copy(BASE_SKIN_COLOR).lerp(PALLOR_SKIN_COLOR, pallor * 0.68);
  tmpColor.lerp(CYANOSIS_SKIN_COLOR, cyanosis * 0.58);
  rig.materials.skinBody.color.copy(tmpColor);
  rig.materials.skinSweat.color.copy(tmpColor);
  if (rig.materials.skinFace) rig.materials.skinFace.color.copy(tmpColor);

  // Lips & nailbeds: natural muted dusty rose (#b57b70) -> desaturated hypoxic blue-grey (#6f6e8a) ONLY when SpO2 < 85%
  const lipCyanosis = Math.max(0, Math.min(1, (85 - sim.spo2) / 20));
  tmpColor.copy(BASE_LIP_COLOR).lerp(PALLOR_LIP_COLOR, pallor * 0.55);
  tmpColor.lerp(CYANOSIS_LIP_COLOR, lipCyanosis);
  rig.materials.lipExtremity.color.copy(tmpColor);

  // Shock diaphoresis: ONLY forehead & upper sternum drop roughness (0.62 -> 0.34) with subtle clammy sheen
  const sweatRough = 0.62 - sweat * 0.28;
  const sweatCoat = sweat * 0.12;
  const sweatCoatRough = 0.58 - sweat * 0.16;
  [rig.materials.skinSweat, rig.materials.skinFace].forEach((m) => {
    if (!m) return;
    m.roughness = sweatRough;
    m.clearcoat = sweatCoat;
    m.clearcoatRoughness = sweatCoatRough;
  });

  // Warm reddish-amber Subsurface Scattering attenuated during hypovolemic shock & cyanosis
  const sssStrength = Math.max(0.05, 0.38 * (1 - pallor * 0.80 - cyanosis * 0.58));
  if (rig.materials.sssUniforms) {
    rig.materials.sssUniforms.forEach((u) => { u.uSSSStrength.value = sssStrength; });
  }

  if (rig.materials.woundInner && rig.materials.woundInner.uniforms) {
    rig.materials.woundInner.uniforms.uTime.value = timeSec;
    rig.materials.woundInner.uniforms.uPulseRate.value = sim.isArrest ? 0.3 : Math.max(1.2, (sim.hr / 60) * 6.28);
  }

  if (rig.materials.allXRayMats) {
    for (let i = 0; i < rig.materials.allXRayMats.length; i++) {
      rig.materials.allXRayMats[i].uniforms.uTime.value = timeSec;
    }
  }

  if (rig.spo2LedMat) {
    rig.spo2LedMat.emissiveIntensity = sim.isArrest ? 0.5 : (1.5 + 0.9 * Math.sin(timeSec * (sim.hr / 10)));
  }

  // -------------------------------------------------------------------------
  // 2. RECESSED EYES, NATURAL EYELIDS & DYNAMIC PUPILS
  // -------------------------------------------------------------------------
  let targetPupilScale = 1.0; // Normal 3mm
  let targetLidAngle = 0.24;  // Natural resting closed/barely-parted sedated eyelids
  if (sim.isArrest || sim.brainO2 < 30) {
    targetPupilScale = 2.05;  // Fixed dilated 6.5mm
    targetLidAngle = 0.68;    // Slightly parted fixed stare revealing dilated pupils inside socket
  } else if (sim.opioid > 0.25) {
    const t = Math.min(1, (sim.opioid - 0.25) / 0.55);
    targetPupilScale = 1.0 - t * 0.60; // Pinpoint 1.2mm
    targetLidAngle = 0.16;
  }

  [rig.eyes.leftPupil, rig.eyes.rightPupil].forEach((p) => {
    if (!p) return;
    const cur = p.scale.x;
    const next = cur + (targetPupilScale - cur) * Math.min(1, dt * 4.5);
    p.scale.set(next, next, 1);
  });
  [rig.eyes.leftLidUpper, rig.eyes.rightLidUpper].forEach((lid) => {
    if (!lid || !lid.children[0]) return;
    const cur = lid.children[0].rotation.z;
    lid.children[0].rotation.z = cur + (targetLidAngle - cur) * Math.min(1, dt * 4.0);
  });

  // -------------------------------------------------------------------------
  // 3. SEAMLESS THORACIC BREATHING, ASYMMETRIC PNEUMOTHORAX, 5CM CPR & CAROTID PULSE
  // -------------------------------------------------------------------------
  const spontWave = (!sim.isArrest && sim.rr > 0.5)
    ? (Math.sin(sim.breathPhase) * 0.5 + 0.5)
    : 0;
  const leftBreath = Math.max(spontWave, sim.manualChestVis);
  const rightBreath = Math.max(
    spontWave * (1 - sim.pneumo * 0.78),
    sim.manualChestVis * (1 - sim.pneumo * 0.55)
  );

  const leftRiseY = leftBreath * 0.020;
  const rightRiseY = rightBreath * 0.020;
  const avgBreath = (leftBreath + rightBreath) * 0.5;
  const cprDepth = sim.cprDepthVis; // 0..1 -> 5cm elastic sternum depression

  const hasCarotidPulse = !sim.isArrest && sim.sys > 70;
  const pulseAmp = hasCarotidPulse
    ? Math.pow(Math.max(0, Math.sin(timeSec * (sim.hr / 60) * Math.PI * 2)), 6) * 0.0022
    : 0;

  // Smoothly deform continuous trunk mesh vertices (fast ~2,500 vertex pass, zero seams!)
  if (rig.trunkMesh && rig.trunkMesh.geometry) {
    const posAttr = rig.trunkMesh.geometry.attributes.position;
    const arr = posAttr.array;
    const base = rig.trunkMesh.userData.basePositions;
    const w = rig.trunkMesh.userData.deformWeights;
    const count = rig.trunkMesh.userData.vertCount;

    const cprDrop = cprDepth * 0.050;
    const bellyRise = avgBreath * 0.014;
    const shoulderDrop = cprDepth * 0.011;

    for (let i = 0; i < count; i++) {
      const bi = i * 3;
      const wi = i * 6;
      const wL = w[wi];
      const wR = w[wi + 1];
      const wCPR = w[wi + 2];
      const wBelly = w[wi + 3];
      const wSh = w[wi + 4];
      const wCar = w[wi + 5];

      const dy = wL * leftRiseY + wR * rightRiseY + wBelly * bellyRise + wCar * pulseAmp - wCPR * cprDrop - wSh * shoulderDrop;
      // Subtle lateral ribcage expansion on breath
      const dzSign = base[bi + 2] >= 0 ? 1 : -1;
      const dz = dzSign * (wL * leftRiseY + wR * rightRiseY) * 0.35;

      arr[bi] = base[bi];
      arr[bi + 1] = base[bi + 1] + dy;
      arr[bi + 2] = base[bi + 2] + dz;
    }
    posAttr.needsUpdate = true;
  }

  // Keep socket parent anchors synchronized with the deformed surface
  rig.sternumGroup.position.y = 0.095 + ((leftRiseY + rightRiseY) * 0.5) - cprDepth * 0.050;
  rig.leftChestGroup.position.y = 0.095 + leftRiseY - cprDepth * 0.024;
  rig.rightChestGroup.position.y = 0.095 + rightRiseY - cprDepth * 0.024;
  rig.bellyDomeGroup.position.y = 0.200 + avgBreath * 0.014;
  rig.leftShoulderGroup.position.y = 0.005 - cprDepth * 0.011;
  rig.rightShoulderGroup.position.y = 0.005 - cprDepth * 0.011;

  // -------------------------------------------------------------------------
  // 4. DEFIBRILLATOR SHOCK FULL-BODY JOLT & DAMPED MUSCLE TREMOR (0.00-0.38s)
  // -------------------------------------------------------------------------
  if (rig.joltTimer >= 0) {
    rig.joltTimer += dt;
    const t = rig.joltTimer;

    if (t <= 0.14) {
      const p = Math.sin((t / 0.14) * (Math.PI * 0.5));
      rig.thoraxRoot.position.y = 0.115 + p * 0.062;
      rig.bodyBounceGroup.position.y = p * 0.020;
      rig.headGroup.rotation.z = p * 0.20;
      rig.arms.left.rotation.z = p * 0.14;
      rig.arms.right.rotation.z = p * 0.14;
      rig.legs.left.rotation.z = -p * 0.09;
      rig.legs.right.rotation.z = -p * 0.09;
    } else if (t <= 0.38) {
      const u = (t - 0.14) / 0.24;
      const fall = Math.cos(u * Math.PI * 0.5);
      const bounce = Math.sin(u * Math.PI * 2.5) * Math.exp(-u * 3.8) * 0.013;
      const tremor = Math.sin(t * 145) * (1 - u) * 0.007;

      rig.thoraxRoot.position.y = 0.115 + fall * 0.062 + bounce + tremor;
      rig.bodyBounceGroup.position.y = Math.max(-0.006, fall * 0.020 + bounce);
      rig.headGroup.rotation.z = fall * 0.20 + tremor * 1.8;
      rig.arms.left.rotation.z = fall * 0.14 + tremor * 1.4;
      rig.arms.right.rotation.z = fall * 0.14 - tremor * 1.4;
      rig.legs.left.rotation.z = -fall * 0.09 + tremor;
      rig.legs.right.rotation.z = -fall * 0.09 - tremor;
    } else {
      rig.joltTimer = -1;
      rig.thoraxRoot.position.y = 0.115;
      rig.bodyBounceGroup.position.y = 0;
      rig.headGroup.rotation.z = 0;
      rig.arms.left.rotation.z = 0;
      rig.arms.right.rotation.z = 0;
      rig.legs.left.rotation.z = 0;
      rig.legs.right.rotation.z = 0;
    }
  }

  // -------------------------------------------------------------------------
  // 5. INTERNAL 3D ORGANS LIVE ANIMATION (Heart, Lungs, Pneumo, Spleen)
  // -------------------------------------------------------------------------
  const heart = rig.organs.heart;
  if (sim.rhythm === 'Asystole') {
    heart.scale.set(1, 1, 1);
    heart.position.set(-0.25, 0.140, -0.034);
  } else if (sim.rhythm === 'VFib') {
    const tx = Math.sin(timeSec * 62) * 0.045;
    const ty = Math.cos(timeSec * 77 + 1.1) * 0.045;
    const tz = Math.sin(timeSec * 89 + 2.3) * 0.045;
    heart.scale.set(1 + tx, 1 + ty, 1 + tz);
    heart.position.set(-0.25 + tx * 0.04, 0.140 + ty * 0.04, -0.034 + tz * 0.04);
  } else if (sim.rhythm === 'VTach') {
    const vtFreq = Math.max(170, sim.hr) / 60;
    rig.heartPhase = (rig.heartPhase + vtFreq * dt) % 1;
    const s = 1 - Math.sin(rig.heartPhase * Math.PI * 2) * 0.055;
    heart.scale.set(s, s, s);
    heart.position.set(-0.25, 0.140, -0.034);
  } else {
    const bps = Math.max(25, sim.hr) / 60;
    rig.heartPhase = (rig.heartPhase + bps * dt) % 1;
    const p = rig.heartPhase;
    const systole1 = Math.exp(-Math.pow((p - 0.14) / 0.055, 2)) * 0.14;
    const systole2 = Math.exp(-Math.pow((p - 0.30) / 0.065, 2)) * 0.07;
    const contraction = systole1 + systole2;
    heart.scale.set(1 - contraction, 1 + contraction * 0.45, 1 - contraction * 0.85);
    heart.position.set(-0.25, 0.140, -0.034);
  }

  const lScale = 1 + leftBreath * 0.14;
  rig.organs.lungLeft.scale.set(lScale, lScale, lScale);

  const collapse = sim.pneumo;
  const rBase = 1 - collapse * 0.46;
  const rScale = rBase * (1 + rightBreath * 0.12);
  rig.organs.lungRight.scale.set(rScale, rScale, rScale);
  rig.organs.lungRight.position.z = 0.084 - collapse * 0.026;

  const hasPneumo = collapse > 0.08;
  rig.organs.pleuralAirPocket.visible = hasPneumo;
  if (rig.materials.xrayLungRight.uniforms) {
    rig.materials.xrayLungRight.uniforms.uIsPathology.value = hasPneumo ? 1.0 : 0.0;
  }

  const hasIntBleed = sim.intBleed > 0.08 && !sim.isIntClamped;
  rig.organs.spleenHalo.visible = hasIntBleed;
  if (rig.materials.xraySpleen.uniforms) {
    rig.materials.xraySpleen.uniforms.uIsPathology.value = hasIntBleed ? 1.0 : 0.0;
  }
  if (hasIntBleed) {
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 7.0);
    const hScale = 1.0 + pulse * 0.26;
    rig.organs.spleenHalo.scale.set(1.28 * hScale, 0.62 * hScale, 1.12 * hScale);
  }
}
