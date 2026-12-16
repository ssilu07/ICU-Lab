using System;
using System.Collections;
using UnityEngine;

namespace TraumaCraft.Simulation
{
    public enum ERCameraPreset
    {
        Overview = 0,
        HeadAirway = 1,
        ChestThorax = 2,
        MonitorZoom = 3
    }

    [Serializable]
    public struct CameraPresetPose
    {
        public ERCameraPreset Preset;
        public Vector3 Position;
        public Vector3 LookAtTarget;
        public float FieldOfView;
    }

    /// <summary>
    /// Smooth 3D ER Camera Controller with 4 Clinical Preset Angles (Overview, Head/Airway,
    /// Chest/Thorax, MonitorZoom), 1-finger drag orbital look-around, and pinch-to-zoom.
    /// </summary>
    public class ERCameraController : MonoBehaviour
    {
        [Header("Camera Reference")]
        public Camera TargetCamera;
        public DiagnosticScanner DiagnosticScanner;

        [Header("4 Preset Camera Angles")]
        public CameraPresetPose[] Presets = new[]
        {
            new CameraPresetPose
            {
                Preset = ERCameraPreset.Overview,
                Position = new Vector3(0.0f, 2.35f, -2.55f),
                LookAtTarget = new Vector3(0.0f, 0.95f, 0.15f),
                FieldOfView = 52f
            },
            new CameraPresetPose
            {
                Preset = ERCameraPreset.HeadAirway,
                Position = new Vector3(-0.78f, 1.62f, -0.75f),
                LookAtTarget = new Vector3(-0.62f, 1.02f, 0.0f),
                FieldOfView = 42f
            },
            new CameraPresetPose
            {
                Preset = ERCameraPreset.ChestThorax,
                Position = new Vector3(0.05f, 1.88f, -1.08f),
                LookAtTarget = new Vector3(0.05f, 0.98f, 0.02f),
                FieldOfView = 44f
            },
            new CameraPresetPose
            {
                Preset = ERCameraPreset.MonitorZoom,
                Position = new Vector3(1.15f, 1.85f, -0.55f),
                LookAtTarget = new Vector3(1.35f, 1.72f, 1.45f),
                FieldOfView = 36f
            }
        };

        [Header("Smoothing & Mobile Gesture Limits")]
        public float TransitionSpeed = 6.5f;
        public float OrbitSensitivity = 0.14f;
        public float MaxYawOffset = 22f;
        public float MaxPitchOffset = 14f;
        public float PinchZoomSpeed = 0.045f;
        public float MinFOV = 24f;
        public float MaxFOV = 65f;

        public ERCameraPreset CurrentPreset { get; private set; } = ERCameraPreset.Overview;

        private Vector3 _basePosition;
        private Vector3 _baseLookAt;
        private float _targetFOV = 52f;
        private float _yawOffset;
        private float _pitchOffset;
        private Vector2 _lastMousePos;
        private bool _isMouseDragging;

        // Trauma-based decaying screen shake & overlapping-safe hit-stop (game-feel SKILL.md)
        [Header("Game Feel & Accessibility")]
        [Range(0f, 1f)] public float ShakeStrength = 1.0f;
        public float TraumaDecayPerSec = 1.55f;
        public Vector3 MaxShakeOffset = new Vector3(0.055f, 0.042f, 0.025f);

        private float _trauma;
        private float _traumaTime;
        private int _hitStopId;

        private void Awake()
        {
            if (TargetCamera == null) TargetCamera = Camera.main;
            ApplyPresetImmediate(ERCameraPreset.Overview);
        }

        public void SetCameraPreset(ERCameraPreset preset)
        {
            CurrentPreset = preset;
            CameraPresetPose pose = GetPose(preset);
            _basePosition = pose.Position;
            _baseLookAt = pose.LookAtTarget;
            _targetFOV = pose.FieldOfView;
            _yawOffset = 0f;
            _pitchOffset = 0f;
        }

        public void SetCameraPresetByIndex(int index)
        {
            SetCameraPreset((ERCameraPreset)Mathf.Clamp(index, 0, 3));
        }

        public void ApplyPresetImmediate(ERCameraPreset preset)
        {
            SetCameraPreset(preset);
            if (TargetCamera == null) return;
            TargetCamera.transform.position = _basePosition;
            TargetCamera.transform.LookAt(_baseLookAt);
            TargetCamera.fieldOfView = _targetFOV;
        }

        /// <summary>
        /// Adds decaying trauma (0..1) for smooth squared-trauma screen shake (game-feel SKILL.md).
        /// </summary>
        public void AddCameraTrauma(float amount)
        {
            _trauma = Mathf.Clamp01(_trauma + amount);
        }

        /// <summary>
        /// Backwards-compatible impulse shake hook mapped onto trauma-based shake.
        /// </summary>
        public void TriggerCameraShake(float amplitude = 0.025f, float duration = 0.25f)
        {
            float mappedTrauma = Mathf.Clamp01(amplitude / 0.05f);
            AddCameraTrauma(Mathf.Max(0.25f, mappedTrauma));
        }

        /// <summary>
        /// Overlapping-safe real-time hit-stop (game-feel SKILL.md Pattern 2).
        /// Only the newest call restores Time.timeScale.
        /// </summary>
        public void TriggerHitStop(float duration = 0.06f, float slowScale = 0.08f)
        {
            if (ShakeStrength <= 0.01f) return;
            StartCoroutine(HitStopRoutine(duration, slowScale));
        }

        private IEnumerator HitStopRoutine(float duration, float slowScale)
        {
            int myId = ++_hitStopId;
            Time.timeScale = slowScale;
            yield return new WaitForSecondsRealtime(duration);
            if (myId == _hitStopId) Time.timeScale = 1f;
        }

        private void LateUpdate()
        {
            if (TargetCamera == null) return;

            bool scannerDragging = DiagnosticScanner != null && DiagnosticScanner.IsScannerActive;
            if (!scannerDragging)
            {
                HandleTouchAndMouseInput();
            }

            // Compute slight orbital offset around the clinical target
            Vector3 offsetFromTarget = _basePosition - _baseLookAt;
            Quaternion orbitRot = Quaternion.Euler(_pitchOffset, _yawOffset, 0f);
            Vector3 desiredPos = _baseLookAt + orbitRot * offsetFromTarget;
            Quaternion desiredRot = Quaternion.LookRotation((_baseLookAt - desiredPos).normalized, Vector3.up);

            float t = 1f - Mathf.Exp(-TransitionSpeed * Time.deltaTime);
            Vector3 nextPos = Vector3.Lerp(TargetCamera.transform.position, desiredPos, t);

            // Apply trauma^2 camera shake using real-time decay (continues decaying smoothly during hit-stop)
            if (_trauma > 0f)
            {
                float realDt = Time.unscaledDeltaTime;
                _trauma = Mathf.Max(0f, _trauma - TraumaDecayPerSec * realDt);
                float shake = _trauma * _trauma * ShakeStrength;
                _traumaTime += realDt * 34f;
                Vector3 shakeOffset = new Vector3(
                    MaxShakeOffset.x * shake * Mathf.Sin(_traumaTime * 1.7f),
                    MaxShakeOffset.y * shake * Mathf.Sin(_traumaTime * 2.3f),
                    MaxShakeOffset.z * shake * Mathf.Sin(_traumaTime * 1.1f)
                );
                nextPos += shakeOffset;
            }

            TargetCamera.transform.position = nextPos;
            TargetCamera.transform.rotation = Quaternion.Slerp(TargetCamera.transform.rotation, desiredRot, t);
            TargetCamera.fieldOfView = Mathf.Lerp(TargetCamera.fieldOfView, _targetFOV, t);
        }

        private void HandleTouchAndMouseInput()
        {
            // Mobile 2-finger pinch to zoom
            if (Input.touchCount == 2)
            {
                Touch t0 = Input.GetTouch(0);
                Touch t1 = Input.GetTouch(1);
                float prevDist = ((t0.position - t0.deltaPosition) - (t1.position - t1.deltaPosition)).magnitude;
                float currDist = (t0.position - t1.position).magnitude;
                float delta = currDist - prevDist;
                _targetFOV = Mathf.Clamp(_targetFOV - delta * PinchZoomSpeed, MinFOV, MaxFOV);
                return;
            }

            // Mobile 1-finger drag orbital look-around
            if (Input.touchCount == 1 && Input.GetTouch(0).phase == TouchPhase.Moved)
            {
                Vector2 delta = Input.GetTouch(0).deltaPosition;
                _yawOffset = Mathf.Clamp(_yawOffset + delta.x * OrbitSensitivity, -MaxYawOffset, MaxYawOffset);
                _pitchOffset = Mathf.Clamp(_pitchOffset - delta.y * OrbitSensitivity, -MaxPitchOffset, MaxPitchOffset);
                return;
            }

            // Desktop/Editor right-mouse drag orbital look-around + scroll wheel zoom
            if (Input.GetMouseButtonDown(1))
            {
                _isMouseDragging = true;
                _lastMousePos = Input.mousePosition;
            }
            else if (Input.GetMouseButtonUp(1))
            {
                _isMouseDragging = false;
            }

            if (_isMouseDragging)
            {
                Vector2 delta = (Vector2)Input.mousePosition - _lastMousePos;
                _lastMousePos = Input.mousePosition;
                _yawOffset = Mathf.Clamp(_yawOffset + delta.x * OrbitSensitivity * 1.4f, -MaxYawOffset, MaxYawOffset);
                _pitchOffset = Mathf.Clamp(_pitchOffset - delta.y * OrbitSensitivity * 1.4f, -MaxPitchOffset, MaxPitchOffset);
            }

            float scroll = Input.mouseScrollDelta.y;
            if (Mathf.Abs(scroll) > 0.01f)
            {
                _targetFOV = Mathf.Clamp(_targetFOV - scroll * 3.5f, MinFOV, MaxFOV);
            }
        }

        private CameraPresetPose GetPose(ERCameraPreset preset)
        {
            if (Presets != null)
            {
                for (int i = 0; i < Presets.Length; i++)
                {
                    if (Presets[i].Preset == preset) return Presets[i];
                }
            }
            return new CameraPresetPose
            {
                Preset = preset,
                Position = new Vector3(0f, 2.35f, -2.55f),
                LookAtTarget = new Vector3(0f, 0.95f, 0.15f),
                FieldOfView = 52f
            };
        }
    }
}
