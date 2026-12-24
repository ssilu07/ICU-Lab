/**
 * ICU Lab — Fresher Academy & Live Step-by-Step Coach
 * Turns complex ER simulation into a guided, beginner-friendly learning game:
 *  1. Pre-Level Mission Briefing (pauses timer, explains patient story & 3-step plan)
 *  2. Live Step-by-Step Coach Bar + UI Spotlight Pulse (guides exact next tool/drug)
 *  3. Pocket Field Manual (Tools, Meds, ABCDE & ECG cheat sheet)
 *  4. Guided Mode (Fresher) <-> Pro Mode toggle
 */
(function () {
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
            walkthrough: true,
            step: 'STEP 1/3',
            action: 'Tap Tools → Tourniquet & drag slider to 100%',
            why: 'Why: Arterial leg bleed is draining blood volume & crashing BP.',
            tab: 'tools',
            tabTip: '👇 Tap Tools',
            tool: 'Tourniquet',
            toolTip: '👇 Tap Tourniquet',
            subBtn: 'tourniquetSlider',
            subTip: '👇 Drag to 100%'
          };
        }
        if (sim.pneumo > 0.1) {
          return {
            walkthrough: true,
            step: 'STEP 2/3',
            action: 'Tap Tools → Needle → Insert 14G Chest Needle',
            why: 'Why: Trapped chest air (Tension Pneumothorax) is crushing the lung & dropping SpO2.',
            tab: 'tools',
            tabTip: '👇 Tap Tools',
            tool: 'Needle',
            toolTip: '👇 Tap Needle',
            subBtn: 'btnInsertNeedle',
            subTip: '👇 Tap to Insert'
          };
        }
        if (sim.sys < 95 || sim.vol < 4100) {
          const needBlood = sim.vol < 3800;
          return {
            walkthrough: true,
            step: 'STEP 3/3',
            action: 'Tap Meds → IV Saline (or Blood O-) to raise BP',
            why: 'Why: Bleeding stopped! Now refill lost circulation so BP reaches >95 mmHg.',
            tab: 'meds',
            tabTip: '👇 Tap Meds',
            drug: needBlood ? 'BloodTransfusion' : 'IVSaline',
            drugTip: needBlood ? '👇 Tap Blood O-' : '👇 Tap IV Saline'
          };
        }
        if (sim.spo2 < 92) {
          return {
            walkthrough: true,
            step: 'BONUS',
            action: 'Tap Tools → Ambu-Bag → Squeeze Ambu to boost SpO2',
            why: 'Why: Gives extra oxygen breaths while lungs recover.',
            tab: 'tools',
            tabTip: '👇 Tap Tools',
            tool: 'AmbuBag',
            toolTip: '👇 Tap Ambu-Bag',
            subBtn: 'btnSqueezeAmbu',
            subTip: '👇 Tap Squeeze Ambu'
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
        '22-year-old ate peanuts and went into severe allergic shock (Anaphylaxis). Her throat is swelling shut (low SpO2) and her blood vessels widened suddenly, crashing Blood Pressure to 65/40.',
      steps: [
        '<strong>Open Airway & Boost BP:</strong> Open <b>💉 Meds → 💉 Epinephrine</b> (1st-line lifesaver for anaphylaxis!).',
        '<strong>Help Her Breathe:</strong> Open <b>🧰 Tools → 💨 Ambu-Bag</b> (squeeze) or <b>🩺 Intubate</b> if SpO2 stays low.',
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
            tool: 'AmbuBag'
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
        '<strong>Keep Brain Alive:</strong> Open <b>🧰 Tools → ❤️ CPR</b> and tap <b>PUMP CHEST</b> at 100–120 BPM (follow the pulsing ring).',
        '<strong>Reset Heart Rhythm:</strong> Open <b>🧰 Tools → ⚡ Defib</b> → <b>1. PADS</b> → <b>3. CHARGE</b> → <b>⚡ SHOCK</b>.',
        '<strong>Prevent Relapse:</strong> Open <b>💉 Meds → 💊 Amiodarone</b> after shock to keep rhythm stable.'
      ],
      evaluate(sim) {
        if (sim.isArrest || sim.rhythm === 'VTach') {
          if (!sim.isCPRActive && sim.brainO2 < 78) {
            return {
              step: 'STEP 1/3',
              action: 'Tap Tools → CPR & pump at 100–120 BPM!',
              why: 'Why: Brain O2 is dropping! CPR pumps blood to the brain until you shock.',
              tab: 'tools',
              tool: 'CPR'
            };
          }
          const defib = window.getDefibState ? window.getDefibState() : { paddlesPlaced: false, isCharged: false };
          let subBtn = 'btnDefibPaddles';
          let act = 'Tap Tools → Defib → 1. PADS → 3. CHARGE → ⚡ SHOCK';
          if (defib.paddlesPlaced && !defib.isCharged) {
            subBtn = 'btnDefibCharge';
            act = 'Defib: Tap 3. CHARGE to 200J!';
          } else if (defib.paddlesPlaced && defib.isCharged) {
            subBtn = 'btnDefibShock';
            act = 'Defib READY: Tap ⚡ SHOCK now!';
          }
          return {
            step: 'STEP 2/3',
            action: act,
            why: 'Why: VFib is a shockable rhythm — a 200J shock resets chaotic heart electricity.',
            tab: 'tools',
            tool: 'Defib',
            subBtn
          };
        }
        if (sim.instab > 0.25 && !sim.activeDrugs.some((d) => d.type === 'Amiodarone')) {
          return {
            step: 'STEP 3/3',
            action: 'Tap Meds → Amiodarone (300mg) to stabilize rhythm',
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
        if (sim.rhythm === 'Asystole') {
          if (!sim.activeDrugs.some((d) => d.type === 'Epinephrine')) {
            return {
              step: 'ALERT',
              action: 'Flatline! Give Meds → Epinephrine (NO Shock!)',
              why: 'Why: Asystole is non-shockable — only CPR + Epinephrine can restart it.',
              tab: 'meds',
              drug: 'Epinephrine'
            };
          }
          return {
            step: 'ALERT',
            action: 'Flatline! Tap Tools → CPR & pump 100–120 BPM!',
            why: 'Why: CPR + Epinephrine together restart a flatlined heart.',
            tab: 'tools',
            tool: 'CPR'
          };
        }
        if (sim.spo2 < 90) {
          return {
            step: 'STEP 2/3',
            action: 'Tap Tools → Ambu-Bag & squeeze to raise SpO2 > 92%',
            why: 'Why: Delivers oxygen directly into the lungs while Naloxone kicks in.',
            tab: 'tools',
            tool: 'AmbuBag'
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
        '<strong>Find Hidden Bleed:</strong> Open <b>🩻 Scan → 🩻 FAST Scan</b> and drag across the patient’s abdomen.',
        '<strong>Stop Internal Bleed:</strong> Open <b>🧰 Tools → ✂️ Clamp</b> and apply Surgical Clamp.',
        '<strong>Fix Slow HR & Blood Loss:</strong> Give <b>💉 Meds → 🧪 Atropine</b> (raises HR) + <b>🩸 Blood O-</b> (restores BP).'
      ],
      evaluate(sim) {
        if (!sim.hasUSDiag) {
          return {
            step: 'STEP 1/4',
            action: 'Tap Scan → FAST Scan & drag over abdomen!',
            why: 'Why: No external wound is visible — ultrasound finds the ruptured spleen.',
            tab: 'scan',
            tool: 'Scanner'
          };
        }
        if (sim.intBleed > 0.5) {
          return {
            step: 'STEP 2/4',
            action: 'Tap Tools → Clamp → Apply Surgical Clamp',
            why: 'Why: Seals internal splenic bleeding before blood volume runs dry.',
            tab: 'tools',
            tool: 'Clamp'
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
        how: 'Scan tab → FAST Scan (drag over belly) → Tools tab → Clamp.'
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

  let guidedMode = true;
  let activeGuideTab = 'tools';
  let lastSpotlightKey = '';

  const coachBar = document.getElementById('coachBar');
  const coachStepBadge = document.getElementById('coachStepBadge');
  const coachActionText = document.getElementById('coachActionText');
  const coachWhyText = document.getElementById('coachWhyText');
  const btnOpenBriefing = document.getElementById('btnOpenBriefing');
  const btnToggleGuidedMode = document.getElementById('btnToggleGuidedMode');
  const chkGuidedMode = document.getElementById('chkGuidedMode');
  const briefingModal = document.getElementById('briefingModal');
  const fieldGuideModal = document.getElementById('fieldGuideModal');

  function syncPausedState() {
    const sim = window.icuSim;
    if (!sim) return;
    const modalIds = ['briefingModal', 'fieldGuideModal', 'disclaimerModal', 'settingsModal', 'infoPrivacyModal'];
    const modalOpen = modalIds.some((id) => {
      const el = document.getElementById(id);
      return el && !el.classList.contains('hidden');
    });
    sim.paused = modalOpen || Boolean(window._userPaused);
  }
  window.syncModalPausedState = syncPausedState;

  let lastWalkthroughTarget = null;
  let pointerBadgeEl = null;

  function ensurePointerBadge() {
    if (pointerBadgeEl) return pointerBadgeEl;
    const viewport = document.getElementById('phoneViewport');
    if (!viewport) return null;
    pointerBadgeEl = document.createElement('div');
    pointerBadgeEl.id = 'coachPointerBadge';
    pointerBadgeEl.className = 'coach-pointer-badge hidden';
    viewport.appendChild(pointerBadgeEl);
    return pointerBadgeEl;
  }

  function hidePointerBadge() {
    if (pointerBadgeEl) pointerBadgeEl.classList.add('hidden');
  }

  function isElementVisible(el) {
    if (!el) return false;
    let cur = el;
    while (cur && cur !== document.body) {
      if (cur.classList && cur.classList.contains('hidden')) return false;
      cur = cur.parentElement;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function positionPointerBadge(targetEl, tipText) {
    const badge = ensurePointerBadge();
    const viewport = document.getElementById('phoneViewport');
    if (!badge || !viewport || !targetEl) return;

    const vr = viewport.getBoundingClientRect();
    const tr = targetEl.getBoundingClientRect();
    const centerX = tr.left + tr.width * 0.5;
    if (tr.width <= 0 || tr.height <= 0 || centerX < vr.left + 8 || centerX > vr.right - 8) {
      badge.classList.add('hidden');
      return;
    }

    badge.textContent = tipText || '👇 Tap here';
    badge.classList.remove('hidden');

    const bw = badge.offsetWidth || 120;
    const bh = badge.offsetHeight || 28;
    let left = tr.left - vr.left + tr.width * 0.5 - bw * 0.5;
    left = Math.max(8, Math.min(vr.width - bw - 8, left));
    let top = tr.top - vr.top - bh - 10;
    if (top < 8) top = tr.bottom - vr.top + 8;

    badge.style.left = `${Math.round(left)}px`;
    badge.style.top = `${Math.round(top)}px`;
  }

  function clearSpotlight() {
    document.querySelectorAll('.coach-pulse').forEach((el) => el.classList.remove('coach-pulse'));
    document.querySelectorAll('.coach-dotted-target').forEach((el) => el.classList.remove('coach-dotted-target'));
    hidePointerBadge();
  }

  function applySpotlight(hint) {
    clearSpotlight();
    if (!guidedMode || !hint || hint.done) {
      lastWalkthroughTarget = null;
      return;
    }

    // Case 01 Interactive Dotted Walkthrough: highlights the exact single next control
    if (hint.walkthrough) {
      const hasOpenModal = Array.from(document.querySelectorAll('.modal-backdrop'))
        .some((m) => !m.classList.contains('hidden'));
      if (hasOpenModal) {
        hidePointerBadge();
        return;
      }

      let target = null;
      let tip = '👇 Tap here';

      const tabBtn = hint.tab ? document.querySelector(`.dock-tab[data-tab="${hint.tab}"]`) : null;
      const subEl = hint.subBtn ? document.getElementById(hint.subBtn) : null;

      if (tabBtn && !tabBtn.classList.contains('active')) {
        target = tabBtn;
        tip = hint.tabTip || '👇 Tap tab';
      } else if (subEl && isElementVisible(subEl)) {
        target = subEl;
        tip = hint.subTip || '👇 Tap here';
      } else if (hint.tool) {
        target = document.querySelector(`.tool-btn[data-tool="${hint.tool}"]`);
        tip = hint.toolTip || '👇 Select tool';
      } else if (hint.drug) {
        target = document.querySelector(`.drug-btn[data-drug="${hint.drug}"]`);
        tip = hint.drugTip || '👇 Give med';
      }

      if (target) {
        if (target !== lastWalkthroughTarget) {
          lastWalkthroughTarget = target;
          if (target.closest('.dock-pane')) {
            target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
          }
        }
        target.classList.add('coach-dotted-target');
        positionPointerBadge(target, tip);
      } else {
        lastWalkthroughTarget = null;
      }
      return;
    }

    lastWalkthroughTarget = null;

    if (hint.tab) {
      const tabBtn = document.querySelector(`.dock-tab[data-tab="${hint.tab}"]`);
      if (tabBtn && !tabBtn.classList.contains('active')) {
        tabBtn.classList.add('coach-pulse');
      }
    }
    if (hint.tool) {
      const toolBtn = document.querySelector(`.tool-btn[data-tool="${hint.tool}"]`);
      if (toolBtn) toolBtn.classList.add('coach-pulse');
    }
    if (hint.drug) {
      const drugBtn = document.querySelector(`.drug-btn[data-drug="${hint.drug}"]`);
      if (drugBtn) drugBtn.classList.add('coach-pulse');
    }
    if (hint.subBtn) {
      const subEl = document.getElementById(hint.subBtn);
      if (subEl) subEl.classList.add('coach-pulse');
    }
  }

  function switchDockTab(tabName) {
    const tabBtn = document.querySelector(`.dock-tab[data-tab="${tabName}"]`);
    if (tabBtn) tabBtn.click();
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
    if (!guidedMode) clearSpotlight();
  }

  function openBriefingForCase(c) {
    if (!c || !briefingModal) return;
    const guide = CASE_GUIDES[c.id];
    document.getElementById('briefingCaseBadge').textContent = `CASE 0${c.num} • MISSION BRIEFING`;
    document.getElementById('briefingTitle').textContent = c.title;
    document.getElementById('briefingStory').textContent = guide ? guide.story : c.subtitle;

    const list = document.getElementById('briefingStepsList');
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
    if (!currentHint) return;
    if (currentHint.tab) switchDockTab(currentHint.tab);
    if (currentHint.tool) {
      const btn = document.querySelector(`.tool-btn[data-tool="${currentHint.tool}"]`);
      if (btn && !btn.classList.contains('active')) btn.click();
    }
  });

  // React whenever a case loads
  window.addEventListener('icu-case-loaded', (e) => {
    const c = e.detail;
    lastSpotlightKey = '';
    if (guidedMode && c && !document.body.classList.contains('resus-mode-active')) {
      openBriefingForCase(c);
    }
  });

  // Live coach evaluation loop (5 Hz — lightweight & responsive)
  setInterval(() => {
    const sim = window.icuSim;
    if (!sim || !sim.activeCase || !coachBar) return;

    if (!guidedMode || sim.outcome !== 'Active') {
      coachBar.classList.add('hidden');
      clearSpotlight();
      return;
    }

    coachBar.classList.remove('hidden');
    const guide = CASE_GUIDES[sim.activeCase.id];
    if (!guide) return;

    const hint = guide.evaluate(sim);
    currentHint = hint;

    coachStepBadge.textContent = hint.step || 'GUIDE';
    coachActionText.textContent = hint.action || '';
    coachWhyText.textContent = hint.why || '';
    coachBar.classList.toggle('is-done', !!hint.done);

    const key = `${hint.tab || ''}|${hint.tool || ''}|${hint.drug || ''}|${hint.subBtn || ''}|${!!hint.done}`;
    if (key !== lastSpotlightKey) {
      lastSpotlightKey = key;
      applySpotlight(hint);
    } else {
      // Keep tab pulse synced if user switches tabs manually
      applySpotlight(hint);
    }
  }, 200);

  // Initial sync if case 0 already loaded before coach.js ran
  updateGuidedUI();
  if (window.icuSim?.activeCase && guidedMode && !document.body.classList.contains('resus-mode-active')) {
    openBriefingForCase(window.icuSim.activeCase);
  }
})();
