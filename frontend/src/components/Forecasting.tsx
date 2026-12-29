import { useState } from "react";
import { AlertCircle, ArrowUpRight, BrainCircuit, CalendarDays, RefreshCw, TrendingUp } from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { api } from "../lib/api";
import type { AuthSession, ForecastRun } from "../lib/api";

type Props = { session: AuthSession };

function amount(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
}

export default function Forecasting({ session }: Props) {
  const organizationId = session.organizations[0]?.id;
  const [facilityId, setFacilityId] = useState("");
  const [resource, setResource] = useState<"electricity" | "water" | "fuel">("electricity");
  const [horizon, setHorizon] = useState(7);
  const [unitCost, setUnitCost] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [productionAdjusted, setProductionAdjusted] = useState(false);
  const [includeSimulated, setIncludeSimulated] = useState(false);
  const [run, setRun] = useState<ForecastRun | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function generateForecast() {
    if (!facilityId.trim() || !organizationId) {
      setError("Enter the exact facility ID used in your imported records.");
      return;
    }
    setBusy(true);
    setError("");
    setRun(null);
    try {
      const result = await api.runForecast(
        session.access_token, organizationId, facilityId.trim(), resource, horizon, productionAdjusted, includeSimulated,
      );
      setRun(result);
      window.dispatchEvent(new CustomEvent("sense-motion-event", { detail: { type: "forecast" } }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Forecast could not be generated.");
    } finally {
      setBusy(false);
    }
  }

  const chartData = run?.forecast.map(point => ({
    day: new Date(point.day + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    predicted: point.predicted_consumption,
    lower: point.lower_bound ?? point.predicted_consumption,
    upper: point.upper_bound ?? point.predicted_consumption,
  })) ?? [];

  return (
    <section className="data-page">
      <div className="section-heading">
        <div><span className="section-kicker">DEMAND INTELLIGENCE</span><h2>Resource forecasting</h2></div>
      </div>
      <div className="data-intro glass-panel">
        <div className="data-intro-icon"><BrainCircuit size={22} /></div>
        <div><h3>Forecast from measured operating history</h3><p>The model evaluates a chronological holdout before fitting the final model. It will not substitute generated sample measurements when your workspace lacks sufficient history.</p></div>
      </div>
      <div className="upload-panel glass-panel forecast-controls">
        <div className="upload-heading"><div><span className="section-kicker">FORECAST CONFIGURATION</span><h3>Choose the operating series</h3></div><span className="upload-limit">1–30 days</span></div>
        <div className="forecast-fields">
          <label>Facility ID<input value={facilityId} onChange={event => setFacilityId(event.target.value)} placeholder="Exact facility ID from imported data" /></label>
          <label>Resource<select value={resource} onChange={event => setResource(event.target.value as typeof resource)}><option value="electricity">Electricity</option><option value="water">Water</option><option value="fuel">Fuel</option></select></label>
          <label>Forecast horizon<select value={horizon} onChange={event => setHorizon(Number(event.target.value))}>{[7, 14, 21, 30].map(days => <option key={days} value={days}>{days} days</option>)}</select></label>
          <label>Cost per unit (optional)<input type="number" min="0" step="any" value={unitCost} onChange={event => setUnitCost(event.target.value)} placeholder="Your tariff / unit"/></label>
          {unitCost.trim() && <label>Currency code<input maxLength={3} value={currency} onChange={event => setCurrency(event.target.value.toUpperCase())}/></label>}
        </div>
        <div className="forecast-mode-options">
          <label className="forecast-mode-toggle"><input type="checkbox" checked={productionAdjusted} onChange={event=>setProductionAdjusted(event.target.checked)}/> Forecast resource intensity per production unit</label>
          <label className="forecast-mode-toggle"><input type="checkbox" checked={includeSimulated} onChange={event=>setIncludeSimulated(event.target.checked)}/> Use explicitly simulated starter data</label>
        </div>
        <p className="forecast-hint">{productionAdjusted ? "Intensity mode requires a positive production volume on every record and one consistent production unit. It forecasts resource per production unit, not absolute future consumption." : "Requires at least 45 consecutive daily observations in one unit. Missing days and mixed units are rejected rather than silently imputed or combined."} {includeSimulated ? "SIMULATED DATA MODE: this result is for interface exploration only and must not be used for operational decisions." : "Measured records only."}</p>
        <button className="primary-button upload-action" disabled={busy || !facilityId.trim()} onClick={generateForecast}>{busy ? <><RefreshCw size={15} className="spin" /> Evaluating history...</> : <><TrendingUp size={16} /> Generate forecast</>}</button>
        {error && <div className="import-error" role="alert"><AlertCircle size={17} />{error}</div>}
      </div>
      {run && <>
        <div className="forecast-metrics">
          {!productionAdjusted && unitCost.trim() && Number.isFinite(Number(unitCost)) && Number(unitCost) >= 0 && <div className="metric-card glass-panel"><span className="metric-label">Estimated forecast cost</span><div className="metric-value">{amount(run.forecast.reduce((sum, point) => sum + point.predicted_consumption, 0) * Number(unitCost))}<small>{currency}</small></div><div className="metric-foot">User-entered unit cost · {run.forecast_horizon_days} days</div></div>}
          <div className="metric-card glass-panel"><span className="metric-label">Mean absolute error</span><div className="metric-value">{amount(run.metrics.mae)}<small>{run.unit}</small></div><div className="metric-foot">Chronological holdout</div></div>
          <div className="metric-card glass-panel"><span className="metric-label">Root mean squared error</span><div className="metric-value">{amount(run.metrics.rmse)}<small>{run.unit}</small></div><div className="metric-foot">Chronological holdout</div></div>
          <div className="metric-card glass-panel"><span className="metric-label">R² score</span><div className="metric-value">{run.metrics.r2 === null ? "N/A" : run.metrics.r2.toFixed(3)}</div><div className="metric-foot">Evaluation fit, not a guarantee</div></div>
        </div>
        <section className="chart-card glass-panel forecast-chart">
          <div className="card-heading"><div><span className="section-kicker">MODEL OUTPUT · {run.data_scope === "simulated" ? "SIMULATED" : "MEASURED"}</span><h3>{run.facility_id} · {run.resource_type}</h3><p>{run.production_adjusted ? "Production-adjusted resource intensity" : "Absolute resource consumption"} · {run.training_observations} training observations · {run.evaluation_observations} evaluation observations · {run.model_name} v{run.model_version}</p></div><span className="subtle-select"><CalendarDays size={14} /> Next {run.forecast_horizon_days} days</span></div>
          <div className="chart-legend"><span className="legend-mark" /> {run.production_adjusted ? "Predicted resource intensity and empirical holdout-error envelope" : "Predicted consumption and empirical holdout-error envelope"} <span className="legend-unit">· {run.unit}</span></div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
              <defs><linearGradient id="forecastGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#d9824b" stopOpacity={0.3} /><stop offset="95%" stopColor="#d9824b" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="rgba(91,106,121,0.13)" vertical={false} />
              <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "#89939d", fontSize: 11 }} dy={12} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: "#89939d", fontSize: 11 }} />
              <Tooltip contentStyle={{ background: "#ffffff", border: "1px solid rgba(91,106,121,.16)", borderRadius: 12, color: "#35404b" }} formatter={(value) => [amount(Number(value)), run.unit]} />
              <Area type="monotone" dataKey="predicted" name="Forecast" stroke="#d9824b" strokeWidth={2.5} fill="url(#forecastGradient)" />
              <Line type="monotone" dataKey="lower" name="Empirical lower envelope" stroke="#8fa98a" strokeDasharray="4 4" dot={false} strokeWidth={1.2}/>
              <Line type="monotone" dataKey="upper" name="Empirical upper envelope" stroke="#8fa98a" strokeDasharray="4 4" dot={false} strokeWidth={1.2}/>
            </AreaChart></ResponsiveContainer>
          </div>
          <div className="chart-foot"><span><i className="tiny-dot" /> Forecast values, not measurements</span><span>Saved analysis · {new Date(run.created_at).toLocaleString()}</span></div>
        </section>
        <div className="data-guidance glass-panel"><h3>Evaluation and limitations</h3><p>{run.evaluation_method}</p><ul>{run.limitations.map(item => <li key={item}>{item}</li>)}</ul><button className="text-link" onClick={() => setRun(null)}>Clear result <ArrowUpRight size={14} /></button></div>
      </>}
    </section>
  );
}
