using System;
using System.Collections;
using TMPro;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.UI;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// 2. DEFIBRILLATOR SHOCK VFX, MULTI-BRANCH ELECTRIC ARC, GEL SMOKE & CAMERA SHAKE
    /// - Conductive blue gel pads + static micro-sparks while charging (> 70%)
    /// - 3 jagged HDR cyan-white LineRenderer lightning bolts (0.18s, intensity 3.5x)
    /// - 35-particle impact spark shower + conductive gel smoke wisps rising 0.25m over 1.2s
    /// - 0.12s cyan-white screen flash + 0.25s damped camera shake (0.025m) + 180ms haptic jolt
    /// - ACLS Asystole non-shockable flashing alert overlay + low warning buzzer
    /// </summary>
    public class DefibVFX : MonoBehaviour
    {
        [Header("Core Links")]
        public DefibrillatorController DefibController;
        public PhysiologyEngine Physiology;
        public ERCameraController CameraController;
        public MedicalAudioHaptics AudioHaptics;

        [Header("3D Gel Pads & Paddles")]
        public GameObject LeftGelPadVisual;
        public GameObject RightGelPadVisual;
        public ParticleSystem StaticChargeSparks;

        [Header("Discharge VFX")]
        public LineRenderer[] ArcBranches; // 3 jagged HDR cyan-white bolts
        public ParticleSystem ImpactSparkShower;
        public ParticleSystem LeftGelSmoke;
        public ParticleSystem RightGelSmoke;
        public Image ScreenFlashOverlay;

        [Header("ACLS Non-Shockable Alert Overlay")]
        public GameObject AsystoleAlertRoot;
        public TMP_Text AsystoleAlertText;

        private float _staticSparkTimer;
        private Coroutine _dischargeRoutine;
        private Coroutine _asystoleAlertRoutine;

        private void OnEnable()
        {
            if (DefibController != null)
            {
                DefibController.OnShockDelivered += HandleShockDelivered;
            }
        }

        private void OnDisable()
        {
            if (DefibController != null)
            {
                DefibController.OnShockDelivered -= HandleShockDelivered;
            }
        }

        private void Update()
        {
            if (DefibController == null) return;

            bool placed = DefibController.ArePaddlesPlaced;
            if (LeftGelPadVisual != null) LeftGelPadVisual.SetActive(placed);
            if (RightGelPadVisual != null) RightGelPadVisual.SetActive(placed);

            // Subtle static micro-sparks while charging > 70%
            if (placed && (DefibController.ChargeProgress > 0.7f || DefibController.IsCharged))
            {
                _staticSparkTimer += Time.deltaTime;
                if (_staticSparkTimer >= 0.08f)
                {
                    _staticSparkTimer = 0f;
                    if (StaticChargeSparks != null) StaticChargeSparks.Emit(2);
                }
            }
        }

        private void HandleShockDelivered(int joules, bool converted, string feedback)
        {
            if (_dischargeRoutine != null) StopCoroutine(_dischargeRoutine);
            _dischargeRoutine = StartCoroutine(DischargeSequenceRoutine());

            // ACLS Asystole Error Feedback
            if (feedback != null && feedback.IndexOf("non-shockable", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                if (AudioHaptics != null) AudioHaptics.PlayWarningBuzzer();
                if (_asystoleAlertRoutine != null) StopCoroutine(_asystoleAlertRoutine);
                _asystoleAlertRoutine = StartCoroutine(AsystoleAlertFlashRoutine());
            }
        }

        private IEnumerator DischargeSequenceRoutine()
        {
            // Camera impulse shake (0.25s, 0.025m amplitude)
            if (CameraController != null)
            {
                CameraController.TriggerCameraShake(0.025f, 0.25f);
            }

            // Burst 35 cyan-white impact sparks
            if (ImpactSparkShower != null)
            {
                ImpactSparkShower.Emit(35);
            }

            // Rising conductive gel smoke wisps (0.25m over 1.2s)
            if (LeftGelSmoke != null) LeftGelSmoke.Emit(12);
            if (RightGelSmoke != null) RightGelSmoke.Emit(12);

            float elapsed = 0f;
            const float arcDuration = 0.18f;
            const float flashDuration = 0.12f;

            while (elapsed < arcDuration)
            {
                elapsed += Time.deltaTime;

                // Update 3 jagged lightning bolts between paddles
                if (ArcBranches != null && DefibController != null && DefibController.LeftPaddle != null && DefibController.RightPaddle != null)
                {
                    Vector3 a = DefibController.LeftPaddle.position;
                    Vector3 b = DefibController.RightPaddle.position;

                    for (int bIdx = 0; bIdx < ArcBranches.Length; bIdx++)
                    {
                        LineRenderer lr = ArcBranches[bIdx];
                        if (lr == null) continue;
                        lr.enabled = true;
                        const int segs = 9;
                        lr.positionCount = segs;
                        float spread = bIdx == 0 ? 0.032f : 0.065f;
                        for (int i = 0; i < segs; i++)
                        {
                            float t = i / (float)(segs - 1);
                            Vector3 p = Vector3.Lerp(a, b, t);
                            if (i > 0 && i < segs - 1)
                            {
                                p += UnityEngine.Random.insideUnitSphere * spread;
                                p.y += 0.025f * Mathf.Sin(t * Mathf.PI);
                            }
                            lr.SetPosition(i, p);
                        }
                    }
                }

                // Crisp 0.12s cyan-white screen flash
                if (ScreenFlashOverlay != null)
                {
                    float flashAlpha = elapsed < flashDuration
                        ? Mathf.Clamp01((1f - elapsed / flashDuration) * 0.82f)
                        : 0f;
                    ScreenFlashOverlay.color = new Color(0.75f, 0.96f, 1f, flashAlpha);
                }

                yield return null;
            }

            if (ArcBranches != null)
            {
                for (int i = 0; i < ArcBranches.Length; i++)
                {
                    if (ArcBranches[i] != null) ArcBranches[i].enabled = false;
                }
            }
            if (ScreenFlashOverlay != null)
            {
                ScreenFlashOverlay.color = new Color(0.75f, 0.96f, 1f, 0f);
            }
        }

        private IEnumerator AsystoleAlertFlashRoutine()
        {
            if (AsystoleAlertRoot == null) yield break;
            AsystoleAlertRoot.SetActive(true);
            if (AsystoleAlertText != null)
            {
                AsystoleAlertText.text = "NON-SHOCKABLE RHYTHM! CPR + EPINEPHRINE";
            }

            float elapsed = 0f;
            while (elapsed < 3.2f)
            {
                elapsed += Time.deltaTime;
                if (AsystoleAlertText != null)
                {
                    float pulse = Mathf.PingPong(elapsed * 8f, 1f);
                    AsystoleAlertText.color = Color.Lerp(new Color(1f, 0.22f, 0.18f), new Color(1f, 0.78f, 0.15f), pulse);
                }
                yield return null;
            }

            AsystoleAlertRoot.SetActive(false);
        }
    }
}

