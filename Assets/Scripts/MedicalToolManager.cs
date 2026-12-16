using System;
using UnityEngine;
using UnityEngine.UI;

namespace TraumaCraft.Simulation
{
    public enum MedicalToolType
    {
        None,
        Tourniquet,
        AmbuBag,
        EndotrachealTube,
        CPR,
        Defibrillator,
        ChestNeedle,
        XRayScanner,
        SurgicalClamp
    }

    /// <summary>
    /// Coordinates all hands-on 3D medical tools on the crash cart and patient sockets.
    /// </summary>
    public class MedicalToolManager : MonoBehaviour
    {
        [Header("Core References")]
        public PhysiologyEngine Physiology;
        public MedicalAudioHaptics AudioHaptics;
        public ERCameraController CameraController;

        [Header("Procedure Controllers")]
        public BleedingControlTool BleedingTool;
        public AirwayTool AirwayTool;
        public ThoracostomyTool ThoracostomyTool;
        public SurgicalClampTool SurgicalClampTool;
        public CPRMinigameController CPRController;
        public DefibrillatorController DefibController;
        public DiagnosticScanner ScannerTool;

        public MedicalToolType ActiveTool { get; private set; } = MedicalToolType.None;
        public event Action<MedicalToolType> OnToolSelected;

        public void SelectTool(MedicalToolType tool)
        {
            ActiveTool = tool;

            if (CPRController != null) CPRController.SetCPRMode(tool == MedicalToolType.CPR);
            if (DefibController != null) DefibController.SetDefibPanelActive(tool == MedicalToolType.Defibrillator);
            if (ScannerTool != null) ScannerTool.SetScannerActive(tool == MedicalToolType.XRayScanner);
            if (BleedingTool != null) BleedingTool.SetToolActive(tool == MedicalToolType.Tourniquet);
            if (AirwayTool != null) AirwayTool.SetToolActive(tool == MedicalToolType.AmbuBag || tool == MedicalToolType.EndotrachealTube, tool == MedicalToolType.EndotrachealTube);
            if (ThoracostomyTool != null) ThoracostomyTool.SetToolActive(tool == MedicalToolType.ChestNeedle);
            if (SurgicalClampTool != null) SurgicalClampTool.SetToolActive(tool == MedicalToolType.SurgicalClamp);

            // Auto-focus camera to optimal clinical angle for the chosen tool
            if (CameraController != null)
            {
                switch (tool)
                {
                    case MedicalToolType.AmbuBag:
                    case MedicalToolType.EndotrachealTube:
                        CameraController.SetCameraPreset(ERCameraPreset.HeadAirway);
                        break;
                    case MedicalToolType.CPR:
                    case MedicalToolType.Defibrillator:
                    case MedicalToolType.ChestNeedle:
                    case MedicalToolType.XRayScanner:
                    case MedicalToolType.SurgicalClamp:
                        CameraController.SetCameraPreset(ERCameraPreset.ChestThorax);
                        break;
                    case MedicalToolType.Tourniquet:
                    case MedicalToolType.None:
                        CameraController.SetCameraPreset(ERCameraPreset.Overview);
                        break;
                }
            }

            OnToolSelected?.Invoke(tool);
        }

        public void ResetAllTools()
        {
            SelectTool(MedicalToolType.None);
            if (BleedingTool != null) BleedingTool.ResetState();
            if (AirwayTool != null) AirwayTool.ResetState();
            if (ThoracostomyTool != null) ThoracostomyTool.ResetState();
            if (SurgicalClampTool != null) SurgicalClampTool.ResetState();
            if (CPRController != null) CPRController.ResetStats();
            if (DefibController != null) DefibController.ResetState();
        }
    }
}


