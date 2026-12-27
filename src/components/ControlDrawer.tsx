import {
  Camera,
  Download,
  FlipHorizontal2,
  Hand,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Server,
  Sparkles,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef } from 'react';
import { RemoteCvClient } from '../cv/remoteBackendClient';
import type { HudLayers, RenderMode, ShaderConfig, WindowPreset } from '../cv/types';
import { exportLogsAsCsv, exportLogsAsJson } from '../hud/telemetryFormat';
import { useHudStore } from '../store/useHudStore';

interface ControlDrawerProps {
  onRequestFileUpload: (file: File) => void;
  onRefreshDevices: () => void;
}

const LAYER_META: { key: keyof HudLayers; label: string }[] = [
  { key: 'skullMesh', label: 'Skull X-Ray' },
  { key: 'handXray', label: 'Hand Bones' },
  { key: 'bodyXray', label: 'Torso & Ribs' },
  { key: 'rulers', label: 'Tick Rulers' },
  { key: 'crosshair', label: 'Axis & □ Nodes' },
  { key: 'vectors', label: 'Face Brackets' },
  { key: 'landmarks', label: '478 Landmarks' },
  { key: 'telemetry', label: 'Telemetry' },
];

const THEMES: { id: ShaderConfig['colorTheme']; label: string; dot: string }[] = [
  { id: 'xray_cyan', label: 'Cyan', dot: '#5ee7f0' },
  { id: 'xray_white', label: 'White', dot: '#ffffff' },
  { id: 'ct_bone', label: 'Bone', dot: '#d8e2e8' },
  { id: 'lab_amber', label: 'Amber', dot: '#f5b942' },
];

const PRESETS: { id: WindowPreset; label: string }[] = [
  { id: 'lower_face', label: 'Lower Face' },
  { id: 'full_face', label: 'Full Skull' },
  { id: 'single', label: 'Wide Box' },
  { id: 'split', label: 'Split Dual' },
  { id: 'strips', label: '3-Strip' },
];

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (val: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between font-mono-lab text-[10px]">
        <span className="text-[#98a8b6]">{label}</span>
        <span className="text-white">{display}</span>
      </div>
      <input
        type="range"
        className="lab-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function ControlDrawer({
  onRequestFileUpload,
  onRefreshDevices,
}: ControlDrawerProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const remoteClientRef = useRef(new RemoteCvClient());

  const drawerOpen = useHudStore((s) => s.drawerOpen);
  const setDrawerOpen = useHudStore((s) => s.setDrawerOpen);
  const mode = useHudStore((s) => s.mode);
  const aspect = useHudStore((s) => s.aspect);
  const setAspect = useHudStore((s) => s.setAspect);
  const renderMode = useHudStore((s) => s.renderMode);
  const setRenderMode = useHudStore((s) => s.setRenderMode);
  const mirrored = useHudStore((s) => s.mirrored);
  const setMirrored = useHudStore((s) => s.setMirrored);
  const frozen = useHudStore((s) => s.frozen);
  const setFrozen = useHudStore((s) => s.setFrozen);
  const demoAnimatePose = useHudStore((s) => s.demoAnimatePose);
  const setDemoAnimatePose = useHudStore((s) => s.setDemoAnimatePose);
  const manualJawOpen = useHudStore((s) => s.manualJawOpen);
  const setManualJawOpen = useHudStore((s) => s.setManualJawOpen);

  const activePreset = useHudStore((s) => s.activePreset);
  const applyWindowPreset = useHudStore((s) => s.applyWindowPreset);
  const addWindow = useHudStore((s) => s.addWindow);
  const clearWindows = useHudStore((s) => s.clearWindows);

  const selectedDeviceId = useHudStore((s) => s.selectedDeviceId);
  const setSelectedDeviceId = useHudStore((s) => s.setSelectedDeviceId);
  const availableDevices = useHudStore((s) => s.availableDevices);
  const uploadedMediaType = useHudStore((s) => s.uploadedMediaType);
  const setUploadedMedia = useHudStore((s) => s.setUploadedMedia);

  const layers = useHudStore((s) => s.layers);
  const toggleLayer = useHudStore((s) => s.toggleLayer);
  const shader = useHudStore((s) => s.shader);
  const updateShader = useHudStore((s) => s.updateShader);
  const resetShader = useHudStore((s) => s.resetShader);

  const calibration = useHudStore((s) => s.calibration);
  const setCalibrationModalOpen = useHudStore((s) => s.setCalibrationModalOpen);
  const resetCalibration = useHudStore((s) => s.resetCalibration);

  const logs = useHudStore((s) => s.logs);
  const clearLogs = useHudStore((s) => s.clearLogs);
  const remoteService = useHudStore((s) => s.remoteService);
  const updateRemoteService = useHudStore((s) => s.updateRemoteService);

  if (!drawerOpen) return null;

  const handleCheckBackend = async () => {
    remoteClientRef.current.setUrl(remoteService.url);
    updateRemoteService({ error: 'Checking…' });
    const status = await remoteClientRef.current.checkHealth();
    updateRemoteService(status);
  };

  return (
    <aside className="lab-scroll fixed right-2.5 top-12 bottom-20 z-40 flex w-72 flex-col gap-2.5 overflow-y-auto rounded-xl border border-[#5ee7f0]/25 bg-[#080d12]/94 p-2.5 shadow-[0_18px_50px_rgba(0,0,0,0.85)] backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
        <span className="font-mono-lab text-[10px] uppercase tracking-[0.14em] text-[#8ef2fa]">
          System Controls
        </span>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="text-[#8a9aa8] hover:text-white cursor-pointer"
          aria-label="Close controls drawer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Hand Gesture Reference Card */}
      <section className="rounded border border-[#5ee7f0]/20 bg-[#0b161e]/80 p-2">
        <h2 className="mb-1 flex items-center gap-1.5 font-mono-lab text-[9.5px] uppercase tracking-[0.1em] text-[#8ef2fa]">
          <Hand className="h-3 w-3" />
          Gesture Controls
        </h2>
        <ul className="space-y-0.5 font-mono-lab text-[9px] text-[#bfd0dc]">
          <li><span className="text-white">Index Finger:</span> Move cursor</li>
          <li><span className="text-white">Thumb+Index Pinch:</span> Click / draw / drag</li>
          <li><span className="text-white">Open Palm:</span> Unlock &amp; palm rotate</li>
          <li><span className="text-white">Two Fingers:</span> Spread/pinch zoom</li>
          <li><span className="text-white">Closed Fist:</span> Lock current area</li>
        </ul>
      </section>

      {/* Window Presets & Render Mode */}
      <section className="rounded border border-white/10 bg-[#0d1218] p-2 space-y-2">
        <div className="grid grid-cols-3 gap-1 font-mono-lab text-[9px]">
          {(['xray', 'hybrid', 'mesh3d'] as RenderMode[]).map((rm) => (
            <button
              key={rm}
              type="button"
              onClick={() => setRenderMode(rm)}
              className={`rounded border py-1 uppercase cursor-pointer ${
                renderMode === rm
                  ? 'border-[#5ee7f0]/55 bg-[#5ee7f0]/18 text-white'
                  : 'border-white/10 bg-black/40 text-[#7d8d9b]'
              }`}
            >
              {rm === 'xray' ? 'X-Ray' : rm === 'hybrid' ? 'Hybrid' : '3D Mesh'}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyWindowPreset(p.id)}
              className={`rounded border px-1.5 py-1 font-mono-lab text-[9px] cursor-pointer ${
                activePreset === p.id
                  ? 'border-white/55 bg-white/15 text-white'
                  : 'border-white/10 bg-black/40 text-[#8a9aa8]'
              }`}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={addWindow}
            className="flex items-center gap-0.5 rounded border border-white/15 bg-black/40 px-1.5 py-1 font-mono-lab text-[9px] text-[#8ef2fa] cursor-pointer"
          >
            <Plus className="h-2.5 w-2.5" /> Win
          </button>
          <button
            type="button"
            onClick={clearWindows}
            className="rounded border border-white/10 bg-black/40 px-1.5 py-1 font-mono-lab text-[9px] text-[#f08080] cursor-pointer"
          >
            Clear
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 font-mono-lab text-[9px]">
          {(['lab', 'plate', 'portrait'] as const).map((ap) => (
            <button
              key={ap}
              type="button"
              onClick={() => setAspect(ap)}
              className={`rounded border py-1 uppercase cursor-pointer ${
                aspect === ap
                  ? 'border-white/45 bg-white/12 text-white'
                  : 'border-white/10 bg-black/40 text-[#7d8d9b]'
              }`}
            >
              {ap === 'lab' ? 'Auto' : ap === 'plate' ? '3:4' : '9:16'}
            </button>
          ))}
        </div>
      </section>

      {/* Camera & Input */}
      <section className="rounded border border-white/10 bg-[#0d1218] p-2 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 font-mono-lab text-[9.5px] uppercase tracking-[0.1em] text-[#98a8b6]">
            <Camera className="h-3 w-3 text-[#5ee7f0]" />
            Input
          </h2>
          <button
            type="button"
            onClick={onRefreshDevices}
            className="font-mono-lab text-[9px] uppercase text-[#5ee7f0] cursor-pointer"
          >
            Scan
          </button>
        </div>

        {mode === 'live' && availableDevices.length > 0 && (
          <select
            aria-label="Camera device"
            value={selectedDeviceId ?? ''}
            onChange={(e) => setSelectedDeviceId(e.target.value || null)}
            className="w-full rounded border border-white/15 bg-black px-2 py-1 font-mono-lab text-[9.5px] text-white outline-none"
          >
            <option value="">Default Webcam</option>
            {availableDevices.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>
                {d.label || `Camera ${i + 1}`}
              </option>
            ))}
          </select>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <button
            id="btn-mirror-toggle"
            type="button"
            onClick={() => setMirrored(!mirrored)}
            className={`flex items-center justify-center gap-1 rounded border py-1 font-mono-lab text-[9.5px] cursor-pointer ${
              mirrored
                ? 'border-[#5ee7f0]/50 bg-[#5ee7f0]/15 text-white'
                : 'border-white/12 bg-black/40 text-[#9aaab8]'
            }`}
          >
            <FlipHorizontal2 className="h-3 w-3" /> Mirror
          </button>
          <button
            id="btn-freeze-toggle"
            type="button"
            onClick={() => setFrozen(!frozen)}
            className={`flex items-center justify-center gap-1 rounded border py-1 font-mono-lab text-[9.5px] cursor-pointer ${
              frozen
                ? 'border-[#f5b942]/50 bg-[#f5b942]/15 text-[#f5b942]'
                : 'border-white/12 bg-black/40 text-[#9aaab8]'
            }`}
          >
            {frozen ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            {frozen ? 'Resume' : 'Freeze'}
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="video/*,image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onRequestFileUpload(file);
            e.target.value = '';
          }}
        />
        <div className="flex gap-1">
          <button
            id="btn-upload-media"
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex flex-1 items-center justify-center gap-1 rounded border border-white/15 bg-black/40 py-1 font-mono-lab text-[9.5px] text-[#d6e2ec] cursor-pointer"
          >
            <Upload className="h-3 w-3" /> Load Video / Photo
          </button>
          {uploadedMediaType && (
            <button
              type="button"
              onClick={() => setUploadedMedia(null, null)}
              className="rounded border border-white/12 bg-black/40 px-2 text-[#f06565] cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>

        {mode === 'demo' && (
          <div className="space-y-1.5 pt-1">
            <SliderRow
              label="Jaw Open Test"
              value={manualJawOpen}
              min={0}
              max={1}
              step={0.02}
              display={`${Math.round(manualJawOpen * 100)}%`}
              onChange={setManualJawOpen}
            />
            <label className="flex items-center justify-between font-mono-lab text-[9.5px] text-[#9aaab8] cursor-pointer">
              <span>Animate head pose</span>
              <input
                type="checkbox"
                checked={demoAnimatePose}
                onChange={(e) => setDemoAnimatePose(e.target.checked)}
                className="accent-[#5ee7f0]"
              />
            </label>
          </div>
        )}
      </section>

      {/* Optics */}
      <section className="rounded border border-white/10 bg-[#0d1218] p-2 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 font-mono-lab text-[9.5px] uppercase tracking-[0.1em] text-[#98a8b6]">
            <Sparkles className="h-3 w-3 text-[#5ee7f0]" />
            X-Ray Optics
          </h2>
          <button
            type="button"
            onClick={resetShader}
            className="text-[#7d8d9b] hover:text-white cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1">
          {THEMES.map((t) => (
            <button
              key={t.id}
              id={`theme-btn-${t.id}`}
              type="button"
              onClick={() => updateShader({ colorTheme: t.id })}
              className={`flex items-center justify-center gap-1 rounded border py-1 font-mono-lab text-[9px] cursor-pointer ${
                shader.colorTheme === t.id
                  ? 'border-[#5ee7f0]/60 bg-[#5ee7f0]/15 text-white'
                  : 'border-white/10 bg-black/40 text-[#7d8d9b]'
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: t.dot }} />
              {t.label}
            </button>
          ))}
        </div>

        <SliderRow
          label="Opacity"
          value={shader.opacity}
          min={0.1}
          max={1}
          step={0.01}
          display={`${Math.round(shader.opacity * 100)}%`}
          onChange={(v) => updateShader({ opacity: v })}
        />
        <SliderRow
          label="Exposure"
          value={shader.xrayBrightness}
          min={0.6}
          max={1.6}
          step={0.02}
          display={`${shader.xrayBrightness.toFixed(2)}×`}
          onChange={(v) => updateShader({ xrayBrightness: v })}
        />
        <SliderRow
          label="Chroma Glow"
          value={shader.xrayChromaGlow}
          min={0}
          max={1}
          step={0.02}
          display={`${Math.round(shader.xrayChromaGlow * 100)}%`}
          onChange={(v) => updateShader({ xrayChromaGlow: v })}
        />
      </section>

      {/* Layers */}
      <section className="rounded border border-white/10 bg-[#0d1218] p-2">
        <h2 className="mb-1.5 flex items-center gap-1.5 font-mono-lab text-[9.5px] uppercase tracking-[0.1em] text-[#98a8b6]">
          <Layers className="h-3 w-3 text-[#5ee7f0]" />
          Anatomy &amp; HUD
        </h2>
        <div className="grid grid-cols-2 gap-1">
          {LAYER_META.map(({ key, label }) => {
            const on = layers[key];
            return (
              <button
                key={key}
                id={`layer-toggle-${key}`}
                type="button"
                onClick={() => toggleLayer(key)}
                className={`rounded border px-1.5 py-1 text-left font-mono-lab text-[9px] cursor-pointer ${
                  on
                    ? 'border-[#5ee7f0]/40 bg-[#5ee7f0]/12 text-white'
                    : 'border-white/10 bg-black/40 text-[#728290]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Calibration & Export */}
      <section className="rounded border border-white/10 bg-[#0d1218] p-2 space-y-1.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 font-mono-lab text-[9.5px] uppercase tracking-[0.1em] text-[#98a8b6]">
            <Target className="h-3 w-3 text-[#5ee7f0]" />
            Calibration
          </h2>
          <span className={`font-mono-lab text-[9px] uppercase ${calibration.isCalibrated ? 'text-[#3dd68c]' : 'text-[#f5b942]'}`}>
            {calibration.isCalibrated ? 'Locked' : 'Default'}
          </span>
        </div>
        <div className="flex gap-1">
          <button
            id="btn-open-calibration"
            type="button"
            onClick={() => setCalibrationModalOpen(true)}
            className="flex-1 rounded border border-[#5ee7f0]/40 bg-[#5ee7f0]/12 py-1 font-mono-lab text-[9.5px] text-[#8ef2fa] cursor-pointer"
          >
            Calibration Wizard
          </button>
          <button
            type="button"
            onClick={resetCalibration}
            className="rounded border border-white/12 bg-black/40 px-2 text-[#8a9aa8] cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => exportLogsAsCsv(logs)}
            className="flex items-center justify-center gap-1 rounded border border-white/12 bg-black/40 py-1 font-mono-lab text-[9px] text-[#d6e2ec] cursor-pointer"
          >
            <Download className="h-2.5 w-2.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => exportLogsAsJson(logs)}
            className="flex items-center justify-center gap-1 rounded border border-white/12 bg-black/40 py-1 font-mono-lab text-[9px] text-[#d6e2ec] cursor-pointer"
          >
            <Download className="h-2.5 w-2.5" /> JSON
          </button>
          <button
            type="button"
            onClick={clearLogs}
            className="flex items-center justify-center gap-1 rounded border border-white/12 bg-black/40 py-1 font-mono-lab text-[9px] text-[#9aaab8] cursor-pointer"
          >
            <Trash2 className="h-2.5 w-2.5" /> Clear
          </button>
        </div>
      </section>

      {/* Optional Python/OpenCV Companion Service */}
      <section className="rounded border border-white/10 bg-[#0d1218] p-2 space-y-1">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 font-mono-lab text-[9.5px] uppercase tracking-[0.1em] text-[#98a8b6]">
            <Server className="h-3 w-3 text-[#5ee7f0]" />
            OpenCV API
          </h2>
          <span className={`font-mono-lab text-[8.5px] uppercase ${remoteService.connected ? 'text-[#3dd68c]' : 'text-[#728290]'}`}>
            {remoteService.connected ? 'Online' : 'Optional'}
          </span>
        </div>
        <div className="flex gap-1">
          <input
            type="text"
            value={remoteService.url}
            onChange={(e) => updateRemoteService({ url: e.target.value })}
            aria-label="OpenCV API URL"
            className="min-w-0 flex-1 rounded border border-white/12 bg-black px-1.5 py-0.5 font-mono-lab text-[9.5px] text-white outline-none"
          />
          <button
            type="button"
            onClick={handleCheckBackend}
            className="rounded border border-white/15 bg-black/40 px-2 font-mono-lab text-[9px] text-[#d6e2ec] cursor-pointer"
          >
            Ping
          </button>
        </div>
      </section>

      <p className="font-mono-lab text-[8px] leading-snug text-[#6e7f8e]">
        AI-generated anatomical simulation only. Ordinary RGB webcams cannot detect actual internal bones, fractures, or clinical conditions.
      </p>
    </aside>
  );
}
