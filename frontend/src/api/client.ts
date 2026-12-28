const API_URL =
  (import.meta.env.VITE_API_URL as string | undefined) ??
  "http://localhost:8000";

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
