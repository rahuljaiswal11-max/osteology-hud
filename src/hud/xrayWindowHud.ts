import type {
  BoundingBoxNorm,
  CalibrationProfile,
  GestureState,
  HudLayers,
  ShaderConfig,
  TrackingFrame,
  XRayWindow,
} from '../cv/types';

function getAccent(theme: ShaderConfig['colorTheme']) {
  if (theme === 'xray_cyan') {
    return {
      bright: 'rgba(130, 242, 255, 0.98)',
      glow: 'rgba(94, 231, 240, 0.65)',
      line: 'rgba(104, 224, 250, 0.45)',
      faint: 'rgba(94, 231, 240, 0.16)',
      text: 'rgba(226, 250, 255, 0.95)',
      warn: 'rgba(245, 185, 66, 0.96)',
      ok: 'rgba(61, 214, 140, 0.95)',
    };
  }
  if (theme === 'lab_amber') {
    return {
      bright: 'rgba(255, 214, 128, 0.98)',
      glow: 'rgba(245, 185, 66, 0.55)',
      line: 'rgba(255, 212, 128, 0.44)',
      faint: 'rgba(255, 212, 128, 0.16)',
      text: 'rgba(255, 238, 204, 0.94)',
      warn: 'rgba(240, 101, 101, 0.96)',
      ok: 'rgba(61, 214, 140, 0.95)',
    };
  }
  return {
    bright: 'rgba(255, 255, 255, 0.98)',
    glow: 'rgba(226, 238, 255, 0.5)',
    line: 'rgba(255, 255, 255, 0.42)',
    faint: 'rgba(255, 255, 255, 0.14)',
    text: 'rgba(248, 250, 252, 0.95)',
    warn: 'rgba(245, 185, 66, 0.96)',
    ok: 'rgba(61, 214, 140, 0.95)',
  };
}

function drawSquareNode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  strokeStyle: string,
) {
  const half = size * 0.5;
  ctx.save();
  ctx.fillStyle = 'rgba(6, 10, 16, 0.72)';
  ctx.fillRect(x - half, y - half, size, size);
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
  glowColor?: string,
) {
  const cl = Math.min(len, w * 0.35, h * 0.35);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  if (glowColor) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 8;
  }
  ctx.beginPath();
  ctx.moveTo(x, y + cl); ctx.lineTo(x, y); ctx.lineTo(x + cl, y);
  ctx.moveTo(x + w - cl, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + cl);
  ctx.moveTo(x, y + h - cl); ctx.lineTo(x, y + h); ctx.lineTo(x + cl, y + h);
  ctx.moveTo(x + w - cl, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - cl);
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
  ctx.lineWidth = 2.8;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(4, 7, 11, 0.82)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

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
  gesture: GestureState | null,
  pendingDrawRect: BoundingBoxNorm | null,
  selectionLocked: boolean,
  drawMode: boolean,
  viewZoom: number,
): void {
  ctx.clearRect(0, 0, width, height);
  if (width < 20 || height < 20) return;

  const c = getAccent(shader.colorTheme);
  const mapX = (nx: number) => (mirrored ? 1 - nx : nx) * width;
  const microFont = '500 8px "IBM Plex Mono", ui-monospace, monospace';
  const tinyFont = '500 9px "IBM Plex Mono", ui-monospace, monospace';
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

  // 2. Far-left vertical calibration rail with sliding □ node
  if (layers.rulers) {
    const railX = Math.max(16, width * 0.045);
    const topY = height * 0.18;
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

    if (layers.vectors) {
      drawCornerBrackets(ctx, ffx, ffy, ffw, ffh, 13, c.line, 1.15);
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
      const lZygX = mapX(a.leftZygoma.x);
      const lZygY = a.leftZygoma.y * height;
      const rZygX = mapX(a.rightZygoma.x);
      const rZygY = a.rightZygoma.y * height;

      ctx.save();
      ctx.strokeStyle = c.line;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(foreX, Math.max(12, foreY - 30));
      ctx.lineTo(chinX, Math.min(height - 12, chinY + 26));
      ctx.stroke();

      const dxE = rEyeX - lEyeX;
      const dyE = rEyeY - lEyeY;
      ctx.beginPath();
      ctx.moveTo(lEyeX - dxE * 0.45, lEyeY - dyE * 0.45);
      ctx.lineTo(rEyeX + dxE * 0.45, rEyeY + dyE * 0.45);
      ctx.stroke();
      ctx.setLineDash([]);

      drawSquareNode(ctx, foreX, foreY + 8, 5, c.bright);
      drawSquareNode(ctx, lEyeX, lEyeY, 5, c.bright);
      drawSquareNode(ctx, rEyeX, rEyeY, 5, c.bright);
      drawSquareNode(ctx, nasX, nasY, 4.5, c.line);
      drawSquareNode(ctx, noseX, noseY, 5, c.bright);
      drawSquareNode(ctx, lZygX, lZygY, 4, c.line);
      drawSquareNode(ctx, rZygX, rZygY, 4, c.line);
      drawSquareNode(ctx, chinX, chinY, 5.5, c.bright);
      ctx.restore();
    }

    if (layers.plateOverlay && a.plateBounds) {
      const pb = a.plateBounds;
      const px = (mirrored ? 1 - (pb.x + pb.w) : pb.x) * width;
      const py = pb.y * height;
      const pw = pb.w * width;
      const ph = pb.h * height;
      const overlaps = windows.some(
        (w) =>
          w.x < pb.x + pb.w &&
          w.x + w.w > pb.x &&
          w.y < pb.y + pb.h &&
          w.y + w.h > pb.y,
      );
      if (!overlaps) {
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
  } else if (frame.status === 'lost' && windows.length === 0) {
    ctx.save();
    ctx.font = tinyFont;
    drawHaloText(ctx, 'AWAITING BODY / HAND DETECTION', width * 0.5, height * 0.5, c.warn, 'center');
    ctx.restore();
  }

  // 4. Active Glowing Rectangular X-Ray Scanner Windows
  const pulse = 0.72 + 0.28 * Math.sin(performance.now() * 0.004);
  windows.forEach((win, idx) => {
    const x = win.x * width;
    const y = win.y * height;
    const w = win.w * width;
    const h = win.h * height;
    const isActive = win.id === activeWindowId;
    const bracketColor = selectionLocked ? c.warn : isActive ? c.bright : c.bright;

    ctx.save();
    // Extended faint optical hairlines
    ctx.strokeStyle = c.faint;
    ctx.lineWidth = 0.8;
    const ext = 22;
    ctx.beginPath();
    ctx.moveTo(x - ext, y); ctx.lineTo(x + w + ext, y);
    ctx.moveTo(x - ext, y + h); ctx.lineTo(x + w + ext, y + h);
    ctx.moveTo(x, y - ext); ctx.lineTo(x, y + h + ext);
    ctx.moveTo(x + w, y - ext); ctx.lineTo(x + w, y + h + ext);
    ctx.stroke();

    // Glowing rectangular border
    ctx.strokeStyle = selectionLocked ? 'rgba(245, 185, 66, 0.58)' : isActive ? c.bright : c.line;
    ctx.lineWidth = isActive ? 1.4 : 1.0;
    if (isActive || selectionLocked) {
      ctx.shadowColor = selectionLocked ? c.warn : c.glow;
      ctx.shadowBlur = 8 * pulse;
    }
    ctx.strokeRect(x, y, w, h);
    ctx.shadowBlur = 0;

    // Inner cross-hair ticks
    if (layers.crosshair) {
      ctx.strokeStyle = c.faint;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.5, y); ctx.lineTo(x + w * 0.5, y + h);
      ctx.moveTo(x, y + h * 0.5); ctx.lineTo(x + w, y + h * 0.5);
      ctx.stroke();
    }

    // 4-edge inner tick rulers
    if (layers.rulers) {
      ctx.strokeStyle = c.line;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      const hStep = Math.max(8, Math.round(w / 10));
      for (let i = 1; i < hStep; i++) {
        const tx = x + (i / hStep) * w;
        const len = i % 5 === 0 ? 7 : 3.5;
        ctx.moveTo(tx, y + h - len); ctx.lineTo(tx, y + h);
        ctx.moveTo(tx, y); ctx.lineTo(tx, y + len * 0.75);
      }
      const vStep = Math.max(6, Math.round(h / 10));
      for (let i = 1; i < vStep; i++) {
        const ty = y + (i / vStep) * h;
        const len = i % 5 === 0 ? 6 : 3;
        ctx.moveTo(x, ty); ctx.lineTo(x + len * 0.85, ty);
        ctx.moveTo(x + w - len * 0.85, ty); ctx.lineTo(x + w, ty);
      }
      ctx.stroke();
    }

    // Bold glowing corner L-brackets (resize handles!)
    drawCornerBrackets(ctx, x, y, w, h, Math.min(20, h * 0.3), bracketColor, isActive ? 2.6 : 2.0, c.glow);

    // Compact tag when locked
    if (selectionLocked && idx === 0) {
      ctx.font = microFont;
      drawHaloText(ctx, 'LOCKED', x + 4, Math.max(12, y - 5), c.warn, 'left');
    }

    // Floating micro monospace telemetry block right outside window (clear of sibling windows!)
    if (layers.telemetry && (idx === 0 || isActive)) {
      ctx.font = microFont;
      const lines = [
        `WIN-${idx + 1}  ${Math.round(w)}×${Math.round(h)}PX`,
        `ZOOM     ${viewZoom.toFixed(2)}×`,
        `PITCH    ${frame.pose.pitch >= 0 ? '+' : ''}${frame.pose.pitch.toFixed(1)}°`,
        `YAW      ${frame.pose.yaw >= 0 ? '+' : ''}${frame.pose.yaw.toFixed(1)}°`,
        `JAW      ${Math.round(jawOpen * 100)}%`,
        `FPS      ${Math.round(fps)}  ${frame.latencyMs.toFixed(1)}MS`,
      ];
      const blockH = lines.length * 9.5;
      const rightBlocked =
        width - (x + w) < 108 ||
        windows.some(
          (o) =>
            o.id !== win.id &&
            o.x * width > x + w - 8 &&
            o.x * width < x + w + 110 &&
            o.y * height < y + blockH + 12 &&
            (o.y + o.h) * height > y - 4,
        );
      const tx = rightBlocked ? Math.max(12, x + 2) : x + w + 8;
      const topSafe = viewZoom > 1 ? 56 * viewZoom : 52;
      const ty = rightBlocked
        ? y - blockH - 8 >= topSafe
          ? y - blockH - 8
          : y + h + 14
        : Math.max(topSafe, y + 9);
      lines.forEach((line, li) => {
        drawHaloText(ctx, line, tx, ty + li * 9.5, li === 0 ? c.bright : c.text, 'left');
      });
    }
    ctx.restore();
  });

  // 5. Live Rectangular Selection Drawing Preview (hand pinch OR mouse drag!)
  if (pendingDrawRect) {
    const px = pendingDrawRect.x * width;
    const py = pendingDrawRect.y * height;
    const pw = pendingDrawRect.w * width;
    const ph = pendingDrawRect.h * height;
    ctx.save();
    ctx.fillStyle = shader.colorTheme === 'xray_cyan' ? 'rgba(94, 231, 240, 0.10)' : 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(px, py, pw, ph);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = c.bright;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(px, py, pw, ph);
    ctx.setLineDash([]);
    drawCornerBrackets(ctx, px, py, pw, ph, 16, c.bright, 2.4, c.glow);
    ctx.font = tinyFont;
    drawHaloText(
      ctx,
      `SELECTING  ${Math.round(pw)}×${Math.round(ph)}PX`,
      px + pw * 0.5,
      Math.max(16, py - 8),
      c.bright,
      'center',
    );
    ctx.restore();
  }

  // 6. Active Area Selection Mode Guide Banner
  if (drawMode && !pendingDrawRect) {
    ctx.save();
    ctx.font = tinyFont;
    drawHaloText(
      ctx,
      'AREA SELECT ACTIVE · PINCH & DRAG (OR MOUSE DRAG) TO DRAW X-RAY BOX',
      width * 0.5,
      28,
      c.bright,
      'center',
    );
    ctx.restore();
  }

  // 7. Virtual Hand Gesture Cursor (Index Finger Tip + Pinch Ring + Gesture Badge!)
  if (gesture && gesture.handDetected) {
    const gx = gesture.cursorX * width;
    const gy = gesture.cursorY * height;
    const gColor =
      gesture.active === 'fist'
        ? c.warn
        : gesture.pinching
          ? c.ok
          : c.bright;

    ctx.save();
    ctx.shadowColor = gColor;
    ctx.shadowBlur = gesture.pinching ? 14 : 8;

    // Outer reticle ring
    ctx.strokeStyle = gColor;
    ctx.lineWidth = gesture.pinching ? 2.2 : 1.5;
    const rad = gesture.pinching ? 11 : 15;
    ctx.beginPath();
    ctx.arc(gx, gy, rad, 0, Math.PI * 2);
    ctx.stroke();

    // Pinch strength arc around cursor
    if (gesture.pinchStrength > 0.15) {
      ctx.beginPath();
      ctx.arc(
        gx,
        gy,
        rad + 5,
        -Math.PI * 0.5,
        -Math.PI * 0.5 + gesture.pinchStrength * Math.PI * 2,
      );
      ctx.strokeStyle = c.ok;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Center dot
    ctx.fillStyle = gColor;
    ctx.beginPath();
    ctx.arc(gx, gy, gesture.pinching ? 3.5 : 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.font = microFont;
    const gLabel =
      gesture.active === 'pinch'
        ? 'PINCH · SELECT'
        : gesture.active === 'fist'
          ? 'FIST · LOCKED'
          : gesture.active === 'open_palm'
            ? 'PALM · READY'
            : gesture.active === 'two_finger'
              ? '2-FINGER · ZOOM'
              : 'INDEX · CURSOR';
    drawHaloText(ctx, gLabel, gx + 18, gy + 3, gColor, 'left');
    ctx.restore();
  }

  // 8. Non-diagnostic edge watermark preserved inside snapshots/recordings
  if (layers.telemetry) {
    ctx.save();
    ctx.font = microFont;
    const tag = frame.isSynthetic
      ? 'AI SIMULATION · DEMO / NON-DIAGNOSTIC'
      : 'AI VIRTUAL X-RAY · NON-DIAGNOSTIC';
    drawHaloText(ctx, tag, 12, height - 10, frame.isSynthetic ? c.warn : c.text, 'left');
    drawHaloText(
      ctx,
      `PARTS: ${frame.detectedParts.join(' · ') || 'NONE'}`,
      width - 12,
      height - 10,
      c.text,
      'right',
    );
    ctx.restore();
  }
}
