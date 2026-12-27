import type { TrackingFrame } from '../cv/types';

/**
 * Generates soft CSS radial/elliptical feather masking so the volumetric overlay
 * respects outer hair/beard/headphone silhouettes naturally without altering
 * or beautifying the underlying raw RGB camera feed.
 */
export function buildOverlayMaskStyle(
  frame: TrackingFrame,
  featherAmount: number,
  mirrored: boolean,
): React.CSSProperties {
  if (!frame.anchors || featherAmount <= 0.01) {
    return {};
  }

  const cxRaw = (frame.anchors.nasion.x + frame.anchors.noseTip.x) * 0.5;
  const cy = (frame.anchors.nasion.y + frame.anchors.chin.y) * 0.48;
  const cx = mirrored ? 1 - cxRaw : cxRaw;

  const rx = Math.max(0.16, frame.fullFaceBounds.w * (0.95 - featherAmount * 0.25));
  const ry = Math.max(0.22, frame.fullFaceBounds.h * (0.92 - featherAmount * 0.18));

  const innerPct = Math.round(Math.max(42, 74 - featherAmount * 28));
  const mask = `radial-gradient(ellipse ${(rx * 100).toFixed(1)}% ${(ry * 100).toFixed(1)}% at ${(cx * 100).toFixed(1)}% ${(cy * 100).toFixed(1)}%, rgba(0,0,0,1) ${innerPct}%, rgba(0,0,0,0.45) 86%, rgba(0,0,0,0) 100%)`;

  return {
    WebkitMaskImage: mask,
    maskImage: mask,
  };
}
