# TraumaCraft: ER Surgeon & Real Physiology Sim
**Unity 6 / 2022.3 LTS (URP) | Package ID:** `com.royals.iculab` | **Targets:** Android (IL2CPP ARM64) & iOS (60 FPS Mobile-First)

## Project Structure
- `Assets/Scripts/PhysiologyEngine.cs` — Continuous `FixedUpdate` human physiology engine (`HeartRate`, `SystolicBP`/`DiastolicBP`, `BloodVolume`, `SpO2`, `RespiratoryRate`, `CoreTemp`, `BrainOxygenHealth`), 6-state `CardiacRhythm` machine (`NormalSinus`, `SinusTachycardia`, `SinusBradycardia`, `VTach`, `VFib`, `Asystole`), cyanosis shader driver (`_CyanosisFactor`), chest breathing/CPR animation, and URP critical Vignette pulse.
- `Assets/Scripts/PharmacologySystem.cs` — Pharmacokinetics engine (onset, peak, half-life decay, overdose toxicity): IV Saline, Blood Transfusion, Epinephrine (1mg; >3 rapid doses induce VTach/VFib), Atropine (0.5mg), Amiodarone (300mg), Naloxone (Narcan), and Antihistamine.
- `Assets/Scripts/VitalMonitorUI.cs` — 3D Wall-Mounted ICU Vital Monitor with left-to-right erasing scan-bar `LineRenderer` waveforms (procedural P-Q-R-S-T ECG + pulse-pressure-scaled Cyan Pleth/$SpO_2$), TextMeshPro numeric readouts, and flashing critical alarm border.
- `Assets/Scripts/MedicalAudioHaptics.cs` — Procedural runtime-synthesized hospital audio (real-time $SpO_2$ pitch-shifting ECG beep, continuous `2000Hz` Asystole flatline tone, double-beep critical alarm, rising Defib capacitor whine, shock discharge, needle decompression HISS, Ambu-bag whoosh, CPR thud) + native Android `Vibrator` & iOS haptics.
- `Assets/Scripts/CPRMinigameController.cs` — AHA 100–120 BPM chest compression rhythm evaluator, visual metronome ring, sternum tap raycast, ribcage depression animation, cerebral perfusion preservation, and transient arterial BP waves.
- `Assets/Scripts/DefibrillatorController.cs` — 3D Left/Right paddle placement, Joule dial (`100J`, `150J`, `200J`, `300J`), hold-to-charge whine, flashing `SHOCK / CLEAR!` button, electric arc VFX + screen flash + patient body jolt, and ACLS Asystole non-shockable warning.
- `Assets/Scripts/AirwayAndChestTools.cs` — `MedicalToolManager`, `BleedingControlTool` (Tourniquet tightening slider + arterial blood spray), `AirwayTool` (Ambu-Bag rhythmic ventilation + Endotracheal Intubation), `ThoracostomyTool` (2nd ICS Needle Decompression + air hiss VFX), and `SurgicalClampTool` (internal abdominal hemostasis).
- `Assets/Scripts/DiagnosticScanner.cs` + `Assets/Shaders/URP_XRayScanner.shader` + `Assets/Shaders/URP_XRayScannerMask.shader` — Draggable 3D handheld X-Ray/Ultrasound scanner using URP Stencil Ref `7` masking to reveal bones and internal pathologies (collapsed lung, splenic rupture) only inside the scanner screen.
- `Assets/Shaders/URP_PatientSkinCyanosis.shader` — Mobile-optimized URP HLSL skin shader with `_CyanosisFactor` (bluish-pale lips/skin when $SpO_2 < 85\%$) and `_PallorFactor` (hemorrhagic shock pallor).
- `Assets/Scripts/TraumaCaseSO.cs` & `Assets/Scripts/CaseManager.cs` — Modular `ScriptableObject` architecture with all 5 complete trauma cases (Cases 1–3 Free, Cases 4–5 Pro) + Open Physiology Lab Sandbox Mode + real-time win/loss & `S`/`A`/`B`/`C` grading debrief.
- `Assets/Scripts/ERCameraController.cs` — 4 smooth camera presets (`Overview`, `HeadAirway`, `ChestThorax`, `MonitorZoom`) + 1-finger drag orbital look-around + 2-finger pinch-to-zoom.
- `Assets/Scripts/ProgressionAndStoreManager.cs` — Freemium Pro Surgeon Pass (`com.royals.iculab.pro_surgeon_pass`), `IIAPProvider` hook for Unity IAP / Google Play Billing, and 1-Tap Shareable Result Card screenshot + native Android Share Sheet.
- `Assets/Scripts/TraumaCraftHUDController.cs` — Complete mobile ER HUD wiring all tools, syringes, camera presets, Sandbox Lab triggers, Case Selector, Debrief Card, and Pro Store modal.
- `Assets/Editor/TraumaBaySceneBuilder.cs` — 1-click Editor menu tool (`TraumaCraft -> Build Complete ER Project & Scene`) that configures `com.royals.iculab`, URP Post-Processing (Bloom + Vignette), generates all 6 `TraumaCaseSO` `.asset` files, and builds `Assets/Scenes/TraumaBay_Main.unity`.

## Quick Start in Unity Hub
1. Open this folder (`d:\apps_and_games\EDUCATION APPS\ICU Lab`) in **Unity 6 (`6000.6.8f1`)** or **Unity 2022.3 LTS**.
2. In the Unity top menu bar, click **`TraumaCraft -> Build Complete ER Project & Scene`**.
3. Press **Play** to launch `TraumaBay_Main.unity` immediately!
# ICU-Lab
