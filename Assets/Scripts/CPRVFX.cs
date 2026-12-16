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
    /// 5. CPR COMPRESSION RHYTHM JUICE & 3D DIEGETIC STERNUM TARGET RING
    /// - Glowing concentric ring projected over Socket_Sternum_CPR pulsing at 110 BPM
    /// - Flashes Emerald (Optimal 100-120 BPM), Amber (Too Slow), Crimson (Too Fast)
    /// - Tactile expanding recoil shockwave ripple on each compression
    /// </summary>
    public class CPRVFX : MonoBehaviour
    {
        public CPRMinigameController CPRController;
        public Transform DiegeticTargetRing;
        public Transform DiegeticPulseRing;
        public Transform RecoilShockwaveRing;
        public Renderer TargetRingRenderer;
        public Renderer ShockwaveRenderer;

        private float _metronomePhase;
        private float _shockwaveTimer = 1f;
        private Color _activeFeedbackColor = new Color(0.2f, 0.85f, 1f, 0.9f);
        private MaterialPropertyBlock _ringBlock;
        private MaterialPropertyBlock _waveBlock;
        private static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");
        private static readonly int EmissionColorId = Shader.PropertyToID("_EmissionColor");

        private void Awake()
        {
            _ringBlock = new MaterialPropertyBlock();
            _waveBlock = new MaterialPropertyBlock();
        }

        private void OnEnable()
        {
            if (CPRController != null)
            {
                CPRController.OnCompressionPerformed += HandleCompression;
            }
        }

        private void OnDisable()
        {
            if (CPRController != null)
            {
                CPRController.OnCompressionPerformed -= HandleCompression;
            }
        }

        private void HandleCompression(float bpm, CPRRateFeedback feedback)
        {
            _shockwaveTimer = 0f;
            _activeFeedbackColor = feedback switch
            {
                CPRRateFeedback.Optimal => new Color(0.16f, 0.96f, 0.45f, 0.95f),
                CPRRateFeedback.TooSlow => new Color(1f, 0.76f, 0.14f, 0.95f),
                CPRRateFeedback.TooFast => new Color(1f, 0.22f, 0.22f, 0.95f),
                _ => new Color(0.2f, 0.85f, 1f, 0.9f)
            };
        }

        private void Update()
        {
            bool active = CPRController != null && CPRController.IsCPRModeActive;
            if (DiegeticTargetRing != null) DiegeticTargetRing.gameObject.SetActive(active);
            if (DiegeticPulseRing != null) DiegeticPulseRing.gameObject.SetActive(active);
            if (RecoilShockwaveRing != null) RecoilShockwaveRing.gameObject.SetActive(active && _shockwaveTimer < 0.35f);
            if (!active) return;

            // Pulse concentric guide ring at exactly 110 BPM
            _metronomePhase = (_metronomePhase + (110f / 60f) * Time.deltaTime) % 1f;
            if (DiegeticPulseRing != null)
            {
                float s = Mathf.Lerp(1.45f, 0.68f, _metronomePhase);
                DiegeticPulseRing.localScale = new Vector3(s, 1f, s);
            }

            if (TargetRingRenderer != null)
            {
                TargetRingRenderer.GetPropertyBlock(_ringBlock);
                _ringBlock.SetColor(BaseColorId, _activeFeedbackColor);
                _ringBlock.SetColor(EmissionColorId, _activeFeedbackColor * 1.8f);
                TargetRingRenderer.SetPropertyBlock(_ringBlock);
            }

            // Expanding recoil shockwave ripple
            if (_shockwaveTimer < 0.35f && RecoilShockwaveRing != null)
            {
                _shockwaveTimer += Time.deltaTime;
                float u = Mathf.Clamp01(_shockwaveTimer / 0.35f);
                float scale = Mathf.Lerp(0.85f, 2.2f, u);
                RecoilShockwaveRing.localScale = new Vector3(scale, 1f, scale);
                if (ShockwaveRenderer != null)
                {
                    Color c = _activeFeedbackColor;
                    c.a = (1f - u) * 0.75f;
                    ShockwaveRenderer.GetPropertyBlock(_waveBlock);
                    _waveBlock.SetColor(BaseColorId, c);
                    _waveBlock.SetColor(EmissionColorId, c * 1.6f);
                    ShockwaveRenderer.SetPropertyBlock(_waveBlock);
                }
            }
        }
    }
}

