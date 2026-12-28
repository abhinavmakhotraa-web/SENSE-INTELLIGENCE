import { useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowRight, ArrowUpRight, ChevronDown, CircleHelp, Command,
  Droplets, Factory, Fuel, Gauge, LayoutDashboard, Leaf, Menu,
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

function WorkspaceApp({ session, onLogout, onSwitchAccount }: { session: AuthSession; onLogout: () => void; onSwitchAccount: () => void }) {
  const organization = session.organizations[0];
  const [activeNav, setActiveNav] = useState("Overview");
  const [resource, setResource] = useState<Resource>("electricity");
  const [range, setRange] = useState<Range>("7D");
  const [sidebarOpen, setSidebarOpen] = useState(false);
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
  const resourceCards: { resource: Resource; item: ResourceSummary | null }[] = [];
  (Object.keys(resourceMeta) as Resource[]).forEach(key => {
    const entries = getResourceSummary(summary?.resources ?? [], key);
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
      <aside className={"sidebar glass-panel " + (sidebarOpen ? "sidebar-open" : "")}>
        <div className="brand-lockup">
          <div className="brand-mark"><Activity size={19} strokeWidth={2.3} /></div>
          <div><span className="brand-name">SENSE</span><span className="brand-sub">INTELLIGENCE</span></div>
          <button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}>×</button>
        </div>
        <div className="workspace-switcher">
          <div className="workspace-icon"><Factory size={17} /></div>
          <div className="workspace-copy"><strong>{organization.name}</strong><span>{organization.role} workspace</span></div>
          <ChevronDown size={15} className="muted-icon" />
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Main navigation">
          {navigation.map(item => {
            const Icon = item.icon;
            return <button key={item.label} className={"nav-item " + (activeNav === item.label ? "active" : "")} onClick={() => { setActiveNav(item.label); setSidebarOpen(false); }}>
              <Icon size={17} strokeWidth={1.8} /><span>{item.label}</span>
            </button>;
          })}
        </nav>
        <div className="nav-caption tools-caption">MANAGEMENT</div>
        <button className={"nav-item " + (activeNav === "Data management" ? "active" : "")} onClick={() => setActiveNav("Data management")}><UploadCloud size={17} /><span>Data management</span></button>
        <button className={"nav-item " + (activeNav === "Settings" ? "active" : "")} onClick={() => setActiveNav("Settings")}><Settings2 size={17} /><span>Settings</span></button>
        <div className="sidebar-bottom">
          <div className="insight-mini"><div className="insight-orb"><Sparkles size={16} /></div><strong>Intelligence, in motion.</strong><p>Turn resource signals into smarter operations.</p><button onClick={() => setActiveNav("Optimization")}>Explore insights <ArrowUpRight size={13} /></button></div>
          <div className="profile-row"><div className="avatar">{session.full_name.slice(0, 1).toUpperCase()}</div><div className="profile-copy"><strong>{session.full_name}</strong><span>{session.email}</span></div></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Menu size={19} /></button><div className="breadcrumb">Workspace <span>/</span> <strong>{activeNav}</strong></div></div>
          <div className="topbar-actions"><div className="system-status"><span className={"status-dot " + (summaryError ? "status-error" : "")} />{summaryError ? "API connection issue" : loadingSummary ? "Connecting to workspace" : "Live data connection"}</div><div className="top-avatar">{session.full_name.slice(0, 1).toUpperCase()}</div></div>
        </header>

        <div className="content-wrap page-transition" key={activeNav}>
          {activeNav === "Settings" ? <Settings session={session} onReturnToWelcome={onLogout} onSwitchAccount={onSwitchAccount} /> : activeNav === "Data management" ? <DataManagement session={session} /> : activeNav === "Forecasting" ? <Forecasting session={session} /> : activeNav === "Resource analytics" ? <ResourceAnalytics session={session} /> : activeNav === "Anomaly detection" ? <AnomalyDetection session={session} /> : activeNav === "Optimization" ? <Optimization session={session} /> : activeNav === "Reports" ? <Reports session={session} /> : activeNav === "Overview" ? <>
            <section className="welcome-row reveal reveal-1">
              <div><div className="eyebrow"><span className="eyebrow-line" /> INDUSTRIAL RESOURCE INTELLIGENCE</div><h1>Welcome, <span>{session.full_name.split(" ")[0]}.</span></h1><p className="welcome-subtitle">Your operational picture, built from your organization's data.</p></div>
              <div className="welcome-actions"><div className="date-pill"><span className="date-dot" /> {todayLabel}</div><button className="primary-button" onClick={() => setActiveNav("Data management")}><UploadCloud size={16} /> Import data</button></div>
            </section>

            <section className="spatial-overview reveal reveal-2" aria-label="Industrial operations visual overview">
              <div className="spatial-copy">
                <span className="spatial-kicker">SENSE INTELLIGENCE · CONTROL CENTER</span>
                <h2>See the signals.<br/><em>Shape what’s next.</em></h2>
                <p>A unified view of electricity, water and fuel performance across your facilities.</p>
                <div className="spatial-live"><span className="spatial-pulse"/>{loadingSummary ? "Syncing workspace" : summaryError ? "Connection needs attention" : "Workspace connection active"}</div>
              </div>
              <div className="spatial-visual" aria-hidden="true">
                <div className="spatial-orbit orbit-a"/><div className="spatial-orbit orbit-b"/>
                <div className="spatial-core">
                  <svg viewBox="0 0 300 250" role="presentation">
                    <defs><linearGradient id="plantGlass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#b8fff0" stopOpacity=".95"/><stop offset="1" stopColor="#4b9fc3" stopOpacity=".55"/></linearGradient><linearGradient id="plantSide" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4b9ab2"/><stop offset="1" stopColor="#203e68"/></linearGradient></defs>
                    <path d="M45 181 148 123 258 181 153 239Z" fill="#4bb8b1" opacity=".16" stroke="#78e5d5" strokeOpacity=".45"/>
                    <path d="M78 166V91l55-31 56 31v75l-55 31Z" fill="url(#plantSide)" stroke="#9ceee2" strokeOpacity=".8" strokeWidth="1.5"/>
                    <path d="m133 60 56 31-56 32-55-32Z" fill="#8ee7dc" fillOpacity=".32" stroke="#b5fff0" strokeOpacity=".8"/>
                    <path d="M133 123v74l56-31V91Z" fill="#244b70" stroke="#8de4d7" strokeOpacity=".65"/>
                    <path d="M96 104h21v20H96zm35 0h21v20h-21zm-35 31h21v20H96zm35 0h21v20h-21z" fill="#a9f4e5" opacity=".72"/>
                    <path d="M164 92V49l15-9v61M174 40l8-8 8 8" fill="none" stroke="#9beee1" strokeWidth="5" strokeLinecap="round"/>
                    <path d="M189 145h27v42l-27 15" fill="none" stroke="#8ce5d7" strokeWidth="3" opacity=".85"/>
                    <path d="M66 183 47 194l22 13 20-12m98 24 22 13 28-16-21-12" fill="none" stroke="#7ddfd2" strokeWidth="2" opacity=".8"/>
                    <circle cx="133" cy="91" r="5" fill="#d4fff5"/><circle cx="189" cy="112" r="4" fill="#d4fff5"/>
                  </svg>
                </div>
                <span className="orbit-tag tag-energy"><i/> ENERGY</span><span className="orbit-tag tag-water"><i/> WATER</span><span className="orbit-tag tag-fuel"><i/> FUEL</span>
              </div>
              <div className="spatial-stats">
                <div className="spatial-stat-head"><span>WORKSPACE SNAPSHOT</span><span className="snapshot-dot"/></div>
                <div className="spatial-stat"><span className="spatial-stat-icon energy">↗</span><div><small>Facilities monitored</small><strong>{summary?.facility_count ?? "—"}</strong></div></div>
                <div className="spatial-stat"><span className="spatial-stat-icon water">◌</span><div><small>Observations stored</small><strong>{summary?.record_count?.toLocaleString() ?? "—"}</strong></div></div>
                <div className="spatial-stat"><span className="spatial-stat-icon fuel">⌁</span><div><small>Resource categories</small><strong>{summary?.resources?.length ?? "—"} <small className="spatial-stat-unit">tracked</small></strong></div></div>
                <p className="spatial-footnote">Values reflect persisted workspace records.</p>
              </div>
            </section>
            <div className={"notice-strip reveal reveal-2 " + (summary?.data_status === "ready" ? "notice-ready" : "")}>
              <div className="notice-icon"><Sparkles size={15} /></div>
              <p>{summaryError ? <><strong>Workspace data unavailable</strong> · {summaryError}</> : loadingSummary ? <><strong>Loading operational data</strong> · Connecting to the secured workspace API.</> : summary?.data_status === "empty" ? <><strong>No operational records yet</strong> · Import measured CSV or Excel data to populate the dashboard.</> : <><strong>Live operational data</strong> · Metrics below are calculated from persisted uploaded or user-entered records.</>}</p>
              <button onClick={() => setActiveNav("Data management")}>Manage data <ArrowUpRight size={14} /></button>
            </div>

            <section className="section-heading"><div><span className="section-kicker">LIVE PICTURE</span><h2>Resource overview</h2></div><span className="subtle-select"><span className="status-dot" /> {summary?.facility_count ?? 0} facilities</span></section>

            <div className="metric-grid">
              {resourceCards.map(({ resource: key, item }, index) => {
                const meta = resourceMeta[key];
                const Icon = meta.icon;
                return <button key={key + "-" + (item?.unit ?? "empty")} className={"metric-card glass-panel reveal reveal-" + Math.min(index + 3, 7) + (resource === key ? " metric-selected" : "")} onClick={() => setResource(key)}>
                  <div className="metric-top"><span className={"metric-icon " + meta.color}><Icon size={18} /></span><span className="metric-menu"><MoreHorizontal size={18} /></span></div>
                  <span className="metric-label">{meta.label} consumption</span>
                  <div className="metric-value">{item ? formatAmount(item.total_consumption) : "—"}<small>{item?.unit ?? "No data"}</small></div>
                  <div className="metric-foot"><span>{item ? item.record_count.toLocaleString() + " records" : "Awaiting imported records"}</span><span>Persisted data</span></div>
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
                      <defs><linearGradient id="usageGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#72e6d2" stopOpacity={0.28} /><stop offset="95%" stopColor="#72e6d2" stopOpacity={0} /></linearGradient></defs>
                      <CartesianGrid stroke="rgba(157,181,211,0.09)" vertical={false} />
                      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#73849d", fontSize: 11 }} dy={12} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: "#73849d", fontSize: 11 }} />
                      <Tooltip contentStyle={{ background: "#111d30", border: "1px solid rgba(155,190,220,.18)", borderRadius: 12, color: "#eaf5ff" }} formatter={(value) => [formatAmount(Number(value)), trend?.unit ?? ""]} />
                      <Area type="monotone" dataKey="value" name="Consumption" stroke="#72e6d2" strokeWidth={2.5} fill="url(#usageGradient)" activeDot={{ r: 5, fill: "#72e6d2", stroke: "#0c1826", strokeWidth: 3 }} />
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
              <div className="bottom-card glass-panel"><div className="bottom-icon aqua-icon"><Gauge size={18} /></div><div><span className="section-kicker">DATA READINESS</span><h3>{summary?.record_count ?? 0} observations stored</h3><p>{summary?.latest_record_at ? "Latest observation: " + new Date(summary.latest_record_at).toLocaleString() : "Import historical resource and production data to establish an operational baseline."}</p></div><button onClick={() => setActiveNav("Data management")}>Manage data <ArrowUpRight size={14} /></button></div>
              <div className="bottom-card glass-panel"><div className="bottom-icon violet-icon"><Leaf size={18} /></div><div><span className="section-kicker">OPTIMIZATION</span><h3>Recommendations require validated baselines</h3><p>No savings estimate will be displayed until the underlying data and assumptions can be checked.</p></div><button onClick={() => setActiveNav("Optimization")}>Explore <ArrowUpRight size={14} /></button></div>
            </section>
          </> : <section className="module-placeholder glass-panel"><span className="section-kicker">WORKSPACE MODULE</span><h2>{activeNav}</h2><p>This module is not enabled yet. It will be connected to validated organization data before showing results.</p><button className="primary-button" onClick={() => setActiveNav("Overview")}>Return to overview</button></section>}
          <footer className="footer"><span>© {new Date().getFullYear()} SENSE INTELLIGENCE</span><span><Waves size={13} /> Clarity for every resource.</span><button><CircleHelp size={13} /> Help centre</button></footer>
        </div>
      </main>
      {sidebarOpen && <button className="mobile-scrim" aria-label="Close navigation overlay" onClick={() => setSidebarOpen(false)} />}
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
  const [session, setSession] = useState<AuthSession | null>(() => {
    const stored = sessionStorage.getItem("sense-intelligence-session");
    if (!stored) return null;
    try { return JSON.parse(stored) as AuthSession; } catch { sessionStorage.removeItem("sense-intelligence-session"); return null; }
  });
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  function authenticate(next: AuthSession) {
    if (!next.organizations.length) return;
    sessionStorage.setItem("sense-intelligence-session", JSON.stringify(next));
    setSession(next);
  }
  function logout() {
    sessionStorage.removeItem("sense-intelligence-session");
    setSession(null);
    setShowAuth(false);
  }
  function switchAccount() {
    sessionStorage.removeItem("sense-intelligence-session");
    setSession(null);
    setAuthMode("login");
    setShowAuth(true);
  }
  if (session) return <WorkspaceApp session={session} onLogout={logout} onSwitchAccount={switchAccount} />;
  if (!showAuth) return <EntryScreen onLogin={() => { setAuthMode("login"); setShowAuth(true); }} onGetStarted={() => { setAuthMode("register"); setShowAuth(true); }} />;
  return <AuthScreen initialMode={authMode} onBack={() => setShowAuth(false)} onAuthenticated={authenticate} />;
}

export default App;
