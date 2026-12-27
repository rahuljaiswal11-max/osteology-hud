import type {
  BodyPartFilter,
  CalibrationProfile,
  GestureState,
  HandDetection,
  PoseDetection,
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

function getBoneColors(theme: ShaderConfig['colorTheme']) {
  if (theme === 'xray_cyan') {
    return {
      glow: 'rgba(94, 231, 240, 0.85)',
      fill: 'rgba(182, 244, 255, 0.42)',
      rim: 'rgba(232, 252, 255, 0.96)',
      chroma: 'rgba(72, 168, 255, 0.34)',
      marrow: 'rgba(8, 26, 36, 0.38)',
    };
  }
  if (theme === 'lab_amber') {
    return {
      glow: 'rgba(245, 185, 66, 0.82)',
      fill: 'rgba(255, 224, 156, 0.40)',
      rim: 'rgba(255, 242, 210, 0.95)',
      chroma: 'rgba(255, 148, 66, 0.28)',
      marrow: 'rgba(28, 18, 6, 0.38)',
    };
  }
  // xray_white & ct_bone
  return {
    glow: 'rgba(255, 255, 255, 0.85)',
    fill: 'rgba(220, 228, 238, 0.42)',
    rim: 'rgba(255, 255, 255, 0.96)',
    chroma: 'rgba(186, 138, 255, 0.28)',
    marrow: 'rgba(16, 18, 26, 0.38)',
  };
}

/**
 * High-resolution clipped Virtual X-Ray VFX compositor:
 *  - Photorealistic monochrome radiographic skull plates (full + articulating mandible)
 *  - Detailed 21-point skeletal hand X-rays (carpals, metacarpals, epiphyses, marrow cores)
 *  - 33-point upper-body X-ray anatomy (clavicles, sternum, 8-pair ribcage, vertebrae, humerus, radius/ulna)
 *  - Strict screen-blend clipping inside user-drawn / draggable / resizable rectangular windows!
 */
export class XRayCompositeRenderer {
  private skullFull = new Image();
  private skullUpper = new Image();
  private mandibleLower = new Image();
  private loaded = { full: false, upper: false, lower: false };

  constructor() {
    this.skullFull.onload = () => { this.loaded.full = true; };
    this.skullUpper.onload = () => { this.loaded.upper = true; };
    this.mandibleLower.onload = () => { this.loaded.lower = true; };
    const base = import.meta.env.BASE_URL;
    this.skullFull.src = `${base}assets/xray_skull_full.jpg`;
    this.skullUpper.src = `${base}assets/xray_skull_upper.jpg`;
    this.mandibleLower.src = `${base}assets/xray_mandible_lower.jpg`;
  }

  get isReady(): boolean {
    return this.loaded.full;
  }

  private drawTaperedBone(
    ctx: CanvasRenderingContext2D,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    thickness: number,
    palette: ReturnType<typeof getBoneColors>,
    alpha: number,
    chroma: number,
  ): void {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 3) return;
    const angle = Math.atan2(dy, dx);

    const tracePath = (wScale: number, ox = 0, oy = 0) => {
      ctx.save();
      ctx.translate(ax + ox, ay + oy);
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

    if (chroma > 0.05) {
      tracePath(1.14, 1.5, -0.5);
      ctx.globalAlpha = alpha * chroma * 0.65;
      ctx.fillStyle = palette.chroma;
      ctx.fill();
    }

    ctx.globalAlpha = alpha;
    tracePath(1.0);
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = Math.max(4, thickness * 0.95);
    ctx.fillStyle = palette.fill;
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1.1, thickness * 0.16);
    ctx.strokeStyle = palette.rim;
    ctx.stroke();

    // Subtle hollow inner medullary canal along bone diaphysis
    ctx.beginPath();
    ctx.moveTo(ax + dx * 0.2, ay + dy * 0.2);
    ctx.lineTo(ax + dx * 0.8, ay + dy * 0.8);
    ctx.lineWidth = Math.max(0.8, thickness * 0.26);
    ctx.strokeStyle = palette.marrow;
    ctx.stroke();
  }

  private drawHandSkeleton(
    ctx: CanvasRenderingContext2D,
    hands: HandDetection[],
    width: number,
    height: number,
    mirrored: boolean,
    shader: ShaderConfig,
    gesture: GestureState | null,
  ): void {
    const pxOf = (nx: number) => (mirrored ? 1 - nx : nx) * width;
    const pyOf = (ny: number) => ny * height;
    const palette = getBoneColors(shader.colorTheme);
    const alpha = Math.min(1, shader.opacity * 1.15);

    for (const hand of hands) {
      const lm = hand.landmarks;
      if (lm.length < 21) continue;

      const palmLen = Math.hypot(
        pxOf(lm[9].x) - pxOf(lm[0].x),
        pyOf(lm[9].y) - pyOf(lm[0].y),
      );
      const baseThick = Math.max(3.2, palmLen * 0.145);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // Carpal bone cluster at wrist base
      const wx = pxOf(lm[0].x);
      const wy = pyOf(lm[0].y);
      ctx.fillStyle = palette.fill;
      ctx.strokeStyle = palette.rim;
      ctx.lineWidth = 1.05;
      ctx.globalAlpha = alpha * 0.9;
      for (const [ox, oy, rx, ry] of [
        [-0.9, 0.1, 0.52, 0.42],
        [-0.3, -0.25, 0.55, 0.4],
        [0.35, -0.2, 0.52, 0.4],
        [0.9, 0.1, 0.48, 0.38],
      ]) {
        ctx.beginPath();
        ctx.ellipse(
          wx + ox * baseThick * 1.55,
          wy + oy * baseThick * 1.55,
          rx * baseThick,
          ry * baseThick,
          0.15,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.stroke();
      }

      // Faint knuckle ligament lines
      ctx.strokeStyle = palette.rim;
      ctx.globalAlpha = alpha * 0.22;
      ctx.lineWidth = 1;
      for (const [a, b] of CARPAL_ARCH) {
        ctx.beginPath();
        ctx.moveTo(pxOf(lm[a].x), pyOf(lm[a].y));
        ctx.lineTo(pxOf(lm[b].x), pyOf(lm[b].y));
        ctx.stroke();
      }

      // Metacarpals & phalanges
      for (const chain of HAND_BONE_CHAINS) {
        chain.forEach(([a, b], segIdx) => {
          const tFactor = segIdx === 0 ? 1.0 : segIdx === 1 ? 0.84 : segIdx === 2 ? 0.68 : 0.52;
          this.drawTaperedBone(
            ctx,
            pxOf(lm[a].x),
            pyOf(lm[a].y),
            pxOf(lm[b].x),
            pyOf(lm[b].y),
            baseThick * tFactor,
            palette,
            alpha,
            shader.xrayChromaGlow,
          );
        });
      }

      // Epiphysis joint caps & glowing distal tips
      ctx.globalAlpha = alpha * 0.8;
      ctx.fillStyle = palette.rim;
      for (let i = 1; i < 21; i++) {
        const isTip = i % 4 === 0;
        const jx = pxOf(lm[i].x);
        const jy = pyOf(lm[i].y);
        ctx.beginPath();
        ctx.arc(jx, jy, Math.max(1.5, baseThick * (isTip ? 0.2 : 0.25)), 0, Math.PI * 2);
        ctx.fill();
      }

      // Signature glowing circular pinch ring ◎ (matching 14.59.06.jpeg reference!)
      if (gesture && gesture.pinching) {
        const rx = gesture.pinchX * width;
        const ry = gesture.pinchY * height;
        ctx.globalAlpha = 0.95;
        ctx.strokeStyle = palette.rim;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(rx, ry, Math.max(10, baseThick * 1.4), 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(rx, ry, 3, 0, Math.PI * 2);
        ctx.fillStyle = palette.rim;
        ctx.fill();
      }

      ctx.restore();
    }
  }

  /**
   * Renders detailed anatomical upper-body X-ray overlay (clavicles, sternum,
   * 8-pair ribcage, cervical/thoracic spine, humerus, radius & ulna) driven by
   * MediaPipe PoseLandmarker 33 landmarks.
   */
  private drawBodySkeleton(
    ctx: CanvasRenderingContext2D,
    pose: PoseDetection,
    width: number,
    height: number,
    mirrored: boolean,
    shader: ShaderConfig,
  ): void {
    const lm = pose.landmarks;
    if (lm.length < 25) return;

    const pxOf = (nx: number) => (mirrored ? 1 - nx : nx) * width;
    const pyOf = (ny: number) => ny * height;
    const palette = getBoneColors(shader.colorTheme);
    const alpha = Math.min(1, shader.opacity * 0.92);

    const ls = { x: pxOf(lm[11].x), y: pyOf(lm[11].y) };
    const rs = { x: pxOf(lm[12].x), y: pyOf(lm[12].y) };
    const lh = { x: pxOf(lm[23].x), y: pyOf(lm[23].y) };
    const rh = { x: pxOf(lm[24].x), y: pyOf(lm[24].y) };

    const shW = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    if (shW < 28) return;

    const neck = { x: (ls.x + rs.x) * 0.5, y: (ls.y + rs.y) * 0.5 };
    const hipMid = { x: (lh.x + rh.x) * 0.5, y: (lh.y + rh.y) * 0.5 };
    const torsoH = Math.max(shW * 0.9, Math.hypot(hipMid.x - neck.x, hipMid.y - neck.y));
    const spineAngle = Math.atan2(hipMid.y - neck.y, hipMid.x - neck.x) - Math.PI * 0.5;
    const ribBaseW = shW * 0.36;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // 1. Cervical & thoracic vertebrae column
    const segCount = 12;
    ctx.strokeStyle = palette.rim;
    ctx.fillStyle = palette.fill;
    for (let i = -2; i < segCount; i++) {
      const t = i / segCount;
      const vx = neck.x + (hipMid.x - neck.x) * (t * 0.72);
      const vy = neck.y + (hipMid.y - neck.y) * (t * 0.72);
      const vw = shW * (i < 0 ? 0.075 : 0.10 + t * 0.015);
      const vh = Math.max(4, torsoH * 0.036);
      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate(spineAngle);
      ctx.globalAlpha = alpha * (i < 0 ? 0.55 : 0.72);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-vw * 0.5, -vh * 0.5, vw, vh, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 2. Bilateral S-curved clavicles (collarbones)
    const sternumTop = {
      x: neck.x + (hipMid.x - neck.x) * 0.06,
      y: neck.y + (hipMid.y - neck.y) * 0.06,
    };
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = 7;
    ctx.lineCap = 'round';
    for (const s of [ls, rs]) {
      const midX = (sternumTop.x + s.x) * 0.5;
      const midY = (sternumTop.y + s.y) * 0.5 - shW * 0.028;
      ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = palette.fill;
      ctx.lineWidth = Math.max(4, shW * 0.032);
      ctx.beginPath();
      ctx.moveTo(sternumTop.x, sternumTop.y);
      ctx.quadraticCurveTo(midX, midY, s.x, s.y);
      ctx.stroke();

      ctx.strokeStyle = palette.rim;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.shadowBlur = 0;

    // 3. Manubrium & Sternum body
    const sternumBot = {
      x: neck.x + (hipMid.x - neck.x) * 0.42,
      y: neck.y + (hipMid.y - neck.y) * 0.42,
    };
    this.drawTaperedBone(
      ctx,
      sternumTop.x,
      sternumTop.y,
      sternumBot.x,
      sternumBot.y,
      Math.max(6, shW * 0.055),
      palette,
      alpha * 0.88,
      shader.xrayChromaGlow * 0.5,
    );

    // 4. 8 Pairs of Curved Costal Rib Arches
    for (let r = 0; r < 8; r++) {
      const frac = r / 7;
      const ry = neck.y + torsoH * (0.09 + frac * 0.42);
      const rx = neck.x + (hipMid.x - neck.x) * (0.09 + frac * 0.42);
      // Natural barrel chest expansion -> slight lower rib taper
      const archW = ribBaseW * (0.76 + Math.sin(frac * Math.PI * 0.88) * 0.34);
      const droop = shW * (0.045 + frac * 0.042);

      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(spineAngle);
        ctx.globalAlpha = alpha * (0.82 - frac * 0.14);
        ctx.strokeStyle = palette.fill;
        ctx.lineWidth = Math.max(2.6, shW * 0.022);
        ctx.beginPath();
        ctx.moveTo(side * shW * 0.045, 0);
        ctx.bezierCurveTo(
          side * archW * 0.72,
          -droop * 0.38,
          side * archW * 1.15,
          droop * 0.35,
          side * archW * 0.88,
          droop,
        );
        ctx.stroke();

        ctx.strokeStyle = palette.rim;
        ctx.lineWidth = 1.15;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. Bilateral Humerus + Twin-Bone Forearm (Radius & Ulna)
    const armThick = Math.max(4.5, shW * 0.042);
    const drawArm = (shIdx: number, elIdx: number, wrIdx: number) => {
      if ((pose.visibility[elIdx] ?? 0.5) < 0.25) return;
      const sh = { x: pxOf(lm[shIdx].x), y: pyOf(lm[shIdx].y) };
      const el = { x: pxOf(lm[elIdx].x), y: pyOf(lm[elIdx].y) };
      const wr = { x: pxOf(lm[wrIdx].x), y: pyOf(lm[wrIdx].y) };

      this.drawTaperedBone(ctx, sh.x, sh.y, el.x, el.y, armThick, palette, alpha * 0.86, shader.xrayChromaGlow);

      // Radius & ulna twin shaft offset perpendicular to forearm vector
      const fdx = wr.x - el.x;
      const fdy = wr.y - el.y;
      const flen = Math.hypot(fdx, fdy) || 1;
      const nx = (-fdy / flen) * armThick * 0.42;
      const ny = (fdx / flen) * armThick * 0.42;
      this.drawTaperedBone(ctx, el.x + nx, el.y + ny, wr.x + nx, wr.y + ny, armThick * 0.56, palette, alpha * 0.8, 0);
      this.drawTaperedBone(ctx, el.x - nx, el.y - ny, wr.x - nx, wr.y - ny, armThick * 0.52, palette, alpha * 0.8, 0);
    };
    drawArm(11, 13, 15);
    drawArm(12, 14, 16);

    ctx.restore();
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
    vizRotationDeg: number,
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
    const extraRot = (vizRotationDeg * Math.PI) / 180;
    const relYaw = frame.pose.yaw - calibration.neutralPose.yaw;
    const relPitch = frame.pose.pitch - calibration.neutralPose.pitch;

    const yawSquashX = Math.max(0.72, Math.cos((relYaw * Math.PI) / 180 * 0.85));
    const pitchSquashY = Math.max(0.84, Math.cos((relPitch * Math.PI) / 180 * 0.65));
    const yawShiftX = (relYaw / 45) * zygW * 0.08 * signMirror;
    const pitchShiftY = (relPitch / 45) * eyeToChin * 0.06;

    const jawOpen = Math.max(0, Math.min(1, Math.max(frame.jawOpenRatio, manualJawOpen)));

    const brightness = shader.xrayBrightness;
    const contrast = shader.xrayContrast;
    const chroma = shader.xrayChromaGlow;
    const holdDecay = frame.status === 'grace_hold' ? Math.max(0.28, frame.confidence) : 1;
    const alpha = Math.min(1, shader.opacity * 1.15 * holdDecay);

    let hueFilter = `brightness(${brightness}) contrast(${contrast})`;
    if (shader.colorTheme === 'xray_cyan') {
      hueFilter += ' sepia(0.55) hue-rotate(150deg) saturate(1.85)';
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
    ) => {
      ctx.save();
      ctx.translate(eyeMidX + yawShiftX, eyeMidY + pitchShiftY + extraOffsetY);
      ctx.rotate(-relRoll * signMirror + extraRot);
      ctx.scale(yawSquashX, pitchSquashY);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha * extraAlpha));

      if (chroma > 0.05 && (shader.colorTheme === 'xray_white' || shader.colorTheme === 'xray_cyan')) {
        ctx.save();
        ctx.globalAlpha = alpha * extraAlpha * chroma * 0.28;
        const glowHue = shader.colorTheme === 'xray_cyan' ? 185 : 225;
        ctx.filter = `brightness(${brightness}) contrast(${contrast}) sepia(0.9) hue-rotate(${glowHue}deg) saturate(2.4) blur(1.6px)`;
        ctx.drawImage(img, x + 2.2, y - 0.8, w, h);
        ctx.restore();
      }

      ctx.filter = hueFilter;
      ctx.drawImage(img, x, y, w, h);
      ctx.restore();
    };

    const userScale = calibration.scaleMultiplier;

    if (jawOpen < 0.04 || !this.loaded.upper || !this.loaded.lower) {
      const hFromVert = eyeToChin / 0.485;
      const wFromZyg = zygW / 0.54;
      const drawSize = (hFromVert * 0.56 + wFromZyg * 0.44) * userScale * 0.91;
      const ox = -drawSize * 0.5 + calibration.offsetX * 100;
      const oy = -drawSize * 0.472 - calibration.offsetY * 100;
      drawTransformedImage(this.skullFull, ox, oy, drawSize, drawSize);
    } else {
      const upperW = (zygW / 0.46) * userScale * 0.90;
      const upperH = upperW * (this.skullUpper.naturalHeight / Math.max(1, this.skullUpper.naturalWidth));
      const uox = -upperW * 0.5 + calibration.offsetX * 100;
      const uoy = -upperH * 0.455 - calibration.offsetY * 100;
      drawTransformedImage(this.skullUpper, uox, uoy, upperW, upperH);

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
      );
    }
  }

  renderWindows(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    windows: XRayWindow[],
    frame: TrackingFrame,
    calibration: CalibrationProfile,
    shader: ShaderConfig,
    mirrored: boolean,
    bodyFilter: BodyPartFilter,
    showSkull: boolean,
    showHands: boolean,
    showBody: boolean,
    manualJawOpen: number,
    vizRotationDeg: number,
    gesture: GestureState | null,
  ): void {
    if (windows.length === 0) return;

    const allowSkull = showSkull && (bodyFilter === 'all' || bodyFilter === 'skull');
    const allowHands = showHands && (bodyFilter === 'all' || bodyFilter === 'hands');
    const allowBody = showBody && (bodyFilter === 'all' || bodyFilter === 'torso');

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

      if (shader.scanlineIntensity > 0.02) {
        const t = performance.now() * 0.001 * shader.scanlineSpeed;
        const scanY = wy + ((t * 0.35) % 1) * wh;
        const scanCol = shader.colorTheme === 'xray_cyan' ? '94,231,240' : '255,255,255';
        const grad = ctx.createLinearGradient(0, scanY - 22, 0, scanY + 22);
        grad.addColorStop(0, `rgba(${scanCol},0)`);
        grad.addColorStop(0.5, `rgba(${scanCol},${(0.16 * shader.scanlineIntensity).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${scanCol},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(wx, scanY - 22, ww, 44);
      }

      if (allowBody && frame.bodyPose) {
        this.drawBodySkeleton(ctx, frame.bodyPose, width, height, mirrored, shader);
      }
      if (allowSkull) {
        this.drawSkullPlate(
          ctx,
          width,
          height,
          frame,
          calibration,
          shader,
          mirrored,
          manualJawOpen,
          vizRotationDeg,
        );
      }
      if (allowHands && frame.hands.length > 0) {
        this.drawHandSkeleton(ctx, frame.hands, width, height, mirrored, shader, gesture);
      }

      ctx.restore();
    }
  }
}
