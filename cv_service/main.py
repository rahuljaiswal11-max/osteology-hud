"""Optional FastAPI companion service for offline/lab-bench CV analysis.

Runs alongside the client-side React + MediaPipe + Three.js HUD application.
Intended strictly for reproducible frame quality & landmark stability research.
Non-diagnostic: does not perform X-ray imaging or clinical bone-density estimation.
"""

from __future__ import annotations

import base64
import json
import tempfile
import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from analyzer import FrameAnalyzer, compute_sequence_stability

app = FastAPI(
    title="Osteology HUD — Companion CV Service",
    version="0.1.0",
    description=(
        "Optional OpenCV frame-quality & stability backend for the Facial Osteology "
        "& Telemetry HUD research app. Strictly non-diagnostic."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

analyzer = FrameAnalyzer()


def _decode_image_bytes(raw: bytes) -> np.ndarray:
    buf = np.frombuffer(raw, dtype=np.uint8)
    frame = cv2.imdecode(buf, cv2.IMREAD_COLOR)
    if frame is None:
        raise ValueError("Unable to decode image payload")
    return frame


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "osteology-hud-cv-service",
        "opencv_version": cv2.__version__,
        "diagnostic_disclaimer": (
            "RGB computer vision analysis only. Not X-ray radiation or clinical diagnosis."
        ),
    }


@app.post("/analyze/frame")
async def analyze_frame(file: UploadFile = File(...)) -> dict[str, Any]:
    started = time.perf_counter()
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty upload payload")

    try:
        frame = _decode_image_bytes(raw)
        metrics = analyzer.analyze_bgr(frame)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    latency_ms = round((time.perf_counter() - started) * 1000.0, 2)
    return {
        "mode": "opencv_frame_analysis",
        "latency_ms": latency_ms,
        "metrics": metrics.to_dict(),
    }


@app.post("/analyze/video")
async def analyze_video(
    file: UploadFile = File(...),
    sample_every: int = 3,
    max_frames: int = 300,
) -> dict[str, Any]:
    if sample_every < 1 or max_frames < 1:
        raise HTTPException(status_code=400, detail="sample_every and max_frames must be >= 1")

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty video upload")

    suffix = Path(file.filename or "clip.mp4").suffix or ".mp4"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=True) as tmp:
        tmp.write(raw)
        tmp.flush()

        cap = cv2.VideoCapture(tmp.name)
        if not cap.isOpened():
            raise HTTPException(status_code=422, detail="Could not open uploaded video")

        fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
        results: list[dict[str, Any]] = []
        idx = 0
        try:
            while len(results) < max_frames:
                ok, frame = cap.read()
                if not ok:
                    break
                if idx % sample_every == 0:
                    metrics = analyzer.analyze_bgr(frame)
                    results.append(
                        {
                            "frame_index": idx,
                            "timestamp_sec": round(idx / max(fps, 1e-3), 4),
                            **metrics.to_dict(),
                        }
                    )
                idx += 1
        finally:
            cap.release()

    return {
        "mode": "opencv_batch_video_analysis",
        "source_fps": round(fps, 2),
        "sample_every": sample_every,
        "summary": compute_sequence_stability(results),
        "frames": results,
    }


@app.websocket("/ws/stream")
async def ws_stream(websocket: WebSocket) -> None:
    """Accept JSON messages containing base64 data-URL JPEG/PNG frames and reply with metrics."""
    await websocket.accept()
    try:
        while True:
            payload_text = await websocket.receive_text()
            started = time.perf_counter()
            data = json.loads(payload_text)
            image_b64 = data.get("image_base64", "")
            if "," in image_b64:
                image_b64 = image_b64.split(",", 1)[1]
            raw = base64.b64decode(image_b64)
            frame = _decode_image_bytes(raw)
            metrics = analyzer.analyze_bgr(frame)
            latency_ms = round((time.perf_counter() - started) * 1000.0, 2)
            await websocket.send_json(
                {
                    "seq": data.get("seq"),
                    "latency_ms": latency_ms,
                    "metrics": metrics.to_dict(),
                }
            )
    except WebSocketDisconnect:
        return
    except Exception as exc:
        await websocket.send_json({"error": str(exc)})
        await websocket.close(code=1011)
