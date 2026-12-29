import { useEffect, useState } from "react";
import { Activity, AlertCircle, ArrowDownRight, ArrowUpRight, BrainCircuit, CheckCircle2, ClipboardCheck, Database, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import type { AdvisorResponse, AuthSession, DataQualityReport, FacilityBenchmark, InvestigationItem, SavingsVerification } from "../lib/api";

type Props = { session: AuthSession };
const today = () => new Date().toISOString().slice(0, 10);
const monthAgo = () => { const d = new Date(); d.setUTCDate(d.getUTCDate() - 29); return d.toISOString().slice(0, 10); };
const fmt = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);

export default function IntelligenceHub({ session }: Props) {
  const organizationId = session.organizations[0]?.id ?? "";
  const [startDate, setStartDate] = useState(monthAgo());
  const [endDate, setEndDate] = useState(today());
  const [resource, setResource] = useState("electricity");
  const [quality, setQuality] = useState<DataQualityReport | null>(null);
  const [benchmark, setBenchmark] = useState<FacilityBenchmark | null>(null);
  const [advisorQuestion, setAdvisorQuestion] = useState("Which resource has the highest measured total?");
  const [advisor, setAdvisor] = useState<AdvisorResponse | null>(null);
  const [findingId, setFindingId] = useState("");
  const [investigationStatus, setInvestigationStatus] = useState<"open" | "in_progress" | "resolved">("open");
  const [assigneeId, setAssigneeId] = useState("");
  const [investigationNote, setInvestigationNote] = useState("");
  const [investigations, setInvestigations] = useState<InvestigationItem[]>([]);\n  const [findings, setFindings] = useState<InvestigationFinding[]>([]);\n  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [scenarioId, setScenarioId] = useState("");
  const [verificationStart, setVerificationStart] = useState("");
  const [verificationEnd, setVerificationEnd] = useState("");
  const [verifications, setVerifications] = useState<SavingsVerification[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    if (!organizationId) return;
    setBusy(true); setError("");
    try {
      const [q, b, i, s] = await Promise.all([
        api.dataQuality(session.access_token, organizationId, startDate, endDate),
        api.benchmark(session.access_token, organizationId, resource, startDate, endDate),
        api.investigations(session.access_token, organizationId),
        api.savingsVerifications(session.access_token, organizationId),\n        api.anomalyFindings(session.access_token, organizationId),\n        api.optimizationScenarios(session.access_token, organizationId),
      ]);
      const [q, b, i, s, a, o] = await Promise.all([\n        api.dataQuality(session.access_token, organizationId, startDate, endDate),\n        api.benchmark(session.access_token, organizationId, resource, startDate, endDate),\n        api.investigations(session.access_token, organizationId),\n        api.savingsVerifications(session.access_token, organizationId),\n        api.anomalyFindings(session.access_token, organizationId),\n        api.optimizationScenarios(session.access_token, organizationId),\n      ]);\n      setQuality(q); setBenchmark(b); setInvestigations(i.items); setVerifications(s.items); setFindings(a.items); setScenarios(o.items);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Industrial intelligence data could not be loaded.");
    } finally { setBusy(false); }
  }

  useEffect(() => { void refresh(); }, [organizationId, session.access_token]);

  async function ask() {
    setBusy(true); setError(""); setNotice("");
    try { setAdvisor(await api.askAdvisor(session.access_token, organizationId, advisorQuestion)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Advisor request failed."); }
    finally { setBusy(false); }
  }

  async function saveInvestigation() {
    setBusy(true); setError(""); setNotice("");
    try {
      await api.updateInvestigation(session.access_token, organizationId, {
        finding_id: findingId.trim(), status: investigationStatus,
        assignee_user_id: assigneeId.trim() || null, note: investigationNote.trim(),
      });
      setNotice("Investigation update saved.");
      setFindingId(""); setAssigneeId(""); setInvestigationNote("");
      const result = await api.investigations(session.access_token, organizationId);
      setInvestigations(result.items);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Investigation update failed."); }
    finally { setBusy(false); }
  }

  async function verify() {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api.verifySavings(session.access_token, organizationId, scenarioId.trim(), verificationStart, verificationEnd);
      setVerifications(current => [result, ...current]);
      setNotice("Measured baseline comparison saved. Review its limitations before attributing any change to an intervention.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Savings verification failed."); }
    finally { setBusy(false); }
  }

  return (
    <section className="data-page intelligence-hub">
      <div className="section-heading">
        <div><span className="section-kicker">DECISION SUPPORT / OPERATIONS</span><h2>Industrial intelligence</h2></div>
        <button className="text-link" onClick={() => void refresh()} disabled={busy}><RefreshCw size={14} className={busy ? "spin" : ""} /> Refresh intelligence</button>
      </div>
      <div className="data-intro glass-panel">
        <div className="data-intro-icon"><BrainCircuit size={22}/></div>
        <div><h3>Turn operational records into accountable decisions</h3><p>Review data quality, compare facilities using compatible units, ask evidence-backed questions, track anomaly investigations and compare post-action measurements with a baseline.</p></div>
      </div>
      {error && <div className="import-error" role="alert"><AlertCircle size={17}/>{error}</div>}
      {notice && <div className="import-result" role="status"><CheckCircle2 size={17}/>{notice}</div>}
      <div className="upload-panel glass-panel">
        <div className="upload-heading"><div><span className="section-kicker">ANALYSIS WINDOW</span><h3>Choose reporting period</h3></div><span className="upload-limit">Maximum 367 days</span></div>
        <div className="forecast-fields analytics-fields">
          <label>Start date<input type="date" value={startDate} max={endDate} onChange={e => setStartDate(e.target.value)}/></label>
          <label>End date<input type="date" value={endDate} min={startDate} onChange={e => setEndDate(e.target.value)}/></label>
          <label>Benchmark resource<select value={resource} onChange={e => setResource(e.target.value)}><option value="electricity">Electricity</option><option value="water">Water</option><option value="fuel">Fuel</option></select></label>
        </div>
        <button className="primary-button upload-action" disabled={busy || !startDate || !endDate || startDate > endDate} onClick={() => void refresh()}><Activity size={15}/> Analyze selected period</button>
      </div>
      <div className="forecast-metrics">
        <div className="metric-card glass-panel"><span className="metric-label">Data quality indicator</span><div className="metric-value">{quality?.data_quality_score === null || quality?.data_quality_score === undefined ? "—" : quality.data_quality_score}<small>{quality?.data_quality_score == null ? "" : "%"}</small></div><div className="metric-foot">Completeness checks, not an accuracy certification</div></div>
        <div className="metric-card glass-panel"><span className="metric-label">Measured records</span><div className="metric-value">{quality?.measured_records.toLocaleString() ?? "—"}</div><div className="metric-foot">Uploaded and user-entered</div></div>
        <div className="metric-card glass-panel"><span className="metric-label">Simulated records</span><div className="metric-value">{quality?.simulated_records.toLocaleString() ?? "—"}</div><div className="metric-foot">Reported separately from measured data</div></div>
      </div>
      <section className="chart-card glass-panel">
        <div className="card-heading"><div><span className="section-kicker">DATA QUALITY CENTRE</span><h3>Readiness and integrity checks</h3><p>{quality?.interpretation ?? "Loading data-quality checks..."}</p></div><Database size={19}/></div>
        <div className="intelligence-checks">{quality?.checks.map(check => <div className="intelligence-check" key={check.key}><span className={check.status === "healthy" ? "quality-indicator healthy" : "quality-indicator attention"}/><div><strong>{check.label}</strong><p>{check.detail}</p></div><b>{check.affected_records.toLocaleString()}</b></div>)}</div>
        {quality?.mixed_unit_groups.length ? <p className="forecast-hint">Mixed-unit groups: {quality.mixed_unit_groups.map(g => `${g.facility_id} / ${g.resource_type} (${g.unit_count} units)`).join("; ")}</p> : null}
      </section>
      <section className="chart-card glass-panel">
        <div className="card-heading"><div><span className="section-kicker">COMPARABLE FACILITY PERFORMANCE</span><h3>Internal benchmarking</h3><p>{benchmark?.method ?? "Comparisons use measured production-normalized records only."}</p></div><Activity size={19}/></div>
        {benchmark?.benchmarks.length ? <div className="table-scroll"><table className="intensity-table"><thead><tr><th>Facility</th><th>Intensity</th><th>Peer median</th><th>Difference</th><th>Peers</th></tr></thead><tbody>{benchmark.benchmarks.map((item, index) => <tr key={`${item.facility_id}-${item.consumption_unit}-${item.production_unit}-${index}`}><td>{item.facility_id}</td><td>{fmt(item.consumption_per_production_unit)} {item.consumption_unit}/{item.production_unit}</td><td>{fmt(item.peer_median_intensity)}</td><td>{item.difference_from_peer_median_pct === null ? "—" : `${item.difference_from_peer_median_pct > 0 ? "+" : ""}${fmt(item.difference_from_peer_median_pct)}%`}</td><td>{item.peer_count}</td></tr>)}</tbody></table></div> : <div className="chart-empty">No comparable facilities with production measurements and matching units were found for this period.</div>}
        <ul className="forecast-hint">{benchmark?.limitations.map(item => <li key={item}>{item}</li>)}</ul>
      </section>
      <section className="chart-card glass-panel">
        <div className="card-heading"><div><span className="section-kicker">EVIDENCE-BASED OPERATIONS ASSISTANT</span><h3>Ask about your measured data</h3><p>Answers are constrained to available workspace measurements; causal explanations are not inferred.</p></div><Sparkles size={19}/></div>
        <label className="intelligence-question">Your question<textarea value={advisorQuestion} onChange={e => setAdvisorQuestion(e.target.value)} rows={2} maxLength={1000}/></label>
        <button className="primary-button upload-action" disabled={busy || advisorQuestion.trim().length < 3} onClick={() => void ask()}><BrainCircuit size={15}/> Ask workspace advisor</button>
        {advisor && <div className="advisor-answer"><strong>{advisor.supported ? "Evidence-backed response" : "Scope clarification"}</strong><p>{advisor.answer}</p><span>{advisor.data_scope}</span>{advisor.evidence.length > 0 && <div className="advisor-evidence">{advisor.evidence.map(item => <span key={item.resource_type + item.unit}>{item.resource_type}: {fmt(item.total_consumption)} {item.unit} · {item.record_count} records</span>)}</div>}</div>}
      </section>
      <section className="chart-card glass-panel">
        <div className="card-heading"><div><span className="section-kicker">HUMAN-IN-THE-LOOP CONTROL</span><h3>Anomaly investigation centre</h3><p>Record the owner, status and investigation notes for an anomaly finding.</p></div><ClipboardCheck size={19}/></div>
        <div className="forecast-fields">
          <label>Anomaly finding<select value={findingId} onChange={e => setFindingId(e.target.value)}><option value="">Select a detected anomaly</option>{findings.map(item => <option key={item.id} value={item.id}>{item.facility_id} · {item.resource_type} · {item.severity} · {new Date(item.observed_at).toLocaleDateString()} · {item.id.slice(0, 8)}</option>)}</select></label>
          <label>Investigation status<select value={investigationStatus} onChange={e => setInvestigationStatus(e.target.value as typeof investigationStatus)}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select></label>
          <label>Assignee user ID (optional)<input value={assigneeId} onChange={e => setAssigneeId(e.target.value)} placeholder="Organization member ID"/></label>
        </div>
        <label className="intelligence-question">Investigation note<textarea value={investigationNote} onChange={e => setInvestigationNote(e.target.value)} rows={2} maxLength={2000} placeholder="Document evidence, checks performed or corrective action."/></label>
        <button className="primary-button upload-action" disabled={busy || !findingId} onClick={() => void saveInvestigation()}><ShieldCheck size={15}/> Save investigation update</button>
        <div className="investigation-list">{investigations.map(item => <div className="investigation-row" key={item.finding_id}><div><strong>{item.facility_id} · {item.resource_type}</strong><p>{item.note || "No investigation note supplied."}</p><small>{item.severity} · {new Date(item.created_at).toLocaleString()}</small></div><span className="investigation-status">{item.status.replace("_", " ")}</span></div>)}</div>
      </section>
      <section className="chart-card glass-panel">
        <div className="card-heading"><div><span className="section-kicker">POST-ACTION MEASUREMENT</span><h3>Verified savings tracker</h3><p>Compare actual measured consumption with a daily-rate baseline from a saved optimization scenario.</p></div><CheckCircle2 size={19}/></div>
        <div className="forecast-fields">
          <label>Optimization scenario<select value={scenarioId} onChange={e => setScenarioId(e.target.value)}><option value="">Select a saved scenario</option>{scenarios.map(item => <option key={item.id} value={item.id}>{item.facility_id} · {item.resource_type} · {item.start_date} to {item.end_date} · {item.id.slice(0, 8)}</option>)}</select></label>
          <label>Verification start<input type="date" value={verificationStart} onChange={e => setVerificationStart(e.target.value)}/></label>
          <label>Verification end<input type="date" value={verificationEnd} min={verificationStart} onChange={e => setVerificationEnd(e.target.value)}/></label>
        </div>
        <button className="primary-button upload-action" disabled={busy || !scenarioId || !verificationStart || !verificationEnd || verificationStart > verificationEnd} onClick={() => void verify()}><CheckCircle2 size={15}/> Verify measured outcome</button>
        <div className="investigation-list">{verifications.map(item => <div className="investigation-row" key={item.id}><div><strong>{item.facility_id} · {item.resource_type}</strong><p>Baseline {fmt(item.baseline_expected_consumption)} {item.unit} · actual {fmt(item.actual_consumption)} {item.unit}</p><small>{item.verification_start} to {item.verification_end} · {item.record_count} records</small></div><span className="investigation-status">{item.measured_difference_vs_baseline > 0 ? <><ArrowDownRight size={13}/> Below baseline</> : <><ArrowUpRight size={13}/> At/above baseline</>}</span></div>)}</div>
        <p className="forecast-hint">This is a measured comparison, not causal proof that a specific intervention generated the difference. Production, operating hours, weather, product mix and tariffs can affect results.</p>
      </section>
    </section>
  );
}
