using System;
using UnityEditor;
using UnityEditor.Android;
using UnityEditor.Build;
using UnityEngine;

namespace TraumaCraft.Editor
{
    /// <summary>
    /// Configures and assigns the app icon across Default, Android (Adaptive, Round, Legacy),
    /// iOS, and Standalone PlayerSettings for debug and release builds.
    /// </summary>
    public static class AppIconSetter
    {
        private const string IconAssetPath = "Assets/Art/Icons/app_icon.png";

        [MenuItem("TraumaCraft/Set App Icon")]
        public static void SetAppIcon()
        {
            AssetDatabase.ImportAsset(IconAssetPath, ImportAssetOptions.ForceUpdate);

            var importer = AssetImporter.GetAtPath(IconAssetPath) as TextureImporter;
            if (importer != null)
            {
                importer.textureType = TextureImporterType.Default;
                importer.sRGBTexture = true;
                importer.alphaIsTransparency = true;
                importer.mipmapEnabled = false;
                importer.npotScale = TextureImporterNPOTScale.None;
                importer.maxTextureSize = 1024;
                importer.textureCompression = TextureImporterCompression.Uncompressed;
                importer.SaveAndReimport();
            }

            var icon = AssetDatabase.LoadAssetAtPath<Texture2D>(IconAssetPath);
            if (icon == null)
            {
                throw new InvalidOperationException($"Failed to load icon texture at {IconAssetPath}");
            }

            // Default icon (used as fallback across platforms & release builds)
            PlayerSettings.SetIcons(NamedBuildTarget.Unknown, new[] { icon }, IconKind.Any);

            // Android: Adaptive icon
            SetPlatformIconsForKind(NamedBuildTarget.Android, AndroidPlatformIconKind.Adaptive, icon, isAdaptive: true);

            // iOS & Standalone
            PlayerSettings.SetIcons(NamedBuildTarget.iOS, new[] { icon }, IconKind.Any);
            PlayerSettings.SetIcons(NamedBuildTarget.Standalone, new[] { icon }, IconKind.Any);

            AssetDatabase.SaveAssets();
            Debug.Log($"[AppIconSetter] App icon set from {IconAssetPath}. " +
                      $"ProductName='{PlayerSettings.productName}', " +
                      $"AndroidAppId='{PlayerSettings.GetApplicationIdentifier(NamedBuildTarget.Android)}'");
        }

        private static void SetPlatformIconsForKind(
            NamedBuildTarget target,
            PlatformIconKind kind,
            Texture2D icon,
            bool isAdaptive)
        {
            PlatformIcon[] icons = PlayerSettings.GetPlatformIcons(target, kind);
            if (icons == null || icons.Length == 0)
            {
                return;
            }

            foreach (PlatformIcon slot in icons)
            {
                if (isAdaptive)
                {
                    slot.SetTextures(icon, icon);
                }
                else
                {
                    slot.SetTextures(icon);
                }
            }

            PlayerSettings.SetPlatformIcons(target, kind, icons);
        }

        [MenuItem("TraumaCraft/Set Package Name & Company")]
        public static void SetPackageAndCompany()
        {
            const string packageId = "com.royal.iculab";
            PlayerSettings.companyName = "Royals";
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android, packageId);
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.iOS, packageId);
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Standalone, packageId);
            AssetDatabase.SaveAssets();

            Debug.Log($"[ProjectIdentity] Updated CompanyName='{PlayerSettings.companyName}', " +
                      $"ProductName='{PlayerSettings.productName}', " +
                      $"AndroidAppId='{PlayerSettings.GetApplicationIdentifier(NamedBuildTarget.Android)}'");
        }
    }
}
