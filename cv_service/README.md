# Companion OpenCV CV Service (`cv_service/`)

Optional Python backend for offline video batch analysis, exposure/blur stability checks, and WebSocket frame telemetry. The main web app works 100% client-side in the browser without starting this service.

> **Non-diagnostic notice:** This service runs standard RGB computer vision heuristics (OpenCV Haar frontal face detection, Laplacian sharpness, exposure ratios). It does **not** perform X-ray imaging, bone-density measurement, or clinical/biometric diagnosis.

## Setup & Run

```bash
cd cv_service
python3 -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

## Endpoints

- `GET /health` — Service status, OpenCV version, non-diagnostic disclaimer.
- `POST /analyze/frame` — Multipart image upload returning luminance, sharpness, exposure clip ratios, and normalized frontal bbox.
- `POST /analyze/video` — Multipart MP4/WebM upload returning sampled frame metrics and sequence stability summary (`detection_rate`, `bbox_center_jitter_px_norm`).
- `WS /ws/stream` — Accepts `{ "seq": 1, "image_base64": "data:image/jpeg;base64,..." }` and returns real-time frame quality metrics.
