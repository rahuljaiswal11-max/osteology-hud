import {
  CircleDot,
  Download,
  Film,
  FlaskConical,
  Scan,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import { useHudStore } from '../store/useHudStore';

interface HeaderBarProps {
  onSnapshot: () => void;
  onToggleRecord: () => void;
}

export function HeaderBar({ onSnapshot, onToggleRecord }: HeaderBarProps) {
  const mode = useHudStore((s) => s.mode);
  const setMode = useHudStore((s) => s.setMode);
  const drawerOpen = useHudStore((s) => s.drawerOpen);
  const setDrawerOpen = useHudStore((s) => s.setDrawerOpen);
  const isRecording = useHudStore((s) => s.isRecording);
  const recordDurationSec = useHudStore((s) => s.recordDurationSec);
  const cameraResolution = useHudStore((s) => s.cameraResolution);
  const handTrackingEnabled = useHudStore((s) => s.handTrackingEnabled);
  const gestureState = useHudStore((s) => s.gestureState);
  const latestFrame = useHudStore((s) => s.latestFrame);
  const fps = useHudStore((s) => s.fps);
  const windows = useHudStore((s) => s.windows);
  const selectionLocked = useHudStore((s) => s.selectionLocked);

  const isSynthetic = latestFrame?.isSynthetic ?? mode !== 'live';
  const primaryWin = windows[0];
  const confPct = latestFrame ? Math.round(latestFrame.confidence * 100) : 0;

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const chip =
    'flex items-center gap-1 rounded-[3px] border border-white/10 bg-black/55 px-1.5 py-0.5 font-mono-lab text-[8.5px] uppercase whitespace-nowrap';

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-2.5 py-2">
      {/* Left: Brand + Honesty Disclaimer + Live Status Telemetry Strip */}
      <div className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-1.5">
        <div className="flex items-center gap-1.5 rounded-md border border-[#5ee7f0]/30 bg-[#070c11]/85 px-2 py-1 backdrop-blur-md">
          <Scan className="h-3.5 w-3.5 text-[#5ee7f0]" />
          <span className="text-[11px] font-semibold tracking-wide text-white">
            Virtual X-Ray
          </span>
        </div>

        {/* Camera Status */}
        <div className={`${chip} backdrop-blur-md`} id="status-camera">
          <span className="text-[#7890a2]">CAM</span>
          <span className={mode === 'live' ? 'text-[#3dd68c]' : 'text-[#f5b942]'}>
            {mode === 'live' ? `LIVE ${cameraResolution}` : mode.toUpperCase()}
          </span>
        </div>

        {/* Hand Tracking & Gesture Status */}
        <div className={`${chip} hidden sm:flex backdrop-blur-md`} id="status-hands">
          <span className="text-[#7890a2]">HANDS</span>
          <span className={gestureState.handDetected ? 'text-[#5ee7f0]' : 'text-[#9aaab8]'}>
            {!handTrackingEnabled
              ? 'OFF'
              : gestureState.handDetected
                ? gestureState.active.toUpperCase().replace('_', ' ')
                : 'READY'}
          </span>
        </div>

        {/* Body Detection Status */}
        <div className={`${chip} hidden md:flex backdrop-blur-md`} id="status-body">
          <span className="text-[#7890a2]">BODY</span>
          <span className="text-[#e2f5ff]">
            {latestFrame?.detectedParts?.length ? latestFrame.detectedParts.join('+') : 'SCAN'}
          </span>
        </div>

        {/* Selected Area */}
        <div className={`${chip} hidden lg:flex backdrop-blur-md`} id="status-area">
          <span className="text-[#7890a2]">AREA</span>
          <span className={selectionLocked ? 'text-[#f5b942]' : 'text-[#c9dce8]'}>
            {primaryWin
              ? `${Math.round(primaryWin.w * 100)}×${Math.round(primaryWin.h * 100)}%${selectionLocked ? ' 🔒' : ''}`
              : 'NONE'}
          </span>
        </div>

        {/* FPS & Confidence */}
        <div className={`${chip} backdrop-blur-md`} id="status-fps">
          <span className="text-[#5ee7f0]">{Math.round(fps)} FPS</span>
          <span className="text-white/25">|</span>
          <span className="text-[#7890a2]">CONF</span>
          <span className="text-white">{confPct}%</span>
        </div>

        {/* Explicit Non-Diagnostic Honesty Badge */}
        <div
          id="telemetry-honesty-badge"
          className={`hidden xl:flex items-center rounded-[3px] border px-1.5 py-0.5 font-mono-lab text-[8px] uppercase tracking-[0.08em] backdrop-blur-md ${
            isSynthetic
              ? 'border-[#f5b942]/55 bg-[#181207]/90 text-[#f5b942]'
              : 'border-[#5ee7f0]/40 bg-[#071620]/90 text-[#8ef2fa]'
          }`}
        >
          {isSynthetic ? 'AI Sim / Demo · Not Medical X-Ray' : 'AI Simulation · Not Medical X-Ray'}
        </div>
      </div>

      {/* Right: Compact Mode/Capture/Settings */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-1 rounded-md border border-white/12 bg-[#070c11]/85 p-1 backdrop-blur-md">
        <button
          id="mode-btn-replay"
          type="button"
          onClick={() => setMode(mode === 'replay' ? 'demo' : 'replay')}
          title="Dataset / Video Replay Mode"
          className={`flex items-center gap-1 rounded px-1.5 py-1 font-mono-lab text-[9.5px] cursor-pointer ${
            mode === 'replay' ? 'bg-[#5ee7f0]/20 text-[#8ef2fa]' : 'text-[#9aaab8] hover:text-white'
          }`}
        >
          <Film className="h-3 w-3" />
          <span className="hidden sm:inline">Replay</span>
        </button>

        <button
          id="mode-btn-demo"
          type="button"
          onClick={() => setMode('demo')}
          title="Sensor-Plate Demo Mode"
          className={`flex items-center gap-1 rounded px-1.5 py-1 font-mono-lab text-[9.5px] cursor-pointer ${
            mode === 'demo' ? 'bg-white/18 text-white' : 'text-[#9aaab8] hover:text-white'
          }`}
        >
          <FlaskConical className="h-3 w-3" />
          <span className="hidden sm:inline">Demo</span>
        </button>

        <button
          id="btn-snapshot"
          type="button"
          onClick={onSnapshot}
          title="Export PNG Snapshot"
          className="flex items-center rounded px-1.5 py-1 text-[#c2d2de] hover:text-white cursor-pointer"
        >
          <Download className="h-3 w-3" />
        </button>

        <button
          id="btn-record-hud"
          type="button"
          onClick={onToggleRecord}
          title="Record HUD Video (WebM)"
          className={`flex items-center gap-1 rounded px-1.5 py-1 font-mono-lab text-[9px] cursor-pointer ${
            isRecording ? 'bg-[#f06565]/20 text-[#f06565]' : 'text-[#c2d2de] hover:text-white'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="h-2.5 w-2.5 fill-current" />
              <span>{formatDuration(recordDurationSec)}</span>
            </>
          ) : (
            <CircleDot className="h-3 w-3" />
          )}
        </button>

        <button
          id="btn-toggle-drawer"
          type="button"
          onClick={() => setDrawerOpen(!drawerOpen)}
          title="Advanced Optics, Calibration & Export"
          className={`flex items-center gap-1 rounded px-1.5 py-1 font-mono-lab text-[9.5px] cursor-pointer ${
            drawerOpen ? 'bg-[#5ee7f0]/20 text-[#8ef2fa]' : 'text-[#9aaab8] hover:text-white'
          }`}
        >
          <SlidersHorizontal className="h-3 w-3" />
        </button>
      </div>
    </header>
  );
}
