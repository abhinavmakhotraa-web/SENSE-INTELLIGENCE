import { useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowRight, ArrowUpRight, BrainCircuit, CircleHelp, Command,
  Droplets, Fuel, Gauge, LayoutDashboard, Leaf,
  MoreHorizontal, Settings2, ShieldAlert, SlidersHorizontal, Sparkles, TrendingUp,
  UploadCloud, Waves, Zap
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis
} from "recharts";
import AuthScreen from "./components/AuthScreen";
import DataManagement from "./components/DataManagement";
import ResourceAnalytics from "./components/ResourceAnalytics";
import AnomalyDetection from "./components/AnomalyDetection";
import Optimization from "./components/Optimization";
import Reports from "./components/Reports";
import Forecasting from "./components/Forecasting";
import Settings from "./components/Settings";
import IntelligenceHub from "./components/IntelligenceHub";
import IndustrialFacilityModel from "./components/IndustrialFacilityModel";
import { api } from "./lib/api";
import type { AnomalyRun, AuthSession, ConsumptionTrend, DashboardSummary, ResourceSummary } from "./lib/api";

type Resource = "electricity" | "water" | "fuel";
type Range = "1D" | "7D" | "30D";

const resourceMeta: Record<Resource, { label: string; color: string; icon: typeof Zap }> = {
  electricity: { label: "Electricity", color: "mint", icon: Zap },
  water: { label: "Water", color: "blue", icon: Droplets },
  fuel: { label: "Fuel", color: "violet", icon: Fuel },
};
const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Resource analytics", icon: Activity },
  { label: "Anomaly detection", icon: ShieldAlert },
  { label: "Forecasting", icon: TrendingUp },
  { label: "Optimization", icon: SlidersHorizontal },
  { label: "Reports", icon: Command },
  { label: "Industrial intelligence", icon: BrainCircuit },
];

function dateRange(range: Range, anchor?: string) {
  const end = anchor ? new Date(anchor) : new Date();
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (range === "1D" ? 0 : range === "7D" ? 6 : 29));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}
function formatAmount(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
}
function getResourceSummary(items: ResourceSummary[], resource: Resource) {
  return items.filter(item => item.resource_type === resource);
}

function WorkspaceApp({ session, onLogout, onSwitchAccount, accounts, onSelectAccount, onRemoveAccount }: { session: AuthSession; onLogout: () => void; onSwitchAccount: () => void; accounts: AuthSession[]; onSelectAccount: (account: AuthSession) => void; onRemoveAccount: (userId: string) => void }) {
  const organization = session.organizations[0];
  const [activeNav, setActiveNav] = useState("Overview");
  const [resource, setResource] = useState<Resource>("electricity");
  const [range, setRange] = useState<Range>("7D");
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [trend, setTrend] = useState<ConsumptionTrend | null>(null);
  const [anomalyRun, setAnomalyRun] = useState<AnomalyRun | null>(null);
  const [anomalyError, setAnomalyError] = useState("");
  const [runningAnomaly, setRunningAnomaly] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  const [trendError, setTrendError] = useState("");
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingTrend, setLoadingTrend] = useState(false);
  const [motionEvent, setMotionEvent] = useState("idle");

  useEffect(() => {
    const handleCommandKeys = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(open => !open);
        setCommandQuery("");
      }
      if (event.key === "Escape") setCommandOpen(false);
    };
    window.addEventListener("keydown", handleCommandKeys);
    return () => window.removeEventListener("keydown", handleCommandKeys);
  }, []);

  useEffect(() => {
    const handleExpiredSession = () => onLogout();
    window.addEventListener("sense-auth-expired", handleExpiredSession);
    return () => window.removeEventListener("sense-auth-expired", handleExpiredSession);
  }, [onLogout]);

  useEffect(() => {
    let active = true;
    setLoadingSummary(true);
    api.summary(session.access_token, organization.id)
      .then(data => { if (active) { setSummary(data); setSummaryError(""); } })
      .catch(error => { if (active) { setSummaryError(error instanceof Error ? error.message : "Could not load workspace data."); } })
      .finally(() => { if (active) setLoadingSummary(false); });
    return () => { active = false; };
  }, [session, organization.id]);

  useEffect(() => {
    let clearTimer: number | undefined;
    const handleMotionEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string }>).detail;
      setMotionEvent(detail?.type || "activity");
      if (clearTimer) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => setMotionEvent("idle"), 1900);
    };
    window.addEventListener("sense-motion-event", handleMotionEvent);
    return () => {
      window.removeEventListener("sense-motion-event", handleMotionEvent);
      if (clearTimer) window.clearTimeout(clearTimer);
    };
  }, []);

  useEffect(() => {
    const refreshAfterImport = () => {
      api.summary(session.access_token, organization.id)
        .then(data => { setSummary(data); setSummaryError(""); })
        .catch(error => setSummaryError(error instanceof Error ? error.message : "Could not refresh workspace data."));
    };
    window.addEventListener("sense-data-imported", refreshAfterImport);
    return () => window.removeEventListener("sense-data-imported", refreshAfterImport);
  }, [session.access_token, organization.id]);

  useEffect(() => {
    if (!summary) return;
    let active = true;
    const dates = dateRange(range, summary.latest_record_at ?? undefined);
    setLoadingTrend(true);
    setTrendError("");
    api.trend(session.access_token, organization.id, resource, dates.start, dates.end)
      .then(data => { if (active) setTrend(data); })
      .catch(error => { if (active) { setTrend(null); setTrendError(error instanceof Error ? error.message : "Could not load the consumption trend."); } })
      .finally(() => { if (active) setLoadingTrend(false); });
    return () => { active = false; };
  }, [session, organization.id, resource, range, summary?.latest_record_at]);

  async function runAnomalyAnalysis() {
    setRunningAnomaly(true);
    setAnomalyError("");
    try {
      const result = await api.runAnomaly(session.access_token, organization.id, resource);
      setAnomalyRun(result);
      window.dispatchEvent(new CustomEvent("sense-motion-event", { detail: { type: "anomaly" } }));
    } catch (error) {
      setAnomalyError(error instanceof Error ? error.message : "Anomaly analysis could not be completed.");
    } finally {
      setRunningAnomaly(false);
    }
  }

  const chartData = useMemo(() => (trend?.points ?? []).map(point => ({
    label: new Date(point.day + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    value: point.total_consumption,
    records: point.record_count,
  })), [trend]);
  const todayLabel = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const overviewScope: "measured" | "simulated" | "empty" = (summary?.measured_record_count ?? 0) > 0 ? "measured" : (summary?.simulated_record_count ?? 0) > 0 ? "simulated" : "empty";
  const overviewResources = overviewScope === "empty" ? [] : (summary?.resources ?? []).filter(item => item.data_scope === overviewScope);
  const overviewFacilityCount = overviewScope === "measured" ? (summary?.measured_facility_count ?? 0) : overviewScope === "simulated" ? (summary?.simulated_facility_count ?? 0) : 0;
  const overviewRecordCount = overviewScope === "measured" ? (summary?.measured_record_count ?? 0) : overviewScope === "simulated" ? (summary?.simulated_record_count ?? 0) : 0;
  const resourceCards: { resource: Resource; item: ResourceSummary | null }[] = [];
  (Object.keys(resourceMeta) as Resource[]).forEach(key => {
    const entries = getResourceSummary(overviewResources, key);
    if (entries.length === 0) resourceCards.push({ resource: key, item: null });
    else entries.forEach(item => resourceCards.push({ resource: key, item }));
  });

  return (
    <div className="app-shell">
      <div className="ambient ambient-one" /><div className="ambient ambient-two" />
      <div className="motion-atmosphere" data-event={motionEvent} aria-hidden="true">
        <div className="neural-field">{Array.from({ length: 28 }, (_, index) => <i key={index} className="neural-particle" />)}</div>
        <div className="motion-radar"><i /><i /><i /><span /></div>
        <div className="motion-orbital"><i /><i /><i /><span /></div>
        <div className="motion-waveform"><svg viewBox="0 0 1200 180" preserveAspectRatio="none"><path d="M0 92 C90 92 90 42 180 92 S270 142 360 92 450 42 540 92 630 142 720 92 810 42 900 92 990 142 1080 92 1140 72 1200 92" /><path d="M0 112 C120 112 120 82 240 112 S360 142 480 112 600 82 720 112 840 142 960 112 1080 82 1200 112" /></svg></div>
        <span className="motion-pane pane-one"><i /><i /><i /></span>
        <span className="motion-pane pane-two"><i /><i /><i /></span>
        <span className="motion-pane pane-three"><i /><i /><i /></span>
        <span className="water-drop drop-one" /><span className="water-drop drop-two" />
        <span className="water-drop drop-three" /><span className="water-drop drop-four" />
        <span className="water-drop drop-five" /><span className="water-drop drop-six" />
        <span className="event-flash" />
      </div>
      <header className="spatial-header">
        <div className="spatial-brand">
          <span className="spatial-brand-mark"><Activity size={18}/></span>
          <span className="spatial-brand-copy"><strong>SENSE</strong><small>INTELLIGENCE / RESOURCE SYSTEM</small></span>
        </div>
        <div className="spatial-header-center"><span className="spatial-live-pulse"/>{organization.name}<i/> {organization.role.toUpperCase()} NODE</div>
        <div className="spatial-header-actions">
          <span className="spatial-connection"><i/>{summaryError ? "CONNECTION ATTENTION" : loadingSummary ? "SYNCING" : "SYSTEM CONNECTED"}</span>
          <button className="spatial-command" onClick={() => { setCommandOpen(true); setCommandQuery(""); }} aria-label="Open command palette"><Command size={15}/><span>COMMAND</span><kbd>CTRL K</kbd></button>
          <span className="spatial-user-name">{session.full_name}</span><button className="spatial-user" aria-label="Open profile" onClick={() => setActiveNav("Settings")}>{session.full_name.slice(0,1).toUpperCase()}</button>
        </div>
      </header>
      <main className="main-area spatial-main">
        <div className="content-wrap page-transition" key={activeNav}>

          {activeNav === "Settings" ? <><span className="workspace-identity-a11y">{organization.name}</span><Settings session={session} accounts={accounts} onSelectAccount={onSelectAccount} onRemoveAccount={onRemoveAccount} onReturnToWelcome={onLogout} onSwitchAccount={onSwitchAccount} /></> : activeNav === "Data management" ? <DataManagement session={session} /> : activeNav === "Forecasting" ? <Forecasting session={session} /> : activeNav === "Resource analytics" ? <ResourceAnalytics session={session} /> : activeNav === "Anomaly detection" ? <AnomalyDetection session={session} /> : activeNav === "Optimization" ? <Optimization session={session} /> : activeNav === "Reports" ? <Reports session={session} /> : activeNav === "Industrial intelligence" ? <IntelligenceHub session={session} /> : activeNav === "Overview" ? <>
            <section className="welcome-row reveal reveal-1">
              <div><div className="eyebrow"><span className="eyebrow-line" /> INDUSTRIAL RESOURCE INTELLIGENCE</div><h1>Welcome, <span>{session.full_name.split(" ")[0]}.</span></h1><p className="welcome-subtitle">Your operational picture, built from your organization's data.</p></div>
              <div className="welcome-actions"><div className="date-pill"><span className="date-dot" /> {todayLabel}</div><button className="primary-button" onClick={() => setActiveNav("Data management")}><UploadCloud size={16} /> Import data</button></div>
            </section>

            <section className="observatory-stage reveal reveal-2" aria-label="SENSE spatial intelligence observatory">
              <div className="observatory-heading">
                <span className="observatory-kicker"><i/> SENSE / OBSERVATORY <b>01 — CONTROL FIELD</b></span>
                <h2>Operations, <em>in orbit.</em></h2>
                <p>One spatial view of the resources shaping your operation.</p>
                <div className="observatory-status"><span className="observatory-live-dot"/>{loadingSummary ? "SYNCING WORKSPACE" : summaryError ? "CONNECTION ATTENTION" : "WORKSPACE LINK ACTIVE"}<span className="status-divider"/> {overviewRecordCount.toLocaleString()} {overviewScope.toUpperCase()} OBSERVATIONS</div>
              </div>
              <IndustrialFacilityModel resources={overviewResources} facilityCount={overviewFacilityCount} recordCount={overviewRecordCount} dataScope={overviewScope} onSelectResource={setResource} />
              <div className="observatory-bottomline"><span><i/> SPATIAL ENGINE ONLINE</span><span>RADAR IS A VISUAL INDEX OF STORED RESOURCE CATEGORIES · NOT A LIVE SENSOR FEED</span></div>
            </section>
            <div className={"notice-strip reveal reveal-2 " + (summary?.data_status === "ready" ? "notice-ready" : "")}>
              <div className="notice-icon"><Sparkles size={15} /></div>
              <p>{summaryError ? <><strong>Workspace data unavailable</strong> · {summaryError}</> : loadingSummary ? <><strong>Loading workspace data</strong> · Connecting to the secured workspace API.</> : summary?.data_status === "empty" ? <><strong>No operational records yet</strong> · Import measured CSV or Excel data to populate the dashboard.</> : (summary?.measured_record_count ?? 0) > 0 && (summary?.simulated_record_count ?? 0) > 0 ? <><strong>Measured and simulated records</strong> · Resource panels distinguish historical measurements from sample data; only measured records are used for operational analysis.</> : (summary?.measured_record_count ?? 0) > 0 ? <><strong>Measured historical records</strong> · Calculated from uploaded or user-entered observations; this is not a live sensor feed.</> : <><strong>Simulated starter dataset</strong> · These sample records are for exploring the application and are not real operational measurements.</>}</p>
              <button onClick={() => setActiveNav("Data management")}>Manage data <ArrowUpRight size={14} /></button>
            </div>

            <section className="section-heading"><div><span className="section-kicker">LIVE PICTURE</span><h2>Resource overview</h2></div><span className="subtle-select"><span className="status-dot" /> {overviewFacilityCount} {overviewScope} facilities</span></section>

            <div className="metric-grid">
              {resourceCards.map(({ resource: key, item }, index) => {
                const meta = resourceMeta[key];
                const Icon = meta.icon;
                return <button key={key + "-" + (item?.unit ?? "empty")} className={"metric-card glass-panel reveal reveal-" + Math.min(index + 3, 7) + (resource === key ? " metric-selected" : "")} onClick={() => setResource(key)}>
                  <div className="metric-top"><span className={"metric-icon " + meta.color}><Icon size={18} /></span><span className="metric-menu"><MoreHorizontal size={18} /></span></div>
                  <span className="metric-label">{meta.label} {item ? item.data_scope === "simulated" ? "sample" : "measured" : "awaiting data"}</span>
                  <div className="metric-value">{item ? formatAmount(item.total_consumption) : "—"}<small>{item?.unit ?? "No data"}</small></div>
                  <div className="metric-foot"><span>{item ? item.record_count.toLocaleString() + " records" : "Awaiting imported records"}</span><span>{item?.data_scope === "simulated" ? "Simulated sample" : item ? "Measured records" : "Awaiting import"}</span></div>
                  <div className={"metric-glow " + meta.color} />
                </button>;
              })}
            </div>

            <div className="insight-grid">
              <section className="chart-card glass-panel reveal reveal-6">
                <div className="card-heading"><div><span className="section-kicker">CONSUMPTION PATTERN</span><h3>{resourceMeta[resource].label} usage</h3><p>Daily totals from your imported observations</p></div>
                  <div className="range-switch" role="group" aria-label="Chart time range">{(["1D", "7D", "30D"] as Range[]).map(item => <button key={item} className={range === item ? "selected" : ""} onClick={() => setRange(item)}>{item}</button>)}</div>
                </div>
                <div className="chart-legend"><span className="legend-mark" /> Actual consumption <span className="legend-unit">{trend?.unit ? "· " + trend.unit : "· resource units"}</span></div>
                <div className="chart-wrap">
                  {loadingTrend ? <div className="chart-empty">Loading measured observations...</div> : trendError ? <div className="chart-empty chart-error">{trendError}</div> : chartData.length === 0 ? <div className="chart-empty">No measured {resourceMeta[resource].label.toLowerCase()} records exist in this date range.</div> :
                    <ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
                      <defs><linearGradient id="usageGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#c8ff00" stopOpacity={0.28} /><stop offset="95%" stopColor="#c8ff00" stopOpacity={0} /></linearGradient></defs>
                      <CartesianGrid stroke="rgba(157,181,211,0.09)" vertical={false} />
                      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#73849d", fontSize: 11 }} dy={12} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: "#73849d", fontSize: 11 }} />
                      <Tooltip contentStyle={{ background: "#101810", border: "1px solid rgba(155,190,220,.18)", borderRadius: 12, color: "#eaf5ff" }} formatter={(value) => [formatAmount(Number(value)), trend?.unit ?? ""]} />
                      <Area type="monotone" dataKey="value" name="Consumption" stroke="#c8ff00" strokeWidth={2.5} fill="url(#usageGradient)" activeDot={{ r: 5, fill: "#c8ff00", stroke: "#0c1826", strokeWidth: 3 }} />
                    </AreaChart></ResponsiveContainer>}
                </div>
                <div className="chart-foot"><span><i className="tiny-dot" /> Persisted operational records</span><span>{trend?.points.reduce((sum, point) => sum + point.record_count, 0) ?? 0} observations in range</span></div>
              </section>

              <section className="anomaly-card glass-panel reveal reveal-7">
                <div className="card-heading anomaly-heading"><div><span className="section-kicker">ANALYSIS STATUS</span><h3>Anomaly detection</h3><p>Isolation Forest · measured records only</p></div><ShieldAlert size={18} className="muted-icon" /></div>
                <div className="anomaly-score"><div className="score-ring"><span>{anomalyRun ? anomalyRun.anomalies_found.toString().padStart(2, "0") : "—"}</span></div><div><strong>{anomalyRun ? (anomalyRun.status === "insufficient_data" ? "More history required" : "Analysis completed") : "Analysis not run"}</strong><p>{anomalyRun ? anomalyRun.total_records + " records · " + anomalyRun.groups_evaluated + " eligible groups" : "No anomaly result is being assumed."}</p></div></div>
                {anomalyError && <p className="anomaly-error" role="alert">{anomalyError}</p>}
                {anomalyRun?.status === "insufficient_data" && <div className="analysis-note"><Activity size={17} /><p>At least 30 measured observations are required for each facility, resource and unit group.</p></div>}
                {anomalyRun && anomalyRun.status === "completed" && anomalyRun.findings.length === 0 && <div className="analysis-note"><Activity size={17} /><p>No records were flagged in this run. This does not prove that the operation is free of faults.</p></div>}
                {anomalyRun && anomalyRun.findings.length > 0 && <div className="anomaly-results">{anomalyRun.findings.slice(0, 4).map(finding => <div className="anomaly-result" key={finding.id}><span className={"severity " + finding.severity + "-text"}>{finding.severity}</span><div><strong>{finding.facility_id} · {finding.resource_type}</strong><p>{formatAmount(finding.observed_value)} {finding.unit} · {finding.explanation}</p></div></div>)}</div>}
                <button className="text-link" disabled={runningAnomaly} onClick={runAnomalyAnalysis}>{runningAnomaly ? "Running analysis..." : "Run anomaly analysis"} <ArrowUpRight size={14} /></button>
              </section>
            </div>

            <section className="bottom-grid">
              <div className="bottom-card glass-panel"><div className="bottom-icon aqua-icon"><Gauge size={18} /></div><div><span className="section-kicker">DATA READINESS</span><h3>{summary?.record_count ?? 0} observations stored</h3><p>{summary?.latest_record_at ? "Latest measured observation: " + new Date(summary.latest_record_at).toLocaleString() : "Import measured historical resource and production data to establish an operational baseline. Simulated starter records remain clearly separated."}</p></div><button onClick={() => setActiveNav("Data management")}>Manage data <ArrowUpRight size={14} /></button></div>
              <div className="bottom-card glass-panel"><div className="bottom-icon violet-icon"><Leaf size={18} /></div><div><span className="section-kicker">OPTIMIZATION</span><h3>Recommendations require validated baselines</h3><p>No savings estimate will be displayed until the underlying data and assumptions can be checked.</p></div><button onClick={() => setActiveNav("Optimization")}>Explore <ArrowUpRight size={14} /></button></div>
            </section>
          </> : <section className="module-placeholder glass-panel"><span className="section-kicker">WORKSPACE MODULE</span><h2>{activeNav}</h2><p>This module is not enabled yet. It will be connected to validated organization data before showing results.</p><button className="primary-button" onClick={() => setActiveNav("Overview")}>Return to overview</button></section>}
          <footer className="footer"><span>© {new Date().getFullYear()} SENSE INTELLIGENCE</span><span><Waves size={13} /> Clarity for every resource.</span><button><CircleHelp size={13} /> Help centre</button></footer>
        </div>
      </main>
      <nav className="spatial-dock" aria-label="SENSE workspace navigation">
        <span className="spatial-dock-label">NAVIGATE</span>
        {[...navigation, { label: "Data management", icon: UploadCloud }, { label: "Settings", icon: Settings2 }].map(item => {
          const Icon = item.icon;
          return <button key={item.label} title={item.label} aria-label={item.label} className={"spatial-dock-item " + (activeNav === item.label ? "active" : "")} onClick={() => setActiveNav(item.label)}>
            <Icon size={17} strokeWidth={1.7}/><span>{item.label}</span>
          </button>;
        })}
        <span className="spatial-dock-profile" title={session.email}>{session.full_name.slice(0,1).toUpperCase()}</span>
      </nav>
      {commandOpen && <div className="command-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setCommandOpen(false); }}>
        <section className="command-palette" role="dialog" aria-modal="true" aria-label="SENSE command palette">
          <div className="command-palette-head"><Command size={17}/><input autoFocus value={commandQuery} onChange={event => setCommandQuery(event.target.value)} placeholder="Search modules and actions..." aria-label="Search commands"/><kbd>ESC</kbd></div>
          <div className="command-palette-label">NAVIGATE WORKSPACE</div>
          {["Overview","Resource analytics","Anomaly detection","Forecasting","Optimization","Reports","Data management","Settings"].filter(label => label.toLowerCase().includes(commandQuery.trim().toLowerCase())).map((label,index) => {
            const Icon = label === "Overview" ? LayoutDashboard : label === "Resource analytics" ? Activity : label === "Anomaly detection" ? ShieldAlert : label === "Forecasting" ? TrendingUp : label === "Optimization" ? SlidersHorizontal : label === "Reports" ? Command : label === "Data management" ? UploadCloud : Settings2;
            return <button className="command-result" key={label} onClick={() => { setActiveNav(label); setCommandOpen(false); }}><Icon size={16}/><span>{label}</span><kbd>{index+1}</kbd><ArrowUpRight size={13}/></button>;
          })}
          {["Overview","Resource analytics","Anomaly detection","Forecasting","Optimization","Reports","Data management","Settings"].filter(label => label.toLowerCase().includes(commandQuery.trim().toLowerCase())).length === 0 && <p className="command-empty">No matching workspace commands.</p>}
          <div className="command-palette-foot"><span>TYPE TO FILTER</span><span>TAB TO FOCUS · CLICK TO OPEN</span><span>ESC TO CLOSE</span></div>
        </section>
      </div>}
    </div>
  );
}

function EntryScreen({ onLogin, onGetStarted }: { onLogin: () => void; onGetStarted: () => void }) {
  return (
    <main className="entry-screen">
      <div className="entry-grain" aria-hidden="true" />
      <div className="entry-atmosphere" aria-hidden="true">
        <span className="entry-orbit entry-orbit-a" /><span className="entry-orbit entry-orbit-b" />
        <span className="entry-orbit entry-orbit-c" />
        <span className="entry-pane entry-pane-a"><i/><i/><i/><b/><em/></span>
        <span className="entry-pane entry-pane-b"><i/><i/><i/><b/><em/></span>
        <span className="entry-pane entry-pane-c"><i/><i/><i/><b/><em/></span>
        <span className="entry-pane entry-pane-d"><i/><i/><i/><b/><em/></span>
        <span className="entry-pane entry-pane-e"><i/><i/><i/><b/><em/></span>
        <span className="entry-drop entry-drop-a"/><span className="entry-drop entry-drop-b"/>
        <span className="entry-drop entry-drop-c"/><span className="entry-drop entry-drop-d"/>
        <span className="entry-drop entry-drop-e"/><span className="entry-drop entry-drop-f"/>
        <span className="entry-light entry-light-a"/><span className="entry-light entry-light-b"/>
      </div>
      <header className="entry-header">
        <div className="entry-brand"><span className="entry-brand-mark"><Activity size={19}/></span><span><strong>SENSE</strong><small>INTELLIGENCE</small></span></div>
        <span className="entry-header-note"><i/> INDUSTRIAL RESOURCE INTELLIGENCE</span>
      </header>
      <section className="entry-center">
        <div className="entry-center-orb" aria-hidden="true">
          <span className="entry-orb-ring ring-one"/><span className="entry-orb-ring ring-two"/>
          <span className="entry-orb-ring ring-three"/>
          <span className="entry-orb-core"><Activity size={34} strokeWidth={1.2}/></span>
          <i className="entry-orb-node node-one"/><i className="entry-orb-node node-two"/><i className="entry-orb-node node-three"/>
        </div>
        <div className="entry-overline"><span/> A CLEARER VIEW OF EVERY RESOURCE <span/></div>
        <h1>Intelligence<br/><em>in motion.</em></h1>
        <p className="entry-description">Understand your resources. Detect what matters.<br/>Make every operational decision more informed.</p>
        <div className="entry-actions">
          <button className="entry-primary" onClick={onGetStarted}>Get started <ArrowRight size={17}/></button>
          <button className="entry-secondary" onClick={onLogin}>Log in <ArrowRight size={15}/></button>
        </div>
        <div className="entry-trust"><span><i/> RESOURCE VISIBILITY</span><b/><span>ANOMALY INTELLIGENCE</span><b/><span>SMARTER OPERATIONS</span></div>
      </section>
      <footer className="entry-footer"><span>© {new Date().getFullYear()} SENSE INTELLIGENCE</span><span>CLARITY FOR EVERY RESOURCE</span></footer>
    </main>
  );
}

function App() {
  const [accounts, setAccounts] = useState<AuthSession[]>(() => {
    try {
      const stored = sessionStorage.getItem("sense-intelligence-sessions");
      const list = stored ? JSON.parse(stored) as AuthSession[] : [];
      const current = sessionStorage.getItem("sense-intelligence-session");
      if (current) {
        const active = JSON.parse(current) as AuthSession;
        if (!list.some(item => item.user_id === active.user_id)) list.push(active);
      }
      return list.filter(item => item && item.access_token && item.organizations?.length);
    } catch { return []; }
  });
  const [session, setSession] = useState<AuthSession | null>(() => {
    const stored = sessionStorage.getItem("sense-intelligence-session");
    if (!stored) return null;
    try { return JSON.parse(stored) as AuthSession; } catch { sessionStorage.removeItem("sense-intelligence-session"); return null; }
  });
  const [showAuth, setShowAuth] = useState(() => window.location.pathname === "/reset-password");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  function persistAccounts(next: AuthSession[]) {
    setAccounts(next);
    sessionStorage.setItem("sense-intelligence-sessions", JSON.stringify(next));
  }
  function authenticate(next: AuthSession) {
    if (!next.organizations.length) return;
    const updated = [...accounts.filter(item => item.user_id !== next.user_id), next];
    persistAccounts(updated);
    sessionStorage.setItem("sense-intelligence-session", JSON.stringify(next));
    setSession(next);
    setShowAuth(false);
  }
  function selectAccount(next: AuthSession) {
    sessionStorage.setItem("sense-intelligence-session", JSON.stringify(next));
    setSession(next);
    setShowAuth(false);
  }
  function logout() {
    sessionStorage.removeItem("sense-intelligence-session");
    setSession(null);
    setShowAuth(false);
  }
  function removeAccount(userId: string) {
    const account = accounts.find(item => item.user_id === userId);
    if (!account || !window.confirm(`Remove ${account.email} from the accounts saved in this browser tab? This will not delete the SENSE account or its organization data.`)) return;
    const remaining = accounts.filter(item => item.user_id !== userId);
    persistAccounts(remaining);
    if (session?.user_id === userId) {
      if (remaining.length > 0) selectAccount(remaining[0]);
      else {
        sessionStorage.removeItem("sense-intelligence-session");
        setSession(null);
        setShowAuth(false);
      }
    }
  }
  function switchAccount() {
    setAuthMode("login");
    setShowAuth(true);
  }
  if (session && !showAuth && window.location.pathname !== "/reset-password") return <WorkspaceApp session={session} accounts={accounts} onSelectAccount={selectAccount} onRemoveAccount={removeAccount} onLogout={logout} onSwitchAccount={switchAccount} />;
  if (!showAuth && window.location.pathname !== "/reset-password") return <EntryScreen onLogin={() => { setAuthMode("login"); setShowAuth(true); }} onGetStarted={() => { setAuthMode("register"); setShowAuth(true); }} />;
  return <AuthScreen initialMode={authMode} onBack={() => setShowAuth(false)} onAuthenticated={authenticate} />;
}

export default App;
