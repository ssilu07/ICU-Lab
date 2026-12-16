using System;
using System.Collections.Generic;
using UnityEngine;

namespace TraumaCraft.Simulation
{
    public struct CaseDebriefReport
    {
        public string CaseId;
        public string CaseTitle;
        public bool Survived;
        public float ElapsedSeconds;
        public string Grade; // S, A, B, C, F
        public int AccuracyScore; // 0..100
        public string MedicalLearningBreakdown;
        public string ClinicalNotes;
    }

    /// <summary>
    /// Manages loading all 5 Trauma Cases + Sandbox Mode, evaluating real-time stabilization
    /// or patient death, tracking medical accuracy, and producing the Post-Case Debrief Card.
    /// </summary>
    public class CaseManager : MonoBehaviour
    {
        [Header("Core Systems")]
        public PhysiologyEngine Physiology;
        public PharmacologySystem Pharmacology;
        public MedicalToolManager ToolManager;
        public ProgressionAndStoreManager Progression;

        [Header("Playable Cases (5 Cases + Sandbox)")]
        public List<TraumaCaseSO> Cases = new List<TraumaCaseSO>();

        public TraumaCaseSO ActiveCase { get; private set; }
        public float CaseElapsedSeconds { get; private set; }
        public float StableHoldTimer { get; private set; }
        public bool IsCaseRunning { get; private set; }

        public event Action<TraumaCaseSO> OnCaseLoaded;
        public event Action<CaseDebriefReport> OnCaseCompleted;
        public event Action<string> OnClinicalToast;

        private readonly List<string> _clinicalActionLog = new List<string>();
        private int _clinicalMistakes;

        private void Awake()
        {
            EnsureDefaultCasesExist();
        }

        private void OnEnable()
        {
            if (Physiology != null)
            {
                Physiology.OnPatientDeath += HandlePatientDeath;
                Physiology.OnPhysiologyAlert += HandleClinicalToast;
            }
            if (Pharmacology != null)
            {
                Pharmacology.OnDrugAdministered += HandleDrugAdministered;
            }
            if (ToolManager != null && ToolManager.DefibController != null)
            {
                ToolManager.DefibController.OnShockDelivered += HandleShockDelivered;
            }
            if (ToolManager != null && ToolManager.ScannerTool != null)
            {
                ToolManager.ScannerTool.OnPathologyDiagnosed += HandleClinicalToast;
            }
        }

        private void OnDisable()
        {
            if (Physiology != null)
            {
                Physiology.OnPatientDeath -= HandlePatientDeath;
                Physiology.OnPhysiologyAlert -= HandleClinicalToast;
            }
            if (Pharmacology != null)
            {
                Pharmacology.OnDrugAdministered -= HandleDrugAdministered;
            }
            if (ToolManager != null && ToolManager.DefibController != null)
            {
                ToolManager.DefibController.OnShockDelivered -= HandleShockDelivered;
            }
            if (ToolManager != null && ToolManager.ScannerTool != null)
            {
                ToolManager.ScannerTool.OnPathologyDiagnosed -= HandleClinicalToast;
            }
        }

        private void Start()
        {
            // Automatically boot into Case 01 so the ER is immediately alive and playable
            if (Cases.Count > 0 && ActiveCase == null)
            {
                LoadCase(0);
            }
        }

        private void EnsureDefaultCasesExist()
        {
            if (Cases != null && Cases.Count >= 6) return;
            Cases = new List<TraumaCaseSO>(6);
            for (int i = 0; i < 6; i++)
            {
                TraumaCaseSO so = ScriptableObject.CreateInstance<TraumaCaseSO>();
                TraumaCaseSO.ConfigureBuiltInCase(so, i);
                Cases.Add(so);
            }
        }

        public bool LoadCase(int index)
        {
            EnsureDefaultCasesExist();
            if (index < 0 || index >= Cases.Count) return false;

            TraumaCaseSO target = Cases[index];
            if (target.IsProLocked && Progression != null && !Progression.HasProSurgeonPass)
            {
                OnClinicalToast?.Invoke($"'{target.CaseTitle}' requires Pro Surgeon Pass!");
                Progression.OpenStorePrompt(target.CaseTitle);
                return false;
            }

            ActiveCase = target;
            CaseElapsedSeconds = 0f;
            StableHoldTimer = 0f;
            _clinicalMistakes = 0;
            _clinicalActionLog.Clear();
            IsCaseRunning = true;

            if (ToolManager != null) ToolManager.ResetAllTools();
            if (ToolManager != null && ToolManager.ScannerTool != null) ToolManager.ScannerTool.ResetDiagnostics();

            if (Physiology != null)
            {
                Physiology.ResetToHealthyBaseline();
                Physiology.HeartRate = target.InitialHeartRate;
                Physiology.SystolicBP = target.InitialSystolicBP;
                Physiology.DiastolicBP = target.InitialDiastolicBP;
                Physiology.BloodVolume = target.InitialBloodVolume;
                Physiology.SpO2 = target.InitialSpO2;
                Physiology.RespiratoryRate = target.InitialRespiratoryRate;
                Physiology.CoreTemp = target.InitialCoreTemp;
                Physiology.CurrentRhythm = target.InitialRhythm;

                Physiology.ExternalBleedRateMlPerSec = target.ExternalBleedRate;
                Physiology.InternalBleedRateMlPerSec = target.InternalBleedRate;
                Physiology.PneumothoraxSeverity = target.PneumothoraxSeverity;
                Physiology.AirwayObstruction = target.AirwayObstruction;
                Physiology.AnaphylaxisSeverity = target.AnaphylaxisSeverity;
                Physiology.OpioidToxicity = target.OpioidToxicity;
                Physiology.NeurogenicVagalTone = target.NeurogenicVagalTone;
                Physiology.ArrhythmiaInstability = target.ArrhythmiaInstability;
            }

            OnCaseLoaded?.Invoke(target);
            OnClinicalToast?.Invoke($"CASE {target.CaseNumber:00}: {target.CaseTitle} — {target.DiagnosisSubtitle}");
            return true;
        }

        public void RestartActiveCase()
        {
            if (ActiveCase == null) return;
            int idx = Cases.IndexOf(ActiveCase);
            if (idx >= 0) LoadCase(idx);
        }

        private void Update()
        {
            if (!IsCaseRunning || ActiveCase == null || Physiology == null) return;
            if (Physiology.Outcome != PatientOutcome.Active) return;

            CaseElapsedSeconds += Time.deltaTime;

            // Sandbox mode never auto-ends on stabilization
            if (ActiveCase.IsSandboxMode) return;

            if (IsPatientStabilizedForCase())
            {
                StableHoldTimer += Time.deltaTime;
                if (StableHoldTimer >= ActiveCase.RequiredStableHoldSeconds)
                {
                    CompleteCase(survived: true);
                }
            }
            else
            {
                StableHoldTimer = Mathf.Max(0f, StableHoldTimer - Time.deltaTime * 0.5f);
            }
        }

        private bool IsPatientStabilizedForCase()
        {
            if (Physiology.IsInCardiacArrest || Physiology.CurrentRhythm == CardiacRhythm.VTach) return false;
            if (Physiology.HeartRate < 50f || Physiology.HeartRate > 125f) return false;
            if (Physiology.SystolicBP < 95f) return false;
            if (Physiology.SpO2 < 92f) return false;
            if (Physiology.BrainOxygenHealth < 35f) return false;

            if (ActiveCase.RequireZeroExternalBleed && Physiology.ExternalBleedRateMlPerSec > 0.5f) return false;
            if (ActiveCase.RequireZeroInternalBleed && Physiology.InternalBleedRateMlPerSec > 0.5f) return false;
            if (ActiveCase.RequirePneumothoraxCleared && Physiology.PneumothoraxSeverity > 0.1f) return false;
            if (ActiveCase.RequireUltrasoundDiagnosis && ToolManager != null && ToolManager.ScannerTool != null &&
                !ToolManager.ScannerTool.HasDiagnosedInternalBleed) return false;

            if (Physiology.AnaphylaxisSeverity > 0.25f) return false;
            if (Physiology.OpioidToxicity > 0.25f) return false;

            return true;
        }

        private void HandlePatientDeath()
        {
            if (!IsCaseRunning || ActiveCase == null || ActiveCase.IsSandboxMode) return;
            CompleteCase(survived: false);
        }

        private void HandleDrugAdministered(DrugType drug, string note)
        {
            _clinicalActionLog.Add($"[{CaseElapsedSeconds:F0}s] {drug}");
            if (note.Contains("OVERDOSE")) _clinicalMistakes += 2;
            OnClinicalToast?.Invoke(note);
        }

        private void HandleShockDelivered(int joules, bool converted, string feedback)
        {
            _clinicalActionLog.Add($"[{CaseElapsedSeconds:F0}s] Defib {joules}J ({(converted ? "ROSC" : "No Conv")})");
            if (feedback.Contains("non-shockable") || feedback.Contains("WARNING"))
            {
                _clinicalMistakes += 2;
            }
            OnClinicalToast?.Invoke(feedback);
        }

        private void HandleClinicalToast(string msg)
        {
            OnClinicalToast?.Invoke(msg);
        }

        private void CompleteCase(bool survived)
        {
            IsCaseRunning = false;
            if (Physiology != null && survived)
            {
                Physiology.Outcome = PatientOutcome.Stabilized;
            }

            int score = 0;
            string grade = "F";

            if (survived)
            {
                float timeRatio = CaseElapsedSeconds / Mathf.Max(20f, ActiveCase.TargetStabilizeSeconds);
                int timePenalty = timeRatio > 1f ? Mathf.RoundToInt((timeRatio - 1f) * 35f) : 0;
                int brainBonus = Physiology != null ? Mathf.RoundToInt((Physiology.BrainOxygenHealth - 70f) * 0.4f) : 0;
                int mistakePenalty = _clinicalMistakes * 12;

                score = Mathf.Clamp(100 - timePenalty - mistakePenalty + Mathf.Max(0, brainBonus), 45, 100);
                grade = score >= 92 ? "S" : (score >= 82 ? "A" : (score >= 70 ? "B" : "C"));

                if (Progression != null)
                {
                    Progression.RecordCaseResult(ActiveCase.CaseId, grade, score, CaseElapsedSeconds);
                }
            }

            string notes = survived
                ? $"Patient stabilized in {CaseElapsedSeconds:F1}s with {Mathf.RoundToInt(Physiology.BrainOxygenHealth)}% Brain O2 preserved."
                : $"Patient expired at {CaseElapsedSeconds:F1}s due to cerebral hypoxia (Brain O2 reached 0%).";

            CaseDebriefReport report = new CaseDebriefReport
            {
                CaseId = ActiveCase.CaseId,
                CaseTitle = ActiveCase.CaseTitle,
                Survived = survived,
                ElapsedSeconds = CaseElapsedSeconds,
                Grade = grade,
                AccuracyScore = score,
                MedicalLearningBreakdown = ActiveCase.MedicalLearningSummary,
                ClinicalNotes = notes
            };

            OnCaseCompleted?.Invoke(report);
        }
    }
}
