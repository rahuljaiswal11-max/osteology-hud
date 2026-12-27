# Osteology HUD — AR Facial Landmark & Telemetry Bench

A real-time, client-side AR/HUD Facial Osteology & Computer Vision Telemetry web application built with **React, TypeScript, Vite, Tailwind CSS, Framer Motion, Three.js, and MediaPipe Face Landmarker**, plus an optional **Python/OpenCV FastAPI companion service (`cv_service/`)**.

> **Honesty & Non-Diagnostic Disclaimer**
>
> This project operates strictly on **standard RGB camera frames**. It does **not** emit or simulate real X-ray radiation, measure clinical bone density, reconstruct patient-specific CT anatomy, or perform biometric identity verification or medical diagnosis. The 3D cranial/maxillofacial overlay is an **anatomically proportioned procedural mesh** aligned to 2D/3D facial landmarks for computer vision, AR shader, and telemetry visualization research. Synthetic/fallback streams are always labeled **UNVERIFIED / DEMO TELEMETRY**.

---

## Operating Modes

1. **Live AR HUD Mode (`live`)**
   - Uses `navigator.mediaDevices.getUserMedia` + **MediaPipe Face Landmarker** (478 landmarks + iris centers + 4×4 facial transformation matrix).
   - Preserves the **raw camera feed** (zero beautification, skin smoothing, or geometry warping; optional horizontal mirror toggle only).
   - Gracefully handles missing webcams, denied permissions, offline model loads, and temporary occlusions (900 ms grace hold before `TRACKING LOST`).
2. **Dataset / Video Replay Mode (`replay`)**
   - Ships with a deterministic 180-frame research sequence over the built-in lab reference capture (`public/assets/lab_sensor_subject.jpg`) covering baseline hold, yaw sweep, pitch/roll check, simulated plate occlusion, and recovery.
   - Frame-accurate scrub bar, play/pause, step buttons, speed control (`0.5× / 1× / 2×`), confidence sparkline, and **CSV / JSON telemetry export**.
   - Supports uploading local **MP4 / WebM videos or images** for frame inspection.
3. **Sensor-Plate Calibration Demo (`demo`)**
   - Displays the raw lab reference frame (developer with wired over-ear headphones holding an etched optical calibration plate) with the face-anchored volumetric 3D skull shader, corner L-brackets, mm-proxy tick rulers, anchor callout vectors, fiducial plate overlay, and live scanline sweep.
   - Always displays an explicit **UNVERIFIED / DEMO TELEMETRY** badge.

---

## Architecture

```text
osteology-hud/
├── public/assets/lab_sensor_subject.jpg  # Unedited raw lab reference portrait
├── src/
│   ├── cv/
│   │   ├── types.ts                      # Tracking, pose, ROI, shader, calibration & log schemas
│   │   ├── filters.ts                    # One Euro adaptive filter, EMA smoother & RMS jitter estimator
│   │   ├── poseSolver.ts                 # Matrix/geometric head-pose solver, ROI & IPD distance proxy
│   │   ├── referenceLandmarks.ts         # Calibrated fallback landmarks & 180-frame replay generator
│   │   ├── faceTracker.ts                # Lazy MediaPipe Face Landmarker wrapper (GPU→CPU + grace hold)
│   │   └── remoteBackendClient.ts        # Optional REST adapter for cv_service/
│   ├── ar/
│   │   ├── skullGeometry.ts              # Procedural cranium, orbits, piriform aperture, zygoma, maxilla, teeth, mandible & sutures
│   │   ├── shaders.ts                    # Custom GLSL CT-like Fresnel, slice clipping, scanline sweep & feathering
│   │   ├── occlusionMask.ts              # Soft radial edge feathering without raw video warping
│   │   └── OsteologyScene.ts             # Raw Three.js WebGL renderer synced to camera intrinsics
│   ├── hud/
│   │   ├── hudRenderer.ts                # 2D canvas L-brackets, mm* tick rulers, crosshairs, vectors, plate box
│   │   └── telemetryFormat.ts            # Monospace formatters & CSV/JSON export
│   ├── store/useHudStore.ts              # Zustand store + localStorage persistence
│   └── components/                       # HeaderBar, ViewportCanvas, TelemetryRail, ControlDrawer, ReplayTimeline, CalibrationModal
└── cv_service/                           # Optional FastAPI + OpenCV batch/WebSocket quality service
    ├── main.py
    ├── analyzer.py
    ├── requirements.txt
    └── README.md
```

---

## Commands

```bash
# 1. Install dependencies
npm install

# 2. Start local development server (http://localhost:5173)
npm run dev

# 3. Type-check & build production bundle
npm run build

# 4. Lint source files
npm run lint

# 5. Preview production build locally
npm run preview
```

### Optional Python / OpenCV Companion Service

The web app works **100% client-side** without starting Python. For batch video stability/sharpness analysis:

```bash
cd cv_service
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

---

## Browser Requirements & Limitations

- **Camera permissions**: `getUserMedia` requires `https://` or `http://localhost`.
- **MediaPipe model loading**: Live AR fetches the MediaPipe WASM runtime and `face_landmarker.task` model lazily from CDN on first camera start. If offline or blocked, the app degrades cleanly without crashing.
- **Accuracy & occlusion**:
  - Extreme yaw (>35°), pitch (>25°), heavy backlit glare, or objects covering the eyes/nose reduce landmark stability and trigger the grace-hold fade state.
  - Monocular IPD distance (`Dist Proxy*`) and millimeter ruler ticks (`MM*`) are geometric approximations relative to the user's configured reference IPD (default `63 mm`) — not true depth-sensor metrology.
  - Beards, eyeglasses, eyebrows, and over-ear headphones are softened via the **Edge Feather** shader slider rather than true per-pixel LiDAR occlusion.

---

## Verification Steps

1. Run `npm run build` and `npx tsc --noEmit` — verify zero TypeScript or bundler errors.
2. Run `npm run lint` — verify clean ESLint pass.
3. Open the app in a browser **without a webcam attached**:
   - Confirm initial load shows **Sensor-Plate Demo** with the `UNVERIFIED / DEMO TELEMETRY` badge, aligned volumetric skull mesh, L-brackets, tick rulers, and telemetry rail.
   - Switch to **Dataset Replay**, scrub across frames `120–141` to inspect simulated `PLATE_PARTIAL_OCCLUSION` grace-hold behavior, and export CSV/JSON.
   - Switch to **Live AR** without a camera to verify the graceful `No Live Webcam Available` fallback with one-click Demo / Upload recovery.
   - Toggle **9:16** and **3:4** aspect presets, shader clipping planes (`Axial Clip Y`, `Coronal Clip Z`), HUD layers, and **PNG** snapshot / **REC** HUD capture.
