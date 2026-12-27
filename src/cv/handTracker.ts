import type { HandDetection } from './types';

type HandLandmarkerType = import('@mediapipe/tasks-vision').HandLandmarker;

const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const HAND_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

/**
 * Lazy MediaPipe Hand Landmarker wrapper (up to 2 hands × 21 3D landmarks)
 * for real-time skeletal hand X-ray rendering inside draggable scanner windows.
 * Degrades cleanly if offline or CDN unreachable.
 */
export class HandTrackerService {
  private landmarker: HandLandmarkerType | null = null;
  private initPromise: Promise<boolean> | null = null;
  private lastResult: HandDetection[] = [];
  private lastDetectMs = -999;
  private initError: string | null = null;

  get isReady(): boolean {
    return this.landmarker !== null;
  }

  get errorMessage(): string | null {
    return this.initError;
  }

  async ensureInitialized(): Promise<boolean> {
    if (this.landmarker) return true;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);

        const create = async (delegate: 'GPU' | 'CPU') =>
          vision.HandLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: HAND_LANDMARKER_MODEL_URL,
              delegate,
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.42,
            minHandPresenceConfidence: 0.42,
            minTrackingConfidence: 0.38,
          });

        try {
          this.landmarker = await create('GPU');
        } catch {
          this.landmarker = await create('CPU');
        }
        this.initError = null;
        return true;
      } catch (err) {
        this.initError = err instanceof Error ? err.message : 'Hand model unavailable offline.';
        this.landmarker = null;
        return false;
      } finally {
        if (!this.landmarker) this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  detectVideoFrame(video: HTMLVideoElement, timestampMs: number): HandDetection[] {
    if (!this.landmarker || video.readyState < 2) return [];
    if (timestampMs - this.lastDetectMs < 16) return this.lastResult;
    this.lastDetectMs = timestampMs;

    try {
      const result = this.landmarker.detectForVideo(video, timestampMs);
      if (!result.landmarks || result.landmarks.length === 0) {
        this.lastResult = [];
        return [];
      }

      const hands: HandDetection[] = result.landmarks.map((lms, idx) => {
        const cat = result.handednesses?.[idx]?.[0];
        return {
          handedness: cat?.categoryName === 'Left' ? 'Left' : 'Right',
          score: cat?.score ?? 0.85,
          landmarks: lms.map((p) => ({ x: p.x, y: p.y, z: p.z })),
        };
      });
      this.lastResult = hands;
      return hands;
    } catch {
      return this.lastResult;
    }
  }

  dispose(): void {
    try {
      this.landmarker?.close();
    } catch {
      // ignore close errors
    }
    this.landmarker = null;
    this.initPromise = null;
    this.lastResult = [];
  }
}
