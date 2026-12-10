import { FormEvent, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return setError("Passwords do not match");
    setBusy(true);
    setError("");
    try {
      await api("/auth/reset-password", { body: { token, new_password: password } });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto my-12 max-w-md px-4">
      <div className="card space-y-4">
        <h1 className="text-2xl font-bold text-forest">Set New Password</h1>
        {done ? (
          <div className="space-y-3 text-sm">
            <p className="rounded-xl bg-green-50 p-3 text-green-900">Your password has been updated.</p>
            <Link to="/login" className="btn w-full">Log in now</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <input
              className="input"
              type="password"
              placeholder="New password (min 6 characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              required
            />
            <input
              className="input"
              type="password"
              placeholder="Confirm new password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              minLength={6}
              required
            />
            {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
            <button className="btn w-full" disabled={busy || !token}>Reset Password</button>
            {!token && <p className="text-xs text-coral-dark">Missing reset token in URL.</p>}
          </form>
        )}
      </div>
    </div>
  );
}
