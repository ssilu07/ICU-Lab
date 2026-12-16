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
    /// 6. PHARMACOLOGY IV INFUSION, SYRINGE BOLUS & OVERDOSE GLITCH VFX
    /// - Falling droplets in hanging IV drip chamber + flowing fluid pulse down tubing to Socket_LeftArm_IV
    /// - Visibly lowering IV bag liquid level (pale cyan for Saline, deep crimson for O-Neg Blood)
    /// - Color-coded 3D syringe push animation + floating fading clinical pill tag above arm
    /// - Epinephrine >3 rapid doses amber-red telemetry glitch flash on ICU monitor
    /// </summary>
    public class PharmacologyVFX : MonoBehaviour
    {
        public PharmacologySystem Pharmacology;
        public MedicalAudioHaptics AudioHaptics;

        [Header("IV Stand & Tubing Visuals")]
        public Transform IVBagLiquidTransform;
        public Renderer IVBagLiquidRenderer;
        public Transform IVDripDroplet;
        public Renderer IVTubingPulseRenderer;

        [Header("Syringe Bolus & Floating Clinical Tag")]
        public Transform SyringeVisualRoot;
        public Renderer SyringeLiquidRenderer;
        public TMP_Text FloatingDrugTagText;

        [Header("Overdose Telemetry Glitch Overlay")]
        public Image MonitorGlitchOverlay;

        private float _bagLevel01 = 1f;
        private float _dripPhase;
        private float _syringeAnimTimer = 99f;
        private float _tagFadeTimer = 99f;
        private float _overdoseGlitchTimer;
        private Vector3 _tagStartPos;
        private MaterialPropertyBlock _propBlock;
        private static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");
        private static readonly int EmissionColorId = Shader.PropertyToID("_EmissionColor");

        private void Awake()
        {
            _propBlock = new MaterialPropertyBlock();
            if (FloatingDrugTagText != null)
            {
                _tagStartPos = FloatingDrugTagText.transform.localPosition;
                FloatingDrugTagText.gameObject.SetActive(false);
            }
            if (SyringeVisualRoot != null) SyringeVisualRoot.gameObject.SetActive(false);
        }

        private void OnEnable()
        {
            if (Pharmacology != null)
            {
                Pharmacology.OnDrugAdministered += HandleDrugAdministered;
            }
        }

        private void OnDisable()
        {
            if (Pharmacology != null)
            {
                Pharmacology.OnDrugAdministered -= HandleDrugAdministered;
            }
        }

        private void HandleDrugAdministered(DrugType drug, string clinicalNote)
        {
            if (AudioHaptics != null) AudioHaptics.PlaySyringePush();

            if (drug == DrugType.IVSaline || drug == DrugType.BloodTransfusion)
            {
                _bagLevel01 = 1.0f;
            }
            else
            {
                _syringeAnimTimer = 0f;
                if (SyringeVisualRoot != null) SyringeVisualRoot.gameObject.SetActive(true);
                SetRendererColor(SyringeLiquidRenderer, GetDrugColor(drug), 1.4f);
            }

            // Spawn floating diegetic clinical pill tag above left arm
            if (FloatingDrugTagText != null)
            {
                FloatingDrugTagText.gameObject.SetActive(true);
                FloatingDrugTagText.text = GetDrugPillLabel(drug);
                FloatingDrugTagText.color = GetDrugColor(drug);
                FloatingDrugTagText.transform.localPosition = _tagStartPos;
                _tagFadeTimer = 0f;
            }

            // Epinephrine overdose warning telemetry glitch
            if (clinicalNote != null && clinicalNote.IndexOf("OVERDOSE", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                _overdoseGlitchTimer = 1.4f;
                if (AudioHaptics != null) AudioHaptics.PlayWarningBuzzer();
            }
        }

        private void Update()
        {
            if (Pharmacology == null) return;

            float saline = Pharmacology.GetCurrentConcentration(DrugType.IVSaline);
            float blood = Pharmacology.GetCurrentConcentration(DrugType.BloodTransfusion);
            bool infusing = (saline + blood) > 0.05f;
            Color fluidColor = blood >= saline
                ? new Color(0.75f, 0.06f, 0.10f, 0.92f) // Deep crimson O-Neg Blood
                : new Color(0.55f, 0.90f, 1.0f, 0.85f); // Pale cyan Saline

            // Animate hanging IV drip chamber droplets & lowering bag liquid
            if (IVDripDroplet != null)
            {
                IVDripDroplet.gameObject.SetActive(infusing);
                if (infusing)
                {
                    _dripPhase = (_dripPhase + Time.deltaTime * 2.8f) % 1f;
                    IVDripDroplet.localPosition = new Vector3(0f, Mathf.Lerp(0.04f, -0.04f, _dripPhase * _dripPhase), 0f);
                }
            }

            if (IVBagLiquidTransform != null)
            {
                if (infusing)
                {
                    _bagLevel01 = Mathf.Max(0.12f, _bagLevel01 - Time.deltaTime * 0.055f);
                }
                IVBagLiquidTransform.localScale = new Vector3(1f, _bagLevel01, 1f);
                SetRendererColor(IVBagLiquidRenderer, fluidColor, infusing ? 0.45f : 0.05f);
            }

            if (IVTubingPulseRenderer != null)
            {
                float pulse = infusing ? (0.45f + 0.55f * Mathf.Sin(Time.time * 7.5f)) : 0.05f;
                SetRendererColor(IVTubingPulseRenderer, fluidColor, pulse * 1.4f);
            }

            // Syringe bolus push animation (0.9s)
            if (_syringeAnimTimer < 0.9f && SyringeVisualRoot != null)
            {
                _syringeAnimTimer += Time.deltaTime;
                float u = Mathf.Clamp01(_syringeAnimTimer / 0.9f);
                float push = Mathf.Sin(u * Mathf.PI) * 0.045f;
                SyringeVisualRoot.localPosition = new Vector3(0f, 0.08f - push, 0f);
                if (_syringeAnimTimer >= 0.9f) SyringeVisualRoot.gameObject.SetActive(false);
            }

            // Floating clinical tag rise & fade (2.0s)
            if (_tagFadeTimer < 2.0f && FloatingDrugTagText != null)
            {
                _tagFadeTimer += Time.deltaTime;
                float u = Mathf.Clamp01(_tagFadeTimer / 2.0f);
                FloatingDrugTagText.transform.localPosition = _tagStartPos + Vector3.up * (u * 0.18f);
                Color c = FloatingDrugTagText.color;
                c.a = 1f - u * u;
                FloatingDrugTagText.color = c;
                if (_tagFadeTimer >= 2.0f) FloatingDrugTagText.gameObject.SetActive(false);
            }

            // Epinephrine overdose amber-red telemetry glitch flash
            if (_overdoseGlitchTimer > 0f && MonitorGlitchOverlay != null)
            {
                _overdoseGlitchTimer = Mathf.Max(0f, _overdoseGlitchTimer - Time.deltaTime);
                float flicker = Mathf.Abs(Mathf.Sin(Time.time * 38f)) * (_overdoseGlitchTimer / 1.4f);
                MonitorGlitchOverlay.color = new Color(1f, 0.28f, 0.08f, flicker * 0.42f);
            }
        }

        private void SetRendererColor(Renderer r, Color col, float emissionMult)
        {
            if (r == null) return;
            r.GetPropertyBlock(_propBlock);
            _propBlock.SetColor(BaseColorId, col);
            _propBlock.SetColor(EmissionColorId, col * emissionMult);
            r.SetPropertyBlock(_propBlock);
        }

        private static Color GetDrugColor(DrugType drug) => drug switch
        {
            DrugType.IVSaline => new Color(0.35f, 0.88f, 1f),
            DrugType.BloodTransfusion => new Color(1f, 0.25f, 0.30f),
            DrugType.Epinephrine => new Color(1f, 0.68f, 0.15f),
            DrugType.Atropine => new Color(0.55f, 0.95f, 0.45f),
            DrugType.Amiodarone => new Color(0.75f, 0.55f, 1f),
            DrugType.Naloxone => new Color(0.25f, 1f, 0.78f),
            DrugType.Antihistamine => new Color(0.95f, 0.55f, 0.85f),
            _ => Color.white
        };

        private static string GetDrugPillLabel(DrugType drug) => drug switch
        {
            DrugType.IVSaline => "+500mL SALINE 0.9% IV",
            DrugType.BloodTransfusion => "+O-NEG PACKED RBCs IV",
            DrugType.Epinephrine => "+1mg EPINEPHRINE IV",
            DrugType.Atropine => "+0.5mg ATROPINE IV",
            DrugType.Amiodarone => "+300mg AMIODARONE IV",
            DrugType.Naloxone => "+0.4mg NALOXONE IV",
            DrugType.Antihistamine => "+50mg ANTIHISTAMINE IV",
            _ => drug.ToString()
        };
    }
}

