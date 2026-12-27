"""Offline and lab-bench image quality & facial geometry stability analyzer.

Explicitly non-diagnostic: operates purely on standard RGB frames using OpenCV
computer vision primitives (sharpness, exposure, contour/face bbox heuristics).
Does NOT perform X-ray imaging, bone-density measurement, or clinical diagnosis.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

import cv2
import numpy as np


@dataclass
class FrameQualityMetrics:
    width: int
    height: int
    mean_luminance: float
    contrast_std: float
    laplacian_sharpness: float
    overexposed_ratio: float
    underexposed_ratio: float
    face_detected: bool
    face_bbox_norm: list[float] | None  # [x, y, w, h] normalized 0..1
    estimated_confidence: float
    warnings: list[str]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class FrameAnalyzer:
    """Lightweight OpenCV analyzer for frame stability & benchmark validation."""

    def __init__(self) -> None:
        cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        self._face_cascade = cv2.CascadeClassifier(cascade_path)

    def analyze_bgr(self, frame: np.ndarray) -> FrameQualityMetrics:
        if frame is None or frame.size == 0:
            raise ValueError("Empty frame provided to FrameAnalyzer")

        height, width = frame.shape[:2]
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

        mean_lum = float(np.mean(gray))
        contrast_std = float(np.std(gray))
        sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        overexposed = float(np.mean(gray >= 250))
        underexposed = float(np.mean(gray <= 8))

        faces = self._face_cascade.detectMultiScale(
            gray,
            scaleFactor=1.1,
            minNeighbors=5,
            minSize=(max(48, width // 8), max(48, height // 8)),
        )

        warnings: list[str] = []
        if mean_lum < 45:
            warnings.append("LOW_LIGHT_EXPOSURE")
        elif mean_lum > 215:
            warnings.append("HIGH_EXPOSURE_CLIP")
        if sharpness < 35:
            warnings.append("MOTION_OR_DEFOCUS_BLUR")
        if overexposed > 0.12:
            warnings.append("SPECULAR_HIGHLIGHT_SATURATION")

        face_bbox_norm: list[float] | None = None
        confidence = 0.0
        if len(faces) > 0:
            # Pick largest frontal detection
            fx, fy, fw, fh = max(faces, key=lambda b: b[2] * b[3])
            face_bbox_norm = [
                round(float(fx / width), 5),
                round(float(fy / height), 5),
                round(float(fw / width), 5),
                round(float(fh / height), 5),
            ]
            # Heuristic confidence combining sharpness & exposure stability (not biometric)
            sharp_score = min(1.0, sharpness / 140.0)
            lum_score = max(0.0, 1.0 - abs(mean_lum - 128.0) / 128.0)
            confidence = round(float(0.6 * sharp_score + 0.4 * lum_score), 3)
        else:
            warnings.append("NO_FRONTAL_FACE_DETECTED")

        return FrameQualityMetrics(
            width=width,
            height=height,
            mean_luminance=round(mean_lum, 2),
            contrast_std=round(contrast_std, 2),
            laplacian_sharpness=round(sharpness, 2),
            overexposed_ratio=round(overexposed, 4),
            underexposed_ratio=round(underexposed, 4),
            face_detected=len(faces) > 0,
            face_bbox_norm=face_bbox_norm,
            estimated_confidence=confidence,
            warnings=warnings,
        )


def compute_sequence_stability(frames: list[dict[str, Any]]) -> dict[str, Any]:
    """Summarize jitter and detection drop rate across an analyzed video sequence."""
    if not frames:
        return {
            "frame_count": 0,
            "detection_rate": 0.0,
            "mean_confidence": 0.0,
            "bbox_center_jitter_px_norm": 0.0,
            "mean_sharpness": 0.0,
        }

    detected = [f for f in frames if f.get("face_detected") and f.get("face_bbox_norm")]
    detection_rate = len(detected) / len(frames)
    mean_conf = float(np.mean([f["estimated_confidence"] for f in frames]))
    mean_sharp = float(np.mean([f["laplacian_sharpness"] for f in frames]))

    centers = [
        (b[0] + b[2] * 0.5, b[1] + b[3] * 0.5)
        for b in (f["face_bbox_norm"] for f in detected)
    ]
    if len(centers) >= 2:
        diffs = [
            float(np.hypot(centers[i][0] - centers[i - 1][0], centers[i][1] - centers[i - 1][1]))
            for i in range(1, len(centers))
        ]
        jitter = float(np.mean(diffs))
    else:
        jitter = 0.0

    return {
        "frame_count": len(frames),
        "detection_rate": round(detection_rate, 4),
        "mean_confidence": round(mean_conf, 4),
        "bbox_center_jitter_px_norm": round(jitter, 6),
        "mean_sharpness": round(mean_sharp, 2),
    }
