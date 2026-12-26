/**
 * TraumaCraft: Part 3 — Calibrated PBR Material Library & Custom GLSL Medical Shaders
 * Target: Three.js r170 WebGL (ACES Filmic + PMREM RoomEnvironment + Selective Bloom)
 * Zero external image/texture URLs — all micro-grain maps generated procedurally on canvas.
 */

import * as THREE from 'three';

// ---------------------------------------------------------------------------
// 1. PROCEDURAL 512x512 PBR MICRO-TEXTURES
// ---------------------------------------------------------------------------

function createBrushedSteelTextures() {
  const size = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size; bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size; roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#424242'; // ~0.26 roughness baseline
  rCtx.fillRect(0, 0, size, size);

  // Horizontal anisotropic brushed stainless steel micro-grain streaks
  for (let i = 0; i < 2400; i++) {
    const y = Math.random() * size;
    const x = Math.random() * size;
    const len = 40 + Math.random() * 190;
    const bv = 104 + Math.floor(Math.random() * 48);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bCtx.fillRect(x, y, len, 1 + Math.random() * 1.1);

    const rv = 48 + Math.floor(Math.random() * 44);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
    rCtx.fillRect(x, y, len, 1.2);
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);

  return { bumpMap, roughnessMap };
}

function createPebbledLeatherTextures() {
  const size = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size; bumpCanvas.height = size;
  const ctx = bumpCanvas.getContext('2d');

  ctx.fillStyle = '#787878';
  ctx.fillRect(0, 0, size, size);

  // Fine antimicrobial pebbled medical vinyl/leather grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 1.1 + Math.random() * 2.4;
    const v = 106 + Math.floor(Math.random() * 48);
    ctx.fillStyle = `rgba(${v},${v},${v},0.48)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle stitched/heat-sealed cushion border seam
  ctx.strokeStyle = 'rgba(40,40,40,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 2);
  return { bumpMap };
}

function createHospitalFloorTextures() {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size; colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  cCtx.fillStyle = '#121923';
  cCtx.fillRect(0, 0, size, size);

  // Seamless clinical epoxy floor subtle terrazzo flecks
  for (let i = 0; i < 2200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 18 + Math.floor(Math.random() * 28);
    cCtx.fillStyle = `rgba(${v},${v + 7},${v + 16},0.28)`;
    cCtx.fillRect(x, y, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }

  // Faint welded clinical tile seams
  cCtx.strokeStyle = 'rgba(72, 108, 142, 0.16)';
  cCtx.lineWidth = 2;
  for (let i = 0; i <= size; i += 128) {
    cCtx.beginPath(); cCtx.moveTo(i, 0); cCtx.lineTo(i, size); cCtx.stroke();
    cCtx.beginPath(); cCtx.moveTo(0, i); cCtx.lineTo(size, i); cCtx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 5);
  return { map };
}

function createClinicalWallTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, '#16202c');
  grad.addColorStop(0.58, '#1a2634');
  grad.addColorStop(0.60, '#223142');
  grad.addColorStop(1.0, '#131b26');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical architectural wall panels
  ctx.strokeStyle = 'rgba(130, 175, 215, 0.08)';
  ctx.lineWidth = 2;
  for (let x = 0; x < size; x += 128) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  return map;
}

// ---------------------------------------------------------------------------
// 2. CALIBRATED PBR MATERIAL LIBRARY (Part 3 Spec)
// ---------------------------------------------------------------------------

export function createMedicalMaterialLibrary() {
  const steelTex = createBrushedSteelTextures();
  const leatherTex = createPebbledLeatherTextures();
  const floorTex = createHospitalFloorTextures();
  const wallTex = createClinicalWallTexture();

  // Brushed Surgical Steel: Metallic 0.88, Roughness 0.26
  const surgicalSteel = new THREE.MeshPhysicalMaterial({
    name: 'PBR_BrushedSurgicalSteel',
    color: 0xd0d9e2,
    metalness: 0.88,
    roughness: 0.26,
    bumpMap: steelTex.bumpMap,
    bumpScale: 0.0028,
    roughnessMap: steelTex.roughnessMap,
    clearcoat: 0.15,
    clearcoatRoughness: 0.24,
    envMapIntensity: 1.35
  });

  // Chrome / Polished Medical Steel (IV pole, laryngoscope, rail)
  const chromeSteel = new THREE.MeshPhysicalMaterial({
    name: 'PBR_ChromeMedicalSteel',
    color: 0xe6edf4,
    metalness: 0.94,
    roughness: 0.14,
    clearcoat: 0.3,
    envMapIntensity: 1.5
  });

  // Antimicrobial Padded Mattress Leather: Metallic 0.0, Roughness 0.58, #1c2430
  const mattressLeather = new THREE.MeshPhysicalMaterial({
    name: 'PBR_AntimicrobialMattressLeather',
    color: 0x1c2430,
    metalness: 0.0,
    roughness: 0.58,
    bumpMap: leatherTex.bumpMap,
    bumpScale: 0.005,
    sheen: 0.18,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(0x4a607a),
    envMapIntensity: 0.85
  });

  // Powder-Coated Crash Cart Red: Metallic 0.22, Roughness 0.34, #b81c24
  const crashCartRed = new THREE.MeshPhysicalMaterial({
    name: 'PBR_PowderCoatedCrashCartRed',
    color: 0xb81c24,
    metalness: 0.22,
    roughness: 0.34,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
    envMapIntensity: 1.15
  });

  // Translucent Medical Silicone & PVC (IV Bags, Ambu-Bag, ET Tube, IV Tubing)
  const medicalSilicone = new THREE.MeshPhysicalMaterial({
    name: 'PBR_TranslucentMedicalSilicone',
    color: 0xd9f3ff,
    metalness: 0.0,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.10,
    transparent: true,
    opacity: 0.56,
    ior: 1.44,
    reflectivity: 0.72,
    depthWrite: false,
    envMapIntensity: 1.45
  });

  const ambuSilicone = new THREE.MeshPhysicalMaterial({
    name: 'PBR_AmbuBagSilicone',
    color: 0x26bdd4,
    metalness: 0.0,
    roughness: 0.16,
    clearcoat: 0.92,
    clearcoatRoughness: 0.14,
    transparent: true,
    opacity: 0.72,
    ior: 1.42,
    envMapIntensity: 1.35
  });

  const ivSalineFluid = new THREE.MeshPhysicalMaterial({
    name: 'PBR_IVSalineFluid',
    color: 0x8be4ff,
    metalness: 0.0,
    roughness: 0.08,
    transparent: true,
    opacity: 0.45,
    clearcoat: 1.0,
    envMapIntensity: 1.2
  });

  // Sterile Cotton Hospital Drape: Metallic 0.0, Roughness 0.88, #2d6d85
  const sterileDrape = new THREE.MeshPhysicalMaterial({
    name: 'PBR_SterileCottonDrape',
    color: 0x2d6d85,
    metalness: 0.0,
    roughness: 0.88,
    sheen: 0.36,
    sheenRoughness: 0.86,
    sheenColor: new THREE.Color(0x6bb8d4),
    envMapIntensity: 0.55
  });

  // ICU Monitor Obsidian Anti-Glare Glass Overlay (#03080e, Roughness 0.08)
  const monitorGlassOverlay = new THREE.MeshPhysicalMaterial({
    name: 'PBR_ICUMonitorObsidianGlass',
    color: 0x03080e,
    metalness: 0.05,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.20,
    depthWrite: false,
    envMapIntensity: 1.6
  });

  // Clinical Epoxy Floor & Wall
  const erFloor = new THREE.MeshStandardMaterial({
    name: 'PBR_ERFloor',
    map: floorTex.map,
    roughness: 0.46,
    metalness: 0.14,
    envMapIntensity: 0.9
  });

  const erWall = new THREE.MeshStandardMaterial({
    name: 'PBR_ERWall',
    map: wallTex,
    roughness: 0.82,
    metalness: 0.05,
    envMapIntensity: 0.5
  });

  return {
    surgicalSteel,
    chromeSteel,
    mattressLeather,
    crashCartRed,
    medicalSilicone,
    ambuSilicone,
    ivSalineFluid,
    sterileDrape,
    monitorGlassOverlay,
    erFloor,
    erWall
  };
}

// ---------------------------------------------------------------------------
// 4. VOLUMETRIC OVERHEAD SURGICAL LAMP CONE SHADER (Zero Raymarching Cost)
// ---------------------------------------------------------------------------

export function createVolumetricLampConeMaterial() {
  return new THREE.ShaderMaterial({
    name: 'Shader_VolumetricLampCone',
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(0xf0f8ff) }, // 5600K pure clinical white
      uIntensity: { value: 0.022 },
      uFresnelPower: { value: 2.2 }
    },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uFresnelPower;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      varying vec2 vUv;
      void main() {
        float edgeFade = pow(clamp(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 0.0, 1.0), uFresnelPower);
        float verticalFade = pow(clamp(vUv.y, 0.0, 1.0), 1.55) * smoothstep(1.0, 0.86, vUv.y);
        float alpha = clamp(edgeFade * verticalFade * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(uColor, alpha);
      }
    `
  });
}

// ---------------------------------------------------------------------------
// 5. ARTERIAL BLOOD & WET WOUND SHADER (#6b050b base, #a80a12 SSS edge, Roughness 0.08)
// ---------------------------------------------------------------------------

export function createArterialBloodWoundMaterial() {
  // Open laceration in cross-section (uv.y = across, uv.x = along):
  // torn reddened skin -> pale fat -> muscle fibres -> blood welling in the depth
  return new THREE.ShaderMaterial({
    name: 'Shader_ArterialBloodWound',
    transparent: true,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    uniforms: {
      uTime: { value: 0 },
      uLightDir: { value: new THREE.Vector3(0.0, 1.0, 0.08).normalize() },
      uPulseRate: { value: 2.5 }
    },
    vertexShader: `
      varying vec3 vNormalW; varying vec3 vViewDirW; varying vec2 vUvW;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - worldPos.xyz);
        vUvW = uv;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime; uniform vec3 uLightDir; uniform float uPulseRate;
      varying vec3 vNormalW; varying vec3 vViewDirW; varying vec2 vUvW;
      float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec3 n = normalize(vNormalW), v = normalize(vViewDirW), l = normalize(uLightDir);
        float rag = n2(vec2(vUvW.x * 26.0, vUvW.y * 5.0));
        float across = abs(vUvW.y * 2.0 - 1.0) + (rag - 0.5) * 0.24;
        float tips = smoothstep(0.0, 0.10, min(vUvW.x, 1.0 - vUvW.x));
        float pulse = 0.5 + 0.5 * sin(uTime * uPulseRate);

        float fibre = n2(vec2(vUvW.x * 9.0, vUvW.y * 46.0));
        vec3 skinEdge = vec3(0.36, 0.085, 0.060);
        vec3 fat = vec3(0.44, 0.200, 0.085) * (0.75 + 0.5 * n2(vUvW * vec2(70.0, 26.0)));
        vec3 muscle = mix(vec3(0.115, 0.007, 0.007), vec3(0.240, 0.022, 0.016), fibre);
        vec3 blood = vec3(0.045, 0.0012, 0.0016);

        vec3 col = mix(muscle, fat, smoothstep(0.58, 0.68, across) * 0.75);
        col = mix(col, skinEdge, smoothstep(0.78, 0.90, across));
        float well = (1.0 - smoothstep(0.30 + 0.16 * pulse, 0.46 + 0.16 * pulse, across)) * tips;
        col = mix(col, blood, well);

        float ndotl = clamp(dot(n, l), 0.0, 1.0);
        col *= 0.55 + ndotl * 1.15;
        vec3 h = normalize(l + v);
        float nh = clamp(dot(normalize(n + vec3(fibre - 0.5, 0.0, rag - 0.5) * 0.35 * (1.0 - well)), h), 0.0, 1.0);
        col += vec3(1.0, 0.94, 0.92) * (pow(nh, 140.0) * 0.55 * well + pow(nh, 40.0) * 0.10);

        gl_FragColor = vec4(col, (1.0 - smoothstep(0.90, 1.05, across)) * smoothstep(0.0, 0.04, min(vUvW.x, 1.0 - vUvW.x)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}

// ---------------------------------------------------------------------------
// 6. TRUE 3D X-RAY / ULTRASOUND STENCIL PORTAL SHADERS (Stencil Ref 7)
// ---------------------------------------------------------------------------

/**
 * Scanner Screen Window: Stamps Stencil Ref 7 (Comp Always, Pass Replace)
 * Renders dark-cyan ultrasound glass, moving horizontal sweep bar, corner reticles & mm depth ticks.
 */
export function createXRayScannerMaskMaterial() {
  const mat = new THREE.ShaderMaterial({
    name: 'Shader_XRayScannerMask',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    stencilWrite: true,
    stencilRef: 7,
    stencilFunc: THREE.AlwaysStencilFunc,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.ReplaceStencilOp,
    uniforms: {
      uTime: { value: 0 },
      uTintColor: { value: new THREE.Color(0x041e32) },
      uGridColor: { value: new THREE.Color(0x22e6ff) }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uTintColor;
      uniform vec3 uGridColor;
      varying vec2 vUv;
      void main() {
        vec2 uv = vUv;

        // Diagnostic grid
        vec2 g = abs(fract(uv * 10.0 - 0.5) - 0.5);
        float gridLine = 1.0 - smoothstep(0.012, 0.028, min(g.x, g.y));

        // Moving horizontal ultrasound sweep bar
        float sweepY = fract(uTime * 0.62);
        float dSweep = uv.y - sweepY;
        float sweepCore = smoothstep(0.026, 0.0, abs(dSweep));
        float sweepTrail = smoothstep(0.16, 0.0, dSweep) * step(0.0, dSweep) * 0.42;

        // Corner reticle brackets
        vec2 edge = min(uv, 1.0 - uv);
        float cornerX = step(edge.x, 0.14) * step(edge.y, 0.022);
        float cornerY = step(edge.y, 0.14) * step(edge.x, 0.022);
        float corner = clamp((cornerX + cornerY) * step(0.012, min(edge.x, edge.y)), 0.0, 1.0);

        // Millimeter depth ticks along left & right borders
        float nearSide = step(edge.x, 0.052) * step(0.08, uv.y) * step(uv.y, 0.92);
        float majorTick = step(abs(fract(uv.y * 6.0) - 0.5), 0.055) * step(edge.x, 0.052);
        float minorTick = step(abs(fract(uv.y * 24.0) - 0.5), 0.10) * step(edge.x, 0.030);
        float depthTicks = clamp((majorTick + minorTick) * nearSide, 0.0, 1.0);

        // Center reticle crosshair
        vec2 cDist = abs(uv - 0.5);
        float cross = (step(cDist.x, 0.004) * step(cDist.y, 0.055) +
                       step(cDist.y, 0.004) * step(cDist.x, 0.055)) * 0.65;

        float reticle = clamp(gridLine * 0.18 + corner * 0.95 + depthTicks * 0.85 + cross, 0.0, 1.0);
        vec3 col = uTintColor + uGridColor * 1.45 * (reticle + sweepCore * 0.95 + sweepTrail);
        float alpha = clamp(0.54 + reticle * 0.35 + sweepCore * 0.35, 0.0, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
  return mat;
}

/**
 * Internal 3D Anatomy X-Ray Shader:
 * Glowing cyan Fresnel bone/organ edges (pow(1 - NdotV, 2.2)), scanline modulation,
 * and pulsing HDR crimson highlight (uIsPathology = 1.0) on collapsed lungs or splenic bleeds.
 * Supports Stencil Ref 7 portal mode (visible ONLY inside the 3D scanner window) OR full X-Ray mode.
 */
export function createXRayInternalOrganMaterial({
  xrayColor = 0x26f0ff,
  coreColor = 0x073b66,
  alertColor = 0xff241c,
  isPathology = 0.0,
  fresnelPower = 2.2,
  stencilOnly = true,
  baseAlpha = 0.34,
  additive = false,
  depthTest = false
} = {}) {
  const mat = new THREE.ShaderMaterial({
    name: 'Shader_XRayInternalAnatomy',
    transparent: true,
    depthWrite: false,
    depthTest,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.FrontSide,
    stencilWrite: stencilOnly,
    stencilRef: 7,
    stencilFunc: stencilOnly ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.KeepStencilOp,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uBaseAlpha: { value: baseAlpha },
      uXRayColor: { value: new THREE.Color(xrayColor) },
      uCoreColor: { value: new THREE.Color(coreColor) },
      uAlertColor: { value: new THREE.Color(alertColor) },
      uIsPathology: { value: isPathology },
      uFresnelPower: { value: fresnelPower },
      uSliceActive: { value: 0.0 },
      uSliceX: { value: -0.15 }
    },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uBaseAlpha;
      uniform vec3 uXRayColor;
      uniform vec3 uCoreColor;
      uniform vec3 uAlertColor;
      uniform float uIsPathology;
      uniform float uFresnelPower;
      uniform float uSliceActive;
      uniform float uSliceX;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      varying vec3 vWorldPos;
      void main() {
        vec3 n = normalize(vNormalW);
        vec3 v = normalize(vViewDirW);
        float fresnel = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), uFresnelPower);

        // Scanline modulation across patient longitudinal axis
        float scanline = 0.86 + 0.14 * sin(vWorldPos.x * 110.0 + uTime * 5.2);

        // Subtle CT axial slice highlight band
        float sliceBand = uSliceActive * exp(-pow((vWorldPos.x - uSliceX) / 0.032, 2.0));

        vec3 healthyCol = mix(uCoreColor, uXRayColor * 1.05, fresnel);
        float pulse = 0.52 + 0.48 * sin(uTime * 6.0);
        vec3 pathologyCol = mix(uAlertColor * 0.58, uAlertColor * (1.02 + pulse * 0.28), clamp(fresnel + 0.28, 0.0, 1.0));

        vec3 finalRgb = mix(healthyCol, pathologyCol, uIsPathology) * scanline * (0.86 + fresnel * 0.34);
        finalRgb += vec3(0.0, 0.85, 0.98) * sliceBand * 0.72;
        float alpha = clamp(uBaseAlpha + fresnel * 0.52 + uIsPathology * (0.18 + pulse * 0.12) + sliceBand * 0.28, 0.0, 0.94) * uOpacity;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(clamp(finalRgb, 0.0, 0.98), alpha);
      }
    `
  });
  return mat;
}

/**
 * Translucent Holographic Cyan Torso Shell Overlay (Fresnel + vertical scan sweep).
 */
export function createHoloTorsoShellMaterial() {
  return new THREE.ShaderMaterial({
    name: 'Shader_HoloTorsoShell',
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.0 },
      uColor: { value: new THREE.Color(0x00e5ff) },
      uSliceActive: { value: 0.0 },
      uSliceX: { value: -0.15 }
    },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      uniform float uSliceActive;
      uniform float uSliceX;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      varying vec3 vWorldPos;
      void main() {
        // Restrict holographic glow cleanly to chest + abdomen region
        float torsoMask = smoothstep(-0.50, -0.36, vWorldPos.x) * (1.0 - smoothstep(0.16, 0.27, vWorldPos.x));
        if (torsoMask < 0.01) discard;
        vec3 n = normalize(vNormalW);
        vec3 v = normalize(vViewDirW);
        float fresnel = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.1);
        float grid = 0.5 + 0.5 * sin(vWorldPos.x * 95.0 - uTime * 2.8);
        float fineLines = smoothstep(0.84, 0.98, grid) * 0.24;
        float sweep = exp(-pow(fract(uTime * 0.26) - (vWorldPos.x + 0.52) / 0.80, 2.0) * 65.0) * 0.45;
        float sliceBand = uSliceActive * exp(-pow((vWorldPos.x - uSliceX) / 0.024, 2.0)) * 0.9;

        float intensity = (fresnel * 0.56 + fineLines * 0.65 + sweep * 0.55 + sliceBand * 0.65 + 0.03) * torsoMask;
        float alpha = clamp(intensity * 0.28 * uOpacity, 0.0, 0.42);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(uColor * (0.72 + sliceBand * 0.38), alpha);
      }
    `
  });
}

/**
 * Glowing Axial CT Scan Slice Ring Plane (displayed in CT Scan mode).
 */
export function createCTSlicePlaneMaterial() {
  return new THREE.ShaderMaterial({
    name: 'Shader_CTSlicePlane',
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.0 },
      uColor: { value: new THREE.Color(0x00e5ff) }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p * vec2(1.0, 1.35));
        float outerRing = smoothstep(0.04, 0.0, abs(r - 0.88));
        float innerRing = smoothstep(0.03, 0.0, abs(r - 0.68)) * 0.45;
        float fill = (1.0 - smoothstep(0.0, 0.92, r)) * 0.14;
        float pulse = 0.85 + 0.15 * sin(uTime * 5.0);
        float alpha = clamp((outerRing + innerRing + fill) * pulse * uOpacity, 0.0, 0.82);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(uColor * 1.25, alpha);
      }
    `
  });
}
