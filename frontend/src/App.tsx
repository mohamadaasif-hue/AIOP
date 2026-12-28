import { useEffect, useState } from "react";
import { fetchHealth } from "./api/client";

type BackendStatus = "checking" | "online" | "offline";

export default function App() {
  const [status, setStatus] = useState<BackendStatus>("checking");

  useEffect(() => {
    fetchHealth()
      .then(() => setStatus("online"))
      .catch(() => setStatus("offline"));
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
    </div>
  );
}
