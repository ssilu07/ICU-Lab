using System;
using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace TraumaCraft.Simulation
{
    public enum CPRRateFeedback
    {
        Idle,
        TooSlow,
        Optimal,
        TooFast
    }

    /// <summary>
    /// Hands-on CPR Chest Compressions controller.
    /// Evaluates player rhythm against AHA guidelines (100-120 BPM), drives a visual metronome ring,
    /// animates 3D ribcage depression via PhysiologyEngine, maintains BrainOxygenHealth,
    /// and generates transient arterial BP waveforms on the ICU monitor.
    /// </summary>
    public class CPRMinigameController : MonoBehaviour
    {
        [Header("Core References")]
        public PhysiologyEngine Physiology;
        public MedicalAudioHaptics AudioHaptics;
        public ERCameraController CameraController;
        public Transform SternumTarget;
        public Camera MainCamera;

        [Header("AHA Guideline Parameters")]
        public float MinOptimalBPM = 100f;
        public float MaxOptimalBPM = 120f;
        public float TargetMetronomeBPM = 110f;

        [Header("UI Feedback (Optional World/HUD Ring)")]
        public GameObject CPRPanelRoot;
        public Image MetronomeRingImage;
        public Image TargetZoneRingImage;
        public TMP_Text FeedbackText;
        public TMP_Text CurrentBPMText;
        public TMP_Text ComboBadgeText;

        [Header("State")]
        public bool IsCPRModeActive = false;
        public float CurrentCompressionBPM { get; private set; }
        public CPRRateFeedback LastFeedback { get; private set; } = CPRRateFeedback.Idle;
        public int TotalCompressions { get; private set; }
        public int OptimalCompressions { get; private set; }
        public int CurrentCombo { get; private set; }

        public event Action<float, CPRRateFeedback> OnCompressionPerformed;

        private readonly Queue<float> _compressionTimestamps = new Queue<float>();
        private float _metronomePhase;
        private float _ringPulseScale = 1f;
        private float _lastTapTime = -10f;

        private void Awake()
        {
            if (MainCamera == null) MainCamera = Camera.main;
        }

        public void SetCPRMode(bool active)
        {
            IsCPRModeActive = active;
            if (CPRPanelRoot != null)
            {
                CPRPanelRoot.SetActive(active);
            }
            if (!active)
            {
                _compressionTimestamps.Clear();
                CurrentCompressionBPM = 0f;
                LastFeedback = CPRRateFeedback.Idle;
            }
        }

        public void ResetStats()
        {
            TotalCompressions = 0;
            OptimalCompressions = 0;
            CurrentCombo = 0;
            if (ComboBadgeText != null) ComboBadgeText.gameObject.SetActive(false);
            _compressionTimestamps.Clear();
            CurrentCompressionBPM = 0f;
            LastFeedback = CPRRateFeedback.Idle;
        }

        private void Update()
        {
            if (!IsCPRModeActive) return;

            // Animate 110 BPM visual metronome guide ring
            float beatsPerSec = TargetMetronomeBPM / 60f;
            _metronomePhase = (_metronomePhase + beatsPerSec * Time.deltaTime) % 1f;
            _ringPulseScale = Mathf.Lerp(_ringPulseScale, 1f, 10f * Time.deltaTime);

            if (MetronomeRingImage != null)
            {
                float guideScale = Mathf.Lerp(1.35f, 0.72f, _metronomePhase);
                MetronomeRingImage.rectTransform.localScale = Vector3.one * guideScale;
                Color ringCol = LastFeedback switch
                {
                    CPRRateFeedback.Optimal => new Color(0.15f, 0.95f, 0.45f, 0.9f),
                    CPRRateFeedback.TooSlow => new Color(1f, 0.78f, 0.15f, 0.9f),
                    CPRRateFeedback.TooFast => new Color(1f, 0.25f, 0.2f, 0.9f),
                    _ => new Color(0.3f, 0.85f, 1f, 0.85f)
                };
                MetronomeRingImage.color = ringCol;
            }

            if (TargetZoneRingImage != null)
            {
                TargetZoneRingImage.rectTransform.localScale = Vector3.one * _ringPulseScale;
            }

            // Decay BPM readout if player stops compressing for > 1.8s
            if (Time.time - _lastTapTime > 1.8f && CurrentCompressionBPM > 0f)
            {
                CurrentCompressionBPM = Mathf.MoveTowards(CurrentCompressionBPM, 0f, 65f * Time.deltaTime);
                if (CurrentBPMText != null) CurrentBPMText.text = $"{Mathf.RoundToInt(CurrentCompressionBPM)} BPM";
                if (CurrentCompressionBPM < 10f && FeedbackText != null)
                {
                    FeedbackText.text = "TAP STERNUM AT 100–120 BPM";
                    FeedbackText.color = Color.white;
                }
            }

            // Direct 3D raycast tap on sternum (works with both mouse & mobile touch)
            HandleDirectSternumTap();
        }

        private void HandleDirectSternumTap()
        {
            bool pressed = false;
            Vector2 screenPos = Vector2.zero;

            if (Input.touchCount > 0 && Input.GetTouch(0).phase == TouchPhase.Began)
            {
                pressed = true;
                screenPos = Input.GetTouch(0).position;
            }
            else if (Input.GetMouseButtonDown(0))
            {
                pressed = true;
                screenPos = Input.mousePosition;
            }

            if (!pressed || MainCamera == null || SternumTarget == null) return;

            Ray ray = MainCamera.ScreenPointToRay(screenPos);
            if (Physics.Raycast(ray, out RaycastHit hit, 25f))
            {
                if (hit.transform == SternumTarget || hit.transform.IsChildOf(SternumTarget))
                {
                    PerformChestCompression();
                }
            }
        }

        /// <summary>
        /// Triggers a single chest compression (called from HUD Compress button or 3D sternum tap).
        /// </summary>
        public void PerformChestCompression()
        {
            if (Physiology == null || Physiology.Outcome == PatientOutcome.Deceased) return;

            float now = Time.time;
            _lastTapTime = now;
            _ringPulseScale = 0.82f;
            TotalCompressions++;

            _compressionTimestamps.Enqueue(now);
            while (_compressionTimestamps.Count > 6)
            {
                _compressionTimestamps.Dequeue();
            }

            // Calculate instantaneous rolling BPM
            float bpm = TargetMetronomeBPM;
            if (_compressionTimestamps.Count >= 2)
            {
                float[] times = _compressionTimestamps.ToArray();
                float totalSpan = times[times.Length - 1] - times[0];
                float avgInterval = totalSpan / (times.Length - 1);
                bpm = avgInterval > 0.05f ? (60f / avgInterval) : 240f;
            }

            CurrentCompressionBPM = Mathf.Clamp(bpm, 30f, 220f);

            // Evaluate AHA 100-120 BPM quality + Combo Counter + Micro Trauma Shake
            float quality;
            if (CurrentCompressionBPM < MinOptimalBPM)
            {
                LastFeedback = CPRRateFeedback.TooSlow;
                quality = Mathf.Clamp01(CurrentCompressionBPM / MinOptimalBPM) * 0.65f;
                CurrentCombo = 0;
            }
            else if (CurrentCompressionBPM > MaxOptimalBPM)
            {
                LastFeedback = CPRRateFeedback.TooFast;
                quality = Mathf.Clamp01(1f - (CurrentCompressionBPM - MaxOptimalBPM) / 90f) * 0.72f;
                CurrentCombo = 0;
            }
            else
            {
                LastFeedback = CPRRateFeedback.Optimal;
                quality = 1.0f;
                OptimalCompressions++;
                CurrentCombo++;
            }

            if (CameraController != null)
            {
                CameraController.AddCameraTrauma(LastFeedback == CPRRateFeedback.Optimal ? 0.16f : 0.10f);
            }

            Physiology.ApplyCPRCompressionImpulse(quality);

            if (AudioHaptics != null)
            {
                AudioHaptics.PlayCPRCompressionThud(LastFeedback == CPRRateFeedback.Optimal);
            }

            UpdateFeedbackUI();
            OnCompressionPerformed?.Invoke(CurrentCompressionBPM, LastFeedback);
        }

        private void UpdateFeedbackUI()
        {
            if (CurrentBPMText != null)
            {
                CurrentBPMText.text = $"{Mathf.RoundToInt(CurrentCompressionBPM)} BPM";
            }

            if (ComboBadgeText != null)
            {
                bool showCombo = CurrentCombo >= 2;
                ComboBadgeText.gameObject.SetActive(showCombo);
                if (showCombo)
                {
                    ComboBadgeText.text = $"x{CurrentCombo} COMBO";
                    ComboBadgeText.color = TraumaCraftHUDController.ColorECGEmerald;
                }
            }

            if (FeedbackText != null)
            {
                switch (LastFeedback)
                {
                    case CPRRateFeedback.TooSlow:
                        FeedbackText.text = "TOO SLOW! PUSH FASTER";
                        FeedbackText.color = TraumaCraftHUDController.ColorAmber;
                        break;
                    case CPRRateFeedback.Optimal:
                        bool isPerfect = CurrentCompressionBPM >= 104f && CurrentCompressionBPM <= 116f;
                        FeedbackText.text = isPerfect ? "PERFECT!" : "GOOD!";
                        FeedbackText.color = isPerfect ? TraumaCraftHUDController.ColorECGEmerald : TraumaCraftHUDController.ColorDefibCyan;
                        break;
                    case CPRRateFeedback.TooFast:
                        FeedbackText.text = "TOO FAST! FULL RECOIL";
                        FeedbackText.color = TraumaCraftHUDController.ColorCrimson;
                        break;
                }
            }
        }
    }
}
