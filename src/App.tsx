import { useCallback, useEffect, useMemo, useRef } from 'react';
import { BottomDashboard } from './components/BottomDashboard';
import { CalibrationModal } from './components/CalibrationModal';
import { ControlDrawer } from './components/ControlDrawer';
import { HeaderBar } from './components/HeaderBar';
import { ReplayTimeline } from './components/ReplayTimeline';
import { ViewportCanvas, type ViewportHandle } from './components/ViewportCanvas';
import { generateReplayDataset } from './cv/referenceLandmarks';
import { useHudStore } from './store/useHudStore';

export default function App() {
  const viewportRef = useRef<ViewportHandle | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const mode = useHudStore((s) => s.mode);
  const setMode = useHudStore((s) => s.setMode);
  const setAvailableDevices = useHudStore((s) => s.setAvailableDevices);
  const setUploadedMedia = useHudStore((s) => s.setUploadedMedia);
  const uploadedMediaUrl = useHudStore((s) => s.uploadedMediaUrl);

  const dataset = useMemo(() => generateReplayDataset(), []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAvailableDevices(devices.filter((d) => d.kind === 'videoinput'));
    } catch {
      // Ignore enumeration failure
    }
  }, [setAvailableDevices]);

  useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  useEffect(() => {
    return () => {
      if (uploadedMediaUrl && uploadedMediaUrl.startsWith('blob:')) {
        URL.revokeObjectURL(uploadedMediaUrl);
      }
    };
  }, [uploadedMediaUrl]);

  const handleFileUpload = useCallback(
    (file: File) => {
      const url = URL.createObjectURL(file);
      const isVideo = file.type.startsWith('video/');
      setUploadedMedia(url, isVideo ? 'video' : 'image');
      setMode('replay');
    },
    [setMode, setUploadedMedia],
  );

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#040609] text-[#f2f6fa]">
      {/* Full-screen immersive camera & X-ray canvas */}
      <ViewportCanvas
        ref={viewportRef}
        dataset={dataset}
        onRefreshDevices={refreshDevices}
        onTriggerUpload={() => uploadInputRef.current?.click()}
      />

      {/* Minimal top floating status strip */}
      <HeaderBar
        onSnapshot={() => viewportRef.current?.exportSnapshotPng()}
        onToggleRecord={() => viewportRef.current?.toggleRecording()}
      />

      {/* Replay timeline floating above bottom dock when in Replay mode */}
      {mode === 'replay' && (
        <div className="fixed inset-x-3 bottom-16 z-30 mx-auto max-w-4xl overflow-hidden rounded-lg border border-[#5ee7f0]/25 bg-[#070c11]/90 shadow-xl backdrop-blur-md">
          <ReplayTimeline dataset={dataset} />
        </div>
      )}

      {/* Compact minimal floating bottom dashboard */}
      <BottomDashboard />

      {/* Optional floating settings/optics drawer */}
      <ControlDrawer
        onRequestFileUpload={handleFileUpload}
        onRefreshDevices={refreshDevices}
      />

      <CalibrationModal />

      <input
        ref={uploadInputRef}
        type="file"
        accept="video/*,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileUpload(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}
