import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Chat from "../components/Chat";
import Img from "../components/Img";
import MapView from "../components/MapView";
import { api, inr, isoDay, label, uploadPhoto } from "../lib/api";
import { useApp } from "../lib/app";
import type { Booking, Listing, User } from "../lib/types";
import { AMENITIES, CATEGORIES, TYPES } from "./Search";

const SPOKEN = ["Hindi", "English", "Tamil", "Telugu", "Kannada", "Bengali", "Marathi", "Malayalam", "Gujarati", "Punjabi", "Odia", "Assamese", "Urdu", "Konkani", "Nepali"];

interface Dash { listings: Listing[]; upcoming: Booking[]; earnings: { completed: number; upcoming: number }; blocked: Record<string, string[]>; booked: Record<string, string[]> }

export default function Host() {
  const { user } = useApp();
  return user!.role === "guest" ? <BecomeHost /> : <Dashboard />;
}

function BecomeHost() {
  const { user, setUser, config } = useApp();
  const [form, setForm] = useState({ name: user!.name, state: user!.state, bank_last4: "" });
  const [error, setError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try { setUser(await api<User>("/host/become", { body: form })); } catch (err) { setError((err as Error).message); }
  };
  return (
    <form onSubmit={submit} className="card mx-auto my-10 max-w-md space-y-3">
      <h1 className="text-2xl font-bold text-forest">Become a Host</h1>
      <p className="text-sm">Open your home to travellers from all over India. The platform fee for hosts is 10%.</p>
      <input className="input" placeholder="Full name" aria-label="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
      <select className="input" aria-label="State" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} required>
        <option value="">Select your state</option>
        {config?.states.map((s) => <option key={s}>{s}</option>)}
      </select>
      <input className="input" placeholder="Bank account last 4 digits (optional)" aria-label="Bank account last 4 digits" inputMode="numeric" maxLength={4} pattern="\d{4}"
        value={form.bank_last4} onChange={(e) => setForm({ ...form, bank_last4: e.target.value })} />
      <p className="text-xs text-ink/60">Your KYC goes to the admin for review. This demo never asks for an Aadhaar number.</p>
      {error && <p className="text-sm text-coral-dark">{error}</p>}
      <button className="btn w-full">Start hosting</button>
    </form>
  );
}

function Dashboard() {
  const { user } = useApp();
  const [data, setData] = useState<Dash | null>(null);
  const [tab, setTab] = useState("overview");
  const [chat, setChat] = useState<Booking | null>(null);
  const [error, setError] = useState("");
  const load = () => api<Dash>("/host/dashboard").then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  if (!data) return <p className="p-16 text-center">{error || "Loading…"}</p>;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-3xl font-bold text-forest">Host Dashboard</h1>
      <p className="mb-4 text-sm">{user!.name} {user!.aadhaar_verified ? <span className="badge bg-green-100 text-green-800">✓ Aadhaar Verified</span> : <span className="badge bg-amber-100 text-amber-900">KYC pending</span>}</p>
      <div className="mb-5 flex gap-2 overflow-x-auto">
        {[["overview", "Earnings & bookings"], ["listings", "My Listings"], ["add", "+ Add New Listing"], ["calendar", "Calendar"]].map(([k, v]) => (
          <button key={k} className={tab === k ? "btn shrink-0" : "btn-ghost shrink-0"} onClick={() => setTab(k)}>{v}</button>
        ))}
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-coral-dark">{error}</p>}

      {tab === "overview" && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            {[["Earned (completed stays)", inr(data.earnings.completed)], ["Expected (upcoming)", inr(data.earnings.upcoming)], ["Active listings", data.listings.filter((l) => l.is_active).length]].map(([k, v]) => (
              <div key={k} className="card"><p className="text-xs text-ink/60">{k}</p><p className="text-2xl font-bold">{v}</p></div>
            ))}
          </div>
          <h2 className="text-xl font-bold">Upcoming bookings</h2>
          {!data.upcoming.length && <p className="card">No upcoming bookings yet.</p>}
          {data.upcoming.map((b) => (
            <div key={b.id} className="card flex flex-wrap items-center justify-between gap-2 text-sm">
              <div>
                <b>{b.listing.title}</b>
                <p>{b.guest_name} · +91 {b.guest_phone} · {b.guests} guests</p>
                <p>{b.check_in} → {b.check_out} · you receive <b>{inr(b.host_payout!)}</b>{b.payment_method === "pay_at_property" && " (guest pays at property)"}</p>
              </div>
              <button className="btn-ghost" onClick={() => setChat(b)}>💬 Chat</button>
            </div>
          ))}
        </div>
      )}

      {tab === "listings" && (
        <div className="space-y-3">
          {!data.listings.length && <p className="card">You have no listings yet.</p>}
          {data.listings.map((l) => (
            <div key={l.id} className="card flex flex-wrap items-center gap-4">
              <Img src={l.images[0]} alt="" className="h-20 w-28 rounded-xl object-cover" />
              <div className="flex-1 text-sm">
                <Link to={`/listing/${l.id}`} className="text-base font-bold">{l.title}</Link>
                <p>{l.city}, {l.state} · {inr(l.price_per_night)}/night</p>
                <p>{!l.is_approved ? "Waiting for admin approval" : l.is_active ? "Live" : "Paused"}</p>
              </div>
              <button className="btn-ghost" onClick={() => api(`/listings/${l.id}/active?active=${!l.is_active}`, { method: "PUT" }).then(load).catch((e) => setError(e.message))}>
                {l.is_active ? "Pause" : "Resume"}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === "add" && <AddListing onDone={() => { load(); setTab("listings"); }} />}
      {tab === "calendar" && <Calendar data={data} reload={load} />}
      {chat && <Chat bookingId={chat.id} title={chat.guest_name} onClose={() => setChat(null)} />}
    </div>
  );
}

function Calendar({ data, reload }: { data: Dash; reload: () => void }) {
  const [id, setId] = useState(data.listings[0]?.id);
  const [month, setMonth] = useState(isoDay().slice(0, 7));
  const [error, setError] = useState("");
  if (!id) return <p className="card">Add a listing first.</p>;
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (n: number) => setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  const toggle = (day: string, blocked: boolean) => {
    setError("");
    api("/host/calendar", { method: "PUT", body: { listing_id: id, day, blocked } }).then(reload).catch((e) => setError(e.message));
  };
  return (
    <div className="card max-w-md space-y-3">
      <select className="input" aria-label="Listing" value={id} onChange={(e) => setId(Number(e.target.value))}>
        {data.listings.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
      </select>
      <div className="flex items-center justify-between">
        <button className="btn-ghost" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
        <b>{new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</b>
        <button className="btn-ghost" onClick={() => shift(1)} aria-label="Next month">›</button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-sm">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => <b key={d}>{d}</b>)}
        {Array.from({ length: first }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const day = `${month}-${String(i + 1).padStart(2, "0")}`;
          const booked = data.booked[id]?.includes(day);
          const blocked = data.blocked[id]?.includes(day) ?? false;
          return (
            <button key={day} disabled={booked || day < isoDay()} onClick={() => toggle(day, !blocked)} aria-label={`${day}${booked ? " booked" : blocked ? " blocked" : ""}`}
              className={`rounded-lg py-2 disabled:cursor-not-allowed ${booked ? "bg-coral-dark text-white" : blocked ? "bg-ink text-white" : "bg-sand disabled:opacity-40"}`}>{i + 1}</button>
          );
        })}
      </div>
      <p className="text-xs">Tap a date to block or unblock it. Dark = blocked, red = booked.</p>
      {error && <p className="text-sm text-coral-dark">{error}</p>}
    </div>
  );
}

function AddListing({ onDone }: { onDone: () => void }) {
  const { config, user } = useApp();
  const [f, setF] = useState({
    title: "", description: "", state: user!.state, city: "", pincode: "", address: "", price_per_night: 1500, max_guests: 4,
    bedrooms: 2, beds: 2, bathrooms: 1, property_type: "homestay", category: "village", food_type: "veg",
    temple: "", temple_km: "", station: "", station_km: "",
  });
  const [amenities, setAmenities] = useState<string[]>(["Hot Water"]);
  const [languages, setLanguages] = useState<string[]>(["Hindi"]);
  const [rules, setRules] = useState({ bachelors_allowed: true, smoking_allowed: false, pets_allowed: false });
  const [images, setImages] = useState<string[]>([]);
  const [point, setPoint] = useState<[number, number] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const text = (key: keyof typeof f, title: string, props: object = {}) => (
    <label className="block text-xs font-bold">{title}
      <input className="input mt-1 font-normal" required value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} {...props} />
    </label>
  );
  const select = (key: keyof typeof f, title: string, options: string[]) => (
    <label className="block text-xs font-bold">{title}
      <select className="input mt-1 font-normal" required value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })}>
        <option value="" disabled>Select</option>
        {options.map((o) => <option key={o} value={o}>{key === "state" ? o : label(o)}</option>)}
      </select>
    </label>
  );
  const checks = (title: string, options: string[], chosen: string[], set: (v: string[]) => void) => (
    <fieldset>
      <legend className="mb-1 text-xs font-bold">{title}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {options.map((o) => (
          <label key={o} className="flex items-center gap-1 text-sm">
            <input type="checkbox" className="accent-coral" checked={chosen.includes(o)} onChange={() => set(chosen.includes(o) ? chosen.filter((x) => x !== o) : [...chosen, o])} />{o}
          </label>
        ))}
      </div>
    </fieldset>
  );
  const locate = async () => {
    setError("");
    try {
      const rows = await api<{ lat: number; lng: number }[]>(`/geocode?q=${encodeURIComponent(`${f.city}, ${f.state}`)}`);
      rows.length ? setPoint([rows[0].lat, rows[0].lng]) : setError("Place not found. Click the map instead.");
    } catch (e) { setError((e as Error).message); }
  };
  const addPhotos = async (files: FileList | null) => {
    setError("");
    for (const file of Array.from(files ?? []).slice(0, 10 - images.length)) {
      try { const url = await uploadPhoto(file); setImages((p) => [...p, url]); } catch (e) { setError((e as Error).message); }
    }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!point) return setError("Click the map to set your property's location");
    if (!images.length) return setError("Upload at least one photo");
    if (!languages.length) return setError("Select at least one language you speak");
    setBusy(true); setError("");
    const { temple, temple_km, station, station_km, ...rest } = f;
    const nearby = [["Temple", temple, temple_km], ["Railway Station", station, station_km]]
      .filter(([, name, km]) => name && km).map(([type, name, km]) => ({ type, name, km: Number(km) }));
    try {
      await api("/listings", {
        body: {
          ...rest, price_per_night: Number(f.price_per_night), max_guests: Number(f.max_guests), bedrooms: Number(f.bedrooms),
          beds: Number(f.beds), bathrooms: Number(f.bathrooms), latitude: point[0], longitude: point[1], amenities, languages, rules, images, nearby,
        },
      });
      onDone();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  if (!user!.email_verified) {
    return (
      <div className="card space-y-3 border-coral bg-red-50/70">
        <h2 className="text-lg font-bold text-coral-dark">Email Verification Required</h2>
        <p className="text-sm text-ink/80">
          Hosts must verify their email before creating a listing.
        </p>
        <Link to="/profile" className="btn w-fit">Verify Email in Profile</Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="card space-y-4">
      {text("title", "Title", { minLength: 5 })}
      <label className="block text-xs font-bold">Description (at least 20 characters)
        <textarea className="input mt-1 font-normal" rows={3} required minLength={20} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        {select("state", "State", config?.states ?? [])}
        {text("city", "City / Village")}
        {text("pincode", "Pincode", { pattern: "[1-9]\\d{5}", inputMode: "numeric" })}
      </div>
      {text("address", "Full address (shown only after booking)", { minLength: 5 })}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold">Location: click the map {point && `(${point[0]}, ${point[1]})`}</p>
          <button type="button" className="btn-ghost" onClick={locate} disabled={!f.city || !f.state}>Find my city</button>
        </div>
        <MapView picked={point} onPick={(a, b) => setPoint([a, b])} className="h-72" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {text("price_per_night", "Price ₹/night", { type: "number", min: 500 })}
        {text("max_guests", "Max guests", { type: "number", min: 1, max: 30 })}
        {text("bedrooms", "Bedrooms", { type: "number", min: 0 })}
        {text("beds", "Beds", { type: "number", min: 1 })}
        {text("bathrooms", "Bathrooms", { type: "number", min: 0 })}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {select("property_type", "Property type", TYPES)}
        {select("category", "Category", CATEGORIES)}
        {select("food_type", "Food", ["veg", "non-veg", "both", "jain"])}
      </div>
      {checks("Amenities", AMENITIES, amenities, setAmenities)}
      {checks("Languages spoken", SPOKEN, languages, setLanguages)}
      <fieldset className="flex flex-wrap gap-4">
        <legend className="text-xs font-bold">Rules</legend>
        {(Object.keys(rules) as (keyof typeof rules)[]).map((k) => (
          <label key={k} className="flex items-center gap-1 text-sm"><input type="checkbox" className="accent-coral" checked={rules[k]} onChange={() => setRules({ ...rules, [k]: !rules[k] })} />{label(k)}</label>
        ))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-4">
        {text("temple", "Nearby temple", { required: false })}
        {text("temple_km", "Distance (km)", { required: false, type: "number", min: 0, step: "0.1" })}
        {text("station", "Railway station", { required: false })}
        {text("station_km", "Distance (km)", { required: false, type: "number", min: 0, step: "0.1" })}
      </div>
      <label className="block text-xs font-bold">Photos (JPG, PNG or WEBP, up to 5 MB each; 5 looks best)
        <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="mt-1 block" onChange={(e) => addPhotos(e.target.files)} />
      </label>
      <div className="flex flex-wrap gap-2">
        {images.map((u) => <button type="button" key={u} title="Remove" onClick={() => setImages(images.filter((x) => x !== u))}><Img src={u} alt="Uploaded" className="h-20 w-28 rounded-lg object-cover" /></button>)}
      </div>
      {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
      <button className="btn w-full" disabled={busy}>{busy ? "Publishing…" : "Publish listing"}</button>
    </form>
  );
}
