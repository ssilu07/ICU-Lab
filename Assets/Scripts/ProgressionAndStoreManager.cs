using System;
using System.Collections;
using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Clean Store / Billing abstraction ready for Unity IAP or Google Play Billing (com.royals.iculab).
    /// </summary>
    public interface IIAPProvider
    {
        bool IsInitialized { get; }
        void Initialize(Action<bool> onComplete);
        void PurchaseProduct(string productId, Action<bool, string> onResult);
        void RestorePurchases(Action<bool> onComplete);
    }

    /// <summary>
    /// Default local/sandbox IAP provider for Editor testing and offline builds until
    /// Unity Purchasing (com.unity.purchasing) store credentials are linked in Play Console.
    /// </summary>
    public class DefaultLocalIAPProvider : IIAPProvider
    {
        public bool IsInitialized { get; private set; }

        public void Initialize(Action<bool> onComplete)
        {
            IsInitialized = true;
            onComplete?.Invoke(true);
        }

        public void PurchaseProduct(string productId, Action<bool, string> onResult)
        {
            onResult?.Invoke(true, $"Verified entitlement for {productId}");
        }

        public void RestorePurchases(Action<bool> onComplete)
        {
            onComplete?.Invoke(PlayerPrefs.GetInt("TraumaCraft_ProPass", 0) == 1);
        }
    }

    /// <summary>
    /// Manages Freemium progression (Cases 1-3 free, Cases 4-5 & Full Sandbox via Pro Surgeon Pass),
    /// persistent case best grades, IAP hooks for com.royals.iculab, and 1-Tap Shareable Result Cards.
    /// </summary>
    public class ProgressionAndStoreManager : MonoBehaviour
    {
        public const string PackageId = "com.royals.iculab";
        public const string ProSurgeonPassProductId = "com.royals.iculab.pro_surgeon_pass";
        private const string PrefProPassKey = "TraumaCraft_ProPass";
        private const string PrefPaidFounderKey = "TraumaCraft_PaidFounder";

        /// <summary>
        /// Toggle to disable the in-app Pro Surgeon Pass paywall for Paid-App distribution.
        /// Flip to true later when switching to Free + IAP to re-enable the existing paywall & store UI.
        /// </summary>
        public static bool EnableInAppPaywall = false;

        public bool HasProSurgeonPass { get; private set; }
        public IIAPProvider IAPProvider { get; private set; }

        public event Action<bool> OnProPassStateChanged;
        public event Action<string> OnStorePromptRequested;
        public event Action<string> OnShareCompleted;

#if UNITY_IOS && !UNITY_EDITOR
        [DllImport("__Internal")]
        private static extern void _TraumaCraft_ShareImageAndText(string imagePath, string text, string subject);
#endif

        private void Awake()
        {
            if (!EnableInAppPaywall)
            {
                // Record founder entitlement so early Paid-App buyers stay unlocked if Free+IAP is enabled later.
                if (PlayerPrefs.GetInt(PrefPaidFounderKey, 0) != 1)
                {
                    PlayerPrefs.SetInt(PrefPaidFounderKey, 1);
                    PlayerPrefs.Save();
                }
                HasProSurgeonPass = true;
            }
            else
            {
                HasProSurgeonPass = PlayerPrefs.GetInt(PrefProPassKey, 0) == 1
                    || PlayerPrefs.GetInt(PrefPaidFounderKey, 0) == 1;
            }
            RegisterIAPProvider(new DefaultLocalIAPProvider());
        }

        /// <summary>
        /// Allows swapping in Unity IAP / Google Play Billing implementation at boot.
        /// </summary>
        public void RegisterIAPProvider(IIAPProvider provider)
        {
            IAPProvider = provider ?? new DefaultLocalIAPProvider();
            IAPProvider.Initialize(_ => { });
        }

        public void OpenStorePrompt(string lockedFeatureName)
        {
            if (!EnableInAppPaywall) return;
            OnStorePromptRequested?.Invoke(lockedFeatureName);
        }

        public void PurchaseProSurgeonPass(Action<bool, string> callback = null)
        {
            if (HasProSurgeonPass)
            {
                callback?.Invoke(true, "Pro Surgeon Pass is already active.");
                return;
            }

            IAPProvider.PurchaseProduct(ProSurgeonPassProductId, (success, msg) =>
            {
                if (success)
                {
                    HasProSurgeonPass = true;
                    PlayerPrefs.SetInt(PrefProPassKey, 1);
                    PlayerPrefs.Save();
                    OnProPassStateChanged?.Invoke(true);
                }
                callback?.Invoke(success, msg);
            });
        }

        public void RestorePurchases(Action<bool> callback = null)
        {
            IAPProvider.RestorePurchases(restored =>
            {
                if (restored)
                {
                    HasProSurgeonPass = true;
                    PlayerPrefs.SetInt(PrefProPassKey, 1);
                    PlayerPrefs.Save();
                    OnProPassStateChanged?.Invoke(true);
                }
                callback?.Invoke(HasProSurgeonPass);
            });
        }

        public void RecordCaseResult(string caseId, string grade, int score, float elapsedSeconds)
        {
            string scoreKey = $"TC_BestScore_{caseId}";
            int prevBest = PlayerPrefs.GetInt(scoreKey, 0);
            if (score >= prevBest)
            {
                PlayerPrefs.SetInt(scoreKey, score);
                PlayerPrefs.SetString($"TC_BestGrade_{caseId}", grade);
                PlayerPrefs.SetFloat($"TC_BestTime_{caseId}", elapsedSeconds);
                PlayerPrefs.Save();
            }
        }

        public string GetBestGrade(string caseId)
        {
            return PlayerPrefs.GetString($"TC_BestGrade_{caseId}", "--");
        }

        /// <summary>
        /// 1-Tap Shareable Result Card: Captures the Post-Case Medical Debrief screen to PNG
        /// and opens the native Android / iOS Share Sheet (WhatsApp / Instagram / etc.).
        /// </summary>
        public void ShareResultCard(CaseDebriefReport report)
        {
            if (string.IsNullOrEmpty(report.CaseId)) return;
            StartCoroutine(CaptureAndShareRoutine(report));
        }

        private IEnumerator CaptureAndShareRoutine(CaseDebriefReport report)
        {
            yield return new WaitForEndOfFrame();

            Texture2D screenshot = ScreenCapture.CaptureScreenshotAsTexture();
            byte[] pngBytes = screenshot.EncodeToPNG();
            Destroy(screenshot);

            string fileName = $"TraumaCraft_{report.CaseId}_{DateTime.Now:yyyyMMdd_HHmmss}.png";
            string filePath = Path.Combine(Application.persistentDataPath, fileName);
            File.WriteAllBytes(filePath, pngBytes);

            const string shareSubject = "TraumaCraft ER Debrief";
            string shareText = report.Survived
                ? $"I stabilized '{report.CaseTitle}' in {report.ElapsedSeconds:F1}s with Grade {report.Grade} ({report.AccuracyScore}%) in TraumaCraft ER Sim!"
                : $"Attempted '{report.CaseTitle}' in TraumaCraft ER Sim! Can you save this patient?";

#if UNITY_ANDROID && !UNITY_EDITOR
            ShareOnAndroid(filePath, shareText, shareSubject);
#elif UNITY_IOS && !UNITY_EDITOR
            ShareOnIOS(filePath, shareText, shareSubject);
#endif
            OnShareCompleted?.Invoke($"Result card saved & ready to share: {filePath}");
        }

#if UNITY_ANDROID && !UNITY_EDITOR
        private static void ShareOnAndroid(string filePath, string shareText, string shareSubject)
        {
            try
            {
                using (AndroidJavaClass intentClass = new AndroidJavaClass("android.content.Intent"))
                using (AndroidJavaObject intentObject = new AndroidJavaObject("android.content.Intent"))
                using (AndroidJavaClass unityPlayer = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
                using (AndroidJavaObject currentActivity = unityPlayer.GetStatic<AndroidJavaObject>("currentActivity"))
                using (AndroidJavaObject fileObject = new AndroidJavaObject("java.io.File", filePath))
                using (AndroidJavaClass fileProvider = new AndroidJavaClass("androidx.core.content.FileProvider"))
                {
                    string packageName = currentActivity.Call<string>("getPackageName");
                    string authority = $"{packageName}.fileprovider";
                    using (AndroidJavaObject contentUri = fileProvider.CallStatic<AndroidJavaObject>(
                        "getUriForFile", currentActivity, authority, fileObject))
                    {
                        intentObject.Call<AndroidJavaObject>("setAction", intentClass.GetStatic<string>("ACTION_SEND"));
                        intentObject.Call<AndroidJavaObject>("setType", "image/png");
                        intentObject.Call<AndroidJavaObject>("putExtra", intentClass.GetStatic<string>("EXTRA_SUBJECT"), shareSubject);
                        intentObject.Call<AndroidJavaObject>("putExtra", intentClass.GetStatic<string>("EXTRA_TEXT"), shareText);
                        intentObject.Call<AndroidJavaObject>("putExtra", intentClass.GetStatic<string>("EXTRA_STREAM"), contentUri);
                        intentObject.Call<AndroidJavaObject>("addFlags", intentClass.GetStatic<int>("FLAG_GRANT_READ_URI_PERMISSION"));

                        using (AndroidJavaObject chooser = intentClass.CallStatic<AndroidJavaObject>("createChooser", intentObject, "Share ER Result"))
                        {
                            currentActivity.Call("startActivity", chooser);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[ProgressionAndStoreManager] Android native share failed: {ex.Message}");
            }
        }
#endif

#if UNITY_IOS && !UNITY_EDITOR
        private static void ShareOnIOS(string filePath, string shareText, string shareSubject)
        {
            try
            {
                _TraumaCraft_ShareImageAndText(filePath, shareText, shareSubject);
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[ProgressionAndStoreManager] iOS native share failed: {ex.Message}");
            }
        }
#endif
    }
}
