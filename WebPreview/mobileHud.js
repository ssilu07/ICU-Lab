/**
 * Mobile-First Ergonomic HUD Controller for ICU Lab (TraumaCraft)
 * - Manages Desktop 9:16 Phone Frame <-> Full Window toggle (auto edge-to-edge on mobile)
 * - Drives Categorized Bottom Thumb-Zone Dock (Tools / Meds / Scan / Lab)
 * - Animates Pharmacology Syringe Cooldown Rings on IV push
 * - Syncs Top Compact Vitals Strip, Brain O2 progress bar, and Slide-Out ECG / Menu Drawers
 */
(function () {
  const ecgDrawer = document.getElementById('ecgDrawer');
  const menuDrawer = document.getElementById('appMenuDrawer');
  const menuBackdrop = document.getElementById('menuBackdrop');
  const btnToggleECG = document.getElementById('btnToggleECG');
  const btnToggleFrameMode = document.getElementById('btnToggleFrameMode');

  // -------------------------------------------------------------------------
  // 1. DESKTOP PHONE FRAME <-> FULL WINDOW TOGGLE
  // -------------------------------------------------------------------------
  if (btnToggleFrameMode) {
    btnToggleFrameMode.addEventListener('click', () => {
      const isFull = document.body.classList.toggle('full-window-mode');
      document.body.classList.toggle('frame-mode', !isFull);
      const iconEl = btnToggleFrameMode.querySelector('.ft-icon');
      const labelEl = btnToggleFrameMode.querySelector('.ft-label');
      if (iconEl) iconEl.textContent = isFull ? '📱' : '⛶';
      if (labelEl) labelEl.textContent = isFull ? 'Phone Frame' : 'Full Window';
      // Notify Three.js viewport resize handler after CSS transition frame
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
      setTimeout(() => window.dispatchEvent(new Event('resize')), 300);
    });
  }

  // -------------------------------------------------------------------------
  // 2. DRAWER MANAGEMENT (ECG Waveform Drawer & App Menu Drawer)
  // -------------------------------------------------------------------------
  function closeAllDrawers(except) {
    if (except !== 'ecg' && ecgDrawer) ecgDrawer.classList.add('collapsed');
    if (except !== 'menu' && menuDrawer) {
      menuDrawer.classList.add('collapsed');
      if (menuBackdrop) menuBackdrop.classList.add('hidden');
    }
    if (btnToggleECG && ecgDrawer) {
      btnToggleECG.classList.toggle('active', !ecgDrawer.classList.contains('collapsed'));
    }
  }

  function toggleECG() {
    if (!ecgDrawer) return;
    const willOpen = ecgDrawer.classList.contains('collapsed');
    closeAllDrawers(willOpen ? 'ecg' : null);
    ecgDrawer.classList.toggle('collapsed', !willOpen);
    if (btnToggleECG) btnToggleECG.classList.toggle('active', willOpen);
  }

  function toggleMenu() {
    if (!menuDrawer) return;
    const willOpen = menuDrawer.classList.contains('collapsed');
    closeAllDrawers(willOpen ? 'menu' : null);
    menuDrawer.classList.toggle('collapsed', !willOpen);
    if (menuBackdrop) menuBackdrop.classList.toggle('hidden', !willOpen);
  }

  document.getElementById('vitalTickerBar')?.addEventListener('click', toggleECG);
  document.getElementById('btnCloseECG')?.addEventListener('click', (e) => { e.stopPropagation(); closeAllDrawers(null); });
  document.getElementById('btnMobileMenu')?.addEventListener('click', toggleMenu);
  document.getElementById('btnScanMenu')?.addEventListener('click', toggleMenu);
  document.getElementById('btnCloseMenu')?.addEventListener('click', () => closeAllDrawers(null));
  menuBackdrop?.addEventListener('click', () => closeAllDrawers(null));

  // Scan mode Top Bar buttons (Camera cycle, Settings modal, Pause toggle)
  document.getElementById('btnScanCamera')?.addEventListener('click', () => {
    window.cycleCameraPreset?.();
  });
  document.getElementById('btnScanSettings')?.addEventListener('click', () => {
    closeAllDrawers(null);
    document.getElementById('btnOpenSettings')?.click();
  });
  document.getElementById('btnScanPause')?.addEventListener('click', () => {
    window.toggleSimPause?.();
  });

  ['btnCases', 'btnRestart', 'btnOpenSettings', 'btnOpenInfoPrivacy'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', () => closeAllDrawers(null));
  });

  // -------------------------------------------------------------------------
  // 3. CATEGORIZED BOTTOM THUMB-ZONE DOCK TABS (Tools / Meds / Scan / Lab)
  // -------------------------------------------------------------------------
  const dockTabs = document.querySelectorAll('.dock-tab');
  const dockPanes = document.querySelectorAll('.dock-pane');

  dockTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      dockTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      });
      dockPanes.forEach((p) => {
        p.classList.toggle('active', p.id === `dockPane-${target}`);
      });
      const isScan = target === 'scan';
      document.body.classList.toggle('scan-mode-active', isScan);
      window.setScanModeActive?.(isScan);
    });
  });

  // Scan mode 4-card thumbnail strip
  document.querySelectorAll('.scan-thumb-card').forEach((card) => {
    card.addEventListener('click', () => {
      const scanType = card.dataset.scan;
      document.querySelectorAll('.scan-thumb-card').forEach((c) => {
        const active = c === card;
        c.classList.toggle('active', active);
        c.setAttribute('aria-selected', String(active));
      });
      window.setScanModality?.(scanType);
    });
  });

  document.getElementById('btnCloseModalityPreview')?.addEventListener('click', () => {
    document.getElementById('scanModalityPreview')?.classList.add('hidden');
  });

  document.getElementById('ctSliceSlider')?.addEventListener('input', (e) => {
    const val = Number(e.target.value) / 100;
    window.setCTSlicePosition?.(val);
  });

  // Wire Scan Tab quick buttons to existing app.js actions
  document.getElementById('btnDockXRayCutaway')?.addEventListener('click', (e) => {
    const menuBtn = document.getElementById('btnXRay3D');
    if (menuBtn) menuBtn.click();
    e.currentTarget.classList.toggle('active', menuBtn?.classList.contains('primary'));
  });
  document.getElementById('btnDockECGScope')?.addEventListener('click', toggleECG);
  document.getElementById('btnDockCases')?.addEventListener('click', () => {
    document.getElementById('btnCases')?.click();
  });

  // Auto-close drawers when selecting a tool
  document.querySelectorAll('.tool-btn').forEach((btn) => {
    btn.addEventListener('click', () => closeAllDrawers(null));
  });

  // Close active procedure sheet with ✕ button
  document.getElementById('btnCloseCtx')?.addEventListener('click', () => {
    const activeToolBtn = document.querySelector('.tool-btn.active');
    if (activeToolBtn) activeToolBtn.click();
  });

  // -------------------------------------------------------------------------
  // 4. SYRINGE CARD COOLDOWN RINGS (SVG Radial Countdown on IV Push)
  // -------------------------------------------------------------------------
  const RING_CIRCUMFERENCE = 94.25;
  document.querySelectorAll('.syringe-card').forEach((card) => {
    const fg = card.querySelector('.cd-fg');
    const cdSec = parseFloat(card.dataset.cd || '3.5');
    let rafId = null;

    card.addEventListener('click', () => {
      if (!fg) return;
      if (rafId) cancelAnimationFrame(rafId);
      const start = performance.now();
      const durationMs = cdSec * 1000;
      card.classList.add('on-cooldown');

      function step(now) {
        const progress = Math.min(1, (now - start) / durationMs);
        fg.style.strokeDashoffset = String(RING_CIRCUMFERENCE * progress);
        if (progress < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          fg.style.strokeDashoffset = String(RING_CIRCUMFERENCE);
          card.classList.remove('on-cooldown');
          rafId = null;
        }
      }
      fg.style.strokeDashoffset = '0';
      rafId = requestAnimationFrame(step);
    });
  });

  // -------------------------------------------------------------------------
  // 5. LIVE TOP VITALS STRIP & BRAIN O2 METER SYNC
  // -------------------------------------------------------------------------
  const hudHR = document.getElementById('hudHR');
  const hudBP = document.getElementById('hudBP');
  const hudSpO2 = document.getElementById('hudSpO2');
  const hudRR = document.getElementById('hudRR');
  const hudBrain = document.getElementById('hudBrain');
  const miniCard = document.getElementById('miniMonitorCard');
  const topStrip = document.getElementById('topVitalsStrip');

  const vtHR = document.getElementById('vtHR');
  const vtBP = document.getElementById('vtBP');
  const vtSpO2 = document.getElementById('vtSpO2');
  const vtRR = document.getElementById('vtRR');
  const vtBrain = document.getElementById('vtBrain');
  const brainBarFill = document.getElementById('brainBarFill');

  setInterval(() => {
    if (vtHR && hudHR) vtHR.textContent = hudHR.textContent;
    if (vtBP && hudBP) vtBP.textContent = hudBP.textContent;
    if (vtSpO2 && hudSpO2) vtSpO2.textContent = hudSpO2.textContent;
    if (vtRR && hudRR) vtRR.textContent = hudRR.textContent;

    if (hudBrain) {
      const cleanVal = hudBrain.textContent.replace('BRAIN O2:', '').trim();
      const numVal = parseInt(cleanVal, 10);
      if (vtBrain) vtBrain.textContent = cleanVal;
      if (brainBarFill && !Number.isNaN(numVal)) {
        brainBarFill.style.width = `${Math.max(0, Math.min(100, numVal))}%`;
        brainBarFill.classList.toggle('crit', numVal < 50);
        brainBarFill.classList.toggle('warn', numVal >= 50 && numVal < 80);
      }
    }

    if (topStrip && miniCard) {
      topStrip.classList.toggle('alarm', miniCard.classList.contains('alarm'));
    }
  }, 140);
})();
