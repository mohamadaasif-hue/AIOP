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

export interface BenchmarkResult {
  device: "cpu" | "gpu";
  size?: number;
  iterations?: number;
  min_s?: number;
  median_s?: number;
  mean_s?: number;
  max_s?: number;
  gpu_name?: string;
  torch_version?: string;
  available?: boolean;
  reason?: string;
}

export async function runBenchmark(
  size: number,
  iterations: number,
  device: "cpu" | "gpu",
): Promise<BenchmarkResult> {
  const response = await fetch(
    `${API_URL}/api/benchmark?size=${size}&iterations=${iterations}&device=${device}`,
  );
  if (!response.ok) throw new Error(`Backend returned ${response.status}`);
  return response.json();
}

export interface ProfileResult {
  profile_id: string;
  workload: string;
  params: Record<string, number>;
  status: string;
  duration_s: number;
  cpu: { mean_pct: number; max_pct: number };
  memory: { baseline_rss_mb: number; peak_rss_mb: number; delta_rss_mb: number };
  bottleneck: string;
  evidence: string;
}

export async function runProfile(
  name: string,
  params: Record<string, number>,
  timeout_s = 30,
): Promise<ProfileResult> {
  const response = await fetch(`${API_URL}/api/profile`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, params, timeout_s }),
  });
  if (!response.ok) throw new Error(`Backend returned ${response.status}`);
  return response.json();
}

export interface Recommendation {
  rec_id: string;
  profile_id: string;
  workload: string;
  category: string;
  title: string;
  rationale: string;
  expected_effect: string;
  status: string;
}

export async function recommend(profile: ProfileResult): Promise<Recommendation> {
  const response = await fetch(`${API_URL}/api/optimizer/recommend`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile }),
  });
  if (!response.ok) throw new Error(`Backend returned ${response.status}`);
  return response.json();
}

export async function decideRecommendation(
  rec_id: string,
  decision: "approve" | "reject",
): Promise<Recommendation> {
  const response = await fetch(
    `${API_URL}/api/optimizer/recommendations/${rec_id}/${decision}`,
    { method: "POST" },
  );
  if (!response.ok) throw new Error(`Backend returned ${response.status}`);
  return response.json();
}

export interface VerifyResult {
  baseline_mean_s: number;
  optimized_mean_s: number;
  delta_s: number;
  delta_pct: number;
  verdict: "improved" | "regressed" | "no_change";
}

export async function verify(
  baseline: BenchmarkResult,
  optimized: BenchmarkResult,
): Promise<VerifyResult> {
  const response = await fetch(`${API_URL}/api/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ baseline, optimized }),
  });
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
