import { FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, REFRESH_KEY, store, TOKEN_KEY } from "../lib/api";
import { useApp } from "../lib/app";
import type { User } from "../lib/types";

type Auth = { access_token: string; refresh_token?: string; user: User };
type LoginRes = Auth | { requires_verification: true; email: string; message: string };

export function AuthTabs({ onSuccess, onNavigate }: { onSuccess: (user: User) => void; onNavigate?: () => void }) {
  const { config } = useApp();
  const [tab, setTab] = useState<"email" | "google">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [needEmailOtp, setNeedEmailOtp] = useState(false);
  const [emailOtp, setEmailOtp] = useState("");
  const [cooldown, setCooldown] = useState(0);

  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const googleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const finish = (auth: Auth) => {
    store(TOKEN_KEY, auth.access_token);
    if (auth.refresh_token) store(REFRESH_KEY, auth.refresh_token);
    onSuccess(auth.user);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submitEmail = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (!needEmailOtp) {
        const res = await api<LoginRes>("/auth/login", {
          body: { email, password, remember_me: rememberMe },
        });
        if ("requires_verification" in res) {
          setNeedEmailOtp(true);
          setCooldown(60);
          setInfo(res.message);
        } else {
          finish(res);
        }
      } else {
        finish(await api<Auth>("/auth/verify-email", { body: { email, otp: emailOtp } }));
      }
    });
  };

  const resendEmailOtp = () =>
    run(async () => {
      const res = await api<{ message: string }>("/auth/resend-email-otp", { body: { email } });
      setCooldown(60);
      setInfo(res.message);
    });

  const google = (credential: string) =>
    run(async () => finish(await api<Auth>("/auth/google-login", { body: { credential } })));

  useEffect(() => {
    if (tab !== "google" || !config?.google_client_id) return;
    const render = () => {
      const g = (window as any).google;
      g.accounts.id.initialize({ client_id: config.google_client_id, callback: (r: any) => google(r.credential) });
      if (googleRef.current) g.accounts.id.renderButton(googleRef.current, { width: 300 });
    };
    if ((window as any).google?.accounts) return render();
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = render;
    document.body.appendChild(script);
  }, [tab, config?.google_client_id]);

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-sand/50 p-1 text-xs font-semibold">
        {(
          [
            ["email", "Email"],
            ["google", "Google"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => { setTab(k); setError(""); setInfo(""); }}
            className={`rounded-lg py-2 transition ${tab === k ? "bg-white text-forest shadow-sm" : "text-ink/70 hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "email" && (
        <form onSubmit={submitEmail} className="space-y-3">
          <input
            className="input"
            type="email"
            placeholder="Email address"
            aria-label="Email address"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setNeedEmailOtp(false); }}
            required
          />
          {!needEmailOtp ? (
            <>
              <input
                className="input"
                type="password"
                placeholder="Password"
                aria-label="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <label className="flex items-center gap-2 text-xs text-ink/75">
                <input
                  type="checkbox"
                  className="accent-forest"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                Remember me
              </label>
            </>
          ) : (
            <div className="space-y-2">
              <input
                className="input tracking-widest"
                inputMode="numeric"
                placeholder="6-digit Email OTP"
                aria-label="Email OTP"
                value={emailOtp}
                onChange={(e) => setEmailOtp(e.target.value)}
                maxLength={6}
                required
                autoFocus
              />
              <button
                type="button"
                disabled={cooldown > 0 || busy}
                onClick={resendEmailOtp}
                className="text-xs font-semibold text-forest underline disabled:opacity-50"
              >
                {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend Email OTP"}
              </button>
            </div>
          )}
          {info && <p className="text-xs text-forest">{info}</p>}
          {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
          <button className="btn w-full" disabled={busy}>
            {needEmailOtp ? "Verify Email & Log in" : "Log in"}
          </button>
          <div className="flex items-center justify-between pt-1 text-xs">
            <Link to="/forgot-password" onClick={onNavigate} className="text-forest underline">Forgot Password?</Link>
            <Link to="/signup" onClick={onNavigate} className="font-semibold text-coral-dark underline">Create account</Link>
          </div>
        </form>
      )}

      {tab === "google" && (
        <div className="space-y-3 py-2 text-center">
          <p className="text-xs text-ink/70">One-click sign in. Your email is automatically verified.</p>
          {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
          {config?.google_client_id ? (
            <div ref={googleRef} className="flex justify-center" />
          ) : (
            <button className="btn w-full" onClick={() => google("")} disabled={busy}>
              Continue with Google {config?.demo_mode ? "(Demo Account)" : ""}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function LoginModal({ onClose }: { onClose: () => void }) {
  const { setUser } = useApp();
  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div role="dialog" aria-label="Log in" className="w-full max-w-sm rounded-3xl bg-cream p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold text-forest">Log in to GharStay</h2>
          <button onClick={onClose} aria-label="Close" className="text-2xl leading-none">×</button>
        </div>
        <AuthTabs
          onSuccess={(u) => { setUser(u); onClose(); }}
          onNavigate={onClose}
        />
      </div>
    </div>
  );
}
