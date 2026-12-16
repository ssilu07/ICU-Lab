using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace TraumaCraft.Simulation
{
    public enum CardiacRhythm
    {
        NormalSinus,
        SinusTachycardia,
        SinusBradycardia,
        VTach,
        VFib,
        Asystole
    }

    public enum PatientOutcome
    {
        Active,
        Stabilized,
        Deceased
    }

    /// <summary>
    /// Real-time continuous human physiology simulation engine.
    /// Every vital sign dynamically couples to blood volume, oxygenation, airway patency,
    /// intrathoracic pressure, cardiac rhythm, CPR compressions, and active pharmacology.
    /// </summary>
    public class PhysiologyEngine : MonoBehaviour
    {
        [Header("Core Vital Signs (Live)")]
        [Range(0f, 240f)] public float HeartRate = 78f;
        [Range(0f, 220f)] public float SystolicBP = 120f;
        [Range(0f, 140f)] public float DiastolicBP = 80f;
        [Range(0f, 6500f)] public float BloodVolume = 5000f;
        [Range(0f, 100f)] public float SpO2 = 98f;
        [Range(0f, 45f)] public float RespiratoryRate = 16f;
        [Range(32f, 42f)] public float CoreTemp = 37.0f;
        [Range(0f, 100f)] public float BrainOxygenHealth = 100f;

        [Header("Cardiac Rhythm & Outcome")]
        public CardiacRhythm CurrentRhythm = CardiacRhythm.NormalSinus;
        public PatientOutcome Outcome = PatientOutcome.Active;

        [Header("Active Pathologies")]
        [Tooltip("External arterial/venous blood loss in mL/sec.")]
        public float ExternalBleedRateMlPerSec = 0f;
        [Tooltip("Internal hidden abdominal blood loss in mL/sec.")]
        public float InternalBleedRateMlPerSec = 0f;
        [Tooltip("Tension pneumothorax severity (0 = none, 1 = complete lung collapse).")]
        [Range(0f, 1f)] public float PneumothoraxSeverity = 0f;
        [Tooltip("Airway obstruction severity (0 = clear, 1 = completely blocked).")]
        [Range(0f, 1f)] public float AirwayObstruction = 0f;
        [Tooltip("Anaphylactic vasodilation & bronchospasm severity (0..1).")]
        [Range(0f, 1f)] public float AnaphylaxisSeverity = 0f;
        [Tooltip("Opioid CNS respiratory depression (0..1).")]
        [Range(0f, 1f)] public float OpioidToxicity = 0f;
        [Tooltip("Neurogenic vagal bradycardia tone (0..1).")]
        [Range(0f, 1f)] public float NeurogenicVagalTone = 0f;
        [Tooltip("Myocardial electrical instability driving VFib/VTach relapse (0..1).")]
        [Range(0f, 1f)] public float ArrhythmiaInstability = 0f;

        [Header("Interventions State")]
        public bool IsIntubated = false;
        public bool IsOxygenMaskOn = false;
        public bool IsTourniquetApplied = false;
        public bool IsInternalBleedClamped = false;
        public bool IsPneumothoraxDecompressed = false;
        public bool IsSimulationPaused = false;

        [Header("Visual & Rendering Links")]
        [Tooltip("Realistic articulated 3D human patient rig controller.")]
        public PatientBodyRig PatientRig;
        [Tooltip("Patient body skin renderers using URP_PatientSkinCyanosis shader.")]
        public Renderer[] PatientSkinRenderers;
        [Tooltip("Patient lips & nailbeds renderers using URP_PatientSkinCyanosis with _LipMask = 1.")]
        public Renderer[] PatientLipNailRenderers;
        [Tooltip("Patient chest transform for breathing & CPR animation.")]
        public Transform PatientChestTransform;
        [Tooltip("Optional SkinnedMeshRenderer with chest breath BlendShape at index 0.")]
        public SkinnedMeshRenderer PatientSkinnedMesh;
        public int ChestBreathBlendShapeIndex = 0;
        [Tooltip("URP Global Post-Processing Volume for dynamic critical Vignette.")]
        public Volume PostProcessVolume;

        [Header("Dependencies")]
        public PharmacologySystem Pharmacology;

        // Public computed properties
        public float MeanArterialPressure => DiastolicBP + (SystolicBP - DiastolicBP) / 3f;
        public bool IsInCardiacArrest => CurrentRhythm == CardiacRhythm.VFib || CurrentRhythm == CardiacRhythm.Asystole;
        public bool IsCritical => IsInCardiacArrest || SpO2 < 88f || HeartRate < 45f || HeartRate > 150f || SystolicBP < 85f || BrainOxygenHealth < 60f;
        public float CyanosisFactor => Mathf.Clamp01((85f - SpO2) / 26f);
        public float PallorFactor => Mathf.Clamp01((4200f - BloodVolume) / 1600f);
        public float SweatFactor => (SystolicBP < 90f || HeartRate > 125f)
            ? Mathf.Clamp01(Mathf.Max((90f - SystolicBP) / 35f, (HeartRate - 125f) / 45f))
            : 0f;
        public float EffectiveHeartRate => IsInCardiacArrest ? 0f : HeartRate;
        public float ActiveCPRQuality => _cprQualitySmoothed;
        public bool IsCPRActive => _timeSinceLastCPR < 1.35f;

        // Events
        public event Action<float> OnHeartbeat; // passes current SpO2
        public event Action<CardiacRhythm, CardiacRhythm> OnRhythmChanged;
        public event Action<bool> OnCriticalStateChanged;
        public event Action OnPatientDeath;
        public event Action<string> OnPhysiologyAlert;

        // Internal physiological accumulators
        private float _heartbeatTimer;
        private float _breathPhase;
        private float _hypoxiaArrestTimer;
        private float _hypovolemiaArrestTimer;
        private float _relapseTimer;
        private float _cprCompressionBoostBP;
        private float _cprCompressionDepthVisual;
        private float _cprQualitySmoothed;
        private float _timeSinceLastCPR = 10f;
        private float _manualVentilationBoost;
        private float _manualChestInflationVisual;
        private float _asystoleConversionProgress;
        private bool _wasCritical;

        private Vector3 _initialChestLocalScale = Vector3.one;
        private Vector3 _initialChestLocalPos = Vector3.zero;
        private MaterialPropertyBlock _skinPropBlock;
        private Vignette _vignette;
        private static readonly int CyanosisFactorId = Shader.PropertyToID("_CyanosisFactor");
        private static readonly int PallorFactorId = Shader.PropertyToID("_PallorFactor");
        private static readonly int SweatFactorId = Shader.PropertyToID("_SweatFactor");
        private static readonly int LipMaskId = Shader.PropertyToID("_LipMask");

        private void Awake()
        {
            _skinPropBlock = new MaterialPropertyBlock();
            if (PatientChestTransform != null)
            {
                _initialChestLocalScale = PatientChestTransform.localScale;
                _initialChestLocalPos = PatientChestTransform.localPosition;
            }

            if (PostProcessVolume != null && PostProcessVolume.profile != null)
            {
                PostProcessVolume.profile.TryGet(out _vignette);
            }
        }

        /// <summary>
        /// Resets patient to a clean baseline state before loading a TraumaCaseSO or Sandbox preset.
        /// </summary>
        public void ResetToHealthyBaseline()
        {
            HeartRate = 76f;
            SystolicBP = 120f;
            DiastolicBP = 78f;
            BloodVolume = 5000f;
            SpO2 = 98f;
            RespiratoryRate = 16f;
            CoreTemp = 37.0f;
            BrainOxygenHealth = 100f;

            CurrentRhythm = CardiacRhythm.NormalSinus;
            Outcome = PatientOutcome.Active;

            ExternalBleedRateMlPerSec = 0f;
            InternalBleedRateMlPerSec = 0f;
            PneumothoraxSeverity = 0f;
            AirwayObstruction = 0f;
            AnaphylaxisSeverity = 0f;
            OpioidToxicity = 0f;
            NeurogenicVagalTone = 0f;
            ArrhythmiaInstability = 0f;

            IsIntubated = false;
            IsOxygenMaskOn = false;
            IsTourniquetApplied = false;
            IsInternalBleedClamped = false;
            IsPneumothoraxDecompressed = false;

            _heartbeatTimer = 0f;
            _hypoxiaArrestTimer = 0f;
            _hypovolemiaArrestTimer = 0f;
            _relapseTimer = 0f;
            _cprCompressionBoostBP = 0f;
            _cprQualitySmoothed = 0f;
            _timeSinceLastCPR = 10f;
            _manualVentilationBoost = 0f;
            _asystoleConversionProgress = 0f;

            if (Pharmacology != null)
            {
                Pharmacology.ClearAllDrugs();
            }

            UpdateVisualShaders(0f);
        }

        private void FixedUpdate()
        {
            StepSimulation(Time.fixedDeltaTime);
        }

        /// <summary>
        /// Advances the physiology simulation by dt seconds. Exposed for deterministic EditMode testing.
        /// </summary>
        public void StepSimulation(float dt)
        {
            if (IsSimulationPaused || Outcome == PatientOutcome.Deceased)
            {
                return;
            }

            if (float.IsNaN(dt) || float.IsInfinity(dt) || dt <= 0f)
            {
                return;
            }

            SanitizeInputs();

            // Gather current pharmacological effects
            DrugEffectSnapshot drugs = Pharmacology != null
                ? Pharmacology.EvaluateEffects(dt)
                : DrugEffectSnapshot.Zero;

            UpdatePathologiesFromDrugs(drugs, dt);
            UpdateBloodVolume(drugs, dt);
            UpdateRespirationAndOxygen(drugs, dt);
            UpdateCardiacRhythmAndRate(drugs, dt);
            UpdateBloodPressure(drugs, dt);
            UpdateTemperature(dt);
            UpdateBrainOxygenHealth(dt);
            UpdateHeartbeatTick(dt);

            // Critical state change notification
            bool criticalNow = IsCritical;
            if (criticalNow != _wasCritical)
            {
                _wasCritical = criticalNow;
                OnCriticalStateChanged?.Invoke(criticalNow);
            }
        }

        private static float ClampFinite(float value, float min, float max, float fallback)
        {
            if (float.IsNaN(value) || float.IsInfinity(value)) return fallback;
            return Mathf.Clamp(value, min, max);
        }

        private void SanitizeInputs()
        {
            HeartRate = ClampFinite(HeartRate, 0f, 240f, 76f);
            SystolicBP = ClampFinite(SystolicBP, 0f, 220f, 120f);
            DiastolicBP = ClampFinite(DiastolicBP, 0f, 140f, 78f);
            BloodVolume = ClampFinite(BloodVolume, 1200f, 6000f, 5000f);
            SpO2 = ClampFinite(SpO2, 0f, 100f, 98f);
            RespiratoryRate = ClampFinite(RespiratoryRate, 0f, 45f, 16f);
            CoreTemp = ClampFinite(CoreTemp, 32f, 42f, 37.0f);
            BrainOxygenHealth = ClampFinite(BrainOxygenHealth, 0f, 100f, 100f);

            ExternalBleedRateMlPerSec = ClampFinite(ExternalBleedRateMlPerSec, 0f, 500f, 0f);
            InternalBleedRateMlPerSec = ClampFinite(InternalBleedRateMlPerSec, 0f, 500f, 0f);
            PneumothoraxSeverity = ClampFinite(PneumothoraxSeverity, 0f, 1f, 0f);
            AirwayObstruction = ClampFinite(AirwayObstruction, 0f, 1f, 0f);
            AnaphylaxisSeverity = ClampFinite(AnaphylaxisSeverity, 0f, 1f, 0f);
            OpioidToxicity = ClampFinite(OpioidToxicity, 0f, 1f, 0f);
            NeurogenicVagalTone = ClampFinite(NeurogenicVagalTone, 0f, 1f, 0f);
            ArrhythmiaInstability = ClampFinite(ArrhythmiaInstability, 0f, 1f, 0f);

            _cprQualitySmoothed = ClampFinite(_cprQualitySmoothed, 0f, 1f, 0f);
            _cprCompressionBoostBP = ClampFinite(_cprCompressionBoostBP, 0f, 120f, 0f);
            _manualVentilationBoost = ClampFinite(_manualVentilationBoost, 0f, 1.3f, 0f);
        }

        private void Update()
        {
            float dt = Time.deltaTime;
            UpdateVisualShaders(dt);
            UpdateChestAnimation(dt);
            UpdateCriticalVignette(dt);
        }

        private void UpdatePathologiesFromDrugs(DrugEffectSnapshot drugs, float dt)
        {
            // Epinephrine + Antihistamine reverse Anaphylaxis
            if (AnaphylaxisSeverity > 0f)
            {
                float reversal = drugs.EpinephrineEffect * 0.22f + drugs.AntihistamineEffect * 0.14f;
                if (reversal > 0f)
                {
                    AnaphylaxisSeverity = Mathf.Max(0f, AnaphylaxisSeverity - reversal * dt);
                    AirwayObstruction = Mathf.Max(0f, AirwayObstruction - reversal * 0.85f * dt);
                }
            }

            // Naloxone rapidly reverses Opioid toxicity
            if (OpioidToxicity > 0f && drugs.NaloxoneEffect > 0f)
            {
                OpioidToxicity = Mathf.Max(0f, OpioidToxicity - drugs.NaloxoneEffect * 0.35f * dt);
            }

            // Atropine blocks vagal tone
            if (NeurogenicVagalTone > 0f && drugs.AtropineEffect > 0f)
            {
                NeurogenicVagalTone = Mathf.Max(0f, NeurogenicVagalTone - drugs.AtropineEffect * 0.25f * dt);
            }

            // Amiodarone stabilizes myocardial electrical instability
            if (ArrhythmiaInstability > 0f && drugs.AmiodaroneEffect > 0f)
            {
                ArrhythmiaInstability = Mathf.Max(0f, ArrhythmiaInstability - drugs.AmiodaroneEffect * 0.22f * dt);
            }

            // Rapid Epinephrine overdose induces malignant arrhythmia
            if (drugs.EpinephrineOverdoseTriggered && !IsInCardiacArrest)
            {
                ArrhythmiaInstability = Mathf.Max(ArrhythmiaInstability, 0.85f);
                SetRhythm(CurrentRhythm == CardiacRhythm.VTach ? CardiacRhythm.VFib : CardiacRhythm.VTach);
                OnPhysiologyAlert?.Invoke("EPINEPHRINE TOXICITY! Rapid overdose induced ventricular arrhythmia!");
            }
        }

        private void UpdateBloodVolume(DrugEffectSnapshot drugs, float dt)
        {
            float activeExternalBleed = IsTourniquetApplied ? 0f : ExternalBleedRateMlPerSec;
            float activeInternalBleed = IsInternalBleedClamped ? 0f : InternalBleedRateMlPerSec;
            float totalLoss = activeExternalBleed + activeInternalBleed;

            // IV Saline / Blood Transfusion restores volume
            float fluidGain = drugs.FluidInfusionRateMlPerSec;

            BloodVolume = Mathf.Clamp(BloodVolume + (fluidGain - totalLoss) * dt, 1200f, 6000f);
        }

        private void UpdateRespirationAndOxygen(DrugEffectSnapshot drugs, float dt)
        {
            _manualVentilationBoost = Mathf.Max(0f, _manualVentilationBoost - 0.45f * dt);
            _manualChestInflationVisual = Mathf.Max(0f, _manualChestInflationVisual - 2.6f * dt);

            // Target spontaneous respiratory rate
            float baseRR = 16f;
            float hypovolemiaDrive = Mathf.Clamp01((4500f - BloodVolume) / 1500f) * 12f;
            float hypoxiaDrive = Mathf.Clamp01((94f - SpO2) / 25f) * 10f;
            float pneumoDrive = PneumothoraxSeverity * 10f;
            float opioidSuppression = OpioidToxicity * 15.5f;

            float targetRR;
            if (IsInCardiacArrest)
            {
                targetRR = IsIntubated ? 10f : 0f;
            }
            else
            {
                targetRR = Mathf.Clamp(baseRR + hypovolemiaDrive + hypoxiaDrive + pneumoDrive - opioidSuppression, 0f, 38f);
                if (IsIntubated)
                {
                    targetRR = Mathf.Max(targetRR, 14f);
                }
            }

            RespiratoryRate = Mathf.MoveTowards(RespiratoryRate, targetRR, 6f * dt);

            // Effective alveolar ventilation factor (0..1.25)
            float airwayPatency = IsIntubated ? 1.0f : (1f - AirwayObstruction);
            float lungExpansion = 1f - PneumothoraxSeverity * 0.72f;
            float rrEfficiency = Mathf.Clamp01(RespiratoryRate / 12f);
            float fio2Boost = (IsIntubated || IsOxygenMaskOn) ? 1.18f : 1.0f;

            float effectiveVentilation = (rrEfficiency * airwayPatency * lungExpansion * fio2Boost) + _manualVentilationBoost * lungExpansion;

            // Perfusion is also required to transport O2
            float perfusionFactor = IsInCardiacArrest ? (IsCPRActive ? 0.55f * _cprQualitySmoothed : 0.05f) : Mathf.Clamp01(BloodVolume / 3400f);
            float targetSpO2 = Mathf.Clamp(effectiveVentilation * perfusionFactor * 100f, 25f, 100f);

            // Oxygen climbs faster with active ventilation/O2, falls realistically when hypoxic
            float rate = targetSpO2 > SpO2 ? 5.2f : (2.2f + AirwayObstruction * 2.5f + PneumothoraxSeverity * 2.0f + OpioidToxicity * 1.5f);
            SpO2 = Mathf.MoveTowards(SpO2, targetSpO2, rate * dt);
        }

        private void UpdateCardiacRhythmAndRate(DrugEffectSnapshot drugs, float dt)
        {
            _timeSinceLastCPR += dt;
            if (_timeSinceLastCPR > 1.35f)
            {
                _cprQualitySmoothed = Mathf.MoveTowards(_cprQualitySmoothed, 0f, 1.5f * dt);
            }

            // Deterioration into lethal rhythms from severe hypoxia or exsanguination
            if (!IsInCardiacArrest)
            {
                if (SpO2 < 62f)
                {
                    _hypoxiaArrestTimer += dt;
                    if (_hypoxiaArrestTimer > 12f)
                    {
                        SetRhythm(OpioidToxicity > 0.4f ? CardiacRhythm.Asystole : CardiacRhythm.VFib);
                        OnPhysiologyAlert?.Invoke("HYPOXIC CARDIAC ARREST! Severe desaturation caused cardiac collapse!");
                        _hypoxiaArrestTimer = 0f;
                    }
                }
                else
                {
                    _hypoxiaArrestTimer = Mathf.Max(0f, _hypoxiaArrestTimer - dt * 1.5f);
                }

                if (BloodVolume < 2300f)
                {
                    _hypovolemiaArrestTimer += dt;
                    if (_hypovolemiaArrestTimer > 10f)
                    {
                        SetRhythm(CardiacRhythm.Asystole);
                        OnPhysiologyAlert?.Invoke("EXSANGUINATION ARREST! Critical blood loss caused Asystole!");
                        _hypovolemiaArrestTimer = 0f;
                    }
                }
                else
                {
                    _hypovolemiaArrestTimer = Mathf.Max(0f, _hypovolemiaArrestTimer - dt);
                }

                // Relapse into VFib if myocardial instability is untreated (no Amiodarone)
                if (ArrhythmiaInstability > 0.55f && drugs.AmiodaroneEffect < 0.25f)
                {
                    _relapseTimer += dt * ArrhythmiaInstability;
                    if (_relapseTimer > 18f)
                    {
                        _relapseTimer = 0f;
                        SetRhythm(CardiacRhythm.VFib);
                        OnPhysiologyAlert?.Invoke("ARRHYTHMIA RELAPSE! Patient reverted to VFib — administer Amiodarone!");
                    }
                }
            }
            else if (CurrentRhythm == CardiacRhythm.Asystole)
            {
                // Asystole conversion: Requires BOTH active CPR AND Epinephrine onboard (plus oxygen helps)
                if (IsCPRActive && drugs.EpinephrineEffect > 0.3f)
                {
                    float conversionRate = 0.14f * _cprQualitySmoothed * Mathf.Clamp(drugs.EpinephrineEffect, 0.3f, 1.5f);
                    if (SpO2 > 75f) conversionRate *= 1.35f;
                    _asystoleConversionProgress += conversionRate * dt;

                    if (_asystoleConversionProgress >= 1f)
                    {
                        _asystoleConversionProgress = 0f;
                        // Converts Asystole into shockable VFib (or Sinus if etiology fixed)
                        if (OpioidToxicity < 0.2f && SpO2 > 82f && ArrhythmiaInstability < 0.3f)
                        {
                            SetRhythm(CardiacRhythm.NormalSinus);
                            HeartRate = 84f;
                            OnPhysiologyAlert?.Invoke("ROSC ACHIEVED! CPR + Epinephrine restored spontaneous circulation!");
                        }
                        else
                        {
                            SetRhythm(CardiacRhythm.VFib);
                            OnPhysiologyAlert?.Invoke("RHYTHM CHANGE! Asystole converted to shockable VFib — Defibrillate now!");
                        }
                    }
                }
            }

            // Compute target HeartRate based on rhythm & compensatory physiology
            float targetHR = 76f;
            switch (CurrentRhythm)
            {
                case CardiacRhythm.Asystole:
                case CardiacRhythm.VFib:
                    targetHR = 0f;
                    break;

                case CardiacRhythm.VTach:
                    targetHR = 175f + drugs.EpinephrineEffect * 15f;
                    break;

                case CardiacRhythm.SinusBradycardia:
                case CardiacRhythm.NormalSinus:
                case CardiacRhythm.SinusTachycardia:
                    float hypovolemiaComp = Mathf.Clamp01((4800f - BloodVolume) / 1800f) * 68f;
                    float pneumoComp = PneumothoraxSeverity * 42f;
                    float anaphylaxisComp = AnaphylaxisSeverity * 52f;
                    float hypoxiaComp = Mathf.Clamp01((94f - SpO2) / 30f) * 28f;
                    float epiChronotropy = drugs.EpinephrineEffect * 42f;
                    float atropineBoost = drugs.AtropineEffect * 44f;
                    float vagalDrop = NeurogenicVagalTone * 46f;
                    float amioSlowing = drugs.AmiodaroneEffect * 12f;

                    targetHR = Mathf.Clamp(
                        76f + hypovolemiaComp + pneumoComp + anaphylaxisComp + hypoxiaComp + epiChronotropy + atropineBoost - vagalDrop - amioSlowing,
                        28f, 185f);

                    // Automatic Sinus classification
                    if (targetHR > 110f && CurrentRhythm != CardiacRhythm.SinusTachycardia)
                    {
                        SetRhythm(CardiacRhythm.SinusTachycardia);
                    }
                    else if (targetHR < 50f && CurrentRhythm != CardiacRhythm.SinusBradycardia)
                    {
                        SetRhythm(CardiacRhythm.SinusBradycardia);
                    }
                    else if (targetHR >= 50f && targetHR <= 110f && CurrentRhythm != CardiacRhythm.NormalSinus)
                    {
                        SetRhythm(CardiacRhythm.NormalSinus);
                    }
                    break;
            }

            HeartRate = Mathf.MoveTowards(HeartRate, targetHR, 28f * dt);
        }

        private void UpdateBloodPressure(DrugEffectSnapshot drugs, float dt)
        {
            _cprCompressionBoostBP = Mathf.MoveTowards(_cprCompressionBoostBP, 0f, 115f * dt);

            float targetSys;
            float targetDia;

            if (IsInCardiacArrest)
            {
                // Zero intrinsic BP; only CPR generates temporary arterial pressure waves
                targetSys = _cprCompressionBoostBP;
                targetDia = _cprCompressionBoostBP * 0.38f;
            }
            else if (CurrentRhythm == CardiacRhythm.VTach)
            {
                // Pulseless / low-output VTach
                targetSys = 62f * Mathf.Clamp01(BloodVolume / 4500f) + _cprCompressionBoostBP * 0.4f;
                targetDia = 38f * Mathf.Clamp01(BloodVolume / 4500f);
            }
            else
            {
                // Stroke Volume depends on BloodVolume and venous return (compressed by Tension Pneumothorax)
                float preload = Mathf.Clamp((BloodVolume - 1800f) / 3200f, 0.12f, 1.15f);
                float venousReturn = 1f - PneumothoraxSeverity * 0.48f;

                // Bradycardia (<50) or extreme tachycardia (>155) reduces cardiac output
                float hrEfficiency = 1f;
                if (HeartRate < 50f) hrEfficiency = Mathf.Lerp(0.55f, 1f, (HeartRate - 25f) / 25f);
                else if (HeartRate > 150f) hrEfficiency = Mathf.Lerp(1f, 0.72f, (HeartRate - 150f) / 40f);

                // Systemic Vascular Resistance (SVR): Anaphylaxis causes severe vasodilation; Epi causes vasoconstriction
                float svr = 1f - AnaphylaxisSeverity * 0.52f + drugs.EpinephrineEffect * 0.28f;
                svr = Mathf.Clamp(svr, 0.35f, 1.45f);

                float cardiacOutput = preload * venousReturn * hrEfficiency * svr;
                targetSys = Mathf.Clamp(120f * cardiacOutput, 35f, 200f);
                targetDia = Mathf.Clamp(78f * cardiacOutput * (0.9f + 0.1f * svr), 20f, 125f);
            }

            float bpLerpRate = IsInCardiacArrest ? 95f : 22f;
            SystolicBP = Mathf.MoveTowards(SystolicBP, targetSys, bpLerpRate * dt);
            DiastolicBP = Mathf.MoveTowards(DiastolicBP, targetDia, bpLerpRate * dt);
        }

        private void UpdateTemperature(float dt)
        {
            // Hypovolemic shock slightly lowers core temperature
            float targetTemp = 37.0f - Mathf.Clamp01((4500f - BloodVolume) / 2500f) * 1.4f;
            CoreTemp = Mathf.MoveTowards(CoreTemp, targetTemp, 0.08f * dt);
        }

        private void UpdateBrainOxygenHealth(float dt)
        {
            bool brainHypoxic = IsInCardiacArrest || SpO2 < 70f || MeanArterialPressure < 45f;

            if (brainHypoxic)
            {
                float decayPerSec = 0f;
                if (IsInCardiacArrest)
                {
                    decayPerSec = 3.6f;
                    // Quality CPR preserves cerebral perfusion by up to 78%
                    if (IsCPRActive)
                    {
                        decayPerSec *= (1f - 0.78f * _cprQualitySmoothed);
                    }
                }
                else
                {
                    if (SpO2 < 70f) decayPerSec += Mathf.Lerp(0.6f, 3.0f, (70f - SpO2) / 35f);
                    if (MeanArterialPressure < 45f) decayPerSec += Mathf.Lerp(0.4f, 1.8f, (45f - MeanArterialPressure) / 30f);
                }

                BrainOxygenHealth = Mathf.Max(0f, BrainOxygenHealth - decayPerSec * dt);

                if (BrainOxygenHealth <= 0f)
                {
                    Outcome = PatientOutcome.Deceased;
                    SetRhythm(CardiacRhythm.Asystole);
                    HeartRate = 0f;
                    SystolicBP = 0f;
                    DiastolicBP = 0f;
                    OnPatientDeath?.Invoke();
                }
            }
            else if (SpO2 >= 85f && MeanArterialPressure >= 60f)
            {
                BrainOxygenHealth = Mathf.Min(100f, BrainOxygenHealth + 1.25f * dt);
            }
        }

        private void UpdateHeartbeatTick(float dt)
        {
            if (IsInCardiacArrest || HeartRate <= 1f)
            {
                _heartbeatTimer = 0f;
                return;
            }

            float beatInterval = 60f / Mathf.Max(HeartRate, 20f);
            _heartbeatTimer += dt;
            if (_heartbeatTimer >= beatInterval)
            {
                _heartbeatTimer -= beatInterval;
                OnHeartbeat?.Invoke(SpO2);
            }
        }

        #region Public Medical Intervention APIs

        public void SetRhythm(CardiacRhythm newRhythm)
        {
            if (CurrentRhythm == newRhythm) return;
            CardiacRhythm old = CurrentRhythm;
            CurrentRhythm = newRhythm;
            OnRhythmChanged?.Invoke(old, newRhythm);
        }

        /// <summary>
        /// Called by CPRMinigameController on each chest compression.
        /// quality: 0..1 based on 100-120 BPM rhythm accuracy.
        /// </summary>
        public void ApplyCPRCompressionImpulse(float quality)
        {
            if (Outcome == PatientOutcome.Deceased) return;

            float safeQuality = ClampFinite(quality, 0f, 1f, 0f);
            _timeSinceLastCPR = 0f;
            _cprQualitySmoothed = Mathf.Lerp(_cprQualitySmoothed, safeQuality, 0.45f);
            _cprCompressionBoostBP = Mathf.Lerp(32f, 78f, safeQuality);
            _cprCompressionDepthVisual = 1f;
            if (PatientRig != null) PatientRig.TriggerCPRCompressionImpulse();

            // Slight immediate arterial pulse notification if in arrest
            if (IsInCardiacArrest)
            {
                OnHeartbeat?.Invoke(SpO2);
            }
        }

        /// <summary>
        /// Called by AirwayTool when squeezing the Bag-Valve Mask (Ambu Bag).
        /// </summary>
        public void ApplyManualVentilationBurst(float efficiency = 1f)
        {
            if (Outcome == PatientOutcome.Deceased) return;

            float safeEfficiency = ClampFinite(efficiency, 0f, 2f, 0f);
            float patency = IsIntubated ? 1f : Mathf.Clamp(1f - AirwayObstruction * 0.7f, 0.25f, 1f);
            _manualVentilationBoost = Mathf.Clamp(_manualVentilationBoost + 0.65f * safeEfficiency * patency, 0f, 1.3f);
            _manualChestInflationVisual = 1f;
            if (PatientRig != null) PatientRig.TriggerManualBreathImpulse();
        }

        /// <summary>
        /// Called by AirwayTool when Endotracheal Tube is secured.
        /// </summary>
        public void SecureEndotrachealIntubation()
        {
            IsIntubated = true;
            AirwayObstruction = 0f;
            OnPhysiologyAlert?.Invoke("AIRWAY SECURED: Endotracheal tube placed. Mechanical O2 ventilation active.");
        }

        /// <summary>
        /// Called by BleedingControlTool when Tourniquet / Pressure Bandage is tightened.
        /// </summary>
        public void SetTourniquetTightness(float normalizedTightness)
        {
            normalizedTightness = Mathf.Clamp01(normalizedTightness);
            if (normalizedTightness >= 0.95f)
            {
                IsTourniquetApplied = true;
                ExternalBleedRateMlPerSec = 0f;
            }
        }

        /// <summary>
        /// Called by ThoracostomyTool when Needle Decompression is performed on 2nd ICS.
        /// </summary>
        public void DecompressTensionPneumothorax()
        {
            if (PneumothoraxSeverity <= 0.01f) return;
            PneumothoraxSeverity = 0f;
            IsPneumothoraxDecompressed = true;
            OnPhysiologyAlert?.Invoke("DECOMPRESSION SUCCESS: Pressurized air evacuated — right lung re-expanding!");
        }

        /// <summary>
        /// Called by SurgicalClampTool when internal abdominal bleed is clamped.
        /// </summary>
        public void ClampInternalHemorrhage()
        {
            if (InternalBleedRateMlPerSec <= 0.01f) return;
            InternalBleedRateMlPerSec = 0f;
            IsInternalBleedClamped = true;
            OnPhysiologyAlert?.Invoke("HEMOSTASIS ACHIEVED: Splenic artery clamped — internal bleeding stopped!");
        }

        /// <summary>
        /// Called by DefibrillatorController upon electrical discharge.
        /// Returns true if rhythm converted to NormalSinus.
        /// </summary>
        public bool ApplyDefibrillationShock(int joules, out string medicalFeedback)
        {
            if (Outcome == PatientOutcome.Deceased)
            {
                medicalFeedback = "Patient has expired.";
                return false;
            }

            if (CurrentRhythm == CardiacRhythm.Asystole)
            {
                medicalFeedback = "Asystole is non-shockable! Perform CPR + Epinephrine.";
                OnPhysiologyAlert?.Invoke(medicalFeedback);
                return false;
            }

            if (CurrentRhythm == CardiacRhythm.VFib || CurrentRhythm == CardiacRhythm.VTach)
            {
                // Success probability scales with joules (200J optimal biphasic) and SpO2/BloodVolume
                float energyFactor = joules >= 200 ? 1.0f : (joules >= 150 ? 0.85f : 0.55f);
                float physiologyFactor = (SpO2 > 60f && BloodVolume > 2800f) ? 1.0f : 0.7f;
                bool converted = (energyFactor * physiologyFactor) >= 0.75f || UnityEngine.Random.value < (energyFactor * physiologyFactor);

                if (converted)
                {
                    SetRhythm(CardiacRhythm.NormalSinus);
                    HeartRate = 88f;
                    _relapseTimer = 0f;
                    medicalFeedback = $"DEFIBRILLATION SUCCESS ({joules}J): Sinus rhythm restored!";
                    OnPhysiologyAlert?.Invoke(medicalFeedback);
                    return true;
                }
                else
                {
                    medicalFeedback = $"Shock ({joules}J) failed to convert! Increase to 200J, continue CPR & check Amiodarone.";
                    OnPhysiologyAlert?.Invoke(medicalFeedback);
                    return false;
                }
            }

            // Shocking a perfusing sinus rhythm can induce R-on-T VFib!
            if (joules >= 150)
            {
                SetRhythm(CardiacRhythm.VFib);
                medicalFeedback = "WARNING: Unsynchronized shock on sinus rhythm induced VFib!";
            }
            else
            {
                medicalFeedback = "Warning: Patient already has a perfusing rhythm — do not shock!";
            }
            OnPhysiologyAlert?.Invoke(medicalFeedback);
            return false;
        }

        #endregion

        #region Visual & Shader Feedback

        private void UpdateVisualShaders(float dt)
        {
            float cyanosis = CyanosisFactor;
            float pallor = PallorFactor;
            float sweat = SweatFactor;

            if (PatientSkinRenderers != null)
            {
                for (int i = 0; i < PatientSkinRenderers.Length; i++)
                {
                    Renderer rend = PatientSkinRenderers[i];
                    if (rend == null) continue;
                    rend.GetPropertyBlock(_skinPropBlock);
                    _skinPropBlock.SetFloat(CyanosisFactorId, cyanosis);
                    _skinPropBlock.SetFloat(PallorFactorId, pallor);
                    _skinPropBlock.SetFloat(SweatFactorId, sweat);
                    _skinPropBlock.SetFloat(LipMaskId, 0f);
                    rend.SetPropertyBlock(_skinPropBlock);
                }
            }

            if (PatientLipNailRenderers != null)
            {
                for (int i = 0; i < PatientLipNailRenderers.Length; i++)
                {
                    Renderer rend = PatientLipNailRenderers[i];
                    if (rend == null) continue;
                    rend.GetPropertyBlock(_skinPropBlock);
                    _skinPropBlock.SetFloat(CyanosisFactorId, cyanosis);
                    _skinPropBlock.SetFloat(PallorFactorId, pallor);
                    _skinPropBlock.SetFloat(SweatFactorId, sweat * 0.25f);
                    _skinPropBlock.SetFloat(LipMaskId, 1f);
                    rend.SetPropertyBlock(_skinPropBlock);
                }
            }
        }

        private void UpdateChestAnimation(float dt)
        {
            _cprCompressionDepthVisual = Mathf.MoveTowards(_cprCompressionDepthVisual, 0f, 6.5f * dt);

            float breathsPerSec = Mathf.Max(0f, RespiratoryRate) / 60f;
            _breathPhase += breathsPerSec * Mathf.PI * 2f * dt;
            float spontaneousRise = (RespiratoryRate > 0.5f && !IsInCardiacArrest)
                ? (Mathf.Sin(_breathPhase) * 0.5f + 0.5f) * (1f - PneumothoraxSeverity * 0.5f)
                : 0f;

            float totalExpansion = Mathf.Clamp01(Mathf.Max(spontaneousRise, _manualChestInflationVisual));

            if (PatientSkinnedMesh != null && PatientSkinnedMesh.sharedMesh != null &&
                ChestBreathBlendShapeIndex >= 0 && ChestBreathBlendShapeIndex < PatientSkinnedMesh.sharedMesh.blendShapeCount)
            {
                PatientSkinnedMesh.SetBlendShapeWeight(ChestBreathBlendShapeIndex, totalExpansion * 100f);
            }

            if (PatientChestTransform != null)
            {
                float yScale = _initialChestLocalScale.y * (1f + totalExpansion * 0.09f - _cprCompressionDepthVisual * 0.22f);
                PatientChestTransform.localScale = new Vector3(_initialChestLocalScale.x, yScale, _initialChestLocalScale.z);
                PatientChestTransform.localPosition = _initialChestLocalPos + Vector3.down * (_cprCompressionDepthVisual * 0.035f);
            }
        }

        private void UpdateCriticalVignette(float dt)
        {
            if (_vignette == null) return;

            float targetIntensity = 0f;
            if (Outcome == PatientOutcome.Deceased)
            {
                targetIntensity = 0.62f;
            }
            else if (IsInCardiacArrest)
            {
                // Cardiac Arrest: intense pulse 0.34 <-> 0.54
                targetIntensity = 0.44f + Mathf.Sin(Time.time * 6.5f) * 0.10f;
            }
            else if (IsCritical)
            {
                // Critical Shock: soft pulse 0.18 <-> 0.30
                targetIntensity = 0.24f + Mathf.Sin(Time.time * 3.8f) * 0.06f;
            }

            _vignette.smoothness.value = 0.45f;
            _vignette.intensity.value = Mathf.Lerp(_vignette.intensity.value, targetIntensity, 6f * dt);
            _vignette.color.value = Color.Lerp(new Color(0.18f, 0.01f, 0.02f), new Color(0.85f, 0.04f, 0.06f), Mathf.Clamp01(targetIntensity * 1.8f));
        }

        #endregion
    }
}
