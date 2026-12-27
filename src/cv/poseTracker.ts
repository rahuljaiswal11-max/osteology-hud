import type { PoseDetection } from './types';

type PoseLandmarkerType = import('@mediapipe/tasks-vision').PoseLandmarker;

const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const POSE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

/**
 * Lazy MediaPipe Pose Landmarker wrapper (33 full-body 3D landmarks)
 * for real-time upper-body X-ray anatomy: clavicles, sternum, ribcage,
 * spine, scapulae, humerus, and twin forearm bones (radius/ulna).
 * Degrades gracefully when offline or CDN unreachable.
 */
export class PoseTrackerService {
  private landmarker: PoseLandmarkerType | null = null;
  private initPromise: Promise<boolean> | null = null;
  private lastResult: PoseDetection | null = null;
  private lastDetectMs = -999;

  get isReady(): boolean {
    return this.landmarker !== null;
  }

  async ensureInitialized(): Promise<boolean> {
    if (this.landmarker) return true;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);

        const create = async (delegate: 'GPU' | 'CPU') =>
          vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: POSE_LANDMARKER_MODEL_URL,
              delegate,
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.45,
            minPosePresenceConfidence: 0.45,
            minTrackingConfidence: 0.4,
          });

        try {
          this.landmarker = await create('GPU');
        } catch {
          this.landmarker = await create('CPU');
        }
        return true;
      } catch {
        this.landmarker = null;
        return false;
      } finally {
        if (!this.landmarker) this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  detectVideoFrame(video: HTMLVideoElement, timestampMs: number): PoseDetection | null {
    if (!this.landmarker || video.readyState < 2) return null;
    if (timestampMs - this.lastDetectMs < 36) return this.lastResult;
    this.lastDetectMs = timestampMs;

    try {
      const result = this.landmarker.detectForVideo(video, timestampMs);
      const pose = result.landmarks?.[0];
      if (!pose || pose.length < 25) {
        this.lastResult = null;
        return null;
      }

      const visibility = pose.map((p) => p.visibility ?? 0.6);
      const shoulderVis = ((visibility[11] ?? 0) + (visibility[12] ?? 0)) * 0.5;
      const detected: PoseDetection = {
        landmarks: pose.map((p) => ({ x: p.x, y: p.y, z: p.z })),
        visibility,
        score: Math.max(0.1, Math.min(0.99, shoulderVis)),
      };
      this.lastResult = detected;
      return detected;
    } catch {
      return this.lastResult;
    }
  }

  dispose(): void {
    try {
      this.landmarker?.close();
    } catch {
      // ignore
    }
    this.landmarker = null;
    this.initPromise = null;
    this.lastResult = null;
  }
}
