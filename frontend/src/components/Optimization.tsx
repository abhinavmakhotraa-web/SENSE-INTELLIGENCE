import { useState } from "react";
import { AlertCircle, Calculator, RefreshCw, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import type { AuthSession, OptimizationScenario } from "../lib/api";

type Props = { session: AuthSession };
const isoDate = (value: Date) => value.toISOString().slice(0, 10);
function number(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
}

export default function Optimization({ session }: Props) {
  const organizationId = session.organizations[0]?.id;
  const [facilityId, setFacilityId] = useState("");
  const [resource, setResource] = useState<"electricity" | "water" | "fuel">("electricity");
  const [endDate, setEndDate] = useState(isoDate(new Date()));
  const [startDate, setStartDate] = useState(() => {
    const value = new Date();
    value.setUTCDate(value.getUTCDate() - 29);
    return isoDate(value);
  });
  const [reduction, setReduction] = useState("5");
  const [unitCost, setUnitCost] = useState("");\n  const [implementationCost, setImplementationCost] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [scenario, setScenario] = useState<OptimizationScenario | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function createScenario() {
    if (!organizationId || !facilityId.trim()) {
      setError("Enter the exact facility ID used in your imported records.");
      return;
    }
    setBusy(true);
    setError("");
    setScenario(null);
    try {
      const result = await api.createOptimizationScenario(session.access_token, organizationId, {
        facility_id: facilityId.trim(),
        resource_type: resource,
        start_date: startDate,
        end_date: endDate,
        target_reduction_pct: Number(reduction),
        unit_cost: unitCost.trim() ? Number(unitCost) : null,
        currency_code: unitCost.trim() ? currency : null,\n        implementation_cost: implementationCost.trim() ? Number(implementationCost) : null,
      });
      setScenario(result);
      window.dispatchEvent(new CustomEvent("sense-motion-event", { detail: { type: "optimization" } }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Scenario could not be calculated.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="data-page">
      <div className="section-heading"><div><span className="section-kicker">RESOURCE EFFICIENCY PLANNING</span><h2>Optimization scenarios</h2></div></div>
      <div className="data-intro glass-panel"><div className="data-intro-icon"><Calculator size={22} /></div><div><h3>Quantify a target against your measured baseline</h3><p>Build a transparent what-if scenario using actual resource records and assumptions you control. This release does not claim that a target is achievable or automatically recommend operational changes.</p></div></div>
      <div className="upload-panel glass-panel">
        <div className="upload-heading"><div><span className="section-kicker">SCENARIO INPUTS</span><h3>Define the comparison period</h3></div><span className="upload-limit">Up to 367 days</span></div>
        <div className="forecast-fields optimization-fields">
          <label>Facility ID<input value={facilityId} onChange={event => setFacilityId(event.target.value)} placeholder="Exact facility ID" /></label>
          <label>Resource<select value={resource} onChange={event => setResource(event.target.value as typeof resource)}><option value="electricity">Electricity</option><option value="water">Water</option><option value="fuel">Fuel</option></select></label>
          <label>Target reduction (%)<input type="number" min="0.1" max="20" step="0.1" value={reduction} onChange={event => setReduction(event.target.value)} /></label>
          <label>Start date<input type="date" value={startDate} max={endDate} onChange={event => setStartDate(event.target.value)} /></label>
          <label>End date<input type="date" value={endDate} min={startDate} onChange={event => setEndDate(event.target.value)} /></label>
          <label>Cost per unit (optional)<input type="number" min="0" step="0.01" value={unitCost} onChange={event => setUnitCost(event.target.value)} placeholder="e.g. 8.5" /></label>
          {unitCost.trim() && <label>Currency code<input maxLength={3} minLength={3} value={currency} onChange={event => setCurrency(event.target.value.toUpperCase())} placeholder="INR" /></label>}\n          <label>Implementation cost (optional)<input type="number" min="0" step="0.01" value={implementationCost} onChange={event => setImplementationCost(event.target.value)} placeholder="Equipment / project cost" /></label>
        </div>
        <p className="forecast-hint">Requires at least 7 days with measured records and a consistent unit. Enter implementation cost only when you also provide a unit cost. ROI and payback are simple estimates, not investment guarantees.</p>
        <button className="primary-button upload-action" disabled={busy || !facilityId.trim()} onClick={createScenario}>{busy ? <><RefreshCw size={15} className="spin" /> Calculating...</> : <><Calculator size={15} /> Calculate scenario</>}</button>
        {error && <div className="import-error" role="alert"><AlertCircle size={17} />{error}</div>}
      </div>
      {scenario && <div className="data-guidance glass-panel optimization-result">
        <div className="result-title"><ShieldCheck size={18} /><strong>Scenario calculated · measured baseline</strong></div>
        <p>{scenario.facility_id} · {scenario.resource_type} · {scenario.start_date} to {scenario.end_date}</p>
        <div className="forecast-metrics">
          <div className="metric-card glass-panel"><span className="metric-label">Measured baseline</span><div className="metric-value">{number(scenario.baseline_consumption)}<small>{scenario.unit}</small></div><div className="metric-foot">{scenario.record_count} records · {scenario.observed_days} observed days</div></div>
          <div className="metric-card glass-panel"><span className="metric-label">Scenario reduction</span><div className="metric-value">{number(scenario.estimated_consumption_reduction)}<small>{scenario.unit}</small></div><div className="metric-foot">{scenario.target_reduction_pct}% user-defined target</div></div>
          <div className="metric-card glass-panel"><span className="metric-label">Estimated cost saving</span><div className="metric-value">{scenario.estimated_cost_saving === null ? "Not set" : number(scenario.estimated_cost_saving)}<small>{scenario.estimated_cost_saving === null ? "" : scenario.currency_code}</small></div><div className="metric-foot">Based on entered unit cost</div></div>\n          {scenario.implementation_cost !== null && <div className="metric-card glass-panel"><span className="metric-label">Simple scenario ROI</span><div className="metric-value">{scenario.estimated_simple_roi_pct === null ? "N/A" : number(scenario.estimated_simple_roi_pct)}<small>{scenario.estimated_simple_roi_pct === null ? "" : "%"}</small></div><div className="metric-foot">Estimated payback: {scenario.estimated_payback_days === null ? "Not calculable" : `${number(scenario.estimated_payback_days)} days`}</div></div>}
        </div>
        <p><strong>Scenario remaining consumption:</strong> {number(scenario.estimated_remaining_consumption)} {scenario.unit}</p>
        <h3>Assumptions and limitations</h3>
        <ul>{scenario.assumptions.map(item => <li key={item}>{item}</li>)}</ul>
        <p className="forecast-hint">Saved scenario ID: {scenario.id}</p>
      </div>}
    </section>
  );
}
