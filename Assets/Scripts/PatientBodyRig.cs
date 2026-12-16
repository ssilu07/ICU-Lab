using UnityEngine;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Live 3D Human Patient Anatomy & Physiology Rig Controller for Unity 6 (URP).
    /// Drives real-time:
    /// - Dynamic Pupils (3mm normal, 1.2mm opioid pinpoint, 6.5mm fixed dilated in arrest/hypoxia) & Eyelids
    /// - Skin Cyanosis, Hypovolemic Pallor, Lips/Fingertip Cyanosis & Shock Sweat (Diaphoresis)
    /// - Spontaneous/Assisted Breathing, Asymmetric Tension Pneumothorax chest rise & CPR Sternum compression (~5cm)
    /// - Defibrillator Shock full-body jolt (+7cm thoracic arch, head tilt, limb twitch, 0.14-0.38s tremor bounce)
    /// - Faint Carotid Pulse ripple in neck (when SystolicBP > 70, absent in Cardiac Arrest)
    /// - Live Internal 3D Organs (Beating Heart synced to CardiacRhythm, Expanding/Collapsing Lungs, Pulsing Spleen)
    /// - Clean Named Attachment Sockets for all 9 medical tools.
    /// </summary>
    public class PatientBodyRig : MonoBehaviour
    {
        [Header("Simulation Link")]
        public PhysiologyEngine Physiology;

        [Header("Articulated Body Transforms")]
        public Transform BodyBounceRoot;
        public Transform ThoraxRoot;
        public MeshFilter ContinuousTrunkMeshFilter;
        public Transform LeftChestGroup;
        public Transform RightChestGroup;
        public Transform SternumGroup;
        public Transform BellyDomeGroup;
        public Transform LeftShoulderGroup;
        public Transform RightShoulderGroup;
        public Transform HeadGroup;
        public Transform LeftArmGroup;
        public Transform RightArmGroup;
        public Transform LeftLegGroup;
        public Transform RightLegGroup;
        public Transform[] CarotidPulseTransforms;

        [Header("Eyes, Eyelids & Dynamic Pupils")]
        public Transform LeftPupil;
        public Transform RightPupil;
        public Transform LeftUpperEyelid;
        public Transform RightUpperEyelid;

        [Header("Skin, Sweat & Lip/Fingertip Renderers")]
        public Renderer[] BodySkinRenderers;
        public Renderer[] SweatZoneRenderers;
        public Renderer[] LipAndFingertipRenderers;
        public Renderer PulseOximeterLedRenderer;

        [Header("Internal 3D Anatomy (X-Ray Stencil Ref = 7)")]
        public Transform OrganHeart;
        public Transform OrganLungLeft;
        public Transform OrganLungRight;
        public GameObject PleuralAirPocketVisual;
        public Renderer OrganLungRightRenderer;
        public Transform OrganSpleen;
        public GameObject SpleenBleedHaloVisual;
        public Renderer OrganSpleenRenderer;

        [Header("Named Clinical Attachment Sockets")]
        public Transform Socket_Airway_Mouth;
        public Transform Socket_Sternum_CPR;
        public Transform Socket_2ndICS_Needle;
        public Transform Socket_Defib_RightSternum;
        public Transform Socket_Defib_LeftApex;
        public Transform Socket_LeftArm_IV;
        public Transform Socket_Finger_SpO2;
        public Transform Socket_Abdomen_Spleen;
        public Transform Socket_RightThigh_Bleed;

        // Cached rest poses
        private Vector3 _thoraxRestPos;
        private Vector3 _sternumRestPos;
        private Vector3 _leftChestRestPos;
        private Vector3 _rightChestRestPos;
        private Vector3 _bellyRestPos;
        private Vector3 _leftShoulderRestPos;
        private Vector3 _rightShoulderRestPos;
        private Vector3 _heartRestPos;
        private Vector3 _lungRightRestPos;
        private bool _restCaptured;

        private float _breathPhase;
        private float _heartPhase;
        private float _joltTimer = -1f;
        private float _cprVisualDepth;
        private float _manualVentVisual;

        // Smooth continuous trunk vertex deformation cache (zero per-frame GC allocations)
        private Mesh _trunkRuntimeMesh;
        private Vector3[] _trunkBaseVerts;
        private Vector3[] _trunkWorkVerts;
        private float[] _trunkWeights; // 6 weights per vertex: [leftChest, rightChest, sternumCPR, belly, shoulder, carotid]

        private MaterialPropertyBlock _propBlock;
        private static readonly int CyanosisFactorId = Shader.PropertyToID("_CyanosisFactor");
        private static readonly int PallorFactorId = Shader.PropertyToID("_PallorFactor");
        private static readonly int SweatFactorId = Shader.PropertyToID("_SweatFactor");
        private static readonly int IsPathologyId = Shader.PropertyToID("_IsPathology");
        private static readonly int EmissionColorId = Shader.PropertyToID("_EmissionColor");

        private void Awake()
        {
            _propBlock = new MaterialPropertyBlock();
            CaptureRestPoses();
            InitContinuousTrunkDeformation();
        }

        private void InitContinuousTrunkDeformation()
        {
            if (ContinuousTrunkMeshFilter == null || ContinuousTrunkMeshFilter.sharedMesh == null) return;
            _trunkRuntimeMesh = Instantiate(ContinuousTrunkMeshFilter.sharedMesh);
            _trunkRuntimeMesh.MarkDynamic();
            ContinuousTrunkMeshFilter.sharedMesh = _trunkRuntimeMesh;

            _trunkBaseVerts = _trunkRuntimeMesh.vertices;
            _trunkWorkVerts = new Vector3[_trunkBaseVerts.Length];
            _trunkWeights = new float[_trunkBaseVerts.Length * 6];

            for (int i = 0; i < _trunkBaseVerts.Length; i++)
            {
                Vector3 v = _trunkBaseVerts[i];
                // Convert back to bodyBounce world-local coords (thoraxRoot rest is -0.26, 0.115, 0)
                float wx = v.x - 0.26f;
                float wy = v.y + 0.115f;
                float wz = v.z;

                float antW = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01((wy - 0.110f) / 0.085f));
                int wi = i * 6;
                _trunkWeights[wi + 0] = antW * Gauss2D(wx, wz, -0.29f, -0.085f, 0.115f, 0.095f); // leftChest
                _trunkWeights[wi + 1] = antW * Gauss2D(wx, wz, -0.29f,  0.085f, 0.115f, 0.095f); // rightChest
                _trunkWeights[wi + 2] = antW * Gauss2D(wx, wz, -0.28f,  0.000f, 0.095f, 0.078f); // sternumCPR
                _trunkWeights[wi + 3] = antW * Gauss2D(wx, wz,  0.03f,  0.000f, 0.115f, 0.105f); // belly
                _trunkWeights[wi + 4] = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01((wx + 0.46f) / 0.07f))
                                      * (1f - Mathf.SmoothStep(0f, 1f, Mathf.Clamp01((wx + 0.35f) / 0.10f)))
                                      * Mathf.SmoothStep(0f, 1f, Mathf.Clamp01((Mathf.Abs(wz) - 0.11f) / 0.07f)); // shoulder
                _trunkWeights[wi + 5] = antW * (Gauss2D(wx, wz, -0.515f, -0.028f, 0.022f, 0.012f) +
                                                Gauss2D(wx, wz, -0.515f,  0.028f, 0.022f, 0.012f)); // carotid
            }
        }

        private static float Gauss2D(float x, float z, float cx, float cz, float rx, float rz)
        {
            float dx = (x - cx) / rx;
            float dz = (z - cz) / rz;
            return Mathf.Exp(-0.5f * (dx * dx + dz * dz));
        }

        private void CaptureRestPoses()
        {
            if (_restCaptured) return;
            if (ThoraxRoot != null) _thoraxRestPos = ThoraxRoot.localPosition;
            if (SternumGroup != null) _sternumRestPos = SternumGroup.localPosition;
            if (LeftChestGroup != null) _leftChestRestPos = LeftChestGroup.localPosition;
            if (RightChestGroup != null) _rightChestRestPos = RightChestGroup.localPosition;
            if (BellyDomeGroup != null) _bellyRestPos = BellyDomeGroup.localPosition;
            if (LeftShoulderGroup != null) _leftShoulderRestPos = LeftShoulderGroup.localPosition;
            if (RightShoulderGroup != null) _rightShoulderRestPos = RightShoulderGroup.localPosition;
            if (OrganHeart != null) _heartRestPos = OrganHeart.localPosition;
            if (OrganLungRight != null) _lungRightRestPos = OrganLungRight.localPosition;
            _restCaptured = true;
        }

        public void TriggerDefibrillatorJolt()
        {
            _joltTimer = 0f;
        }

        public void TriggerCPRCompressionImpulse()
        {
            _cprVisualDepth = 1f;
        }

        public void TriggerManualBreathImpulse()
        {
            _manualVentVisual = 1f;
        }

        private void Update()
        {
            if (Physiology == null) return;
            if (!_restCaptured) CaptureRestPoses();

            float dt = Time.deltaTime;
            float t = Time.time;

            UpdateSkinAndSweatShaders(t);
            UpdatePupilsAndEyelids(dt);
            UpdateBreathingAndCPR(dt);
            UpdateCarotidPulse(t);
            UpdateDefibJolt(dt);
            UpdateInternalOrgans(dt, t);
        }

        private void UpdateSkinAndSweatShaders(float t)
        {
            float cyanosis = Mathf.Clamp01((85f - Physiology.SpO2) / 26f);
            float lipCyanosis = Mathf.Clamp01((85f - Physiology.SpO2) / 20f);
            float pallor = Mathf.Clamp01((4200f - Physiology.BloodVolume) / 1600f);
            float sweat = (Physiology.SystolicBP < 90f || Physiology.HeartRate > 125f)
                ? Mathf.Clamp01(Mathf.Max((90f - Physiology.SystolicBP) / 35f, (Physiology.HeartRate - 125f) / 45f))
                : 0f;

            ApplySkinBlock(BodySkinRenderers, cyanosis, pallor, sweat * 0.15f);
            ApplySkinBlock(SweatZoneRenderers, cyanosis, pallor, sweat);
            ApplySkinBlock(LipAndFingertipRenderers, lipCyanosis, pallor * 0.55f, sweat * 0.10f);

            if (PulseOximeterLedRenderer != null)
            {
                float ledPulse = Physiology.IsInCardiacArrest
                    ? 0.4f
                    : (1.4f + 0.8f * Mathf.Sin(t * (Physiology.HeartRate / 10f)));
                PulseOximeterLedRenderer.GetPropertyBlock(_propBlock);
                _propBlock.SetColor(EmissionColorId, new Color(1.6f, 0.08f, 0.12f) * ledPulse);
                PulseOximeterLedRenderer.SetPropertyBlock(_propBlock);
            }
        }

        private void ApplySkinBlock(Renderer[] renderers, float cyanosis, float pallor, float sweat)
        {
            if (renderers == null) return;
            for (int i = 0; i < renderers.Length; i++)
            {
                Renderer r = renderers[i];
                if (r == null) continue;
                r.GetPropertyBlock(_propBlock);
                _propBlock.SetFloat(CyanosisFactorId, cyanosis);
                _propBlock.SetFloat(PallorFactorId, pallor);
                _propBlock.SetFloat(SweatFactorId, sweat);
                r.SetPropertyBlock(_propBlock);
            }
        }

        private void UpdatePupilsAndEyelids(float dt)
        {
            float targetPupilScale = 1.0f; // Normal 3mm
            float targetLidDeg = 14f;      // Resting closed / barely parted inside recessed orbit

            if (Physiology.IsInCardiacArrest || Physiology.BrainOxygenHealth < 30f)
            {
                targetPupilScale = 2.05f; // Fixed dilated 6.5mm
                targetLidDeg = 38f;       // Slightly parted fixed stare
            }
            else if (Physiology.OpioidToxicity > 0.25f)
            {
                float opioidNorm = Mathf.Clamp01((Physiology.OpioidToxicity - 0.25f) / 0.55f);
                targetPupilScale = Mathf.Lerp(1.0f, 0.40f, opioidNorm); // Pinpoint 1.2mm
                targetLidDeg = 9f;
            }

            LerpPupil(LeftPupil, targetPupilScale, dt);
            LerpPupil(RightPupil, targetPupilScale, dt);
            LerpEyelid(LeftUpperEyelid, targetLidDeg, dt);
            LerpEyelid(RightUpperEyelid, targetLidDeg, dt);
        }

        private static void LerpPupil(Transform pupil, float targetScale, float dt)
        {
            if (pupil == null) return;
            float s = Mathf.Lerp(pupil.localScale.x, targetScale, 4.5f * dt);
            pupil.localScale = new Vector3(s, pupil.localScale.y, s);
        }

        private static void LerpEyelid(Transform lid, float targetDeg, float dt)
        {
            if (lid == null) return;
            Quaternion targetRot = Quaternion.Euler(0f, 0f, targetDeg);
            lid.localRotation = Quaternion.Slerp(lid.localRotation, targetRot, 4f * dt);
        }

        private void UpdateBreathingAndCPR(float dt)
        {
            _cprVisualDepth = Mathf.MoveTowards(_cprVisualDepth, 0f, 6.5f * dt);
            _manualVentVisual = Mathf.MoveTowards(_manualVentVisual, 0f, 2.6f * dt);

            float bps = Mathf.Max(0f, Physiology.RespiratoryRate) / 60f;
            _breathPhase += bps * Mathf.PI * 2f * dt;

            float spont = (!Physiology.IsInCardiacArrest && Physiology.RespiratoryRate > 0.5f)
                ? (Mathf.Sin(_breathPhase) * 0.5f + 0.5f)
                : 0f;

            float leftBreath = Mathf.Clamp01(Mathf.Max(spont, _manualVentVisual));
            float rightBreath = Mathf.Clamp01(Mathf.Max(
                spont * (1f - Physiology.PneumothoraxSeverity * 0.78f),
                _manualVentVisual * (1f - Physiology.PneumothoraxSeverity * 0.55f)));

            float leftRise = leftBreath * 0.020f;
            float rightRise = rightBreath * 0.020f;
            float avg = (leftBreath + rightBreath) * 0.5f;

            // Smooth real-time vertex deformation on the seamless continuous trunk mesh
            if (_trunkRuntimeMesh != null && _trunkBaseVerts != null)
            {
                bool hasCarotid = !Physiology.IsInCardiacArrest && Physiology.SystolicBP > 70f;
                float carotidAmp = hasCarotid
                    ? Mathf.Pow(Mathf.Max(0f, Mathf.Sin(Time.time * (Physiology.HeartRate / 60f) * Mathf.PI * 2f)), 6f) * 0.0022f
                    : 0f;
                float cprDrop = _cprVisualDepth * 0.050f;
                float bellyRise = avg * 0.014f;
                float shoulderDropVal = _cprVisualDepth * 0.011f;

                int n = _trunkBaseVerts.Length;
                for (int i = 0; i < n; i++)
                {
                    Vector3 b = _trunkBaseVerts[i];
                    int wi = i * 6;
                    float wL = _trunkWeights[wi + 0];
                    float wR = _trunkWeights[wi + 1];
                    float wCPR = _trunkWeights[wi + 2];
                    float wBelly = _trunkWeights[wi + 3];
                    float wSh = _trunkWeights[wi + 4];
                    float wCar = _trunkWeights[wi + 5];

                    float dy = wL * leftRise + wR * rightRise + wBelly * bellyRise + wCar * carotidAmp - wCPR * cprDrop - wSh * shoulderDropVal;
                    float dz = (b.z >= 0f ? 1f : -1f) * (wL * leftRise + wR * rightRise) * 0.35f;
                    _trunkWorkVerts[i] = new Vector3(b.x, b.y + dy, b.z + dz);
                }
                _trunkRuntimeMesh.vertices = _trunkWorkVerts;
            }

            if (SternumGroup != null)
            {
                SternumGroup.localPosition = _sternumRestPos + Vector3.up * (((leftRise + rightRise) * 0.5f) - _cprVisualDepth * 0.050f);
            }

            if (LeftChestGroup != null)
            {
                LeftChestGroup.localPosition = _leftChestRestPos + Vector3.up * (leftRise - _cprVisualDepth * 0.024f);
            }

            if (RightChestGroup != null)
            {
                RightChestGroup.localPosition = _rightChestRestPos + Vector3.up * (rightRise - _cprVisualDepth * 0.024f);
            }

            if (BellyDomeGroup != null)
            {
                BellyDomeGroup.localPosition = _bellyRestPos + Vector3.up * (avg * 0.014f);
            }

            float shoulderDrop = _cprVisualDepth * 0.011f;
            if (LeftShoulderGroup != null) LeftShoulderGroup.localPosition = _leftShoulderRestPos + Vector3.down * shoulderDrop;
            if (RightShoulderGroup != null) RightShoulderGroup.localPosition = _rightShoulderRestPos + Vector3.down * shoulderDrop;
        }

        private void UpdateCarotidPulse(float t)
        {
            if (CarotidPulseTransforms == null || CarotidPulseTransforms.Length == 0) return;
            bool hasPulse = !Physiology.IsInCardiacArrest && Physiology.SystolicBP > 70f;
            float amp = hasPulse
                ? Mathf.Pow(Mathf.Max(0f, Mathf.Sin(t * (Physiology.HeartRate / 60f) * Mathf.PI * 2f)), 6f) * 0.24f
                : 0f;

            for (int i = 0; i < CarotidPulseTransforms.Length; i++)
            {
                if (CarotidPulseTransforms[i] != null)
                {
                    CarotidPulseTransforms[i].localScale = new Vector3(1f, 1f + amp, 1f + amp);
                }
            }
        }

        private void UpdateDefibJolt(float dt)
        {
            if (_joltTimer < 0f) return;
            _joltTimer += dt;
            float t = _joltTimer;

            if (t <= 0.14f)
            {
                float p = Mathf.Sin((t / 0.14f) * (Mathf.PI * 0.5f));
                if (ThoraxRoot != null) ThoraxRoot.localPosition = _thoraxRestPos + Vector3.up * (p * 0.070f);
                if (BodyBounceRoot != null) BodyBounceRoot.localPosition = Vector3.up * (p * 0.022f);
                if (HeadGroup != null) HeadGroup.localRotation = Quaternion.Euler(0f, 0f, p * 12.5f);
                if (LeftArmGroup != null) LeftArmGroup.localRotation = Quaternion.Euler(0f, 0f, p * 9f);
                if (RightArmGroup != null) RightArmGroup.localRotation = Quaternion.Euler(0f, 0f, p * 9f);
                if (LeftLegGroup != null) LeftLegGroup.localRotation = Quaternion.Euler(0f, 0f, -p * 6f);
                if (RightLegGroup != null) RightLegGroup.localRotation = Quaternion.Euler(0f, 0f, -p * 6f);
            }
            else if (t <= 0.38f)
            {
                float u = (t - 0.14f) / 0.24f;
                float fall = Mathf.Cos(u * Mathf.PI * 0.5f);
                float bounce = Mathf.Sin(u * Mathf.PI * 2.5f) * Mathf.Exp(-u * 3.8f) * 0.014f;
                float tremor = Mathf.Sin(t * 145f) * (1f - u) * 0.008f;

                if (ThoraxRoot != null) ThoraxRoot.localPosition = _thoraxRestPos + Vector3.up * (fall * 0.070f + bounce + tremor);
                if (BodyBounceRoot != null) BodyBounceRoot.localPosition = Vector3.up * Mathf.Max(-0.008f, fall * 0.022f + bounce);
                if (HeadGroup != null) HeadGroup.localRotation = Quaternion.Euler(0f, 0f, fall * 12.5f + tremor * 110f);
                if (LeftArmGroup != null) LeftArmGroup.localRotation = Quaternion.Euler(0f, 0f, fall * 9f + tremor * 80f);
                if (RightArmGroup != null) RightArmGroup.localRotation = Quaternion.Euler(0f, 0f, fall * 9f - tremor * 80f);
                if (LeftLegGroup != null) LeftLegGroup.localRotation = Quaternion.Euler(0f, 0f, -fall * 6f + tremor * 55f);
                if (RightLegGroup != null) RightLegGroup.localRotation = Quaternion.Euler(0f, 0f, -fall * 6f - tremor * 55f);
            }
            else
            {
                _joltTimer = -1f;
                if (ThoraxRoot != null) ThoraxRoot.localPosition = _thoraxRestPos;
                if (BodyBounceRoot != null) BodyBounceRoot.localPosition = Vector3.zero;
                if (HeadGroup != null) HeadGroup.localRotation = Quaternion.identity;
                if (LeftArmGroup != null) LeftArmGroup.localRotation = Quaternion.identity;
                if (RightArmGroup != null) RightArmGroup.localRotation = Quaternion.identity;
                if (LeftLegGroup != null) LeftLegGroup.localRotation = Quaternion.identity;
                if (RightLegGroup != null) RightLegGroup.localRotation = Quaternion.identity;
            }
        }

        private void UpdateInternalOrgans(float dt, float t)
        {
            // 1. Live Beating 3D Heart
            if (OrganHeart != null)
            {
                switch (Physiology.CurrentRhythm)
                {
                    case CardiacRhythm.Asystole:
                        OrganHeart.localScale = Vector3.one;
                        OrganHeart.localPosition = _heartRestPos;
                        break;

                    case CardiacRhythm.VFib:
                        float tx = Mathf.Sin(t * 62f) * 0.045f;
                        float ty = Mathf.Cos(t * 77f + 1.1f) * 0.045f;
                        float tz = Mathf.Sin(t * 89f + 2.3f) * 0.045f;
                        OrganHeart.localScale = new Vector3(1f + tx, 1f + ty, 1f + tz);
                        OrganHeart.localPosition = _heartRestPos + new Vector3(tx, ty, tz) * 0.04f;
                        break;

                    case CardiacRhythm.VTach:
                        float vtBps = Mathf.Max(170f, Physiology.HeartRate) / 60f;
                        _heartPhase = (_heartPhase + vtBps * dt) % 1f;
                        float s = 1f - Mathf.Sin(_heartPhase * Mathf.PI * 2f) * 0.055f;
                        OrganHeart.localScale = new Vector3(s, s, s);
                        OrganHeart.localPosition = _heartRestPos;
                        break;

                    default:
                        float bps = Mathf.Max(25f, Physiology.HeartRate) / 60f;
                        _heartPhase = (_heartPhase + bps * dt) % 1f;
                        float s1 = Mathf.Exp(-Mathf.Pow((_heartPhase - 0.14f) / 0.055f, 2f)) * 0.14f;
                        float s2 = Mathf.Exp(-Mathf.Pow((_heartPhase - 0.30f) / 0.065f, 2f)) * 0.07f;
                        float c = s1 + s2;
                        OrganHeart.localScale = new Vector3(1f - c, 1f + c * 0.45f, 1f - c * 0.85f);
                        OrganHeart.localPosition = _heartRestPos;
                        break;
                }
            }

            // 2. Left & Right Lungs + Right Pneumothorax Collapse
            float spont = (!Physiology.IsInCardiacArrest && Physiology.RespiratoryRate > 0.5f)
                ? (Mathf.Sin(_breathPhase) * 0.5f + 0.5f)
                : 0f;
            float leftBreath = Mathf.Clamp01(Mathf.Max(spont, _manualVentVisual));
            float rightBreath = Mathf.Clamp01(Mathf.Max(spont * (1f - Physiology.PneumothoraxSeverity * 0.78f), _manualVentVisual * (1f - Physiology.PneumothoraxSeverity * 0.55f)));

            if (OrganLungLeft != null)
            {
                float ls = 1f + leftBreath * 0.14f;
                OrganLungLeft.localScale = new Vector3(ls, ls, ls);
            }

            float collapse = Physiology.PneumothoraxSeverity;
            if (OrganLungRight != null)
            {
                float rs = (1f - collapse * 0.46f) * (1f + rightBreath * 0.12f);
                OrganLungRight.localScale = new Vector3(rs, rs, rs);
                OrganLungRight.localPosition = _lungRightRestPos + Vector3.back * (collapse * 0.026f);
            }

            bool hasPneumo = collapse > 0.08f;
            if (PleuralAirPocketVisual != null) PleuralAirPocketVisual.SetActive(hasPneumo);
            if (OrganLungRightRenderer != null)
            {
                OrganLungRightRenderer.GetPropertyBlock(_propBlock);
                _propBlock.SetFloat(IsPathologyId, hasPneumo ? 1f : 0f);
                OrganLungRightRenderer.SetPropertyBlock(_propBlock);
            }

            // 3. Spleen & Internal Bleed Halo
            bool hasIntBleed = Physiology.InternalBleedRateMlPerSec > 0.08f && !Physiology.IsInternalBleedClamped;
            if (SpleenBleedHaloVisual != null)
            {
                SpleenBleedHaloVisual.SetActive(hasIntBleed);
                if (hasIntBleed)
                {
                    float hs = 1f + (0.5f + 0.5f * Mathf.Sin(t * 7f)) * 0.25f;
                    SpleenBleedHaloVisual.transform.localScale = new Vector3(1.3f * hs, 0.62f * hs, 1.15f * hs);
                }
            }
            if (OrganSpleenRenderer != null)
            {
                OrganSpleenRenderer.GetPropertyBlock(_propBlock);
                _propBlock.SetFloat(IsPathologyId, hasIntBleed ? 1f : 0f);
                OrganSpleenRenderer.SetPropertyBlock(_propBlock);
            }
        }
    }
}
