import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, uploadPhoto } from "../lib/api";
import { useApp } from "../lib/app";
import { LANGUAGES, useI18n } from "../lib/i18n";
import type { User } from "../lib/types";

export default function Profile() {
  const { user, setUser, config } = useApp();
  const { setLang } = useI18n();
  const navigate = useNavigate();

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    name: user?.name || "",
    email: user?.email || "",
    phone: user?.phone || "",
    state: user?.state || "",
    language: user?.language || "en",
    avatar_url: user?.avatar_url || "",
  });

  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const startEdit = () => {
    setEditForm({
      name: user.name || "",
      email: user.email || "",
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
      if (editForm.email.trim() && editForm.email.trim().toLowerCase() !== (user.email || "")) {
        payload.email = editForm.email.trim();
      }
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
        <h1 className="text-3xl font-bold text-forest">My Profile</h1>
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
                Email Address
                <input
                  className="input mt-1 font-normal"
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  placeholder="Add or update email"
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
            <div className="mt-2">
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
            </div>
          </div>

          <div className="rounded-xl border border-sand p-3">
            <p className="text-xs text-ink/60">Mobile Number</p>
            <p className="font-semibold">{user.phone ? `+91 ${user.phone}` : "Not added"}</p>
          </div>
        </div>

        {msg && <p className="text-sm text-forest">{msg}</p>}
        {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
      </div>
    </div>
  );
}
