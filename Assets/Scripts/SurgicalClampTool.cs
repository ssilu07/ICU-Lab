using System;
using UnityEngine;
using UnityEngine.UI;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Surgical Clamp Tool for stabilizing internal abdominal / splenic hemorrhage once discovered via X-Ray/Ultrasound.
    /// </summary>
    public class SurgicalClampTool : MonoBehaviour
    {
        public PhysiologyEngine Physiology;
        public MedicalAudioHaptics AudioHaptics;
        public GameObject Clamp3DVisual;
        public GameObject ClampUIPanel;

        public bool IsActive { get; private set; }
        public event Action OnInternalBleedClamped;

        public void SetToolActive(bool active)
        {
            IsActive = active;
            if (ClampUIPanel != null) ClampUIPanel.SetActive(active);
        }

        public void ResetState()
        {
            if (Clamp3DVisual != null) Clamp3DVisual.SetActive(false);
        }

        public void ApplySurgicalClamp()
        {
            if (Physiology == null || Physiology.Outcome == PatientOutcome.Deceased) return;
            if (Clamp3DVisual != null) Clamp3DVisual.SetActive(true);

            if (Physiology.InternalBleedRateMlPerSec > 0.1f)
            {
                Physiology.ClampInternalHemorrhage();
                if (AudioHaptics != null) AudioHaptics.TriggerHapticPulse(55, 190);
                OnInternalBleedClamped?.Invoke();
            }
        }
    }
}

