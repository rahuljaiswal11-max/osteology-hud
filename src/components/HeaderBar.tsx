import {
  Camera,
  CircleDot,
  Database,
  Download,
  Film,
  FlaskConical,
  PanelRightClose,
  PanelRightOpen,
  Square,
} from 'lucide-react';
import type { AppMode, ViewportAspect } from '../cv/types';
import { useHudStore } from '../store/useHudStore';

interface HeaderBarProps {
  onSnapshot: () => void;
  onToggleRecord: () => void;
}

const MODES: { id: AppMode; label: string; icon: typeof Camera }[] = [
  { id: 'live', label: 'Live AR', icon: Camera },
  { id: 'replay', label: 'Dataset Replay', icon: Film },
  { id: 'demo', label: 'Sensor-Plate Demo', icon: FlaskConical },
];

const ASPECTS: { id: ViewportAspect; label: string }[] = [
  { id: 'lab', label: 'Lab' },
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
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--lab-border)] bg-[#0b0f13]/95 px-3 backdrop-blur-md">
      {/* Brand mark */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[#5ee7f0]/40 bg-[#5ee7f0]/10">
          <Database className="h-3.5 w-3.5 text-[#5ee7f0]" />
        </div>
        <div className="min-w-0 leading-tight">
          <h1 className="truncate text-[13px] font-semibold tracking-wide text-[#e6edf2]">
            Osteology HUD
          </h1>
          <p className="font-mono-lab truncate text-[9px] uppercase tracking-[0.14em] text-[#6d8091]">
            RGB CV · Non-Diagnostic Bench
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <nav
        aria-label="Capture mode"
        className="flex items-center rounded border border-[var(--lab-border)] bg-[#080b0e] p-0.5"
      >
        {MODES.map(({ id, label, icon: Icon }) => {
          const active = mode === id;
          return (
            <button
              key={id}
              id={`mode-btn-${id}`}
              type="button"
              onClick={() => setMode(id)}
              className={`flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1a2630] text-[#5ee7f0]'
                  : 'text-[#8ea0b0] hover:text-[#e6edf2]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right utilities */}
      <div className="flex items-center gap-2">
        {/* Honesty badge */}
        <div
          id="telemetry-honesty-badge"
          className={`hidden lg:flex items-center gap-1.5 rounded-[3px] border px-2 py-0.5 font-mono-lab text-[9px] uppercase tracking-[0.1em] ${
            isSynthetic
              ? 'border-[#f5b942]/45 bg-[#f5b942]/10 text-[#f5b942]'
              : 'border-[#3dd68c]/40 bg-[#3dd68c]/10 text-[#3dd68c]'
          }`}
        >
          <span>
            {isSynthetic ? 'Unverified / Demo Telemetry' : 'Live RGB Landmarks'}
          </span>
        </div>

        {/* Aspect frame toggle */}
        <div className="hidden md:flex items-center rounded border border-[var(--lab-border)] bg-[#080b0e] p-0.5 font-mono-lab text-[10px]">
          {ASPECTS.map((a) => (
            <button
              key={a.id}
              id={`aspect-btn-${a.id}`}
              type="button"
              onClick={() => setAspect(a.id)}
              className={`rounded-[2px] px-1.5 py-0.5 transition-colors cursor-pointer ${
                aspect === a.id
                  ? 'bg-[#1a2630] text-[#e6edf2]'
                  : 'text-[#6d8091] hover:text-[#c7d5e0]'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>

        {/* Snapshot */}
        <button
          id="btn-snapshot"
          type="button"
          onClick={onSnapshot}
          title="Export PNG snapshot with HUD overlay"
          className="flex items-center gap-1 rounded-[3px] border border-[var(--lab-border)] bg-[#11171d] px-2 py-1 text-[11px] text-[#c7d5e0] transition-colors hover:border-[#5ee7f0]/50 hover:text-[#5ee7f0] cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">PNG</span>
        </button>

        {/* Record HUD Capture */}
        <button
          id="btn-record-hud"
          type="button"
          onClick={onToggleRecord}
          title="Record composited HUD capture (WebM)"
          className={`flex items-center gap-1.5 rounded-[3px] border px-2 py-1 font-mono-lab text-[10px] transition-colors cursor-pointer ${
            isRecording
              ? 'border-[#f06565]/60 bg-[#f06565]/15 text-[#f06565]'
              : 'border-[var(--lab-border)] bg-[#11171d] text-[#c7d5e0] hover:border-[#5ee7f0]/50 hover:text-[#5ee7f0]'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="h-3 w-3 fill-current" />
              <span>{formatDuration(recordDurationSec)}</span>
            </>
          ) : (
            <>
              <CircleDot className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">REC</span>
            </>
          )}
        </button>

        {/* Inspector Drawer Toggle */}
        <button
          id="btn-toggle-drawer"
          type="button"
          onClick={() => setDrawerOpen(!drawerOpen)}
          title={drawerOpen ? 'Hide lab inspector' : 'Show lab inspector'}
          className="flex h-7 w-7 items-center justify-center rounded-[3px] border border-[var(--lab-border)] bg-[#11171d] text-[#8ea0b0] transition-colors hover:text-[#e6edf2] cursor-pointer"
        >
          {drawerOpen ? (
            <PanelRightClose className="h-3.5 w-3.5" />
          ) : (
            <PanelRightOpen className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </header>
  );
}
