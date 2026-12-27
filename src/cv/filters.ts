import type { HeadPose, Landmark3D, SmoothingConfig } from './types';

class LowPassFilter {
  private y: number | null = null;
  private s: number | null = null;

  reset(): void {
    this.y = null;
    this.s = null;
  }

  filter(value: number, alpha: number): number {
    if (this.s === null) {
      this.s = value;
    } else {
      this.s = alpha * value + (1 - alpha) * this.s;
    }
    this.y = value;
    return this.s;
  }

  lastRawValue(): number | null {
    return this.y;
  }

  hasLast(): boolean {
    return this.s !== null;
  }
}

/**
 * One Euro Filter (Casiez, Roussel, Vogel — CHI 2012)
 * Adaptive low-pass filter that suppresses jitter at rest while preserving
 * low-latency responsiveness during rapid head movement.
 */
export class OneEuroFilter {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  private xFilter = new LowPassFilter();
  private dxFilter = new LowPassFilter();
  private lastTimeSec: number | null = null;

  constructor(minCutoff = 1.2, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  updateParams(minCutoff: number, beta: number): void {
    this.minCutoff = Math.max(0.05, minCutoff);
    this.beta = Math.max(0, beta);
  }

  reset(): void {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.lastTimeSec = null;
  }

  private alpha(cutoff: number, dt: number): number {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / Math.max(dt, 1e-4));
  }

  filter(value: number, timestampMs: number): number {
    const tSec = timestampMs * 0.001;
    if (this.lastTimeSec === null) {
      this.lastTimeSec = tSec;
      return this.xFilter.filter(value, 1.0);
    }

    const dt = Math.max(1e-3, Math.min(0.25, tSec - this.lastTimeSec));
    this.lastTimeSec = tSec;

    const prevRaw = this.xFilter.lastRawValue();
    const dx = prevRaw === null ? 0 : (value - prevRaw) / dt;
    const edx = this.dxFilter.filter(dx, this.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xFilter.filter(value, this.alpha(cutoff, dt));
  }
}

export class PoseSmoother {
  private pitchF = new OneEuroFilter();
  private yawF = new OneEuroFilter();
  private rollF = new OneEuroFilter();
  private txF = new OneEuroFilter();
  private tyF = new OneEuroFilter();
  private tzF = new OneEuroFilter();
  private emaPose: HeadPose | null = null;
  private prevAnchorSample: Landmark3D[] | null = null;

  reset(): void {
    this.pitchF.reset();
    this.yawF.reset();
    this.rollF.reset();
    this.txF.reset();
    this.tyF.reset();
    this.tzF.reset();
    this.emaPose = null;
    this.prevAnchorSample = null;
  }

  smoothPose(pose: HeadPose, timestampMs: number, config: SmoothingConfig): HeadPose {
    if (config.filterType === 'none') {
      return { ...pose };
    }

    if (config.filterType === 'ema') {
      const a = Math.max(0.05, Math.min(0.95, config.emaAlpha));
      if (!this.emaPose) {
        this.emaPose = { ...pose };
        return { ...pose };
      }
      this.emaPose = {
        pitch: this.emaPose.pitch + a * (pose.pitch - this.emaPose.pitch),
        yaw: this.emaPose.yaw + a * (pose.yaw - this.emaPose.yaw),
        roll: this.emaPose.roll + a * (pose.roll - this.emaPose.roll),
        tx: this.emaPose.tx + a * (pose.tx - this.emaPose.tx),
        ty: this.emaPose.ty + a * (pose.ty - this.emaPose.ty),
        tz: this.emaPose.tz + a * (pose.tz - this.emaPose.tz),
        matrix4: pose.matrix4,
      };
      return { ...this.emaPose };
    }

    // One Euro adaptive filter
    this.pitchF.updateParams(config.minCutoff, config.beta);
    this.yawF.updateParams(config.minCutoff, config.beta);
    this.rollF.updateParams(config.minCutoff, config.beta);
    this.txF.updateParams(config.minCutoff * 1.4, config.beta * 1.2);
    this.tyF.updateParams(config.minCutoff * 1.4, config.beta * 1.2);
    this.tzF.updateParams(config.minCutoff, config.beta);

    return {
      pitch: this.pitchF.filter(pose.pitch, timestampMs),
      yaw: this.yawF.filter(pose.yaw, timestampMs),
      roll: this.rollF.filter(pose.roll, timestampMs),
      tx: this.txF.filter(pose.tx, timestampMs),
      ty: this.tyF.filter(pose.ty, timestampMs),
      tz: this.tzF.filter(pose.tz, timestampMs),
      matrix4: pose.matrix4,
    };
  }

  /**
   * Estimate instantaneous landmark jitter (in normalized pixels @ 1080p height proxy)
   * across a stable subset of key facial landmarks.
   */
  estimateJitterPx(landmarks: Landmark3D[], frameWidth = 960): number {
    if (landmarks.length < 20) return 0;
    const sampleStep = Math.max(1, Math.floor(landmarks.length / 24));
    const sample: Landmark3D[] = [];
    for (let i = 0; i < landmarks.length; i += sampleStep) {
      sample.push(landmarks[i]);
    }
    if (!this.prevAnchorSample || this.prevAnchorSample.length !== sample.length) {
      this.prevAnchorSample = sample;
      return 0;
    }
    let sumSq = 0;
    for (let i = 0; i < sample.length; i++) {
      const dx = (sample[i].x - this.prevAnchorSample[i].x) * frameWidth;
      const dy = (sample[i].y - this.prevAnchorSample[i].y) * frameWidth;
      sumSq += dx * dx + dy * dy;
    }
    this.prevAnchorSample = sample;
    return Math.min(25, Math.sqrt(sumSq / sample.length));
  }
}
