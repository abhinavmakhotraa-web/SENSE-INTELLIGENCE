import { useEffect, useState } from "react";
import { Activity, AlertCircle, BrainCircuit, CheckCircle2, Database, RefreshCw, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import type { AdvisorResponse, AuthSession, CarbonEstimate, DataQualityReport, FacilityBenchmark, InvestigationFinding, InvestigationItem, SavingsVerification, ScenarioSummary, OrganizationMember, ResourceBudget } from "../lib/api";

type Props = { session: AuthSession };
const today = () => new Date().toISOString().slice(0, 10);
const monthAgo = () => { const d = new Date(); d.setUTCDate(d.getUTCDate() - 29); return d.toISOString().slice(0, 10); };
const fmt = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);

export default function IntelligenceHub({ session }: Props) {
  const org = session.organizations[0]?.id ?? "";
  const [start, setStart] = useState(monthAgo()), [end, setEnd] = useState(today());
  const [resource, setResource] = useState("electricity");
  const [quality, setQuality] = useState<DataQualityReport | null>(null);
  const [benchmark, setBenchmark] = useState<FacilityBenchmark | null>(null);
  const [findings, setFindings] = useState<InvestigationFinding[]>([]);
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [budgets, setBudgets] = useState<ResourceBudget[]>([]);
  const [budgetFacility, setBudgetFacility] = useState("");
  const [budgetMonth, setBudgetMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [budgetAmount, setBudgetAmount] = useState("");
  const [budgetUnit, setBudgetUnit] = useState("kwh");
  const [budgetUnitCost, setBudgetUnitCost] = useState("");
  const [budgetCurrency, setBudgetCurrency] = useState("");
  const [investigations, setInvestigations] = useState<InvestigationItem[]>([]);
  const [verifications, setVerifications] = useState<SavingsVerification[]>([]);
  const [question, setQuestion] = useState("Which resource has the highest measured total?");
  const [answer, setAnswer] = useState<AdvisorResponse | null>(null);
  const [findingId, setFindingId] = useState(""), [status, setStatus] = useState<"open"|"in_progress"|"resolved">("open");
  const [assignee, setAssignee] = useState(""), [note, setNote] = useState("");
  const [scenarioId, setScenarioId] = useState(""), [verifyStart, setVerifyStart] = useState(""), [verifyEnd, setVerifyEnd] = useState("");
  const [factor, setFactor] = useState(""), [factorSource, setFactorSource] = useState("");
  const [carbon, setCarbon] = useState<CarbonEstimate | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");

  async function load() {
    if (!org) return;
    setBusy(true); setError("");
    try {
      const [q,b,a,s,i,v,m,bg] = await Promise.all([
        api.dataQuality(session.access_token,org,start,end), api.benchmark(session.access_token,org,resource,start,end),
        api.anomalyFindings(session.access_token,org), api.optimizationScenarios(session.access_token,org),
        api.investigations(session.access_token,org), api.savingsVerifications(session.access_token,org), api.organizationMembers(session.access_token,org), api.resourceBudgets(session.access_token,org),
      ]);
      setQuality(q); setBenchmark(b); setFindings(a.items); setScenarios(s.items); setInvestigations(i.items); setVerifications(v.items); setMembers(m.items); setBudgets(bg.items);
    } catch(e) { setError(e instanceof Error ? e.message : "Could not load intelligence data."); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, [org, session.access_token]);
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch(e) { setError(e instanceof Error ? e.message : "The operation failed."); }
    finally { setBusy(false); }
  }

  return <section className="data-page intelligence-hub">
    <div className="section-heading"><div><span className="section-kicker">DECISION SUPPORT / OPERATIONS</span><h2>Industrial intelligence</h2></div><button className="text-link" disabled={busy} onClick={() => void load()}><RefreshCw size={14}/> Refresh</button></div>
    <div className="data-intro glass-panel"><div className="data-intro-icon"><BrainCircuit size={22}/></div><div><h3>From operational records to accountable decisions</h3><p>Inspect data quality, compare facilities, ask evidence-backed questions, manage anomaly investigations and verify post-action measurements.</p></div></div>
    <section className="chart-card glass-panel">
      <div className="card-heading"><div><span className="section-kicker">WORKSPACE ONBOARDING</span><h3>Explore with starter data</h3><p>No industrial dataset yet? Create a repeat-safe 180-day sample across three facilities and three resources. Every generated record is explicitly labelled simulated.</p></div></div>
      <button className="primary-button upload-action" disabled={busy} onClick={()=>void run(async()=>{
        const result=await api.createStarterDataset(session.access_token,org);
        setMessage(result.created ? `Created ${result.records_created.toLocaleString()} simulated starter records. They are not real operating measurements.` : result.message);
        await load();
      })}><Database size={15}/> {busy ? "Preparing workspace..." : "Create starter dataset"}</button>
      <p className="forecast-hint">Simulated records are excluded from measured-only benchmarking, anomaly analysis, savings verification and forecasting. Use them to explore the interface and data-quality workflows, not to claim real savings or operational performance.</p>
    </section>
    {error && <div className="import-error" role="alert"><AlertCircle size={17}/>{error}</div>}
    {message && <div className="import-result" role="status"><CheckCircle2 size={17}/>{message}</div>}
    <div className="upload-panel glass-panel"><div className="upload-heading"><div><span className="section-kicker">ANALYSIS WINDOW</span><h3>Reporting period</h3></div><span className="upload-limit">Maximum 367 days</span></div>
      <div className="forecast-fields analytics-fields"><label>Start<input type="date" value={start} max={end} onChange={e=>setStart(e.target.value)}/></label><label>End<input type="date" value={end} min={start} onChange={e=>setEnd(e.target.value)}/></label><label>Resource<select value={resource} onChange={e=>setResource(e.target.value)}><option value="electricity">Electricity</option><option value="water">Water</option><option value="fuel">Fuel</option></select></label></div>
      <button className="primary-button upload-action" disabled={busy||start>end} onClick={()=>void load()}><Activity size={15}/> Analyze period</button>
    </div>
    <div className="forecast-metrics">
      <div className="metric-card glass-panel"><span className="metric-label">Data quality indicator</span><div className="metric-value">{quality?.data_quality_score ?? "—"}<small>{quality?.data_quality_score == null ? "" : "%"}</small></div><div className="metric-foot">Completeness checks, not an accuracy certification</div></div>
      <div className="metric-card glass-panel"><span className="metric-label">Measured records</span><div className="metric-value">{quality?.measured_records.toLocaleString() ?? "—"}</div></div>
      <div className="metric-card glass-panel"><span className="metric-label">Simulated records</span><div className="metric-value">{quality?.simulated_records.toLocaleString() ?? "—"}</div></div>
    </div>
    <section className="chart-card glass-panel"><div className="card-heading"><div><span className="section-kicker">DATA QUALITY CENTRE</span><h3>Readiness and integrity checks</h3><p>{quality?.interpretation ?? "Loading quality checks."}</p></div><Database size={19}/></div>
      <div className="intelligence-checks">{quality?.checks.map(x=><div className="intelligence-check" key={x.key}><i className={"quality-indicator "+x.status}/><div><strong>{x.label}</strong><p>{x.detail}</p></div><b>{x.affected_records}</b></div>)}</div>
    </section>
    <section className="chart-card glass-panel"><div className="card-heading"><div><span className="section-kicker">FACILITY BENCHMARKING</span><h3>Comparable resource intensity</h3><p>{benchmark?.method ?? "Measured records with production data only."}</p></div></div>
      {benchmark?.benchmarks.length ? <div className="table-scroll"><table className="intensity-table"><thead><tr><th>Facility</th><th>Intensity</th><th>Peer median</th><th>Difference</th><th>Peers</th></tr></thead><tbody>{benchmark.benchmarks.map((x,i)=><tr key={x.facility_id+x.consumption_unit+x.production_unit+i}><td>{x.facility_id}</td><td>{fmt(x.consumption_per_production_unit)} {x.consumption_unit}/{x.production_unit}</td><td>{fmt(x.peer_median_intensity)}</td><td>{x.difference_from_peer_median_pct == null?"—":fmt(x.difference_from_peer_median_pct)+"%"}</td><td>{x.peer_count}</td></tr>)}</tbody></table></div>:<p className="chart-empty">No comparable facility records found for this period.</p>}
      <ul className="forecast-hint">{benchmark?.limitations.map(x=><li key={x}>{x}</li>)}</ul>
    </section>
    <section className="chart-card glass-panel"><div className="card-heading"><div><span className="section-kicker">EVIDENCE-BASED OPERATIONS ASSISTANT</span><h3>Ask about measured data</h3><p>Answers are limited to stored measurements; causal explanations are not invented.</p></div></div>
      <label className="intelligence-question">Question<textarea value={question} onChange={e=>setQuestion(e.target.value)} rows={2}/></label>
      <button className="primary-button upload-action" disabled={busy||question.trim().length<3} onClick={()=>void run(async()=>setAnswer(await api.askAdvisor(session.access_token,org,question)))}><BrainCircuit size={15}/> Ask workspace advisor</button>
      {answer&&<div className="advisor-answer"><strong>{answer.supported?"Evidence-backed response":"Scope clarification"}</strong><p>{answer.answer}</p><span>{answer.data_scope} · {answer.ai_mode === "gemini" ? "Gemini AI" : answer.ai_mode === "deterministic_fallback" ? "Deterministic fallback" : "AI not used"}{answer.provider_status === "temporarily_unavailable" ? " · AI provider temporarily unavailable" : ""}</span>{answer.evidence.map(x=><p key={x.resource_type+x.unit}>{x.resource_type}: {fmt(x.total_consumption)} {x.unit} · {x.record_count} records</p>)}</div>}
    </section>
    <section className="chart-card glass-panel"><div className="card-heading"><div><span className="section-kicker">HUMAN-IN-THE-LOOP CONTROL</span><h3>Anomaly investigation centre</h3><p>Assign ownership, record findings and track resolution.</p></div></div>
      <div className="forecast-fields"><label>Detected anomaly<select value={findingId} onChange={e=>setFindingId(e.target.value)}><option value="">Select finding</option>{findings.map(x=><option key={x.id} value={x.id}>{x.facility_id} · {x.resource_type} · {x.severity} · {x.id.slice(0,8)}</option>)}</select></label><label>Status<select value={status} onChange={e=>setStatus(e.target.value as typeof status)}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select></label><label>Assign to<select value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">Unassigned</option>{members.map(m=><option key={m.user_id} value={m.user_id}>{m.full_name} · {m.role}</option>)}</select></label></div>
      <label className="intelligence-question">Investigation note<textarea value={note} onChange={e=>setNote(e.target.value)} rows={2}/></label>
      <button className="primary-button upload-action" disabled={busy||!findingId} onClick={()=>void run(async()=>{await api.updateInvestigation(session.access_token,org,{finding_id:findingId,status,assignee_user_id:assignee.trim()||null,note});setMessage("Investigation update saved.");await load();})}><ShieldCheck size={15}/> Save investigation update</button>
      <div className="investigation-list">{investigations.map(x=><div className="investigation-row" key={x.finding_id}><div><strong>{x.facility_id} · {x.resource_type}</strong><p>{x.note||"No note supplied."}</p><small>{x.severity} · {new Date(x.created_at).toLocaleString()}</small></div><span className="investigation-status">{x.status}</span></div>)}</div>
    </section>
    <section className="chart-card glass-panel"><div className="card-heading"><div><span className="section-kicker">VERIFIED OUTCOMES</span><h3>Savings verification</h3><p>Compare post-period measurements with the saved scenario's daily baseline.</p></div></div>
      <div className="forecast-fields"><label>Saved scenario<select value={scenarioId} onChange={e=>setScenarioId(e.target.value)}><option value="">Select scenario</option>{scenarios.map(x=><option key={x.id} value={x.id}>{x.facility_id} · {x.resource_type} · {x.id.slice(0,8)}</option>)}</select></label><label>Verification start<input type="date" value={verifyStart} onChange={e=>setVerifyStart(e.target.value)}/></label><label>Verification end<input type="date" min={verifyStart} value={verifyEnd} onChange={e=>setVerifyEnd(e.target.value)}/></label></div>
      <button className="primary-button upload-action" disabled={busy||!scenarioId||!verifyStart||!verifyEnd||verifyStart>verifyEnd} onClick={()=>void run(async()=>{const x=await api.verifySavings(session.access_token,org,scenarioId,verifyStart,verifyEnd);setVerifications(v=>[x,...v]);setMessage("Measured comparison saved; review its limitations before attribution.");})}><CheckCircle2 size={15}/> Verify measured outcome</button>
      <div className="investigation-list">{verifications.map(x=><div className="investigation-row" key={x.id}><div><strong>{x.facility_id} · {x.resource_type}</strong><p>Baseline {fmt(x.baseline_expected_consumption)} {x.unit} · actual {fmt(x.actual_consumption)} {x.unit}</p><small>{x.verification_start} to {x.verification_end}</small></div><span className="investigation-status">{x.status.replaceAll("_"," ")}</span></div>)}</div>
      <p className="forecast-hint">This is a measured comparison, not proof of causation. Production, operating hours, weather, product mix and tariffs can affect the difference.</p>
    </section>
    <section className="chart-card glass-panel"><div className="card-heading"><div><span className="section-kicker">ENVIRONMENTAL IMPACT ESTIMATE</span><h3>Carbon footprint calculator</h3><p>Uses a documented emission factor supplied by your organization.</p></div></div>
      <div className="forecast-fields"><label>Factor (kg CO₂e per unit)<input type="number" min="0.000001" step="any" value={factor} onChange={e=>setFactor(e.target.value)}/></label><label>Factor source<input value={factorSource} onChange={e=>setFactorSource(e.target.value)} placeholder="Publisher, version, geography or URL"/></label></div>
      <button className="primary-button upload-action" disabled={busy||!factor||!factorSource.trim()} onClick={()=>void run(async()=>setCarbon(await api.estimateCarbon(session.access_token,org,{resource_type:resource,start_date:start,end_date:end,emission_factor_kg_co2e_per_unit:Number(factor),emission_factor_source:factorSource.trim()})))}><Activity size={15}/> Calculate emissions</button>
      {carbon&&<div className="advisor-answer"><strong>{fmt(carbon.estimated_emissions_kg_co2e)} kg CO₂e · {fmt(carbon.estimated_emissions_tonnes_co2e)} tonnes</strong><p>{fmt(carbon.consumption_total)} {carbon.consumption_unit} × {carbon.emission_factor_kg_co2e_per_unit} kg CO₂e/unit</p><span>Factor source: {carbon.emission_factor_source}</span><ul>{carbon.limitations.map(x=><li key={x}>{x}</li>)}</ul></div>}
    </section>

    <section className="chart-card glass-panel">
      <div className="card-heading"><div><span className="section-kicker">FINANCIAL & RESOURCE CONTROL</span><h3>Monthly budget vs actual</h3><p>Set a monthly facility budget and compare it with measured consumption and optional estimated cost.</p></div></div>
      <div className="forecast-fields">
        <label>Facility identifier<input value={budgetFacility} onChange={e=>setBudgetFacility(e.target.value)} placeholder="e.g. plant-a"/></label>
        <label>Budget month<input type="month" value={budgetMonth} onChange={e=>setBudgetMonth(e.target.value)}/></label>
        <label>Monthly consumption budget<input type="number" min="0.000001" step="any" value={budgetAmount} onChange={e=>setBudgetAmount(e.target.value)} placeholder="e.g. 12000"/></label>
        <label>Consumption unit<input value={budgetUnit} onChange={e=>setBudgetUnit(e.target.value)} placeholder="kwh, m3, litre"/></label>
        <label>Unit cost (optional)<input type="number" min="0" step="any" value={budgetUnitCost} onChange={e=>setBudgetUnitCost(e.target.value)} placeholder="Cost per unit"/></label>
        <label>Currency (required with cost)<input value={budgetCurrency} onChange={e=>setBudgetCurrency(e.target.value.toUpperCase())} maxLength={3} placeholder="INR"/></label>
      </div>
      <button className="primary-button upload-action" disabled={busy||!budgetFacility.trim()||!budgetMonth||!budgetAmount||Number(budgetAmount)<=0||!budgetUnit.trim()||(!!budgetUnitCost!==!!budgetCurrency.trim())} onClick={()=>void run(async()=>{
        await api.createResourceBudget(session.access_token,org,{
          facility_id:budgetFacility.trim(), resource_type:resource, period_start:budgetMonth+"-01",
          consumption_budget:Number(budgetAmount), consumption_unit:budgetUnit.trim(),
          unit_cost:budgetUnitCost===""?null:Number(budgetUnitCost), currency_code:budgetCurrency.trim()||null,
        });
        setMessage("Monthly budget saved. Actuals are calculated from measured records only.");
        const result=await api.resourceBudgets(session.access_token,org);
        setBudgets(result.items);
      })}><CheckCircle2 size={15}/> Save monthly budget</button>
      {budgets.length ? <div className="table-scroll"><table className="intensity-table"><thead><tr><th>Month / facility</th><th>Resource</th><th>Budget</th><th>Actual</th><th>Variance</th><th>Utilization</th><th>Cost variance</th></tr></thead><tbody>{budgets.map(x=><tr key={x.id}><td>{x.period_start} · {x.facility_id}</td><td>{x.resource_type}</td><td>{fmt(x.consumption_budget)} {x.consumption_unit}</td><td>{x.actual_consumption===null?x.actual_status:fmt(x.actual_consumption)+" "+x.consumption_unit}</td><td>{x.variance_consumption===null?"—":fmt(x.variance_consumption)+" "+x.consumption_unit}</td><td>{x.consumption_utilization_pct===null?"—":fmt(x.consumption_utilization_pct)+"%"}</td><td>{x.variance_cost===null?"—":fmt(x.variance_cost)+" "+(x.currency_code??"")}</td></tr>)}</tbody></table></div> : <p className="chart-empty">No monthly budgets have been configured yet.</p>}
      <p className="forecast-hint">Positive consumption variance means the measured total is below budget; negative means it is above budget. Mixed units are never combined. Cost is an estimate from the entered unit cost, not a tariff calculation.</p>
    </section>
  </section>;
}
