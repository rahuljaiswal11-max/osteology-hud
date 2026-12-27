export type AppMode = 'live' | 'replay' | 'demo';

export type ViewportAspect = 'lab' | 'portrait' | 'plate';

export type RenderMode = 'xray' | 'mesh3d' | 'hybrid';

export type WindowPreset = 'lower_face' | 'full_face' | 'single' | 'split' | 'strips';

export type BodyPartFilter = 'all' | 'skull' | 'hands' | 'torso';

export type GestureType =
  | 'none'
  | 'cursor'       // Index finger extended -> move virtual cursor
  | 'pinch'        // Thumb + Index pinch -> click / draw / drag
  | 'open_palm'    // All 5 fingers extended -> activate/release selection mode
  | 'two_finger'   // Index + Middle extended -> zoom in/out
  | 'fist'         // All fingers curled -> lock/pause selection
  | 'rotate';      // Active palm roll control

export interface XRayWindow {
  id: string;
  label: string;
  x: number; // normalized [0..1]
  y: number; // normalized [0..1]
  w: number; // normalized [0..1]
  h: number; // normalized [0..1]
}

export type TrackingStatus =
  | 'initializing'
  | 'tracking'
  | 'grace_hold'
  | 'lost'
  | 'demo_synthetic'
  | 'paused'
  | 'error';

export type FilterType = 'one_euro' | 'ema' | 'none';

export interface Landmark3D {
  x: number; // normalized [0..1] in source frame space
  y: number; // normalized [0..1] in source frame space
  z: number; // relative depth (MediaPipe convention: negative = closer to camera)
}

export interface HandDetection {
  handedness: 'Left' | 'Right';
  landmarks: Landmark3D[]; // 21 MediaPipe hand landmarks
  score: number;
}

export interface PoseDetection {
  landmarks: Landmark3D[]; // 33 MediaPipe pose landmarks
  visibility: number[];    // per-landmark visibility 0..1
  score: number;
}

export interface GestureState {
  active: GestureType;
  cursorX: number;       // normalized [0..1] smoothed index tip position (screen/mirrored space)
  cursorY: number;       // normalized [0..1]
  pinching: boolean;
  pinchStrength: number; // 0..1 proximity indicator
  pinchX: number;        // normalized midpoint between thumb & index tip
  pinchY: number;
  palmRollDeg: number;   // wrist->index/pinky MCP roll angle (-60..60)
  twoFingerSpread: number; // normalized distance between index & middle tips
  twoFingerY: number;    // vertical midpoint for drag-zoom
  handDetected: boolean;
}

export interface HeadPose {
  pitch: number; // degrees (+ = looking down, - = looking up)
  yaw: number;   // degrees (+ = turning right, - = turning left)
  roll: number;  // degrees (+ = clockwise tilt)
  tx: number;    // normalized translation X relative to frame center (-0.5..0.5)
  ty: number;    // normalized translation Y relative to frame center (-0.5..0.5)
  tz: number;    // approximate relative depth offset
  matrix4?: number[]; // optional 16-element column-major transformation matrix
}

export interface BoundingBoxNorm {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AnatomicalAnchors {
  nasion: Landmark3D;        // nose bridge (#168)
  noseTip: Landmark3D;       // pronasale (#1)
  leftEyeCenter: Landmark3D; // viewer-left / subject-right iris or eye center
  rightEyeCenter: Landmark3D;// viewer-right / subject-left iris or eye center
  leftZygoma: Landmark3D;    // outer cheekbone left (#234)
  rightZygoma: Landmark3D;   // outer cheekbone right (#454)
  leftGonion: Landmark3D;    // jaw angle left (#172)
  rightGonion: Landmark3D;   // jaw angle right (#397)
  chin: Landmark3D;          // menton (#152)
  forehead: Landmark3D;      // glabella/trichion proxy (#10)
  upperLip: Landmark3D;      // (#13)
  lowerLip: Landmark3D;      // (#14)
  leftMouth?: Landmark3D;    // (#61)
  rightMouth?: Landmark3D;   // (#291)
  plateBounds?: BoundingBoxNorm; // optional fiducial sensor plate bounds in demo mode
}

export interface TrackingFrame {
  timestampMs: number;
  frameIndex: number;
  status: TrackingStatus;
  confidence: number; // 0..1 tracking/geometry confidence (NOT biometric identity)
  source: 'mediapipe_live' | 'mediapipe_replay' | 'reference_fallback' | 'synthetic_demo';
  isSynthetic: boolean;
  landmarks: Landmark3D[];
  anchors: AnatomicalAnchors | null;
  pose: HeadPose;
  roi: BoundingBoxNorm;
  fullFaceBounds: BoundingBoxNorm;
  ipdNorm: number; // inter-pupillary distance normalized by frame width
  estimatedDistanceCm: number; // approximate proxy derived from IPD calibration
  jitterPx: number; // instantaneous RMS landmark displacement in px-equiv
  latencyMs: number;
  jawOpenRatio: number; // 0..1 dynamic mouth/mandible articulation
  hands: HandDetection[];
  bodyPose: PoseDetection | null;
  detectedParts: string[];
  occlusionReason?: string;
}

export interface CalibrationProfile {
  isCalibrated: boolean;
  calibratedAt: string | null;
  referenceIpdMm: number;      // user-configurable physical IPD proxy (default 63mm)
  referenceIpdNorm: number;    // measured IPD normalized fraction at calibration distance
  referenceDistanceCm: number; // target distance proxy (default 55cm)
  scaleMultiplier: number;     // manual fine-tune scale factor for skull alignment
  offsetX: number;             // fine X offset (skull-relative)
  offsetY: number;             // fine Y offset (skull-relative)
  offsetZ: number;             // fine Z depth offset
  neutralPose: {
    pitch: number;
    yaw: number;
    roll: number;
  };
  plateMmWidth: number;        // known optical fiducial plate width (default 80mm)
  plateDetectedProxy: boolean; // true only in guided/demo calibration confirmation
}

export interface ShaderConfig {
  opacity: number;          // 0..1
  wireframeOpacity: number; // 0..1
  fresnelPower: number;     // 0.8..5.0
  scanlineSpeed: number;    // 0..2
  scanlineIntensity: number;// 0..1
  clipY: number;            // -1..1 normalized cranial slice height
  clipZ: number;            // -1..1 anteroposterior slice depth
  occlusionFeather: number; // 0..1 edge/beard/brow soft occlusion feathering
  showWireframe: boolean;
  showVolume: boolean;
  showSutures: boolean;
  colorTheme: 'xray_cyan' | 'xray_white' | 'ct_bone' | 'lab_amber';
  xrayBrightness: number;   // 0.5..1.6
  xrayContrast: number;     // 0.8..1.6
  xrayChromaGlow: number;   // 0..1 subtle radiographic violet/cyan optical bloom
}

export interface HudLayers {
  reticle: boolean;
  rulers: boolean;
  vectors: boolean;
  landmarks: boolean;
  skullMesh: boolean;
  telemetry: boolean;
  plateOverlay: boolean;
  crosshair: boolean;
  handXray: boolean;
  bodyXray: boolean;
}

export interface SmoothingConfig {
  filterType: FilterType;
  minCutoff: number;   // One Euro minCutoff (Hz)
  beta: number;        // One Euro beta speed coefficient
  emaAlpha: number;    // EMA alpha (0.05..0.95)
}

export interface TelemetryLogEntry {
  t_ms: number;
  frame: number;
  mode: AppMode;
  status: TrackingStatus;
  source: TrackingFrame['source'];
  synthetic: boolean;
  fps: number;
  latency_ms: number;
  confidence: number;
  pitch_deg: number;
  yaw_deg: number;
  roll_deg: number;
  ipd_norm: number;
  dist_cm_proxy: number;
  jitter_px: number;
  jaw_open: number;
  roi_x: number;
  roi_y: number;
  roi_w: number;
  roi_h: number;
}

export interface ReplayDatasetFrame {
  frameIndex: number;
  timestampMs: number;
  label: string;
  pose: HeadPose;
  confidence: number;
  jawOpenRatio: number;
  occlusionReason?: string;
}

export interface RemoteServiceStatus {
  enabled: boolean;
  url: string;
  connected: boolean;
  lastLatencyMs: number | null;
  lastSharpness: number | null;
  lastLuminance: number | null;
  lastWarnings: string[];
  error: string | null;
}
