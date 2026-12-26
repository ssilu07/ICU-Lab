import test from 'node:test';
import assert from 'node:assert/strict';
import './engine.js';

const { TraumaCases, PhysiologySimulation } = globalThis;

function createSim() {
  const sim = new PhysiologySimulation(null);
  return sim;
}

function stepSeconds(sim, seconds, dt = 0.1) {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    sim.step(dt);
  }
}

function assertAllVitalsFiniteAndInRange(sim) {
  for (const key of ['hr', 'sys', 'dia', 'vol', 'spo2', 'rr', 'brainO2']) {
    assert.ok(Number.isFinite(sim[key]), `${key} should be finite, got ${sim[key]}`);
  }
  assert.ok(sim.vol >= 1200 && sim.vol <= 6000, `vol out of bounds: ${sim.vol}`);
  assert.ok(sim.spo2 >= 0 && sim.spo2 <= 100, `spo2 out of bounds: ${sim.spo2}`);
  assert.ok(sim.hr >= 0 && sim.hr <= 240, `hr out of bounds: ${sim.hr}`);
  assert.ok(sim.sys >= 0 && sim.sys <= 220, `sys out of bounds: ${sim.sys}`);
  assert.ok(sim.dia >= 0 && sim.dia <= 140, `dia out of bounds: ${sim.dia}`);
  assert.ok(sim.rr >= 0 && sim.rr <= 45, `rr out of bounds: ${sim.rr}`);
  assert.ok(sim.brainO2 >= 0 && sim.brainO2 <= 100, `brainO2 out of bounds: ${sim.brainO2}`);
}

test('Cardiac rhythm transitions: NormalSinus -> VTach -> VFib -> Asystole', () => {
  const sim = createSim();
  const sandbox = TraumaCases.find(c => c.isSandbox);
  assert.ok(sandbox, 'Sandbox case should exist');
  sim.loadCase(sandbox);
  assert.equal(sim.rhythm, 'NormalSinus');

  // NormalSinus -> VTach via >3 rapid Epinephrine doses
  for (let i = 0; i < 4; i++) {
    sim.administerDrug('Epinephrine');
  }
  assert.equal(sim.rhythm, 'VTach');
  sim.step(0.1);
  assert.equal(sim.rhythm, 'VTach');

  // VTach -> VFib via relapse (high instability, no Amiodarone) or 5th rapid Epi
  sim.administerDrug('Epinephrine');
  assert.equal(sim.rhythm, 'VFib');
  assert.equal(sim.isArrest, true);

  // VFib -> Asystole when brainO2 hits 0 in a non-sandbox case
  const vfibCase = TraumaCases.find(c => c.id === 'case_03_vfib');
  sim.loadCase(vfibCase);
  assert.equal(sim.rhythm, 'VFib');
  stepSeconds(sim, 35, 0.2);
  assert.equal(sim.outcome, 'Deceased');
  assert.equal(sim.rhythm, 'Asystole');
  assert.equal(sim.hr, 0);
  assert.equal(sim.sys, 0);
  assert.equal(sim.dia, 0);
});

test('Epinephrine overdose toxicity (>3 rapid doses) and arrest guard', () => {
  const sim = createSim();
  const events = [];
  sim.onDrugAdministered = (type, isOverdose) => events.push({ type, isOverdose });

  sim.administerDrug('Epinephrine');
  sim.administerDrug('Epinephrine');
  sim.administerDrug('Epinephrine');
  assert.equal(events.filter(e => e.isOverdose).length, 0);
  assert.equal(sim.mistakes, 0);
  assert.equal(sim.rhythm, 'NormalSinus');

  // 4th rapid dose triggers overdose toxicity
  sim.administerDrug('Epinephrine');
  assert.equal(events[3].isOverdose, true);
  assert.equal(sim.mistakes, 2);
  assert.ok(sim.instab >= 0.85);
  assert.equal(sim.rhythm, 'VTach');

  // Overdose during Asystole must NOT pull patient out of arrest into VTach
  sim.resetToHealthy();
  sim.rhythm = 'Asystole';
  for (let i = 0; i < 4; i++) {
    sim.administerDrug('Epinephrine');
  }
  assert.equal(sim.rhythm, 'Asystole');
});

test('Defibrillator shock rules: shockable VFib/VTach vs non-shockable Asystole vs sinus', () => {
  const sim = createSim();

  // VFib is shockable at 200J
  sim.rhythm = 'VFib';
  sim.hr = 0;
  const vfibRes = sim.applyDefibShock(200);
  assert.equal(vfibRes.ok, true);
  assert.equal(sim.rhythm, 'NormalSinus');
  assert.equal(sim.hr, 88);

  // VTach is shockable at 200J
  sim.rhythm = 'VTach';
  const vtachRes = sim.applyDefibShock(200);
  assert.equal(vtachRes.ok, true);
  assert.equal(sim.rhythm, 'NormalSinus');

  // Asystole is non-shockable
  sim.rhythm = 'Asystole';
  const mistakesBefore = sim.mistakes;
  const asystoleRes = sim.applyDefibShock(200);
  assert.equal(asystoleRes.ok, false);
  assert.match(asystoleRes.msg, /non-shockable/i);
  assert.equal(sim.rhythm, 'Asystole');
  assert.equal(sim.mistakes, mistakesBefore + 2);

  // Unsynchronized >= 150J on NormalSinus induces VFib
  sim.resetToHealthy();
  const sinusHigh = sim.applyDefibShock(200);
  assert.equal(sinusHigh.ok, false);
  assert.equal(sim.rhythm, 'VFib');

  // Low energy (<150J) on NormalSinus warns without inducing VFib
  sim.resetToHealthy();
  const sinusLow = sim.applyDefibShock(100);
  assert.equal(sinusLow.ok, false);
  assert.equal(sim.rhythm, 'NormalSinus');

  // Deceased patient cannot be shocked
  sim.outcome = 'Deceased';
  const deadRes = sim.applyDefibShock(200);
  assert.equal(deadRes.ok, false);
});

test('Tension Pneumothorax decompression recovery', () => {
  const sim = createSim();
  sim.pneumo = 0.85;
  stepSeconds(sim, 12, 0.1);

  const preDecompSpO2 = sim.spo2;
  const preDecompSys = sim.sys;
  const preDecompHR = sim.hr;
  assert.ok(preDecompSpO2 < 75, `Expected hypoxia from pneumothorax, got SpO2=${preDecompSpO2}`);
  assert.ok(preDecompSys < 95, `Expected hypotension from pneumothorax, got sys=${preDecompSys}`);
  assert.ok(preDecompHR > 100, `Expected compensatory tachycardia, got hr=${preDecompHR}`);

  // Decompress tension pneumothorax
  sim.pneumo = 0;
  stepSeconds(sim, 18, 0.1);

  assert.ok(sim.spo2 > 94, `Expected SpO2 recovery after decompression, got ${sim.spo2}`);
  assert.ok(sim.sys > 110, `Expected BP recovery after decompression, got ${sim.sys}`);
  assert.ok(sim.hr < 90, `Expected HR normalization after decompression, got ${sim.hr}`);
});

test('Clamping and NaN safety under extreme inputs', () => {
  const sim = createSim();

  // Invalid dt values should not corrupt state
  sim.step(NaN);
  sim.step(-10);
  sim.step(Infinity);
  sim.step(0);
  assertAllVitalsFiniteAndInRange(sim);

  // Extreme out-of-range and NaN properties
  sim.vol = -50000;
  sim.spo2 = 9999;
  sim.hr = NaN;
  sim.sys = Infinity;
  sim.dia = -Infinity;
  sim.pneumo = 10;
  sim.airway = -5;
  sim.extBleed = NaN;
  sim.intBleed = 999999;
  sim.applyCPR(NaN);
  sim.applyDefibShock(NaN);

  stepSeconds(sim, 2, 0.1);
  assertAllVitalsFiniteAndInRange(sim);
});

const playableCases = TraumaCases.filter((c) => !c.isSandbox);

test('Learning run (noFail): an untouched patient never dies, but is never cured either', () => {
  for (const c of playableCases) {
    const sim = createSim();
    sim.loadCase(c);
    sim.noFail = true;
    stepSeconds(sim, 300);
    assert.notEqual(sim.outcome, 'Deceased', `${c.id} died during a learning run`);
    assert.notEqual(sim.outcome, 'Stabilized', `${c.id} was won without any treatment`);
    assert.ok(sim.brainO2 > 0, `${c.id} brainO2 hit zero`);
    assertAllVitalsFiniteAndInRange(sim);
  }
});

test('Normal run: leaving the cardiac-arrest patient untouched is still fatal', () => {
  const sim = createSim();
  sim.loadCase(TraumaCases.find((c) => c.id === 'case_03_vfib'));
  assert.equal(sim.noFail, false);
  stepSeconds(sim, 60);
  assert.equal(sim.outcome, 'Deceased');
});

test('cprCount counts compressions and restarts with each case', () => {
  const sim = createSim();
  const c = TraumaCases.find((x) => x.id === 'case_03_vfib');
  sim.loadCase(c);
  for (let i = 0; i < 5; i++) sim.applyCPR(110);
  assert.equal(sim.cprCount, 5);
  sim.loadCase(c);
  assert.equal(sim.cprCount, 0);
});
