using System;
using System.Collections.Generic;
using UnityEngine;

namespace TraumaCraft.Simulation
{
    public enum DrugType
    {
        IVSaline,
        BloodTransfusion,
        Epinephrine,
        Atropine,
        Amiodarone,
        Naloxone,
        Antihistamine
    }

    public struct DrugEffectSnapshot
    {
        public float FluidInfusionRateMlPerSec;
        public float EpinephrineEffect;
        public float AtropineEffect;
        public float AmiodaroneEffect;
        public float NaloxoneEffect;
        public float AntihistamineEffect;
        public bool EpinephrineOverdoseTriggered;

        public static readonly DrugEffectSnapshot Zero = new DrugEffectSnapshot();
    }

    [Serializable]
    public class ActiveDrugDose
    {
        public DrugType Type;
        public float ElapsedSeconds;
        public float OnsetSeconds;
        public float PeakSeconds;
        public float HalfLifeSeconds;
        public float MaxDurationSeconds;
        public float Potency;

        /// <summary>
        /// Evaluates realistic Bateman-like pharmacokinetic curve (absorption/onset -> peak -> exponential decay).
        /// </summary>
        public float EvaluateConcentration()
        {
            if (float.IsNaN(ElapsedSeconds) || float.IsInfinity(ElapsedSeconds) ||
                float.IsNaN(Potency) || float.IsInfinity(Potency) ||
                ElapsedSeconds <= 0f || ElapsedSeconds >= MaxDurationSeconds)
            {
                return 0f;
            }

            if (ElapsedSeconds < PeakSeconds)
            {
                float t = Mathf.Clamp01(ElapsedSeconds / Mathf.Max(0.05f, PeakSeconds));
                // Smooth S-curve onset
                return Potency * (t * t * (3f - 2f * t));
            }
            else
            {
                float decayTime = ElapsedSeconds - PeakSeconds;
                float halfLife = Mathf.Max(1f, HalfLifeSeconds);
                return Potency * Mathf.Pow(0.5f, decayTime / halfLife);
            }
        }
    }

    /// <summary>
    /// Pharmacokinetics & IV Drip Engine.
    /// Models realistic onset time, peak effect, half-life decay, and Epinephrine overdose toxicity.
    /// </summary>
    public class PharmacologySystem : MonoBehaviour
    {
        [Header("Active Pharmacokinetic Queue")]
        [SerializeField] private List<ActiveDrugDose> _activeDoses = new List<ActiveDrugDose>();

        [Header("Overdose Tracking")]
        [Tooltip("Window in seconds used to detect rapid Epinephrine overdose (>3 doses).")]
        public float EpinephrineOverdoseWindowSec = 60f;
        public int EpinephrineOverdoseThreshold = 3;

        private readonly List<float> _recentEpinephrineTimestamps = new List<float>();
        private bool _pendingOverdoseFlag = false;

        public event Action<DrugType, string> OnDrugAdministered;
        public IReadOnlyList<ActiveDrugDose> ActiveDoses => _activeDoses;

        /// <summary>
        /// Administers a medication or IV fluid bolus/infusion with realistic pharmacokinetics.
        /// </summary>
        public void AdministerDrug(DrugType drug)
        {
            ActiveDrugDose dose = CreatePharmacokineticProfile(drug);
            _activeDoses.Add(dose);

            string clinicalNote = GetClinicalNote(drug);

            if (drug == DrugType.Epinephrine)
            {
                float now = Time.time;
                _recentEpinephrineTimestamps.Add(now);
                _recentEpinephrineTimestamps.RemoveAll(t => (now - t) > EpinephrineOverdoseWindowSec);

                if (_recentEpinephrineTimestamps.Count > EpinephrineOverdoseThreshold)
                {
                    _pendingOverdoseFlag = true;
                    clinicalNote = "OVERDOSE WARNING: >3 rapid Epinephrine doses — malignant ventricular arrhythmia risk!";
                }
            }

            OnDrugAdministered?.Invoke(drug, clinicalNote);
        }

        /// <summary>
        /// Advances all active pharmacokinetic curves by dt and returns aggregated physiological effect snapshot.
        /// </summary>
        public DrugEffectSnapshot EvaluateEffects(float dt)
        {
            DrugEffectSnapshot snapshot = new DrugEffectSnapshot();
            if (float.IsNaN(dt) || float.IsInfinity(dt) || dt < 0f)
            {
                dt = 0f;
            }

            for (int i = _activeDoses.Count - 1; i >= 0; i--)
            {
                ActiveDrugDose dose = _activeDoses[i];
                dose.ElapsedSeconds += dt;

                if (dose.ElapsedSeconds >= dose.MaxDurationSeconds)
                {
                    _activeDoses.RemoveAt(i);
                    continue;
                }

                float conc = dose.EvaluateConcentration();
                switch (dose.Type)
                {
                    case DrugType.IVSaline:
                        snapshot.FluidInfusionRateMlPerSec += conc * 65f; // ~500mL bolus over ~10s
                        break;
                    case DrugType.BloodTransfusion:
                        snapshot.FluidInfusionRateMlPerSec += conc * 110f; // Rapid packed RBC volume restoration
                        break;
                    case DrugType.Epinephrine:
                        snapshot.EpinephrineEffect += conc;
                        break;
                    case DrugType.Atropine:
                        snapshot.AtropineEffect += conc;
                        break;
                    case DrugType.Amiodarone:
                        snapshot.AmiodaroneEffect += conc;
                        break;
                    case DrugType.Naloxone:
                        snapshot.NaloxoneEffect += conc;
                        break;
                    case DrugType.Antihistamine:
                        snapshot.AntihistamineEffect += conc;
                        break;
                }
            }

            // Clamp stacked physiological receptor saturation
            snapshot.EpinephrineEffect = Mathf.Clamp(snapshot.EpinephrineEffect, 0f, 2.2f);
            snapshot.AtropineEffect = Mathf.Clamp(snapshot.AtropineEffect, 0f, 1.5f);
            snapshot.AmiodaroneEffect = Mathf.Clamp(snapshot.AmiodaroneEffect, 0f, 1.5f);
            snapshot.NaloxoneEffect = Mathf.Clamp(snapshot.NaloxoneEffect, 0f, 2.0f);
            snapshot.AntihistamineEffect = Mathf.Clamp(snapshot.AntihistamineEffect, 0f, 1.5f);

            if (_pendingOverdoseFlag)
            {
                snapshot.EpinephrineOverdoseTriggered = true;
                _pendingOverdoseFlag = false;
            }

            return snapshot;
        }

        public float GetCurrentConcentration(DrugType type)
        {
            float sum = 0f;
            for (int i = 0; i < _activeDoses.Count; i++)
            {
                if (_activeDoses[i].Type == type)
                {
                    sum += _activeDoses[i].EvaluateConcentration();
                }
            }
            return sum;
        }

        public int GetRecentEpinephrineDoseCount()
        {
            float now = Time.time;
            _recentEpinephrineTimestamps.RemoveAll(t => (now - t) > EpinephrineOverdoseWindowSec);
            return _recentEpinephrineTimestamps.Count;
        }

        public void ClearAllDrugs()
        {
            _activeDoses.Clear();
            _recentEpinephrineTimestamps.Clear();
            _pendingOverdoseFlag = false;
        }

        private static ActiveDrugDose CreatePharmacokineticProfile(DrugType drug)
        {
            switch (drug)
            {
                case DrugType.IVSaline:
                    return new ActiveDrugDose
                    {
                        Type = drug,
                        OnsetSeconds = 0.5f,
                        PeakSeconds = 2.0f,
                        HalfLifeSeconds = 10f,
                        MaxDurationSeconds = 18f,
                        Potency = 1.0f
                    };

                case DrugType.BloodTransfusion:
                    return new ActiveDrugDose
                    {
                        Type = drug,
                        OnsetSeconds = 0.5f,
                        PeakSeconds = 2.5f,
                        HalfLifeSeconds = 14f,
                        MaxDurationSeconds = 24f,
                        Potency = 1.25f
                    };

                case DrugType.Epinephrine:
                    return new ActiveDrugDose
                    {
                        Type = drug,
                        OnsetSeconds = 1.0f,
                        PeakSeconds = 4.0f,
                        HalfLifeSeconds = 25f,
                        MaxDurationSeconds = 65f,
                        Potency = 1.0f
                    };

                case DrugType.Atropine:
                    return new ActiveDrugDose
                    {
                        Type = drug,
                        OnsetSeconds = 1.5f,
                        PeakSeconds = 5.0f,
                        HalfLifeSeconds = 35f,
                        MaxDurationSeconds = 85f,
                        Potency = 1.0f
                    };

                case DrugType.Amiodarone:
                    return new ActiveDrugDose
                    {
                        Type = drug,
                        OnsetSeconds = 2.0f,
                        PeakSeconds = 6.0f,
                        HalfLifeSeconds = 50f,
                        MaxDurationSeconds = 120f,
                        Potency = 1.0f
                    };

                case DrugType.Naloxone:
                    return new ActiveDrugDose
                    {
                        Type = drug,
                        OnsetSeconds = 0.8f,
                        PeakSeconds = 3.0f,
                        HalfLifeSeconds = 30f,
                        MaxDurationSeconds = 75f,
                        Potency = 1.2f
                    };

                case DrugType.Antihistamine:
                    return new ActiveDrugDose
                    {
                        Type = drug,
                        OnsetSeconds = 2.5f,
                        PeakSeconds = 8.0f,
                        HalfLifeSeconds = 45f,
                        MaxDurationSeconds = 100f,
                        Potency = 1.0f
                    };

                default:
                    return new ActiveDrugDose
                    {
                        Type = drug,
                        OnsetSeconds = 1f,
                        PeakSeconds = 3f,
                        HalfLifeSeconds = 20f,
                        MaxDurationSeconds = 45f,
                        Potency = 1f
                    };
            }
        }

        private static string GetClinicalNote(DrugType drug)
        {
            switch (drug)
            {
                case DrugType.IVSaline: return "IV 0.9% Normal Saline bolus infusing — restoring intravascular volume.";
                case DrugType.BloodTransfusion: return "O-Negative Packed RBCs infusing — rapidly restoring Blood Volume & O2 delivery.";
                case DrugType.Epinephrine: return "Epinephrine 1mg administered — α/β-agonist increasing HR, BP & myocardial tone.";
                case DrugType.Atropine: return "Atropine 0.5mg IV — blocking vagal tone to treat Sinus Bradycardia.";
                case DrugType.Amiodarone: return "Amiodarone 300mg IV — stabilizing myocardial membrane against VFib/VTach.";
                case DrugType.Naloxone: return "Naloxone (Narcan) 0.4mg IV — competitive opioid antagonist restoring respiratory drive.";
                case DrugType.Antihistamine: return "Diphenhydramine IV — H1 blocker reducing anaphylactic histamine cascade.";
                default: return "Medication administered.";
            }
        }
    }
}
