/**
 * ICU Lab — Fresher Academy & Live Step-by-Step Coach
 * Turns complex ER simulation into a guided, beginner-friendly learning game:
 *  1. Pre-Level Mission Briefing (pauses timer, explains patient story & 3-step plan)
 *  2. Live Step-by-Step Coach Bar + UI Spotlight Pulse (guides exact next tool/drug)
 *  3. Pocket Field Manual (Tools, Meds, ABCDE & ECG cheat sheet)
 *  4. Guided Mode (Fresher) <-> Pro Mode toggle
 */
(function () {
  const CPR_GOAL = 12;
  const hasDrug = (sim, type) => sim.activeDrugs.some((d) => d.type === type);

  /** What to do in any cardiac arrest: a round of CPR first, then shock (VF/VT) or epinephrine + CPR (flatline). */
  function arrestHint(sim) {
    const pumpsLeft = Math.max(0, CPR_GOAL - sim.cprCount);
    if (sim.rhythm === 'Asystole') {
      if (!hasDrug(sim, 'Epinephrine')) {
        return {
          step: 'FLATLINE', action: 'Give Epinephrine now. Never shock a flatline!',
          why: 'Why: There is no electricity to reset. Only CPR + Epinephrine can restart the heart.',
          tab: 'meds', drug: 'Epinephrine'
        };
      }
      return {
        step: 'FLATLINE', action: 'Keep pumping the chest until the heart restarts',
        why: 'Why: CPR carries the Epinephrine to the heart and oxygen to the brain.',
        tab: 'tools', tool: 'CPR', subBtn: 'btnCompress'
      };
    }
    if (sim.rhythm === 'VFib' && pumpsLeft > 0) {
      return {
        step: 'STEP 1/3', action: `Pump the chest in rhythm: ${Math.min(CPR_GOAL, sim.cprCount)}/${CPR_GOAL}`,
        why: 'Why: The heart is not pumping. Your hands push blood to the brain until you can shock.',
        tab: 'tools', tool: 'CPR', subBtn: 'btnCompress'
      };
    }
    const defib = window.getDefibState?.() || {};
    const why = 'Why: A 200 J shock stops the chaotic rhythm so a normal beat can return.';
    if (defib.isCharging) return { step: 'STEP 2/3', action: 'Charging… stand clear', why, wait: true };
    const sub = !defib.paddlesPlaced ? 'btnDefibPaddles' : defib.isCharged ? 'btnDefibShock' : 'btnDefibCharge';
    return {
      step: 'STEP 2/3',
      action: defib.isCharged ? 'Ready! Press SHOCK now' : 'Charge the defibrillator to 200 J',
      why, tab: 'tools', tool: 'Defib', subBtn: sub
    };
  }

  const CASE_GUIDES = {
    case_01_motorcycle: {
      story:
        '29-year-old biker crashed. Two life-threatening problems are happening right now: (1) his right leg artery is bleeding fast, dropping blood pressure, and (2) air is trapped in his chest, crushing his lung and dropping oxygen (SpO2).',
      steps: [
        '<strong>Stop Leg Bleeding:</strong> Open <b>🧰 Tools → 🩹 Tourniquet</b> and drag the slider to <b>100%</b>.',
        '<strong>Release Trapped Chest Air:</strong> Open <b>🧰 Tools → 💉 Needle</b> and tap <b>Insert 14G Chest Needle</b>.',
        '<strong>Refill Lost Blood/Fluid:</strong> Open <b>💉 Meds → 💧 IV Saline</b> (or <b>🩸 Blood O-</b>) to bring BP back above 95.'
      ],
      evaluate(sim) {
        if (sim.extBleed > 0.5) {
          return {
            step: 'STEP 1/3',
            action: 'Tap Tools → Tourniquet & drag slider to 100%',
            why: 'Why: Arterial leg bleed is draining blood volume & crashing BP.',
            tab: 'tools',
            tool: 'Tourniquet',
            subBtn: 'tourniquetSlider'
          };
        }
        if (sim.pneumo > 0.1) {
          return {
            step: 'STEP 2/3',
            action: 'Tap Tools → Needle → Insert 14G Chest Needle',
            why: 'Why: Trapped chest air (Tension Pneumothorax) is crushing the lung & dropping SpO2.',
            tab: 'tools',
            tool: 'Needle',
            subBtn: 'btnInsertNeedle'
          };
        }
        if (sim.sys < 95 || sim.vol < 4100) {
          const needBlood = sim.vol < 3800;
          return {
            step: 'STEP 3/3',
            action: 'Tap Meds → IV Saline (or Blood O-) to raise BP',
            why: 'Why: Bleeding stopped! Now refill lost circulation so BP reaches >95 mmHg.',
            tab: 'meds',
            drug: needBlood ? 'BloodTransfusion' : 'IVSaline'
          };
        }
        if (sim.spo2 < 92) {
          return {
            step: 'BONUS',
            action: 'Tap Tools → Ambu-Bag → Squeeze Ambu to boost SpO2',
            why: 'Why: Gives extra oxygen breaths while lungs recover.',
            tab: 'tools',
            tool: 'AmbuBag',
            subBtn: 'btnSqueezeAmbu'
          };
        }
        return {
          done: true,
          step: 'STABILIZING',
          action: 'Great job! Hold vitals steady for 5 seconds...',
          why: 'All critical injuries are fixed — monitor is stabilizing!'
        };
      }
    },

    case_02_anaphylaxis: {
      story:
        '22-year-old man ate peanuts and went into severe allergic shock (Anaphylaxis). Hives are spreading over his chest, his throat is swelling shut (low SpO2) and his blood vessels widened suddenly, crashing Blood Pressure to 65/40.',
      steps: [
        '<strong>Open Airway & Boost BP:</strong> Open <b>💉 Meds → 💉 Epinephrine</b> (1st-line lifesaver for anaphylaxis!).',
        '<strong>Help Him Breathe:</strong> Open <b>🧰 Tools → 💨 Ambu-Bag</b> (squeeze) or <b>🩺 Intubate</b> if SpO2 stays low.',
        '<strong>Block Allergy & Refill BP:</strong> Give <b>💉 Meds → 🛡️ H1 Blocker</b> + <b>💧 IV Saline</b>.'
      ],
      evaluate(sim) {
        const hasEpi = sim.activeDrugs.some((d) => d.type === 'Epinephrine');
        if (sim.anaphylaxis > 0.35 && !hasEpi) {
          return {
            step: 'STEP 1/3',
            action: 'Tap Meds → Epinephrine (1mg IV) right away!',
            why: 'Why: Epinephrine opens swollen airways AND tightens blood vessels to rescue BP.',
            tab: 'meds',
            drug: 'Epinephrine'
          };
        }
        if (sim.spo2 < 90 && !sim.isIntubated) {
          return {
            step: 'STEP 2/3',
            action: 'Tap Tools → Ambu-Bag (or Intubate) to push Oxygen',
            why: 'Why: Airway swelling lowered SpO2 — manual breaths restore Brain O2 fast.',
            tab: 'tools',
            tool: 'AmbuBag',
            subBtn: 'btnSqueezeAmbu'
          };
        }
        if (sim.anaphylaxis > 0.25 && !sim.activeDrugs.some((d) => d.type === 'Antihistamine')) {
          return {
            step: 'STEP 3/3',
            action: 'Tap Meds → H1 Blocker (+ IV Saline if BP < 95)',
            why: 'Why: Stops ongoing histamine release so shock does not return.',
            tab: 'meds',
            drug: 'Antihistamine'
          };
        }
        if (sim.sys < 95) {
          return {
            step: 'STEP 3/3',
            action: 'Tap Meds → IV Saline to normalize Blood Pressure',
            why: 'Why: Fills dilated blood vessels until BP > 95 mmHg.',
            tab: 'meds',
            drug: 'IVSaline'
          };
        }
        return {
          done: true,
          step: 'STABILIZING',
          action: 'Airway & BP recovering! Hold steady for 5 seconds...',
          why: 'Anaphylactic cascade is reversed!'
        };
      }
    },

    case_03_vfib: {
      story:
        '44-year-old collapsed at the gym. Heart is quivering chaotically (VFib Cardiac Arrest) — ZERO pulse, ZERO blood reaching the brain! You must pump blood manually AND reset the heart with a shock.',
      steps: [
        '<strong>Keep Brain Alive:</strong> Tap <b>CPR</b> and pump the chest at 100–120 BPM (follow the hand and the pulsing ring).',
        '<strong>Reset Heart Rhythm:</strong> Tap <b>Defibrillate</b> → tap the <b>charge bar</b> → press <b>⚡ SHOCK</b> when it says READY.',
        '<strong>Prevent Relapse:</strong> Tap <b>Amiodarone</b> after the shock to keep the rhythm stable.'
      ],
      evaluate(sim) {
        if (sim.isArrest || sim.rhythm === 'VTach') return arrestHint(sim);
        if (sim.instab > 0.25 && !sim.activeDrugs.some((d) => d.type === 'Amiodarone')) {
          return {
            step: 'STEP 3/3',
            action: 'Give Amiodarone (300mg) to stabilize rhythm',
            why: 'Why: Prevents the heart from slipping back into VFib arrest.',
            tab: 'meds',
            drug: 'Amiodarone'
          };
        }
        return {
          done: true,
          step: 'STABILIZING',
          action: 'ROSC achieved! Heartbeat restored — holding steady...',
          why: 'Pulse and cerebral perfusion are back to normal!'
        };
      }
    },

    case_04_overdose: {
      story:
        '31-year-old opioid overdose: breathing is almost stopped (RR 4/min, SpO2 62%) and the heart is about to flatline (Asystole). Remember: NEVER shock a flatline!',
      steps: [
        '<strong>Reverse Overdose:</strong> Open <b>💉 Meds → 💉 Naloxone (Narcan)</b> immediately.',
        '<strong>Breathe for Patient:</strong> Open <b>🧰 Tools → 💨 Ambu-Bag</b> (squeeze) or <b>🩺 Intubate</b> to raise SpO2.',
        '<strong>If Heart Flatlines (Asystole):</strong> Do <b>❤️ CPR</b> + <b>💉 Epinephrine</b> (DO NOT use Defib shock on flatline!).'
      ],
      evaluate(sim) {
        if (sim.opioid > 0.35 && !sim.activeDrugs.some((d) => d.type === 'Naloxone')) {
          return {
            step: 'STEP 1/3',
            action: 'Tap Meds → Naloxone (Narcan) to reverse opioid!',
            why: 'Why: Opioids shut down the brain’s breathing drive; Naloxone blocks them fast.',
            tab: 'meds',
            drug: 'Naloxone'
          };
        }
        if (sim.spo2 < 90) {
          return {
            step: 'STEP 2/3',
            action: 'Tap Tools → Ambu-Bag & squeeze to raise SpO2 > 92%',
            why: 'Why: Delivers oxygen directly into the lungs while Naloxone kicks in.',
            tab: 'tools',
            tool: 'AmbuBag',
            subBtn: 'btnSqueezeAmbu'
          };
        }
        if (sim.hr < 50 && !sim.activeDrugs.some((d) => d.type === 'Atropine')) {
          return {
            step: 'STEP 3/3',
            action: 'Tap Meds → Atropine (or Epinephrine) to lift HR > 50',
            why: 'Why: Heart rate is still slow (Bradycardia); Atropine speeds it up.',
            tab: 'meds',
            drug: 'Atropine'
          };
        }
        return {
          done: true,
          step: 'STABILIZING',
          action: 'Breathing & pulse recovering! Hold steady...',
          why: 'Opioid depression reversed and oxygen restored!'
        };
      }
    },

    case_05_fall: {
      story:
        '38-year-old fell 20 feet. No blood is visible outside, yet BP is crashing and Heart Rate is dangerously slow (38 BPM). You must scan inside the abdomen to find hidden internal bleeding!',
      steps: [
        '<strong>Find Hidden Bleed:</strong> Open <b>Scan</b> and tap <b>FAST</b> to look inside the abdomen.',
        '<strong>Stop Internal Bleed:</strong> Open <b>🧰 Tools → ✂️ Clamp</b> and apply Surgical Clamp.',
        '<strong>Fix Slow HR & Blood Loss:</strong> Give <b>💉 Meds → 🧪 Atropine</b> (raises HR) + <b>🩸 Blood O-</b> (restores BP).'
      ],
      evaluate(sim) {
        if (!sim.hasUSDiag) {
          return {
            step: 'STEP 1/4',
            action: 'Tap Scan → FAST to look inside the abdomen',
            why: 'Why: No external wound is visible — ultrasound finds the ruptured spleen.',
            tab: 'scan',
            scan: 'fast'
          };
        }
        if (sim.intBleed > 0.5) {
          return {
            step: 'STEP 2/4',
            action: 'Tap Tools → Clamp → Apply Surgical Clamp',
            why: 'Why: Seals internal splenic bleeding before blood volume runs dry.',
            tab: 'tools',
            tool: 'Clamp',
            subBtn: 'btnApplyClamp'
          };
        }
        if (sim.hr < 55 && !sim.activeDrugs.some((d) => d.type === 'Atropine')) {
          return {
            step: 'STEP 3/4',
            action: 'Tap Meds → Atropine (0.5mg) to fix slow HR (Bradycardia)',
            why: 'Why: Blocks excessive vagal nerve slowing so heart beats >60 BPM.',
            tab: 'meds',
            drug: 'Atropine'
          };
        }
        if (sim.sys < 95 || sim.vol < 4200) {
          return {
            step: 'STEP 4/4',
            action: 'Tap Meds → Blood O- (or IV Saline) to restore BP',
            why: 'Why: Replaces lost internal blood volume to normalize BP.',
            tab: 'meds',
            drug: 'BloodTransfusion'
          };
        }
        return {
          done: true,
          step: 'STABILIZING',
          action: 'Internal bleed clamped & vitals rising! Hold steady...',
          why: 'Hemostasis achieved and perfusion restored!'
        };
      }
    },

    sandbox_physiology_lab: {
      story:
        'Open Physiology Lab! There is no timer or fail state here. Trigger emergencies from the 🧪 Lab tab (+ Bleed, + VFib, + Pneumo, + Airway) and watch how Tools & Meds change live ECG and vitals.',
      steps: [
        '<strong>Trigger an Event:</strong> Open <b>🧪 Lab</b> and tap <b>+ Bleed</b>, <b>+ VFib</b>, or <b>+ Pneumo</b>.',
        '<strong>Watch the Monitor:</strong> Tap <b>ECG</b> at the top to see real-time waveforms react.',
        '<strong>Practice Treatments:</strong> Try different tools & drugs without any time pressure!'
      ],
      evaluate() {
        return {
          done: true,
          step: 'SANDBOX',
          action: 'Free Practice: Trigger events in 🧪 Lab & test treatments!',
          why: 'Tip: Open 📖 Guide anytime to learn what each tool & drug does.'
        };
      }
    }
  };

  const GUIDE_DATA = {
    tools: [
      {
        title: '🩹 Tourniquet',
        tag: 'BLEEDING',
        when: 'Use when external arterial bleeding is active (bright red spurting leg wound, dropping BP).',
        how: 'Select Tourniquet → drag slider to 100% to lock windlass and stop blood loss.'
      },
      {
        title: '💨 Ambu-Bag & 🩺 Intubate',
        tag: 'AIRWAY / O2',
        when: 'Use when SpO2 < 90% or Respiratory Rate (RR) is too low.',
        how: 'Tap Squeeze Ambu rhythmically to push oxygen, or Place ET Tube to permanently secure a blocked airway.'
      },
      {
        title: '❤️ CPR (100–120 BPM)',
        tag: 'CARDIAC ARREST',
        when: 'Use immediately when HR is 0 (VFib or Asystole) to keep Brain O2 alive.',
        how: 'Tap Pump Chest in sync with the pulsing guide ring (100–120 taps/min).'
      },
      {
        title: '⚡ Defibrillator (Defib)',
        tag: 'VFIB / VTACH ONLY',
        when: 'Use ONLY for shockable rhythms (VFib / VTach). NEVER shock Asystole (flatline)!',
        how: '1. PADS → 2. JOULES (200J) → 3. CHARGE → ⚡ SHOCK.'
      },
      {
        title: '💉 14G Chest Needle',
        tag: 'PNEUMOTHORAX',
        when: 'Use when air is trapped in the chest (Tension Pneumothorax: high HR, low SpO2, collapsed lung).',
        how: 'Select Needle → tap Insert 14G Chest Needle to release trapped air.'
      },
      {
        title: '✂️ Surgical Clamp + 🩻 FAST Scan',
        tag: 'INTERNAL BLEED',
        when: 'If BP & blood volume drop with NO visible wound, use FAST Scan over abdomen first, then Surgical Clamp.',
        how: 'Scan tab → FAST → Tools tab → Clamp.'
      }
    ],
    meds: [
      {
        title: '💉 Epinephrine (1mg IV)',
        tag: 'ANAPHYLAXIS / ARREST',
        when: '1st-line for Anaphylactic Shock (opens airway + raises BP) and Asystole (with CPR).',
        how: 'Caution: >3 rapid doses in 60s can cause Epinephrine Overdose (VTach/VFib)!'
      },
      {
        title: '💊 Amiodarone (300mg)',
        tag: 'ARRHYTHMIA',
        when: 'Use after shocking VFib/VTach to stabilize heart electricity and prevent arrest relapse.',
        how: 'Give 1 dose IV once rhythm converts or during refractory VFib.'
      },
      {
        title: '🧪 Atropine (0.5mg)',
        tag: 'BRADYCARDIA',
        when: 'Use when Heart Rate is dangerously slow (< 50 BPM) due to high vagal tone.',
        how: 'Blocks vagal slowing so heart rate rises back to normal.'
      },
      {
        title: '💧 IV Saline (+500mL) & 🩸 Blood O-',
        tag: 'LOW BP / SHOCK',
        when: 'Use when BP (Sys < 95) or Blood Volume is low AFTER stopping active bleeding.',
        how: 'Blood O- restores volume & oxygen-carrying capacity faster than Saline.'
      },
      {
        title: '💉 Naloxone (Narcan)',
        tag: 'OPIOID OVERDOSE',
        when: 'Use when breathing is suppressed (very low RR, low SpO2) from opioid overdose.',
        how: 'Rapidly reverses opioid depression so patient starts breathing again.'
      },
      {
        title: '🛡️ H1 Blocker (Antihistamine)',
        tag: 'ALLERGY',
        when: 'Use alongside Epinephrine in Anaphylaxis to stop ongoing histamine release.',
        how: 'Prevents allergic shock from rebounding after Epinephrine wears off.'
      }
    ],
    abcde: [
      {
        title: '🅰️ A — Airway',
        tag: 'PRIORITY 1',
        when: 'Is the throat swollen or blocked (stridor, falling SpO2)?',
        how: 'Give Epinephrine (if allergic) + Ambu-Bag / Intubate.'
      },
      {
        title: '🅱️ B — Breathing',
        tag: 'PRIORITY 2',
        when: 'Low SpO2 (< 92%) or absent breath sounds?',
        how: 'Tension Pneumothorax → 14G Needle. Opioid low RR → Naloxone + Ambu-Bag.'
      },
      {
        title: '🅲 C — Circulation',
        tag: 'PRIORITY 3',
        when: 'Low BP (< 95) or Cardiac Arrest (HR 0)?',
        how: 'Stop bleeding first (Tourniquet / Clamp), THEN refill (IV Saline / Blood O-).'
      },
      {
        title: '⚡ Shockable vs Non-Shockable',
        tag: 'ACLS RULE',
        when: 'VFib / VTach = Chaotic electricity → SHOCK with Defib (200J) + CPR + Amiodarone.',
        how: 'Asystole (Flatline) = Zero electricity → NEVER SHOCK! Do CPR + Epinephrine.'
      }
    ]
  };

  let guidedMode = localStorage.getItem('TraumaCraft_GuidedMode') !== '0';
  window.isGuidedMode = () => guidedMode;
  let activeGuideTab = 'tools';

  const coachBar = document.getElementById('coachBar');
  const coachStepBadge = document.getElementById('coachStepBadge');
  const coachActionText = document.getElementById('coachActionText');
  const coachWhyText = document.getElementById('coachWhyText');
  const btnOpenBriefing = document.getElementById('btnOpenBriefing');
  const btnToggleGuidedMode = document.getElementById('btnToggleGuidedMode');
  const chkGuidedMode = document.getElementById('chkGuidedMode');
  const briefingModal = document.getElementById('briefingModal');
  const fieldGuideModal = document.getElementById('fieldGuideModal');

  const PAUSING_MODALS = ['briefingModal', 'fieldGuideModal', 'disclaimerModal', 'settingsModal', 'infoPrivacyModal', 'caseModal', 'proModal'];
  function syncPausedState() {
    const sim = window.icuSim;
    if (!sim) return;
    const modalIds = PAUSING_MODALS;
    const modalOpen = modalIds.some((id) => {
      const el = document.getElementById(id);
      return el && !el.classList.contains('hidden');
    });
    const menu = document.getElementById('appMenuDrawer');
    const menuOpen = !!menu && !menu.classList.contains('collapsed');
    sim.paused = modalOpen || menuOpen || Boolean(window._userPaused);
  }
  window.syncModalPausedState = syncPausedState;
  // Any panel that hides the patient stops the clock, however it was opened or closed
  const pauseObserver = new MutationObserver(syncPausedState);
  [...PAUSING_MODALS, 'appMenuDrawer'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) pauseObserver.observe(el, { attributes: true, attributeFilter: ['class'] });
  });

  // -------------------------------------------------------------------------
  // LEARNING RUN: with the coach on, a case cannot be lost until it has been completed once
  // -------------------------------------------------------------------------
  const DONE_KEY = 'TraumaCraft_CompletedCases';
  function completedCases() {
    try { return JSON.parse(localStorage.getItem(DONE_KEY) || '[]'); } catch { return []; }
  }
  function syncLearningRun() {
    const sim = window.icuSim;
    if (sim?.activeCase) sim.noFail = guidedMode && !sim.activeCase.isSandbox && !completedCases().includes(sim.activeCase.id);
  }
  window.addEventListener('icu-case-complete', (e) => {
    const { survived, id } = e.detail;
    const done = completedCases();
    if (survived && id && !done.includes(id)) localStorage.setItem(DONE_KEY, JSON.stringify([...done, id]));
  });

  /** Fluids take a few seconds to work: say so instead of asking for dose after dose. */
  function fluidWait(sim, hint) {
    const isFluid = hint.drug === 'IVSaline' || hint.drug === 'BloodTransfusion';
    const running = isFluid && sim.activeDrugs.some((d) => (d.type === 'IVSaline' || d.type === 'BloodTransfusion') && d.elapsed < 6);
    return running ? { ...hint, wait: true, action: 'Fluid is running in. Watch the BP rise…' } : hint;
  }

  // -------------------------------------------------------------------------
  // ANIMATED TUTORIAL HAND (tap / repeated tap / CPR rhythm / slider drag)
  // -------------------------------------------------------------------------
  const HAND_SVG = `
    <svg viewBox="0 0 64 88" width="64" height="88" aria-hidden="true">
      <defs>
        <linearGradient id="chGlove" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#e3f4ff"/><stop offset="1" stop-color="#a9d3ee"/>
        </linearGradient>
      </defs>
      <path d="M17 66 L50 64 L52 84 Q34 90 17 85 Z" fill="#12a7c9" stroke="#06344a" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M24 3c-4 0-7 3-7 7v30l-4-5c-3-4-8-4-10-1-2 2-1 5 0 8l10 17c3 6 8 10 15 10h9c10 0 17-7 17-17V35c0-4-3-6-6-6-2 0-4 1-5 2 0-4-3-6-6-6-2 0-4 1-5 2-1-3-3-5-6-5-1 0-2 0-2 .6V10c0-4-3-7-7-7z"
        fill="url(#chGlove)" stroke="#06344a" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M32 27v13M43 31v10M17 40v7" fill="none" stroke="#7fb4d3" stroke-width="2" stroke-linecap="round"/>
      <path d="M20.500 9.500c0-2 1.500-3.500 3.500-3.500" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  const layer = document.createElement('div');
  layer.id = 'coachLayer';
  layer.className = 'coach-layer hidden';
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = `
    <div class="coach-ring"></div>
    <div class="coach-tip"></div>
    <div class="coach-hand"><span class="coach-ripple"></span><div class="coach-hand-img">${HAND_SVG}</div></div>`;
  document.getElementById('phoneViewport')?.appendChild(layer);
  const ringEl = layer.querySelector('.coach-ring');
  const tipEl = layer.querySelector('.coach-tip');
  const handEl = layer.querySelector('.coach-hand');
  let lastTarget = null, lastCx = NaN, lastCy = NaN;

  const byId = (id) => document.getElementById(id);
  const isShown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const labelOf = (el) => (el.querySelector('.t-lbl, .s-name, .dock-tab-lbl, .rdt-lbl, .stc-label')?.textContent || el.textContent)
    .replace(/[^\p{L}\p{N}\s.()\-&+]/gu, '').replace(/\s+/g, ' ').trim();

  const GESTURES = {
    tourniquetSlider: ['drag', 'Press and slide to 100%'],
    btnCompress: ['rhythm', 'Tap in rhythm with the hand'],
    btnResusCompress: ['rhythm', 'Tap in rhythm with the hand'],
    btnSqueezeAmbu: ['repeat', 'Tap again and again to give breaths'],
    resusChargeArea: ['tap', 'Tap here to charge'],
    btnResusShock: ['tap', 'Press SHOCK'],
    btnDefibShock: ['tap', 'Press SHOCK']
  };

  /** The one control to press next for this hint in whatever workspace is open. nav = only opens something. */
  function resolveTarget(hint) {
    if (!hint || hint.done || hint.wait) return null;
    const nav = (el) => (isShown(el) ? { el, nav: true } : null);
    const act = (el) => (isShown(el) ? { el, nav: false } : null);

    if (document.body.classList.contains('resus-mode-active')) {
      const tab = (name) => document.querySelector(`.resus-dock-tab[data-rtab="${name}"]`);
      if (hint.tool === 'CPR') return act(byId('btnResusCompress')) || nav(tab('cpr'));
      if (hint.tool === 'Defib') return act(byId(hint.subBtn === 'btnDefibShock' ? 'btnResusShock' : 'resusChargeArea')) || nav(tab('defib'));
      if (hint.drug === 'Epinephrine') return act(tab('epi'));
      if (hint.drug === 'Amiodarone') return act(tab('amio'));
      return nav(byId('btnResusTools'));
    }
    const tabBtn = document.querySelector(`.dock-tab[data-tab="${hint.tab}"]`);
    if (tabBtn && !tabBtn.classList.contains('active')) return nav(tabBtn);
    if (hint.scan) return act(document.querySelector(`.scan-thumb-card[data-scan="${hint.scan}"]`));
    if (hint.tool) return act(byId(hint.subBtn)) || nav(document.querySelector(`.tool-btn[data-tool="${hint.tool}"]`));
    if (hint.drug) return act(document.querySelector(`.drug-btn[data-drug="${hint.drug}"]`));
    return null;
  }

  function clearSpotlight() {
    layer.classList.add('hidden');
    lastTarget = null;
  }

  const PANELS = '.context-panel, .bottom-action-dock, .resus-defib-panel, .resus-cpr-panel, .resus-rhythm-strip, .resus-bottom-dock, .scan-thumb-strip';

  function applySpotlight(hint) {
    const covered = [...document.querySelectorAll('.modal-backdrop, .menu-backdrop')].some((m) => !m.classList.contains('hidden'));
    const target = guidedMode && !covered ? resolveTarget(hint) : null;
    if (!target) { clearSpotlight(); return; }

    const { el } = target;
    if (el !== lastTarget) {
      lastTarget = el;
      if (el.closest('.dock-pane')) el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
    const vr = byId('phoneViewport').getBoundingClientRect(), r = el.getBoundingClientRect();
    const cx = r.left - vr.left + r.width / 2, cy = r.top - vr.top + r.height / 2;
    // Never point while the button is still sliding: the finger would rest on its neighbour (a different drug!)
    const moving = Math.abs(cx - lastCx) > 1.5 || Math.abs(cy - lastCy) > 1.5;
    lastCx = cx; lastCy = cy;
    if (moving || cx < 0 || cx > vr.width) { layer.classList.add('hidden'); return; }

    const [gesture, tip] = GESTURES[el.id] || ['tap', `${target.nav ? 'Tap' : 'Give'} ${labelOf(el)}`];
    layer.classList.remove('hidden');
    layer.classList.toggle('dimmed', !!window.icuSim?.noFail && gesture === 'tap');
    if (handEl.dataset.gesture !== gesture) handEl.dataset.gesture = gesture;

    const pad = 5;
    ringEl.style.cssText = `left:${r.left - vr.left - pad}px;top:${r.top - vr.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px`;

    if (gesture === 'drag') {
      const from = r.left - vr.left + 10 + (r.width - 20) * (Number(el.value) / 100);
      handEl.style.left = `${from}px`;
      handEl.style.setProperty('--drag', `${Math.max(0, r.right - vr.left - 10 - from)}px`);
    } else {
      handEl.style.left = `${cx + r.width * 0.24}px`; // right of centre, so the button's label stays readable
    }
    // Keep the button's own name readable: the fingertip lands in the lower part of tall buttons
    handEl.style.top = `${gesture === 'drag' ? cy : Math.min(vr.height - 40, cy + r.height * 0.12)}px`;

    // The tip floats above every open panel, so it never covers a control
    tipEl.textContent = target.nav || GESTURES[el.id] || hint.drug ? tip : `Tap ${labelOf(el)}`;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let top;
    if (cy < vr.height * 0.3) top = r.bottom - vr.top + 74;
    else {
      const tops = [...document.querySelectorAll(PANELS)].filter(isShown).map((p) => p.getBoundingClientRect().top - vr.top);
      top = Math.min(r.top - vr.top, ...tops) - h - 14;
    }
    const left = Math.max(8, Math.min(vr.width - w - 8, cx - w / 2));
    tipEl.style.left = `${left}px`;
    tipEl.style.top = `${top}px`;
    tipEl.style.setProperty('--arrow', `${Math.max(16, Math.min(w - 16, cx - left))}px`);
  }

  function updateGuidedUI() {
    if (btnToggleGuidedMode) {
      btnToggleGuidedMode.textContent = guidedMode
        ? '🎓 Guided Mode: ON (Fresher)'
        : '🩺 Guided Mode: OFF (Pro)';
    }
    if (btnOpenBriefing) {
      btnOpenBriefing.classList.toggle('pro-off', !guidedMode);
    }
    if (chkGuidedMode) chkGuidedMode.checked = guidedMode;
    if (coachBar) coachBar.classList.toggle('hidden', !guidedMode);
    if (!guidedMode) { clearSpotlight(); document.body.classList.remove('coach-visible'); }
    localStorage.setItem('TraumaCraft_GuidedMode', guidedMode ? '1' : '0');
    syncLearningRun();
  }

  function openBriefingForCase(c) {
    if (!c || !briefingModal) return;
    const guide = CASE_GUIDES[c.id];
    document.getElementById('briefingCaseBadge').textContent = `CASE 0${c.num} • MISSION BRIEFING`;
    document.getElementById('briefingTitle').textContent = c.title;
    document.getElementById('briefingStory').textContent = guide ? guide.story : c.subtitle;

    const list = document.getElementById('briefingStepsList');
    const safeTag = document.getElementById('briefingSafeTag');
    if (safeTag) safeTag.textContent = window.icuSim?.noFail ? '🛡 PRACTICE: PATIENT CAN’T DIE' : '⏸ TIMER PAUSED';
    list.innerHTML = '';
    const steps = guide ? guide.steps : [c.learning || 'Assess vitals and stabilize the patient.'];
    steps.forEach((html) => {
      const li = document.createElement('li');
      li.innerHTML = html;
      list.appendChild(li);
    });

    briefingModal.classList.remove('hidden');
    syncPausedState();
  }

  function renderFieldGuideTab(tabKey) {
    activeGuideTab = tabKey;
    document.querySelectorAll('.guide-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.gtab === tabKey);
    });
    const area = document.getElementById('guideContentArea');
    if (!area) return;
    area.innerHTML = '';
    (GUIDE_DATA[tabKey] || []).forEach((item) => {
      const card = document.createElement('div');
      card.className = 'guide-item';
      card.innerHTML = `
        <div class="guide-item-head">
          <span class="guide-item-title">${item.title}</span>
          <span class="guide-item-tag">${item.tag}</span>
        </div>
        <p><strong>When:</strong> ${item.when}</p>
        <p><strong>How:</strong> ${item.how}</p>
      `;
      area.appendChild(card);
    });
  }

  function openFieldGuide() {
    renderFieldGuideTab(activeGuideTab);
    if (fieldGuideModal) fieldGuideModal.classList.remove('hidden');
    syncPausedState();
  }

  // Wire buttons
  btnOpenBriefing?.addEventListener('click', () => {
    const sim = window.icuSim;
    if (sim?.activeCase) openBriefingForCase(sim.activeCase);
  });

  document.getElementById('btnMenuBriefing')?.addEventListener('click', () => {
    document.getElementById('btnCloseMenu')?.click();
    const sim = window.icuSim;
    if (sim?.activeCase) openBriefingForCase(sim.activeCase);
  });

  document.getElementById('btnMenuFieldGuide')?.addEventListener('click', () => {
    document.getElementById('btnCloseMenu')?.click();
    openFieldGuide();
  });

  document.getElementById('btnCoachManual')?.addEventListener('click', openFieldGuide);
  document.getElementById('btnOpenFieldGuideFromBriefing')?.addEventListener('click', openFieldGuide);

  document.getElementById('btnCloseFieldGuide')?.addEventListener('click', () => {
    fieldGuideModal?.classList.add('hidden');
    syncPausedState();
  });

  document.getElementById('btnStartMission')?.addEventListener('click', () => {
    briefingModal?.classList.add('hidden');
    syncPausedState();
  });

  chkGuidedMode?.addEventListener('change', (e) => {
    guidedMode = !!e.target.checked;
    updateGuidedUI();
  });

  btnToggleGuidedMode?.addEventListener('click', () => {
    guidedMode = !guidedMode;
    updateGuidedUI();
  });

  document.querySelectorAll('.guide-tab').forEach((btn) => {
    btn.addEventListener('click', () => renderFieldGuideTab(btn.dataset.gtab));
  });

  let currentHint = null;
  document.getElementById('btnCoachFocus')?.addEventListener('click', () => {
    const t = currentHint && resolveTarget(currentHint);
    // Navigation steps are done for the player; treatments stay in their own hands.
    if (t?.nav) t.el.click();
  });

  // React whenever a case loads
  window.addEventListener('icu-case-loaded', (e) => {
    const c = e.detail;
    syncLearningRun();
    if (guidedMode && c) {
      openBriefingForCase(c);
    }
  });

  // Live coach evaluation loop (5 Hz — lightweight & responsive)
  setInterval(() => {
    const sim = window.icuSim;
    if (!sim || !sim.activeCase || !coachBar) return;

    if (!guidedMode || sim.outcome !== 'Active') {
      coachBar.classList.add('hidden');
      document.body.classList.remove('coach-visible');
      clearSpotlight();
      return;
    }

    coachBar.classList.remove('hidden');
    const guide = CASE_GUIDES[sim.activeCase.id];
    if (!guide) return;

    const isCardiacCase = sim.activeCase.id === 'case_03_vfib';
    const inArrest = sim.isArrest || sim.rhythm === 'VTach';
    const hint = inArrest && !isCardiacCase && !sim.activeCase.isSandbox ? { ...arrestHint(sim), step: 'EMERGENCY' } : fluidWait(sim, guide.evaluate(sim));
    currentHint = hint;

    document.body.classList.add('coach-visible');
    coachStepBadge.textContent = hint.step || 'GUIDE';
    coachActionText.textContent = hint.action || '';
    coachWhyText.textContent = hint.why || '';
    coachBar.classList.toggle('is-done', !!hint.done);

    applySpotlight(hint);
  }, 200);

  // Initial sync if case 0 already loaded before coach.js ran
  updateGuidedUI();
  if (window.icuSim?.activeCase && guidedMode) {
    openBriefingForCase(window.icuSim.activeCase);
  }
})();
