import { useEffect, useState } from "react";
import { fetchHealth, fetchHardware, type HardwareResponse } from "./api/client";

type BackendStatus = "checking" | "online" | "offline";

function gb(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

function GpuPanel({ gpu }: { gpu: HardwareResponse["gpu"] }) {
  if (!gpu.available) {
    return <p className="muted">No NVIDIA GPU detected on this machine.</p>;
  }
  return (
    <div>
      {gpu.driver_version && <p className="muted">Driver {gpu.driver_version}</p>}
      {gpu.gpus.map((g, i) => (
        <div key={i} className="gpu">
          <strong>{g.name}</strong>
          <dl>
            <dt>Vram</dt>
            <dd>
              {g.memory_used_mb != null && g.memory_total_mb != null
                ? `${g.memory_used_mb} / ${g.memory_total_mb} MB`
                : "n/a"}
            </dd>
            <dt>Util</dt>
            <dd>{g.utilization_pct != null ? `${g.utilization_pct}%` : "n/a"}</dd>
            <dt>Temp</dt>
            <dd>{g.temperature_c != null ? `${g.temperature_c} °C` : "n/a"}</dd>
          </dl>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [status, setStatus] = useState<BackendStatus>("checking");
  const [hw, setHw] = useState<HardwareResponse | null>(null);
  const [hwError, setHwError] = useState<string | null>(null);

  useEffect(() => {
    fetchHealth()
      .then(() => setStatus("online"))
      .catch(() => setStatus("offline"));
    fetchHardware()
      .then(setHw)
      .catch((e) => setHwError(String(e.message ?? e)));
  }, []);

  return (
    <div className="app">
      <header>
        <h1>AIOP</h1>
        <p className="subtitle">AI Interface Optimization Platform</p>
      </header>

      <section className="card">
        <h2>Backend status</h2>
        {status === "checking" && <p>Checking connection…</p>}
        {status === "online" && (
          <p className="ok">FastAPI backend is reachable at http://localhost:8000</p>
        )}
        {status === "offline" && (
          <p className="error">
            Backend not reachable. Start it with: uvicorn app.main:app --port 8000
          </p>
        )}
      </section>

      {hw && (
        <section className="card">
          <h2>Hardware</h2>
          <div className="hw">
            <div className="hw-row">
              <span>CPU</span>
              <span>
                {hw.cpu.model} · {hw.cpu.logical_cores} threads
                {hw.cpu.current_freq_mhz != null
                  ? ` @ ${Math.round(hw.cpu.current_freq_mhz / 1000 * 10) / 10} GHz`
                  : ""}
              </span>
            </div>
            <div className="hw-row">
              <span>Memory</span>
              <span>
                {Math.round((hw.memory.available_bytes / hw.memory.total_bytes) * 100)}% free of{" "}
                {gb(hw.memory.total_bytes)}
              </span>
            </div>
            <div className="hw-gpu">
              <h3>GPU</h3>
              <GpuPanel gpu={hw.gpu} />
            </div>
          </div>
        </section>
      )}

      {hwError && (
        <section className="card">
          <h2>Hardware</h2>
          <p className="error">{hwError}</p>
        </section>
      )}
    </div>
  );
}
