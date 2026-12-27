import { PoseSmoother } from './filters';
import {
  computeBounds,
  computeIpdNorm,
  computeOsteologyRoi,
  computeTrackingConfidence,
  estimateDistanceCmProxy,
  extractAnchors,
  solveHeadPose,
} from './poseSolver';
import type {
  CalibrationProfile,
  Landmark3D,
  SmoothingConfig,
  TrackingFrame,
} from './types';

// Lazy-loaded MediaPipe Tasks Vision types
type FaceLandmarkerType = import('@mediapipe/tasks-vision').FaceLandmarker;

const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

/**
 * Client-side MediaPipe Face Landmarker wrapper (478 landmarks + iris + 4x4 pose matrix).
 * Handles:
 * - Lazy initialization with GPU -> CPU delegate fallback
 * - Graceful offline/network-blocked degradation (never crashes UI)
 * - Tracking-lost grace hold (keeps last stable pose briefly when occluded)
 */
export class FaceTrackerService {
  private landmarker: FaceLandmarkerType | null = null;
  private runningMode: 'VIDEO' | 'IMAGE' = 'VIDEO';
  private initPromise: Promise<boolean> | null = null;
  private initError: string | null = null;
  private smoother = new PoseSmoother();
  private lastGoodFrame: TrackingFrame | null = null;
  private lostSinceMs: number | null = null;
  private frameCounter = 0;

  readonly graceHoldMs = 900;

  get isReady(): boolean {
    return this.landmarker !== null;
  }

  get errorMessage(): string | null {
    return this.initError;
  }

  resetFilters(): void {
    this.smoother.reset();
    this.lastGoodFrame = null;
    this.lostSinceMs = null;
  }

  async ensureInitialized(mode: 'VIDEO' | 'IMAGE' = 'VIDEO'): Promise<boolean> {
    if (this.landmarker) {
      if (this.runningMode !== mode) {
        try {
          await this.landmarker.setOptions({ runningMode: mode });
          this.runningMode = mode;
        } catch {
          // Ignore mode switch failure; caller can re-init if needed
        }
      }
      return true;
    }

    if (this.initPromise) {
      const ok = await this.initPromise;
      const lm = this.landmarker as FaceLandmarkerType | null;
      if (ok && lm && this.runningMode !== mode) {
        try {
          await lm.setOptions({ runningMode: mode });
          this.runningMode = mode;
        } catch {
          // noop
        }
      }
      return ok;
    }

    this.initPromise = (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);

        const tryCreate = async (delegate: 'GPU' | 'CPU') =>
          vision.FaceLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: FACE_LANDMARKER_MODEL_URL,
              delegate,
            },
            runningMode: mode,
            numFaces: 1,
            outputFacialTransformationMatrixes: true,
            outputFaceBlendshapes: false,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });

        try {
          this.landmarker = await tryCreate('GPU');
        } catch {
          this.landmarker = await tryCreate('CPU');
        }

        this.runningMode = mode;
        this.initError = null;
        return true;
      } catch (err) {
        this.initError =
          err instanceof Error
            ? `MediaPipe model unavailable: ${err.message}`
            : 'MediaPipe model unavailable offline.';
        this.landmarker = null;
        return false;
      } finally {
        if (!this.landmarker) {
          this.initPromise = null;
        }
      }
    })();

    return this.initPromise;
  }

  detectVideoFrame(
    video: HTMLVideoElement,
    timestampMs: number,
    calibration: CalibrationProfile,
    smoothing: SmoothingConfig,
    source: 'mediapipe_live' | 'mediapipe_replay' = 'mediapipe_live',
  ): TrackingFrame {
    const started = performance.now();
    this.frameCounter += 1;
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    const aspectRatio = width / Math.max(1, height);

    if (!this.landmarker || video.readyState < 2) {
      return this.buildHoldOrLost(timestampMs, started, this.initError ?? 'Landmarker loading…');
    }

    try {
      const result = this.landmarker.detectForVideo(video, timestampMs);
      return this.processResult(
        result,
        timestampMs,
        started,
        width,
        aspectRatio,
        calibration,
        smoothing,
        source,
      );
    } catch {
      return this.buildHoldOrLost(timestampMs, started, 'Frame inference skipped');
    }
  }

  detectImage(
    image: HTMLImageElement,
    timestampMs: number,
    calibration: CalibrationProfile,
    smoothing: SmoothingConfig,
  ): TrackingFrame | null {
    if (!this.landmarker || !image.complete || image.naturalWidth === 0) {
      return null;
    }
    const started = performance.now();
    this.frameCounter += 1;
    const aspectRatio = image.naturalWidth / Math.max(1, image.naturalHeight);
    try {
      const result = this.landmarker.detect(image);
      if (!result.faceLandmarks || result.faceLandmarks.length === 0) {
        return null;
      }
      return this.processResult(
        result,
        timestampMs,
        started,
        image.naturalWidth,
        aspectRatio,
        calibration,
        smoothing,
        'mediapipe_replay',
      );
    } catch {
      return null;
    }
  }

  private processResult(
    result: import('@mediapipe/tasks-vision').FaceLandmarkerResult,
    timestampMs: number,
    startedPerf: number,
    frameWidth: number,
    aspectRatio: number,
    calibration: CalibrationProfile,
    smoothing: SmoothingConfig,
    source: 'mediapipe_live' | 'mediapipe_replay',
  ): TrackingFrame {
    const face = result.faceLandmarks?.[0];
    if (!face || face.length === 0) {
      return this.buildHoldOrLost(timestampMs, startedPerf, 'Face occluded or out of frame');
    }

    const landmarks: Landmark3D[] = face.map((pt) => ({
      x: pt.x,
      y: pt.y,
      z: pt.z,
    }));

    const anchors = extractAnchors(landmarks);
    const matrix = result.facialTransformationMatrixes?.[0]?.data
      ? Array.from(result.facialTransformationMatrixes[0].data)
      : undefined;

    const rawPose = solveHeadPose(landmarks, anchors, matrix);
    const smoothedPose = this.smoother.smoothPose(rawPose, timestampMs, smoothing);
    const jitterPx = this.smoother.estimateJitterPx(landmarks, frameWidth);
    const fullFaceBounds = computeBounds(landmarks);
    const roi = computeOsteologyRoi(anchors, fullFaceBounds, aspectRatio);
    const ipdNorm = computeIpdNorm(anchors, aspectRatio);
    const estimatedDistanceCm = estimateDistanceCmProxy(ipdNorm, calibration);
    const confidence = computeTrackingConfidence(anchors, smoothedPose, fullFaceBounds);

    // Real-time articulated jaw opening ratio (0 = closed, 1 = wide open)
    const faceSpan = Math.max(0.05, Math.abs(anchors.chin.y - anchors.nasion.y));
    const lipGap = Math.max(0, anchors.lowerLip.y - anchors.upperLip.y);
    const jawOpenRatio = Math.max(0, Math.min(1, (lipGap / faceSpan - 0.015) / 0.19));

    const frame: TrackingFrame = {
      timestampMs,
      frameIndex: this.frameCounter,
      status: 'tracking',
      confidence,
      source,
      isSynthetic: false,
      landmarks,
      anchors,
      pose: smoothedPose,
      roi,
      fullFaceBounds,
      ipdNorm,
      estimatedDistanceCm,
      jitterPx,
      latencyMs: Number((performance.now() - startedPerf).toFixed(2)),
      jawOpenRatio,
      hands: [],
      bodyPose: null,
      detectedParts: ['SKULL'],
    };

    this.lastGoodFrame = frame;
    this.lostSinceMs = null;
    return frame;
  }

  private buildHoldOrLost(
    timestampMs: number,
    startedPerf: number,
    reason: string,
  ): TrackingFrame {
    const latencyMs = Number((performance.now() - startedPerf).toFixed(2));
    if (this.lastGoodFrame) {
      if (this.lostSinceMs === null) {
        this.lostSinceMs = timestampMs;
      }
      const elapsed = timestampMs - this.lostSinceMs;
      if (elapsed <= this.graceHoldMs) {
        const decay = 1 - elapsed / this.graceHoldMs;
        return {
          ...this.lastGoodFrame,
          timestampMs,
          frameIndex: this.frameCounter,
          status: 'grace_hold',
          confidence: Number(Math.max(0.12, this.lastGoodFrame.confidence * decay).toFixed(3)),
          latencyMs,
          occlusionReason: `${reason} (grace hold ${Math.round(this.graceHoldMs - elapsed)}ms)`,
        };
      }
    }

    return {
      timestampMs,
      frameIndex: this.frameCounter,
      status: 'lost',
      confidence: 0,
      source: 'mediapipe_live',
      isSynthetic: false,
      landmarks: [],
      anchors: null,
      pose: { pitch: 0, yaw: 0, roll: 0, tx: 0, ty: 0, tz: 0 },
      roi: { x: 0.25, y: 0.2, w: 0.5, h: 0.56 },
      fullFaceBounds: { x: 0.25, y: 0.2, w: 0.5, h: 0.56 },
      ipdNorm: 0,
      estimatedDistanceCm: 0,
      jitterPx: 0,
      latencyMs,
      jawOpenRatio: 0,
      hands: [],
      bodyPose: null,
      detectedParts: [],
      occlusionReason: reason,
    };
  }

  dispose(): void {
    try {
      this.landmarker?.close();
    } catch {
      // ignore close errors
    }
    this.landmarker = null;
    this.initPromise = null;
  }
}
