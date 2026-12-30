import { useEffect, useState } from "react";
import {
  connectTelemetry,
  decideRecommendation,
  fetchHealth,
  fetchHardware,
  recommend,
  runBenchmark,
  runProfile,
  verify,
  type BenchmarkResult,
  type HardwareResponse,
  type ProfileResult,
  type Recommendation,
  type TelemetrySample,
  type TelemetryStatus,
  type VerifyResult,
} from "./api/client";

type BackendStatus = "checking" | "online" | "offline";

function gb(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

function LiveTelemetry() {
  const [sample, setSample] = useState<TelemetrySample | null>(null);
  const [status, setStatus] = useState<TelemetryStatus>("connecting");

  useEffect(() => {
    const close = connectTelemetry(setSample, setStatus);
    return close;
  }, []);

  return (
    <section className="card">
      <h2>Live telemetry</h2>
      {status === "offline" && !sample && (
        <p className="error">
          Live telemetry not connected. Start the backend with:
          uvicorn app.main:app --port 8000
        </p>
      )}
      {sample && (
        <>
          <div className="hw">
            <div className="hw-row">
              <span>CPU</span>
              <span>
                {sample.cpu.utilization_pct != null
                  ? `${sample.cpu.utilization_pct.toFixed(0)}%`
                  : "n/a"}
              </span>
            </div>
            <div className="hw-row">
              <span>Memory</span>
              <span>
                {sample.memory.used_bytes != null &&
                sample.memory.total_bytes != null
                  ? `${gb(sample.memory.used_bytes)} of ${gb(sample.memory.total_bytes)}`
                  : "n/a"}
              </span>
            </div>
            <div className="hw-row">
              <span>Status</span>
              <span className={status === "live" ? "ok" : "muted"}>
                {status === "live" ? "live" : "reconnecting…"}
              </span>
            </div>
            <div className="hw-gpu">
              <h3>GPU</h3>
              <GpuPanel gpu={sample.gpu} />
            </div>
          </div>
          <p className="muted live-note">
            {status === "live"
              ? `Live · run ${sample.run_id.slice(0, 8)} · ${new Date(sample.ts * 1000).toLocaleTimeString()}`
              : "Live feed paused — reconnecting…"}
          </p>
        </>
      )}
    </section>
  );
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

function fmtSecs(v: number): string {
  return v < 0.001 ? `${(v * 1e6).toFixed(1)} µs` : `${(v * 1000).toFixed(1)} ms`;
}

function Pipeline() {
  const [device, setDevice] = useState<"cpu" | "gpu">("cpu");
  const [bench, setBench] = useState<BenchmarkResult | null>(null);
  const [benchGpu, setBenchGpu] = useState<BenchmarkResult | null>(null);
  const [profile, setProfile] = useState<ProfileResult | null>(null);
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [verification, setVerification] = useState<VerifyResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card">
      <h2>Pipeline</h2>

      <div className="hw-row">
        <span>
          Benchmark{" "}
          <select value={device} onChange={(e) => setDevice(e.target.value as "cpu" | "gpu")}>
            <option value="cpu">CPU</option>
            <option value="gpu">GPU (WSL)</option>
          </select>
        </span>
        <button
          onClick={() =>
            run(device, async () => {
              const result = await runBenchmark(512, 5, device);
              if (device === "gpu") setBenchGpu(result);
              else setBench(result);
            })
          }
        >
          {busy === device ? "running…" : `Run ${device.toUpperCase()}`}
        </button>
      </div>
      {(bench || benchGpu) && (
        <p className="live-note">
          {bench &&
            `CPU: median ${fmtSecs(bench.median_s!)} (mean ${fmtSecs(bench.mean_s!)})`}
          {benchGpu?.available === false
            ? `GPU: unavailable — ${benchGpu.reason}`
            : benchGpu &&
              `GPU (${benchGpu.gpu_name}): median ${fmtSecs(benchGpu.median_s!)} (mean ${fmtSecs(benchGpu.mean_s!)})`}
        </p>
      )}

      <div className="hw-row">
        <span>Profile workload</span>
        <button
          onClick={() =>
            run("profile", async () => {
              const p = await runProfile("matmul", { size: 512, iterations: 10 });
              setProfile(p);
              setRec(await recommend(p));
            })
          }
        >
          {busy === "profile" ? "profiling…" : "Run + recommend"}
        </button>
      </div>
      {profile && (
        <div>
          <p className="live-note">
            {profile.bottleneck} · CPU {profile.cpu.mean_pct.toFixed(0)}% mean · +
            {profile.memory.delta_rss_mb} MB RSS · {profile.evidence}
          </p>
          {rec && rec.status.toUpperCase() === "PENDING" && (
            <div className="hw-row">
              <span className="muted">{rec.title} — {rec.expected_effect}</span>
              <span>
                <button onClick={() => run("approve", async () => setRec(await decideRecommendation(rec.rec_id, "approve")))}>
                  Approve
                </button>{" "}
                <button onClick={() => run("reject", async () => setRec(await decideRecommendation(rec.rec_id, "reject")))}>
                  Reject
                </button>
              </span>
            </div>
          )}
          {rec && rec.status.toUpperCase() !== "PENDING" && (
            <p className="muted live-note">Recommendation {rec.rec_id} {rec.status}.</p>
          )}
        </div>
      )}

      <div className="hw-row">
        <span>Verify (same device, 2 runs)</span>
        <button
          onClick={() =>
            run("verify", async () => {
              const baseline = await runBenchmark(512, 5, "cpu");
              const optimized = await runBenchmark(512, 5, "cpu");
              setVerification(await verify(baseline, optimized));
            })
          }
        >
          {busy === "verify" ? "measuring…" : "Run"}
        </button>
      </div>
      {verification && (
        <p
          className={`live-note ${verification.verdict === "improved" ? "ok" : verification.verdict === "regressed" ? "error" : "muted"}`}
        >
          {verification.verdict}: {fmtSecs(verification.baseline_mean_s)} →{" "}
          {fmtSecs(verification.optimized_mean_s)} ({verification.delta_pct >= 0 ? "+" : ""}
          {verification.delta_pct.toFixed(1)}%)
        </p>
      )}

      {error && <p className="error">{error}</p>}
    </section>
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
          <p className="ok">FastAPI backend is reachable at http://127.0.0.1:8000</p>
        )}
        {status === "offline" && (
          <p className="error">
            Backend not reachable. Start it with: uvicorn app.main:app --port 8000
          </p>
        )}
      </section>

      <LiveTelemetry />

      <Pipeline />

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
