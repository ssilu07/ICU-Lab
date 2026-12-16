using System;
using UnityEngine;
using UnityEngine.UI;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Bag-Valve Mask (Ambu Bag) & Endotracheal Intubation controller.
    /// Rhythmic squeeze pushes oxygen bursts into lungs; ET Tube secures permanent airway.
    /// </summary>
    public class AirwayTool : MonoBehaviour
    {
        public PhysiologyEngine Physiology;
        public MedicalAudioHaptics AudioHaptics;
        public GameObject AmbuBag3DVisual;
        public GameObject EndotrachealTube3DVisual;
        public GameObject AirwayUIPanel;

        public bool IsActive { get; private set; }
        public bool IsIntubationMode { get; private set; }

        public event Action OnAmbuSqueezed;
        public event Action OnIntubationCompleted;

        private Vector3 _ambuRestScale = Vector3.one;
        private float _squeezeAnim;

        private void Awake()
        {
            if (AmbuBag3DVisual != null) _ambuRestScale = AmbuBag3DVisual.transform.localScale;
        }

        public void SetToolActive(bool active, bool intubationMode)
        {
            IsActive = active;
            IsIntubationMode = intubationMode;
            if (AirwayUIPanel != null) AirwayUIPanel.SetActive(active);
            if (AmbuBag3DVisual != null) AmbuBag3DVisual.SetActive(active && !intubationMode);
        }

        public void ResetState()
        {
            if (AmbuBag3DVisual != null) AmbuBag3DVisual.SetActive(false);
            if (EndotrachealTube3DVisual != null) EndotrachealTube3DVisual.SetActive(false);
        }

        private void Update()
        {
            if (_squeezeAnim > 0f)
            {
                _squeezeAnim = Mathf.MoveTowards(_squeezeAnim, 0f, 4.5f * Time.deltaTime);
                if (AmbuBag3DVisual != null)
                {
                    float s = 1f - _squeezeAnim * 0.32f;
                    AmbuBag3DVisual.transform.localScale = new Vector3(_ambuRestScale.x * s, _ambuRestScale.y * s, _ambuRestScale.z);
                }
            }
        }

        public void SqueezeAmbuBag()
        {
            if (Physiology == null || Physiology.Outcome == PatientOutcome.Deceased) return;

            _squeezeAnim = 1f;
            Physiology.IsOxygenMaskOn = true;
            Physiology.ApplyManualVentilationBurst(1.0f);
            if (AudioHaptics != null) AudioHaptics.PlayAmbuBagWhoosh();
            OnAmbuSqueezed?.Invoke();
        }

        public void PerformEndotrachealIntubation()
        {
            if (Physiology == null || Physiology.Outcome == PatientOutcome.Deceased) return;

            Physiology.SecureEndotrachealIntubation();
            if (EndotrachealTube3DVisual != null) EndotrachealTube3DVisual.SetActive(true);
            if (AudioHaptics != null) AudioHaptics.TriggerHapticPulse(60, 170);
            OnIntubationCompleted?.Invoke();
        }
    }
}

