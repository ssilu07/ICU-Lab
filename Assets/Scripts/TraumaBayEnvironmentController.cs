using UnityEngine;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Part 2 Runtime Environment Controller for TraumaCraft (com.royals.iculab).
    /// Drives live IV bag fluid drain + drip droplets, Code Blue overhead strip pulse,
    /// Monitor 360-degree alarm bar, O2 flowmeter ball, overhead surgical lamp aiming,
    /// and dynamic coiled defibrillator cords at 60 FPS on Mobile URP.
    /// </summary>
    public class TraumaBayEnvironmentController : MonoBehaviour
    {
        [Header("Core References")]
        public PhysiologyEngine Physiology;
        public PharmacologySystem Pharmacology;

        [Header("IV Stand System")]
        public Transform SalineFillPivot;
        public Transform BloodFillPivot;
        public Transform SalineDroplet;
        public Transform BloodDroplet;

        [Header("Headwall & Alarms")]
        public Transform O2FlowmeterBall;
        public Renderer CodeBlueStripRenderer;
        public Light CodeBluePointLight;
        public Renderer MonitorAlarmBarRenderer;

        [Header("Overhead Surgical Lamp")]
        public Transform LampHeadPivot;

        [Header("Defibrillator Coiled Cords")]
        public LineRenderer LeftPaddleCord;
        public LineRenderer RightPaddleCord;
        public Transform LeftCordOrigin;
        public Transform RightCordOrigin;
        public Transform LeftPaddleTransform;
        public Transform RightPaddleTransform;

        private float _salineLevel = 1f;
        private float _bloodLevel = 1f;
        private MaterialPropertyBlock _codeBlueMPB;
        private MaterialPropertyBlock _alarmBarMPB;
        private readonly Vector3[] _cordPts = new Vector3[24];

        private void Awake()
        {
            _codeBlueMPB = new MaterialPropertyBlock();
            _alarmBarMPB = new MaterialPropertyBlock();
            if (LeftPaddleCord != null) LeftPaddleCord.positionCount = _cordPts.Length;
            if (RightPaddleCord != null) RightPaddleCord.positionCount = _cordPts.Length;
        }

        private void Update()
        {
            float dt = Time.deltaTime;
            float t = Time.time;

            bool isCritical = Physiology != null && (Physiology.IsInCardiacArrest || Physiology.IsCritical);
            bool isArrest = Physiology != null && Physiology.IsInCardiacArrest;

            // 1. Code Blue Strip & Monitor 360° Alarm Bar
            if (CodeBlueStripRenderer != null)
            {
                Color c = isCritical
                    ? Color.Lerp(new Color(0.6f, 0.04f, 0.05f), new Color(2.8f, 0.12f, 0.14f), 0.5f + 0.5f * Mathf.Sin(t * (isArrest ? 11f : 5.5f)))
                    : new Color(0.45f, 0.24f, 0.04f);
                _codeBlueMPB.SetColor("_EmissionColor", c);
                CodeBlueStripRenderer.SetPropertyBlock(_codeBlueMPB);
            }
            if (CodeBluePointLight != null)
            {
                float pulse = 0.5f + 0.5f * Mathf.Sin(t * (isArrest ? 11f : 5.5f));
                CodeBluePointLight.color = isCritical ? new Color(1f, 0.12f, 0.16f) : new Color(1f, 0.62f, 0.22f);
                CodeBluePointLight.intensity = isCritical ? (1.6f + pulse * 3.2f) : 0.45f;
            }
            if (MonitorAlarmBarRenderer != null)
            {
                float pulse = 0.5f + 0.5f * Mathf.Sin(t * 9f);
                Color barCol = isCritical ? new Color(2.4f * (0.4f + 0.6f * pulse), 0.08f, 0.1f) : new Color(0.15f, 1.4f, 0.35f);
                _alarmBarMPB.SetColor("_EmissionColor", barCol);
                MonitorAlarmBarRenderer.SetPropertyBlock(_alarmBarMPB);
            }

            // 2. O2 Flowmeter Floating Ball
            if (O2FlowmeterBall != null && Physiology != null)
            {
                bool o2On = Physiology.IsIntubated || Physiology.IsOxygenMaskOn;
                float targetY = o2On ? (0.06f + Mathf.Sin(t * 8f) * 0.008f) : -0.05f;
                Vector3 lp = O2FlowmeterBall.localPosition;
                lp.y = Mathf.Lerp(lp.y, targetY, 1f - Mathf.Exp(-8f * dt));
                O2FlowmeterBall.localPosition = lp;
            }

            // 3. IV Bags Drain & Drip Droplets
            bool infusingSaline = HasActiveDrug(DrugType.IVSaline);
            bool infusingBlood = HasActiveDrug(DrugType.BloodTransfusion);

            if (infusingSaline) _salineLevel = Mathf.Max(0.18f, _salineLevel - dt * 0.025f);
            if (infusingBlood) _bloodLevel = Mathf.Max(0.18f, _bloodLevel - dt * 0.028f);

            if (SalineFillPivot != null)
                SalineFillPivot.localScale = new Vector3(1f, _salineLevel, 1f);
            if (BloodFillPivot != null)
                BloodFillPivot.localScale = new Vector3(1f, _bloodLevel, 1f);

            if (SalineDroplet != null)
            {
                float speed = infusingSaline ? 2.8f : 0.45f;
                Vector3 p = SalineDroplet.localPosition;
                p.y = -0.135f - ((t * speed) % 1f) * 0.075f;
                SalineDroplet.localPosition = p;
            }
            if (BloodDroplet != null)
            {
                BloodDroplet.gameObject.SetActive(infusingBlood);
                if (infusingBlood)
                {
                    Vector3 p = BloodDroplet.localPosition;
                    p.y = -0.135f - ((t * 2.6f) % 1f) * 0.075f;
                    BloodDroplet.localPosition = p;
                }
            }

            // 4. Coiled Defibrillator Cords
            UpdateCoiledCord(LeftPaddleCord, LeftCordOrigin, LeftPaddleTransform);
            UpdateCoiledCord(RightPaddleCord, RightCordOrigin, RightPaddleTransform);
        }

        public void ResetFluids()
        {
            _salineLevel = 1f;
            _bloodLevel = 1f;
        }

        private bool HasActiveDrug(DrugType type)
        {
            if (Pharmacology == null || Pharmacology.ActiveDoses == null) return false;
            var doses = Pharmacology.ActiveDoses;
            for (int i = 0; i < doses.Count; i++)
            {
                if (doses[i].Type == type) return true;
            }
            return false;
        }

        private void UpdateCoiledCord(LineRenderer lr, Transform origin, Transform paddle)
        {
            if (lr == null || origin == null || paddle == null) return;
            Vector3 a = origin.position;
            Vector3 b = paddle.position + Vector3.up * 0.04f;
            Vector3 dir = b - a;
            Vector3 perp1 = Vector3.Cross(Vector3.up, dir).normalized;
            if (perp1.sqrMagnitude < 0.001f) perp1 = Vector3.right;
            Vector3 perp2 = Vector3.Cross(dir, perp1).normalized;

            int n = _cordPts.Length;
            for (int i = 0; i < n; i++)
            {
                float u = i / (float)(n - 1);
                Vector3 p = Vector3.Lerp(a, b, u);
                float sag = Mathf.Sin(u * Mathf.PI) * -0.10f;
                float coilR = Mathf.Sin(u * Mathf.PI) * 0.012f;
                float ang = u * Mathf.PI * 14f;
                p.y += sag;
                p += perp1 * (Mathf.Cos(ang) * coilR) + perp2 * (Mathf.Sin(ang) * coilR);
                _cordPts[i] = p;
            }
            lr.SetPositions(_cordPts);
        }
    }
}
