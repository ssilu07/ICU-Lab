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
    /// 1. ARTERIAL HEMORRHAGE & TOURNIQUET VFX
    /// - 3D glossy laceration wound decal (Roughness 0.08 / Smoothness 0.92) at Socket_RightThigh_Bleed
    /// - Heartbeat-synced pulsatile parabolic arterial blood spurt (gravity -9.8 m/s^2) scaled by SystolicBP & BleedRate
    /// - Cardiac arrest slows pulsatile spurt into dark ooze
    /// - Spreading glossy blood pool on operating table (scale 0.05m -> 0.38m proportional to 5000 - BloodVolume)
    /// - Tourniquet 3D black strap cinch + windlass rod rotation + mechanical lock click at >=95%
    /// </summary>
    public class BleedingVFX : MonoBehaviour
    {
        [Header("Core Links")]
        public PhysiologyEngine Physiology;
        public MedicalAudioHaptics AudioHaptics;

        [Header("3D Visuals")]
        public GameObject WoundDecalMesh;
        public Transform BloodPoolDecal;
        public ParticleSystem ArterialSpurtParticles;
        public Transform TourniquetStrapTransform;
        public Transform WindlassRodTransform;

        [Header("Pool Scale Bounds")]
        public float MinPoolScale = 0.05f;
        public float MaxPoolScale = 0.38f;

        private Vector3 _strapBaseScale = Vector3.one;
        private bool _wasLocked;
        private float _oozeTimer;

        private void Awake()
        {
            if (TourniquetStrapTransform != null)
            {
                _strapBaseScale = TourniquetStrapTransform.localScale;
            }
            ConfigureSpurtParticleSystem();
        }

        private void OnEnable()
        {
            if (Physiology != null)
            {
                Physiology.OnHeartbeat += HandleSystolicHeartbeat;
            }
        }

        private void OnDisable()
        {
            if (Physiology != null)
            {
                Physiology.OnHeartbeat -= HandleSystolicHeartbeat;
            }
        }

        private void ConfigureSpurtParticleSystem()
        {
            if (ArterialSpurtParticles == null) return;
            var main = ArterialSpurtParticles.main;
            main.gravityModifier = 1.0f; // -9.81 m/s^2 parabolic arc
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.maxParticles = 96;
        }

        public void ResetVFX()
        {
            _wasLocked = false;
            if (BloodPoolDecal != null)
            {
                BloodPoolDecal.localScale = new Vector3(MinPoolScale, 0.004f, MinPoolScale);
                BloodPoolDecal.gameObject.SetActive(false);
            }
            if (TourniquetStrapTransform != null)
            {
                TourniquetStrapTransform.localScale = _strapBaseScale;
            }
            if (WindlassRodTransform != null)
            {
                WindlassRodTransform.localRotation = Quaternion.identity;
            }
        }

        /// <summary>
        /// Updates 3D strap cinching, windlass rod rotation, and hemostasis lock feedback.
        /// </summary>
        public void SetTourniquetTightnessVisual(float tightness01)
        {
            tightness01 = Mathf.Clamp01(tightness01);

            if (TourniquetStrapTransform != null)
            {
                float cinch = Mathf.Lerp(1.12f, 0.84f, tightness01);
                TourniquetStrapTransform.localScale = new Vector3(_strapBaseScale.x * cinch, _strapBaseScale.y, _strapBaseScale.z * cinch);
            }

            if (WindlassRodTransform != null)
            {
                // Rotate windlass rod 540 degrees as player tightens strap
                WindlassRodTransform.localRotation = Quaternion.Euler(0f, tightness01 * 540f, 0f);
            }

            if (tightness01 >= 0.95f && !_wasLocked)
            {
                _wasLocked = true;
                if (AudioHaptics != null) AudioHaptics.PlayTourniquetLockClick();
            }
            else if (tightness01 < 0.90f)
            {
                _wasLocked = false;
            }
        }

        private void HandleSystolicHeartbeat(float spo2)
        {
            if (Physiology == null || ArterialSpurtParticles == null) return;
            if (Physiology.IsTourniquetApplied || Physiology.ExternalBleedRateMlPerSec <= 0.5f) return;
            if (Physiology.IsInCardiacArrest || Physiology.SystolicBP < 20f) return;

            // Scale systolic arterial spurt velocity and droplet burst count with BP & bleed rate
            float bpFactor = Mathf.Clamp01(Physiology.SystolicBP / 120f);
            float rateFactor = Mathf.Clamp01(Physiology.ExternalBleedRateMlPerSec / 30f);

            var main = ArterialSpurtParticles.main;
            main.startSpeed = Mathf.Lerp(0.45f, 1.95f, bpFactor * 0.7f + rateFactor * 0.3f);
            main.startColor = new Color(0.76f, 0.04f, 0.06f, 0.96f);

            int burstCount = Mathf.RoundToInt(Mathf.Lerp(4f, 18f, rateFactor * (0.4f + 0.6f * bpFactor)));
            ArterialSpurtParticles.Emit(burstCount);
        }

        private void Update()
        {
            if (Physiology == null) return;

            bool hasExternalWound = Physiology.ExternalBleedRateMlPerSec > 0.1f || Physiology.IsTourniquetApplied;
            if (WoundDecalMesh != null) WoundDecalMesh.SetActive(hasExternalWound);

            // Spreading glossy blood pool beneath right thigh proportional to total blood lost (5000 - BloodVolume)
            if (BloodPoolDecal != null)
            {
                float lostMl = Mathf.Clamp(5000f - Physiology.BloodVolume, 0f, 2600f);
                bool showPool = hasExternalWound && lostMl > 40f;
                BloodPoolDecal.gameObject.SetActive(showPool);
                if (showPool)
                {
                    float norm = Mathf.Clamp01(lostMl / 2200f);
                    float radius = Mathf.Lerp(MinPoolScale, MaxPoolScale, Mathf.Sqrt(norm));
                    BloodPoolDecal.localScale = Vector3.Lerp(
                        BloodPoolDecal.localScale,
                        new Vector3(radius, 0.004f, radius * 0.86f),
                        Time.deltaTime * 3.5f
                    );
                }
            }

            // Medically accurate cardiac arrest behavior: when SystolicBP -> 0, arterial spurt weakens into slow dark ooze
            bool activelyBleeding = Physiology.ExternalBleedRateMlPerSec > 0.5f && !Physiology.IsTourniquetApplied;
            if (activelyBleeding && ArterialSpurtParticles != null && (Physiology.IsInCardiacArrest || Physiology.SystolicBP < 20f))
            {
                _oozeTimer += Time.deltaTime;
                if (_oozeTimer >= 0.35f)
                {
                    _oozeTimer = 0f;
                    var main = ArterialSpurtParticles.main;
                    main.startSpeed = 0.16f;
                    main.startColor = new Color(0.32f, 0.02f, 0.03f, 0.92f);
                    ArterialSpurtParticles.Emit(2);
                }
            }
        }
    }
}

