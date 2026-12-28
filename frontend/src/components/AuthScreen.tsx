import { useState } from "react";
import type { FormEvent } from "react";
import { Activity, ArrowRight, Factory, LockKeyhole, Mail, UserRound, ArrowLeft, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import type { AuthSession } from "../lib/api";

type Props = { onAuthenticated: (session: AuthSession) => void; initialMode?: "login" | "register"; onBack?: () => void };
const REMEMBERED_EMAIL_KEY = "sense-intelligence-remembered-email";

function rememberedEmail() {
  try { return localStorage.getItem(REMEMBERED_EMAIL_KEY) ?? ""; } catch { return ""; }
}

export default function AuthScreen({ onAuthenticated, initialMode = "login", onBack }: Props) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [fullName, setFullName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [email, setEmail] = useState(rememberedEmail);
  const [password, setPassword] = useState("");
  const [rememberEmail, setRememberEmail] = useState(Boolean(rememberedEmail()));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "login") {
        const session = await api.login({ email, password });
        try {
          if (rememberEmail) localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim());
          else localStorage.removeItem(REMEMBERED_EMAIL_KEY);
        } catch { /* Remember-email is optional when browser storage is unavailable. */ }
        onAuthenticated(session);
      } else {
        const result = await api.register({ full_name: fullName, email, password, organization_name: organizationName });
        onAuthenticated(result);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-experience">
      <div className="auth-scene" aria-hidden="true">
        <span className="auth-scene-orbit orbit-one"/><span className="auth-scene-orbit orbit-two"/>
        <span className="auth-scene-pane pane-left"><i/><i/><i/><b/></span>
        <span className="auth-scene-pane pane-right"><i/><i/><i/><b/></span>
        <span className="auth-scene-glow glow-left"/><span className="auth-scene-glow glow-right"/>
        <span className="auth-scene-drop drop-a"/><span className="auth-scene-drop drop-b"/><span className="auth-scene-drop drop-c"/>
      </div>
      <header className="auth-topline">
        <div className="auth-brand"><span className="auth-brand-mark"><Activity size={19}/></span><span><strong>SENSE</strong><small>INTELLIGENCE</small></span></div>
        <span className="auth-topline-status"><i/> SECURE WORKSPACE ACCESS</span>
      </header>
      <div className="auth-layout">
        <section className="auth-story">
          <span className="auth-story-kicker">INDUSTRIAL RESOURCE INTELLIGENCE</span>
          <h1>{mode === "login" ? <>Your operations.<br/><em>In clearer focus.</em></> : <>A smarter view<br/><em>starts here.</em></>}</h1>
          <p>{mode === "login" ? "Return to your resource intelligence workspace and continue turning operational data into informed decisions." : "Create an organization workspace to bring your electricity, water and fuel data into one intelligent view."}</p>
          <div className="auth-story-points"><span><Activity size={15}/> Resource visibility</span><span><ShieldCheck size={15}/> Organization-scoped access</span></div>
        </section>
        <section className="auth-card glass-panel">
          {onBack && <button type="button" className="auth-back" onClick={onBack}><ArrowLeft size={15}/> Back to welcome</button>}
          <div className="auth-card-heading"><span className="auth-card-kicker">{mode === "login" ? "ACCOUNT ACCESS" : "NEW WORKSPACE"}</span><h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2><p>{mode === "login" ? "Sign in to continue to your workspace." : "Set up your account and organization."}</p></div>
          <div className="auth-tabs" role="tablist" aria-label="Account access">
            <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(""); }}>Log in</button>
            <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setError(""); }}>Sign up</button>
          </div>
          <form onSubmit={submit} className="auth-form">
            {mode === "register" && <>
              <label>Full name<div className="auth-input"><UserRound size={16}/><input required minLength={2} value={fullName} onChange={event => setFullName(event.target.value)} placeholder="Your full name" autoComplete="name"/></div></label>
              <label>Organization<div className="auth-input"><Factory size={16}/><input required minLength={2} value={organizationName} onChange={event => setOrganizationName(event.target.value)} placeholder="Organization name" autoComplete="organization"/></div></label>
            </>}
            <label>Email address<div className="auth-input"><Mail size={16}/><input required type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@company.com" autoComplete="email"/></div></label>
            <label>Password<div className="auth-input"><LockKeyhole size={16}/><input required minLength={mode === "register" ? 12 : 1} type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder={mode === "register" ? "At least 12 characters" : "Enter your password"} autoComplete={mode === "login" ? "current-password" : "new-password"}/></div></label>
            {mode === "login" && <label className="remember-email"><input type="checkbox" checked={rememberEmail} onChange={event => setRememberEmail(event.target.checked)}/> <span>Remember my email on this device</span></label>}
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Please wait..." : mode === "login" ? "Log in to workspace" : "Create workspace"}<ArrowRight size={16}/></button>
          </form>
          <div className="auth-security"><LockKeyhole size={13}/> Your password is never saved by the remember-email option.</div>
        </section>
      </div>
      <footer className="auth-footer"><span>© {new Date().getFullYear()} SENSE INTELLIGENCE</span><span>CLARITY FOR EVERY RESOURCE</span></footer>
    </main>
  );
}
