<a id="top"></a>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/banner-light.svg" />
  <img src="./assets/banner.svg" alt="Osteology HUD — AR Facial Landmark & Telemetry Bench" width="100%" />
</picture>

<br />

<a href="https://github.com/rahuljaiswal11-max/osteology-hud">
  <img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=15&duration=3200&pause=900&color=38BDF8&center=true&vCenter=true&width=760&height=34&lines=478-point+MediaPipe+Face+Landmarker+%2B+iris+tracking;Custom+GLSL+CT-style+Fresnel%2C+axial+%26+coronal+clip+shaders;Deterministic+180-frame+replay+%2B+CSV%2FJSON+telemetry+export;Optional+Python+%2F+OpenCV+FastAPI+batch+analysis+service" alt="Typing Subtitle" width="100%" />
</a>

<br />

<a href="https://github.com/rahuljaiswal11-max/osteology-hud/stargazers">
  <img src="https://img.shields.io/github/stars/rahuljaiswal11-max/osteology-hud?style=for-the-badge&label=STARS&labelColor=0D1117&color=38BDF8" alt="Stars" />
</a>
<a href="https://github.com/rahuljaiswal11-max/osteology-hud/network/members">
  <img src="https://img.shields.io/github/forks/rahuljaiswal11-max/osteology-hud?style=for-the-badge&label=FORKS&labelColor=0D1117&color=22D3EE" alt="Forks" />
</a>
<a href="https://github.com/rahuljaiswal11-max/osteology-hud/actions/workflows/ci.yml">
  <img src="https://img.shields.io/github/actions/workflow/status/rahuljaiswal11-max/osteology-hud/ci.yml?style=for-the-badge&label=CI_STATUS&labelColor=0D1117&color=818CF8" alt="CI Status" />
</a>
<a href="https://github.com/rahuljaiswal11-max/osteology-hud/commits/main">
  <img src="https://img.shields.io/github/last-commit/rahuljaiswal11-max/osteology-hud?style=for-the-badge&label=LAST_COMMIT&labelColor=0D1117&color=38BDF8" alt="Last Commit" />
</a>
<a href="./LICENSE">
  <img src="https://img.shields.io/badge/LICENSE-MIT-09090B?style=for-the-badge&labelColor=0D1117&color=22D3EE" alt="MIT License" />
</a>

<br /><br />

<p align="center">
  <a href="#-overview">Overview</a> &nbsp;·&nbsp;
  <a href="#-modes">Modes</a> &nbsp;·&nbsp;
  <a href="#-architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#-stack">Stack</a> &nbsp;·&nbsp;
  <a href="#-tree">Tree</a> &nbsp;·&nbsp;
  <a href="#-usage">Usage</a> &nbsp;·&nbsp;
  <a href="#-telemetry">Stats</a> &nbsp;·&nbsp;
  <a href="#-roadmap">Roadmap</a> &nbsp;·&nbsp;
  <a href="#-contributing">Contribute</a>
</p>

</div>

> **Honesty &amp; Non-Diagnostic Disclaimer**
>
> This project operates strictly on **standard RGB camera frames**. It does **not** emit or simulate real X-ray radiation, measure clinical bone density, reconstruct patient-specific CT anatomy, or perform biometric identity verification or medical diagnosis. The 3D cranial/maxillofacial overlay is an **anatomically proportioned procedural mesh** aligned to 2D/3D facial landmarks for computer vision, AR shader, and telemetry visualization research. Synthetic/fallback streams are always labeled **`UNVERIFIED / DEMO TELEMETRY`**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/divider-light.svg" />
  <img src="./assets/divider.svg" alt="" width="100%" />
</picture>

## <a id="-overview"></a>01 // Overview

A real-time, client-side **AR/HUD Facial Osteology &amp; Computer Vision Telemetry** web application built with **React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Three.js, Zustand, and MediaPipe Face Landmarker**, plus an optional **Python / OpenCV FastAPI companion service (`cv_service/`)**.

- **Raw Camera Integrity:** Zero beautification, skin smoothing, or geometry warping (optional horizontal mirror toggle only).
- **Resilient Tracking:** GPU-to-CPU fallback with a 900 ms grace hold before `TRACKING LOST`, plus One Euro adaptive smoothing and RMS jitter telemetry.
- **Extended Vision Modules:** Also includes hand/pose tracking (`handTracker.ts`, `poseTracker.ts`), gesture controls (`gestureController.ts`), and X-ray composite window HUD rendering (`xrayCompositeRenderer.ts`, `xrayWindowHud.ts`).

## <a id="-modes"></a>02 // Operating Modes

| Mode | Identifier | Description |
| :--- | :---: | :--- |
| **Live AR HUD** | `live` | Uses `getUserMedia` + MediaPipe Face Landmarker (478 landmarks + iris centers + 4×4 transform matrix). Gracefully handles missing cameras, denied permissions, offline loads, and occlusions. |
| **Dataset / Video Replay** | `replay` | Deterministic 180-frame research sequence over `public/assets/lab_sensor_subject.jpg` covering baseline hold, yaw sweep, pitch/roll check, simulated plate occlusion, and recovery — with scrub bar, `0.5× / 1× / 2×` speed, sparkline & **CSV / JSON export**. Supports local MP4/WebM/image uploads. |
| **Sensor-Plate Demo** | `demo` | Displays the unedited lab reference capture with face-anchored volumetric 3D skull shader, corner L-brackets, mm-proxy tick rulers, anchor callouts, fiducial plate overlay, and scanline sweep. Always badged **`UNVERIFIED / DEMO TELEMETRY`**. |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/divider-light.svg" />
  <img src="./assets/divider.svg" alt="" width="100%" />
</picture>

## <a id="-architecture"></a>03 // System Architecture

```mermaid
flowchart LR
    classDef obs fill:#0D1117,stroke:#38BDF8,stroke-width:1.4px,color:#F8FAFC
    classDef cyn fill:#09090B,stroke:#22D3EE,stroke-width:1.4px,color:#F8FAFC
    classDef vio fill:#0D1117,stroke:#818CF8,stroke-width:1.4px,color:#F8FAFC

    IN["Camera / Video / Replay"]:::cyn --> CV["src/cv/\nMediaPipe · One Euro · Pose"]:::obs
    CV --> STORE["src/store/\nZustand State"]:::vio
    STORE --> AR["src/ar/\nThree.js · GLSL Skull Shaders"]:::obs
    STORE --> HUD["src/hud/\n2D Brackets · MM* Rulers · Export"]:::obs
    AR --> UI["src/components/\nViewport · TelemetryRail · Drawer"]:::cyn
    HUD --> UI
    IN -. "Optional REST" .-> PY["cv_service/\nFastAPI + OpenCV Analyzer"]:::vio
```

## <a id="-stack"></a>04 // Tech Stack Matrix

<div align="center">

| Layer | Technologies |
| :--- | :--- |
| **Frontend &amp; 3D** | <img src="https://skillicons.dev/icons?i=ts,react,vite,tailwind,threejs&theme=dark" alt="Frontend and 3D" /> |
| **Backend (Optional)** | <img src="https://skillicons.dev/icons?i=py,fastapi,opencv&theme=dark" alt="Python Backend" /> |
| **Tooling** | <img src="https://skillicons.dev/icons?i=nodejs,git,github,githubactions,vscode&theme=dark" alt="Tooling" /> |

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/divider-light.svg" />
  <img src="./assets/divider.svg" alt="" width="100%" />
</picture>

## <a id="-tree"></a>05 // Project Directory Tree

```text
osteology-hud/
├── .github/
│   ├── ISSUE_TEMPLATE/             # Bug report & feature request templates
│   ├── PULL_REQUEST_TEMPLATE.md    # PR review & verification checklist
│   └── workflows/
│       ├── ci.yml                  # TypeScript, ESLint, Vite build & SVG/link validation
│       └── stats-update.yml        # Refreshes codebase telemetry SVGs on push to main
├── assets/                         # Adaptive dark/light animated SVG assets
├── cv_service/                     # Optional FastAPI + OpenCV batch quality analyzer
│   ├── analyzer.py
│   ├── main.py
│   ├── requirements.txt
│   └── README.md
├── data/stats.json                 # Measured source file/line/byte snapshot
├── public/assets/                  # Unedited raw lab reference portrait
├── scripts/update_readme.py        # Zero-dependency stdlib SVG & stats generator
├── src/
│   ├── ar/                         # skullGeometry, shaders, occlusionMask, OsteologyScene, xrayCompositeRenderer
│   ├── components/                 # HeaderBar, ViewportCanvas, TelemetryRail, ControlDrawer, ReplayTimeline, BottomDashboard, CalibrationModal
│   ├── cv/                         # faceTracker, handTracker, poseTracker, gestureController, filters, poseSolver, referenceLandmarks, remoteBackendClient
│   ├── hud/                        # hudRenderer, telemetryFormat, xrayWindowHud
│   └── store/useHudStore.ts        # Zustand store + localStorage persistence
└── server.mjs                      # Production static server entrypoint
```

## <a id="-usage"></a>06 // Installation &amp; Usage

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

The web app runs **100% client-side** without starting Python. For batch video stability/sharpness analysis:

```bash
cd cv_service
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

### Browser Requirements &amp; Limitations

- **Camera permissions:** `getUserMedia` requires `https://` or `http://localhost`.
- **MediaPipe model loading:** Live AR fetches MediaPipe WASM runtime and `face_landmarker.task` lazily from CDN on first camera start. Offline/blocked environments degrade cleanly.
- **Accuracy &amp; occlusion:** Extreme yaw (`>35°`), pitch (`>25°`), glare, or occlusion trigger the 900 ms grace hold. Monocular IPD distance (`Dist Proxy*`) and millimeter ticks (`MM*`) are geometric approximations relative to reference IPD (`63 mm`). Hair/glasses/headphones are softened via **Edge Feather**, not LiDAR occlusion.

### Verification Checklist

1. Run `npm run build` and `npx tsc --noEmit` — zero TypeScript or bundler errors.
2. Run `npm run lint` — clean ESLint pass.
3. Open without a webcam attached: confirm **Sensor-Plate Demo** displays `UNVERIFIED / DEMO TELEMETRY`, scrub Replay frames `120–141` for `PLATE_PARTIAL_OCCLUSION`, verify **Live AR** fallback recovery, toggle `9:16` / `3:4` aspect presets, clipping planes, and PNG/REC export.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/divider-light.svg" />
  <img src="./assets/divider.svg" alt="" width="100%" />
</picture>

## <a id="-telemetry"></a>07 // Codebase Telemetry

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/progress-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/progress-light.svg" />
  <img src="./assets/progress.svg" alt="Osteology HUD Codebase Telemetry" width="100%" />
</picture>

<br />

<details>
<summary><strong>View Module Breakdown Table (auto-generated)</strong></summary>

<br />

<!-- STATS:START -->
| Module | Files | Lines | Size |
| :--- | :---: | :---: | :---: |
| `src/components` | 7 | 2,774 | `106.6 KB` |
| `src/cv` | 9 | 1,686 | `53.1 KB` |
| `src/ar` | 5 | 1,346 | `46.4 KB` |
| `src/hud` | 3 | 1,061 | `32.2 KB` |
| `src/store` | 1 | 445 | `14.7 KB` |
| `src` | 4 | 391 | `8.6 KB` |
| `cv_service` | 2 | 306 | `10.1 KB` |
| `root-config` | 4 | 124 | `4.2 KB` |
<!-- STATS:END -->

</details>

## <a id="-roadmap"></a>08 // Roadmap &amp; Status

| Milestone | Scope | Status |
| :--- | :--- | :---: |
| **Live AR + Demo + Replay** | MediaPipe 478-point tracking, procedural GLSL skull shader, 180-frame replay | `Completed` |
| **Hand / Pose / X-Ray HUD** | `handTracker.ts`, `poseTracker.ts`, `gestureController.ts`, `xrayCompositeRenderer.ts` | `Completed` |
| **Dashboard &amp; CI Automation** | Adaptive dark/light SVGs, automated lint/build CI, templates &amp; telemetry script | `Completed` |
| **Optional OpenCV Service** | Batch video stability &amp; sharpness endpoints in `cv_service/` | `In Progress` |
| **Automated UI Tests** | Headless Playwright regression checks for Demo/Replay/No-Camera fallbacks | `Planned` |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/divider-light.svg" />
  <img src="./assets/divider.svg" alt="" width="100%" />
</picture>

## <a id="-contributing"></a>09 // Contributing &amp; License

See [CONTRIBUTING.md](./CONTRIBUTING.md) and the [PR template](./.github/PULL_REQUEST_TEMPLATE.md). Released under the **[MIT License](./LICENSE)** &copy; 2026 Rahul Jaiswal.

<br />

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/footer-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/footer-light.svg" />
    <img src="./assets/footer.svg" alt="" width="100%" />
  </picture>
  <br />
  <a href="#top"><strong>↑ BACK TO TOP</strong></a>
</div>
