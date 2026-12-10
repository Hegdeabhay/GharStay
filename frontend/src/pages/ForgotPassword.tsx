import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/auth/forgot-password", { body: { email } });
      setSent(true);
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
        {sent ? (
          <div className="space-y-3 text-sm">
            <p className="rounded-xl bg-green-50 p-3 text-green-900">
              Check your inbox! If an account exists for <b>{email}</b>, we sent a password reset link.
            </p>
            <Link to="/login" className="btn w-full">Back to Login</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <p className="text-sm text-ink/75">Enter your email address and we will send you a password reset link.</p>
            <input
              className="input"
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
            <button className="btn w-full" disabled={busy}>Send Reset Link</button>
          </form>
        )}
      </div>
    </div>
  );
}
