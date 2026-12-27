import { useCallback, useEffect, useMemo, useRef } from 'react';
import { CalibrationModal } from './components/CalibrationModal';
import { ControlDrawer } from './components/ControlDrawer';
import { HeaderBar } from './components/HeaderBar';
import { ReplayTimeline } from './components/ReplayTimeline';
import { TelemetryRail } from './components/TelemetryRail';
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

  // Revoke object URL on replacement / unmount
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
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#080b0e] text-[#e6edf2]">
      <HeaderBar
        onSnapshot={() => viewportRef.current?.exportSnapshotPng()}
        onToggleRecord={() => viewportRef.current?.toggleRecording()}
      />

      <main className="flex min-h-0 flex-1 overflow-hidden">
        <TelemetryRail />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <ViewportCanvas
            ref={viewportRef}
            dataset={dataset}
            onRefreshDevices={refreshDevices}
            onTriggerUpload={() => uploadInputRef.current?.click()}
          />
          {mode === 'replay' && <ReplayTimeline dataset={dataset} />}
        </div>

        <ControlDrawer
          onRequestFileUpload={handleFileUpload}
          onRefreshDevices={refreshDevices}
        />
      </main>

      <CalibrationModal />

      {/* Fallback hidden uploader accessible from Live AR error banner */}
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
