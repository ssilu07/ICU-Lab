using NUnit.Framework;
using TraumaCraft.Simulation;
using UnityEngine;

namespace TraumaCraft.Tests.EditMode
{
    public class PhysiologyAndPharmacologyTests
    {
        private GameObject _root;
        private PhysiologyEngine _engine;
        private PharmacologySystem _pharma;

        [SetUp]
        public void SetUp()
        {
            _root = new GameObject("TraumaCraft_TestRig");
            _pharma = _root.AddComponent<PharmacologySystem>();
            _engine = _root.AddComponent<PhysiologyEngine>();
            _engine.Pharmacology = _pharma;
            _engine.ResetToHealthyBaseline();
        }

        [TearDown]
        public void TearDown()
        {
            if (_root != null)
            {
                Object.DestroyImmediate(_root);
            }
        }

        private void StepSeconds(float seconds, float dt = 0.1f)
        {
            int steps = Mathf.RoundToInt(seconds / dt);
            for (int i = 0; i < steps; i++)
            {
                _engine.StepSimulation(dt);
            }
        }

        private void AssertVitalsFiniteAndBounded()
        {
            Assert.IsFalse(float.IsNaN(_engine.HeartRate) || float.IsInfinity(_engine.HeartRate), "HeartRate must be finite");
            Assert.IsFalse(float.IsNaN(_engine.SystolicBP) || float.IsInfinity(_engine.SystolicBP), "SystolicBP must be finite");
            Assert.IsFalse(float.IsNaN(_engine.DiastolicBP) || float.IsInfinity(_engine.DiastolicBP), "DiastolicBP must be finite");
            Assert.IsFalse(float.IsNaN(_engine.BloodVolume) || float.IsInfinity(_engine.BloodVolume), "BloodVolume must be finite");
            Assert.IsFalse(float.IsNaN(_engine.SpO2) || float.IsInfinity(_engine.SpO2), "SpO2 must be finite");
            Assert.IsFalse(float.IsNaN(_engine.RespiratoryRate) || float.IsInfinity(_engine.RespiratoryRate), "RespiratoryRate must be finite");
            Assert.IsFalse(float.IsNaN(_engine.CoreTemp) || float.IsInfinity(_engine.CoreTemp), "CoreTemp must be finite");
            Assert.IsFalse(float.IsNaN(_engine.BrainOxygenHealth) || float.IsInfinity(_engine.BrainOxygenHealth), "BrainOxygenHealth must be finite");

            Assert.That(_engine.BloodVolume, Is.InRange(1200f, 6000f));
            Assert.That(_engine.SpO2, Is.InRange(0f, 100f));
            Assert.That(_engine.HeartRate, Is.InRange(0f, 240f));
            Assert.That(_engine.SystolicBP, Is.InRange(0f, 220f));
            Assert.That(_engine.DiastolicBP, Is.InRange(0f, 140f));
            Assert.That(_engine.RespiratoryRate, Is.InRange(0f, 45f));
            Assert.That(_engine.CoreTemp, Is.InRange(32f, 42f));
            Assert.That(_engine.BrainOxygenHealth, Is.InRange(0f, 100f));
        }

        [Test]
        public void CardiacRhythmTransitions_NormalSinus_To_VTach_To_VFib_To_Asystole()
        {
            Assert.AreEqual(CardiacRhythm.NormalSinus, _engine.CurrentRhythm);

            // NormalSinus -> VTach via >3 rapid Epinephrine doses
            for (int i = 0; i < 4; i++)
            {
                _pharma.AdministerDrug(DrugType.Epinephrine);
            }
            _engine.StepSimulation(0.1f);
            Assert.AreEqual(CardiacRhythm.VTach, _engine.CurrentRhythm);

            // VTach -> VFib via another rapid Epinephrine overdose
            _pharma.AdministerDrug(DrugType.Epinephrine);
            _engine.StepSimulation(0.1f);
            Assert.AreEqual(CardiacRhythm.VFib, _engine.CurrentRhythm);
            Assert.IsTrue(_engine.IsInCardiacArrest);

            // VFib -> Asystole when BrainOxygenHealth depletes to 0
            StepSeconds(35f, 0.2f);
            Assert.AreEqual(PatientOutcome.Deceased, _engine.Outcome);
            Assert.AreEqual(CardiacRhythm.Asystole, _engine.CurrentRhythm);
            Assert.AreEqual(0f, _engine.HeartRate);
            Assert.AreEqual(0f, _engine.SystolicBP);
            Assert.AreEqual(0f, _engine.DiastolicBP);
        }

        [Test]
        public void EpinephrineOverdose_MoreThanThreeRapidDoses_TriggersToxicity_AndRespectsArrestGuard()
        {
            for (int i = 0; i < 3; i++)
            {
                _pharma.AdministerDrug(DrugType.Epinephrine);
            }
            DrugEffectSnapshot snap3 = _pharma.EvaluateEffects(0.1f);
            Assert.IsFalse(snap3.EpinephrineOverdoseTriggered, "3 doses should not trigger overdose");

            _pharma.AdministerDrug(DrugType.Epinephrine);
            _engine.StepSimulation(0.1f);
            Assert.AreEqual(CardiacRhythm.VTach, _engine.CurrentRhythm);
            Assert.GreaterOrEqual(_engine.ArrhythmiaInstability, 0.85f);

            // Overdose during Asystole must NOT pull patient out of arrest
            _engine.ResetToHealthyBaseline();
            _engine.SetRhythm(CardiacRhythm.Asystole);
            for (int i = 0; i < 4; i++)
            {
                _pharma.AdministerDrug(DrugType.Epinephrine);
            }
            _engine.StepSimulation(0.1f);
            Assert.AreEqual(CardiacRhythm.Asystole, _engine.CurrentRhythm);
        }

        [Test]
        public void DefibrillatorShockRules_ShockableVsNonShockableAsystole()
        {
            // VFib is shockable at 200J
            _engine.SetRhythm(CardiacRhythm.VFib);
            _engine.HeartRate = 0f;
            bool vfibConverted = _engine.ApplyDefibrillationShock(200, out string vfibMsg);
            Assert.IsTrue(vfibConverted);
            Assert.AreEqual(CardiacRhythm.NormalSinus, _engine.CurrentRhythm);
            Assert.AreEqual(88f, _engine.HeartRate);
            StringAssert.Contains("SUCCESS", vfibMsg);

            // VTach is shockable at 200J
            _engine.SetRhythm(CardiacRhythm.VTach);
            bool vtachConverted = _engine.ApplyDefibrillationShock(200, out _);
            Assert.IsTrue(vtachConverted);
            Assert.AreEqual(CardiacRhythm.NormalSinus, _engine.CurrentRhythm);

            // Asystole is non-shockable
            _engine.SetRhythm(CardiacRhythm.Asystole);
            bool asystoleConverted = _engine.ApplyDefibrillationShock(200, out string asystoleMsg);
            Assert.IsFalse(asystoleConverted);
            Assert.AreEqual(CardiacRhythm.Asystole, _engine.CurrentRhythm);
            StringAssert.Contains("non-shockable", asystoleMsg);

            // Unsynchronized high-energy shock on NormalSinus induces VFib
            _engine.ResetToHealthyBaseline();
            bool sinusHigh = _engine.ApplyDefibrillationShock(200, out _);
            Assert.IsFalse(sinusHigh);
            Assert.AreEqual(CardiacRhythm.VFib, _engine.CurrentRhythm);

            // Low-energy shock on NormalSinus warns without inducing VFib
            _engine.ResetToHealthyBaseline();
            bool sinusLow = _engine.ApplyDefibrillationShock(100, out _);
            Assert.IsFalse(sinusLow);
            Assert.AreEqual(CardiacRhythm.NormalSinus, _engine.CurrentRhythm);

            // Deceased patient cannot be shocked
            _engine.Outcome = PatientOutcome.Deceased;
            bool deadShock = _engine.ApplyDefibrillationShock(200, out string deadMsg);
            Assert.IsFalse(deadShock);
            StringAssert.Contains("expired", deadMsg);
        }

        [Test]
        public void TensionPneumothorax_Decompression_RecoversOxygenationAndHemodynamics()
        {
            _engine.PneumothoraxSeverity = 0.85f;
            StepSeconds(12f, 0.1f);

            Assert.Less(_engine.SpO2, 75f, "Expected severe hypoxia before decompression");
            Assert.Less(_engine.SystolicBP, 95f, "Expected hypotension before decompression");
            Assert.Greater(_engine.HeartRate, 100f, "Expected compensatory tachycardia before decompression");

            _engine.DecompressTensionPneumothorax();
            Assert.AreEqual(0f, _engine.PneumothoraxSeverity);
            Assert.IsTrue(_engine.IsPneumothoraxDecompressed);

            StepSeconds(18f, 0.1f);
            Assert.Greater(_engine.SpO2, 94f, "Expected SpO2 recovery after decompression");
            Assert.Greater(_engine.SystolicBP, 110f, "Expected BP recovery after decompression");
            Assert.Less(_engine.HeartRate, 90f, "Expected HR normalization after decompression");
        }

        [Test]
        public void ClampingAndNaNSafety_ExtremeInputs_RemainFiniteAndBounded()
        {
            _engine.StepSimulation(float.NaN);
            _engine.StepSimulation(-5f);
            _engine.StepSimulation(float.PositiveInfinity);
            _engine.StepSimulation(0f);
            AssertVitalsFiniteAndBounded();

            _engine.BloodVolume = -50000f;
            _engine.SpO2 = 9999f;
            _engine.HeartRate = float.NaN;
            _engine.SystolicBP = float.PositiveInfinity;
            _engine.DiastolicBP = float.NegativeInfinity;
            _engine.PneumothoraxSeverity = 10f;
            _engine.AirwayObstruction = -5f;
            _engine.ExternalBleedRateMlPerSec = float.NaN;
            _engine.InternalBleedRateMlPerSec = 999999f;
            _engine.ApplyCPRCompressionImpulse(float.NaN);
            _engine.ApplyManualVentilationBurst(float.NaN);

            _pharma.AdministerDrug(DrugType.Epinephrine);
            _pharma.EvaluateEffects(float.NaN);
            _pharma.EvaluateEffects(-10f);

            StepSeconds(2f, 0.1f);
            AssertVitalsFiniteAndBounded();
        }

        [Test]
        public void PharmacologySystem_PharmacokineticCurve_AndClearAllDrugs()
        {
            _pharma.AdministerDrug(DrugType.IVSaline);
            Assert.AreEqual(1, _pharma.ActiveDoses.Count);

            // At peak (2.0s), potency is 1.0 -> fluid rate ~65 mL/s
            DrugEffectSnapshot atPeak = _pharma.EvaluateEffects(2.0f);
            Assert.That(atPeak.FluidInfusionRateMlPerSec, Is.InRange(64f, 66f));

            // After MaxDurationSeconds (18s), dose expires and is removed
            _pharma.EvaluateEffects(17.0f);
            Assert.AreEqual(0, _pharma.ActiveDoses.Count);

            // ClearAllDrugs resets active doses and overdose window
            _pharma.AdministerDrug(DrugType.Epinephrine);
            _pharma.ClearAllDrugs();
            Assert.AreEqual(0, _pharma.ActiveDoses.Count);
            Assert.AreEqual(0, _pharma.GetRecentEpinephrineDoseCount());
        }
    }
}
