import { CameraOff, FlaskConical, Loader2, Upload } from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { OsteologyScene } from '../ar/OsteologyScene';
import { XRayCompositeRenderer } from '../ar/xrayCompositeRenderer';
import { FaceTrackerService } from '../cv/faceTracker';
import { GestureController } from '../cv/gestureController';
import { HandTrackerService } from '../cv/handTracker';
import { PoseTrackerService } from '../cv/poseTracker';
import { buildSyntheticTrackingFrame } from '../cv/referenceLandmarks';
import type {
  BoundingBoxNorm,
  GestureState,
  ReplayDatasetFrame,
  TrackingFrame,
  XRayWindow,
} from '../cv/types';
import { renderXRayHud } from '../hud/xrayWindowHud';
import { DEFAULT_GESTURE, useHudStore } from '../store/useHudStore';

export interface ViewportHandle {
  exportSnapshotPng: () => void;
  toggleRecording: () => void;
}

interface ViewportCanvasProps {
  dataset: ReplayDatasetFrame[];
  onRefreshDevices: () => void;
  onTriggerUpload: () => void;
}

const REFERENCE_IMAGE_URL = `${import.meta.env.BASE_URL}assets/lab_sensor_subject.jpg`;

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'draw';
interface DragState {
  windowId: string | null;
  mode: DragMode;
  startX: number;
  startY: number;
  orig: XRayWindow | null;
  byHand: boolean;
}

export const ViewportCanvas = forwardRef<ViewportHandle, ViewportCanvasProps>(
  function ViewportCanvas({ dataset, onRefreshDevices, onTriggerUpload }, ref) {
    const outerRef = useRef<HTMLDivElement | null>(null);
    const stageRef = useRef<HTMLDivElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const imageRef = useRef<HTMLImageElement | null>(null);
    const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const xrayCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const sceneRef = useRef<OsteologyScene | null>(null);
    const xrayRef = useRef<XRayCompositeRenderer | null>(null);
    const faceTrackerRef = useRef<FaceTrackerService | null>(null);
    const handTrackerRef = useRef<HandTrackerService | null>(null);
    const poseTrackerRef = useRef<PoseTrackerService | null>(null);
    const gestureCtrlRef = useRef<GestureController | null>(null);

    const streamRef = useRef<MediaStream | null>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const recordedChunksRef = useRef<Blob[]>([]);
    const dragRef = useRef<DragState | null>(null);
    const pendingDrawRef = useRef<BoundingBoxNorm | null>(null);

    // Gesture interaction state refs (zero React re-renders per frame!)
    const prevPinchingRef = useRef(false);
    const lastButtonClickMsRef = useRef(0);
    const prevTwoFingerSpreadRef = useRef<number | null>(null);
    const prevPalmLockMsRef = useRef(0);
    const latestGestureLocalRef = useRef<GestureState>({ ...DEFAULT_GESTURE });
    const latestFrameLocalRef = useRef<TrackingFrame | null>(null);

    const lastHudCommitRef = useRef(0);
    const lastLogRef = useRef(0);
    const lastFrameTsRef = useRef(performance.now());
    const fpsAvgRef = useRef(30);
    const replayAccumRef = useRef(0);
    const lastLoopRef = useRef(performance.now());
    const lastImageDetectUrlRef = useRef<string | null>(null);
    const cachedImageFrameRef = useRef<TrackingFrame | null>(null);
    const recordStartRef = useRef<number | null>(null);

    const [stageSize, setStageSize] = useState({ w: 600, h: 800 });
    const [mediaAspect, setMediaAspect] = useState(0.75);
    const [cursorStyle, setCursorStyle] = useState<string>('default');

    const mode = useHudStore((s) => s.mode);
    const setMode = useHudStore((s) => s.setMode);
    const aspect = useHudStore((s) => s.aspect);
    const viewZoom = useHudStore((s) => s.viewZoom);
    const drawMode = useHudStore((s) => s.drawMode);
    const mirrored = useHudStore((s) => s.mirrored);
    const selectedDeviceId = useHudStore((s) => s.selectedDeviceId);
    const uploadedMediaUrl = useHudStore((s) => s.uploadedMediaUrl);
    const uploadedMediaType = useHudStore((s) => s.uploadedMediaType);
    const cameraError = useHudStore((s) => s.cameraError);
    const modelsLoading = useHudStore((s) => s.modelsLoading);
    const setCameraError = useHudStore((s) => s.setCameraError);
    const setCameraResolution = useHudStore((s) => s.setCameraResolution);
    const setIsRecording = useHudStore((s) => s.setIsRecording);
    const setRecordDurationSec = useHudStore((s) => s.setRecordDurationSec);
    const setModelsLoading = useHudStore((s) => s.setModelsLoading);

    const activeImageSrc =
      uploadedMediaType === 'image' && uploadedMediaUrl
        ? uploadedMediaUrl
        : REFERENCE_IMAGE_URL;
    const isUploadedVideoActive =
      mode === 'replay' && uploadedMediaType === 'video' && Boolean(uploadedMediaUrl);
    const useVideoElement = mode === 'live' || isUploadedVideoActive;

    const drawCompositeFrame = useCallback((): HTMLCanvasElement | null => {
      const comp = compositeCanvasRef.current;
      const xrayCanvas = xrayCanvasRef.current;
      const hudCanvas = hudCanvasRef.current;
      if (!comp || !xrayCanvas || !hudCanvas) return null;

      const w = Math.max(320, Math.round(xrayCanvas.width));
      const h = Math.max(240, Math.round(xrayCanvas.height));
      if (comp.width !== w || comp.height !== h) {
        comp.width = w;
        comp.height = h;
      }

      const ctx = comp.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#05070a';
      ctx.fillRect(0, 0, w, h);

      const state = useHudStore.getState();
      const sourceEl = useVideoElement ? videoRef.current : imageRef.current;
      if (sourceEl) {
        ctx.save();
        if (state.mirrored) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        try {
          ctx.drawImage(sourceEl, 0, 0, w, h);
        } catch {
          // media not ready
        }
        ctx.restore();
      }
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.drawImage(xrayCanvas, 0, 0, w, h);
      ctx.restore();
      ctx.drawImage(hudCanvas, 0, 0, w, h);
      return comp;
    }, [useVideoElement]);

    useImperativeHandle(
      ref,
      () => ({
        exportSnapshotPng: () => {
          const comp = drawCompositeFrame();
          if (!comp) return;
          const url = comp.toDataURL('image/png');
          const a = document.createElement('a');
          a.href = url;
          a.download = `virtual_xray_${Date.now()}.png`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        },
        toggleRecording: () => {
          const current = mediaRecorderRef.current;
          if (current && current.state === 'recording') {
            current.stop();
            return;
          }
          const comp = drawCompositeFrame();
          if (!comp || typeof MediaRecorder === 'undefined') return;

          const stream = comp.captureStream(30);
          recordedChunksRef.current = [];
          const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
            ? 'video/webm;codecs=vp9'
            : 'video/webm';

          const recorder = new MediaRecorder(stream, { mimeType });
          recorder.ondataavailable = (ev) => {
            if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
          };
          recorder.onstop = () => {
            const blob = new Blob(recordedChunksRef.current, { type: mimeType });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `virtual_xray_capture_${Date.now()}.webm`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            setIsRecording(false);
            setRecordDurationSec(0);
            recordStartRef.current = null;
          };

          mediaRecorderRef.current = recorder;
          recordStartRef.current = performance.now();
          setIsRecording(true);
          setRecordDurationSec(0);
          recorder.start(250);
        },
      }),
      [drawCompositeFrame, setIsRecording, setRecordDurationSec],
    );

    // Hit-test windows (shared between mouse/touch AND hand pinch gesture!)
    const hitTestWindow = (nx: number, ny: number): { id: string; mode: DragMode } | null => {
      const state = useHudStore.getState();
      if (state.selectionLocked || state.drawMode) return null;
      const wins = state.windows;
      const edgeTol = 0.04;
      for (let i = wins.length - 1; i >= 0; i--) {
        const w = wins[i];
        const nearL = Math.abs(nx - w.x) <= edgeTol;
        const nearR = Math.abs(nx - (w.x + w.w)) <= edgeTol;
        const nearT = Math.abs(ny - w.y) <= edgeTol;
        const nearB = Math.abs(ny - (w.y + w.h)) <= edgeTol;
        if (nearL && nearT) return { id: w.id, mode: 'nw' };
        if (nearR && nearT) return { id: w.id, mode: 'ne' };
        if (nearL && nearB) return { id: w.id, mode: 'sw' };
        if (nearR && nearB) return { id: w.id, mode: 'se' };
        if (nx >= w.x && nx <= w.x + w.w && ny >= w.y && ny <= w.y + w.h) {
          return { id: w.id, mode: 'move' };
        }
      }
      return null;
    };

    const applyDragMove = (drag: DragState, nx: number, ny: number) => {
      const state = useHudStore.getState();
      if (drag.mode === 'draw') {
        const x = Math.min(drag.startX, nx);
        const y = Math.min(drag.startY, ny);
        const w = Math.abs(nx - drag.startX);
        const h = Math.abs(ny - drag.startY);
        pendingDrawRef.current = { x, y, w, h };
        return;
      }
      if (!drag.windowId || !drag.orig) return;
      const dx = nx - drag.startX;
      const dy = ny - drag.startY;
      const o = drag.orig;

      if (drag.mode === 'move') {
        state.updateWindow(drag.windowId, { x: o.x + dx, y: o.y + dy });
      } else if (drag.mode === 'se') {
        state.updateWindow(drag.windowId, { w: o.w + dx, h: o.h + dy });
      } else if (drag.mode === 'nw') {
        const nextW = Math.max(0.06, o.w - dx);
        const nextH = Math.max(0.05, o.h - dy);
        state.updateWindow(drag.windowId, {
          x: o.x + (o.w - nextW),
          y: o.y + (o.h - nextH),
          w: nextW,
          h: nextH,
        });
      } else if (drag.mode === 'ne') {
        const nextH = Math.max(0.05, o.h - dy);
        state.updateWindow(drag.windowId, {
          y: o.y + (o.h - nextH),
          w: o.w + dx,
          h: nextH,
        });
      } else if (drag.mode === 'sw') {
        const nextW = Math.max(0.06, o.w - dx);
        state.updateWindow(drag.windowId, {
          x: o.x + (o.w - nextW),
          w: nextW,
          h: o.h + dy,
        });
      }
    };

    const finishDrag = () => {
      const drag = dragRef.current;
      if (drag?.mode === 'draw' && pendingDrawRef.current) {
        const rect = pendingDrawRef.current;
        if (rect.w > 0.05 && rect.h > 0.05) {
          useHudStore.getState().addCustomWindow(rect);
        }
      }
      pendingDrawRef.current = null;
      dragRef.current = null;
      setCursorStyle('default');
    };

    const getNormPointer = (e: React.PointerEvent<HTMLDivElement>) => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return { nx: 0, ny: 0 };
      return {
        nx: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
        ny: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
      };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      const { nx, ny } = getNormPointer(e);
      const state = useHudStore.getState();

      if (state.drawMode && !state.selectionLocked) {
        dragRef.current = {
          windowId: null,
          mode: 'draw',
          startX: nx,
          startY: ny,
          orig: null,
          byHand: false,
        };
        pendingDrawRef.current = { x: nx, y: ny, w: 0, h: 0 };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }

      const hit = hitTestWindow(nx, ny);
      if (!hit) {
        state.setActiveWindowId(null);
        return;
      }
      const win = state.windows.find((w) => w.id === hit.id);
      if (!win) return;
      dragRef.current = {
        windowId: win.id,
        mode: hit.mode,
        startX: nx,
        startY: ny,
        orig: { ...win },
        byHand: false,
      };
      state.setActiveWindowId(win.id);
      e.currentTarget.setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const { nx, ny } = getNormPointer(e);
      const drag = dragRef.current;
      if (!drag || drag.byHand) {
        if (useHudStore.getState().drawMode) {
          setCursorStyle('crosshair');
          return;
        }
        const hit = hitTestWindow(nx, ny);
        if (!hit) setCursorStyle('default');
        else if (hit.mode === 'move') setCursorStyle('grab');
        else if (hit.mode === 'nw' || hit.mode === 'se') setCursorStyle('nwse-resize');
        else setCursorStyle('nesw-resize');
        return;
      }
      applyDragMove(drag, nx, ny);
      setCursorStyle(drag.mode === 'draw' ? 'crosshair' : drag.mode === 'move' ? 'grabbing' : 'nwse-resize');
    };

    // Process real-time hand gestures -> virtual cursor click, draw rect, drag, resize, zoom, lock, rotate
    const processHandGestures = (g: GestureState, nowMs: number) => {
      const state = useHudStore.getState();
      if (!state.handTrackingEnabled || !g.handDetected) {
        if (dragRef.current?.byHand) finishDrag();
        prevPinchingRef.current = false;
        prevTwoFingerSpreadRef.current = null;
        return;
      }

      // 1. Closed Fist -> Lock/pause selection (debounced)
      if (g.active === 'fist' && nowMs - prevPalmLockMsRef.current > 900) {
        state.setSelectionLocked(true);
        prevPalmLockMsRef.current = nowMs;
      }

      // 2. Open Palm -> Unlock & ready selection
      if (g.active === 'open_palm' && state.selectionLocked && nowMs - prevPalmLockMsRef.current > 900) {
        state.setSelectionLocked(false);
        prevPalmLockMsRef.current = nowMs;
      }

      // 3. Two-Finger Gesture -> Zoom in / zoom out
      if (g.active === 'two_finger') {
        if (prevTwoFingerSpreadRef.current !== null) {
          const delta = (g.twoFingerSpread - prevTwoFingerSpreadRef.current) * 2.4;
          if (Math.abs(delta) > 0.008) {
            state.adjustZoom(delta);
          }
        }
        prevTwoFingerSpreadRef.current = g.twoFingerSpread;
      } else {
        prevTwoFingerSpreadRef.current = null;
      }

      // 4. Palm Rotation -> subtle tilt of active skull visualization
      if (g.active === 'open_palm' && !state.selectionLocked) {
        state.setVizRotationDeg(g.palmRollDeg * 0.5);
      }

      // 5. Index + Thumb Pinch -> Click UI buttons OR draw/drag/resize X-ray rectangle!
      const justPinched = g.pinching && !prevPinchingRef.current;
      const justReleased = !g.pinching && prevPinchingRef.current;
      prevPinchingRef.current = g.pinching;

      if (justPinched) {
        // First check if virtual cursor hovers a real DOM dashboard button!
        const rect = stageRef.current?.getBoundingClientRect();
        if (rect && nowMs - lastButtonClickMsRef.current > 550) {
          const screenX = rect.left + g.cursorX * rect.width;
          const screenY = rect.top + g.cursorY * rect.height;
          const hitEl = document.elementFromPoint(screenX, screenY);
          const btn = hitEl?.closest('button');
          if (btn && !btn.disabled) {
            btn.click();
            lastButtonClickMsRef.current = nowMs;
            return;
          }
        }

        if (state.selectionLocked) return;

        // Try dragging/resizing existing window unless drawMode forced
        const hit = !state.drawMode ? hitTestWindow(g.pinchX, g.pinchY) : null;
        if (hit) {
          const win = state.windows.find((w) => w.id === hit.id);
          if (win) {
            dragRef.current = {
              windowId: win.id,
              mode: hit.mode,
              startX: g.pinchX,
              startY: g.pinchY,
              orig: { ...win },
              byHand: true,
            };
            state.setActiveWindowId(win.id);
            return;
          }
        }

        // Otherwise start drawing a brand-new rectangular X-ray area!
        dragRef.current = {
          windowId: null,
          mode: 'draw',
          startX: g.pinchX,
          startY: g.pinchY,
          orig: null,
          byHand: true,
        };
        pendingDrawRef.current = { x: g.pinchX, y: g.pinchY, w: 0, h: 0 };
      } else if (g.pinching && dragRef.current?.byHand) {
        applyDragMove(dragRef.current, g.pinchX, g.pinchY);
      } else if (justReleased && dragRef.current?.byHand) {
        finishDrag();
      }
    };

    const processHandGesturesRef = useRef<(g: GestureState, nowMs: number) => void>(() => {});
    useEffect(() => {
      processHandGesturesRef.current = processHandGestures;
    });

    // Initialize WebGL scene & CV trackers once
    useEffect(() => {
      const glCanvas = glCanvasRef.current;
      if (!glCanvas) return;

      const scene = new OsteologyScene(glCanvas, useHudStore.getState().shader);
      sceneRef.current = scene;

      xrayRef.current = new XRayCompositeRenderer();
      faceTrackerRef.current = new FaceTrackerService();
      handTrackerRef.current = new HandTrackerService();
      poseTrackerRef.current = new PoseTrackerService();
      gestureCtrlRef.current = new GestureController();

      return () => {
        scene.dispose();
        sceneRef.current = null;
        xrayRef.current = null;
        faceTrackerRef.current?.dispose();
        faceTrackerRef.current = null;
        handTrackerRef.current?.dispose();
        handTrackerRef.current = null;
        poseTrackerRef.current?.dispose();
        poseTrackerRef.current = null;
        gestureCtrlRef.current = null;
      };
    }, []);

    // Measure outer full-screen stage
    useEffect(() => {
      const outer = outerRef.current;
      if (!outer) return;

      const updateSize = () => {
        const availW = Math.max(240, outer.clientWidth);
        const availH = Math.max(240, outer.clientHeight);
        if (aspect === 'lab') {
          // True immersive full-screen fit preserving natural media aspect inside screen
          const targetAspect = mediaAspect;
          let w = availW;
          let h = w / targetAspect;
          if (h > availH) {
            h = availH;
            w = h * targetAspect;
          }
          setStageSize({ w: Math.round(w), h: Math.round(h) });
          return;
        }
        const targetAspect = aspect === 'portrait' ? 9 / 16 : 3 / 4;
        let w = availW;
        let h = w / targetAspect;
        if (h > availH) {
          h = availH;
          w = h * targetAspect;
        }
        setStageSize({ w: Math.round(w), h: Math.round(h) });
      };

      updateSize();
      const ro = new ResizeObserver(updateSize);
      ro.observe(outer);
      return () => ro.disconnect();
    }, [aspect, mediaAspect]);

    // Sync backing dimensions to stageSize
    useEffect(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const glCanvas = glCanvasRef.current;
      const xrayCanvas = xrayCanvasRef.current;
      const hudCanvas = hudCanvasRef.current;
      const bw = Math.round(stageSize.w * dpr);
      const bh = Math.round(stageSize.h * dpr);

      if (glCanvas && sceneRef.current) {
        glCanvas.width = bw;
        glCanvas.height = bh;
        sceneRef.current.resize(stageSize.w, stageSize.h);
      }
      if (xrayCanvas) {
        xrayCanvas.width = bw;
        xrayCanvas.height = bh;
      }
      if (hudCanvas) {
        hudCanvas.width = bw;
        hudCanvas.height = bh;
      }
    }, [stageSize]);

    // Manage high-resolution webcam stream lifecycle in Live AR mode
    useEffect(() => {
      const stopStream = () => {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        if (videoRef.current && mode !== 'live') {
          videoRef.current.srcObject = null;
        }
      };

      if (mode !== 'live') {
        stopStream();
        return;
      }

      let cancelled = false;
      const startCamera = async () => {
        setCameraError(null);
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setCameraError('Camera API unavailable (requires HTTPS or localhost).');
          setCameraResolution('NO CAM');
          return;
        }

        try {
          // Request high-resolution input (1080p ideal, gracefully falls back)
          let stream: MediaStream;
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: selectedDeviceId
                ? {
                    deviceId: { exact: selectedDeviceId },
                    width: { ideal: 1920 },
                    height: { ideal: 1080 },
                    frameRate: { ideal: 60, min: 24 },
                  }
                : {
                    facingMode: 'user',
                    width: { ideal: 1920 },
                    height: { ideal: 1080 },
                    frameRate: { ideal: 60, min: 24 },
                  },
            });
          } catch {
            stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
          }

          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }

          streamRef.current = stream;
          const video = videoRef.current;
          if (video) {
            video.srcObject = stream;
            await video.play().catch(() => undefined);
            const settings = stream.getVideoTracks()[0]?.getSettings();
            if (settings?.width && settings?.height) {
              setCameraResolution(`${settings.width}×${settings.height}`);
              setMediaAspect(settings.width / settings.height);
            }
          }
          onRefreshDevices();
          faceTrackerRef.current?.resetFilters();
          gestureCtrlRef.current?.reset();

          // Lazy-load Face, Hand, and Pose models in parallel
          setModelsLoading(true);
          await Promise.allSettled([
            faceTrackerRef.current?.ensureInitialized('VIDEO'),
            handTrackerRef.current?.ensureInitialized(),
            poseTrackerRef.current?.ensureInitialized(),
          ]);
          if (!cancelled) setModelsLoading(false);
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Webcam permission denied or no camera attached.';
          setCameraError(msg);
          setCameraResolution('OFFLINE');
          setModelsLoading(false);
        }
      };

      void startCamera();
      return () => {
        cancelled = true;
        stopStream();
        setModelsLoading(false);
      };
    }, [mode, selectedDeviceId, onRefreshDevices, setCameraError, setCameraResolution, setModelsLoading]);

    // Manage uploaded video source inside Replay mode
    useEffect(() => {
      if (!isUploadedVideoActive || !uploadedMediaUrl) return;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = null;
      video.src = uploadedMediaUrl;
      video.loop = true;
      video.muted = true;
      void video.play().catch(() => undefined);
      void faceTrackerRef.current?.ensureInitialized('VIDEO');
      void handTrackerRef.current?.ensureInitialized();
      void poseTrackerRef.current?.ensureInitialized();
    }, [isUploadedVideoActive, uploadedMediaUrl]);

    useEffect(() => {
      if (!useVideoElement && imageRef.current?.complete && imageRef.current.naturalWidth > 0) {
        const iw = imageRef.current.naturalWidth;
        const ih = imageRef.current.naturalHeight;
        setCameraResolution(`${iw}×${ih}`);
        setMediaAspect(iw / ih);
      }
    }, [useVideoElement, activeImageSrc, setCameraResolution]);

    // Unified 60 FPS Tracking, Gesture Control, Clipped X-Ray & HUD Render Loop
    useEffect(() => {
      let rafId = 0;

      const tick = (nowMs: number) => {
        rafId = requestAnimationFrame(tick);

        const state = useHudStore.getState();
        const dtMs = Math.max(1, nowMs - lastLoopRef.current);
        lastLoopRef.current = nowMs;

        const instFps = 1000 / Math.max(1, nowMs - lastFrameTsRef.current);
        lastFrameTsRef.current = nowMs;
        fpsAvgRef.current = fpsAvgRef.current * 0.9 + Math.min(120, instFps) * 0.1;

        if (state.isRecording && recordStartRef.current !== null) {
          const sec = Math.floor((nowMs - recordStartRef.current) / 1000);
          if (sec !== state.recordDurationSec) state.setRecordDurationSec(sec);
        }

        let frame: TrackingFrame | null = latestFrameLocalRef.current;

        if (!state.frozen || !frame) {
          if (state.mode === 'live' && videoRef.current && faceTrackerRef.current && streamRef.current) {
            frame = faceTrackerRef.current.detectVideoFrame(
              videoRef.current,
              nowMs,
              state.calibration,
              state.smoothing,
              'mediapipe_live',
            );
            const parts: string[] = [];
            if (frame.status === 'tracking' || frame.status === 'grace_hold') parts.push('SKULL');

            if (state.handTrackingEnabled && handTrackerRef.current?.isReady) {
              frame.hands = handTrackerRef.current.detectVideoFrame(videoRef.current, nowMs);
              if (frame.hands.length > 0) parts.push(`HAND×${frame.hands.length}`);
            } else {
              frame.hands = [];
            }

            if (state.layers.bodyXray && poseTrackerRef.current?.isReady) {
              frame.bodyPose = poseTrackerRef.current.detectVideoFrame(videoRef.current, nowMs);
              if (frame.bodyPose) parts.push('TORSO');
            }
            frame.detectedParts = parts;
          } else if (state.mode === 'replay') {
            if (isUploadedVideoActive && videoRef.current && faceTrackerRef.current) {
              frame = faceTrackerRef.current.detectVideoFrame(
                videoRef.current,
                nowMs,
                state.calibration,
                state.smoothing,
                'mediapipe_replay',
              );
              const parts: string[] = [];
              if (frame.status === 'tracking') parts.push('SKULL');
              if (state.handTrackingEnabled && handTrackerRef.current?.isReady) {
                frame.hands = handTrackerRef.current.detectVideoFrame(videoRef.current, nowMs);
                if (frame.hands.length > 0) parts.push(`HAND×${frame.hands.length}`);
              }
              if (state.layers.bodyXray && poseTrackerRef.current?.isReady) {
                frame.bodyPose = poseTrackerRef.current.detectVideoFrame(videoRef.current, nowMs);
                if (frame.bodyPose) parts.push('TORSO');
              }
              frame.detectedParts = parts;
            } else {
              if (state.replayPlaying) {
                replayAccumRef.current += dtMs * state.replaySpeed;
                const frameStepMs = 1000 / 30;
                if (replayAccumRef.current >= frameStepMs) {
                  const steps = Math.floor(replayAccumRef.current / frameStepMs);
                  replayAccumRef.current -= steps * frameStepMs;
                  state.setReplayFrameIndex((state.replayFrameIndex + steps) % dataset.length);
                }
              }
              const ds = dataset[state.replayFrameIndex] ?? dataset[0];
              frame = buildSyntheticTrackingFrame(
                ds.pose,
                ds.timestampMs,
                ds.frameIndex,
                state.calibration,
                'reference_fallback',
                ds.confidence,
                ds.occlusionReason,
                uploadedMediaType !== 'image',
                ds.jawOpenRatio,
              );
            }
          } else {
            const img = imageRef.current;
            if (
              uploadedMediaType === 'image' &&
              img &&
              img.complete &&
              faceTrackerRef.current?.isReady &&
              lastImageDetectUrlRef.current !== activeImageSrc
            ) {
              const realDetected = faceTrackerRef.current.detectImage(
                img,
                nowMs,
                state.calibration,
                state.smoothing,
              );
              if (realDetected) {
                cachedImageFrameRef.current = realDetected;
                lastImageDetectUrlRef.current = activeImageSrc;
              }
            }

            if (uploadedMediaType === 'image' && cachedImageFrameRef.current && lastImageDetectUrlRef.current === activeImageSrc) {
              frame = { ...cachedImageFrameRef.current, timestampMs: nowMs };
            } else {
              const t = nowMs * 0.001;
              const pose = state.demoAnimatePose
                ? {
                    pitch: Math.sin(t * 0.7) * 2.2,
                    yaw: Math.sin(t * 0.45) * 4.2,
                    roll: Math.sin(t * 0.35) * 1.1,
                    tx: 0,
                    ty: 0,
                    tz: 0,
                  }
                : { pitch: 0, yaw: 0, roll: 0, tx: 0, ty: 0, tz: 0 };

              frame = buildSyntheticTrackingFrame(
                pose,
                nowMs,
                Math.floor(nowMs / 33),
                state.calibration,
                'synthetic_demo',
                0.96,
                undefined,
                uploadedMediaType !== 'image',
                state.manualJawOpen,
              );
            }
          }

          latestFrameLocalRef.current = frame;
        }

        if (!frame) return;

        // Evaluate gestures & drive cursor / draw / drag / zoom / lock / rotate
        const gesture = gestureCtrlRef.current
          ? gestureCtrlRef.current.evaluate(
              state.handTrackingEnabled ? frame.hands : [],
              state.mirrored,
              nowMs,
            )
          : DEFAULT_GESTURE;
        latestGestureLocalRef.current = gesture;
        processHandGesturesRef.current(gesture, nowMs);

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const need3D =
          state.xrayEnabled &&
          state.layers.skullMesh &&
          state.windows.length > 0 &&
          (state.bodyFilter === 'all' || state.bodyFilter === 'skull') &&
          (state.renderMode === 'mesh3d' || state.renderMode === 'hybrid');

        if (sceneRef.current && need3D) {
          sceneRef.current.render(frame, state.shader, state.calibration, true, state.mirrored);
        }

        // Clipped X-Ray VFX pass (skull + hands + upper-body torso + optional 3D mesh)
        const xrayCanvas = xrayCanvasRef.current;
        if (xrayCanvas) {
          const ctx = xrayCanvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, stageSize.w, stageSize.h);

            if (state.xrayEnabled && xrayRef.current) {
              const showPlateSkull =
                state.layers.skullMesh &&
                (state.renderMode === 'xray' || state.renderMode === 'hybrid');
              xrayRef.current.renderWindows(
                ctx,
                stageSize.w,
                stageSize.h,
                state.windows,
                frame,
                state.calibration,
                state.shader,
                state.mirrored,
                state.bodyFilter,
                showPlateSkull,
                state.layers.handXray && state.handTrackingEnabled,
                state.layers.bodyXray,
                state.manualJawOpen,
                state.vizRotationDeg,
                gesture,
              );
            }

            if (need3D && glCanvasRef.current) {
              for (const win of state.windows) {
                ctx.save();
                ctx.beginPath();
                ctx.rect(
                  win.x * stageSize.w,
                  win.y * stageSize.h,
                  win.w * stageSize.w,
                  win.h * stageSize.h,
                );
                ctx.clip();
                ctx.globalAlpha = state.renderMode === 'hybrid' ? 0.65 : 1.0;
                ctx.drawImage(glCanvasRef.current, 0, 0, stageSize.w, stageSize.h);
                ctx.restore();
              }
            }
            ctx.restore();
          }
        }

        // Crisp HUD & Virtual Hand Gesture Cursor pass
        const hudCanvas = hudCanvasRef.current;
        if (hudCanvas) {
          const ctx = hudCanvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            renderXRayHud(
              ctx,
              stageSize.w,
              stageSize.h,
              state.windows,
              state.activeWindowId,
              frame,
              state.layers,
              state.shader,
              state.calibration,
              state.mirrored,
              fpsAvgRef.current,
              state.manualJawOpen,
              gesture,
              pendingDrawRef.current,
              state.selectionLocked,
              state.drawMode,
              state.viewZoom,
            );
            ctx.restore();
          }
        }

        if (state.isRecording) drawCompositeFrame();

        // Throttle React UI state updates to ~10 Hz
        if (nowMs - lastHudCommitRef.current > 100) {
          lastHudCommitRef.current = nowMs;
          state.setFps(fpsAvgRef.current);
          state.setLatestFrame(frame);
          state.setGestureState(gesture);
        }

        if (nowMs - lastLogRef.current > 200 && !state.frozen) {
          lastLogRef.current = nowMs;
          state.appendLog({
            t_ms: Math.round(frame.timestampMs),
            frame: frame.frameIndex,
            mode: state.mode,
            status: frame.status,
            source: frame.source,
            synthetic: frame.isSynthetic,
            fps: Number(fpsAvgRef.current.toFixed(1)),
            latency_ms: frame.latencyMs,
            confidence: Number(frame.confidence.toFixed(3)),
            pitch_deg: Number(frame.pose.pitch.toFixed(2)),
            yaw_deg: Number(frame.pose.yaw.toFixed(2)),
            roll_deg: Number(frame.pose.roll.toFixed(2)),
            ipd_norm: Number(frame.ipdNorm.toFixed(4)),
            dist_cm_proxy: Number(frame.estimatedDistanceCm.toFixed(1)),
            jitter_px: Number(frame.jitterPx.toFixed(3)),
            jaw_open: Number(Math.max(frame.jawOpenRatio, state.manualJawOpen).toFixed(3)),
            roi_x: Number(frame.roi.x.toFixed(4)),
            roi_y: Number(frame.roi.y.toFixed(4)),
            roi_w: Number(frame.roi.w.toFixed(4)),
            roi_h: Number(frame.roi.h.toFixed(4)),
          });
        }
      };

      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    }, [
      activeImageSrc,
      dataset,
      drawCompositeFrame,
      isUploadedVideoActive,
      stageSize,
      uploadedMediaType,
    ]);

    return (
      <div
        ref={outerRef}
        className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#040609]"
      >
        <div
          ref={stageRef}
          style={{
            width: stageSize.w,
            height: stageSize.h,
            cursor: drawMode ? 'crosshair' : cursorStyle,
            transform: `scale(${viewZoom})`,
            transformOrigin: 'center center',
            transition: 'transform 120ms ease-out',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          className="relative touch-none overflow-hidden rounded-[4px] border border-[#5ee7f0]/20 bg-[#06090d] shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
        >
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth > 0 && v.videoHeight > 0) {
                setCameraResolution(`${v.videoWidth}×${v.videoHeight}`);
                setMediaAspect(v.videoWidth / v.videoHeight);
              }
            }}
            className={`pointer-events-none absolute inset-0 h-full w-full object-cover ${
              useVideoElement ? 'block' : 'hidden'
            }`}
            style={{ transform: mirrored ? 'scaleX(-1)' : 'none' }}
          />

          <img
            ref={imageRef}
            src={activeImageSrc}
            alt="Raw optical lab reference capture"
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setCameraResolution(`${img.naturalWidth}×${img.naturalHeight}`);
                setMediaAspect(img.naturalWidth / img.naturalHeight);
              }
              if (uploadedMediaType === 'image') {
                void faceTrackerRef.current?.ensureInitialized('IMAGE');
              }
            }}
            className={`pointer-events-none absolute inset-0 h-full w-full object-cover select-none ${
              useVideoElement ? 'hidden' : 'block'
            }`}
            style={{ transform: mirrored ? 'scaleX(-1)' : 'none' }}
          />

          <canvas ref={glCanvasRef} className="hidden" />

          <canvas
            ref={xrayCanvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full"
            style={{ mixBlendMode: 'screen' }}
          />

          <canvas
            ref={hudCanvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
        </div>

        {/* AI model loading pill (outside stageRef so zoom never scales it) */}
        {modelsLoading && (
          <div className="pointer-events-none absolute top-14 left-1/2 z-20 -translate-x-1/2 flex items-center gap-2 rounded-md border border-[#5ee7f0]/40 bg-[#07131a]/92 px-3 py-1.5 font-mono-lab text-[10px] text-[#8ef2fa] backdrop-blur-md">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Loading Face · Hand · Body AI models…
          </div>
        )}

        {/* No-webcam graceful fallback (outside stageRef so pointer capture never blocks button clicks!) */}
        {mode === 'live' && cameraError && (
          <div
            role="alert"
            className="absolute inset-0 z-20 flex items-center justify-center bg-[#06090d]/88 p-6 backdrop-blur-sm"
          >
            <div className="max-w-sm rounded-lg border border-[#5ee7f0]/35 bg-[#0c1218] p-5 text-center space-y-3 shadow-2xl">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full border border-[#f5b942]/45 bg-[#f5b942]/12 text-[#f5b942]">
                <CameraOff className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">No Live Webcam Available</h3>
                <p className="mt-1 font-mono-lab text-[10px] leading-relaxed text-[#9aaab8]">
                  {cameraError}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  id="fallback-demo-btn"
                  type="button"
                  onClick={() => setMode('demo')}
                  className="flex items-center gap-1 rounded border border-[#5ee7f0]/50 bg-[#5ee7f0]/18 px-3 py-1.5 font-mono-lab text-[10px] text-[#8ef2fa] hover:bg-[#5ee7f0]/28 cursor-pointer"
                >
                  <FlaskConical className="h-3 w-3" />
                  Demo Mode
                </button>
                <button
                  id="fallback-upload-btn"
                  type="button"
                  onClick={onTriggerUpload}
                  className="flex items-center gap-1 rounded border border-white/20 bg-[#141c24] px-3 py-1.5 font-mono-lab text-[10px] text-[#e2ecf4] hover:border-white/40 cursor-pointer"
                >
                  <Upload className="h-3 w-3" />
                  Upload Video / Photo
                </button>
              </div>
            </div>
          </div>
        )}

        <canvas ref={compositeCanvasRef} className="hidden" />
      </div>
    );
  },
);
