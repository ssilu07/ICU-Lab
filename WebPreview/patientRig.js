/**
 * TraumaCraft: human patient rig & live physiology (Three.js r170).
 *
 * Posture: adult male (~1.75 m) supine on the operating table (mattress top at Y = 0.94 m),
 *          head at -X, feet at +X, patient's right = +Z, left = -Z.
 *
 * The body is a baked sculpt (tools/bakePatient.mjs -> patientBodyData.js) decoded by patientBody.js:
 *  - trunk + arms + legs are one skinned mesh, so shoulders, hips and neck have no joins;
 *  - head, hands and feet are finer meshes cut from the same surface;
 *  - breathing, pneumothorax, 5 cm CPR and the carotid pulse deform the real skin vertices.
 */

import * as THREE from 'three';
import {
  ANCHORS, NAILS, TOENAILS, HEAD_ORIGIN, EYE, decodePart, asSkin, addSkinning, makeHeightField, ringRadius,
  drapedPatch, buildNails, buildScalpHair, buildBrows, buildLashes, createSkinSystem
} from './patientBody.js';
import {
  createArterialBloodWoundMaterial,
  createXRayInternalOrganMaterial,
  createHoloTorsoShellMaterial,
  createCTSlicePlaneMaterial
} from './medicalShaders.js';
import { buildInjuries, buildThighBleed } from './injuries.js';

// ---------------------------------------------------------------------------
// 1. PROCEDURAL CANVAS PBR TEXTURES (Zero external URLs / CORS safe)
// ---------------------------------------------------------------------------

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

/** Per-vertex influence of [left chest, right chest, sternum CPR, belly, shoulder, carotid] at a rest position. */
function deformWeightsAt(x, y, z) {
  const ant = smoothstep(0.075, 0.150, y) * (1 - smoothstep(0.170, 0.205, Math.abs(z)));
  const neck = smoothstep(-0.475, -0.435, x);
  return [
    ant * neck * gauss2D(x, z, -0.29, -0.085, 0.080, 0.075),
    ant * neck * gauss2D(x, z, -0.29, 0.085, 0.080, 0.075),
    ant * neck * gauss2D(x, z, -0.28, 0.0, 0.075, 0.062),
    ant * gauss2D(x, z, -0.02, 0.0, 0.075, 0.095) * (1 - smoothstep(0.050, 0.108, x)),
    smoothstep(-0.46, -0.39, x) * (1 - smoothstep(-0.35, -0.25, x)) * smoothstep(0.11, 0.16, Math.abs(z)) * ant,
    smoothstep(0.10, 0.14, y) * (gauss2D(x, z, -0.512, -0.030, 0.018, 0.009) + gauss2D(x, z, -0.512, 0.030, 0.018, 0.009))
  ];
}

/** Rounded glow that fades out before the edge of its sheet. */
function createSoftRectTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 128, 128);
  ctx.filter = 'blur(7px)';
  ctx.fillStyle = '#fff';
  ctx.fillRect(20, 18, 88, 92);
  return new THREE.CanvasTexture(c);
}

const THORAX_ORIGIN = [-0.26, 0.115, 0];

/** Trunk + arms + legs. Geometry is stored relative to thoraxRoot; only the breathing region is touched per frame. */
function buildBodyMesh(material) {
  const geo = decodePart('body', THORAX_ORIGIN);
  addSkinning(geo);
  const rest = geo.attributes.aRest.array, active = [], weights = [], torso = [];
  for (let i = 0; i < rest.length / 3; i++) {
    const w = deformWeightsAt(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
    if (Math.max(...w) > 0.004) { active.push(i); weights.push(...w); }
  }
  // Torso-only triangles for the holographic X-ray shell
  const idx = geo.index.array, rig = geo.userData.rig;
  for (let t = 0; t < idx.length; t += 3) if (rig[idx[t] * 4] < 128 && rest[idx[t] * 3] < 0.28) torso.push(idx[t], idx[t + 1], idx[t + 2]);
  const holo = new THREE.BufferGeometry();
  holo.setAttribute('position', geo.attributes.position);
  holo.setAttribute('normal', geo.attributes.normal);
  holo.setIndex(torso);

  const mesh = castRec(new THREE.SkinnedMesh(geo, material));
  mesh.name = 'Body_Seamless_Anatomy';
  mesh.frustumCulled = false;
  mesh.raycast = () => {};   // a light proxy ellipsoid handles CPR taps
  geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
  Object.assign(mesh.userData, { base: geo.attributes.position.array.slice(), active: new Uint32Array(active), deformWeights: new Float32Array(weights), holo });
  return mesh;
}

/** Irregular open laceration that follows the skin it sits on. */
function buildWoundGeometry(anchor, height, halfLen, halfWid, yaw, origin) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const map = (u, v) => {
    const a = u * 2 - 1, env = Math.sqrt(Math.max(0, 1 - a * a)) * (0.80 + 0.14 * Math.sin(a * 11 + 1) + 0.10 * Math.sin(a * 23));
    const l = a * halfLen, w = ((v * 2 - 1) * env + 0.16 * Math.sin(a * 5)) * halfWid;
    return [anchor[0] + l * c - w * s, anchor[2] + l * s + w * c];
  };
  const lift = (u, v) => 0.0024 - 0.0014 * Math.exp(-Math.pow((v * 2 - 1) / 0.5, 2)) * Math.sin(u * Math.PI) + 0.0014 * Math.exp(-Math.pow((Math.abs(v * 2 - 1) - 0.8) / 0.16, 2)) * Math.sin(u * Math.PI);
  return drapedPatch(36, 14, map, height, lift, origin);
}

// ---------------------------------------------------------------------------
// 3. BUILD REALISTIC 3D HUMAN PATIENT RIG
// ---------------------------------------------------------------------------
export function buildPatientRig() {
  const root = new THREE.Group();
  root.name = 'Patient_3D_Root';
  root.position.set(0, 0.94, 0);

  // Lips & nail beds: dusty rose -> hypoxic blue-grey when SpO2 < 85% (colour animated in updatePatientRig)
  const lipExtremityMat = new THREE.MeshPhysicalMaterial({
    color: BASE_LIP_COLOR.clone(), roughness: 0.34, clearcoat: 0.25, clearcoatRoughness: 0.35, envMapIntensity: 0.55, side: THREE.DoubleSide
  });
  const skin = createSkinSystem(lipExtremityMat.color);
  const skinBodyMat = skin.make('Mat_Skin_Body');
  const faceSkinMat = skin.make('Mat_Skin_Face');

  const strandMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.25 });

  // Recessed eyes: sclera, iris, dynamic black pupil, thin lash line
  const scleraMat = new THREE.MeshPhysicalMaterial({
    color: 0x958a83,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04
  });
  const irisMat = new THREE.MeshPhysicalMaterial({
    map: createIrisTexture(),
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    roughness: 0.35,
    metalness: 0.0
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x050507 });

  // Sterile Matte Woven Cotton Hospital Drape / Shorts (#2b647a, roughness 0.88, metalness 0.0)
  const drapeMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: createDrapeFabricTexture(),
    vertexColors: true,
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

  // Procedural canvas texture for realistic white adhesive defibrillator pads (Apex / Sternum)
  function createDefibPadTexture(labelText, isApex) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 640;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);

    // Helper rounded rect
    const roundRect = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    // Outer white adhesive pad backing
    roundRect(14, 14, 484, 612, 88);
    ctx.fillStyle = '#f4f8fc';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    // Inner subtle medical border
    roundRect(38, 38, 436, 564, 66);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#94a3b8';
    ctx.stroke();

    // Subtle light blue conductive edge accent bar
    roundRect(62, 62, 388, 12, 6);
    ctx.fillStyle = '#0ea5e9';
    ctx.fill();

    // Label text ("STERNUM" / "APEX")
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 58px "Space Grotesk", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, 256, 134);

    // Red Heart Icon in center
    ctx.save();
    ctx.translate(256, 330);
    ctx.scale(1.18, 1.18);
    ctx.fillStyle = '#e11d38';
    ctx.beginPath();
    ctx.moveTo(0, 96);
    ctx.bezierCurveTo(-18, 82, -118, 12, -118, -48);
    ctx.bezierCurveTo(-118, -104, -52, -120, 0, -68);
    ctx.bezierCurveTo(52, -120, 118, -104, 118, -48);
    ctx.bezierCurveTo(118, 12, 18, 82, 0, 96);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#9f1239';
    ctx.stroke();

    // Crisp White Lightning Bolt inside Heart
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(16, -66);
    ctx.lineTo(-34, 8);
    ctx.lineTo(6, 8);
    ctx.lineTo(-14, 72);
    ctx.lineTo(38, -12);
    ctx.lineTo(-4, -12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Subtle clinical placement diagram text at bottom
    ctx.fillStyle = '#475569';
    ctx.font = '700 28px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(isApex ? 'LEFT MID-AXILLARY' : 'RIGHT SUBCLAVIAN', 256, 515);
    ctx.fillStyle = '#0284c7';
    ctx.font = '700 24px "Space Grotesk", "Segoe UI", sans-serif';
    ctx.fillText('DEFIB PAD • GEL COATED', 256, 558);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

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

  const trunkMesh = buildBodyMesh(skinBodyMat);
  thoraxRoot.add(trunkMesh);
  const bodyHeight = makeHeightField(trunkMesh.geometry);
  const chestProxy = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial());
  chestProxy.scale.set(0.24, 0.105, 0.175);
  chestProxy.position.set(-0.01, -0.012, 0);
  chestProxy.visible = false;
  thoraxRoot.add(chestProxy);

  // Objects stuck to the chest ride its real deformation
  const followers = [];
  const toThorax = (a) => new THREE.Vector3(a[0] - THORAX_ORIGIN[0], a[1] - THORAX_ORIGIN[1], a[2]);
  const anchorNormal = (a) => new THREE.Vector3(a[3], a[4], a[5]).normalize();
  const conformers = [];   // sheets that bend with the chest vertex by vertex
  const conform = (mesh, a) => {
    const attr = mesh.geometry.attributes.position, base = attr.array.slice(), w = new Float32Array(attr.count * 6), z = new Float32Array(attr.count);
    for (let i = 0; i < attr.count; i++) {
      z[i] = base[i * 3 + 2] + a[2];
      w.set(deformWeightsAt(base[i * 3] + a[0], base[i * 3 + 1] + a[1], z[i]), i * 6);
    }
    attr.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    conformers.push({ attr, base, w, z });
  };
  const follow = (obj, a) => followers.push({ obj, baseY: obj.position.y, w: deformWeightsAt(a[0], a[1], a[2]) });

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

  const sternumGlowMat = new THREE.MeshBasicMaterial({
    color: 0x00e5ff,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    alphaMap: createSoftRectTexture(),
    depthWrite: false
  });
  const apexGlowMat = sternumGlowMat.clone();

  function buildAdhesiveDefibPad(label, isApex, glowMat, anchor, yaw) {
    const g = new THREE.Group();
    g.name = isApex ? 'DefibPad_Apex' : 'DefibPad_Sternum';
    g.position.copy(toThorax(anchor));
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // Flexible pad pressed onto the chest: every vertex sits on the skin below it
    const sheet = (w, d, lift) => drapedPatch(14, 18, (u, v) => {
      const x = (u - 0.5) * w, z = (0.5 - v) * d;
      return [anchor[0] + x * c + z * s, anchor[2] - x * s + z * c];
    }, bodyHeight, lift, anchor);
    const edge = (u, v) => Math.min(u, 1 - u, v, 1 - v);
    const face = new THREE.Mesh(sheet(0.096, 0.122, (u, v) => 0.0022 + 0.0022 * smoothstep(0, 0.10, edge(u, v))), new THREE.MeshStandardMaterial({
      map: createDefibPadTexture(label, isApex), color: 0xb4b8bc, roughness: 0.55, metalness: 0.02, transparent: true, alphaTest: 0.05
    }));
    face.castShadow = face.receiveShadow = true;
    g.add(face);
    const glow = new THREE.Mesh(sheet(0.128, 0.154, () => 0.0016), glowMat);
    g.add(glow);
    conform(face, anchor);
    conform(glow, anchor);
    const hub = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, 0.014, 4, 10), new THREE.MeshStandardMaterial({ color: isApex ? 0x0f172a : 0x1e293b, roughness: 0.4, metalness: 0.25 }));
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, 0.009, isApex ? -0.040 : 0.040);
    hub.position.y = bodyHeight(anchor[0], anchor[2] + hub.position.z, anchor[1]) - anchor[1] + 0.009;
    g.add(hub);
    thoraxRoot.add(g);
    follow(hub, [anchor[0], anchor[1], anchor[2] + hub.position.z]);
    return g;
  }
  const padRightSternum = buildAdhesiveDefibPad('STERNUM', false, sternumGlowMat, ANCHORS.sternumPad, -Math.PI / 2 + 0.08);
  const padLeftApex = buildAdhesiveDefibPad('APEX', true, apexGlowMat, ANCHORS.apexPad, -Math.PI / 2 - 0.10);

  // Connected Insulated Defibrillator Lead Cables routing cleanly off the chest to crash cart
  const defibCableMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.12 });
  const sternumCableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.105, 0.088, 0.132),
    new THREE.Vector3(-0.18, 0.070, 0.215),
    new THREE.Vector3(-0.32, -0.06, 0.31),
    new THREE.Vector3(-0.55, -0.09, 0.26),
    new THREE.Vector3(-0.98, 0.05, -0.22)
  ]);
  const apexCableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.075, 0.062, -0.150),
    new THREE.Vector3(0.05, 0.050, -0.215),
    new THREE.Vector3(-0.10, -0.02, -0.325),
    new THREE.Vector3(-0.62, -0.08, -0.37),
    new THREE.Vector3(-1.02, 0.04, -0.46)
  ]);
  const defibLeadCables = new THREE.Group();
  defibLeadCables.name = 'Defib_Lead_Cables';
  defibLeadCables.add(
    new THREE.Mesh(new THREE.TubeGeometry(sternumCableCurve, 22, 0.0042, 6, false), defibCableMat),
    new THREE.Mesh(new THREE.TubeGeometry(apexCableCurve, 22, 0.0042, 6, false), defibCableMat)
  );
  thoraxRoot.add(defibLeadCables);

  // -------------------------------------------------------------------------
  // GLOVED ER RESPONDER HANDS FOR CPR (Over Lower Sternum)
  // -------------------------------------------------------------------------
  const cprHandsGroup = new THREE.Group();
  cprHandsGroup.name = 'CPR_Gloved_Hands';
  cprHandsGroup.position.set(0.0, 0.025, 0.0);
  cprHandsGroup.visible = false;

  const nitrileGloveMat = new THREE.MeshPhysicalMaterial({
    color: 0x0ea5c6,
    roughness: 0.44,
    metalness: 0.0,
    clearcoat: 0.18,
    clearcoatRoughness: 0.42,
    sheen: 0.08,
    sheenColor: new THREE.Color(0x9be7f5),
    envMapIntensity: 0.55
  });
  const rescuerSkinMat = new THREE.MeshPhysicalMaterial({
    color: 0xb98264,
    roughness: 0.60,
    metalness: 0.0,
    specularIntensity: 0.55,
    sheen: 0.14,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(0xc98a70),
    envMapIntensity: 0.45
  });
  const sleeveBump = createDrapeFabricTexture();
  sleeveBump.colorSpace = THREE.NoColorSpace;
  const scrubSleeveMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e425c,
    roughness: 0.92,
    metalness: 0.0,
    bumpMap: sleeveBump,
    bumpScale: 0.0012,
    sheen: 0.24,
    sheenRoughness: 0.86,
    sheenColor: new THREE.Color(0x5f93a8),
    envMapIntensity: 0.38
  });

  // Both hands reuse the anatomical hand sculpt: heel of one hand on the sternum, the other locked on top.
  const gloveOrigin = [0.135, 0.0405, 0.2925];
  [[0, 0.018, false, -0.10], [0.004, 0.047, true, 0.16]].forEach(([dx, dy, mirror, twist]) => {
    const o = mirror ? [gloveOrigin[0], gloveOrigin[1], -gloveOrigin[2]] : gloveOrigin;
    const hand = castRec(new THREE.Mesh(decodePart('hand', o, mirror), nitrileGloveMat));
    hand.scale.setScalar(1.06);
    hand.position.set(dx, dy, -0.036);
    hand.rotation.set(0, -Math.PI / 2 + twist, 0);
    cprHandsGroup.add(hand);
    // Slightly bent rescuer arm: glove cuff, bare forearm, then a fabric scrub sleeve.
    // Capsules and joint spheres avoid the hard-edged cylinder look in close-up.
    const wrist = new THREE.Vector3(dx, dy + 0.002, -0.040);
    const forearmMid = new THREE.Vector3(dx + (mirror ? 0.038 : -0.038), dy + 0.165, -0.128);
    const elbow = new THREE.Vector3(dx + (mirror ? 0.088 : -0.088), dy + 0.305, -0.205);
    const limb = (a, b, ra, rb, mat) => {
      const radius = (ra + rb) * 0.5;
      const length = Math.max(0.012, a.distanceTo(b) - radius * 1.15);
      const m = castRec(new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 6, 20), mat));
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      m.scale.set(1, 1, 0.88);
      cprHandsGroup.add(m);
      return m;
    };
    const joint = (p, r, mat, sy = 0.86) => {
      const m = castRec(new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat));
      m.position.copy(p);
      m.scale.set(1.04, sy, 0.92);
      cprHandsGroup.add(m);
      return m;
    };
    const cuff = wrist.clone().lerp(forearmMid, 0.42);
    joint(wrist, 0.027, nitrileGloveMat, 0.80);
    limb(wrist, cuff, 0.0255, 0.031, nitrileGloveMat);
    joint(cuff, 0.0325, nitrileGloveMat, 0.72);
    limb(cuff, forearmMid, 0.030, 0.039, rescuerSkinMat);
    joint(forearmMid, 0.041, scrubSleeveMat, 0.82);
    limb(forearmMid, elbow, 0.041, 0.053, scrubSleeveMat);
    joint(elbow, 0.052, scrubSleeveMat, 0.90);
  });
  sternumGroup.add(cprHandsGroup);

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

  const headGeo = decodePart('head', HEAD_ORIGIN);
  const headMesh = castRec(new THREE.Mesh(headGeo, faceSkinMat));
  headMesh.name = 'Head_Seamless_Sculpt';
  headGroup.add(headMesh);
  const headHeight = makeHeightField(headGeo);

  const isPhone = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const hair = new THREE.Mesh(buildScalpHair(headGeo, isPhone ? 8500 : 14000), strandMat);
  hair.name = 'Hair_Strands';
  hair.receiveShadow = true;
  headGroup.add(hair);
  const brows = new THREE.Mesh(buildBrows(headHeight), strandMat);
  brows.name = 'Eyebrows';
  headGroup.add(brows);

  // Eyes: wet eyeball behind the sculpted lids, plus a moving upper lid that closes the opening
  const eyes = { leftPupil: null, rightPupil: null, leftLidUpper: null, rightLidUpper: null };
  const [eyeX, eyeY, eyeZ, eyeR] = EYE;
  const irisGeo = new THREE.SphereGeometry(eyeR + 0.00012, 40, 10, 0, Math.PI * 2, 0, 0.50);
  for (let i = 0; i < irisGeo.attributes.position.count; i++) {
    const r = Math.sin(0.50) * eyeR * 2.2;
    irisGeo.attributes.uv.setXY(i, 0.5 + irisGeo.attributes.position.getX(i) / r, 0.5 + irisGeo.attributes.position.getZ(i) / r);
  }
  // Hemisphere whose rim is the lid margin; margin angle from straight-ahead = lidEdge - rotation.z
  const lidR = eyeR + 0.0009, lidEdge = 0.60;
  const canthusMat = new THREE.MeshStandardMaterial({ color: 0x7e4037, roughness: 0.38, envMapIntensity: 0.5 });
  [-1, 1].forEach((side) => {
    const eyeSocket = new THREE.Group();
    eyeSocket.name = side < 0 ? 'leftEye' : 'rightEye';
    eyeSocket.position.set(eyeX, eyeY, side * eyeZ);
    headGroup.add(eyeSocket);
    eyeSocket.add(new THREE.Mesh(new THREE.SphereGeometry(eyeR, 40, 28), scleraMat));
    // Moist pink tissue that fills the inner and outer corners behind the lids
    const canthus = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.93, 28, 18), canthusMat);
    canthus.scale.set(0.90, 0.90, 1.15);
    canthus.position.z = -side * 0.0083;
    eyeSocket.add(canthus);
    eyeSocket.add(new THREE.Mesh(irisGeo, irisMat));

    // Pupil scale is animated: opioid 0.40x, arrest 2.05x
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.0017, 28), pupilMat);
    pupil.rotation.x = -Math.PI / 2;
    pupil.position.set(0, eyeR + 0.0003, 0);
    pupil.name = side < 0 ? 'Pupil_Left' : 'Pupil_Right';
    eyeSocket.add(pupil);

    const upperLidPivot = new THREE.Group();
    const upperLid = new THREE.Mesh(asSkin(new THREE.SphereGeometry(lidR, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(Math.PI / 2 - lidEdge), [0.60, 0.385, 0.305], 0.80), faceSkinMat);
    upperLid.rotation.z = 0.24;
    upperLid.add(new THREE.Mesh(buildLashes(lidR, lidEdge - 0.02, 1, 60, 0.0066), strandMat));
    upperLidPivot.add(upperLid);
    eyeSocket.add(upperLidPivot);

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

  const nailMat = lipExtremityMat.clone();
  [-1, 1].forEach((side) => {
    const armPivot = new THREE.Group();
    armPivot.name = side < 0 ? 'Arm_Left_Group' : 'Arm_Right_Group';
    const o = [-0.43, 0.112, side * 0.205];
    armPivot.position.set(...o);
    bodyBounceGroup.add(armPivot);

    const hand = castRec(new THREE.Mesh(decodePart('hand', o, side < 0), skinBodyMat));
    hand.name = side < 0 ? 'Hand_Left' : 'Hand_Right';
    armPivot.add(hand);
    armPivot.add(new THREE.Mesh(buildNails(NAILS, o, side < 0), nailMat));

    if (side === 1) {
      // Pulse oximeter clipped over the index fingertip, aligned with the last phalanx
      const f = NAILS[0], dir = new THREE.Vector3(f[3], f[4], f[5]).normalize(), up = new THREE.Vector3(f[6], f[7], f[8]).normalize();
      socketFingerSpO2 = createSocket('Socket_Finger_SpO2', armPivot, f[0] - o[0], f[1] - o[1], f[2] - o[2]);
      socketFingerSpO2.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(dir, up, new THREE.Vector3().crossVectors(dir, up)));
      const clipGroup = new THREE.Group();
      clipGroup.name = 'PulseOximeter_Clip_3D';
      for (const y of [0.0035, -0.0155]) {
        const shell = castRec(new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.018, 6, 16), spo2BodyMat));
        shell.rotation.z = Math.PI / 2; shell.scale.set(0.62, 1, 1); shell.position.set(-0.006, y, 0);
        clipGroup.add(shell);
      }
      const clipLed = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 10, 8), spo2LedMat);
      clipLed.position.set(-0.004, 0.0092, 0);
      clipGroup.add(clipLed);
      socketFingerSpO2.add(clipGroup);
      spo2ClipMesh = clipGroup;
    }

    if (side === -1) {
      const a = ANCHORS.iv;
      socketLeftArmIV = createSocket('Socket_LeftArm_IV', armPivot, a[0] - o[0], a[1] - o[1] + 0.004, a[2] - o[2]);
      const ivHub = new THREE.Mesh(new THREE.CylinderGeometry(0.0040, 0.0052, 0.030, 14), ivHubMat);
      ivHub.rotation.z = Math.PI / 2 - 0.12;
      socketLeftArmIV.add(ivHub);
      // Transparent film dressing taped over the cannula
      const film = new THREE.Mesh(drapedPatch(10, 10, (u, v) => [a[0] + (u - 0.5) * 0.058, a[2] + (v - 0.5) * 0.044], bodyHeight,
        (u, v) => 0.0008 + 0.0050 * Math.exp(-Math.pow((v - 0.5) / 0.16, 2)) * Math.sin(u * Math.PI), [a[0], a[1] + 0.004, a[2]]),
        new THREE.MeshPhysicalMaterial({ color: 0xe8f1f5, roughness: 0.18, transparent: true, opacity: 0.30, depthWrite: false }));
      socketLeftArmIV.add(film);
    }
    if (side < 0) arms.left = armPivot;
    else arms.right = armPivot;
  });

  // =========================================================================
  // D. LEGS (skinned with the body) & SCULPTED FEET
  // =========================================================================
  const legs = { left: null, right: null };
  let socketRightThighBleed = null, thighWound = null, armWound = null, thighBleed = null;
  [-1, 1].forEach((side) => {
    const o = [0.21, 0.100, side * 0.098];
    const legPivot = new THREE.Group();
    legPivot.name = side < 0 ? 'Leg_Left_Group' : 'Leg_Right_Group';
    legPivot.position.set(...o);
    bodyBounceGroup.add(legPivot);
    const footMesh = castRec(new THREE.Mesh(decodePart('foot', o, side < 0), skinBodyMat));
    footMesh.name = side < 0 ? 'Foot_Left' : 'Foot_Right';
    legPivot.add(footMesh);
    legPivot.add(new THREE.Mesh(buildNails(TOENAILS, o, side < 0), nailMat));

    if (side === 1) {
      const a = ANCHORS.thighWound;
      socketRightThighBleed = createSocket('Socket_RightThigh_Bleed', legPivot, a[0] - o[0], a[1] - o[1], a[2] - o[2]);
      const wound = new THREE.Mesh(buildWoundGeometry(a, bodyHeight, 0.040, 0.0105, 0.12, a), woundInnerMat);
      wound.name = 'RightThigh_ArterialWound_Decal';
      thighWound = wound;
      thighBleed = buildThighBleed(trunkMesh.geometry);
      socketRightThighBleed.add(wound, thighBleed.mesh);
    }
    if (side < 0) legs.left = legPivot;
    else legs.right = legPivot;
  });

  // =========================================================================
  // E. HOSPITAL SHORTS (draped cloth sculpt, skinned with the body)
  // =========================================================================
  const drapeGeo = decodePart('drape', THORAX_ORIGIN);
  addSkinning(drapeGeo);
  {
    // Woven texture mapped around the hips; baked occlusion darkens the folds
    const r = drapeGeo.attributes.aRest.array, ao = drapeGeo.attributes.aAO.array, col = drapeGeo.attributes.color.array, uv = new Float32Array((r.length / 3) * 2);
    for (let i = 0; i < r.length / 3; i++) {
      uv[i * 2] = r[i * 3] * 5; uv[i * 2 + 1] = (r[i * 3 + 2] + (r[i * 3 + 1] - 0.1) * Math.sign(r[i * 3 + 2]) * -0.6) * 5;
      for (let k = 0; k < 3; k++) col[i * 3 + k] = Math.pow(ao[i], 1.25);
    }
    drapeGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  const drapeMesh = castRec(new THREE.SkinnedMesh(drapeGeo, drapeMat));
  drapeMesh.name = 'Surgical_Drape_Mesh';
  drapeMesh.frustumCulled = false;
  drapeMesh.raycast = () => {};
  thoraxRoot.add(drapeMesh);

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([thoraxRoot, bodyBounceGroup, arms.left, arms.right, legs.left, legs.right, headGroup]);
  trunkMesh.bind(skeleton, trunkMesh.matrixWorld);
  drapeMesh.bind(skeleton, drapeMesh.matrixWorld);

  // =========================================================================
  // E2. BEDSIDE CLINICAL ATTACHMENTS (O2 Mask, ECG Pads, BP Cuff, Arm Laceration)
  // =========================================================================
  // 1. Clear oxygen mask: the rim follows the sculpted nose bridge, cheeks and chin
  const oxygenMaskGroup = new THREE.Group();
  oxygenMaskGroup.name = 'Clinical_OxygenMask';
  const o2ShellMat = new THREE.MeshPhysicalMaterial({
    color: 0xd5efe6, roughness: 0.10, clearcoat: 1.0, clearcoatRoughness: 0.05, transparent: true, opacity: 0.20, depthWrite: false, side: THREE.DoubleSide
  });
  const o2RimMat = new THREE.MeshPhysicalMaterial({ color: 0xbfe8d8, roughness: 0.25, transparent: true, opacity: 0.62, clearcoat: 0.6 });
  const o2PortMat = new THREE.MeshPhysicalMaterial({ color: 0x5cc9a4, roughness: 0.3, transparent: true, opacity: 0.88, clearcoat: 0.5 });
  const o2StrapMat = new THREE.MeshStandardMaterial({ color: 0x3fae86, roughness: 0.72 });
  const faceY = (x, z) => headHeight(x + HEAD_ORIGIN[0], z, HEAD_ORIGIN[1] + 0.05) - HEAD_ORIGIN[1];
  const rimAt = (a) => {
    const cx = Math.cos(a), x = 0.0385 + cx * 0.0500, z = Math.sin(a) * (0.0325 + 0.0045 * cx) * (cx < 0 ? 1 - 0.42 * cx * cx : 1);
    return new THREE.Vector3(x, faceY(x, z) + 0.0012, z);
  };
  {
    const seg = 48, rings = 10, pos = [], idx = [], rim = [];
    for (let i = 0; i <= seg; i++) rim.push(rimAt((i / seg) * Math.PI * 2));
    for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
      const t = j / rings, r = rim[i], k = Math.cos(t * Math.PI * 0.5 * 0.86), topX = 0.0470;
      pos.push(topX + (r.x - topX) * k, r.y + (0.1300 - r.y) * Math.sin(t * Math.PI * 0.5) , r.z * k);
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, c = a + seg + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const shell = new THREE.Mesh(g, o2ShellMat);
    shell.renderOrder = 4;
    oxygenMaskGroup.add(shell);
    oxygenMaskGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim.slice(0, -1), true), 96, 0.0020, 8, true), o2RimMat));
  }
  const o2Port = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0095, 0.020, 20), o2PortMat);
  o2Port.position.set(0.0480, 0.137, 0);
  oxygenMaskGroup.add(o2Port);
  const o2TubeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.048, 0.145, 0.0),
    new THREE.Vector3(0.062, 0.152, 0.022),
    new THREE.Vector3(0.092, 0.112, 0.080),
    new THREE.Vector3(0.115, 0.040, 0.150),
    new THREE.Vector3(0.090, -0.085, 0.260),
    new THREE.Vector3(-0.05, -0.122, 0.335)
  ]);
  oxygenMaskGroup.add(new THREE.Mesh(new THREE.TubeGeometry(o2TubeCurve, 40, 0.0030, 10, false), o2PortMat));
  {
    // Thin elastic strap lying on the skin: cheek -> above the ear -> occiput
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const th = 1.14 - (i / 28) * (Math.PI + 2.28);
      const x = 0.036 - 0.078 * smoothstep(0.90, 0.20, Math.sin(th));
      const r = ringRadius(headGeo, x + HEAD_ORIGIN[0], HEAD_ORIGIN[1], 0, th, 0.2, 0.004) + 0.0020;
      pts.push(new THREE.Vector3(x, Math.sin(th) * r, Math.cos(th) * r));
    }
    oxygenMaskGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.0016, 6, false), o2StrapMat));
  }
  headGroup.add(oxygenMaskGroup);

  // 2. ECG electrodes & lead wires, seated on the skin and riding each breath
  const ecgGroup = new THREE.Group();
  ecgGroup.name = 'Clinical_ECGElectrodes';
  const ecgFoamMat = new THREE.MeshStandardMaterial({ color: 0xb9bfc4, roughness: 0.80, transparent: true, opacity: 0.94 });
  const ecgGelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.35, transparent: true, opacity: 0.94 });
  const ecgPadMats = [ecgFoamMat, ecgGelMat];
  [0xf8fafc, 0x1e293b, 0x22c55e, 0xef4444, 0x92400e].forEach((col, idx) => {   // RA, LA, RL, LL, V1
    const a = ANCHORS['ecg' + idx], pad = new THREE.Group();
    pad.position.copy(toThorax(a));
    const up = new THREE.Vector3(0, 1, 0), tilt = new THREE.Quaternion().setFromUnitVectors(up, anchorNormal(a));
    const foam = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0170, 0.0026, 24), ecgFoamMat);
    const gel = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0080, 0.0045, 18), ecgGelMat);
    const snapMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.25, transparent: true, opacity: 0.96 });
    const snap = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0055, 0.0085, 16), snapMat);
    snap.position.y = 0.0045;
    const stack = new THREE.Group();
    stack.quaternion.copy(tilt); stack.position.addScaledVector(anchorNormal(a), 0.0014);
    stack.add(foam, gel, snap);
    pad.add(stack);
    const wireMat = new THREE.MeshStandardMaterial({ color: col === 0x1e293b ? 0x334155 : col, roughness: 0.55, transparent: true, opacity: 0.85 });
    ecgPadMats.push(snapMat, wireMat);
    // Leads lie across the chest, then drop off the patient's left side
    const p = pad.position, pts = [new THREE.Vector3(0, 0.009, 0)], z1 = -0.150, x1 = 0.10 + idx * 0.012;
    for (let k = 1; k <= 4; k++) {
      const f = k / 4, x = a[0] + (x1 - 0.26 - a[0]) * f * f, z = a[2] + (z1 - a[2]) * f;
      pts.push(new THREE.Vector3(x - a[0], bodyHeight(x, z, 0.12) - a[1] + 0.012, z - a[2]));
    }
    pts.push(new THREE.Vector3(x1 - p.x, -0.085 - p.y, -0.215 - p.z), new THREE.Vector3(x1 + 0.02 - p.x, -0.110 - p.y, -0.375 - p.z));
    const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0013, 6, false), wireMat);
    wire.position.copy(pad.position);
    conform(wire, a);
    ecgGroup.add(wire);
    ecgGroup.add(pad);
    follow(pad, a);
  });
  thoraxRoot.add(ecgGroup);

  // 3. NIBP cuff wrapped around the real right upper arm
  if (arms.right) {
    const o = arms.right.position, g = trunkMesh.geometry, seg = 40, rings = 12, x0 = -0.325, x1 = -0.205;
    const wrap = (from, to, pad) => {
      const pos = [], uv = [], idx = [];
      for (let j = 0; j <= rings; j++) {
        const t = j / rings, x = from + (to - from) * t, cz = 0.226 + (x + 0.325) * 0.17, cy = 0.092 - (x + 0.325) * 0.14;
        const raw = [];
        for (let i = 0; i < seg; i++) raw.push(ringRadius(g, x, cy, cz, (i / seg) * Math.PI * 2, 0.064, 0.007));
        const mean = raw.reduce((q, r) => q + r, 0) / seg;
        for (let i = 0; i <= seg; i++) {
          let r = 0; for (let k = -3; k <= 3; k++) r += raw[(i + k + seg) % seg] || mean;
          const th = (i / seg) * Math.PI * 2, puff = pad * Math.pow(Math.sin(Math.PI * (0.06 + 0.88 * t)), 0.35);
          r = r / 7 * 0.6 + mean * 0.4 + 0.002 + puff;
          pos.push(x - o.x, Math.max(0.002, cy + Math.sin(th) * r) - o.y, cz + Math.cos(th) * r - o.z); uv.push(i / seg, t);
        }
      }
      for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, c = a + seg + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q.setIndex(idx); q.computeVertexNormals();
      return q;
    };
    const cuffGroup = new THREE.Group();
    cuffGroup.name = 'Clinical_BPCuff_RightArm';
    cuffGroup.add(castRec(new THREE.Mesh(wrap(x0, x1, 0.0075), new THREE.MeshPhysicalMaterial({ color: 0x1d3350, roughness: 0.82, sheen: 0.4, sheenColor: new THREE.Color(0x3a5d80), side: THREE.DoubleSide }))));
    cuffGroup.add(new THREE.Mesh(wrap(-0.232, -0.224, 0.0088), new THREE.MeshStandardMaterial({ color: 0xa9b4be, roughness: 0.7, side: THREE.DoubleSide })));
    const hose = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.155, 0.010, 0.082), new THREE.Vector3(0.200, -0.040, 0.112), new THREE.Vector3(0.150, -0.098, 0.140), new THREE.Vector3(0.02, -0.103, 0.150), new THREE.Vector3(-0.10, -0.103, 0.168)
    ]);
    cuffGroup.add(new THREE.Mesh(new THREE.TubeGeometry(hose, 24, 0.0036, 8, false), new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.62 })));
    arms.right.add(cuffGroup);

    // 4. Minor forearm laceration
    const a = ANCHORS.armWound, w = new THREE.Mesh(buildWoundGeometry(a, bodyHeight, 0.021, 0.0045, 0.30, a), woundInnerMat);
    w.name = 'RightArm_MinorLaceration_Decal';
    w.position.set(a[0] - o.x, a[1] - o.y, a[2] - o.z);
    arms.right.add(w);
    armWound = w;
  }

  // 5. Case-specific skin injuries
  const injuries = buildInjuries({
    bodyGeo: trunkMesh.geometry, bodyHeight, headHeight, headGroup, thighWound, armWound,
    armRight: arms.right, armOrigin: arms.right.position.toArray(),
    legRight: legs.right, legOrigin: legs.right.position.toArray(),
    attachChest: (mesh, a) => { mesh.position.copy(toThorax(a)); conform(mesh, a); thoraxRoot.add(mesh); return mesh; }
  });

  // =========================================================================
  // F. INTERNAL 3D ANATOMY (Holographic X-Ray Cutaway + WebGL Stencil Ref 7 Portal)
  // =========================================================================
  const internalGroup = new THREE.Group();
  internalGroup.name = 'InternalAnatomy_XRay';
  internalGroup.visible = false;
  bodyBounceGroup.add(internalGroup);

  const xrayBoneMat = createXRayInternalOrganMaterial({
    xrayColor: 0x00e5ff, coreColor: 0x073854, fresnelPower: 1.75, stencilOnly: true, baseAlpha: 0.42, additive: false
  });
  const xrayTracheaMat = createXRayInternalOrganMaterial({
    xrayColor: 0x45f0ff, coreColor: 0x05283d, fresnelPower: 1.85, stencilOnly: true, baseAlpha: 0.40, additive: false
  });
  const xrayHeartMat = createXRayInternalOrganMaterial({
    xrayColor: 0xff3b58, coreColor: 0x9c0b20, alertColor: 0xff1e38, isPathology: 0.42, fresnelPower: 1.7, stencilOnly: true, baseAlpha: 0.68
  });
  // Right lung: healthy translucent pink-red with subtle breathing expansion
  const xrayLungRightMat = createXRayInternalOrganMaterial({
    xrayColor: 0xff7082, coreColor: 0x7d2334, alertColor: 0xff2233, isPathology: 0.0, fresnelPower: 1.85, stencilOnly: true, baseAlpha: 0.48
  });
  // Left lung: driven live by sim.pneumo (desaturated pale cyan-grey rim when collapsed!)
  const xrayLungLeftMat = createXRayInternalOrganMaterial({
    xrayColor: 0xff7082, coreColor: 0x7d2334, alertColor: 0x95c8db, isPathology: 0.0, fresnelPower: 1.65, stencilOnly: true, baseAlpha: 0.50
  });
  const xrayAirPocketMat = createXRayInternalOrganMaterial({
    xrayColor: 0x22e6ff, coreColor: 0x062030, alertColor: 0xff3b4d, isPathology: 0.72, fresnelPower: 1.5, stencilOnly: true, baseAlpha: 0.22, additive: false
  });
  const xraySpleenMat = createXRayInternalOrganMaterial({
    xrayColor: 0x2ee59d, coreColor: 0x083d30, alertColor: 0xff2b3e, isPathology: 0.0, fresnelPower: 1.75, stencilOnly: true, baseAlpha: 0.58
  });
  const xrayBleedHaloMat = createXRayInternalOrganMaterial({
    xrayColor: 0xff2b3e, coreColor: 0x780a16, alertColor: 0xff1e30, isPathology: 1.0, fresnelPower: 1.55, stencilOnly: true, baseAlpha: 0.30, additive: false
  });
  const allXRayMats = [
    xrayBoneMat, xrayTracheaMat, xrayHeartMat, xrayLungLeftMat, xrayLungRightMat,
    xrayAirPocketMat, xraySpleenMat, xrayBleedHaloMat
  ];

  // 0. Translucent Holographic Cyan Torso Shell Overlay (Fresnel + scan sweep)
  const holoTorsoMat = createHoloTorsoShellMaterial();
  const holoTorsoMesh = new THREE.Mesh(trunkMesh.userData.holo, holoTorsoMat);
  holoTorsoMesh.name = 'Holo_TorsoShell_Overlay';
  holoTorsoMesh.position.copy(thoraxRoot.position);
  holoTorsoMesh.scale.set(1.006, 1.028, 1.024);
  holoTorsoMesh.renderOrder = 16;
  internalGroup.add(holoTorsoMesh);

  // CT Scan Axial Slice Ring Plane (hidden outside CT Scan mode)
  const ctSliceMat = createCTSlicePlaneMaterial();
  const ctSlicePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.34), ctSliceMat);
  ctSlicePlane.name = 'CT_AxialSlice_Plane';
  ctSlicePlane.rotation.y = Math.PI / 2;
  ctSlicePlane.position.set(-0.22, 0.132, 0);
  ctSlicePlane.visible = false;
  ctSlicePlane.renderOrder = 26;
  internalGroup.add(ctSlicePlane);

  // 1. Segmented Vertebral Spine Column (Cervical -> Thoracic -> Lumbar)
  const spineGroup = new THREE.Group();
  spineGroup.name = 'Organ_Spine';
  for (let i = 0; i < 16; i++) {
    const vx = -0.49 + i * 0.042;
    const rad = i < 4 ? 0.014 : (i < 11 ? 0.017 : 0.020);
    const vert = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.08, 0.026, 8), xrayBoneMat);
    vert.rotation.z = Math.PI / 2;
    vert.position.set(vx, 0.068 - (i > 10 ? 0.004 : 0), 0);
    spineGroup.add(vert);
  }
  internalGroup.add(spineGroup);

  // 2. Clavicles (Paired S-Curved Collarbones) & Sternum Plate
  const clavicleGroup = new THREE.Group();
  clavicleGroup.name = 'Organ_Clavicles';
  [-1, 1].forEach((side) => {
    const clavCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.435, 0.184, side * 0.014),
      new THREE.Vector3(-0.442, 0.194, side * 0.072),
      new THREE.Vector3(-0.430, 0.188, side * 0.135),
      new THREE.Vector3(-0.415, 0.168, side * 0.182)
    ]);
    clavicleGroup.add(new THREE.Mesh(new THREE.TubeGeometry(clavCurve, 12, 0.0068, 6, false), xrayBoneMat));
  });
  internalGroup.add(clavicleGroup);

  const sternumGroupXray = new THREE.Group();
  sternumGroupXray.name = 'Organ_Sternum';
  const manubrium = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.014, 0.048), xrayBoneMat);
  manubrium.position.set(-0.405, 0.192, 0);
  const sternBody = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.013, 0.030), xrayBoneMat);
  sternBody.position.set(-0.305, 0.196, 0);
  const xiphoid = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.036, 6), xrayBoneMat);
  xiphoid.rotation.z = -Math.PI / 2;
  xiphoid.position.set(-0.214, 0.190, 0);
  sternumGroupXray.add(manubrium, sternBody, xiphoid);
  internalGroup.add(sternumGroupXray);

  // 3. Curved Paired 3D Ribcage (10 refined pairs wrapping thoracic cavity)
  const ribcageGroup = new THREE.Group();
  ribcageGroup.name = 'Organ_Ribcage';
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const rx = -0.422 + i * 0.034;
    const widthZ = 0.132 + Math.sin(t * Math.PI * 0.88) * 0.048;
    const heightY = 0.088 + Math.sin(t * Math.PI * 0.82) * 0.032;
    const connectsSternum = i < 7;
    [-1, 1].forEach((side) => {
      const endZ = connectsSternum ? side * 0.018 : side * (0.048 + (i - 6) * 0.022);
      const ribCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(rx - 0.012, 0.070, side * 0.018),
        new THREE.Vector3(rx + 0.006, 0.104, side * widthZ),
        new THREE.Vector3(rx + 0.024, 0.078 + heightY, side * (widthZ * 0.68)),
        new THREE.Vector3(rx + 0.030, (connectsSternum ? 0.086 : 0.068) + heightY, endZ)
      ]);
      const ribRad = connectsSternum ? 0.0056 : 0.0044;
      const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 12, ribRad, 6, false), xrayBoneMat);
      ribcageGroup.add(rib);
    });
  }
  internalGroup.add(ribcageGroup);

  // 4. Branching Trachea & Primary/Secondary Bronchi
  const tracheaGroup = new THREE.Group();
  tracheaGroup.name = 'Organ_Trachea_Bronchi';
  const tracheaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.525, 0.145, 0),
    new THREE.Vector3(-0.445, 0.148, 0),
    new THREE.Vector3(-0.372, 0.142, 0)
  ]);
  tracheaGroup.add(new THREE.Mesh(new THREE.TubeGeometry(tracheaCurve, 10, 0.011, 8, false), xrayTracheaMat));
  // Cartilage tracheal rings
  for (let r = 0; r < 6; r++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0018, 6, 12), xrayBoneMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(-0.505 + r * 0.022, 0.146, 0);
    tracheaGroup.add(ring);
  }
  // Left & Right mainstem bronchi branching inside lungs
  [-1, 1].forEach((side) => {
    const mainBronchus = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.372, 0.142, 0),
      new THREE.Vector3(-0.338, 0.136, side * 0.046),
      new THREE.Vector3(-0.302, 0.130, side * 0.088)
    ]);
    tracheaGroup.add(new THREE.Mesh(new THREE.TubeGeometry(mainBronchus, 8, 0.0072, 6, false), xrayTracheaMat));
    // Secondary bronchial branches
    const upperBranch = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.338, 0.136, side * 0.046),
      new THREE.Vector3(-0.352, 0.144, side * 0.082)
    ]);
    const lowerBranch = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.302, 0.130, side * 0.088),
      new THREE.Vector3(-0.248, 0.124, side * 0.102)
    ]);
    tracheaGroup.add(new THREE.Mesh(new THREE.TubeGeometry(upperBranch, 6, 0.0040, 5, false), xrayTracheaMat));
    tracheaGroup.add(new THREE.Mesh(new THREE.TubeGeometry(lowerBranch, 6, 0.0044, 5, false), xrayTracheaMat));
  });
  internalGroup.add(tracheaGroup);

  // 5. Live Beating 3D Heart (Organ_Heart — slightly left of sternum, -Z)
  const heartGroup = new THREE.Group();
  heartGroup.name = 'Organ_Heart';
  heartGroup.position.set(-0.265, 0.144, -0.026);
  internalGroup.add(heartGroup);

  const heartVentricle = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 14), xrayHeartMat);
  heartVentricle.scale.set(1.22, 0.94, 0.96);
  heartVentricle.rotation.y = 0.30;
  heartGroup.add(heartVentricle);

  const heartAtrium = new THREE.Mesh(new THREE.SphereGeometry(0.027, 12, 10), xrayHeartMat);
  heartAtrium.position.set(-0.032, 0.015, 0.012);
  heartGroup.add(heartAtrium);

  const aortaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.024, 0.018, 0.0),
    new THREE.Vector3(-0.062, 0.032, 0.006),
    new THREE.Vector3(-0.072, 0.012, -0.014)
  ]);
  heartGroup.add(new THREE.Mesh(new THREE.TubeGeometry(aortaCurve, 8, 0.009, 6, false), xrayHeartMat));

  // 6. 3D Left & Right Lungs (Left Lung -Z reflects pneumothorax collapse!)
  const lungGeo = makeLathe([
    [0.001, -0.098],
    [0.044, -0.072],
    [0.062, -0.012],
    [0.066, 0.056],
    [0.052, 0.088],
    [0.001, 0.098]
  ], 16);
  lungGeo.rotateZ(-Math.PI / 2);
  lungGeo.scale(1.02, 0.78, 0.88);

  const organLungLeft = new THREE.Mesh(lungGeo, xrayLungLeftMat);
  organLungLeft.name = 'Organ_LungLeft';
  organLungLeft.position.set(-0.278, 0.134, -0.088);
  internalGroup.add(organLungLeft);

  const organLungRight = new THREE.Mesh(lungGeo, xrayLungRightMat);
  organLungRight.name = 'Organ_LungRight';
  organLungRight.position.set(-0.278, 0.134, 0.088);
  internalGroup.add(organLungRight);

  // Left-sided pleural air pocket (visible during Tension Pneumothorax)
  const pleuralAirPocket = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 12), xrayAirPocketMat);
  pleuralAirPocket.scale.set(1.36, 0.72, 0.90);
  pleuralAirPocket.position.set(-0.285, 0.148, -0.118);
  pleuralAirPocket.name = 'Organ_PleuralAirPocket';
  pleuralAirPocket.visible = false;
  internalGroup.add(pleuralAirPocket);

  // 7. 3D Spleen & Internal Bleed Fluid Halo (LUQ Abdomen, -Z)
  const organSpleen = new THREE.Group();
  organSpleen.name = 'Organ_Spleen';
  organSpleen.position.set(0.045, 0.136, -0.092);
  internalGroup.add(organSpleen);

  const spleenBody = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 12), xraySpleenMat);
  spleenBody.scale.set(1.25, 0.76, 0.98);
  organSpleen.add(spleenBody);

  const spleenHalo = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 12), xrayBleedHaloMat);
  spleenHalo.scale.set(1.32, 0.64, 1.16);
  spleenHalo.visible = false;
  organSpleen.add(spleenHalo);

  // Depth-sorted render order inside thoracic cavity
  organLungLeft.renderOrder = 19;
  organLungRight.renderOrder = 19;
  pleuralAirPocket.renderOrder = 20;
  organSpleen.traverse((o) => { if (o.isMesh) o.renderOrder = 21; });
  spleenHalo.renderOrder = 20;
  heartGroup.traverse((o) => { if (o.isMesh) o.renderOrder = 22; });
  spineGroup.traverse((o) => { if (o.isMesh) o.renderOrder = 18; });
  tracheaGroup.traverse((o) => { if (o.isMesh) o.renderOrder = 23; });
  clavicleGroup.traverse((o) => { if (o.isMesh) o.renderOrder = 24; });
  sternumGroupXray.traverse((o) => { if (o.isMesh) o.renderOrder = 24; });
  ribcageGroup.traverse((o) => { if (o.isMesh) o.renderOrder = 25; });

  // =========================================================================
  // G. ALL 9 CLEAN NAMED CLINICAL ATTACHMENT SOCKETS
  // =========================================================================
  const sockets = {
    Socket_Airway_Mouth: createSocket('Socket_Airway_Mouth', headGroup, 0.0614, 0.086, 0),
    Socket_Sternum_CPR: createSocket('Socket_Sternum_CPR', sternumGroup, 0.0, ANCHORS.sternum[1] - 0.115 - 0.095, 0),
    Socket_2ndICS_Needle: createSocket('Socket_2ndICS_Needle', leftChestGroup, ANCHORS.needle[0] + 0.30, ANCHORS.needle[1] - 0.210, ANCHORS.needle[2] + 0.088),
    Socket_Defib_RightSternum: createSocket('Socket_Defib_RightSternum', thoraxRoot, ANCHORS.sternumPad[0] + 0.26, ANCHORS.sternumPad[1] - 0.110, ANCHORS.sternumPad[2]),
    Socket_Defib_LeftApex: createSocket('Socket_Defib_LeftApex', thoraxRoot, ANCHORS.apexPad[0] + 0.26, ANCHORS.apexPad[1] - 0.110, ANCHORS.apexPad[2]),
    Socket_LeftArm_IV: socketLeftArmIV,
    Socket_Finger_SpO2: socketFingerSpO2,
    Socket_Abdomen_Spleen: createSocket('Socket_Abdomen_Spleen', pelvisGroup, 0.045, ANCHORS.spleen[1], -0.092),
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
    followers,
    conformers,
    leftChestGroup,
    rightChestGroup,
    sternumGroup,
    leftShoulderGroup,
    rightShoulderGroup,
    neckGroup,
    headGroup,
    oxygenMaskGroup,
    ecgGroup,
    defibPads: {
      sternumPad: padRightSternum,
      apexPad: padLeftApex,
      sternumGlowMat,
      apexGlowMat,
      cables: defibLeadCables
    },
    injuries,
    thighBleed,
    cprHandsGroup,
    carotidPulseMeshes: [],
    eyes,
    arms,
    legs,
    spo2ClipMesh,
    spo2LedMat,
    internalGroup,
    holoTorsoMesh,
    ctSlicePlane,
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
      skinFace: faceSkinMat,
      lipExtremity: lipExtremityMat,
      drape: drapeMat,
      woundInner: woundInnerMat,
      ecgPadMats,
      sssUniforms: [skin.uniforms],
      nail: nailMat,
      holoTorso: holoTorsoMat,
      ctSlice: ctSliceMat,
      xrayBone: xrayBoneMat,
      xrayTrachea: xrayTracheaMat,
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
    xrayMode: 'off',
    xrayFade: 0.0,
    xrayTargetFade: 0.0,
    xrayCutawayTarget: 1.0,
    ctSliceActive: false,
    ctSliceX: -0.22,
    _lastDeformSig: ''
  };
}

// ---------------------------------------------------------------------------
// 4. REAL-TIME PHYSIOLOGY, SHADER & SEAMLESS DEFORMATION UPDATE (60 FPS)
// ---------------------------------------------------------------------------
const BASE_SKIN_COLOR = new THREE.Color(0xffffff);
const PALLOR_SKIN_COLOR = new THREE.Color(0xd8d2cb);   // Realistic pale/ashen
const CYANOSIS_SKIN_COLOR = new THREE.Color(0x9aa4b4); // Subtle desaturated hypoxic cool tint

const BASE_LIP_COLOR = new THREE.Color(0xa0594f);      // Natural muted dusty rose
const PALLOR_LIP_COLOR = new THREE.Color(0xa68e88);
const CYANOSIS_LIP_COLOR = new THREE.Color(0x6f6e8a);  // Natural desaturated hypoxic blue-grey

const NAIL_TINT = new THREE.Color(0xd9b3a2);
const tmpColor = new THREE.Color();

export function triggerPatientDefibJolt(rig) {
  if (!rig) return;
  rig.joltTimer = 0.0;
}

export function setPatientXRayMode(rig, modeOrBool, options = {}) {
  if (!rig) return;
  const mode = typeof modeOrBool === 'string' ? modeOrBool : (modeOrBool ? 'full' : 'off');
  rig.xrayMode = mode;
  const isFullCutaway = mode === 'full';
  const useStencil = mode === 'stencil';

  rig.xrayTargetFade = mode === 'off' ? 0.0 : 1.0;
  rig.xrayCutawayTarget = isFullCutaway ? (options.skinOpacity ?? 0.30) : 1.0;
  rig.ctSliceActive = Boolean(options.ctSlice);
  if (typeof options.ctSliceX === 'number') rig.ctSliceX = options.ctSliceX;

  if (mode !== 'off') rig.internalGroup.visible = true;

  rig.materials.allXRayMats.forEach((m) => {
    m.stencilWrite = useStencil;
    m.stencilRef = 7;
    m.stencilFunc = useStencil ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc;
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
  if (rig.materials.skinFace) rig.materials.skinFace.color.copy(tmpColor);

  // Lips & nailbeds: natural muted dusty rose (#b57b70) -> desaturated hypoxic blue-grey (#6f6e8a) ONLY when SpO2 < 85%
  const lipCyanosis = Math.max(0, Math.min(1, (85 - sim.spo2) / 20));
  tmpColor.copy(BASE_LIP_COLOR).lerp(PALLOR_LIP_COLOR, pallor * 0.55);
  tmpColor.lerp(CYANOSIS_LIP_COLOR, lipCyanosis);
  rig.materials.lipExtremity.color.copy(tmpColor);
  rig.materials.nail.color.copy(tmpColor).lerp(NAIL_TINT, 0.45);

  // Shock diaphoresis: forehead, nose & upper sternum turn clammy (masked in the skin shader)
  rig.materials.sssUniforms.forEach((u) => { u.uSweat.value = sweat; });

  // Warm reddish-amber Subsurface Scattering attenuated during hypovolemic shock & cyanosis
  const sssStrength = Math.max(0.05, 0.38 * (1 - pallor * 0.80 - cyanosis * 0.58));
  if (rig.materials.sssUniforms) {
    rig.materials.sssUniforms.forEach((u) => { u.uSSSStrength.value = sssStrength; });
  }

  if (rig.materials.woundInner && rig.materials.woundInner.uniforms) {
    rig.materials.woundInner.uniforms.uTime.value = timeSec;
    rig.materials.woundInner.uniforms.uPulseRate.value = sim.isArrest ? 0.3 : Math.max(1.2, (sim.hr / 60) * 6.28);
  }

  // Smooth holographic X-Ray fade-in / fade-out transition
  const targetFade = rig.xrayTargetFade ?? 0;
  const fadeSpeed = targetFade > rig.xrayFade ? 5.2 : 4.2;
  rig.xrayFade += (targetFade - rig.xrayFade) * Math.min(1, dt * fadeSpeed);
  if (Math.abs(rig.xrayFade - targetFade) < 0.004) rig.xrayFade = targetFade;
  rig.internalGroup.visible = rig.xrayFade > 0.01;

  const isCutawayFade = rig.xrayMode === 'full' && rig.xrayFade > 0.02;
  const targetSkinOp = 1.0 + (rig.xrayCutawayTarget - 1.0) * rig.xrayFade;
  [rig.materials.skinBody, rig.materials.skinFace, rig.materials.drape].forEach((m) => {
    if (!m) return;
    m.transparent = isCutawayFade || targetSkinOp < 0.99;
    m.opacity = targetSkinOp;
    m.depthWrite = !isCutawayFade;
  });
  if (rig.materials.ecgPadMats) {
    const ecgOp = 0.94 - rig.xrayFade * (rig.xrayMode === 'full' ? 0.56 : 0.0);
    rig.materials.ecgPadMats.forEach((m) => { m.opacity = ecgOp; });
  }

  if (rig.materials.allXRayMats) {
    for (let i = 0; i < rig.materials.allXRayMats.length; i++) {
      const xm = rig.materials.allXRayMats[i];
      xm.uniforms.uTime.value = timeSec;
      xm.uniforms.uOpacity.value = rig.xrayFade;
      xm.uniforms.uSliceActive.value = rig.ctSliceActive ? 1.0 : 0.0;
      xm.uniforms.uSliceX.value = rig.ctSliceX;
    }
  }
  if (rig.materials.holoTorso) {
    rig.materials.holoTorso.uniforms.uTime.value = timeSec;
    rig.materials.holoTorso.uniforms.uOpacity.value = rig.xrayMode === 'full' ? rig.xrayFade : rig.xrayFade * 0.25;
    rig.materials.holoTorso.uniforms.uSliceActive.value = rig.ctSliceActive ? 1.0 : 0.0;
    rig.materials.holoTorso.uniforms.uSliceX.value = rig.ctSliceX;
  }
  if (rig.ctSlicePlane && rig.materials.ctSlice) {
    rig.ctSlicePlane.visible = rig.ctSliceActive && rig.xrayFade > 0.05;
    rig.ctSlicePlane.position.x = rig.ctSliceX;
    rig.materials.ctSlice.uniforms.uTime.value = timeSec;
    rig.materials.ctSlice.uniforms.uOpacity.value = rig.ctSliceActive ? rig.xrayFade : 0.0;
  }

  rig.injuries.update(sim, rig.xrayFade > 0.02);
  // Allergic hives spread over the skin while the reaction is active
  rig.materials.sssUniforms.forEach((u) => { u.uHives.value += (Math.min(1, sim.anaphylaxis * 1.15) - u.uHives.value) * Math.min(1, dt * 2.5); });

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
  const rightBreath = Math.max(spontWave, sim.manualChestVis);
  const leftBreath = Math.max(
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

  const cprDrop = cprDepth * 0.050;
  const bellyRise = avgBreath * 0.014;
  const shoulderDrop = cprDepth * 0.011;
  const surfaceShift = (w, o) => w[o] * leftRiseY + w[o + 1] * rightRiseY + w[o + 3] * bellyRise + w[o + 5] * pulseAmp - w[o + 2] * cprDrop - w[o + 4] * shoulderDrop;

  // Deform only the skin that actually breathes / compresses / pulses
  const spread = (w, o, z) => (z >= 0 ? 1 : -1) * smoothstep(0, 0.05, Math.abs(z)) * (w[o] * leftRiseY + w[o + 1] * rightRiseY) * 0.35;
  if (rig.trunkMesh && rig.trunkMesh.geometry) {
    const posAttr = rig.trunkMesh.geometry.attributes.position;
    const arr = posAttr.array;
    const { base, active, deformWeights: w } = rig.trunkMesh.userData;
    for (let k = 0; k < active.length; k++) {
      const bi = active[k] * 3, wi = k * 6;
      arr[bi + 1] = base[bi + 1] + surfaceShift(w, wi);
      arr[bi + 2] = base[bi + 2] + spread(w, wi, base[bi + 2]);
    }
    posAttr.needsUpdate = true;
  }
  if (rig.conformers) rig.conformers.forEach(({ attr, base, w, z }) => {
    for (let i = 0; i < z.length; i++) {
      attr.array[i * 3 + 1] = base[i * 3 + 1] + surfaceShift(w, i * 6);
      attr.array[i * 3 + 2] = base[i * 3 + 2] + spread(w, i * 6, z[i]);
    }
    attr.needsUpdate = true;
  });
  if (rig.followers) rig.followers.forEach((f) => { f.obj.position.y = f.baseY + surfaceShift(f.w, 0); });

  // Keep socket parent anchors synchronized with the deformed surface
  rig.sternumGroup.position.y = 0.095 + ((leftRiseY + rightRiseY) * 0.5) - cprDepth * 0.050;
  rig.leftChestGroup.position.y = 0.095 + leftRiseY - cprDepth * 0.024;
  rig.rightChestGroup.position.y = 0.095 + rightRiseY - cprDepth * 0.024;
  rig.bellyDomeGroup.position.y = 0.200 + avgBreath * 0.014;
  rig.leftShoulderGroup.position.y = 0.005 - cprDepth * 0.011;
  rig.rightShoulderGroup.position.y = 0.005 - cprDepth * 0.011;

  // Animate gloved ER responder CPR hands when CPR mode or active compressions are running
  if (rig.cprHandsGroup) {
    const showHands = Boolean(sim.isCPRActive || sim._cprModeActive);
    rig.cprHandsGroup.visible = showHands;
    if (showHands) {
      // Gentle hover cadence at 110 BPM when waiting, firmly planted on sternum during push
      const hover = sim.isCPRActive ? 0 : (Math.sin(timeSec * (110 / 60) * Math.PI * 2) * 0.5 + 0.5) * 0.024;
      rig.cprHandsGroup.position.y = 0.016 + hover - cprDepth * 0.006;
    }
  }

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

  const rScale = 1 + rightBreath * 0.14;
  rig.organs.lungRight.scale.set(rScale, rScale, rScale);

  // Left lung (-Z) driven live by tension pneumothorax state (deflated ~40% when collapsed!)
  const collapse = sim.pneumo;
  const lBase = 1 - collapse * 0.46;
  const lScale = lBase * (1 + leftBreath * 0.12);
  rig.organs.lungLeft.scale.set(lScale, lScale, lScale);
  rig.organs.lungLeft.position.z = -0.088 + collapse * 0.022;

  const hasPneumo = collapse > 0.08;
  rig.organs.pleuralAirPocket.visible = hasPneumo;
  if (rig.materials.xrayLungLeft.uniforms) {
    rig.materials.xrayLungLeft.uniforms.uIsPathology.value = hasPneumo ? Math.min(1.0, collapse * 1.15) : 0.0;
  }
  if (rig.materials.xrayLungRight.uniforms) {
    rig.materials.xrayLungRight.uniforms.uIsPathology.value = 0.0;
  }

  // Heart pulsing intensity mirrors rhythm
  if (rig.materials.xrayHeart.uniforms) {
    rig.materials.xrayHeart.uniforms.uIsPathology.value = sim.isArrest ? 0.9 : (sim.hr > 115 || sim.hr < 50 ? 0.65 : 0.35);
  }

  // Spleen bleed highlight proportional to internal bleed severity
  const bleedRatio = sim.isIntClamped ? 0 : Math.max(0, Math.min(1, sim.intBleed / 28));
  const hasIntBleed = bleedRatio > 0.02;
  rig.organs.spleenHalo.visible = hasIntBleed;
  if (rig.materials.xraySpleen.uniforms) {
    rig.materials.xraySpleen.uniforms.uIsPathology.value = bleedRatio;
    // Healthy/controlled stays emerald; bleeding shifts coral red
    rig.materials.xraySpleen.uniforms.uXRayColor.value.setHex(sim.isIntClamped ? 0x2ee59d : (hasIntBleed ? 0xff4d5a : 0xff707d));
    rig.materials.xraySpleen.uniforms.uCoreColor.value.setHex(sim.isIntClamped ? 0x0b4a3a : (hasIntBleed ? 0x7a0c18 : 0x561c2c));
  }
  if (hasIntBleed) {
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * (5.5 + bleedRatio * 3.5));
    const hScale = 0.92 + bleedRatio * 0.25 + pulse * (0.14 + bleedRatio * 0.16);
    rig.organs.spleenHalo.scale.set(1.32 * hScale, 0.64 * hScale, 1.16 * hScale);
  }
}
