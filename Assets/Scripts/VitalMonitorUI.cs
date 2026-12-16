using System;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Live 3D Wall-Mounted ICU Vital Monitor & Procedural ECG/Plethysmograph Waveform Renderer.
    /// Sweeps left-to-right with an erasing scan-bar and drives real-time P-Q-R-S-T curves,
    /// pulse-oximetry pleth waves, TextMeshPro numeric readouts, and critical flashing alarms.
    /// </summary>
    public class VitalMonitorUI : MonoBehaviour
    {
        [Header("Simulation Source")]
        public PhysiologyEngine Physiology;

        [Header("Waveform LineRenderers (Local Space)")]
        public LineRenderer ECGLineRenderer;
        public LineRenderer PlethLineRenderer;
        [Tooltip("Optional dark quad sweeping ahead of the write head to create the authentic ICU erase gap.")]
        public Transform ScanBarTransform;

        [Header("Waveform Geometry")]
        public int SampleCount = 220;
        public float TraceWidth = 1.45f;
        public float ECGAmplitude = 0.24f;
        public float ECGVerticalOffset = 0.22f;
        public float PlethAmplitude = 0.14f;
        public float PlethVerticalOffset = -0.22f;
        [Tooltip("Seconds for the trace to sweep across the full monitor width.")]
        public float SweepDurationSeconds = 4.0f;

        [Header("Numeric Readouts (TextMeshPro)")]
        public TMP_Text HRText;
        public TMP_Text NIBPText;
        public TMP_Text SpO2Text;
        public TMP_Text RRText;
        public TMP_Text TempText;
        public TMP_Text RhythmLabelText;
        public TMP_Text BrainHealthText;

        [Header("Critical Alarm Visuals")]
        public Image AlarmBorderImage;
        public Renderer MonitorBezelAlarmRenderer;
        public Color NormalBorderColor = new Color(0.08f, 0.14f, 0.18f, 0.6f);
        public Color CriticalAlarmColor = new Color(1f, 0.08f, 0.08f, 0.95f);

        // Internal ring buffers
        private Vector3[] _ecgPoints;
        private Vector3[] _plethPoints;
        private int _writeIndex;
        private float _sweepAccumulator;
        private float _cardiacCyclePhase;
        private float _textRefreshTimer;
        private float _vfibNoiseSeed;
        private MaterialPropertyBlock _bezelPropBlock;
        private static readonly int EmissionColorId = Shader.PropertyToID("_EmissionColor");
        private static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");

        private void Awake()
        {
            _bezelPropBlock = new MaterialPropertyBlock();
            _vfibNoiseSeed = UnityEngine.Random.Range(0f, 100f);
            InitializeBuffers();
        }

        private void InitializeBuffers()
        {
            SampleCount = Mathf.Clamp(SampleCount, 64, 512);
            _ecgPoints = new Vector3[SampleCount];
            _plethPoints = new Vector3[SampleCount];

            for (int i = 0; i < SampleCount; i++)
            {
                float x = IndexToLocalX(i);
                _ecgPoints[i] = new Vector3(x, ECGVerticalOffset, 0f);
                _plethPoints[i] = new Vector3(x, PlethVerticalOffset, 0f);
            }

            if (ECGLineRenderer != null)
            {
                ECGLineRenderer.useWorldSpace = false;
                ECGLineRenderer.positionCount = SampleCount;
                ECGLineRenderer.SetPositions(_ecgPoints);
            }

            if (PlethLineRenderer != null)
            {
                PlethLineRenderer.useWorldSpace = false;
                PlethLineRenderer.positionCount = SampleCount;
                PlethLineRenderer.SetPositions(_plethPoints);
            }
        }

        private void Update()
        {
            if (Physiology == null) return;

            float dt = Time.deltaTime;
            AdvanceWaveforms(dt);

            _textRefreshTimer += dt;
            if (_textRefreshTimer >= 0.12f)
            {
                _textRefreshTimer = 0f;
                UpdateNumericReadouts();
            }

            UpdateAlarmVisuals();
        }

        private void AdvanceWaveforms(float dt)
        {
            float samplesPerSec = SampleCount / Mathf.Max(0.5f, SweepDurationSeconds);
            _sweepAccumulator += dt * samplesPerSec;

            int steps = Mathf.FloorToInt(_sweepAccumulator);
            if (steps <= 0) return;

            _sweepAccumulator -= steps;
            float stepDt = 1f / samplesPerSec;

            for (int s = 0; s < steps; s++)
            {
                AdvanceCardiacPhase(stepDt);

                float ecgValue = EvaluateECGVoltage(_cardiacCyclePhase, Physiology.CurrentRhythm);
                float plethValue = EvaluatePlethVoltage(_cardiacCyclePhase);

                float x = IndexToLocalX(_writeIndex);
                _ecgPoints[_writeIndex] = new Vector3(x, ECGVerticalOffset + ecgValue * ECGAmplitude, 0f);
                _plethPoints[_writeIndex] = new Vector3(x, PlethVerticalOffset + plethValue * PlethAmplitude, 0f);

                // Clear a small erasing gap ahead of the sweep cursor for authentic ICU look
                int eraseGap = Mathf.Max(4, SampleCount / 28);
                for (int g = 1; g <= eraseGap; g++)
                {
                    int idx = (_writeIndex + g) % SampleCount;
                    float gx = IndexToLocalX(idx);
                    _ecgPoints[idx] = new Vector3(gx, ECGVerticalOffset, 0.002f);
                    _plethPoints[idx] = new Vector3(gx, PlethVerticalOffset, 0.002f);
                }

                _writeIndex = (_writeIndex + 1) % SampleCount;
            }

            if (ECGLineRenderer != null)
            {
                ECGLineRenderer.SetPositions(_ecgPoints);
            }

            if (PlethLineRenderer != null)
            {
                PlethLineRenderer.SetPositions(_plethPoints);
            }

            if (ScanBarTransform != null)
            {
                float scanX = IndexToLocalX(_writeIndex);
                Vector3 pos = ScanBarTransform.localPosition;
                ScanBarTransform.localPosition = new Vector3(scanX, pos.y, pos.z);
            }
        }

        private void AdvanceCardiacPhase(float stepDt)
        {
            float effectiveBPM = Physiology.CurrentRhythm switch
            {
                CardiacRhythm.Asystole => 0f,
                CardiacRhythm.VFib => 240f, // internal phase driver for noise
                CardiacRhythm.VTach => Mathf.Max(165f, Physiology.HeartRate),
                _ => Mathf.Max(25f, Physiology.HeartRate)
            };

            if (effectiveBPM > 0.1f)
            {
                _cardiacCyclePhase = (_cardiacCyclePhase + (effectiveBPM / 60f) * stepDt) % 1f;
            }
        }

        /// <summary>
        /// Procedurally synthesizes exact P-Q-R-S-T ECG morphology for all 6 CardiacRhythm states.
        /// </summary>
        private float EvaluateECGVoltage(float phase, CardiacRhythm rhythm)
        {
            float t = Time.time + _vfibNoiseSeed;

            switch (rhythm)
            {
                case CardiacRhythm.Asystole:
                    // Flatline with tiny electrical baseline drift, plus CPR compression artifact if active
                    float drift = (Mathf.PerlinNoise(t * 2.5f, 0.3f) - 0.5f) * 0.03f;
                    if (Physiology.IsCPRActive)
                    {
                        float cprArtifact = Mathf.Sin(Time.time * 11.5f) * 0.28f * Physiology.ActiveCPRQuality;
                        return drift + cprArtifact;
                    }
                    return drift;

                case CardiacRhythm.VFib:
                    // Chaotic, irregular, undulating ventricular fibrillation without organized QRS
                    float w1 = Mathf.Sin(t * 23.0f) * 0.34f;
                    float w2 = Mathf.Sin(t * 37.3f + 1.4f) * 0.25f;
                    float w3 = Mathf.Sin(t * 53.7f + 2.9f) * 0.16f;
                    float n = (Mathf.PerlinNoise(t * 14f, 1.7f) - 0.5f) * 0.45f;
                    return Mathf.Clamp(w1 + w2 + w3 + n, -0.85f, 0.85f);

                case CardiacRhythm.VTach:
                    // Wide-complex rapid monomorphic ventricular tachycardia (sawtooth/shark-fin spikes)
                    float vtSpike = Gaussian(phase, 0.28f, 0.085f, 1.05f)
                                  - Gaussian(phase, 0.52f, 0.11f, 0.72f)
                                  + Gaussian(phase, 0.78f, 0.09f, 0.15f);
                    return vtSpike;

                case CardiacRhythm.SinusBradycardia:
                    // Slow beat with slightly wider P-QRS-T morphology
                    return EvaluatePQRSComplex(phase, qrsWidthScale: 1.35f, rHeight: 1.0f);

                case CardiacRhythm.SinusTachycardia:
                    // Rapid narrow QRS with slightly elevated ST/T merging
                    return EvaluatePQRSComplex(phase, qrsWidthScale: 0.78f, rHeight: 1.12f);

                case CardiacRhythm.NormalSinus:
                default:
                    return EvaluatePQRSComplex(phase, qrsWidthScale: 1.0f, rHeight: 1.05f);
            }
        }

        private static float EvaluatePQRSComplex(float p, float qrsWidthScale, float rHeight)
        {
            // P wave (atrial depolarization)
            float pWave = Gaussian(p, 0.16f, 0.032f * qrsWidthScale, 0.16f);
            // Q dip (septal depolarization)
            float qWave = -Gaussian(p, 0.275f, 0.011f * qrsWidthScale, 0.18f);
            // R spike (ventricular depolarization)
            float rWave = Gaussian(p, 0.305f, 0.013f * qrsWidthScale, rHeight);
            // S dip
            float sWave = -Gaussian(p, 0.335f, 0.014f * qrsWidthScale, 0.30f);
            // T wave (ventricular repolarization)
            float tWave = Gaussian(p, 0.54f, 0.052f * qrsWidthScale, 0.28f);

            return pWave + qWave + rWave + sWave + tWave;
        }

        /// <summary>
        /// Synthesizes Cyan SpO2 Plethysmograph wave with dicrotic notch, synced to heartbeat
        /// and scaled dynamically by pulse pressure (flattens in shock/arrest, pulses during CPR).
        /// </summary>
        private float EvaluatePlethVoltage(float phase)
        {
            if (Physiology.IsInCardiacArrest)
            {
                if (Physiology.IsCPRActive)
                {
                    float cprPulse = Mathf.Max(0f, Mathf.Sin(Time.time * 11.5f)) * 0.55f * Physiology.ActiveCPRQuality;
                    return cprPulse - 0.15f;
                }
                return 0f;
            }

            // Pulse transit delay (~0.18 of cycle after R-wave)
            float shifted = (phase + 0.82f) % 1f;

            float pulsePressure = Mathf.Max(0f, Physiology.SystolicBP - Physiology.DiastolicBP);
            float perfusionScale = Mathf.Clamp(pulsePressure / 42f, 0.12f, 1.15f);
            if (Physiology.CurrentRhythm == CardiacRhythm.VTach)
            {
                perfusionScale *= 0.35f;
            }

            // Systolic upstroke + dicrotic notch + diastolic runoff
            float systolicPeak = Gaussian(shifted, 0.24f, 0.075f, 0.95f);
            float dicroticNotch = Gaussian(shifted, 0.44f, 0.095f, 0.42f);
            return ((systolicPeak + dicroticNotch) - 0.35f) * perfusionScale;
        }

        private static float Gaussian(float x, float center, float sigma, float amplitude)
        {
            float d = (x - center) / Mathf.Max(0.0001f, sigma);
            return amplitude * Mathf.Exp(-0.5f * d * d);
        }

        private float IndexToLocalX(int index)
        {
            float normalized = index / (float)(SampleCount - 1);
            return (normalized - 0.5f) * TraceWidth;
        }

        private void UpdateNumericReadouts()
        {
            int hr = Mathf.RoundToInt(Physiology.EffectiveHeartRate);
            int sys = Mathf.RoundToInt(Physiology.SystolicBP);
            int dia = Mathf.RoundToInt(Physiology.DiastolicBP);
            int spo2 = Mathf.RoundToInt(Physiology.SpO2);
            int rr = Mathf.RoundToInt(Physiology.RespiratoryRate);
            int brain = Mathf.RoundToInt(Physiology.BrainOxygenHealth);

            if (HRText != null)
            {
                HRText.text = Physiology.IsInCardiacArrest ? "---" : hr.ToString();
                HRText.color = (hr < 45 || hr > 150 || Physiology.IsInCardiacArrest)
                    ? new Color(1f, 0.25f, 0.25f)
                    : new Color(0.18f, 1f, 0.35f);
            }

            if (NIBPText != null)
            {
                NIBPText.text = $"{sys}/{dia}";
                NIBPText.color = sys < 90 ? new Color(1f, 0.28f, 0.28f) : Color.white;
            }

            if (SpO2Text != null)
            {
                SpO2Text.text = $"{spo2}%";
                SpO2Text.color = spo2 < 88 ? new Color(1f, 0.35f, 0.2f) : new Color(0.1f, 0.92f, 1f);
            }

            if (RRText != null)
            {
                RRText.text = rr.ToString();
                RRText.color = (rr < 8 || rr > 28) ? new Color(1f, 0.5f, 0.15f) : new Color(1f, 0.92f, 0.22f);
            }

            if (TempText != null)
            {
                TempText.text = $"{Physiology.CoreTemp:F1}°C";
            }

            if (RhythmLabelText != null)
            {
                RhythmLabelText.text = FormatRhythmName(Physiology.CurrentRhythm);
                RhythmLabelText.color = Physiology.IsInCardiacArrest || Physiology.CurrentRhythm == CardiacRhythm.VTach
                    ? new Color(1f, 0.22f, 0.22f)
                    : new Color(0.35f, 1f, 0.55f);
            }

            if (BrainHealthText != null)
            {
                BrainHealthText.text = $"BRAIN O2: {brain}%";
                BrainHealthText.color = brain < 50 ? new Color(1f, 0.22f, 0.22f) : (brain < 80 ? Color.yellow : new Color(0.55f, 0.95f, 1f));
            }
        }

        private void UpdateAlarmVisuals()
        {
            bool alarmActive = Physiology.IsCritical || Physiology.Outcome == PatientOutcome.Deceased;
            float flash = alarmActive ? (Mathf.Sin(Time.time * 10f) * 0.5f + 0.5f) : 0f;

            if (AlarmBorderImage != null)
            {
                AlarmBorderImage.color = Color.Lerp(NormalBorderColor, CriticalAlarmColor, flash);
            }

            if (MonitorBezelAlarmRenderer != null)
            {
                MonitorBezelAlarmRenderer.GetPropertyBlock(_bezelPropBlock);
                Color col = Color.Lerp(new Color(0.05f, 0.08f, 0.1f), CriticalAlarmColor * 2.2f, flash);
                _bezelPropBlock.SetColor(BaseColorId, col);
                _bezelPropBlock.SetColor(EmissionColorId, alarmActive ? CriticalAlarmColor * (1.8f * flash) : Color.black);
                MonitorBezelAlarmRenderer.SetPropertyBlock(_bezelPropBlock);
            }
        }

        private static string FormatRhythmName(CardiacRhythm rhythm)
        {
            return rhythm switch
            {
                CardiacRhythm.NormalSinus => "NORMAL SINUS",
                CardiacRhythm.SinusTachycardia => "SINUS TACHY",
                CardiacRhythm.SinusBradycardia => "SINUS BRADY",
                CardiacRhythm.VTach => "VENT TACH (VT)",
                CardiacRhythm.VFib => "VENT FIB (VF)",
                CardiacRhythm.Asystole => "ASYSTOLE",
                _ => rhythm.ToString().ToUpperInvariant()
            };
        }
    }
}
