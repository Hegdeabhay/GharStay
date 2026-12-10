import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, store, TOKEN_KEY } from "../lib/api";
import { useApp } from "../lib/app";
import type { User } from "../lib/types";

export default function Signup() {
  const { setUser } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "", role: "guest" });
  const [step, setStep] = useState<"form" | "verify">("form");
  const [otp, setOtp] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [changingEmail, setChangingEmail] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const submitSignup = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api<{ message: string; email: string }>("/auth/signup", { body: form });
      setMsg(res.message);
      setStep("verify");
      setCooldown(60);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api<{ access_token: string; user: User }>("/auth/verify-email", {
        body: { email: form.email, otp },
      });
      store(TOKEN_KEY, res.access_token);
      setUser(res.user);
      navigate(res.user.role === "property_manager" ? "/manager/dashboard" : "/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await api<{ message: string }>("/auth/resend-email-otp", { body: { email: form.email } });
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
        body: { old_email: form.email, new_email: newEmail },
      });
      setForm({ ...form, email: res.email });
      setMsg(res.message);
      setChangingEmail(false);
      setCooldown(60);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (step === "verify") {
    return (
      <div className="mx-auto my-12 max-w-md px-4">
        <div className="card space-y-4">
          <h1 className="text-2xl font-bold text-forest">Verify your email</h1>
          <p className="text-sm text-ink/80">
            {msg || `Check your email, code sent to ${form.email}`}
          </p>
          {!changingEmail ? (
            <form onSubmit={verifyOtp} className="space-y-3">
              <input
                className="input tracking-widest"
                inputMode="numeric"
                maxLength={6}
                placeholder="Enter 6-digit Email OTP"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                required
                autoFocus
              />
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
                  onClick={() => { setNewEmail(form.email); setChangingEmail(true); setError(""); }}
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
                <button className="btn flex-1" disabled={busy}>Send Code to New Email</button>
                <button type="button" className="btn-ghost" onClick={() => setChangingEmail(false)}>Cancel</button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto my-10 max-w-md px-4">
      <form onSubmit={submitSignup} className="card space-y-3">
        <h1 className="text-2xl font-bold text-forest">Create your GharStay account</h1>
        <p className="text-xs text-ink/70">We will send a 6-digit verification code to your email.</p>
        <input
          className="input"
          placeholder="Full Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
          minLength={2}
        />
        <input
          className="input"
          type="email"
          placeholder="Email Address (e.g. ramesh@gmail.com)"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          required
        />
        <input
          className="input"
          inputMode="numeric"
          placeholder="10-digit Mobile Number"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
          required
        />
        <input
          className="input"
          type="password"
          placeholder="Password (min 6 characters)"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          required
          minLength={6}
        />
        <div>
          <label className="mb-1 block text-xs font-semibold text-ink/70">Account Type</label>
          <select
            className="input"
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
          >
            <option value="guest">Traveller / Guest</option>
            <option value="host">Homestay Host</option>
            <option value="property_manager">Property Manager (5–500 listings)</option>
          </select>
        </div>
        {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
        <button className="btn w-full" disabled={busy}>Sign Up & Verify Email</button>
        <p className="pt-1 text-center text-xs text-ink/70">
          Already have an account? <Link to="/login" className="font-semibold text-forest underline">Log in</Link>
        </p>
      </form>
    </div>
  );
}
