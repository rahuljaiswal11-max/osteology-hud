import type {
  AnatomicalAnchors,
  BoundingBoxNorm,
  CalibrationProfile,
  HeadPose,
  Landmark3D,
} from './types';

// Standard MediaPipe 478 Face Landmarker key indices
export const MP_INDEX = {
  forehead: 10,
  nasion: 168,
  noseTip: 1,
  subnasale: 2,
  chin: 152,
  leftEyeOuter: 33,
  leftEyeInner: 133,
  rightEyeInner: 362,
  rightEyeOuter: 263,
  leftIris: 468,
  rightIris: 473,
  leftZygoma: 234,
  rightZygoma: 454,
  leftGonion: 172,
  rightGonion: 397,
  upperLip: 13,
  lowerLip: 14,
  leftMouth: 61,
  rightMouth: 291,
} as const;

const RAD_TO_DEG = 180 / Math.PI;

function avgPoint(a: Landmark3D, b: Landmark3D): Landmark3D {
  return {
    x: (a.x + b.x) * 0.5,
    y: (a.y + b.y) * 0.5,
    z: (a.z + b.z) * 0.5,
  };
}

function getLandmark(landmarks: Landmark3D[], idx: number): Landmark3D {
  return landmarks[idx] ?? landmarks[0] ?? { x: 0.5, y: 0.5, z: 0 };
}

export function extractAnchors(landmarks: Landmark3D[]): AnatomicalAnchors {
  const hasIris = landmarks.length >= 474;
  const leftEyeCenter = hasIris
    ? getLandmark(landmarks, MP_INDEX.leftIris)
    : avgPoint(
        getLandmark(landmarks, MP_INDEX.leftEyeOuter),
        getLandmark(landmarks, MP_INDEX.leftEyeInner),
      );
  const rightEyeCenter = hasIris
    ? getLandmark(landmarks, MP_INDEX.rightIris)
    : avgPoint(
        getLandmark(landmarks, MP_INDEX.rightEyeInner),
        getLandmark(landmarks, MP_INDEX.rightEyeOuter),
      );

  return {
    nasion: getLandmark(landmarks, MP_INDEX.nasion),
    noseTip: getLandmark(landmarks, MP_INDEX.noseTip),
    leftEyeCenter,
    rightEyeCenter,
    leftZygoma: getLandmark(landmarks, MP_INDEX.leftZygoma),
    rightZygoma: getLandmark(landmarks, MP_INDEX.rightZygoma),
    leftGonion: getLandmark(landmarks, MP_INDEX.leftGonion),
    rightGonion: getLandmark(landmarks, MP_INDEX.rightGonion),
    chin: getLandmark(landmarks, MP_INDEX.chin),
    forehead: getLandmark(landmarks, MP_INDEX.forehead),
    upperLip: getLandmark(landmarks, MP_INDEX.upperLip),
    lowerLip: getLandmark(landmarks, MP_INDEX.lowerLip),
  };
}

/**
 * Extract Euler angles (degrees) from MediaPipe 4x4 column-major facial transformation matrix
 * when available, otherwise derive a stable geometric approximation from anatomical anchors.
 */
export function solveHeadPose(
  landmarks: Landmark3D[],
  anchors: AnatomicalAnchors,
  matrix4?: number[],
): HeadPose {
  const tx = anchors.nasion.x - 0.5;
  const ty = anchors.nasion.y - 0.5;
  const tz = anchors.nasion.z;

  if (matrix4 && matrix4.length === 16) {
    // Column-major 3x3 upper-left rotation submatrix
    const r00 = matrix4[0];
    const r10 = matrix4[1];
    const r20 = matrix4[2];
    const r21 = matrix4[6];
    const r22 = matrix4[10];

    const sy = Math.hypot(r00, r10);
    const singular = sy < 1e-6;
    let pitchRad: number;
    let yawRad: number;
    let rollRad: number;

    if (!singular) {
      pitchRad = Math.atan2(r21, r22);
      yawRad = Math.atan2(-r20, sy);
      rollRad = Math.atan2(r10, r00);
    } else {
      pitchRad = Math.atan2(-matrix4[9], matrix4[5]);
      yawRad = Math.atan2(-r20, sy);
      rollRad = 0;
    }

    return {
      pitch: clamp(pitchRad * RAD_TO_DEG, -65, 65),
      yaw: clamp(yawRad * RAD_TO_DEG, -75, 75),
      roll: clamp(-rollRad * RAD_TO_DEG, -55, 55),
      tx,
      ty,
      tz,
      matrix4,
    };
  }

  // Fallback geometric Euler estimate from key landmarks
  const dxEye = anchors.rightEyeCenter.x - anchors.leftEyeCenter.x;
  const dyEye = anchors.rightEyeCenter.y - anchors.leftEyeCenter.y;
  const ipd = Math.hypot(dxEye, dyEye) || 0.001;

  const roll = Math.atan2(dyEye, dxEye) * RAD_TO_DEG;

  const eyeMidX = (anchors.leftEyeCenter.x + anchors.rightEyeCenter.x) * 0.5;
  const eyeMidY = (anchors.leftEyeCenter.y + anchors.rightEyeCenter.y) * 0.5;
  const yaw = clamp(((anchors.noseTip.x - eyeMidX) / ipd) * 58, -70, 70);

  const faceHeight = Math.max(0.05, anchors.chin.y - anchors.forehead.y);
  const expectedNoseRatio = 0.48;
  const actualNoseRatio = (anchors.noseTip.y - eyeMidY) / faceHeight;
  const pitch = clamp((actualNoseRatio - expectedNoseRatio) * 145, -55, 55);

  return {
    pitch,
    yaw,
    roll,
    tx,
    ty,
    tz: landmarks[MP_INDEX.noseTip]?.z ?? tz,
  };
}

export function computeBounds(landmarks: Landmark3D[]): BoundingBoxNorm {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;

  for (let i = 0; i < landmarks.length; i++) {
    const p = landmarks[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const w = Math.max(0.04, maxX - minX);
  const h = Math.max(0.05, maxY - minY);
  return { x: minX, y: minY, w, h };
}

/**
 * Default lower/mid-face maxillofacial ROI box inspired by the osteology HUD bench:
 * locks comfortably from supraorbital brow ridge down past the mandible/menton.
 */
export function computeOsteologyRoi(
  anchors: AnatomicalAnchors,
  fullFace: BoundingBoxNorm,
  aspectRatio = 0.75,
): BoundingBoxNorm {
  const padX = fullFace.w * 0.14;
  const x = Math.max(0.02, fullFace.x - padX);
  const w = Math.min(0.96 - x, fullFace.w + padX * 2);

  // Span slightly above brows down just below chin (keeping separation from lower calibration plate)
  const topY = Math.max(0.04, anchors.forehead.y - fullFace.h * 0.11);
  const bottomY = Math.min(0.94, anchors.chin.y + fullFace.h * 0.035);
  const h = Math.max(0.12, bottomY - topY);

  // Keep valid aspect-aware minimums without distorting raw video
  void aspectRatio;
  return { x, y: topY, w, h };
}

export function computeIpdNorm(anchors: AnatomicalAnchors, aspectRatio = 0.75): number {
  const dx = anchors.rightEyeCenter.x - anchors.leftEyeCenter.x;
  const dy = (anchors.rightEyeCenter.y - anchors.leftEyeCenter.y) / Math.max(0.25, aspectRatio);
  return Math.hypot(dx, dy);
}

/**
 * Approximate camera-to-subject distance proxy (cm) using calibrated IPD ratio.
 * Explicitly a monocular geometric proxy, not LiDAR or clinical stereophotogrammetry.
 */
export function estimateDistanceCmProxy(
  ipdNorm: number,
  calibration: CalibrationProfile,
): number {
  const safeIpd = Math.max(0.03, ipdNorm);
  const refIpd = Math.max(0.05, calibration.referenceIpdNorm || 0.16);
  const dist = (calibration.referenceDistanceCm * refIpd) / safeIpd;
  return clamp(dist, 22, 160);
}

export function computeTrackingConfidence(
  anchors: AnatomicalAnchors,
  pose: HeadPose,
  fullFace: BoundingBoxNorm,
): number {
  // Penalize extreme profile angles and tiny/clipped bounding boxes
  const yawPenalty = Math.max(0, (Math.abs(pose.yaw) - 18) / 55) * 0.35;
  const pitchPenalty = Math.max(0, (Math.abs(pose.pitch) - 15) / 50) * 0.25;
  const edgeMargin = Math.min(
    fullFace.x,
    fullFace.y,
    1 - (fullFace.x + fullFace.w),
    1 - (fullFace.y + fullFace.h),
  );
  const edgePenalty = edgeMargin < 0.02 ? 0.25 : 0;
  const sizeScore = fullFace.w < 0.1 ? 0.65 : fullFace.w > 0.75 ? 0.78 : 1.0;

  // Check basic bilateral symmetry plausibility between eyes and zygoma
  const eyeDist = Math.abs(anchors.rightEyeCenter.x - anchors.leftEyeCenter.x);
  const symBonus = eyeDist > 0.04 ? 0.96 : 0.55;

  return clamp(symBonus * sizeScore - yawPenalty - pitchPenalty - edgePenalty, 0.15, 0.99);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
