const API_URL =
  (import.meta.env.VITE_API_URL as string | undefined) ??
  "http://127.0.0.1:8000";

export interface HealthResponse {
  status: string;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_URL}/api/health`);
  if (!response.ok) throw new Error(`Backend returned ${response.status}`);
  return response.json();
}

export interface GpuInfo {
  name: string;
  memory_total_mb: number | null;
  memory_used_mb: number | null;
  utilization_pct: number | null;
  temperature_c: number | null;
}

export interface HardwareResponse {
  cpu: {
    model: string;
    physical_cores: number | null;
    logical_cores: number;
    current_freq_mhz: number | null;
    max_freq_mhz: number | null;
  };
  memory: {
    total_bytes: number;
    available_bytes: number;
  };
  gpu: {
    available: boolean;
    driver_version: string | null;
    gpus: GpuInfo[];
  };
}

export async function fetchHardware(): Promise<HardwareResponse> {
  const response = await fetch(`${API_URL}/api/hardware`);
  if (!response.ok) throw new Error(`Backend returned ${response.status}`);
  return response.json();
}

export interface TelemetrySample {
  type: string;
  run_id: string;
  ts: number;
  cpu: {
    utilization_pct: number | null;
    current_freq_mhz: number | null;
  };
  memory: {
    used_bytes: number | null;
    total_bytes: number | null;
  };
  gpu: HardwareResponse["gpu"];
}

export type TelemetryStatus = "connecting" | "live" | "offline";

function telemetryWsUrl(): string {
  const url = new URL(API_URL);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/api/telemetry";
  url.search = "";
  return url.toString();
}

/**
 * Open the telemetry WebSocket, pushing each parsed sample to `onSample`
 * and reporting connection state to `onStatus`. Reconnects on close with
 * exponential backoff (capped, jittered). We only receive frames, so there
 * is nothing to queue while disconnected. Returns a close function.
 */
export function connectTelemetry(
  onSample: (sample: TelemetrySample) => void,
  onStatus: (status: TelemetryStatus) => void,
): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let attempts = 0;
  let timer: number | undefined;

  function open() {
    if (closed) return;
    onStatus("connecting");
    ws = new WebSocket(telemetryWsUrl());
    ws.onopen = () => {
      attempts = 0;
      onStatus("live");
    };
    ws.onmessage = (event) => {
      try {
        onSample(JSON.parse(event.data as string) as TelemetrySample);
      } catch {
        /* ignore a malformed frame */
      }
    };
    ws.onerror = () => ws?.close();
    ws.onclose = () => {
      if (closed) return;
      attempts += 1;
      onStatus("offline");
      const backoff = Math.min(30000, 1000 * 2 ** Math.min(attempts, 5));
      timer = window.setTimeout(open, backoff + Math.random() * 250);
    };
  }

  open();

  return () => {
    closed = true;
    if (timer !== undefined) window.clearTimeout(timer);
    ws?.close();
  };
}
