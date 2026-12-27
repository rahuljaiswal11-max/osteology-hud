import type {
  CalibrationProfile,
  HudLayers,
  ShaderConfig,
  TrackingFrame,
} from '../cv/types';

function getAccentColors(theme: ShaderConfig['colorTheme']) {
  if (theme === 'ct_bone') {
    return {
      main: 'rgba(226, 238, 245, 0.88)',
      soft: 'rgba(226, 238, 245, 0.34)',
      faint: 'rgba(226, 238, 245, 0.14)',
      text: 'rgba(235, 243, 248, 0.92)',
      warn: 'rgba(245, 185, 66, 0.94)',
      plate: 'rgba(134, 231, 242, 0.72)',
    };
  }
  if (theme === 'lab_amber') {
    return {
      main: 'rgba(245, 185, 66, 0.92)',
      soft: 'rgba(245, 185, 66, 0.36)',
      faint: 'rgba(245, 185, 66, 0.14)',
      text: 'rgba(255, 228, 173, 0.94)',
      warn: 'rgba(240, 101, 101, 0.92)',
      plate: 'rgba(94, 231, 240, 0.78)',
    };
  }
  return {
    main: 'rgba(94, 231, 240, 0.88)',
    soft: 'rgba(94, 231, 240, 0.32)',
    faint: 'rgba(94, 231, 240, 0.13)',
    text: 'rgba(218, 246, 250, 0.92)',
    warn: 'rgba(245, 185, 66, 0.94)',
    plate: 'rgba(61, 214, 140, 0.76)',
  };
}

function mapX(normX: number, width: number, mirrored: boolean): number {
  return (mirrored ? 1 - normX : normX) * width;
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  len: number,
  strokeStyle: string,
  lineWidth = 2,
) {
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  // Top-right
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  // Bottom-left
  ctx.moveTo(x, y + h - len);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + len, y + h);
  // Bottom-right
  ctx.moveTo(x + w - len, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();
  ctx.restore();
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fillStyle: string,
  align: CanvasTextAlign = 'left',
) {
  ctx.save();
  ctx.textAlign = align;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(6, 9, 12, 0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fillStyle;
  ctx.fillText(text, x, y);
  ctx.restore();
}

export function renderHudOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frame: TrackingFrame,
  layers: HudLayers,
  shader: ShaderConfig,
  calibration: CalibrationProfile,
  mirrored: boolean,
  fps: number,
): void {
  ctx.clearRect(0, 0, width, height);
  if (width < 20 || height < 20) return;

  const colors = getAccentColors(shader.colorTheme);
  const monoFont = '500 10px "IBM Plex Mono", ui-monospace, monospace';
  const tinyFont = '500 9px "IBM Plex Mono", ui-monospace, monospace';

  // Subtle corner frame ticks around viewport edge
  ctx.save();
  ctx.strokeStyle = colors.faint;
  ctx.lineWidth = 1;
  const pad = 14;
  drawCornerBrackets(ctx, pad, pad, width - pad * 2, height - pad * 2, 16, colors.soft, 1.2);
  ctx.restore();

  // Handle lost tracking cleanly
  if (frame.status === 'lost' || !frame.anchors) {
    ctx.save();
    ctx.strokeStyle = colors.warn;
    ctx.setLineDash([5, 5]);
    const bw = Math.min(260, width * 0.56);
    const bh = Math.min(290, height * 0.58);
    ctx.strokeRect((width - bw) * 0.5, (height - bh) * 0.5, bw, bh);
    ctx.setLineDash([]);
    ctx.font = monoFont;
    drawLabel(ctx, 'TRACKING LOST · AWAITING FACE LOCK', width * 0.5, height * 0.5 - 6, colors.warn, 'center');
    ctx.font = tinyFont;
    drawLabel(
      ctx,
      frame.occlusionReason ?? 'Check camera framing & lighting',
      width * 0.5,
      height * 0.5 + 12,
      'rgba(230,237,242,0.78)',
      'center',
    );
    ctx.restore();
    return;
  }

  const isHold = frame.status === 'grace_hold';
  const activeColor = isHold ? colors.warn : colors.main;

  // Compute pixel ROI coordinates respecting mirror flag
  const roiXRaw = mirrored ? 1 - (frame.roi.x + frame.roi.w) : frame.roi.x;
  const rx = roiXRaw * width;
  const ry = frame.roi.y * height;
  const rw = frame.roi.w * width;
  const rh = frame.roi.h * height;

  // 1. Optional 478 Landmark Point Cloud
  if (layers.landmarks && frame.landmarks.length > 0) {
    ctx.save();
    ctx.fillStyle = isHold ? 'rgba(245,185,66,0.45)' : 'rgba(94,231,240,0.42)';
    for (let i = 0; i < frame.landmarks.length; i++) {
      const p = frame.landmarks[i];
      const px = mapX(p.x, width, mirrored);
      const py = p.y * height;
      ctx.fillRect(px - 0.9, py - 0.9, 1.8, 1.8);
    }
    ctx.restore();
  }

  // 2. ROI Calibration Reticle & Corner L-Brackets
  if (layers.reticle) {
    ctx.save();
    ctx.strokeStyle = colors.faint;
    ctx.lineWidth = 1;
    ctx.strokeRect(rx, ry, rw, rh);

    const bLen = Math.max(14, Math.min(30, rw * 0.12));
    drawCornerBrackets(ctx, rx, ry, rw, rh, bLen, activeColor, 2.0);

    ctx.font = tinyFont;
    const tag = isHold
      ? rw < 175
        ? 'HOLD'
        : 'ROI · GRACE HOLD'
      : rw < 175
        ? 'ROI'
        : 'ROI · MAXILLOFACIAL';
    drawLabel(ctx, tag, rx + 2, Math.max(14, ry - 6), colors.text, 'left');
    drawLabel(
      ctx,
      `${Math.round(frame.confidence * 100)}% CONF`,
      rx + rw - 2,
      Math.max(14, ry - 6),
      activeColor,
      'right',
    );
    ctx.restore();
  }

  // 3. Calibrated Tick Ruler Scales (Vertical left/right + Horizontal top/bottom)
  if (layers.rulers) {
    ctx.save();
    ctx.strokeStyle = colors.soft;
    ctx.font = tinyFont;
    ctx.lineWidth = 1;

    // Physical mm scale estimate derived from calibrated IPD (fallback 63mm)
    const ipdPx = Math.max(12, frame.ipdNorm * width);
    const pxPerMm = ipdPx / Math.max(40, calibration.referenceIpdMm);

    // Left vertical ruler (mm proxy relative to nasion)
    const lx = rx - 10;
    const majorCount = 24;
    ctx.beginPath();
    ctx.moveTo(lx, ry);
    ctx.lineTo(lx, ry + rh);
    for (let i = 0; i <= majorCount; i++) {
      const py = ry + (i / majorCount) * rh;
      const isMajor = i % 4 === 0;
      const tickLen = isMajor ? 8 : 4;
      ctx.moveTo(lx - tickLen, py);
      ctx.lineTo(lx, py);
    }
    ctx.stroke();

    for (let i = 0; i <= majorCount; i += 4) {
      const py = ry + (i / majorCount) * rh;
      const mmVal = Math.round(((i / majorCount) * rh) / pxPerMm);
      if (lx > 32) {
        drawLabel(ctx, `${mmVal}`, lx - 11, py + 3, colors.text, 'right');
      }
    }

    // Right vertical fine vernier scale
    const rrx = rx + rw + 10;
    ctx.beginPath();
    ctx.moveTo(rrx, ry);
    ctx.lineTo(rrx, ry + rh);
    for (let i = 0; i <= 30; i++) {
      const py = ry + (i / 30) * rh;
      const tickLen = i % 5 === 0 ? 7 : 3;
      ctx.moveTo(rrx, py);
      ctx.lineTo(rrx + tickLen, py);
    }
    ctx.stroke();

    // Bottom horizontal scale (keep compact so it clears optical plate below chin)
    const by = ry + rh + 7;
    if (by < height - 20 && !frame.anchors.plateBounds) {
      ctx.beginPath();
      ctx.moveTo(rx, by);
      ctx.lineTo(rx + rw, by);
      const hTicks = 20;
      for (let i = 0; i <= hTicks; i++) {
        const px = rx + (i / hTicks) * rw;
        const isMajor = i % 5 === 0;
        ctx.moveTo(px, by);
        ctx.lineTo(px, by + (isMajor ? 6 : 3));
      }
      ctx.stroke();

      const widthMm = Math.round(rw / pxPerMm);
      drawLabel(ctx, `SPAN ≈ ${widthMm} MM PROXY`, rx + rw * 0.5, by + 16, colors.text, 'center');
    } else if (lx > 28) {
      // Compact horizontal readout aligned bottom-left to clear MENTON on the right
      const widthMm = Math.round(rw / pxPerMm);
      drawLabel(ctx, `W≈${widthMm}MM`, rx + 2, Math.min(height - 8, ry + rh + 12), colors.text, 'left');
    }

    // Left ruler unit header with crisp vertical clearance above the 0 tick label
    if (lx > 28) {
      drawLabel(ctx, 'MM*', lx - 11, ry - 10, colors.soft, 'right');
    }
    ctx.restore();
  }

  const a = frame.anchors;
  const nasionX = mapX(a.nasion.x, width, mirrored);
  const nasionY = a.nasion.y * height;
  const leftEyeX = mapX(a.leftEyeCenter.x, width, mirrored);
  const leftEyeY = a.leftEyeCenter.y * height;
  const rightEyeX = mapX(a.rightEyeCenter.x, width, mirrored);
  const rightEyeY = a.rightEyeCenter.y * height;
  const noseTipX = mapX(a.noseTip.x, width, mirrored);
  const noseTipY = a.noseTip.y * height;
  const chinX = mapX(a.chin.x, width, mirrored);
  const chinY = a.chin.y * height;
  const leftZygX = mapX(a.leftZygoma.x, width, mirrored);
  const leftZygY = a.leftZygoma.y * height;
  const rightZygX = mapX(a.rightZygoma.x, width, mirrored);
  const rightZygY = a.rightZygoma.y * height;
  const leftGonX = mapX(a.leftGonion.x, width, mirrored);
  const leftGonY = a.leftGonion.y * height;
  const rightGonX = mapX(a.rightGonion.x, width, mirrored);
  const rightGonY = a.rightGonion.y * height;

  // 4. Centerline Crosshair & Inter-Pupillary Horizon
  if (layers.crosshair) {
    ctx.save();
    ctx.strokeStyle = colors.soft;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);

    // Sagittal midline through nasion -> chin
    ctx.beginPath();
    ctx.moveTo(nasionX, Math.max(ry - 8, 8));
    ctx.lineTo(chinX, Math.min(ry + rh + 6, height - 8));
    ctx.stroke();

    // Inter-pupillary axis
    ctx.beginPath();
    ctx.moveTo(rx - 4, (leftEyeY + rightEyeY) * 0.5);
    ctx.lineTo(rx + rw + 4, (leftEyeY + rightEyeY) * 0.5);
    ctx.stroke();
    ctx.setLineDash([]);

    // Nasion diamond target
    ctx.strokeStyle = activeColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(nasionX, nasionY - 6);
    ctx.lineTo(nasionX + 6, nasionY);
    ctx.lineTo(nasionX, nasionY + 6);
    ctx.lineTo(nasionX - 6, nasionY);
    ctx.closePath();
    ctx.stroke();

    // Tiny iris reticles
    for (const [ex, ey] of [
      [leftEyeX, leftEyeY],
      [rightEyeX, rightEyeY],
    ]) {
      ctx.beginPath();
      ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5. Anatomical Anchor Vectors & Callout Labels
  if (layers.vectors) {
    ctx.save();
    ctx.font = tinyFont;
    ctx.strokeStyle = colors.soft;
    ctx.lineWidth = 1;

    // Structural triangulation lines
    ctx.beginPath();
    ctx.moveTo(leftZygX, leftZygY);
    ctx.lineTo(nasionX, nasionY);
    ctx.lineTo(rightZygX, rightZygY);
    ctx.lineTo(rightGonX, rightGonY);
    ctx.lineTo(chinX, chinY);
    ctx.lineTo(leftGonX, leftGonY);
    ctx.closePath();
    ctx.stroke();

    const drawNode = (
      x: number,
      y: number,
      label: string,
      dx: number,
      dy: number,
      align: CanvasTextAlign,
    ) => {
      ctx.fillStyle = activeColor;
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = colors.soft;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();

      drawLabel(ctx, label, x + dx + (align === 'left' ? 4 : -4), y + dy + 3, colors.text, align);
    };

    const farLeft = Math.min(leftZygX, rightZygX);
    const farRight = Math.max(leftZygX, rightZygX);
    const zL = leftZygX <= rightZygX ? [leftZygX, leftZygY] : [rightZygX, rightZygY];
    const zR = leftZygX <= rightZygX ? [rightZygX, rightZygY] : [leftZygX, leftZygY];
    const gL = leftGonX <= rightGonX ? [leftGonX, leftGonY] : [rightGonX, rightGonY];
    const gR = leftGonX <= rightGonX ? [rightGonX, rightGonY] : [leftGonX, leftGonY];

    if (farLeft > 56) {
      drawNode(zL[0], zL[1], 'ZYG-L', -22, -10, 'right');
      drawNode(gL[0], gL[1], 'GON-L', -20, 6, 'right');
    }
    if (width - farRight > 56) {
      drawNode(zR[0], zR[1], 'ZYG-R', 22, -10, 'left');
      drawNode(gR[0], gR[1], 'GON-R', 20, 6, 'left');
    }
    drawNode(noseTipX, noseTipY, 'PRN', 22, -2, 'left');
    drawNode(chinX, chinY, 'MENTON', 24, -3, 'left');

    ctx.restore();
  }

  // 6. Optical Fiducial Calibration Plate Overlay (when present in Demo / Reference frame)
  if (layers.plateOverlay && a.plateBounds) {
    const pb = a.plateBounds;
    const px = (mirrored ? 1 - (pb.x + pb.w) : pb.x) * width;
    const py = pb.y * height;
    const pw = pb.w * width;
    const ph = pb.h * height;
    const pcx = px + pw * 0.5;
    const pcy = py + ph * 0.5;

    ctx.save();
    ctx.strokeStyle = colors.plate;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(px, py, pw, ph);
    ctx.setLineDash([]);
    drawCornerBrackets(ctx, px - 3, py - 3, pw + 6, ph + 6, 12, colors.plate, 1.8);

    // Center plate crosshair
    ctx.beginPath();
    ctx.moveTo(pcx - 10, pcy);
    ctx.lineTo(pcx + 10, pcy);
    ctx.moveTo(pcx, pcy - 10);
    ctx.lineTo(pcx, pcy + 10);
    ctx.stroke();

    // Place plate label cleanly to the right when space allows so fingers don't obscure it
    ctx.font = tinyFont;
    const plateText = `OPTICAL PLATE · ${calibration.plateMmWidth}MM REF`;
    const pillW = ctx.measureText(plateText).width + 12;
    const labelY = Math.min(height - 34, py + ph + 16);
    ctx.fillStyle = 'rgba(8, 11, 14, 0.80)';
    ctx.fillRect(pcx - pillW * 0.5, labelY - 10, pillW, 14);
    ctx.strokeStyle = 'rgba(61, 214, 140, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pcx - pillW * 0.5, labelY - 10, pillW, 14);
    ctx.fillStyle = colors.plate;
    ctx.textAlign = 'center';
    ctx.fillText(plateText, pcx, labelY);
    ctx.restore();
  }

  // 7. Embedded Minimal Corner Readouts (preserved in recorded WebM/PNG captures)
  if (layers.telemetry) {
    ctx.save();
    ctx.font = tinyFont;
    const compact = width < 480;
    const leftTop = compact
      ? `${fps.toFixed(0)} FPS · ${frame.latencyMs.toFixed(1)} MS`
      : `${frame.isSynthetic ? 'SIM/DEMO' : 'LIVE CV'} | ${fps.toFixed(0)} FPS | ${frame.latencyMs.toFixed(1)} MS`;
    const rightTop = compact
      ? frame.isSynthetic
        ? 'DEMO · NON-DIAG'
        : 'RGB · NON-DIAG'
      : frame.isSynthetic
        ? 'UNVERIFIED / NON-DIAGNOSTIC'
        : 'RGB LANDMARKS · NON-DIAGNOSTIC';

    drawLabel(ctx, leftTop, pad + 10, pad + 16, colors.text, 'left');
    drawLabel(
      ctx,
      rightTop,
      width - pad - 10,
      pad + 16,
      frame.isSynthetic ? colors.warn : colors.text,
      'right',
    );

    drawLabel(
      ctx,
      `P ${frame.pose.pitch.toFixed(1)}°  Y ${frame.pose.yaw.toFixed(1)}°  R ${frame.pose.roll.toFixed(1)}°`,
      pad + 10,
      height - pad - 8,
      colors.text,
      'left',
    );
    drawLabel(
      ctx,
      `DIST≈${frame.estimatedDistanceCm.toFixed(0)}CM  IPD=${calibration.referenceIpdMm}MM`,
      width - pad - 10,
      height - pad - 8,
      colors.text,
      'right',
    );
    ctx.restore();
  }
}
