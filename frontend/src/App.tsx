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

function fmtSecs(v: number): string {
  return v < 0.001 ? `${(v * 1e6).toFixed(1)} µs` : `${(v * 1000).toFixed(1)} ms`;
}

/* ── top bar ──────────────────────────────────────── */
function TopBar({ backendStatus }: { backendStatus: BackendStatus }) {
  const dotClass =
    backendStatus === "online" ? "dot-ok" :
    backendStatus === "offline" ? "dot-error" : "dot-muted";
  const label =
    backendStatus === "online" ? "backend online" :
    backendStatus === "offline" ? "backend offline" : "connecting…";

  return (
    <div className="topbar">
      <div className="topbar-title">
        AIOP <span>· lab-bench-02</span>
      </div>
      <div className="topbar-right">
        <span>
          <span className={`dot ${dotClass}`} />{label}
        </span>
        <span>http://127.0.0.1:8000</span>
      </div>
    </div>
  );
}

/* ── bottom bar ───────────────────────────────────── */
function BotBar({ sample }: { sample: TelemetrySample | null }) {
  const cpu = sample?.cpu.utilization_pct;
  const gpuUtil = sample?.gpu.gpus?.[0]?.utilization_pct;
  const vram = sample?.gpu.gpus?.[0];

  return (
    <div className="botbar">
      <div className="botbar-group">
        <span className="botbar-item">
          <span className={`dot ${sample ? "dot-ok" : "dot-muted"}`} />
          {sample ? "scheduler live" : "no feed"}
        </span>
        {cpu != null && <span className="botbar-item">CPU <strong>{cpu.toFixed(0)}%</strong></span>}
        {gpuUtil != null && <span className="botbar-item">GPU <strong>{gpuUtil.toFixed(0)}%</strong></span>}
        {vram?.memory_used_mb != null && vram?.memory_total_mb != null && (
          <span className="botbar-item">VRAM <strong>{(vram.memory_used_mb / 1024).toFixed(1)} / {(vram.memory_total_mb / 1024).toFixed(1)} GB</strong></span>
        )}
      </div>
      <span className="botbar-item">
        {sample ? new Date(sample.ts * 1000).toLocaleTimeString() : "—"}
      </span>
    </div>
  );
}

/* ── live telemetry card ──────────────────────────── */
function LiveTelemetry() {
  const [sample, setSample] = useState<TelemetrySample | null>(null);
  const [status, setStatus] = useState<TelemetryStatus>("connecting");

  useEffect(() => {
    const close = connectTelemetry(setSample, setStatus);
    return close;
  }, []);

  return (
    <section className="card">
      <h2>Telemetry</h2>
      {status === "offline" && !sample && (
        <p className="error">
          No live feed. Start the backend with{" "}
          <code>python -m uvicorn app.main:app --port 8000</code>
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
                {sample.memory.used_bytes != null && sample.memory.total_bytes != null
                  ? `${gb(sample.memory.used_bytes)} / ${gb(sample.memory.total_bytes)}`
                  : "n/a"}
              </span>
            </div>
            <div className="hw-row">
              <span>Run</span>
              <span className={status === "live" ? "ok" : "muted"}>
                {status === "live" ? "live" : "reconnecting…"}
              </span>
            </div>
            <div className="hw-gpu">
              <h3>GPU</h3>
              <GpuPanel gpu={sample.gpu} />
            </div>
          </div>
          <p className="live-note">
            {status === "live"
              ? `live · run ${sample.run_id.slice(0, 8)} · ${new Date(sample.ts * 1000).toLocaleTimeString()}`
              : "paused — reconnecting…"}
          </p>
        </>
      )}
    </section>
  );
}

function GpuPanel({ gpu }: { gpu: HardwareResponse["gpu"] }) {
  if (!gpu.available) {
    return <p className="muted">No NVIDIA GPU detected.</p>;
  }
  return (
    <div>
      {gpu.driver_version && <p className="muted">driver {gpu.driver_version}</p>}
      {gpu.gpus.map((g, i) => (
        <div key={i} className="gpu">
          <strong>{g.name}</strong>
          <dl>
            <div><dt>VRAM</dt><dd>
              {g.memory_used_mb != null && g.memory_total_mb != null
                ? `${g.memory_used_mb} / ${g.memory_total_mb} MB` : "n/a"}
            </dd></div>
            <div><dt>Util</dt><dd>
              {g.utilization_pct != null ? `${g.utilization_pct}%` : "n/a"}
            </dd></div>
            <div><dt>Temp</dt><dd>
              {g.temperature_c != null ? `${g.temperature_c} °C` : "n/a"}
            </dd></div>
          </dl>
        </div>
      ))}
    </div>
  );
}

/* ── pipeline card ────────────────────────────────── */
function BenchmarkCard() {
  const [device, setDevice] = useState<"cpu" | "gpu">("cpu");
  const [bench, setBench] = useState<BenchmarkResult | null>(null);
  const [benchGpu, setBenchGpu] = useState<BenchmarkResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runDevice(dev: "cpu" | "gpu") {
    setBusy(dev);
    setError(null);
    try {
      const result = await runBenchmark(512, 5, dev);
      if (dev === "gpu") setBenchGpu(result);
      else setBench(result);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setBusy(null);
    }
  }

  const activeBench = device === "gpu" ? benchGpu : bench;
  const activeErr = activeBench?.available === false ? activeBench.reason : null;

  return (
    <section className="card">
      <h2>Benchmark</h2>
      <div className="pipe-row">
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <span className="pipe-label" style={{ marginBottom: 0 }}>device</span>
          <select value={device} onChange={(e) => setDevice(e.target.value as "cpu" | "gpu")}>
            <option value="cpu">CPU</option>
            <option value="gpu">GPU (WSL)</option>
          </select>
        </div>
        <button className="primary" disabled={busy !== null} onClick={() => runDevice(device)}>
          {busy === device ? "running…" : `run ${device.toUpperCase()}`}
        </button>
      </div>
      {activeErr && <p className="error live-note">{activeErr}</p>}
      {error && <p className="error live-note">{error}</p>}
      {activeBench && activeBench.available !== false && (
        <dl className="result-grid">
          <div className="stat"><dt>median</dt><dd>{fmtSecs(activeBench.median_s!)}</dd></div>
          <div className="stat"><dt>mean</dt><dd>{fmtSecs(activeBench.mean_s!)}</dd></div>
          <div className="stat"><dt>min</dt><dd>{activeBench.min_s != null ? fmtSecs(activeBench.min_s) : "n/a"}</dd></div>
          <div className="stat"><dt>max</dt><dd>{activeBench.max_s != null ? fmtSecs(activeBench.max_s) : "n/a"}</dd></div>
          {activeBench.gpu_name && (
            <div className="stat"><dt>gpu</dt><dd>{activeBench.gpu_name}</dd></div>
          )}
        </dl>
      )}
    </section>
  );
}

function ProfileCard() {
  const [profile, setProfile] = useState<ProfileResult | null>(null);
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runProfileAndRecommend() {
    setBusy(true);
    setError(null);
    try {
      const p = await runProfile("matmul", { size: 512, iterations: 10 });
      setProfile(p);
      setRec(await recommend(p));
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  async function decide(action: "approve" | "reject") {
    if (!rec) return;
    setBusy(true);
    try {
      setRec(await decideRecommendation(rec.rec_id, action));
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Profile + Recommend</h2>
      <div className="pipe-row">
        <span className="pipe-label" style={{ marginBottom: 0 }}>matmul 512 × 10 iters</span>
        <button className="primary" disabled={busy} onClick={runProfileAndRecommend}>
          {busy ? "profiling…" : "run"}
        </button>
      </div>
      {error && <p className="error live-note">{error}</p>}
      {profile && (
        <div className="live-note" style={{ marginTop: "8px" }}>
          <div>{profile.bottleneck}</div>
          <div>
            cpu {profile.cpu.mean_pct.toFixed(0)}% mean · +{profile.memory.delta_rss_mb} MB RSS ·{" "}
            {profile.evidence}
          </div>
        </div>
      )}
      {rec && rec.status.toUpperCase() === "PENDING" && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginTop: "10px" }}>
          <div className="live-note" style={{ margin: 0 }}>
            {rec.title} — {rec.expected_effect}
          </div>
          <div style={{ display: "flex", gap: "6px" }}>
            <button onClick={() => decide("approve")} disabled={busy}>approve</button>
            <button onClick={() => decide("reject")} disabled={busy}>reject</button>
          </div>
        </div>
      )}
      {rec && rec.status.toUpperCase() !== "PENDING" && (
        <p className="muted live-note" style={{ marginTop: "8px" }}>
          {rec.rec_id} · {rec.status}
        </p>
      )}
    </section>
  );
}

function VerifyCard() {
  const [verification, setVerification] = useState<VerifyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runVerify() {
    setBusy(true);
    setError(null);
    try {
      const baseline = await runBenchmark(512, 5, "cpu");
      const optimized = await runBenchmark(512, 5, "cpu");
      setVerification(await verify(baseline, optimized));
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  const cls =
    verification?.verdict === "improved" ? "ok" :
    verification?.verdict === "regressed" ? "error" : "muted";

  return (
    <section className="card">
      <h2>Verify · baseline vs optimized (CPU × 2)</h2>
      <div className="pipe-row">
        <span className="pipe-label" style={{ marginBottom: 0 }}>2 runs, same device</span>
        <button className="primary" disabled={busy} onClick={runVerify}>
          {busy ? "measuring…" : "run"}
        </button>
      </div>
      {error && <p className="error live-note">{error}</p>}
      {verification && (
        <p className={`live-note ${cls}`}>
          {verification.verdict}: {fmtSecs(verification.baseline_mean_s)} →{" "}
          {fmtSecs(verification.optimized_mean_s)}{" "}
          ({verification.delta_pct >= 0 ? "+" : ""}{verification.delta_pct.toFixed(1)}%)
        </p>
      )}
    </section>
  );
}

/* ── hardware card ────────────────────────────────── */
function HardwareCard() {
  const [hw, setHw] = useState<HardwareResponse | null>(null);
  const [hwError, setHwError] = useState<string | null>(null);

  useEffect(() => {
    fetchHardware().then(setHw).catch((e) => setHwError(String(e.message ?? e)));
  }, []);

  if (hwError) return (
    <section className="card">
      <h2>Hardware</h2>
      <p className="error">{hwError}</p>
    </section>
  );

  if (!hw) return null;

  return (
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
  );
}

/* ── main ─────────────────────────────────────────── */
export default function App() {
  const [status, setStatus] = useState<BackendStatus>("checking");
  const [sample, setSample] = useState<TelemetrySample | null>(null);

  useEffect(() => {
    fetchHealth()
      .then(() => setStatus("online"))
      .catch(() => setStatus("offline"));

    const close = connectTelemetry(setSample, () => {});
    return close;
  }, []);

  return (
    <>
      <TopBar backendStatus={status} />

      <div className="app">
        <section className="card">
          <h2>Backend status</h2>
          {status === "checking" && <p className="muted">checking connection…</p>}
          {status === "online" && <p className="ok">reachable at http://127.0.0.1:8000</p>}
          {status === "offline" && (
            <p className="error">
              unreachable — start with <code>python -m uvicorn app.main:app --port 8000</code>
            </p>
          )}
        </section>

        <LiveTelemetry />
        <BenchmarkCard />
        <ProfileCard />
        <VerifyCard />
        <HardwareCard />
      </div>

      <BotBar sample={sample} />
    </>
  );
}
