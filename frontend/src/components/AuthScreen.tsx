import { useState } from "react";
import type { FormEvent } from "react";
import { Activity, ArrowRight, Factory, LockKeyhole, Mail, UserRound, ArrowLeft, ShieldCheck, Eye, EyeOff } from "lucide-react";
import { api } from "../lib/api";
import type { AuthSession } from "../lib/api";

type Props = { onAuthenticated: (session: AuthSession) => void; initialMode?: "login" | "register"; onBack?: () => void };
type AuthMode = "login" | "register" | "reset-request" | "reset-confirm";
const REMEMBERED_EMAIL_KEY = "sense-intelligence-remembered-email";

function rememberedEmail() {
  try { return localStorage.getItem(REMEMBERED_EMAIL_KEY) ?? ""; } catch { return ""; }
}

export default function AuthScreen({ onAuthenticated, initialMode = "login", onBack }: Props) {
  const [mode, setMode] = useState<AuthMode>(() => window.location.pathname === "/reset-password" ? "reset-confirm" : initialMode);
  const [fullName, setFullName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [email, setEmail] = useState(rememberedEmail);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [resetToken] = useState(() => new URLSearchParams(window.location.search).get("token") ?? "");
  const [rememberEmail, setRememberEmail] = useState(Boolean(rememberedEmail()));
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      if (mode === "login") {
        const session = await api.login({ email, password });
        try {
          if (rememberEmail) localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim());
          else localStorage.removeItem(REMEMBERED_EMAIL_KEY);
        } catch { /* Remember-email is optional when browser storage is unavailable. */ }
        onAuthenticated(session);
      } else if (mode === "register") {
        const result = await api.register({ full_name: fullName, email, password, organization_name: organizationName });
        onAuthenticated(result);
      } else if (mode === "reset-request") {
        const result = await api.requestPasswordReset(email);
        setMessage(result.message);
      } else {
        if (!resetToken) throw new Error("This reset link is missing its token. Request a new password reset email.");
        const result = await api.confirmPasswordReset(resetToken, password);
        setMessage(result.message);
        setPassword("");
        setMode("login");
        window.history.replaceState({}, "", "/");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The request could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  const resetMode = mode === "reset-request" || mode === "reset-confirm";
  const title = mode === "login" ? "Welcome back" : mode === "register" ? "Create your account" : mode === "reset-request" ? "Reset your password" : "Choose a new password";
  const subtitle = mode === "login" ? "Sign in to continue to your workspace." : mode === "register" ? "Set up your account and organization." : mode === "reset-request" ? "Enter the email address associated with your account. We will send a one-time recovery link if delivery is available." : "Enter a new password for your account.";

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
          <h1>{mode === "login" ? <>Your operations.<br/><em>In clearer focus.</em></> : mode === "register" ? <>A smarter view<br/><em>starts here.</em></> : <>Access restored.<br/><em>Securely.</em></>}</h1>
          <p>{mode === "login" ? "Return to your resource intelligence workspace and continue turning operational data into informed decisions." : mode === "register" ? "Create an organization workspace to bring your electricity, water and fuel data into one intelligent view." : "Use a one-time link to recover access to your SENSE INTELLIGENCE workspace."}</p>
          <div className="auth-story-points"><span><Activity size={15}/> Resource visibility</span><span><ShieldCheck size={15}/> Organization-scoped access</span></div>
        </section>
        <section className="auth-card glass-panel">
          {onBack && !resetMode && <button type="button" className="auth-back" onClick={onBack}><ArrowLeft size={15}/> Back to welcome</button>}
          <div className="auth-card-heading"><span className="auth-card-kicker">{mode === "login" ? "ACCOUNT ACCESS" : mode === "register" ? "NEW WORKSPACE" : "ACCOUNT RECOVERY"}</span><h2>{title}</h2><p>{subtitle}</p></div>
          {!resetMode && <div className="auth-tabs" role="tablist" aria-label="Account access">
            <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(""); setMessage(""); }}>Log in</button>
            <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setError(""); setMessage(""); }}>Sign up</button>
          </div>}
          <form onSubmit={submit} className="auth-form">
            {mode === "register" && <>
              <label>Full name<div className="auth-input"><UserRound size={16}/><input required minLength={2} value={fullName} onChange={event => setFullName(event.target.value)} placeholder="Your full name" autoComplete="name"/></div></label>
              <label>Organization<div className="auth-input"><Factory size={16}/><input required minLength={2} value={organizationName} onChange={event => setOrganizationName(event.target.value)} placeholder="Organization name" autoComplete="organization"/></div></label>
            </>}
            {mode !== "reset-confirm" && <label>Email address<div className="auth-input"><Mail size={16}/><input required name="email" type="email" autoComplete={mode === "login" ? "username" : "email"} value={email} onChange={event => setEmail(event.target.value)} placeholder="name@company.com"/></div></label>}
            {(mode === "login" || mode === "register" || mode === "reset-confirm") && <label>{mode === "reset-confirm" ? "New password" : "Password"}<div className="auth-input"><LockKeyhole size={16}/><input required name="password" minLength={mode === "login" ? 1 : 12} type={showPassword ? "text" : "password"} value={password} onChange={event => setPassword(event.target.value)} placeholder={mode === "login" ? "Enter your password" : "At least 12 characters"} autoComplete={mode === "login" ? "current-password" : "new-password"}/><button type="button" className="auth-password-toggle" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div></label>}
            {mode === "login" && <label className="remember-email"><input type="checkbox" checked={rememberEmail} onChange={event => setRememberEmail(event.target.checked)}/> <span>Remember me</span></label>}
            {error && <p className="auth-error" role="alert">{error}</p>}
            {message && <p className="auth-success" role="status">{message}</p>}
            <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Please wait..." : mode === "login" ? "Log in to workspace" : mode === "register" ? "Create workspace" : mode === "reset-request" ? "Send reset link" : "Update password"}<ArrowRight size={16}/></button>
          </form>
          {mode === "login" && <button type="button" className="auth-back" onClick={() => { setMode("reset-request"); setError(""); setMessage(""); }}>Forgot password?</button>}
          {resetMode && <button type="button" className="auth-back" onClick={() => { setMode("login"); setError(""); setMessage(""); window.history.replaceState({}, "", "/"); }}><ArrowLeft size={15}/> Back to log in</button>}
          <div className="auth-security"><LockKeyhole size={13}/> Your email can be remembered here. Use your browser password manager to securely save and autofill your password.</div>
        </section>
      </div>
      <footer className="auth-footer"><span>© {new Date().getFullYear()} SENSE INTELLIGENCE</span><span>CLARITY FOR EVERY RESOURCE</span></footer>
    </main>
  );
}
