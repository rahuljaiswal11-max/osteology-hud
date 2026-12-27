import {
  Camera,
  Download,
  FlipHorizontal2,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Server,
  Sliders,
  Sparkles,
  Target,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef } from 'react';
import { RemoteCvClient } from '../cv/remoteBackendClient';
import type { FilterType, HudLayers, ShaderConfig } from '../cv/types';
import { exportLogsAsCsv, exportLogsAsJson } from '../hud/telemetryFormat';
import { useHudStore } from '../store/useHudStore';

interface ControlDrawerProps {
  onRequestFileUpload: (file: File) => void;
  onRefreshDevices: () => void;
}

const LAYER_META: { key: keyof HudLayers; label: string }[] = [
  { key: 'skullMesh', label: '3D Skull Mesh' },
  { key: 'reticle', label: 'ROI L-Brackets' },
  { key: 'rulers', label: 'Tick Rulers (mm*)' },
  { key: 'crosshair', label: 'Center Crosshair' },
  { key: 'vectors', label: 'Anchor Vectors' },
  { key: 'landmarks', label: '478 Landmarks' },
  { key: 'plateOverlay', label: 'Optical Plate Box' },
  { key: 'telemetry', label: 'HUD Edge Readouts' },
];

const THEMES: { id: ShaderConfig['colorTheme']; label: string; dot: string }[] = [
  { id: 'ice_cyan', label: 'Ice Cyan', dot: '#5ee7f0' },
  { id: 'ct_bone', label: 'CT Bone', dot: '#dbe8ee' },
  { id: 'lab_amber', label: 'Lab Amber', dot: '#f5b942' },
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
        <span className="text-[#8ea0b0]">{label}</span>
        <span className="text-[#e6edf2]">{display}</span>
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
  const mode = useHudStore((s) => s.mode);
  const mirrored = useHudStore((s) => s.mirrored);
  const setMirrored = useHudStore((s) => s.setMirrored);
  const frozen = useHudStore((s) => s.frozen);
  const setFrozen = useHudStore((s) => s.setFrozen);
  const demoAnimatePose = useHudStore((s) => s.demoAnimatePose);
  const setDemoAnimatePose = useHudStore((s) => s.setDemoAnimatePose);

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

  const smoothing = useHudStore((s) => s.smoothing);
  const updateSmoothing = useHudStore((s) => s.updateSmoothing);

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
    <aside className="lab-scroll flex w-72 shrink-0 flex-col gap-3 overflow-y-auto border-l border-[var(--lab-border)] bg-[#0b0f13] p-3">
      {/* Camera & Input Source */}
      <section className="rounded border border-[var(--lab-border)] bg-[#0e1318] p-2.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 font-mono-lab text-[10px] uppercase tracking-[0.12em] text-[#8ea0b0]">
            <Camera className="h-3 w-3 text-[#5ee7f0]" />
            Input &amp; Feed
          </h2>
          <button
            type="button"
            onClick={onRefreshDevices}
            className="font-mono-lab text-[9px] uppercase text-[#5ee7f0] hover:underline cursor-pointer"
          >
            Scan
          </button>
        </div>

        {mode === 'live' && availableDevices.length > 0 && (
          <select
            aria-label="Camera device"
            value={selectedDeviceId ?? ''}
            onChange={(e) => setSelectedDeviceId(e.target.value || null)}
            className="w-full rounded-[3px] border border-[var(--lab-border)] bg-[#080b0e] px-2 py-1.5 font-mono-lab text-[10px] text-[#e6edf2] outline-none focus:border-[#5ee7f0]/60"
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
            className={`flex items-center justify-center gap-1 rounded-[3px] border px-2 py-1.5 font-mono-lab text-[10px] cursor-pointer ${
              mirrored
                ? 'border-[#5ee7f0]/50 bg-[#5ee7f0]/12 text-[#5ee7f0]'
                : 'border-[var(--lab-border)] bg-[#11171d] text-[#a6b6c4] hover:text-[#e6edf2]'
            }`}
          >
            <FlipHorizontal2 className="h-3 w-3" />
            Mirror
          </button>
          <button
            id="btn-freeze-toggle"
            type="button"
            onClick={() => setFrozen(!frozen)}
            className={`flex items-center justify-center gap-1 rounded-[3px] border px-2 py-1.5 font-mono-lab text-[10px] cursor-pointer ${
              frozen
                ? 'border-[#f5b942]/50 bg-[#f5b942]/12 text-[#f5b942]'
                : 'border-[var(--lab-border)] bg-[#11171d] text-[#a6b6c4] hover:text-[#e6edf2]'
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
        <div className="flex gap-1.5">
          <button
            id="btn-upload-media"
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-[3px] border border-[var(--lab-border)] bg-[#11171d] px-2 py-1.5 font-mono-lab text-[10px] text-[#c7d5e0] hover:border-[#5ee7f0]/40 hover:text-[#5ee7f0] cursor-pointer"
          >
            <Upload className="h-3 w-3" />
            Load MP4 / Image
          </button>
          {uploadedMediaType && (
            <button
              type="button"
              onClick={() => setUploadedMedia(null, null)}
              title="Revert to built-in lab reference"
              className="flex items-center justify-center rounded-[3px] border border-[var(--lab-border)] bg-[#11171d] px-2 text-[#8ea0b0] hover:text-[#f06565] cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>

        {mode === 'demo' && (
          <label className="flex items-center justify-between pt-0.5 font-mono-lab text-[10px] text-[#8ea0b0] cursor-pointer">
            <span>Animate demo head pose</span>
            <input
              type="checkbox"
              checked={demoAnimatePose}
              onChange={(e) => setDemoAnimatePose(e.target.checked)}
              className="accent-[#5ee7f0]"
            />
          </label>
        )}

        <p className="font-mono-lab text-[9px] leading-snug text-[#5f7181]">
          Raw feed preserved: zero beautification, smoothing, or geometry warp.
        </p>
      </section>

      {/* HUD Layers */}
      <section className="rounded border border-[var(--lab-border)] bg-[#0e1318] p-2.5">
        <h2 className="mb-2 flex items-center gap-1.5 font-mono-lab text-[10px] uppercase tracking-[0.12em] text-[#8ea0b0]">
          <Layers className="h-3 w-3 text-[#5ee7f0]" />
          HUD Layers
        </h2>
        <div className="grid grid-cols-2 gap-1.5">
          {LAYER_META.map(({ key, label }) => {
            const on = layers[key];
            return (
              <button
                key={key}
                id={`layer-toggle-${key}`}
                type="button"
                onClick={() => toggleLayer(key)}
                className={`rounded-[3px] border px-2 py-1 text-left font-mono-lab text-[9.5px] transition-colors cursor-pointer ${
                  on
                    ? 'border-[#5ee7f0]/40 bg-[#5ee7f0]/10 text-[#daf6fa]'
                    : 'border-[var(--lab-border)] bg-[#080b0e] text-[#6d8091] hover:text-[#a6b6c4]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Volumetric Skull Shader & Slice Clipping */}
      <section className="rounded border border-[var(--lab-border)] bg-[#0e1318] p-2.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 font-mono-lab text-[10px] uppercase tracking-[0.12em] text-[#8ea0b0]">
            <Sparkles className="h-3 w-3 text-[#5ee7f0]" />
            Osteology Shader
          </h2>
          <button
            type="button"
            onClick={resetShader}
            className="text-[#6d8091] hover:text-[#e6edf2] cursor-pointer"
            title="Reset shader defaults"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>

        {/* Color theme chips */}
        <div className="grid grid-cols-3 gap-1">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => updateShader({ colorTheme: t.id })}
              className={`flex items-center justify-center gap-1 rounded-[3px] border px-1.5 py-1 font-mono-lab text-[9px] cursor-pointer ${
                shader.colorTheme === t.id
                  ? 'border-[#5ee7f0]/50 bg-[#1a2630] text-[#e6edf2]'
                  : 'border-[var(--lab-border)] bg-[#080b0e] text-[#7a8b9b]'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: t.dot }}
              />
              {t.label.split(' ')[1]}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5 font-mono-lab text-[9.5px]">
          <button
            type="button"
            onClick={() => updateShader({ showVolume: !shader.showVolume })}
            className={`flex-1 rounded-[3px] border py-1 cursor-pointer ${
              shader.showVolume
                ? 'border-[#5ee7f0]/40 bg-[#5ee7f0]/10 text-[#daf6fa]'
                : 'border-[var(--lab-border)] bg-[#080b0e] text-[#6d8091]'
            }`}
          >
            Volume
          </button>
          <button
            type="button"
            onClick={() => updateShader({ showWireframe: !shader.showWireframe })}
            className={`flex-1 rounded-[3px] border py-1 cursor-pointer ${
              shader.showWireframe
                ? 'border-[#5ee7f0]/40 bg-[#5ee7f0]/10 text-[#daf6fa]'
                : 'border-[var(--lab-border)] bg-[#080b0e] text-[#6d8091]'
            }`}
          >
            Wireframe
          </button>
          <button
            type="button"
            onClick={() => updateShader({ showSutures: !shader.showSutures })}
            className={`flex-1 rounded-[3px] border py-1 cursor-pointer ${
              shader.showSutures
                ? 'border-[#5ee7f0]/40 bg-[#5ee7f0]/10 text-[#daf6fa]'
                : 'border-[var(--lab-border)] bg-[#080b0e] text-[#6d8091]'
            }`}
          >
            CT Rings
          </button>
        </div>

        <SliderRow
          label="Skull Opacity"
          value={shader.opacity}
          min={0.05}
          max={1}
          step={0.01}
          display={`${Math.round(shader.opacity * 100)}%`}
          onChange={(v) => updateShader({ opacity: v })}
        />
        <SliderRow
          label="Wireframe"
          value={shader.wireframeOpacity}
          min={0}
          max={1}
          step={0.01}
          display={`${Math.round(shader.wireframeOpacity * 100)}%`}
          onChange={(v) => updateShader({ wireframeOpacity: v })}
        />
        <SliderRow
          label="Axial Clip (Y)"
          value={shader.clipY}
          min={-0.85}
          max={1.0}
          step={0.01}
          display={shader.clipY >= 0.98 ? 'OFF' : shader.clipY.toFixed(2)}
          onChange={(v) => updateShader({ clipY: v })}
        />
        <SliderRow
          label="Coronal Clip (Z)"
          value={shader.clipZ}
          min={-0.5}
          max={1.0}
          step={0.01}
          display={shader.clipZ >= 0.98 ? 'OFF' : shader.clipZ.toFixed(2)}
          onChange={(v) => updateShader({ clipZ: v })}
        />
        <SliderRow
          label="Edge Feather"
          value={shader.occlusionFeather}
          min={0}
          max={1}
          step={0.02}
          display={`${Math.round(shader.occlusionFeather * 100)}%`}
          onChange={(v) => updateShader({ occlusionFeather: v })}
        />
        <SliderRow
          label="Scanline Sweep"
          value={shader.scanlineIntensity}
          min={0}
          max={1}
          step={0.02}
          display={`${Math.round(shader.scanlineIntensity * 100)}%`}
          onChange={(v) => updateShader({ scanlineIntensity: v })}
        />
      </section>

      {/* Smoothing Filters */}
      <section className="rounded border border-[var(--lab-border)] bg-[#0e1318] p-2.5 space-y-2">
        <h2 className="flex items-center gap-1.5 font-mono-lab text-[10px] uppercase tracking-[0.12em] text-[#8ea0b0]">
          <Sliders className="h-3 w-3 text-[#5ee7f0]" />
          Temporal Filter
        </h2>
        <div className="grid grid-cols-3 gap-1 font-mono-lab text-[9.5px]">
          {(['one_euro', 'ema', 'none'] as FilterType[]).map((ft) => (
            <button
              key={ft}
              type="button"
              onClick={() => updateSmoothing({ filterType: ft })}
              className={`rounded-[3px] border py-1 uppercase cursor-pointer ${
                smoothing.filterType === ft
                  ? 'border-[#5ee7f0]/45 bg-[#1a2630] text-[#5ee7f0]'
                  : 'border-[var(--lab-border)] bg-[#080b0e] text-[#6d8091]'
              }`}
            >
              {ft === 'one_euro' ? '1€ Filter' : ft}
            </button>
          ))}
        </div>
        {smoothing.filterType === 'one_euro' && (
          <SliderRow
            label="Min Cutoff (Hz)"
            value={smoothing.minCutoff}
            min={0.2}
            max={4.0}
            step={0.1}
            display={smoothing.minCutoff.toFixed(1)}
            onChange={(v) => updateSmoothing({ minCutoff: v })}
          />
        )}
        {smoothing.filterType === 'ema' && (
          <SliderRow
            label="EMA Alpha"
            value={smoothing.emaAlpha}
            min={0.08}
            max={0.9}
            step={0.02}
            display={smoothing.emaAlpha.toFixed(2)}
            onChange={(v) => updateSmoothing({ emaAlpha: v })}
          />
        )}
      </section>

      {/* Calibration & Session Logs */}
      <section className="rounded border border-[var(--lab-border)] bg-[#0e1318] p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 font-mono-lab text-[10px] uppercase tracking-[0.12em] text-[#8ea0b0]">
            <Target className="h-3 w-3 text-[#5ee7f0]" />
            Calibration
          </h2>
          <span
            className={`font-mono-lab text-[9px] uppercase ${
              calibration.isCalibrated ? 'text-[#3dd68c]' : 'text-[#f5b942]'
            }`}
          >
            {calibration.isCalibrated ? 'Locked' : 'Uncal'}
          </span>
        </div>

        <div className="flex gap-1.5">
          <button
            id="btn-open-calibration"
            type="button"
            onClick={() => setCalibrationModalOpen(true)}
            className="flex-1 rounded-[3px] border border-[#5ee7f0]/45 bg-[#5ee7f0]/12 px-2 py-1.5 font-mono-lab text-[10px] text-[#5ee7f0] hover:bg-[#5ee7f0]/20 cursor-pointer"
          >
            Guided Sensor-Plate Wizard
          </button>
          <button
            type="button"
            onClick={resetCalibration}
            title="Reset calibration drift"
            className="rounded-[3px] border border-[var(--lab-border)] bg-[#11171d] px-2 text-[#8ea0b0] hover:text-[#e6edf2] cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => exportLogsAsCsv(logs)}
            className="flex items-center justify-center gap-1 rounded-[3px] border border-[var(--lab-border)] bg-[#11171d] py-1 font-mono-lab text-[9.5px] text-[#c7d5e0] hover:text-[#5ee7f0] cursor-pointer"
          >
            <Download className="h-2.5 w-2.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => exportLogsAsJson(logs)}
            className="flex items-center justify-center gap-1 rounded-[3px] border border-[var(--lab-border)] bg-[#11171d] py-1 font-mono-lab text-[9.5px] text-[#c7d5e0] hover:text-[#5ee7f0] cursor-pointer"
          >
            <Download className="h-2.5 w-2.5" />
            JSON
          </button>
          <button
            type="button"
            onClick={clearLogs}
            className="flex items-center justify-center gap-1 rounded-[3px] border border-[var(--lab-border)] bg-[#11171d] py-1 font-mono-lab text-[9.5px] text-[#8ea0b0] hover:text-[#f06565] cursor-pointer"
          >
            <Trash2 className="h-2.5 w-2.5" />
            Clear
          </button>
        </div>
      </section>

      {/* Optional Python/OpenCV Companion Service */}
      <section className="rounded border border-[var(--lab-border)] bg-[#0e1318] p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 font-mono-lab text-[10px] uppercase tracking-[0.12em] text-[#8ea0b0]">
            <Server className="h-3 w-3 text-[#5ee7f0]" />
            OpenCV Service
          </h2>
          <span
            className={`font-mono-lab text-[9px] uppercase ${
              remoteService.connected ? 'text-[#3dd68c]' : 'text-[#6d8091]'
            }`}
          >
            {remoteService.connected ? 'Online' : 'Optional'}
          </span>
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={remoteService.url}
            onChange={(e) => updateRemoteService({ url: e.target.value })}
            aria-label="OpenCV backend URL"
            className="min-w-0 flex-1 rounded-[3px] border border-[var(--lab-border)] bg-[#080b0e] px-2 py-1 font-mono-lab text-[10px] text-[#c7d5e0] outline-none focus:border-[#5ee7f0]/50"
          />
          <button
            type="button"
            onClick={handleCheckBackend}
            className="rounded-[3px] border border-[var(--lab-border)] bg-[#11171d] px-2 font-mono-lab text-[9.5px] text-[#c7d5e0] hover:text-[#5ee7f0] cursor-pointer"
          >
            Ping
          </button>
        </div>
        {remoteService.error && (
          <p className="font-mono-lab text-[9px] text-[#6d8091]">
            {remoteService.error}
          </p>
        )}
      </section>
    </aside>
  );
}
