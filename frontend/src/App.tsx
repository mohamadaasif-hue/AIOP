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

/* ── sample data (panels the backend does not back) ── */
const WORKLOADS = [
  { name: "bert-base-qa", sel: true, p: "P0", n: "9/14" },
  { name: "grass-pose-net", p: "P1" },
  { name: "yolov8n-det", p: "P0" },
  { name: "depth-anything-s", p: "P2" },
  { name: "orb-slam-frontend", p: "P3" },
  { name: "pointillars-11dar", p: "P1" },
  { name: "whisper-small", p: "P0" },
  { name: "resnet50-im18", p: "P2" },
  { name: "sdxi-turbo-512", p: "P1" },
];
const CONFIGS = [
  { name: "gpu-fp16-b8", v: 0.91 },
  { name: "gpu-fp16-bb", v: 0.08 },
  { name: "gpu-fp16-bb", v: 0.74 },
  { name: "gpu-int8-b1", v: 0.52 },
  { name: "cpu-fp32-b1", v: 0.41 },
  { name: "cpu-fp16-bt", v: 0.31 },
];
const RUNS = [
  { run: "04", cfg: "gpu-fp16-b8", dev: "GPU0", batch: 8, prec: "fp16", p50: 88.3, p95: 121.0, p99: 140.2, thr: 11.3, vram: 4120, f1: 0.972, delta: "+18%", tone: "ok" },
  { run: "03", cfg: "gpu-int8-b1", dev: "GPU0", batch: 4, prec: "int8", p50: 131.5, p95: 202.4, p99: 244.1, thr: 7.4, vram: 2980, f1: 0.941, delta: "-39%", tone: "error" },
  { run: "02", cfg: "cpu-fp32-b1", dev: "CPU", batch: 1, prec: "fp32", p50: 214.0, p95: 331.2, p99: 388.0, thr: 4.6, vram: 0, f1: 0.980, delta: "-47%", tone: "error" },
  { run: "01", cfg: "gpu-fp16-b8", dev: "GPU0", batch: 8, prec: "fp16", p50: 89.1, p95: 124.5, p99: 143.7, thr: 11.1, vram: 4105, f1: 0.969, delta: "+16%", tone: "ok" },
];
const LOG = [
  "19:41:52  gpu-fp16-b8   run 04  START     device=GPU0 batch=8 prec=fp16",
  "19:41:58  gpu-fp16-b8   run 04  BENCH     p50=88.3ms p95=121.0ms thr=11.3/s",
  "19:42:01  gpu-fp16-b8   run 04  SCORE     0.91  (baseline 0.76, +18%)",
  "19:42:02  gpu-fp16-b8   run 04  ADOPT     promoted to config · v37",
  "19:42:04  scheduler     queue=6 executing=4 hit-rate=0.83",
];
const GANTT = [
  { label: "CPU 0", spans: [[0, 18], [22, 38]] },
  { label: "CPU 1", spans: [[4, 30]] },
  { label: "GPU S1", spans: [[2, 40]] },
  { label: "GPU S2", spans: [[10, 24], [30, 40]] },
  { label: "GPU S3", spans: [[14, 36]] },
];
const SCORER = [
  { k: "Latency vs SLA", w: -0.2, v: 0.37 },
  { k: "Throughput", w: -0.25, v: 0.379 },
  { k: "Quality (F1)", w: -0.2, v: 0.2 },
  { k: "VRAM", w: 0.0, v: 0.09 },
  { k: "F1 base", w: -0.1, v: 0.975 },
];
const HISTORY = [
  { run: "01", v: 88.4, note: "Within baseline" },
  { run: "02", v: 89.1, note: "" },
  { run: "03", v: 87.9, note: "" },
  { run: "04", v: 88.3, note: "Config adopted" },
];

/* ── top menu bar ─────────────────────────────────── */
function TopBar({ status }: { status: BackendStatus }) {
  const dot = status === "online" ? "dot-ok" : status === "offline" ? "dot-error" : "dot-muted";
  const label = status === "online" ? "backend online" : status === "offline" ? "backend offline" : "connecting…";
  const menus = ["File", "Edit", "View", "Workload", "Schedule", "Benchmark", "Tools", "Window", "Help"];
  return (
    <header className="topbar">
      <div className="topbar-brand">
        <span className="topbar-logo">G1P</span>
        <span className="topbar-name">ROBOFLOW</span>
        <nav className="topbar-menu">
          {menus.map((m) => (
            <span key={m} className={m === "Workload" ? "active" : ""}>{m}</span>
          ))}
        </nav>
      </div>
      <div className="topbar-right">
        <span className="topbar-lab">lab-bench-02</span>
        <span className="topbar-qna">bert-base-qa · qna</span>
        <span className="topbar-status"><span className={`dot ${dot}`} />{label}</span>
      </div>
    </header>
  );
}

/* ── left sidebar ─────────────────────────────────── */
function Sidebar({ hw, sample }: { hw: HardwareResponse | null; sample: TelemetrySample | null }) {
  const cpu = sample?.cpu.utilization_pct ?? null;
  const g0 = sample?.gpu.gpus?.[0];
  const memUsed = sample?.memory.used_bytes;
  const memTotal = sample?.memory.total_bytes;

  return (
    <aside className="sidebar">
      <div className="side-block">
        <div className="side-h">WORKLOADS</div>
        <ul className="workloads">
          {WORKLOADS.map((w) => (
            <li key={w.name} className={w.sel ? "sel" : ""}>
              <span className="wl-prio">{w.p}</span>
              <span className="wl-name">{w.name}</span>
              {w.n && <span className="wl-count">{w.n}</span>}
            </li>
          ))}
        </ul>
      </div>

      <div className="side-block side-chips">
        <span className="chip">FILTERS · 5</span>
        <span className="chip">LANGUAGES · 2</span>
        <span className="chip">BATCH · 2</span>
      </div>

      <div className="side-block">
        <div className="side-h">CONFIGURATIONS · BERT-BASE-QA</div>
        <ul className="configs">
          {CONFIGS.map((c, i) => (
            <li key={i}>
              <div className="cfg-top">
                <span>{c.name}</span>
                <span className="cfg-val">{c.v.toFixed(2)}</span>
              </div>
              <div className="bar"><i style={{ width: `${c.v * 100}%` }} className={c.v >= 0.5 ? "bar-ok" : ""} /></div>
            </li>
          ))}
        </ul>
      </div>

      <div className="side-block">
        <div className="side-h">QUEUE · 6</div>
        <ul className="queue">
          <li>gpu-fp16-b8 · run 05</li>
          <li>gpu-int8-b1 · run 06</li>
          <li>cpu-fp32-b1 · run 07</li>
          <li className="muted">+3 waiting</li>
        </ul>
      </div>

      <div className="side-block">
        <div className="side-h">DEVICES</div>
        <div className="dev-row"><span>CPU</span><span>{cpu != null ? `${cpu.toFixed(0)}%` : "—"}</span></div>
        <div className="dev-row">
          <span>RAM</span>
          <span>{memUsed != null && memTotal != null ? `${gb(memUsed)} / ${gb(memTotal)}` : "—"}</span>
        </div>
        <div className="dev-row"><span>GPU</span><span>{g0?.utilization_pct != null ? `${g0.utilization_pct.toFixed(0)}%` : "—"}</span></div>
        <div className="dev-row">
          <span>VRAM</span>
          <span>{g0?.memory_used_mb != null && g0?.memory_total_mb != null ? `${(g0.memory_used_mb / 1024).toFixed(1)} / ${(g0.memory_total_mb / 1024).toFixed(1)} GB` : "—"}</span>
        </div>
        <p className="muted side-foot">
          {hw
            ? `${hw.cpu.model} · ${hw.gpu.available ? hw.gpu.gpus.map((g) => g.name).join(", ") : "no GPU"}`
            : "loading devices…"}
        </p>
      </div>
    </aside>
  );
}

/* ── charts (sample, inline SVG) ───────────────────── */
function LatencyChart() {
  const pts = [120, 118, 112, 104, 98, 92, 88.3];
  const sla = 120;
  const W = 260, H = 90, pad = 6;
  const xs = (i: number) => pad + (i / (pts.length - 1)) * (W - 2 * pad);
  const ys = (v: number) => H - pad - ((v - 80) / (140 - 80)) * (H - 2 * pad);
  const line = pts.map((v, i) => `${i === 0 ? "M" : "L"}${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join(" ");
  return (
    <div className="chart">
      <div className="chart-h">Latency vs batch size <span className="muted">SLA 120 ms</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" preserveAspectRatio="none">
        <line x1={pad} y1={ys(sla)} x2={W - pad} y2={ys(sla)} className="sla" />
        <polyline points={line} className="lat-line" />
        {pts.map((v, i) => (
          <circle key={i} cx={xs(i)} cy={ys(v)} r="2.2" className="lat-dot" />
        ))}
      </svg>
      <div className="chart-axis"><span>1</span><span>2</span><span>4</span><span>8</span><span>16</span></div>
    </div>
  );
}
function ThroughputChart() {
  const bars = [4.2, 6.1, 9.2, 11.3, 10.8];
  const W = 260, H = 90, pad = 6;
  const max = 14;
  const bw = (W - 2 * pad) / bars.length;
  return (
    <div className="chart">
      <div className="chart-h">Throughput vs batch size <span className="muted">req/s</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" preserveAspectRatio="none">
        {bars.map((v, i) => {
          const h = (v / max) * (H - 2 * pad);
          const x = pad + i * bw + bw * 0.18;
          const y = H - pad - h;
          return <rect key={i} x={x} y={y} width={bw * 0.64} height={h} className={i === 3 ? "bar-t hot" : "bar-t"} />;
        })}
      </svg>
      <div className="chart-axis"><span>1</span><span>2</span><span>4</span><span>8</span><span>16</span></div>
    </div>
  );
}

/* ── benchmark runs table (sample) ─────────────────── */
function RunsTable() {
  return (
    <div className="card">
      <h2>BENCHMARK RUNS · BERT-BASE-QA</h2>
      <table className="tbl">
        <thead>
          <tr>
            <th>Run</th><th>Configuration</th><th>Device</th><th>Batch</th><th>Prec</th>
            <th className="num">p50 ms</th><th className="num">p95 ms</th><th className="num">p99 ms</th>
            <th className="num">Thr/s</th><th className="num">VRAM MB</th><th className="num">F1(Δ)</th><th className="num">vs base</th>
          </tr>
        </thead>
        <tbody>
          {RUNS.map((r) => (
            <tr key={r.run}>
              <td>{r.run}</td><td>{r.cfg}</td><td>{r.dev}</td><td>{r.batch}</td><td>{r.prec}</td>
              <td className="num">{r.p50.toFixed(1)}</td>
              <td className="num">{r.p95.toFixed(1)}</td>
              <td className="num">{r.p99.toFixed(1)}</td>
              <td className="num">{r.thr.toFixed(1)}</td>
              <td className="num">{r.vram ? r.vram.toLocaleString() : "—"}</td>
              <td className="num">{r.f1.toFixed(3)}</td>
              <td className={`num ${r.tone}`}>{r.delta}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── execution log + scheduler gantt (sample) ─────── */
function LogAndGantt() {
  const [tab, setTab] = useState<"log" | "gantt" | "diag" | "prob">("log");
  return (
    <div className="card">
      <div className="subtabs">
        {([["log", "Execution log"], ["gantt", "Scheduler timeline"], ["diag", "Diagnostics"], ["prob", "Problems · 2"]] as const).map(([k, l]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === "log" && (
        <pre className="log">{LOG.join("\n")}</pre>
      )}
      {tab === "gantt" && (
        <div className="gantt">
          {GANTT.map((row) => (
            <div className="gantt-row" key={row.label}>
              <span className="gantt-label">{row.label}</span>
              <div className="gantt-track">
                {row.spans.map(([a, b], i) => (
                  <i key={i} style={{ left: `${a}%`, width: `${b - a}%` }} />
                ))}
              </div>
            </div>
          ))}
          <div className="gantt-row"><span className="gantt-label">0s</span><div className="gantt-track"><span className="gantt-tick">40s window</span></div></div>
        </div>
      )}
      {tab === "diag" && <p className="muted">diagnostics: p95 within 15% of p50 · no thermal throttle · 2 VRAM fragmentation events</p>}
      {tab === "prob" && (
        <ul className="queue">
          <li className="warn">int8 batch=4 drops F1 0.031 below baseline</li>
          <li className="warn">cpu-fp32-b1 p95 exceeds SLA by 176 ms</li>
        </ul>
      )}
    </div>
  );
}

/* ── right inspector (sample) ─────────────────────── */
function Inspector() {
  return (
    <aside className="inspector">
      <div className="card inspect-card">
        <h2>INSPECTOR · R-2041</h2>
        <div className="dev-row"><span>DEVICE</span><span>GPU 0 · fp16</span></div>
        <div className="dev-row"><span>BATCH</span><span>8</span></div>
        <div className="dev-row"><span>PREC</span><span>fp16</span></div>
        <div className="dev-row"><span>VRAM</span><span>4.12 GB</span></div>
      </div>

      <div className="card inspect-card">
        <h2>SCORER DECISION <span className="score">0.91</span></h2>
        {SCORER.map((s) => (
          <div className="score-row" key={s.k}>
            <div className="score-top"><span>{s.k}</span><span className="muted">{s.w >= 0 ? "+" : ""}{s.w.toFixed(2)} · {s.v.toFixed(3)}</span></div>
            <div className="bar"><i style={{ width: `${s.v * 100}%` }} className={s.v >= 0.5 ? "bar-ok" : ""} /></div>
          </div>
        ))}
      </div>

      <div className="card inspect-card">
        <h2>REGRESSION DETECTOR <span className="score">CUSUM</span></h2>
        <Cusum />
        <p className="muted">ALARM 19:08 · limit 3.2 · current 2.1</p>
      </div>

      <div className="card inspect-card">
        <h2>HISTORY · GPU-FP16-B8</h2>
        <ul className="history">
          {HISTORY.map((h) => (
            <li key={h.run}>
              <span>run {h.run}</span>
              <span className="num">{h.v.toFixed(1)}</span>
              <span className={`note ${h.note ? "ok" : ""}`}>{h.note || "·"}</span>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
function Cusum() {
  const pts = "0,40 30,38 60,35 90,33 120,20 150,18 180,22 210,30 240,34";
  const W = 240, H = 56;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="cusum" preserveAspectRatio="none">
      <line x1={0} y1={16} x2={W} y2={16} className="sla" />
      <polyline points={pts} className="cusum-line" />
    </svg>
  );
}

/* ── live telemetry card (presentational) ─────────── */
function TelemetryCard({ sample, status }: { sample: TelemetrySample | null; status: TelemetryStatus }) {
  return (
    <section className="card">
      <h2>Telemetry</h2>
      {status === "offline" && !sample && (
        <p className="error">No live feed. Start the backend with <code>python -m uvicorn app.main:app --port 8000</code></p>
      )}
      {sample && (
        <>
          <div className="hw-row"><span>CPU</span><span>{sample.cpu.utilization_pct != null ? `${sample.cpu.utilization_pct.toFixed(0)}%` : "n/a"}</span></div>
          <div className="hw-row"><span>Memory</span><span>{sample.memory.used_bytes != null && sample.memory.total_bytes != null ? `${gb(sample.memory.used_bytes)} / ${gb(sample.memory.total_bytes)}` : "n/a"}</span></div>
          <div className="hw-row"><span>Run</span><span className={status === "live" ? "ok" : "muted"}>{status === "live" ? "live" : "reconnecting…"}</span></div>
          <GpuPanel gpu={sample.gpu} />
          <p className="live-note">
            {status === "live" ? `live · run ${sample.run_id.slice(0, 8)} · ${new Date(sample.ts * 1000).toLocaleTimeString()}` : "paused — reconnecting…"}
          </p>
        </>
      )}
    </section>
  );
}

function GpuPanel({ gpu }: { gpu: HardwareResponse["gpu"] }) {
  if (!gpu.available) return <p className="muted">No NVIDIA GPU detected.</p>;
  return (
    <div className="hw-gpu">
      <h3>GPU</h3>
      {gpu.driver_version && <p className="muted">driver {gpu.driver_version}</p>}
      {gpu.gpus.map((g, i) => (
        <div key={i} className="gpu">
          <strong>{g.name}</strong>
          <dl>
            <div><dt>VRAM</dt><dd>{g.memory_used_mb != null && g.memory_total_mb != null ? `${g.memory_used_mb} / ${g.memory_total_mb} MB` : "n/a"}</dd></div>
            <div><dt>Util</dt><dd>{g.utilization_pct != null ? `${g.utilization_pct}%` : "n/a"}</dd></div>
            <div><dt>Temp</dt><dd>{g.temperature_c != null ? `${g.temperature_c} °C` : "n/a"}</dd></div>
          </dl>
        </div>
      ))}
    </div>
  );
}

/* ── benchmark card (real) ─────────────────────────── */
function BenchmarkCard() {
  const [device, setDevice] = useState<"cpu" | "gpu">("cpu");
  const [bench, setBench] = useState<BenchmarkResult | null>(null);
  const [benchGpu, setBenchGpu] = useState<BenchmarkResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runDevice(dev: "cpu" | "gpu") {
    setBusy(dev); setError(null);
    try {
      const result = await runBenchmark(512, 5, dev);
      if (dev === "gpu") setBenchGpu(result); else setBench(result);
    } catch (e) { setError(String((e as Error).message ?? e)); }
    finally { setBusy(null); }
  }

  const activeBench = device === "gpu" ? benchGpu : bench;
  const activeErr = activeBench?.available === false ? activeBench.reason : null;

  return (
    <section className="card">
      <h2>Benchmark</h2>
      <div className="pipe-row">
        <div className="pipe-pick"><span className="pipe-label">device</span>
          <select value={device} onChange={(e) => setDevice(e.target.value as "cpu" | "gpu")}>
            <option value="cpu">CPU</option><option value="gpu">GPU (WSL)</option>
          </select>
        </div>
        <button className="primary" disabled={busy !== null} onClick={() => runDevice(device)}>{busy === device ? "running…" : `run ${device.toUpperCase()}`}</button>
      </div>
      {activeErr && <p className="error live-note">{activeErr}</p>}
      {error && <p className="error live-note">{error}</p>}
      {activeBench && activeBench.available !== false && (
        <dl className="result-grid">
          <div className="stat"><dt>median</dt><dd>{fmtSecs(activeBench.median_s!)}</dd></div>
          <div className="stat"><dt>mean</dt><dd>{fmtSecs(activeBench.mean_s!)}</dd></div>
          <div className="stat"><dt>min</dt><dd>{activeBench.min_s != null ? fmtSecs(activeBench.min_s) : "n/a"}</dd></div>
          <div className="stat"><dt>max</dt><dd>{activeBench.max_s != null ? fmtSecs(activeBench.max_s) : "n/a"}</dd></div>
          {activeBench.gpu_name && <div className="stat"><dt>gpu</dt><dd>{activeBench.gpu_name}</dd></div>}
        </dl>
      )}
    </section>
  );
}

/* ── profile + recommend card (real) ──────────────── */
function ProfileCard() {
  const [profile, setProfile] = useState<ProfileResult | null>(null);
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runProfileAndRecommend() {
    setBusy(true); setError(null);
    try {
      const p = await runProfile("matmul", { size: 512, iterations: 10 });
      setProfile(p); setRec(await recommend(p));
    } catch (e) { setError(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  }
  async function decide(action: "approve" | "reject") {
    if (!rec) return; setBusy(true);
    try { setRec(await decideRecommendation(rec.rec_id, action)); }
    catch (e) { setError(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  }

  return (
    <section className="card">
      <h2>Profile + Recommend</h2>
      <div className="pipe-row">
        <span className="pipe-label">matmul 512 × 10 iters</span>
        <button className="primary" disabled={busy} onClick={runProfileAndRecommend}>{busy ? "profiling…" : "run"}</button>
      </div>
      {error && <p className="error live-note">{error}</p>}
      {profile && (
        <div className="live-note" style={{ marginTop: 8 }}>
          <div>{profile.bottleneck}</div>
          <div>cpu {profile.cpu.mean_pct.toFixed(0)}% mean · +{profile.memory.delta_rss_mb} MB RSS · {profile.evidence}</div>
        </div>
      )}
      {rec && rec.status.toUpperCase() === "PENDING" && (
        <div className="rec-row">
          <div className="live-note">{rec.title} — {rec.expected_effect}</div>
          <div className="rec-actions">
            <button onClick={() => decide("approve")} disabled={busy}>approve</button>
            <button onClick={() => decide("reject")} disabled={busy}>reject</button>
          </div>
        </div>
      )}
      {rec && rec.status.toUpperCase() !== "PENDING" && (
        <p className="muted live-note" style={{ marginTop: 8 }}>{rec.rec_id} · {rec.status}</p>
      )}
    </section>
  );
}

/* ── verify card (real) ───────────────────────────── */
function VerifyCard() {
  const [verification, setVerification] = useState<VerifyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runVerify() {
    setBusy(true); setError(null);
    try {
      const baseline = await runBenchmark(512, 5, "cpu");
      const optimized = await runBenchmark(512, 5, "cpu");
      setVerification(await verify(baseline, optimized));
    } catch (e) { setError(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  }
  const cls = verification?.verdict === "improved" ? "ok" : verification?.verdict === "regressed" ? "error" : "muted";

  return (
    <section className="card">
      <h2>Verify · baseline vs optimized (CPU × 2)</h2>
      <div className="pipe-row">
        <span className="pipe-label">2 runs, same device</span>
        <button className="primary" disabled={busy} onClick={runVerify}>{busy ? "measuring…" : "run"}</button>
      </div>
      {error && <p className="error live-note">{error}</p>}
      {verification && (
        <p className={`live-note ${cls}`}>
          {verification.verdict}: {fmtSecs(verification.baseline_mean_s)} → {fmtSecs(verification.optimized_mean_s)} ({verification.delta_pct >= 0 ? "+" : ""}{verification.delta_pct.toFixed(1)}%)
        </p>
      )}
    </section>
  );
}

/* ── hardware panel (real, data passed in) ────────── */
function HardwarePanel({ hw, hwError }: { hw: HardwareResponse | null; hwError: string | null }) {
  if (hwError) return (
    <section className="card"><h2>Hardware</h2><p className="error">{hwError}</p></section>
  );
  if (!hw) return null;
  return (
    <section className="card">
      <h2>Hardware</h2>
      <div className="hw-row"><span>CPU</span><span>{hw.cpu.model} · {hw.cpu.logical_cores} threads{hw.cpu.current_freq_mhz != null ? ` @ ${Math.round(hw.cpu.current_freq_mhz / 1000 * 10) / 10} GHz` : ""}</span></div>
      <div className="hw-row"><span>Memory</span><span>{Math.round((hw.memory.available_bytes / hw.memory.total_bytes) * 100)}% free of {gb(hw.memory.total_bytes)}</span></div>
      <GpuPanel gpu={hw.gpu} />
    </section>
  );
}

/* ── bottom status bar ────────────────────────────── */
function BotBar({ sample, backendStatus }: { sample: TelemetrySample | null; backendStatus: BackendStatus }) {
  const cpu = sample?.cpu.utilization_pct;
  const g0 = sample?.gpu.gpus?.[0];
  return (
    <div className="botbar">
      <div className="botbar-group">
        <span className="botbar-item"><span className={`dot ${backendStatus === "online" ? "dot-ok" : "dot-muted"}`} />scheduler running</span>
        <span className="botbar-item">queue 6 · executing 4</span>
        <span className="botbar-item">scorer v37 · hit-rate 0.83</span>
        <span className="botbar-item warn">2 problems</span>
      </div>
      <div className="botbar-group">
        {cpu != null && <span className="botbar-item">CPU <strong>{cpu.toFixed(0)}%</strong></span>}
        {g0?.utilization_pct != null && <span className="botbar-item">GPU <strong>{g0.utilization_pct.toFixed(0)}%</strong></span>}
        {g0?.memory_used_mb != null && g0?.memory_total_mb != null && (
          <span className="botbar-item">VRAM <strong>{(g0.memory_used_mb / 1024).toFixed(1)} / {(g0.memory_total_mb / 1024).toFixed(1)} GB</strong></span>
        )}
        <span className="botbar-item">{sample ? new Date(sample.ts * 1000).toLocaleTimeString() : "—"}</span>
      </div>
    </div>
  );
}

/* ── main ─────────────────────────────────────────── */
export default function App() {
  const [status, setStatus] = useState<BackendStatus>("checking");
  const [sample, setSample] = useState<TelemetrySample | null>(null);
  const [tStatus, setTStatus] = useState<TelemetryStatus>("connecting");
  const [hw, setHw] = useState<HardwareResponse | null>(null);
  const [hwError, setHwError] = useState<string | null>(null);

  useEffect(() => {
    fetchHealth().then(() => setStatus("online")).catch(() => setStatus("offline"));
    fetchHardware().then(setHw).catch((e) => setHwError(String(e.message ?? e)));
    const close = connectTelemetry(setSample, setTStatus);
    return close;
  }, []);

  return (
    <>
      <TopBar status={status} />
      <div className="ws">
        <Sidebar hw={hw} sample={sample} />
        <main className="main">
          <div className="main-tabs">
            {["bert-base-qa", "Compare", "Schedule", "Config matrix", "scorer v37.json"].map((t, i) => (
              <span key={t} className={i === 0 ? "tab on" : "tab"}>{t}</span>
            ))}
          </div>
          <div className="main-actions">
            <button className="primary">Export CSV</button>
            <button>Pin as baseline</button>
            <span className="main-badge">scorer v37 · F1 0.91 · 2 configs</span>
          </div>
          <div className="charts-row">
            <LatencyChart />
            <ThroughputChart />
          </div>
          <RunsTable />
          <LogAndGantt />

          <div className="pipe-heading">PIPELINE · LIVE BACKEND</div>
          <section className="card">
            <h2>Backend status</h2>
            {status === "checking" && <p className="muted">checking connection…</p>}
            {status === "online" && <p className="ok">reachable at http://127.0.0.1:8000</p>}
            {status === "offline" && <p className="error">unreachable — start with <code>python -m uvicorn app.main:app --port 8000</code></p>}
          </section>
          <div className="pipe-grid">
            <TelemetryCard sample={sample} status={tStatus} />
            <BenchmarkCard />
            <ProfileCard />
            <VerifyCard />
            <HardwarePanel hw={hw} hwError={hwError} />
          </div>
        </main>
        <Inspector />
      </div>
      <BotBar sample={sample} backendStatus={status} />
    </>
  );
}
