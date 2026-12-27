import { Activity, Crosshair, ShieldAlert } from 'lucide-react';
import { formatDeg, formatMs, formatPct } from '../hud/telemetryFormat';
import { useHudStore } from '../store/useHudStore';

function MetricRow({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: string;
  tone?: 'default' | 'cyan' | 'amber' | 'green';
}) {
  const toneClass =
    tone === 'cyan'
      ? 'text-[#5ee7f0]'
      : tone === 'amber'
        ? 'text-[#f5b942]'
        : tone === 'green'
          ? 'text-[#3dd68c]'
          : 'text-[#e6edf2]';
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-[var(--lab-border)]/70 py-1 last:border-b-0">
      <span className="font-mono-lab text-[9.5px] uppercase tracking-[0.06em] text-[#6d8091]">
        {label}
      </span>
      <span className={`font-mono-lab text-[10.5px] font-medium ${toneClass}`}>
        {value}
      </span>
    </div>
  );
}

export function TelemetryRail() {
  const latestFrame = useHudStore((s) => s.latestFrame);
  const fps = useHudStore((s) => s.fps);
  const mode = useHudStore((s) => s.mode);
  const calibration = useHudStore((s) => s.calibration);
  const cameraResolution = useHudStore((s) => s.cameraResolution);
  const logCount = useHudStore((s) => s.logs.length);

  const pose = latestFrame?.pose ?? { pitch: 0, yaw: 0, roll: 0, tx: 0, ty: 0, tz: 0 };
  const status = latestFrame?.status ?? 'initializing';
  const isSynthetic = latestFrame?.isSynthetic ?? mode !== 'live';

  // Position of attitude indicator reticle dot
  const dotX = Math.max(-34, Math.min(34, (pose.yaw / 35) * 34));
  const dotY = Math.max(-24, Math.min(24, (pose.pitch / 30) * 24));

  const statusTone =
    status === 'tracking'
      ? 'green'
      : status === 'demo_synthetic' || status === 'grace_hold'
        ? 'amber'
        : 'default';

  return (
    <aside className="lab-scroll hidden xl:flex w-60 shrink-0 flex-col gap-2 overflow-y-auto border-r border-[var(--lab-border)] bg-[#0b0f13] p-2.5">
      {/* Status block */}
      <section className="rounded border border-[var(--lab-border)] bg-[#0e1318] p-2">
        <div className="mb-1 flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-mono-lab text-[9px] uppercase tracking-[0.12em] text-[#8ea0b0]">
            <Activity className="h-3 w-3 text-[#5ee7f0]" />
            Stream Status
          </span>
          <span
            className={`font-mono-lab text-[9px] uppercase ${
              isSynthetic ? 'text-[#f5b942]' : 'text-[#3dd68c]'
            }`}
          >
            {isSynthetic ? 'SYNTH' : 'LIVE'}
          </span>
        </div>

        <MetricRow
          label="State"
          value={status.replace('_', ' ').toUpperCase()}
          tone={statusTone}
        />
        <MetricRow
          label="Confidence"
          value={latestFrame ? formatPct(latestFrame.confidence) : '—'}
          tone={
            (latestFrame?.confidence ?? 0) > 0.7
              ? isSynthetic
                ? 'amber'
                : 'green'
              : 'amber'
          }
        />
        <MetricRow label="FPS / Res" value={`${fps.toFixed(0)} · ${cameraResolution}`} />
        <MetricRow
          label="Latency"
          value={latestFrame ? formatMs(latestFrame.latencyMs) : '—'}
        />
        <MetricRow
          label="Jitter RMS"
          value={latestFrame ? `${latestFrame.jitterPx.toFixed(2)} px` : '—'}
          tone="cyan"
        />
      </section>

      {/* Head Pose & mini attitude reticle */}
      <section className="rounded border border-[var(--lab-border)] bg-[#0e1318] p-2">
        <div className="mb-1.5 flex items-center gap-1.5 font-mono-lab text-[9px] uppercase tracking-[0.12em] text-[#8ea0b0]">
          <Crosshair className="h-3 w-3 text-[#5ee7f0]" />
          Head Pose Matrix
        </div>

        <div className="mb-1.5 flex justify-center">
          <svg
            viewBox="-48 -36 96 72"
            className="h-16 w-full rounded-[3px] border border-[var(--lab-border)] bg-[#080b0e]"
            aria-label="Head pose attitude indicator"
          >
            <line x1="-44" y1="0" x2="44" y2="0" stroke="rgba(186,212,224,0.16)" strokeWidth="0.8" />
            <line x1="0" y1="-32" x2="0" y2="32" stroke="rgba(186,212,224,0.16)" strokeWidth="0.8" />
            <circle cx="0" cy="0" r="18" fill="none" stroke="rgba(94,231,240,0.22)" strokeDasharray="2 2" strokeWidth="0.8" />
            <g transform={`translate(${dotX}, ${dotY}) rotate(${-pose.roll})`}>
              <line x1="-9" y1="0" x2="9" y2="0" stroke="#5ee7f0" strokeWidth="1.2" />
              <line x1="0" y1="-5" x2="0" y2="5" stroke="#5ee7f0" strokeWidth="1.2" />
              <circle cx="0" cy="0" r="2.2" fill={isSynthetic ? '#f5b942' : '#5ee7f0'} />
            </g>
            <text x="-43" y="-27" fill="rgba(142,160,176,0.75)" fontSize="6" fontFamily="IBM Plex Mono, monospace">
              YAW/PITCH
            </text>
          </svg>
        </div>

        <MetricRow label="Pitch (X)" value={formatDeg(pose.pitch)} tone="cyan" />
        <MetricRow label="Yaw (Y)" value={formatDeg(pose.yaw)} tone="cyan" />
        <MetricRow label="Roll (Z)" value={formatDeg(pose.roll)} tone="cyan" />
        <MetricRow
          label="Offset (tx/ty)"
          value={`${pose.tx.toFixed(3)}, ${pose.ty.toFixed(3)}`}
        />
      </section>

      {/* ROI & Calibration proxy */}
      <section className="rounded border border-[var(--lab-border)] bg-[#0e1318] p-2">
        <div className="mb-1 font-mono-lab text-[9px] uppercase tracking-[0.12em] text-[#8ea0b0]">
          ROI &amp; Scale Proxy
        </div>
        <MetricRow
          label="ROI Origin"
          value={
            latestFrame
              ? `${(latestFrame.roi.x * 100).toFixed(1)}%, ${(latestFrame.roi.y * 100).toFixed(1)}%`
              : '—'
          }
        />
        <MetricRow
          label="ROI Span"
          value={
            latestFrame
              ? `${(latestFrame.roi.w * 100).toFixed(1)}% × ${(latestFrame.roi.h * 100).toFixed(1)}%`
              : '—'
          }
        />
        <MetricRow
          label="IPD Norm"
          value={latestFrame ? latestFrame.ipdNorm.toFixed(4) : '—'}
        />
        <MetricRow
          label="Dist Proxy*"
          value={latestFrame ? `≈ ${latestFrame.estimatedDistanceCm.toFixed(0)} cm` : '—'}
        />
        <MetricRow
          label="Calibration"
          value={calibration.isCalibrated ? 'LOCKED' : 'DEFAULT'}
          tone={calibration.isCalibrated ? 'green' : 'amber'}
        />
        <MetricRow label="Log Buffer" value={`${logCount} rows`} />
      </section>

      {/* Explicit non-diagnostic disclaimer */}
      <div className="mt-auto rounded border border-[#f5b942]/30 bg-[#f5b942]/[0.06] p-2 text-[9.5px] leading-snug text-[#c9bca2]">
        <div className="mb-0.5 flex items-center gap-1.5 font-mono-lab text-[8.5px] uppercase tracking-[0.1em] text-[#f5b942]">
          <ShieldAlert className="h-3 w-3 shrink-0" />
          Engineering Scope
        </div>
        <p>
          RGB camera tracking + procedural 3D skull only. No X-ray radiation,
          bone-density measurement, or clinical diagnosis.
        </p>
      </div>
    </aside>
  );
}
