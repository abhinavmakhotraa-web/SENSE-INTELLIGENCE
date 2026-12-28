import { useState } from "react";
import { AlertCircle, RefreshCw, ShieldAlert } from "lucide-react";
import { api } from "../lib/api";
import type { AnomalyRun, AuthSession } from "../lib/api";

type Props = { session: AuthSession };

export default function AnomalyDetection({ session }: Props) {
  const organizationId = session.organizations[0]?.id;
  const [resource, setResource] = useState("all");
  const [run, setRun] = useState<AnomalyRun | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function analyze() {
    if (!organizationId) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.runAnomaly(session.access_token, organizationId, resource === "all" ? null : resource);
      setRun(result);
      window.dispatchEvent(new CustomEvent("sense-motion-event", { detail: { type: "anomaly" } }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Anomaly analysis could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="data-page">
      <div className="section-heading"><div><span className="section-kicker">UNUSUAL RESOURCE PATTERNS</span><h2>Anomaly detection</h2></div></div>
      <div className="data-intro glass-panel"><div className="data-intro-icon"><ShieldAlert size={22} /></div><div><h3>Find unusual measured observations</h3><p>Isolation Forest evaluates eligible facility, resource and unit groups independently. Findings are review signals, not proof of equipment failure or a specific cause.</p></div></div>
      <div className="upload-panel glass-panel">
        <div className="upload-heading"><div><span className="section-kicker">ANALYSIS CONFIGURATION</span><h3>Run anomaly analysis</h3></div><span className="upload-limit">Minimum 30 observations per group</span></div>
        <div className="forecast-fields analytics-fields"><label>Resource filter<select value={resource} onChange={event => setResource(event.target.value)}><option value="all">All resources</option><option value="electricity">Electricity</option><option value="water">Water</option><option value="fuel">Fuel</option></select></label></div>
        <p className="forecast-hint">Only uploaded or user-entered records are analyzed. Groups with insufficient history are skipped. Results are saved to the analysis history.</p>
        <button className="primary-button upload-action" disabled={busy} onClick={analyze}>{busy ? <><RefreshCw size={15} className="spin" /> Analyzing...</> : <><ShieldAlert size={15} /> Run analysis</>}</button>
        {error && <div className="import-error" role="alert"><AlertCircle size={17} />{error}</div>}
      </div>
      {run && <div className="data-guidance glass-panel">
        <div className="result-title"><ShieldAlert size={18} /><strong>Analysis {run.status.replaceAll("_", " ")}</strong></div>
        <div className="result-stats"><span><strong>{run.total_records}</strong> records scanned</span><span><strong>{run.groups_evaluated}</strong> groups evaluated</span><span><strong>{run.anomalies_found}</strong> findings</span></div>
        {run.status === "insufficient_data" && <p>There is not enough history to evaluate any selected group. Import more measured observations.</p>}
        {run.status === "completed" && run.findings.length === 0 && <p>No observations were flagged in this run. This does not establish that the process is free of anomalies.</p>}
        {run.findings.length > 0 && <div className="anomaly-results">{run.findings.map(item => <article className="anomaly-result" key={item.id}><span className={"severity " + item.severity + "-text"}>{item.severity}</span><div><strong>{item.facility_id} · {item.resource_type} · {new Date(item.observed_at).toLocaleString()}</strong><p>{item.observed_value.toLocaleString()} {item.unit} · {item.explanation}</p></div></article>)}</div>}
        <p className="forecast-hint">Run ID: {run.id} · {run.model_name} v{run.model_version} · {new Date(run.created_at).toLocaleString()}</p>
      </div>}
    </section>
  );
}
