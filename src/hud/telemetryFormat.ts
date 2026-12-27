import type { TelemetryLogEntry } from '../cv/types';

export function formatDeg(val: number): string {
  const sign = val >= 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}°`;
}

export function formatMs(val: number): string {
  return `${val.toFixed(1)} ms`;
}

export function formatPct(val: number): string {
  return `${Math.round(Math.max(0, Math.min(1, val)) * 100)}%`;
}

export function triggerFileDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportLogsAsJson(logs: TelemetryLogEntry[], filename = 'osteology_telemetry.json'): void {
  const payload = {
    schema: 'osteology-hud-telemetry-v1',
    exported_at: new Date().toISOString(),
    disclaimer:
      'Client-side RGB computer vision telemetry only. Does NOT represent X-ray radiation, clinical bone density, or biometric verification.',
    count: logs.length,
    entries: logs,
  };
  triggerFileDownload(filename, JSON.stringify(payload, null, 2), 'application/json');
}

export function exportLogsAsCsv(logs: TelemetryLogEntry[], filename = 'osteology_telemetry.csv'): void {
  const headers: (keyof TelemetryLogEntry)[] = [
    't_ms',
    'frame',
    'mode',
    'status',
    'source',
    'synthetic',
    'fps',
    'latency_ms',
    'confidence',
    'pitch_deg',
    'yaw_deg',
    'roll_deg',
    'ipd_norm',
    'dist_cm_proxy',
    'jitter_px',
    'jaw_open',
    'roi_x',
    'roi_y',
    'roi_w',
    'roi_h',
  ];
  const rows = [headers.join(',')];
  for (const row of logs) {
    rows.push(headers.map((k) => String(row[k])).join(','));
  }
  triggerFileDownload(filename, rows.join('\n'), 'text/csv');
}
