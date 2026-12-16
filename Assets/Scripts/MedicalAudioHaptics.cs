using System;
using UnityEngine;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Procedural Hospital Audio & Native Mobile Haptics System.
    /// - Real-time SpO2 pitch-shifting ECG beep (exact hospital pulse oximeter behavior)
    /// - Continuous 2000Hz flatline tone on Asystole
    /// - Rapid double-beep critical vital alarm
    /// - Defibrillator capacitor whine, shock discharge, needle decompression HISS, Ambu-bag whoosh
    /// - Native Android Vibrator pulses & iOS/mobile haptic feedback
    /// </summary>
    public class MedicalAudioHaptics : MonoBehaviour
    {
        [Header("Simulation Source")]
        public PhysiologyEngine Physiology;

        [Header("Audio Sources (Auto-created if unassigned)")]
        public AudioSource BeepSource;
        public AudioSource FlatlineSource;
        public AudioSource AlarmSource;
        public AudioSource SFXSource;
        public AudioSource DefibChargeSource;

        [Header("Settings")]
        public bool MuteAudio = false;
        public bool EnableHaptics = true;
        [Range(0f, 1f)] public float MasterVolume = 0.85f;

        private const string PrefMuteAudio = "TraumaCraft_MuteAudio";
        private const string PrefEnableHaptics = "TraumaCraft_EnableHaptics";
        private const string PrefMasterVolume = "TraumaCraft_MasterVolume";

        // Procedurally generated AudioClips (zero external missing audio dependencies)
        private AudioClip _ecgBeepClip;
        private AudioClip _flatlineClip;
        private AudioClip _doubleAlarmClip;
        private AudioClip _defibChargeClip;
        private AudioClip _defibShockClip;
        private AudioClip _airHissClip;
        private AudioClip _ambuWhooshClip;
        private AudioClip _cprThudClip;
        private AudioClip _tourniquetClickClip;
        private AudioClip _warningBuzzerClip;
        private AudioClip _stabilizedChimeClip;
        private AudioClip _syringePushClip;

        private float _alarmTimer;
        private bool _isFlatlinePlaying;

#if UNITY_ANDROID && !UNITY_EDITOR
        private AndroidJavaObject _androidVibrator;
        private AndroidJavaClass _vibrationEffectClass;
        private int _androidSdkInt;
#endif

        private void Awake()
        {
            LoadSettings();
            EnsureAudioSources();
            SynthesizeAllMedicalClips();
            InitializeNativeHaptics();
        }

        private void LoadSettings()
        {
            MuteAudio = PlayerPrefs.GetInt(PrefMuteAudio, MuteAudio ? 1 : 0) == 1;
            EnableHaptics = PlayerPrefs.GetInt(PrefEnableHaptics, EnableHaptics ? 1 : 0) == 1;
            MasterVolume = Mathf.Clamp01(PlayerPrefs.GetFloat(PrefMasterVolume, MasterVolume));
        }

        public void SetAudioMuted(bool muted)
        {
            MuteAudio = muted;
            PlayerPrefs.SetInt(PrefMuteAudio, muted ? 1 : 0);
            PlayerPrefs.Save();

            if (muted)
            {
                _isFlatlinePlaying = false;
                if (FlatlineSource != null && FlatlineSource.isPlaying) FlatlineSource.Stop();
                if (DefibChargeSource != null && DefibChargeSource.isPlaying) DefibChargeSource.Stop();
            }
        }

        public void SetMasterVolume(float volume)
        {
            MasterVolume = Mathf.Clamp01(volume);
            PlayerPrefs.SetFloat(PrefMasterVolume, MasterVolume);
            PlayerPrefs.Save();

            if (FlatlineSource != null && FlatlineSource.isPlaying)
            {
                FlatlineSource.volume = 0.26f * MasterVolume;
            }
            if (DefibChargeSource != null && DefibChargeSource.isPlaying)
            {
                DefibChargeSource.volume = 0.35f * MasterVolume;
            }
        }

        public void SetHapticsEnabled(bool enabled)
        {
            EnableHaptics = enabled;
            PlayerPrefs.SetInt(PrefEnableHaptics, enabled ? 1 : 0);
            PlayerPrefs.Save();

            if (enabled)
            {
                TriggerHapticPulse(20, 90);
            }
        }

        private void OnEnable()
        {
            if (Physiology != null)
            {
                Physiology.OnHeartbeat += HandleHeartbeat;
            }
        }

        private void OnDisable()
        {
            if (Physiology != null)
            {
                Physiology.OnHeartbeat -= HandleHeartbeat;
            }
        }

        private void Update()
        {
            if (Physiology == null) return;

            // Continuous 2000Hz flatline tone during Asystole or Death
            bool shouldFlatline = !MuteAudio && (Physiology.CurrentRhythm == CardiacRhythm.Asystole || Physiology.Outcome == PatientOutcome.Deceased);
            if (shouldFlatline && !_isFlatlinePlaying)
            {
                _isFlatlinePlaying = true;
                FlatlineSource.clip = _flatlineClip;
                FlatlineSource.loop = true;
                FlatlineSource.volume = 0.26f * MasterVolume;
                FlatlineSource.Play();
            }
            else if (!shouldFlatline && _isFlatlinePlaying)
            {
                _isFlatlinePlaying = false;
                FlatlineSource.Stop();
            }

            // Critical alarm double-beep when HR < 45, HR > 150, SpO2 < 88%, or VFib/VTach
            bool criticalAlarm = !MuteAudio && Physiology.Outcome == PatientOutcome.Active &&
                                 (Physiology.IsCritical && Physiology.CurrentRhythm != CardiacRhythm.Asystole);

            if (criticalAlarm)
            {
                _alarmTimer += Time.deltaTime;
                float interval = Physiology.IsInCardiacArrest ? 0.95f : 1.65f;
                if (_alarmTimer >= interval)
                {
                    _alarmTimer = 0f;
                    AlarmSource.PlayOneShot(_doubleAlarmClip, 0.38f * MasterVolume);
                }
            }
            else
            {
                _alarmTimer = 0f;
            }
        }

        private void HandleHeartbeat(float currentSpO2)
        {
            if (!MuteAudio && BeepSource != null && _ecgBeepClip != null)
            {
                // Exact hospital pulse-oximeter pitch curve:
                // 100% SpO2 -> pitch 1.0 (~1000 Hz), drops smoothly to pitch 0.52 (~520 Hz) at 55% SpO2
                float normalizedSpO2 = Mathf.Clamp01((currentSpO2 - 55f) / 45f);
                BeepSource.pitch = Mathf.Lerp(0.52f, 1.0f, normalizedSpO2);
                BeepSource.PlayOneShot(_ecgBeepClip, 0.42f * MasterVolume);
            }

            // Subtle mobile haptic tick on each heartbeat
            TriggerHapticPulse(14, 55);
        }

        #region Public Medical SFX & Haptics API

        public void SetDefibChargingAudio(bool isCharging, float chargeProgress01)
        {
            if (MuteAudio || DefibChargeSource == null) return;

            if (isCharging)
            {
                if (!DefibChargeSource.isPlaying)
                {
                    DefibChargeSource.clip = _defibChargeClip;
                    DefibChargeSource.loop = true;
                    DefibChargeSource.volume = 0.35f * MasterVolume;
                    DefibChargeSource.Play();
                }
                // Rising capacitor whine pitch from 0.65x to 2.2x
                DefibChargeSource.pitch = Mathf.Lerp(0.65f, 2.2f, Mathf.Clamp01(chargeProgress01));
            }
            else if (DefibChargeSource.isPlaying)
            {
                DefibChargeSource.Stop();
            }
        }

        public void PlayDefibShockSFX()
        {
            if (!MuteAudio && SFXSource != null && _defibShockClip != null)
            {
                SFXSource.PlayOneShot(_defibShockClip, 0.95f * MasterVolume);
            }
            TriggerHapticPulse(180, 255);
        }

        public void PlayNeedleDecompressionHiss()
        {
            if (!MuteAudio && SFXSource != null && _airHissClip != null)
            {
                SFXSource.PlayOneShot(_airHissClip, 0.85f * MasterVolume);
            }
            TriggerHapticPulse(65, 160);
        }

        public void PlayAmbuBagWhoosh()
        {
            if (!MuteAudio && SFXSource != null && _ambuWhooshClip != null)
            {
                SFXSource.PlayOneShot(_ambuWhooshClip, 0.55f * MasterVolume);
            }
            TriggerHapticPulse(22, 90);
        }

        public void PlayCPRCompressionThud(bool optimal)
        {
            if (!MuteAudio && SFXSource != null && _cprThudClip != null)
            {
                SFXSource.pitch = optimal ? 1.05f : 0.82f;
                SFXSource.PlayOneShot(_cprThudClip, 0.65f * MasterVolume);
                SFXSource.pitch = 1f;
            }
            TriggerHapticPulse(optimal ? 30 : 18, optimal ? 140 : 80);
        }

        public void PlayTourniquetLockClick()
        {
            if (!MuteAudio && SFXSource != null && _tourniquetClickClip != null)
            {
                SFXSource.PlayOneShot(_tourniquetClickClip, 0.78f * MasterVolume);
            }
            TriggerHapticPulse(55, 200);
        }

        public void PlayWarningBuzzer()
        {
            if (!MuteAudio && SFXSource != null && _warningBuzzerClip != null)
            {
                SFXSource.PlayOneShot(_warningBuzzerClip, 0.82f * MasterVolume);
            }
            TriggerHapticPulse(120, 220);
        }

        public void PlayStabilizedChime()
        {
            if (!MuteAudio && SFXSource != null && _stabilizedChimeClip != null)
            {
                SFXSource.PlayOneShot(_stabilizedChimeClip, 0.65f * MasterVolume);
            }
            TriggerHapticPulse(40, 120);
        }

        public void PlaySyringePush()
        {
            if (!MuteAudio && SFXSource != null && _syringePushClip != null)
            {
                SFXSource.PlayOneShot(_syringePushClip, 0.50f * MasterVolume);
            }
            TriggerHapticPulse(20, 85);
        }

        public void TriggerHapticPulse(long milliseconds, int amplitude)
        {
            if (!EnableHaptics) return;

#if UNITY_ANDROID && !UNITY_EDITOR
            try
            {
                if (_androidVibrator != null)
                {
                    if (_androidSdkInt >= 26 && _vibrationEffectClass != null)
                    {
                        using (AndroidJavaObject effect = _vibrationEffectClass.CallStatic<AndroidJavaObject>(
                            "createOneShot", milliseconds, Mathf.Clamp(amplitude, 1, 255)))
                        {
                            _androidVibrator.Call("vibrate", effect);
                        }
                    }
                    else
                    {
                        _androidVibrator.Call("vibrate", milliseconds);
                    }
                }
            }
            catch (Exception)
            {
                if (milliseconds >= 100) Handheld.Vibrate();
            }
#elif UNITY_IOS && !UNITY_EDITOR
            if (milliseconds >= 80)
            {
                Handheld.Vibrate();
            }
#endif
        }

        #endregion

        #region Initialization & Procedural Audio Synthesis

        private void EnsureAudioSources()
        {
            if (BeepSource == null) BeepSource = CreateChildAudioSource("Audio_ECGBeep");
            if (FlatlineSource == null) FlatlineSource = CreateChildAudioSource("Audio_Flatline");
            if (AlarmSource == null) AlarmSource = CreateChildAudioSource("Audio_CriticalAlarm");
            if (SFXSource == null) SFXSource = CreateChildAudioSource("Audio_MedicalSFX");
            if (DefibChargeSource == null) DefibChargeSource = CreateChildAudioSource("Audio_DefibCharge");
        }

        private AudioSource CreateChildAudioSource(string goName)
        {
            GameObject child = new GameObject(goName);
            child.transform.SetParent(transform, false);
            AudioSource src = child.AddComponent<AudioSource>();
            src.playOnAwake = false;
            src.spatialBlend = 0f;
            return src;
        }

        private void InitializeNativeHaptics()
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            try
            {
                using (AndroidJavaClass version = new AndroidJavaClass("android.os.Build$VERSION"))
                {
                    _androidSdkInt = version.GetStatic<int>("SDK_INT");
                }
                using (AndroidJavaClass unityPlayer = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
                using (AndroidJavaObject activity = unityPlayer.GetStatic<AndroidJavaObject>("currentActivity"))
                {
                    _androidVibrator = activity.Call<AndroidJavaObject>("getSystemService", "vibrator");
                }
                if (_androidSdkInt >= 26)
                {
                    _vibrationEffectClass = new AndroidJavaClass("android.os.VibrationEffect");
                }
            }
            catch (Exception)
            {
                _androidVibrator = null;
            }
#endif
        }

        private void SynthesizeAllMedicalClips()
        {
            const int sr = 44100;

            // 1. ECG Beep (1000Hz clean sine, 95ms with smooth attack/release)
            _ecgBeepClip = CreateSineClip("ECG_Beep", 1000f, 0.095f, sr, envelope: true);

            // 2. Continuous 2000Hz Flatline Tone (1.0s seamless loop)
            _flatlineClip = CreateSineClip("Asystole_Flatline_2000Hz", 2000f, 1.0f, sr, envelope: false);

            // 3. Critical Double-Beep Alarm
            _doubleAlarmClip = CreateDoubleAlarmClip(sr);

            // 4. Defib Capacitor Charge Whine (sawtooth-blended 600Hz loop)
            _defibChargeClip = CreateDefibChargeClip(sr);

            // 5. Defib Shock Discharge (punchy electrical crack + bass thump)
            _defibShockClip = CreateDefibShockClip(sr);

            // 6. Needle Decompression Pressurized Air HISS
            _airHissClip = CreateAirHissClip(sr, 0.95f, highFreq: true);

            // 7. Ambu-Bag Ventilation Whoosh
            _ambuWhooshClip = CreateAirHissClip(sr, 0.35f, highFreq: false);

            // 8. CPR Compression Thud
            _cprThudClip = CreateCPRThudClip(sr);

            // 9. Tourniquet Mechanical Lock Click
            _tourniquetClickClip = CreateTourniquetClickClip(sr);

            // 10. ACLS Non-Shockable / Overdose Low Warning Buzzer
            _warningBuzzerClip = CreateWarningBuzzerClip(sr);

            // 11. Stabilization Reassuring Clinical Chime
            _stabilizedChimeClip = CreateStabilizedChimeClip(sr);

            // 12. IV Syringe Bolus Push Soft Click/Hiss
            _syringePushClip = CreateAirHissClip(sr, 0.22f, highFreq: false);
        }

        private static AudioClip CreateSineClip(string clipName, float freq, float duration, int sr, bool envelope)
        {
            int samples = Mathf.RoundToInt(sr * duration);
            float[] data = new float[samples];
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)sr;
                float env = 1f;
                if (envelope)
                {
                    float norm = i / (float)samples;
                    env = Mathf.Sin(norm * Mathf.PI);
                }
                data[i] = Mathf.Sin(2f * Mathf.PI * freq * t) * env;
            }
            AudioClip clip = AudioClip.Create(clipName, samples, 1, sr, false);
            clip.SetData(data, 0);
            return clip;
        }

        private static AudioClip CreateDoubleAlarmClip(int sr)
        {
            float duration = 0.36f;
            int samples = Mathf.RoundToInt(sr * duration);
            float[] data = new float[samples];
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)sr;
                bool pulse1 = t >= 0.0f && t < 0.12f;
                bool pulse2 = t >= 0.18f && t < 0.30f;
                if (pulse1 || pulse2)
                {
                    float localT = pulse1 ? (t / 0.12f) : ((t - 0.18f) / 0.12f);
                    float env = Mathf.Sin(localT * Mathf.PI);
                    float freq = pulse1 ? 880f : 1120f;
                    data[i] = (Mathf.Sin(2f * Mathf.PI * freq * t) * 0.7f + Mathf.Sin(2f * Mathf.PI * freq * 2f * t) * 0.25f) * env;
                }
            }
            AudioClip clip = AudioClip.Create("Critical_DoubleAlarm", samples, 1, sr, false);
            clip.SetData(data, 0);
            return clip;
        }

        private static AudioClip CreateDefibChargeClip(int sr)
        {
            int samples = sr; // 1.0s loop
            float[] data = new float[samples];
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)sr;
                float sine = Mathf.Sin(2f * Mathf.PI * 620f * t);
                float harmonic = Mathf.Sin(2f * Mathf.PI * 1240f * t) * 0.35f;
                data[i] = (sine * 0.65f + harmonic) * 0.8f;
            }
            AudioClip clip = AudioClip.Create("Defib_ChargeWhine", samples, 1, sr, false);
            clip.SetData(data, 0);
            return clip;
        }

        private static AudioClip CreateDefibShockClip(int sr)
        {
            float duration = 0.42f;
            int samples = Mathf.RoundToInt(sr * duration);
            float[] data = new float[samples];
            System.Random rng = new System.Random(1337);
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)sr;
                float crackEnv = Mathf.Exp(-t * 28f);
                float thumpEnv = Mathf.Exp(-t * 10f);
                float noise = (float)(rng.NextDouble() * 2.0 - 1.0);
                float thump = Mathf.Sin(2f * Mathf.PI * Mathf.Lerp(140f, 45f, t / duration) * t);
                data[i] = Mathf.Clamp(noise * crackEnv * 0.85f + thump * thumpEnv * 0.9f, -1f, 1f);
            }
            AudioClip clip = AudioClip.Create("Defib_ShockDischarge", samples, 1, sr, false);
            clip.SetData(data, 0);
            return clip;
        }

        private static AudioClip CreateAirHissClip(int sr, float duration, bool highFreq)
        {
            int samples = Mathf.RoundToInt(sr * duration);
            float[] data = new float[samples];
            System.Random rng = new System.Random(highFreq ? 42 : 99);
            float prev = 0f;
            for (int i = 0; i < samples; i++)
            {
                float norm = i / (float)samples;
                float env = highFreq
                    ? Mathf.Pow(1f - norm, 1.8f) * Mathf.Clamp01(norm * 25f)
                    : Mathf.Sin(norm * Mathf.PI);

                float white = (float)(rng.NextDouble() * 2.0 - 1.0);
                float filtered = highFreq ? (white - prev * 0.72f) : (prev * 0.85f + white * 0.15f);
                prev = white;
                data[i] = Mathf.Clamp(filtered * env * 0.75f, -1f, 1f);
            }
            AudioClip clip = AudioClip.Create(highFreq ? "Needle_AirHiss" : "Ambu_Whoosh", samples, 1, sr, false);
            clip.SetData(data, 0);
            return clip;
        }

        private static AudioClip CreateCPRThudClip(int sr)
        {
            float duration = 0.14f;
            int samples = Mathf.RoundToInt(sr * duration);
            float[] data = new float[samples];
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)sr;
                float env = Mathf.Exp(-t * 32f);
                float freq = Mathf.Lerp(160f, 55f, t / duration);
                data[i] = Mathf.Sin(2f * Mathf.PI * freq * t) * env * 0.9f;
            }
            AudioClip clip = AudioClip.Create("CPR_Thud", samples, 1, sr, false);
            clip.SetData(data, 0);
            return clip;
        }

        private static AudioClip CreateTourniquetClickClip(int sr)
        {
            float duration = 0.085f;
            int samples = Mathf.RoundToInt(sr * duration);
            float[] data = new float[samples];
            System.Random rng = new System.Random(77);
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)sr;
                float snap = Mathf.Exp(-t * 95f) * Mathf.Sin(2f * Mathf.PI * 1850f * t);
                float click = Mathf.Exp(-t * 55f) * (float)(rng.NextDouble() * 2.0 - 1.0) * 0.45f;
                float thump = Mathf.Exp(-t * 42f) * Mathf.Sin(2f * Mathf.PI * 240f * t) * 0.6f;
                data[i] = Mathf.Clamp(snap + click + thump, -1f, 1f);
            }
            AudioClip clip = AudioClip.Create("Tourniquet_LockClick", samples, 1, sr, false);
            clip.SetData(data, 0);
            return clip;
        }

        private static AudioClip CreateWarningBuzzerClip(int sr)
        {
            float duration = 0.55f;
            int samples = Mathf.RoundToInt(sr * duration);
            float[] data = new float[samples];
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)sr;
                bool gate = (t < 0.24f) || (t > 0.30f && t < 0.54f);
                if (!gate) continue;
                float env = Mathf.Min(1f, Mathf.Sin((t % 0.28f) / 0.26f * Mathf.PI));
                float saw = Mathf.Sin(2f * Mathf.PI * 165f * t) * 0.6f
                          + Mathf.Sin(2f * Mathf.PI * 330f * t) * 0.28f
                          + Mathf.Sin(2f * Mathf.PI * 220f * t) * 0.22f;
                data[i] = Mathf.Clamp(saw * env * 0.85f, -1f, 1f);
            }
            AudioClip clip = AudioClip.Create("ACLS_WarningBuzzer", samples, 1, sr, false);
            clip.SetData(data, 0);
            return clip;
        }

        private static AudioClip CreateStabilizedChimeClip(int sr)
        {
            float duration = 0.72f;
            int samples = Mathf.RoundToInt(sr * duration);
            float[] data = new float[samples];
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)sr;
                float n1 = Mathf.Sin(2f * Mathf.PI * 523.25f * t) * Mathf.Exp(-t * 4.5f); // C5
                float n2 = t > 0.14f ? Mathf.Sin(2f * Mathf.PI * 659.25f * (t - 0.14f)) * Mathf.Exp(-(t - 0.14f) * 4.5f) : 0f; // E5
                float n3 = t > 0.28f ? Mathf.Sin(2f * Mathf.PI * 783.99f * (t - 0.28f)) * Mathf.Exp(-(t - 0.28f) * 3.8f) : 0f; // G5
                data[i] = Mathf.Clamp((n1 + n2 + n3) * 0.45f, -1f, 1f);
            }
            AudioClip clip = AudioClip.Create("Stabilized_Chime", samples, 1, sr, false);
            clip.SetData(data, 0);
            return clip;
        }

        #endregion
    }
}
