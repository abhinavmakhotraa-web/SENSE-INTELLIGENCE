import { ArrowRight, Building2, CircleUserRound, Database, KeyRound, LockKeyhole, LogIn, ShieldCheck, UsersRound } from "lucide-react";
import type { AuthSession } from "../lib/api";

type Props = { session: AuthSession; onReturnToWelcome: () => void; onSwitchAccount: () => void };

export default function Settings({ session, onReturnToWelcome, onSwitchAccount }: Props) {
  const organization = session.organizations[0];
  return (
    <section className="data-page">
      <div className="section-heading"><div><span className="section-kicker">WORKSPACE CONFIGURATION</span><h2>Settings</h2></div></div>
      <div className="data-intro glass-panel"><div className="data-intro-icon"><ShieldCheck size={22}/></div><div><h3>Account and workspace settings</h3><p>Manage the current sign-in, switch to another account, and review your organization's access context.</p></div></div>
      <section className="account-management glass-panel">
        <div className="account-management-heading"><div className="settings-icon"><UsersRound size={20}/></div><div><span className="section-kicker">MANAGE ACCOUNT</span><h3>Sign-in and account access</h3><p>Choose where to go next without changing your organization data.</p></div></div>
        <div className="account-action-row">
          <div><strong>Login</strong><span>Sign out and return to the SENSE welcome page.</span></div>
          <button type="button" className="secondary-button" onClick={onReturnToWelcome}><LogIn size={15}/> Login <ArrowRight size={14}/></button>
        </div>
        <div className="account-action-row">
          <div><strong>Switch account</strong><span>End this session and open the login screen for another account.</span></div>
          <button type="button" className="secondary-button" onClick={onSwitchAccount}><UsersRound size={15}/> Switch account <ArrowRight size={14}/></button>
        </div>
        <p className="account-security-note"><LockKeyhole size={14}/> The remember option stores only your email address on this device, never your password.</p>
      </section>
      <div className="settings-grid">
        <article className="data-guidance glass-panel settings-card"><div className="settings-icon"><CircleUserRound size={19}/></div><span className="section-kicker">SIGNED-IN ACCOUNT</span><h3>{session.full_name}</h3><p>{session.email}</p><div className="settings-detail"><span>Account ID</span><code>{session.user_id}</code></div></article>
        <article className="data-guidance glass-panel settings-card"><div className="settings-icon"><Building2 size={19}/></div><span className="section-kicker">ACTIVE WORKSPACE</span><h3>{organization?.name ?? "No workspace"}</h3><p>Organization-scoped access</p><div className="settings-detail"><span>Workspace ID</span><code>{organization?.id ?? "Unavailable"}</code></div><div className="settings-detail"><span>Your role</span><strong>{organization?.role ?? "Unavailable"}</strong></div></article>
        <article className="data-guidance glass-panel settings-card"><div className="settings-icon"><KeyRound size={19}/></div><span className="section-kicker">ACCESS CONTROL</span><h3>Protected API session</h3><p>Requests use a bearer access token and an organization membership check on the server.</p><div className="settings-detail"><span>Session lifetime</span><strong>{Math.round(session.expires_in / 60)} minutes</strong></div><div className="settings-detail"><span>Token type</span><strong>{session.token_type.toUpperCase()}</strong></div></article>
        <article className="data-guidance glass-panel settings-card"><div className="settings-icon"><Database size={19}/></div><span className="section-kicker">DATA GOVERNANCE</span><h3>Measured data provenance</h3><p>Imported and user-entered records are distinguished from simulated records. Current analytics use measured sources only.</p><div className="settings-detail"><span>Workspace isolation</span><strong>Enabled</strong></div><div className="settings-detail"><span>Automatic equipment control</span><strong>Disabled</strong></div></article>
      </div>
      <div className="data-guidance glass-panel"><h3>Security and availability</h3><p>Use a unique deployment secret, HTTPS, rate limiting, database backups, monitoring, and a documented retention policy. Password recovery is not currently available in this release.</p></div>
    </section>
  );
}
