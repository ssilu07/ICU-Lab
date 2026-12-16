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
    /// 4. AIRWAY, AMBU-BAG & INTUBATION VFX
    /// - Ambu-Bag compresses to 0.68x + emits cool-cyan oxygen airflow shimmer inside clear mask
    /// - ET Tube inflates blue pilot cuff + pulses breath condensation fog inside clear PVC tube on exhale
    /// - Switches HUD Airway Badge to glowing emerald "AIRWAY SECURED â€” VENTILATING"
    /// </summary>
    public class AirwayVFX : MonoBehaviour
    {
        public AirwayTool AirwayTool;
        public PhysiologyEngine Physiology;

        [Header("Ambu-Bag & Mask VFX")]
        public ParticleSystem OxygenMistShimmer;

        [Header("ET Tube Confirmation VFX")]
        public Transform PilotCuffVisual;
        public Renderer CondensationFogRenderer;

        [Header("HUD Airway Status Badge")]
        public GameObject AirwayBadgeRoot;
        public Image AirwayBadgeBackground;
        public TMP_Text AirwayBadgeText;

        private float _cuffInflate01;
        private MaterialPropertyBlock _fogPropBlock;
        private static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");

        private void Awake()
        {
            _fogPropBlock = new MaterialPropertyBlock();
        }

        private void OnEnable()
        {
            if (AirwayTool != null)
            {
                AirwayTool.OnAmbuSqueezed += HandleAmbuSqueezed;
                AirwayTool.OnIntubationCompleted += HandleIntubated;
            }
        }

        private void OnDisable()
        {
            if (AirwayTool != null)
            {
                AirwayTool.OnAmbuSqueezed -= HandleAmbuSqueezed;
                AirwayTool.OnIntubationCompleted -= HandleIntubated;
            }
        }

        private void HandleAmbuSqueezed()
        {
            if (OxygenMistShimmer != null)
            {
                OxygenMistShimmer.Emit(14);
            }
        }

        private void HandleIntubated()
        {
            _cuffInflate01 = 0.05f;
        }

        private void Update()
        {
            if (Physiology == null) return;

            // Blue pilot cuff inflation animation
            if (PilotCuffVisual != null)
            {
                float targetCuff = Physiology.IsIntubated ? 1f : 0f;
                _cuffInflate01 = Mathf.MoveTowards(_cuffInflate01, targetCuff, Time.deltaTime * 3.5f);
                PilotCuffVisual.gameObject.SetActive(_cuffInflate01 > 0.02f);
                float s = Mathf.Lerp(0.45f, 1.15f, _cuffInflate01);
                PilotCuffVisual.localScale = Vector3.one * s;
            }

            // Breath condensation fog pulsing inside clear PVC ET tube on every ventilator exhale
            if (CondensationFogRenderer != null)
            {
                CondensationFogRenderer.enabled = Physiology.IsIntubated;
                if (Physiology.IsIntubated)
                {
                    float rr = Mathf.Max(8f, Physiology.RespiratoryRate);
                    float exhalePulse = Mathf.Pow(Mathf.Max(0f, Mathf.Sin(Time.time * (rr / 60f) * Mathf.PI * 2f + Mathf.PI)), 2f);
                    CondensationFogRenderer.GetPropertyBlock(_fogPropBlock);
                    _fogPropBlock.SetColor(BaseColorId, new Color(0.82f, 0.96f, 1f, 0.08f + exhalePulse * 0.42f));
                    CondensationFogRenderer.SetPropertyBlock(_fogPropBlock);
                }
            }

            // HUD Airway Badge update
            if (AirwayBadgeRoot != null)
            {
                bool showBadge = Physiology.IsIntubated || Physiology.AirwayObstruction > 0.25f;
                AirwayBadgeRoot.SetActive(showBadge);
                if (Physiology.IsIntubated)
                {
                    if (AirwayBadgeText != null) AirwayBadgeText.text = "AIRWAY SECURED â€” VENTILATING";
                    if (AirwayBadgeBackground != null) AirwayBadgeBackground.color = new Color(0.08f, 0.72f, 0.42f, 0.92f);
                }
                else if (Physiology.AirwayObstruction > 0.25f)
                {
                    if (AirwayBadgeText != null) AirwayBadgeText.text = "AIRWAY OBSTRUCTED â€” INTUBATE";
                    if (AirwayBadgeBackground != null) AirwayBadgeBackground.color = new Color(0.85f, 0.18f, 0.18f, 0.92f);
                }
            }
        }
    }
}

