/**
 * ICU Lab — Resuscitation / Defibrillation & ACLS Protocol Controller (resusHud.js)
 * Connects the neon-cyan ER Resuscitation UI directly to window.icuResus / PhysiologySimulation:
 *  - Compact top bar (Menu, Camera cycle, Settings, Pause/Resume)
 *  - Floating Defibrillator Control Panel (12-segment charge bar, Joule dial, SHOCK button)
 *  - CPR Metronome & BPM feedback panel synced with 3D gloved hands & sternum tap
 *  - Real-time high-DPI <canvas> ECG rhythm strip reading live ecgBuf from app.js
 *  - 5-tab ACLS bottom dock (Defibrillate / CPR / Epinephrine / Amiodarone / ACLS Algorithm)
 */
(function () {
  const RING_CIRC = 97.39; // 2 * PI * 15.5
  let activeRTab = 'defib';
  let aclsDrawerOpen = false;
  let amioDoseCount = 0;
  let cprMetroPhase = 0;
  let lastRafTs = performance.now();

  const RHYTHM_META = {
    NormalSinus: { code: 'NSR', name: '(Normal Sinus Rhythm)', cls: 'is-ok', traceColor: '#2eff6b' },
    SinusTachycardia: { code: 'ST', name: '(Sinus Tachycardia)', cls: 'is-warn', traceColor: '#2eff6b' },
    SinusBradycardia: { code: 'SB', name: '(Sinus Bradycardia)', cls: 'is-warn', traceColor: '#ffd028' },
    VTach: { code: 'VT', name: '(Ventricular Tachycardia)', cls: 'is-danger', traceColor: '#ff3b4d' },
    VFib: { code: 'VF', name: '(Ventricular Fibrillation)', cls: 'is-danger', traceColor: '#ff3b4d' },
    Asystole: { code: 'ASY', name: '(Asystole — Flatline)', cls: 'is-danger', traceColor: '#ff2e44' },
    PEA: { code: 'PEA', name: '(Pulseless Elec. Activity)', cls: 'is-danger', traceColor: '#ff2e44' }
  };

  // DOM References
  const defibPanel = document.getElementById('resusDefibPanel');
  const chargeArea = document.getElementById('resusChargeArea');
  const btnDefibIcon = document.getElementById('btnResusDefibIcon');
  const segWrap = document.getElementById('resusChargeSegments');
  const segEls = segWrap ? Array.from(segWrap.querySelectorAll('.rdp-seg')) : [];
  const pctBadge = document.getElementById('resusChargePctBadge');
  const btnJouleDial = document.getElementById('btnResusJouleDial');
  const joulePopover = document.getElementById('resusJoulePopover');
  const defibStatus = document.getElementById('resusDefibStatus');
  const btnShock = document.getElementById('btnResusShock');

  const cprPanel = document.getElementById('resusCprPanel');
  const cprGuideRing = document.getElementById('resusCprGuideRing');
  const cprTargetRing = document.getElementById('resusCprTargetRing');
  const cprBpmVal = document.getElementById('resusCprBpmVal');
  const cprFeedback = document.getElementById('resusCprFeedback');
  const cprCombo = document.getElementById('resusCprCombo');
  const cprBrainO2 = document.getElementById('resusCprBrainO2');
  const btnCompress = document.getElementById('btnResusCompress');

  const rhythmCodeEl = document.getElementById('resusRhythmCode');
  const rhythmNameEl = document.getElementById('resusRhythmName');
  const rhythmCanvas = document.getElementById('rhythmStripCanvas');
  const rhythmCtx = rhythmCanvas ? rhythmCanvas.getContext('2d') : null;

  const aclsDrawer = document.getElementById('resusAclsDrawer');
  const radBranchBadge = document.getElementById('radBranchBadge');
  const radStepsList = document.getElementById('radStepsList');
  const radNextHint = document.getElementById('radNextHint');
  const btnRadDoAction = document.getElementById('btnRadDoAction');

  const epiDoseBadge = document.getElementById('epiDoseBadge');
  const amioDoseBadge = document.getElementById('amioDoseBadge');

  const btnPause = document.getElementById('btnResusPause');
  const icoPause = document.getElementById('icoResusPause');
  const icoPlay = document.getElementById('icoResusPlay');

  const dockTabs = Array.from(document.querySelectorAll('.resus-dock-tab'));

  // Helper: ensure high-DPI crisp sizing on rhythm strip canvas
  function syncRhythmCanvasSize() {
    if (!rhythmCanvas) return;
    const rect = rhythmCanvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (rhythmCanvas.width !== targetW || rhythmCanvas.height !== targetH) {
      rhythmCanvas.width = targetW;
      rhythmCanvas.height = targetH;
    }
  }
  window.addEventListener('resize', syncRhythmCanvasSize);

  // -------------------------------------------------------------------------
  // 1. TOP BAR CONTROLS (Menu, Camera, Settings, Pause)
  // -------------------------------------------------------------------------
  document.getElementById('btnResusMenu')?.addEventListener('click', () => {
    document.getElementById('btnMobileMenu')?.click();
  });

  document.getElementById('btnResusCamera')?.addEventListener('click', () => {
    window.icuResus?.cycleCamera();
  });

  document.getElementById('btnResusSettings')?.addEventListener('click', () => {
    document.getElementById('btnCloseMenu')?.click();
    document.getElementById('btnOpenSettings')?.click();
  });

  function syncPauseIcon() {
    const sim = window.icuResus?.sim;
    if (!sim || !btnPause) return;
    const paused = Boolean(sim.paused);
    btnPause.classList.toggle('is-paused', paused);
    btnPause.setAttribute('aria-pressed', String(paused));
    icoPause?.classList.toggle('hidden', paused);
    icoPlay?.classList.toggle('hidden', !paused);
  }

  btnPause?.addEventListener('click', () => {
    window.toggleSimPause?.();
    syncPauseIcon();
  });

  // -------------------------------------------------------------------------
  // 2. WORKSPACE MODE SWITCHERS (Inside App Menu Drawer)
  // -------------------------------------------------------------------------
  function setWorkspaceMode(mode) {
    document.body.classList.toggle('resus-mode-active', mode === 'resus');
    document.body.classList.toggle('scan-mode-active', mode === 'scan');
    window.setScanModeActive?.(mode === 'scan');
    document.getElementById('btnCloseMenu')?.click();
    if (mode !== 'resus') {
      window.icuResus?.setCPRMode(false);
    } else if (activeRTab === 'cpr') {
      window.icuResus?.setCPRMode(true);
    }
    if (mode === 'scan') {
      const scanTab = document.querySelector('.dock-tab[data-tab="scan"]');
      scanTab?.click();
    } else if (mode === 'tools') {
      const toolsTab = document.querySelector('.dock-tab[data-tab="tools"]');
      toolsTab?.click();
    }
    requestAnimationFrame(() => {
      syncRhythmCanvasSize();
      window.dispatchEvent(new Event('resize'));
    });
  }

  window.setWorkspaceMode = setWorkspaceMode;
  // Only the cardiac-arrest case opens in the defibrillator workspace; every other case needs the tool tray.
  const modeForCase = (c) => (c?.id === 'case_03_vfib' ? 'resus' : 'tools');

  document.getElementById('btnResusTools')?.addEventListener('click', () => setWorkspaceMode('tools'));
  document.getElementById('btnMenuModeResus')?.addEventListener('click', () => setWorkspaceMode('resus'));
  document.getElementById('btnMenuModeScan')?.addEventListener('click', () => setWorkspaceMode('scan'));
  document.getElementById('btnMenuModeTools')?.addEventListener('click', () => setWorkspaceMode('tools'));

  // -------------------------------------------------------------------------
  // 3. DEFIBRILLATOR PANEL (Segmented Charge Bar, Joule Picker, SHOCK)
  // -------------------------------------------------------------------------
  function triggerCharge() {
    window.icuResus?.startCharge();
  }

  btnDefibIcon?.addEventListener('click', triggerCharge);
  chargeArea?.addEventListener('click', (e) => {
    if (e.target === btnJouleDial || btnJouleDial?.contains(e.target)) return;
    triggerCharge();
  });
  chargeArea?.addEventListener('pointerdown', (e) => {
    if (e.target === btnJouleDial || btnJouleDial?.contains(e.target)) return;
    const st = window.icuResus?.getState();
    if (st && !st.isCharged && !st.isCharging) triggerCharge();
  });
  chargeArea?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      triggerCharge();
    }
  });

  // Joule Picker Popover (100J / 150J / 200J / 300J)
  function syncJoulePopoverActive(joules) {
    joulePopover?.querySelectorAll('.rjp-opt').forEach((opt) => {
      opt.classList.toggle('active', Number(opt.dataset.joules) === joules);
    });
  }

  btnJouleDial?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!joulePopover) return;
    const willOpen = joulePopover.classList.contains('hidden');
    if (willOpen) {
      const st = window.icuResus?.getState();
      if (st) syncJoulePopoverActive(st.joules);
    }
    joulePopover.classList.toggle('hidden', !willOpen);
  });

  joulePopover?.querySelectorAll('.rjp-opt').forEach((opt) => {
    opt.addEventListener('click', (e) => {
      e.stopPropagation();
      const j = Number(opt.dataset.joules);
      window.icuResus?.setEnergy(j);
      syncJoulePopoverActive(j);
      joulePopover.classList.add('hidden');
      window.icuResus?.showToast(`Energy set to ${j} J — tap bar to charge`);
    });
  });

  document.addEventListener('click', (e) => {
    if (joulePopover && !joulePopover.classList.contains('hidden')) {
      if (!joulePopover.contains(e.target) && e.target !== btnJouleDial) {
        joulePopover.classList.add('hidden');
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      joulePopover?.classList.add('hidden');
      if (aclsDrawerOpen) setAclsDrawerOpen(false);
    }
    if (e.code === 'Space' && document.body.classList.contains('resus-mode-active') && activeRTab === 'cpr') {
      e.preventDefault();
      handleCPRTap();
    }
  });

  // SHOCK Button
  btnShock?.addEventListener('click', () => {
    joulePopover?.classList.add('hidden');
    window.icuResus?.deliverShock();
  });

  // -------------------------------------------------------------------------
  // 4. CPR PANEL & METRONOME
  // -------------------------------------------------------------------------
  function handleCPRTap() {
    window.icuResus?.performCPRTap();
    if (cprTargetRing) {
      cprTargetRing.classList.remove('hit-pop');
      void cprTargetRing.offsetWidth;
      cprTargetRing.classList.add('hit-pop');
      setTimeout(() => cprTargetRing.classList.remove('hit-pop'), 110);
    }
  }
  btnCompress?.addEventListener('click', handleCPRTap);

  // -------------------------------------------------------------------------
  // 5. COOLDOWN RINGS FOR EPINEPHRINE & AMIODARONE
  // -------------------------------------------------------------------------
  function startTabCooldown(tabEl, durationSec) {
    const fg = tabEl.querySelector('.rdt-cd-fg');
    if (!fg) return;
    if (tabEl._cdRaf) cancelAnimationFrame(tabEl._cdRaf);
    const start = performance.now();
    const durMs = durationSec * 1000;
    tabEl.classList.add('on-cooldown');

    function tick(now) {
      const p = Math.min(1, (now - start) / durMs);
      fg.style.strokeDashoffset = String(RING_CIRC * p);
      if (p < 1) {
        tabEl._cdRaf = requestAnimationFrame(tick);
      } else {
        fg.style.strokeDashoffset = String(RING_CIRC);
        tabEl.classList.remove('on-cooldown');
        tabEl._cdRaf = null;
      }
    }
    fg.style.strokeDashoffset = '0';
    tabEl._cdRaf = requestAnimationFrame(tick);
  }

  function administerResusDrug(drugType, tabEl) {
    const api = window.icuResus;
    if (!api || !api.sim) return;
    api.audio?.ensureContext();
    api.triggerHaptic?.(25);

    if (drugType === 'Amiodarone') {
      amioDoseCount++;
      const doseLabel = amioDoseCount === 1 ? '300mg IV (1st dose)' : '150mg IV (2nd dose)';
      api.sim.administerDrug('Amiodarone');
      api.showToast(`Amiodarone ${doseLabel} pushed — stabilizing refractory VT/VF rhythm.`);
      if (amioDoseBadge) {
        amioDoseBadge.textContent = String(amioDoseCount);
        amioDoseBadge.classList.remove('hidden');
      }
      if (tabEl) startTabCooldown(tabEl, Number(tabEl.dataset.cd || 5.0));
    } else if (drugType === 'Epinephrine') {
      api.sim.administerDrug('Epinephrine');
      if (tabEl) startTabCooldown(tabEl, Number(tabEl.dataset.cd || 4.0));
    }
  }

  // -------------------------------------------------------------------------
  // 6. INTERACTIVE ACLS ALGORITHM PROTOCOL DRAWER
  // -------------------------------------------------------------------------
  let currentAclsAction = null;

  function setAclsDrawerOpen(open) {
    aclsDrawerOpen = Boolean(open);
    aclsDrawer?.classList.toggle('hidden', !aclsDrawerOpen);
    const aclsTab = dockTabs.find((t) => t.dataset.rtab === 'acls');
    if (aclsTab) {
      aclsTab.setAttribute('aria-pressed', String(aclsDrawerOpen));
      aclsTab.classList.toggle('active', aclsDrawerOpen);
    }
    if (aclsDrawerOpen) updateAclsProtocol();
  }

  document.getElementById('btnCloseAclsDrawer')?.addEventListener('click', () => setAclsDrawerOpen(false));

  btnRadDoAction?.addEventListener('click', () => {
    if (typeof currentAclsAction === 'function') {
      currentAclsAction();
      updateAclsProtocol();
    }
  });

  function updateAclsProtocol() {
    const api = window.icuResus;
    if (!api || !api.sim || !radStepsList) return;
    const sim = api.sim;
    const st = api.getState();
    const isShockable = sim.rhythm === 'VFib' || sim.rhythm === 'VTach';
    const isNonShockable = sim.rhythm === 'Asystole' || sim.rhythm === 'PEA';
    const hasEpi = sim.activeDrugs.some((d) => d.type === 'Epinephrine');
    const hasAmio = sim.activeDrugs.some((d) => d.type === 'Amiodarone');

    let branchText = 'PERFUSING / POST-ROSC';
    let branchCls = 'perfusing';
    let steps = [];
    let nextHint = 'Monitor vitals & maintain airway/BP';
    currentAclsAction = () => setAclsDrawerOpen(false);
    btnRadDoAction.textContent = 'CLOSE';

    if (isShockable) {
      branchText = `SHOCKABLE PATHWAY • ${sim.rhythm === 'VFib' ? 'VF' : 'pVT'}`;
      branchCls = 'shockable';

      const step1Done = sim.isCPRActive || st.isCharged || st.isCharging;
      const step2Done = false;
      const step3Done = hasEpi;
      const step4Done = hasAmio;

      let activeIdx = 0;
      if (!st.isCharged) {
        activeIdx = 1;
        nextHint = st.isCharging ? 'Stand clear while charging...' : 'Next: Charge Defib to 200 J';
        btnRadDoAction.textContent = st.isCharging ? 'CHARGING...' : 'CHARGE 200 J';
        currentAclsAction = () => {
          setRTab('defib');
          setAclsDrawerOpen(false);
          if (st.joules < 200) api.setEnergy(200);
          api.startCharge();
        };
      } else {
        activeIdx = 1;
        nextHint = 'CLEAR PATIENT — Deliver SHOCK now!';
        btnRadDoAction.textContent = '⚡ SHOCK NOW';
        currentAclsAction = () => {
          setRTab('defib');
          setAclsDrawerOpen(false);
          api.deliverShock();
        };
      }
      if (hasEpi && !hasAmio && sim.instab > 0.35 && st.isCharged === false && st.isCharging === false) {
        activeIdx = 3;
      }

      steps = [
        { label: 'Confirm VF / pVT & start CPR (100–120 BPM)', state: step1Done ? 'done' : 'idle' },
        { label: 'Charge & deliver biphasic shock (200 J)', state: activeIdx === 1 ? 'current' : (step2Done ? 'done' : 'idle') },
        { label: 'Resume CPR + Epinephrine 1 mg IV q3–5m', state: step3Done ? 'done' : 'idle' },
        { label: 'Refractory VF/VT: Amiodarone 300 mg IV (then 150 mg)', state: step4Done ? 'done' : 'idle' }
      ];
    } else if (isNonShockable) {
      branchText = `NON-SHOCKABLE • ${sim.rhythm === 'PEA' ? 'PEA' : 'ASYSTOLE'}`;
      branchCls = 'nonshock';

      const needEpi = !hasEpi;
      const needCPR = !sim.isCPRActive;

      steps = [
        { label: 'DO NOT SHOCK non-shockable rhythm', state: 'done' },
        { label: 'High-quality CPR immediately (100–120 BPM)', state: needCPR ? 'current' : 'done' },
        { label: 'Administer Epinephrine 1 mg IV immediately', state: !needCPR && needEpi ? 'current' : (hasEpi ? 'done' : 'idle') },
        { label: 'Reassess rhythm every 2 min for conversion to VF/ROSC', state: !needCPR && !needEpi ? 'current' : 'idle' }
      ];

      if (needCPR) {
        nextHint = 'Next: Start CPR (100–120 BPM)';
        btnRadDoAction.textContent = 'START CPR';
        currentAclsAction = () => {
          setRTab('cpr');
          setAclsDrawerOpen(false);
        };
      } else if (needEpi) {
        nextHint = 'Next: Push Epinephrine 1 mg IV';
        btnRadDoAction.textContent = 'PUSH EPI';
        currentAclsAction = () => {
          const epiTab = dockTabs.find((t) => t.dataset.rtab === 'epi');
          administerResusDrug('Epinephrine', epiTab);
          setAclsDrawerOpen(false);
        };
      } else {
        nextHint = 'Keep pumping CPR until ROSC or shockable VF!';
        btnRadDoAction.textContent = 'CPR VIEW';
        currentAclsAction = () => {
          setRTab('cpr');
          setAclsDrawerOpen(false);
        };
      }
    } else {
      // Perfusing rhythm / Post-ROSC care
      branchText = 'POST-ROSC / PERFUSING RHYTHM';
      branchCls = 'perfusing';
      const needsAmio = sim.instab > 0.3 && !hasAmio;
      steps = [
        { label: 'Organized pulse & rhythm confirmed', state: 'done' },
        { label: 'Maintain SpO₂ ≥ 92% & Airway patency', state: sim.spo2 < 92 ? 'current' : 'done' },
        { label: 'Antiarrhythmic guard (Amiodarone if unstable)', state: needsAmio ? 'current' : (hasAmio ? 'done' : 'idle') },
        { label: 'Keep Systolic BP ≥ 95 mmHg & monitor ECG', state: sim.sys < 95 ? 'current' : 'done' }
      ];
      if (needsAmio) {
        nextHint = 'Next: Give Amiodarone to prevent VF relapse';
        btnRadDoAction.textContent = 'GIVE AMIO';
        currentAclsAction = () => {
          const amioTab = dockTabs.find((t) => t.dataset.rtab === 'amio');
          administerResusDrug('Amiodarone', amioTab);
          setAclsDrawerOpen(false);
        };
      } else {
        nextHint = 'ROSC stable! Hold vitals steady.';
        btnRadDoAction.textContent = 'DONE';
      }
    }

    if (radBranchBadge) {
      radBranchBadge.textContent = branchText;
      radBranchBadge.className = `rad-branch ${branchCls}`;
    }
    if (radNextHint) radNextHint.textContent = nextHint;

    radStepsList.innerHTML = steps
      .map((s, idx) => {
        const cls = s.state === 'done' ? 'is-done' : s.state === 'current' ? 'is-current' : '';
        const mark = s.state === 'done' ? '✓' : String(idx + 1);
        return `<div class="rad-step ${cls}"><span class="rad-step-num">${mark}</span><span>${s.label}</span></div>`;
      })
      .join('');
  }

  // -------------------------------------------------------------------------
  // 7. 5-TAB ACLS BOTTOM DOCK
  // -------------------------------------------------------------------------
  function setRTab(tabName) {
    activeRTab = tabName;
    const isCPR = tabName === 'cpr';
    defibPanel?.classList.toggle('hidden', isCPR);
    cprPanel?.classList.toggle('hidden', !isCPR);
    window.icuResus?.setCPRMode(isCPR);
    if (isCPR) {
      joulePopover?.classList.add('hidden');
      window.icuResus?.setCameraPreset(2); // Chest / Sternum focus for CPR
    } else if (tabName === 'defib') {
      window.icuResus?.setCameraPreset(0); // Hero view with pads + upper-right monitor
    }
    dockTabs.forEach((t) => {
      if (t.dataset.rtab === 'acls') {
        t.classList.toggle('active', aclsDrawerOpen);
      } else {
        const active = t.dataset.rtab === tabName;
        t.classList.toggle('active', active);
        if (t.hasAttribute('aria-pressed')) t.setAttribute('aria-pressed', String(active));
      }
    });
  }

  dockTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const rtab = tab.dataset.rtab;
      if (rtab === 'defib') {
        setAclsDrawerOpen(false);
        setRTab('defib');
      } else if (rtab === 'cpr') {
        setAclsDrawerOpen(false);
        setRTab('cpr');
      } else if (rtab === 'epi') {
        administerResusDrug('Epinephrine', tab);
        if (aclsDrawerOpen) updateAclsProtocol();
      } else if (rtab === 'amio') {
        administerResusDrug('Amiodarone', tab);
        if (aclsDrawerOpen) updateAclsProtocol();
      } else if (rtab === 'acls') {
        setAclsDrawerOpen(!aclsDrawerOpen);
      }
    });
  });

  // Reset dose counters on new case load
  window.addEventListener('icu-case-loaded', (e) => {
    amioDoseCount = 0;
    if (amioDoseBadge) { amioDoseBadge.textContent = '0'; amioDoseBadge.classList.add('hidden'); }
    if (epiDoseBadge) { epiDoseBadge.textContent = '0'; epiDoseBadge.classList.add('hidden'); epiDoseBadge.classList.remove('is-danger'); }
    setAclsDrawerOpen(false);
    setRTab('defib');
    setWorkspaceMode(modeForCase(e.detail));
    syncPauseIcon();
  });

  // -------------------------------------------------------------------------
  // 8. LIVE 60 FPS OSCILLOSCOPE RHYTHM STRIP & UI SYNC LOOP
  // -------------------------------------------------------------------------
  function drawRhythmStripCanvas(meta) {
    if (!rhythmCtx || !rhythmCanvas) return;
    const api = window.icuResus;
    if (!api) return;
    const w = rhythmCanvas.width;
    const h = rhythmCanvas.height;
    if (w < 8 || h < 8) return;

    rhythmCtx.clearRect(0, 0, w, h);

    // Faint baseline reference line
    rhythmCtx.strokeStyle = 'rgba(0, 229, 255, 0.14)';
    rhythmCtx.lineWidth = Math.max(1, h / 60);
    rhythmCtx.beginPath();
    rhythmCtx.moveTo(0, h * 0.56);
    rhythmCtx.lineTo(w, h * 0.56);
    rhythmCtx.stroke();

    const buf = api.ecgBuf;
    const samples = api.SAMPLES;
    const wIdx = api.getWriteIdx();
    const gap = 8;

    const color = meta.traceColor || '#2eff6b';
    rhythmCtx.strokeStyle = color;
    rhythmCtx.lineWidth = Math.max(2, h * 0.048);
    rhythmCtx.lineJoin = 'round';
    rhythmCtx.lineCap = 'round';
    rhythmCtx.shadowColor = color;
    rhythmCtx.shadowBlur = Math.min(10, h * 0.14);

    rhythmCtx.beginPath();
    let penDown = false;
    for (let i = 0; i < samples; i++) {
      const distAhead = (i - wIdx + samples) % samples;
      if (distAhead > 0 && distAhead < gap) { penDown = false; continue; }
      const x = (i / (samples - 1)) * w;
      const y = h * 0.56 - buf[i] * (h * 0.36);
      if (!penDown) {
        rhythmCtx.moveTo(x, y);
        penDown = true;
      } else {
        rhythmCtx.lineTo(x, y);
      }
    }
    rhythmCtx.stroke();
    rhythmCtx.shadowBlur = 0;

    // Bright sweeping phosphor cursor
    const scanX = (wIdx / (samples - 1)) * w;
    rhythmCtx.fillStyle = color;
    rhythmCtx.globalAlpha = 0.7;
    rhythmCtx.fillRect(scanX, 0, Math.max(2, w * 0.006), h);
    rhythmCtx.globalAlpha = 1;
  }

  let lastAclsTick = 0;
  let lastRhythmStr = '';
  let lastDefibSig = '';

  function tickResusUI(now) {
    requestAnimationFrame(tickResusUI);
    if (!document.body.classList.contains('resus-mode-active')) return;
    const dt = Math.max(0, Math.min(0.05, (now - lastRafTs) / 1000));
    lastRafTs = now;

    const api = window.icuResus;
    if (!api || !api.sim) return;
    const sim = api.sim;
    const st = api.getState();

    // 1. Sync Pause Icon
    syncPauseIcon();

    // 2. Sync Defibrillator Control Panel
    const isNonShockable = sim.rhythm === 'Asystole' || sim.rhythm === 'PEA';
    const pct = Math.round(st.chargeProg * 100);
    const defibSig = `${st.joules}|${st.isCharging}|${st.isCharged}|${pct}|${isNonShockable}`;
    if (defibSig !== lastDefibSig) {
      lastDefibSig = defibSig;
      if (btnJouleDial) btnJouleDial.textContent = `${st.joules} J`;
      if (pctBadge) pctBadge.textContent = `${pct}%`;
      if (segWrap) segWrap.setAttribute('aria-valuenow', String(pct));
      const litCount = st.isCharged ? segEls.length : Math.round(st.chargeProg * segEls.length);
      segEls.forEach((seg, idx) => seg.classList.toggle('filled', idx < litCount));

      defibPanel?.classList.toggle('is-charging', st.isCharging);
      defibPanel?.classList.toggle('is-ready', st.isCharged && !isNonShockable);
      btnShock?.classList.toggle('is-ready', st.isCharged && !isNonShockable);
      btnShock?.classList.toggle('is-nonshock', isNonShockable);

      if (defibStatus) {
        defibStatus.textContent = isNonShockable
          ? '— NON-SHOCKABLE! CPR + EPI'
          : st.isCharged
            ? '— READY! CLEAR!'
            : st.isCharging
              ? '— CHARGING...'
              : '— TAP TO CHARGE';
      }
    }

    // 3. Sync Epinephrine Toxicity Guard Badge (doses within last 60s)
    const nowSec = performance.now() / 1000;
    const recentEpi = (sim.epiTimestamps || []).filter((t) => nowSec - t <= 60).length;
    if (epiDoseBadge) {
      epiDoseBadge.textContent = String(recentEpi);
      epiDoseBadge.classList.toggle('hidden', recentEpi === 0);
      epiDoseBadge.classList.toggle('is-danger', recentEpi >= 3);
    }

    // 4. Sync CPR Panel & 110 BPM Metronome Ring
    if (activeRTab === 'cpr') {
      cprMetroPhase = (cprMetroPhase + (110 / 60) * dt) % 1;
      if (cprGuideRing) {
        cprGuideRing.style.transform = `scale(${(1.26 - cprMetroPhase * 0.46).toFixed(3)})`;
      }
      const meta = api.getCPRMeta();
      if (cprBpmVal) cprBpmVal.textContent = String(meta.bpm);
      if (cprFeedback) {
        cprFeedback.textContent = meta.feedback;
        cprFeedback.style.color = meta.color;
      }
      if (cprCombo) {
        cprCombo.textContent = `x${meta.combo}`;
        cprCombo.classList.toggle('hidden', meta.combo < 2);
      }
      if (cprBrainO2) {
        const bo2 = Math.round(sim.brainO2);
        cprBrainO2.textContent = `${bo2}%`;
        cprBrainO2.style.color = bo2 < 50 ? '#ff2e44' : bo2 < 80 ? '#ffd028' : '#2eff6b';
      }
    }

    // 5. Sync Live Rhythm Strip Label & Canvas Trace
    const rMeta = RHYTHM_META[sim.rhythm] || { code: sim.rhythm.toUpperCase().slice(0, 4), name: `(${sim.rhythm})`, cls: 'is-ok', traceColor: '#2eff6b' };
    if (sim.rhythm !== lastRhythmStr) {
      lastRhythmStr = sim.rhythm;
      if (rhythmCodeEl) {
        rhythmCodeEl.textContent = rMeta.code;
        rhythmCodeEl.className = `rrs-code ${rMeta.cls}`;
      }
      if (rhythmNameEl) rhythmNameEl.textContent = rMeta.name;
    }
    syncRhythmCanvasSize();
    drawRhythmStripCanvas(rMeta);

    // 6. Refresh ACLS drawer state at ~5 Hz when open
    if (aclsDrawerOpen && now - lastAclsTick > 200) {
      lastAclsTick = now;
      updateAclsProtocol();
    }
  }

  // Initial sync & kick off loop
  setWorkspaceMode(modeForCase(window.icuSim?.activeCase));
  syncRhythmCanvasSize();
  requestAnimationFrame(tickResusUI);
})();
