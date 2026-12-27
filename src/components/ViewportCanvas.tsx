import { AlertTriangle, CameraOff, FlaskConical, Upload } from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { buildOverlayMaskStyle } from '../ar/occlusionMask';
import { OsteologyScene } from '../ar/OsteologyScene';
import { FaceTrackerService } from '../cv/faceTracker';
import { buildSyntheticTrackingFrame } from '../cv/referenceLandmarks';
import type { ReplayDatasetFrame, TrackingFrame } from '../cv/types';
import { renderHudOverlay } from '../hud/hudRenderer';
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

export const ViewportCanvas = forwardRef<ViewportHandle, ViewportCanvasProps>(
  function ViewportCanvas({ dataset, onRefreshDevices, onTriggerUpload }, ref) {
    const outerRef = useRef<HTMLDivElement | null>(null);
    const stageRef = useRef<HTMLDivElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const imageRef = useRef<HTMLImageElement | null>(null);
    const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const sceneRef = useRef<OsteologyScene | null>(null);
    const trackerRef = useRef<FaceTrackerService | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const recordedChunksRef = useRef<Blob[]>([]);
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
    const [maskStyle, setMaskStyle] = useState<React.CSSProperties>({});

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

    // Composite raw media + 3D skull canvas + 2D HUD canvas onto offscreen canvas
    const drawCompositeFrame = useCallback((): HTMLCanvasElement | null => {
      const comp = compositeCanvasRef.current;
      const glCanvas = glCanvasRef.current;
      const hudCanvas = hudCanvasRef.current;
      if (!comp || !glCanvas || !hudCanvas) return null;

      const w = Math.max(320, Math.round(glCanvas.width));
      const h = Math.max(240, Math.round(glCanvas.height));
      if (comp.width !== w || comp.height !== h) {
        comp.width = w;
        comp.height = h;
      }

      const ctx = comp.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#080b0e';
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
      ctx.drawImage(glCanvas, 0, 0, w, h);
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
          a.download = `osteology_hud_${Date.now()}.png`;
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
            a.download = `osteology_hud_capture_${Date.now()}.webm`;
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

    // Initialize Three.js scene and MediaPipe tracker once
    useEffect(() => {
      const glCanvas = glCanvasRef.current;
      if (!glCanvas) return;

      const scene = new OsteologyScene(glCanvas, useHudStore.getState().shader);
      sceneRef.current = scene;

      const tracker = new FaceTrackerService();
      trackerRef.current = tracker;

      return () => {
        scene.dispose();
        sceneRef.current = null;
        tracker.dispose();
        trackerRef.current = null;
      };
    }, []);

    // Measure outer container and compute pixel-aligned media stage rectangle
    useEffect(() => {
      const outer = outerRef.current;
      if (!outer) return;

      const updateSize = () => {
        const pad = 20;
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
      const hudCanvas = hudCanvasRef.current;
      if (glCanvas && sceneRef.current) {
        glCanvas.width = Math.round(stageSize.w * dpr);
        glCanvas.height = Math.round(stageSize.h * dpr);
        sceneRef.current.resize(stageSize.w, stageSize.h);
      }
      if (hudCanvas) {
        hudCanvas.width = Math.round(stageSize.w * dpr);
        hudCanvas.height = Math.round(stageSize.h * dpr);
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
    }, [isUploadedVideoActive, uploadedMediaUrl]);

    // Update resolution readout for static image modes
    useEffect(() => {
      if (!useVideoElement && imageRef.current?.complete && imageRef.current.naturalWidth > 0) {
        const iw = imageRef.current.naturalWidth;
        const ih = imageRef.current.naturalHeight;
        setCameraResolution(`${iw}×${ih}`);
        setMediaAspect(iw / ih);
      }
    }, [useVideoElement, activeImageSrc, setCameraResolution]);

    // Main 60 FPS render & telemetry loop
    useEffect(() => {
      let rafId = 0;

      const tick = (nowMs: number) => {
        rafId = requestAnimationFrame(tick);

        const state = useHudStore.getState();
        const dtMs = Math.max(1, nowMs - lastLoopRef.current);
        lastLoopRef.current = nowMs;

        // Smooth FPS tracker
        const instFps = 1000 / Math.max(1, nowMs - lastFrameTsRef.current);
        lastFrameTsRef.current = nowMs;
        fpsAvgRef.current = fpsAvgRef.current * 0.9 + Math.min(120, instFps) * 0.1;

        // Keep composite canvas fed during active MediaRecorder session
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
          } else if (state.mode === 'replay') {
            if (isUploadedVideoActive && videoRef.current && trackerRef.current) {
              frame = trackerRef.current.detectVideoFrame(
                videoRef.current,
                nowMs,
                state.calibration,
                state.smoothing,
                'mediapipe_replay',
              );
            } else {
              // Deterministic 180-frame research dataset replay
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
              );
            }
          } else {
            // Mode 3: Simulated Sensor-Plate Calibration Mode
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
                    yaw: Math.sin(t * 0.45) * 3.8,
                    roll: Math.sin(t * 0.35) * 0.9,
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
                0.95,
                undefined,
                uploadedMediaType !== 'image',
              );
            }
          }

          latestFrameLocalRef.current = frame;
        }

        if (!frame) return;

        // Render Three.js volumetric skull mesh
        if (sceneRef.current) {
          sceneRef.current.render(
            frame,
            state.shader,
            state.calibration,
            state.layers.skullMesh,
            state.mirrored,
          );
        }

        // Render 2D HUD canvas overlay (reticles, rulers, crosshairs, vectors, plate)
        const hudCanvas = hudCanvasRef.current;
        if (hudCanvas) {
          const ctx = hudCanvas.getContext('2d');
          if (ctx) {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            ctx.save();
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            renderHudOverlay(
              ctx,
              stageSize.w,
              stageSize.h,
              frame,
              state.layers,
              state.shader,
              state.calibration,
              state.mirrored,
              fpsAvgRef.current,
            );
            ctx.restore();
          }
        }

        if (state.isRecording) {
          drawCompositeFrame();
        }

        // Throttle React state updates to ~10 Hz so UI stays buttery smooth
        if (nowMs - lastHudCommitRef.current > 95) {
          lastHudCommitRef.current = nowMs;
          state.setFps(fpsAvgRef.current);
          state.setLatestFrame(frame);
          setMaskStyle(
            buildOverlayMaskStyle(frame, state.shader.occlusionFeather, state.mirrored),
          );
        }

        // Append session telemetry log every ~200 ms (5 Hz)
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
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#06080b]"
      >
        {/* Pixel-synced capture & AR viewport stage */}
        <div
          ref={stageRef}
          style={{ width: stageSize.w, height: stageSize.h }}
          className="relative overflow-hidden rounded-[4px] border border-[var(--lab-border-strong)] bg-[#080b0e] shadow-[0_18px_60px_rgba(0,0,0,0.6)]"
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
            className={`absolute inset-0 h-full w-full object-cover ${
              useVideoElement ? 'block' : 'hidden'
            }`}
            style={{ transform: mirrored ? 'scaleX(-1)' : 'none' }}
          />

          <img
            ref={imageRef}
            src={activeImageSrc}
            alt="Raw optical lab reference capture"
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
            className={`absolute inset-0 h-full w-full object-cover select-none ${
              useVideoElement ? 'hidden' : 'block'
            }`}
            style={{ transform: mirrored ? 'scaleX(-1)' : 'none' }}
          />

          {/* Layer 2: Three.js WebGL Volumetric Skull Overlay */}
          <canvas
            ref={glCanvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full"
            style={maskStyle}
          />

          {/* Layer 3: 2D Optical Telemetry HUD Overlay */}
          <canvas
            ref={hudCanvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />

          {/* Subtle offline / no-webcam fallback overlay in Live AR mode */}
          {mode === 'live' && cameraError && (
            <div
              role="alert"
              className="absolute inset-0 flex items-center justify-center bg-[#080b0e]/88 p-6 backdrop-blur-sm"
            >
              <div className="max-w-sm rounded border border-[#f5b942]/45 bg-[#10151b] p-4 text-center space-y-3">
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full border border-[#f5b942]/40 bg-[#f5b942]/10 text-[#f5b942]">
                  <CameraOff className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#e6edf2]">
                    No Live Webcam Available
                  </h3>
                  <p className="mt-1 font-mono-lab text-[10px] leading-relaxed text-[#8ea0b0]">
                    {cameraError}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setMode('demo')}
                    className="flex items-center gap-1 rounded-[3px] border border-[#5ee7f0]/45 bg-[#5ee7f0]/12 px-2.5 py-1.5 font-mono-lab text-[10px] text-[#5ee7f0] cursor-pointer"
                  >
                    <FlaskConical className="h-3 w-3" />
                    Sensor-Plate Demo
                  </button>
                  <button
                    type="button"
                    onClick={onTriggerUpload}
                    className="flex items-center gap-1 rounded-[3px] border border-[var(--lab-border)] bg-[#151c23] px-2.5 py-1.5 font-mono-lab text-[10px] text-[#c7d5e0] cursor-pointer"
                  >
                    <Upload className="h-3 w-3" />
                    Upload Video / Photo
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Small honest mobile/tablet badge when left rail is hidden */}
          {(mode === 'demo' || mode === 'replay') && (
            <div className="pointer-events-none absolute bottom-10 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-[2px] border border-[#f5b942]/40 bg-[#080b0e]/75 px-2 py-0.5 font-mono-lab text-[9px] uppercase tracking-[0.08em] text-[#f5b942] lg:hidden">
              <AlertTriangle className="mr-1 inline h-2.5 w-2.5" />
              Unverified / Demo Telemetry
            </div>
          )}
        </div>

        {/* Hidden composite canvas for PNG snapshot & WebM HUD capture */}
        <canvas ref={compositeCanvasRef} className="hidden" />
      </div>
    );
  },
);
