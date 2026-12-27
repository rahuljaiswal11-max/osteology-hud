import type { RemoteServiceStatus } from './types';

export interface BackendFrameResponse {
  mode: string;
  latency_ms: number;
  metrics: {
    width: number;
    height: number;
    mean_luminance: number;
    contrast_std: number;
    laplacian_sharpness: number;
    overexposed_ratio: number;
    underexposed_ratio: number;
    face_detected: boolean;
    face_bbox_norm: number[] | null;
    estimated_confidence: number;
    warnings: string[];
  };
}

/**
 * Optional client adapter for the local Python/OpenCV FastAPI companion service (`cv_service/`).
 * The HUD runs 100% client-side even when this backend is stopped or unreachable.
 */
export class RemoteCvClient {
  private baseUrl: string;

  constructor(baseUrl = 'http://127.0.0.1:8000') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  setUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, '');
  }

  async checkHealth(): Promise<Partial<RemoteServiceStatus>> {
    try {
      const res = await fetch(`${this.baseUrl}/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(2200),
      });
      if (!res.ok) {
        return { connected: false, error: `HTTP ${res.status}` };
      }
      return { connected: true, error: null };
    } catch {
      return {
        connected: false,
        error: 'Optional cv_service unreachable (client-side CV active).',
      };
    }
  }

  async analyzeCanvas(canvas: HTMLCanvasElement): Promise<BackendFrameResponse | null> {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.8),
    );
    if (!blob) return null;

    const formData = new FormData();
    formData.append('file', blob, 'hud_frame.jpg');

    const res = await fetch(`${this.baseUrl}/analyze/frame`, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    return (await res.json()) as BackendFrameResponse;
  }
}
