#if UNITY_EDITOR
using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.Rendering;

namespace TraumaCraft.Editor
{
    /// <summary>
    /// Builds the signed Android Release App Bundle (.aab) for TraumaCraft / ICU Lab.
    /// </summary>
    public static class ReleaseBundleBuilder
    {
        private const string ScenePath = "Assets/Scenes/TraumaBay_Main.unity";
        private const string OutputAabPath = "Builds/Android/ICU_Lab_Release.aab";
        private const string OutputApkPath = "Builds/Android/ICU_Lab_Release.apk";
        private const string KeystoreFile = "iculab.jks";
        private const string KeystorePass = "8750257510";
        private const string KeyAlias = "key0";
        private const string KeyPass = "8750257510";

        [MenuItem("TraumaCraft/Build Signed Release Bundle (.aab)")]
        public static void BuildSignedReleaseBundle()
        {
            BuildSignedAndroid(buildAppBundle: true, outputPath: OutputAabPath);
        }

        [MenuItem("TraumaCraft/Build Signed Release APK (.apk)")]
        public static void BuildSignedReleaseApk()
        {
            BuildSignedAndroid(buildAppBundle: false, outputPath: OutputApkPath);
        }

        private static void BuildSignedAndroid(bool buildAppBundle, string outputPath)
        {
            if (!Directory.Exists("Assets/TextMesh Pro"))
            {
                Debug.Log("[ReleaseBundleBuilder] Importing TMP Essential Resources...");
                TMPro.TMP_PackageResourceImporter.ImportResources(importEssentials: true, importExamples: false, interactive: false);
                AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
            }

            if (!File.Exists(ScenePath))
            {
                Debug.Log("[ReleaseBundleBuilder] Scene not found. Running TraumaBaySceneBuilder.BuildCompleteProject()...");
                TraumaBaySceneBuilder.BuildCompleteProject();
            }

            if (!File.Exists(ScenePath))
            {
                throw new FileNotFoundException($"Expected scene at {ScenePath} after project build.");
            }

            // Ensure the scene is registered in EditorBuildSettings
            EditorBuildSettings.scenes = new[]
            {
                new EditorBuildSettingsScene(ScenePath, true)
            };

            // Apply app icon if available
            if (File.Exists("Assets/Art/Icons/app_icon.png"))
            {
                AppIconSetter.SetAppIcon();
            }

            string keystoreFullPath = Path.GetFullPath(KeystoreFile);
            if (!File.Exists(keystoreFullPath))
            {
                throw new FileNotFoundException($"Keystore not found at {keystoreFullPath}");
            }

            // Configure Android release signing, compatibility, and output format
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.Android, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.Android, new[] { GraphicsDeviceType.OpenGLES3 });
            PlayerSettings.Android.applicationEntry = AndroidApplicationEntry.Activity;
            PlayerSettings.stripEngineCode = false;
            PlayerSettings.Android.useCustomKeystore = true;
            PlayerSettings.Android.keystoreName = keystoreFullPath;
            PlayerSettings.Android.keystorePass = KeystorePass;
            PlayerSettings.Android.keyaliasName = KeyAlias;
            PlayerSettings.Android.keyaliasPass = KeyPass;

            EditorUserBuildSettings.buildAppBundle = buildAppBundle;
            EditorUserBuildSettings.androidBuildType = AndroidBuildType.Release;

            string outputDir = Path.GetDirectoryName(outputPath);
            if (!string.IsNullOrEmpty(outputDir) && !Directory.Exists(outputDir))
            {
                Directory.CreateDirectory(outputDir);
            }

            AssetDatabase.SaveAssets();

            var buildOptions = new BuildPlayerOptions
            {
                scenes = new[] { ScenePath },
                locationPathName = outputPath,
                target = BuildTarget.Android,
                options = BuildOptions.CompressWithLz4
            };

            string formatLabel = buildAppBundle ? "AAB" : "APK";
            Debug.Log($"[ReleaseBundleBuilder] Starting signed {formatLabel} build -> {Path.GetFullPath(outputPath)}");
            BuildReport report = BuildPipeline.BuildPlayer(buildOptions);
            BuildSummary summary = report.summary;

            if (summary.result == BuildResult.Succeeded)
            {
                Debug.Log($"[ReleaseBundleBuilder] {formatLabel} Build SUCCEEDED: {Path.GetFullPath(outputPath)} ({summary.totalSize} bytes)");
            }
            else
            {
                Debug.LogError($"[ReleaseBundleBuilder] {formatLabel} Build FAILED with result {summary.result}. Errors: {summary.totalErrors}");
                if (Application.isBatchMode)
                {
                    EditorApplication.Exit(1);
                }
            }
        }
    }
}
#endif
