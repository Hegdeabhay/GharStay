import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, uploadPhoto } from "../lib/api";
import { useApp } from "../lib/app";
import { LANGUAGES, useI18n } from "../lib/i18n";
import type { User } from "../lib/types";

interface SessionItem {
  id: number;
  current: boolean;
  user_agent: string;
  ip: string;
  expires_at: string;
  created_at: string;
}

export default function Profile() {
  const { user, setUser, config, logout } = useApp();
  const { setLang } = useI18n();
  const navigate = useNavigate();

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    name: user?.name || "",
    phone: user?.phone || "",
    state: user?.state || "",
    language: user?.language || "en",
    avatar_url: user?.avatar_url || "",
  });

  // Email change workflow (requires reauth + OTP)
  const [emailChangeOpen, setEmailChangeOpen] = useState(false);
  const [emailChangeStep, setEmailChangeStep] = useState<"req" | "otp">("req");
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailOtp, setEmailOtp] = useState("");

  // Password change workflow
  const [pwOpen, setPwOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ current_password: "", new_password: "", confirm_password: "" });

  // Sessions
  const [sessions, setSessions] = useState<SessionItem[]>([]);

  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadSessions = () => {
    api<SessionItem[]>("/auth/sessions").then(setSessions).catch(() => {});
  };

  useEffect(() => {
    if (user) loadSessions();
  }, [user?.id]);

  if (!user) return null;

  const startEdit = () => {
    setEditForm({
      name: user.name || "",
      phone: user.phone || "",
      state: user.state || "",
      language: user.language || "en",
      avatar_url: user.avatar_url || "",
    });
    setEditing(true);
    setError("");
    setMsg("");
  };

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const payload: Record<string, string> = {
        name: editForm.name.trim(),
        state: editForm.state,
        language: editForm.language,
        avatar_url: editForm.avatar_url,
      };
      if (editForm.phone.trim() && editForm.phone.trim() !== (user.phone || "")) {
        payload.phone = editForm.phone.trim();
      }
      const updated = await api<User>("/auth/me", { method: "PATCH", body: payload });
      setUser(updated);
      if (updated.language && updated.language in LANGUAGES) {
        setLang(updated.language as keyof typeof LANGUAGES);
      }
      setEditing(false);
      setMsg("Profile updated!");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const uploadAvatar = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const url = await uploadPhoto(file);
      setEditForm((f) => ({ ...f, avatar_url: url }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const requestEmailChange = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api<{ message: string }>("/auth/request-email-change", {
        body: { password: emailPassword, new_email: newEmail },
      });
      setMsg(res.message);
      setEmailChangeStep("otp");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const confirmEmailChange = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const updated = await api<User>("/auth/confirm-email-change", {
        body: { new_email: newEmail, otp: emailOtp },
      });
      setUser(updated);
      setEmailChangeOpen(false);
      setEmailChangeStep("req");
      setNewEmail("");
      setEmailPassword("");
      setEmailOtp("");
      setMsg("Email updated and old email notified.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (pwForm.new_password !== pwForm.confirm_password) return setError("Passwords do not match");
    setBusy(true);
    setError("");
    try {
      await api("/auth/change-password", {
        body: { current_password: pwForm.current_password, new_password: pwForm.new_password },
      });
      logout();
      navigate("/login");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const revokeSession = async (id: number) => {
    try {
      await api(`/auth/sessions/${id}`, { method: "DELETE" });
      loadSessions();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const logoutAll = async () => {
    await api("/auth/logout-all", { method: "POST" }).catch(() => {});
    logout();
    navigate("/login");
  };

  const becomeManager = async () => {
    setBusy(true);
    setError("");
    try {
      const updated = await api<User>("/manager/become", { method: "POST" });
      setUser(updated);
      navigate("/manager/dashboard");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto my-10 max-w-2xl space-y-5 px-4">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold text-forest">My Profile &amp; Security</h1>
        {!editing && (
          <button type="button" className="btn-ghost" onClick={startEdit}>
            Edit Profile
          </button>
        )}
      </div>

      <div className="card space-y-4">
        {editing ? (
          <form onSubmit={saveProfile} className="space-y-3">
            <h2 className="text-lg font-bold text-forest">Edit Profile</h2>
            <div className="flex items-center gap-3">
              {editForm.avatar_url ? (
                <img src={editForm.avatar_url} alt="Avatar" className="h-14 w-14 rounded-full object-cover" />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-forest text-xl font-bold text-cream">
                  {(editForm.name || "G")[0].toUpperCase()}
                </div>
              )}
              <label className="btn-ghost cursor-pointer !py-1.5 text-xs">
                Upload Photo
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => uploadAvatar(e.target.files?.[0])}
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-bold">
                Full Name
                <input
                  className="input mt-1 font-normal"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  required
                  minLength={1}
                  maxLength={80}
                />
              </label>
              <label className="block text-xs font-bold">
                Mobile Number
                <input
                  className="input mt-1 font-normal"
                  inputMode="numeric"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  placeholder="10-digit mobile number"
                />
              </label>
              <label className="block text-xs font-bold">
                State
                <select
                  className="input mt-1 font-normal"
                  value={editForm.state}
                  onChange={(e) => setEditForm({ ...editForm, state: e.target.value })}
                >
                  <option value="">Select state</option>
                  {config?.states.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-bold">
                Preferred Language
                <select
                  className="input mt-1 font-normal"
                  value={editForm.language}
                  onChange={(e) => setEditForm({ ...editForm, language: e.target.value })}
                >
                  {Object.entries(LANGUAGES).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex gap-2 pt-2">
              <button className="btn" disabled={busy}>Save Changes</button>
              <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {user.avatar_url ? (
                <img src={user.avatar_url} alt={user.name} className="h-14 w-14 rounded-full object-cover" />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-forest text-xl font-bold text-cream">
                  {(user.name || "G")[0].toUpperCase()}
                </div>
              )}
              <div>
                <h2 className="text-xl font-bold">{user.name || "GharStay User"}</h2>
                <p className="text-sm text-ink/70 capitalize">
                  Role: {user.role.replace("_", " ")} {user.state ? `· ${user.state}` : ""}
                </p>
                {user.role === "host" && user.host_approval_status === "pending" && (
                  <span className="badge mt-1 bg-amber-100 text-amber-900">Host Approval Pending</span>
                )}
              </div>
            </div>
            {user.role === "property_manager" ? (
              <Link to="/manager/dashboard" className="btn">Open Manager Dashboard</Link>
            ) : (
              <button className="btn-ghost" onClick={becomeManager} disabled={busy}>
                Upgrade to Property Manager (PRO)
              </button>
            )}
          </div>
        )}

        <div className="grid gap-3 border-t border-sand pt-4 sm:grid-cols-2">
          <div className="rounded-xl border border-sand p-3">
            <p className="text-xs text-ink/60">Email Address</p>
            <p className="font-semibold">{user.email || "Not added"}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {user.email_verified ? (
                <span className="badge bg-green-100 text-green-800">Email Verified ✓</span>
              ) : (
                <Link
                  to={`/verify-email${user.email ? `?email=${encodeURIComponent(user.email)}` : ""}`}
                  className="badge bg-red-100 text-red-700 hover:bg-red-200"
                >
                  Verify Now
                </Link>
              )}
              <button
                type="button"
                onClick={() => { setEmailChangeOpen(!emailChangeOpen); setEmailChangeStep("req"); }}
                className="text-xs font-semibold text-forest underline"
              >
                Change Email
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-sand p-3">
            <p className="text-xs text-ink/60">Mobile Number</p>
            <p className="font-semibold">{user.phone ? `+91 ${user.phone}` : "Not added"}</p>
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setPwOpen(!pwOpen)}
                className="text-xs font-semibold text-forest underline"
              >
                Change Password
              </button>
            </div>
          </div>
        </div>

        {emailChangeOpen && (
          <div className="rounded-xl bg-cream p-4">
            <h3 className="mb-2 text-sm font-bold text-forest">Change Email Address</h3>
            {emailChangeStep === "req" ? (
              <form onSubmit={requestEmailChange} className="space-y-2">
                <input
                  className="input"
                  type="email"
                  placeholder="New email address"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                />
                <input
                  className="input"
                  type="password"
                  placeholder="Current password (reauthentication)"
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  required
                />
                <button className="btn" disabled={busy}>Send OTP to New Email</button>
              </form>
            ) : (
              <form onSubmit={confirmEmailChange} className="flex gap-2">
                <input
                  className="input tracking-widest"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit OTP"
                  value={emailOtp}
                  onChange={(e) => setEmailOtp(e.target.value)}
                  required
                />
                <button className="btn" disabled={busy}>Confirm Email</button>
              </form>
            )}
          </div>
        )}

        {pwOpen && (
          <form onSubmit={changePassword} className="space-y-2 rounded-xl bg-cream p-4">
            <h3 className="text-sm font-bold text-forest">Change Password</h3>
            <input
              className="input"
              type="password"
              placeholder="Current password"
              value={pwForm.current_password}
              onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })}
              required
            />
            <input
              className="input"
              type="password"
              placeholder="New password (8+ chars, Aa1!)"
              value={pwForm.new_password}
              onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })}
              minLength={8}
              required
            />
            <input
              className="input"
              type="password"
              placeholder="Confirm new password"
              value={pwForm.confirm_password}
              onChange={(e) => setPwForm({ ...pwForm, confirm_password: e.target.value })}
              minLength={8}
              required
            />
            <button className="btn" disabled={busy}>Update Password</button>
          </form>
        )}

        {msg && <p className="text-sm text-forest">{msg}</p>}
        {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
      </div>

      <div className="card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-forest">Active Sessions ({sessions.length})</h2>
          <button type="button" className="btn-ghost !py-1.5 text-xs text-coral-dark" onClick={logoutAll}>
            Logout All Devices
          </button>
        </div>
        <div className="space-y-2 text-xs">
          {sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-sand p-2.5">
              <div>
                <p className="font-semibold">
                  {s.current ? "Current Session" : `Session #${s.id}`} · {s.ip || "Unknown IP"}
                </p>
                <p className="truncate text-ink/60">{s.user_agent || "Browser"}</p>
              </div>
              {!s.current && (
                <button type="button" onClick={() => revokeSession(s.id)} className="text-coral-dark underline">
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
