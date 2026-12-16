using System;
using UnityEngine;
using UnityEngine.UI;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Tourniquet & Pressure Bandage tool for stopping external arterial/venous hemorrhage.
    /// Drives blood spray particle emission rate inversely with tightness slider until bleedRate = 0 mL/s.
    /// </summary>
    public class BleedingControlTool : MonoBehaviour
    {
        public PhysiologyEngine Physiology;
        public MedicalAudioHaptics AudioHaptics;
        public BleedingVFX BleedingVFX;
        public ParticleSystem ArterialBloodSpray;
        public GameObject Tourniquet3DVisual;
        public GameObject TourniquetUIPanel;
        public Slider TightnessSlider;

        public bool IsActive { get; private set; }
        public float Tightness { get; private set; }

        public event Action OnBleedingStopped;

        private float _initialBleedRate;

        public void SetToolActive(bool active)
        {
            IsActive = active;
            if (TourniquetUIPanel != null) TourniquetUIPanel.SetActive(active);
        }

        public void ResetState()
        {
            Tightness = 0f;
            _initialBleedRate = 0f;
            if (TightnessSlider != null) TightnessSlider.SetValueWithoutNotify(0f);
            if (Tourniquet3DVisual != null) Tourniquet3DVisual.SetActive(false);
            if (BleedingVFX != null) BleedingVFX.ResetVFX();
        }

        private void Update()
        {
            if (Physiology == null) return;

            bool activelyBleeding = Physiology.ExternalBleedRateMlPerSec > 0.5f && !Physiology.IsTourniquetApplied;
            if (activelyBleeding && _initialBleedRate <= 0.1f)
            {
                _initialBleedRate = Physiology.ExternalBleedRateMlPerSec;
            }

            if (ArterialBloodSpray != null)
            {
                var emission = ArterialBloodSpray.emission;
                if (activelyBleeding)
                {
                    if (!ArterialBloodSpray.isPlaying) ArterialBloodSpray.Play();
                    emission.rateOverTime = Mathf.Lerp(5f, 45f, Mathf.Clamp01(Physiology.ExternalBleedRateMlPerSec / 35f));
                }
                else
                {
                    emission.rateOverTime = 0f;
                    if (ArterialBloodSpray.isPlaying) ArterialBloodSpray.Stop();
                }
            }
        }

        /// <summary>
        /// Connected to Tourniquet Tightening Slider (0..1). At >= 0.95, arterial bleeding stops completely.
        /// </summary>
        public void SetTightness(float value)
        {
            Tightness = Mathf.Clamp01(value);
            if (Tourniquet3DVisual != null) Tourniquet3DVisual.SetActive(Tightness > 0.05f);
            if (BleedingVFX != null) BleedingVFX.SetTourniquetTightnessVisual(Tightness);

            if (Physiology == null) return;

            if (_initialBleedRate <= 0.1f && Physiology.ExternalBleedRateMlPerSec > 0.1f)
            {
                _initialBleedRate = Physiology.ExternalBleedRateMlPerSec;
            }

            if (Tightness >= 0.95f)
            {
                Physiology.SetTourniquetTightness(1f);
                if (AudioHaptics != null) AudioHaptics.TriggerHapticPulse(50, 180);
                OnBleedingStopped?.Invoke();
            }
            else if (_initialBleedRate > 0.1f && !Physiology.IsTourniquetApplied)
            {
                Physiology.ExternalBleedRateMlPerSec = _initialBleedRate * (1f - Tightness * 0.85f);
            }
        }
    }
}

