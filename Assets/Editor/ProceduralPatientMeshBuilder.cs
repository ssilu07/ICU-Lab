#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using TraumaCraft.Simulation;
using UnityEngine;

namespace TraumaCraft.Editor
{
    /// <summary>
    /// Builds the photorealistic, seamless, organically sculpted 3D human patient rig for Unity 6 URP
    /// (supine at Y = 0.94m, Head at -X, Feet at +X, < 25,000 triangles total):
    /// - Single continuous sculpted Head + Face (recessed orbital sockets, integrated nose, zygomatic cheeks,
    ///   male jawline/chin, flush sculpted lips with airway parting, contoured short hair, flat anatomical ears).
    /// - Single continuous lofted Neck + Trapezius + Clavicles + Thorax + Abdomen + Pelvis mesh with smooth
    ///   real-time vertex deformation in PatientBodyRig (breathing, asymmetric pneumothorax, 5cm CPR, carotid pulse).
    /// - Seamless continuous Arms (deltoid->bicep->elbow->forearm->wrist) + sculpted Palms & 5 relaxed curved fingers.
    /// - Seamless continuous Legs (hip->thigh->knee->calf->ankle) + natural outward-angled Feet.
    /// - Oversized (+6mm clearance) matte cotton surgical shorts/drape (zero skin clipping).
    /// - All 9 named clinical attachment sockets & internal 3D X-Ray anatomy (Stencil Ref = 7).
    /// </summary>
    public static class ProceduralPatientMeshBuilder
    {
        public static PatientBodyRig BuildRealisticPatient(
            Material bodySkinMat,
            Material sweatSkinMat,
            Material lipExtremityMat,
            Material drapeMat,
            Material xrayInternalMat,
            Material hairMat,
            Material scleraMat,
            Material irisMat,
            Material pupilMat,
            Material woundMat,
            Material clinicalPlasticMat,
            Material spo2LedMat)
        {
            GameObject root = new GameObject("Patient_3D");
            root.transform.position = new Vector3(0f, 0.94f, 0f);
            PatientBodyRig rig = root.AddComponent<PatientBodyRig>();

            List<Renderer> bodySkinRends = new List<Renderer>();
            List<Renderer> sweatSkinRends = new List<Renderer>();
            List<Renderer> lipExtremityRends = new List<Renderer>();

            GameObject bodyBounce = new GameObject("Patient_BodyBounce");
            bodyBounce.transform.SetParent(root.transform, false);
            rig.BodyBounceRoot = bodyBounce.transform;

            // =================================================================
            // A. SEAMLESS CONTINUOUS NECK + THORAX + ABDOMEN + PELVIS
            // =================================================================
            GameObject pelvisGroup = new GameObject("Pelvis_Abdomen_Group");
            pelvisGroup.transform.SetParent(bodyBounce.transform, false);

            GameObject bellyDome = new GameObject("Abdomen_Diaphragm_Dome");
            bellyDome.transform.SetParent(pelvisGroup.transform, false);
            bellyDome.transform.localPosition = new Vector3(0.05f, 0.200f, 0f);
            rig.BellyDomeGroup = bellyDome.transform;

            GameObject thoraxRoot = new GameObject("Thorax_Root");
            thoraxRoot.transform.SetParent(bodyBounce.transform, false);
            thoraxRoot.transform.localPosition = new Vector3(-0.26f, 0.115f, 0f);
            rig.ThoraxRoot = thoraxRoot.transform;

            // Single continuous organic trunk mesh (Neck -> Shoulders -> Thorax -> Abdomen -> Pelvis)
            Mesh trunkMesh = BuildContinuousTrunkMesh();
            GameObject trunkGO = CreateMeshGO("Trunk_Seamless_Anatomy", trunkMesh, sweatSkinMat, thoraxRoot.transform, Vector3.zero);
            sweatSkinRends.Add(trunkGO.GetComponent<Renderer>());
            rig.ContinuousTrunkMeshFilter = trunkGO.GetComponent<MeshFilter>();

            // Articulated anatomical anchor groups synced to continuous trunk deformation
            GameObject leftChest = new GameObject("Chest_Left_Hemithorax");
            leftChest.transform.SetParent(thoraxRoot.transform, false);
            leftChest.transform.localPosition = new Vector3(-0.04f, 0.095f, -0.088f);
            rig.LeftChestGroup = leftChest.transform;

            GameObject rightChest = new GameObject("Chest_Right_Hemithorax");
            rightChest.transform.SetParent(thoraxRoot.transform, false);
            rightChest.transform.localPosition = new Vector3(-0.04f, 0.095f, 0.088f);
            rig.RightChestGroup = rightChest.transform;

            GameObject sternum = new GameObject("Sternum_CPR_Plate");
            sternum.transform.SetParent(thoraxRoot.transform, false);
            sternum.transform.localPosition = new Vector3(-0.02f, 0.095f, 0f);
            rig.SternumGroup = sternum.transform;

            GameObject leftShoulder = new GameObject("Shoulder_Left");
            leftShoulder.transform.SetParent(thoraxRoot.transform, false);
            leftShoulder.transform.localPosition = new Vector3(-0.175f, 0.005f, -0.205f);
            rig.LeftShoulderGroup = leftShoulder.transform;

            GameObject rightShoulder = new GameObject("Shoulder_Right");
            rightShoulder.transform.SetParent(thoraxRoot.transform, false);
            rightShoulder.transform.localPosition = new Vector3(-0.175f, 0.005f, 0.205f);
            rig.RightShoulderGroup = rightShoulder.transform;

            // =================================================================
            // B. NECK & SINGLE CONTINUOUS SCULPTED HEAD, FACE, RECESSED EYES & LIPS
            // =================================================================
            GameObject neckGroup = new GameObject("Neck_Group");
            neckGroup.transform.SetParent(thoraxRoot.transform, false);
            neckGroup.transform.localPosition = new Vector3(-0.24f, 0.010f, 0f);

            GameObject headGroup = new GameObject("Head_Group");
            headGroup.transform.SetParent(neckGroup.transform, false);
            headGroup.transform.localPosition = new Vector3(-0.148f, 0.006f, 0f);
            rig.HeadGroup = headGroup.transform;

            // Single continuous sculpted Head + Face mesh (carved orbits, integrated nose, flush lips)
            Mesh headMesh = BuildSculptedHeadMesh();
            sweatSkinRends.Add(CreateMeshGO("Head_Seamless_Sculpt", headMesh, sweatSkinMat, headGroup.transform, Vector3.zero).GetComponent<Renderer>());

            // Flush lip color band (offset +0.6mm along exact lip surface, zero protruding tubes)
            Mesh flushLipsMesh = BuildFlushLipOverlayMesh();
            lipExtremityRends.Add(CreateMeshGO("Lips_Flush_Overlay", flushLipsMesh, lipExtremityMat, headGroup.transform, Vector3.zero).GetComponent<Renderer>());

            // Tightly contoured short-cropped male hair cap
            Mesh hairMesh = BuildContouredHairMesh();
            CreateMeshGO("Hair_Contoured_Cap", hairMesh, hairMat, headGroup.transform, Vector3.zero);

            // Flat-sculpted anatomical ears & recessed orbital eyes + natural flush eyelids
            for (int side = -1; side <= 1; side += 2)
            {
                Mesh earMesh = BuildAnatomicalEarMesh(side);
                bodySkinRends.Add(CreateMeshGO(
                    side < 0 ? "Ear_Left" : "Ear_Right",
                    earMesh,
                    bodySkinMat,
                    headGroup.transform,
                    new Vector3(-0.008f, 0.004f, side * 0.077f),
                    Quaternion.Euler(0f, side * -8f, 0f)).GetComponent<Renderer>());

                // Recessed orbital eye socket (seated deep inside carved orbit at y = 0.0735)
                GameObject eyeSocket = new GameObject(side < 0 ? "leftEye" : "rightEye");
                eyeSocket.transform.SetParent(headGroup.transform, false);
                eyeSocket.transform.localPosition = new Vector3(-0.023f, 0.0735f, side * 0.031f);

                CreateSmoothPrimitive("Sclera", PrimitiveType.Sphere, Vector3.zero, Vector3.one * 0.0224f, scleraMat, eyeSocket.transform);
                CreateSmoothPrimitive("Iris", PrimitiveType.Cylinder, new Vector3(0f, 0.0110f, 0f), new Vector3(0.0116f, 0.0008f, 0.0116f), irisMat, eyeSocket.transform);
                GameObject pupil = CreateSmoothPrimitive(side < 0 ? "Pupil_Left" : "Pupil_Right", PrimitiveType.Cylinder, new Vector3(0f, 0.0114f, 0f), new Vector3(0.0044f, 0.0008f, 0.0044f), pupilMat, eyeSocket.transform);

                // Natural flush Upper Eyelid (mostly closed at rest inside the recessed orbit)
                GameObject lidPivot = new GameObject("UpperEyelidPivot");
                lidPivot.transform.SetParent(eyeSocket.transform, false);
                lidPivot.transform.localRotation = Quaternion.Euler(0f, 0f, 14f);
                Mesh upperLidMesh = BuildEyelidShellMesh(0.0124f, 0.50f);
                bodySkinRends.Add(CreateMeshGO("UpperEyelid", upperLidMesh, bodySkinMat, lidPivot.transform, Vector3.zero).GetComponent<Renderer>());

                Mesh lowerLidMesh = BuildEyelidShellMesh(0.0121f, 0.24f);
                bodySkinRends.Add(CreateMeshGO("LowerEyelid", lowerLidMesh, bodySkinMat, eyeSocket.transform, Vector3.zero, Quaternion.Euler(0f, 0f, -76f)).GetComponent<Renderer>());

                if (side < 0) { rig.LeftPupil = pupil.transform; rig.LeftUpperEyelid = lidPivot.transform; }
                else { rig.RightPupil = pupil.transform; rig.RightUpperEyelid = lidPivot.transform; }
            }

            // =================================================================
            // C. SEAMLESS CONTINUOUS ARMS, WRISTS, SCULPTED PALMS & 5 RELAXED FINGERS
            // =================================================================
            Mesh palmMesh = BuildSculptedPalmMesh();
            float[] fingerZ = { -0.025f, -0.008f, 0.009f, 0.025f };
            float[] fingerLen = { 0.068f, 0.075f, 0.070f, 0.056f };
            float[] fingerRad = { 0.0072f, 0.0074f, 0.0070f, 0.0062f };

            for (int side = -1; side <= 1; side += 2)
            {
                GameObject armPivot = new GameObject(side < 0 ? "Arm_Left_Group" : "Arm_Right_Group");
                armPivot.transform.SetParent(bodyBounce.transform, false);
                armPivot.transform.localPosition = new Vector3(-0.43f, 0.112f, side * 0.205f);

                Mesh armMesh = BuildContinuousArmMesh(side);
                bodySkinRends.Add(CreateMeshGO(side < 0 ? "Arm_Left_Seamless" : "Arm_Right_Seamless", armMesh, bodySkinMat, armPivot.transform, Vector3.zero).GetComponent<Renderer>());

                GameObject hand = new GameObject("Hand");
                hand.transform.SetParent(armPivot.transform, false);
                hand.transform.localPosition = new Vector3(0.568f, -0.024f, side * 0.076f);
                hand.transform.localRotation = Quaternion.Euler(side * 7f, 0f, 0f);
                bodySkinRends.Add(CreateMeshGO("Palm", palmMesh, bodySkinMat, hand.transform, Vector3.zero).GetComponent<Renderer>());

                for (int fi = 0; fi < 4; fi++)
                {
                    Mesh fMesh = BuildCurvedFingerMesh(fingerLen[fi], fingerRad[fi]);
                    bodySkinRends.Add(CreateMeshGO($"Finger_{fi}", fMesh, bodySkinMat, hand.transform,
                        new Vector3(0.082f, -0.001f, fingerZ[fi] * side),
                        Quaternion.Euler(0f, side * (-2.3f + fi * 1.4f), 0f)).GetComponent<Renderer>());

                    // Subtle dorsal nailbed plate (cyanosis-responsive)
                    float nailY = -Mathf.Pow(0.84f, 1.8f) * fingerLen[fi] * 0.16f + fingerRad[fi] * 0.65f;
                    lipExtremityRends.Add(CreateSmoothPrimitive($"Nail_{fi}", PrimitiveType.Cube,
                        new Vector3(0.082f + fingerLen[fi] * 0.84f, nailY, fingerZ[fi] * side),
                        new Vector3(0.009f, 0.0018f, 0.0068f), lipExtremityMat, hand.transform, Quaternion.Euler(0f, 0f, -12f)).GetComponent<Renderer>());
                }

                // Opposed slim Thumb
                Mesh thumbMesh = BuildCurvedFingerMesh(0.052f, 0.0086f);
                bodySkinRends.Add(CreateMeshGO("Thumb", thumbMesh, bodySkinMat, hand.transform,
                    new Vector3(0.028f, -0.004f, -side * 0.032f),
                    Quaternion.Euler(0f, side * 30f, -5f)).GetComponent<Renderer>());

                if (side < 0)
                {
                    rig.LeftArmGroup = armPivot.transform;
                    rig.Socket_LeftArm_IV = CreateSocket("Socket_LeftArm_IV", armPivot.transform, new Vector3(0.44f, 0.016f, -0.066f));
                    CreateSmoothPrimitive("IV_Cannula_Hub", PrimitiveType.Cylinder, Vector3.zero, new Vector3(0.014f, 0.016f, 0.014f), clinicalPlasticMat, rig.Socket_LeftArm_IV, Quaternion.Euler(0f, 0f, 80f));
                }
                else
                {
                    rig.RightArmGroup = armPivot.transform;
                    rig.Socket_Finger_SpO2 = CreateSocket("Socket_Finger_SpO2", hand.transform, new Vector3(0.082f + fingerLen[0] * 0.78f, -0.004f, fingerZ[0] * side));
                    CreateSmoothPrimitive("PulseOximeter_Body", PrimitiveType.Cube, Vector3.zero, new Vector3(0.034f, 0.018f, 0.020f), clinicalPlasticMat, rig.Socket_Finger_SpO2);
                    rig.PulseOximeterLedRenderer = CreateSmoothPrimitive("PulseOximeter_LED", PrimitiveType.Sphere, new Vector3(0.004f, 0.009f, 0f), Vector3.one * 0.010f, spo2LedMat, rig.Socket_Finger_SpO2).GetComponent<Renderer>();
                }
            }

            // =================================================================
            // D. SEAMLESS CONTINUOUS LEGS, ANATOMICAL KNEES, CALVES & NATURAL FEET
            // =================================================================
            for (int side = -1; side <= 1; side += 2)
            {
                GameObject legPivot = new GameObject(side < 0 ? "Leg_Left_Group" : "Leg_Right_Group");
                legPivot.transform.SetParent(bodyBounce.transform, false);
                legPivot.transform.localPosition = new Vector3(0.21f, 0.100f, side * 0.098f);

                Mesh legMesh = BuildContinuousLegMesh(side);
                bodySkinRends.Add(CreateMeshGO(side < 0 ? "Leg_Left_Seamless" : "Leg_Right_Seamless", legMesh, bodySkinMat, legPivot.transform, Vector3.zero).GetComponent<Renderer>());

                // Natural relaxed Foot angled slightly outward (~15 deg, zero purple toe blobs)
                Mesh footMesh = BuildNaturalFootMesh(side);
                bodySkinRends.Add(CreateMeshGO(side < 0 ? "Foot_Left" : "Foot_Right", footMesh, bodySkinMat, legPivot.transform,
                    new Vector3(0.732f, -0.026f, side * 0.025f),
                    Quaternion.Euler(side * 15f, 0f, -8f)).GetComponent<Renderer>());

                if (side < 0)
                {
                    rig.LeftLegGroup = legPivot.transform;
                }
                else
                {
                    rig.RightLegGroup = legPivot.transform;
                    rig.Socket_RightThigh_Bleed = CreateSocket("Socket_RightThigh_Bleed", legPivot.transform, new Vector3(0.225f, 0.072f, 0.012f));
                    Mesh woundDecalMesh = BuildFlushThighWoundMesh();
                    CreateMeshGO("RightThigh_ArterialWound_Decal", woundDecalMesh, woundMat, rig.Socket_RightThigh_Bleed, Vector3.zero);
                }
            }

            // =================================================================
            // E. STERILE HOSPITAL SHORTS / SURGICAL DRAPE (+6mm clearance, zero clipping)
            // =================================================================
            Mesh drapeMesh = BuildHospitalShortsDrapeMesh();
            CreateMeshGO("Surgical_Drape_Pelvis", drapeMesh, drapeMat, bodyBounce.transform, Vector3.zero);

            // =================================================================
            // F. INTERNAL 3D ANATOMY (Rendered ONLY via X-Ray Stencil Ref = 7)
            // =================================================================
            GameObject internalRoot = new GameObject("InternalAnatomy_XRay");
            internalRoot.transform.SetParent(bodyBounce.transform, false);

            for (int i = 0; i < 12; i++)
            {
                CreateSmoothPrimitive($"Vertebra_{i}", PrimitiveType.Cylinder, new Vector3(-0.44f + i * 0.048f, 0.068f, 0f),
                    new Vector3(0.036f, 0.015f, 0.036f), xrayInternalMat, internalRoot.transform, Quaternion.Euler(0f, 0f, 90f));
            }
            for (int i = 0; i < 7; i++)
            {
                float rx = -0.41f + i * 0.046f;
                float zSpread = 0.138f + Mathf.Sin((i / 6f) * Mathf.PI) * 0.032f;
                CreateSmoothPrimitive($"RibPair_{i}", PrimitiveType.Sphere, new Vector3(rx, 0.122f, 0f),
                    new Vector3(0.016f, 0.105f, zSpread * 2f), xrayInternalMat, internalRoot.transform);
            }

            GameObject heartGO = CreateSmoothPrimitive("Organ_Heart", PrimitiveType.Sphere, new Vector3(-0.25f, 0.140f, -0.034f), new Vector3(0.092f, 0.075f, 0.078f), xrayInternalMat, internalRoot.transform);
            rig.OrganHeart = heartGO.transform;

            GameObject lungL = CreateSmoothPrimitive("Organ_LungLeft", PrimitiveType.Sphere, new Vector3(-0.27f, 0.130f, -0.084f), new Vector3(0.185f, 0.105f, 0.110f), xrayInternalMat, internalRoot.transform);
            GameObject lungR = CreateSmoothPrimitive("Organ_LungRight", PrimitiveType.Sphere, new Vector3(-0.27f, 0.130f, 0.084f), new Vector3(0.185f, 0.105f, 0.110f), xrayInternalMat, internalRoot.transform);
            GameObject airPocket = CreateSmoothPrimitive("Organ_PleuralAirPocket", PrimitiveType.Sphere, new Vector3(-0.28f, 0.144f, 0.108f), new Vector3(0.165f, 0.090f, 0.115f), xrayInternalMat, internalRoot.transform);
            airPocket.SetActive(false);

            rig.OrganLungLeft = lungL.transform;
            rig.OrganLungRight = lungR.transform;
            rig.OrganLungRightRenderer = lungR.GetComponent<Renderer>();
            rig.PleuralAirPocketVisual = airPocket;

            GameObject spleenGO = CreateSmoothPrimitive("Organ_Spleen", PrimitiveType.Sphere, new Vector3(0.06f, 0.130f, -0.092f), new Vector3(0.100f, 0.062f, 0.078f), xrayInternalMat, internalRoot.transform);
            GameObject spleenHalo = CreateSmoothPrimitive("Organ_SpleenBleedHalo", PrimitiveType.Sphere, new Vector3(0.06f, 0.130f, -0.092f), new Vector3(0.145f, 0.078f, 0.125f), xrayInternalMat, internalRoot.transform);
            spleenHalo.SetActive(false);

            rig.OrganSpleen = spleenGO.transform;
            rig.OrganSpleenRenderer = spleenGO.GetComponent<Renderer>();
            rig.SpleenBleedHaloVisual = spleenHalo;

            // =================================================================
            // G. ALL 9 NAMED CLINICAL SOCKETS
            // =================================================================
            rig.Socket_Airway_Mouth = CreateSocket("Socket_Airway_Mouth", headGroup.transform, new Vector3(0.051f, 0.084f, 0f));
            rig.Socket_Sternum_CPR = CreateSocket("Socket_Sternum_CPR", sternum.transform, new Vector3(0f, 0.008f, 0f));
            rig.Socket_2ndICS_Needle = CreateSocket("Socket_2ndICS_Needle", rightChest.transform, new Vector3(-0.055f, 0.018f, 0.018f));
            rig.Socket_Defib_RightSternum = CreateSocket("Socket_Defib_RightSternum", thoraxRoot.transform, new Vector3(-0.10f, 0.116f, 0.098f));
            rig.Socket_Defib_LeftApex = CreateSocket("Socket_Defib_LeftApex", thoraxRoot.transform, new Vector3(0.08f, 0.106f, -0.125f));
            rig.Socket_Abdomen_Spleen = CreateSocket("Socket_Abdomen_Spleen", pelvisGroup.transform, new Vector3(0.06f, 0.205f, -0.092f));

            BoxCollider cprCol = rig.Socket_Sternum_CPR.gameObject.AddComponent<BoxCollider>();
            cprCol.size = new Vector3(0.18f, 0.06f, 0.18f);
            SphereCollider icsCol = rig.Socket_2ndICS_Needle.gameObject.AddComponent<SphereCollider>();
            icsCol.radius = 0.08f;

            rig.BodySkinRenderers = bodySkinRends.ToArray();
            rig.SweatZoneRenderers = sweatSkinRends.ToArray();
            rig.LipAndFingertipRenderers = lipExtremityRends.ToArray();
            rig.CarotidPulseTransforms = Array.Empty<Transform>();

            return rig;
        }

        // ---------------------------------------------------------------------
        // ANALYTICAL ANATOMY MATH & SEAMLESS LOFT MESH BUILDERS
        // ---------------------------------------------------------------------

        private static float SmoothStep(float e0, float e1, float x)
        {
            float t = Mathf.Clamp01((x - e0) / (e1 - e0));
            return t * t * (3f - 2f * t);
        }

        private static float Gauss2D(float x, float z, float cx, float cz, float rx, float rz)
        {
            float dx = (x - cx) / rx;
            float dz = (z - cz) / rz;
            return Mathf.Exp(-0.5f * (dx * dx + dz * dz));
        }

        private static Mesh BuildLoftMesh(string name, int rings, int segs, Func<float, float, Vector3> evalVertex, bool flipWinding = false)
        {
            int vertCount = rings * (segs + 1);
            Vector3[] verts = new Vector3[vertCount];
            Vector2[] uvs = new Vector2[vertCount];
            int[] tris = new int[(rings - 1) * segs * 6];

            for (int r = 0; r < rings; r++)
            {
                float v = (float)r / (rings - 1);
                for (int s = 0; s <= segs; s++)
                {
                    float u = (float)s / segs;
                    float theta = u * Mathf.PI * 2f;
                    int idx = r * (segs + 1) + s;
                    verts[idx] = evalVertex(v, theta);
                    uvs[idx] = new Vector2(u, v);
                }
            }

            int t = 0;
            for (int r = 0; r < rings - 1; r++)
            {
                for (int s = 0; s < segs; s++)
                {
                    int i0 = r * (segs + 1) + s;
                    int i1 = i0 + 1;
                    int i2 = (r + 1) * (segs + 1) + s;
                    int i3 = i2 + 1;

                    if (!flipWinding)
                    {
                        tris[t++] = i0; tris[t++] = i2; tris[t++] = i1;
                        tris[t++] = i1; tris[t++] = i2; tris[t++] = i3;
                    }
                    else
                    {
                        tris[t++] = i0; tris[t++] = i1; tris[t++] = i2;
                        tris[t++] = i1; tris[t++] = i3; tris[t++] = i2;
                    }
                }
            }

            Mesh mesh = new Mesh { name = name };
            mesh.vertices = verts;
            mesh.uv = uvs;
            mesh.triangles = tris;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        private static Vector3 EvalHeadPoint(float v, float theta)
        {
            float phi = v * Mathf.PI;
            float sinPhi = Mathf.Sin(phi);
            float cosPhi = Mathf.Cos(phi);

            float x = -0.009f - cosPhi * 0.113f;
            float chinTaper = SmoothStep(0.015f, 0.104f, x);
            float baseZ = (0.0785f * (1f - chinTaper * 0.42f)) * sinPhi;
            float baseYPos = (0.0975f * (1f - chinTaper * 0.24f)) * sinPhi;
            float baseYNeg = (0.0990f * (1f - SmoothStep(0.01f, 0.09f, x) * 0.48f)) * sinPhi;

            float sinT = Mathf.Sin(theta);
            float cosT = Mathf.Cos(theta);

            float y = sinT >= 0f ? sinT * baseYPos : sinT * baseYNeg;
            float z = cosT * baseZ;

            float frontMask = SmoothStep(-0.08f, 0.35f, sinT);
            if (frontMask > 0.0001f)
            {
                float dy = 0f;
                float absZ = Mathf.Abs(z);

                // Forehead & subtle brow ridge
                dy += 0.0038f * Gauss2D(x, absZ, -0.047f, 0.028f, 0.012f, 0.024f);
                dy += 0.0022f * Gauss2D(x, z, -0.045f, 0f, 0.010f, 0.018f);

                // Recessed orbital eye sockets (-9.5mm inward)
                dy -= 0.0095f * (Gauss2D(x, z, -0.023f, -0.031f, 0.0145f, 0.0185f) +
                                 Gauss2D(x, z, -0.023f,  0.031f, 0.0145f, 0.0185f));

                // Integrated nasal bridge, soft tip & subtle nostril wings
                float bridgeT = SmoothStep(-0.032f, 0.014f, x) * (1f - SmoothStep(0.014f, 0.027f, x));
                float bridgeW = 0.0075f + SmoothStep(-0.030f, 0.014f, x) * 0.0035f;
                float bridgeProf = Mathf.Exp(-0.5f * (z / bridgeW) * (z / bridgeW));
                dy += (0.0045f + 0.0095f * SmoothStep(-0.032f, 0.013f, x)) * bridgeT * bridgeProf;
                dy += 0.0042f * Gauss2D(x, z, 0.014f, 0f, 0.0085f, 0.0085f);
                dy += 0.0032f * Gauss2D(x, absZ, 0.017f, 0.0115f, 0.0065f, 0.0065f);
                dy -= 0.0028f * Gauss2D(x, absZ, 0.022f, 0.0085f, 0.0042f, 0.0040f);

                // Soft zygomatic cheekbones & sub-cheek taper
                dy += 0.0042f * Gauss2D(x, absZ, 0.002f, 0.044f, 0.022f, 0.018f);
                dy -= 0.0032f * Gauss2D(x, absZ, 0.036f, 0.042f, 0.020f, 0.016f);

                // Flush sculpted upper & lower lips + 2.5mm mouth parting crease
                dy += 0.0034f * Gauss2D(x, z, 0.0445f, 0f, 0.0052f, 0.0185f);
                dy -= 0.0010f * Gauss2D(x, z, 0.0425f, 0f, 0.0035f, 0.0045f);
                dy += 0.0036f * Gauss2D(x, z, 0.0565f, 0f, 0.0056f, 0.0170f);
                dy -= 0.0046f * Gauss2D(x, z, 0.0505f, 0f, 0.0028f, 0.0195f);

                // Mentolabial groove & sculpted male chin
                dy -= 0.0026f * Gauss2D(x, z, 0.068f, 0f, 0.0065f, 0.016f);
                dy += 0.0048f * Gauss2D(x, z, 0.084f, 0f, 0.014f, 0.018f);

                y += dy * frontMask;

                float jawFlare = Gauss2D(x, absZ, 0.036f, 0.058f, 0.026f, 0.020f);
                z += Mathf.Sign(z) * 0.0045f * jawFlare * SmoothStep(-0.35f, 0.25f, sinT);
            }

            return new Vector3(x, y, z);
        }

        private static Mesh BuildSculptedHeadMesh()
        {
            return BuildLoftMesh("Mesh_Head_Seamless", 40, 40, EvalHeadPoint);
        }

        private static Mesh BuildContouredHairMesh()
        {
            return BuildLoftMesh("Mesh_Hair_Contoured", 20, 30, (v, theta) =>
            {
                float headV = 0.01f + v * 0.62f;
                Vector3 h = EvalHeadPoint(headV, theta);
                float sinT = Mathf.Sin(theta);
                float cosT = Mathf.Cos(theta);

                float templeRecess = Mathf.Exp(-Mathf.Pow((Mathf.Abs(cosT) - 0.62f) / 0.24f, 2f)) * 0.010f;
                float hairlineX = sinT > 0f
                    ? -0.066f - templeRecess - (1f - Mathf.Abs(cosT)) * 0.004f
                    : -0.020f + (-sinT) * 0.048f;

                float insideHair = 1f - SmoothStep(hairlineX - 0.014f, hairlineX + 0.006f, h.x);
                float thickness = -0.0015f + insideHair * (0.0052f + 0.0012f * Mathf.Sin(theta * 9f + headV * 18f));
                Vector3 dir = new Vector3(h.x + 0.009f, h.y, h.z).normalized;
                return h + dir * thickness;
            });
        }

        private static Mesh BuildFlushLipOverlayMesh()
        {
            int uSegs = 20, vSegs = 10;
            Vector3[] verts = new Vector3[(uSegs + 1) * (vSegs + 1)];
            Vector2[] uvs = new Vector2[verts.Length];
            int[] tris = new int[uSegs * vSegs * 6];

            for (int j = 0; j <= vSegs; j++)
            {
                float tv = (float)j / vSegs;
                float xTarget = 0.039f + tv * 0.024f;
                float cosPhi = Mathf.Clamp((-0.009f - xTarget) / 0.113f, -0.999f, 0.999f);
                float headV = Mathf.Acos(cosPhi) / Mathf.PI;

                for (int i = 0; i <= uSegs; i++)
                {
                    float tu = (float)i / uSegs;
                    float sNorm = (tu - 0.5f) * 2f;
                    float cornerTaper = Mathf.Sqrt(Mathf.Max(0.02f, 1f - sNorm * sNorm));
                    float theta = Mathf.PI * 0.5f - sNorm * 0.36f;
                    Vector3 h = EvalHeadPoint(headV, theta);

                    float xPinched = 0.0505f + (h.x - 0.0505f) * (0.25f + 0.75f * cornerTaper);
                    float cosPinch = Mathf.Clamp((-0.009f - xPinched) / 0.113f, -0.999f, 0.999f);
                    Vector3 p = EvalHeadPoint(Mathf.Acos(cosPinch) / Mathf.PI, theta);

                    float edgeFade = Mathf.Sin(tu * Mathf.PI) * Mathf.Sin(tv * Mathf.PI);
                    float yOff = -0.0004f + edgeFade * 0.0012f;
                    int idx = j * (uSegs + 1) + i;
                    verts[idx] = new Vector3(p.x, p.y + yOff, p.z);
                    uvs[idx] = new Vector2(tu, tv);
                }
            }

            int t = 0;
            for (int j = 0; j < vSegs; j++)
            {
                for (int i = 0; i < uSegs; i++)
                {
                    int i0 = j * (uSegs + 1) + i;
                    int i1 = i0 + 1;
                    int i2 = (j + 1) * (uSegs + 1) + i;
                    int i3 = i2 + 1;
                    tris[t++] = i0; tris[t++] = i1; tris[t++] = i2;
                    tris[t++] = i1; tris[t++] = i3; tris[t++] = i2;
                }
            }

            Mesh mesh = new Mesh { name = "Mesh_FlushLips" };
            mesh.vertices = verts;
            mesh.uv = uvs;
            mesh.triangles = tris;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        private static Mesh BuildEyelidShellMesh(float radius, float phiFrac)
        {
            int rings = 8, segs = 14;
            return BuildLoftMesh("Mesh_Eyelid", rings, segs, (v, theta) =>
            {
                float phi = v * Mathf.PI * phiFrac;
                float r = radius * Mathf.Sin(phi);
                float y = radius * Mathf.Cos(phi);
                return new Vector3(Mathf.Sin(theta) * r, y, Mathf.Cos(theta) * r);
            }, true);
        }

        private static Mesh BuildAnatomicalEarMesh(int side)
        {
            return BuildLoftMesh(side < 0 ? "Mesh_Ear_Left" : "Mesh_Ear_Right", 12, 14, (v, theta) =>
            {
                float phi = v * Mathf.PI;
                float x = -Mathf.Cos(phi) * 0.024f * 1.18f;
                float y = Mathf.Sin(phi) * Mathf.Sin(theta) * 0.024f * 0.72f;
                float z = Mathf.Sin(phi) * Mathf.Cos(theta) * 0.024f * 0.28f;
                float r = Mathf.Sqrt((x / 0.022f) * (x / 0.022f) + (y / 0.015f) * (y / 0.015f));
                if (z * side > 0f && r < 0.75f) z -= side * (0.75f - r) * 0.0055f;
                y -= (x < 0f ? -x : 0f) * 0.16f;
                return new Vector3(x, y, z);
            });
        }

        private static readonly float[][] TrunkKnots =
        {
            new[] { -0.605f, 0.044f, 0.042f, 0.042f, 0.124f },
            new[] { -0.555f, 0.056f, 0.054f, 0.054f, 0.124f },
            new[] { -0.505f, 0.058f, 0.055f, 0.055f, 0.122f },
            new[] { -0.465f, 0.095f, 0.068f, 0.068f, 0.118f },
            new[] { -0.420f, 0.202f, 0.094f, 0.092f, 0.112f },
            new[] { -0.340f, 0.200f, 0.106f, 0.096f, 0.110f },
            new[] { -0.240f, 0.184f, 0.104f, 0.094f, 0.108f },
            new[] { -0.120f, 0.162f, 0.095f, 0.088f, 0.105f },
            new[] { -0.020f, 0.152f, 0.090f, 0.084f, 0.103f },
            new[] {  0.080f, 0.164f, 0.096f, 0.088f, 0.105f },
            new[] {  0.180f, 0.178f, 0.098f, 0.094f, 0.108f },
            new[] {  0.255f, 0.170f, 0.090f, 0.092f, 0.106f },
            new[] {  0.292f, 0.110f, 0.055f, 0.055f, 0.102f },
            new[] {  0.302f, 0.002f, 0.002f, 0.002f, 0.100f }
        };

        private static Vector3 EvalTrunkSurfaceWorld(float x, float theta)
        {
            float sinT = Mathf.Sin(theta);
            float cosT = Mathf.Cos(theta);

            int k = 0;
            while (k < TrunkKnots.Length - 2 && x > TrunkKnots[k + 1][0]) k++;
            float[] k0 = TrunkKnots[Mathf.Max(0, k - 1)];
            float[] k1 = TrunkKnots[k];
            float[] k2 = TrunkKnots[k + 1];
            float[] k3 = TrunkKnots[Mathf.Min(TrunkKnots.Length - 1, k + 2)];
            float t = Mathf.Clamp01((x - k1[0]) / Mathf.Max(0.0001f, k2[0] - k1[0]));
            float t2 = t * t;
            float t3 = t2 * t;

            float Interp(int idx)
            {
                float p0 = k0[idx], p1 = k1[idx], p2 = k2[idx], p3 = k3[idx];
                return 0.5f * ((2f * p1) + (-p0 + p2) * t + (2f * p0 - 5f * p1 + 4f * p2 - p3) * t2 + (-p0 + 3f * p1 - 3f * p2 + p3) * t3);
            }

            float rz = Mathf.Max(0.002f, Interp(1));
            float antY = Mathf.Max(0.002f, Interp(2));
            float postY = Mathf.Max(0.002f, Interp(3));
            float cy = Interp(4);

            float torsoMask = SmoothStep(-0.47f, -0.39f, x) * (1f - SmoothStep(0.24f, 0.29f, x));
            float flatBack = sinT < 0f ? (1f - 0.16f * torsoMask * sinT * sinT) : 1f;

            float z = cosT * rz;
            float y = cy + (sinT >= 0f ? sinT * antY : sinT * postY * flatBack);

            float frontMask = SmoothStep(-0.05f, 0.35f, sinT);
            if (frontMask > 0.0001f)
            {
                float dy = 0f;
                float absZ = Mathf.Abs(z);

                // Neck trachea & SCM V-muscles
                dy += 0.0045f * Gauss2D(x, z, -0.520f, 0f, 0.016f, 0.012f);
                float scmZ = 0.014f + SmoothStep(-0.46f, -0.55f, x) * 0.032f;
                dy += 0.0038f * Gauss2D(x, absZ, -0.505f, scmZ, 0.032f, 0.011f);

                // Clavicles & suprasternal notch
                float clavX = -0.445f + SmoothStep(0.02f, 0.17f, absZ) * 0.018f;
                float clavMask = SmoothStep(0.015f, 0.045f, absZ) * (1f - SmoothStep(0.145f, 0.185f, absZ));
                dy += 0.0055f * Mathf.Exp(-0.5f * Mathf.Pow((x - clavX) / 0.010f, 2f)) * clavMask;
                dy -= 0.0065f * Gauss2D(x, z, -0.452f, 0f, 0.016f, 0.018f);

                // Flat-natural male pectoral contours + central sternum sulcus
                dy += 0.0085f * (Gauss2D(x, z, -0.325f, -0.090f, 0.068f, 0.058f) +
                                 Gauss2D(x, z, -0.325f,  0.090f, 0.068f, 0.058f));
                dy -= 0.0072f * Gauss2D(x, z, -0.315f, 0f, 0.088f, 0.024f);
                dy += 0.0038f * Gauss2D(x, absZ, -0.175f, 0.078f, 0.045f, 0.042f);

                // Soft abdomen + carved inward navel + iliac crest
                dy += 0.0075f * Gauss2D(x, z, 0.035f, 0f, 0.095f, 0.082f);
                dy -= 0.0022f * Gauss2D(x, z, 0.005f, 0f, 0.095f, 0.012f);
                dy -= 0.0068f * Gauss2D(x, z, 0.072f, 0f, 0.010f, 0.009f);
                dy += 0.0045f * Gauss2D(x, absZ, 0.135f, 0.118f, 0.038f, 0.026f);

                y += dy * frontMask;
            }

            if (y < 0.004f) y = 0.004f;
            return new Vector3(x, y, z);
        }

        private static Mesh BuildContinuousTrunkMesh()
        {
            return BuildLoftMesh("Mesh_Trunk_Seamless", 46, 38, (v, theta) =>
            {
                float x = -0.605f + v * (0.302f - (-0.605f));
                Vector3 wp = EvalTrunkSurfaceWorld(x, theta);
                // Local to thoraxRoot (-0.26, 0.115, 0)
                return new Vector3(wp.x + 0.26f, wp.y - 0.115f, wp.z);
            });
        }

        private static Mesh BuildContinuousArmMesh(int side)
        {
            float[][] knots =
            {
                new[] { -0.030f, 0.020f, 0.020f,  0.002f, -0.020f },
                new[] { -0.005f, 0.068f, 0.064f,  0.004f, -0.006f },
                new[] {  0.060f, 0.062f, 0.056f,  0.000f,  0.016f },
                new[] {  0.160f, 0.055f, 0.050f, -0.008f,  0.032f },
                new[] {  0.275f, 0.044f, 0.043f, -0.015f,  0.046f },
                new[] {  0.335f, 0.046f, 0.044f, -0.017f,  0.054f },
                new[] {  0.445f, 0.036f, 0.038f, -0.020f,  0.066f },
                new[] {  0.555f, 0.025f, 0.031f, -0.023f,  0.076f },
                new[] {  0.585f, 0.002f, 0.002f, -0.023f,  0.078f }
            };

            return BuildLoftMesh(side < 0 ? "Mesh_Arm_Left" : "Mesh_Arm_Right", 30, 18, (v, theta) =>
            {
                float x = -0.030f + v * (0.585f - (-0.030f));
                int k = 0;
                while (k < knots.Length - 2 && x > knots[k + 1][0]) k++;
                float t = SmoothStep(knots[k][0], knots[k + 1][0], x);
                float ry = Mathf.Lerp(knots[k][1], knots[k + 1][1], t);
                float rz = Mathf.Lerp(knots[k][2], knots[k + 1][2], t);
                float yOff = Mathf.Lerp(knots[k][3], knots[k + 1][3], t);
                float zOff = Mathf.Lerp(knots[k][4], knots[k + 1][4], t) * side;
                return new Vector3(x, yOff + Mathf.Sin(theta) * ry, zOff + Mathf.Cos(theta) * rz);
            });
        }

        private static Mesh BuildSculptedPalmMesh()
        {
            return BuildLoftMesh("Mesh_Palm", 10, 14, (v, theta) =>
            {
                float x = -0.015f + v * 0.105f;
                float widthCurve = Mathf.Sin(Mathf.Pow(v, 0.78f) * Mathf.PI);
                float rz = Mathf.Max(0.002f, 0.030f + widthCurve * 0.014f);
                float ry = Mathf.Max(0.002f, 0.012f + Mathf.Sin(v * Mathf.PI) * 0.006f);
                float archY = -Mathf.Cos(theta) * Mathf.Cos(theta) * 0.003f * Mathf.Sin(v * Mathf.PI);
                return new Vector3(x, archY + Mathf.Sin(theta) * ry, Mathf.Cos(theta) * rz);
            });
        }

        private static Mesh BuildCurvedFingerMesh(float length, float baseRadius)
        {
            return BuildLoftMesh("Mesh_Finger", 10, 8, (v, theta) =>
            {
                float x = v * length;
                float curlY = -Mathf.Pow(v, 1.8f) * length * 0.16f;
                float cap = v > 0.88f ? Mathf.Cos(((v - 0.88f) / 0.12f) * Mathf.PI * 0.5f) : 1f;
                float r = Mathf.Max(0.0008f, baseRadius * (1f - v * 0.28f) * cap);
                return new Vector3(x, curlY + Mathf.Sin(theta) * r * 0.90f, Mathf.Cos(theta) * r);
            });
        }

        private static Mesh BuildContinuousLegMesh(int side)
        {
            float[][] knots =
            {
                new[] { -0.045f, 0.030f, 0.030f,  0.002f, -0.008f },
                new[] {  0.010f, 0.088f, 0.086f,  0.004f,  0.000f },
                new[] {  0.120f, 0.085f, 0.082f,  0.000f,  0.006f },
                new[] {  0.250f, 0.072f, 0.068f, -0.005f,  0.012f },
                new[] {  0.375f, 0.056f, 0.054f, -0.008f,  0.016f },
                new[] {  0.440f, 0.055f, 0.052f, -0.012f,  0.018f },
                new[] {  0.525f, 0.061f, 0.058f, -0.015f,  0.020f },
                new[] {  0.640f, 0.044f, 0.042f, -0.020f,  0.022f },
                new[] {  0.730f, 0.035f, 0.033f, -0.023f,  0.024f },
                new[] {  0.755f, 0.002f, 0.002f, -0.023f,  0.024f }
            };

            return BuildLoftMesh(side < 0 ? "Mesh_Leg_Left" : "Mesh_Leg_Right", 36, 20, (v, theta) =>
            {
                float x = -0.045f + v * (0.755f - (-0.045f));
                int k = 0;
                while (k < knots.Length - 2 && x > knots[k + 1][0]) k++;
                float t = SmoothStep(knots[k][0], knots[k + 1][0], x);
                float ry = Mathf.Lerp(knots[k][1], knots[k + 1][1], t);
                float rz = Mathf.Lerp(knots[k][2], knots[k + 1][2], t);
                float yOff = Mathf.Lerp(knots[k][3], knots[k + 1][3], t);
                float zOff = Mathf.Lerp(knots[k][4], knots[k + 1][4], t) * side;

                float sinT = Mathf.Sin(theta);
                float cosT = Mathf.Cos(theta);
                float dy = sinT > 0f
                    ? 0.005f * Gauss2D(x, cosT, 0.375f, 0f, 0.026f, 0.45f)
                    : -0.007f * Gauss2D(x, cosT, 0.520f, 0f, 0.065f, 0.65f);

                return new Vector3(x, yOff + sinT * ry + dy, zOff + cosT * rz);
            });
        }

        private static Mesh BuildNaturalFootMesh(int side)
        {
            float[][] knots =
            {
                new[] { -0.022f, 0.004f, 0.004f, 0.000f },
                new[] {  0.000f, 0.034f, 0.032f, 0.000f },
                new[] {  0.045f, 0.033f, 0.034f, 0.008f },
                new[] {  0.105f, 0.026f, 0.038f, 0.018f },
                new[] {  0.160f, 0.019f, 0.043f, 0.026f },
                new[] {  0.195f, 0.013f, 0.036f, 0.030f },
                new[] {  0.212f, 0.002f, 0.002f, 0.032f }
            };

            return BuildLoftMesh(side < 0 ? "Mesh_Foot_Left" : "Mesh_Foot_Right", 18, 16, (v, theta) =>
            {
                float lenY = -0.022f + v * (0.212f - (-0.022f));
                int k = 0;
                while (k < knots.Length - 2 && lenY > knots[k + 1][0]) k++;
                float t = SmoothStep(knots[k][0], knots[k + 1][0], lenY);
                float rx = Mathf.Lerp(knots[k][1], knots[k + 1][1], t);
                float rz = Mathf.Lerp(knots[k][2], knots[k + 1][2], t);
                float xOff = Mathf.Lerp(knots[k][3], knots[k + 1][3], t);
                float bigToeShift = SmoothStep(0.14f, 0.20f, lenY) * (-side * 0.006f);
                return new Vector3(xOff + Mathf.Sin(theta) * rx, lenY, bigToeShift + Mathf.Cos(theta) * rz);
            }, true);
        }

        private static Mesh BuildHospitalShortsDrapeMesh()
        {
            return BuildLoftMesh("Mesh_SurgicalDrape", 16, 32, (v, theta) =>
            {
                float x = 0.115f + v * (0.355f - 0.115f);
                float sinT = Mathf.Sin(theta);
                float cosT = Mathf.Cos(theta);

                Vector3 trunkPt = EvalTrunkSurfaceWorld(Mathf.Min(x, 0.255f), theta);
                float thighT = SmoothStep(0.175f, 0.260f, x);

                float halfSpanZ = 0.108f;
                float rEnd = 0.095f;
                float stadY, stadZ;
                float absCos = Mathf.Abs(cosT);
                if (absCos < 0.55f)
                {
                    stadZ = (cosT / 0.55f) * halfSpanZ;
                    stadY = 0.102f + Mathf.Sign(sinT) * rEnd;
                }
                else
                {
                    float capAngle = Mathf.Atan2(sinT, (absCos - 0.55f) / 0.45f);
                    stadZ = Mathf.Sign(cosT) * (halfSpanZ + Mathf.Cos(capAngle) * rEnd);
                    stadY = 0.102f + Mathf.Sin(capAngle) * rEnd;
                }

                float targetY = sinT >= 0f ? Mathf.Max(trunkPt.y, stadY) : Mathf.Min(trunkPt.y, stadY);
                float baseY = Mathf.Lerp(trunkPt.y, targetY, thighT);
                float baseZ = Mathf.Sign(cosT) * Mathf.Max(Mathf.Abs(trunkPt.z), Mathf.Abs(stadZ) * thighT);

                float fold = (Mathf.Sin(x * 46f + cosT * 6f) * 0.0020f + Mathf.Cos(theta * 5f + x * 22f) * 0.0014f) * SmoothStep(-0.3f, 0.4f, sinT);
                float clearance = 0.0065f + Mathf.Max(0f, fold);
                return new Vector3(x, Mathf.Max(0.006f, baseY + sinT * clearance), baseZ + cosT * clearance);
            });
        }

        private static Mesh BuildFlushThighWoundMesh()
        {
            int uSegs = 14, vSegs = 10;
            Vector3[] verts = new Vector3[(uSegs + 1) * (vSegs + 1)];
            Vector2[] uvs = new Vector2[verts.Length];
            int[] tris = new int[uSegs * vSegs * 6];

            for (int j = 0; j <= vSegs; j++)
            {
                float v = (float)j / vSegs;
                float vn = (v - 0.5f) * 2f;
                for (int i = 0; i <= uSegs; i++)
                {
                    float u = (float)i / uSegs;
                    float un = (u - 0.5f) * 2f;
                    float env = Mathf.Sqrt(Mathf.Max(0.01f, 1f - un * un));
                    float x = un * 0.042f;
                    float z = vn * 0.014f * env;
                    float curveDrop = -(z * z) / (2f * 0.075f);
                    float fissure = -0.0018f * Mathf.Exp(-Mathf.Pow(vn / 0.35f, 2f)) * env;
                    int idx = j * (uSegs + 1) + i;
                    verts[idx] = new Vector3(x, 0.0015f + curveDrop + fissure, z);
                    uvs[idx] = new Vector2(u, v);
                }
            }

            int t = 0;
            for (int j = 0; j < vSegs; j++)
            {
                for (int i = 0; i < uSegs; i++)
                {
                    int i0 = j * (uSegs + 1) + i;
                    int i1 = i0 + 1;
                    int i2 = (j + 1) * (uSegs + 1) + i;
                    int i3 = i2 + 1;
                    tris[t++] = i0; tris[t++] = i2; tris[t++] = i1;
                    tris[t++] = i1; tris[t++] = i2; tris[t++] = i3;
                }
            }

            Mesh mesh = new Mesh { name = "Mesh_FlushThighWound" };
            mesh.vertices = verts;
            mesh.uv = uvs;
            mesh.triangles = tris;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        private static Transform CreateSocket(string name, Transform parent, Vector3 localPos)
        {
            GameObject go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = localPos;
            return go.transform;
        }

        private static GameObject CreateSmoothPrimitive(string name, PrimitiveType type, Vector3 localPos, Vector3 localScale, Material mat, Transform parent, Quaternion? rot = null)
        {
            GameObject go = GameObject.CreatePrimitive(type);
            go.name = name;
            go.transform.SetParent(parent, false);
            go.transform.localPosition = localPos;
            go.transform.localScale = localScale;
            if (rot.HasValue) go.transform.localRotation = rot.Value;
            Collider col = go.GetComponent<Collider>();
            if (col != null) UnityEngine.Object.DestroyImmediate(col);
            Renderer r = go.GetComponent<Renderer>();
            if (r != null && mat != null) r.sharedMaterial = mat;
            return go;
        }

        private static GameObject CreateMeshGO(string name, Mesh mesh, Material mat, Transform parent, Vector3 localPos, Quaternion? rot = null)
        {
            GameObject go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = localPos;
            if (rot.HasValue) go.transform.localRotation = rot.Value;
            MeshFilter mf = go.AddComponent<MeshFilter>();
            mf.sharedMesh = mesh;
            MeshRenderer mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            return go;
        }
    }
}
#endif
