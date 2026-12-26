/**
 * TraumaCraft: Real-Time Human Physiology, Pharmacology, Audio Synth & Case Engine
 * 1:1 WebGL preview port of the Unity C# architecture (com.royals.iculab).
 */

const _globalScope = typeof window !== 'undefined' ? window : globalThis;

_globalScope.TraumaCases = [
  {
    id: 'case_01_motorcycle', num: 1, title: 'Highway Motorcycle Crash',
    subtitle: 'Hemorrhagic Shock + Tension Pneumothorax', isPro: false, isSandbox: false,
    hr: 132, sys: 80, dia: 50, vol: 3550, spo2: 82, rr: 28, temp: 36.4, rhythm: 'SinusTachycardia',
    extBleed: 26, intBleed: 0, pneumo: 0.85, airway: 0, anaphylaxis: 0, opioid: 0, vagal: 0, instab: 0,
    reqZeroExtBleed: true, reqZeroIntBleed: false, reqPneumoClear: true, reqUSDiag: false, targetSec: 65,
    learning: 'Controlling arterial hemorrhage with a Tourniquet stops intravascular volume loss, while 2nd ICS Needle Decompression evacuates trapped intrathoracic air, restoring venous return and SpO2. IV Saline restores preload and normalizes BP.'
  },
  {
    id: 'case_02_anaphylaxis', num: 2, title: 'Restaurant Peanut Allergy',
    subtitle: 'Severe Anaphylactic Shock', isPro: false, isSandbox: false,
    hr: 136, sys: 65, dia: 40, vol: 4700, spo2: 79, rr: 26, temp: 37.0, rhythm: 'SinusTachycardia',
    extBleed: 0, intBleed: 0, pneumo: 0, airway: 0.78, anaphylaxis: 0.90, opioid: 0, vagal: 0, instab: 0,
    reqZeroExtBleed: false, reqZeroIntBleed: false, reqPneumoClear: false, reqUSDiag: false, targetSec: 60,
    learning: 'Why Epinephrine worked: α1 vasoconstriction reverses distributive hypotension immediately, while β2 agonism dilates constricted airways and halts histamine release. Airway ventilation + IV fluids restore SpO2 and perfusion.'
  },
  {
    id: 'case_03_vfib', num: 3, title: 'Sudden Gym Collapse',
    subtitle: 'Ventricular Fibrillation Cardiac Arrest', isPro: false, isSandbox: false,
    hr: 0, sys: 0, dia: 0, vol: 5000, spo2: 86, rr: 0, temp: 37.2, rhythm: 'VFib',
    extBleed: 0, intBleed: 0, pneumo: 0, airway: 0, anaphylaxis: 0, opioid: 0, vagal: 0, instab: 0.72,
    reqZeroExtBleed: false, reqZeroIntBleed: false, reqPneumoClear: false, reqUSDiag: false, targetSec: 75,
    learning: 'Why Defibrillation + Amiodarone worked: High-quality 100–120 BPM CPR preserves cerebral O2 until a 200J biphasic shock depolarizes chaotic ventricular myocardium. Amiodarone stabilizes sodium/potassium channels to prevent VFib relapse.'
  },
  {
    id: 'case_04_overdose', num: 4, title: 'Midnight Overdose',
    subtitle: 'Opioid Respiratory Depression → Asystole', isPro: true, isSandbox: false,
    hr: 44, sys: 74, dia: 42, vol: 4950, spo2: 62, rr: 4, temp: 36.2, rhythm: 'SinusBradycardia',
    extBleed: 0, intBleed: 0, pneumo: 0, airway: 0.25, anaphylaxis: 0, opioid: 0.95, vagal: 0.4, instab: 0,
    reqZeroExtBleed: false, reqZeroIntBleed: false, reqPneumoClear: false, reqUSDiag: false, targetSec: 80,
    learning: 'Why Asystole shouldn’t be shocked: Flatline has zero electrical activity to reset — shocking wastes precious perfusion time. Naloxone reverses opioid μ-receptor respiratory arrest while CPR + Epinephrine restore myocardial excitability.'
  },
  {
    id: 'case_05_fall', num: 5, title: 'Construction Site Fall',
    subtitle: 'Internal Abdominal Bleed + Neurogenic Bradycardia', isPro: true, isSandbox: false,
    hr: 38, sys: 76, dia: 44, vol: 3700, spo2: 92, rr: 18, temp: 36.5, rhythm: 'SinusBradycardia',
    extBleed: 0, intBleed: 24, pneumo: 0, airway: 0, anaphylaxis: 0, opioid: 0, vagal: 0.92, instab: 0,
    reqZeroExtBleed: false, reqZeroIntBleed: true, reqPneumoClear: false, reqUSDiag: true, targetSec: 85,
    learning: 'FAST Ultrasound scanning rapidly locates occult splenic hemorrhage. Surgical Clamping stops internal exsanguination, O-Negative Blood restores volume, and Atropine blocks unopposed vagal bradycardia.'
  },
  {
    id: 'sandbox_physiology_lab', num: 6, title: 'Physiology Lab (Sandbox)',
    subtitle: 'Open Real-Time Human Physiology Simulator', isPro: true, isSandbox: true,
    hr: 76, sys: 120, dia: 78, vol: 5000, spo2: 98, rr: 16, temp: 37.0, rhythm: 'NormalSinus',
    extBleed: 0, intBleed: 0, pneumo: 0, airway: 0, anaphylaxis: 0, opioid: 0, vagal: 0, instab: 0,
    reqZeroExtBleed: false, reqZeroIntBleed: false, reqPneumoClear: false, reqUSDiag: false, targetSec: 999,
    learning: 'Sandbox Mode: Experiment freely with pharmacology, cardiac arrhythmias, and emergency procedures.'
  }
];

class MedicalAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.enabled = true;
    this.volume = 0.85;
    this.flatlineOsc = null;
    this.flatlineGain = null;
    this.chargeOsc = null;
    this.chargeGain = null;
  }

  ensureContext() {
    if (!this.enabled) return false;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  getOut() {
    return this.masterGain || this.ctx.destination;
  }

  setVolume(vol01) {
    this.volume = Math.max(0, Math.min(1, Number(vol01) || 0));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  playECGBeep(spo2) {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const norm = Math.max(0, Math.min(1, (spo2 - 55) / 45));
    osc.frequency.setValueAtTime(520 + norm * 480, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain).connect(this.getOut());
    osc.start(now);
    osc.stop(now + 0.095);
  }

  setFlatline(active) {
    if (!active || !this.enabled) {
      if (this.flatlineGain && this.ctx) {
        this.flatlineGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      }
      return;
    }
    if (!this.ensureContext()) return;
    if (!this.flatlineOsc) {
      this.flatlineOsc = this.ctx.createOscillator();
      this.flatlineGain = this.ctx.createGain();
      this.flatlineOsc.frequency.value = 2000;
      this.flatlineGain.gain.value = 0.0001;
      this.flatlineOsc.connect(this.flatlineGain).connect(this.getOut());
      this.flatlineOsc.start();
    }
    this.flatlineGain.gain.setTargetAtTime(0.06, this.ctx.currentTime, 0.05);
  }

  playDoubleAlarm() {
    if (!this.ensureContext()) return;
    [0, 0.16].forEach((offset, i) => {
      const t = this.ctx.currentTime + offset;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i === 0 ? 880 : 1120, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain).connect(this.getOut());
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  setDefibCharge(active, progress01) {
    if (!active || !this.enabled) {
      if (this.chargeGain && this.ctx) this.chargeGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
      return;
    }
    if (!this.ensureContext()) return;
    if (!this.chargeOsc) {
      this.chargeOsc = this.ctx.createOscillator();
      this.chargeGain = this.ctx.createGain();
      this.chargeOsc.type = 'sawtooth';
      this.chargeGain.gain.value = 0.0001;
      this.chargeOsc.connect(this.chargeGain).connect(this.getOut());
      this.chargeOsc.start();
    }
    this.chargeOsc.frequency.setTargetAtTime(420 + progress01 * 1080, this.ctx.currentTime, 0.04);
    this.chargeGain.gain.setTargetAtTime(0.055, this.ctx.currentTime, 0.03);
  }

  playDefibShock() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.25);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain).connect(this.getOut());
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playNoiseBurst(durationSec, highFreq) {
    if (!this.ensureContext()) return;
    const len = Math.floor(this.ctx.sampleRate * durationSec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = highFreq ? Math.pow(1 - i / len, 1.8) : Math.sin((i / len) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * 0.45;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = highFreq ? 'highpass' : 'lowpass';
    filter.frequency.value = highFreq ? 2400 : 800;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.22;
    src.connect(filter).connect(gain).connect(this.getOut());
    src.start();
  }

  playCPRThud(optimal) {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(optimal ? 155 : 110, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.11);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(this.getOut());
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playTourniquetClick() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1650, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.06);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(this.getOut());
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playWarningBuzzer() {
    if (!this.ensureContext()) return;
    [0, 0.28].forEach((offset) => {
      const t = this.ctx.currentTime + offset;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(165, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain).connect(this.getOut());
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  playStabilizedChime() {
    if (!this.ensureContext()) return;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const t = this.ctx.currentTime + idx * 0.13;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain).connect(this.getOut());
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  playSyringePush() {
    this.playNoiseBurst(0.18, false);
  }
}

class PhysiologySimulation {
  constructor(audio) {
    this.audio = audio || {
      playECGBeep() {},
      setFlatline() {},
      playDoubleAlarm() {},
      setDefibCharge() {},
      playDefibShock() {},
      playNoiseBurst() {},
      playCPRThud() {},
      playTourniquetClick() {},
      playWarningBuzzer() {},
      playStabilizedChime() {},
      playSyringePush() {}
    };
    this.activeDrugs = [];
    this.epiTimestamps = [];
    this.onToast = null;
    this.onCaseComplete = null;
    this.onHeartbeat = null;
    this.onDrugAdministered = null;
    this.resetToHealthy();
  }

  static clampFinite(val, min, max, fallback = min) {
    if (!Number.isFinite(val)) return fallback;
    return Math.max(min, Math.min(max, val));
  }

  resetToHealthy() {
    this.hr = 76; this.sys = 120; this.dia = 78; this.vol = 5000;
    this.spo2 = 98; this.rr = 16; this.temp = 37.0; this.brainO2 = 100;
    this.rhythm = 'NormalSinus'; this.outcome = 'Active'; this.paused = false;
    this.extBleed = 0; this.intBleed = 0; this.pneumo = 0; this.airway = 0;
    this.anaphylaxis = 0; this.opioid = 0; this.vagal = 0; this.instab = 0;
    this.isIntubated = false; this.isO2On = false; this.isTourniquet = false;
    this.isIntClamped = false; this.hasUSDiag = false;
    this.activeDrugs = []; this.epiTimestamps = [];
    this.cprQuality = 0; this.timeSinceCPR = 10; this.cprBoostBP = 0; this.cprDepthVis = 0; this.cprPulseSpike = 0;
    this.manualVentBoost = 0; this.manualChestVis = 0;
    this.heartbeatTimer = 0; this.alarmTimer = 0; this.breathPhase = 0;
    this.hypoxiaTimer = 0; this.hypovolemiaTimer = 0; this.relapseTimer = 0; this.asystoleConv = 0;
    this.elapsed = 0; this.stableHold = 0; this.mistakes = 0;
    this.initialExtBleed = 0;
    this.cprCount = 0;     // compressions since the case began / last successful shock
    this.noFail = false;   // learning run: injuries stay real, but the patient cannot die
  }

  loadCase(c) {
    this.resetToHealthy();
    this.activeCase = c;
    this.hr = c.hr; this.sys = c.sys; this.dia = c.dia; this.vol = c.vol;
    this.spo2 = c.spo2; this.rr = c.rr; this.temp = c.temp; this.rhythm = c.rhythm;
    this.extBleed = c.extBleed; this.initialExtBleed = c.extBleed;
    this.intBleed = c.intBleed; this.pneumo = c.pneumo; this.airway = c.airway;
    this.anaphylaxis = c.anaphylaxis; this.opioid = c.opioid; this.vagal = c.vagal; this.instab = c.instab;
  }

  get isArrest() { return this.rhythm === 'VFib' || this.rhythm === 'Asystole'; }
  get map() { return this.dia + (this.sys - this.dia) / 3; }
  get isCritical() { return this.isArrest || this.spo2 < 88 || this.hr < 45 || this.hr > 150 || this.sys < 85 || this.brainO2 < 60; }
  get cyanosis() { return Math.max(0, Math.min(1, (88 - this.spo2) / 28)); }
  get isCPRActive() { return this.timeSinceCPR < 1.35; }

  administerDrug(type) {
    const profiles = {
      IVSaline: { peak: 2, hl: 10, max: 18, pot: 1.0, note: 'IV 0.9% Saline bolus infusing — restoring Blood Volume.' },
      BloodTransfusion: { peak: 2.5, hl: 14, max: 24, pot: 1.25, note: 'O-Negative Packed RBCs infusing — rapidly restoring BP & O2.' },
      Epinephrine: { peak: 4, hl: 25, max: 65, pot: 1.0, note: 'Epinephrine 1mg administered — raising HR, BP & myocardial tone.' },
      Atropine: { peak: 5, hl: 35, max: 85, pot: 1.0, note: 'Atropine 0.5mg IV — blocking vagal tone to treat Bradycardia.' },
      Amiodarone: { peak: 6, hl: 50, max: 120, pot: 1.0, note: 'Amiodarone 300mg IV — stabilizing myocardial rhythm against VFib.' },
      Naloxone: { peak: 3, hl: 30, max: 75, pot: 1.2, note: 'Naloxone (Narcan) IV — reversing opioid respiratory depression!' },
      Antihistamine: { peak: 8, hl: 45, max: 100, pot: 1.0, note: 'Diphenhydramine IV — blocking anaphylactic histamine cascade.' }
    };
    const p = profiles[type];
    if (!p) return;
    this.activeDrugs.push({ type, elapsed: 0, ...p });

    let note = p.note;
    let isOverdose = false;
    if (type === 'Epinephrine') {
      const now = performance.now() / 1000;
      this.epiTimestamps.push(now);
      this.epiTimestamps = this.epiTimestamps.filter(t => now - t <= 60);
      if (this.epiTimestamps.length > 3) {
        isOverdose = true;
        this.mistakes += 2;
        this.instab = Math.max(this.instab, 0.85);
        if (!this.isArrest) {
          this.rhythm = this.rhythm === 'VTach' ? 'VFib' : 'VTach';
        }
        note = 'EPINEPHRINE OVERDOSE (>3 doses)! Induced malignant ventricular arrhythmia!';
      }
    }
    if (this.onDrugAdministered) this.onDrugAdministered(type, isOverdose);
    if (this.onToast) this.onToast(note);
  }

  evaluateDrugs(dt) {
    const eff = { fluid: 0, epi: 0, atropine: 0, amio: 0, naloxone: 0, antiH: 0 };
    for (let i = this.activeDrugs.length - 1; i >= 0; i--) {
      const d = this.activeDrugs[i];
      d.elapsed += dt;
      if (d.elapsed >= d.max) { this.activeDrugs.splice(i, 1); continue; }
      let c = 0;
      if (d.elapsed < d.peak) {
        const t = d.elapsed / d.peak;
        c = d.pot * (t * t * (3 - 2 * t));
      } else {
        c = d.pot * Math.pow(0.5, (d.elapsed - d.peak) / d.hl);
      }
      if (d.type === 'IVSaline') eff.fluid += c * 65;
      else if (d.type === 'BloodTransfusion') eff.fluid += c * 110;
      else if (d.type === 'Epinephrine') eff.epi += c;
      else if (d.type === 'Atropine') eff.atropine += c;
      else if (d.type === 'Amiodarone') eff.amio += c;
      else if (d.type === 'Naloxone') eff.naloxone += c;
      else if (d.type === 'Antihistamine') eff.antiH += c;
    }
    return eff;
  }

  step(dt) {
    if (this.paused) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (this.outcome !== 'Active') {
      this.audio.setFlatline(this.outcome === 'Deceased');
      return;
    }

    const cf = PhysiologySimulation.clampFinite;
    this.vol = cf(this.vol, 1200, 6000, 5000);
    this.spo2 = cf(this.spo2, 0, 100, 98);
    this.hr = cf(this.hr, 0, 240, 76);
    this.sys = cf(this.sys, 0, 220, 120);
    this.dia = cf(this.dia, 0, 140, 78);
    this.rr = cf(this.rr, 0, 45, 16);
    this.brainO2 = cf(this.brainO2, 0, 100, 100);
    this.extBleed = cf(this.extBleed, 0, 500, 0);
    this.intBleed = cf(this.intBleed, 0, 500, 0);
    this.pneumo = cf(this.pneumo, 0, 1, 0);
    this.airway = cf(this.airway, 0, 1, 0);
    this.anaphylaxis = cf(this.anaphylaxis, 0, 1, 0);
    this.opioid = cf(this.opioid, 0, 1, 0);
    this.vagal = cf(this.vagal, 0, 1, 0);
    this.instab = cf(this.instab, 0, 1, 0);
    this.cprQuality = cf(this.cprQuality, 0, 1, 0);
    this.cprBoostBP = cf(this.cprBoostBP, 0, 120, 0);
    this.manualVentBoost = cf(this.manualVentBoost, 0, 1.3, 0);

    this.elapsed += dt;
    const drugs = this.evaluateDrugs(dt);

    // Pathologies from drugs
    if (this.anaphylaxis > 0) {
      const rev = drugs.epi * 0.22 + drugs.antiH * 0.14;
      this.anaphylaxis = Math.max(0, this.anaphylaxis - rev * dt);
      this.airway = Math.max(0, this.airway - rev * 0.85 * dt);
    }
    if (this.opioid > 0 && drugs.naloxone > 0) this.opioid = Math.max(0, this.opioid - drugs.naloxone * 0.35 * dt);
    if (this.vagal > 0 && drugs.atropine > 0) this.vagal = Math.max(0, this.vagal - drugs.atropine * 0.25 * dt);
    if (this.instab > 0 && drugs.amio > 0) this.instab = Math.max(0, this.instab - drugs.amio * 0.22 * dt);

    // Blood volume
    const loss = (this.isTourniquet ? 0 : this.extBleed) + (this.isIntClamped ? 0 : this.intBleed);
    this.vol = Math.max(this.noFail ? 2900 : 1200, Math.min(6000, this.vol + (drugs.fluid - loss) * dt));

    // Respiration & SpO2
    this.manualVentBoost = Math.max(0, this.manualVentBoost - 0.45 * dt);
    this.manualChestVis = Math.max(0, this.manualChestVis - 2.6 * dt);
    this.cprDepthVis = Math.max(0, this.cprDepthVis - 6.5 * dt);
    this.cprPulseSpike = Math.max(0, this.cprPulseSpike - 3.6 * dt);

    let targetRR = this.isArrest ? (this.isIntubated ? 10 : 0) :
      Math.max(0, Math.min(38, 16 + Math.max(0, (4500 - this.vol) / 1500) * 12 + Math.max(0, (94 - this.spo2) / 25) * 10 + this.pneumo * 10 - this.opioid * 15.5));
    if (this.isIntubated && !this.isArrest) targetRR = Math.max(targetRR, 14);
    this.rr = this.moveTowards(this.rr, targetRR, 6 * dt);

    const patency = this.isIntubated ? 1 : (1 - this.airway);
    const lungExp = 1 - this.pneumo * 0.72;
    const fio2 = (this.isIntubated || this.isO2On) ? 1.18 : 1.0;
    const effVent = (Math.min(1, this.rr / 12) * patency * lungExp * fio2) + this.manualVentBoost * lungExp;
    const perf = this.isArrest ? (this.isCPRActive ? 0.55 * this.cprQuality : 0.05) : Math.min(1, this.vol / 3400);
    const targetSpO2 = Math.max(25, Math.min(100, effVent * perf * 100));
    const spo2Rate = targetSpO2 > this.spo2 ? 5.2 : (2.2 + this.airway * 2.5 + this.pneumo * 2 + this.opioid * 1.5);
    this.spo2 = this.moveTowards(this.spo2, targetSpO2, spo2Rate * dt);

    // Cardiac Rhythm & Heart Rate
    this.timeSinceCPR += dt;
    if (this.timeSinceCPR > 1.35) this.cprQuality = this.moveTowards(this.cprQuality, 0, 1.5 * dt);

    if (!this.isArrest && !this.noFail) {
      if (this.spo2 < 62) {
        this.hypoxiaTimer += dt;
        if (this.hypoxiaTimer > 12) {
          this.rhythm = this.opioid > 0.4 ? 'Asystole' : 'VFib';
          this.hypoxiaTimer = 0;
          if (this.onToast) this.onToast('HYPOXIC CARDIAC ARREST! Severe desaturation caused cardiac collapse!');
        }
      } else this.hypoxiaTimer = Math.max(0, this.hypoxiaTimer - dt * 1.5);

      if (this.vol < 2300) {
        this.hypovolemiaTimer += dt;
        if (this.hypovolemiaTimer > 10) {
          this.rhythm = 'Asystole';
          this.hypovolemiaTimer = 0;
          if (this.onToast) this.onToast('EXSANGUINATION ARREST! Critical blood loss caused Asystole!');
        }
      } else this.hypovolemiaTimer = Math.max(0, this.hypovolemiaTimer - dt);

      if (this.instab > 0.55 && drugs.amio < 0.25) {
        this.relapseTimer += dt * this.instab;
        if (this.relapseTimer > 18) {
          this.relapseTimer = 0;
          this.rhythm = 'VFib';
          if (this.onToast) this.onToast('VFib RELAPSE! Administer Amiodarone 300mg to stabilize rhythm!');
        }
      }
    } else if (this.isArrest && this.rhythm === 'Asystole' && this.isCPRActive && drugs.epi > 0.3) {
      let conv = 0.14 * this.cprQuality * Math.min(1.5, drugs.epi);
      if (this.spo2 > 75) conv *= 1.35;
      this.asystoleConv += conv * dt;
      if (this.asystoleConv >= 1) {
        this.asystoleConv = 0;
        if (this.opioid < 0.2 && this.spo2 > 82 && this.instab < 0.3) {
          this.rhythm = 'NormalSinus'; this.hr = 84;
          if (this.onToast) this.onToast('ROSC ACHIEVED! CPR + Epinephrine restored spontaneous circulation!');
        } else {
          this.rhythm = 'VFib';
          if (this.onToast) this.onToast('RHYTHM CHANGE! Asystole converted to shockable VFib — Defibrillate!');
        }
      }
    }

    let targetHR = 76;
    if (this.isArrest) targetHR = 0;
    else if (this.rhythm === 'VTach') targetHR = 175 + drugs.epi * 15;
    else {
      targetHR = Math.max(28, Math.min(185,
        76 + Math.max(0, (4800 - this.vol) / 1800) * 68 + this.pneumo * 42 + this.anaphylaxis * 52 +
        Math.max(0, (94 - this.spo2) / 30) * 28 + drugs.epi * 42 + drugs.atropine * 44 - this.vagal * 46 - drugs.amio * 12));
      if (targetHR > 110) this.rhythm = 'SinusTachycardia';
      else if (targetHR < 50) this.rhythm = 'SinusBradycardia';
      else this.rhythm = 'NormalSinus';
    }
    this.hr = this.moveTowards(this.hr, targetHR, 28 * dt);

    // Blood Pressure
    this.cprBoostBP = this.moveTowards(this.cprBoostBP, 0, 115 * dt);
    let tSys = 0, tDia = 0;
    if (this.isArrest) {
      tSys = this.cprBoostBP; tDia = this.cprBoostBP * 0.38;
    } else if (this.rhythm === 'VTach') {
      tSys = 62 * Math.min(1, this.vol / 4500); tDia = 38 * Math.min(1, this.vol / 4500);
    } else {
      const preload = Math.max(0.12, Math.min(1.15, (this.vol - 1800) / 3200));
      const vr = 1 - this.pneumo * 0.48;
      let hrEff = 1;
      if (this.hr < 50) hrEff = 0.55 + 0.45 * Math.max(0, (this.hr - 25) / 25);
      else if (this.hr > 150) hrEff = 1 - 0.28 * Math.min(1, (this.hr - 150) / 40);
      const svr = Math.max(0.35, Math.min(1.45, 1 - this.anaphylaxis * 0.52 + drugs.epi * 0.28));
      const co = preload * vr * hrEff * svr;
      tSys = Math.max(35, Math.min(200, 120 * co));
      tDia = Math.max(20, Math.min(125, 78 * co * (0.9 + 0.1 * svr)));
    }
    const bpSpeed = this.isArrest ? 95 : 22;
    this.sys = this.moveTowards(this.sys, tSys, bpSpeed * dt);
    this.dia = this.moveTowards(this.dia, tDia, bpSpeed * dt);

    // Brain O2 Health
    if (this.isArrest || this.spo2 < 70 || this.map < 45) {
      let decay = 0;
      if (this.isArrest) decay = 3.6 * (this.isCPRActive ? (1 - 0.78 * this.cprQuality) : 1);
      else {
        if (this.spo2 < 70) decay += 0.6 + 2.4 * Math.min(1, (70 - this.spo2) / 35);
        if (this.map < 45) decay += 0.4 + 1.4 * Math.min(1, (45 - this.map) / 30);
      }
      this.brainO2 = Math.max(this.noFail ? Math.min(45, this.brainO2) : 0, this.brainO2 - decay * dt);
      if (this.brainO2 <= 0 && this.activeCase && !this.activeCase.isSandbox) {
        this.outcome = 'Deceased';
        this.rhythm = 'Asystole'; this.hr = 0; this.sys = 0; this.dia = 0;
        this.finishCase(false);
      }
    } else if (this.spo2 >= 85 && this.map >= 60) {
      this.brainO2 = Math.min(100, this.brainO2 + 1.25 * dt);
    }

    // Audio heartbeat & alarms
    this.audio.setFlatline(this.rhythm === 'Asystole');
    if (!this.isArrest && this.hr > 1) {
      this.heartbeatTimer += dt;
      if (this.heartbeatTimer >= 60 / Math.max(20, this.hr)) {
        this.heartbeatTimer = 0;
        this.audio.playECGBeep(this.spo2);
        if (this.onHeartbeat) this.onHeartbeat(this.spo2);
      }
    }
    if (this.isCritical && this.rhythm !== 'Asystole') {
      this.alarmTimer += dt;
      if (this.alarmTimer >= (this.isArrest ? 0.95 : 1.7)) {
        this.alarmTimer = 0;
        this.audio.playDoubleAlarm();
      }
    } else this.alarmTimer = 0;

    // Breath animation phase
    this.breathPhase += (Math.max(0, this.rr) / 60) * Math.PI * 2 * dt;

    // Win evaluation (non-sandbox)
    if (this.activeCase && !this.activeCase.isSandbox) {
      if (this.isStabilized()) {
        this.stableHold += dt;
        if (this.stableHold >= 5.0) this.finishCase(true);
      } else {
        this.stableHold = Math.max(0, this.stableHold - dt * 0.5);
      }
    }
  }

  isStabilized() {
    const c = this.activeCase;
    if (this.isArrest || this.rhythm === 'VTach') return false;
    if (this.hr < 50 || this.hr > 125 || this.sys < 95 || this.spo2 < 92 || this.brainO2 < 35) return false;
    if (c.reqZeroExtBleed && this.extBleed > 0.5) return false;
    if (c.reqZeroIntBleed && this.intBleed > 0.5) return false;
    if (c.reqPneumoClear && this.pneumo > 0.1) return false;
    if (c.reqUSDiag && !this.hasUSDiag) return false;
    if (this.anaphylaxis > 0.25 || this.opioid > 0.25) return false;
    return true;
  }

  finishCase(survived) {
    this.outcome = survived ? 'Stabilized' : 'Deceased';
    let score = 0, grade = 'F';
    if (survived) {
      const ratio = this.elapsed / Math.max(20, this.activeCase.targetSec);
      const timePen = ratio > 1 ? Math.round((ratio - 1) * 35) : 0;
      const brainBon = Math.max(0, Math.round((this.brainO2 - 70) * 0.4));
      score = Math.max(45, Math.min(100, 100 - timePen - this.mistakes * 12 + brainBon));
      grade = score >= 92 ? 'S' : score >= 82 ? 'A' : score >= 70 ? 'B' : 'C';
    }
    if (this.onCaseComplete) {
      this.onCaseComplete({
        survived, grade, score, elapsed: this.elapsed,
        brainO2: Math.round(this.brainO2),
        title: this.activeCase.title,
        learning: this.activeCase.learning
      });
    }
  }

  applyCPR(quality) {
    const q = PhysiologySimulation.clampFinite(quality, 0, 1, 0);
    this.timeSinceCPR = 0;
    this.cprCount++;
    this.cprQuality = this.cprQuality * 0.55 + q * 0.45;
    this.cprBoostBP = 35 + q * 36; // Raises NIBP to ~65/25 mmHg on quality compressions
    this.cprDepthVis = 1;
    this.cprPulseSpike = Math.max(0.45, q);
    this.audio.playCPRThud(q > 0.85);
  }

  applyDefibShock(joules) {
    if (this.outcome === 'Deceased') {
      return { ok: false, msg: 'Patient has expired.' };
    }
    const j = Number.isFinite(joules) ? joules : 0;
    this.audio.playDefibShock();
    if (this.rhythm === 'Asystole') {
      this.mistakes += 2;
      return { ok: false, msg: 'Asystole is non-shockable! Perform CPR + Epinephrine.' };
    }
    if (this.rhythm === 'VFib' || this.rhythm === 'VTach') {
      const prob = (j >= 200 ? 1.0 : j >= 150 ? 0.85 : 0.55);
      if (prob >= 0.85 || Math.random() < prob) {
        this.rhythm = 'NormalSinus'; this.hr = 88; this.relapseTimer = 0; this.cprCount = 0;
        return { ok: true, msg: `DEFIBRILLATION SUCCESS (${j}J): Sinus rhythm restored!` };
      }
      return { ok: false, msg: `Shock (${j}J) failed to convert — increase to 200J & continue CPR!` };
    }
    if (j >= 150) {
      this.mistakes += 2;
      this.rhythm = 'VFib';
      return { ok: false, msg: 'WARNING: Unsynchronized shock on sinus rhythm induced VFib!' };
    }
    return { ok: false, msg: 'Patient already has a perfusing rhythm — do not shock!' };
  }

  moveTowards(cur, target, maxDelta) {
    if (!Number.isFinite(cur)) return Number.isFinite(target) ? target : 0;
    if (!Number.isFinite(target) || !Number.isFinite(maxDelta) || maxDelta <= 0) return cur;
    if (Math.abs(target - cur) <= maxDelta) return target;
    return cur + Math.sign(target - cur) * maxDelta;
  }
}

_globalScope.MedicalAudioEngine = MedicalAudioEngine;
_globalScope.PhysiologySimulation = PhysiologySimulation;

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    TraumaCases: _globalScope.TraumaCases,
    MedicalAudioEngine,
    PhysiologySimulation
  };
}
