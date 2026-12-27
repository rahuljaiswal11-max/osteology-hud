import {
  Camera,
  CameraOff,
  Columns2,
  Eye,
  EyeOff,
  Hand,
  Lock,
  Maximize2,
  Minimize2,
  MousePointerClick,
  RefreshCcw,
  RotateCcw,
  Rows3,
  Scan,
  ScanFace,
  Unlock,
  UserRound,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { BodyPartFilter, WindowPreset } from '../cv/types';
import { useHudStore } from '../store/useHudStore';

const BODY_LABELS: Record<BodyPartFilter, string> = {
  all: 'All Parts',
  skull: 'Skull',
  hands: 'Hands',
  torso: 'Torso/Arms',
};

const PRESETS: { id: WindowPreset; label: string; icon: typeof Scan }[] = [
  { id: 'lower_face', label: 'Lower', icon: Scan },
  { id: 'full_face', label: 'Skull', icon: ScanFace },
  { id: 'split', label: 'Split', icon: Columns2 },
  { id: 'strips', label: '3-Strip', icon: Rows3 },
];

export function BottomDashboard() {
  const [isFullscreen, setIsFullscreen] = useState(false);

  const mode = useHudStore((s) => s.mode);
  const setMode = useHudStore((s) => s.setMode);
  const xrayEnabled = useHudStore((s) => s.xrayEnabled);
  const setXrayEnabled = useHudStore((s) => s.setXrayEnabled);
  const handTrackingEnabled = useHudStore((s) => s.handTrackingEnabled);
  const setHandTrackingEnabled = useHudStore((s) => s.setHandTrackingEnabled);
  const drawMode = useHudStore((s) => s.drawMode);
  const setDrawMode = useHudStore((s) => s.setDrawMode);
  const selectionLocked = useHudStore((s) => s.selectionLocked);
  const setSelectionLocked = useHudStore((s) => s.setSelectionLocked);
  const resetSelection = useHudStore((s) => s.resetSelection);
  const viewZoom = useHudStore((s) => s.viewZoom);
  const adjustZoom = useHudStore((s) => s.adjustZoom);
  const bodyFilter = useHudStore((s) => s.bodyFilter);
  const cycleBodyFilter = useHudStore((s) => s.cycleBodyFilter);
  const resetView = useHudStore((s) => s.resetView);
  const activePreset = useHudStore((s) => s.activePreset);
  const windowsCount = useHudStore((s) => s.windows.length);
  const applyWindowPreset = useHudStore((s) => s.applyWindowPreset);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if browser blocks fullscreen outside gesture
    }
  };

  const isLive = mode === 'live';

  const btnBase =
    'flex shrink-0 items-center gap-1 rounded-md border px-2 py-1.5 font-mono-lab text-[10px] transition-colors cursor-pointer';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-30 flex justify-center px-2">
      <div className="pointer-events-auto flex max-w-full flex-col items-center gap-1.5">
        {/* Main compact medical-tech control dock */}
        <div className="lab-scroll flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-[#5ee7f0]/25 bg-[#070c11]/88 p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.75)] backdrop-blur-md">
          {/* Start / Stop Camera */}
          <button
            id="ctrl-camera-toggle"
            type="button"
            onClick={() => setMode(isLive ? 'demo' : 'live')}
            className={`${btnBase} ${
              isLive
                ? 'border-[#3dd68c]/55 bg-[#3dd68c]/15 text-[#7ef2b8]'
                : 'border-[#5ee7f0]/40 bg-[#5ee7f0]/12 text-[#8ef2fa] hover:bg-[#5ee7f0]/20'
            }`}
          >
            {isLive ? <CameraOff className="h-3 w-3" /> : <Camera className="h-3 w-3" />}
            <span>{isLive ? 'Stop Cam' : 'Start Cam'}</span>
          </button>

          {/* Start / Stop X-Ray */}
          <button
            id="ctrl-xray-toggle"
            type="button"
            onClick={() => setXrayEnabled(!xrayEnabled)}
            className={`${btnBase} ${
              xrayEnabled
                ? 'border-[#5ee7f0]/55 bg-[#5ee7f0]/20 text-white'
                : 'border-white/12 bg-black/40 text-[#8a9aa8] hover:text-white'
            }`}
          >
            {xrayEnabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            <span>{xrayEnabled ? 'X-Ray ON' : 'X-Ray OFF'}</span>
          </button>

          {/* Hand Tracking ON / OFF */}
          <button
            id="ctrl-hand-toggle"
            type="button"
            onClick={() => setHandTrackingEnabled(!handTrackingEnabled)}
            className={`${btnBase} ${
              handTrackingEnabled
                ? 'border-[#5ee7f0]/45 bg-[#122633] text-[#8ef2fa]'
                : 'border-white/12 bg-black/40 text-[#8a9aa8] hover:text-white'
            }`}
          >
            <Hand className="h-3 w-3" />
            <span className="hidden sm:inline">Hands {handTrackingEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <div className="mx-0.5 h-5 w-px shrink-0 bg-white/12" />

          {/* Area Selection Draw Mode */}
          <button
            id="ctrl-area-select"
            type="button"
            onClick={() => setDrawMode(!drawMode)}
            className={`${btnBase} ${
              drawMode
                ? 'border-[#5ee7f0] bg-[#5ee7f0] text-[#050b10] font-semibold'
                : 'border-white/15 bg-black/40 text-[#d0dde6] hover:border-[#5ee7f0]/50'
            }`}
          >
            <MousePointerClick className="h-3 w-3" />
            <span>{drawMode ? 'Drawing…' : 'Area Select'}</span>
          </button>

          {/* Lock / Unlock Selection */}
          <button
            id="ctrl-lock-toggle"
            type="button"
            onClick={() => setSelectionLocked(!selectionLocked)}
            className={`${btnBase} ${
              selectionLocked
                ? 'border-[#f5b942]/60 bg-[#f5b942]/15 text-[#f5b942]'
                : 'border-white/12 bg-black/40 text-[#b4c4d0] hover:text-white'
            }`}
          >
            {selectionLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            <span className="hidden md:inline">{selectionLocked ? 'Unlock' : 'Lock'}</span>
          </button>

          {/* Reset Selection */}
          <button
            id="ctrl-reset-selection"
            type="button"
            onClick={resetSelection}
            title="Reset Selection"
            className={`${btnBase} border-white/12 bg-black/40 text-[#b4c4d0] hover:text-white`}
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden lg:inline">Reset Area</span>
          </button>

          <div className="mx-0.5 h-5 w-px shrink-0 bg-white/12" />

          {/* Switch Body Part */}
          <button
            id="ctrl-body-part"
            type="button"
            onClick={cycleBodyFilter}
            title="Switch detected body part overlay"
            className={`${btnBase} border-white/15 bg-black/40 text-[#b8f0ff] hover:border-[#5ee7f0]/50`}
          >
            <UserRound className="h-3 w-3" />
            <span>{BODY_LABELS[bodyFilter]}</span>
          </button>

          {/* Zoom In / Zoom Out */}
          <button
            id="ctrl-zoom-out"
            type="button"
            onClick={() => adjustZoom(-0.15)}
            title="Zoom Out"
            className={`${btnBase} border-white/12 bg-black/40 px-1.5 text-[#c8d8e4] hover:text-white`}
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono-lab hidden sm:inline px-0.5 text-[9.5px] text-[#8ef2fa]">
            {viewZoom.toFixed(1)}×
          </span>
          <button
            id="ctrl-zoom-in"
            type="button"
            onClick={() => adjustZoom(0.15)}
            title="Zoom In"
            className={`${btnBase} border-white/12 bg-black/40 px-1.5 text-[#c8d8e4] hover:text-white`}
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>

          <div className="mx-0.5 h-5 w-px shrink-0 bg-white/12" />

          {/* Quick X-ray window layout presets */}
          {PRESETS.map(({ id, label, icon: Icon }) => {
            const active = windowsCount > 0 && activePreset === id;
            return (
              <button
                key={id}
                id={`preset-btn-${id}`}
                type="button"
                onClick={() => applyWindowPreset(id)}
                className={`hidden xl:flex shrink-0 items-center gap-1 rounded-md border px-2 py-1.5 font-mono-lab text-[9.5px] cursor-pointer ${
                  active
                    ? 'border-white/60 bg-white/18 text-white'
                    : 'border-white/10 bg-black/35 text-[#8a9aa8] hover:text-white'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{label}</span>
              </button>
            );
          })}

          {/* Reset View */}
          <button
            id="ctrl-reset-view"
            type="button"
            onClick={resetView}
            title="Reset View"
            className={`${btnBase} border-white/12 bg-black/40 text-[#b4c4d0] hover:text-white`}
          >
            <RefreshCcw className="h-3 w-3" />
            <span className="hidden xl:inline">Reset</span>
          </button>

          {/* Full Screen */}
          <button
            id="ctrl-fullscreen"
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
            className={`${btnBase} border-white/15 bg-black/40 text-[#c8d8e4] hover:border-[#5ee7f0]/50 hover:text-white`}
          >
            {isFullscreen ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            <span className="hidden md:inline">{isFullscreen ? 'Exit' : 'Full'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
