import {
  Camera,
  CircleDot,
  Download,
  Film,
  FlaskConical,
  Scan,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import type { AppMode, ViewportAspect } from '../cv/types';
import { useHudStore } from '../store/useHudStore';

interface HeaderBarProps {
  onSnapshot: () => void;
  onToggleRecord: () => void;
}

const MODES: { id: AppMode; label: string; icon: typeof Camera }[] = [
  { id: 'live', label: 'Live Cam', icon: Camera },
  { id: 'replay', label: 'Replay', icon: Film },
  { id: 'demo', label: 'Demo', icon: FlaskConical },
];

const ASPECTS: { id: ViewportAspect; label: string }[] = [
  { id: 'lab', label: 'Auto' },
  { id: 'plate', label: '3:4' },
  { id: 'portrait', label: '9:16' },
];

export function HeaderBar({ onSnapshot, onToggleRecord }: HeaderBarProps) {
  const mode = useHudStore((s) => s.mode);
  const setMode = useHudStore((s) => s.setMode);
  const aspect = useHudStore((s) => s.aspect);
  const setAspect = useHudStore((s) => s.setAspect);
  const drawerOpen = useHudStore((s) => s.drawerOpen);
  const setDrawerOpen = useHudStore((s) => s.setDrawerOpen);
  const isRecording = useHudStore((s) => s.isRecording);
  const recordDurationSec = useHudStore((s) => s.recordDurationSec);
  const latestFrame = useHudStore((s) => s.latestFrame);

  const isSynthetic = latestFrame?.isSynthetic ?? mode !== 'live';

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <header className="flex h-11 shrink-0 items-center justify-between border-b border-white/10 bg-[#080a0d]/95 px-3 backdrop-blur-md">
      {/* Brand mark */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-white/30 bg-white/10">
          <Scan className="h-3.5 w-3.5 text-white" />
        </div>
        <div className="min-w-0 leading-tight">
          <h1 className="truncate text-[12.5px] font-semibold tracking-wide text-white">
            Osteology HUD
          </h1>
          <p className="font-mono-lab truncate text-[8.5px] uppercase tracking-[0.14em] text-[#7a8694]">
            RGB X-Ray Window · Non-Diagnostic
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <nav
        aria-label="Capture mode"
        className="flex items-center rounded-md border border-white/12 bg-black/50 p-0.5"
      >
        {MODES.map(({ id, label, icon: Icon }) => {
          const active = mode === id;
          return (
            <button
              key={id}
              id={`mode-btn-${id}`}
              type="button"
              onClick={() => setMode(id)}
              className={`flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-[10.5px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-white text-[#080a0d]'
                  : 'text-[#9aa6b2] hover:text-white'
              }`}
            >
              <Icon className="h-3 w-3" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right utilities */}
      <div className="flex items-center gap-1.5">
        <div
          id="telemetry-honesty-badge"
          className={`hidden lg:flex items-center rounded-[3px] border px-2 py-0.5 font-mono-lab text-[8.5px] uppercase tracking-[0.1em] ${
            isSynthetic
              ? 'border-[#f5b942]/45 bg-[#f5b942]/10 text-[#f5b942]'
              : 'border-[#3dd68c]/40 bg-[#3dd68c]/10 text-[#3dd68c]'
          }`}
        >
          {isSynthetic ? 'Unverified / Demo' : 'Live RGB CV'}
        </div>

        <div className="hidden md:flex items-center rounded border border-white/12 bg-black/50 p-0.5 font-mono-lab text-[9.5px]">
          {ASPECTS.map((a) => (
            <button
              key={a.id}
              id={`aspect-btn-${a.id}`}
              type="button"
              onClick={() => setAspect(a.id)}
              className={`rounded-[2px] px-1.5 py-0.5 transition-colors cursor-pointer ${
                aspect === a.id
                  ? 'bg-white/20 text-white'
                  : 'text-[#7a8694] hover:text-white'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>

        <button
          id="btn-snapshot"
          type="button"
          onClick={onSnapshot}
          title="Export PNG snapshot"
          className="flex items-center gap-1 rounded-[4px] border border-white/15 bg-[#12151a] px-2 py-1 font-mono-lab text-[10px] text-[#d6dee6] hover:border-white/40 hover:text-white cursor-pointer"
        >
          <Download className="h-3 w-3" />
          <span className="hidden xl:inline">PNG</span>
        </button>

        <button
          id="btn-record-hud"
          type="button"
          onClick={onToggleRecord}
          title="Record composited HUD capture (WebM)"
          className={`flex items-center gap-1 rounded-[4px] border px-2 py-1 font-mono-lab text-[10px] cursor-pointer ${
            isRecording
              ? 'border-[#f06565]/60 bg-[#f06565]/15 text-[#f06565]'
              : 'border-white/15 bg-[#12151a] text-[#d6dee6] hover:border-white/40 hover:text-white'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="h-2.5 w-2.5 fill-current" />
              <span>{formatDuration(recordDurationSec)}</span>
            </>
          ) : (
            <>
              <CircleDot className="h-3 w-3" />
              <span className="hidden xl:inline">REC</span>
            </>
          )}
        </button>

        <button
          id="btn-toggle-drawer"
          type="button"
          onClick={() => setDrawerOpen(!drawerOpen)}
          title="Toggle inspector controls"
          className={`flex items-center gap-1 rounded-[4px] border px-2 py-1 font-mono-lab text-[10px] cursor-pointer ${
            drawerOpen
              ? 'border-white/50 bg-white/15 text-white'
              : 'border-white/15 bg-[#12151a] text-[#b4c0cc] hover:text-white'
          }`}
        >
          <SlidersHorizontal className="h-3 w-3" />
          <span className="hidden sm:inline">Controls</span>
        </button>
      </div>
    </header>
  );
}
