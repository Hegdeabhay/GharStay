import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, REFRESH_KEY, store, TOKEN_KEY } from "../lib/api";
import { roleHome, useApp } from "../lib/app";
import type { User } from "../lib/types";

export default function Signup() {
  const { setUser, config } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    confirm_password: "",
    role: "guest" as "guest" | "host",
    accept_terms: false,
    host_type: "individual" as "individual" | "business",
    business_name: "",
    address: "",
    city: "",
    district: "",
    state: "",
    pincode: "",
  });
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
    if (form.password !== form.confirm_password) return setError("Passwords do not match");
    if (!form.accept_terms) return setError("Please accept the Terms and Conditions");
    setBusy(true);
    setError("");
    try {
      const { confirm_password: _, ...payload } = form;
      const res = await api<{ message: string; email: string }>("/auth/register", { body: payload });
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
      const res = await api<{ access_token: string; refresh_token?: string; user: User }>("/auth/verify-email", {
        body: { email: form.email, otp },
      });
      store(TOKEN_KEY, res.access_token);
      if (res.refresh_token) store(REFRESH_KEY, res.refresh_token);
      setUser(res.user);
      navigate(roleHome(res.user.role));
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
          <p className="text-sm text-ink/80">{msg || `Check your email, code sent to ${form.email}`}</p>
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
    <div className="mx-auto my-10 max-w-lg px-4">
      <form onSubmit={submitSignup} className="card space-y-3">
        <h1 className="text-2xl font-bold text-forest">Create your GharStay account</h1>
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-sand/50 p-1 text-xs font-bold">
          {(
            [
              ["guest", "Guest Registration"],
              ["host", "Host Registration"],
            ] as const
          ).map(([r, label]) => (
            <button
              key={r}
              type="button"
              onClick={() => setForm({ ...form, role: r })}
              className={`rounded-lg py-2 transition ${form.role === r ? "bg-white text-forest shadow-sm" : "text-ink/70"}`}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          className="input"
          placeholder="Full Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
          minLength={2}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            className="input"
            type="email"
            placeholder="Email Address"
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
        </div>

        {form.role === "host" && (
          <div className="space-y-3 rounded-xl border border-sand bg-cream/60 p-3">
            <p className="text-xs font-bold text-forest">Host Onboarding Details (Pending Admin Approval)</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                className="input"
                value={form.host_type}
                onChange={(e) => setForm({ ...form, host_type: e.target.value as "individual" | "business" })}
              >
                <option value="individual">Individual Owner</option>
                <option value="business">Business / Homestay Group</option>
              </select>
              <input
                className="input"
                placeholder="Business / Property Owner Name"
                value={form.business_name}
                onChange={(e) => setForm({ ...form, business_name: e.target.value })}
                required
              />
            </div>
            <input
              className="input"
              placeholder="Full Address"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              required
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                className="input"
                placeholder="City"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                required
              />
              <input
                className="input"
                placeholder="District"
                value={form.district}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
                required
              />
              <select
                className="input"
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                required
              >
                <option value="">Select State</option>
                {config?.states.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <input
                className="input"
                inputMode="numeric"
                placeholder="6-digit Pincode"
                pattern="[1-9]\d{5}"
                value={form.pincode}
                onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                required
              />
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <input
            className="input"
            type="password"
            placeholder="Password (8+ chars, Aa1!)"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
            minLength={8}
          />
          <input
            className="input"
            type="password"
            placeholder="Confirm Password"
            value={form.confirm_password}
            onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
            required
            minLength={8}
          />
        </div>
        <p className="text-[11px] text-ink/60">
          Password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.
        </p>

        <label className="flex items-center gap-2 text-xs text-ink/80">
          <input
            type="checkbox"
            className="accent-forest"
            checked={form.accept_terms}
            onChange={(e) => setForm({ ...form, accept_terms: e.target.checked })}
            required
          />
          I accept the GharStay Terms &amp; Conditions and Privacy Policy
        </label>

        {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
        <button className="btn w-full" disabled={busy}>
          {form.role === "host" ? "Register as Host & Verify Email" : "Sign Up & Verify Email"}
        </button>
        <p className="pt-1 text-center text-xs text-ink/70">
          Already have an account? <Link to="/login" className="font-semibold text-forest underline">Log in</Link>
        </p>
      </form>
    </div>
  );
}
