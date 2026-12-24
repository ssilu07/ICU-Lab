/**
 * TraumaCraft Part 4: Visceral Medical VFX, Real-Time Feedback & Audio-Haptic Juice
 * Physically coupled Three.js r170 60 FPS VFX suite for WebGL & mobile preview:
 *   1. BleedingVFX      — Glossy 3D wound decal, heartbeat-synced parabolic spurt, spreading blood pool, cinching tourniquet + windlass rod
 *   2. DefibVFX         — Conductive blue gel pads, static charge micro-sparks, 3-branch HDR electric arc, 35-spark shower, rising gel smoke, camera shake
 *   3. ThoracostomyVFX  — 45-particle pressurized cool-white air mist jet (2.2 -> 0.3 m/s exponential decay) synced with HISS SFX
 *   4. AirwayVFX        — Ambu-Bag 0.68x squeeze + cyan O2 mist shimmer; ET Tube blue pilot cuff inflation + exhale condensation fog
 *   5. CPRVFX           — 3D diegetic 110 BPM sternum target ring + Emerald/Amber/Crimson feedback + expanding recoil shockwave ripple
 *   6. PharmacologyVFX  — 3D IV pole, lowering bag liquid, falling drip chamber droplets, glowing tubing pulse, 3D syringe push, floating 3D-projected clinical pills
 *   7. EndStatePolish   — Win emerald trauma strip transition + Flatline 20% surgical lamp dim
 */

import * as THREE from 'three';

function createSoftParticleTexture(innerColor, outerColor) {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, innerColor);
  g.addColorStop(0.45, outerColor);
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBloodPoolTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Organic irregular puddle shape
  ctx.save();
  ctx.translate(cx, cx);
  ctx.beginPath();
  const lobes = 24;
  for (let i = 0; i <= lobes; i++) {
    const a = (i / lobes) * Math.PI * 2;
    const r = 92 + Math.sin(a * 3) * 11 + Math.cos(a * 5 + 1.2) * 7;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r * 0.88;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  const grad = ctx.createRadialGradient(-10, -8, 12, 0, 0, 112);
  grad.addColorStop(0.0, 'rgba(62, 3, 6, 0.98)');
  grad.addColorStop(0.68, 'rgba(108, 6, 10, 0.94)');
  grad.addColorStop(0.92, 'rgba(130, 8, 12, 0.65)');
  grad.addColorStop(1.0, 'rgba(90, 4, 6, 0.0)');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRingTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 14;
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(cx, cx, 98, 0, Math.PI * 2);
  ctx.stroke();

  // Crosshair ticks
  ctx.lineWidth = 6;
  [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((a) => {
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 74, cx + Math.sin(a) * 74);
    ctx.lineTo(cx + Math.cos(a) * 114, cx + Math.sin(a) * 114);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class MedicalVFXManager {
  constructor(scene, patientRig, envRefs, audio) {
    this.scene = scene;
    this.rig = patientRig;
    this.env = envRefs; // { surgSpot, redStrip, redAccent, leftPaddle, rightPaddle }
    this.audio = audio;

    // Shared procedural particle textures
    this.bloodTex = createSoftParticleTexture('rgba(215,12,20,1)', 'rgba(120,4,8,0.85)');
    this.sparkTex = createSoftParticleTexture('rgba(255,255,255,1)', 'rgba(80,235,255,0.85)');
    this.smokeTex = createSoftParticleTexture('rgba(235,246,255,0.58)', 'rgba(190,220,240,0.22)');
    this.mistTex = createSoftParticleTexture('rgba(215,248,255,0.72)', 'rgba(110,220,255,0.24)');
    this.ringTex = createRingTexture();

    // Camera shake state
    this.shakeTimer = 0;
    this.shakeDuration = 0.25;
    this.shakeAmplitude = 0;

    // Overdose monitor glitch timer
    this.overdoseGlitchTimer = 0;

    // End-state visual targets
    this.targetStripColor = new THREE.Color(0xff2838);
    this.currentStripColor = new THREE.Color(0xff2838);
    this.baseLampIntensity = envRefs.surgSpot ? envRefs.surgSpot.intensity : 18;
    this.targetLampIntensity = this.baseLampIntensity;

    // Build all 6 3D VFX subsystems
    this._initBleedingVFX();
    this._initDefibVFX();
    this._initThoracostomyVFX();
    this._initAirwayVFX();
    this._initCPRVFX();
    this._initPharmacologyVFX();
  }

  // =========================================================================
  // 1. ARTERIAL HEMORRHAGE & TOURNIQUET VFX (BleedingVFX)
  // =========================================================================
  _initBleedingVFX() {
    const socket = this.rig.sockets.Socket_RightThigh_Bleed;

    // 1A. Glossy 3D laceration wound decal (Roughness 0.08, wet specular sheen)
    const woundMat = new THREE.MeshPhysicalMaterial({
      color: 0x5c0408,
      roughness: 0.08,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06
    });
    this.woundDecal = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.006, 18), woundMat);
    this.woundDecal.scale.set(1.35, 1, 0.48);
    this.woundDecal.position.set(0, 0.002, 0);
    socket.add(this.woundDecal);

    // 1B. Detailed 3D Black Tourniquet Strap + Windlass Rod above laceration
    this.tourniquetGroup = new THREE.Group();
    this.tourniquetGroup.position.set(-0.075, -0.070, 0);
    this.tourniquetGroup.visible = false;

    const strapMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.58, metalness: 0.12 });
    this.tourniquetStrap = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.017, 12, 28), strapMat);
    this.tourniquetStrap.rotation.y = Math.PI / 2;
    this.tourniquetGroup.add(this.tourniquetStrap);

    // Red tactical CAT tip tab + buckle
    const buckle = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.022, 0.046),
      new THREE.MeshStandardMaterial({ color: 0x2a303b, roughness: 0.35, metalness: 0.6 })
    );
    buckle.position.set(0, 0.095, 0);
    this.tourniquetGroup.add(buckle);

    const redTip = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.010, 0.036),
      new THREE.MeshStandardMaterial({ color: 0xd91b24, roughness: 0.4 })
    );
    redTip.position.set(0.022, 0.092, 0.016);
    this.tourniquetGroup.add(redTip);

    // Rotating Windlass Rod
    this.windlassPivot = new THREE.Group();
    this.windlassPivot.position.set(0, 0.108, 0);
    const windlassRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0065, 0.0065, 0.115, 10),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.22 })
    );
    windlassRod.rotation.x = Math.PI / 2;
    this.windlassPivot.add(windlassRod);
    this.tourniquetGroup.add(this.windlassPivot);
    socket.add(this.tourniquetGroup);

    this.tourniquetTightness = 0;
    this.tourniquetLocked = false;

    // 1C. Spreading glossy blood pool on operating table mattress beneath right thigh
    const poolMat = new THREE.MeshPhysicalMaterial({
      map: createBloodPoolTexture(),
      transparent: true,
      opacity: 0.96,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      depthWrite: false
    });
    this.bloodPool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), poolMat);
    this.bloodPool.rotation.x = -Math.PI / 2;
    this.bloodPool.position.set(0.42, 0.942, 0.14);
    this.bloodPool.scale.set(0.05, 0.05, 1);
    this.bloodPool.visible = false;
    this.scene.add(this.bloodPool);

    // 1D. Physically coupled parabolic blood droplet pool (96 particles, gravity -9.8 m/s^2)
    this.maxBlood = 96;
    this.bloodData = [];
    const pos = new Float32Array(this.maxBlood * 3);
    const col = new Float32Array(this.maxBlood * 3);
    for (let i = 0; i < this.maxBlood; i++) {
      this.bloodData.push({ active: false, life: 0, maxLife: 0.6, vx: 0, vy: 0, vz: 0, x: 0, y: -10, z: 0 });
      pos[i * 3 + 1] = -10;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.bloodPoints = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.032,
      map: this.bloodTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false
    }));
    this.bloodPoints.frustumCulled = false;
    this.scene.add(this.bloodPoints);
    this._oozeTimer = 0;
    this._woundWorld = new THREE.Vector3();
  }

  setTourniquetTightness(val01) {
    this.tourniquetTightness = Math.max(0, Math.min(1, val01));
    this.tourniquetGroup.visible = this.tourniquetTightness > 0.03;
    const cinch = 1.12 - this.tourniquetTightness * 0.28;
    this.tourniquetStrap.scale.set(cinch, cinch, 1);
    this.windlassPivot.rotation.y = this.tourniquetTightness * Math.PI * 3.0; // 540 deg rotation

    if (this.tourniquetTightness >= 0.95 && !this.tourniquetLocked) {
      this.tourniquetLocked = true;
      if (this.audio && this.audio.playTourniquetClick) this.audio.playTourniquetClick();
      if (navigator.vibrate) navigator.vibrate(55);
    } else if (this.tourniquetTightness < 0.9) {
      this.tourniquetLocked = false;
    }
  }

  onHeartbeat(sim) {
    if (!sim || sim.isTourniquet || sim.extBleed <= 0.5) return;
    if (sim.isArrest || sim.sys < 20) return;

    this.rig.sockets.Socket_RightThigh_Bleed.getWorldPosition(this._woundWorld);
    const bpFactor = Math.max(0.15, Math.min(1.2, sim.sys / 120));
    const rateFactor = Math.max(0.2, Math.min(1.2, sim.extBleed / 28));
    const count = Math.round(6 + 14 * rateFactor * bpFactor);

    this._emitBloodDroplets(count, 0.55 + 1.35 * bpFactor * (0.4 + 0.6 * rateFactor), false);
  }

  _emitBloodDroplets(count, baseSpeed, isDarkOoze) {
    this.rig.sockets.Socket_RightThigh_Bleed.getWorldPosition(this._woundWorld);
    const colAttr = this.bloodPoints.geometry.attributes.color;
    let spawned = 0;
    for (let i = 0; i < this.maxBlood && spawned < count; i++) {
      const p = this.bloodData[i];
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = isDarkOoze ? (0.45 + Math.random() * 0.25) : (0.38 + Math.random() * 0.34);
      p.x = this._woundWorld.x + (Math.random() - 0.5) * 0.025;
      p.y = this._woundWorld.y + 0.012;
      p.z = this._woundWorld.z + (Math.random() - 0.5) * 0.018;

      const spd = baseSpeed * (0.72 + Math.random() * 0.56);
      const angle = (Math.random() - 0.5) * 0.65;
      p.vx = Math.sin(angle) * spd * 0.45 + (Math.random() - 0.5) * 0.25;
      p.vy = spd * (isDarkOoze ? 0.35 : 0.92);
      p.vz = 0.25 * spd + (Math.random() - 0.5) * 0.38;

      if (isDarkOoze) {
        colAttr.setXYZ(i, 0.38, 0.02, 0.03);
      } else {
        colAttr.setXYZ(i, 0.88 + Math.random() * 0.12, 0.04, 0.06);
      }
      spawned++;
    }
    colAttr.needsUpdate = true;
  }

  // =========================================================================
  // 2. DEFIBRILLATOR SHOCK VFX (DefibVFX)
  // =========================================================================
  _initDefibVFX() {
    const gelMat = new THREE.MeshPhysicalMaterial({
      color: 0x1da1f2,
      emissive: 0x0a4b8f,
      emissiveIntensity: 0.55,
      roughness: 0.14,
      transparent: true,
      opacity: 0.84,
      clearcoat: 0.9
    });
    this.leftGelPad = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.008, 0.155), gelMat);
    this.leftGelPad.position.set(0, 0.005, 0);
    this.leftGelPad.visible = false;
    this.rig.sockets.Socket_Defib_LeftApex.add(this.leftGelPad);

    this.rightGelPad = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.008, 0.155), gelMat);
    this.rightGelPad.position.set(0, 0.005, 0);
    this.rightGelPad.visible = false;
    this.rig.sockets.Socket_Defib_RightSternum.add(this.rightGelPad);

    // 3 jagged HDR cyan-white lightning branches (intensity ~3.5x for UnrealBloomPass)
    this.arcBranches = [];
    const branchColors = [
      new THREE.Color(2.2, 3.4, 3.8),
      new THREE.Color(1.1, 2.8, 3.5),
      new THREE.Color(0.8, 2.4, 3.2)
    ];
    for (let b = 0; b < 3; b++) {
      const geo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 10 }, () => new THREE.Vector3()));
      const mat = new THREE.LineBasicMaterial({
        color: branchColors[b],
        transparent: true,
        opacity: b === 0 ? 1.0 : 0.85,
        blending: THREE.AdditiveBlending
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      this.scene.add(line);
      this.arcBranches.push(line);
    }
    this.arcTimer = 0;

    // 35+ Impact & Static Electric Spark Shower
    this.maxSparks = 56;
    this.sparkData = Array.from({ length: this.maxSparks }, () => ({ active: false, life: 0, maxLife: 0.4, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0 }));
    const sPos = new Float32Array(this.maxSparks * 3);
    for (let i = 0; i < this.maxSparks; i++) sPos[i * 3 + 1] = -10;
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    this.sparkPoints = new THREE.Points(sGeo, new THREE.PointsMaterial({
      size: 0.042,
      map: this.sparkTex,
      color: 0xb8f8ff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    this.sparkPoints.frustumCulled = false;
    this.scene.add(this.sparkPoints);

    // Conductive gel smoke wisps rising 0.25m over 1.2s
    this.maxSmoke = 32;
    this.smokeData = Array.from({ length: this.maxSmoke }, () => ({ active: false, life: 0, maxLife: 1.2, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0 }));
    const smPos = new Float32Array(this.maxSmoke * 3);
    for (let i = 0; i < this.maxSmoke; i++) smPos[i * 3 + 1] = -10;
    const smGeo = new THREE.BufferGeometry();
    smGeo.setAttribute('position', new THREE.BufferAttribute(smPos, 3));
    this.smokePoints = new THREE.Points(smGeo, new THREE.PointsMaterial({
      size: 0.13,
      map: this.smokeTex,
      color: 0xe6f4ff,
      transparent: true,
      opacity: 0.52,
      depthWrite: false
    }));
    this.smokePoints.frustumCulled = false;
    this.scene.add(this.smokePoints);

    this._staticSparkTimer = 0;
  }

  triggerDefibDischarge(isAsystoleError) {
    this.arcTimer = 0.18; // 0.18s multi-branch lightning arc
    this.triggerCameraShake(0.025, 0.25); // 0.25s damped camera impulse shake
    if (navigator.vibrate) navigator.vibrate(180);

    // Crisp 0.12s cyan-white screen flash
    const flash = document.getElementById('defibFlash');
    if (flash) {
      flash.style.opacity = '0.88';
      setTimeout(() => { flash.style.opacity = '0'; }, 120);
    }

    // Burst 35 cyan-white sparks across chest between Apex & Sternum pads
    const lp = new THREE.Vector3();
    const rp = new THREE.Vector3();
    this.rig.sockets.Socket_Defib_LeftApex.getWorldPosition(lp);
    this.rig.sockets.Socket_Defib_RightSternum.getWorldPosition(rp);
    const mid = new THREE.Vector3().addVectors(lp, rp).multiplyScalar(0.5);
    this._emitSparks(38, mid, 1.85);

    // Conductive gel smoke wisps rising 0.25m above both pad sites over 1.2s
    this._emitSmoke(12, lp);
    this._emitSmoke(12, rp);

    // ACLS Asystole Error Feedback overlay + low warning buzzer
    if (isAsystoleError) {
      if (this.audio && this.audio.playWarningBuzzer) this.audio.playWarningBuzzer();
      const alertEl = document.getElementById('aclsAlertOverlay');
      if (alertEl) {
        alertEl.classList.remove('hidden');
        clearTimeout(this._aclsAlertTimeout);
        this._aclsAlertTimeout = setTimeout(() => alertEl.classList.add('hidden'), 3200);
      }
    }
  }

  _emitSparks(count, origin, speed) {
    let spawned = 0;
    for (let i = 0; i < this.maxSparks && spawned < count; i++) {
      const p = this.sparkData[i];
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.22 + Math.random() * 0.28;
      p.x = origin.x + (Math.random() - 0.5) * 0.14;
      p.y = origin.y + 0.02;
      p.z = origin.z + (Math.random() - 0.5) * 0.14;
      const theta = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.8);
      p.vx = Math.cos(theta) * spd * 0.65;
      p.vy = 0.55 + Math.random() * spd * 0.85;
      p.vz = Math.sin(theta) * spd * 0.65;
      spawned++;
    }
  }

  _emitSmoke(count, origin) {
    let spawned = 0;
    for (let i = 0; i < this.maxSmoke && spawned < count; i++) {
      const p = this.smokeData[i];
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 1.0 + Math.random() * 0.35;
      p.x = origin.x + (Math.random() - 0.5) * 0.06;
      p.y = origin.y + 0.025;
      p.z = origin.z + (Math.random() - 0.5) * 0.06;
      p.vx = (Math.random() - 0.5) * 0.06;
      p.vy = 0.20 + Math.random() * 0.08; // ~0.25m over 1.2s
      p.vz = (Math.random() - 0.5) * 0.06;
      spawned++;
    }
  }

  // =========================================================================
  // 3. NEEDLE DECOMPRESSION PRESSURIZED AIR JET (ThoracostomyVFX)
  // =========================================================================
  _initThoracostomyVFX() {
    this.maxMist = 60;
    this.mistData = Array.from({ length: this.maxMist }, () => ({ active: false, life: 0, maxLife: 0.55, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0 }));
    const mPos = new Float32Array(this.maxMist * 3);
    for (let i = 0; i < this.maxMist; i++) mPos[i * 3 + 1] = -10;
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    this.mistPoints = new THREE.Points(mGeo, new THREE.PointsMaterial({
      size: 0.075,
      map: this.mistTex,
      color: 0xdff8ff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    this.mistPoints.frustumCulled = false;
    this.scene.add(this.mistPoints);

    this.needleJetTimer = -1;
    this.needleJetEmitted = 0;
  }

  triggerNeedleDecompressionJet() {
    this.needleJetTimer = 0;
    this.needleJetEmitted = 0;
    if (navigator.vibrate) navigator.vibrate(65);
  }

  // =========================================================================
  // 4. AIRWAY, AMBU-BAG & INTUBATION VFX (AirwayVFX)
  // =========================================================================
  _initAirwayVFX() {
    const mouth = this.rig.sockets.Socket_Airway_Mouth;

    // Cool-cyan oxygen airflow shimmer inside Ambu mask
    this.maxO2 = 24;
    this.o2Data = Array.from({ length: this.maxO2 }, () => ({ active: false, life: 0, maxLife: 0.35, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0 }));
    const oPos = new Float32Array(this.maxO2 * 3);
    for (let i = 0; i < this.maxO2; i++) oPos[i * 3 + 1] = -10;
    const oGeo = new THREE.BufferGeometry();
    oGeo.setAttribute('position', new THREE.BufferAttribute(oPos, 3));
    this.o2Points = new THREE.Points(oGeo, new THREE.PointsMaterial({
      size: 0.042,
      map: this.mistTex,
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    this.o2Points.frustumCulled = false;
    this.scene.add(this.o2Points);

    // ET Tube blue pilot cuff indicator + breath condensation fog inside clear PVC tube
    this.pilotCuff = new THREE.Mesh(
      new THREE.SphereGeometry(0.015, 14, 12),
      new THREE.MeshPhysicalMaterial({ color: 0x22a7ff, emissive: 0x0a4d8c, emissiveIntensity: 0.5, roughness: 0.25, clearcoat: 0.8 })
    );
    this.pilotCuff.position.set(0.024, 0.088, 0.022);
    this.pilotCuff.visible = false;
    mouth.add(this.pilotCuff);

    this.condensationMat = new THREE.MeshBasicMaterial({
      color: 0xdff8ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false
    });
    this.condensationFog = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.085, 12), this.condensationMat);
    this.condensationFog.position.set(-0.01, 0.062, 0);
    this.condensationFog.rotation.z = 0.28;
    this.condensationFog.visible = false;
    mouth.add(this.condensationFog);

    this.ambuSqueezeAnim = 0;
    this.cuffInflate01 = 0;
  }

  triggerAmbuSqueeze() {
    this.ambuSqueezeAnim = 1.0;
    if (navigator.vibrate) navigator.vibrate(22);

    const mouthWorld = new THREE.Vector3();
    this.rig.sockets.Socket_Airway_Mouth.getWorldPosition(mouthWorld);
    let spawned = 0;
    for (let i = 0; i < this.maxO2 && spawned < 12; i++) {
      const p = this.o2Data[i];
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.15;
      p.x = mouthWorld.x - 0.02 + (Math.random() - 0.5) * 0.04;
      p.y = mouthWorld.y + 0.06 + (Math.random() - 0.5) * 0.02;
      p.z = mouthWorld.z + (Math.random() - 0.5) * 0.04;
      p.vx = (Math.random() - 0.5) * 0.08;
      p.vy = -0.18 - Math.random() * 0.12; // Flowing down into mask/airway
      p.vz = (Math.random() - 0.5) * 0.08;
      spawned++;
    }
  }

  // =========================================================================
  // 5. CPR 3D DIEGETIC STERNUM TARGET RING & SHOCKWAVE (CPRVFX)
  // =========================================================================
  _initCPRVFX() {
    const sternum = this.rig.sockets.Socket_Sternum_CPR;
    this.cprGroup = new THREE.Group();
    this.cprGroup.position.set(0, 0.012, 0);
    this.cprGroup.visible = false;

    this.cprBaseRingMat = new THREE.MeshBasicMaterial({
      map: this.ringTex,
      color: 0x22e6ff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.cprBaseRing = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 0.145), this.cprBaseRingMat);
    this.cprBaseRing.rotation.x = -Math.PI / 2;
    this.cprGroup.add(this.cprBaseRing);

    this.cprPulseRingMat = new THREE.MeshBasicMaterial({
      map: this.ringTex,
      color: 0x22e6ff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.cprPulseRing = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), this.cprPulseRingMat);
    this.cprPulseRing.rotation.x = -Math.PI / 2;
    this.cprPulseRing.position.y = 0.003;
    this.cprGroup.add(this.cprPulseRing);

    this.cprWaveMat = new THREE.MeshBasicMaterial({
      map: this.ringTex,
      color: 0x2cf568,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.cprWaveRing = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), this.cprWaveMat);
    this.cprWaveRing.rotation.x = -Math.PI / 2;
    this.cprWaveRing.position.y = 0.006;
    this.cprGroup.add(this.cprWaveRing);

    sternum.add(this.cprGroup);
    this.cprMetronomePhase = 0;
    this.cprWaveTimer = 1;
    this.cprFeedbackColor = new THREE.Color(0x22e6ff);
  }

  triggerCPRFeedback(status) {
    this.cprWaveTimer = 0;
    if (status === 'optimal') {
      this.cprFeedbackColor.setHex(0x2cf568); // Emerald Green
      if (navigator.vibrate) navigator.vibrate(28);
    } else if (status === 'slow') {
      this.cprFeedbackColor.setHex(0xffb82e); // Amber
      if (navigator.vibrate) navigator.vibrate(16);
    } else {
      this.cprFeedbackColor.setHex(0xff3b47); // Crimson
      if (navigator.vibrate) navigator.vibrate(16);
    }
    this.cprBaseRingMat.color.copy(this.cprFeedbackColor);
    this.cprPulseRingMat.color.copy(this.cprFeedbackColor);
    this.cprWaveMat.color.copy(this.cprFeedbackColor);
  }

  // =========================================================================
  // 6. PHARMACOLOGY IV POLE, DRIP CHAMBER, TUBING PULSE & 3D SYRINGE
  // =========================================================================
  _initPharmacologyVFX() {
    // Reuse existing Part 3 Chrome IV Pole if provided, or create fallback
    const poleGroup = this.env.ivPoleGroup || new THREE.Group();
    if (!this.env.ivPoleGroup) {
      poleGroup.position.set(-0.96, 0, -0.78);
      this.scene.add(poleGroup);
    }

    this.ivBagLiquidMat = new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.25,
      roughness: 0.16,
      transparent: true,
      opacity: 0.85
    });
    if (this.env.ivFluidInner) {
      this.ivBagLiquid = this.env.ivFluidInner;
      this.ivBagLiquid.material = this.ivBagLiquidMat;
      this.ivBagBaseY = this.ivBagLiquid.position.y;
    } else {
      this.ivBagLiquid = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.085, 8, 14), this.ivBagLiquidMat);
      this.ivBagLiquid.scale.set(1.0, 1.0, 0.48);
      this.ivBagLiquid.position.set(0.13, 1.91, 0);
      this.ivBagBaseY = 1.91;
      poleGroup.add(this.ivBagLiquid);
    }

    // Clear Drip Chamber + Falling Droplet directly under IV Bag
    const chamber = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.095, 12),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, transparent: true, opacity: 0.35 })
    );
    chamber.position.set(0.13, 1.76, 0);
    poleGroup.add(chamber);

    this.ivDropletMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
    this.ivDroplet = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 10, 10), this.ivDropletMat);
    this.ivDroplet.position.set(0.13, 1.79, 0);
    this.ivDroplet.visible = false;
    poleGroup.add(this.ivDroplet);

    this.ivTubeMat = new THREE.MeshStandardMaterial({
      color: 0x94d8f8,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.12,
      roughness: 0.25,
      transparent: true,
      opacity: 0.72
    });
    if (this.env.ivTubing && this.env.ivTubeCurve) {
      this.ivTubeMesh = this.env.ivTubing;
      this.ivTubeMesh.material = this.ivTubeMat;
      this.ivTubeCurve = this.env.ivTubeCurve;
    } else {
      const armWorld = new THREE.Vector3();
      this.rig.sockets.Socket_LeftArm_IV.getWorldPosition(armWorld);
      this.ivTubeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.83, 1.72, -0.78),
        new THREE.Vector3(-0.74, 1.38, -0.68),
        new THREE.Vector3(-0.42, 1.08, -0.52),
        armWorld.clone()
      ]);
      this.ivTubeMesh = new THREE.Mesh(new THREE.TubeGeometry(this.ivTubeCurve, 26, 0.005, 8, false), this.ivTubeMat);
      this.scene.add(this.ivTubeMesh);
    }

    // Glowing traveling fluid bolus bead moving along tubing during infusion
    this.ivPulseBeadMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 1.8, 2.2) });
    this.ivPulseBead = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 10, 10), this.ivPulseBeadMat);
    this.ivPulseBead.visible = false;
    this.scene.add(this.ivPulseBead);

    // Color-coded 3D Syringe at Socket_LeftArm_IV
    this.syringeGroup = new THREE.Group();
    this.syringeGroup.position.set(0, 0.065, 0);
    this.syringeGroup.rotation.z = -0.35;
    this.syringeGroup.visible = false;

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, 0.085, 12),
      new THREE.MeshPhysicalMaterial({ color: 0xe6f4ff, roughness: 0.15, transparent: true, opacity: 0.45 })
    );
    this.syringeGroup.add(barrel);

    this.syringeLiquidMat = new THREE.MeshStandardMaterial({ color: 0xffb82e, emissive: 0xff9500, emissiveIntensity: 0.65, roughness: 0.25 });
    this.syringeLiquid = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.055, 10), this.syringeLiquidMat);
    this.syringeLiquid.position.y = -0.01;
    this.syringeGroup.add(this.syringeLiquid);

    this.syringePlunger = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 0.065, 8),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3 })
    );
    this.syringePlunger.position.y = 0.055;
    this.syringeGroup.add(this.syringePlunger);

    this.rig.sockets.Socket_LeftArm_IV.add(this.syringeGroup);

    this.ivBagLevel = 1.0;
    this.ivDripPhase = 0;
    this.ivTubePhase = 0;
    this.syringeTimer = 99;
    this.floatingTags = [];
  }

  triggerDrugAdministered(type, isOverdose) {
    if (this.audio && this.audio.playSyringePush) this.audio.playSyringePush();
    if (navigator.vibrate) navigator.vibrate(20);

    const drugMeta = {
      IVSaline: { label: '+500mL SALINE 0.9% IV', color: '#38d9ff', hex: 0x38d9ff },
      BloodTransfusion: { label: '+O-NEG PACKED RBCs IV', color: '#ff4252', hex: 0xd91424 },
      Epinephrine: { label: '+1mg EPINEPHRINE IV', color: '#ffb82e', hex: 0xffa61a },
      Atropine: { label: '+0.5mg ATROPINE IV', color: '#70f566', hex: 0x52e048 },
      Amiodarone: { label: '+300mg AMIODARONE IV', color: '#b78cff', hex: 0x9f6bff },
      Naloxone: { label: '+0.4mg NALOXONE IV', color: '#2ef5b8', hex: 0x1ae6a8 },
      Antihistamine: { label: '+50mg ANTIHISTAMINE IV', color: '#ff7ad9', hex: 0xf472b6 }
    };
    const meta = drugMeta[type] || { label: `+${type}`, color: '#ffffff', hex: 0xffffff };

    if (type === 'IVSaline' || type === 'BloodTransfusion') {
      this.ivBagLevel = 1.0;
    } else {
      this.syringeTimer = 0;
      this.syringeGroup.visible = true;
      this.syringeLiquidMat.color.setHex(meta.hex);
      this.syringeLiquidMat.emissive.setHex(meta.hex);
    }

    // Spawn floating diegetic clinical pill projected above left arm
    const layer = document.getElementById('floatingTagsLayer');
    if (layer) {
      const el = document.createElement('div');
      el.className = 'floating-drug-pill';
      el.textContent = meta.label;
      el.style.borderColor = meta.color;
      el.style.color = meta.color;
      layer.appendChild(el);
      this.floatingTags.push({ el, life: 0, maxLife: 2.0 });
    }

    if (isOverdose) {
      this.overdoseGlitchTimer = 1.5;
      if (this.audio && this.audio.playWarningBuzzer) this.audio.playWarningBuzzer();
      if (navigator.vibrate) navigator.vibrate([90, 40, 90]);
    }
  }

  // =========================================================================
  // 7. CAMERA SHAKE & END-STATE POLISH
  // =========================================================================
  triggerCameraShake(amplitude = 0.025, duration = 0.25) {
    this.shakeAmplitude = Math.max(this.shakeAmplitude, amplitude);
    this.shakeDuration = Math.max(0.05, duration);
    this.shakeTimer = this.shakeDuration;
  }

  getCameraShakeOffset(dt, timeSec) {
    if (this.shakeTimer <= 0) return null;
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    const norm = this.shakeTimer / this.shakeDuration;
    const damp = norm * norm;
    const f = timeSec * 92;
    return {
      x: Math.sin(f) * this.shakeAmplitude * damp,
      y: Math.cos(f * 1.37) * this.shakeAmplitude * damp,
      z: Math.sin(f * 0.73) * this.shakeAmplitude * 0.5 * damp
    };
  }

  setEndState(state) {
    if (state === 'Stabilized') {
      this.targetStripColor.setHex(0x16e0a0); // Calm clinical emerald/teal
      this.targetLampIntensity = this.baseLampIntensity * 1.05;
      if (this.audio && this.audio.playStabilizedChime) this.audio.playStabilizedChime();
    } else if (state === 'Deceased') {
      this.targetStripColor.setHex(0x6b0b12); // Somber dark crimson
      this.targetLampIntensity = this.baseLampIntensity * 0.80; // Dim overhead surgical lamp by 20%
    } else {
      this.targetStripColor.setHex(0xff2838); // Emergency trauma red
      this.targetLampIntensity = this.baseLampIntensity;
    }
  }

  resetAll() {
    this.setTourniquetTightness(0);
    this.tourniquetLocked = false;
    this.bloodPool.visible = false;
    this.bloodPool.scale.set(0.05, 0.05, 1);
    this.arcTimer = 0;
    this.needleJetTimer = -1;
    this.syringeTimer = 99;
    this.syringeGroup.visible = false;
    this.overdoseGlitchTimer = 0;
    this.cuffInflate01 = 0;
    this.pilotCuff.visible = false;
    this.condensationFog.visible = false;
    this.setEndState('Active');
    const alertEl = document.getElementById('aclsAlertOverlay');
    if (alertEl) alertEl.classList.add('hidden');
  }

  // =========================================================================
  // MAIN 60 FPS UPDATE LOOP
  // =========================================================================
  update(sim, state, dt, timeSec, camera) {
    // --- 1. BleedingVFX Update ---
    const hasWound = sim.extBleed > 0.1 || sim.isTourniquet;
    this.woundDecal.visible = hasWound;

    // Spreading blood pool beneath right thigh (0.05m -> 0.38m) proportional to 5000 - vol
    const bloodLost = Math.max(0, 5000 - sim.vol);
    const showPool = hasWound && bloodLost > 40;
    this.bloodPool.visible = showPool;
    if (showPool) {
      const norm = Math.min(1, bloodLost / 2200);
      const radius = 0.05 + (0.38 - 0.05) * Math.sqrt(norm);
      const cur = this.bloodPool.scale.x;
      const next = cur + (radius - cur) * Math.min(1, dt * 3.5);
      this.bloodPool.scale.set(next, next * 0.88, 1);
    }

    // Medically accurate cardiac arrest dark ooze
    if (sim.extBleed > 0.5 && !sim.isTourniquet && (sim.isArrest || sim.sys < 20)) {
      this._oozeTimer += dt;
      if (this._oozeTimer >= 0.32) {
        this._oozeTimer = 0;
        this._emitBloodDroplets(2, 0.18, true);
      }
    }

    // Integrate blood droplet parabolic arcs (gravity = -9.8 m/s^2)
    const bPos = this.bloodPoints.geometry.attributes.position.array;
    for (let i = 0; i < this.maxBlood; i++) {
      const p = this.bloodData[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife || p.y < 0.935) {
        p.active = false;
        bPos[i * 3 + 1] = -10;
        continue;
      }
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      bPos[i * 3] = p.x;
      bPos[i * 3 + 1] = p.y;
      bPos[i * 3 + 2] = p.z;
    }
    this.bloodPoints.geometry.attributes.position.needsUpdate = true;

    // --- 2. DefibVFX Update ---
    // Adhesive Apex/Sternum pads are permanently mounted on patientRig; hide legacy boxy gel overlay
    this.leftGelPad.visible = false;
    this.rightGelPad.visible = false;

    const lpWorld = new THREE.Vector3();
    const rpWorld = new THREE.Vector3();
    this.rig.sockets.Socket_Defib_LeftApex.getWorldPosition(lpWorld);
    this.rig.sockets.Socket_Defib_RightSternum.getWorldPosition(rpWorld);
    lpWorld.y += 0.014;
    rpWorld.y += 0.014;

    // Static charge micro-sparks while charging > 60% or charged
    if (state.paddlesPlaced && (state.chargeProg > 0.6 || state.isCharged)) {
      this._staticSparkTimer += dt;
      if (this._staticSparkTimer >= 0.075) {
        this._staticSparkTimer = 0;
        const pOrigin = Math.random() > 0.5 ? lpWorld : rpWorld;
        this._emitSparks(2, pOrigin, 0.45);
      }
    }

    // Multi-branch jagged electric arc lightning (0.18s) directly between Apex & Sternum pads
    if (this.arcTimer > 0) {
      this.arcTimer = Math.max(0, this.arcTimer - dt);
      const a = lpWorld;
      const b = rpWorld;
      this.arcBranches.forEach((line, idx) => {
        line.visible = this.arcTimer > 0;
        if (!line.visible) return;
        const pts = [];
        const spread = idx === 0 ? 0.032 : 0.068;
        for (let i = 0; i <= 9; i++) {
          const t = i / 9;
          const p = a.clone().lerp(b, t);
          if (i > 0 && i < 9) {
            p.x += (Math.random() - 0.5) * spread;
            p.y += (Math.random() - 0.5) * spread + Math.sin(t * Math.PI) * 0.045;
            p.z += (Math.random() - 0.5) * spread;
          }
          pts.push(p);
        }
        line.geometry.setFromPoints(pts);
      });
    } else {
      this.arcBranches.forEach(l => { l.visible = false; });
    }

    // Update electric sparks
    const sPos = this.sparkPoints.geometry.attributes.position.array;
    for (let i = 0; i < this.maxSparks; i++) {
      const p = this.sparkData[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) { p.active = false; sPos[i * 3 + 1] = -10; continue; }
      p.vy -= 5.5 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      sPos[i * 3] = p.x; sPos[i * 3 + 1] = p.y; sPos[i * 3 + 2] = p.z;
    }
    this.sparkPoints.geometry.attributes.position.needsUpdate = true;

    // Update conductive gel smoke wisps
    const smPos = this.smokePoints.geometry.attributes.position.array;
    for (let i = 0; i < this.maxSmoke; i++) {
      const p = this.smokeData[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) { p.active = false; smPos[i * 3 + 1] = -10; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      smPos[i * 3] = p.x; smPos[i * 3 + 1] = p.y; smPos[i * 3 + 2] = p.z;
    }
    this.smokePoints.geometry.attributes.position.needsUpdate = true;

    // --- 3. ThoracostomyVFX Pressurized Air Mist Jet (45 particles over 0.9s, 2.2 -> 0.3 m/s) ---
    if (this.needleJetTimer >= 0) {
      this.needleJetTimer += dt;
      const t = Math.min(1, this.needleJetTimer / 0.9);
      const targetEmitted = Math.min(45, Math.round(Math.pow(t, 0.72) * 45));
      const delta = targetEmitted - this.needleJetEmitted;
      if (delta > 0) {
        const hubWorld = new THREE.Vector3();
        this.rig.sockets.Socket_2ndICS_Needle.getWorldPosition(hubWorld);
        hubWorld.y += 0.105;
        const speed = 0.3 + (2.2 - 0.3) * Math.exp(-3.2 * t);
        let spawned = 0;
        for (let i = 0; i < this.maxMist && spawned < delta; i++) {
          const p = this.mistData[i];
          if (p.active) continue;
          p.active = true;
          p.life = 0;
          p.maxLife = 0.32 + Math.random() * 0.22;
          p.x = hubWorld.x + (Math.random() - 0.5) * 0.01;
          p.y = hubWorld.y;
          p.z = hubWorld.z + (Math.random() - 0.5) * 0.01;
          p.vx = (Math.random() - 0.5) * 0.28;
          p.vy = speed * (0.85 + Math.random() * 0.3);
          p.vz = (Math.random() - 0.5) * 0.28;
          spawned++;
        }
        this.needleJetEmitted += delta;
      }
      if (this.needleJetTimer >= 0.95) this.needleJetTimer = -1;
    }

    const mPos = this.mistPoints.geometry.attributes.position.array;
    for (let i = 0; i < this.maxMist; i++) {
      const p = this.mistData[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) { p.active = false; mPos[i * 3 + 1] = -10; continue; }
      p.vy *= (1 - 2.4 * dt);
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      mPos[i * 3] = p.x; mPos[i * 3 + 1] = p.y; mPos[i * 3 + 2] = p.z;
    }
    this.mistPoints.geometry.attributes.position.needsUpdate = true;

    // --- 4. AirwayVFX Update (Ambu 0.68x squeeze + O2 mist + ET pilot cuff + condensation fog) ---
    if (this.ambuSqueezeAnim > 0) {
      this.ambuSqueezeAnim = Math.max(0, this.ambuSqueezeAnim - dt * 4.5);
    }
    if (state.ambuBagMesh) {
      const s = 1 - this.ambuSqueezeAnim * 0.32; // compresses down to 0.68x
      state.ambuBagMesh.scale.set(1.38 * s, 0.85 * s, 0.85 * s);
    }

    const oPos = this.o2Points.geometry.attributes.position.array;
    for (let i = 0; i < this.maxO2; i++) {
      const p = this.o2Data[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) { p.active = false; oPos[i * 3 + 1] = -10; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      oPos[i * 3] = p.x; oPos[i * 3 + 1] = p.y; oPos[i * 3 + 2] = p.z;
    }
    this.o2Points.geometry.attributes.position.needsUpdate = true;

    // ET Tube pilot cuff & exhale condensation fog
    const targetCuff = sim.isIntubated ? 1 : 0;
    this.cuffInflate01 += (targetCuff - this.cuffInflate01) * Math.min(1, dt * 5);
    this.pilotCuff.visible = this.cuffInflate01 > 0.04;
    if (this.pilotCuff.visible) {
      const cs = 0.4 + 0.75 * this.cuffInflate01;
      this.pilotCuff.scale.set(cs, cs, cs);
    }
    this.condensationFog.visible = sim.isIntubated;
    if (sim.isIntubated) {
      const exhale = Math.pow(Math.max(0, Math.sin(sim.breathPhase + Math.PI)), 2);
      this.condensationMat.opacity = 0.08 + exhale * 0.44;
    }

    // HUD Airway Badge
    const airwayBadge = document.getElementById('airwayStatusBadge');
    if (airwayBadge) {
      if (sim.isIntubated) {
        airwayBadge.classList.remove('hidden', 'obstructed');
        airwayBadge.classList.add('secured');
        airwayBadge.textContent = '✓ AIRWAY SECURED — VENTILATING';
      } else if (sim.airway > 0.25) {
        airwayBadge.classList.remove('hidden', 'secured');
        airwayBadge.classList.add('obstructed');
        airwayBadge.textContent = '⚠ AIRWAY OBSTRUCTED — INTUBATE';
      } else {
        airwayBadge.classList.add('hidden');
      }
    }

    // --- 5. CPRVFX 3D Diegetic Sternum Ring ---
    const cprOn = state.activeTool === 'CPR' || Boolean(sim._cprModeActive);
    this.cprGroup.visible = cprOn;
    if (cprOn) {
      this.cprMetronomePhase = (this.cprMetronomePhase + (110 / 60) * dt) % 1;
      const ps = 1.42 - this.cprMetronomePhase * 0.72;
      this.cprPulseRing.scale.set(ps, ps, 1);

      if (this.cprWaveTimer < 0.36) {
        this.cprWaveTimer += dt;
        const u = Math.min(1, this.cprWaveTimer / 0.36);
        const ws = 0.85 + u * 1.45;
        this.cprWaveRing.scale.set(ws, ws, 1);
        this.cprWaveMat.opacity = (1 - u) * 0.85;
      } else {
        this.cprWaveMat.opacity = 0;
      }
    }

    // --- 6. PharmacologyVFX (IV Drip, Tubing Pulse, Syringe, Floating Pills, Overdose Glitch) ---
    let hasSaline = false, hasBlood = false;
    for (let i = 0; i < sim.activeDrugs.length; i++) {
      if (sim.activeDrugs[i].type === 'IVSaline') hasSaline = true;
      if (sim.activeDrugs[i].type === 'BloodTransfusion') hasBlood = true;
    }
    const infusing = hasSaline || hasBlood;
    const fluidHex = hasBlood ? 0xd91424 : 0x5ce1ff;
    const fluidEmissive = hasBlood ? 0x990a14 : 0x0ea5e9;

    this.ivBagLiquidMat.color.setHex(fluidHex);
    this.ivBagLiquidMat.emissive.setHex(fluidEmissive);
    this.ivDropletMat.color.setHex(fluidHex);
    this.ivPulseBeadMat.color.setHex(fluidHex);
    this.ivTubeMat.color.setHex(fluidHex);
    this.ivTubeMat.emissive.setHex(fluidEmissive);

    this.ivDroplet.visible = infusing;
    this.ivPulseBead.visible = infusing;
    if (infusing) {
      this.ivDripPhase = (this.ivDripPhase + dt * 2.9) % 1;
      this.ivDroplet.position.y = 1.80 - this.ivDripPhase * this.ivDripPhase * 0.085;

      this.ivTubePhase = (this.ivTubePhase + dt * 1.25) % 1;
      const pt = this.ivTubeCurve.getPointAt(this.ivTubePhase);
      this.ivPulseBead.position.copy(pt);
      this.ivTubeMat.emissiveIntensity = 0.25 + 0.35 * Math.sin(timeSec * 8);

      this.ivBagLevel = Math.max(0.16, this.ivBagLevel - dt * 0.05);
    } else {
      this.ivTubeMat.emissiveIntensity = 0.06;
    }
    this.ivBagLiquid.scale.y = this.ivBagLevel;
    this.ivBagLiquid.position.y = (this.ivBagBaseY || 1.91) - (1 - this.ivBagLevel) * 0.05;

    // 3D Syringe push animation
    if (this.syringeTimer < 0.9) {
      this.syringeTimer += dt;
      const u = Math.min(1, this.syringeTimer / 0.9);
      const push = Math.sin(u * Math.PI);
      this.syringePlunger.position.y = 0.055 - push * 0.032;
      this.syringeLiquid.scale.y = Math.max(0.15, 1 - u * 0.85);
      if (this.syringeTimer >= 0.9) this.syringeGroup.visible = false;
    }

    // Floating clinical pill tags projected from Socket_LeftArm_IV
    if (this.floatingTags.length > 0 && camera) {
      const armPos = new THREE.Vector3();
      this.rig.sockets.Socket_LeftArm_IV.getWorldPosition(armPos);
      armPos.y += 0.14;
      armPos.project(camera);
      const vp = document.getElementById('phoneViewport');
      const vpW = (vp && vp.clientWidth) || window.innerWidth;
      const vpH = (vp && vp.clientHeight) || window.innerHeight;
      const sx = (armPos.x * 0.5 + 0.5) * vpW;
      const sy = (-armPos.y * 0.5 + 0.5) * vpH;

      for (let i = this.floatingTags.length - 1; i >= 0; i--) {
        const tag = this.floatingTags[i];
        tag.life += dt;
        const u = tag.life / tag.maxLife;
        if (u >= 1) {
          tag.el.remove();
          this.floatingTags.splice(i, 1);
          continue;
        }
        tag.el.style.left = `${sx}px`;
        tag.el.style.top = `${sy - u * 58}px`;
        tag.el.style.opacity = String((1 - u * u).toFixed(2));
      }
    }

    // Epinephrine overdose amber-red telemetry glitch flash on ICU monitor
    const monCard = document.getElementById('miniMonitorCard');
    if (this.overdoseGlitchTimer > 0) {
      this.overdoseGlitchTimer = Math.max(0, this.overdoseGlitchTimer - dt);
      if (monCard) monCard.classList.toggle('overdose-glitch', Math.sin(timeSec * 42) > 0 && this.overdoseGlitchTimer > 0);
    } else if (monCard) {
      monCard.classList.remove('overdose-glitch');
    }

    // --- 7. End-State Trauma Strip & Overhead Surgical Lamp Polish ---
    this.currentStripColor.lerp(this.targetStripColor, Math.min(1, dt * 2.5));
    if (this.env.redStrip) {
      this.env.redStrip.material.color.copy(this.currentStripColor);
    }
    if (this.env.redAccent) {
      this.env.redAccent.color.copy(this.currentStripColor);
    }
    if (this.env.surgSpot) {
      this.env.surgSpot.intensity += (this.targetLampIntensity - this.env.surgSpot.intensity) * Math.min(1, dt * 2.5);
    }
  }
}
