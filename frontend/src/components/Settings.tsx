import { Building2, CircleUserRound, Database, LockKeyhole, ShieldCheck } from "lucide-react";
import type { AuthSession } from "../lib/api";

export default function Settings({ session }: { session: AuthSession }) {
  const organization = session.organizations[0];
  return (
    <section className="data-page">
      <div className="section-heading"><div><span className="section-kicker">WORKSPACE CONFIGURATION</span><h2>Settings</h2></div></div>
      <div className="data-intro glass-panel"><div className="data-intro-icon"><ShieldCheck size={22} /></div><div><h3>Account and workspace information</h3><p>This release exposes the identity and organization context attached to your authenticated session. Administrative changes are intentionally not presented as editable until audited server-side management endpoints are available.</p></div></div>
      <div className="settings-grid">
        <article className="data-guidance glass-panel settings-card"><div className="settings-icon"><CircleUserRound size={19} /></div><span className="section-kicker">SIGNED-IN ACCOUNT</span><h3>{session.full_name}</h3><p>{session.email}</p><div className="settings-detail"><span>Account ID</span><code>{session.user_id}</code></div></article>
        <article className="data-guidance glass-panel settings-card"><div className="settings-icon"><Building2 size={19} /></div><span className="section-kicker">ACTIVE WORKSPACE</span><h3>{organization?.name ?? "No workspace"}</h3><p>Organization-scoped access</p><div className="settings-detail"><span>Workspace ID</span><code>{organization?.id ?? "Unavailable"}</code></div><div className="settings-detail"><span>Your role</span><strong>{organization?.role ?? "Unavailable"}</strong></div></article>
        <article className="data-guidance glass-panel settings-card"><div className="settings-icon"><LockKeyhole size={19} /></div><span className="section-kicker">ACCESS CONTROL</span><h3>Protected API session</h3><p>Requests use a bearer access token and an organization membership check on the server.</p><div className="settings-detail"><span>Session lifetime</span><strong>{Math.round(session.expires_in / 60)} minutes</strong></div><div className="settings-detail"><span>Token type</span><strong>{session.token_type.toUpperCase()}</strong></div></article>
        <article className="data-guidance glass-panel settings-card"><div className="settings-icon"><Database size={19} /></div><span className="section-kicker">DATA GOVERNANCE</span><h3>Measured data provenance</h3><p>Imported and user-entered records are distinguished from simulated records. Current analytics use measured sources only.</p><div className="settings-detail"><span>Workspace isolation</span><strong>Enabled</strong></div><div className="settings-detail"><span>Automatic equipment control</span><strong>Disabled</strong></div></article>
      </div>
      <div className="data-guidance glass-panel"><h3>Production readiness note</h3><p>Before an organization uses this system for production operations, deploy with PostgreSQL, a unique secret manager-backed JWT key, HTTPS, verified email onboarding, password reset, rate limiting, backups, monitoring, and a documented retention policy. Public self-registration is disabled when the backend runs in production mode.</p></div>
    </section>
  );
}
