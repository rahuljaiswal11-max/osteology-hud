import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Play,
} from 'lucide-react';
import type { ReplayDatasetFrame } from '../cv/types';
import { exportLogsAsCsv, exportLogsAsJson } from '../hud/telemetryFormat';
import { useHudStore } from '../store/useHudStore';

interface ReplayTimelineProps {
  dataset: ReplayDatasetFrame[];
}

export function ReplayTimeline({ dataset }: ReplayTimelineProps) {
  const replayPlaying = useHudStore((s) => s.replayPlaying);
  const setReplayPlaying = useHudStore((s) => s.setReplayPlaying);
  const replayFrameIndex = useHudStore((s) => s.replayFrameIndex);
  const setReplayFrameIndex = useHudStore((s) => s.setReplayFrameIndex);
  const replaySpeed = useHudStore((s) => s.replaySpeed);
  const setReplaySpeed = useHudStore((s) => s.setReplaySpeed);
  const logs = useHudStore((s) => s.logs);

  const current = dataset[replayFrameIndex] ?? dataset[0];
  const total = dataset.length;

  // Build confidence sparkline SVG path
  const sparkW = 480;
  const sparkH = 26;
  const points = dataset
    .map((f, i) => {
      const x = (i / Math.max(1, total - 1)) * sparkW;
      const y = sparkH - f.confidence * (sparkH - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const playheadX = (replayFrameIndex / Math.max(1, total - 1)) * sparkW;

  const handleExportDatasetCsv = () => {
    if (logs.length > 0) {
      exportLogsAsCsv(logs, 'osteology_replay_telemetry.csv');
      return;
    }
    const syntheticLogs = dataset.map((f) => ({
      t_ms: f.timestampMs,
      frame: f.frameIndex,
      mode: 'replay' as const,
      status: f.confidence < 0.35 ? ('grace_hold' as const) : ('demo_synthetic' as const),
      source: 'reference_fallback' as const,
      synthetic: true,
      fps: 30,
      latency_ms: 6.8,
      confidence: f.confidence,
      pitch_deg: f.pose.pitch,
      yaw_deg: f.pose.yaw,
      roll_deg: f.pose.roll,
      ipd_norm: 0.16,
      dist_cm_proxy: 55,
      jitter_px: 0.19,
      jaw_open: f.jawOpenRatio,
      roi_x: 0.29,
      roi_y: 0.21,
      roi_w: 0.41,
      roi_h: 0.41,
    }));
    exportLogsAsCsv(syntheticLogs, 'osteology_replay_dataset.csv');
  };

  return (
    <div className="flex shrink-0 flex-col gap-1.5 border-t border-[var(--lab-border)] bg-[#0b0f13] px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            id="replay-step-back"
            type="button"
            onClick={() => {
              setReplayPlaying(false);
              setReplayFrameIndex(replayFrameIndex - 1);
            }}
            className="flex h-7 w-7 items-center justify-center rounded border border-[var(--lab-border)] bg-[#11171d] text-[#c7d5e0] hover:text-[#5ee7f0] cursor-pointer"
            title="Previous frame"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            id="replay-play-toggle"
            type="button"
            onClick={() => setReplayPlaying(!replayPlaying)}
            className="flex h-7 w-8 items-center justify-center rounded border border-[#5ee7f0]/40 bg-[#5ee7f0]/12 text-[#5ee7f0] hover:bg-[#5ee7f0]/20 cursor-pointer"
            title={replayPlaying ? 'Pause replay' : 'Play replay'}
          >
            {replayPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            id="replay-step-fwd"
            type="button"
            onClick={() => {
              setReplayPlaying(false);
              setReplayFrameIndex(replayFrameIndex + 1);
            }}
            className="flex h-7 w-7 items-center justify-center rounded border border-[var(--lab-border)] bg-[#11171d] text-[#c7d5e0] hover:text-[#5ee7f0] cursor-pointer"
            title="Next frame"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <span className="font-mono-lab ml-2 text-[11px] text-[#e6edf2]">
            F {String(replayFrameIndex).padStart(3, '0')} / {total - 1}
          </span>
          <span className="font-mono-lab hidden sm:inline text-[10px] text-[#6d8091]">
            ({((current?.timestampMs ?? 0) / 1000).toFixed(2)}s)
          </span>
          <span
            className={`font-mono-lab ml-1 rounded-[2px] border px-1.5 py-0.5 text-[9px] uppercase ${
              current?.occlusionReason
                ? 'border-[#f5b942]/45 bg-[#f5b942]/10 text-[#f5b942]'
                : 'border-[var(--lab-border)] bg-[#121920] text-[#8ea0b0]'
            }`}
          >
            {current?.label ?? 'IDLE'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded border border-[var(--lab-border)] bg-[#080b0e] p-0.5 font-mono-lab text-[10px]">
            {[0.5, 1, 2].map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => setReplaySpeed(spd)}
                className={`rounded-[2px] px-1.5 py-0.5 cursor-pointer ${
                  replaySpeed === spd
                    ? 'bg-[#1a2630] text-[#5ee7f0]'
                    : 'text-[#6d8091] hover:text-[#e6edf2]'
                }`}
              >
                {spd}×
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportDatasetCsv}
            className="flex items-center gap-1 rounded border border-[var(--lab-border)] bg-[#11171d] px-2 py-1 font-mono-lab text-[10px] text-[#c7d5e0] hover:border-[#5ee7f0]/40 hover:text-[#5ee7f0] cursor-pointer"
          >
            <Download className="h-3 w-3" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => exportLogsAsJson(logs, 'osteology_replay_telemetry.json')}
            className="flex items-center gap-1 rounded border border-[var(--lab-border)] bg-[#11171d] px-2 py-1 font-mono-lab text-[10px] text-[#c7d5e0] hover:border-[#5ee7f0]/40 hover:text-[#5ee7f0] cursor-pointer"
          >
            <Download className="h-3 w-3" />
            JSON
          </button>
        </div>
      </div>

      {/* Scrub track + confidence sparkline */}
      <div className="relative h-7 w-full">
        <svg
          viewBox={`0 0 ${sparkW} ${sparkH}`}
          preserveAspectRatio="none"
          className="h-full w-full rounded-[3px] border border-[var(--lab-border)] bg-[#080b0e]"
        >
          {/* Highlight simulated occlusion window */}
          <rect
            x={(120 / total) * sparkW}
            y={0}
            width={(22 / total) * sparkW}
            height={sparkH}
            fill="rgba(245, 185, 66, 0.14)"
          />
          <polyline
            fill="none"
            stroke="#5ee7f0"
            strokeOpacity="0.82"
            strokeWidth="1.2"
            points={points}
          />
          <line
            x1={playheadX}
            y1={0}
            x2={playheadX}
            y2={sparkH}
            stroke="#f5b942"
            strokeWidth="1.4"
          />
        </svg>
        <input
          id="replay-scrubber"
          type="range"
          min={0}
          max={total - 1}
          value={replayFrameIndex}
          onChange={(e) => {
            setReplayPlaying(false);
            setReplayFrameIndex(Number(e.target.value));
          }}
          aria-label="Replay frame scrubber"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
    </div>
  );
}
