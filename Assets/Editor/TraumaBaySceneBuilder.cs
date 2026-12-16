#if UNITY_EDITOR
using System.Collections.Generic;
using System.IO;
using TMPro;
using TraumaCraft.Simulation;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace TraumaCraft.Editor
{
    /// <summary>
    /// One-click & CLI batchmode Unity 6 URP Project & Scene Builder for TraumaCraft (com.royals.iculab).
    /// Generates URP Pipeline Asset, Post-Processing Volume (Bloom + Vignette), Custom URP Materials,
    /// all 6 TraumaCaseSO ScriptableObject assets, and the complete playable TraumaBay_Main.unity scene.
    /// </summary>
    public static class TraumaBaySceneBuilder
    {
        private const string PackageId = "com.royals.iculab";

        [MenuItem("TraumaCraft/Build Complete ER Project & Scene")]
        public static void BuildCompleteProject()
        {
            ConfigurePlayerSettings();
            EnsureDirectories();

            UniversalRenderPipelineAsset urpAsset = CreateOrLoadURPAsset();
            VolumeProfile postProfile = CreateOrLoadPostProcessProfile();
            List<TraumaCaseSO> caseAssets = CreateAllTraumaCaseAssets();

            BuildTraumaBayMainScene(postProfile, caseAssets);

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[TraumaCraft] Successfully built complete URP project, 6 TraumaCaseSO assets, and TraumaBay_Main.unity for com.royals.iculab!");
        }

        private static void ConfigurePlayerSettings()
        {
            PlayerSettings.companyName = "Royals";
            PlayerSettings.productName = "TraumaCraft: ER Surgeon & Real Physiology Sim";
            PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.Android, PackageId);
            PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.iOS, PackageId);
            PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.Standalone, PackageId);

            // Mobile-first 60 FPS & IL2CPP optimization
            PlayerSettings.SetScriptingBackend(UnityEditor.Build.NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel24;
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.Portrait;
            QualitySettings.vSyncCount = 0;
        }

        private static void EnsureDirectories()
        {
            string[] dirs =
            {
                "Assets/Scenes",
                "Assets/Materials",
                "Assets/Settings",
                "Assets/ScriptableObjects/Cases"
            };
            foreach (string d in dirs)
            {
                if (!Directory.Exists(d)) Directory.CreateDirectory(d);
            }
        }

        private static UniversalRenderPipelineAsset CreateOrLoadURPAsset()
        {
            const string urpPath = "Assets/Settings/TraumaCraft_URPAsset.asset";
            UniversalRenderPipelineAsset asset = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(urpPath);
            if (asset == null)
            {
                UniversalRendererData rendererData = ScriptableObject.CreateInstance<UniversalRendererData>();
                AssetDatabase.CreateAsset(rendererData, "Assets/Settings/TraumaCraft_URPRenderer.asset");
                asset = UniversalRenderPipelineAsset.Create(rendererData);
                asset.supportsHDR = true;
                asset.msaaSampleCount = 4;
                AssetDatabase.CreateAsset(asset, urpPath);
            }
            GraphicsSettings.defaultRenderPipeline = asset;
            QualitySettings.renderPipeline = asset;
            return asset;
        }

        private static VolumeProfile CreateOrLoadPostProcessProfile()
        {
            const string profilePath = "Assets/Settings/TraumaBay_PostProcessProfile.asset";
            VolumeProfile profile = AssetDatabase.LoadAssetAtPath<VolumeProfile>(profilePath);
            if (profile == null)
            {
                profile = ScriptableObject.CreateInstance<VolumeProfile>();
                AssetDatabase.CreateAsset(profile, profilePath);
            }

            if (!profile.TryGet(out Tonemapping tonemap)) tonemap = profile.Add<Tonemapping>(true);
            tonemap.mode.Override(TonemappingMode.ACES);

            // Selective HDR Bloom (threshold 0.92, intensity 0.58, scatter 0.65)
            if (!profile.TryGet(out Bloom bloom)) bloom = profile.Add<Bloom>(true);
            bloom.threshold.Override(0.92f);
            bloom.intensity.Override(0.58f);
            bloom.scatter.Override(0.65f);

            // Dynamic Critical Vignette (smoothness 0.45, driven live by PhysiologyEngine)
            if (!profile.TryGet(out Vignette vignette)) vignette = profile.Add<Vignette>(true);
            vignette.color.Override(new Color(0.85f, 0.04f, 0.06f));
            vignette.intensity.Override(0f);
            vignette.smoothness.Override(0.45f);

            // Cinematic Medical-Drama Color Adjustments (exposure ~1.08, contrast +8, saturation +6)
            if (!profile.TryGet(out ColorAdjustments colorAdj)) colorAdj = profile.Add<ColorAdjustments>(true);
            colorAdj.postExposure.Override(0.11f);
            colorAdj.contrast.Override(8f);
            colorAdj.saturation.Override(6f);

            // Cool-teal shadow tint (#0a1420) with crisp neutral highlights
            if (!profile.TryGet(out SplitToning splitToning)) splitToning = profile.Add<SplitToning>(true);
            splitToning.shadows.Override(new Color(0.039f, 0.078f, 0.125f));
            splitToning.highlights.Override(new Color(0.98f, 0.99f, 1.0f));
            splitToning.balance.Override(-15f);

            EditorUtility.SetDirty(profile);
            return profile;
        }

        private static List<TraumaCaseSO> CreateAllTraumaCaseAssets()
        {
            List<TraumaCaseSO> list = new List<TraumaCaseSO>(6);
            string[] names =
            {
                "Case01_HighwayMotorcycleCrash",
                "Case02_RestaurantPeanutAllergy",
                "Case03_SuddenGymCollapse",
                "Case04_MidnightOverdose_Pro",
                "Case05_ConstructionSiteFall_Pro",
                "Case06_SandboxPhysiologyLab_Pro"
            };

            for (int i = 0; i < 6; i++)
            {
                string path = $"Assets/ScriptableObjects/Cases/{names[i]}.asset";
                TraumaCaseSO so = AssetDatabase.LoadAssetAtPath<TraumaCaseSO>(path);
                if (so == null)
                {
                    so = ScriptableObject.CreateInstance<TraumaCaseSO>();
                    AssetDatabase.CreateAsset(so, path);
                }
                TraumaCaseSO.ConfigureBuiltInCase(so, i);
                EditorUtility.SetDirty(so);
                list.Add(so);
            }
            return list;
        }

        private static Material CreateURPMaterial(
            string path,
            string shaderName,
            Color baseColor,
            Color? emission = null,
            float metallic = 0f,
            float smoothness = 0.5f,
            bool transparent = false)
        {
            Shader shader = Shader.Find(shaderName) ?? Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");
            Material mat = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (mat == null)
            {
                mat = new Material(shader);
                AssetDatabase.CreateAsset(mat, path);
            }
            else
            {
                mat.shader = shader;
            }

            mat.enableInstancing = true;
            if (mat.HasProperty("_BaseColor")) mat.SetColor("_BaseColor", baseColor);
            if (mat.HasProperty("_Color")) mat.SetColor("_Color", baseColor);
            if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", metallic);
            if (mat.HasProperty("_Smoothness")) mat.SetFloat("_Smoothness", smoothness);

            if (transparent && mat.HasProperty("_Surface"))
            {
                mat.SetFloat("_Surface", 1f); // URP Transparent
                mat.SetFloat("_Blend", 0f);
                mat.SetFloat("_ZWrite", 0f);
                mat.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
                mat.renderQueue = (int)RenderQueue.Transparent;
            }

            if (emission.HasValue && mat.HasProperty("_EmissionColor"))
            {
                mat.EnableKeyword("_EMISSION");
                mat.SetColor("_EmissionColor", emission.Value);
            }
            EditorUtility.SetDirty(mat);
            return mat;
        }

        private static void BuildTraumaBayMainScene(VolumeProfile postProfile, List<TraumaCaseSO> caseAssets)
        {
            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

            // Calibrated PBR Material Library (Part 3 Spec)
            Material floorMat = CreateURPMaterial("Assets/Materials/Mat_ERFloor.mat", "Universal Render Pipeline/Lit", new Color(0.08f, 0.11f, 0.15f), null, 0.12f, 0.42f);
            Material wallMat = CreateURPMaterial("Assets/Materials/Mat_ERWall.mat", "Universal Render Pipeline/Lit", new Color(0.11f, 0.15f, 0.20f), null, 0.05f, 0.22f);
            // Brushed Surgical Steel: Metallic 0.88, Roughness 0.26 -> Smoothness 0.74
            Material metalMat = CreateURPMaterial("Assets/Materials/Mat_SurgicalSteel.mat", "Universal Render Pipeline/Lit", new Color(0.76f, 0.80f, 0.84f), null, 0.88f, 0.74f);
            // Antimicrobial Padded Mattress Leather: Metallic 0.0, Roughness 0.58 -> Smoothness 0.42, #1c2430
            Material mattressMat = CreateURPMaterial("Assets/Materials/Mat_MattressLeather.mat", "Universal Render Pipeline/Lit", new Color(0.110f, 0.141f, 0.188f), null, 0.0f, 0.42f);
            // Powder-Coated Crash Cart Red: Metallic 0.22, Roughness 0.34 -> Smoothness 0.66, #b81c24
            Material cartRedMat = CreateURPMaterial("Assets/Materials/Mat_CrashCartRed.mat", "Universal Render Pipeline/Lit", new Color(0.722f, 0.110f, 0.141f), null, 0.22f, 0.66f);
            // Translucent Medical Silicone & PVC: Roughness 0.14 -> Smoothness 0.86, alpha 0.58
            Material siliconeMat = CreateURPMaterial("Assets/Materials/Mat_MedicalSilicone.mat", "Universal Render Pipeline/Lit", new Color(0.84f, 0.94f, 0.98f, 0.58f), null, 0.0f, 0.86f, transparent: true);
            // Sterile Cotton Hospital Drape: Metallic 0.0, Roughness 0.88 -> Smoothness 0.12, #2b647a
            Material gownMat = CreateURPMaterial("Assets/Materials/Mat_PatientGown.mat", "Universal Render Pipeline/Lit", new Color(0.169f, 0.392f, 0.478f), null, 0.0f, 0.12f);
            // ICU Monitor Obsidian Glass Screen: #03080e, Roughness 0.08 -> Smoothness 0.92
            Material monitorScreenMat = CreateURPMaterial("Assets/Materials/Mat_MonitorScreen.mat", "Universal Render Pipeline/Lit", new Color(0.012f, 0.031f, 0.055f), new Color(0.01f, 0.04f, 0.06f), 0.05f, 0.92f);
            Material ecgLineMat = CreateURPMaterial("Assets/Materials/Mat_ECGLine.mat", "Universal Render Pipeline/Unlit", new Color(0.18f, 1.85f, 0.38f));
            Material plethLineMat = CreateURPMaterial("Assets/Materials/Mat_PlethLine.mat", "Universal Render Pipeline/Unlit", new Color(0.12f, 1.60f, 1.85f));
            // Natural Matte Human Skin (#d4a387, Roughness 0.62 -> 0.34 in shock on forehead/sternum)
            Material skinMat = CreateURPMaterial("Assets/Materials/Mat_PatientSkin.mat", "TraumaCraft/URP_PatientSkinCyanosis", new Color(0.831f, 0.639f, 0.529f));
            if (skinMat.HasProperty("_SweatMask")) skinMat.SetFloat("_SweatMask", 0.15f);
            if (skinMat.HasProperty("_LipMask")) skinMat.SetFloat("_LipMask", 0.0f);
            Material sweatSkinMat = CreateURPMaterial("Assets/Materials/Mat_PatientSkinSweat.mat", "TraumaCraft/URP_PatientSkinCyanosis", new Color(0.831f, 0.639f, 0.529f));
            if (sweatSkinMat.HasProperty("_SweatMask")) sweatSkinMat.SetFloat("_SweatMask", 1.0f);
            if (sweatSkinMat.HasProperty("_LipMask")) sweatSkinMat.SetFloat("_LipMask", 0.0f);
            Material lipExtremityMat = CreateURPMaterial("Assets/Materials/Mat_PatientLipsExtremity.mat", "TraumaCraft/URP_PatientSkinCyanosis", new Color(0.710f, 0.482f, 0.439f));
            if (lipExtremityMat.HasProperty("_LipMask")) lipExtremityMat.SetFloat("_LipMask", 1.0f);
            if (lipExtremityMat.HasProperty("_SweatMask")) lipExtremityMat.SetFloat("_SweatMask", 0.1f);
            Material hairMat = CreateURPMaterial("Assets/Materials/Mat_PatientHair.mat", "Universal Render Pipeline/Lit", new Color(0.14f, 0.11f, 0.09f));
            Material scleraMat = CreateURPMaterial("Assets/Materials/Mat_EyeSclera.mat", "Universal Render Pipeline/Lit", new Color(0.95f, 0.97f, 0.99f));
            Material irisMat = CreateURPMaterial("Assets/Materials/Mat_EyeIris.mat", "Universal Render Pipeline/Lit", new Color(0.42f, 0.25f, 0.13f));
            Material pupilMat = CreateURPMaterial("Assets/Materials/Mat_EyePupil.mat", "Universal Render Pipeline/Unlit", new Color(0.02f, 0.02f, 0.03f));
            Material clinicalPlasticMat = CreateURPMaterial("Assets/Materials/Mat_ClinicalPlastic.mat", "Universal Render Pipeline/Lit", new Color(0.88f, 0.92f, 0.96f));
            Material xrayInternalMat = CreateURPMaterial("Assets/Materials/Mat_XRayInternal.mat", "TraumaCraft/URP_XRayScanner", new Color(0.16f, 0.94f, 1.0f));
            Material xrayMaskMat = CreateURPMaterial("Assets/Materials/Mat_XRayScannerMask.mat", "TraumaCraft/URP_XRayScannerMask", new Color(0.015f, 0.12f, 0.20f, 0.56f));
            Material bloodWoundMat = CreateURPMaterial("Assets/Materials/Mat_ArterialBloodWound.mat", "TraumaCraft/URP_ArterialBloodWound", new Color(0.420f, 0.020f, 0.043f));
            Material lampConeMat = CreateURPMaterial("Assets/Materials/Mat_VolumetricLampCone.mat", "TraumaCraft/URP_VolumetricLampCone", new Color(0.94f, 0.98f, 1.0f, 1f));
            Material lampLedMat = CreateURPMaterial("Assets/Materials/Mat_SurgicalLampLED.mat", "Universal Render Pipeline/Lit", Color.white, new Color(1.8f, 1.92f, 2.0f), 0.1f, 0.8f);
            Material emergencyRedGlow = CreateURPMaterial("Assets/Materials/Mat_EmergencyRedGlow.mat", "Universal Render Pipeline/Lit", new Color(0.42f, 0.85f, 0.92f), new Color(0.55f, 1.15f, 1.25f), 0.1f, 0.6f);

            // 1. Cinematic 3-Point + Emergency Trauma Bay Lighting & IBL Reflection Probe
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.620f, 0.773f, 0.910f) * 0.45f;     // #9ec5e8 7200K Cool Steel-Blue
            RenderSettings.ambientEquatorColor = new Color(0.28f, 0.36f, 0.45f) * 0.40f;
            RenderSettings.ambientGroundColor = new Color(0.082f, 0.110f, 0.149f) * 0.45f; // #151c26

            GameObject postVolGO = new GameObject("GlobalPostProcessVolume");
            Volume postVol = postVolGO.AddComponent<Volume>();
            postVol.isGlobal = true;
            postVol.profile = postProfile;

            // Cool Ambient Hallway Fill (7200K)
            GameObject ambLightGO = new GameObject("ER_CoolHallwayFillLight");
            Light dirLight = ambLightGO.AddComponent<Light>();
            dirLight.type = LightType.Directional;
            dirLight.intensity = 0.45f;
            dirLight.color = new Color(0.620f, 0.773f, 0.910f);
            ambLightGO.transform.rotation = Quaternion.Euler(48f, -35f, 0f);

            // Primary Key Light — Overhead Surgical LED Lamp (5600K Pure Clinical White, 48 deg)
            GameObject surgLampRoot = new GameObject("OverheadSurgicalLamp");
            surgLampRoot.transform.position = new Vector3(0f, 3.05f, 0f);
            CreatePrimitive("LampDome", PrimitiveType.Cylinder, new Vector3(0f, 0.12f, 0f), new Vector3(0.76f, 0.06f, 0.76f), metalMat, surgLampRoot.transform);
            CreatePrimitive("LampLEDPod", PrimitiveType.Cylinder, new Vector3(0f, 0.05f, 0f), new Vector3(0.62f, 0.02f, 0.62f), lampLedMat, surgLampRoot.transform);

            GameObject spotGO = new GameObject("SurgicalKeySpotLight");
            spotGO.transform.SetParent(surgLampRoot.transform, false);
            spotGO.transform.localRotation = Quaternion.Euler(90f, 0f, 0f);
            Light spotLight = spotGO.AddComponent<Light>();
            spotLight.type = LightType.Spot;
            spotLight.range = 8.5f;
            spotLight.spotAngle = 48f;
            spotLight.innerSpotAngle = 28f;
            spotLight.intensity = 22f;
            spotLight.color = new Color(0.97f, 0.99f, 1.0f); // 5600K clinical white
            spotLight.shadows = LightShadows.Soft;
            spotLight.shadowResolution = LightShadowResolution.High;

            // Subtle Volumetric Light Cone beneath lamp dome (additive Fresnel fade-out)
            GameObject volCone = CreatePrimitive("VolumetricLightCone", PrimitiveType.Cylinder, new Vector3(0f, -1.02f, 0f), new Vector3(1.55f, 1.02f, 1.55f), lampConeMat, surgLampRoot.transform);
            Object.DestroyImmediate(volCone.GetComponent<Collider>());

            // Dynamic Emergency Rim Light ("CODE BLUE / TRAUMA" Red Accent behind headwall rail)
            GameObject redStrip = GameObject.CreatePrimitive(PrimitiveType.Cube);
            redStrip.name = "EmergencyTraumaLightStrip";
            redStrip.transform.position = new Vector3(0f, 2.75f, 2.18f);
            redStrip.transform.localScale = new Vector3(3.8f, 0.06f, 0.06f);
            redStrip.GetComponent<Renderer>().sharedMaterial = emergencyRedGlow;

            GameObject emergRimGO = new GameObject("EmergencyRimPointLight");
            emergRimGO.transform.position = new Vector3(0f, 2.55f, 1.85f);
            Light emergRimLight = emergRimGO.AddComponent<Light>();
            emergRimLight.type = LightType.Point;
            emergRimLight.range = 6.5f;
            emergRimLight.intensity = 0.40f;
            emergRimLight.color = new Color(0.42f, 0.85f, 0.92f);

            // Cool Clinical Rim Light on Patient Rig (crisp cyan-steel silhouette separation)
            GameObject clinicalRimGO = new GameObject("Patient_CoolClinicalRimLight");
            clinicalRimGO.transform.position = new Vector3(-2.1f, 2.35f, 1.85f);
            clinicalRimGO.transform.rotation = Quaternion.LookRotation((new Vector3(0f, 1.0f, 0f) - clinicalRimGO.transform.position).normalized);
            Light clinicalRimLight = clinicalRimGO.AddComponent<Light>();
            clinicalRimLight.type = LightType.Directional;
            clinicalRimLight.intensity = 1.35f;
            clinicalRimLight.color = new Color(0.392f, 0.886f, 1.0f);

            // Hospital Room Reflection Probe (IBL for surgical steel, IV pole, monitor glass)
            GameObject probeGO = new GameObject("TraumaBay_ReflectionProbe");
            probeGO.transform.position = new Vector3(0f, 1.85f, 0f);
            ReflectionProbe reflProbe = probeGO.AddComponent<ReflectionProbe>();
            reflProbe.mode = ReflectionProbeMode.Realtime;
            reflProbe.refreshMode = ReflectionProbeRefreshMode.OnAwake;
            reflProbe.size = new Vector3(10f, 5f, 8f);
            reflProbe.resolution = 256;
            reflProbe.intensity = 1.05f;

            // 2. Room Geometry
            CreatePrimitive("ER_Floor", PrimitiveType.Cube, new Vector3(0f, -0.05f, 0f), new Vector3(8f, 0.1f, 6f), floorMat);
            CreatePrimitive("ER_BackWall", PrimitiveType.Cube, new Vector3(0f, 1.8f, 2.3f), new Vector3(8f, 3.8f, 0.15f), wallMat);

            // 3. Operating Table + Antimicrobial Padded Leather Mattress + Chrome IV Pole
            GameObject tableRoot = new GameObject("OperatingTable");
            CreatePrimitive("TableBase", PrimitiveType.Cylinder, new Vector3(0f, 0.42f, 0f), new Vector3(0.45f, 0.42f, 0.45f), metalMat, tableRoot.transform);
            CreatePrimitive("TableSteelFrame", PrimitiveType.Cube, new Vector3(0f, 0.84f, 0f), new Vector3(2.14f, 0.08f, 0.84f), metalMat, tableRoot.transform);
            CreatePrimitive("AntimicrobialMattress", PrimitiveType.Cube, new Vector3(0f, 0.91f, 0f), new Vector3(2.06f, 0.07f, 0.78f), mattressMat, tableRoot.transform);

            // Chrome IV Pole & Translucent IV Saline Bag
            GameObject ivPoleRoot = new GameObject("IVPole_Assembly");
            ivPoleRoot.transform.position = new Vector3(-0.92f, 0f, -0.68f);
            CreatePrimitive("IVPole_Base", PrimitiveType.Cylinder, new Vector3(0f, 0.04f, 0f), new Vector3(0.44f, 0.04f, 0.44f), metalMat, ivPoleRoot.transform);
            CreatePrimitive("IVPole_Shaft", PrimitiveType.Cylinder, new Vector3(0f, 1.12f, 0f), new Vector3(0.032f, 1.12f, 0.032f), metalMat, ivPoleRoot.transform);
            CreatePrimitive("IVBag_Saline", PrimitiveType.Capsule, new Vector3(0.14f, 1.98f, 0f), new Vector3(0.11f, 0.15f, 0.06f), siliconeMat, ivPoleRoot.transform);

            // 4. Realistic Sculpted 3D Human Patient Rig + Internal X-Ray Anatomy + 9 Clinical Sockets
            PatientBodyRig patientRig = ProceduralPatientMeshBuilder.BuildRealisticPatient(
                skinMat, sweatSkinMat, lipExtremityMat, gownMat, xrayInternalMat,
                hairMat, scleraMat, irisMat, pupilMat, bloodWoundMat, clinicalPlasticMat, emergencyRedGlow);
            GameObject patientRoot = patientRig.gameObject;
            GameObject torso = patientRig.ThoraxRoot.gameObject;
            GameObject collapsedLung = patientRig.OrganLungRight.gameObject;
            GameObject splenicBleed = patientRig.OrganSpleen.gameObject;

            // Trauma Sockets & 3D Tool Visuals snapped directly to PatientBodyRig anatomical sockets
            GameObject sternumTarget = patientRig.Socket_Sternum_CPR.gameObject;
            GameObject secondICSTarget = patientRig.Socket_2ndICS_Needle.gameObject;

            GameObject needleVisual = CreatePrimitive("InsertedChestNeedle_3D", PrimitiveType.Cylinder, new Vector3(0f, 0.05f, 0f), new Vector3(0.012f, 0.06f, 0.012f), metalMat, patientRig.Socket_2ndICS_Needle);
            needleVisual.SetActive(false);

            GameObject tourniquetVisual = CreatePrimitive("AppliedTourniquet_3D", PrimitiveType.Cylinder, new Vector3(-0.07f, -0.072f, 0f), new Vector3(0.17f, 0.035f, 0.17f), cartRedMat, patientRig.Socket_RightThigh_Bleed);
            tourniquetVisual.transform.localRotation = Quaternion.Euler(0f, 0f, 90f);
            tourniquetVisual.SetActive(false);

            GameObject ambuVisual = CreatePrimitive("AmbuBag_3D", PrimitiveType.Sphere, new Vector3(-0.05f, 0.10f, 0f), new Vector3(0.16f, 0.11f, 0.11f), siliconeMat, patientRig.Socket_Airway_Mouth);
            ambuVisual.SetActive(false);

            GameObject etTubeVisual = CreatePrimitive("EndotrachealTube_3D", PrimitiveType.Cylinder, new Vector3(-0.01f, 0.055f, 0f), new Vector3(0.018f, 0.09f, 0.018f), siliconeMat, patientRig.Socket_Airway_Mouth);
            etTubeVisual.SetActive(false);

            GameObject clampVisual = CreatePrimitive("SurgicalClamp_3D", PrimitiveType.Cube, new Vector3(0f, 0.055f, 0f), new Vector3(0.035f, 0.12f, 0.035f), metalMat, patientRig.Socket_Abdomen_Spleen);
            clampVisual.SetActive(false);

            // Blood Spray & Air Hiss Particle Systems attached to exact anatomical sockets
            ParticleSystem bloodParticles = CreateSimpleParticles("VFX_ArterialBloodSpray", patientRig.Socket_RightThigh_Bleed, new Vector3(0f, 0.01f, 0f), new Color(0.75f, 0.02f, 0.02f), loop: true);
            ParticleSystem airHissParticles = CreateSimpleParticles("VFX_NeedleAirHiss", patientRig.Socket_2ndICS_Needle, new Vector3(0f, 0.10f, 0f), new Color(0.8f, 0.95f, 1f, 0.7f), loop: false);
            ParticleSystem electricArcParticles = CreateSimpleParticles("VFX_DefibElectricArc", patientRig.Socket_Sternum_CPR, new Vector3(0f, 0.04f, 0f), new Color(0.35f, 0.85f, 1f, 1f), loop: false);

            // 5. Crash Cart & 3D Defibrillator Paddles
            GameObject crashCart = new GameObject("CrashCart_SideTable");
            crashCart.transform.position = new Vector3(-1.35f, 0.45f, 0.55f);
            CreatePrimitive("CartBody", PrimitiveType.Cube, Vector3.zero, new Vector3(0.65f, 0.90f, 0.50f), cartRedMat, crashCart.transform);

            GameObject leftDock = new GameObject("LeftPaddleDock");
            leftDock.transform.SetParent(crashCart.transform, false);
            leftDock.transform.localPosition = new Vector3(-0.14f, 0.52f, 0f);

            GameObject rightDock = new GameObject("RightPaddleDock");
            rightDock.transform.SetParent(crashCart.transform, false);
            rightDock.transform.localPosition = new Vector3(0.14f, 0.52f, 0f);

            GameObject chestLeftSocket = patientRig.Socket_Defib_LeftApex.gameObject;
            GameObject chestRightSocket = patientRig.Socket_Defib_RightSternum.gameObject;

            GameObject leftPaddle = CreatePrimitive("DefibPaddle_Left", PrimitiveType.Cube, leftDock.transform.position, new Vector3(0.11f, 0.08f, 0.14f), metalMat);
            GameObject rightPaddle = CreatePrimitive("DefibPaddle_Right", PrimitiveType.Cube, rightDock.transform.position, new Vector3(0.11f, 0.08f, 0.14f), metalMat);

            LineRenderer arcLine = new GameObject("VFX_DefibArcLine").AddComponent<LineRenderer>();
            arcLine.startWidth = 0.018f;
            arcLine.endWidth = 0.018f;
            arcLine.sharedMaterial = plethLineMat;
            arcLine.enabled = false;

            // 6. Handheld 3D X-Ray / Ultrasound Scanner Tablet
            GameObject scannerRoot = new GameObject("Handheld_XRayScanner_3D");
            scannerRoot.transform.position = new Vector3(0f, 1.32f, 0f);
            CreatePrimitive("ScannerFrame", PrimitiveType.Cube, Vector3.zero, new Vector3(0.42f, 0.025f, 0.32f), metalMat, scannerRoot.transform);
            GameObject scannerGlass = CreatePrimitive("ScannerStencilWindow", PrimitiveType.Quad, new Vector3(0f, 0.015f, 0f), new Vector3(0.36f, 0.26f, 1f), xrayMaskMat, scannerRoot.transform);
            scannerGlass.transform.localRotation = Quaternion.Euler(90f, 0f, 0f);
            scannerRoot.SetActive(false);

            // 7. Wall-Mounted 3D ICU Vital Monitor
            GameObject monitorRoot = new GameObject("WallMounted_ICUVitalMonitor");
            monitorRoot.transform.position = new Vector3(1.35f, 1.72f, 1.45f);
            monitorRoot.transform.rotation = Quaternion.Euler(0f, -25f, 0f);

            GameObject bezel = CreatePrimitive("MonitorBezel", PrimitiveType.Cube, Vector3.zero, new Vector3(1.75f, 1.12f, 0.10f), metalMat, monitorRoot.transform);
            CreatePrimitive("MonitorScreenBG", PrimitiveType.Quad, new Vector3(0f, 0f, -0.055f), new Vector3(1.62f, 0.98f, 1f), monitorScreenMat, monitorRoot.transform);

            GameObject scanBar = CreatePrimitive("MonitorScanBar", PrimitiveType.Quad, new Vector3(0f, 0f, -0.062f), new Vector3(0.04f, 0.85f, 1f), monitorScreenMat, monitorRoot.transform);

            LineRenderer ecgLine = new GameObject("ECG_LineRenderer").AddComponent<LineRenderer>();
            ecgLine.transform.SetParent(monitorRoot.transform, false);
            ecgLine.transform.localPosition = new Vector3(-0.16f, 0f, -0.06f);
            ecgLine.startWidth = 0.014f;
            ecgLine.endWidth = 0.014f;
            ecgLine.sharedMaterial = ecgLineMat;

            LineRenderer plethLine = new GameObject("Pleth_LineRenderer").AddComponent<LineRenderer>();
            plethLine.transform.SetParent(monitorRoot.transform, false);
            plethLine.transform.localPosition = new Vector3(-0.16f, 0f, -0.06f);
            plethLine.startWidth = 0.012f;
            plethLine.endWidth = 0.012f;
            plethLine.sharedMaterial = plethLineMat;

            // World-Space Canvas on Monitor for Crisp TMP Readouts
            Canvas monitorCanvas = new GameObject("MonitorReadoutsCanvas").AddComponent<Canvas>();
            monitorCanvas.renderMode = RenderMode.WorldSpace;
            monitorCanvas.transform.SetParent(monitorRoot.transform, false);
            monitorCanvas.transform.localPosition = new Vector3(0.56f, 0f, -0.062f);
            monitorCanvas.transform.localScale = Vector3.one * 0.0022f;
            RectTransform mRect = monitorCanvas.GetComponent<RectTransform>();
            mRect.sizeDelta = new Vector2(220f, 420f);

            TMP_Text hrTmp = CreateTMP("HR_Readout", monitorCanvas.transform, "78", 58, new Color(0.18f, 1f, 0.35f), new Vector2(0, 150));
            TMP_Text nibpTmp = CreateTMP("NIBP_Readout", monitorCanvas.transform, "120/80", 38, Color.white, new Vector2(0, 70));
            TMP_Text spo2Tmp = CreateTMP("SpO2_Readout", monitorCanvas.transform, "98%", 46, new Color(0.1f, 0.92f, 1f), new Vector2(0, -10));
            TMP_Text rrTmp = CreateTMP("RR_Readout", monitorCanvas.transform, "16", 38, new Color(1f, 0.92f, 0.22f), new Vector2(0, -80));
            TMP_Text rhythmTmp = CreateTMP("Rhythm_Readout", monitorCanvas.transform, "NORMAL SINUS", 22, new Color(0.35f, 1f, 0.55f), new Vector2(0, -140));
            TMP_Text brainTmp = CreateTMP("BrainO2_Readout", monitorCanvas.transform, "BRAIN O2: 100%", 20, new Color(0.55f, 0.95f, 1f), new Vector2(0, -180));

            // 8. Main Camera & ERCameraController
            GameObject camGO = new GameObject("Main Camera");
            camGO.tag = "MainCamera";
            Camera cam = camGO.AddComponent<Camera>();
            camGO.AddComponent<AudioListener>();
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.05f, 0.07f, 0.10f);
            UniversalAdditionalCameraData urpCamData = camGO.AddComponent<UniversalAdditionalCameraData>();
            urpCamData.renderPostProcessing = true;

            ERCameraController camCtrl = camGO.AddComponent<ERCameraController>();
            camCtrl.TargetCamera = cam;

            // 9. Core Simulation Systems GameObject
            GameObject simRoot = new GameObject("TraumaCraft_SimulationSystems");
            PhysiologyEngine physiology = simRoot.AddComponent<PhysiologyEngine>();
            PharmacologySystem pharmacology = simRoot.AddComponent<PharmacologySystem>();
            MedicalAudioHaptics audioHaptics = simRoot.AddComponent<MedicalAudioHaptics>();
            VitalMonitorUI vitalMonitor = monitorRoot.AddComponent<VitalMonitorUI>();
            CPRMinigameController cpr = simRoot.AddComponent<CPRMinigameController>();
            DefibrillatorController defib = simRoot.AddComponent<DefibrillatorController>();
            BleedingControlTool bleedTool = simRoot.AddComponent<BleedingControlTool>();
            AirwayTool airwayTool = simRoot.AddComponent<AirwayTool>();
            ThoracostomyTool needleTool = simRoot.AddComponent<ThoracostomyTool>();
            SurgicalClampTool clampTool = simRoot.AddComponent<SurgicalClampTool>();
            DiagnosticScanner scanner = simRoot.AddComponent<DiagnosticScanner>();
            MedicalToolManager toolMgr = simRoot.AddComponent<MedicalToolManager>();
            ProgressionAndStoreManager progression = simRoot.AddComponent<ProgressionAndStoreManager>();
            CaseManager caseMgr = simRoot.AddComponent<CaseManager>();
            TraumaBayLightingController lightingCtrl = simRoot.AddComponent<TraumaBayLightingController>();

            // Build Part 2 Realistic Trauma Bay Environment, Live Cables, IV Stand & CrashCart_Pro
            TraumaBayEnvironmentBuilder.BuiltEnvironmentRefs envRefs = TraumaBayEnvironmentBuilder.BuildDetailedTraumaBayProps(
                floorMat, wallMat, metalMat, mattressMat, cartRedMat, siliconeMat,
                clinicalPlasticMat, lampLedMat, emergencyRedGlow,
                patientRig, monitorRoot.transform, crashCart.transform, surgLampRoot.transform);

            TraumaBayEnvironmentController envCtrl = simRoot.AddComponent<TraumaBayEnvironmentController>();
            envCtrl.Physiology = physiology;
            envCtrl.Pharmacology = pharmacology;
            envCtrl.SalineFillPivot = envRefs.SalineFillPivot;
            envCtrl.BloodFillPivot = envRefs.BloodFillPivot;
            envCtrl.SalineDroplet = envRefs.SalineDroplet;
            envCtrl.BloodDroplet = envRefs.BloodDroplet;
            envCtrl.O2FlowmeterBall = envRefs.O2FlowmeterBall;
            envCtrl.CodeBlueStripRenderer = redStrip.GetComponent<Renderer>();
            envCtrl.CodeBluePointLight = emergRimLight;
            envCtrl.MonitorAlarmBarRenderer = envRefs.MonitorAlarmBarRenderer;
            envCtrl.LampHeadPivot = envRefs.LampHeadPivot;
            envCtrl.LeftPaddleCord = envRefs.LeftPaddleCord;
            envCtrl.RightPaddleCord = envRefs.RightPaddleCord;
            envCtrl.LeftCordOrigin = envRefs.LeftCordOrigin;
            envCtrl.RightCordOrigin = envRefs.RightCordOrigin;
            envCtrl.LeftPaddleTransform = leftPaddle.transform;
            envCtrl.RightPaddleTransform = rightPaddle.transform;

            // Wire PhysiologyEngine, PatientBodyRig & Dynamic Trauma Bay Lighting
            physiology.Pharmacology = pharmacology;
            physiology.PatientRig = patientRig;
            patientRig.Physiology = physiology;
            physiology.PatientSkinRenderers = patientRig.BodySkinRenderers;
            physiology.PatientLipNailRenderers = patientRig.LipAndFingertipRenderers;
            physiology.PatientChestTransform = null; // Driven with anatomical precision by PatientBodyRig
            physiology.PostProcessVolume = postVol;

            lightingCtrl.Physiology = physiology;
            lightingCtrl.EmergencyRimPointLight = emergRimLight;
            lightingCtrl.EmergencyStripRenderer = redStrip.GetComponent<Renderer>();
            lightingCtrl.OverheadSurgicalSpotLight = spotLight;
            lightingCtrl.CoolClinicalRimLight = clinicalRimLight;

            // Wire Audio & VitalMonitor
            audioHaptics.Physiology = physiology;
            vitalMonitor.Physiology = physiology;
            vitalMonitor.ECGLineRenderer = ecgLine;
            vitalMonitor.PlethLineRenderer = plethLine;
            vitalMonitor.ScanBarTransform = scanBar.transform;
            vitalMonitor.TraceWidth = 1.10f;
            vitalMonitor.HRText = hrTmp;
            vitalMonitor.NIBPText = nibpTmp;
            vitalMonitor.SpO2Text = spo2Tmp;
            vitalMonitor.RRText = rrTmp;
            vitalMonitor.RhythmLabelText = rhythmTmp;
            vitalMonitor.BrainHealthText = brainTmp;
            vitalMonitor.MonitorBezelAlarmRenderer = bezel.GetComponent<Renderer>();

            // Wire Tools
            cpr.Physiology = physiology;
            cpr.AudioHaptics = audioHaptics;
            cpr.CameraController = camCtrl;
            cpr.SternumTarget = sternumTarget.transform;
            cpr.MainCamera = cam;

            defib.Physiology = physiology;
            defib.AudioHaptics = audioHaptics;
            defib.CameraController = camCtrl;
            defib.LeftPaddle = leftPaddle.transform;
            defib.RightPaddle = rightPaddle.transform;
            defib.LeftPaddleDock = leftDock.transform;
            defib.RightPaddleDock = rightDock.transform;
            defib.ChestLeftPadSocket = chestLeftSocket.transform;
            defib.ChestRightPadSocket = chestRightSocket.transform;
            defib.PatientBodyRoot = patientRoot.transform;
            defib.PatientRig = patientRig;
            defib.ElectricArcParticles = electricArcParticles;
            defib.ElectricArcLine = arcLine;

            bleedTool.Physiology = physiology;
            bleedTool.AudioHaptics = audioHaptics;
            bleedTool.ArterialBloodSpray = bloodParticles;
            bleedTool.Tourniquet3DVisual = tourniquetVisual;

            airwayTool.Physiology = physiology;
            airwayTool.AudioHaptics = audioHaptics;
            airwayTool.AmbuBag3DVisual = ambuVisual;
            airwayTool.EndotrachealTube3DVisual = etTubeVisual;

            needleTool.Physiology = physiology;
            needleTool.AudioHaptics = audioHaptics;
            needleTool.SecondICSTarget = secondICSTarget.transform;
            needleTool.InsertedNeedle3DVisual = needleVisual;
            needleTool.AirHissParticles = airHissParticles;
            needleTool.MainCamera = cam;

            clampTool.Physiology = physiology;
            clampTool.AudioHaptics = audioHaptics;
            clampTool.Clamp3DVisual = clampVisual;

            scanner.Physiology = physiology;
            scanner.AudioHaptics = audioHaptics;
            scanner.MainCamera = cam;
            scanner.ScannerTabletRoot = scannerRoot.transform;
            scanner.PatientScanBoundsCenter = torso.transform;
            scanner.CollapsedLungMarker = collapsedLung.transform;
            scanner.CollapsedLungRenderer = collapsedLung.GetComponent<Renderer>();
            scanner.SplenicBleedMarker = splenicBleed.transform;
            scanner.SplenicBleedRenderer = splenicBleed.GetComponent<Renderer>();

            camCtrl.DiagnosticScanner = scanner;

            toolMgr.Physiology = physiology;
            toolMgr.AudioHaptics = audioHaptics;
            toolMgr.CameraController = camCtrl;
            toolMgr.BleedingTool = bleedTool;
            toolMgr.AirwayTool = airwayTool;
            toolMgr.ThoracostomyTool = needleTool;
            toolMgr.SurgicalClampTool = clampTool;
            toolMgr.CPRController = cpr;
            toolMgr.DefibController = defib;
            toolMgr.ScannerTool = scanner;

            caseMgr.Physiology = physiology;
            caseMgr.Pharmacology = pharmacology;
            caseMgr.ToolManager = toolMgr;
            caseMgr.Progression = progression;

            // 9B. Part 4 Visceral Medical VFX & End-State Polish Systems
            Material wetBloodPoolMat = CreateURPMaterial("Assets/Materials/Mat_WetBloodPool.mat", "Universal Render Pipeline/Lit", new Color(0.32f, 0.01f, 0.02f, 0.96f));
            if (wetBloodPoolMat.HasProperty("_Smoothness")) wetBloodPoolMat.SetFloat("_Smoothness", 0.92f);

            Material gelPadMat = CreateURPMaterial("Assets/Materials/Mat_ConductiveGelPad.mat", "Universal Render Pipeline/Lit", new Color(0.12f, 0.58f, 0.95f, 0.85f), new Color(0.1f, 0.45f, 0.85f));
            Material cprRingMat = CreateURPMaterial("Assets/Materials/Mat_CPRDiegeticRing.mat", "Universal Render Pipeline/Unlit", new Color(0.2f, 0.95f, 0.55f, 0.9f), new Color(0.2f, 1.6f, 0.65f));
            Material ivFluidMat = CreateURPMaterial("Assets/Materials/Mat_IVFluidPulse.mat", "Universal Render Pipeline/Lit", new Color(0.55f, 0.90f, 1f, 0.85f), new Color(0.25f, 0.65f, 0.9f));

            // 1. BleedingVFX (Glossy wound decal, spreading blood pool, windlass rod)
            BleedingVFX bleedingVFX = simRoot.AddComponent<BleedingVFX>();
            bleedingVFX.Physiology = physiology;
            bleedingVFX.AudioHaptics = audioHaptics;
            bleedingVFX.ArterialSpurtParticles = bloodParticles;
            GameObject woundDecal = CreatePrimitive("WoundDecal_RightThigh", PrimitiveType.Cylinder, new Vector3(0f, 0.004f, 0f), new Vector3(0.085f, 0.004f, 0.036f), wetBloodPoolMat, patientRig.Socket_RightThigh_Bleed);
            Object.DestroyImmediate(woundDecal.GetComponent<Collider>());
            GameObject bloodPool = CreatePrimitive("BloodPool_OperatingTable", PrimitiveType.Cylinder, new Vector3(0.52f, 0.948f, 0.14f), new Vector3(0.05f, 0.004f, 0.05f), wetBloodPoolMat);
            Object.DestroyImmediate(bloodPool.GetComponent<Collider>());
            GameObject windlassRod = CreatePrimitive("Tourniquet_WindlassRod", PrimitiveType.Cube, new Vector3(0f, 0.095f, 0f), new Vector3(0.018f, 0.018f, 0.12f), metalMat, tourniquetVisual.transform);
            bleedingVFX.WoundDecalMesh = woundDecal;
            bleedingVFX.BloodPoolDecal = bloodPool.transform;
            bleedingVFX.TourniquetStrapTransform = tourniquetVisual.transform;
            bleedingVFX.WindlassRodTransform = windlassRod.transform;
            bleedTool.BleedingVFX = bleedingVFX;

            // 2. DefibVFX (Gel pads, static sparks, 3 HDR arc branches, gel smoke, camera shake)
            DefibVFX defibVFX = simRoot.AddComponent<DefibVFX>();
            defibVFX.DefibController = defib;
            defibVFX.Physiology = physiology;
            defibVFX.CameraController = camCtrl;
            defibVFX.AudioHaptics = audioHaptics;
            GameObject leftGelPad = CreatePrimitive("GelPad_LeftApex", PrimitiveType.Cube, new Vector3(0f, 0.006f, 0f), new Vector3(0.12f, 0.008f, 0.15f), gelPadMat, patientRig.Socket_Defib_LeftApex);
            GameObject rightGelPad = CreatePrimitive("GelPad_RightSternum", PrimitiveType.Cube, new Vector3(0f, 0.006f, 0f), new Vector3(0.12f, 0.008f, 0.15f), gelPadMat, patientRig.Socket_Defib_RightSternum);
            leftGelPad.SetActive(false);
            rightGelPad.SetActive(false);
            defibVFX.LeftGelPadVisual = leftGelPad;
            defibVFX.RightGelPadVisual = rightGelPad;
            defibVFX.StaticChargeSparks = CreateSimpleParticles("VFX_DefibStaticSparks", patientRig.Socket_Sternum_CPR, new Vector3(0f, 0.03f, 0f), new Color(0.55f, 0.95f, 1f, 0.9f), loop: false);
            defibVFX.ImpactSparkShower = electricArcParticles;
            defibVFX.LeftGelSmoke = CreateSimpleParticles("VFX_LeftGelSmoke", patientRig.Socket_Defib_LeftApex, new Vector3(0f, 0.02f, 0f), new Color(0.88f, 0.94f, 1f, 0.45f), loop: false);
            defibVFX.RightGelSmoke = CreateSimpleParticles("VFX_RightGelSmoke", patientRig.Socket_Defib_RightSternum, new Vector3(0f, 0.02f, 0f), new Color(0.88f, 0.94f, 1f, 0.45f), loop: false);
            LineRenderer[] arcBranches = new LineRenderer[3];
            arcBranches[0] = arcLine;
            for (int b = 1; b < 3; b++)
            {
                LineRenderer br = new GameObject($"VFX_DefibArcBranch_{b}").AddComponent<LineRenderer>();
                br.startWidth = 0.011f;
                br.endWidth = 0.008f;
                br.sharedMaterial = plethLineMat;
                br.enabled = false;
                arcBranches[b] = br;
            }
            defibVFX.ArcBranches = arcBranches;

            // 3. ThoracostomyVFX (45-particle mist jet + lung re-expansion)
            ThoracostomyVFX thoracostomyVFX = simRoot.AddComponent<ThoracostomyVFX>();
            thoracostomyVFX.ThoracostomyTool = needleTool;
            thoracostomyVFX.Physiology = physiology;
            thoracostomyVFX.AirMistJet = airHissParticles;
            thoracostomyVFX.RightLungXRayTransform = collapsedLung.transform;

            // 4. AirwayVFX (Ambu O2 mist + ET pilot cuff + condensation fog)
            AirwayVFX airwayVFX = simRoot.AddComponent<AirwayVFX>();
            airwayVFX.AirwayTool = airwayTool;
            airwayVFX.Physiology = physiology;
            airwayVFX.OxygenMistShimmer = CreateSimpleParticles("VFX_AmbuOxygenMist", patientRig.Socket_Airway_Mouth, new Vector3(0f, 0.04f, 0f), new Color(0.4f, 0.92f, 1f, 0.65f), loop: false);
            GameObject pilotCuff = CreatePrimitive("ETTube_PilotCuff", PrimitiveType.Sphere, new Vector3(0.03f, 0.08f, 0.02f), Vector3.one * 0.022f, gelPadMat, etTubeVisual.transform);
            pilotCuff.SetActive(false);
            GameObject condFog = CreatePrimitive("ETTube_CondensationFog", PrimitiveType.Cylinder, new Vector3(0f, 0.02f, 0f), new Vector3(0.014f, 0.05f, 0.014f), siliconeMat, etTubeVisual.transform);
            airwayVFX.PilotCuffVisual = pilotCuff.transform;
            airwayVFX.CondensationFogRenderer = condFog.GetComponent<Renderer>();

            // 5. CPRVFX (3D Diegetic Sternum Target Ring + 110 BPM pulse + shockwave ripple)
            CPRVFX cprVFX = simRoot.AddComponent<CPRVFX>();
            cprVFX.CPRController = cpr;
            GameObject diegeticTarget = CreatePrimitive("CPR_DiegeticTargetRing", PrimitiveType.Cylinder, new Vector3(0f, 0.015f, 0f), new Vector3(0.11f, 0.002f, 0.11f), cprRingMat, patientRig.Socket_Sternum_CPR);
            Object.DestroyImmediate(diegeticTarget.GetComponent<Collider>());
            GameObject diegeticPulse = CreatePrimitive("CPR_DiegeticPulseRing", PrimitiveType.Cylinder, new Vector3(0f, 0.018f, 0f), new Vector3(0.14f, 0.0015f, 0.14f), cprRingMat, patientRig.Socket_Sternum_CPR);
            Object.DestroyImmediate(diegeticPulse.GetComponent<Collider>());
            GameObject recoilWave = CreatePrimitive("CPR_RecoilShockwaveRing", PrimitiveType.Cylinder, new Vector3(0f, 0.021f, 0f), new Vector3(0.12f, 0.0015f, 0.12f), cprRingMat, patientRig.Socket_Sternum_CPR);
            Object.DestroyImmediate(recoilWave.GetComponent<Collider>());
            cprVFX.DiegeticTargetRing = diegeticTarget.transform;
            cprVFX.DiegeticPulseRing = diegeticPulse.transform;
            cprVFX.RecoilShockwaveRing = recoilWave.transform;
            cprVFX.TargetRingRenderer = diegeticTarget.GetComponent<Renderer>();
            cprVFX.ShockwaveRenderer = recoilWave.GetComponent<Renderer>();

            // 6. PharmacologyVFX (IV Drip Chamber, Tubing Pulse, 3D Syringe Bolus)
            PharmacologyVFX pharmVFX = simRoot.AddComponent<PharmacologyVFX>();
            pharmVFX.Pharmacology = pharmacology;
            pharmVFX.AudioHaptics = audioHaptics;
            GameObject ivLiquid = CreatePrimitive("IVBag_LiquidLevel", PrimitiveType.Capsule, new Vector3(0.14f, 1.97f, 0f), new Vector3(0.095f, 0.12f, 0.048f), ivFluidMat, ivPoleRoot.transform);
            GameObject ivDroplet = CreatePrimitive("IVDrip_Droplet", PrimitiveType.Sphere, new Vector3(0.14f, 1.78f, 0f), Vector3.one * 0.016f, ivFluidMat, ivPoleRoot.transform);
            GameObject ivTube = CreatePrimitive("IVTubing_Line", PrimitiveType.Cylinder, new Vector3(0.32f, 1.38f, 0.14f), new Vector3(0.010f, 0.48f, 0.010f), ivFluidMat, ivPoleRoot.transform);
            ivTube.transform.localRotation = Quaternion.Euler(20f, 0f, -24f);
            GameObject syringe3D = CreatePrimitive("IV_SyringeBolus3D", PrimitiveType.Cylinder, new Vector3(0f, 0.08f, 0f), new Vector3(0.016f, 0.055f, 0.016f), ivFluidMat, patientRig.Socket_LeftArm_IV);
            pharmVFX.IVBagLiquidTransform = ivLiquid.transform;
            pharmVFX.IVBagLiquidRenderer = ivLiquid.GetComponent<Renderer>();
            pharmVFX.IVDripDroplet = ivDroplet.transform;
            pharmVFX.IVTubingPulseRenderer = ivTube.GetComponent<Renderer>();
            pharmVFX.SyringeVisualRoot = syringe3D.transform;
            pharmVFX.SyringeLiquidRenderer = syringe3D.GetComponent<Renderer>();

            // 7. EndStatePolishController (Win Emerald Fade + Flatline 20% Lamp Dim)
            EndStatePolishController endPolish = simRoot.AddComponent<EndStatePolishController>();
            endPolish.CaseManager = caseMgr;
            endPolish.Physiology = physiology;
            endPolish.AudioHaptics = audioHaptics;
            endPolish.OverheadSurgicalLamp = spotLight;
            endPolish.EmergencyTraumaLightStrip = redStrip.GetComponent<Renderer>();
            caseMgr.Cases = new List<TraumaCaseSO>(caseAssets);

            // 10. EventSystem & Complete Mobile HUD Canvas
            BuildMobileHUDCanvas(simRoot, physiology, pharmacology, toolMgr, caseMgr, camCtrl, progression, cpr, defib, bleedTool, airwayTool, needleTool, clampTool, scanner);

            // Save Scene & Add to Build Settings
            const string scenePath = "Assets/Scenes/TraumaBay_Main.unity";
            EditorSceneManager.SaveScene(scene, scenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(scenePath, true) };
        }

        private static void BuildMobileHUDCanvas(
            GameObject simRoot,
            PhysiologyEngine physiology,
            PharmacologySystem pharmacology,
            MedicalToolManager toolMgr,
            CaseManager caseMgr,
            ERCameraController camCtrl,
            ProgressionAndStoreManager progression,
            CPRMinigameController cpr,
            DefibrillatorController defib,
            BleedingControlTool bleedTool,
            AirwayTool airwayTool,
            ThoracostomyTool needleTool,
            SurgicalClampTool clampTool,
            DiagnosticScanner scanner)
        {
            // AAA Clinical-Arcade Color Tokens
            Color glassObsidian = new Color(0.031f, 0.067f, 0.118f, 0.82f);     // rgba(8, 17, 30, 0.82)
            Color glassStrong = new Color(0.027f, 0.059f, 0.102f, 0.94f);
            Color ecgEmerald = new Color(0.00f, 0.961f, 0.627f, 1f);            // #00F5A0
            Color defibCyan = new Color(0.00f, 0.851f, 0.961f, 1f);             // #00D9F5
            Color arterialCrimson = new Color(1.00f, 0.180f, 0.329f, 1f);       // #FF2E54
            Color warningAmber = new Color(1.00f, 0.722f, 0.00f, 1f);           // #FFB800

            GameObject esGO = new GameObject("EventSystem");
            esGO.AddComponent<EventSystem>();
            esGO.AddComponent<StandaloneInputModule>();

            GameObject canvasGO = new GameObject("TraumaCraft_HUDCanvas");
            Canvas canvas = canvasGO.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            CanvasScaler scaler = canvasGO.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1080f, 1920f); // Portrait Mobile 9:16 Reference
            scaler.matchWidthOrHeight = 0.5f;
            canvasGO.AddComponent<GraphicRaycaster>();

            TraumaCraftHUDController hud = simRoot.AddComponent<TraumaCraftHUDController>();
            hud.Physiology = physiology;
            hud.Pharmacology = pharmacology;
            hud.ToolManager = toolMgr;
            hud.CaseManager = caseMgr;
            hud.CameraController = camCtrl;
            hud.Progression = progression;

            // Screen Flash Overlay for Defibrillator (bleeds full-screen behind safe area)
            GameObject flashGO = CreateUIPanel("DefibScreenFlash", canvas.transform, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero, new Color(1, 1, 1, 0));
            Image flashImg = flashGO.GetComponent<Image>();
            flashImg.raycastTarget = false;
            defib.ScreenFlashOverlay = flashImg;

            // Safe-Area Root Panel (Insets all interactive HUD away from mobile notches & home bar)
            GameObject safeRoot = new GameObject("MobileSafeAreaRoot", typeof(RectTransform), typeof(MobileSafeAreaFitter));
            safeRoot.transform.SetParent(canvas.transform, false);
            RectTransform safeRT = safeRoot.GetComponent<RectTransform>();
            safeRT.anchorMin = Vector2.zero;
            safeRT.anchorMax = Vector2.one;
            safeRT.offsetMin = Vector2.zero;
            safeRT.offsetMax = Vector2.zero;

            // 1. TOP COMPACT VITALS STRIP (Floating Translucent Obsidian-Navy Glass)
            GameObject topStrip = CreateUIPanel("TopCompactVitalsStrip", safeRoot.transform, new Vector2(0, 1), new Vector2(1, 1), new Vector2(20, -210), new Vector2(-20, -14), glassObsidian);
            Outline topOutline = topStrip.AddComponent<Outline>();
            topOutline.effectColor = new Color(defibCyan.r, defibCyan.g, defibCyan.b, 0.35f);
            topOutline.effectDistance = new Vector2(2f, -2f);
            hud.TopStripAlarmBorder = topStrip.GetComponent<Image>();

            hud.ActiveCaseTitleText = CreateTMP("CaseTitle", topStrip.transform, "CASE 01: HIGHWAY CRASH", 28, Color.white, new Vector2(-170, 54));
            hud.ActiveCaseTitleText.alignment = TextAlignmentOptions.Left;
            hud.ActiveCaseTitleText.rectTransform.sizeDelta = new Vector2(580f, 44f);

            GameObject timerPill = CreateUIPanel("GoldenHourTimerPill", topStrip.transform, new Vector2(1, 1), new Vector2(1, 1), new Vector2(-285, -72), new Vector2(-135, -18), new Color(0.0f, 0.32f, 0.44f, 0.55f));
            hud.TimerBadgeBackground = timerPill.GetComponent<Image>();
            hud.TimerText = CreateTMP("Timer", timerPill.transform, "01:05", 32, defibCyan, Vector2.zero);
            hud.TimerText.rectTransform.sizeDelta = new Vector2(140f, 46f);

            CreateVoidButton("Btn_Cases", topStrip.transform, "CASES", new Vector2(440, 54), new Vector2(115, 52), new Color(0.10f, 0.32f, 0.48f), hud.OnToggleCaseSelector);

            // Live Mini HR / SpO2 / BP Readout Row
            hud.MiniHRText = CreateTMP("Mini_HR", topStrip.transform, "HR 78", 28, ecgEmerald, new Vector2(-300, -4));
            hud.MiniSpO2Text = CreateTMP("Mini_SpO2", topStrip.transform, "SpO2 98%", 28, defibCyan, new Vector2(0, -4));
            hud.MiniBPText = CreateTMP("Mini_BP", topStrip.transform, "BP 120/80", 28, Color.white, new Vector2(300, -4));

            // Patient Brain O2 / Stability Progress Bar
            GameObject brainTrack = CreateUIPanel("BrainO2Track", topStrip.transform, new Vector2(0, 0), new Vector2(1, 0), new Vector2(24, 18), new Vector2(-24, 34), new Color(1f, 1f, 1f, 0.12f));
            GameObject brainFillGO = CreateUIPanel("BrainO2Fill", brainTrack.transform, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero, ecgEmerald);
            Image brainFillImg = brainFillGO.GetComponent<Image>();
            brainFillImg.type = Image.Type.Filled;
            brainFillImg.fillMethod = Image.FillMethod.Horizontal;
            brainFillImg.fillAmount = 1f;
            hud.BrainO2BarFill = brainFillImg;

            // 2. SIDE CAMERA QUICK-PILLS (Sleek Vertical Floating Pills, Left Edge)
            string[] camLabels = { "BAY", "HEAD", "CHEST", "MON" };
            for (int i = 0; i < 4; i++)
            {
                Button camBtn = CreateIntButton($"Cam_{camLabels[i]}", safeRoot.transform, camLabels[i], new Vector2(-462, 160 - i * 96), new Vector2(116, 78), glassObsidian, hud.OnCameraPresetClicked, i);
                Outline co = camBtn.gameObject.AddComponent<Outline>();
                co.effectColor = new Color(defibCyan.r, defibCyan.g, defibCyan.b, 0.38f);
            }

            // 3. BOTTOM THUMB-ZONE CATEGORIZED ACTION DOCK (Tools / Meds / Scan / Lab)
            GameObject bottomDock = CreateUIPanel("BottomThumbActionDock", safeRoot.transform, new Vector2(0, 0), new Vector2(1, 0), new Vector2(14, 14), new Vector2(-14, 300), glassStrong);
            Outline dockOutline = bottomDock.AddComponent<Outline>();
            dockOutline.effectColor = new Color(defibCyan.r, defibCyan.g, defibCyan.b, 0.35f);

            string[] tabLabels = { "TOOLS", "MEDS", "SCAN", "LAB" };
            Image[] tabImages = new Image[4];
            for (int t = 0; t < 4; t++)
            {
                Button tb = CreateIntButton($"DockTab_{tabLabels[t]}", bottomDock.transform, tabLabels[t], new Vector2(-366 + t * 244, 102), new Vector2(230, 56), new Color(0.06f, 0.12f, 0.20f, 0.85f), hud.OnDockTabSelected, t);
                tabImages[t] = tb.GetComponent<Image>();
            }
            hud.DockTabIndicators = tabImages;

            // Pane 0: Crash Cart & Airway Tools
            GameObject paneTools = CreateUIPanel("DockPane_Tools", bottomDock.transform, new Vector2(0, 0), new Vector2(1, 0), new Vector2(12, 16), new Vector2(-12, 200), Color.clear);
            string[] toolNames = { "TOURN", "AMBU", "INTUB", "CPR", "DEFIB", "NEEDLE", "CLAMP" };
            int[] toolIds = { 1, 2, 3, 4, 5, 6, 8 };
            for (int i = 0; i < toolNames.Length; i++)
            {
                CreateIntButton($"Tool_{toolNames[i]}", paneTools.transform, toolNames[i], new Vector2(-438 + i * 146, 0), new Vector2(136, 134), new Color(0.08f, 0.24f, 0.38f, 0.95f), hud.OnToolSelected, toolIds[i]);
            }

            // Pane 1: Color-Coded Pharmacology Syringe Cards
            GameObject paneMeds = CreateUIPanel("DockPane_Meds", bottomDock.transform, new Vector2(0, 0), new Vector2(1, 0), new Vector2(12, 16), new Vector2(-12, 200), Color.clear);
            string[] drugNames = { "SALINE\n+500mL", "BLOOD\nO-NEG", "EPI\n1mg", "ATROP\n0.5mg", "AMIO\n300mg", "NARCAN\n0.4mg", "H1 BLK\n50mg" };
            Color[] drugCols =
            {
                new Color(0.06f, 0.38f, 0.58f),
                new Color(0.64f, 0.10f, 0.18f),
                new Color(0.72f, 0.36f, 0.06f),
                new Color(0.06f, 0.46f, 0.32f),
                new Color(0.45f, 0.16f, 0.66f),
                new Color(0.08f, 0.48f, 0.54f),
                new Color(0.16f, 0.34f, 0.62f)
            };
            for (int i = 0; i < drugNames.Length; i++)
            {
                CreateIntButton($"Drug_{i}", paneMeds.transform, drugNames[i], new Vector2(-438 + i * 146, 0), new Vector2(136, 134), drugCols[i], hud.OnAdministerDrugClicked, i);
            }
            paneMeds.SetActive(false);

            // Pane 2: Scan & Diagnostics
            GameObject paneScan = CreateUIPanel("DockPane_Scan", bottomDock.transform, new Vector2(0, 0), new Vector2(1, 0), new Vector2(12, 16), new Vector2(-12, 200), Color.clear);
            CreateIntButton("Scan_FAST", paneScan.transform, "FAST X-RAY", new Vector2(-260, 0), new Vector2(240, 128), new Color(0.06f, 0.42f, 0.58f), hud.OnToolSelected, 7);
            CreateVoidButton("Scan_Cases", paneScan.transform, "SELECT CASE", new Vector2(0, 0), new Vector2(240, 128), new Color(0.12f, 0.32f, 0.52f), hud.OnToggleCaseSelector);
            CreateVoidButton("Scan_Restart", paneScan.transform, "RESTART", new Vector2(260, 0), new Vector2(240, 128), new Color(0.62f, 0.14f, 0.22f), hud.OnRestartCase);
            paneScan.SetActive(false);

            // Pane 3: Physiology Lab / Sandbox Controls
            GameObject paneLab = CreateUIPanel("DockPane_Lab", bottomDock.transform, new Vector2(0, 0), new Vector2(1, 0), new Vector2(12, 16), new Vector2(-12, 200), Color.clear);
            hud.SandboxControlsPanel = paneLab;
            CreateVoidButton("Btn_SB_Bleed", paneLab.transform, "+ BLEED", new Vector2(-392, 0), new Vector2(182, 124), new Color(0.65f, 0.12f, 0.18f), hud.SandboxInduceBleeding);
            CreateVoidButton("Btn_SB_VFib", paneLab.transform, "+ VFIB", new Vector2(-196, 0), new Vector2(182, 124), new Color(0.72f, 0.28f, 0.08f), hud.SandboxInduceVFib);
            CreateVoidButton("Btn_SB_Pneumo", paneLab.transform, "+ PNEUMO", new Vector2(0, 0), new Vector2(182, 124), new Color(0.64f, 0.42f, 0.08f), hud.SandboxInducePneumothorax);
            CreateVoidButton("Btn_SB_Airway", paneLab.transform, "+ AIRWAY", new Vector2(196, 0), new Vector2(182, 124), new Color(0.42f, 0.18f, 0.62f), hud.SandboxBlockAirway);
            CreateVoidButton("Btn_SB_Reset", paneLab.transform, "RESET", new Vector2(392, 0), new Vector2(182, 124), new Color(0.08f, 0.54f, 0.36f), hud.SandboxResetHealthy);
            paneLab.SetActive(false);

            hud.DockCategoryPanes = new[] { paneTools, paneMeds, paneScan, paneLab };

            // Clinical Toast Notification Banner
            GameObject toastPanel = CreateUIPanel("ToastBanner", safeRoot.transform, new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(-460, -296), new Vector2(460, -226), glassStrong);
            Outline toastOut = toastPanel.AddComponent<Outline>();
            toastOut.effectColor = warningAmber;
            hud.ToastBannerRoot = toastPanel;
            hud.ClinicalToastText = CreateTMP("ToastText", toastPanel.transform, "TRAUMA BAY READY", 24, warningAmber, Vector2.zero);
            toastPanel.SetActive(false);

            // 4. CONTEXT ACTION PANELS (Floating cleanly above Bottom Action Dock)
            // CPR Minigame Panel (100-120 BPM Ring + Combo Counter)
            GameObject cprPanel = CreateUIPanel("CPR_ActionPanel", safeRoot.transform, new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(-480, 316), new Vector2(480, 526), glassStrong);
            cpr.CPRPanelRoot = cprPanel;
            cpr.CurrentBPMText = CreateTMP("CPR_BPM", cprPanel.transform, "0 BPM", 38, Color.white, new Vector2(-280, 38));
            cpr.FeedbackText = CreateTMP("CPR_Feedback", cprPanel.transform, "TAP 100–120 BPM", 26, defibCyan, new Vector2(80, 48));
            cpr.ComboBadgeText = CreateTMP("CPR_Combo", cprPanel.transform, "x0 COMBO", 26, ecgEmerald, new Vector2(340, 48));
            cpr.ComboBadgeText.gameObject.SetActive(false);
            CreateVoidButton("Btn_Compress", cprPanel.transform, "PUMP CHEST (100-120 BPM)", new Vector2(0, -44), new Vector2(680, 82), arterialCrimson, cpr.PerformChestCompression);
            cprPanel.SetActive(false);

            // Defibrillator Overlay (CHARGE 200J -> CLEAR! -> Pulsing Crimson SHOCK)
            GameObject defibPanel = CreateUIPanel("Defib_ActionPanel", safeRoot.transform, new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(-490, 316), new Vector2(490, 566), glassStrong);
            defib.DefibPanelRoot = defibPanel;
            defib.EnergyDisplayText = CreateTMP("Defib_Joules", defibPanel.transform, "200 J", 38, warningAmber, new Vector2(-320, 74));
            defib.ChargeStatusText = CreateTMP("Defib_Status", defibPanel.transform, "PLACE PADDLES ON CHEST", 24, Color.white, new Vector2(80, 74));
            GameObject clearBanner = CreateUIPanel("Defib_ClearBanner", defibPanel.transform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(-420, 2), new Vector2(420, 44), new Color(0.85f, 0.12f, 0.24f, 0.9f));
            CreateTMP("ClearTxt", clearBanner.transform, "CLEAR! STAND BACK — READY TO SHOCK", 22, Color.white, Vector2.zero);
            clearBanner.SetActive(false);
            defib.ClearWarningBanner = clearBanner;
            CreateVoidButton("Btn_Paddles", defibPanel.transform, "1. PADS", new Vector2(-348, -62), new Vector2(214, 78), new Color(0.14f, 0.26f, 0.38f), defib.TogglePaddlePlacement);
            CreateVoidButton("Btn_Dial", defibPanel.transform, "2. JOULES", new Vector2(-116, -62), new Vector2(214, 78), new Color(0.75f, 0.52f, 0.06f), defib.CycleEnergyDial);
            CreateVoidButton("Btn_Charge", defibPanel.transform, "3. CHARGE", new Vector2(116, -62), new Vector2(214, 78), new Color(0.04f, 0.56f, 0.72f), defib.StartCharging);
            Button shockBtn = CreateVoidButton("Btn_Shock", defibPanel.transform, "SHOCK!", new Vector2(348, -62), new Vector2(214, 78), arterialCrimson, defib.DeliverShock);
            defib.ShockButton = shockBtn;
            defib.ShockButtonImage = shockBtn.GetComponent<Image>();
            defibPanel.SetActive(false);

            // Context Panels: Tourniquet, Airway, Needle, Clamp, Scanner
            GameObject tournPanel = CreateUIPanel("Tourniquet_Panel", safeRoot.transform, new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(-460, 316), new Vector2(460, 446), glassStrong);
            bleedTool.TourniquetUIPanel = tournPanel;
            CreateFloatButton("Btn_TightenTourniquet", tournPanel.transform, "LOCK TOURNIQUET (100%)", new Vector2(0, 0), new Vector2(680, 82), arterialCrimson, bleedTool.SetTightness, 1f);
            tournPanel.SetActive(false);

            GameObject airwayPanel = CreateUIPanel("Airway_Panel", safeRoot.transform, new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(-460, 316), new Vector2(460, 446), glassStrong);
            airwayTool.AirwayUIPanel = airwayPanel;
            CreateVoidButton("Btn_SqueezeAmbu", airwayPanel.transform, "SQUEEZE AMBU", new Vector2(-220, 0), new Vector2(400, 82), new Color(0.04f, 0.56f, 0.72f), airwayTool.SqueezeAmbuBag);
            CreateVoidButton("Btn_Intubate", airwayPanel.transform, "PLACE ET TUBE", new Vector2(220, 0), new Vector2(400, 82), new Color(0.06f, 0.64f, 0.42f), airwayTool.PerformEndotrachealIntubation);
            airwayPanel.SetActive(false);

            GameObject needlePanel = CreateUIPanel("Needle_Panel", safeRoot.transform, new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(-460, 316), new Vector2(460, 446), glassStrong);
            needleTool.NeedleUIPanel = needlePanel;
            CreateVoidButton("Btn_Decompress", needlePanel.transform, "INSERT 14G CHEST NEEDLE", new Vector2(0, 0), new Vector2(680, 82), new Color(0.82f, 0.48f, 0.08f), needleTool.InsertDecompressionNeedle);
            needlePanel.SetActive(false);

            GameObject clampPanel = CreateUIPanel("Clamp_Panel", safeRoot.transform, new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(-460, 316), new Vector2(460, 446), glassStrong);
            clampTool.ClampUIPanel = clampPanel;
            CreateVoidButton("Btn_ApplyClamp", clampPanel.transform, "APPLY SURGICAL CLAMP", new Vector2(0, 0), new Vector2(680, 82), arterialCrimson, clampTool.ApplySurgicalClamp);
            clampPanel.SetActive(false);

            GameObject scanPanel = CreateUIPanel("Scanner_Panel", safeRoot.transform, new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(-460, 316), new Vector2(460, 426), glassStrong);
            scanner.ScannerUIPanel = scanPanel;
            scanner.ScannerFindingText = CreateTMP("ScannerFinding", scanPanel.transform, "DRAG SCANNER OVER CHEST & ABDOMEN", 26, defibCyan, Vector2.zero);
            scanPanel.SetActive(false);

            // 5. BLURRED DARK-GLASS MODALS (Case Selector, Debrief Card, Pro Surgeon Pass)
            GameObject caseModal = CreateUIPanel("CaseSelectorModal", safeRoot.transform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(-460, -440), new Vector2(460, 440), glassStrong);
            hud.CaseSelectorModal = caseModal;
            CreateTMP("CasesHeader", caseModal.transform, "SELECT TRAUMA CASE", 38, defibCyan, new Vector2(0, 360));
            string[] caseLabels =
            {
                "01. Highway Motorcycle Crash (FREE)",
                "02. Restaurant Peanut Allergy (FREE)",
                "03. Sudden Gym Collapse — VFib (FREE)",
                "04. Midnight Overdose — Asystole (PRO)",
                "05. Construction Site Fall (PRO)",
                "06. Physiology Lab Sandbox (PRO)"
            };
            for (int i = 0; i < caseLabels.Length; i++)
            {
                Color col = i < 3 ? new Color(0.08f, 0.34f, 0.52f) : new Color(0.38f, 0.20f, 0.54f);
                CreateIntButton($"CaseBtn_{i}", caseModal.transform, caseLabels[i], new Vector2(0, 250 - i * 96), new Vector2(820, 78), col, hud.OnSelectCase, i);
            }
            CreateVoidButton("Btn_CloseCases", caseModal.transform, "CLOSE", new Vector2(0, -360), new Vector2(280, 68), new Color(0.18f, 0.26f, 0.36f), hud.OnToggleCaseSelector);
            caseModal.SetActive(false);

            // Post-Case Medical Debrief Card with Animated S/A/B/C/F Grade Badge & NEXT CASE / RETRY
            GameObject debrief = CreateUIPanel("PostCaseDebriefCard", safeRoot.transform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(-470, -420), new Vector2(470, 420), glassStrong);
            hud.DebriefCardRoot = debrief;
            GameObject gradeBadge = CreateUIPanel("DebriefGradeBadge", debrief.transform, new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(-84, -206), new Vector2(84, -38), ecgEmerald);
            hud.DebriefGradeBadgeImage = gradeBadge.GetComponent<Image>();
            hud.DebriefGradeLetterText = CreateTMP("GradeLetter", gradeBadge.transform, "S", 76, new Color(0.02f, 0.08f, 0.12f), Vector2.zero);
            hud.DebriefStatusText = CreateTMP("DebriefStatus", debrief.transform, "PATIENT STABILIZED", 40, ecgEmerald, new Vector2(0, 145));
            hud.DebriefGradeText = CreateTMP("DebriefGrade", debrief.transform, "GRADE: S  •  SURVIVAL SCORE 98%", 30, warningAmber, new Vector2(0, 82));
            hud.DebriefStatsText = CreateTMP("DebriefStats", debrief.transform, "Stats", 24, Color.white, new Vector2(0, 16));
            hud.DebriefLearningText = CreateTMP("DebriefLearning", debrief.transform, "Clinical Learning Breakdown", 22, new Color(0.78f, 0.94f, 1f), new Vector2(0, -110));
            CreateVoidButton("Btn_NextCase", debrief.transform, "NEXT CASE", new Vector2(-280, -320), new Vector2(260, 78), new Color(0.06f, 0.68f, 0.44f), hud.OnNextCaseClicked);
            CreateVoidButton("Btn_RetryCase", debrief.transform, "RETRY", new Vector2(0, -320), new Vector2(240, 78), new Color(0.06f, 0.54f, 0.72f), hud.OnRestartCase);
            CreateVoidButton("Btn_ShareResult", debrief.transform, "SHARE", new Vector2(280, -320), new Vector2(240, 78), new Color(0.18f, 0.28f, 0.40f), hud.OnShareDebriefCard);
            debrief.SetActive(false);

            // Pro Surgeon Pass Modal
            GameObject storeModal = CreateUIPanel("ProSurgeonPassModal", safeRoot.transform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(-440, -260), new Vector2(440, 260), glassStrong);
            hud.ProStoreModalRoot = storeModal;
            CreateTMP("ProTitle", storeModal.transform, "PRO SURGEON PASS", 38, warningAmber, new Vector2(0, 165));
            hud.ProStoreFeatureText = CreateTMP("ProDesc", storeModal.transform, "Unlock Cases 04-05 & Sandbox!", 26, Color.white, new Vector2(0, 35));
            CreateVoidButton("Btn_BuyPro", storeModal.transform, "UNLOCK PRO PASS", new Vector2(-165, -145), new Vector2(310, 78), warningAmber, hud.OnPurchaseProPassClicked);
            CreateVoidButton("Btn_ClosePro", storeModal.transform, "LATER", new Vector2(185, -145), new Vector2(230, 78), new Color(0.18f, 0.26f, 0.36f), hud.OnCloseProStoreModal);
            storeModal.SetActive(false);
        }

        private static GameObject CreatePrimitive(string name, PrimitiveType type, Vector3 pos, Vector3 scale, Material mat, Transform parent = null)
        {
            GameObject go = GameObject.CreatePrimitive(type);
            go.name = name;
            if (parent != null) go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = scale;
            if (mat != null) go.GetComponent<Renderer>().sharedMaterial = mat;
            return go;
        }

        private static ParticleSystem CreateSimpleParticles(string name, Transform parent, Vector3 localPos, Color color, bool loop)
        {
            GameObject go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = localPos;
            ParticleSystem ps = go.AddComponent<ParticleSystem>();
            var main = ps.main;
            main.playOnAwake = false;
            main.loop = loop;
            main.startColor = color;
            main.startSize = 0.03f;
            main.startSpeed = 0.9f;
            main.startLifetime = 0.45f;
            return ps;
        }

        private static GameObject CreateUIPanel(string name, Transform parent, Vector2 anchorMin, Vector2 anchorMax, Vector2 offsetMin, Vector2 offsetMax, Color color)
        {
            GameObject go = new GameObject(name, typeof(RectTransform), typeof(Image));
            go.transform.SetParent(parent, false);
            RectTransform rt = go.GetComponent<RectTransform>();
            rt.anchorMin = anchorMin;
            rt.anchorMax = anchorMax;
            rt.offsetMin = offsetMin;
            rt.offsetMax = offsetMax;
            go.GetComponent<Image>().color = color;
            return go;
        }

        private static TMP_Text CreateTMP(string name, Transform parent, string text, float fontSize, Color color, Vector2 anchoredPos)
        {
            GameObject go = new GameObject(name, typeof(RectTransform), typeof(TextMeshProUGUI));
            go.transform.SetParent(parent, false);
            RectTransform rt = go.GetComponent<RectTransform>();
            rt.anchoredPosition = anchoredPos;
            rt.sizeDelta = new Vector2(760f, 120f);
            TextMeshProUGUI tmp = go.GetComponent<TextMeshProUGUI>();
            tmp.text = text;
            tmp.fontSize = fontSize;
            tmp.color = color;
            tmp.alignment = TextAlignmentOptions.Center;
            tmp.textWrappingMode = TextWrappingModes.Normal;
            return tmp;
        }

        private static Button CreateBaseButton(string name, Transform parent, string label, Vector2 anchoredPos, Vector2 size, Color bgColor)
        {
            GameObject go = new GameObject(name, typeof(RectTransform), typeof(Image), typeof(Button), typeof(TactileButtonJuice));
            go.transform.SetParent(parent, false);
            RectTransform rt = go.GetComponent<RectTransform>();
            rt.anchoredPosition = anchoredPos;
            rt.sizeDelta = size;
            go.GetComponent<Image>().color = bgColor;

            // Tactile 3D Raised Bottom Lip + Glossy Top Highlight Strip
            GameObject bottomLip = CreateUIPanel("Lip3D", go.transform, new Vector2(0, 0), new Vector2(1, 0), new Vector2(0, 0), new Vector2(0, 8f), new Color(bgColor.r * 0.45f, bgColor.g * 0.45f, bgColor.b * 0.45f, 1f));
            bottomLip.GetComponent<Image>().raycastTarget = false;

            GameObject topGloss = CreateUIPanel("TopGloss", go.transform, new Vector2(0, 1), new Vector2(1, 1), new Vector2(4f, -4f), new Vector2(-4f, 0), new Color(1f, 1f, 1f, 0.24f));
            topGloss.GetComponent<Image>().raycastTarget = false;

            TMP_Text txt = CreateTMP("Label", go.transform, label, 22, Color.white, new Vector2(0f, 2f));
            txt.fontStyle = FontStyles.Bold;
            txt.rectTransform.sizeDelta = size - new Vector2(12f, 12f);
            return go.GetComponent<Button>();
        }

        private static Button CreateVoidButton(string name, Transform parent, string label, Vector2 anchoredPos, Vector2 size, Color bgColor, UnityEngine.Events.UnityAction onClick)
        {
            Button btn = CreateBaseButton(name, parent, label, anchoredPos, size, bgColor);
            UnityEditor.Events.UnityEventTools.AddVoidPersistentListener(btn.onClick, onClick);
            return btn;
        }

        private static Button CreateIntButton(string name, Transform parent, string label, Vector2 anchoredPos, Vector2 size, Color bgColor, UnityEngine.Events.UnityAction<int> onClick, int arg)
        {
            Button btn = CreateBaseButton(name, parent, label, anchoredPos, size, bgColor);
            UnityEditor.Events.UnityEventTools.AddIntPersistentListener(btn.onClick, onClick, arg);
            return btn;
        }

        private static Button CreateFloatButton(string name, Transform parent, string label, Vector2 anchoredPos, Vector2 size, Color bgColor, UnityEngine.Events.UnityAction<float> onClick, float arg)
        {
            Button btn = CreateBaseButton(name, parent, label, anchoredPos, size, bgColor);
            UnityEditor.Events.UnityEventTools.AddFloatPersistentListener(btn.onClick, onClick, arg);
            return btn;
        }
    }
}
#endif
