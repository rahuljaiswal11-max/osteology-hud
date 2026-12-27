import type {
  CalibrationProfile,
  HudLayers,
  ShaderConfig,
  TrackingFrame,
  XRayWindow,
} from '../cv/types';

function getAccent(theme: ShaderConfig['colorTheme']) {
  if (theme === 'ice_cyan') {
    return {
      bright: 'rgba(130, 244, 250, 0.95)',
      line: 'rgba(130, 244, 250, 0.42)',
      faint: 'rgba(130, 244, 250, 0.16)',
      text: 'rgba(225, 249, 252, 0.92)',
      warn: 'rgba(245, 185, 66, 0.95)',
    };
  }
  if (theme === 'lab_amber') {
    return {
      bright: 'rgba(255, 212, 128, 0.95)',
      line: 'rgba(255, 212, 128, 0.42)',
      faint: 'rgba(255, 212, 128, 0.16)',
      text: 'rgba(255, 236, 198, 0.92)',
      warn: 'rgba(240, 101, 101, 0.95)',
    };
  }
  // Signature crisp pure monochrome white X-ray look (Riccardo Rossi / @ELIVTLEY)
  return {
    bright: 'rgba(255, 255, 255, 0.96)',
    line: 'rgba(255, 255, 255, 0.42)',
    faint: 'rgba(255, 255, 255, 0.14)',
    text: 'rgba(248, 250, 252, 0.94)',
    warn: 'rgba(245, 185, 66, 0.95)',
  };
}

function drawSquareNode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  strokeStyle: string,
  fillDark = true,
) {
  const half = size * 0.5;
  ctx.save();
  if (fillDark) {
    ctx.fillStyle = 'rgba(8, 10, 14, 0.65)';
    ctx.fillRect(x - half, y - half, size, size);
  }
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 1.25;
  ctx.strokeRect(x - half, y - half, size, size);
  ctx.restore();
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  len: number,
  color: string,
  lineWidth = 2.0,
) {
  const cl = Math.min(len, w * 0.35, h * 0.35);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  // TL
  ctx.moveTo(x, y + cl);
  ctx.lineTo(x, y);
  ctx.lineTo(x + cl, y);
  // TR
  ctx.moveTo(x + w - cl, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + cl);
  // BL
  ctx.moveTo(x, y + h - cl);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + cl, y + h);
  // BR
  ctx.moveTo(x + w - cl, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - cl);
  ctx.stroke();
  ctx.restore();
}

function drawHaloText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  align: CanvasTextAlign = 'left',
) {
  ctx.save();
  ctx.textAlign = align;
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/**
 * Renders the crisp white radiographic HUD chrome matching the uploaded reference
 * visuals (Riccardo Rossi lower-face X-ray window + @ELIVTLEY multi-window tracker):
 *  - Subtle face-anchored dashed midline & eye horizon with tiny hollow square nodes (□)
 *  - Outer faint face framing brackets
 *  - Far-left tall vertical tick calibration rail with sliding □ node
 *  - Per-window bold corner L-brackets, 4-edge inner tick rulers, faint extended guide
 *    crosshairs, and micro top-right monospace telemetry block
 */
export function renderXRayHud(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  windows: XRayWindow[],
  activeWindowId: string | null,
  frame: TrackingFrame,
  layers: HudLayers,
  shader: ShaderConfig,
  calibration: CalibrationProfile,
  mirrored: boolean,
  fps: number,
  manualJawOpen: number,
): void {
  ctx.clearRect(0, 0, width, height);
  if (width < 20 || height < 20) return;

  const c = getAccent(shader.colorTheme);
  const mapX = (nx: number) => (mirrored ? 1 - nx : nx) * width;
  const tinyFont = '500 8.5px "IBM Plex Mono", ui-monospace, monospace';
  const microFont = '500 7.5px "IBM Plex Mono", ui-monospace, monospace';
  const jawOpen = Math.max(frame.jawOpenRatio, manualJawOpen);

  // 1. Optional 478 landmark point cloud
  if (layers.landmarks && frame.landmarks.length > 0) {
    ctx.save();
    ctx.fillStyle = c.line;
    for (let i = 0; i < frame.landmarks.length; i++) {
      const p = frame.landmarks[i];
      ctx.fillRect(mapX(p.x) - 0.8, p.y * height - 0.8, 1.6, 1.6);
    }
    ctx.restore();
  }

  // 2. Signature far-left tall vertical calibration rail (Riccardo Rossi look)
  if (layers.rulers) {
    const railX = Math.max(18, width * 0.055);
    const topY = height * 0.24;
    const botY = height * 0.82;
    const railH = botY - topY;
    ctx.save();
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(railX, topY);
    ctx.lineTo(railX, botY);
    for (let i = 0; i <= 24; i++) {
      const ty = topY + (i / 24) * railH;
      const tick = i % 6 === 0 ? 7 : i % 3 === 0 ? 4 : 2;
      ctx.moveTo(railX, ty);
      ctx.lineTo(railX + tick, ty);
    }
    ctx.stroke();

    // Sliding square indicator tied to primary window Y or nose tip
    const focusY = windows[0]
      ? (windows[0].y + windows[0].h * 0.5) * height
      : (frame.anchors?.noseTip.y ?? 0.45) * height;
    const clampedY = Math.max(topY, Math.min(botY, focusY));
    drawSquareNode(ctx, railX, clampedY, 7, c.bright);
    ctx.font = microFont;
    drawHaloText(ctx, `Y:${(focusY / height).toFixed(2)}`, railX + 10, clampedY + 3, c.text, 'left');
    ctx.restore();
  }

  // 3. Face-anchored dashed sagittal midline, eye horizon & hollow □ nodes
  if (frame.anchors && frame.status !== 'lost') {
    const a = frame.anchors;
    const ffx = (mirrored ? 1 - (frame.roi.x + frame.roi.w) : frame.roi.x) * width;
    const ffy = frame.roi.y * height;
    const ffw = frame.roi.w * width;
    const ffh = frame.roi.h * height;

    // Subtle outer face framing brackets
    if (layers.vectors) {
      drawCornerBrackets(ctx, ffx, ffy, ffw, ffh, 14, c.line, 1.25);
    }

    if (layers.crosshair) {
      const nasX = mapX(a.nasion.x);
      const nasY = a.nasion.y * height;
      const foreX = mapX(a.forehead.x);
      const foreY = a.forehead.y * height;
      const chinX = mapX(a.chin.x);
      const chinY = a.chin.y * height;
      const noseX = mapX(a.noseTip.x);
      const noseY = a.noseTip.y * height;
      const lEyeX = mapX(a.leftEyeCenter.x);
      const lEyeY = a.leftEyeCenter.y * height;
      const rEyeX = mapX(a.rightEyeCenter.x);
      const rEyeY = a.rightEyeCenter.y * height;

      ctx.save();
      ctx.strokeStyle = c.line;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      // Vertical sagittal axis extending slightly above hairline & below chin
      ctx.beginPath();
      ctx.moveTo(foreX, Math.max(12, foreY - 36));
      ctx.lineTo(chinX, Math.min(height - 12, chinY + 32));
      ctx.stroke();

      // Inter-pupillary horizon axis
      const dxE = rEyeX - lEyeX;
      const dyE = rEyeY - lEyeY;
      ctx.beginPath();
      ctx.moveTo(lEyeX - dxE * 0.45, lEyeY - dyE * 0.45);
      ctx.lineTo(rEyeX + dxE * 0.45, rEyeY + dyE * 0.45);
      ctx.stroke();
      ctx.setLineDash([]);

      // Signature tiny hollow square nodes □ along face midline & eyes
      drawSquareNode(ctx, foreX, foreY + 8, 5, c.bright);
      drawSquareNode(ctx, lEyeX, lEyeY, 5, c.bright);
      drawSquareNode(ctx, rEyeX, rEyeY, 5, c.bright);
      drawSquareNode(ctx, nasX, nasY, 4.5, c.line);
      drawSquareNode(ctx, noseX, noseY, 5, c.bright);
      drawSquareNode(ctx, chinX, chinY, 5.5, c.bright);
      ctx.restore();
    }

    // Subtle optical plate reference marker when present in demo photo
    if (layers.plateOverlay && a.plateBounds) {
      const pb = a.plateBounds;
      const px = (mirrored ? 1 - (pb.x + pb.w) : pb.x) * width;
      const py = pb.y * height;
      const pw = pb.w * width;
      const ph = pb.h * height;
      const isOverlappingWindow = windows.some(
        (w) =>
          w.x < pb.x + pb.w &&
          w.x + w.w > pb.x &&
          w.y < pb.y + pb.h &&
          w.y + w.h > pb.y,
      );
      if (!isOverlappingWindow) {
        ctx.save();
        ctx.strokeStyle = c.faint;
        ctx.setLineDash([2, 3]);
        ctx.strokeRect(px, py, pw, ph);
        ctx.setLineDash([]);
        drawCornerBrackets(ctx, px, py, pw, ph, 9, c.line, 1.3);
        ctx.font = microFont;
        drawHaloText(
          ctx,
          `OPTICAL PLATE · ${calibration.plateMmWidth}MM`,
          px + pw * 0.5,
          py + ph + 11,
          c.text,
          'center',
        );
        ctx.restore();
      }
    }
  } else if (frame.status === 'lost') {
    ctx.save();
    ctx.font = tinyFont;
    drawHaloText(
      ctx,
      'AWAITING FACE / HAND LOCK',
      width * 0.5,
      height * 0.5,
      c.warn,
      'center',
    );
    ctx.restore();
  }

  // 4. Draggable / Resizable X-Ray Scanner Windows (THE HERO VISUAL)
  windows.forEach((win, idx) => {
    const x = win.x * width;
    const y = win.y * height;
    const w = win.w * width;
    const h = win.h * height;
    const isActive = win.id === activeWindowId;

    // Subtle extended framing hairlines beyond window corners (like reference video)
    ctx.save();
    ctx.strokeStyle = c.faint;
    ctx.lineWidth = 0.8;
    const ext = 26;
    ctx.beginPath();
    ctx.moveTo(x - ext, y); ctx.lineTo(x + w + ext, y);
    ctx.moveTo(x - ext, y + h); ctx.lineTo(x + w + ext, y + h);
    ctx.moveTo(x, y - ext); ctx.lineTo(x, y + h + ext);
    ctx.moveTo(x + w, y - ext); ctx.lineTo(x + w, y + h + ext);
    ctx.stroke();

    // Inner hairline rectangle
    ctx.strokeStyle = isActive ? c.bright : c.line;
    ctx.lineWidth = isActive ? 1.25 : 0.9;
    ctx.strokeRect(x, y, w, h);

    // Subtle inner cross-hair grid ticks
    if (layers.crosshair) {
      ctx.strokeStyle = c.faint;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.5, y);
      ctx.lineTo(x + w * 0.5, y + h);
      ctx.moveTo(x, y + h * 0.5);
      ctx.lineTo(x + w, y + h * 0.5);
      ctx.stroke();
    }

    // Fine white ruler ticks along ALL four inner edges (signature radiographic ruler look!)
    if (layers.rulers) {
      ctx.strokeStyle = c.line;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      const hStep = Math.max(8, Math.round(w / 10));
      for (let i = 1; i < hStep; i++) {
        const tx = x + (i / hStep) * w;
        const len = i % 5 === 0 ? 7 : 3.5;
        // Bottom inner ruler (most prominent in Riccardo Rossi screenshot)
        ctx.moveTo(tx, y + h - len);
        ctx.lineTo(tx, y + h);
        // Top inner ruler
        ctx.moveTo(tx, y);
        ctx.lineTo(tx, y + len * 0.75);
      }
      const vStep = Math.max(6, Math.round(h / 10));
      for (let i = 1; i < vStep; i++) {
        const ty = y + (i / vStep) * h;
        const len = i % 5 === 0 ? 6 : 3;
        ctx.moveTo(x, ty);
        ctx.lineTo(x + len * 0.85, ty);
        ctx.moveTo(x + w - len * 0.85, ty);
        ctx.lineTo(x + w, ty);
      }
      ctx.stroke();
    }

    // Bold crisp white corner L-brackets (resize handles!)
    drawCornerBrackets(ctx, x, y, w, h, Math.min(20, h * 0.3), c.bright, isActive ? 2.4 : 1.9);

    // Floating micro monospace telemetry block right outside window (clear of sibling windows!)
    if (layers.telemetry && (idx === 0 || isActive)) {
      ctx.font = microFont;
      const lines = [
        `SCAN-W${idx + 1}  ${Math.round(w)}×${Math.round(h)}`,
        `PITCH    ${frame.pose.pitch >= 0 ? '+' : ''}${frame.pose.pitch.toFixed(1)}°`,
        `YAW      ${frame.pose.yaw >= 0 ? '+' : ''}${frame.pose.yaw.toFixed(1)}°`,
        `ROLL     ${frame.pose.roll >= 0 ? '+' : ''}${frame.pose.roll.toFixed(1)}°`,
        `JAW      ${Math.round(jawOpen * 100)}%`,
        `FPS      ${Math.round(fps)}  ${frame.latencyMs.toFixed(1)}MS`,
      ];
      const blockH = lines.length * 9.5;
      const rightBlocked =
        width - (x + w) < 104 ||
        windows.some(
          (o) =>
            o.id !== win.id &&
            o.x * width > x + w - 8 &&
            o.x * width < x + w + 106 &&
            o.y * height < y + blockH + 12 &&
            (o.y + o.h) * height > y - 4,
        );
      const tx = rightBlocked ? Math.max(12, x + 2) : x + w + 8;
      const ty = rightBlocked ? Math.max(26, y - blockH - 6) : y + 9;
      lines.forEach((line, li) => {
        drawHaloText(ctx, line, tx, ty + li * 9.5, li === 0 ? c.bright : c.text, 'left');
      });
    }
    ctx.restore();
  });

  // 5. Minimal subtle bottom corner telemetry inside exported captures
  if (layers.telemetry) {
    ctx.save();
    ctx.font = microFont;
    const statusText = frame.isSynthetic
      ? 'UNVERIFIED · DEMO / NON-DIAGNOSTIC'
      : 'RGB LANDMARKS · NON-DIAGNOSTIC';
    drawHaloText(ctx, statusText, 12, 16, frame.isSynthetic ? c.warn : c.text, 'left');
    drawHaloText(
      ctx,
      `DIST≈${frame.estimatedDistanceCm.toFixed(0)}CM  IPD=${calibration.referenceIpdMm}MM  CONF ${Math.round(frame.confidence * 100)}%`,
      width - 12,
      16,
      c.text,
      'right',
    );
    ctx.restore();
  }
}
