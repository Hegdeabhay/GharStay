import { FormEvent, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, store, TOKEN_KEY } from "../lib/api";
import { useApp } from "../lib/app";
import type { User } from "../lib/types";

export default function VerifyEmail() {
  const { user, setUser } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get("email") || user?.email || "");
  const [otp, setOtp] = useState("");
  const [changing, setChanging] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api<{ access_token: string; user: User }>("/auth/verify-email", { body: { email, otp } });
      store(TOKEN_KEY, res.access_token);
      setUser(res.user);
      navigate("/profile");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!email) return setError("Enter your email first");
    setBusy(true);
    setError("");
    try {
      const res = await api<{ message: string }>("/auth/resend-email-otp", { body: { email } });
      setMsg(res.message);
      setCooldown(60);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const changeEmail = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api<{ message: string; email: string }>("/auth/change-email", {
        body: { old_email: email, new_email: newEmail },
      });
      setEmail(res.email);
      setMsg(res.message);
      setChanging(false);
      setCooldown(60);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto my-12 max-w-md px-4">
      <div className="card space-y-4">
        <h1 className="text-2xl font-bold text-forest">Verify your email</h1>
        <p className="text-sm text-ink/75">Enter the 6-digit verification code sent to your email address.</p>
        {!changing ? (
          <form onSubmit={verify} className="space-y-3">
            <input
              className="input"
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <input
              className="input tracking-widest"
              inputMode="numeric"
              maxLength={6}
              placeholder="6-digit OTP"
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              required
            />
            {msg && <p className="text-xs text-forest">{msg}</p>}
            {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
            <button className="btn w-full" disabled={busy}>Verify Email</button>
            <div className="flex items-center justify-between pt-2 text-xs">
              <button
                type="button"
                onClick={resend}
                disabled={cooldown > 0 || busy}
                className="font-semibold text-forest underline disabled:opacity-50"
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend Code"}
              </button>
              <button
                type="button"
                onClick={() => { setNewEmail(email); setChanging(true); }}
                className="text-coral-dark underline"
              >
                Change Email
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={changeEmail} className="space-y-3">
            <input
              className="input"
              type="email"
              placeholder="New email address"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              required
            />
            {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
            <div className="flex gap-2">
              <button className="btn flex-1" disabled={busy}>Update & Send Code</button>
              <button type="button" className="btn-ghost" onClick={() => setChanging(false)}>Cancel</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
