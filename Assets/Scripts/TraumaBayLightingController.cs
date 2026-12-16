using UnityEngine;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Physiology-coupled Cinematic ER Lighting Controller.
    /// Drives the Emergency Rim Light & Headwall Emissive Strip using MaterialPropertyBlock
    /// (zero runtime material allocations / zero GC spikes for locked 60 FPS on mobile).
    /// </summary>
    public class TraumaBayLightingController : MonoBehaviour
    {
        [Header("Dependencies")]
        public PhysiologyEngine Physiology;

        [Header("Dynamic Emergency Rim Light")]
        public Light EmergencyRimPointLight;
        public Renderer EmergencyStripRenderer;

        [Header("Dramatic Surgical Key & Cool Clinical Rim")]
        public Light OverheadSurgicalSpotLight;
        public Light CoolClinicalRimLight;
        public Color CoolClinicalRimColor = new Color(0.392f, 0.886f, 1.0f, 1f); // #64e2ff
        public float BaseSurgicalSpotIntensity = 22f;
        public float BaseClinicalRimIntensity = 1.35f;

        [Header("Color Calibration")]
        public Color NormalCalmColor = new Color(0.42f, 0.85f, 0.92f, 1f);
        public Color EmergencyRedColor = new Color(1.0f, 0.102f, 0.165f, 1f); // #ff1a2a

        [Header("Intensity Ranges")]
        public float NormalIntensity = 0.40f;
        public float ShockMinIntensity = 0.80f;
        public float ShockMaxIntensity = 2.20f;
        public float ArrestMinIntensity = 1.00f;
        public float ArrestMaxIntensity = 3.50f;

        private MaterialPropertyBlock _stripPropBlock;
        private static readonly int EmissionColorId = Shader.PropertyToID("_EmissionColor");
        private static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");

        private Color _currentColor;
        private float _currentIntensity;

        private void Awake()
        {
            _stripPropBlock = new MaterialPropertyBlock();
            _currentColor = NormalCalmColor;
            _currentIntensity = NormalIntensity;
        }

        private void Update()
        {
            if (Physiology == null) return;

            float dt = Time.deltaTime;
            float t = Time.time;

            Color targetColor = NormalCalmColor;
            float targetIntensity = NormalIntensity;
            float emissionBoost = 1.15f;

            if (Physiology.Outcome == PatientOutcome.Deceased)
            {
                // Dim deep crimson flatline glow
                targetColor = EmergencyRedColor;
                targetIntensity = 1.1f;
                emissionBoost = 1.6f;
            }
            else if (Physiology.IsInCardiacArrest)
            {
                // Urgent rapid crimson strobe (1.0 <-> 3.5)
                targetColor = EmergencyRedColor;
                float strobe = 0.5f + 0.5f * Mathf.Sin(t * 11.5f);
                strobe = strobe * strobe; // crisper strobe crest
                targetIntensity = Mathf.Lerp(ArrestMinIntensity, ArrestMaxIntensity, strobe);
                emissionBoost = Mathf.Lerp(1.6f, 3.8f, strobe);
            }
            else if (Physiology.SpO2 < 88f || Physiology.SystolicBP < 85f || Physiology.IsCritical)
            {
                // Slow rhythmic red warning pulse (0.8 <-> 2.2)
                targetColor = EmergencyRedColor;
                float pulse = 0.5f + 0.5f * Mathf.Sin(t * 3.8f);
                targetIntensity = Mathf.Lerp(ShockMinIntensity, ShockMaxIntensity, pulse);
                emissionBoost = Mathf.Lerp(1.3f, 2.6f, pulse);
            }

            _currentColor = Color.Lerp(_currentColor, targetColor, 1f - Mathf.Exp(-7f * dt));
            _currentIntensity = Mathf.Lerp(_currentIntensity, targetIntensity, 1f - Mathf.Exp(-10f * dt));

            if (EmergencyRimPointLight != null)
            {
                EmergencyRimPointLight.color = _currentColor;
                EmergencyRimPointLight.intensity = _currentIntensity;
            }

            if (EmergencyStripRenderer != null)
            {
                EmergencyStripRenderer.GetPropertyBlock(_stripPropBlock);
                _stripPropBlock.SetColor(BaseColorId, _currentColor);
                _stripPropBlock.SetColor(EmissionColorId, _currentColor * emissionBoost);
                EmergencyStripRenderer.SetPropertyBlock(_stripPropBlock);
            }

            if (CoolClinicalRimLight != null)
            {
                CoolClinicalRimLight.color = Color.Lerp(CoolClinicalRimColor, _currentColor, Physiology.IsCritical ? 0.25f : 0f);
                CoolClinicalRimLight.intensity = Mathf.Lerp(CoolClinicalRimLight.intensity, BaseClinicalRimIntensity, 1f - Mathf.Exp(-6f * dt));
            }

            if (OverheadSurgicalSpotLight != null)
            {
                float targetSpot = Physiology.Outcome == PatientOutcome.Deceased
                    ? BaseSurgicalSpotIntensity * 0.72f
                    : BaseSurgicalSpotIntensity;
                OverheadSurgicalSpotLight.intensity = Mathf.Lerp(OverheadSurgicalSpotLight.intensity, targetSpot, 1f - Mathf.Exp(-4f * dt));
            }
        }
    }
}
