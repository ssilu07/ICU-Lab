/**
 * Offline sculptor for the ICU Lab patient.
 *
 * The whole body is ONE smooth-blended signed distance field, so neck/shoulder/hip/wrist/ankle
 * joins have no seams. It is polygonised at several densities (face & hands fine, trunk coarse)
 * and written to ../patientBodyData.js as quantised base64. Run:  node tools/bakePatient.mjs
 *
 * Space: bodyBounceGroup metres. x = head -> feet, y = up (0 = mattress), z = patient's right (+).
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// ---------- maths ----------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const G = (dx, sx, dy, sy) => Math.exp(-0.5 * ((dx / sx) ** 2 + (dy / sy) ** 2));
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

function ell(x, y, z, c, r) {
  const px = x - c[0], py = y - c[1], pz = z - c[2];
  const k0 = len3(px / r[0], py / r[1], pz / r[2]);
  const k1 = len3(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2]));
  return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
}
function cap(x, y, z, a, b, ra, rb) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return len3(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
}
function spline(knots, x, out) {
  let k = 0;
  while (k < knots.length - 2 && x > knots[k + 1][0]) k++;
  const a = knots[Math.max(0, k - 1)], b = knots[k], c = knots[k + 1], d = knots[Math.min(knots.length - 1, k + 2)];
  const h = c[0] - b[0], t = clamp((x - b[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
  for (let i = 1; i < b.length; i++) {
    const m0 = c[0] === a[0] ? 0 : ((c[i] - a[i]) / (c[0] - a[0])) * h;
    const m1 = d[0] === b[0] ? 0 : ((d[i] - b[i]) / (d[0] - b[0])) * h;
    out[i - 1] = (2 * t3 - 3 * t2 + 1) * b[i] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * c[i] + (t3 - t2) * m1;
  }
  return out;
}

// ---------- trunk ----------
//            x     halfW  front  back   cy
const TRUNK = [
  [-0.640, 0.048, 0.044, 0.046, 0.104],
  [-0.590, 0.052, 0.050, 0.048, 0.106],
  [-0.540, 0.055, 0.053, 0.052, 0.109],
  [-0.500, 0.060, 0.056, 0.056, 0.109],
  [-0.468, 0.086, 0.060, 0.064, 0.106],
  [-0.438, 0.130, 0.072, 0.080, 0.103],
  [-0.395, 0.166, 0.090, 0.090, 0.102],
  [-0.330, 0.172, 0.103, 0.094, 0.102],
  [-0.250, 0.168, 0.105, 0.094, 0.102],
  [-0.160, 0.157, 0.100, 0.091, 0.101],
  [-0.060, 0.144, 0.087, 0.084, 0.100],
  [0.020, 0.143, 0.083, 0.083, 0.100],
  [0.100, 0.156, 0.087, 0.090, 0.101],
  [0.170, 0.168, 0.086, 0.095, 0.102],
  [0.230, 0.160, 0.074, 0.092, 0.101],
  [0.275, 0.120, 0.050, 0.070, 0.100],
  [0.300, 0.060, 0.025, 0.035, 0.100]
];
const _t = [0, 0, 0, 0, 0, 0];
function trunk(x, y, z) {
  const xc = clamp(x, -0.64, 0.30);
  const [hw, f, b, cy] = spline(TRUNK, xc, _t);
  const az = Math.abs(z), ry = y > cy ? f : b, n = 2.0 + 0.55 * ss(-0.47, -0.36, x);
  const q = (Math.pow(az / hw, n) + Math.pow(Math.abs(y - cy) / ry, n)) ** (1 / n);
  let d = (q - 1) * Math.min(hw, ry);
  const over = Math.abs(x - xc);
  if (over > 0) d = Math.hypot(Math.max(d, 0), over);
  const fr = ss(-0.01, 0.05, y - cy);
  if (fr > 0) {
    let h = 0;
    // neck: larynx + sternocleidomastoid straps converging on the sternal notch
    h += 0.0055 * G(x + 0.522, 0.010, z, 0.008) + 0.0025 * G(x + 0.500, 0.020, z, 0.010);
    const sz = 0.013 + 0.036 * ss(-0.462, -0.560, x);
    h += 0.0042 * Math.exp(-0.5 * ((az - sz) / 0.0085) ** 2) * ss(-0.60, -0.55, x) * (1 - ss(-0.468, -0.450, x));
    h -= 0.0080 * G(x + 0.456, 0.012, z, 0.012);
    // clavicle S-curve with hollows above and below
    const cx = -0.440 - 0.012 * Math.sin(clamp((az - 0.015) / 0.15, 0, 1) * Math.PI * 1.1) - 0.006 * ss(0.10, 0.17, az);
    const cm = ss(0.012, 0.030, az) * (1 - ss(0.150, 0.185, az));
    h += 0.0072 * Math.exp(-0.5 * ((x - cx) / 0.0085) ** 2) * cm;
    h -= 0.0060 * G(x - cx + 0.024, 0.011, az - 0.075, 0.034);
    h -= 0.0035 * G(x - cx - 0.022, 0.010, az - 0.120, 0.022);
    // pectorals: flat plate with a defined lower-outer border
    const pLow = -0.262 - 0.028 * ss(0.05, 0.15, az);
    const pec = ss(-0.425, -0.355, x) * (1 - ss(pLow - 0.012, pLow + 0.020, x)) * ss(0.004, 0.034, az) * (1 - ss(0.140, 0.180, az));
    h += 0.0115 * pec;
    h -= 0.0040 * G(x + 0.330, 0.075, z, 0.009);
    // nipples
    h += 0.0028 * G(x + 0.292, 0.0034, az - 0.103, 0.0034) + 0.0010 * G(x + 0.292, 0.010, az - 0.103, 0.010);
    // ribs show faintly at the flank; costal arch; epigastric hollow
    const ribM = ss(0.075, 0.125, az) * ss(-0.270, -0.225, x) * (1 - ss(-0.100, -0.060, x));
    h += 0.0011 * ribM * Math.sin((x + az * 0.55) * (Math.PI * 2 / 0.031));
    const archX = -0.195 + 0.95 * Math.max(0, az - 0.012);
    h += 0.0042 * Math.exp(-0.5 * ((x - archX) / 0.012) ** 2) * ss(0.012, 0.035, az) * (1 - ss(0.095, 0.130, az));
    h -= 0.0045 * G(x + 0.160, 0.028, z, 0.030);
    // rectus abdominis, linea alba, tendinous bands, navel
    const ab = ss(-0.165, -0.110, x) * (1 - ss(0.110, 0.170, x));
    h += 0.0040 * ab * Math.exp(-0.5 * ((az - 0.034) / 0.019) ** 2);
    h -= 0.0024 * ab * Math.exp(-0.5 * (z / 0.0055) ** 2);
    h -= 0.0024 * ab * Math.exp(-0.5 * ((az - 0.071) / 0.009) ** 2);
    for (const bx of [-0.108, -0.056, -0.006]) h -= 0.0019 * G(x - bx, 0.0055, az - 0.032, 0.020);
    h -= 0.0130 * G(x - 0.022, 0.0075, z, 0.0060);
    h += 0.0022 * G(x - 0.022, 0.017, z, 0.015);
    // iliac crest + inguinal crease
    h += 0.0070 * G(x - 0.105, 0.018, az - 0.122, 0.015);
    d -= h * fr;
  }
  return d;
}

// ---------- limbs (evaluated on the +z side, mirrored) ----------
const ARM = [
  [-0.425, 0.104, 0.190, 0.054, 0.047],
  [-0.395, 0.102, 0.203, 0.057, 0.050],
  [-0.345, 0.096, 0.220, 0.053, 0.048],
  [-0.270, 0.086, 0.235, 0.047, 0.042],
  [-0.200, 0.076, 0.247, 0.043, 0.039],
  [-0.145, 0.068, 0.255, 0.037, 0.041],
  [-0.095, 0.063, 0.263, 0.038, 0.047],
  [-0.030, 0.057, 0.273, 0.035, 0.043],
  [0.040, 0.049, 0.283, 0.027, 0.034],
  [0.100, 0.043, 0.290, 0.0195, 0.0275],
  [0.135, 0.041, 0.293, 0.0170, 0.0260]
];
const LEG = [
  [0.120, 0.104, 0.088, 0.086, 0.080],
  [0.200, 0.104, 0.097, 0.090, 0.086],
  [0.280, 0.100, 0.103, 0.085, 0.083],
  [0.360, 0.092, 0.107, 0.076, 0.073],
  [0.440, 0.083, 0.110, 0.064, 0.060],
  [0.510, 0.076, 0.112, 0.057, 0.054],
  [0.565, 0.070, 0.113, 0.052, 0.050],
  [0.630, 0.064, 0.115, 0.056, 0.055],
  [0.700, 0.060, 0.117, 0.052, 0.050],
  [0.780, 0.059, 0.118, 0.040, 0.037],
  [0.850, 0.061, 0.119, 0.033, 0.030],
  [0.900, 0.062, 0.120, 0.033, 0.031]
];
function tube(knots, x, y, z, disp) {
  const x0 = knots[0][0], x1 = knots[knots.length - 1][0], xc = clamp(x, x0, x1);
  const [cy, cz, ry, rz] = spline(knots, xc, _t);
  const u = (y - cy) / ry, v = (z - cz) / rz;
  const m = Math.min(ry, rz), d = (Math.hypot(u, v, (x - xc) / (m * 0.8)) - 1) * m;   // ellipsoidal ends
  const l = Math.hypot(u, v) || 1;
  return d - disp(x, u / l, v / l); // u = up, v = lateral
}
const ang = (u, v, a, w) => { let q = Math.atan2(v, u) - a; q = Math.atan2(Math.sin(q), Math.cos(q)); return Math.exp(-0.5 * (q / w) ** 2); };
const X = (x, c, s) => Math.exp(-0.5 * ((x - c) / s) ** 2);
function armDisp(x, u, v) {
  let h = 0;
  h += 0.0060 * X(x, -0.385, 0.036) * ang(u, v, 0.9, 0.55);        // deltoid
  h -= 0.0035 * X(x, -0.318, 0.018) * ang(u, v, 1.0, 0.45);        // deltoid insertion
  h += 0.0070 * X(x, -0.250, 0.040) * ang(u, v, 0.1, 0.55);        // biceps
  h -= 0.0028 * X(x, -0.250, 0.055) * ang(u, v, 1.15, 0.22);       // bicipital groove
  h -= 0.0050 * X(x, -0.158, 0.014) * ang(u, v, 0.0, 0.50);        // cubital fossa
  h += 0.0050 * X(x, -0.090, 0.040) * ang(u, v, 1.05, 0.45);       // brachioradialis
  h += 0.0035 * X(x, -0.085, 0.035) * ang(u, v, -1.2, 0.45);       // flexor mass
  h += 0.0030 * X(x, 0.122, 0.008) * ang(u, v, 0.85, 0.35);        // ulnar styloid
  return h;
}
function legDisp(x, u, v) {
  let h = 0;
  h += 0.0050 * X(x, 0.330, 0.070) * ang(u, v, 0.0, 0.40);         // rectus femoris
  h += 0.0045 * X(x, 0.370, 0.055) * ang(u, v, 0.95, 0.35);        // vastus lateralis
  h += 0.0075 * X(x, 0.448, 0.026) * ang(u, v, -0.80, 0.36);       // vastus medialis teardrop
  h -= 0.0045 * X(x, 0.482, 0.012) * ang(u, v, 0.0, 0.9);          // suprapatellar dip
  h += 0.0105 * X(x, 0.515, 0.017) * ang(u, v, 0.05, 0.40);        // patella
  h -= 0.0045 * X(x, 0.522, 0.020) * (ang(u, v, 0.85, 0.22) + ang(u, v, -0.75, 0.22));
  h += 0.0050 * X(x, 0.562, 0.011) * ang(u, v, 0.05, 0.24);        // tibial tuberosity
  h += 0.0030 * X(x, 0.690, 0.090) * ang(u, v, -0.10, 0.17);       // shin crest
  h += 0.0060 * X(x, 0.640, 0.045) * ang(u, v, -1.65, 0.50);       // medial gastrocnemius
  h += 0.0040 * X(x, 0.625, 0.045) * ang(u, v, 1.75, 0.45);        // lateral gastrocnemius
  return h;
}

// ---------- hand (local: x to fingertips, y dorsal, z lateral; thumb is medial = -z) ----------
export const HAND = { origin: [0.135, 0.0405, 0.2925], pitch: -0.055, yaw: 0.05 };
const dir = (pitch, yaw) => [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)];
const add = (a, d, l) => [a[0] + d[0] * l, a[1] + d[1] * l, a[2] + d[2] * l];
//             knuckle                      len    yaw    curl           radii
const FING = [
  { k: [0.088, 0.0035, -0.0265], l: 0.071, y: -0.07, c: [-0.10, -0.42, -0.62], r: [0.0098, 0.0089, 0.0081, 0.0070] },
  { k: [0.0925, 0.0050, -0.0050], l: 0.079, y: -0.01, c: [-0.14, -0.50, -0.72], r: [0.0100, 0.0091, 0.0083, 0.0071] },
  { k: [0.0875, 0.0035, 0.0155], l: 0.073, y: 0.05, c: [-0.16, -0.55, -0.78], r: [0.0095, 0.0086, 0.0078, 0.0067] },
  { k: [0.0790, 0.0005, 0.0340], l: 0.057, y: 0.13, c: [-0.14, -0.50, -0.72], r: [0.0085, 0.0076, 0.0069, 0.0060] }
].map((f) => {
  const pts = [f.k], dirs = [];
  [0.46, 0.30, 0.24].forEach((s, i) => { const d = dir(f.c[i], f.y); dirs.push(d); pts.push(add(pts[i], d, f.l * s)); });
  return { ...f, pts, dirs };
});
const THUMB = { pts: [[0.022, -0.006, -0.018], [0.053, -0.010, -0.045], [0.083, -0.013, -0.057], [0.106, -0.016, -0.060]], r: [0.0150, 0.0118, 0.0103, 0.0082] };
function hand(x, y, z) {
  let d = smin(cap(x, y, z, [-0.03, 0, 0], [0.012, 0, 0], 0.0175, 0.0165), 1, 0.01);
  d = smin(ell(x, y, z, [-0.015, 0, 0], [0.040, 0.0180, 0.0270]), ell(x, y, z, [0.030, -0.002, 0.002], [0.040, 0.0155, 0.0310]), 0.016);
  for (const f of FING) {
    const base = [0.010, 0.000, f.k[2] * 0.55];
    d = smin(d, cap(x, y, z, base, [f.k[0] - 0.004, f.k[1] - 0.0025, f.k[2]], 0.0135, 0.0105), 0.012);
  }
  d = smin(d, cap(x, y, z, [0.020, -0.009, 0.022], [0.066, -0.009, 0.034], 0.0125, 0.0095), 0.012); // hypothenar
  // knuckles + extensor tendons
  for (const f of FING) {
    d -= 0.0022 * Math.exp(-0.5 * (((x - f.k[0] + 0.001) / 0.0065) ** 2 + ((z - f.k[2]) / 0.0055) ** 2)) * ss(-0.002, 0.008, y);
    const t = clamp((x - 0.010) / (f.k[0] - 0.010), 0, 1), tz = f.k[2] * (0.40 + 0.60 * t);
    d -= 0.0011 * Math.exp(-0.5 * ((z - tz) / 0.0022) ** 2) * ss(0.02, 0.045, x) * (1 - ss(f.k[0] - 0.02, f.k[0] - 0.004, x)) * ss(0, 0.007, y);
  }
  let fd = 1;
  for (const f of FING) {
    let q = 1;
    for (let i = 0; i < 3; i++) q = smin(q, cap(x, y, z, f.pts[i], f.pts[i + 1], f.r[i], f.r[i + 1]), 0.004);
    for (let i = 1; i < 3; i++) { const p = f.pts[i]; q -= 0.0007 * Math.exp(-((x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2) / (2 * 0.0062 ** 2)); }
    fd = Math.min(fd, q);
  }
  d = smin(d, fd, 0.0075);
  let th = 1;
  for (let i = 0; i < 3; i++) th = smin(th, cap(x, y, z, THUMB.pts[i], THUMB.pts[i + 1], THUMB.r[i], THUMB.r[i + 1]), 0.005);
  return smin(d, th, 0.013);
}
const hc = Math.cos(HAND.pitch), hs = Math.sin(HAND.pitch), yc = Math.cos(HAND.yaw), ys = Math.sin(HAND.yaw);
export function handLocal(x, y, z) {
  const px = x - HAND.origin[0], py = y - HAND.origin[1], pz = z - HAND.origin[2];
  const ax = px * yc + pz * ys, az = -px * ys + pz * yc;
  return [ax * hc + py * hs, -ax * hs + py * hc, az];
}
function handWorld(p) {
  const ax = p[0] * hc - p[1] * hs, y = p[0] * hs + p[1] * hc;
  return [HAND.origin[0] + ax * yc - p[2] * ys, HAND.origin[1] + y, HAND.origin[2] + ax * ys + p[2] * yc];
}
const handDirW = (d) => { const a = handWorld(d), o = HAND.origin; return [a[0] - o[0], a[1] - o[1], a[2] - o[2]]; };

// ---------- foot (local: a = down the leg, l = to toes, m = medial) ----------
const FOOT = { origin: [0.900, 0.062, 0.120], plantar: 0.40, splay: 0.34 };
const pc = Math.cos(FOOT.plantar), ps = Math.sin(FOOT.plantar), sc = Math.cos(FOOT.splay), sn = Math.sin(FOOT.splay);
function footLocal(x, y, z) {
  const px = x - FOOT.origin[0], py = y - FOOT.origin[1], pz = z - FOOT.origin[2];
  const u = py * sc + pz * sn, m = -(-py * sn + pz * sc);     // roll outwards about the leg axis
  return [px * pc - u * ps, px * ps + u * pc, m];              // plantar-flexed
}
function footWorld(p) {
  const px = p[0] * pc + p[1] * ps, u = -p[0] * ps + p[1] * pc, w = -p[2];
  return [FOOT.origin[0] + px, FOOT.origin[1] + u * sc - w * sn, FOOT.origin[2] + u * sn + w * sc];
}
const footDirW = (d) => { const a = footWorld(d), o = FOOT.origin; return [a[0] - o[0], a[1] - o[1], a[2] - o[2]]; };
const MT = [[0.052, 0.122, 0.026, 0.0165], [0.049, 0.128, 0.008, 0.0125], [0.051, 0.122, -0.006, 0.0120], [0.054, 0.113, -0.019, 0.0115], [0.057, 0.102, -0.031, 0.0120]];
const TOE = [[0.056, 0.172, 0.023, 0.0135, 0.0128], [0.056, 0.172, 0.0055, 0.0090, 0.0083], [0.058, 0.163, -0.0085, 0.0086, 0.0079], [0.060, 0.150, -0.0215, 0.0083, 0.0076], [0.062, 0.134, -0.0335, 0.0083, 0.0074]];
function foot(x, y, z) {
  let d = ell(x, y, z, [0.040, -0.030, 0.0], [0.034, 0.031, 0.029]);                       // heel
  d = smin(d, cap(x, y, z, [-0.030, -0.002, 0], [0.018, 0.002, 0], 0.0315, 0.0330), 0.022);  // ankle
  d = smin(d, cap(x, y, z, [-0.090, -0.020, 0], [0.020, -0.040, 0], 0.0120, 0.0130), 0.018); // Achilles
  d = smin(d, cap(x, y, z, [0.018, 0.010, 0.004], [0.044, 0.075, 0.004], 0.0310, 0.0195), 0.022); // instep
  d = smin(d, cap(x, y, z, [0.048, -0.010, -0.014], [0.057, 0.090, -0.027], 0.0170, 0.0140), 0.018); // lateral sole
  for (const m of MT) d = smin(d, cap(x, y, z, [0.036, 0.055, m[2] * 0.55], m, 0.0165, m[3]), 0.012);
  d = smax(d, -ell(x, y, z, [0.086, 0.045, 0.030], [0.026, 0.050, 0.026]), 0.018);           // arch
  d = smin(d, ell(x, y, z, [-0.004, 0.004, 0.030], [0.013, 0.012, 0.0085]), 0.010);          // medial malleolus
  d = smin(d, ell(x, y, z, [0.006, -0.006, -0.031], [0.013, 0.011, 0.0080]), 0.010);         // lateral malleolus
  let td = 1;
  TOE.forEach((t, i) => {
    const m = MT[i], q = smin(cap(x, y, z, [m[0] + 0.001, m[1], m[2]], [t[0] - 0.004, (m[1] + t[1]) / 2 + 0.004, (m[2] + t[2]) / 2], t[3] * 1.02, t[3] * 0.94),
      cap(x, y, z, [t[0] - 0.004, (m[1] + t[1]) / 2 + 0.004, (m[2] + t[2]) / 2], t, t[3] * 0.94, t[4]), 0.004);
    td = Math.min(td, q);
  });
  return smin(d, td, 0.007);
}

// ---------- head (local origin = headGroup) ----------
export const HEAD = [-0.648, 0.131, 0];
const EYE = [-0.0040, 0.0670, 0.0315], EYE_R = 0.0120, LID_R = 0.0137;
const lidTop = (u) => -0.0046 * Math.sqrt(Math.max(0, 1 - u * u)) - 0.0003, lidBot = (u) => 0.0037 * Math.sqrt(Math.max(0, 1 - u * u));
function head(x, y, zs) {
  const z = Math.abs(zs);
  let d = ell(x, y, z, [-0.029, -0.011, 0], [0.093, 0.098, 0.0765]);
  d = smin(d, ell(x, y, z, [-0.045, 0.030, 0], [0.055, 0.056, 0.060]), 0.030);             // frontal bone
  d = smin(d, ell(x, y, z, [0.012, 0.018, 0], [0.066, 0.066, 0.061]), 0.020);
  d = smin(d, ell(x, y, z, [0.046, 0.030, 0], [0.044, 0.054, 0.042]), 0.020);              // maxilla
  d = smin(d, cap(x, y, z, [0.004, -0.016, 0.0590], [0.050, -0.012, 0.0490], 0.0120, 0.0125), 0.020); // ramus
  d = smin(d, cap(x, y, z, [0.050, -0.012, 0.0490], [0.088, 0.058, 0.0130], 0.0125, 0.0140), 0.016);  // mandible
  d = smin(d, ell(x, y, z, [0.0880, 0.0660, 0], [0.0150, 0.0160, 0.0190]), 0.012);          // chin
  d = smin(d, ell(x, y, z, [0.058, 0.012, 0], [0.038, 0.052, 0.040]), 0.018);              // floor of mouth
  d = smin(d, ell(x, y, z, [0.017, 0.053, 0.0450], [0.0150, 0.0170, 0.0190]), 0.020);      // zygoma
  d += 0.0030 * G(x - 0.050, 0.016, z - 0.046, 0.012) * ss(0.02, 0.05, y);                  // sub-cheek hollow
  d += 0.0030 * G(x + 0.040, 0.020, z - 0.068, 0.010) * ss(0.0, 0.03, y);                   // temple
  d = smin(d, cap(x, y, z, [-0.0260, 0.0800, 0.012], [-0.0225, 0.0660, 0.0490], 0.0078, 0.0070), 0.015); // brow ridge
  d = smax(d, -ell(x, y, z, [-0.0040, 0.0930, 0.0325], [0.0135, 0.0165, 0.0185]), 0.013);   // orbit
  // nose
  d = smin(d, cap(x, y, z, [-0.0190, 0.0840, 0], [0.0060, 0.0935, 0], 0.0062, 0.0066), 0.011);
  d = smin(d, cap(x, y, z, [0.0060, 0.0935, 0], [0.0300, 0.1040, 0], 0.0066, 0.0088), 0.010);
  d = smin(d, ell(x, y, z, [0.0335, 0.0925, 0.0108], [0.0078, 0.0095, 0.0062]), 0.006);     // ala
  d = smin(d, cap(x, y, z, [0.0350, 0.0985, 0], [0.0400, 0.0860, 0], 0.0040, 0.0040), 0.005); // columella
  d += 0.0014 * G(x - 0.0300, 0.0050, z - 0.0178, 0.0022) * ss(0.075, 0.085, y);
  d = smax(d, -ell(x, y, z, [0.0420, 0.0945, 0.0066], [0.0060, 0.0058, 0.0032]), 0.003);    // nostril
  // nasolabial fold, philtrum
  { const t = clamp((x - 0.032) / 0.030, 0, 1); d += 0.0016 * Math.exp(-0.5 * ((z - (0.019 + 0.013 * t)) / 0.0035) ** 2) * ss(0.026, 0.036, x) * (1 - ss(0.056, 0.068, x)) * ss(0.05, 0.07, y); }
  d += 0.0013 * G(x - 0.0480, 0.0050, z, 0.0026) * ss(0.07, 0.08, y);
  // lips
  d = smin(d, cap(x, y, z, [0.0572, 0.0858, 0.0045], [0.0610, 0.0765, 0.0225], 0.0050, 0.0022), 0.0045);
  d = smin(d, cap(x, y, z, [0.0660, 0.0848, 0.0], [0.0622, 0.0765, 0.0220], 0.0056, 0.0022), 0.0045);
  d = smax(d, -cap(x, y, z, [0.0614, 0.0935, 0], [0.0614, 0.0800, 0.0245], 0.0013, 0.0008), 0.0028);
  d += 0.0030 * G(x - 0.0755, 0.0045, z, 0.016) * ss(0.06, 0.075, y);                       // mentolabial sulcus
  // eyelids with an almond opening (the moving lid is a separate mesh at runtime)
  const ex = x - EYE[0], ey = y - EYE[1], ez = z - EYE[2], er = len3(ex, ey, ez);
  if (er < 0.03) {
    d = smin(d, er - LID_R, 0.0035);
    const u = ez / 0.0140;
    d += 0.0010 * Math.exp(-0.5 * ((ex + 0.0088 - 0.0025 * u * u) / 0.0012) ** 2) * ss(1.25, 0.8, Math.abs(u)) * ss(0, 0.004, ey); // lid crease
    const ap = Math.max(ex - lidBot(u), lidTop(u) - ex, (Math.abs(u) - 1) * 0.014);
    if (ey > 0) d = smax(d, -Math.max(ap, EYE_R - 0.0012 - er), 0.0016);
  }
  // ear
  if (z > 0.055 && x > -0.045 && x < 0.06) {
    const rx = x - 0.006, ry = y + 0.017;
    const tilt = 0.20, qx = rx * Math.cos(tilt) + ry * Math.sin(tilt), qy = -rx * Math.sin(tilt) + ry * Math.cos(tilt);
    const zz = z - 0.0785 + qy * 0.26;                       // flares away from the skull posteriorly
    const w = 0.0175 - 0.10 * Math.max(0, qx), e = Math.hypot(qx / 0.0310, qy / Math.max(0.008, w));
    let ear = Math.max((e - 1) * 0.0165, Math.abs(zz) - 0.0022);
    ear = smin(ear, Math.hypot((e - 0.93) * 0.0165, zz - 0.0018) - 0.0024 * (1 - 0.5 * ss(0.012, 0.028, qx)), 0.002); // helix
    ear = smin(ear, Math.hypot((e - 0.58) * 0.0165, zz - 0.0012) - 0.0016 * ss(0.030, 0.005, Math.abs(qx)), 0.002);   // antihelix
    ear = smin(ear, ell(qx, qy, zz, [0.004, 0.0135, 0.0015], [0.005, 0.0030, 0.0030]), 0.003);                        // tragus
    ear = smin(ear, ell(qx, qy, zz, [0.0265, 0.003, 0.0], [0.0085, 0.0075, 0.0034]), 0.005);                           // lobe
    d = smin(d, ear, 0.005);
  }
  return d;
}

// ---------- whole body ----------
export function sdf(x, y, z) {
  const s = Math.abs(z);
  let d = 1;
  if (x < 0.42) d = trunk(x, y, z);
  if (x < -0.46) d = smin(d, head(x - HEAD[0], y - HEAD[1], z), 0.022 * ss(-0.655, -0.60, x) + 0.004);
  if (s > 0.08 && x > -0.56 && x < 0.20) {
    let a = tube(ARM, x, y, s, armDisp);
    if (x > 0.06) { const p = handLocal(x, y, s); a = smin(a, hand(p[0], p[1], p[2]), 0.008); }
    d = smin(d, a, 0.012 + 0.036 * (1 - ss(-0.40, -0.27, x)));
  } else if (x >= 0.20 && x < 0.40 && s > 0.20) {
    const p = handLocal(x, y, s); d = Math.min(d, hand(p[0], p[1], p[2]));
  }
  if (x > 0.04) {
    let l = tube(LEG, x, y, s, legDisp);
    if (x > 0.78) { const p = footLocal(x, y, s); l = smin(l, foot(p[0], p[1], p[2]), 0.012); }
    d = smin(d, l, 0.040 * (1 - ss(0.24, 0.32, x)) + 0.004);
  }
  // body weight flattens the soft tissue against the mattress
  return smax(d, 0.0025 - y, 0.012);
}
function grad(f, x, y, z, e = 0.0006) {
  const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e);
  const l = Math.hypot(a, b, c) || 1;
  return [a / l, b / l, c / l, l / (2 * e)];
}

// ---------- surface nets on a rectilinear grid ----------
function axis(a, b, step) { const o = [a]; while (o[o.length - 1] < b) { const v = o[o.length - 1]; o.push(v + step(v)); } return o; }
function nets(f, ax, ay, az, keep, nEps) {
  const nx = ax.length, ny = ay.length, nz = az.length, id = (i, j, k) => (i * ny + j) * nz + k;
  const val = new Float32Array(nx * ny * nz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) val[id(i, j, k)] = f(ax[i], ay[j], az[k]);
  const vi = new Int32Array(nx * ny * nz).fill(-1), P = [];
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) {
    let sx = 0, sy = 0, sz = 0, n = 0;
    const e = (i0, j0, k0, i1, j1, k1) => {
      const a = val[id(i0, j0, k0)], b = val[id(i1, j1, k1)];
      if ((a < 0) === (b < 0)) return;
      const t = a / (a - b);
      sx += ax[i0] + (ax[i1] - ax[i0]) * t; sy += ay[j0] + (ay[j1] - ay[j0]) * t; sz += az[k0] + (az[k1] - az[k0]) * t; n++;
    };
    for (let p = 0; p < 2; p++) for (let q = 0; q < 2; q++) { e(i, j + p, k + q, i + 1, j + p, k + q); e(i + p, j, k + q, i + p, j + 1, k + q); e(i + p, j + q, k, i + p, j + q, k + 1); }
    if (!n) continue;
    let x = sx / n, y = sy / n, z = sz / n;
    const hx = ax[i + 1] - ax[i], hy = ay[j + 1] - ay[j], hz = az[k + 1] - az[k], x0 = x, y0 = y, z0 = z;
    for (let it = 0; it < 3; it++) {
      const g = grad(f, x, y, z), d = f(x, y, z) / Math.max(0.35, g[3]);
      x = clamp(x - g[0] * d, x0 - hx * 0.6, x0 + hx * 0.6); y = clamp(y - g[1] * d, y0 - hy * 0.6, y0 + hy * 0.6); z = clamp(z - g[2] * d, z0 - hz * 0.6, z0 + hz * 0.6);
    }
    vi[id(i, j, k)] = P.length; P.push([x, y, z]);
  }
  const T = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) [b, d] = [d, b];
    const L = (p, q) => len3(P[p][0] - P[q][0], P[p][1] - P[q][1], P[p][2] - P[q][2]);
    if (L(a, c) < L(b, d)) T.push([a, b, c], [a, c, d]); else T.push([a, b, d], [b, c, d]);
  };
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) {
    const v = val[id(i, j, k)] < 0;
    if (v !== (val[id(i + 1, j, k)] < 0)) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], !v);
    if (v !== (val[id(i, j + 1, k)] < 0)) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], !v);
    if (v !== (val[id(i, j, k + 1)] < 0)) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], !v);
  }
  const map = new Map(), pos = [], nor = [], idx = [];
  for (const t of T) {
    if (!t.some((v) => keep(...P[v]))) continue;
    for (const v of t) {
      if (!map.has(v)) { map.set(v, pos.length / 3); pos.push(...P[v]); const g = grad(f, ...P[v], nEps); nor.push(g[0], g[1], g[2]); }
      idx.push(map.get(v));
    }
  }
  return { pos, nor, idx };
}

// ---------- skin painting ----------
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = ss(0, 1, x - i), v = ss(0, 1, y - j), w = ss(0, 1, z - k);
  const L = (a, b, t) => a + (b - a) * t, h = (a, b, c) => hash(i + a, j + b, k + c);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), u), L(h(0, 1, 0), h(1, 1, 0), u), v), L(L(h(0, 0, 1), h(1, 0, 1), u), L(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
const segD = (p, a, b) => cap(p[0], p[1], p[2], a, b, 0, 0);
const HAND_VEINS = [[[0.012, 0.016, 0.008], [0.045, 0.014, 0.003]], [[0.045, 0.014, 0.003], [0.078, 0.013, 0.006]], [[0.045, 0.014, 0.003], [0.074, 0.013, -0.016]], [[0.020, 0.015, 0.016], [0.066, 0.012, 0.025]]];
const ARM_VEINS = [[[-0.300, 0.236, 1.0], [-0.150, 0.262, 1]], [[-0.150, 0.262, 1], [0.020, 0.300, 1]], [[-0.165, 0.250, 1], [-0.070, 0.252, 1]], [[-0.070, 0.252, 1], [0.090, 0.283, 1]]];
/** returns [r,g,b (sRGB 0..1)], mask [lip, stubble, scalp hair, oil] */
function paint(x, y, z, n) {
  const s = Math.abs(z);
  let c = [0.735, 0.525, 0.415];
  const mix = (t, k) => { k = clamp(k, 0, 1); for (let i = 0; i < 3; i++) c[i] += (t[i] - c[i]) * k; };
  const RED = [0.700, 0.390, 0.315], DARK = [0.560, 0.365, 0.280], PALE = [0.800, 0.620, 0.500], VEIN = [0.590, 0.490, 0.440];
  const m = [0, 0, 0, 0];
  const f1 = noise(x * 16, y * 16, z * 16), f2 = noise(x * 55 + 9, y * 55, z * 55);
  mix(RED, 0.20 * (f1 - 0.35)); mix(PALE, 0.28 * (0.55 - f1)); mix(DARK, 0.12 * (f2 - 0.4));
  const h = [x - HEAD[0], y - HEAD[1], s];
  if (x < -0.53) {
    const [hx, hy] = h, front = ss(0.03, 0.06, hy);
    mix(RED, 0.42 * G(hx - 0.022, 0.016, s - 0.046, 0.016) * front);
    mix(RED, 0.50 * G(hx - 0.030, 0.012, s, 0.013) * front);
    mix(RED, 0.40 * G(hx - 0.093, 0.010, s, 0.014) * front);
    mix(RED, 0.55 * ss(0.077, 0.086, s));                                      // ears
    mix([0.520, 0.350, 0.300], 0.42 * G(hx - 0.007, 0.0065, s - 0.029, 0.014) * front); // under-eye
    mix(DARK, 0.35 * G(hx + 0.012, 0.006, s - 0.031, 0.015) * front);          // lid
    mix([0.60, 0.30, 0.26], 0.5 * Math.exp(-0.5 * ((Math.hypot(hx - EYE[0], (s - EYE[2]) * 0.38) - 0.0052) / 0.0011) ** 2) * front * ss(0.018, 0.013, Math.abs(s - EYE[2])));
    mix([0.25, 0.12, 0.10], 0.9 * G(hx - 0.041, 0.0030, s - 0.0066, 0.0030) * front);   // nostril
    // lips: cupid's bow outline, measured against the sculpted lip volumes
    const w = clamp(s / 0.0245, 0, 1), top = 0.0530 + 0.0075 * w ** 1.6 - 0.0014 * Math.exp(-0.5 * ((s - 0.0055) / 0.003) ** 2), bot = 0.0722 - 0.0098 * w ** 2;
    m[0] = ss(top - 0.0009, top + 0.0009, hx) * (1 - ss(bot - 0.0010, bot + 0.0010, hx)) * (1 - ss(0.0228, 0.0252, s)) * ss(0.055, 0.066, hy);
    mix([0.30, 0.14, 0.13], 0.75 * Math.exp(-0.5 * ((hx - 0.0614) / 0.0010) ** 2) * ss(0.0262, 0.022, s) * ss(0.06, 0.07, hy));
    // beard shadow
    const jaw = ss(0.034, 0.056, hx + 0.30 * Math.max(0, s - 0.030)) * ss(-0.030, 0.000, hy + 0.35 * (hx - 0.04));
    const side = ss(0.050, 0.060, s) * ss(-0.005, 0.010, hx) * G(hy - 0.012, 0.012, 0, 1);
    m[1] = clamp(Math.max(jaw * (1 - 0.65 * G(hx - 0.052, 0.012, s - 0.040, 0.010)), side) * (1 - ss(0.085, 0.125, hx)) * (1 - m[0]) * (1 - 0.8 * G(hx - 0.034, 0.012, s, 0.016)), 0, 1);
    m[2] = scalp(hx, hy, s);
    m[3] = clamp(0.8 * G(s, 0.016, hx + 0.045, 0.024) + 0.9 * G(s, 0.010, hx - 0.018, 0.018), 0, 1) * front;
  }
  if (n[1] > 0.1 && x > -0.40 && x < -0.2) {
    const r = Math.hypot(x + 0.292, s - 0.103);
    mix([0.470, 0.275, 0.225], 0.85 * (1 - ss(0.0095, 0.0145, r + 0.002 * (f2 - 0.5)))); mix([0.42, 0.235, 0.20], 0.7 * (1 - ss(0.003, 0.0055, r)));
  }
  mix(DARK, 0.45 * G(x - 0.022, 0.007, z, 0.006) * ss(0.1, 0.15, y));
  if (z > 0 && x > 0.33 && x < 0.55) {          // bruised, blood-stained skin round the thigh laceration
    const q = Math.hypot((x - 0.435) / 0.050, (z - 0.114) / 0.020) + 0.5 * (f2 - 0.5);
    mix([0.50, 0.21, 0.19], 0.75 * ss(1.5, 0.7, q) * ss(0.10, 0.13, y));
  }
  // joints and extremities carry more blood / keratin
  if (s > 0.16 && x > -0.45 && x < 0.15) {
    mix(RED, 0.30 * X(x, -0.150, 0.022)); mix(DARK, 0.28 * X(x, -0.145, 0.020) * ss(0.055, 0.03, y)); mix(PALE, 0.30 * ss(0.05, 0.02, y));
    for (const [a, b] of ARM_VEINS) { const t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1), zz = a[1] + (b[1] - a[1]) * t + 0.004 * Math.sin(x * 46); if (x >= a[0] && x <= b[0]) mix(VEIN, 0.42 * Math.exp(-0.5 * ((s - zz) / 0.0045) ** 2) * ss(0.2, 0.7, n[1])); }
  }
  if (x > 0.09 && x < 0.42 && s > 0.215) {
    const p = handLocal(x, y, s);
    mix(RED, 0.22 * ss(0, 0.05, p[0]));
    for (const f of FING) for (let i = 0; i < 4; i++) { const q = f.pts[i]; mix(i === 3 ? RED : DARK, (i === 3 ? 0.45 : 0.42) * Math.exp(-((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2) / (2 * 0.0085 ** 2))); }
    for (const [a, b] of HAND_VEINS) mix(VEIN, 0.55 * Math.exp(-0.5 * (segD(p, a, b) / 0.0028) ** 2));
  }
  if (x > 0.4) {
    mix(RED, 0.34 * X(x, 0.515, 0.026) * ss(0.2, 0.7, n[1])); mix(DARK, 0.20 * X(x, 0.515, 0.020) * ss(0.2, 0.7, n[1])); mix(PALE, 0.18 * X(x, 0.70, 0.08));
    if (x > 0.84) { const p = footLocal(x, y, s); mix(RED, 0.34 * ss(0.045, 0.075, p[0])); mix(RED, 0.35 * ss(0.12, 0.17, p[1])); mix([0.80, 0.60, 0.47], 0.35 * ss(0.05, 0.07, p[0])); }
  }
  return { c, m };
}
function scalp(hx, hy, s) {
  // front hairline with slight temple recession, sideburn, nape
  const line = -0.070 - 0.010 * G(s - 0.043, 0.013, 0, 1) + 0.052 * ss(0.050, 0.074, s);
  const frontK = ss(line + 0.004, line - 0.007, hx);
  const nape = ss(0.030, 0.012, hx) * ss(0.012, -0.004, hy);
  const above = ss(-0.022, -0.034, hx) * ss(0.045, 0.020, hy);
  const ear = Math.max(0, 1 - Math.hypot((hx - 0.006) / 0.036, (hy + 0.014) / 0.024));
  return clamp(Math.max(frontK, nape, above) * (1 - ss(0.0, 0.2, ear)) * (1 - ss(0.0795, 0.083, s)), 0, 1);
}
function ao(x, y, z, n) {
  let o = 0, w = 0;
  for (const h of [0.004, 0.010, 0.022, 0.045]) { const d = sdf(x + n[0] * h, y + n[1] * h, z + n[2] * h); const k = 1 / (1 + h * 45); o += k * clamp(1 - d / h, 0, 1.2); w += k; }
  const bed = n[1] < 0 ? ss(0.07, 0.0, y) * -n[1] * 0.45 : 0;     // contact shadow from the mattress
  return clamp(1 - 0.95 * (o / w) - bed, 0.18, 1);
}
/** [arm, leg, head, pelvis] skinning */
function rigWeights(x, y, z) {
  const s = Math.abs(z), z0 = 0.158 + 0.050 * ss(-0.40, -0.15, x);
  const arm = x > 0.45 ? 0 : ss(z0, z0 + 0.040, s) * ss(-0.485, -0.440, x);
  const leg = (1 - arm) * ss(0.130, 0.270, x), hd = ss(-0.465, -0.550, x), pel = (1 - arm - leg) * ss(-0.02, 0.12, x);
  return [arm, leg, hd, pel];
}

// ---------- drape (surgical shorts) ----------
function drape(x, y, z) {
  const s = Math.abs(z);
  let b = trunk(x, y, z), l = tube(LEG, x, y, s, () => 0);
  b = smin(b, l, 0.055);
  const loose = 0.0075 + 0.0085 * ss(0.17, 0.33, x);
  const ry = y - 0.10, a = Math.atan2(ry, s - 0.10 * ss(0.12, 0.26, x));
  let w = 0.0026 * Math.sin(a * 5 + x * 19 + 4.0 * noise(x * 14, y * 14, z * 14)) + 0.0036 * (noise(x * 26, y * 26 + 4, z * 26) - 0.5);
  w += 0.0040 * Math.sin((x * 0.9 + s * 0.8) * 120) * G(x - 0.235, 0.030, s - 0.045, 0.030) * ss(0.12, 0.17, y); // groin creases
  const band = ss(0.124, 0.121, x), hem = Math.exp(-0.5 * ((x - 0.342) / 0.0035) ** 2);
  w = w * ss(0.122, 0.150, x) + 0.0005 * band * Math.sin(a * 60) + 0.0014 * hem;
  return smax(b - loose + 0.003 * band - w, 0.0015 - y, 0.008);
}

// ---------- run ----------
const NECK = -0.548, out = {}, stats = [];
function bake(name, f, axes, keep, opts = {}) {
  const g = nets(f, ...axes, keep, opts.eps ?? 0.0006), n = g.pos.length / 3;
  if (opts.clampX) for (let i = 0; i < n; i++) g.pos[i * 3] = clamp(g.pos[i * 3], ...opts.clampX);   // clean hems
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n * 3; i++) { lo[i % 3] = Math.min(lo[i % 3], g.pos[i]); hi[i % 3] = Math.max(hi[i % 3], g.pos[i]); }
  const P = new Uint16Array(n * 3), N = new Int8Array(n * 3), C = new Uint8Array(n * 4), M = new Uint8Array(n * 4), W = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const p = [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]], q = [g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]];
    for (let k = 0; k < 3; k++) { P[i * 3 + k] = Math.round(((p[k] - lo[k]) / (hi[k] - lo[k])) * 65535); N[i * 3 + k] = Math.round(clamp(q[k], -1, 1) * 127); }
    const { c, m } = opts.cloth ? { c: [1, 1, 1], m: [0, 0, 0, 0] } : paint(...p, q);
    for (let k = 0; k < 3; k++) C[i * 4 + k] = Math.round(clamp(c[k], 0, 1) * 255);
    C[i * 4 + 3] = Math.round((opts.cloth ? clamp(ao2(p, q), 0.25, 1) : ao(...p, q)) * 255);
    for (let k = 0; k < 4; k++) M[i * 4 + k] = Math.round(m[k] * 255);
    const w = rigWeights(...p); for (let k = 0; k < 4; k++) W[i * 4 + k] = Math.round(clamp(w[k], 0, 1) * 255);
  }
  const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
  out[name] = { lo, hi, n, p: b64(P), nr: b64(N), c: b64(C), m: b64(M), i: b64(new Uint16Array(g.idx)) };
  if (opts.weights) out[name].w = b64(W);
  if (n > 65535) throw new Error(name + ' too many verts');
  stats.push(`${name}: ${n} verts, ${g.idx.length / 3} tris`);
}
function ao2(p, n) { let o = 0; for (const h of [0.006, 0.014, 0.03]) o += clamp(1 - drape(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h) / h, 0, 1); return 1 - 0.8 * o / 3 - (n[1] < 0 ? ss(0.07, 0, p[1]) * -n[1] * 0.4 : 0); }
const sym = (max, step) => { const h = axis(step(0) / 2, max, step); return [...h.slice().reverse().map((v) => -v), ...h]; };
const inHand = (x, z) => x > 0.128 && Math.abs(z) > 0.215;

bake('body', sdf, [axis(NECK - 0.03, 0.90, (x) => (x < -0.40 ? 0.0080 : x < 0.05 ? 0.0100 : 0.0130)), axis(-0.012, 0.25, () => 0.0105), sym(0.35, () => 0.0100)],
  (x, y, z) => x > NECK && x < 0.862 && !inHand(x, z), { weights: true });
bake('head', sdf, [axis(HEAD[0] - 0.135, NECK + 0.02, (x) => { const h = x - HEAD[0]; return h > -0.013 && h < 0.004 ? 0.0011 : (h > -0.020 && h < 0.012) || (h > 0.022 && h < 0.074) ? 0.0017 : h > -0.03 && h < 0.1 ? 0.0024 : 0.0044; }),
  axis(0.005, 0.255, (y) => (y - HEAD[1] > 0.050 ? 0.0021 : 0.0046)), sym(0.105, (z) => (z < 0.046 ? 0.0018 : z > 0.066 ? 0.0027 : 0.0038))], (x) => x < NECK, { eps: 0.0005 });
bake('hand', sdf, [axis(0.10, 0.36, () => 0.0034), axis(-0.008, 0.075, () => 0.0030), axis(0.20, 0.37, () => 0.0032)], (x, y, z) => inHand(x, z), { eps: 0.0005 });
bake('foot', sdf, [axis(0.835, 1.05, () => 0.0045), axis(-0.012, 0.29, () => 0.0045), axis(0.03, 0.25, () => 0.0042)], (x) => x > 0.862);
bake('drape', drape, [axis(0.095, 0.37, () => 0.0062), axis(-0.012, 0.25, () => 0.0068), sym(0.25, () => 0.0068)], (x) => x > 0.112 && x < 0.345, { cloth: true, weights: true, clampX: [0.112, 0.345] });

// attachment anchors: drop a ray from above onto the sculpted surface
function drop(x, z) { let y = 0.32; for (let i = 0; i < 400; i++) { const d = sdf(x, y, z); if (d < 1e-5) break; y -= Math.max(1e-5, d * 0.5); } const g = grad(sdf, x, y, z, 0.006); return [x, y, z, g[0], g[1], g[2]]; }
const A = {
  sternumPad: drop(-0.365, 0.092), apexPad: drop(-0.185, -0.112), sternum: drop(-0.280, 0), needle: drop(-0.372, -0.088), spleen: drop(0.045, -0.092),
  ecg0: drop(-0.405, 0.150), ecg1: drop(-0.405, -0.150), ecg2: drop(-0.075, 0.100), ecg3: drop(-0.075, -0.100), ecg4: drop(-0.300, -0.040),
  iv: drop(0.020, -0.285), armWound: drop(-0.045, 0.276), thighWound: drop(0.435, 0.112)
};
const nails = [], tnails = [];
FING.forEach((f) => { const d = f.dirs[2], up = [-d[1], d[0], 0], ul = Math.hypot(...up); up.forEach((v, i) => (up[i] = v / ul)); const o = add(add(f.pts[3], d, 0.0005), up, f.r[3] * 0.80); nails.push([...handWorld(o), ...handDirW(d), ...handDirW(up), f.r[3] * 0.80, 0.0062]); });
{ const a = THUMB.pts[2], b = THUMB.pts[3], l = len3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]; let up = [0.1, 0.80, -0.60]; const k = up[0] * d[0] + up[1] * d[1] + up[2] * d[2]; up = up.map((v, i) => v - k * d[i]); const ul = Math.hypot(...up); up = up.map((v) => v / ul); nails.push([...handWorld(add(b, up, 0.0082 * 0.80)), ...handDirW(d), ...handDirW(up), 0.0068, 0.0076]); }
TOE.forEach((t, i) => { const d = [0.18, 0.984, 0], up = [-0.984, 0.18, 0]; tnails.push([...footWorld(add([t[0], t[1] + 0.001, t[2]], up, t[4] * 0.82)), ...footDirW(d), ...footDirW(up), t[4] * 0.74, i ? 0.0048 : 0.0085]); });
const r5 = (k, v) => (typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : v);
const file = fileURLToPath(new URL('../patientBodyData.js', import.meta.url));
writeFileSync(file, `// GENERATED by tools/bakePatient.mjs - do not edit by hand.\nexport const BODY_DATA = ${JSON.stringify({ parts: out, anchors: A, nails, tnails, head: HEAD, eye: [...EYE, EYE_R] }, r5)};\n`);
console.log(stats.join('\n')); console.log(A);
