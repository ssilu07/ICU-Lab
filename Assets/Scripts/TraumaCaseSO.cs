using System;
using UnityEngine;

namespace TraumaCraft.Simulation
{
    [CreateAssetMenu(fileName = "TraumaCase", menuName = "TraumaCraft/Trauma Case")]
    public class TraumaCaseSO : ScriptableObject
    {
        [Header("Case Identity")]
        public string CaseId = "case_01";
        public int CaseNumber = 1;
        public string CaseTitle = "Highway Motorcycle Crash";
        public string DiagnosisSubtitle = "Hemorrhagic Shock + Tension Pneumothorax";
        [TextArea(2, 4)] public string ClinicalBriefing;
        public bool IsProLocked = false;
        public bool IsSandboxMode = false;

        [Header("Initial Vitals")]
        public float InitialHeartRate = 128f;
        public float InitialSystolicBP = 82f;
        public float InitialDiastolicBP = 52f;
        public float InitialBloodVolume = 3650f;
        public float InitialSpO2 = 84f;
        public float InitialRespiratoryRate = 26f;
        public float InitialCoreTemp = 36.6f;
        public CardiacRhythm InitialRhythm = CardiacRhythm.SinusTachycardia;

        [Header("Initial Pathologies")]
        public float ExternalBleedRate = 28f;
        public float InternalBleedRate = 0f;
        [Range(0f, 1f)] public float PneumothoraxSeverity = 0.85f;
        [Range(0f, 1f)] public float AirwayObstruction = 0f;
        [Range(0f, 1f)] public float AnaphylaxisSeverity = 0f;
        [Range(0f, 1f)] public float OpioidToxicity = 0f;
        [Range(0f, 1f)] public float NeurogenicVagalTone = 0f;
        [Range(0f, 1f)] public float ArrhythmiaInstability = 0f;

        [Header("Win & Grading Targets")]
        public float TargetStabilizeSeconds = 75f;
        public float RequiredStableHoldSeconds = 5f;
        public bool RequireZeroExternalBleed = true;
        public bool RequireZeroInternalBleed = false;
        public bool RequirePneumothoraxCleared = true;
        public bool RequireUltrasoundDiagnosis = false;

        [Header("Medical Debrief Educational Breakdown")]
        [TextArea(3, 6)] public string MedicalLearningSummary;
        public string[] KeyClinicalSteps;

        /// <summary>
        /// Configures one of the 6 canonical TraumaCraft scenarios onto a TraumaCaseSO instance.
        /// </summary>
        public static void ConfigureBuiltInCase(TraumaCaseSO so, int index)
        {
            switch (index)
            {
                case 0: // Case 01: Highway Motorcycle Crash
                    so.CaseId = "case_01_motorcycle";
                    so.CaseNumber = 1;
                    so.CaseTitle = "Highway Motorcycle Crash";
                    so.DiagnosisSubtitle = "Hemorrhagic Shock + Tension Pneumothorax";
                    so.ClinicalBriefing = "29M high-speed motorcycle collision. Active right femoral arterial hemorrhage and absent right breath sounds with tracheal deviation.";
                    so.IsProLocked = false;
                    so.IsSandboxMode = false;
                    so.InitialHeartRate = 132f;
                    so.InitialSystolicBP = 80f;
                    so.InitialDiastolicBP = 50f;
                    so.InitialBloodVolume = 3550f;
                    so.InitialSpO2 = 82f;
                    so.InitialRespiratoryRate = 28f;
                    so.InitialCoreTemp = 36.4f;
                    so.InitialRhythm = CardiacRhythm.SinusTachycardia;
                    so.ExternalBleedRate = 26f;
                    so.InternalBleedRate = 0f;
                    so.PneumothoraxSeverity = 0.85f;
                    so.AirwayObstruction = 0f;
                    so.AnaphylaxisSeverity = 0f;
                    so.OpioidToxicity = 0f;
                    so.NeurogenicVagalTone = 0f;
                    so.ArrhythmiaInstability = 0f;
                    so.TargetStabilizeSeconds = 65f;
                    so.RequireZeroExternalBleed = true;
                    so.RequirePneumothoraxCleared = true;
                    so.RequireZeroInternalBleed = false;
                    so.RequireUltrasoundDiagnosis = false;
                    so.KeyClinicalSteps = new[] { "Apply Tourniquet to arterial bleed", "Perform 2nd ICS Needle Decompression", "Infuse IV Saline / Blood" };
                    so.MedicalLearningSummary = "Controlling massive arterial hemorrhage with a Tourniquet stops intravascular volume loss, while 2nd ICS Needle Decompression relieves trapped intrathoracic air restoring venous return and SpO2. IV Saline restores preload and normalizes BP.";
                    break;

                case 1: // Case 02: Restaurant Peanut Allergy
                    so.CaseId = "case_02_anaphylaxis";
                    so.CaseNumber = 2;
                    so.CaseTitle = "Restaurant Peanut Allergy";
                    so.DiagnosisSubtitle = "Severe Anaphylactic Shock";
                    so.ClinicalBriefing = "22F sudden throat swelling, stridor, and distributive hypotension (65/40 mmHg) after accidental peanut ingestion.";
                    so.IsProLocked = false;
                    so.IsSandboxMode = false;
                    so.InitialHeartRate = 136f;
                    so.InitialSystolicBP = 65f;
                    so.InitialDiastolicBP = 40f;
                    so.InitialBloodVolume = 4700f;
                    so.InitialSpO2 = 79f;
                    so.InitialRespiratoryRate = 26f;
                    so.InitialCoreTemp = 37.0f;
                    so.InitialRhythm = CardiacRhythm.SinusTachycardia;
                    so.ExternalBleedRate = 0f;
                    so.InternalBleedRate = 0f;
                    so.PneumothoraxSeverity = 0f;
                    so.AirwayObstruction = 0.78f;
                    so.AnaphylaxisSeverity = 0.90f;
                    so.OpioidToxicity = 0f;
                    so.NeurogenicVagalTone = 0f;
                    so.ArrhythmiaInstability = 0f;
                    so.TargetStabilizeSeconds = 60f;
                    so.RequireZeroExternalBleed = false;
                    so.RequirePneumothoraxCleared = false;
                    so.RequireZeroInternalBleed = false;
                    so.RequireUltrasoundDiagnosis = false;
                    so.KeyClinicalSteps = new[] { "Administer Epinephrine (IM/IV)", "Ventilate with Ambu-Bag or Intubate", "Administer IV Saline & Antihistamine" };
                    so.MedicalLearningSummary = "Why Epinephrine worked: Epinephrine is the first-line treatment for anaphylaxis — α1 vasoconstriction immediately reverses distributive hypotension, while β2 agonism dilates constricted airways and halts mast-cell histamine release.";
                    break;

                case 2: // Case 03: Sudden Gym Collapse
                    so.CaseId = "case_03_vfib";
                    so.CaseNumber = 3;
                    so.CaseTitle = "Sudden Gym Collapse";
                    so.DiagnosisSubtitle = "Ventricular Fibrillation Cardiac Arrest";
                    so.ClinicalBriefing = "44M collapsed mid-sprint. Unresponsive, pulseless, chaotic VFib rhythm on monitor. Immediate ACLS resuscitation required!";
                    so.IsProLocked = false;
                    so.IsSandboxMode = false;
                    so.InitialHeartRate = 0f;
                    so.InitialSystolicBP = 0f;
                    so.InitialDiastolicBP = 0f;
                    so.InitialBloodVolume = 5000f;
                    so.InitialSpO2 = 86f;
                    so.InitialRespiratoryRate = 0f;
                    so.InitialCoreTemp = 37.2f;
                    so.InitialRhythm = CardiacRhythm.VFib;
                    so.ExternalBleedRate = 0f;
                    so.InternalBleedRate = 0f;
                    so.PneumothoraxSeverity = 0f;
                    so.AirwayObstruction = 0f;
                    so.AnaphylaxisSeverity = 0f;
                    so.OpioidToxicity = 0f;
                    so.NeurogenicVagalTone = 0f;
                    so.ArrhythmiaInstability = 0.72f;
                    so.TargetStabilizeSeconds = 75f;
                    so.RequireZeroExternalBleed = false;
                    so.RequirePneumothoraxCleared = false;
                    so.RequireZeroInternalBleed = false;
                    so.RequireUltrasoundDiagnosis = false;
                    so.KeyClinicalSteps = new[] { "Start high-quality CPR (100–120 BPM)", "Charge Defibrillator to 200J & SHOCK", "Give Amiodarone 300mg to prevent VFib relapse" };
                    so.MedicalLearningSummary = "Why Defibrillation + Amiodarone worked: High-quality CPR maintains cerebral perfusion until a 200J biphasic shock depolarizes chaotic ventricular myocardium. Amiodarone stabilizes cardiac sodium/potassium channels to prevent VFib recurrence.";
                    break;

                case 3: // Case 04: Midnight Overdose (Pro)
                    so.CaseId = "case_04_overdose";
                    so.CaseNumber = 4;
                    so.CaseTitle = "Midnight Overdose";
                    so.DiagnosisSubtitle = "Opioid Respiratory Depression → Asystole";
                    so.ClinicalBriefing = "31M found unresponsive with pinpoint pupils, RR 4/min, SpO2 62%, rapidly deteriorating into hypoxic Asystole (Flatline).";
                    so.IsProLocked = true;
                    so.IsSandboxMode = false;
                    so.InitialHeartRate = 44f;
                    so.InitialSystolicBP = 74f;
                    so.InitialDiastolicBP = 42f;
                    so.InitialBloodVolume = 4950f;
                    so.InitialSpO2 = 62f;
                    so.InitialRespiratoryRate = 4f;
                    so.InitialCoreTemp = 36.2f;
                    so.InitialRhythm = CardiacRhythm.SinusBradycardia;
                    so.ExternalBleedRate = 0f;
                    so.InternalBleedRate = 0f;
                    so.PneumothoraxSeverity = 0f;
                    so.AirwayObstruction = 0.25f;
                    so.AnaphylaxisSeverity = 0f;
                    so.OpioidToxicity = 0.95f;
                    so.NeurogenicVagalTone = 0.4f;
                    so.ArrhythmiaInstability = 0f;
                    so.TargetStabilizeSeconds = 80f;
                    so.RequireZeroExternalBleed = false;
                    so.RequirePneumothoraxCleared = false;
                    so.RequireZeroInternalBleed = false;
                    so.RequireUltrasoundDiagnosis = false;
                    so.KeyClinicalSteps = new[] { "Ventilate with Ambu-Bag immediately", "Administer Naloxone (Narcan) IV", "If Asystole occurs: CPR + Epinephrine (NEVER shock flatline!)" };
                    so.MedicalLearningSummary = "Why Asystole shouldn't be shocked: Flatline has zero electrical activity to reset — shocking only wastes critical perfusion time. Naloxone reverses opioid μ-receptor respiratory arrest while CPR + Epinephrine restore myocardial excitability.";
                    break;

                case 4: // Case 05: Construction Site Fall (Pro)
                    so.CaseId = "case_05_fall";
                    so.CaseNumber = 5;
                    so.CaseTitle = "Construction Site Fall";
                    so.DiagnosisSubtitle = "Internal Abdominal Bleed + Neurogenic Bradycardia";
                    so.ClinicalBriefing = "38M fell 20 feet onto scaffolding. No visible external bleeding, yet BP is plummeting with severe Sinus Bradycardia (HR 38). Scan abdomen!";
                    so.IsProLocked = true;
                    so.IsSandboxMode = false;
                    so.InitialHeartRate = 38f;
                    so.InitialSystolicBP = 76f;
                    so.InitialDiastolicBP = 44f;
                    so.InitialBloodVolume = 3700f;
                    so.InitialSpO2 = 92f;
                    so.InitialRespiratoryRate = 18f;
                    so.InitialCoreTemp = 36.5f;
                    so.InitialRhythm = CardiacRhythm.SinusBradycardia;
                    so.ExternalBleedRate = 0f;
                    so.InternalBleedRate = 24f;
                    so.PneumothoraxSeverity = 0f;
                    so.AirwayObstruction = 0f;
                    so.AnaphylaxisSeverity = 0f;
                    so.OpioidToxicity = 0f;
                    so.NeurogenicVagalTone = 0.92f;
                    so.ArrhythmiaInstability = 0f;
                    so.TargetStabilizeSeconds = 85f;
                    so.RequireZeroExternalBleed = false;
                    so.RequirePneumothoraxCleared = false;
                    so.RequireZeroInternalBleed = true;
                    so.RequireUltrasoundDiagnosis = true;
                    so.KeyClinicalSteps = new[] { "Scan abdomen with Ultrasound/X-Ray to locate Splenic Rupture", "Apply Surgical Clamp to stop internal bleed", "Give Atropine 0.5mg + Blood Transfusion" };
                    so.MedicalLearningSummary = "FAST Ultrasound scanning detects occult splenic hemorrhage rapidly. Clamping stops internal exsanguination, O-Negative Blood restores oxygen-carrying volume, and Atropine blocks unopposed vagal bradycardia.";
                    break;

                case 5: // Sandbox Mode: Physiology Lab (Pro)
                default:
                    so.CaseId = "sandbox_physiology_lab";
                    so.CaseNumber = 6;
                    so.CaseTitle = "Physiology Lab (Sandbox)";
                    so.DiagnosisSubtitle = "Open Real-Time Human Physiology Simulator";
                    so.ClinicalBriefing = "Healthy baseline patient. Freely trigger arterial bleeds, airway obstruction, pneumothorax, drug overdoses, or defibrillator shocks to observe live ECG and vital sign coupling.";
                    so.IsProLocked = true;
                    so.IsSandboxMode = true;
                    so.InitialHeartRate = 76f;
                    so.InitialSystolicBP = 120f;
                    so.InitialDiastolicBP = 78f;
                    so.InitialBloodVolume = 5000f;
                    so.InitialSpO2 = 98f;
                    so.InitialRespiratoryRate = 16f;
                    so.InitialCoreTemp = 37.0f;
                    so.InitialRhythm = CardiacRhythm.NormalSinus;
                    so.ExternalBleedRate = 0f;
                    so.InternalBleedRate = 0f;
                    so.PneumothoraxSeverity = 0f;
                    so.AirwayObstruction = 0f;
                    so.AnaphylaxisSeverity = 0f;
                    so.OpioidToxicity = 0f;
                    so.NeurogenicVagalTone = 0f;
                    so.ArrhythmiaInstability = 0f;
                    so.TargetStabilizeSeconds = 999f;
                    so.MedicalLearningSummary = "Sandbox Mode: Experiment freely with pharmacology, cardiac arrhythmias, and emergency procedures.";
                    so.KeyClinicalSteps = new[] { "Induce any pathology or test drug pharmacokinetics freely" };
                    break;
            }
        }
    }
}
