using System;
using UnityEngine;
using UnityEngine.UI;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Needle Decompression (2nd Intercostal Space Thoracostomy) for Tension Pneumothorax.
    /// Triggers pressurized air HISS SFX + particle jet and immediately re-expands collapsed lung.
    /// </summary>
    public class ThoracostomyTool : MonoBehaviour
    {
        public PhysiologyEngine Physiology;
        public MedicalAudioHaptics AudioHaptics;
        public Transform SecondICSTarget;
        public GameObject InsertedNeedle3DVisual;
        public ParticleSystem AirHissParticles;
        public GameObject NeedleUIPanel;
        public Camera MainCamera;

        public bool IsActive { get; private set; }
        public event Action OnDecompressionPerformed;

        private void Awake()
        {
            if (MainCamera == null) MainCamera = Camera.main;
        }

        public void SetToolActive(bool active)
        {
            IsActive = active;
            if (NeedleUIPanel != null) NeedleUIPanel.SetActive(active);
        }

        public void ResetState()
        {
            if (InsertedNeedle3DVisual != null) InsertedNeedle3DVisual.SetActive(false);
        }

        private void Update()
        {
            if (!IsActive || MainCamera == null || SecondICSTarget == null) return;

            bool tapped = (Input.touchCount > 0 && Input.GetTouch(0).phase == TouchPhase.Began) || Input.GetMouseButtonDown(0);
            if (!tapped) return;

            Vector2 pos = Input.touchCount > 0 ? Input.GetTouch(0).position : (Vector2)Input.mousePosition;
            if (Physics.Raycast(MainCamera.ScreenPointToRay(pos), out RaycastHit hit, 25f))
            {
                if (hit.transform == SecondICSTarget || hit.transform.IsChildOf(SecondICSTarget))
                {
                    InsertDecompressionNeedle();
                }
            }
        }

        public void InsertDecompressionNeedle()
        {
            if (Physiology == null || Physiology.Outcome == PatientOutcome.Deceased) return;

            if (InsertedNeedle3DVisual != null) InsertedNeedle3DVisual.SetActive(true);

            if (Physiology.PneumothoraxSeverity > 0.05f)
            {
                Physiology.DecompressTensionPneumothorax();
                if (AirHissParticles != null) AirHissParticles.Play();
                if (AudioHaptics != null) AudioHaptics.PlayNeedleDecompressionHiss();
                OnDecompressionPerformed?.Invoke();
            }
            else if (AudioHaptics != null)
            {
                AudioHaptics.TriggerHapticPulse(20, 80);
            }
        }
    }
}

