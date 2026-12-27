import { CameraOff, FlaskConical, Upload } from 'lucide-react';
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
import { HandTrackerService } from '../cv/handTracker';
import { buildSyntheticTrackingFrame } from '../cv/referenceLandmarks';
import type { ReplayDatasetFrame, TrackingFrame, XRayWindow } from '../cv/types';
import { renderXRayHud } from '../hud/xrayWindowHud';
import { useHudStore } from '../store/useHudStore';

export interface ViewportHandle {
  exportSnapshotPng: () => void;
  toggleRecording: () => void;
}

interface ViewportCanvasProps {
  dataset: ReplayDatasetFrame[];
  onRefreshDevices: () => void;
  onTriggerUpload: () => void;
}

const REFERENCE_IMAGE_URL = '/assets/lab_sensor_subject.jpg';

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se';
interface DragState {
  windowId: string;
  mode: DragMode;
  startX: number;
  startY: number;
  orig: XRayWindow;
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
    const trackerRef = useRef<FaceTrackerService | null>(null);
    const handTrackerRef = useRef<HandTrackerService | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const recordedChunksRef = useRef<Blob[]>([]);
    const dragRef = useRef<DragState | null>(null);

    const lastHudCommitRef = useRef(0);
    const lastLogRef = useRef(0);
    const lastFrameTsRef = useRef(performance.now());
    const fpsAvgRef = useRef(30);
    const replayAccumRef = useRef(0);
    const lastLoopRef = useRef(performance.now());
    const latestFrameLocalRef = useRef<TrackingFrame | null>(null);
    const lastImageDetectUrlRef = useRef<string | null>(null);
    const cachedImageFrameRef = useRef<TrackingFrame | null>(null);
    const recordStartRef = useRef<number | null>(null);

    const [stageSize, setStageSize] = useState({ w: 600, h: 800 });
    const [mediaAspect, setMediaAspect] = useState(0.75); // 3:4 reference photo default
    const [cursorStyle, setCursorStyle] = useState<string>('default');

    const mode = useHudStore((s) => s.mode);
    const setMode = useHudStore((s) => s.setMode);
    const aspect = useHudStore((s) => s.aspect);
    const mirrored = useHudStore((s) => s.mirrored);
    const selectedDeviceId = useHudStore((s) => s.selectedDeviceId);
    const uploadedMediaUrl = useHudStore((s) => s.uploadedMediaUrl);
    const uploadedMediaType = useHudStore((s) => s.uploadedMediaType);
    const cameraError = useHudStore((s) => s.cameraError);
    const setCameraError = useHudStore((s) => s.setCameraError);
    const setCameraResolution = useHudStore((s) => s.setCameraResolution);
    const setIsRecording = useHudStore((s) => s.setIsRecording);
    const setRecordDurationSec = useHudStore((s) => s.setRecordDurationSec);

    const activeImageSrc =
      uploadedMediaType === 'image' && uploadedMediaUrl
        ? uploadedMediaUrl
        : REFERENCE_IMAGE_URL;
    const isUploadedVideoActive =
      mode === 'replay' && uploadedMediaType === 'video' && Boolean(uploadedMediaUrl);
    const useVideoElement = mode === 'live' || isUploadedVideoActive;

    // Composite raw media + clipped X-ray/3D canvas + HUD chrome onto offscreen canvas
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
      ctx.fillStyle = '#06080b';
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
          a.download = `osteology_xray_${Date.now()}.png`;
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
            a.download = `osteology_xray_capture_${Date.now()}.webm`;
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

    // Hit-test pointer against draggable/resizable X-Ray Scanner Windows
    const hitTestWindow = (nx: number, ny: number): { id: string; mode: DragMode } | null => {
      const wins = useHudStore.getState().windows;
      const edgeTol = 0.036;
      // Search top-most first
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

    const getNormPointer = (e: React.PointerEvent<HTMLDivElement>) => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return { nx: 0, ny: 0 };
      return {
        nx: (e.clientX - rect.left) / rect.width,
        ny: (e.clientY - rect.top) / rect.height,
      };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      const { nx, ny } = getNormPointer(e);
      const hit = hitTestWindow(nx, ny);
      if (!hit) {
        useHudStore.getState().setActiveWindowId(null);
        return;
      }
      const win = useHudStore.getState().windows.find((w) => w.id === hit.id);
      if (!win) return;
      dragRef.current = {
        windowId: win.id,
        mode: hit.mode,
        startX: nx,
        startY: ny,
        orig: { ...win },
      };
      useHudStore.getState().setActiveWindowId(win.id);
      e.currentTarget.setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const { nx, ny } = getNormPointer(e);
      const drag = dragRef.current;
      if (!drag) {
        const hit = hitTestWindow(nx, ny);
        if (!hit) setCursorStyle('default');
        else if (hit.mode === 'move') setCursorStyle('grab');
        else if (hit.mode === 'nw' || hit.mode === 'se') setCursorStyle('nwse-resize');
        else setCursorStyle('nesw-resize');
        return;
      }

      const dx = nx - drag.startX;
      const dy = ny - drag.startY;
      const o = drag.orig;
      const update = useHudStore.getState().updateWindow;

      if (drag.mode === 'move') {
        update(drag.windowId, { x: o.x + dx, y: o.y + dy });
      } else if (drag.mode === 'se') {
        update(drag.windowId, { w: o.w + dx, h: o.h + dy });
      } else if (drag.mode === 'nw') {
        const nextW = Math.max(0.08, o.w - dx);
        const nextH = Math.max(0.06, o.h - dy);
        update(drag.windowId, { x: o.x + (o.w - nextW), y: o.y + (o.h - nextH), w: nextW, h: nextH });
      } else if (drag.mode === 'ne') {
        const nextH = Math.max(0.06, o.h - dy);
        update(drag.windowId, { y: o.y + (o.h - nextH), w: o.w + dx, h: nextH });
      } else if (drag.mode === 'sw') {
        const nextW = Math.max(0.08, o.w - dx);
        update(drag.windowId, { x: o.x + (o.w - nextW), w: nextW, h: o.h + dy });
      }
      setCursorStyle(drag.mode === 'move' ? 'grabbing' : 'nwse-resize');
    };

    const handlePointerUp = () => {
      dragRef.current = null;
      setCursorStyle('default');
    };

    // Initialize WebGL Three.js scene, X-ray composite renderer, Face & Hand trackers once
    useEffect(() => {
      const glCanvas = glCanvasRef.current;
      if (!glCanvas) return;

      const scene = new OsteologyScene(glCanvas, useHudStore.getState().shader);
      sceneRef.current = scene;

      xrayRef.current = new XRayCompositeRenderer();
      trackerRef.current = new FaceTrackerService();
      handTrackerRef.current = new HandTrackerService();

      return () => {
        scene.dispose();
        sceneRef.current = null;
        xrayRef.current = null;
        trackerRef.current?.dispose();
        trackerRef.current = null;
        handTrackerRef.current?.dispose();
        handTrackerRef.current = null;
      };
    }, []);

    // Measure outer container and compute pixel-aligned media stage rectangle
    useEffect(() => {
      const outer = outerRef.current;
      if (!outer) return;

      const updateSize = () => {
        const pad = 12;
        const availW = Math.max(240, outer.clientWidth - pad * 2);
        const availH = Math.max(240, outer.clientHeight - pad * 2);

        const targetAspect =
          aspect === 'portrait'
            ? 9 / 16
            : aspect === 'plate'
              ? 3 / 4
              : mediaAspect;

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

    // Sync canvas backing dimensions to stageSize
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

    // Manage webcam stream lifecycle in Live AR mode
    useEffect(() => {
      const stopStream = () => {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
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
          setCameraError(
            'Camera API unavailable in this browser context (requires HTTPS or localhost).',
          );
          setCameraResolution('NO CAM');
          return;
        }

        try {
          const constraints: MediaStreamConstraints = {
            audio: false,
            video: selectedDeviceId
              ? { deviceId: { exact: selectedDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
              : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
          };
          const stream = await navigator.mediaDevices.getUserMedia(constraints);
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          const video = videoRef.current;
          if (video) {
            video.srcObject = stream;
            await video.play().catch(() => undefined);
            const track = stream.getVideoTracks()[0];
            const settings = track?.getSettings();
            if (settings?.width && settings?.height) {
              setCameraResolution(`${settings.width}×${settings.height}`);
              setMediaAspect(settings.width / settings.height);
            }
          }
          onRefreshDevices();
          trackerRef.current?.resetFilters();
          void trackerRef.current?.ensureInitialized('VIDEO');
          void handTrackerRef.current?.ensureInitialized();
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : 'Webcam permission denied or no camera attached.';
          setCameraError(msg);
          setCameraResolution('OFFLINE');
        }
      };

      void startCamera();
      return () => {
        cancelled = true;
        stopStream();
      };
    }, [mode, selectedDeviceId, onRefreshDevices, setCameraError, setCameraResolution]);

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
      void trackerRef.current?.ensureInitialized('VIDEO');
      void handTrackerRef.current?.ensureInitialized();
    }, [isUploadedVideoActive, uploadedMediaUrl]);

    useEffect(() => {
      if (!useVideoElement && imageRef.current?.complete && imageRef.current.naturalWidth > 0) {
        const iw = imageRef.current.naturalWidth;
        const ih = imageRef.current.naturalHeight;
        setCameraResolution(`${iw}×${ih}`);
        setMediaAspect(iw / ih);
      }
    }, [useVideoElement, activeImageSrc, setCameraResolution]);

    // Main 60 FPS tracking, clipped X-ray VFX & HUD render loop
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
          if (sec !== state.recordDurationSec) {
            state.setRecordDurationSec(sec);
          }
        }

        let frame: TrackingFrame | null = latestFrameLocalRef.current;

        if (!state.frozen || !frame) {
          if (state.mode === 'live' && videoRef.current && trackerRef.current && streamRef.current) {
            frame = trackerRef.current.detectVideoFrame(
              videoRef.current,
              nowMs,
              state.calibration,
              state.smoothing,
              'mediapipe_live',
            );
            if (state.layers.handXray && handTrackerRef.current?.isReady) {
              frame.hands = handTrackerRef.current.detectVideoFrame(videoRef.current, nowMs);
            }
          } else if (state.mode === 'replay') {
            if (isUploadedVideoActive && videoRef.current && trackerRef.current) {
              frame = trackerRef.current.detectVideoFrame(
                videoRef.current,
                nowMs,
                state.calibration,
                state.smoothing,
                'mediapipe_replay',
              );
              if (state.layers.handXray && handTrackerRef.current?.isReady) {
                frame.hands = handTrackerRef.current.detectVideoFrame(videoRef.current, nowMs);
              }
            } else {
              if (state.replayPlaying) {
                replayAccumRef.current += dtMs * state.replaySpeed;
                const frameStepMs = 1000 / 30;
                if (replayAccumRef.current >= frameStepMs) {
                  const steps = Math.floor(replayAccumRef.current / frameStepMs);
                  replayAccumRef.current -= steps * frameStepMs;
                  const nextIdx = (state.replayFrameIndex + steps) % dataset.length;
                  state.setReplayFrameIndex(nextIdx);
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
              trackerRef.current?.isReady &&
              lastImageDetectUrlRef.current !== activeImageSrc
            ) {
              const realDetected = trackerRef.current.detectImage(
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

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const need3D =
          state.layers.skullMesh &&
          state.windows.length > 0 &&
          (state.renderMode === 'mesh3d' || state.renderMode === 'hybrid');

        // 1. Optional 3D WebGL Skull render (drawn into offscreen glCanvas, then clipped per window below!)
        if (sceneRef.current && need3D) {
          sceneRef.current.render(
            frame,
            state.shader,
            state.calibration,
            true,
            state.mirrored,
          );
        }

        // 2. Clipped X-Ray VFX Canvas (Photorealistic white X-ray skull/jaw + hand bones + clipped 3D mesh)
        const xrayCanvas = xrayCanvasRef.current;
        if (xrayCanvas) {
          const ctx = xrayCanvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, stageSize.w, stageSize.h);

            if (xrayRef.current) {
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
                showPlateSkull,
                state.layers.handXray,
                state.manualJawOpen,
              );
            }

            // Composite clipped 3D WebGL wireframe/volume inside active windows for hybrid / mesh3d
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

        // 3. Crisp White Radiographic HUD Chrome (L-brackets, rulers, midline nodes, telemetry)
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
            );
            ctx.restore();
          }
        }

        if (state.isRecording) {
          drawCompositeFrame();
        }

        if (nowMs - lastHudCommitRef.current > 95) {
          lastHudCommitRef.current = nowMs;
          state.setFps(fpsAvgRef.current);
          state.setLatestFrame(frame);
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
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#050608]"
      >
        {/* Pixel-synced full-bleed interactive AR viewport stage */}
        <div
          ref={stageRef}
          style={{ width: stageSize.w, height: stageSize.h, cursor: cursorStyle }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative touch-none overflow-hidden rounded-[4px] border border-white/15 bg-[#07090c] shadow-[0_24px_80px_rgba(0,0,0,0.8)]"
        >
          {/* Layer 1: Raw unedited video or image feed (strictly NO beauty filters) */}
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
                void trackerRef.current?.ensureInitialized('IMAGE');
              }
            }}
            className={`pointer-events-none absolute inset-0 h-full w-full object-cover select-none ${
              useVideoElement ? 'hidden' : 'block'
            }`}
            style={{ transform: mirrored ? 'scaleX(-1)' : 'none' }}
          />

          {/* Offscreen Three.js WebGL renderer (composited clipped per window onto xrayCanvas) */}
          <canvas ref={glCanvasRef} className="hidden" />

          {/* Layer 2: Clipped Photographic Radiographic X-Ray + Hand Skeleton + Optional 3D Mesh */}
          <canvas
            ref={xrayCanvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full"
            style={{ mixBlendMode: 'screen' }}
          />

          {/* Layer 3: Crisp White Corner Brackets, Rulers, Midline Nodes & Telemetry */}
          <canvas
            ref={hudCanvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />

          {/* Subtle drag hint */}
          {mode !== 'live' && (
            <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/55 px-2 py-0.5 font-mono-lab text-[8.5px] uppercase tracking-[0.12em] text-white/75 backdrop-blur-sm">
              Drag window to move · Drag corners to resize
            </div>
          )}

          {/* Offline / no-webcam fallback overlay in Live AR mode */}
          {mode === 'live' && cameraError && (
            <div
              role="alert"
              className="absolute inset-0 flex items-center justify-center bg-[#07090c]/88 p-6 backdrop-blur-sm"
            >
              <div className="max-w-sm rounded border border-white/20 bg-[#101318] p-4 text-center space-y-3">
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full border border-[#f5b942]/40 bg-[#f5b942]/10 text-[#f5b942]">
                  <CameraOff className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    No Live Webcam Available
                  </h3>
                  <p className="mt-1 font-mono-lab text-[10px] leading-relaxed text-[#9ca8b4]">
                    {cameraError}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setMode('demo')}
                    className="flex items-center gap-1 rounded-[3px] border border-white/40 bg-white/10 px-2.5 py-1.5 font-mono-lab text-[10px] text-white cursor-pointer"
                  >
                    <FlaskConical className="h-3 w-3" />
                    Sensor-Plate Demo
                  </button>
                  <button
                    type="button"
                    onClick={onTriggerUpload}
                    className="flex items-center gap-1 rounded-[3px] border border-white/15 bg-[#161a20] px-2.5 py-1.5 font-mono-lab text-[10px] text-[#d4dde5] cursor-pointer"
                  >
                    <Upload className="h-3 w-3" />
                    Upload Video / Photo
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Hidden composite canvas for PNG snapshot & WebM HUD capture */}
        <canvas ref={compositeCanvasRef} className="hidden" />
      </div>
    );
  },
);
