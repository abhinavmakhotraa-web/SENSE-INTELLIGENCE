import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Activity, ArrowRight, Factory, LockKeyhole, Mail, UserRound } from "lucide-react";
import { api } from "../lib/api";
import type { AuthSession, RegistrationPending } from "../lib/api";

type Props = { onAuthenticated: (session: AuthSession) => void };

export default function AuthScreen({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (!token) return;
    setBusy(true);
    api.verifyEmail(token)
      .then(result => {
        setNotice(result.message);
        setMode("login");
        window.history.replaceState({}, document.title, window.location.pathname);
      })
      .catch(reason => setError(reason instanceof Error ? reason.message : "Email verification failed."))
      .finally(() => setBusy(false));
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (mode === "login") {
        const session = await api.login({ email, password });
        onAuthenticated(session);
      } else {
        const result = await api.register({ full_name: fullName, email, password, organization_name: organizationName });
        if ("access_token" in result) {
          onAuthenticated(result);
        } else {
          const pending = result as RegistrationPending;
          setNotice(pending.message);
          setEmail(pending.email);
          setPassword("");
          setMode("login");
        }
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  async function resendVerification() {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const result = await api.resendVerification(email);
      setNotice(result.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not request another verification email.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="ambient ambient-one" /><div className="ambient ambient-two" />
      <section className="auth-card glass-panel">
        <div className="auth-brand"><span className="brand-mark"><Activity size={20} /></span><span><strong>SENSE</strong><small>INTELLIGENCE</small></span></div>
        <div className="auth-eyebrow">INDUSTRIAL RESOURCE INTELLIGENCE</div>
        <h1>{mode === "login" ? "Welcome back." : "Create your workspace."}</h1>
        <p className="auth-intro">{mode === "login" ? "Sign in to access your organization's operational intelligence." : "Set up an organization workspace to start working with real resource data."}</p>
        <div className="auth-tabs" role="tablist" aria-label="Account access">
          <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(""); setNotice(""); }}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setError(""); setNotice(""); }}>Create account</button>
        </div>
        <form onSubmit={submit} className="auth-form">
          {mode === "register" && <>
            <label>Full name<div className="auth-input"><UserRound size={16} /><input required minLength={2} value={fullName} onChange={event => setFullName(event.target.value)} placeholder="Your name" autoComplete="name" /></div></label>
            <label>Organization<div className="auth-input"><Factory size={16} /><input required minLength={2} value={organizationName} onChange={event => setOrganizationName(event.target.value)} placeholder="Organization name" /></div></label>
          </>}
          <label>Email address<div className="auth-input"><Mail size={16} /><input required type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@company.com" autoComplete="email" /></div></label>
          <label>Password<div className="auth-input"><LockKeyhole size={16} /><input required minLength={mode === "register" ? 12 : 1} type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder={mode === "register" ? "At least 12 characters" : "Your password"} autoComplete={mode === "login" ? "current-password" : "new-password"} /></div></label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          {notice && <p className="auth-notice" role="status">{notice}</p>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Please wait..." : mode === "login" ? "Sign in to workspace" : "Create workspace"}<ArrowRight size={16} /></button>
          {mode === "login" && email && (notice + " " + error).toLowerCase().includes("verif") && <button className="text-link" type="button" onClick={resendVerification} disabled={busy}>Resend verification email</button>}
        </form>
        <div className="auth-security"><LockKeyhole size={13} /> Protected access · Organization-scoped data</div>
      </section>
    </main>
  );
}
