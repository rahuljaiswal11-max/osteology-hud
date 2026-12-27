import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  AppMode,
  CalibrationProfile,
  HudLayers,
  RemoteServiceStatus,
  ShaderConfig,
  SmoothingConfig,
  TelemetryLogEntry,
  TrackingFrame,
  ViewportAspect,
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
  opacity: 0.72,
  wireframeOpacity: 0.44,
  fresnelPower: 2.1,
  scanlineSpeed: 0.65,
  scanlineIntensity: 0.55,
  clipY: 0.92,
  clipZ: 0.98,
  occlusionFeather: 0.25,
  showWireframe: true,
  showVolume: true,
  showSutures: true,
  colorTheme: 'ice_cyan',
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
};

export const DEFAULT_SMOOTHING: SmoothingConfig = {
  filterType: 'one_euro',
  minCutoff: 1.2,
  beta: 0.04,
  emaAlpha: 0.35,
};

interface HudStore {
  mode: AppMode;
  aspect: ViewportAspect;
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

  // Replay timeline state
  replayPlaying: boolean;
  replayFrameIndex: number;
  replaySpeed: number;

  // Demo mode live animation toggle
  demoAnimatePose: boolean;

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

  setReplayPlaying: (playing: boolean) => void;
  setReplayFrameIndex: (idx: number) => void;
  setReplaySpeed: (speed: number) => void;
  setDemoAnimatePose: (anim: boolean) => void;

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
      mirrored: false,
      frozen: false,
      drawerOpen: true,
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

      replayPlaying: true,
      replayFrameIndex: 0,
      replaySpeed: 1,
      demoAnimatePose: false,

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

      setReplayPlaying: (replayPlaying) => set({ replayPlaying }),
      setReplayFrameIndex: (replayFrameIndex) =>
        set({ replayFrameIndex: Math.max(0, Math.min(179, replayFrameIndex)) }),
      setReplaySpeed: (replaySpeed) => set({ replaySpeed }),
      setDemoAnimatePose: (demoAnimatePose) => set({ demoAnimatePose }),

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
      name: 'osteology-hud-prefs-v1',
      partialize: (state) => ({
        calibration: state.calibration,
        shader: state.shader,
        layers: state.layers,
        smoothing: state.smoothing,
        aspect: state.aspect,
      }),
    },
  ),
);
