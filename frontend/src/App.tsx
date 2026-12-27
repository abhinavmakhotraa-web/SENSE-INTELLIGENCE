import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, ChevronDown, CircleHelp,
  Command, Factory, Gauge, LayoutDashboard, Leaf, Menu, Search, Settings2,
  ShieldAlert, Sparkles, TrendingUp, UploadCloud, Waves, Zap, Droplets,
  Fuel, SlidersHorizontal, MoreHorizontal, ArrowUpRight as ExternalLink
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis
} from "recharts";

type Resource = "Electricity" | "Water" | "Fuel";
type Range = "24H" | "7D" | "30D";

const seriesByRange: Record<Range, { label: string; value: number }[]> = {
  "24H": [
    { label: "00:00", value: 46 }, { label: "03:00", value: 39 },
    { label: "06:00", value: 55 }, { label: "09:00", value: 78 },
    { label: "12:00", value: 70 }, { label: "15:00", value: 91 },
    { label: "18:00", value: 66 }, { label: "21:00", value: 52 }
  ],
  "7D": [
    { label: "Mon", value: 52 }, { label: "Tue", value: 63 },
    { label: "Wed", value: 57 }, { label: "Thu", value: 76 },
    { label: "Fri", value: 68 }, { label: "Sat", value: 44 },
    { label: "Sun", value: 39 }
  ],
  "30D": [
    { label: "W1", value: 54 }, { label: "W2", value: 62 },
    { label: "W3", value: 59 }, { label: "W4", value: 72 }
  ]
};

const resources: { name: Resource; amount: string; unit: string; change: string; positive: boolean; color: string }[] = [
  { name: "Electricity", amount: "284.6", unit: "MWh", change: "8.2%", positive: false, color: "mint" },
  { name: "Water", amount: "1,842", unit: "m³", change: "3.4%", positive: true, color: "blue" },
  { name: "Fuel", amount: "18.4", unit: "kL", change: "5.1%", positive: true, color: "violet" }
];

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Resource analytics", icon: Activity },
  { label: "Anomaly detection", icon: ShieldAlert, count: "4" },
  { label: "Forecasting", icon: TrendingUp },
  { label: "Optimization", icon: SlidersHorizontal },
  { label: "Reports", icon: Command }
];

function App() {
  const [activeNav, setActiveNav] = useState("Overview");
  const [resource, setResource] = useState<Resource>("Electricity");
  const [range, setRange] = useState<Range>("7D");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const chartData = useMemo(() => seriesByRange[range], [range]);

  return (
    <div className="app-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <aside className={`sidebar glass-panel ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><Activity size={19} strokeWidth={2.3} /></div>
          <div><span className="brand-name">SENSE</span><span className="brand-sub">INTELLIGENCE</span></div>
          <button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}>×</button>
        </div>

        <div className="workspace-switcher">
          <div className="workspace-icon"><Factory size={17} /></div>
          <div className="workspace-copy"><strong>Northstar Industries</strong><span>Enterprise workspace</span></div>
          <ChevronDown size={15} className="muted-icon" />
        </div>

        <div className="nav-caption">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Main navigation">
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.label} className={`nav-item ${activeNav === item.label ? "active" : ""}`}
                onClick={() => { setActiveNav(item.label); setSidebarOpen(false); }}>
                <Icon size={17} strokeWidth={1.8} />
                <span>{item.label}</span>
                {item.count && <span className="nav-count">{item.count}</span>}
              </button>
            );
          })}
        </nav>

        <div className="nav-caption tools-caption">MANAGEMENT</div>
        <button className="nav-item" onClick={() => setActiveNav("Data management")}><UploadCloud size={17} /><span>Data management</span></button>
        <button className="nav-item" onClick={() => setActiveNav("Settings")}><Settings2 size={17} /><span>Settings</span></button>

        <div className="sidebar-bottom">
          <div className="insight-mini">
            <div className="insight-orb"><Sparkles size={16} /></div>
            <strong>Intelligence, in motion.</strong>
            <p>Turn resource signals into smarter operations.</p>
            <button onClick={() => setActiveNav("Optimization")}>Explore insights <ExternalLink size={13} /></button>
          </div>
          <div className="profile-row">
            <div className="avatar">NS</div>
            <div className="profile-copy"><strong>Northstar Admin</strong><span>Administrator</span></div>
            <MoreHorizontal size={18} className="muted-icon" />
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Menu size={19} /></button>
            <div className="breadcrumb">Workspace <span>/</span> <strong>{activeNav}</strong></div>
          </div>
          <div className="topbar-actions">
            <div className="system-status"><span className="status-dot" /> All systems operational</div>
            <button className="icon-button search-button" aria-label="Search"><Search size={18} /></button>
            <button className="icon-button notification-button" aria-label="Notifications"><Bell size={18} /><i /></button>
            <div className="top-avatar">NS</div>
          </div>
        </header>

        <div className="content-wrap">
          <motion.section className="welcome-row" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55 }}>
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> INDUSTRIAL RESOURCE INTELLIGENCE</div>
              <h1>Good morning, <span>Northstar.</span></h1>
              <p className="welcome-subtitle">A clearer picture of your operations starts here.</p>
            </div>
            <div className="welcome-actions">
              <div className="date-pill"><span className="date-dot" /> Monday, 27 December 2026</div>
              <button className="primary-button" onClick={() => setActiveNav("Data management")}><UploadCloud size={16} /> Import data</button>
            </div>
          </motion.section>

          <motion.div className="notice-strip" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.18 }}>
            <div className="notice-icon"><Sparkles size={15} /></div>
            <p><strong>Workspace preview</strong> · Illustrative figures are shown until your organization imports its operational data.</p>
            <button onClick={() => setActiveNav("Data management")}>Connect data <ArrowUpRight size={14} /></button>
          </motion.div>

          <section className="section-heading">
            <div><span className="section-kicker">LIVE PICTURE</span><h2>Resource overview</h2></div>
            <button className="subtle-select"><span className="status-dot" /> All facilities <ChevronDown size={14} /></button>
          </section>

          <div className="metric-grid">
            {resources.map((item, index) => {
              const Icon = item.name === "Electricity" ? Zap : item.name === "Water" ? Droplets : Fuel;
              return (
                <motion.button key={item.name} className={`metric-card glass-panel ${resource === item.name ? "metric-selected" : ""}`}
                  onClick={() => setResource(item.name)} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.12 + index * 0.08, duration: 0.45 }}>
                  <div className="metric-top"><span className={`metric-icon ${item.color}`}><Icon size={18} /></span><span className="metric-menu"><MoreHorizontal size={18} /></span></div>
                  <span className="metric-label">{item.name} consumption</span>
                  <div className="metric-value">{item.amount}<small>{item.unit}</small></div>
                  <div className="metric-foot"><span className={item.positive ? "trend-good" : "trend-warn"}>{item.positive ? <ArrowDownRight size={14} /> : <ArrowUpRight size={14} />}{item.change}</span><span>vs. previous period</span></div>
                  <div className={`metric-glow ${item.color}`} />
                </motion.button>
              );
            })}
          </div>

          <div className="insight-grid">
            <motion.section className="chart-card glass-panel" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.28 }}>
              <div className="card-heading">
                <div><span className="section-kicker">CONSUMPTION PATTERN</span><h3>{resource} usage</h3><p>Resource demand across your operation</p></div>
                <div className="range-switch" role="group" aria-label="Chart time range">
                  {(["24H", "7D", "30D"] as Range[]).map((item) => <button key={item} className={range === item ? "selected" : ""} onClick={() => setRange(item)}>{item}</button>)}
                </div>
              </div>
              <div className="chart-legend"><span className="legend-mark" /> Actual consumption <span className="legend-unit">· normalized index</span></div>
              <div className="chart-wrap">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
                    <defs><linearGradient id="usageGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#72e6d2" stopOpacity={0.28} /><stop offset="95%" stopColor="#72e6d2" stopOpacity={0} /></linearGradient></defs>
                    <CartesianGrid stroke="rgba(157,181,211,0.09)" vertical={false} />
                    <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#73849d", fontSize: 11 }} dy={12} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fill: "#73849d", fontSize: 11 }} />
                    <Tooltip contentStyle={{ background: "#111d30", border: "1px solid rgba(155,190,220,.18)", borderRadius: 12, color: "#eaf5ff" }} />
                    <Area type="monotone" dataKey="value" stroke="#72e6d2" strokeWidth={2.5} fill="url(#usageGradient)" activeDot={{ r: 5, fill: "#72e6d2", stroke: "#0c1826", strokeWidth: 3 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="chart-foot"><span><i className="tiny-dot" /> Illustrative dataset</span><span>Updated when data is imported</span></div>
            </motion.section>

            <motion.section className="anomaly-card glass-panel" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.38 }}>
              <div className="card-heading anomaly-heading"><div><span className="section-kicker">ATTENTION REQUIRED</span><h3>Anomaly signals</h3><p>Items flagged for investigation</p></div><button className="icon-button" aria-label="More anomaly options"><MoreHorizontal size={18} /></button></div>
              <div className="anomaly-score"><div className="score-ring"><span>04</span></div><div><strong>Signals to review</strong><p>Illustrative preview only</p></div></div>
              <div className="anomaly-list">
                <div className="anomaly-item"><span className="anomaly-symbol high"><Zap size={14} /></span><div><strong>Electricity load deviation</strong><span>Manufacturing · Line 02</span></div><span className="severity high-text">High</span></div>
                <div className="anomaly-item"><span className="anomaly-symbol medium"><Droplets size={14} /></span><div><strong>Water usage variance</strong><span>Processing · Unit 04</span></div><span className="severity medium-text">Medium</span></div>
                <div className="anomaly-item"><span className="anomaly-symbol low"><Fuel size={14} /></span><div><strong>Fuel baseline drift</strong><span>Utilities · Boiler 01</span></div><span className="severity low-text">Low</span></div>
              </div>
              <button className="text-link" onClick={() => setActiveNav("Anomaly detection")}>View anomaly centre <ArrowUpRight size={14} /></button>
            </motion.section>
          </div>

          <section className="bottom-grid">
            <div className="bottom-card glass-panel"><div className="bottom-icon aqua-icon"><Gauge size={18} /></div><div><span className="section-kicker">EFFICIENCY PULSE</span><h3>Build your operational baseline</h3><p>Import historical usage and production data to unlock meaningful efficiency comparisons.</p></div><button onClick={() => setActiveNav("Data management")}>Set up data <ArrowUpRight size={14} /></button></div>
            <div className="bottom-card glass-panel"><div className="bottom-icon violet-icon"><Leaf size={18} /></div><div><span className="section-kicker">OPTIMIZATION</span><h3>Find your next efficiency opportunity</h3><p>Explore evidence-backed scenarios after your data has been analyzed.</p></div><button onClick={() => setActiveNav("Optimization")}>Explore <ArrowUpRight size={14} /></button></div>
          </section>

          <footer className="footer"><span>© 2026 SENSE INTELLIGENCE</span><span><Waves size={13} /> Clarity for every resource.</span><button><CircleHelp size={13} /> Help centre</button></footer>
        </div>
      </main>
      {sidebarOpen && <button className="mobile-scrim" aria-label="Close navigation overlay" onClick={() => setSidebarOpen(false)} />}
    </div>
  );
}

export default App;
