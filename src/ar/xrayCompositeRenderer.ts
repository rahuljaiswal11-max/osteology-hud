import type {
  CalibrationProfile,
  HandDetection,
  ShaderConfig,
  TrackingFrame,
  XRayWindow,
} from '../cv/types';

// Standard MediaPipe 21-point hand bone connections (metacarpals & phalanges)
const HAND_BONE_CHAINS: number[][][] = [
  [[0, 1], [1, 2], [2, 3], [3, 4]],       // Thumb
  [[0, 5], [5, 6], [6, 7], [7, 8]],       // Index
  [[0, 9], [9, 10], [10, 11], [11, 12]],  // Middle
  [[0, 13], [13, 14], [14, 15], [15, 16]],// Ring
  [[0, 17], [17, 18], [18, 19], [19, 20]],// Pinky
];

const CARPAL_ARCH: [number, number][] = [
  [1, 5], [5, 9], [9, 13], [13, 17],
];

/**
 * Loads and renders photorealistic monochrome white-on-black radiographic X-ray
 * skull plates (full skull + articulating upper cranium & lower mandible) and
 * real-time 21-point skeletal hand X-ray bones — STRICTLY CLIPPED inside the
 * active draggable/resizable X-Ray Scanner Windows.
 */
export class XRayCompositeRenderer {
  private skullFull = new Image();
  private skullUpper = new Image();
  private mandibleLower = new Image();
  private loaded = { full: false, upper: false, lower: false };
  private offscreen = document.createElement('canvas');

  constructor() {
    this.skullFull.onload = () => { this.loaded.full = true; };
    this.skullUpper.onload = () => { this.loaded.upper = true; };
    this.mandibleLower.onload = () => { this.loaded.lower = true; };
    this.skullFull.src = '/assets/xray_skull_full.jpg';
    this.skullUpper.src = '/assets/xray_skull_upper.jpg';
    this.mandibleLower.src = '/assets/xray_mandible_lower.jpg';
  }

  get isReady(): boolean {
    return this.loaded.full;
  }

  private drawHandSkeleton(
    ctx: CanvasRenderingContext2D,
    hands: HandDetection[],
    width: number,
    height: number,
    mirrored: boolean,
    shader: ShaderConfig,
  ): void {
    const pxOf = (nx: number) => (mirrored ? 1 - nx : nx) * width;
    const pyOf = (ny: number) => ny * height;

    const chroma = shader.xrayChromaGlow;
    const boneAlpha = Math.min(1, shader.opacity * 1.15);

    for (const hand of hands) {
      const lm = hand.landmarks;
      if (lm.length < 21) continue;

      // Estimate hand scale from wrist (0) to middle MCP (9)
      const palmLen = Math.hypot(
        pxOf(lm[9].x) - pxOf(lm[0].x),
        pyOf(lm[9].y) - pyOf(lm[0].y),
      );
      const baseThick = Math.max(3.2, palmLen * 0.145);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // Draw each tapered cortical bone shaft (flared epiphysis ends + hollow medullary core)
      const drawTaperedBone = (iA: number, iB: number, thickness: number) => {
        const ax = pxOf(lm[iA].x);
        const ay = pyOf(lm[iA].y);
        const bx = pxOf(lm[iB].x);
        const by = pyOf(lm[iB].y);
        const dx = bx - ax;
        const dy = by - ay;
        const len = Math.hypot(dx, dy);
        if (len < 3) return;
        const angle = Math.atan2(dy, dx);

        const drawPath = (wScale: number, offsetX = 0, offsetY = 0) => {
          ctx.save();
          ctx.translate(ax + offsetX, ay + offsetY);
          ctx.rotate(angle);
          const endR = thickness * 0.72 * wScale;
          const midR = thickness * 0.34 * wScale;
          ctx.beginPath();
          ctx.moveTo(0, -endR);
          ctx.quadraticCurveTo(len * 0.5, -midR, len, -endR);
          ctx.arc(len, 0, endR * 0.92, -Math.PI * 0.5, Math.PI * 0.5);
          ctx.quadraticCurveTo(len * 0.5, midR, 0, endR);
          ctx.arc(0, 0, endR * 0.92, Math.PI * 0.5, Math.PI * 1.5);
          ctx.closePath();
          ctx.restore();
        };

        // Optional subtle violet-magenta radiographic bloom edge like @ELIVTLEY reference
        if (chroma > 0.05) {
          drawPath(1.12, 1.4, -0.4);
          ctx.fillStyle = `rgba(186, 138, 255, ${(0.22 * chroma * boneAlpha).toFixed(3)})`;
          ctx.fill();
        }

        // Soft white outer bone density
        drawPath(1.0);
        ctx.shadowColor = 'rgba(255, 255, 255, 0.75)';
        ctx.shadowBlur = Math.max(4, thickness * 0.85);
        ctx.fillStyle = `rgba(215, 224, 236, ${(0.42 * boneAlpha).toFixed(3)})`;
        ctx.fill();

        // Crisp bright cortical rim
        ctx.shadowBlur = 0;
        ctx.lineWidth = Math.max(1.1, thickness * 0.16);
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.92 * boneAlpha).toFixed(3)})`;
        ctx.stroke();

        // Slightly darker hollow inner medullary canal along shaft center
        ctx.beginPath();
        ctx.moveTo(ax + dx * 0.22, ay + dy * 0.22);
        ctx.lineTo(ax + dx * 0.78, ay + dy * 0.78);
        ctx.lineWidth = Math.max(0.8, thickness * 0.26);
        ctx.strokeStyle = `rgba(20, 22, 30, ${(0.34 * boneAlpha).toFixed(3)})`;
        ctx.stroke();
      };

      // Faint wrist carpal bones cluster
      const wx = pxOf(lm[0].x);
      const wy = pyOf(lm[0].y);
      ctx.fillStyle = `rgba(235, 240, 248, ${(0.35 * boneAlpha).toFixed(3)})`;
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.75 * boneAlpha).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      for (const [ox, oy, rx, ry] of [
        [-0.9, 0.1, 0.52, 0.42],
        [-0.3, -0.25, 0.55, 0.4],
        [0.35, -0.2, 0.52, 0.4],
        [0.9, 0.1, 0.48, 0.38],
      ]) {
        ctx.beginPath();
        ctx.ellipse(
          wx + ox * baseThick * 1.6,
          wy + oy * baseThick * 1.6,
          rx * baseThick,
          ry * baseThick,
          0.15,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.stroke();
      }

      // Faint transverse knuckle ligaments
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.18 * boneAlpha).toFixed(3)})`;
      ctx.lineWidth = 1;
      for (const [a, b] of CARPAL_ARCH) {
        ctx.beginPath();
        ctx.moveTo(pxOf(lm[a].x), pyOf(lm[a].y));
        ctx.lineTo(pxOf(lm[b].x), pyOf(lm[b].y));
        ctx.stroke();
      }

      // Phalanges & metacarpals with anatomical tapering from base to distal tip
      for (const chain of HAND_BONE_CHAINS) {
        chain.forEach(([a, b], segIdx) => {
          const tFactor = segIdx === 0 ? 1.0 : segIdx === 1 ? 0.84 : segIdx === 2 ? 0.68 : 0.54;
          drawTaperedBone(a, b, baseThick * tFactor);
        });
      }

      // Bright epiphysis joint rings
      for (let i = 1; i < 21; i++) {
        if (i % 4 === 0) continue; // skip fingertips
        const jx = pxOf(lm[i].x);
        const jy = pyOf(lm[i].y);
        ctx.beginPath();
        ctx.arc(jx, jy, Math.max(1.5, baseThick * 0.24), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.72 * boneAlpha).toFixed(3)})`;
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawSkullPlate(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frame: TrackingFrame,
    calibration: CalibrationProfile,
    shader: ShaderConfig,
    mirrored: boolean,
    manualJawOpen: number,
  ): void {
    const a = frame.anchors;
    if (!a || frame.status === 'lost' || !this.loaded.full) return;

    const mapX = (nx: number) => (mirrored ? 1 - nx : nx) * width;
    const eyeMidX = (mapX(a.leftEyeCenter.x) + mapX(a.rightEyeCenter.x)) * 0.5;
    const eyeMidY = ((a.leftEyeCenter.y + a.rightEyeCenter.y) * 0.5) * height;
    const chinY = a.chin.y * height;
    const zygW = Math.abs(mapX(a.rightZygoma.x) - mapX(a.leftZygoma.x));
    const eyeToChin = Math.max(24, chinY - eyeMidY);

    const signMirror = mirrored ? -1 : 1;
    const relRoll = ((frame.pose.roll - calibration.neutralPose.roll) * Math.PI) / 180;
    const relYaw = frame.pose.yaw - calibration.neutralPose.yaw;
    const relPitch = frame.pose.pitch - calibration.neutralPose.pitch;

    // Gentle foreshortening to track head turn cleanly on 2D radiographic plate
    const yawSquashX = Math.max(0.72, Math.cos((relYaw * Math.PI) / 180 * 0.85));
    const pitchSquashY = Math.max(0.84, Math.cos((relPitch * Math.PI) / 180 * 0.65));
    const yawShiftX = (relYaw / 45) * zygW * 0.08 * signMirror;
    const pitchShiftY = (relPitch / 45) * eyeToChin * 0.06;

    const jawOpen = Math.max(0, Math.min(1, Math.max(frame.jawOpenRatio, manualJawOpen)));

    // Render onto clean transform anchored at inter-pupillary midpoint
    const brightness = shader.xrayBrightness;
    const contrast = shader.xrayContrast;
    const chroma = shader.xrayChromaGlow;
    const holdDecay = frame.status === 'grace_hold' ? Math.max(0.28, frame.confidence) : 1;
    const alpha = Math.min(1, shader.opacity * 1.15 * holdDecay);

    // Theme tint via subtle CSS filter (pure monochrome silver-white default!)
    let hueFilter = `brightness(${brightness}) contrast(${contrast})`;
    if (shader.colorTheme === 'ice_cyan') {
      hueFilter += ' sepia(0.85) hue-rotate(142deg) saturate(1.9)';
    } else if (shader.colorTheme === 'lab_amber') {
      hueFilter += ' sepia(0.9) hue-rotate(8deg) saturate(2.1)';
    } else if (shader.colorTheme === 'ct_bone') {
      hueFilter += ' sepia(0.18) saturate(0.8)';
    }

    const drawTransformedImage = (
      img: HTMLImageElement,
      x: number,
      y: number,
      w: number,
      h: number,
      extraAlpha = 1,
      extraOffsetY = 0,
      extraTilt = 0,
    ) => {
      ctx.save();
      ctx.translate(eyeMidX + yawShiftX, eyeMidY + pitchShiftY + extraOffsetY);
      ctx.rotate(-relRoll * signMirror + extraTilt);
      ctx.scale(yawSquashX, pitchSquashY);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha * extraAlpha));

      // Subtle violet-lavender optical chromatic bloom (signature look from @ELIVTLEY video)
      if (chroma > 0.05 && shader.colorTheme === 'xray_white') {
        ctx.save();
        ctx.globalAlpha = alpha * extraAlpha * chroma * 0.24;
        ctx.filter = `brightness(${brightness}) contrast(${contrast}) sepia(0.9) hue-rotate(225deg) saturate(2.2) blur(1.4px)`;
        ctx.drawImage(img, x + 2.2, y - 0.8, w, h);
        ctx.restore();
      }

      ctx.filter = hueFilter;
      ctx.drawImage(img, x, y, w, h);
      ctx.restore();
    };

    const userScale = calibration.scaleMultiplier;

    if (jawOpen < 0.04 || !this.loaded.upper || !this.loaded.lower) {
      // Intact seamless full skull X-ray plate (tightened width & vertical orbit lock)
      const hFromVert = eyeToChin / 0.485;
      const wFromZyg = zygW / 0.54;
      const drawSize = (hFromVert * 0.56 + wFromZyg * 0.44) * userScale * 0.91;
      const ox = -drawSize * 0.5 + calibration.offsetX * 100;
      const oy = -drawSize * 0.472 - calibration.offsetY * 100;
      drawTransformedImage(this.skullFull, ox, oy, drawSize, drawSize);
    } else {
      // Articulated split: Upper Cranium/Maxilla + dynamically dropping Mandible!
      const upperW = (zygW / 0.46) * userScale * 0.90;
      const upperH = upperW * (this.skullUpper.naturalHeight / Math.max(1, this.skullUpper.naturalWidth));
      const uox = -upperW * 0.5 + calibration.offsetX * 100;
      const uoy = -upperH * 0.455 - calibration.offsetY * 100;
      drawTransformedImage(this.skullUpper, uox, uoy, upperW, upperH);

      // Lower jaw drops & opens cleanly revealing oral gap
      const mandW = upperW * 0.62;
      const mandH = mandW * (this.mandibleLower.naturalHeight / Math.max(1, this.mandibleLower.naturalWidth));
      const dropPx = jawOpen * eyeToChin * 0.34;
      const mox = -mandW * 0.5 + calibration.offsetX * 100;
      const moy = eyeToChin * 0.11 - calibration.offsetY * 100;
      drawTransformedImage(
        this.mandibleLower,
        mox,
        moy,
        mandW,
        mandH * (1 + jawOpen * 0.05),
        1,
        dropPx,
        0,
      );
    }
  }

  /**
   * Main render entry: clips radiographic skull + hand X-rays strictly inside
   * every active draggable XRayWindow!
   */
  renderWindows(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    windows: XRayWindow[],
    frame: TrackingFrame,
    calibration: CalibrationProfile,
    shader: ShaderConfig,
    mirrored: boolean,
    showSkull: boolean,
    showHands: boolean,
    manualJawOpen: number,
  ): void {
    if (windows.length === 0 || (!showSkull && !showHands)) return;

    // Ensure offscreen scratch matches backing size
    const off = this.offscreen;
    if (off.width !== Math.round(width) || off.height !== Math.round(height)) {
      off.width = Math.max(1, Math.round(width));
      off.height = Math.max(1, Math.round(height));
    }

    for (const win of windows) {
      const wx = win.x * width;
      const wy = win.y * height;
      const ww = win.w * width;
      const wh = win.h * height;
      if (ww < 6 || wh < 6) continue;

      ctx.save();
      ctx.beginPath();
      ctx.rect(wx, wy, ww, wh);
      ctx.clip();

      // Subtle translucent white scanline sweep inside window (mix-blend-mode: screen makes black invisible!)
      if (shader.scanlineIntensity > 0.02) {
        const t = performance.now() * 0.001 * shader.scanlineSpeed;
        const scanY = wy + ((t * 0.35) % 1) * wh;
        const grad = ctx.createLinearGradient(0, scanY - 22, 0, scanY + 22);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.5, `rgba(255,255,255,${(0.14 * shader.scanlineIntensity).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(wx, scanY - 22, ww, 44);
      }

      if (showSkull) {
        this.drawSkullPlate(ctx, width, height, frame, calibration, shader, mirrored, manualJawOpen);
      }
      if (showHands && frame.hands.length > 0) {
        this.drawHandSkeleton(ctx, frame.hands, width, height, mirrored, shader);
      }

      ctx.restore();
    }
  }
}
