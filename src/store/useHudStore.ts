import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  AppMode,
  BodyPartFilter,
  CalibrationProfile,
  GestureState,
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
  wireframeOpacity: 0.38,
  fresnelPower: 2.0,
  scanlineSpeed: 0.6,
  scanlineIntensity: 0.42,
  clipY: 0.96,
  clipZ: 0.98,
  occlusionFeather: 0.18,
  showWireframe: true,
  showVolume: true,
  showSutures: true,
  colorTheme: 'xray_cyan',
  xrayBrightness: 1.12,
  xrayContrast: 1.2,
  xrayChromaGlow: 0.52,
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
  bodyXray: true,
};

export const DEFAULT_SMOOTHING: SmoothingConfig = {
  filterType: 'one_euro',
  minCutoff: 1.2,
  beta: 0.04,
  emaAlpha: 0.35,
};

export const DEFAULT_GESTURE: GestureState = {
  active: 'none',
  cursorX: 0.5,
  cursorY: 0.5,
  pinching: false,
  pinchStrength: 0,
  pinchX: 0.5,
  pinchY: 0.5,
  palmRollDeg: 0,
  twoFingerSpread: 0,
  twoFingerY: 0.5,
  handDetected: false,
};

export function buildWindowPreset(preset: WindowPreset): XRayWindow[] {
  if (preset === 'lower_face') {
    return [{ id: 'win-lower', label: 'LOWER-FACE', x: 0.335, y: 0.388, w: 0.33, h: 0.205 }];
  }
  if (preset === 'full_face') {
    return [{ id: 'win-full', label: 'CRANIUM', x: 0.27, y: 0.16, w: 0.46, h: 0.46 }];
  }
  if (preset === 'single') {
    return [{ id: 'win-single', label: 'SCAN-1', x: 0.20, y: 0.18, w: 0.60, h: 0.58 }];
  }
  if (preset === 'split') {
    return [
      { id: 'win-left', label: 'SPLIT-L', x: 0.16, y: 0.18, w: 0.32, h: 0.48 },
      { id: 'win-right', label: 'SPLIT-R', x: 0.54, y: 0.18, w: 0.32, h: 0.48 },
    ];
  }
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
  xrayEnabled: boolean;
  handTrackingEnabled: boolean;
  drawMode: boolean;
  selectionLocked: boolean;
  viewZoom: number;
  vizRotationDeg: number;
  bodyFilter: BodyPartFilter;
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
  modelsLoading: boolean;

  activePreset: WindowPreset;
  windows: XRayWindow[];
  activeWindowId: string | null;

  replayPlaying: boolean;
  replayFrameIndex: number;
  replaySpeed: number;

  demoAnimatePose: boolean;
  manualJawOpen: number;

  calibration: CalibrationProfile;
  shader: ShaderConfig;
  layers: HudLayers;
  smoothing: SmoothingConfig;

  latestFrame: TrackingFrame | null;
  gestureState: GestureState;
  logs: TelemetryLogEntry[];

  remoteService: RemoteServiceStatus;

  setMode: (mode: AppMode) => void;
  setAspect: (aspect: ViewportAspect) => void;
  setRenderMode: (rm: RenderMode) => void;
  setXrayEnabled: (on: boolean) => void;
  setHandTrackingEnabled: (on: boolean) => void;
  setDrawMode: (on: boolean) => void;
  setSelectionLocked: (locked: boolean) => void;
  setViewZoom: (z: number) => void;
  adjustZoom: (delta: number) => void;
  setVizRotationDeg: (deg: number) => void;
  setBodyFilter: (f: BodyPartFilter) => void;
  cycleBodyFilter: () => void;
  resetView: () => void;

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
  setModelsLoading: (loading: boolean) => void;

  applyWindowPreset: (preset: WindowPreset) => void;
  addWindow: () => void;
  addCustomWindow: (rect: { x: number; y: number; w: number; h: number }) => void;
  updateWindow: (id: string, patch: Partial<XRayWindow>) => void;
  removeWindow: (id: string) => void;
  resetSelection: () => void;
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
  setGestureState: (g: GestureState) => void;
  appendLog: (entry: TelemetryLogEntry) => void;
  clearLogs: () => void;

  updateRemoteService: (patch: Partial<RemoteServiceStatus>) => void;
}

const MAX_LOG_ENTRIES = 1200;
const BODY_ORDER: BodyPartFilter[] = ['all', 'skull', 'hands', 'torso'];

export const useHudStore = create<HudStore>()(
  persist(
    (set) => ({
      mode: 'demo',
      aspect: 'lab',
      renderMode: 'xray',
      xrayEnabled: true,
      handTrackingEnabled: true,
      drawMode: false,
      selectionLocked: false,
      viewZoom: 1.0,
      vizRotationDeg: 0,
      bodyFilter: 'all',
      mirrored: false,
      frozen: false,
      drawerOpen: false,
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
      modelsLoading: false,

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
      gestureState: { ...DEFAULT_GESTURE },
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
      setXrayEnabled: (xrayEnabled) => set({ xrayEnabled }),
      setHandTrackingEnabled: (handTrackingEnabled) => set({ handTrackingEnabled }),
      setDrawMode: (drawMode) => set({ drawMode }),
      setSelectionLocked: (selectionLocked) => set({ selectionLocked }),
      setViewZoom: (viewZoom) => set({ viewZoom: Math.max(0.6, Math.min(2.5, viewZoom)) }),
      adjustZoom: (delta) =>
        set((state) => ({
          viewZoom: Math.max(0.6, Math.min(2.5, Number((state.viewZoom + delta).toFixed(2)))),
        })),
      setVizRotationDeg: (vizRotationDeg) =>
        set({ vizRotationDeg: Math.max(-55, Math.min(55, vizRotationDeg)) }),
      setBodyFilter: (bodyFilter) => set({ bodyFilter }),
      cycleBodyFilter: () =>
        set((state) => {
          const i = BODY_ORDER.indexOf(state.bodyFilter);
          return { bodyFilter: BODY_ORDER[(i + 1) % BODY_ORDER.length] };
        }),
      resetView: () =>
        set({
          viewZoom: 1.0,
          vizRotationDeg: 0,
          manualJawOpen: 0,
          aspect: 'lab',
          bodyFilter: 'all',
          selectionLocked: false,
          drawMode: false,
          windows: buildWindowPreset('lower_face'),
          activePreset: 'lower_face',
          activeWindowId: null,
        }),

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
      setModelsLoading: (modelsLoading) => set({ modelsLoading }),

      applyWindowPreset: (preset) =>
        set({
          activePreset: preset,
          windows: buildWindowPreset(preset),
          activeWindowId: null,
          selectionLocked: false,
          drawMode: false,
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
      addCustomWindow: (rect) =>
        set((state) => {
          const id = `win-${Date.now().toString(36)}`;
          const nextW = Math.max(0.06, Math.min(0.96, rect.w));
          const nextH = Math.max(0.06, Math.min(0.92, rect.h));
          const nextX = Math.max(0.01, Math.min(0.99 - nextW, rect.x));
          const nextY = Math.max(0.01, Math.min(0.99 - nextH, rect.y));
          const win: XRayWindow = {
            id,
            label: `SEL-${state.windows.length + 1}`,
            x: nextX,
            y: nextY,
            w: nextW,
            h: nextH,
          };
          // Replace if already 6 windows
          const base = state.windows.length >= 6 ? state.windows.slice(1) : state.windows;
          return { windows: [...base, win], activeWindowId: id, drawMode: false };
        }),
      updateWindow: (id, patch) =>
        set((state) => ({
          windows: state.windows.map((w) => {
            if (w.id !== id) return w;
            const nextW = Math.max(0.06, Math.min(0.96, patch.w ?? w.w));
            const nextH = Math.max(0.05, Math.min(0.92, patch.h ?? w.h));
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
      resetSelection: () =>
        set({
          windows: buildWindowPreset('lower_face'),
          activePreset: 'lower_face',
          activeWindowId: null,
          selectionLocked: false,
          drawMode: false,
        }),
      clearWindows: () => set({ windows: [], activeWindowId: null, selectionLocked: false }),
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
      setGestureState: (gestureState) => set({ gestureState }),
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
      name: 'osteology-hud-prefs-v3',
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
