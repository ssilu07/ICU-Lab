using System;
using System.Collections;
using TMPro;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// AAA Mobile-First ER HUD Controller for ICU Lab (TraumaCraft).
    /// Drives Top Compact Vitals Strip (Golden-Hour Timer, mini HR/SpO2/BP, Brain O2 bar),
    /// Side Camera Quick-Pills, Categorized Bottom Thumb-Zone Dock (Tools/Meds/Scan/Lab),
    /// Clinical Toasts, Pro Surgeon Pass Modal, and Animated Post-Case Medical Debrief Card.
    /// </summary>
    public class TraumaCraftHUDController : MonoBehaviour
    {
        // AAA Clinical-Arcade Color Palette
        public static readonly Color ColorECGEmerald = new Color(0.00f, 0.961f, 0.627f, 1f);  // #00F5A0
        public static readonly Color ColorDefibCyan = new Color(0.00f, 0.851f, 0.961f, 1f);   // #00D9F5
        public static readonly Color ColorCrimson = new Color(1.00f, 0.180f, 0.329f, 1f);     // #FF2E54
        public static readonly Color ColorAmber = new Color(1.00f, 0.722f, 0.00f, 1f);        // #FFB800

        [Header("Core Systems")]
        public PhysiologyEngine Physiology;
        public PharmacologySystem Pharmacology;
        public MedicalToolManager ToolManager;
        public CaseManager CaseManager;
        public ERCameraController CameraController;
        public ProgressionAndStoreManager Progression;
        public MedicalAudioHaptics AudioHaptics;

        [Header("Top Compact Vitals Strip")]
        public TMP_Text ActiveCaseTitleText;
        public TMP_Text TimerText;
        public Image TimerBadgeBackground;
        public TMP_Text MiniHRText;
        public TMP_Text MiniSpO2Text;
        public TMP_Text MiniBPText;
        public Image BrainO2BarFill;
        public Image TopStripAlarmBorder;
        public TMP_Text ClinicalToastText;
        public GameObject ToastBannerRoot;

        [Header("Categorized Bottom Thumb-Zone Dock")]
        public GameObject[] DockCategoryPanes;
        public Image[] DockTabIndicators;

        [Header("Case Selector & Sandbox Panels")]
        public GameObject CaseSelectorModal;
        public GameObject SandboxControlsPanel;

        [Header("Post-Case Medical Debrief Card")]
        public GameObject DebriefCardRoot;
        public TMP_Text DebriefStatusText;
        public TMP_Text DebriefGradeText;
        public TMP_Text DebriefGradeLetterText;
        public Image DebriefGradeBadgeImage;
        public TMP_Text DebriefStatsText;
        public TMP_Text DebriefLearningText;

        [Header("Pro Surgeon Pass Modal")]
        public GameObject ProStoreModalRoot;
        public TMP_Text ProStoreFeatureText;

        [Header("Medical Disclaimer & Info / Privacy")]
        public GameObject DisclaimerModalRoot;
        public TMP_Text DisclaimerBodyText;
        public GameObject InfoPrivacyModalRoot;
        public TMP_Text InfoPrivacyBodyText;
        public string PrivacyPolicyUrl = "https://iculab.app/privacy";

        [Header("Settings Panel")]
        public GameObject SettingsModalRoot;
        public UnityEngine.UI.Toggle AudioMuteToggle;
        public UnityEngine.UI.Slider VolumeSlider;
        public TMP_Text VolumeValueText;
        public UnityEngine.UI.Toggle HapticsToggle;
        public UnityEngine.UI.Toggle GraphicsHighToggle;
        public TMP_Text GraphicsQualityLabel;

        private const string PrefDisclaimerAccepted = "TraumaCraft_DisclaimerAccepted";
        private const string PrefGraphicsQuality = "TraumaCraft_GraphicsQuality";
        private const string DisclaimerCopy = "For educational and simulation purposes only â€” not a substitute for professional medical advice or training.";

        private CaseDebriefReport _lastReport;
        private float _toastHideTime;
        private float _vitalsSyncTimer;
        private Coroutine _scoreCountRoutine;
        private bool _isGraphicsHigh = true;
        private bool _syncingSettingsUI;

        private void OnEnable()
        {
            if (CaseManager != null)
            {
                CaseManager.OnCaseLoaded += HandleCaseLoaded;
                CaseManager.OnCaseCompleted += HandleCaseCompleted;
                CaseManager.OnClinicalToast += ShowToast;
            }
            if (Progression != null)
            {
                Progression.OnStorePromptRequested += ShowProStoreModal;
                Progression.OnShareCompleted += ShowToast;
            }
        }

        private void OnDisable()
        {
            if (CaseManager != null)
            {
                CaseManager.OnCaseLoaded -= HandleCaseLoaded;
                CaseManager.OnCaseCompleted -= HandleCaseCompleted;
                CaseManager.OnClinicalToast -= ShowToast;
            }
            if (Progression != null)
            {
                Progression.OnStorePromptRequested -= ShowProStoreModal;
                Progression.OnShareCompleted -= ShowToast;
            }
        }

        private void Start()
        {
            if (AudioHaptics == null)
            {
#if UNITY_2023_1_OR_NEWER
                AudioHaptics = FindFirstObjectByType<MedicalAudioHaptics>();
#else
                AudioHaptics = FindObjectOfType<MedicalAudioHaptics>();
#endif
            }

            _isGraphicsHigh = PlayerPrefs.GetInt(PrefGraphicsQuality, 1) == 1;
            ApplyGraphicsQuality(_isGraphicsHigh);
            BindSettingsListeners();
            SyncSettingsUI();

            if (SettingsModalRoot != null) SettingsModalRoot.SetActive(false);
            if (InfoPrivacyModalRoot != null) InfoPrivacyModalRoot.SetActive(false);

            CheckFirstLaunchDisclaimer();
            OnDockTabSelected(0);
        }

        private void CheckFirstLaunchDisclaimer()
        {
            bool accepted = PlayerPrefs.GetInt(PrefDisclaimerAccepted, 0) == 1;
            if (DisclaimerBodyText != null)
            {
                DisclaimerBodyText.text = DisclaimerCopy;
            }
            if (DisclaimerModalRoot != null)
            {
                DisclaimerModalRoot.SetActive(!accepted);
                if (!accepted)
                {
                    Time.timeScale = 0f;
                }
            }
        }

        private void BindSettingsListeners()
        {
            if (AudioMuteToggle != null) AudioMuteToggle.onValueChanged.AddListener(OnAudioMuteChanged);
            if (VolumeSlider != null) VolumeSlider.onValueChanged.AddListener(OnVolumeChanged);
            if (HapticsToggle != null) HapticsToggle.onValueChanged.AddListener(OnHapticsChanged);
            if (GraphicsHighToggle != null) GraphicsHighToggle.onValueChanged.AddListener(OnGraphicsQualityChanged);
        }

        private void SyncSettingsUI()
        {
            _syncingSettingsUI = true;
            if (AudioHaptics != null)
            {
                if (AudioMuteToggle != null) AudioMuteToggle.isOn = AudioHaptics.MuteAudio;
                if (VolumeSlider != null) VolumeSlider.value = AudioHaptics.MasterVolume;
                if (VolumeValueText != null) VolumeValueText.text = $"{Mathf.RoundToInt(AudioHaptics.MasterVolume * 100f)}%";
                if (HapticsToggle != null) HapticsToggle.isOn = AudioHaptics.EnableHaptics;
            }
            if (GraphicsHighToggle != null) GraphicsHighToggle.isOn = _isGraphicsHigh;
            if (GraphicsQualityLabel != null) GraphicsQualityLabel.text = _isGraphicsHigh ? "HIGH" : "LOW";
            _syncingSettingsUI = false;
        }

        private void ApplyGraphicsQuality(bool isHigh)
        {
            _isGraphicsHigh = isHigh;
            int maxLevel = Mathf.Max(0, QualitySettings.names.Length - 1);
            QualitySettings.SetQualityLevel(isHigh ? maxLevel : 0, true);
            QualitySettings.shadows = isHigh ? ShadowQuality.All : ShadowQuality.Disable;
            Application.targetFrameRate = isHigh ? 60 : 30;
        }

        private void Update()
        {
            UpdateGoldenHourTimer();

            _vitalsSyncTimer += Time.unscaledDeltaTime;
            if (_vitalsSyncTimer >= 0.14f)
            {
                _vitalsSyncTimer = 0f;
                UpdateMiniVitalsStrip();
            }

            if (ToastBannerRoot != null && ToastBannerRoot.activeSelf && Time.unscaledTime > _toastHideTime)
            {
                ToastBannerRoot.SetActive(false);
            }
        }

        private void UpdateGoldenHourTimer()
        {
            if (CaseManager == null || TimerText == null || !CaseManager.IsCaseRunning) return;

            TraumaCaseSO active = CaseManager.ActiveCase;
            if (active != null && !active.IsSandboxMode && active.TargetStabilizeSeconds > 0f)
            {
                float remaining = Mathf.Max(0f, active.TargetStabilizeSeconds - CaseManager.CaseElapsedSeconds);
                int mins = Mathf.FloorToInt(remaining / 60f);
                int secs = Mathf.FloorToInt(remaining % 60f);
                TimerText.text = $"{mins:00}:{secs:00}";

                bool urgent = remaining <= 30f;
                if (urgent)
                {
                    float pulse = 0.5f + 0.5f * Mathf.Sin(Time.unscaledTime * 9.5f);
                    TimerText.color = Color.Lerp(Color.white, ColorCrimson, pulse * 0.45f);
                    if (TimerBadgeBackground != null)
                    {
                        TimerBadgeBackground.color = Color.Lerp(new Color(0.55f, 0.08f, 0.16f, 0.85f), ColorCrimson, pulse * 0.7f);
                    }
                }
                else
                {
                    TimerText.color = ColorDefibCyan;
                    if (TimerBadgeBackground != null)
                    {
                        TimerBadgeBackground.color = new Color(0.00f, 0.32f, 0.44f, 0.45f);
                    }
                }
            }
            else
            {
                float t = CaseManager.CaseElapsedSeconds;
                int mins = Mathf.FloorToInt(t / 60f);
                int secs = Mathf.FloorToInt(t % 60f);
                TimerText.text = $"{mins:00}:{secs:00}";
                TimerText.color = ColorDefibCyan;
            }
        }

        private void UpdateMiniVitalsStrip()
        {
            if (Physiology == null) return;

            if (MiniHRText != null)
            {
                int hr = Mathf.RoundToInt(Physiology.EffectiveHeartRate);
                MiniHRText.text = Physiology.IsInCardiacArrest ? "HR ---" : $"HR {hr}";
                MiniHRText.color = (Physiology.IsInCardiacArrest || hr < 45 || hr > 150) ? ColorCrimson : ColorECGEmerald;
            }

            if (MiniSpO2Text != null)
            {
                int spo2 = Mathf.RoundToInt(Physiology.SpO2);
                MiniSpO2Text.text = $"SpO2 {spo2}%";
                MiniSpO2Text.color = spo2 < 88 ? ColorCrimson : ColorDefibCyan;
            }

            if (MiniBPText != null)
            {
                int sys = Mathf.RoundToInt(Physiology.SystolicBP);
                int dia = Mathf.RoundToInt(Physiology.DiastolicBP);
                MiniBPText.text = $"BP {sys}/{dia}";
                MiniBPText.color = sys < 90 ? ColorCrimson : Color.white;
            }

            if (BrainO2BarFill != null)
            {
                float norm = Mathf.Clamp01(Physiology.BrainOxygenHealth / 100f);
                BrainO2BarFill.fillAmount = norm;
                BrainO2BarFill.color = norm < 0.5f ? ColorCrimson : (norm < 0.8f ? ColorAmber : ColorECGEmerald);
            }

            if (TopStripAlarmBorder != null)
            {
                bool alarm = Physiology.IsCritical || Physiology.Outcome == PatientOutcome.Deceased;
                float flash = alarm ? (0.5f + 0.5f * Mathf.Sin(Time.unscaledTime * 10f)) : 0f;
                TopStripAlarmBorder.color = Color.Lerp(new Color(0.00f, 0.851f, 0.961f, 0.28f), ColorCrimson, flash);
            }
        }

        private void HandleCaseLoaded(TraumaCaseSO loadedCase)
        {
            if (ActiveCaseTitleText != null)
            {
                ActiveCaseTitleText.text = $"CASE {loadedCase.CaseNumber:00}: {loadedCase.CaseTitle}";
            }
            if (DebriefCardRoot != null) DebriefCardRoot.SetActive(false);
            if (CaseSelectorModal != null) CaseSelectorModal.SetActive(false);
            if (SandboxControlsPanel != null) SandboxControlsPanel.SetActive(loadedCase.IsSandboxMode);
        }

        private void HandleCaseCompleted(CaseDebriefReport report)
        {
            _lastReport = report;
            if (DebriefCardRoot != null) DebriefCardRoot.SetActive(true);

            if (DebriefStatusText != null)
            {
                DebriefStatusText.text = report.Survived ? "PATIENT STABILIZED" : "PATIENT EXPIRED (FLATLINE)";
                DebriefStatusText.color = report.Survived ? ColorECGEmerald : ColorCrimson;
            }

            if (DebriefGradeLetterText != null)
            {
                DebriefGradeLetterText.text = string.IsNullOrEmpty(report.Grade) ? "F" : report.Grade;
            }

            if (DebriefGradeBadgeImage != null)
            {
                DebriefGradeBadgeImage.color = report.Grade switch
                {
                    "S" => ColorECGEmerald,
                    "A" => ColorDefibCyan,
                    "B" or "C" => ColorAmber,
                    _ => ColorCrimson
                };
            }

            if (DebriefStatsText != null)
            {
                DebriefStatsText.text = report.ClinicalNotes;
            }
            if (DebriefLearningText != null)
            {
                DebriefLearningText.text = $"CLINICAL LEARNING TAKEAWAY:\n{report.MedicalLearningBreakdown}";
            }

            if (_scoreCountRoutine != null) StopCoroutine(_scoreCountRoutine);
            _scoreCountRoutine = StartCoroutine(AnimateScoreCountUp(report.Grade, report.AccuracyScore));
        }

        private IEnumerator AnimateScoreCountUp(string grade, int targetScore)
        {
            float elapsed = 0f;
            const float duration = 0.75f;
            while (elapsed < duration)
            {
                elapsed += Time.unscaledDeltaTime;
                float p = Mathf.Clamp01(elapsed / duration);
                float eased = 1f - Mathf.Pow(1f - p, 3f);
                int current = Mathf.RoundToInt(targetScore * eased);
                if (DebriefGradeText != null)
                {
                    DebriefGradeText.text = $"GRADE: {grade}  â€¢  SURVIVAL SCORE {current}%";
                }
                yield return null;
            }

            if (DebriefGradeText != null)
            {
                DebriefGradeText.text = $"GRADE: {grade}  â€¢  SURVIVAL SCORE {targetScore}%";
            }
        }

        public void ShowToast(string message)
        {
            if (ToastBannerRoot != null) ToastBannerRoot.SetActive(true);
            if (ClinicalToastText != null) ClinicalToastText.text = message;
            _toastHideTime = Time.unscaledTime + 4.5f;
        }

        #region UI Button Hooks

        public void OnDockTabSelected(int tabIndex)
        {
            if (DockCategoryPanes != null)
            {
                for (int i = 0; i < DockCategoryPanes.Length; i++)
                {
                    if (DockCategoryPanes[i] != null)
                    {
                        DockCategoryPanes[i].SetActive(i == tabIndex);
                    }
                }
            }
            if (DockTabIndicators != null)
            {
                for (int i = 0; i < DockTabIndicators.Length; i++)
                {
                    if (DockTabIndicators[i] != null)
                    {
                        DockTabIndicators[i].color = (i == tabIndex)
                            ? new Color(0.00f, 0.72f, 0.88f, 0.45f)
                            : new Color(0.06f, 0.12f, 0.20f, 0.75f);
                    }
                }
            }
        }

        public void OnCameraPresetClicked(int presetIndex)
        {
            if (CameraController != null) CameraController.SetCameraPresetByIndex(presetIndex);
        }

        public void OnToolSelected(int toolEnumIndex)
        {
            if (ToolManager != null) ToolManager.SelectTool((MedicalToolType)toolEnumIndex);
        }

        public void OnAdministerDrugClicked(int drugEnumIndex)
        {
            if (Pharmacology != null) Pharmacology.AdministerDrug((DrugType)drugEnumIndex);
        }

        public void OnToggleCaseSelector()
        {
            if (CaseSelectorModal != null) CaseSelectorModal.SetActive(!CaseSelectorModal.activeSelf);
        }

        public void OnSelectCase(int caseIndex)
        {
            if (CaseManager != null) CaseManager.LoadCase(caseIndex);
        }

        public void OnNextCaseClicked()
        {
            if (DebriefCardRoot != null) DebriefCardRoot.SetActive(false);
            if (CaseManager != null && CaseManager.Cases != null && CaseManager.ActiveCase != null)
            {
                int idx = CaseManager.Cases.IndexOf(CaseManager.ActiveCase);
                if (idx >= 0 && idx + 1 < CaseManager.Cases.Count)
                {
                    CaseManager.LoadCase(idx + 1);
                    return;
                }
            }
            OnToggleCaseSelector();
        }

        public void OnRestartCase()
        {
            if (CaseManager != null) CaseManager.RestartActiveCase();
        }

        public void OnShareDebriefCard()
        {
            if (Progression != null) Progression.ShareResultCard(_lastReport);
        }

        public void ShowProStoreModal(string featureName)
        {
            if (ProStoreModalRoot != null) ProStoreModalRoot.SetActive(true);
            if (ProStoreFeatureText != null)
            {
                ProStoreFeatureText.text = $"Unlock '{featureName}', Pro Cases 04â€“05, and Full Physiology Sandbox Lab with Pro Surgeon Pass!";
            }
        }

        public void OnCloseProStoreModal()
        {
            if (ProStoreModalRoot != null) ProStoreModalRoot.SetActive(false);
        }

        public void OnPurchaseProPassClicked()
        {
            if (Progression == null) return;
            Progression.PurchaseProSurgeonPass((success, msg) =>
            {
                ShowToast(success ? "PRO SURGEON PASS UNLOCKED!" : $"Purchase failed: {msg}");
                if (success && ProStoreModalRoot != null) ProStoreModalRoot.SetActive(false);
            });
        }

        public void OnRestorePurchasesClicked()
        {
            if (Progression == null) return;
            Progression.RestorePurchases(restored =>
            {
                ShowToast(restored ? "Pro Surgeon Pass restored!" : "No prior Pro purchase found.");
                if (restored && ProStoreModalRoot != null) ProStoreModalRoot.SetActive(false);
            });
        }

        public void OnAcceptDisclaimer()
        {
            PlayerPrefs.SetInt(PrefDisclaimerAccepted, 1);
            PlayerPrefs.Save();
            if (DisclaimerModalRoot != null) DisclaimerModalRoot.SetActive(false);
            Time.timeScale = 1f;
        }

        public void OnOpenInfoPrivacy()
        {
            if (InfoPrivacyBodyText != null && string.IsNullOrEmpty(InfoPrivacyBodyText.text))
            {
                InfoPrivacyBodyText.text =
                    $"{DisclaimerCopy}\n\n" +
                    "Privacy Policy: ICU Lab stores your simulation progress, settings, and disclaimer acceptance locally on your device. No personal or medical patient data is collected or transmitted.";
            }
            if (InfoPrivacyModalRoot != null) InfoPrivacyModalRoot.SetActive(true);
        }

        public void OnCloseInfoPrivacy()
        {
            if (InfoPrivacyModalRoot != null) InfoPrivacyModalRoot.SetActive(false);
        }

        public void OnOpenPrivacyUrl()
        {
            if (!string.IsNullOrEmpty(PrivacyPolicyUrl))
            {
                Application.OpenURL(PrivacyPolicyUrl);
            }
        }

        public void OnOpenSettings()
        {
            SyncSettingsUI();
            if (SettingsModalRoot != null) SettingsModalRoot.SetActive(true);
        }

        public void OnCloseSettings()
        {
            if (SettingsModalRoot != null) SettingsModalRoot.SetActive(false);
        }

        public void OnToggleSettings()
        {
            if (SettingsModalRoot == null) return;
            bool next = !SettingsModalRoot.activeSelf;
            if (next) SyncSettingsUI();
            SettingsModalRoot.SetActive(next);
        }

        public void OnAudioMuteChanged(bool isMuted)
        {
            if (_syncingSettingsUI) return;
            if (AudioHaptics != null) AudioHaptics.SetAudioMuted(isMuted);
            SyncSettingsUI();
        }

        public void OnToggleAudioMute()
        {
            if (AudioHaptics == null) return;
            AudioHaptics.SetAudioMuted(!AudioHaptics.MuteAudio);
            SyncSettingsUI();
        }

        public void OnVolumeChanged(float volume)
        {
            if (_syncingSettingsUI) return;
            if (AudioHaptics != null) AudioHaptics.SetMasterVolume(volume);
            if (VolumeValueText != null) VolumeValueText.text = $"{Mathf.RoundToInt(Mathf.Clamp01(volume) * 100f)}%";
        }

        public void OnHapticsChanged(bool enabled)
        {
            if (_syncingSettingsUI) return;
            if (AudioHaptics != null) AudioHaptics.SetHapticsEnabled(enabled);
            SyncSettingsUI();
        }

        public void OnToggleHaptics()
        {
            if (AudioHaptics == null) return;
            AudioHaptics.SetHapticsEnabled(!AudioHaptics.EnableHaptics);
            SyncSettingsUI();
        }

        public void OnGraphicsQualityChanged(bool isHigh)
        {
            if (_syncingSettingsUI) return;
            PlayerPrefs.SetInt(PrefGraphicsQuality, isHigh ? 1 : 0);
            PlayerPrefs.Save();
            ApplyGraphicsQuality(isHigh);
            SyncSettingsUI();
            ShowToast(isHigh ? "Graphics Quality: HIGH" : "Graphics Quality: LOW (Performance)");
        }

        public void OnToggleGraphicsQuality()
        {
            OnGraphicsQualityChanged(!_isGraphicsHigh);
        }

        // Sandbox Mode direct physiology triggers
        public void SandboxInduceBleeding()
        {
            if (Physiology == null) return;
            Physiology.IsTourniquetApplied = false;
            Physiology.ExternalBleedRateMlPerSec = 30f;
            ShowToast("SANDBOX: Induced 30 mL/s arterial hemorrhage.");
        }

        public void SandboxInduceVFib()
        {
            if (Physiology == null) return;
            Physiology.SetRhythm(CardiacRhythm.VFib);
            ShowToast("SANDBOX: Induced Ventricular Fibrillation (VFib).");
        }

        public void SandboxInducePneumothorax()
        {
            if (Physiology == null) return;
            Physiology.PneumothoraxSeverity = 0.9f;
            ShowToast("SANDBOX: Induced Right Tension Pneumothorax.");
        }

        public void SandboxBlockAirway()
        {
            if (Physiology == null) return;
            Physiology.IsIntubated = false;
            Physiology.AirwayObstruction = 0.85f;
            ShowToast("SANDBOX: Induced severe Airway Obstruction.");
        }

        public void SandboxResetHealthy()
        {
            if (Physiology == null) return;
            Physiology.ResetToHealthyBaseline();
            ShowToast("SANDBOX: Restored patient to healthy baseline.");
        }

        #endregion
    }
}

