import {
  computeBounds,
  computeIpdNorm,
  computeOsteologyRoi,
  estimateDistanceCmProxy,
  extractAnchors,
  MP_INDEX,
} from './poseSolver';
import type {
  BoundingBoxNorm,
  CalibrationProfile,
  HeadPose,
  Landmark3D,
  ReplayDatasetFrame,
  TrackingFrame,
} from './types';

/**
 * Calibrated optical sensor plate bounds inside public/assets/lab_sensor_subject.jpg (3:4 aspect)
 */
export const REFERENCE_PLATE_BOUNDS: BoundingBoxNorm = {
  x: 0.402,
  y: 0.610,
  w: 0.190,
  h: 0.136,
};

/**
 * Generate an anatomically proportioned 478-point facial landmark cloud aligned to
 * public/assets/lab_sensor_subject.jpg, transformed smoothly by head pose for
 * offline Replay Mode and Sensor-Plate Calibration Demo Mode.
 *
 * Clearly flagged as synthetic/reference fallback — never disguised as live tracking.
 */
export function buildReferenceLandmarks(pose: HeadPose, timeMs = 0): Landmark3D[] {
  const pts: Landmark3D[] = new Array(478);
  const cx = 0.496 + pose.tx * 0.25;
  const cy = 0.398 + pose.ty * 0.25;

  const halfW = 0.158; // cheek-to-cheek half width in 3:4 normalized frame
  const halfH = 0.175; // forehead-to-chin half height

  const yawRad = (pose.yaw * Math.PI) / 180;
  const pitchRad = (pose.pitch * Math.PI) / 180;
  const rollRad = (pose.roll * Math.PI) / 180;

  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  const cosR = Math.cos(rollRad);
  const sinR = Math.sin(rollRad);

  const project = (lx: number, ly: number, lz: number): Landmark3D => {
    // Rotate around local face center (yaw -> pitch -> roll)
    const x1 = lx * cosY + lz * sinY;
    const z1 = -lx * sinY + lz * cosY;
    const y2 = ly * cosP - z1 * sinP;
    const z2 = ly * sinP + z1 * cosP;
    const x3 = x1 * cosR - y2 * sinR;
    const y3 = x1 * sinR + y2 * cosR;

    const persp = 1.0 / (1.0 - z2 * 0.45);
    return {
      x: cx + x3 * halfW * persp,
      y: cy + y3 * halfH * persp,
      z: z2 * 0.14,
    };
  };

  // Fill structured parametric face oval + feature rings so mesh/wireframe previews look authentic
  for (let i = 0; i < 478; i++) {
    const t = i / 478;
    const ring = i % 16;
    const phi = (i * 2.399963) % (Math.PI * 2); // golden angle spread across face dome
    const rad = 0.12 + 0.86 * Math.sqrt(((i * 37) % 478) / 478);
    const lx = Math.cos(phi) * rad * 0.88;
    const ly = Math.sin(phi) * rad * 0.96 - (ring < 4 ? 0.04 : 0);
    // Protrude center/nose dome forward slightly
    const domeZ = Math.max(0, 1 - (lx * lx * 0.8 + ly * ly * 0.65)) * 0.52 - 0.12;
    const breath = Math.sin(timeMs * 0.0012 + t * 6.28) * 0.002;
    pts[i] = project(lx, ly, domeZ + breath);
  }

  // Exact anatomical anchor positions calibrated to public/assets/lab_sensor_subject.jpg
  pts[MP_INDEX.forehead] = project(0.0, -0.84, 0.16);
  pts[MP_INDEX.nasion] = project(0.0, -0.21, 0.34);
  pts[MP_INDEX.noseTip] = project(0.0, 0.24, 0.56);
  pts[MP_INDEX.subnasale] = project(0.0, 0.36, 0.38);
  pts[MP_INDEX.chin] = project(0.0, 1.01, 0.18);

  pts[MP_INDEX.leftEyeOuter] = project(-0.68, -0.23, 0.12);
  pts[MP_INDEX.leftEyeInner] = project(-0.30, -0.22, 0.22);
  pts[MP_INDEX.rightEyeInner] = project(0.30, -0.22, 0.22);
  pts[MP_INDEX.rightEyeOuter] = project(0.68, -0.23, 0.12);
  pts[MP_INDEX.leftIris] = project(-0.505, -0.23, 0.20);
  pts[MP_INDEX.rightIris] = project(0.505, -0.23, 0.20);

  pts[MP_INDEX.leftZygoma] = project(-0.98, 0.08, -0.14);
  pts[MP_INDEX.rightZygoma] = project(0.98, 0.08, -0.14);
  pts[MP_INDEX.leftGonion] = project(-0.79, 0.61, -0.16);
  pts[MP_INDEX.rightGonion] = project(0.79, 0.61, -0.16);

  pts[MP_INDEX.upperLip] = project(0.0, 0.54, 0.36);
  pts[MP_INDEX.lowerLip] = project(0.0, 0.61, 0.34);
  pts[MP_INDEX.leftMouth] = project(-0.40, 0.55, 0.22);
  pts[MP_INDEX.rightMouth] = project(0.40, 0.55, 0.22);

  return pts;
}

/**
 * Deterministic 180-frame research replay sequence showing neutral lock, yaw sweep,
 * pitch tilt, brief simulated occlusion/tracking hold, and recovery.
 */
export function generateReplayDataset(): ReplayDatasetFrame[] {
  const frames: ReplayDatasetFrame[] = [];
  const total = 180; // 6 seconds at 30 fps
  for (let i = 0; i < total; i++) {
    const t = i / 30;
    let yaw: number;
    let pitch: number;
    let roll = 0;
    let label: string;
    let confidence = 0.94 + Math.sin(i * 0.17) * 0.03;
    let jawOpenRatio = 0;
    let occlusionReason: string | undefined;

    if (i < 35) {
      label = 'CALIBRATION_BASELINE';
      yaw = Math.sin(t * 1.4) * 1.8;
      pitch = Math.cos(t * 1.1) * 1.2;
      roll = Math.sin(t * 0.8) * 0.6;
    } else if (i < 75) {
      label = 'YAW_SWEEP_LR';
      const p = (i - 35) / 40;
      yaw = Math.sin(p * Math.PI * 2) * 18;
      pitch = Math.sin(p * Math.PI) * 3.0;
      confidence = 0.93 - Math.abs(yaw) * 0.007;
    } else if (i < 118) {
      label = 'JAW_ARTICULATION_TEST';
      const p = (i - 75) / 43;
      yaw = Math.sin(p * Math.PI) * 4;
      pitch = Math.sin(p * Math.PI) * 3.5;
      jawOpenRatio = Math.max(0, Math.sin(p * Math.PI)) * 0.78;
      confidence = 0.95;
    } else if (i < 142) {
      label = 'PLATE_PARTIAL_OCCLUSION';
      yaw = 4.5 + Math.sin(t * 4) * 1.2;
      pitch = -3.0;
      confidence = i < 134 ? 0.42 : 0.18;
      occlusionReason = 'LOWER_FACE_OCCLUDED_BY_OPTICAL_PLATE';
    } else {
      label = 'RECOVERY_RELOCK';
      const p = (i - 142) / 38;
      yaw = (1 - p) * 4.5;
      pitch = (1 - p) * -3.0;
      roll = Math.sin(p * Math.PI) * 1.0;
      confidence = Math.min(0.96, 0.55 + p * 0.44);
    }

    frames.push({
      frameIndex: i,
      timestampMs: Math.round(t * 1000),
      label,
      pose: {
        pitch: Number(pitch.toFixed(2)),
        yaw: Number(yaw.toFixed(2)),
        roll: Number(roll.toFixed(2)),
        tx: Number((Math.sin(t * 0.9) * 0.006).toFixed(4)),
        ty: Number((Math.cos(t * 0.7) * 0.004).toFixed(4)),
        tz: Number((Math.sin(t * 0.6) * 0.008).toFixed(4)),
      },
      confidence: Number(Math.max(0.1, Math.min(0.99, confidence)).toFixed(3)),
      jawOpenRatio: Number(jawOpenRatio.toFixed(3)),
      occlusionReason,
    });
  }
  return frames;
}

export function buildSyntheticTrackingFrame(
  pose: HeadPose,
  timestampMs: number,
  frameIndex: number,
  calibration: CalibrationProfile,
  source: TrackingFrame['source'],
  confidence = 0.93,
  occlusionReason?: string,
  includePlate = true,
  jawOpenRatio = 0,
): TrackingFrame {
  const landmarks = buildReferenceLandmarks(pose, timestampMs);
  const anchors = extractAnchors(landmarks);
  if (includePlate) {
    anchors.plateBounds = { ...REFERENCE_PLATE_BOUNDS };
  }
  const fullFaceBounds = computeBounds(landmarks);
  const roi = computeOsteologyRoi(anchors, fullFaceBounds, 0.75);
  const ipdNorm = computeIpdNorm(anchors, 0.75);
  const estimatedDistanceCm = estimateDistanceCmProxy(ipdNorm, calibration);

  return {
    timestampMs,
    frameIndex,
    status: occlusionReason && confidence < 0.35 ? 'grace_hold' : 'demo_synthetic',
    confidence,
    source,
    isSynthetic: true,
    landmarks,
    anchors,
    pose,
    roi,
    fullFaceBounds,
    ipdNorm,
    estimatedDistanceCm,
    jitterPx: source === 'synthetic_demo' ? 0.28 + Math.abs(Math.sin(timestampMs * 0.002)) * 0.12 : 0.19,
    latencyMs: source === 'synthetic_demo' ? 3.8 : 6.1,
    jawOpenRatio,
    hands: [],
    bodyPose: {
      score: 0.88,
      visibility: Array.from({ length: 33 }, () => 0.85),
      landmarks: buildReferenceBodyPose(pose),
    },
    detectedParts: ['SKULL', 'TORSO (DEMO)'],
    occlusionReason,
  };
}

/**
 * Calibrated reference torso/shoulder landmarks aligned to public/assets/lab_sensor_subject.jpg
 * for Demo & Replay verification of the ribcage/clavicle/sternum X-ray engine.
 */
function buildReferenceBodyPose(pose: HeadPose): Landmark3D[] {
  const lms: Landmark3D[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const dx = pose.tx * 0.15;
  const dy = pose.ty * 0.1;
  // Shoulders (#11 left subject / viewer right, #12 right subject / viewer left)
  lms[11] = { x: 0.77 + dx, y: 0.655 + dy, z: 0 };
  lms[12] = { x: 0.22 + dx, y: 0.655 + dy, z: 0 };
  // Elbows & wrists extending down arms
  lms[13] = { x: 0.86 + dx, y: 0.90 + dy, z: 0 };
  lms[14] = { x: 0.12 + dx, y: 0.90 + dy, z: 0 };
  lms[15] = { x: 0.84 + dx, y: 1.05 + dy, z: 0 };
  lms[16] = { x: 0.14 + dx, y: 1.05 + dy, z: 0 };
  // Hips below frame bottom for natural ribcage taper
  lms[23] = { x: 0.66 + dx, y: 1.09 + dy, z: 0 };
  lms[24] = { x: 0.33 + dx, y: 1.09 + dy, z: 0 };
  return lms;
}
