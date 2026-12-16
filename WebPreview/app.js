/**
 * TraumaCraft: Part 3 — Cinematic ER Trauma Bay Renderer (Three.js r170 WebGL)
 * Features:
 *  - ACES Filmic Tonemapping (exposure 1.08) + PMREM RoomEnvironment IBL
 *  - Selective HDR Bloom (UnrealBloomPass threshold 0.92, strength 0.58, radius 0.65)
 *  - 3-Point + Physiology-Coupled Dynamic Emergency Rim Lighting + Volumetric Surgical Lamp Cone
 *  - Calibrated PBR Material Library (Brushed Steel, Pebbled Leather, Silicone, Cotton, Obsidian Glass)
 *  - Realistic 3D Human Patient Rig (patientRig.js) with SSS Skin, Cyanosis, Pallor, Diaphoresis & .GLB Export
 *  - True 3D WebGL Stencil Ref 7 Handheld X-Ray / Ultrasound Portal Scanner + Full 3D X-Ray Cutaway
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

import {
  buildPatientRig,
  updatePatientRig,
  setPatientXRayMode,
  triggerPatientDefibJolt
} from './patientRig.js';

import {
  createMedicalMaterialLibrary,
  createVolumetricLampConeMaterial,
  createXRayScannerMaskMaterial
} from './medicalShaders.js';
import { MedicalVFXManager } from './vfxSystem.js';

const audio = new window.MedicalAudioEngine();
const sim = new window.PhysiologySimulation(audio);

// Progression & Tool state
// Toggle: false = Paid-App mode (all cases & Sandbox unlocked, in-app paywall disabled);
// set to true later to re-enable the Free + Pro Surgeon Pass IAP paywall.
const ENABLE_IN_APP_PAYWALL = false;
if (!ENABLE_IN_APP_PAYWALL) {
  localStorage.setItem('TraumaCraft_PaidFounder', '1');
}
let hasProPass = !ENABLE_IN_APP_PAYWALL
  || localStorage.getItem('TraumaCraft_ProPass') === '1'
  || localStorage.getItem('TraumaCraft_PaidFounder') === '1';
let activeTool = null;
let fullXRayToggle = false;

// Defib state
const energyLevels = [100, 150, 200, 300];
let energyIdx = 2;
let paddlesPlaced = false;
let isCharging = false;
let isCharged = false;
let chargeProg = 0;
let arcFlashTimer = 0;

// CPR state
let cprTimes = [];
let cprMetronomePhase = 0;
let cprCombo = 0;

// Game-Feel Trauma Camera Shake & Accessibility (game-feel SKILL.md)
let cameraTrauma = 0;
let traumaTime = 0;
let shakeStrength = 1.0;
let reduceFlashing = false;
let hitStopRemaining = 0;

// Persisted User Settings (localStorage)
const PREF_KEYS = {
  DISCLAIMER: 'TraumaCraft_DisclaimerAccepted',
  AUDIO_MUTED: 'TraumaCraft_AudioMuted',
  VOLUME: 'TraumaCraft_MasterVolume',
  HAPTICS: 'TraumaCraft_HapticsEnabled',
  QUALITY: 'TraumaCraft_GraphicsQuality'
};
let hapticsEnabled = localStorage.getItem(PREF_KEYS.HAPTICS) !== '0';
let graphicsQuality = localStorage.getItem(PREF_KEYS.QUALITY) === 'low' ? 'low' : 'high';
const savedMuted = localStorage.getItem(PREF_KEYS.AUDIO_MUTED) === '1';
const savedVolRaw = Number(localStorage.getItem(PREF_KEYS.VOLUME));
let masterVolumePct = Number.isFinite(savedVolRaw) && localStorage.getItem(PREF_KEYS.VOLUME) !== null
  ? Math.max(0, Math.min(100, savedVolRaw))
  : 85;
audio.enabled = !savedMuted;
if (audio.setVolume) audio.setVolume(masterVolumePct / 100);

function triggerHaptic(pattern) {
  if (hapticsEnabled && navigator.vibrate) {
    navigator.vibrate(pattern);
  }
}

function addCameraTrauma(amount) {
  cameraTrauma = Math.min(1.0, cameraTrauma + amount);
}

function spawnCPRPopup(label, cls) {
  const layer = document.getElementById('cprPopupsLayer');
  if (!layer) return;
  const el = document.createElement('div');
  el.className = `cpr-float-popup ${cls}`;
  el.textContent = label;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 800);
}

// X-Ray Scanner state
let scannerNormX = 0.5, scannerNormY = 0.5;
let scannerWorldTarget = new THREE.Vector3(-0.14, 1.32, 0.0);
let lungHover = 0, spleenHover = 0;

// Toast helper
let toastTimeout = null;
function showToast(msg) {
  const el = document.getElementById('toastBanner');
  document.getElementById('toastText').textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.add('hidden'), 4500);
}
sim.onToast = showToast;
window.icuSim = sim;
window.getDefibState = () => ({ paddlesPlaced, isCharging, isCharged });

// ---------------------------------------------------------------------------
// 1. LIVE PROCEDURAL ECG & PLETH WAVEFORM RENDERER (Shared by 3D Monitor & HUD)
// ---------------------------------------------------------------------------
const monCanvas = document.createElement('canvas');
monCanvas.width = 512;
monCanvas.height = 256;
const monCtx = monCanvas.getContext('2d');
const hudMonCanvas = document.getElementById('hudMonitorCanvas');
const hudMonCtx = hudMonCanvas.getContext('2d');

const SAMPLES = 220;
const ecgBuf = new Float32Array(SAMPLES);
const plethBuf = new Float32Array(SAMPLES);
let writeIdx = 0;
let sweepAcc = 0;
let cardiacPhase = 0;

function gauss(x, c, s, a) {
  const d = (x - c) / s;
  return a * Math.exp(-0.5 * d * d);
}

function evalPQRS(p, w, rH) {
  return gauss(p, 0.16, 0.032 * w, 0.16)
    - gauss(p, 0.275, 0.011 * w, 0.18)
    + gauss(p, 0.305, 0.013 * w, rH)
    - gauss(p, 0.335, 0.014 * w, 0.30)
    + gauss(p, 0.54, 0.052 * w, 0.28);
}

function evalECG(p, t) {
  if (sim.rhythm === 'Asystole') {
    return (Math.sin(t * 2.5) * 0.015) + (sim.isCPRActive ? Math.sin(t * 11.5) * 0.28 * sim.cprQuality : 0);
  }
  if (sim.rhythm === 'VFib') {
    return Math.max(-0.85, Math.min(0.85,
      Math.sin(t * 23) * 0.34 + Math.sin(t * 37.3 + 1.4) * 0.25 + Math.sin(t * 53.7 + 2.9) * 0.18));
  }
  if (sim.rhythm === 'VTach') {
    return gauss(p, 0.28, 0.085, 1.05) - gauss(p, 0.52, 0.11, 0.72) + gauss(p, 0.78, 0.09, 0.15);
  }
  if (sim.rhythm === 'SinusBradycardia') return evalPQRS(p, 1.35, 1.0);
  if (sim.rhythm === 'SinusTachycardia') return evalPQRS(p, 0.78, 1.12);
  return evalPQRS(p, 1.0, 1.05);
}

function evalPleth(p, t) {
  if (sim.isArrest) {
    if (!sim.isCPRActive && sim.cprPulseSpike <= 0.01) return 0;
    const pulseBump = sim.cprPulseSpike * 0.85;
    const cyclic = sim.isCPRActive ? Math.max(0, Math.sin(t * 11.5)) * 0.35 * sim.cprQuality : 0;
    return Math.min(1.0, Math.max(pulseBump, cyclic)) - 0.15;
  }
  const shifted = (p + 0.82) % 1;
  let scale = Math.max(0.12, Math.min(1.15, (sim.sys - sim.dia) / 42));
  if (sim.rhythm === 'VTach') scale *= 0.35;
  return ((gauss(shifted, 0.24, 0.075, 0.95) + gauss(shifted, 0.44, 0.095, 0.42)) - 0.35) * scale;
}

function drawMonitorTrace(ctx, w, h, showNumerics) {
  ctx.fillStyle = '#03080e';
  ctx.fillRect(0, 0, w, h);

  // Subtle hospital grid
  ctx.strokeStyle = 'rgba(34, 230, 255, 0.07)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 28) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y < h; y += 28) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

  const traceW = showNumerics ? w * 0.70 : w;
  const gap = 9;

  const isMobileCtx = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  // Green ECG Trace
  ctx.strokeStyle = '#2cf568';
  ctx.lineWidth = showNumerics ? 2.8 : 1.9;
  ctx.shadowColor = '#2cf568';
  ctx.shadowBlur = isMobileCtx ? 0 : 7;
  ctx.beginPath();
  let penDown = false;
  for (let i = 0; i < SAMPLES; i++) {
    const distAhead = (i - writeIdx + SAMPLES) % SAMPLES;
    if (distAhead > 0 && distAhead < gap) { penDown = false; continue; }
    const x = (i / (SAMPLES - 1)) * traceW;
    const y = h * 0.33 - ecgBuf[i] * (h * 0.24);
    if (!penDown) { ctx.moveTo(x, y); penDown = true; } else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Cyan Pleth / SpO2 Trace
  ctx.strokeStyle = '#22e6ff';
  ctx.shadowColor = '#22e6ff';
  ctx.lineWidth = showNumerics ? 2.4 : 1.6;
  ctx.beginPath();
  penDown = false;
  for (let i = 0; i < SAMPLES; i++) {
    const distAhead = (i - writeIdx + SAMPLES) % SAMPLES;
    if (distAhead > 0 && distAhead < gap) { penDown = false; continue; }
    const x = (i / (SAMPLES - 1)) * traceW;
    const y = h * 0.74 - plethBuf[i] * (h * 0.16);
    if (!penDown) { ctx.moveTo(x, y); penDown = true; } else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Scanning cursor line
  const scanX = (writeIdx / (SAMPLES - 1)) * traceW;
  ctx.fillStyle = 'rgba(34, 230, 255, 0.25)';
  ctx.fillRect(scanX, 0, 3, h);

  if (showNumerics) {
    const rx = traceW + 14;
    ctx.font = 'bold 42px Consolas, monospace';
    ctx.fillStyle = sim.isArrest ? '#ff3b47' : '#2cf568';
    ctx.fillText(sim.isArrest ? '---' : String(Math.round(sim.hr)), rx, 56);

    ctx.font = 'bold 26px Consolas, monospace';
    ctx.fillStyle = sim.sys < 90 ? '#ff4a54' : '#ffffff';
    ctx.fillText(`${Math.round(sim.sys)}/${Math.round(sim.dia)}`, rx, 108);

    ctx.font = 'bold 34px Consolas, monospace';
    ctx.fillStyle = sim.spo2 < 88 ? '#ff6a33' : '#22e6ff';
    ctx.fillText(`${Math.round(sim.spo2)}%`, rx, 162);

    ctx.font = 'bold 24px Consolas, monospace';
    ctx.fillStyle = '#ffe047';
    ctx.fillText(`RR ${Math.round(sim.rr)}`, rx, 206);

    ctx.font = 'bold 14px Segoe UI, sans-serif';
    ctx.fillStyle = sim.isArrest ? '#ff3b47' : '#80ffb0';
    ctx.fillText(sim.rhythm.toUpperCase(), rx, 238);
  }
}

// ---------------------------------------------------------------------------
// 2. THREE.JS 3D TRAUMA BAY SCENE (ACES Filmic + PMREM + Selective Bloom)
// ---------------------------------------------------------------------------
const container = document.getElementById('viewport3d');
let scene, camera, renderer, composer, bloomPass, monitorTexture;
let patientRig, bezelMat, vfx;
let surgSpot, emergencyRimLight, emergencyStripMat;
let leftPaddle, rightPaddle;
let ambuMesh, ambuBagMesh, etTubeMesh, needleMesh, clampMesh;
let scannerTabletGroup, scannerMaskMat;

const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const scanPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.32);

const camPresets = [
  { pos: [0.0, 2.22, 2.55], look: [0.0, 0.98, 0.0], fov: 48 },      // Overview
  { pos: [-0.88, 1.56, 0.82], look: [-0.62, 1.06, 0.0], fov: 38 },  // Head/Airway
  { pos: [0.02, 1.88, 1.12], look: [-0.08, 1.02, 0.0], fov: 42 },   // Chest/Thorax
  { pos: [0.95, 1.75, 0.52], look: [1.28, 1.65, -1.25], fov: 34 }   // MonitorZoom
];
let curCamIdx = 0;
let yawOff = 0, pitchOff = 0, targetFov = 48;
let isDraggingOrbit = false, prevX = 0, prevY = 0;

// Dynamic lighting smoothing state
const CALM_RIM_COLOR = new THREE.Color(0x6cd8e8);
const CRIT_RIM_COLOR = new THREE.Color(0xff1a2a);
const WIN_RIM_COLOR = new THREE.Color(0x16e0a0);
const LOSS_RIM_COLOR = new THREE.Color(0x6b0b12);
const curRimColor = CALM_RIM_COLOR.clone();
let curRimIntensity = 0.4;

function isWebGLSupported() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

function showRuntimeFallback({ kicker, title, message, detail } = {}) {
  const overlay = document.getElementById('runtimeFallbackOverlay');
  if (!overlay) return;
  const kickerEl = document.getElementById('fallbackKicker');
  const titleEl = document.getElementById('fallbackTitle');
  const msgEl = document.getElementById('fallbackMessage');
  const detailEl = document.getElementById('fallbackDetail');
  if (kickerEl && kicker) kickerEl.textContent = kicker;
  if (titleEl && title) titleEl.textContent = title;
  if (msgEl && message) msgEl.textContent = message;
  if (detailEl) {
    if (detail) {
      detailEl.textContent = detail;
      detailEl.classList.remove('hidden');
    } else {
      detailEl.textContent = '';
      detailEl.classList.add('hidden');
    }
  }
  overlay.classList.remove('hidden');
}

function hideRuntimeFallback() {
  const overlay = document.getElementById('runtimeFallbackOverlay');
  if (overlay) overlay.classList.add('hidden');
}

function syncOfflineStatus() {
  const pill = document.getElementById('offlineStatusPill');
  if (!pill) return;
  pill.classList.toggle('hidden', navigator.onLine !== false);
}

window.addEventListener('online', syncOfflineStatus);
window.addEventListener('offline', syncOfflineStatus);
syncOfflineStatus();

function init3DScene() {
  if (!isWebGLSupported()) {
    throw new Error('WebGL context is not supported or hardware acceleration is disabled.');
  }
  const initW = Math.max(1, container.clientWidth || window.innerWidth);
  const initH = Math.max(1, container.clientHeight || window.innerHeight);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050a12);
  scene.fog = new THREE.FogExp2(0x050a12, 0.075);

  camera = new THREE.PerspectiveCamera(48, initW / initH, 0.08, 35);
  camera.position.set(...camPresets[0].pos);

  // Stencil-enabled WebGLRenderer + ACES Filmic Tonemapping (exposure 1.12)
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    stencil: true,
    powerPreference: 'high-performance'
  });
  const isHighQ = graphicsQuality === 'high';
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  renderer.setSize(initW, initH);
  renderer.setPixelRatio(isMobile ? 1 : (isHighQ ? Math.min(window.devicePixelRatio || 1, 1.5) : 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = !isMobile && isHighQ;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    showRuntimeFallback({
      kicker: 'WEBGL CONTEXT LOST',
      title: '3D Graphics Context Interrupted',
      message: 'The browser temporarily lost access to the GPU WebGL context.',
      detail: navigator.onLine === false ? 'Network status: Offline (local bundle active).' : ''
    });
  });

  renderer.domElement.addEventListener('webglcontextrestored', () => {
    hideRuntimeFallback();
  });

  // Expose for smoke checks & console debugging (threejs-scene-setup SKILL.md)
  Object.assign(window, { renderer, scene, camera, sim });

  // PMREM Hospital Room Environment Reflections (crisp metallic reflections on cart & steel)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.62;
  pmrem.dispose();

  // Selective HDR Bloom Post-Processing Pipeline (desktop only — mobile renders direct to avoid multi-pass GPU stall)
  if (!isMobile) {
    const rt = new THREE.WebGLRenderTarget(initW, initH, {
      type: THREE.HalfFloatType,
      stencilBuffer: true,
      samples: 4
    });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(initW, initH),
      0.45, // selective bloom intensity
      0.58, // scatter/radius
      0.94  // threshold: ONLY true HDR emissive medical elements (>1.0) glow!
    );
    bloomPass.enabled = isHighQ;
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

  // Calibrated PBR Material Library
  const mats = createMedicalMaterialLibrary();

  // -------------------------------------------------------------------------
  // A. CINEMATIC 3-POINT + COOL CLINICAL RIM + DYNAMIC EMERGENCY LIGHTING
  // -------------------------------------------------------------------------
  // Cool Ambient Fill — Hospital Hallway / Ceiling Hemisphere (7200K Cool Steel-Blue)
  const hemiFill = new THREE.HemisphereLight(0x9ec5e8, 0x101824, 0.42);
  scene.add(hemiFill);

  // Cool Clinical Rim Light on Patient Rig (crisp cyan-steel silhouette separation)
  const clinicalRim = new THREE.DirectionalLight(0x64e2ff, 1.35);
  clinicalRim.position.set(-2.2, 2.35, -1.85);
  clinicalRim.target.position.set(-0.08, 1.04, 0.0);
  scene.add(clinicalRim);
  scene.add(clinicalRim.target);

  // Primary Key Light — Overhead Surgical LED Lamp (5600K, 48 deg, soft PCF shadows)
  surgSpot = new THREE.SpotLight(0xf6fbff, 13.5, 11, THREE.MathUtils.degToRad(48), 0.46, 2.0);
  surgSpot.position.set(0, 3.05, 0.05);
  surgSpot.target.position.set(-0.08, 0.96, 0);
  surgSpot.castShadow = isHighQ;
  const shadowRes = isMobile ? 512 : 2048;
  surgSpot.shadow.mapSize.set(shadowRes, shadowRes);
  surgSpot.shadow.bias = -0.0004;
  surgSpot.shadow.normalBias = 0.032;
  surgSpot.shadow.camera.near = 0.8;
  surgSpot.shadow.camera.far = 6.0;
  scene.add(surgSpot);
  scene.add(surgSpot.target);

  // Overhead Surgical Lamp 3D Housing + HDR LED Pods + Volumetric Light Cone
  const lampGroup = new THREE.Group();
  lampGroup.position.set(0, 3.05, 0.05);
  scene.add(lampGroup);

  const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 14), mats.chromeSteel);
  lampArm.position.y = 0.48;
  lampGroup.add(lampArm);

  const lampDome = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 0.12, 32), mats.surgicalSteel);
  lampDome.position.y = 0.06;
  lampGroup.add(lampDome);

  // 6 Emissive HDR Surgical LED Pods (glow softly through Selective Bloom)
  const ledPodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xeef8ff),
    emissiveIntensity: 1.85,
    roughness: 0.15
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.025, 16), ledPodMat);
    pod.position.set(Math.cos(a) * 0.21, -0.005, Math.sin(a) * 0.21);
    lampGroup.add(pod);
  }
  const centerPod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.025, 16), ledPodMat);
  centerPod.position.set(0, -0.005, 0);
  lampGroup.add(centerPod);

  // Volumetric Light Cone (Additive Fresnel fade-out, zero raymarching cost)
  const coneGeo = new THREE.CylinderGeometry(0.36, 1.48, 2.05, 32, 1, true);
  const volCone = new THREE.Mesh(coneGeo, createVolumetricLampConeMaterial());
  volCone.position.y = -1.03;
  lampGroup.add(volCone);

  // 3. Dynamic Emergency Rim Light — "CODE BLUE / TRAUMA" Accent behind headwall rail
  emergencyRimLight = new THREE.PointLight(0x6cd8e8, 0.4, 7.5, 1.4);
  emergencyRimLight.position.set(0, 2.48, -1.68);
  scene.add(emergencyRimLight);

  emergencyStripMat = new THREE.MeshStandardMaterial({
    color: 0x6cd8e8,
    emissive: new THREE.Color(0x6cd8e8),
    emissiveIntensity: 1.25,
    roughness: 0.25
  });
  const redStrip = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.055, 0.055), emergencyStripMat);
  redStrip.position.set(0, 2.72, -1.90);
  scene.add(redStrip);

  // Headwall Stainless Equipment Rail
  const headRail = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.06, 0.04), mats.chromeSteel);
  headRail.position.set(0, 1.42, -1.91);
  scene.add(headRail);

  // -------------------------------------------------------------------------
  // B. TRAUMA BAY ARCHITECTURE & CALIBRATED PBR PROPS
  // -------------------------------------------------------------------------
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 12), mats.erFloor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const wall = new THREE.Mesh(new THREE.BoxGeometry(12, 4.4, 0.16), mats.erWall);
  wall.position.set(0, 2.2, -2.02);
  wall.receiveShadow = true;
  scene.add(wall);

  // Operating Table: Brushed Surgical Steel Base + Side Rails + Antimicrobial Padded Leather Mattress
  const tableGroup = new THREE.Group();
  scene.add(tableGroup);

  const tableFoot = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.62), mats.surgicalSteel);
  tableFoot.position.set(0, 0.03, 0);
  tableFoot.receiveShadow = true;
  tableGroup.add(tableFoot);

  const tableBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.80, 28), mats.surgicalSteel);
  tableBase.position.set(0, 0.43, 0);
  tableBase.castShadow = true;
  tableBase.receiveShadow = true;
  tableGroup.add(tableBase);

  const tableSteelFrame = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.075, 0.84), mats.surgicalSteel);
  tableSteelFrame.position.set(0, 0.84, 0);
  tableSteelFrame.castShadow = true;
  tableSteelFrame.receiveShadow = true;
  tableGroup.add(tableSteelFrame);

  // Antimicrobial Padded Mattress Leather (#1c2430, Roughness 0.58, pebbled bump)
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.068, 0.78), mats.mattressLeather);
  mattress.position.set(0, 0.908, 0);
  mattress.receiveShadow = true;
  tableGroup.add(mattress);

  // Brushed Surgical Steel Side Rails
  [-0.445, 0.445].forEach((z) => {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.92, 12), mats.chromeSteel);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, 0.88, z);
    tableGroup.add(rail);
  });

  // Chrome IV Pole + Translucent Silicone IV Saline Bag + Tubing
  const ivPoleGroup = new THREE.Group();
  ivPoleGroup.position.set(-0.96, 0, -0.78);
  scene.add(ivPoleGroup);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.30, 8), mats.chromeSteel);
    leg.rotation.z = Math.PI / 2;
    leg.rotation.y = a;
    leg.position.set(Math.cos(a) * 0.14, 0.04, Math.sin(a) * 0.14);
    ivPoleGroup.add(leg);
  }
  const ivShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 2.15, 16), mats.chromeSteel);
  ivShaft.position.y = 1.10;
  ivShaft.castShadow = true;
  ivPoleGroup.add(ivShaft);

  const ivCrossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 10), mats.chromeSteel);
  ivCrossBar.rotation.z = Math.PI / 2;
  ivCrossBar.position.y = 2.14;
  ivPoleGroup.add(ivCrossBar);

  // Translucent Medical Silicone IV Bag with Visible Saline Fluid Inside
  const ivBagShell = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.13, 8, 16), mats.medicalSilicone);
  ivBagShell.scale.set(1.0, 1.0, 0.55);
  ivBagShell.position.set(0.13, 1.94, 0);
  ivPoleGroup.add(ivBagShell);

  const ivFluidInner = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.085, 8, 14), mats.ivSalineFluid);
  ivFluidInner.scale.set(1.0, 1.0, 0.48);
  ivFluidInner.position.set(0.13, 1.91, 0);
  ivPoleGroup.add(ivFluidInner);

  // Translucent IV Tubing curving from IV Bag to Patient Left Arm IV Socket
  const ivTubeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.83, 1.82, -0.78),
    new THREE.Vector3(-0.74, 1.38, -0.68),
    new THREE.Vector3(-0.42, 1.08, -0.52),
    new THREE.Vector3(-0.02, 1.03, -0.34)
  ]);
  const ivTubing = new THREE.Mesh(new THREE.TubeGeometry(ivTubeCurve, 26, 0.0045, 8, false), mats.medicalSilicone);
  scene.add(ivTubing);

  // -------------------------------------------------------------------------
  // C. REALISTIC 3D HUMAN PATIENT RIG (patientRig.js)
  // -------------------------------------------------------------------------
  patientRig = buildPatientRig();
  scene.add(patientRig.root);

  // 3D Procedural Medical Tool Visuals anchored to Patient anatomical sockets
  ambuMesh = new THREE.Group();
  const ambuMask = new THREE.Mesh(
    new THREE.ConeGeometry(0.055, 0.055, 18, 1, true),
    new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, roughness: 0.15, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
  );
  ambuMask.position.set(-0.015, 0.025, 0);
  ambuMesh.add(ambuMask);
  ambuBagMesh = new THREE.Mesh(new THREE.SphereGeometry(0.078, 20, 16), mats.ambuSilicone);
  ambuBagMesh.position.set(-0.06, 0.115, 0);
  ambuBagMesh.scale.set(1.38, 0.85, 0.85);
  ambuMesh.add(ambuBagMesh);
  ambuMesh.visible = false;
  patientRig.sockets.Socket_Airway_Mouth.add(ambuMesh);

  etTubeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.17, 14), mats.medicalSilicone);
  etTubeMesh.position.set(-0.01, 0.055, 0);
  etTubeMesh.rotation.z = 0.28;
  etTubeMesh.visible = false;
  patientRig.sockets.Socket_Airway_Mouth.add(etTubeMesh);

  // 14G Orange-Hub Decompression Needle at Socket_2ndICS_Needle
  needleMesh = new THREE.Group();
  const needleShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.095, 10), mats.chromeSteel);
  needleShaft.position.y = 0.045;
  needleMesh.add(needleShaft);
  const needleHub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.008, 0.028, 12),
    new THREE.MeshPhysicalMaterial({ color: 0xff7314, metalness: 0.25, roughness: 0.30 })
  );
  needleHub.position.y = 0.098;
  needleMesh.add(needleHub);
  needleMesh.visible = false;
  patientRig.sockets.Socket_2ndICS_Needle.add(needleMesh);

  clampMesh = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.14, 0.032), mats.surgicalSteel);
  clampMesh.position.set(0, 0.055, 0);
  clampMesh.visible = false;
  patientRig.sockets.Socket_Abdomen_Spleen.add(clampMesh);

  // -------------------------------------------------------------------------
  // D. TRUE 3D HANDHELD X-RAY / ULTRASOUND STENCIL PORTAL SCANNER (Ref 7)
  // -------------------------------------------------------------------------
  scannerTabletGroup = new THREE.Group();
  scannerTabletGroup.position.copy(scannerWorldTarget);
  scannerTabletGroup.visible = false;
  scene.add(scannerTabletGroup);

  // Brushed surgical steel tablet outer frame (4 bevelled rails leaving hollow center!)
  const frameThick = 0.022;
  const winW = 0.44, winH = 0.32;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(winW + frameThick * 2, 0.024, frameThick), mats.surgicalSteel);
  topBar.position.z = -winH / 2 - frameThick / 2;
  const botBar = topBar.clone();
  botBar.position.z = winH / 2 + frameThick / 2;
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(frameThick, 0.024, winH), mats.surgicalSteel);
  leftBar.position.x = -winW / 2 - frameThick / 2;
  const rightBar = leftBar.clone();
  rightBar.position.x = winW / 2 + frameThick / 2;
  scannerTabletGroup.add(topBar, botBar, leftBar, rightBar);

  // Stencil Ref 7 Scanner Glass Screen Window (renderOrder = 10, stamps Stencil 7!)
  scannerMaskMat = createXRayScannerMaskMaterial();
  const scannerGlass = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), scannerMaskMat);
  scannerGlass.rotation.x = -Math.PI / 2;
  scannerGlass.position.y = 0.004;
  scannerGlass.renderOrder = 10;
  scannerTabletGroup.add(scannerGlass);

  // -------------------------------------------------------------------------
  // E. POWDER-COATED CRASH CART & 3D DEFIBRILLATOR PADDLES
  // -------------------------------------------------------------------------
  const cartGroup = new THREE.Group();
  cartGroup.position.set(-1.42, 0, -0.58);
  scene.add(cartGroup);

  const cartBody = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.86, 0.48), mats.crashCartRed);
  cartBody.position.y = 0.46;
  cartBody.castShadow = true;
  cartBody.receiveShadow = true;
  cartGroup.add(cartBody);

  const cartTop = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.03, 0.50), mats.surgicalSteel);
  cartTop.position.y = 0.905;
  cartGroup.add(cartTop);

  // Brushed Steel Drawer Pulls
  for (let d = 0; d < 4; d++) {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.022, 0.025), mats.chromeSteel);
    handle.position.set(0, 0.24 + d * 0.16, 0.25);
    cartGroup.add(handle);
  }

  leftPaddle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.14), mats.surgicalSteel);
  rightPaddle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.14), mats.surgicalSteel);
  leftPaddle.position.set(-1.54, 0.96, -0.58);
  rightPaddle.position.set(-1.30, 0.96, -0.58);
  leftPaddle.castShadow = rightPaddle.castShadow = true;
  scene.add(leftPaddle, rightPaddle);

  // Initialize Part 4 Visceral Medical VFX Suite (reusing Part 3 IV Pole & Surgical Lamp)
  vfx = new MedicalVFXManager(
    scene,
    patientRig,
    { surgSpot, leftPaddle, rightPaddle, ivPoleGroup, ivFluidInner, ivTubeCurve, ivTubing },
    audio
  );
  sim.onHeartbeat = () => vfx.onHeartbeat(sim);
  sim.onDrugAdministered = (type, isOverdose) => vfx.triggerDrugAdministered(type, isOverdose);

  // -------------------------------------------------------------------------
  // F. WALL-MOUNTED 3D ICU VITAL MONITOR (1.8x HDR Emissive + Obsidian Glass)
  // -------------------------------------------------------------------------
  const monitorGroup = new THREE.Group();
  monitorGroup.position.set(1.28, 1.65, -1.25);
  monitorGroup.rotation.y = -0.38;
  scene.add(monitorGroup);

  bezelMat = new THREE.MeshPhysicalMaterial({
    color: 0x18212c,
    roughness: 0.30,
    metalness: 0.55,
    clearcoat: 0.25,
    emissive: new THREE.Color(0x000000)
  });
  const bezelMesh = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.92, 0.09), bezelMat);
  bezelMesh.castShadow = true;
  monitorGroup.add(bezelMesh);

  monitorTexture = new THREE.CanvasTexture(monCanvas);
  monitorTexture.colorSpace = THREE.SRGBColorSpace;
  // 1.8x HDR Emissive ECG/Pleth Screen so green/cyan traces bloom selectively!
  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.44, 0.80),
    new THREE.MeshStandardMaterial({
      color: 0x03080e,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: monitorTexture,
      emissiveIntensity: 1.55,
      roughness: 0.25,
      metalness: 0.0
    })
  );
  screenMesh.position.z = 0.048;
  monitorGroup.add(screenMesh);

  // Anti-Glare Obsidian Glass Reflection Overlay (#03080e, Roughness 0.08)
  const glassOverlay = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.80), mats.monitorGlassOverlay);
  glassOverlay.position.z = 0.052;
  monitorGroup.add(glassOverlay);

  function resizeViewport() {
    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (composer) composer.setSize(w, h);
    if (bloomPass) bloomPass.resolution.set(w, h);
  }
  window.addEventListener('resize', resizeViewport);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(resizeViewport).observe(container);
  }
}

// ---------------------------------------------------------------------------
// 3. INTERACTIVE X-RAY / ULTRASOUND DIAGNOSTICS (3D Stencil + Compact HUD Lens)
// ---------------------------------------------------------------------------
const xrayCanvas = document.getElementById('xrayCanvas');
const xrayCtx = xrayCanvas.getContext('2d');

function syncPatientXRayVisualMode() {
  if (!patientRig) return;
  if (fullXRayToggle) {
    setPatientXRayMode(patientRig, 'full');
    if (scannerTabletGroup) scannerTabletGroup.visible = false;
  } else if (activeTool === 'Scanner') {
    setPatientXRayMode(patientRig, 'stencil');
    if (scannerTabletGroup) scannerTabletGroup.visible = true;
  } else {
    setPatientXRayMode(patientRig, 'off');
    if (scannerTabletGroup) scannerTabletGroup.visible = false;
  }
}

function updateXRayDiagnostics(dt, timeSec) {
  if (activeTool !== 'Scanner') return;

  // Move 3D Handheld Scanner Tablet smoothly across patient thorax/abdomen
  if (scannerTabletGroup) {
    scannerTabletGroup.position.lerp(scannerWorldTarget, 1 - Math.exp(-14 * dt));
  }
  if (scannerMaskMat) {
    scannerMaskMat.uniforms.uTime.value = timeSec;
  }

  // Update 2D diagnostic telemetry preview in bottom-right/floating HUD lens
  const w = xrayCanvas.width, h = xrayCanvas.height;
  xrayCtx.fillStyle = '#020c14';
  xrayCtx.fillRect(0, 0, w, h);

  const offsetX = (0.5 - scannerNormX) * 240;
  const offsetY = (0.5 - scannerNormY) * 130;
  xrayCtx.strokeStyle = 'rgba(34, 230, 255, 0.72)';
  xrayCtx.lineWidth = 2.5;
  const cx = w * 0.5 + offsetX;
  const cy = h * 0.5 + offsetY;

  xrayCtx.beginPath();
  xrayCtx.moveTo(cx - 105, cy);
  xrayCtx.lineTo(cx + 115, cy);
  xrayCtx.stroke();

  for (let i = -3; i <= 2; i++) {
    const rx = cx - 40 + i * 18;
    xrayCtx.beginPath();
    xrayCtx.ellipse(rx, cy, 7, 44, 0, 0, Math.PI * 2);
    xrayCtx.stroke();
  }

  const pulse = 0.55 + 0.45 * Math.sin(timeSec * 6);
  const hasPneumo = sim.pneumo > 0.1;
  xrayCtx.fillStyle = hasPneumo ? `rgba(255, 50, 55, ${0.35 + pulse * 0.45})` : 'rgba(34, 230, 255, 0.18)';
  xrayCtx.beginPath();
  xrayCtx.ellipse(cx - 35, cy + 20, hasPneumo ? 22 : 34, hasPneumo ? 14 : 22, 0, 0, Math.PI * 2);
  xrayCtx.fill();

  const hasIntBleed = sim.intBleed > 0.1;
  if (hasIntBleed) {
    xrayCtx.fillStyle = `rgba(255, 40, 50, ${0.4 + pulse * 0.5})`;
    xrayCtx.beginPath();
    xrayCtx.arc(cx + 55, cy - 18, 22 + pulse * 5, 0, Math.PI * 2);
    xrayCtx.fill();
  }

  // World-space distance check against actual 3D Right Lung & Spleen
  const sx = scannerTabletGroup ? scannerTabletGroup.position.x : -0.14;
  const sz = scannerTabletGroup ? scannerTabletGroup.position.z : 0.0;
  const region = sx < -0.04 ? 'THORAX (CHEST)' : 'ABDOMEN (FAST)';
  document.getElementById('xrayCoords').textContent = region;

  const badge = document.getElementById('xrayFindingBadge');
  const distLung = Math.hypot(sx - (-0.27), sz - 0.086);
  const distSpleen = Math.hypot(sx - 0.06, sz - (-0.095));

  if (hasPneumo && (distLung < 0.28 || Math.abs(scannerNormX - 0.44) < 0.10)) {
    lungHover += dt;
    if (lungHover > 0.45) {
      badge.textContent = '⚠ RIGHT TENSION PNEUMOTHORAX DETECTED! USE CHEST NEEDLE';
    }
  } else if (hasIntBleed && (distSpleen < 0.30 || Math.abs(scannerNormX - 0.58) < 0.12)) {
    spleenHover += dt;
    if (spleenHover > 0.45) {
      if (!sim.hasUSDiag) {
        sim.hasUSDiag = true;
        showToast('ULTRASOUND CONFIRMED: Splenic Rupture (Internal Bleed)! Apply Surgical Clamp + Blood!');
      }
      badge.textContent = '⚠ SPLENIC RUPTURE DETECTED! APPLY SURGICAL CLAMP';
    }
  } else if (!sim.hasUSDiag) {
    badge.textContent = 'DRAG 3D STENCIL SCANNER OVER CHEST & ABDOMEN';
  }
}

// ---------------------------------------------------------------------------
// 4. UI, .GLB EXPORT & INPUT WIRING
// ---------------------------------------------------------------------------
function selectTool(tool) {
  activeTool = activeTool === tool ? null : tool;

  document.querySelectorAll('.tool-btn').forEach(b => b.classList.toggle('active', b.dataset.tool === activeTool));
  const ctxPanel = document.getElementById('contextPanel');
  document.querySelectorAll('.ctx-view').forEach(v => v.classList.add('hidden'));
  document.getElementById('xrayScannerOverlay').classList.toggle('hidden', activeTool !== 'Scanner');

  if (ambuMesh) ambuMesh.visible = activeTool === 'AmbuBag';
  syncPatientXRayVisualMode();

  if (!activeTool) {
    ctxPanel.classList.add('hidden');
    return;
  }

  ctxPanel.classList.remove('hidden');
  const map = {
    Tourniquet: ['ctxTourniquet', 0],
    AmbuBag: ['ctxAirway', 1],
    Intubate: ['ctxAirway', 1],
    CPR: ['ctxCPR', 2],
    Defib: ['ctxDefib', 2],
    Needle: ['ctxNeedle', 2],
    Scanner: ['ctxScanner', 2],
    Clamp: ['ctxClamp', 2]
  };
  const [viewId, camIdx] = map[activeTool];
  document.getElementById(viewId).classList.remove('hidden');
  setCameraPreset(camIdx);
}

function setCameraPreset(idx) {
  curCamIdx = idx;
  yawOff = 0; pitchOff = 0;
  targetFov = camPresets[idx].fov;
  document.querySelectorAll('.cam-btn').forEach((b, i) => b.classList.toggle('active', i === idx));
}

function loadCaseByIndex(idx) {
  const c = window.TraumaCases[idx];
  if (!c) return;
  if (ENABLE_IN_APP_PAYWALL && c.isPro && !hasProPass) {
    document.getElementById('proModalDesc').textContent = `Unlock "${c.title}", Pro Cases 04–05, and Full Physiology Sandbox Lab with Pro Surgeon Pass!`;
    document.getElementById('proModal').classList.remove('hidden');
    return;
  }
  sim.loadCase(c);
  paddlesPlaced = false; isCharging = false; isCharged = false; chargeProg = 0;
  cprTimes = []; cprCombo = 0; lungHover = 0; spleenHover = 0;
  const comboEl = document.getElementById('cprComboBadge');
  if (comboEl) comboEl.classList.add('hidden');
  document.getElementById('tourniquetSlider').value = 0;
  document.getElementById('tourniquetPct').textContent = '0%';
  if (vfx) vfx.resetAll();
  if (etTubeMesh) etTubeMesh.visible = false;
  if (needleMesh) needleMesh.visible = false;
  if (clampMesh) clampMesh.visible = false;

  document.getElementById('activeCaseTitle').textContent = `CASE 0${c.num}: ${c.title}`;
  document.getElementById('activeCaseSub').textContent = c.subtitle;
  document.getElementById('sandboxPanel').classList.toggle('hidden', !c.isSandbox);
  document.getElementById('caseModal').classList.add('hidden');
  document.getElementById('debriefModal').classList.add('hidden');
  updateDefibUI();
  showToast(`CASE 0${c.num}: ${c.title} — ${c.subtitle}`);
  window.dispatchEvent(new CustomEvent('icu-case-loaded', { detail: c }));
}

function renderCaseModalList() {
  const modalSub = document.querySelector('#caseModal .modal-sub');
  if (modalSub) {
    modalSub.textContent = ENABLE_IN_APP_PAYWALL
      ? 'Cases 01–03 Free • Cases 04–05 & Sandbox Lab in Pro Surgeon Pass'
      : 'All 5 Trauma Cases & Full Physiology Sandbox Lab Unlocked';
  }
  const list = document.getElementById('caseListContainer');
  list.innerHTML = '';
  window.TraumaCases.forEach((c, idx) => {
    const btn = document.createElement('button');
    btn.className = 'case-item';
    const locked = ENABLE_IN_APP_PAYWALL && c.isPro && !hasProPass;
    const badgeClass = (!ENABLE_IN_APP_PAYWALL || !c.isPro) ? 'badge-free' : 'badge-pro';
    const badgeText = !ENABLE_IN_APP_PAYWALL
      ? 'UNLOCKED'
      : (locked ? '🔒 PRO' : (c.isPro ? '★ PRO UNLOCKED' : 'FREE'));
    btn.innerHTML = `
      <div><strong>0${c.num}. ${c.title}</strong><small>${c.subtitle}</small></div>
      <span class="${badgeClass}">${badgeText}</span>
    `;
    btn.onclick = () => loadCaseByIndex(idx);
    list.appendChild(btn);
  });
}

function updateDefibUI() {
  const j = energyLevels[energyIdx];
  document.getElementById('defibJoules').textContent = `${j} J`;
  document.getElementById('defibChargeFill').style.width = `${Math.round(chargeProg * 100)}%`;
  const st = document.getElementById('defibStatus');
  st.textContent = !paddlesPlaced ? 'PLACE PADDLES ON CHEST'
    : isCharged ? `READY (${j}J) — CLEAR & SHOCK!`
    : isCharging ? `CHARGING ${Math.round(chargeProg * 100)}%...`
    : 'PADDLES READY — PRESS CHARGE';
  const clearBanner = document.getElementById('defibClearBanner');
  if (clearBanner) clearBanner.classList.toggle('hidden', !(paddlesPlaced && isCharged));
  const shockBtn = document.getElementById('btnDefibShock');
  shockBtn.disabled = !(paddlesPlaced && isCharged);
  shockBtn.classList.toggle('ready', paddlesPlaced && isCharged);
}

function performCPRTap() {
  if (sim.outcome !== 'Active') return;
  const now = performance.now() / 1000;
  cprTimes.push(now);
  if (cprTimes.length > 6) cprTimes.shift();
  let bpm = 110;
  if (cprTimes.length >= 2) {
    const avg = (cprTimes[cprTimes.length - 1] - cprTimes[0]) / (cprTimes.length - 1);
    bpm = Math.max(35, Math.min(210, 60 / Math.max(0.08, avg)));
  }
  const fb = document.getElementById('cprFeedback');
  const comboEl = document.getElementById('cprComboBadge');
  const targetRing = document.getElementById('cprTargetRing');
  if (targetRing) {
    targetRing.classList.remove('hit-pop');
    void targetRing.offsetWidth;
    targetRing.classList.add('hit-pop');
    setTimeout(() => targetRing.classList.remove('hit-pop'), 110);
  }

  let quality = 1.0;
  let status = 'optimal';
  if (bpm < 100) {
    status = 'slow';
    quality = (bpm / 100) * 0.65;
    cprCombo = 0;
    fb.textContent = 'TOO SLOW — PUSH FASTER';
    fb.style.color = '#FFB800';
    spawnCPRPopup('TOO SLOW!', 'slow');
  } else if (bpm > 120) {
    status = 'fast';
    quality = 0.65;
    cprCombo = 0;
    fb.textContent = 'TOO FAST — FULL RECOIL';
    fb.style.color = '#FF2E54';
    spawnCPRPopup('TOO FAST!', 'fast');
  } else {
    status = 'optimal';
    quality = 1.0;
    cprCombo++;
    const isPerfect = bpm >= 104 && bpm <= 116;
    fb.textContent = isPerfect ? 'PERFECT DEPTH & RATE!' : 'GOOD COMPRESSION!';
    fb.style.color = isPerfect ? '#00F5A0' : '#00D9F5';
    spawnCPRPopup(isPerfect ? 'PERFECT!' : 'GOOD!', isPerfect ? 'perfect' : 'good');
  }

  if (comboEl) {
    if (cprCombo >= 2) {
      comboEl.textContent = `x${cprCombo} COMBO`;
      comboEl.classList.remove('hidden');
      comboEl.style.animation = 'none';
      void comboEl.offsetWidth;
      comboEl.style.animation = '';
    } else {
      comboEl.classList.add('hidden');
    }
  }

  addCameraTrauma(status === 'optimal' ? 0.16 : 0.10);
  document.getElementById('cprBpmVal').textContent = Math.round(bpm);
  sim.applyCPR(quality);
  if (vfx) vfx.triggerCPRFeedback(status);
}

function exportPatientGLB() {
  if (!patientRig) return;
  const exporter = new GLTFExporter();
  const prevVis = patientRig.internalGroup.visible;
  patientRig.internalGroup.visible = false; // Export clean outer clinical patient mesh
  exporter.parse(
    patientRig.root,
    (glb) => {
      patientRig.internalGroup.visible = prevVis;
      const blob = new Blob([glb], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'TraumaCraft_Patient_3D.glb';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast(`Exported TraumaCraft_Patient_3D.glb (${patientRig.triangleCount.toLocaleString()} tris)!`);
    },
    (err) => {
      patientRig.internalGroup.visible = prevVis;
      console.error('GLB Export error:', err);
      showToast('GLB export failed — see console.');
    },
    { binary: true }
  );
}

// Bind DOM events
document.querySelectorAll('.cam-btn').forEach(b => b.onclick = () => setCameraPreset(Number(b.dataset.cam)));
document.querySelectorAll('.tool-btn').forEach(b => b.onclick = () => selectTool(b.dataset.tool));
document.querySelectorAll('.drug-btn').forEach(b => b.onclick = () => sim.administerDrug(b.dataset.drug));

document.getElementById('btnXRay3D').onclick = (e) => {
  fullXRayToggle = !fullXRayToggle;
  e.target.classList.toggle('primary', fullXRayToggle);
  syncPatientXRayVisualMode();
  showToast(fullXRayToggle ? '3D X-RAY CUTAWAY ACTIVE: Inspect beating heart, lungs, ribs & spleen!' : 'Returned to normal clinical view.');
};
document.getElementById('btnExportGLB').onclick = exportPatientGLB;

function syncAudioUI() {
  const btnAudio = document.getElementById('btnAudioToggle');
  if (btnAudio) {
    btnAudio.textContent = audio.enabled ? '🔊 Hospital Audio: ON' : '🔇 Hospital Audio: MUTED';
    btnAudio.classList.toggle('audio-on', audio.enabled);
  }
  const chkMute = document.getElementById('chkAudioMute');
  if (chkMute) chkMute.checked = !audio.enabled;
}

function applyGraphicsQuality(quality) {
  graphicsQuality = quality === 'low' ? 'low' : 'high';
  localStorage.setItem(PREF_KEYS.QUALITY, graphicsQuality);
  const isHigh = graphicsQuality === 'high';
  if (renderer) {
    renderer.setPixelRatio(isHigh ? Math.min(window.devicePixelRatio || 1, 1.5) : 1);
    renderer.shadowMap.enabled = isHigh;
    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    renderer.setSize(w, h);
    if (composer) composer.setSize(w, h);
    if (bloomPass) {
      bloomPass.enabled = isHigh;
      bloomPass.resolution.set(w, h);
    }
  }
  if (surgSpot) surgSpot.castShadow = isHigh;
  document.getElementById('btnQualityLow')?.classList.toggle('active', !isHigh);
  document.getElementById('btnQualityHigh')?.classList.toggle('active', isHigh);
}

function syncSettingsUI() {
  syncAudioUI();
  const rangeVol = document.getElementById('rangeMasterVolume');
  const valVol = document.getElementById('valMasterVolume');
  if (rangeVol) rangeVol.value = String(masterVolumePct);
  if (valVol) valVol.textContent = `${masterVolumePct}%`;
  const chkHaptics = document.getElementById('chkHaptics');
  if (chkHaptics) chkHaptics.checked = hapticsEnabled;
  const isHigh = graphicsQuality === 'high';
  document.getElementById('btnQualityLow')?.classList.toggle('active', !isHigh);
  document.getElementById('btnQualityHigh')?.classList.toggle('active', isHigh);
}

function setAudioMuted(muted) {
  audio.enabled = !muted;
  localStorage.setItem(PREF_KEYS.AUDIO_MUTED, muted ? '1' : '0');
  if (muted) {
    audio.setFlatline(false);
    audio.setDefibCharge(false, 0);
  }
  syncAudioUI();
}

syncSettingsUI();

document.getElementById('btnAudioToggle').onclick = () => {
  setAudioMuted(audio.enabled);
};

// Settings Modal
const settingsModal = document.getElementById('settingsModal');
const infoPrivacyModal = document.getElementById('infoPrivacyModal');
const disclaimerModal = document.getElementById('disclaimerModal');

function openModal(modal) {
  if (!modal) return;
  modal.classList.remove('hidden');
  window.syncModalPausedState?.();
}

function closeModal(modal) {
  if (!modal) return;
  modal.classList.add('hidden');
  window.syncModalPausedState?.();
}

document.getElementById('btnOpenSettings')?.addEventListener('click', () => {
  syncSettingsUI();
  openModal(settingsModal);
});
document.getElementById('btnCloseSettings')?.addEventListener('click', () => closeModal(settingsModal));
settingsModal?.addEventListener('click', (e) => {
  if (e.target === settingsModal) closeModal(settingsModal);
});

document.getElementById('chkAudioMute')?.addEventListener('change', (e) => {
  setAudioMuted(e.target.checked);
});

document.getElementById('rangeMasterVolume')?.addEventListener('input', (e) => {
  masterVolumePct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
  localStorage.setItem(PREF_KEYS.VOLUME, String(masterVolumePct));
  if (audio.setVolume) audio.setVolume(masterVolumePct / 100);
  const valVol = document.getElementById('valMasterVolume');
  if (valVol) valVol.textContent = `${masterVolumePct}%`;
});

document.getElementById('chkHaptics')?.addEventListener('change', (e) => {
  hapticsEnabled = e.target.checked;
  localStorage.setItem(PREF_KEYS.HAPTICS, hapticsEnabled ? '1' : '0');
  if (hapticsEnabled) triggerHaptic(25);
});

document.getElementById('btnQualityLow')?.addEventListener('click', () => {
  applyGraphicsQuality('low');
  showToast('Graphics Quality: LOW (Performance Mode)');
});
document.getElementById('btnQualityHigh')?.addEventListener('click', () => {
  applyGraphicsQuality('high');
  showToast('Graphics Quality: HIGH (HDR Bloom + Shadows)');
});

// Info & Privacy Policy Modal
document.getElementById('btnOpenInfoPrivacy')?.addEventListener('click', () => openModal(infoPrivacyModal));
document.getElementById('btnCloseInfoPrivacy')?.addEventListener('click', () => closeModal(infoPrivacyModal));
infoPrivacyModal?.addEventListener('click', (e) => {
  if (e.target === infoPrivacyModal) closeModal(infoPrivacyModal);
});

// First-Launch Medical & Educational Disclaimer
if (localStorage.getItem(PREF_KEYS.DISCLAIMER) !== '1' && disclaimerModal) {
  openModal(disclaimerModal);
}
document.getElementById('btnAcceptDisclaimer')?.addEventListener('click', () => {
  localStorage.setItem(PREF_KEYS.DISCLAIMER, '1');
  closeModal(disclaimerModal);
});
document.getElementById('btnDisclaimerPrivacy')?.addEventListener('click', () => {
  openModal(infoPrivacyModal);
});

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (infoPrivacyModal && !infoPrivacyModal.classList.contains('hidden')) {
    closeModal(infoPrivacyModal);
  } else if (settingsModal && !settingsModal.classList.contains('hidden')) {
    closeModal(settingsModal);
  }
});

document.getElementById('btnReduceMotion')?.addEventListener('click', (e) => {
  reduceFlashing = !reduceFlashing;
  shakeStrength = reduceFlashing ? 0.25 : 1.0;
  e.currentTarget.textContent = reduceFlashing
    ? '⚡ Camera Shake & Flash: REDUCED'
    : '⚡ Camera Shake & Flash: FULL';
});

document.getElementById('btnCases').onclick = () => { renderCaseModalList(); document.getElementById('caseModal').classList.remove('hidden'); };
document.getElementById('btnCloseCases').onclick = () => document.getElementById('caseModal').classList.add('hidden');
document.getElementById('btnRestart').onclick = () => loadCaseByIndex(window.TraumaCases.indexOf(sim.activeCase));

document.getElementById('btnUnlockPro').onclick = () => {
  hasProPass = true;
  localStorage.setItem('TraumaCraft_ProPass', '1');
  document.getElementById('proModal').classList.add('hidden');
  renderCaseModalList();
  showToast('PRO SURGEON PASS UNLOCKED! Cases 04–05 & Sandbox Mode are now open.');
};
document.getElementById('btnClosePro').onclick = () => document.getElementById('proModal').classList.add('hidden');

// Tourniquet slider
document.getElementById('tourniquetSlider').oninput = (e) => {
  const val = Number(e.target.value) / 100;
  document.getElementById('tourniquetPct').textContent = `${e.target.value}%`;
  if (vfx) vfx.setTourniquetTightness(val);
  if (val >= 0.95) {
    sim.isTourniquet = true;
    sim.extBleed = 0;
    showToast('TOURNIQUET LOCKED: Hemostasis achieved (0 mL/s)!');
  } else if (!sim.isTourniquet && sim.initialExtBleed > 0) {
    sim.extBleed = sim.initialExtBleed * (1 - val * 0.85);
  }
};

// Airway
document.getElementById('btnSqueezeAmbu').onclick = () => {
  sim.isO2On = true;
  const patency = sim.isIntubated ? 1 : Math.max(0.25, 1 - sim.airway * 0.7);
  sim.manualVentBoost = Math.min(1.3, sim.manualVentBoost + 0.65 * patency);
  sim.manualChestVis = 1;
  audio.playNoiseBurst(0.32, false);
  if (vfx) vfx.triggerAmbuSqueeze();
};
document.getElementById('btnIntubate').onclick = () => {
  sim.isIntubated = true; sim.airway = 0;
  if (etTubeMesh) etTubeMesh.visible = true;
  triggerHaptic(60);
  showToast('AIRWAY SECURED — VENTILATING! Pilot cuff inflated.');
};

// CPR
document.getElementById('btnCompress').onclick = performCPRTap;
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && activeTool === 'CPR') { e.preventDefault(); performCPRTap(); }
});

// Defibrillator
document.getElementById('btnDefibPaddles').onclick = () => {
  paddlesPlaced = !paddlesPlaced;
  if (!paddlesPlaced) { isCharging = false; isCharged = false; chargeProg = 0; audio.setDefibCharge(false, 0); }
  updateDefibUI();
};
document.getElementById('btnDefibDial').onclick = () => {
  energyIdx = (energyIdx + 1) % energyLevels.length;
  isCharging = false; isCharged = false; chargeProg = 0; audio.setDefibCharge(false, 0);
  updateDefibUI();
};
document.getElementById('btnDefibCharge').onclick = () => {
  if (!paddlesPlaced) paddlesPlaced = true;
  if (!isCharged) isCharging = true;
  updateDefibUI();
};
document.getElementById('btnDefibShock').onclick = () => {
  if (!paddlesPlaced || !isCharged) return;
  const j = energyLevels[energyIdx];
  const wasAsystole = sim.rhythm === 'Asystole';
  isCharged = false; chargeProg = 0;
  const res = sim.applyDefibShock(j);
  triggerHaptic([80, 30, 120]);
  triggerPatientDefibJolt(patientRig);
  addCameraTrauma(0.88);
  hitStopRemaining = reduceFlashing ? 0 : 0.065;
  if (!reduceFlashing) {
    const fl = document.getElementById('defibFlash');
    if (fl) { fl.style.opacity = '0.82'; setTimeout(() => { fl.style.opacity = '0'; }, 140); }
  }
  if (vfx) vfx.triggerDefibDischarge(wasAsystole);
  showToast(res.msg);
  updateDefibUI();
};

// Needle & Clamp
document.getElementById('btnInsertNeedle').onclick = () => {
  if (needleMesh) needleMesh.visible = true;
  if (sim.pneumo > 0.05) {
    sim.pneumo = 0;
    audio.playNoiseBurst(0.85, true);
    if (vfx) vfx.triggerNeedleDecompressionJet();
    showToast('HISS! Tension Pneumothorax decompressed — right lung re-expanding!');
  } else showToast('No trapped pleural air detected.');
};
document.getElementById('btnApplyClamp').onclick = () => {
  if (clampMesh) clampMesh.visible = true;
  if (sim.intBleed > 0.1) {
    sim.intBleed = 0; sim.isIntClamped = true;
    showToast('HEMOSTASIS ACHIEVED: Splenic artery clamped — internal bleeding stopped!');
  } else showToast('No active internal abdominal bleed.');
};

// Sandbox Lab buttons
document.querySelectorAll('.sb-btn').forEach(b => b.onclick = () => {
  const act = b.dataset.sb;
  if (act === 'bleed') { sim.isTourniquet = false; sim.extBleed = 30; sim.initialExtBleed = 30; showToast('SANDBOX: Induced 30 mL/s arterial hemorrhage.'); }
  if (act === 'vfib') { sim.rhythm = 'VFib'; showToast('SANDBOX: Induced Ventricular Fibrillation (VFib).'); }
  if (act === 'pneumo') { sim.pneumo = 0.9; showToast('SANDBOX: Induced Right Tension Pneumothorax.'); }
  if (act === 'airway') { sim.isIntubated = false; sim.airway = 0.85; showToast('SANDBOX: Induced severe Airway Obstruction.'); }
  if (act === 'reset') { sim.loadCase(window.TraumaCases[5]); showToast('SANDBOX: Restored patient to healthy baseline.'); }
});

// Confetti celebration burst for Patient Stabilized (Win)
function launchCelebrationConfetti() {
  const canvas = document.getElementById('confettiCanvas');
  if (!canvas) return;
  const vp = document.getElementById('phoneViewport');
  canvas.classList.remove('hidden');
  canvas.width = (vp && vp.clientWidth) || window.innerWidth;
  canvas.height = (vp && vp.clientHeight) || window.innerHeight;
  const ctx = canvas.getContext('2d');
  const colors = ['#00F5A0', '#00D9F5', '#FFB800', '#ffffff', '#6effc8'];
  const pieces = Array.from({ length: 75 }, () => ({
    x: canvas.width * (0.25 + Math.random() * 0.5),
    y: canvas.height * 0.35,
    vx: (Math.random() - 0.5) * 9,
    vy: -4 - Math.random() * 8,
    size: 5 + Math.random() * 6,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.25,
    color: colors[Math.floor(Math.random() * colors.length)]
  }));
  let frames = 0;
  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pieces.forEach((p) => {
      p.vy += 0.24;
      p.x += p.vx; p.y += p.vy; p.rot += p.vrot;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, 1 - frames / 110);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size * 0.5);
      ctx.restore();
    });
    frames++;
    if (frames < 115) requestAnimationFrame(tick);
    else canvas.classList.add('hidden');
  }
  requestAnimationFrame(tick);
}

// Debrief card with Animated S/A/B/C/F Grade Badge & Survival Score Count-Up
let lastDebrief = null;
sim.onCaseComplete = (rep) => {
  lastDebrief = rep;
  if (vfx) vfx.setEndState(rep.survived ? 'Stabilized' : 'Deceased');
  const card = document.querySelector('.debrief-card');
  if (card) {
    card.classList.toggle('win-glow', rep.survived);
    card.classList.toggle('loss-glow', !rep.survived);
  }
  const badge = document.getElementById('debriefGradeBadge');
  const letterEl = document.getElementById('debriefGradeLetter');
  if (badge && letterEl) {
    const g = String(rep.grade || 'F').toLowerCase();
    badge.className = `debrief-grade-badge grade-${g}`;
    letterEl.textContent = rep.grade || 'F';
  }
  document.getElementById('debriefStatus').textContent = rep.survived ? 'PATIENT STABILIZED' : 'PATIENT EXPIRED';
  document.getElementById('debriefStatus').style.color = rep.survived ? '#00F5A0' : '#FF2E54';
  document.getElementById('debriefStats').textContent = rep.survived
    ? `Stabilized in ${rep.elapsed.toFixed(1)}s • Brain O2 Preserved: ${rep.brainO2}%`
    : `Patient expired at ${rep.elapsed.toFixed(1)}s due to cerebral hypoxia.`;
  document.getElementById('debriefLearning').textContent = rep.learning;
  document.getElementById('debriefModal').classList.remove('hidden');

  // Eased Survival Score Count-Up Animation
  const scoreEl = document.getElementById('debriefScoreNum');
  if (scoreEl) {
    const targetScore = Math.max(0, Math.min(100, Math.round(rep.score || 0)));
    const startTs = performance.now();
    const dur = 760;
    function tickScore(now) {
      const p = Math.min(1, (now - startTs) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      scoreEl.textContent = `${Math.round(targetScore * eased)}%`;
      if (p < 1) requestAnimationFrame(tickScore);
    }
    requestAnimationFrame(tickScore);
  }

  if (rep.survived) launchCelebrationConfetti();
};
document.getElementById('btnRetryCase').onclick = () => loadCaseByIndex(window.TraumaCases.indexOf(sim.activeCase));
document.getElementById('btnNextCase').onclick = () => {
  document.getElementById('debriefModal').classList.add('hidden');
  const curIdx = window.TraumaCases.indexOf(sim.activeCase);
  const nextIdx = curIdx + 1;
  if (nextIdx < window.TraumaCases.length && (!window.TraumaCases[nextIdx].isPro || hasProPass)) {
    loadCaseByIndex(nextIdx);
  } else {
    renderCaseModalList();
    document.getElementById('caseModal').classList.remove('hidden');
  }
};
document.getElementById('btnShareCard').onclick = () => {
  const txt = lastDebrief ? `I completed "${lastDebrief.title}" with Grade ${lastDebrief.grade} (${lastDebrief.score}%) in TraumaCraft ER Sim!` : 'TraumaCraft ER Sim';
  if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
  if (lastDebrief) {
    const c = document.createElement('canvas');
    c.width = 720; c.height = 400;
    const g = c.getContext('2d');
    g.fillStyle = '#07111d'; g.fillRect(0, 0, 720, 400);
    g.strokeStyle = lastDebrief.survived ? '#2cf568' : '#ff3b47';
    g.lineWidth = 6; g.strokeRect(14, 14, 692, 372);
    g.fillStyle = '#22e6ff'; g.font = 'bold 20px Segoe UI, sans-serif';
    g.fillText('TRAUMACRAFT: ER SURGEON & REAL PHYSIOLOGY SIM', 40, 62);
    g.fillStyle = lastDebrief.survived ? '#2cf568' : '#ff3b47'; g.font = 'bold 42px Segoe UI, sans-serif';
    g.fillText(lastDebrief.survived ? 'PATIENT STABILIZED' : 'PATIENT EXPIRED', 40, 126);
    g.fillStyle = '#ffffff'; g.font = 'bold 58px Consolas, monospace';
    g.fillText(`GRADE ${lastDebrief.grade}  •  ${lastDebrief.score}%`, 40, 206);
    g.fillStyle = '#a9d9ff'; g.font = '22px Segoe UI, sans-serif';
    g.fillText(`Case: ${lastDebrief.title}   |   Time: ${lastDebrief.elapsed.toFixed(1)}s   |   Brain O2: ${lastDebrief.brainO2}%`, 40, 266);
    g.fillStyle = '#8ea5bc'; g.font = '16px Segoe UI, sans-serif';
    g.fillText('com.royals.iculab  •  60 FPS Real-Time Human Physiology Engine', 40, 346);
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `TraumaCraft_Result_${lastDebrief.grade}.png`;
    a.click();
  }
  showToast('Result Card PNG downloaded & summary copied! ' + txt);
};

// Orbit drag, direct 3D CPR sternum tap & 3D Stencil Scanner drag on viewport
container.addEventListener('pointerdown', (e) => {
  audio.ensureContext();
  const rect = container.getBoundingClientRect();
  if (activeTool === 'CPR' && camera && patientRig && rect.width > 0 && rect.height > 0) {
    pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObject(patientRig.thoraxRoot, true);
    if (hits.length > 0) {
      performCPRTap();
      return;
    }
  }
  isDraggingOrbit = true; prevX = e.clientX; prevY = e.clientY;
});
window.addEventListener('pointerup', () => isDraggingOrbit = false);
window.addEventListener('pointermove', (e) => {
  const rect = container.getBoundingClientRect();
  if (activeTool === 'Scanner' && rect.width > 0 && rect.height > 0) {
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const ov = document.getElementById('xrayScannerOverlay');
    ov.style.left = `${Math.min(rect.width - 116, Math.max(116, localX))}px`;
    ov.style.top = `${Math.min(rect.height - 180, Math.max(150, localY - 90))}px`;
    scannerNormX = Math.max(0, Math.min(1, localX / rect.width));
    scannerNormY = Math.max(0, Math.min(1, localY / rect.height));

    // Project pointer onto 3D scan plane above patient torso
    if (camera) {
      pointerNDC.x = scannerNormX * 2 - 1;
      pointerNDC.y = -scannerNormY * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      const hit = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(scanPlane, hit)) {
        scannerWorldTarget.set(
          Math.max(-0.52, Math.min(0.42, hit.x)),
          1.32,
          Math.max(-0.28, Math.min(0.28, hit.z))
        );
      }
    }
    return;
  }
  if (!isDraggingOrbit) return;
  const dx = e.clientX - prevX, dy = e.clientY - prevY;
  prevX = e.clientX; prevY = e.clientY;
  yawOff = Math.max(-0.45, Math.min(0.45, yawOff - dx * 0.003));
  pitchOff = Math.max(-0.26, Math.min(0.26, pitchOff + dy * 0.0025));
});
container.addEventListener('wheel', (e) => {
  targetFov = Math.max(24, Math.min(64, targetFov + e.deltaY * 0.03));
}, { passive: true });

// ---------------------------------------------------------------------------
// 5. MAIN 60 FPS ANIMATION & PHYSIOLOGY-DRIVEN RENDERING LOOP
// ---------------------------------------------------------------------------
function start3DSceneSafely() {
  try {
    init3DScene();
    hideRuntimeFallback();
    return true;
  } catch (err) {
    composer = null;
    scene = null;
    camera = null;
    showRuntimeFallback({
      kicker: navigator.onLine === false ? 'OFFLINE / WEBGL ERROR' : 'WEBGL RENDERER UNAVAILABLE',
      title: '3D Trauma Bay Could Not Start',
      message: 'Hardware-accelerated WebGL is required to render the 3D ICU patient and equipment.',
      detail: err && err.message ? err.message : String(err)
    });
    return false;
  }
}

const btnFallbackRetry = document.getElementById('btnFallbackRetry');
if (btnFallbackRetry) {
  btnFallbackRetry.addEventListener('click', () => {
    if (!composer) {
      start3DSceneSafely();
    } else {
      hideRuntimeFallback();
    }
  });
}

const btnFallbackReload = document.getElementById('btnFallbackReload');
if (btnFallbackReload) {
  btnFallbackReload.addEventListener('click', () => {
    window.location.reload();
  });
}

start3DSceneSafely();
loadCaseByIndex(0);

let lastTime = performance.now();
// Pre-allocated scratch vectors & frame-throttled caches (zero per-frame GC)
const _camLook = new THREE.Vector3();
const _camBasePos = new THREE.Vector3();
const _camOffset = new THREE.Vector3();
const _camDesiredPos = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _paddleRWorld = new THREE.Vector3();
const _paddleLWorld = new THREE.Vector3();
const _paddleLDock = new THREE.Vector3(-1.54, 0.96, -0.58);
const _paddleRDock = new THREE.Vector3(-1.30, 0.96, -0.58);
let _lastMonitorDrawMs = 0;
let _lastVigKey = '';
let _lastDrugsText = '';
let _lastRhythmColor = '';

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const timeSec = now / 1000;

  // 1. Step physiology
  sim.step(dt);

  // 2. Step defibrillator charge
  if (isCharging) {
    chargeProg = Math.min(1, chargeProg + dt / 1.8);
    audio.setDefibCharge(true, chargeProg);
    if (chargeProg >= 1) { isCharging = false; isCharged = true; audio.setDefibCharge(false, 1); }
    updateDefibUI();
  }

  // 3. Advance ECG & Pleth waveforms
  const samplesPerSec = SAMPLES / 4.0;
  sweepAcc += dt * samplesPerSec;
  const steps = Math.floor(sweepAcc);
  sweepAcc -= steps;
  const stepDt = 1 / samplesPerSec;
  for (let s = 0; s < steps; s++) {
    const bpm = sim.rhythm === 'Asystole' ? 0 : sim.rhythm === 'VFib' ? 240 : sim.rhythm === 'VTach' ? Math.max(165, sim.hr) : Math.max(25, sim.hr);
    if (bpm > 0.1) cardiacPhase = (cardiacPhase + (bpm / 60) * stepDt) % 1;
    ecgBuf[writeIdx] = evalECG(cardiacPhase, timeSec);
    plethBuf[writeIdx] = evalPleth(cardiacPhase, timeSec);
    writeIdx = (writeIdx + 1) % SAMPLES;
  }

  if (now - _lastMonitorDrawMs >= 40) {
    _lastMonitorDrawMs = now;
    drawMonitorTrace(monCtx, monCanvas.width, monCanvas.height, true);
    drawMonitorTrace(hudMonCtx, hudMonCanvas.width, hudMonCanvas.height, false);
    if (monitorTexture) monitorTexture.needsUpdate = true;
  }

  // 4. Update HUD numbers & alarms
  document.getElementById('hudHR').textContent = sim.isArrest ? '---' : Math.round(sim.hr);
  document.getElementById('hudBP').textContent = `${Math.round(sim.sys)}/${Math.round(sim.dia)}`;
  document.getElementById('hudSpO2').textContent = `${Math.round(sim.spo2)}%`;
  document.getElementById('hudRR').textContent = Math.round(sim.rr);
  document.getElementById('hudVol').textContent = `BLOOD: ${Math.round(sim.vol)} mL`;
  document.getElementById('hudBrain').textContent = `BRAIN O2: ${Math.round(sim.brainO2)}%`;
  document.getElementById('mmRhythm').textContent = sim.rhythm.toUpperCase();
  const rhythmColor = (sim.isArrest || sim.rhythm === 'VTach') ? '#ff3b47' : '#2cf568';
  if (rhythmColor !== _lastRhythmColor) {
    _lastRhythmColor = rhythmColor;
    document.getElementById('mmRhythm').style.color = rhythmColor;
  }
  document.getElementById('miniMonitorCard').classList.toggle('alarm', sim.isCritical && Math.sin(timeSec * 10) > 0);

  const safeElapsed = Math.max(0, sim.elapsed || 0);
  const timerEl = document.getElementById('caseTimer');
  if (sim.activeCase && !sim.activeCase.isSandbox) {
    const goldenLimit = sim.activeCase.targetSec || 65;
    const remaining = Math.max(0, goldenLimit - safeElapsed);
    const rMins = String(Math.floor(remaining / 60)).padStart(2, '0');
    const rSecs = String(Math.floor(remaining % 60)).padStart(2, '0');
    timerEl.textContent = `${rMins}:${rSecs}`;
    timerEl.classList.toggle('golden-urgent', remaining <= 30 && sim.outcome === 'Active');
  } else {
    const mins = String(Math.floor(safeElapsed / 60)).padStart(2, '0');
    const secs = String(Math.floor(safeElapsed % 60)).padStart(2, '0');
    timerEl.textContent = `${mins}:${secs}`;
    timerEl.classList.remove('golden-urgent');
  }

  const stabWrap = document.getElementById('stableProgressWrap');
  if (sim.stableHold > 0.05 && sim.outcome === 'Active') {
    stabWrap.classList.remove('hidden');
    document.getElementById('stableFill').style.width = `${Math.min(100, (sim.stableHold / 5) * 100)}%`;
  } else stabWrap.classList.add('hidden');

  const drugsText = sim.activeDrugs.length
    ? `Active: ${[...new Set(sim.activeDrugs.map(d => d.type))].join(', ')}`
    : 'No active infusions';
  if (drugsText !== _lastDrugsText) {
    _lastDrugsText = drugsText;
    document.getElementById('activeDrugsMeter').textContent = drugsText;
  }

  // 5. Dynamic Critical Vignette (Part 3 Spec: Healthy 0.0, Shock 0.18-0.30, Arrest 0.34-0.54, Death 0.62)
  const vigIntensity = sim.outcome === 'Deceased' ? 0.62
    : sim.isArrest ? 0.44 + Math.sin(timeSec * 6.5) * 0.10
    : sim.isCritical ? 0.24 + Math.sin(timeSec * 3.8) * 0.06 : 0;
  const vigKey = vigIntensity.toFixed(2);
  if (vigKey !== _lastVigKey) {
    _lastVigKey = vigKey;
    document.getElementById('criticalVignette').style.boxShadow = vigIntensity > 0
      ? `inset 0 0 135px rgba(215, 14, 24, ${vigKey})`
      : 'none';
  }

  // CPR Metronome ring
  if (activeTool === 'CPR') {
    cprMetronomePhase = (cprMetronomePhase + (110 / 60) * dt) % 1;
    document.getElementById('cprGuideRing').style.transform = `scale(${1.32 - cprMetronomePhase * 0.56})`;
  }

  // X-Ray Scanner diagnostics
  updateXRayDiagnostics(dt, timeSec);

  // 6. Update 3D Scene, Dynamic Emergency Rim Light & Realistic Patient Rig
  if (renderer && scene && camera) {
    // Hit-stop pauses visual motion briefly while keeping trauma shake decaying in real time
    const realDt = dt;
    if (hitStopRemaining > 0) {
      hitStopRemaining = Math.max(0, hitStopRemaining - realDt);
    }
    const visDt = hitStopRemaining > 0 ? realDt * 0.08 : realDt;

    // Smooth Camera Preset + Orbit (auto-adapts framing for 9:16 portrait mobile aspect!)
    const isPortrait = camera.aspect < 0.85;
    const preset = camPresets[curCamIdx];
    _camLook.set(preset.look[0], preset.look[1], preset.look[2]);
    _camBasePos.set(preset.pos[0], preset.pos[1], preset.pos[2]);
    _camOffset.copy(_camBasePos).sub(_camLook);
    if (isPortrait && curCamIdx === 0) {
      _camOffset.multiplyScalar(1.24);
      _camOffset.y += 0.18;
    }
    _camOffset.applyAxisAngle(_yAxis, yawOff);
    _camOffset.y += pitchOff * 1.4;
    _camDesiredPos.copy(_camLook).add(_camOffset);
    camera.position.lerp(_camDesiredPos, 1 - Math.exp(-6.5 * visDt));

    // Decaying Trauma^2 Camera Shake (game-feel SKILL.md — smooth summed sines, real-time decay)
    if (cameraTrauma > 0) {
      cameraTrauma = Math.max(0, cameraTrauma - 1.55 * realDt);
      traumaTime += realDt * 34.0;
      const shake = cameraTrauma * cameraTrauma * shakeStrength;
      camera.position.x += 0.055 * shake * Math.sin(traumaTime * 1.7);
      camera.position.y += 0.042 * shake * Math.sin(traumaTime * 2.3);
      camera.position.z += 0.025 * shake * Math.sin(traumaTime * 1.1);
    }

    if (vfx) {
      const shake = vfx.getCameraShakeOffset(realDt, timeSec);
      if (shake) {
        camera.position.x += shake.x * shakeStrength;
        camera.position.y += shake.y * shakeStrength;
        camera.position.z += shake.z * shakeStrength;
      }
    }
    camera.lookAt(_camLook);
    const desiredFov = isPortrait ? Math.min(64, targetFov + 10) : targetFov;
    if (Math.abs(desiredFov - camera.fov) > 0.01) {
      camera.fov += (desiredFov - camera.fov) * (1 - Math.exp(-6.5 * visDt));
      camera.updateProjectionMatrix();
    }

    // Dynamic Emergency Rim Light ("CODE BLUE / TRAUMA") coupled to PhysiologyEngine & End-States
    let targetRimColor = CALM_RIM_COLOR;
    let targetRimInt = 0.40;
    let stripEmissiveBoost = 1.15;
    if (sim.outcome === 'Stabilized') {
      targetRimColor = WIN_RIM_COLOR;
      targetRimInt = 0.75;
      stripEmissiveBoost = 1.45;
    } else if (sim.outcome === 'Deceased') {
      targetRimColor = LOSS_RIM_COLOR;
      targetRimInt = 0.85;
      stripEmissiveBoost = 1.05;
    } else if (sim.isArrest) {
      // Cardiac Arrest: Urgent rapid crimson strobe (1.0 <-> 3.5)
      targetRimColor = CRIT_RIM_COLOR;
      const strobe = Math.pow(0.5 + 0.5 * Math.sin(timeSec * 11.5), 2);
      targetRimInt = 1.0 + strobe * 2.5;
      stripEmissiveBoost = 1.6 + strobe * 2.2;
    } else if (sim.spo2 < 88 || sim.sys < 85 || sim.isCritical) {
      // Critical Shock: Slow rhythmic red warning pulse (0.8 <-> 2.2)
      targetRimColor = CRIT_RIM_COLOR;
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.8);
      targetRimInt = 0.8 + pulse * 1.4;
      stripEmissiveBoost = 1.3 + pulse * 1.3;
    }

    curRimColor.lerp(targetRimColor, 1 - Math.exp(-7 * dt));
    curRimIntensity += (targetRimInt - curRimIntensity) * (1 - Math.exp(-10 * dt));
    emergencyRimLight.color.copy(curRimColor);
    emergencyRimLight.intensity = curRimIntensity * 2.4; // WebGL physical point light scale
    emergencyStripMat.color.copy(curRimColor);
    emergencyStripMat.emissive.copy(curRimColor);
    emergencyStripMat.emissiveIntensity = stripEmissiveBoost;

    // Update Realistic 3D Patient Rig (SSS skin, cyanosis, pallor, sweat, pupils, breathing, beating heart, organs)
    updatePatientRig(patientRig, sim, dt, timeSec);

    // Defib Paddles smooth move onto exact anatomical sockets (Right Sternum + Left Apex)
    if (paddlesPlaced && patientRig) {
      patientRig.sockets.Socket_Defib_RightSternum.getWorldPosition(_paddleRWorld);
      patientRig.sockets.Socket_Defib_LeftApex.getWorldPosition(_paddleLWorld);
      _paddleRWorld.y += 0.036;
      _paddleLWorld.y += 0.036;
    }
    const lTarget = paddlesPlaced ? _paddleLWorld : _paddleLDock;
    const rTarget = paddlesPlaced ? _paddleRWorld : _paddleRDock;
    leftPaddle.position.lerp(lTarget, 10 * dt);
    rightPaddle.position.lerp(rTarget, 10 * dt);

    // Update all 7 Part 4 Visceral Medical VFX systems
    if (vfx) {
      vfx.update(sim, { paddlesPlaced, chargeProg, isCharged, activeTool, ambuBagMesh }, dt, timeSec, camera);
    }

    // Monitor Bezel alarm glow
    const alarmGlow = sim.isCritical ? (Math.sin(timeSec * 10) * 0.5 + 0.5) : 0;
    bezelMat.emissive.setRGB(alarmGlow * 1.15, 0.02, 0.02);

    if (!composer || graphicsQuality === 'low') {
      renderer.render(scene, camera);
    } else {
      composer.render();
    }
  }
}
requestAnimationFrame(animate);
