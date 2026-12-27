import {
  Box,
  Columns2,
  Hand,
  Plus,
  Rows3,
  Scan,
  ScanFace,
  Square,
  Trash2,
} from 'lucide-react';
import type { RenderMode, WindowPreset } from '../cv/types';
import { useHudStore } from '../store/useHudStore';

const PRESETS: { id: WindowPreset; label: string; icon: typeof Scan }[] = [
  { id: 'lower_face', label: 'Lower Face', icon: Scan },
  { id: 'full_face', label: 'Full Face', icon: ScanFace },
  { id: 'single', label: 'Single', icon: Square },
  { id: 'split', label: 'Split', icon: Columns2 },
  { id: 'strips', label: '3-Strip', icon: Rows3 },
];

const RENDER_MODES: { id: RenderMode; label: string }[] = [
  { id: 'xray', label: 'X-Ray' },
  { id: 'hybrid', label: 'Hybrid' },
  { id: 'mesh3d', label: '3D Mesh' },
];

export function BottomToolbar() {
  const activePreset = useHudStore((s) => s.activePreset);
  const windowsCount = useHudStore((s) => s.windows.length);
  const applyWindowPreset = useHudStore((s) => s.applyWindowPreset);
  const addWindow = useHudStore((s) => s.addWindow);
  const clearWindows = useHudStore((s) => s.clearWindows);
  const renderMode = useHudStore((s) => s.renderMode);
  const setRenderMode = useHudStore((s) => s.setRenderMode);
  const handXray = useHudStore((s) => s.layers.handXray);
  const toggleLayer = useHudStore((s) => s.toggleLayer);

  return (
    <div className="pointer-events-none flex shrink-0 items-center justify-center px-3 py-2">
      <div className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-white/15 bg-[#0b0d11]/90 p-1 shadow-[0_8px_32px_rgba(0,0,0,0.65)] backdrop-blur-md lab-scroll">
        {/* Window Presets */}
        {PRESETS.map(({ id, label, icon: Icon }) => {
          const active = windowsCount > 0 && activePreset === id;
          return (
            <button
              key={id}
              id={`preset-btn-${id}`}
              type="button"
              onClick={() => applyWindowPreset(id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 font-mono-lab text-[10px] transition-colors cursor-pointer ${
                active
                  ? 'bg-white text-[#090b0e] font-semibold'
                  : 'text-[#c2cbd4] hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="h-3 w-3" />
              <span>{label}</span>
            </button>
          );
        })}

        <div className="mx-1 h-4 w-px shrink-0 bg-white/15" />

        {/* Add / Clear window */}
        <button
          id="btn-add-window"
          type="button"
          onClick={addWindow}
          title="Add another draggable X-ray scanner window"
          className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 font-mono-lab text-[10px] text-[#c2cbd4] hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <Plus className="h-3 w-3" />
          <span className="hidden sm:inline">Win</span>
        </button>
        <button
          id="btn-clear-windows"
          type="button"
          onClick={clearWindows}
          title="Clear all scanner windows"
          className="flex shrink-0 items-center rounded-md px-2 py-1.5 text-[#8ea0b0] hover:bg-white/10 hover:text-[#f06565] cursor-pointer"
        >
          <Trash2 className="h-3 w-3" />
        </button>

        <div className="mx-1 h-4 w-px shrink-0 bg-white/15" />

        {/* Hand X-ray toggle */}
        <button
          id="btn-toggle-hands"
          type="button"
          onClick={() => toggleLayer('handXray')}
          title="Toggle live 21-point hand X-ray skeleton inside windows"
          className={`flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1.5 font-mono-lab text-[10px] cursor-pointer ${
            handXray
              ? 'bg-white/15 text-white border border-white/30'
              : 'text-[#8ea0b0] hover:bg-white/10 hover:text-white'
          }`}
        >
          <Hand className="h-3 w-3" />
          <span className="hidden sm:inline">Hands</span>
        </button>

        <div className="mx-1 h-4 w-px shrink-0 bg-white/15" />

        {/* Render Mode Switch (X-Ray Plate / Hybrid / 3D Wireframe) */}
        <div className="flex shrink-0 items-center rounded-md bg-black/50 p-0.5 font-mono-lab text-[9.5px]">
          {RENDER_MODES.map((rm) => (
            <button
              key={rm.id}
              id={`render-mode-${rm.id}`}
              type="button"
              onClick={() => setRenderMode(rm.id)}
              className={`flex items-center gap-1 rounded-[4px] px-2 py-1 cursor-pointer transition-colors ${
                renderMode === rm.id
                  ? 'bg-white/20 text-white'
                  : 'text-[#82909e] hover:text-white'
              }`}
            >
              {rm.id === 'mesh3d' && <Box className="h-2.5 w-2.5" />}
              {rm.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
