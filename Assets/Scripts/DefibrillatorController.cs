using System;
using System.Collections;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Interactive 3D Biphasic Defibrillator Controller.
    /// Supports paddle placement on left/right chest pads, Joule energy dial (100/150/200/300J),
    /// rising-pitch capacitor charging, electric arc VFX, screen flash, patient jolt animation,
    /// strong haptics, and strict ACLS medical accuracy (Asystole non-shockable warning).
    /// </summary>
    public class DefibrillatorController : MonoBehaviour
    {
        [Header("Core References")]
        public PhysiologyEngine Physiology;
        public MedicalAudioHaptics AudioHaptics;
        public ERCameraController CameraController;

        [Header("3D Paddles & Patient Sockets")]
        public Transform LeftPaddle;
        public Transform RightPaddle;
        public Transform LeftPaddleDock;
        public Transform RightPaddleDock;
        public Transform ChestLeftPadSocket;
        public Transform ChestRightPadSocket;
        public Transform PatientBodyRoot;
        public PatientBodyRig PatientRig;

        [Header("VFX & Screen Flash")]
        public ParticleSystem ElectricArcParticles;
        public LineRenderer ElectricArcLine;
        public Image ScreenFlashOverlay;

        [Header("Defib UI Controls")]
        public GameObject DefibPanelRoot;
        public GameObject ClearWarningBanner;
        public TMP_Text EnergyDisplayText;
        public TMP_Text ChargeStatusText;
        public Slider ChargeProgressSlider;
        public Button ShockButton;
        public Image ShockButtonImage;

        [Header("Parameters")]
        public int[] EnergyLevels = { 100, 150, 200, 300 };
        public float ChargeDurationSeconds = 2.0f;

        // Live State
        public bool ArePaddlesPlaced { get; private set; }
        public bool IsCharging { get; private set; }
        public bool IsCharged { get; private set; }
        public float ChargeProgress { get; private set; }
        public int SelectedJoules => EnergyLevels[Mathf.Clamp(_energyIndex, 0, EnergyLevels.Length - 1)];
        public int ShockCount { get; private set; }
        public int InappropriateAsystoleShocks { get; private set; }

        public event Action<int, bool, string> OnShockDelivered;

        private int _energyIndex = 2; // Default 200J biphasic
        private Vector3 _patientRestPos;
        private bool _patientRestPosCaptured;

        private void Start()
        {
            if (PatientBodyRoot != null)
            {
                _patientRestPos = PatientBodyRoot.localPosition;
                _patientRestPosCaptured = true;
            }
            UpdateUI();
        }

        public void SetDefibPanelActive(bool active)
        {
            if (DefibPanelRoot != null) DefibPanelRoot.SetActive(active);
            if (!active)
            {
                StopCharging();
                ReturnPaddlesToDock();
            }
            UpdateUI();
        }

        public void ResetState()
        {
            ShockCount = 0;
            InappropriateAsystoleShocks = 0;
            StopCharging();
            IsCharged = false;
            ChargeProgress = 0f;
            ReturnPaddlesToDock();
            UpdateUI();
        }

        private void Update()
        {
            // Smoothly move 3D paddles to either chest pads or crash cart dock
            MovePaddleSmooth(LeftPaddle, ArePaddlesPlaced ? ChestLeftPadSocket : LeftPaddleDock);
            MovePaddleSmooth(RightPaddle, ArePaddlesPlaced ? ChestRightPadSocket : RightPaddleDock);

            if (IsCharging)
            {
                ChargeProgress = Mathf.MoveTowards(ChargeProgress, 1f, Time.deltaTime / Mathf.Max(0.4f, ChargeDurationSeconds));
                if (AudioHaptics != null)
                {
                    AudioHaptics.SetDefibChargingAudio(true, ChargeProgress);
                }

                if (ChargeProgress >= 1f)
                {
                    IsCharging = false;
                    IsCharged = true;
                    if (AudioHaptics != null) AudioHaptics.SetDefibChargingAudio(false, 1f);
                }
                UpdateUI();
            }

            // Flash SHOCK / CLEAR! button when fully charged
            if (IsCharged && ShockButtonImage != null)
            {
                float pulse = Mathf.Sin(Time.time * 12f) * 0.5f + 0.5f;
                ShockButtonImage.color = Color.Lerp(new Color(0.85f, 0.15f, 0.05f), new Color(1f, 0.65f, 0.1f), pulse);
            }
        }

        public void TogglePaddlePlacement()
        {
            ArePaddlesPlaced = !ArePaddlesPlaced;
            if (!ArePaddlesPlaced)
            {
                StopCharging();
                IsCharged = false;
                ChargeProgress = 0f;
            }
            if (AudioHaptics != null) AudioHaptics.TriggerHapticPulse(25, 110);
            UpdateUI();
        }

        public void PlacePaddlesOnChest()
        {
            ArePaddlesPlaced = true;
            if (AudioHaptics != null) AudioHaptics.TriggerHapticPulse(25, 110);
            UpdateUI();
        }

        public void ReturnPaddlesToDock()
        {
            ArePaddlesPlaced = false;
            UpdateUI();
        }

        public void CycleEnergyDial()
        {
            _energyIndex = (_energyIndex + 1) % EnergyLevels.Length;
            IsCharged = false;
            ChargeProgress = 0f;
            StopCharging();
            if (AudioHaptics != null) AudioHaptics.TriggerHapticPulse(15, 70);
            UpdateUI();
        }

        public void SelectEnergyJoules(int joules)
        {
            for (int i = 0; i < EnergyLevels.Length; i++)
            {
                if (EnergyLevels[i] == joules)
                {
                    _energyIndex = i;
                    break;
                }
            }
            IsCharged = false;
            ChargeProgress = 0f;
            StopCharging();
            UpdateUI();
        }

        /// <summary>
        /// Called on Charge button press/hold.
        /// </summary>
        public void StartCharging()
        {
            if (!ArePaddlesPlaced)
            {
                PlacePaddlesOnChest();
            }
            if (IsCharged) return;
            IsCharging = true;
            UpdateUI();
        }

        public void StopCharging()
        {
            IsCharging = false;
            if (!IsCharged)
            {
                ChargeProgress = 0f;
            }
            if (AudioHaptics != null) AudioHaptics.SetDefibChargingAudio(false, 0f);
            UpdateUI();
        }

        /// <summary>
        /// Delivers biphasic electrical shock when charged and paddles are placed.
        /// </summary>
        public void DeliverShock()
        {
            if (!ArePaddlesPlaced || !IsCharged || Physiology == null) return;

            int joules = SelectedJoules;
            IsCharged = false;
            ChargeProgress = 0f;
            ShockCount++;

            if (Physiology.CurrentRhythm == CardiacRhythm.Asystole)
            {
                InappropriateAsystoleShocks++;
            }

            if (AudioHaptics != null)
            {
                AudioHaptics.PlayDefibShockSFX();
            }

            bool converted = Physiology.ApplyDefibrillationShock(joules, out string feedback);
            if (PatientRig != null) PatientRig.TriggerDefibrillatorJolt();
            if (CameraController != null)
            {
                CameraController.AddCameraTrauma(0.88f);
                CameraController.TriggerHitStop(0.06f, 0.08f);
            }
            StartCoroutine(PlayShockVisualSequence());

            OnShockDelivered?.Invoke(joules, converted, feedback);
            UpdateUI();
        }

        private IEnumerator PlayShockVisualSequence()
        {
            // 1. Electric Arc Particle & Lightning Line between paddles
            if (ElectricArcParticles != null)
            {
                ElectricArcParticles.Play();
            }

            if (ElectricArcLine != null && LeftPaddle != null && RightPaddle != null)
            {
                ElectricArcLine.enabled = true;
                ElectricArcLine.positionCount = 8;
                Vector3 a = LeftPaddle.position;
                Vector3 b = RightPaddle.position;
                for (int i = 0; i < 8; i++)
                {
                    float t = i / 7f;
                    Vector3 p = Vector3.Lerp(a, b, t);
                    if (i > 0 && i < 7)
                    {
                        p += UnityEngine.Random.insideUnitSphere * 0.045f;
                    }
                    ElectricArcLine.SetPosition(i, p);
                }
            }

            // 2. White-blue screen flash + patient body upward jolt
            float elapsed = 0f;
            float joltDuration = 0.32f;
            while (elapsed < joltDuration)
            {
                elapsed += Time.deltaTime;
                float norm = elapsed / joltDuration;

                if (ScreenFlashOverlay != null)
                {
                    float alpha = Mathf.Clamp01((1f - norm * 2.2f) * 0.72f);
                    ScreenFlashOverlay.color = new Color(0.85f, 0.95f, 1f, alpha);
                }

                if (PatientBodyRoot != null && _patientRestPosCaptured)
                {
                    float joltY = Mathf.Sin(norm * Mathf.PI) * 0.085f;
                    PatientBodyRoot.localPosition = _patientRestPos + Vector3.up * joltY;
                }

                yield return null;
            }

            if (ElectricArcLine != null) ElectricArcLine.enabled = false;
            if (ScreenFlashOverlay != null) ScreenFlashOverlay.color = new Color(1f, 1f, 1f, 0f);
            if (PatientBodyRoot != null && _patientRestPosCaptured) PatientBodyRoot.localPosition = _patientRestPos;
        }

        private static void MovePaddleSmooth(Transform paddle, Transform target)
        {
            if (paddle == null || target == null) return;
            paddle.position = Vector3.Lerp(paddle.position, target.position, 10f * Time.deltaTime);
            paddle.rotation = Quaternion.Slerp(paddle.rotation, target.rotation, 10f * Time.deltaTime);
        }

        private void UpdateUI()
        {
            if (EnergyDisplayText != null)
            {
                EnergyDisplayText.text = $"{SelectedJoules} J";
            }

            if (ChargeProgressSlider != null)
            {
                ChargeProgressSlider.value = ChargeProgress;
            }

            if (ChargeStatusText != null)
            {
                if (!ArePaddlesPlaced) ChargeStatusText.text = "PLACE PADDLES ON CHEST";
                else if (IsCharged) ChargeStatusText.text = $"READY ({SelectedJoules}J) — CLEAR & SHOCK!";
                else if (IsCharging) ChargeStatusText.text = $"CHARGING {Mathf.RoundToInt(ChargeProgress * 100f)}%...";
                else ChargeStatusText.text = "PADDLES READY — HOLD CHARGE";
            }

            if (ClearWarningBanner != null)
            {
                ClearWarningBanner.SetActive(ArePaddlesPlaced && IsCharged);
            }

            if (ShockButton != null)
            {
                ShockButton.interactable = ArePaddlesPlaced && IsCharged;
                if (!IsCharged && ShockButtonImage != null)
                {
                    ShockButtonImage.color = new Color(0.32f, 0.34f, 0.38f, 0.9f);
                }
            }
        }
    }
}
