using System;
using TMPro;
using UnityEngine;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Handheld 3D X-Ray / Ultrasound Diagnostic Scanner.
    /// Drags smoothly across the patient's torso; uses URP_XRayScannerMask (Stencil Ref 7)
    /// to reveal bones and internal organs only inside the scanner screen window,
    /// and detects hidden internal pathologies (collapsed lung, splenic rupture, rib fractures).
    /// </summary>
    public class DiagnosticScanner : MonoBehaviour
    {
        [Header("Core References")]
        public PhysiologyEngine Physiology;
        public MedicalAudioHaptics AudioHaptics;
        public Camera MainCamera;

        [Header("3D Scanner Rig")]
        public Transform ScannerTabletRoot;
        public Transform PatientScanBoundsCenter;
        public Vector2 ScanRangeXZ = new Vector2(0.45f, 0.75f);
        public float ScanHeightOffset = 0.28f;

        [Header("Internal Anatomy Pathology Targets")]
        public Transform CollapsedLungMarker;
        public Renderer CollapsedLungRenderer;
        public Transform SplenicBleedMarker;
        public Renderer SplenicBleedRenderer;

        [Header("UI Readout")]
        public GameObject ScannerUIPanel;
        public TMP_Text ScannerFindingText;

        public bool IsScannerActive { get; private set; }
        public bool HasDiagnosedInternalBleed { get; private set; }
        public bool HasDiagnosedPneumothorax { get; private set; }

        public event Action<string> OnPathologyDiagnosed;

        private Vector3 _targetLocalOffset;
        private float _lungHoverTime;
        private float _spleenHoverTime;
        private MaterialPropertyBlock _propBlock;
        private static readonly int IsPathologyId = Shader.PropertyToID("_IsPathology");

        private void Awake()
        {
            if (MainCamera == null) MainCamera = Camera.main;
            _propBlock = new MaterialPropertyBlock();
            if (ScannerTabletRoot != null) ScannerTabletRoot.gameObject.SetActive(false);
        }

        public void SetScannerActive(bool active)
        {
            IsScannerActive = active;
            if (ScannerTabletRoot != null) ScannerTabletRoot.gameObject.SetActive(active);
            if (ScannerUIPanel != null) ScannerUIPanel.SetActive(active);

            if (active && ScannerFindingText != null)
            {
                ScannerFindingText.text = "DRAG SCANNER OVER CHEST & ABDOMEN";
            }
        }

        public void ResetDiagnostics()
        {
            HasDiagnosedInternalBleed = false;
            HasDiagnosedPneumothorax = false;
            _lungHoverTime = 0f;
            _spleenHoverTime = 0f;
            _targetLocalOffset = Vector3.zero;
        }

        private void Update()
        {
            UpdateInternalOrganShaders();

            if (!IsScannerActive || ScannerTabletRoot == null || PatientScanBoundsCenter == null) return;

            HandleScannerDrag();

            Vector3 desiredWorldPos = PatientScanBoundsCenter.position +
                                      new Vector3(_targetLocalOffset.x, ScanHeightOffset, _targetLocalOffset.z);
            ScannerTabletRoot.position = Vector3.Lerp(ScannerTabletRoot.position, desiredWorldPos, 12f * Time.deltaTime);

            EvaluatePathologyDetection(Time.deltaTime);
        }

        private void HandleScannerDrag()
        {
            bool isDragging = false;
            Vector2 screenPos = Vector2.zero;

            if (Input.touchCount == 1)
            {
                Touch touch = Input.GetTouch(0);
                if (touch.phase == TouchPhase.Moved || touch.phase == TouchPhase.Stationary)
                {
                    isDragging = true;
                    screenPos = touch.position;
                }
            }
            else if (Input.GetMouseButton(0))
            {
                isDragging = true;
                screenPos = Input.mousePosition;
            }

            if (!isDragging || MainCamera == null) return;

            Plane scanPlane = new Plane(Vector3.up, PatientScanBoundsCenter.position + Vector3.up * ScanHeightOffset);
            Ray ray = MainCamera.ScreenPointToRay(screenPos);
            if (scanPlane.Raycast(ray, out float enter))
            {
                Vector3 hitPoint = ray.GetPoint(enter);
                Vector3 delta = hitPoint - PatientScanBoundsCenter.position;
                _targetLocalOffset = new Vector3(
                    Mathf.Clamp(delta.x, -ScanRangeXZ.x, ScanRangeXZ.x),
                    0f,
                    Mathf.Clamp(delta.z, -ScanRangeXZ.y, ScanRangeXZ.y));
            }
        }

        private void EvaluatePathologyDetection(float dt)
        {
            if (Physiology == null) return;

            // Check Pneumothorax (Collapsed Right Lung)
            if (CollapsedLungMarker != null && Physiology.PneumothoraxSeverity > 0.1f)
            {
                float dist = Vector2.Distance(
                    new Vector2(ScannerTabletRoot.position.x, ScannerTabletRoot.position.z),
                    new Vector2(CollapsedLungMarker.position.x, CollapsedLungMarker.position.z));

                if (dist < 0.28f)
                {
                    _lungHoverTime += dt;
                    if (_lungHoverTime > 0.65f && !HasDiagnosedPneumothorax)
                    {
                        HasDiagnosedPneumothorax = true;
                        string msg = "X-RAY CONFIRMED: Right Tension Pneumothorax (Collapsed Lung)! Use Chest Needle.";
                        if (ScannerFindingText != null) ScannerFindingText.text = msg;
                        if (AudioHaptics != null) AudioHaptics.TriggerHapticPulse(45, 160);
                        OnPathologyDiagnosed?.Invoke(msg);
                    }
                }
            }

            // Check Internal Abdominal Bleed (Splenic Rupture)
            if (SplenicBleedMarker != null && Physiology.InternalBleedRateMlPerSec > 0.1f)
            {
                float dist = Vector2.Distance(
                    new Vector2(ScannerTabletRoot.position.x, ScannerTabletRoot.position.z),
                    new Vector2(SplenicBleedMarker.position.x, SplenicBleedMarker.position.z));

                if (dist < 0.30f)
                {
                    _spleenHoverTime += dt;
                    if (_spleenHoverTime > 0.65f && !HasDiagnosedInternalBleed)
                    {
                        HasDiagnosedInternalBleed = true;
                        string msg = "ULTRASOUND CONFIRMED: Splenic Rupture (Internal Abdominal Hemorrhage)! Apply Surgical Clamp + Blood.";
                        if (ScannerFindingText != null) ScannerFindingText.text = msg;
                        if (AudioHaptics != null) AudioHaptics.TriggerHapticPulse(50, 180);
                        OnPathologyDiagnosed?.Invoke(msg);
                    }
                }
            }
        }

        private void UpdateInternalOrganShaders()
        {
            if (Physiology == null) return;

            if (CollapsedLungRenderer != null)
            {
                CollapsedLungRenderer.GetPropertyBlock(_propBlock);
                _propBlock.SetFloat(IsPathologyId, Physiology.PneumothoraxSeverity > 0.1f ? 1f : 0f);
                CollapsedLungRenderer.SetPropertyBlock(_propBlock);
            }

            if (SplenicBleedRenderer != null)
            {
                SplenicBleedRenderer.GetPropertyBlock(_propBlock);
                _propBlock.SetFloat(IsPathologyId, Physiology.InternalBleedRateMlPerSec > 0.1f ? 1f : 0f);
                SplenicBleedRenderer.SetPropertyBlock(_propBlock);
            }
        }
    }
}
