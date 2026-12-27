import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  AppMode,
  CalibrationProfile,
  HudLayers,
  RemoteServiceStatus,
  RenderMode,
  ShaderConfig,
  SmoothingConfig,
  TelemetryLogEntry,
  TrackingFrame,
  ViewportAspect,
  WindowPreset,
  XRayWindow,
} from '../cv/types';

export const DEFAULT_CALIBRATION: CalibrationProfile = {
  isCalibrated: false,
  calibratedAt: null,
  referenceIpdMm: 63,
  referenceIpdNorm: 0.16,
  referenceDistanceCm: 55,
  scaleMultiplier: 1.0,
  offsetX: 0,
  offsetY: 0,
  offsetZ: 0,
  neutralPose: { pitch: 0, yaw: 0, roll: 0 },
  plateMmWidth: 80,
  plateDetectedProxy: false,
};

export const DEFAULT_SHADER: ShaderConfig = {
  opacity: 0.94,
  wireframeOpacity: 0.36,
  fresnelPower: 2.0,
  scanlineSpeed: 0.55,
  scanlineIntensity: 0.35,
  clipY: 0.96,
  clipZ: 0.98,
  occlusionFeather: 0.18,
  showWireframe: true,
  showVolume: true,
  showSutures: true,
  colorTheme: 'xray_white',
  xrayBrightness: 1.12,
  xrayContrast: 1.18,
  xrayChromaGlow: 0.55,
};

export const DEFAULT_LAYERS: HudLayers = {
  reticle: true,
  rulers: true,
  vectors: true,
  landmarks: false,
  skullMesh: true,
  telemetry: true,
  plateOverlay: true,
  crosshair: true,
  handXray: true,
};

export const DEFAULT_SMOOTHING: SmoothingConfig = {
  filterType: 'one_euro',
  minCutoff: 1.2,
  beta: 0.04,
  emaAlpha: 0.35,
};

/**
 * Window presets modeled after Riccardo Rossi's iconic lower-face X-ray crop
 * and @ELIVTLEY's multi-window / 3-strip scanner layouts.
 */
export function buildWindowPreset(preset: WindowPreset): XRayWindow[] {
  if (preset === 'lower_face') {
    // Iconic look: real eyes visible above the window, glowing radiographic skull/teeth/mandible below!
    return [
      { id: 'win-lower', label: 'LOWER-FACE', x: 0.335, y: 0.388, w: 0.33, h: 0.205 },
    ];
  }
  if (preset === 'full_face') {
    return [
      { id: 'win-full', label: 'CRANIUM', x: 0.27, y: 0.16, w: 0.46, h: 0.46 },
    ];
  }
  if (preset === 'single') {
    return [
      { id: 'win-single', label: 'SCAN-1', x: 0.22, y: 0.20, w: 0.56, h: 0.46 },
    ];
  }
  if (preset === 'split') {
    return [
      { id: 'win-left', label: 'SPLIT-L', x: 0.16, y: 0.18, w: 0.32, h: 0.46 },
      { id: 'win-right', label: 'SPLIT-R', x: 0.54, y: 0.18, w: 0.32, h: 0.46 },
    ];
  }
  // 'strips': 3 horizontal slit X-ray scanner bands (00:24 in @ELIVTLEY video)
  return [
    { id: 'win-s1', label: 'STRIP-1', x: 0.20, y: 0.22, w: 0.60, h: 0.11 },
    { id: 'win-s2', label: 'STRIP-2', x: 0.20, y: 0.355, w: 0.60, h: 0.105 },
    { id: 'win-s3', label: 'STRIP-3', x: 0.20, y: 0.485, w: 0.60, h: 0.11 },
  ];
}

interface HudStore {
  mode: AppMode;
  aspect: ViewportAspect;
  renderMode: RenderMode;
  mirrored: boolean;
  frozen: boolean;
  drawerOpen: boolean;
  calibrationModalOpen: boolean;
  selectedDeviceId: string | null;
  availableDevices: MediaDeviceInfo[];
  uploadedMediaUrl: string | null;
  uploadedMediaType: 'video' | 'image' | null;
  cameraError: string | null;
  cameraResolution: string;
  fps: number;
  isRecording: boolean;
  recordDurationSec: number;

  // Draggable / resizable X-ray scanner windows
  activePreset: WindowPreset;
  windows: XRayWindow[];
  activeWindowId: string | null;

  // Replay timeline state
  replayPlaying: boolean;
  replayFrameIndex: number;
  replaySpeed: number;

  // Demo mode live animation / jaw open override
  demoAnimatePose: boolean;
  manualJawOpen: number;

  // Persisted lab preferences
  calibration: CalibrationProfile;
  shader: ShaderConfig;
  layers: HudLayers;
  smoothing: SmoothingConfig;

  // Live telemetry snapshot + ring buffer
  latestFrame: TrackingFrame | null;
  logs: TelemetryLogEntry[];

  // Optional Python/OpenCV service status
  remoteService: RemoteServiceStatus;

  // Actions
  setMode: (mode: AppMode) => void;
  setAspect: (aspect: ViewportAspect) => void;
  setRenderMode: (rm: RenderMode) => void;
  setMirrored: (mirrored: boolean) => void;
  setFrozen: (frozen: boolean) => void;
  setDrawerOpen: (open: boolean) => void;
  setCalibrationModalOpen: (open: boolean) => void;
  setSelectedDeviceId: (id: string | null) => void;
  setAvailableDevices: (devices: MediaDeviceInfo[]) => void;
  setUploadedMedia: (url: string | null, type: 'video' | 'image' | null) => void;
  setCameraError: (err: string | null) => void;
  setCameraResolution: (res: string) => void;
  setFps: (fps: number) => void;
  setIsRecording: (rec: boolean) => void;
  setRecordDurationSec: (sec: number) => void;

  applyWindowPreset: (preset: WindowPreset) => void;
  addWindow: () => void;
  updateWindow: (id: string, patch: Partial<XRayWindow>) => void;
  removeWindow: (id: string) => void;
  clearWindows: () => void;
  setActiveWindowId: (id: string | null) => void;

  setReplayPlaying: (playing: boolean) => void;
  setReplayFrameIndex: (idx: number) => void;
  setReplaySpeed: (speed: number) => void;
  setDemoAnimatePose: (anim: boolean) => void;
  setManualJawOpen: (val: number) => void;

  updateCalibration: (patch: Partial<CalibrationProfile>) => void;
  resetCalibration: () => void;
  updateShader: (patch: Partial<ShaderConfig>) => void;
  resetShader: () => void;
  toggleLayer: (key: keyof HudLayers) => void;
  updateSmoothing: (patch: Partial<SmoothingConfig>) => void;

  setLatestFrame: (frame: TrackingFrame) => void;
  appendLog: (entry: TelemetryLogEntry) => void;
  clearLogs: () => void;

  updateRemoteService: (patch: Partial<RemoteServiceStatus>) => void;
}

const MAX_LOG_ENTRIES = 1200;

export const useHudStore = create<HudStore>()(
  persist(
    (set) => ({
      mode: 'demo',
      aspect: 'lab',
      renderMode: 'xray',
      mirrored: false,
      frozen: false,
      drawerOpen: false, // Clean full-bleed cinematic camera view by default!
      calibrationModalOpen: false,
      selectedDeviceId: null,
      availableDevices: [],
      uploadedMediaUrl: null,
      uploadedMediaType: null,
      cameraError: null,
      cameraResolution: '—',
      fps: 30,
      isRecording: false,
      recordDurationSec: 0,

      activePreset: 'lower_face',
      windows: buildWindowPreset('lower_face'),
      activeWindowId: null,

      replayPlaying: true,
      replayFrameIndex: 0,
      replaySpeed: 1,
      demoAnimatePose: false,
      manualJawOpen: 0,

      calibration: { ...DEFAULT_CALIBRATION },
      shader: { ...DEFAULT_SHADER },
      layers: { ...DEFAULT_LAYERS },
      smoothing: { ...DEFAULT_SMOOTHING },

      latestFrame: null,
      logs: [],

      remoteService: {
        enabled: false,
        url: 'http://127.0.0.1:8000',
        connected: false,
        lastLatencyMs: null,
        lastSharpness: null,
        lastLuminance: null,
        lastWarnings: [],
        error: null,
      },

      setMode: (mode) =>
        set((state) => ({
          mode,
          frozen: false,
          cameraError: mode === 'live' ? state.cameraError : null,
        })),
      setAspect: (aspect) => set({ aspect }),
      setRenderMode: (renderMode) => set({ renderMode }),
      setMirrored: (mirrored) => set({ mirrored }),
      setFrozen: (frozen) => set({ frozen }),
      setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
      setCalibrationModalOpen: (calibrationModalOpen) => set({ calibrationModalOpen }),
      setSelectedDeviceId: (selectedDeviceId) => set({ selectedDeviceId }),
      setAvailableDevices: (availableDevices) => set({ availableDevices }),
      setUploadedMedia: (uploadedMediaUrl, uploadedMediaType) =>
        set({ uploadedMediaUrl, uploadedMediaType }),
      setCameraError: (cameraError) => set({ cameraError }),
      setCameraResolution: (cameraResolution) => set({ cameraResolution }),
      setFps: (fps) => set({ fps }),
      setIsRecording: (isRecording) => set({ isRecording }),
      setRecordDurationSec: (recordDurationSec) => set({ recordDurationSec }),

      applyWindowPreset: (preset) =>
        set({
          activePreset: preset,
          windows: buildWindowPreset(preset),
          activeWindowId: null,
        }),
      addWindow: () =>
        set((state) => {
          if (state.windows.length >= 6) return state;
          const offset = (state.windows.length % 3) * 0.05;
          const win: XRayWindow = {
            id: `win-${Date.now().toString(36)}`,
            label: `SCAN-${state.windows.length + 1}`,
            x: Math.min(0.62, 0.25 + offset),
            y: Math.min(0.62, 0.25 + offset),
            w: 0.30,
            h: 0.22,
          };
          return { windows: [...state.windows, win], activeWindowId: win.id };
        }),
      updateWindow: (id, patch) =>
        set((state) => ({
          windows: state.windows.map((w) => {
            if (w.id !== id) return w;
            const nextW = Math.max(0.08, Math.min(0.96, patch.w ?? w.w));
            const nextH = Math.max(0.06, Math.min(0.92, patch.h ?? w.h));
            const nextX = Math.max(0.01, Math.min(0.99 - nextW, patch.x ?? w.x));
            const nextY = Math.max(0.01, Math.min(0.99 - nextH, patch.y ?? w.y));
            return { ...w, ...patch, x: nextX, y: nextY, w: nextW, h: nextH };
          }),
        })),
      removeWindow: (id) =>
        set((state) => ({
          windows: state.windows.filter((w) => w.id !== id),
          activeWindowId: state.activeWindowId === id ? null : state.activeWindowId,
        })),
      clearWindows: () => set({ windows: [], activeWindowId: null }),
      setActiveWindowId: (activeWindowId) => set({ activeWindowId }),

      setReplayPlaying: (replayPlaying) => set({ replayPlaying }),
      setReplayFrameIndex: (replayFrameIndex) =>
        set({ replayFrameIndex: Math.max(0, Math.min(179, replayFrameIndex)) }),
      setReplaySpeed: (replaySpeed) => set({ replaySpeed }),
      setDemoAnimatePose: (demoAnimatePose) => set({ demoAnimatePose }),
      setManualJawOpen: (manualJawOpen) =>
        set({ manualJawOpen: Math.max(0, Math.min(1, manualJawOpen)) }),

      updateCalibration: (patch) =>
        set((state) => ({ calibration: { ...state.calibration, ...patch } })),
      resetCalibration: () => set({ calibration: { ...DEFAULT_CALIBRATION } }),
      updateShader: (patch) =>
        set((state) => ({ shader: { ...state.shader, ...patch } })),
      resetShader: () => set({ shader: { ...DEFAULT_SHADER } }),
      toggleLayer: (key) =>
        set((state) => ({ layers: { ...state.layers, [key]: !state.layers[key] } })),
      updateSmoothing: (patch) =>
        set((state) => ({ smoothing: { ...state.smoothing, ...patch } })),

      setLatestFrame: (latestFrame) => set({ latestFrame }),
      appendLog: (entry) =>
        set((state) => {
          const next = state.logs.length >= MAX_LOG_ENTRIES
            ? [...state.logs.slice(state.logs.length - MAX_LOG_ENTRIES + 1), entry]
            : [...state.logs, entry];
          return { logs: next };
        }),
      clearLogs: () => set({ logs: [] }),

      updateRemoteService: (patch) =>
        set((state) => ({ remoteService: { ...state.remoteService, ...patch } })),
    }),
    {
      name: 'osteology-hud-prefs-v2',
      partialize: (state) => ({
        calibration: state.calibration,
        shader: state.shader,
        layers: state.layers,
        smoothing: state.smoothing,
        aspect: state.aspect,
        renderMode: state.renderMode,
      }),
    },
  ),
);
