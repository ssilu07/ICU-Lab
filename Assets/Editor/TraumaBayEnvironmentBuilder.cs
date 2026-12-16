#if UNITY_EDITOR
using TraumaCraft.Simulation;
using UnityEditor;
using UnityEngine;

namespace TraumaCraft.Editor
{
    /// <summary>
    /// Part 2 Procedural 3D Trauma Bay Environment, Live Cables, Hydraulic Table,
    /// Overhead Multi-Lens Surgical Lamp, Dynamic IV Stand & CrashCart_Pro Builder for Unity 6 URP.
    /// </summary>
    public static class TraumaBayEnvironmentBuilder
    {
        public struct BuiltEnvironmentRefs
        {
            public Transform SalineFillPivot;
            public Transform BloodFillPivot;
            public Transform SalineDroplet;
            public Transform BloodDroplet;
            public Transform O2FlowmeterBall;
            public Renderer MonitorAlarmBarRenderer;
            public Transform LampHeadPivot;
            public LineRenderer LeftPaddleCord;
            public LineRenderer RightPaddleCord;
            public Transform LeftCordOrigin;
            public Transform RightCordOrigin;
        }

        public static BuiltEnvironmentRefs BuildDetailedTraumaBayProps(
            Material floorMat,
            Material wallMat,
            Material metalMat,
            Material mattressMat,
            Material cartRedMat,
            Material siliconeMat,
            Material clinicalPlasticMat,
            Material lampLedMat,
            Material emergencyRedGlow,
            PatientBodyRig patientRig,
            Transform monitorRoot,
            Transform crashCartRoot,
            Transform surgLampRoot)
        {
            BuiltEnvironmentRefs refs = new BuiltEnvironmentRefs();

            // Shared accent materials (low draw calls)
            Material darkPlasticMat = LoadOrCreateMat("Assets/Materials/Mat_MedicalDarkPlastic.mat", new Color(0.11f, 0.14f, 0.19f), 0.14f, 0.54f);
            Material sterileGreenMat = LoadOrCreateMat("Assets/Materials/Mat_SterileGreen.mat", new Color(0.08f, 0.60f, 0.40f), 0.10f, 0.60f);
            Material medicalYellowMat = LoadOrCreateMat("Assets/Materials/Mat_MedicalYellow.mat", new Color(0.92f, 0.70f, 0.05f), 0.15f, 0.65f);
            Material medicalBlueMat = LoadOrCreateMat("Assets/Materials/Mat_MedicalBlueCuff.mat", new Color(0.11f, 0.30f, 0.72f), 0.05f, 0.35f);
            Material bloodFluidMat = LoadOrCreateMat("Assets/Materials/Mat_BloodBagFluid.mat", new Color(0.60f, 0.03f, 0.08f), 0.05f, 0.85f);
            Material salineFluidMat = LoadOrCreateMat("Assets/Materials/Mat_SalineBagFluid.mat", new Color(0.49f, 0.83f, 0.99f), 0.0f, 0.88f);
            Material frostedGlassMat = LoadOrCreateMat("Assets/Materials/Mat_FrostedHallwayGlass.mat", new Color(0.28f, 0.42f, 0.54f), 0.10f, 0.72f, new Color(0.16f, 0.28f, 0.38f));
            Material alarmBarMat = LoadOrCreateMat("Assets/Materials/Mat_MonitorAlarmBar.mat", new Color(0.15f, 0.85f, 0.35f), 0.10f, 0.75f, new Color(0.15f, 1.3f, 0.35f));

            // 1. SIDE WALLS, CHAIR-RAIL BUMPERS, FROSTED OBSERVATION WINDOWS & MEDICAL HEADWALL RAIL
            GameObject archRoot = new GameObject("TraumaBay_Architecture_Pro");
            CreatePart("ER_Ceiling", PrimitiveType.Cube, new Vector3(0f, 3.65f, 0f), new Vector3(8f, 0.1f, 6f), clinicalPlasticMat, archRoot.transform);
            CreatePart("ER_LeftWall", PrimitiveType.Cube, new Vector3(-4.0f, 1.8f, 0f), new Vector3(0.14f, 3.6f, 6f), wallMat, archRoot.transform);
            CreatePart("ER_RightWall", PrimitiveType.Cube, new Vector3(4.0f, 1.8f, 0f), new Vector3(0.14f, 3.6f, 6f), wallMat, archRoot.transform);
            CreatePart("ChairRail_Back", PrimitiveType.Cube, new Vector3(0f, 1.18f, 2.21f), new Vector3(7.9f, 0.09f, 0.05f), metalMat, archRoot.transform);

            // Frosted Hospital Observation Window on Side Wall
            GameObject obsWin = new GameObject("FrostedObservationWindow");
            obsWin.transform.SetParent(archRoot.transform, false);
            obsWin.transform.position = new Vector3(3.91f, 1.95f, 0.2f);
            CreatePart("WindowFrame", PrimitiveType.Cube, Vector3.zero, new Vector3(0.06f, 1.35f, 2.6f), metalMat, obsWin.transform);
            CreatePart("FrostedPane", PrimitiveType.Cube, new Vector3(-0.035f, 0f, 0f), new Vector3(0.02f, 1.22f, 2.46f), frostedGlassMat, obsWin.transform);

            // Medical Headwall Utility Console Rail behind table
            GameObject headwall = new GameObject("MedicalHeadwallRail");
            headwall.transform.SetParent(archRoot.transform, false);
            headwall.transform.position = new Vector3(0f, 1.52f, 2.16f);
            CreatePart("HeadwallConsole", PrimitiveType.Cube, Vector3.zero, new Vector3(3.4f, 0.34f, 0.12f), metalMat, headwall.transform);
            CreatePart("O2_Outlet_Green", PrimitiveType.Cube, new Vector3(-0.95f, -0.02f, -0.07f), new Vector3(0.16f, 0.18f, 0.04f), sterileGreenMat, headwall.transform);
            CreatePart("Air_Outlet_Yellow", PrimitiveType.Cube, new Vector3(-0.62f, -0.02f, -0.07f), new Vector3(0.16f, 0.18f, 0.04f), medicalYellowMat, headwall.transform);
            CreatePart("Vacuum_Outlet_Red", PrimitiveType.Cube, new Vector3(-0.29f, -0.02f, -0.07f), new Vector3(0.16f, 0.18f, 0.04f), cartRedMat, headwall.transform);

            // O2 Flowmeter & Floating Ball + Vacuum Suction Canister
            CreatePart("O2_FlowmeterTube", PrimitiveType.Cylinder, new Vector3(-0.95f, 0.10f, -0.11f), new Vector3(0.036f, 0.11f, 0.036f), siliconeMat, headwall.transform);
            GameObject o2Ball = CreatePart("O2_FloatingBall", PrimitiveType.Sphere, new Vector3(-0.95f, 0.05f, -0.11f), Vector3.one * 0.022f, metalMat, headwall.transform);
            refs.O2FlowmeterBall = o2Ball.transform;
            CreatePart("VacuumSuctionCanister", PrimitiveType.Cylinder, new Vector3(-0.29f, -0.24f, -0.13f), new Vector3(0.14f, 0.13f, 0.14f), siliconeMat, headwall.transform);
            CreatePart("VacuumCanisterLid", PrimitiveType.Cylinder, new Vector3(-0.29f, -0.10f, -0.13f), new Vector3(0.15f, 0.02f, 0.15f), cartRedMat, headwall.transform);

            // 2. ENHANCED OVERHEAD MULTI-LENS SURGICAL LAMP (6 LED Pods + Sterile Green Handle + Boom Arm)
            if (surgLampRoot != null)
            {
                refs.LampHeadPivot = surgLampRoot;
                CreatePart("CeilingBoomArm", PrimitiveType.Cylinder, new Vector3(-0.15f, 0.38f, 0.15f), new Vector3(0.065f, 0.35f, 0.065f), clinicalPlasticMat, surgLampRoot);
                CreatePart("SterileGreenHandle", PrimitiveType.Cylinder, new Vector3(0f, -0.08f, 0f), new Vector3(0.04f, 0.09f, 0.04f), sterileGreenMat, surgLampRoot);
                for (int i = 0; i < 6; i++)
                {
                    float a = (i / 6f) * Mathf.PI * 2f;
                    CreatePart($"LEDPod_{i + 1}", PrimitiveType.Cylinder, new Vector3(Mathf.Cos(a) * 0.22f, 0.035f, Mathf.Sin(a) * 0.22f), new Vector3(0.11f, 0.015f, 0.11f), lampLedMat, surgLampRoot);
                }
            }

            // 3. OPERATING TABLE PRO DETAILS (Casters, Foot Pedals, Side Rails, Arm-Board)
            GameObject tablePro = new GameObject("OperatingTable_Pro_Details");
            CreatePart("BasePlate", PrimitiveType.Cube, new Vector3(0f, 0.08f, 0f), new Vector3(1.18f, 0.07f, 0.68f), metalMat, tablePro.transform);
            Vector2[] casterOffsets = { new Vector2(-0.48f, -0.26f), new Vector2(0.48f, -0.26f), new Vector2(-0.48f, 0.26f), new Vector2(0.48f, 0.26f) };
            for (int i = 0; i < casterOffsets.Length; i++)
            {
                CreatePart($"TableCaster_{i}", PrimitiveType.Cylinder, new Vector3(casterOffsets[i].x, 0.035f, casterOffsets[i].y), new Vector3(0.07f, 0.025f, 0.07f), darkPlasticMat, tablePro.transform);
            }
            CreatePart("SideRail_Left", PrimitiveType.Cube, new Vector3(-0.08f, 0.96f, -0.43f), new Vector3(1.1f, 0.03f, 0.03f), metalMat, tablePro.transform);
            CreatePart("SideRail_Right", PrimitiveType.Cube, new Vector3(-0.08f, 0.96f, 0.43f), new Vector3(1.1f, 0.03f, 0.03f), metalMat, tablePro.transform);
            CreatePart("IV_ArmBoard", PrimitiveType.Cube, new Vector3(-0.14f, 0.89f, -0.48f), new Vector3(0.52f, 0.04f, 0.20f), mattressMat, tablePro.transform);

            // 4. IV STAND SYSTEM (5-Star Base, Saline + O-Neg Blood Bags, Live Draining Liquid + Tubing)
            GameObject ivRoot = new GameObject("IVStand_System");
            ivRoot.transform.position = new Vector3(-0.65f, 0f, -0.78f);
            for (int i = 0; i < 5; i++)
            {
                float a = (i / 5f) * Mathf.PI * 2f;
                GameObject leg = CreatePart($"StarLeg_{i}", PrimitiveType.Cube, new Vector3(Mathf.Cos(a) * 0.14f, 0.05f, Mathf.Sin(a) * 0.14f), new Vector3(0.28f, 0.03f, 0.03f), metalMat, ivRoot.transform);
                leg.transform.localRotation = Quaternion.Euler(0f, -a * Mathf.Rad2Deg, 0f);
            }
            CreatePart("ChromePole", PrimitiveType.Cylinder, new Vector3(0f, 1.08f, 0f), new Vector3(0.032f, 1.06f, 0.032f), metalMat, ivRoot.transform);
            CreatePart("DualHookBar", PrimitiveType.Cube, new Vector3(0f, 2.14f, 0f), new Vector3(0.32f, 0.015f, 0.015f), metalMat, ivRoot.transform);

            // Normal Saline Bag + Fluid Fill + Droplet
            GameObject salineBag = new GameObject("IVBag_NormalSaline");
            salineBag.transform.SetParent(ivRoot.transform, false);
            salineBag.transform.localPosition = new Vector3(-0.14f, 1.94f, 0f);
            CreatePart("Pouch", PrimitiveType.Cube, Vector3.zero, new Vector3(0.13f, 0.24f, 0.05f), siliconeMat, salineBag.transform);
            GameObject salinePivot = new GameObject("SalineFillPivot");
            salinePivot.transform.SetParent(salineBag.transform, false);
            salinePivot.transform.localPosition = new Vector3(0f, -0.105f, 0f);
            CreatePart("Liquid", PrimitiveType.Cube, new Vector3(0f, 0.10f, 0f), new Vector3(0.11f, 0.20f, 0.036f), salineFluidMat, salinePivot.transform);
            refs.SalineFillPivot = salinePivot.transform;
            GameObject sDrop = CreatePart("SalineDroplet", PrimitiveType.Sphere, new Vector3(0f, -0.15f, 0f), Vector3.one * 0.014f, salineFluidMat, salineBag.transform);
            refs.SalineDroplet = sDrop.transform;

            // O-Negative Packed RBC Blood Bag + Fluid Fill + Droplet
            GameObject bloodBag = new GameObject("IVBag_ONegBlood");
            bloodBag.transform.SetParent(ivRoot.transform, false);
            bloodBag.transform.localPosition = new Vector3(0.14f, 1.94f, 0f);
            CreatePart("Pouch", PrimitiveType.Cube, Vector3.zero, new Vector3(0.13f, 0.24f, 0.05f), siliconeMat, bloodBag.transform);
            GameObject bloodPivot = new GameObject("BloodFillPivot");
            bloodPivot.transform.SetParent(bloodBag.transform, false);
            bloodPivot.transform.localPosition = new Vector3(0f, -0.105f, 0f);
            CreatePart("Liquid", PrimitiveType.Cube, new Vector3(0f, 0.10f, 0f), new Vector3(0.11f, 0.20f, 0.036f), bloodFluidMat, bloodPivot.transform);
            refs.BloodFillPivot = bloodPivot.transform;
            GameObject bDrop = CreatePart("BloodDroplet", PrimitiveType.Sphere, new Vector3(0f, -0.15f, 0f), Vector3.one * 0.014f, bloodFluidMat, bloodBag.transform);
            refs.BloodDroplet = bDrop.transform;

            // Flexible IV Tubing LineRenderer to Socket_LeftArm_IV
            if (patientRig != null && patientRig.Socket_LeftArm_IV != null)
            {
                CreateCurveCable("IV_FlexibleTubing", new Vector3[]
                {
                    ivRoot.transform.position + new Vector3(-0.14f, 1.72f, 0f),
                    ivRoot.transform.position + new Vector3(-0.08f, 1.38f, 0.06f),
                    patientRig.Socket_LeftArm_IV.position + new Vector3(-0.15f, 0.06f, -0.12f),
                    patientRig.Socket_LeftArm_IV.position
                }, 0.008f, siliconeMat);
            }

            // 5. MONITOR 360° ALARM LIGHT BAR & LIVE PATIENT SENSOR CABLES (3-Lead ECG, SpO2, NIBP)
            if (monitorRoot != null)
            {
                GameObject alarmBar = CreatePart("Monitor_360AlarmBar", PrimitiveType.Cube, new Vector3(0f, 0.59f, 0f), new Vector3(0.46f, 0.055f, 0.08f), alarmBarMat, monitorRoot);
                refs.MonitorAlarmBarRenderer = alarmBar.GetComponent<Renderer>();

                if (patientRig != null)
                {
                    Vector3 monOrigin = monitorRoot.position + new Vector3(-0.15f, -0.45f, -0.05f);
                    if (patientRig.Socket_Finger_SpO2 != null)
                    {
                        CreatePart("Finger_SpO2_Clip", PrimitiveType.Cube, Vector3.zero, new Vector3(0.05f, 0.03f, 0.03f), darkPlasticMat, patientRig.Socket_Finger_SpO2);
                        CreatePart("Finger_SpO2_RedLED", PrimitiveType.Sphere, new Vector3(0.01f, 0.01f, 0f), Vector3.one * 0.014f, emergencyRedGlow, patientRig.Socket_Finger_SpO2);
                        CreateCurveCable("Cable_SpO2", new Vector3[] { patientRig.Socket_Finger_SpO2.position, new Vector3(0.55f, 0.90f, 0.35f), monOrigin }, 0.007f, darkPlasticMat);
                    }
                    if (patientRig.Socket_Defib_RightSternum != null)
                    {
                        CreateCurveCable("Cable_ECG_Trunk", new Vector3[] { patientRig.Socket_Defib_RightSternum.position, new Vector3(0.35f, 0.96f, 0.65f), monOrigin }, 0.007f, clinicalPlasticMat);
                    }
                    // NIBP Cuff on Right Upper Arm
                    CreatePart("NIBP_BloodPressureCuff", PrimitiveType.Cylinder, new Vector3(-0.22f, 1.02f, 0.29f), new Vector3(0.12f, 0.07f, 0.12f), medicalBlueMat, tablePro.transform).transform.rotation = Quaternion.Euler(0f, 0f, 90f);
                }
            }

            // 6. CRASH CART PRO DETAILS (5 Drawers + Defib Unit + Coiled Cords + Syringe Tray)
            if (crashCartRoot != null)
            {
                for (int d = 0; d < 5; d++)
                {
                    float y = 0.30f - d * 0.145f;
                    CreatePart($"DrawerHandle_{d + 1}", PrimitiveType.Cube, new Vector3(0f, y, -0.265f), new Vector3(0.28f, 0.018f, 0.025f), metalMat, crashCartRoot);
                }
                CreatePart("TopSteelTray", PrimitiveType.Cube, new Vector3(0f, 0.465f, 0f), new Vector3(0.70f, 0.03f, 0.54f), metalMat, crashCartRoot);
                CreatePart("DefibMainUnit", PrimitiveType.Cube, new Vector3(-0.14f, 0.58f, 0.06f), new Vector3(0.30f, 0.22f, 0.22f), darkPlasticMat, crashCartRoot);

                GameObject lOrig = new GameObject("LeftCordOrigin");
                lOrig.transform.SetParent(crashCartRoot, false);
                lOrig.transform.localPosition = new Vector3(-0.22f, 0.56f, -0.05f);
                refs.LeftCordOrigin = lOrig.transform;

                GameObject rOrig = new GameObject("RightCordOrigin");
                rOrig.transform.SetParent(crashCartRoot, false);
                rOrig.transform.localPosition = new Vector3(-0.06f, 0.56f, -0.05f);
                refs.RightCordOrigin = rOrig.transform;

                refs.LeftPaddleCord = CreateEmptyCord("DefibCord_Left", darkPlasticMat);
                refs.RightPaddleCord = CreateEmptyCord("DefibCord_Right", darkPlasticMat);
            }

            return refs;
        }

        private static GameObject CreatePart(string name, PrimitiveType type, Vector3 pos, Vector3 scale, Material mat, Transform parent)
        {
            GameObject go = GameObject.CreatePrimitive(type);
            go.name = name;
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = scale;
            go.GetComponent<Renderer>().sharedMaterial = mat;
            Object.DestroyImmediate(go.GetComponent<Collider>());
            return go;
        }

        private static LineRenderer CreateCurveCable(string name, Vector3[] pts, float width, Material mat)
        {
            LineRenderer lr = new GameObject(name).AddComponent<LineRenderer>();
            lr.positionCount = pts.Length;
            lr.SetPositions(pts);
            lr.startWidth = width;
            lr.endWidth = width;
            lr.sharedMaterial = mat;
            lr.numCapVertices = 4;
            lr.numCornerVertices = 4;
            return lr;
        }

        private static LineRenderer CreateEmptyCord(string name, Material mat)
        {
            LineRenderer lr = new GameObject(name).AddComponent<LineRenderer>();
            lr.startWidth = 0.008f;
            lr.endWidth = 0.008f;
            lr.sharedMaterial = mat;
            return lr;
        }

        private static Material LoadOrCreateMat(string path, Color baseColor, float metallic, float smoothness, Color? emission = null)
        {
            Material mat = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (mat == null)
            {
                Shader sh = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");
                mat = new Material(sh);
                AssetDatabase.CreateAsset(mat, path);
            }
            mat.enableInstancing = true;
            if (mat.HasProperty("_BaseColor")) mat.SetColor("_BaseColor", baseColor);
            if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", metallic);
            if (mat.HasProperty("_Smoothness")) mat.SetFloat("_Smoothness", smoothness);
            if (emission.HasValue && mat.HasProperty("_EmissionColor"))
            {
                mat.EnableKeyword("_EMISSION");
                mat.SetColor("_EmissionColor", emission.Value);
            }
            EditorUtility.SetDirty(mat);
            return mat;
        }
    }
}
#endif
