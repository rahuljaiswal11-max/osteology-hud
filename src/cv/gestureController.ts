import { OneEuroFilter } from './filters';
import type { GestureState, GestureType, HandDetection, Landmark3D } from './types';

function dist2D(a: Landmark3D, b: Landmark3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Check if a finger is extended by comparing tip->wrist distance against PIP->wrist.
 * Robust across rotation & front/back palm orientation.
 */
function isFingerExtended(
  lm: Landmark3D[],
  tipIdx: number,
  pipIdx: number,
  mcpIdx: number,
): boolean {
  const wrist = lm[0];
  const tipD = dist2D(lm[tipIdx], wrist);
  const pipD = dist2D(lm[pipIdx], wrist);
  const mcpD = dist2D(lm[mcpIdx], wrist);
  return tipD > pipD * 1.07 && tipD > mcpD * 1.25;
}

function isThumbExtended(lm: Landmark3D[]): boolean {
  const palmCenter = lm[9];
  const tipToCenter = dist2D(lm[4], palmCenter);
  const ipToCenter = dist2D(lm[3], palmCenter);
  const mcpToPinky = dist2D(lm[5], lm[17]) || 0.1;
  return tipToCenter > ipToCenter * 1.12 && dist2D(lm[4], lm[17]) > mcpToPinky * 0.95;
}

/**
 * Modular real-time gesture recognition & smoothing engine.
 * Translates MediaPipe 21-point hand landmarks into crisp, jitter-free
 * cursor, pinch, open-palm, two-finger zoom, closed-fist lock, and palm-rotation controls.
 */
export class GestureController {
  private cursorXF = new OneEuroFilter(1.6, 0.08, 1.0);
  private cursorYF = new OneEuroFilter(1.6, 0.08, 1.0);
  private rollF = new OneEuroFilter(0.9, 0.02, 1.0);
  private wasPinching = false;
  private lastStableGesture: GestureType = 'none';
  private candidateGesture: GestureType = 'none';
  private candidateFrames = 0;

  reset(): void {
    this.cursorXF.reset();
    this.cursorYF.reset();
    this.rollF.reset();
    this.wasPinching = false;
    this.lastStableGesture = 'none';
    this.candidateGesture = 'none';
    this.candidateFrames = 0;
  }

  evaluate(
    hands: HandDetection[],
    mirrored: boolean,
    timestampMs: number,
  ): GestureState {
    if (!hands || hands.length === 0 || hands[0].landmarks.length < 21) {
      this.wasPinching = false;
      return {
        active: 'none',
        cursorX: 0.5,
        cursorY: 0.5,
        pinching: false,
        pinchStrength: 0,
        pinchX: 0.5,
        pinchY: 0.5,
        palmRollDeg: 0,
        twoFingerSpread: 0,
        twoFingerY: 0.5,
        handDetected: false,
      };
    }

    const lm = hands[0].landmarks;
    const mapX = (nx: number) => (mirrored ? 1 - nx : nx);

    // Palm scale reference (wrist to middle MCP)
    const palmScale = Math.max(0.05, dist2D(lm[0], lm[9]));

    // Pinch detection with hysteresis so drawing/dragging never drops randomly
    const pinchDistNorm = dist2D(lm[4], lm[8]) / palmScale;
    const pinchEnter = 0.44;
    const pinchExit = 0.56;
    const pinching = this.wasPinching
      ? pinchDistNorm < pinchExit
      : pinchDistNorm < pinchEnter;
    this.wasPinching = pinching;
    const pinchStrength = Math.max(0, Math.min(1, 1 - (pinchDistNorm - 0.25) / 0.55));

    // Finger extension states
    const thumbExt = isThumbExtended(lm);
    const indexExt = isFingerExtended(lm, 8, 6, 5);
    const middleExt = isFingerExtended(lm, 12, 10, 9);
    const ringExt = isFingerExtended(lm, 16, 14, 13);
    const pinkyExt = isFingerExtended(lm, 20, 18, 17);
    const extCount =
      (indexExt ? 1 : 0) +
      (middleExt ? 1 : 0) +
      (ringExt ? 1 : 0) +
      (pinkyExt ? 1 : 0);

    // Classify raw gesture
    let rawGesture: GestureType = 'cursor';
    if (pinching) {
      rawGesture = 'pinch';
    } else if (extCount === 0 && !thumbExt) {
      rawGesture = 'fist';
    } else if (extCount === 4 && thumbExt) {
      rawGesture = 'open_palm';
    } else if (indexExt && middleExt && !ringExt && !pinkyExt) {
      rawGesture = 'two_finger';
    } else if (indexExt) {
      rawGesture = 'cursor';
    }

    // Short 3-frame debounce for non-pinch gestures (pinch responds immediately!)
    if (rawGesture === 'pinch') {
      this.lastStableGesture = 'pinch';
      this.candidateGesture = 'pinch';
      this.candidateFrames = 0;
    } else if (rawGesture === this.candidateGesture) {
      this.candidateFrames += 1;
      if (this.candidateFrames >= 3) {
        this.lastStableGesture = rawGesture;
      }
    } else {
      this.candidateGesture = rawGesture;
      this.candidateFrames = 1;
    }

    // Smoothed index cursor
    const rawCx = mapX(lm[8].x);
    const rawCy = lm[8].y;
    const cursorX = Math.max(0, Math.min(1, this.cursorXF.filter(rawCx, timestampMs)));
    const cursorY = Math.max(0, Math.min(1, this.cursorYF.filter(rawCy, timestampMs)));

    // Pinch midpoint
    const pinchX = mapX((lm[4].x + lm[8].x) * 0.5);
    const pinchY = (lm[4].y + lm[8].y) * 0.5;

    // Two-finger zoom spread (or two-hand inter-index spread when both hands visible!)
    let twoFingerSpread = dist2D(lm[8], lm[12]) / palmScale;
    let twoFingerY = (lm[8].y + lm[12].y) * 0.5;
    if (hands.length >= 2 && hands[1].landmarks.length >= 21) {
      const h2 = hands[1].landmarks;
      twoFingerSpread = Math.hypot(
        mapX(lm[8].x) - mapX(h2[8].x),
        lm[8].y - h2[8].y,
      );
      twoFingerY = (lm[8].y + h2[8].y) * 0.5;
    }

    // Palm roll angle (degrees) from index MCP (#5) to pinky MCP (#17)
    const dxPalm = mapX(lm[17].x) - mapX(lm[5].x);
    const dyPalm = lm[17].y - lm[5].y;
    const rawRoll = (Math.atan2(dyPalm, dxPalm) * 180) / Math.PI;
    // Normalize around horizontal neutral plane
    const wrappedRoll = rawRoll > 90 ? rawRoll - 180 : rawRoll < -90 ? rawRoll + 180 : rawRoll;
    const palmRollDeg = Math.max(
      -55,
      Math.min(55, this.rollF.filter(wrappedRoll, timestampMs)),
    );

    return {
      active: this.lastStableGesture,
      cursorX,
      cursorY,
      pinching,
      pinchStrength,
      pinchX,
      pinchY,
      palmRollDeg,
      twoFingerSpread,
      twoFingerY,
      handDetected: true,
    };
  }
}
