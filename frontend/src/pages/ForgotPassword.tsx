import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [step, setStep] = useState<"email" | "otp" | "done">("email");
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const sendOtp = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/auth/forgot-password", { body: { email } });
      setStep("otp");
      setCooldown(60);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const reset = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) return setError("Passwords do not match");
    setBusy(true);
    setError("");
    try {
      await api("/auth/reset-password", { body: { email, otp, new_password: newPassword } });
      setStep("done");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto my-12 max-w-md px-4">
      <div className="card space-y-4">
        <h1 className="text-2xl font-bold text-forest">Forgot Password</h1>
        {step === "done" ? (
          <div className="space-y-3 text-sm">
            <p className="rounded-xl bg-green-50 p-3 text-green-900">
              Password updated and all existing sessions have been logged out.
            </p>
            <Link to="/login" className="btn w-full">Log in with New Password</Link>
          </div>
        ) : step === "otp" ? (
          <form onSubmit={reset} className="space-y-3">
            <p className="text-xs text-ink/75">
              Enter the 6-digit OTP sent to <b>{email}</b> (expires in 5 minutes).
            </p>
            <input
              className="input tracking-widest"
              inputMode="numeric"
              maxLength={6}
              placeholder="6-digit OTP"
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              required
              autoFocus
            />
            <input
              className="input"
              type="password"
              placeholder="New password (8+ chars, upper, lower, number, symbol)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              required
            />
            <input
              className="input"
              type="password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={8}
              required
            />
            {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
            <button className="btn w-full" disabled={busy}>Reset Password</button>
            <button
              type="button"
              disabled={cooldown > 0 || busy}
              onClick={sendOtp}
              className="text-xs font-semibold text-forest underline disabled:opacity-50"
            >
              {cooldown > 0 ? `Resend OTP in ${cooldown}s` : "Resend OTP"}
            </button>
          </form>
        ) : (
          <form onSubmit={sendOtp} className="space-y-3">
            <p className="text-sm text-ink/75">Enter your registered email address to receive a 5-minute OTP.</p>
            <input
              className="input"
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
            <button className="btn w-full" disabled={busy}>Send OTP</button>
          </form>
        )}
      </div>
    </div>
  );
}
