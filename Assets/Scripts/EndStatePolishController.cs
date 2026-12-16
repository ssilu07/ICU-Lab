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
    /// 7. CELEBRATION / STABILIZATION & FLATLINE END-STATE POLISH
    /// - Patient Stabilized (Win): Emergency red strip fades to calm clinical emerald/teal,
    ///   reassuring chime plays, Debrief Card slides in with Grade glow.
    /// - Patient Expired (Flatline): Overhead surgical lamp subtly dims by 20%,
    ///   somber dark crimson vignette settles.
    /// </summary>
    public class EndStatePolishController : MonoBehaviour
    {
        public CaseManager CaseManager;
        public PhysiologyEngine Physiology;
        public MedicalAudioHaptics AudioHaptics;
        public Light OverheadSurgicalLamp;
        public Renderer EmergencyTraumaLightStrip;

        private float _baseLampIntensity = 18f;
        private Color _targetStripColor = new Color(2.2f, 0.15f, 0.15f);
        private Color _currentStripColor = new Color(2.2f, 0.15f, 0.15f);
        private float _targetLampIntensity = 18f;
        private MaterialPropertyBlock _stripBlock;
        private static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");
        private static readonly int EmissionColorId = Shader.PropertyToID("_EmissionColor");

        private void Awake()
        {
            _stripBlock = new MaterialPropertyBlock();
            if (OverheadSurgicalLamp != null)
            {
                _baseLampIntensity = OverheadSurgicalLamp.intensity;
                _targetLampIntensity = _baseLampIntensity;
            }
        }

        private void OnEnable()
        {
            if (CaseManager != null)
            {
                CaseManager.OnCaseLoaded += HandleCaseLoaded;
                CaseManager.OnCaseCompleted += HandleCaseCompleted;
            }
        }

        private void OnDisable()
        {
            if (CaseManager != null)
            {
                CaseManager.OnCaseLoaded -= HandleCaseLoaded;
                CaseManager.OnCaseCompleted -= HandleCaseCompleted;
            }
        }

        private void HandleCaseLoaded(TraumaCaseSO loadedCase)
        {
            _targetStripColor = new Color(2.2f, 0.15f, 0.15f); // Emergency Trauma Red
            _targetLampIntensity = _baseLampIntensity;
        }

        private void HandleCaseCompleted(CaseDebriefReport report)
        {
            if (report.Survived)
            {
                // Smoothly transition emergency red strip to calm clinical emerald/teal
                _targetStripColor = new Color(0.12f, 1.85f, 1.35f);
                _targetLampIntensity = _baseLampIntensity * 1.05f;
                if (AudioHaptics != null) AudioHaptics.PlayStabilizedChime();
            }
            else
            {
                // Flatline: dim overhead surgical lamp by 20% & deepen somber crimson strip
                _targetStripColor = new Color(0.65f, 0.04f, 0.05f);
                _targetLampIntensity = _baseLampIntensity * 0.80f;
            }
        }

        private void Update()
        {
            float t = Time.deltaTime * 2.4f;
            if (OverheadSurgicalLamp != null)
            {
                OverheadSurgicalLamp.intensity = Mathf.Lerp(OverheadSurgicalLamp.intensity, _targetLampIntensity, t);
            }

            if (EmergencyTraumaLightStrip != null)
            {
                _currentStripColor = Color.Lerp(_currentStripColor, _targetStripColor, t);
                EmergencyTraumaLightStrip.GetPropertyBlock(_stripBlock);
                _stripBlock.SetColor(BaseColorId, new Color(
                    Mathf.Clamp01(_currentStripColor.r * 0.5f),
                    Mathf.Clamp01(_currentStripColor.g * 0.5f),
                    Mathf.Clamp01(_currentStripColor.b * 0.5f), 1f));
                _stripBlock.SetColor(EmissionColorId, _currentStripColor);
                EmergencyTraumaLightStrip.SetPropertyBlock(_stripBlock);
            }
        }
    }
}

