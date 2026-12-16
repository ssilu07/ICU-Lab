/**
 * TraumaCraft: Part 2 Photorealistic 3D Trauma Bay Environment, Live Cables & Interactive Medical Props
 * Built with procedural PBR canvas textures, beveled ExtrudeGeometry, ascending-Y LatheGeometry,
 * CatmullRomCurve3 TubeGeometry, shared PBR material atlases (60 FPS WebGL), and clean GLB export root.
 */

export function createTraumaBayScene(THREE, { scene, monitorCanvas }) {
  // Root group exported cleanly by GLTFExporter (no cameras or scene helpers inside)
  const traumaBayRoot = new THREE.Group();
  traumaBayRoot.name = 'TraumaBay_Level1_Root';
  scene.add(traumaBayRoot);

  // ---------------------------------------------------------------------------
  // 1. PROCEDURAL 512x512 PBR CANVAS TEXTURES (Zero External Dependencies)
  // ---------------------------------------------------------------------------
  function makeCanvasTex(w, h, drawFn, repeatX = 1, repeatY = 1, isSRGB = true) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  // Anti-static speckled medical vinyl flooring with subtle tile seams
  const floorTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#2a3542';
    ctx.fillRect(0, 0, w, h);
    // Subtle tile tone variation
    const tiles = 4;
    const tw = w / tiles;
    for (let gx = 0; gx < tiles; gx++) {
      for (let gy = 0; gy < tiles; gy++) {
        const shade = ((gx + gy) % 2 === 0) ? '#2c3745' : '#283340';
        ctx.fillStyle = shade;
        ctx.fillRect(gx * tw, gy * tw, tw, tw);
      }
    }
    // Anti-static speckles
    for (let i = 0; i < 4200; i++) {
      const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
      const px = Math.abs(x) * w;
      const py = Math.abs(y) * h;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(185,205,225,0.22)' : i % 3 === 1 ? 'rgba(20,28,38,0.28)' : 'rgba(105,135,160,0.18)';
      ctx.fillRect(px, py, 2, 2);
    }
    // Tile seams
    ctx.strokeStyle = 'rgba(12,18,26,0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= tiles; i++) {
      ctx.beginPath(); ctx.moveTo(i * tw, 0); ctx.lineTo(i * tw, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * tw); ctx.lineTo(w, i * tw); ctx.stroke();
    }
  }, 4, 3, true);

  // Hospital wall paneling (lower slate-blue wainscot, baseboard scuff, upper acoustic off-white)
  const wallTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    // Upper sterile off-white acoustic panels
    ctx.fillStyle = '#cbd6e0';
    ctx.fillRect(0, 0, w, h * 0.62);
    // Acoustic micro-perforations
    ctx.fillStyle = 'rgba(70,90,110,0.08)';
    for (let y = 12; y < h * 0.60; y += 16) {
      for (let x = 8; x < w; x += 16) ctx.fillRect(x, y, 2, 2);
    }
    // Vertical panel seams
    ctx.strokeStyle = 'rgba(60,80,100,0.18)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 128) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    // Lower slate-blue hospital wall paneling
    ctx.fillStyle = '#475f75';
    ctx.fillRect(0, h * 0.62, w, h * 0.38);
    // Subtle grime / scuff wear near floor baseboard
    const grad = ctx.createLinearGradient(0, h * 0.88, 0, h);
    grad.addColorStop(0, 'rgba(16,22,30,0)');
    grad.addColorStop(1, 'rgba(14,20,28,0.58)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, h * 0.88, w, h * 0.12);
    // Dark rubberized cove baseboard
    ctx.fillStyle = '#1b242f';
    ctx.fillRect(0, h * 0.955, w, h * 0.045);
  }, 3, 1, true);

  // Brushed stainless steel normal/roughness feel via color streaks
  const brushedSteelTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c8d2dc';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      const v = 190 + Math.floor(Math.sin(y * 0.7) * 14 + ((y * 37) % 19));
      ctx.fillStyle = `rgb(${v},${v + 4},${v + 9})`;
      ctx.fillRect(0, y, w, 1.5);
    }
  }, 2, 2, true);

  // Antimicrobial charcoal/navy pebbled leather with subtle stitched edge seams
  const leatherTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#1c2633';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 6000; i++) {
      const x = Math.abs((Math.sin(i * 19.19) * 19381.7) % 1) * w;
      const y = Math.abs((Math.sin(i * 91.37) * 41239.3) % 1) * h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.09)';
      ctx.fillRect(x, y, 3, 3);
    }
    // Stitched border seams
    ctx.strokeStyle = 'rgba(140,175,210,0.32)';
    ctx.setLineDash([7, 5]);
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, w - 36, h - 36);
  }, 1, 1, true);

  // Frosted hospital observation glass with hallway silhouettes
  const frostedGlassTex = makeCanvasTex(512, 256, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#5a829e');
    bg.addColorStop(0.55, '#3b5c73');
    bg.addColorStop(1, '#1e3242');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Soft hallway ceiling lights
    ctx.fillStyle = 'rgba(220,245,255,0.45)';
    ctx.fillRect(45, 16, 120, 14);
    ctx.fillRect(280, 16, 140, 14);
    // Distant hallway medical silhouette (staff + IV cart)
    ctx.fillStyle = 'rgba(12,22,34,0.34)';
    ctx.beginPath(); ctx.arc(175, 125, 18, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(156, 145, 38, 110);
    ctx.fillRect(350, 150, 75, 105);
    // Frosted horizontal privacy bands
    ctx.fillStyle = 'rgba(220,238,250,0.22)';
    for (let y = 70; y < 190; y += 22) ctx.fillRect(0, y, w, 12);
  }, 1, 1, true);

  // O-NEG BLOOD bag label texture
  const bloodLabelTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c81422';
    ctx.fillRect(0, 0, w, 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('O-NEG BLOOD', w / 2, 44);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px Consolas, monospace';
    ctx.fillText('PACKED RBCs', w / 2, 112);
    ctx.font = 'bold 22px Consolas, monospace';
    ctx.fillText('350 mL • UNIVERSAL', w / 2, 152);
    // Barcode stripes
    ctx.fillStyle = '#111827';
    for (let x = 28; x < w - 28; x += 7) {
      ctx.fillRect(x, 182, (x % 14 === 0) ? 4 : 2, 48);
    }
  }, 1, 1, true);

  // 0.9% Normal Saline label texture
  const salineLabelTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#eef7ff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 0, w, 58);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('0.9% NaCl', w / 2, 40);
    ctx.fillStyle = '#0c4a6e';
    ctx.font = 'bold 24px Consolas, monospace';
    ctx.fillText('NORMAL SALINE', w / 2, 108);
    ctx.font = '20px Consolas, monospace';
    ctx.fillText('1000 mL IV INFUSION', w / 2, 148);
    ctx.fillStyle = '#0369a1';
    for (let y = 175; y < 235; y += 14) ctx.fillRect(34, y, w - 68, 3);
  }, 1, 1, true);

  // Code Blue overhead sign texture
  const codeBlueTex = makeCanvasTex(512, 96, (ctx, w, h) => {
    ctx.fillStyle = '#14080a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ff3b47';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#ffd5d8';
    ctx.font = 'bold 42px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CODE BLUE  •  TRAUMA BAY 01', w / 2, 62);
  }, 1, 1, true);

  // ---------------------------------------------------------------------------
  // 2. SHARED PBR MATERIAL ATLASES (Low Draw Calls, 60 FPS Mobile & WebGL)
  // ---------------------------------------------------------------------------
  const mats = {
    floor: new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.38, metalness: 0.12 }),
    wall: new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.72, metalness: 0.04 }),
    ceiling: new THREE.MeshStandardMaterial({ color: 0xbac6d2, roughness: 0.85, metalness: 0.02 }),
    brushedSteel: new THREE.MeshStandardMaterial({ map: brushedSteelTex, color: 0xdbe4ee, roughness: 0.22, metalness: 0.90, envMapIntensity: 1.45 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xeaf1f8, roughness: 0.12, metalness: 0.96, envMapIntensity: 1.65 }),
    hospitalPlasticWhite: new THREE.MeshStandardMaterial({ color: 0xdce5ee, roughness: 0.42, metalness: 0.06 }),
    hospitalPlasticDark: new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.46, metalness: 0.14 }),
    rubberBlack: new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.82, metalness: 0.05 }),
    mattressLeather: new THREE.MeshStandardMaterial({ map: leatherTex, roughness: 0.42, metalness: 0.08 }),
    redAnodized: new THREE.MeshStandardMaterial({ color: 0xb91c22, roughness: 0.32, metalness: 0.48 }),
    translucentGlass: new THREE.MeshPhysicalMaterial({
      color: 0xdff4ff, roughness: 0.10, metalness: 0.02,
      transmission: 0.72, transparent: true, opacity: 0.42, thickness: 0.04, ior: 1.45
    }),
    translucentSiliconeTeal: new THREE.MeshPhysicalMaterial({
      color: 0x18b7cc, roughness: 0.28, metalness: 0.02,
      transparent: true, opacity: 0.78, clearcoat: 0.35
    }),
    salineLiquid: new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc, roughness: 0.15, metalness: 0.0,
      transparent: true, opacity: 0.62
    }),
    bloodLiquid: new THREE.MeshPhysicalMaterial({
      color: 0x990814, roughness: 0.18, metalness: 0.05,
      transparent: true, opacity: 0.90, emissive: 0x220204
    }),
    ivTube: new THREE.MeshPhysicalMaterial({
      color: 0xe8f6ff, roughness: 0.18, transparent: true, opacity: 0.65
    }),
    sterileGreen: new THREE.MeshStandardMaterial({ color: 0x159966, roughness: 0.38, metalness: 0.12 }),
    medicalYellow: new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.35, metalness: 0.15 }),
    medicalOrange: new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35, metalness: 0.15 }),
    medicalBlue: new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.65, metalness: 0.05 }),
    medicalPurple: new THREE.MeshStandardMaterial({ color: 0x9333ea, roughness: 0.35, metalness: 0.12 }),
    ledCoolWhite: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeef8ff, emissiveIntensity: 2.2, roughness: 0.1 }),
    ledRed: new THREE.MeshStandardMaterial({ color: 0xff2233, emissive: 0xff1e2d, emissiveIntensity: 2.4, roughness: 0.2 }),
    ledCyan: new THREE.MeshStandardMaterial({ color: 0x22e6ff, emissive: 0x22e6ff, emissiveIntensity: 1.9, roughness: 0.2 }),
    codeBlueEmissive: new THREE.MeshStandardMaterial({
      map: codeBlueTex, color: 0xffffff, emissive: 0x7a3a08, emissiveIntensity: 0.65, roughness: 0.25
    }),
    monitorAlarmBar: new THREE.MeshStandardMaterial({
      color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.4, roughness: 0.2
    }),
    frostedGlass: new THREE.MeshStandardMaterial({
      map: frostedGlassTex, roughness: 0.28, metalness: 0.12, emissive: 0x24425a, emissiveIntensity: 0.55
    })
  };

  // Helper: Beveled Rounded Box via ExtrudeGeometry (Zero Raw Boxy Hero Silhouettes!)
  function createBeveledBox(w, h, d, r = 0.02, bevel = 0.012, mat = mats.hospitalPlasticDark) {
    const hw = w / 2 - r, hh = h / 2 - r;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, -h / 2);
    shape.lineTo(hw, -h / 2);
    shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -hh);
    shape.lineTo(w / 2, hh);
    shape.quadraticCurveTo(w / 2, h / 2, hw, h / 2);
    shape.lineTo(-hw, h / 2);
    shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, hh);
    shape.lineTo(-w / 2, -hh);
    shape.quadraticCurveTo(-w / 2, -h / 2, -hw, -h / 2);

    const depth = Math.max(0.004, d - bevel * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3
    });
    geo.center();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function createCurveTube(points, radius, mat, tubularSegments = 28, radialSegments = 10) {
    const curve = new THREE.CatmullRomCurve3(points);
    const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    return mesh;
  }

  // ---------------------------------------------------------------------------
  // 3. TRAUMA BAY ARCHITECTURE (8m x 6m x 3.6m) & MEDICAL HEADWALL
  // ---------------------------------------------------------------------------
  const roomGroup = new THREE.Group();
  roomGroup.name = 'TraumaBay_Architecture';
  traumaBayRoot.add(roomGroup);

  // Floor at y = 0.00
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8.0, 6.0), mats.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 0.5);
  floor.receiveShadow = true;
  roomGroup.add(floor);

  // Ceiling at y = 3.6m
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(8.0, 6.0), mats.ceiling);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 3.6, 0.5);
  roomGroup.add(ceiling);

  // Recessed Ceiling LED Troffer Panels
  [-1.9, 1.9].forEach(x => {
    const troffer = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.65), mats.ledCoolWhite);
    troffer.position.set(x, 3.57, -0.35);
    roomGroup.add(troffer);
  });

  // Back Wall at Z = -2.0m
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(8.0, 3.6, 0.14), mats.wall);
  backWall.position.set(0, 1.8, -2.07);
  backWall.receiveShadow = true;
  roomGroup.add(backWall);

  // Left & Right Side Walls (X = ±4.0m)
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.6, 6.0), mats.wall);
  leftWall.position.set(-4.0, 1.8, 0.5);
  leftWall.receiveShadow = true;
  roomGroup.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.6, 6.0), mats.wall);
  rightWall.position.set(4.0, 1.8, 0.5);
  rightWall.receiveShadow = true;
  roomGroup.add(rightWall);

  // Brushed Stainless-Steel Chair-Rail Bumper Guards (Y = 1.18m)
  const backBumper = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.09, 0.05), mats.brushedSteel);
  backBumper.position.set(0, 1.18, -1.98);
  roomGroup.add(backBumper);

  [-3.91, 3.91].forEach(x => {
    const sideBumper = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 5.8), mats.brushedSteel);
    sideBumper.position.set(x, 1.18, 0.5);
    roomGroup.add(sideBumper);
  });

  // Frosted Hospital Observation Window on Side Walls (Background Depth)
  [3.91, -3.91].forEach((wx, idx) => {
    const obsGroup = new THREE.Group();
    obsGroup.position.set(wx, 1.95, -0.2);
    obsGroup.rotation.y = idx === 0 ? -Math.PI / 2 : Math.PI / 2;
    const frame = createBeveledBox(2.6, 1.35, 0.08, 0.02, 0.01, mats.brushedSteel);
    obsGroup.add(frame);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.44, 1.2), mats.frostedGlass);
    pane.position.z = 0.045;
    obsGroup.add(pane);
    // Vertical Mullion
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.24, 0.03), mats.brushedSteel);
    mullion.position.z = 0.05;
    obsGroup.add(mullion);
    roomGroup.add(obsGroup);
  });

  // MEDICAL HEADWALL RAIL (Behind Table at Z = -1.95m)
  const headwall = new THREE.Group();
  headwall.name = 'MedicalHeadwallRail';
  headwall.position.set(0, 1.52, -1.95);
  roomGroup.add(headwall);

  // Horizontal aluminum utility console
  const consoleRail = createBeveledBox(3.4, 0.34, 0.12, 0.02, 0.01, mats.brushedSteel);
  headwall.add(consoleRail);
  const consoleAccent = new THREE.Mesh(new THREE.BoxGeometry(3.36, 0.04, 0.13), mats.hospitalPlasticDark);
  consoleAccent.position.y = 0.11;
  headwall.add(consoleAccent);

  // Color-coded Wall Gas Outlets: Green (O2) + Flowmeter & Floating Ball, Yellow (Air), White/Red (Vacuum + Canister)
  const gasConfigs = [
    { name: 'O2_Outlet', x: -0.95, mat: mats.sterileGreen },
    { name: 'MedicalAir_Outlet', x: -0.62, mat: mats.medicalYellow },
    { name: 'VacuumSuction_Outlet', x: -0.29, mat: mats.redAnodized }
  ];
  let o2FloatBall = null;

  gasConfigs.forEach(g => {
    const plate = createBeveledBox(0.16, 0.18, 0.04, 0.015, 0.006, g.mat);
    plate.position.set(g.x, -0.02, 0.06);
    headwall.add(plate);
    const port = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 16), mats.chrome);
    port.rotation.x = Math.PI / 2;
    port.position.set(g.x, -0.02, 0.085);
    headwall.add(port);
  });

  // Transparent O2 Flowmeter Tube & Floating Ball on Green O2 Outlet
  const flowTube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 16), mats.translucentGlass);
  flowTube.position.set(-0.95, 0.10, 0.11);
  headwall.add(flowTube);
  const flowCapTop = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.025, 16), mats.sterileGreen);
  flowCapTop.position.set(-0.95, 0.21, 0.11);
  headwall.add(flowCapTop);
  o2FloatBall = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 12), mats.chrome);
  o2FloatBall.position.set(-0.95, 0.05, 0.11);
  headwall.add(o2FloatBall);

  // Clear Vacuum Suction Canister mounted beside Vacuum outlet
  const suctionCanister = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.068, 0.26, 20), mats.translucentGlass);
  suctionCanister.position.set(-0.29, -0.24, 0.13);
  headwall.add(suctionCanister);
  const suctionLid = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.032, 20), mats.redAnodized);
  suctionLid.position.set(-0.29, -0.10, 0.13);
  headwall.add(suctionLid);

  // Power Outlets & Nurse Call Panel on Right Side of Headwall
  for (let i = 0; i < 4; i++) {
    const outlet = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.10, 0.025), i < 2 ? mats.redAnodized : mats.hospitalPlasticWhite);
    outlet.position.set(0.22 + i * 0.12, -0.02, 0.065);
    headwall.add(outlet);
  }

  // Emergency Red "CODE BLUE / TRAUMA" Illuminated Overhead Strip Light (Z = -1.94m, Y = 2.82m)
  const codeBlueGroup = new THREE.Group();
  codeBlueGroup.name = 'CodeBlue_EmergencyStrip';
  codeBlueGroup.position.set(0, 2.82, -1.94);
  roomGroup.add(codeBlueGroup);

  const codeHousing = createBeveledBox(2.45, 0.26, 0.10, 0.02, 0.01, mats.hospitalPlasticDark);
  codeBlueGroup.add(codeHousing);
  const codeFace = new THREE.Mesh(new THREE.PlaneGeometry(2.32, 0.20), mats.codeBlueEmissive);
  codeFace.position.z = 0.055;
  codeBlueGroup.add(codeFace);

  const codeBlueLight = new THREE.PointLight(0xff2233, 1.2, 7.5);
  codeBlueLight.position.set(0, 2.75, -1.65);
  scene.add(codeBlueLight);

  // ---------------------------------------------------------------------------
  // 4. DETAILED HYDRAULIC OPERATING TABLE (OperatingTable_Pro)
  // ---------------------------------------------------------------------------
  const tableRoot = new THREE.Group();
  tableRoot.name = 'OperatingTable_Pro';
  traumaBayRoot.add(tableRoot);

  // Heavy stainless-steel base with 4 locking caster wheels (grounded at y = 0.00)
  const basePlate = createBeveledBox(1.18, 0.08, 0.68, 0.06, 0.015, mats.brushedSteel);
  basePlate.position.set(0, 0.11, 0);
  tableRoot.add(basePlate);

  function addCasterWheel(parent, x, z, radius = 0.045) {
    const caster = new THREE.Group();
    caster.position.set(x, radius, z);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.032, 18), mats.rubberBlack);
    wheel.rotation.x = Math.PI / 2;
    caster.add(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.45, radius * 0.45, 0.036, 12), mats.chrome);
    hub.rotation.x = Math.PI / 2;
    caster.add(hub);
    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.04, radius * 1.1, 0.045), mats.brushedSteel);
    fork.position.y = radius * 0.65;
    caster.add(fork);
    const lockPedal = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.014, 0.028), mats.redAnodized);
    lockPedal.position.set(0.03, radius * 0.35, 0);
    caster.add(lockPedal);
    parent.add(caster);
  }
  [[-0.48, -0.26], [0.48, -0.26], [-0.48, 0.26], [0.48, 0.26]].forEach(([x, z]) => addCasterWheel(tableRoot, x, z, 0.045));

  // Rubberized hydraulic foot pedals
  [-0.14, 0.14].forEach(x => {
    const pedalArm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 10), mats.chrome);
    pedalArm.rotation.x = Math.PI / 2;
    pedalArm.position.set(x, 0.11, 0.38);
    tableRoot.add(pedalArm);
    const pedalPad = createBeveledBox(0.09, 0.022, 0.06, 0.008, 0.004, mats.rubberBlack);
    pedalPad.position.set(x, 0.12, 0.46);
    tableRoot.add(pedalPad);
  });

  // Central telescoping hydraulic column
  const colOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.38, 24), mats.brushedSteel);
  colOuter.position.set(0, 0.34, 0);
  colOuter.castShadow = true;
  tableRoot.add(colOuter);

  const colBellows = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 20), mats.rubberBlack);
  colBellows.position.set(0, 0.56, 0);
  tableRoot.add(colBellows);

  const colInner = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.24, 24), mats.chrome);
  colInner.position.set(0, 0.72, 0);
  tableRoot.add(colInner);

  // Under-table stainless steel chassis frame
  const tableFrame = createBeveledBox(2.08, 0.065, 0.76, 0.03, 0.01, mats.brushedSteel);
  tableFrame.position.set(0, 0.825, 0);
  tableRoot.add(tableFrame);

  // Segmented Padded Antimicrobial Leather Mattress (3 Articulated Sections: Headrest, Torso, Leg)
  const headCushion = createBeveledBox(0.42, 0.085, 0.68, 0.04, 0.016, mats.mattressLeather);
  headCushion.position.set(-0.79, 0.895, 0);
  tableRoot.add(headCushion);

  const torsoCushion = createBeveledBox(0.86, 0.085, 0.72, 0.04, 0.016, mats.mattressLeather);
  torsoCushion.position.set(-0.12, 0.895, 0);
  tableRoot.add(torsoCushion);

  const legCushion = createBeveledBox(0.72, 0.085, 0.70, 0.04, 0.016, mats.mattressLeather);
  legCushion.position.set(0.69, 0.895, 0);
  tableRoot.add(legCushion);

  // Foam Head Donut / Pillow under Patient's Head
  const headDonut = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.032, 14, 28), mats.hospitalPlasticDark);
  headDonut.rotation.x = Math.PI / 2;
  headDonut.position.set(-0.70, 0.955, 0);
  tableRoot.add(headDonut);

  // Foldable Stainless Steel Side Rails + Attachment Clamps + Arm-Board for Patient's Left IV Arm
  [-0.41, 0.41].forEach(z => {
    const railPts = [
      new THREE.Vector3(-0.62, 0.84, z),
      new THREE.Vector3(-0.62, 1.02, z),
      new THREE.Vector3(0.45, 1.02, z),
      new THREE.Vector3(0.45, 0.84, z)
    ];
    tableRoot.add(createCurveTube(railPts, 0.014, mats.chrome, 24, 10));
    [-0.45, 0.0, 0.35].forEach(rx => {
      const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.04), mats.brushedSteel);
      clamp.position.set(rx, 0.84, z * 0.96);
      tableRoot.add(clamp);
    });
  });

  // Left Arm-Board (supports patient's left IV arm at Z = -0.35m .. -0.58m)
  const armBoardBase = createBeveledBox(0.54, 0.03, 0.20, 0.02, 0.006, mats.brushedSteel);
  armBoardBase.position.set(-0.14, 0.87, -0.46);
  tableRoot.add(armBoardBase);
  const armBoardPad = createBeveledBox(0.50, 0.038, 0.17, 0.02, 0.008, mats.mattressLeather);
  armBoardPad.position.set(-0.14, 0.905, -0.46);
  tableRoot.add(armBoardPad);

  // ---------------------------------------------------------------------------
  // 5. OVERHEAD MULTI-LENS SURGICAL LAMP (OverheadSurgicalLamp)
  // ---------------------------------------------------------------------------
  const lampRoot = new THREE.Group();
  lampRoot.name = 'OverheadSurgicalLamp';
  traumaBayRoot.add(lampRoot);

  // Ceiling mount hub (Y = 3.55m)
  const ceilHub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.14, 24), mats.hospitalPlasticWhite);
  ceilHub.position.set(-0.25, 3.53, -0.35);
  lampRoot.add(ceilHub);

  // Curved white-and-chrome hospital suspension boom arm (Y = 3.5m -> 2.55m)
  const boomCurve = [
    new THREE.Vector3(-0.25, 3.50, -0.35),
    new THREE.Vector3(-0.25, 3.12, -0.35),
    new THREE.Vector3(-0.18, 2.86, -0.18),
    new THREE.Vector3(0.0, 2.66, 0.0),
    new THREE.Vector3(0.0, 2.55, 0.0)
  ];
  lampRoot.add(createCurveTube(boomCurve, 0.036, mats.hospitalPlasticWhite, 28, 14));
  const swivelJoint = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 16), mats.chrome);
  swivelJoint.position.set(-0.18, 2.86, -0.18);
  lampRoot.add(swivelJoint);

  // Pivoting Multi-Reflector LED Dome Head (at Y = 2.55m)
  const lampHeadPivot = new THREE.Group();
  lampHeadPivot.position.set(0.0, 2.55, 0.0);
  lampRoot.add(lampHeadPivot);

  // Dome housing using ascending-Y LatheGeometry (strictly bottom-to-top for outward normals)
  const domePts = [
    new THREE.Vector2(0.001, -0.02),
    new THREE.Vector2(0.32, -0.02),
    new THREE.Vector2(0.36, 0.02),
    new THREE.Vector2(0.33, 0.09),
    new THREE.Vector2(0.20, 0.15),
    new THREE.Vector2(0.06, 0.17),
    new THREE.Vector2(0.001, 0.17)
  ];
  const domeGeo = new THREE.LatheGeometry(domePts, 36);
  const domeMesh = new THREE.Mesh(domeGeo, mats.hospitalPlasticWhite);
  domeMesh.castShadow = true;
  lampHeadPivot.add(domeMesh);

  // Outer chrome perimeter grip ring
  const gripRing = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.014, 12, 36), mats.chrome);
  gripRing.rotation.x = Math.PI / 2;
  gripRing.position.y = 0.01;
  lampHeadPivot.add(gripRing);

  // Central sterile green positioning handle
  const sterileHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.16, 16), mats.sterileGreen);
  sterileHandle.position.y = -0.10;
  lampHeadPivot.add(sterileHandle);

  // 6 Glowing Cool-White LED Lens Pods (5600K) arranged in a ring
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const lx = Math.cos(a) * 0.20;
    const lz = Math.sin(a) * 0.20;
    const podRim = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.026, 20), mats.brushedSteel);
    podRim.position.set(lx, -0.022, lz);
    lampHeadPivot.add(podRim);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.018, 20), mats.ledCoolWhite);
    lens.position.set(lx, -0.032, lz);
    lampHeadPivot.add(lens);
  }

  // Dynamic Surgical SpotLight with crisp soft shadows + Volumetric Cone + Cool Clinical Rim Light
  const surgSpot = new THREE.SpotLight(0xf6fbff, 14.0, 9.5, Math.PI / 3.5, 0.46, 1.35);
  surgSpot.position.set(0, 2.50, 0.02);
  surgSpot.castShadow = true;
  surgSpot.shadow.mapSize.set(2048, 2048);
  surgSpot.shadow.bias = -0.0004;
  surgSpot.shadow.normalBias = 0.03;
  const surgTarget = new THREE.Object3D();
  surgTarget.position.set(-0.08, 1.0, 0);
  scene.add(surgTarget);
  surgSpot.target = surgTarget;
  scene.add(surgSpot);

  // Volumetric Overhead Surgical Lamp Cone (Additive Fresnel fade-out)
  const volConeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0xf0f8ff) },
      uIntensity: { value: 0.055 }
    },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      varying vec2 vUv;
      void main() {
        float fres = pow(clamp(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 0.0, 1.0), 2.1);
        float vFade = pow(clamp(vUv.y, 0.0, 1.0), 1.5) * smoothstep(1.0, 0.85, vUv.y);
        gl_FragColor = vec4(uColor, clamp(fres * vFade * uIntensity, 0.0, 1.0));
      }
    `
  });
  const volConeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 1.42, 1.85, 32, 1, true), volConeMat);
  volConeMesh.position.y = -0.94;
  lampHeadPivot.add(volConeMesh);

  // Cool Clinical Rim Light framing patient rig silhouette
  const clinicalRimLight = new THREE.DirectionalLight(0x64e2ff, 1.35);
  clinicalRimLight.position.set(-2.1, 2.25, -1.75);
  clinicalRimLight.target = surgTarget;
  scene.add(clinicalRimLight);

  // ---------------------------------------------------------------------------
  // 6. ARTICULATED 3D PATIENT & ANATOMICAL SOCKETS
  // ---------------------------------------------------------------------------
  const patientRoot = new THREE.Group();
  patientRoot.name = 'Patient_3D';
  patientRoot.position.set(0, 0.94, 0);
  traumaBayRoot.add(patientRoot);

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: 0xdca98f, roughness: 0.52, metalness: 0.0, sheen: 0.22, sheenColor: new THREE.Color(0xffd6c2)
  });
  const gownMat = new THREE.MeshStandardMaterial({ color: 0x2d6e87, roughness: 0.78, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x261d18, roughness: 0.72 });

  // Head + Neck + Facial definition
  const headGroup = new THREE.Group();
  headGroup.position.set(-0.70, 0.13, 0);
  patientRoot.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.118, 28, 22), skinMat);
  cranium.scale.set(1.12, 0.96, 0.88);
  cranium.castShadow = true;
  headGroup.add(cranium);

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.121, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
  hairCap.position.set(-0.025, 0.01, 0);
  hairCap.rotation.z = 0.75;
  hairCap.scale.set(1.06, 0.94, 0.90);
  headGroup.add(hairCap);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.042, 12), skinMat);
  nose.position.set(0.03, 0.115, 0);
  headGroup.add(nose);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.12, 18), skinMat);
  neck.rotation.z = Math.PI / 2;
  neck.position.set(-0.54, 0.10, 0);
  patientRoot.add(neck);

  // Sculpted Torso / Chest with Hospital Gown (Chest rises on breathing & compresses on CPR)
  const chestMesh = createBeveledBox(0.68, 0.21, 0.42, 0.07, 0.025, gownMat);
  chestMesh.name = 'Patient_ChestThorax';
  chestMesh.position.set(-0.14, 0.12, 0);
  patientRoot.add(chestMesh);

  // Exposed upper chest skin V-neck for ECG electrodes & defib paddles
  const upperChestSkin = createBeveledBox(0.24, 0.03, 0.26, 0.04, 0.008, skinMat);
  upperChestSkin.position.set(-0.34, 0.22, 0);
  patientRoot.add(upperChestSkin);

  // Pelvis / Shorts
  const pelvis = createBeveledBox(0.24, 0.18, 0.38, 0.06, 0.02, gownMat);
  pelvis.position.set(0.26, 0.10, 0);
  patientRoot.add(pelvis);

  // Left Arm (Resting on Arm-Board for IV Catheter!)
  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.46, 10, 18), skinMat);
  leftArm.name = 'Patient_LeftArm_IV';
  leftArm.position.set(-0.14, 0.05, -0.44);
  leftArm.rotation.z = Math.PI / 2;
  leftArm.rotation.y = 0.16;
  leftArm.castShadow = true;
  patientRoot.add(leftArm);

  // Right Arm (With NIBP Blood Pressure Cuff + Finger SpO2 Clip!)
  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.46, 10, 18), skinMat);
  rightArm.name = 'Patient_RightArm';
  rightArm.position.set(-0.12, 0.08, 0.29);
  rightArm.rotation.z = Math.PI / 2;
  rightArm.castShadow = true;
  patientRoot.add(rightArm);

  // Right Hand & Index Finger for SpO2 Clip
  const rightHand = createBeveledBox(0.11, 0.032, 0.075, 0.012, 0.006, skinMat);
  rightHand.position.set(0.18, 0.065, 0.29);
  patientRoot.add(rightHand);

  // Legs
  const legGeo = new THREE.CapsuleGeometry(0.068, 0.62, 10, 18);
  [-0.12, 0.12].forEach((z, i) => {
    const leg = new THREE.Mesh(legGeo, skinMat);
    leg.name = i === 0 ? 'Patient_LeftLeg' : 'Patient_RightLeg_Wound';
    leg.position.set(0.64, 0.08, z);
    leg.rotation.z = Math.PI / 2;
    leg.castShadow = true;
    patientRoot.add(leg);
  });

  // Exact Anatomical Sockets (World Coordinates)
  const sockets = {
    LeftArm_IV: new THREE.Vector3(-0.04, 1.03, -0.46),
    Finger_SpO2: new THREE.Vector3(0.24, 1.01, 0.27),
    Defib_RightSternum: new THREE.Vector3(-0.30, 1.185, -0.10),
    Defib_LeftApex: new THREE.Vector3(-0.04, 1.185, 0.13),
    Airway_Mouth: new THREE.Vector3(-0.67, 1.19, 0.0),
    RightThigh_Bleed: new THREE.Vector3(0.46, 1.02, 0.12),
    SecondICS_Needle: new THREE.Vector3(-0.26, 1.18, 0.12),
    Abdomen_Spleen: new THREE.Vector3(0.10, 1.16, -0.09)
  };

  // Arterial Blood Spray Particles
  const pCount = 72;
  const pPos = new Float32Array(pCount * 3);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const bloodParticles = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({ color: 0xd90b18, size: 0.030, transparent: true, opacity: 0.92 })
  );
  bloodParticles.position.set(0.55, 0.15, 0.12);
  patientRoot.add(bloodParticles);

  // ---------------------------------------------------------------------------
  // 7. IV POLE, DYNAMIC FLUID BAGS & LIVE PATIENT TUBING (IVStand_System)
  // ---------------------------------------------------------------------------
  const ivStand = new THREE.Group();
  ivStand.name = 'IVStand_System';
  ivStand.position.set(-0.65, 0, -0.78);
  traumaBayRoot.add(ivStand);

  // 5-Star Wheeled Base (grounded at y = 0.00)
  const ivHub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.06, 16), mats.brushedSteel);
  ivHub.position.y = 0.085;
  ivStand.add(ivHub);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.028, 0.032), mats.brushedSteel);
    leg.position.set(Math.cos(a) * 0.14, 0.075, Math.sin(a) * 0.14);
    leg.rotation.y = -a;
    ivStand.add(leg);
    addCasterWheel(ivStand, Math.cos(a) * 0.26, Math.sin(a) * 0.26, 0.028);
  }

  // Telescoping Chrome Pole + Collar + Dual Top Hooks
  const poleLower = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 1.15, 16), mats.brushedSteel);
  poleLower.position.y = 0.68;
  ivStand.add(poleLower);
  const poleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.06, 16), mats.hospitalPlasticDark);
  poleCollar.position.y = 1.26;
  ivStand.add(poleCollar);
  const poleUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.88, 16), mats.chrome);
  poleUpper.position.y = 1.72;
  ivStand.add(poleUpper);

  // Dual curved hooks at top (Y = 2.14m)
  [-1, 1].forEach(dir => {
    const hookPts = [
      new THREE.Vector3(0, 2.14, 0),
      new THREE.Vector3(dir * 0.08, 2.18, 0),
      new THREE.Vector3(dir * 0.15, 2.14, 0),
      new THREE.Vector3(dir * 0.13, 2.09, 0)
    ];
    ivStand.add(createCurveTube(hookPts, 0.006, mats.chrome, 16, 8));
  });

  // Helper to build a translucent IV Bag with live draining inner liquid mesh + drip chamber + droplets
  function createIVBag(xOff, labelTex, liquidMat, name) {
    const bagGroup = new THREE.Group();
    bagGroup.name = name;
    bagGroup.position.set(xOff, 1.94, 0);
    ivStand.add(bagGroup);

    // Outer translucent pouch
    const pouch = createBeveledBox(0.13, 0.24, 0.048, 0.025, 0.01, mats.translucentGlass);
    bagGroup.add(pouch);

    // Inner liquid fill mesh (scales Y from bottom to visually drain!)
    const fillPivot = new THREE.Group();
    fillPivot.position.y = -0.105;
    bagGroup.add(fillPivot);
    const fillMesh = createBeveledBox(0.112, 0.20, 0.036, 0.018, 0.006, liquidMat);
    fillMesh.position.y = 0.10;
    fillPivot.add(fillMesh);

    // Front Medical Label
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(0.105, 0.115),
      new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.45 })
    );
    label.position.set(0, 0.01, 0.027);
    bagGroup.add(label);

    // Drip Chamber below bag
    const chamber = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 14), mats.translucentGlass);
    chamber.position.y = -0.17;
    bagGroup.add(chamber);

    // Animated falling droplet inside drip chamber
    const droplet = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 10, 10), liquidMat);
    droplet.position.y = -0.145;
    bagGroup.add(droplet);

    return { bagGroup, fillPivot, droplet };
  }

  const salineBag = createIVBag(-0.14, salineLabelTex, mats.salineLiquid, 'IVBag_NormalSaline');
  const bloodBag = createIVBag(0.14, bloodLabelTex, mats.bloodLiquid, 'IVBag_ONegBlood');

  // Continuous Flexible IV Tubing (Catmull-Rom Tube Mesh from Drip Chamber -> Socket_LeftArm_IV)
  const ivTubeWorldPts = [
    new THREE.Vector3(-0.79, 1.72, -0.78),
    new THREE.Vector3(-0.74, 1.44, -0.76),
    new THREE.Vector3(-0.56, 1.18, -0.70),
    new THREE.Vector3(-0.34, 1.05, -0.60),
    new THREE.Vector3(-0.16, 1.04, -0.52),
    sockets.LeftArm_IV.clone()
  ];
  const ivMainTube = createCurveTube(ivTubeWorldPts, 0.0055, mats.ivTube, 36, 8);
  ivMainTube.name = 'IV_FlexibleTubing_Main';
  traumaBayRoot.add(ivMainTube);

  // Secondary Y-line from Blood Bag joining the IV Tubing
  const bloodYTube = createCurveTube([
    new THREE.Vector3(-0.51, 1.72, -0.78),
    new THREE.Vector3(-0.55, 1.48, -0.76),
    new THREE.Vector3(-0.72, 1.40, -0.75)
  ], 0.005, mats.bloodLiquid, 20, 8);
  traumaBayRoot.add(bloodYTube);

  // Translucent Medical Tape Dressing & Colored 20G IV Catheter Hub on Patient's Left Forearm
  const ivHubCatheter = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.007, 0.036, 12), mats.medicalOrange);
  ivHubCatheter.rotation.z = Math.PI / 2;
  ivHubCatheter.position.copy(sockets.LeftArm_IV);
  traumaBayRoot.add(ivHubCatheter);

  const ivTapeDressing = new THREE.Mesh(
    new THREE.BoxGeometry(0.065, 0.006, 0.048),
    new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.45, roughness: 0.2 })
  );
  ivTapeDressing.position.copy(sockets.LeftArm_IV).add(new THREE.Vector3(0.01, 0.007, 0));
  traumaBayRoot.add(ivTapeDressing);

  // ---------------------------------------------------------------------------
  // 8. WALL-MOUNTED ICU VITAL MONITOR & LIVE PATIENT MONITORING CABLES
  // ---------------------------------------------------------------------------
  const monitorGroup = new THREE.Group();
  monitorGroup.name = 'WallMounted_ICUVitalMonitor';
  monitorGroup.position.set(1.28, 1.65, -1.25);
  monitorGroup.rotation.y = -0.38;
  traumaBayRoot.add(monitorGroup);

  // Articulated Wall Swing-Arm connecting Monitor to Back Wall (Z = -2.0m)
  const wallBracket = createBeveledBox(0.16, 0.34, 0.05, 0.015, 0.006, mats.brushedSteel);
  wallBracket.position.set(1.55, 1.65, -1.96);
  traumaBayRoot.add(wallBracket);
  const swingArm = createCurveTube([
    new THREE.Vector3(1.55, 1.65, -1.94),
    new THREE.Vector3(1.52, 1.65, -1.62),
    new THREE.Vector3(1.30, 1.65, -1.32)
  ], 0.028, mats.brushedSteel, 18, 12);
  traumaBayRoot.add(swingArm);

  // Beveled dark medical-grade plastic housing
  const monChassis = createBeveledBox(1.58, 0.94, 0.13, 0.04, 0.016, mats.hospitalPlasticDark);
  monitorGroup.add(monChassis);

  // Top 360° Alarm Light Bar
  const alarmBar = createBeveledBox(0.46, 0.055, 0.08, 0.02, 0.008, mats.monitorAlarmBar);
  alarmBar.position.set(0, 0.50, 0.01);
  monitorGroup.add(alarmBar);

  // Side Tactile Rotary Dial + Physical Silence/NIBP Buttons
  const rotaryDial = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.036, 20), mats.brushedSteel);
  rotaryDial.rotation.x = Math.PI / 2;
  rotaryDial.position.set(0.71, -0.26, 0.075);
  monitorGroup.add(rotaryDial);

  [mats.medicalYellow, mats.medicalBlue, mats.sterileGreen, mats.redAnodized].forEach((bMat, idx) => {
    const btn = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.038, 0.02), bMat);
    btn.position.set(0.71, 0.24 - idx * 0.10, 0.07);
    monitorGroup.add(btn);
  });

  // Recessed Glowing Glass Screen displaying live 60 FPS P-Q-R-S-T ECG + Cyan Pleth
  const monitorTexture = new THREE.CanvasTexture(monitorCanvas);
  monitorTexture.colorSpace = THREE.SRGBColorSpace;
  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.32, 0.80),
    new THREE.MeshBasicMaterial({ map: monitorTexture })
  );
  screenMesh.position.set(-0.07, 0, 0.071);
  monitorGroup.add(screenMesh);

  // PHYSICAL CONNECTED PATIENT SENSORS & CURVED CABLES FROM MONITOR TO PATIENT
  const monitorCableOrigin = new THREE.Vector3(1.18, 1.20, -1.20);

  // 1) 3-Lead ECG Electrodes: White (Right Clavicle), Black (Left Clavicle), Red (Lower Left Rib)
  const ecgLeads = [
    { name: 'ECG_White_RA', padPos: new THREE.Vector3(-0.34, 1.175, 0.11), wireMat: mats.hospitalPlasticWhite },
    { name: 'ECG_Black_LA', padPos: new THREE.Vector3(-0.34, 1.175, -0.11), wireMat: mats.rubberBlack },
    { name: 'ECG_Red_LL', padPos: new THREE.Vector3(-0.02, 1.175, -0.13), wireMat: mats.redAnodized }
  ];
  ecgLeads.forEach((lead, i) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.008, 16), mats.hospitalPlasticWhite);
    pad.position.copy(lead.padPos);
    traumaBayRoot.add(pad);
    const snap = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 12), lead.wireMat);
    snap.position.copy(lead.padPos).add(new THREE.Vector3(0, 0.006, 0));
    traumaBayRoot.add(snap);

    const cable = createCurveTube([
      lead.padPos.clone().add(new THREE.Vector3(0, 0.01, 0)),
      new THREE.Vector3(0.10 + i * 0.05, 1.10, -0.35 - i * 0.04),
      new THREE.Vector3(0.58, 0.92, -0.78),
      new THREE.Vector3(0.95, 1.02, -1.06),
      monitorCableOrigin.clone()
    ], 0.0042, lead.wireMat, 28, 8);
    traumaBayRoot.add(cable);
  });

  // 2) Finger SpO2 Pulse Oximeter Clip on Patient's Right Index Finger + Glowing Red Optical LED
  const spo2Clip = createBeveledBox(0.052, 0.032, 0.030, 0.008, 0.004, mats.hospitalPlasticDark);
  spo2Clip.position.copy(sockets.Finger_SpO2);
  traumaBayRoot.add(spo2Clip);
  const spo2RedLED = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 10), mats.ledRed);
  spo2RedLED.position.copy(sockets.Finger_SpO2).add(new THREE.Vector3(0.012, 0.008, 0));
  traumaBayRoot.add(spo2RedLED);
  const spo2Cable = createCurveTube([
    sockets.Finger_SpO2.clone(),
    new THREE.Vector3(0.45, 0.94, 0.25),
    new THREE.Vector3(0.88, 0.86, -0.35),
    new THREE.Vector3(1.12, 1.04, -0.95),
    monitorCableOrigin.clone().add(new THREE.Vector3(0.08, 0, 0))
  ], 0.0045, mats.rubberBlack, 28, 8);
  traumaBayRoot.add(spo2Cable);

  // 3) NIBP Blood Pressure Cuff (Dark-blue Velcro cuff around Right Upper Arm + Ribbed Black Air Hose)
  const nibpCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.058, 0.14, 20), mats.medicalBlue);
  nibpCuff.rotation.z = Math.PI / 2;
  nibpCuff.position.set(-0.22, 1.02, 0.29);
  traumaBayRoot.add(nibpCuff);
  const nibpHose = createCurveTube([
    new THREE.Vector3(-0.22, 1.01, 0.35),
    new THREE.Vector3(0.15, 0.92, 0.38),
    new THREE.Vector3(0.75, 0.82, -0.20),
    new THREE.Vector3(1.15, 1.02, -0.95),
    monitorCableOrigin.clone().add(new THREE.Vector3(0.14, 0, 0))
  ], 0.008, mats.rubberBlack, 28, 8);
  traumaBayRoot.add(nibpHose);

  // ---------------------------------------------------------------------------
  // 9. INTERACTIVE CRASH CART & 8 DETAILED 3D MEDICAL TOOLS (CrashCart_Pro)
  // ---------------------------------------------------------------------------
  const cartRoot = new THREE.Group();
  cartRoot.name = 'CrashCart_Pro';
  cartRoot.position.set(-1.42, 0, -0.55);
  traumaBayRoot.add(cartRoot);

  // 4 Lockable Caster Wheels (grounded at y = 0.00)
  [[-0.26, -0.19], [0.26, -0.19], [-0.26, 0.19], [0.26, 0.19]].forEach(([x, z]) => addCasterWheel(cartRoot, x, z, 0.042));

  // Red Anodized Aluminum / Powder-Coated Cart Chassis
  const cartBody = createBeveledBox(0.68, 0.80, 0.50, 0.025, 0.01, mats.redAnodized);
  cartBody.position.set(0, 0.48, 0);
  cartRoot.add(cartBody);

  // Side Push Handle
  cartRoot.add(createCurveTube([
    new THREE.Vector3(-0.35, 0.82, -0.18),
    new THREE.Vector3(-0.42, 0.84, -0.18),
    new THREE.Vector3(-0.42, 0.84, 0.18),
    new THREE.Vector3(-0.35, 0.82, 0.18)
  ], 0.012, mats.chrome, 16, 8));

  // 5 Labeled Pull-Out Drawers (Airway, IV/Drugs, Trauma, Cardiac, Diagnostics) with Chrome Handles
  const drawerLabels = ['AIRWAY', 'IV / DRUGS', 'TRAUMA', 'CARDIAC', 'DIAGNOSTICS'];
  drawerLabels.forEach((lbl, idx) => {
    const dy = 0.77 - idx * 0.142;
    const face = createBeveledBox(0.60, 0.122, 0.025, 0.01, 0.004, mats.redAnodized);
    face.position.set(0, dy, 0.255);
    cartRoot.add(face);
    // Chrome handle
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.016, 0.024), mats.chrome);
    handle.position.set(0, dy + 0.024, 0.276);
    cartRoot.add(handle);
    // Drawer label strip
    const lTex = makeCanvasTex(256, 48, (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 26px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, w / 2, 33);
    });
    const labelPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.036), new THREE.MeshStandardMaterial({ map: lTex, roughness: 0.4 }));
    labelPlane.position.set(0, dy - 0.025, 0.270);
    cartRoot.add(labelPlane);
  });

  // Raised Stainless-Steel Top Tray (Y = 0.895m)
  const topTray = createBeveledBox(0.72, 0.035, 0.54, 0.02, 0.008, mats.brushedSteel);
  topTray.position.set(0, 0.895, 0);
  cartRoot.add(topTray);

  // --- TOOL 1: BIPHASIC DEFIBRILLATOR UNIT (Mounted on Cart Top) + 2 Ergonomic Paddles + Coiled Cords ---
  const defibUnit = new THREE.Group();
  defibUnit.name = 'BiphasicDefibrillator_Unit';
  defibUnit.position.set(-0.14, 1.03, -0.06);
  cartRoot.add(defibUnit);

  defibUnit.add(createBeveledBox(0.32, 0.24, 0.24, 0.025, 0.01, mats.hospitalPlasticDark));
  // Mini onboard dynamic canvas screen (Joules + Charge status)
  const defibScreenCanvas = document.createElement('canvas');
  defibScreenCanvas.width = 256;
  defibScreenCanvas.height = 128;
  const defibScreenCtx = defibScreenCanvas.getContext('2d');
  const defibScreenTex = new THREE.CanvasTexture(defibScreenCanvas);
  defibScreenTex.colorSpace = THREE.SRGBColorSpace;

  const defibScreenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.11),
    new THREE.MeshBasicMaterial({ map: defibScreenTex })
  );
  defibScreenMesh.position.set(0, 0.04, 0.123);
  defibUnit.add(defibScreenMesh);

  // Glowing CHARGE (amber) and SHOCK (red) buttons on unit
  const defibChargeBtn = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.034, 0.018), mats.medicalYellow);
  defibChargeBtn.position.set(-0.06, -0.06, 0.124);
  defibUnit.add(defibChargeBtn);
  const defibShockBtn = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.034, 0.018), mats.ledRed);
  defibShockBtn.position.set(0.06, -0.06, 0.124);
  defibUnit.add(defibShockBtn);

  function updateDefibUnitScreen(joules, chargeProg, isCharged) {
    const ctx = defibScreenCtx;
    ctx.fillStyle = '#04101a';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = isCharged ? '#ff3b47' : '#fbbf24';
    ctx.font = 'bold 46px Consolas, monospace';
    ctx.fillText(`${joules} J`, 16, 56);
    ctx.fillStyle = '#22e6ff';
    ctx.font = 'bold 18px Segoe UI, sans-serif';
    ctx.fillText(isCharged ? 'READY — CLEAR!' : chargeProg > 0 ? `CHARGING ${Math.round(chargeProg * 100)}%` : 'BIPHASIC STANDBY', 16, 86);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, 98, 224, 16);
    ctx.fillStyle = isCharged ? '#ff3b47' : '#f59e0b';
    ctx.fillRect(16, 98, Math.round(224 * chargeProg), 16);
    defibScreenTex.needsUpdate = true;
  }
  updateDefibUnitScreen(200, 0, false);

  // 2 Contoured Ergonomic 3D Paddles (Insulated Red/Yellow Handles + Polished Metallic Electrode Plates)
  function createDefibPaddle(handleMat, name) {
    const g = new THREE.Group();
    g.name = name;
    const plate = createBeveledBox(0.11, 0.022, 0.14, 0.02, 0.005, mats.chrome);
    plate.position.y = 0.011;
    g.add(plate);
    const housing = createBeveledBox(0.10, 0.042, 0.12, 0.02, 0.008, handleMat);
    housing.position.y = 0.042;
    g.add(housing);
    const gripPts = [
      new THREE.Vector3(0, 0.055, -0.045),
      new THREE.Vector3(0, 0.105, -0.03),
      new THREE.Vector3(0, 0.105, 0.03),
      new THREE.Vector3(0, 0.055, 0.045)
    ];
    g.add(createCurveTube(gripPts, 0.014, handleMat, 18, 10));
    return g;
  }

  const leftPaddle = createDefibPaddle(mats.redAnodized, 'DefibPaddle_Sternum');
  const rightPaddle = createDefibPaddle(mats.medicalYellow, 'DefibPaddle_Apex');
  const leftPaddleDock = new THREE.Vector3(-1.66, 1.15, -0.61);
  const rightPaddleDock = new THREE.Vector3(-1.46, 1.15, -0.61);
  leftPaddle.position.copy(leftPaddleDock);
  rightPaddle.position.copy(rightPaddleDock);
  traumaBayRoot.add(leftPaddle, rightPaddle);

  // Coiled Black Power Cords (Dynamic Line/Tube updated smoothly as paddles move)
  function createCoiledCordLine() {
    const pts = [];
    for (let i = 0; i <= 48; i++) pts.push(new THREE.Vector3());
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x11151b, linewidth: 2 }));
    traumaBayRoot.add(line);
    return line;
  }
  const leftCord = createCoiledCordLine();
  const rightCord = createCoiledCordLine();

  function updateCoiledCord(line, startPt, endPt) {
    const pos = line.geometry.attributes.position.array;
    const count = 48;
    const dir = endPt.clone().sub(startPt);
    const perp1 = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
    if (perp1.lengthSq() < 0.001) perp1.set(1, 0, 0);
    const perp2 = dir.clone().cross(perp1).normalize();
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const p = startPt.clone().lerp(endPt, t);
      const sag = Math.sin(t * Math.PI) * -0.12;
      const coilR = Math.sin(t * Math.PI) * 0.014;
      const ang = t * Math.PI * 16;
      p.y += sag;
      p.addScaledVector(perp1, Math.cos(ang) * coilR);
      p.addScaledVector(perp2, Math.sin(ang) * coilR);
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
    }
    line.geometry.attributes.position.needsUpdate = true;
  }

  // Electric Arc Line between Paddles during Shock
  const arcGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const arcLine = new THREE.Line(arcGeo, new THREE.LineBasicMaterial({ color: 0x66f0ff }));
  arcLine.visible = false;
  scene.add(arcLine);

  // --- TOOL 2: BAG-VALVE MASK (AMBU-BAG) ---
  const ambuGroup = new THREE.Group();
  ambuGroup.name = 'Tool_AmbuBag';
  // Ribbed translucent teal silicone squeeze bag (ascending-Y LatheGeometry)
  const ambuPts = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const y = -0.095 + t * 0.19;
    const baseR = Math.sin(t * Math.PI) * 0.068;
    const rib = (i > 1 && i < 13) ? Math.sin(t * Math.PI * 12) * 0.006 : 0;
    ambuPts.push(new THREE.Vector2(Math.max(0.012, baseR + rib), y));
  }
  const ambuSqueezeBag = new THREE.Mesh(new THREE.LatheGeometry(ambuPts, 28), mats.translucentSiliconeTeal);
  ambuSqueezeBag.rotation.z = Math.PI / 2;
  ambuSqueezeBag.position.set(-0.04, 0.08, 0);
  ambuGroup.add(ambuSqueezeBag);
  // Clear molded triangular face mask with inflatable rubber cushion
  const maskCone = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.065, 18, 1, true), mats.translucentGlass);
  maskCone.position.set(0.075, 0.032, 0);
  ambuGroup.add(maskCone);
  const maskCushion = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.012, 12, 24), mats.translucentSiliconeTeal);
  maskCushion.rotation.x = Math.PI / 2;
  maskCushion.position.set(0.075, 0.004, 0);
  ambuGroup.add(maskCushion);
  // Oxygen reservoir tail bag
  const o2Tail = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 12), mats.translucentGlass);
  o2Tail.scale.set(1.5, 0.7, 0.7);
  o2Tail.position.set(-0.18, 0.08, 0);
  ambuGroup.add(o2Tail);

  const ambuDock = new THREE.Vector3(-1.20, 0.94, -0.44);
  ambuGroup.position.copy(ambuDock);
  traumaBayRoot.add(ambuGroup);

  // --- TOOL 3: ENDOTRACHEAL TUBE + LARYNGOSCOPE ---
  const etGroup = new THREE.Group();
  etGroup.name = 'Tool_EndotrachealTube';
  // Curved transparent PVC tube
  etGroup.add(createCurveTube([
    new THREE.Vector3(0, 0.14, 0),
    new THREE.Vector3(0.02, 0.07, 0),
    new THREE.Vector3(0.06, 0.01, 0),
    new THREE.Vector3(0.09, -0.02, 0)
  ], 0.009, mats.translucentGlass, 20, 10));
  // 15mm green connector
  const etConn = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.011, 0.028, 14), mats.sterileGreen);
  etConn.position.set(0, 0.15, 0);
  etGroup.add(etConn);
  // Blue pilot balloon cuff
  const pilotBalloon = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 12), mats.medicalBlue);
  pilotBalloon.scale.set(1.4, 0.8, 0.8);
  pilotBalloon.position.set(-0.04, 0.11, 0.02);
  etGroup.add(pilotBalloon);
  // Chrome Macintosh laryngoscope handle & curved blade + tiny white tip LED
  const laryHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.11, 14), mats.chrome);
  laryHandle.position.set(-0.06, 0.05, -0.03);
  etGroup.add(laryHandle);
  const laryBlade = createCurveTube([
    new THREE.Vector3(-0.06, 0.0, -0.03),
    new THREE.Vector3(-0.01, -0.01, -0.03),
    new THREE.Vector3(0.04, 0.01, -0.03)
  ], 0.006, mats.chrome, 12, 8);
  etGroup.add(laryBlade);
  const laryLED = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 8), mats.ledCoolWhite);
  laryLED.position.set(0.04, 0.01, -0.03);
  etGroup.add(laryLED);

  const etDock = new THREE.Vector3(-1.18, 0.94, -0.68);
  etGroup.position.copy(etDock);
  traumaBayRoot.add(etGroup);

  // --- TOOL 4: COMBAT ARTERIAL TOURNIQUET (Nylon Strap + Red Tip + Metallic Windlass Rod) ---
  const tournGroup = new THREE.Group();
  tournGroup.name = 'Tool_CombatTourniquet';
  const tournStrap = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.018, 12, 28), mats.rubberBlack);
  tournStrap.rotation.y = Math.PI / 2;
  tournGroup.add(tournStrap);
  const tournRedTip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.016, 0.055), mats.redAnodized);
  tournRedTip.position.set(0, 0.092, 0.02);
  tournGroup.add(tournRedTip);
  const tournWindlass = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.11, 12), mats.chrome);
  tournWindlass.rotation.x = Math.PI / 2;
  tournWindlass.position.set(0, 0.105, 0);
  tournGroup.add(tournWindlass);

  const tournDock = new THREE.Vector3(-1.32, 0.96, -0.35);
  tournGroup.position.copy(tournDock);
  traumaBayRoot.add(tournGroup);

  // --- TOOL 5: 14G TENSION PNEUMOTHORAX DECOMPRESSION NEEDLE ---
  const needleGroup = new THREE.Group();
  needleGroup.name = 'Tool_14G_DecompressionNeedle';
  const needleShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.003, 0.11, 10), mats.chrome);
  needleShaft.position.y = 0.055;
  needleGroup.add(needleShaft);
  const needleHub = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.010, 0.036, 14), mats.medicalOrange);
  needleHub.position.y = 0.125;
  needleGroup.add(needleHub);

  const needleDock = new THREE.Vector3(-1.22, 0.93, -0.56);
  needleGroup.position.copy(needleDock);
  needleGroup.rotation.z = Math.PI / 2;
  traumaBayRoot.add(needleGroup);

  // --- TOOL 6: HANDHELD WIRELESS X-RAY / ULTRASOUND SCANNER TABLET ---
  const scannerGroup = new THREE.Group();
  scannerGroup.name = 'Tool_WirelessXRayScanner';
  scannerGroup.add(createBeveledBox(0.32, 0.024, 0.22, 0.025, 0.006, mats.hospitalPlasticDark));
  // Rubberized corner bumpers
  [[-0.15, -0.10], [0.15, -0.10], [-0.15, 0.10], [0.15, 0.10]].forEach(([bx, bz]) => {
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.04), mats.rubberBlack);
    bumper.position.set(bx, 0, bz);
    scannerGroup.add(bumper);
  });
  // Top handle grip + glowing cyan status LED + X-Ray glass viewport
  scannerGroup.add(createCurveTube([
    new THREE.Vector3(-0.08, 0.01, -0.11),
    new THREE.Vector3(-0.08, 0.04, -0.14),
    new THREE.Vector3(0.08, 0.04, -0.14),
    new THREE.Vector3(0.08, 0.01, -0.11)
  ], 0.009, mats.brushedSteel, 14, 8));
  const scanLED = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 10), mats.ledCyan);
  scanLED.position.set(0.12, 0.015, -0.08);
  scannerGroup.add(scanLED);
  const scanGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.25, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.45 })
  );
  scanGlass.rotation.x = -Math.PI / 2;
  scanGlass.position.y = 0.014;
  scannerGroup.add(scanGlass);

  const scannerDock = new THREE.Vector3(-1.46, 0.94, -0.38);
  scannerGroup.position.copy(scannerDock);
  traumaBayRoot.add(scannerGroup);

  // --- TOOL 7: COLOR-CODED MEDICATION SYRINGES (On Tray: Yellow=Epi, Purple=Atropine, Blue=Amiodarone, Green=Naloxone) ---
  const syringeSpecs = [
    { drug: 'Epinephrine', mat: mats.medicalYellow, z: -0.72 },
    { drug: 'Atropine', mat: mats.medicalPurple, z: -0.66 },
    { drug: 'Amiodarone', mat: mats.medicalBlue, z: -0.60 },
    { drug: 'Naloxone', mat: mats.sterileGreen, z: -0.54 }
  ];
  const syringes = {};
  syringeSpecs.forEach(s => {
    const sg = new THREE.Group();
    sg.name = `Syringe_${s.drug}`;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.085, 12), mats.translucentGlass);
    barrel.rotation.z = Math.PI / 2;
    sg.add(barrel);
    const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.075, 10), s.mat);
    plunger.rotation.z = Math.PI / 2;
    plunger.position.x = -0.045;
    sg.add(plunger);
    const thumbCap = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.008, 12), s.mat);
    thumbCap.rotation.z = Math.PI / 2;
    thumbCap.position.x = -0.082;
    sg.add(thumbCap);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.003, 0.025, 8), mats.chrome);
    tip.rotation.z = Math.PI / 2;
    tip.position.x = 0.055;
    sg.add(tip);

    const dockPos = new THREE.Vector3(-1.12, 0.93, s.z);
    sg.position.copy(dockPos);
    traumaBayRoot.add(sg);
    syringes[s.drug] = { group: sg, plunger, dockPos, animTimer: 0 };
  });

  // --- TOOL 8: STAINLESS-STEEL HEMOSTAT / SURGICAL CLAMP ---
  const clampGroup = new THREE.Group();
  clampGroup.name = 'Tool_SurgicalHemostatClamp';
  [-1, 1].forEach(side => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.14, 0.008), mats.chrome);
    arm.position.set(side * 0.012, 0.06, 0);
    arm.rotation.z = side * 0.12;
    clampGroup.add(arm);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 10, 18), mats.chrome);
    ring.position.set(side * 0.026, 0.135, 0);
    clampGroup.add(ring);
  });
  const clampDock = new THREE.Vector3(-1.12, 0.93, -0.44);
  clampGroup.position.copy(clampDock);
  clampGroup.rotation.x = Math.PI / 2;
  traumaBayRoot.add(clampGroup);

  // ---------------------------------------------------------------------------
  // 10. LIVE ANIMATION & STATE UPDATE API (Zero Per-Frame Allocations)
  // ---------------------------------------------------------------------------
  let salineLevel = 1.0;
  let bloodLevel = 1.0;
  let ambuSqueezeAnim = 0;
  let activeSyringe = null;
  const tmpVec = new THREE.Vector3();
  const desiredLampTarget = new THREE.Vector3(-0.08, 1.0, 0);

  function triggerSyringePush(drugType) {
    const s = syringes[drugType] || syringes.Epinephrine;
    if (s) {
      s.animTimer = 1.4;
      activeSyringe = s;
    }
  }

  function triggerAmbuSqueeze() {
    ambuSqueezeAnim = 1.0;
  }

  function resetPropStates() {
    salineLevel = 1.0;
    bloodLevel = 1.0;
    ambuSqueezeAnim = 0;
    Object.values(syringes).forEach(s => { s.animTimer = 0; });
  }

  function update(dt, timeSec, state) {
    const {
      sim, activeTool, paddlesPlaced, energyJoules, chargeProg, isCharged,
      patientJoltAnim, tourniquetVal, scannerNormX, scannerNormY
    } = state;

    const smooth = 1 - Math.exp(-9.0 * dt);

    // 1. Patient Skin Cyanosis & Breathing / CPR Compression
    const c = sim.cyanosis;
    skinMat.color.setRGB(0.86 - c * 0.38, 0.67 - c * 0.13, 0.56 + c * 0.18);
    const breathRise = (!sim.isArrest && sim.rr > 0.5) ? (Math.sin(sim.breathPhase) * 0.5 + 0.5) * (1 - sim.pneumo * 0.5) : 0;
    const exp = Math.max(breathRise, sim.manualChestVis);
    chestMesh.scale.y = 1 + exp * 0.11 - sim.cprDepthVis * 0.24;

    // 2. Patient Defib Jolt & Electric Arc
    if (patientJoltAnim > 0) {
      patientRoot.position.y = 0.94 + Math.sin(patientJoltAnim * Math.PI) * 0.085;
      arcLine.visible = patientJoltAnim > 0.35;
      if (arcLine.visible) {
        const pts = [];
        for (let i = 0; i <= 6; i++) {
          const p = leftPaddle.position.clone().lerp(rightPaddle.position, i / 6);
          if (i > 0 && i < 6) {
            p.x += (Math.random() - 0.5) * 0.06;
            p.y += (Math.random() - 0.5) * 0.06;
          }
          pts.push(p);
        }
        arcLine.geometry.setFromPoints(pts);
      }
    } else {
      patientRoot.position.y = 0.94;
      arcLine.visible = false;
    }

    // 3. Emergency Code Blue Overhead Strip & Monitor 360° Alarm Light Bar
    if (sim.isCritical || sim.isArrest) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * (sim.isArrest ? 11.0 : 5.5));
      mats.codeBlueEmissive.emissive.setRGB(1.0, 0.06, 0.08);
      mats.codeBlueEmissive.emissiveIntensity = 0.9 + pulse * 1.8;
      codeBlueLight.color.setHex(0xff1e2d);
      codeBlueLight.intensity = 1.5 + pulse * 3.8;

      mats.monitorAlarmBar.color.setHex(0xff2233);
      mats.monitorAlarmBar.emissive.setHex(0xff1a28);
      mats.monitorAlarmBar.emissiveIntensity = 0.8 + pulse * 2.2;
    } else {
      mats.codeBlueEmissive.emissive.setRGB(0.45, 0.22, 0.04);
      mats.codeBlueEmissive.emissiveIntensity = 0.45;
      codeBlueLight.color.setHex(0xff9933);
      codeBlueLight.intensity = 0.55;

      mats.monitorAlarmBar.color.setHex(0x22c55e);
      mats.monitorAlarmBar.emissive.setHex(0x22c55e);
      mats.monitorAlarmBar.emissiveIntensity = 1.1;
    }

    // 4. Headwall O2 Flowmeter Floating Ball
    const o2Active = sim.isO2On || sim.isIntubated;
    const targetBallY = o2Active ? 0.14 + Math.sin(timeSec * 8) * 0.008 : 0.03;
    o2FloatBall.position.y += (targetBallY - o2FloatBall.position.y) * smooth;

    // 5. Overhead Surgical Lamp Dynamic Aiming toward Clinical Focus Area
    if (activeTool === 'AmbuBag' || activeTool === 'Intubate') {
      desiredLampTarget.set(-0.68, 1.05, 0);
    } else if (activeTool === 'Tourniquet') {
      desiredLampTarget.set(0.50, 1.0, 0.12);
    } else {
      desiredLampTarget.set(-0.12, 1.05, 0);
    }
    surgTarget.position.lerp(desiredLampTarget, 1 - Math.exp(-4.0 * dt));
    lampHeadPivot.rotation.z = THREE.MathUtils.lerp(lampHeadPivot.rotation.z, -surgTarget.position.x * 0.32, 1 - Math.exp(-4.0 * dt));

    // 6. IV Bags Dynamic Fluid Level Drain & Animated Drip Droplets
    const infusingSaline = sim.activeDrugs.some(d => d.type === 'IVSaline');
    const infusingBlood = sim.activeDrugs.some(d => d.type === 'BloodTransfusion');

    if (infusingSaline) {
      salineLevel = Math.max(0.18, salineLevel - dt * 0.025);
      salineBag.droplet.visible = true;
      salineBag.droplet.position.y = -0.135 - ((timeSec * 2.8) % 1) * 0.075;
    } else {
      salineBag.droplet.visible = true;
      salineBag.droplet.position.y = -0.135 - ((timeSec * 0.45) % 1) * 0.075;
    }
    salineBag.fillPivot.scale.y = salineLevel;

    if (infusingBlood) {
      bloodLevel = Math.max(0.18, bloodLevel - dt * 0.028);
      bloodBag.droplet.visible = true;
      bloodBag.droplet.position.y = -0.135 - ((timeSec * 2.6) % 1) * 0.075;
    } else {
      bloodBag.droplet.visible = false;
    }
    bloodBag.fillPivot.scale.y = bloodLevel;

    // 7. Defibrillator Unit Screen + Paddles Smooth Lerp/Slerp + Coiled Cords
    updateDefibUnitScreen(energyJoules, chargeProg, isCharged);
    leftPaddle.position.lerp(paddlesPlaced ? sockets.Defib_RightSternum : leftPaddleDock, smooth);
    rightPaddle.position.lerp(paddlesPlaced ? sockets.Defib_LeftApex : rightPaddleDock, smooth);
    updateCoiledCord(leftCord, new THREE.Vector3(-1.58, 1.05, -0.58), leftPaddle.position.clone().add(new THREE.Vector3(0, 0.05, 0)));
    updateCoiledCord(rightCord, new THREE.Vector3(-1.44, 1.05, -0.58), rightPaddle.position.clone().add(new THREE.Vector3(0, 0.05, 0)));

    // 8. Ambu-Bag Smooth Lerp & Visual Compression when Squeezed
    const ambuActive = activeTool === 'AmbuBag';
    ambuGroup.position.lerp(ambuActive ? sockets.Airway_Mouth : ambuDock, smooth);
    if (ambuSqueezeAnim > 0) {
      ambuSqueezeAnim = Math.max(0, ambuSqueezeAnim - dt * 3.8);
      const sq = Math.sin(ambuSqueezeAnim * Math.PI);
      ambuSqueezeBag.scale.set(1 - sq * 0.34, 1, 1 - sq * 0.34);
    } else {
      ambuSqueezeBag.scale.set(1, 1, 1);
    }

    // 9. Endotracheal Tube Smooth Lerp
    const etPlaced = sim.isIntubated || activeTool === 'Intubate';
    etGroup.position.lerp(etPlaced ? sockets.Airway_Mouth.clone().add(new THREE.Vector3(-0.04, -0.02, 0)) : etDock, smooth);

    // 10. Combat Tourniquet Smooth Lerp & Windlass Tightening (0% -> 100%)
    const tournActive = tourniquetVal > 0.02 || sim.isTourniquet || activeTool === 'Tourniquet';
    tournGroup.position.lerp(tournActive ? sockets.RightThigh_Bleed : tournDock, smooth);
    const tightenScale = 1.0 - tourniquetVal * 0.16;
    tournStrap.scale.set(tightenScale, tightenScale, 1);
    tournWindlass.rotation.y = tourniquetVal * Math.PI * 3.5;

    // 11. 14G Decompression Needle Smooth Lerp & 90° Insertion
    const needleInserted = sim.pneumo <= 0.05 && activeTool === 'Needle' || state.needleInserted;
    needleGroup.position.lerp(needleInserted ? sockets.SecondICS_Needle : needleDock, smooth);
    const targetNeedleRotZ = needleInserted ? 0 : Math.PI / 2;
    needleGroup.rotation.z += (targetNeedleRotZ - needleGroup.rotation.z) * smooth;

    // 12. Handheld Wireless X-Ray / Ultrasound Scanner Tablet Smooth Lerp
    if (activeTool === 'Scanner') {
      const scanX = -0.55 + scannerNormX * 1.05;
      const scanZ = -0.25 + scannerNormY * 0.50;
      tmpVec.set(scanX, 1.38, scanZ);
      scannerGroup.position.lerp(tmpVec, smooth);
    } else {
      scannerGroup.position.lerp(scannerDock, smooth);
    }

    // 13. Surgical Hemostat Clamp Smooth Lerp
    const clampActive = sim.isIntClamped || state.clampApplied;
    clampGroup.position.lerp(clampActive ? sockets.Abdomen_Spleen : clampDock, smooth);
    const targetClampRotX = clampActive ? 0 : Math.PI / 2;
    clampGroup.rotation.x += (targetClampRotX - clampGroup.rotation.x) * smooth;

    // 14. Color-Coded Medication Syringes Animated IV-Port Push
    Object.values(syringes).forEach(s => {
      if (s.animTimer > 0) {
        s.animTimer = Math.max(0, s.animTimer - dt);
        const targetIV = sockets.LeftArm_IV.clone().add(new THREE.Vector3(-0.07, 0.03, 0));
        s.group.position.lerp(targetIV, smooth);
        const push = s.animTimer < 0.7 ? (1 - s.animTimer / 0.7) : 0;
        s.plunger.position.x = -0.045 + push * 0.028;
      } else {
        s.group.position.lerp(s.dockPos, smooth);
        s.plunger.position.x += (-0.045 - s.plunger.position.x) * smooth;
      }
    });

    // 15. Arterial Blood Spray Particles
    const bleeding = sim.extBleed > 0.5 && !sim.isTourniquet;
    bloodParticles.visible = bleeding;
    if (bleeding) {
      const arr = bloodParticles.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        const phase = (timeSec * 2.2 + i * 0.07) % 1;
        arr[i] = Math.sin(i) * 0.08 * phase;
        arr[i + 1] = phase * 0.26 - phase * phase * 0.32;
        arr[i + 2] = Math.cos(i) * 0.08 * phase;
      }
      bloodParticles.geometry.attributes.position.needsUpdate = true;
    }

    // 16. Finger SpO2 LED pulse with heartbeat
    spo2RedLED.material.emissiveIntensity = sim.isArrest ? 0.35 : (1.5 + Math.sin(timeSec * 7.5) * 0.9);
  }

  return {
    traumaBayRoot,
    monitorTexture,
    triggerSyringePush,
    triggerAmbuSqueeze,
    resetPropStates,
    update
  };
}
