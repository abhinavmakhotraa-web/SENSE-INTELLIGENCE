import { useEffect, useState } from "react";
import { Activity, AlertCircle, CalendarRange, RefreshCw } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";
import type { AuthSession, ConsumptionTrend, ResourceIntensityReport } from "../lib/api";

type Props = { session: AuthSession };
type Resource = "electricity" | "water" | "fuel";

function dateString(date: Date) {
  return date.toISOString().slice(0, 10);
}
function format(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
}

export default function ResourceAnalytics({ session }: Props) {
  const organizationId = session.organizations[0]?.id;
  const [resource, setResource] = useState<Resource>("electricity");
  const [endDate, setEndDate] = useState("");
  const [startDate, setStartDate] = useState("");
  const [trend, setTrend] = useState<ConsumptionTrend | null>(null);\n  const [intensity, setIntensity] = useState<ResourceIntensityReport | null>(null);\n  const [intensityError, setIntensityError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    if (!organizationId) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.trend(session.access_token, organizationId, resource, startDate, endDate);
      setTrend(result);
    } catch (reason) {
      setTrend(null);
      setError(reason instanceof Error ? reason.message : "Analytics could not be loaded.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    api.summary(session.access_token, organizationId!)
      .then(summary => {
        if (!active) return;
        const anchor = summary.latest_record_at ? new Date(summary.latest_record_at) : new Date();
        const end = dateString(anchor);
        const start = new Date(anchor);
        start.setUTCDate(start.getUTCDate() - 29);
        setEndDate(end);
        setStartDate(dateString(start));
      })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : "Workspace dates could not be loaded.");
      });
    return () => { active = false; };
  }, [session.access_token, organizationId]);

  useEffect(() => {
    if (startDate && endDate) void load();
  }, [resource, startDate, endDate, session.access_token, organizationId]);

  useEffect(() => {
    if (!organizationId || !startDate || !endDate) return;
    let active = true;
    api.resourceIntensity(session.access_token, organizationId, startDate, endDate, resource)
      .then(result => {
        if (active) {
          setIntensity(result);
          setIntensityError("");
        }
      })
      .catch(reason => {
        if (active) {
          setIntensity(null);
          setIntensityError(reason instanceof Error ? reason.message : "Production-normalized metrics could not be loaded.");
        }
      });
    return () => { active = false; };
  }, [session.access_token, organizationId, resource, startDate, endDate]);

  const chartData = trend?.points.map(point => ({
    day: new Date(point.day + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    consumption: point.total_consumption,
    records: point.record_count,
  })) ?? [];
  const total = trend?.points.reduce((sum, point) => sum + point.total_consumption, 0) ?? 0;
  const observations = trend?.points.reduce((sum, point) => sum + point.record_count, 0) ?? 0;

  return (
    <section className="data-page">
      <div className="section-heading"><div><span className="section-kicker">MEASURED PERFORMANCE</span><h2>Resource analytics</h2></div></div>
      <div className="upload-panel glass-panel">
        <div className="upload-heading"><div><span className="section-kicker">ANALYSIS WINDOW</span><h3>Inspect persisted consumption</h3></div><CalendarRange size={19} className="muted-icon" /></div>
        <div className="forecast-fields analytics-fields">
          <label>Resource<select value={resource} onChange={event => setResource(event.target.value as Resource)}><option value="electricity">Electricity</option><option value="water">Water</option><option value="fuel">Fuel</option></select></label>
          <label>Start date<input type="date" value={startDate} max={endDate} onChange={event => setStartDate(event.target.value)} /></label>
          <label>End date<input type="date" value={endDate} min={startDate} onChange={event => setEndDate(event.target.value)} /></label>
        </div>
        <button className="primary-button upload-action" onClick={() => void load()} disabled={busy}>{busy ? <><RefreshCw size={15} className="spin" /> Loading...</> : <><Activity size={15} /> Refresh analytics</>}</button>
      </div>
      {error && <div className="import-error" role="alert"><AlertCircle size={17} />{error}</div>}
      <div className="forecast-metrics">
        <div className="metric-card glass-panel"><span className="metric-label">Total consumption</span><div className="metric-value">{trend ? format(total) : "—"}<small>{trend?.unit || "unit"}</small></div><div className="metric-foot">Sum of persisted observations</div></div>
        <div className="metric-card glass-panel"><span className="metric-label">Observations</span><div className="metric-value">{observations.toLocaleString()}</div><div className="metric-foot">Source records in selected period</div></div>
        <div className="metric-card glass-panel"><span className="metric-label">Days with records</span><div className="metric-value">{trend?.points.length ?? "—"}</div><div className="metric-foot">No missing days are filled in this view</div></div>
      </div>
      <section className="chart-card glass-panel forecast-chart">
        <div className="card-heading"><div><span className="section-kicker">HISTORICAL SERIES</span><h3>{resource[0].toUpperCase()+resource.slice(1)} consumption</h3><p>{startDate} to {endDate}</p></div></div>
        <div className="chart-wrap">
          {busy && !trend ? <div className="chart-empty">Loading persisted records...</div> : chartData.length === 0 ? <div className="chart-empty">{error ? "The selected series could not be loaded." : "No measured observations exist in this date range."}</div> :
            <ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
              <defs><linearGradient id="analyticsGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#c8ff00" stopOpacity={0.28} /><stop offset="95%" stopColor="#c8ff00" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="rgba(200,255,0,0.14)" vertical={false} />
              <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "#9eb18e", fontSize: 11 }} dy={12} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: "#9eb18e", fontSize: 11 }} />
              <Tooltip contentStyle={{ background: "#101810", border: "1px solid rgba(200,255,0,.22)", borderRadius: 12, color: "#efffe8" }} formatter={(value) => [format(Number(value)), trend?.unit ?? ""]} />
              <Area type="monotone" dataKey="consumption" stroke="#c8ff00" strokeWidth={2.5} fill="url(#analyticsGradient)" />
            </AreaChart></ResponsiveContainer>}
        </div>
        <div className="chart-foot"><span><i className="tiny-dot" /> Measured records only</span><span>{observations} observations</span></div>
      </section>
      <section className="chart-card glass-panel intensity-panel">
        <div className="card-heading">
          <div><span className="section-kicker">PRODUCTION-NORMALIZED PERFORMANCE</span><h3>Resource intensity</h3><p>Consumption per recorded production unit, grouped by facility and department.</p></div>
        </div>
        {intensityError && <div className="import-error" role="alert"><AlertCircle size={17} />{intensityError}</div>}
        {!intensityError && intensity && intensity.items.length === 0 && <div className="chart-empty">No compatible measured records with positive production volume were found in this period.</div>}
        {intensity && intensity.items.length > 0 && <div className="table-scroll">
          <table className="intensity-table">
            <thead><tr><th>Facility</th><th>Department</th><th>Resource</th><th>Consumption / production unit</th><th>Records</th></tr></thead>
            <tbody>{intensity.items.map((item, index) => <tr key={`${item.facility_id}-${item.department ?? "unassigned"}-${item.resource_type}-${item.consumption_unit}-${item.production_unit}-${index}`}>
              <td>{item.facility_id}</td><td>{item.department ?? "Unassigned"}</td><td>{item.resource_type}</td>
              <td>{format(item.consumption_per_production_unit)} {item.consumption_unit} / {item.production_unit}</td><td>{item.record_count}</td>
            </tr>)}</tbody>
          </table>
        </div>}
        {intensity && <div className="chart-foot"><span><i className="tiny-dot" /> Measured records with production volume only</span><span>{intensity.excluded_records_without_production} excluded without production data</span></div>}
        <p className="forecast-hint">Comparisons are valid only within matching resource, consumption-unit and production-unit groups. Records without production volume are excluded rather than treated as zero.</p>
      </section>
    </section>
  );
}
