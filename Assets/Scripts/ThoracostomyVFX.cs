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
    /// 3. NEEDLE DECOMPRESSION PRESSURIZED AIR JET
    /// - High-velocity cone of 45 cool-white mist particles shooting upward from Socket_2ndICS_Needle
    ///   for 0.9s with exponential speed decay (2.2 m/s -> 0.3 m/s), synced with HISS SFX.
    /// - Immediately re-expands collapsed right lung inside X-Ray view.
    /// </summary>
    public class ThoracostomyVFX : MonoBehaviour
    {
        public ThoracostomyTool ThoracostomyTool;
        public PhysiologyEngine Physiology;
        public ParticleSystem AirMistJet;
        public Transform RightLungXRayTransform;

        private Vector3 _fullLungScale = new Vector3(0.18f, 0.12f, 0.13f);
        private Coroutine _jetRoutine;

        private void Awake()
        {
            if (RightLungXRayTransform != null)
            {
                _fullLungScale = RightLungXRayTransform.localScale;
            }
        }

        private void OnEnable()
        {
            if (ThoracostomyTool != null)
            {
                ThoracostomyTool.OnDecompressionPerformed += HandleDecompression;
            }
        }

        private void OnDisable()
        {
            if (ThoracostomyTool != null)
            {
                ThoracostomyTool.OnDecompressionPerformed -= HandleDecompression;
            }
        }

        private void HandleDecompression()
        {
            if (_jetRoutine != null) StopCoroutine(_jetRoutine);
            _jetRoutine = StartCoroutine(PressurizedMistJetRoutine());
        }

        private IEnumerator PressurizedMistJetRoutine()
        {
            if (AirMistJet == null) yield break;

            const float duration = 0.9f;
            const int totalParticles = 45;
            float elapsed = 0f;
            int emitted = 0;

            var main = AirMistJet.main;
            while (elapsed < duration && emitted < totalParticles)
            {
                elapsed += Time.deltaTime;
                float t = Mathf.Clamp01(elapsed / duration);
                // Exponential speed decay: 2.2 m/s -> 0.3 m/s
                float speed = 0.3f + (2.2f - 0.3f) * Mathf.Exp(-3.2f * t);
                main.startSpeed = speed;

                int targetEmitted = Mathf.Min(totalParticles, Mathf.RoundToInt(Mathf.Pow(t, 0.7f) * totalParticles));
                int delta = targetEmitted - emitted;
                if (delta > 0)
                {
                    AirMistJet.Emit(delta);
                    emitted += delta;
                }
                yield return null;
            }
        }

        private void Update()
        {
            if (Physiology == null || RightLungXRayTransform == null) return;

            // Dynamically shrink/re-expand right lung in X-Ray view based on PneumothoraxSeverity
            float expansion = 1f - Physiology.PneumothoraxSeverity * 0.48f;
            Vector3 target = _fullLungScale * expansion;
            RightLungXRayTransform.localScale = Vector3.Lerp(RightLungXRayTransform.localScale, target, Time.deltaTime * 6f);
        }
    }
}

