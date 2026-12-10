import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Chat from "../components/Chat";
import Img from "../components/Img";
import MapView from "../components/MapView";
import PlacesPicker from "../components/PlacesPicker";
import { api, inr, isoDay, label, uploadPhoto } from "../lib/api";
import { useApp } from "../lib/app";
import type { Booking, Listing, User } from "../lib/types";
import { AMENITIES, CATEGORIES, TYPES } from "./Search";

const SPOKEN = ["Hindi", "English", "Tamil", "Telugu", "Kannada", "Bengali", "Marathi", "Malayalam", "Gujarati", "Punjabi", "Odia", "Assamese", "Urdu", "Konkani", "Nepali"];

interface RoomType {
  id: number; property_id: number; name: string; description: string; total_inventory: number;
  max_guests: number; adults: number; children: number; price_per_night: number;
  bed_type: string; room_size: string; bathroom_type: string; amenities: string[]; images: string[];
}
interface Dash {
  listings: Listing[];
  rooms: RoomType[];
  upcoming: Booking[];
  earnings: { completed: number; upcoming: number; monthly?: number };
  stats?: {
    total_properties: number; total_rooms: number; available_rooms: number; occupied_rooms: number;
    upcoming_bookings: number; pending_bookings: number; cancelled_bookings: number;
    monthly_revenue: number; overall_rating: number;
  };
  recent_reviews?: { id: number; listing_title: string; guest_name: string; rating: number; comment: string; created_at: string }[];
  blocked: Record<string, string[]>;
  booked: Record<string, string[]>;
}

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
  const [editingListing, setEditingListing] = useState<Listing | null>(null);
  const [chat, setChat] = useState<Booking | null>(null);
  const [error, setError] = useState("");
  const load = () => api<Dash>("/host/dashboard").then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  if (!data) return <p className="p-16 text-center">{error || "Loading…"}</p>;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-3xl font-bold text-forest">Host Dashboard</h1>
      <p className="mb-4 text-sm">
        {user!.name}{" "}
        {user!.aadhaar_verified ? <span className="badge bg-green-100 text-green-800">✓ Verified Host</span> : <span className="badge bg-amber-100 text-amber-900">KYC pending</span>}
        {user!.host_approval_status === "pending" && <span className="badge ml-2 bg-amber-100 text-amber-900">Account Pending Admin Approval</span>}
      </p>
      <div className="mb-5 flex gap-2 overflow-x-auto">
        {[["overview", "Overview & Bookings"], ["listings", "My Properties"], ["rooms", "Room Management"], ["places", "Nearby Places"], ["add", "+ Add Property"], ["calendar", "Availability Calendar"]].map(([k, v]) => (
          <button key={k} className={tab === k ? "btn shrink-0" : "btn-ghost shrink-0"} onClick={() => setTab(k)}>{v}</button>
        ))}
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-coral-dark">{error}</p>}

      {tab === "overview" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              ["Total Properties", data.stats?.total_properties ?? data.listings.length],
              ["Rooms (Avail / Total)", `${data.stats?.available_rooms ?? 0} / ${data.stats?.total_rooms ?? 0}`],
              ["Monthly Revenue", inr(data.stats?.monthly_revenue ?? data.earnings.upcoming)],
              ["Earned (Completed)", inr(data.earnings.completed)],
              ["Overall Rating", data.stats?.overall_rating ? `★ ${data.stats.overall_rating}` : "New"],
            ].map(([k, v]) => (
              <div key={String(k)} className="card"><p className="text-xs text-ink/60">{k}</p><p className="text-2xl font-bold text-forest">{v}</p></div>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["Upcoming Bookings", data.stats?.upcoming_bookings ?? data.upcoming.length],
              ["Pending Bookings", data.stats?.pending_bookings ?? 0],
              ["Cancelled Bookings", data.stats?.cancelled_bookings ?? 0],
            ].map(([k, v]) => (
              <div key={String(k)} className="card !py-3"><p className="text-xs text-ink/60">{k}</p><p className="text-lg font-bold">{v}</p></div>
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
          {!data.listings.length && <p className="card">You have no properties yet.</p>}
          {editingListing && (
            <EditPropertyForm
              listing={editingListing}
              onCancel={() => setEditingListing(null)}
              onSaved={() => { setEditingListing(null); load(); }}
            />
          )}
          {data.listings.map((l) => (
            <div key={l.id} className="card flex flex-wrap items-center gap-4">
              <Img src={l.images[0]} alt="" className="h-20 w-28 rounded-xl object-cover" />
              <div className="flex-1 text-sm">
                <Link to={`/listing/${l.id}`} className="text-base font-bold">{l.title}</Link>
                <p>{l.city}, {l.state} · {inr(l.price_per_night)}/night</p>
                <p>{!l.is_approved ? "Waiting for admin approval" : l.is_active ? "Live" : "Paused"}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn-ghost" onClick={() => setEditingListing(l)}>Edit</button>
                <button className="btn-ghost" onClick={() => api(`/listings/${l.id}/active?active=${!l.is_active}`, { method: "PUT" }).then(load).catch((e) => setError(e.message))}>
                  {l.is_active ? "Pause" : "Resume"}
                </button>
                <button
                  className="btn-ghost text-coral-dark"
                  onClick={() => {
                    if (!confirm(`Delete ${l.title}?`)) return;
                    api(`/host/properties/${l.id}`, { method: "DELETE" }).then(load).catch((e) => setError(e.message));
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "rooms" && <RoomManagement listings={data.listings} rooms={data.rooms || []} reload={load} />}
      {tab === "places" && <PlacesPicker listings={data.listings} />}
      {tab === "add" && <AddListing onDone={() => { load(); setTab("listings"); }} />}
      {tab === "calendar" && <Calendar data={data} reload={load} />}
      {chat && <Chat bookingId={chat.id} title={chat.guest_name} onClose={() => setChat(null)} />}
    </div>
  );
}

function Calendar({ data, reload }: { data: Dash; reload: () => void }) {
  const [id, setId] = useState(data.listings[0]?.id);
  const propRooms = data.rooms.filter((r) => r.property_id === id);
  const [roomId, setRoomId] = useState<number>(propRooms[0]?.id || 0);
  const [month, setMonth] = useState(isoDay().slice(0, 7));
  const [roomDays, setRoomDays] = useState<{ day: string; total_rooms: number; available_rooms: number; booked_rooms: number; blocked_rooms: number }[]>([]);
  const [offline, setOffline] = useState({ guest_name: "", guest_phone: "", check_in: isoDay(1), check_out: isoDay(2), rooms: "1", total_price: "2000" });
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const first = data.rooms.find((r) => r.property_id === id);
    setRoomId(first?.id || 0);
  }, [id, data.rooms.length]);

  const loadCal = () => {
    if (!roomId) return;
    api<{ days: typeof roomDays }>(`/host/availability?room_type_id=${roomId}&month=${month}`)
      .then((res) => setRoomDays(res.days))
      .catch(() => {});
  };
  useEffect(() => { loadCal(); }, [roomId, month]);

  if (!id) return <p className="card">Add a listing first.</p>;
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (n: number) => setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  const toggle = (day: string, blocked: boolean) => {
    setError("");
    if (roomId) {
      api("/host/availability/block", { method: "PUT", body: { room_type_id: roomId, day, blocked_rooms: blocked ? 1 : 0, reason: "blocked" } })
        .then(() => { loadCal(); reload(); })
        .catch((e) => setError(e.message));
    } else {
      api("/host/calendar", { method: "PUT", body: { listing_id: id, day, blocked } }).then(reload).catch((e) => setError(e.message));
    }
  };
  const addOffline = async (e: FormEvent) => {
    e.preventDefault();
    setError(""); setMsg("");
    try {
      await api("/host/offline-booking", {
        body: {
          property_id: id, room_type_id: roomId, guest_name: offline.guest_name, guest_phone: offline.guest_phone,
          check_in: offline.check_in, check_out: offline.check_out, rooms: Number(offline.rooms), guests: 2, total_price: Number(offline.total_price),
        },
      });
      setMsg("Offline booking recorded & inventory updated.");
      setOffline({ ...offline, guest_name: "", guest_phone: "" });
      loadCal(); reload();
    } catch (err) { setError((err as Error).message); }
  };

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="card space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <select className="input" aria-label="Listing" value={id} onChange={(e) => setId(Number(e.target.value))}>
            {data.listings.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
          {propRooms.length > 0 && (
            <select className="input" aria-label="Room Type" value={roomId} onChange={(e) => setRoomId(Number(e.target.value))}>
              {propRooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.total_inventory} rms)</option>)}
            </select>
          )}
        </div>
        <div className="flex items-center justify-between">
          <button className="btn-ghost" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
          <b>{new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</b>
          <button className="btn-ghost" onClick={() => shift(1)} aria-label="Next month">›</button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => <b key={d}>{d}</b>)}
          {Array.from({ length: first }, (_, i) => <span key={`e${i}`} />)}
          {Array.from({ length: count }, (_, i) => {
            const day = `${month}-${String(i + 1).padStart(2, "0")}`;
            const rd = roomDays.find((x) => x.day === day);
            const booked = rd ? rd.booked_rooms > 0 && rd.available_rooms === 0 : data.booked[id]?.includes(day);
            const blocked = rd ? rd.blocked_rooms > 0 : (data.blocked[id]?.includes(day) ?? false);
            return (
              <button key={day} disabled={booked || day < isoDay()} onClick={() => toggle(day, !blocked)}
                className={`rounded-lg py-1.5 disabled:cursor-not-allowed ${booked ? "bg-coral-dark text-white" : blocked ? "bg-ink text-white" : "bg-sand disabled:opacity-40"}`}>
                <div>{i + 1}</div>
                {rd && <div className="text-[9px] opacity-80">{rd.available_rooms}/{rd.total_rooms}</div>}
              </button>
            );
          })}
        </div>
        <p className="text-xs">Tap a date to block/unblock. Numbers show Available/Total rooms.</p>
        {error && <p className="text-sm text-coral-dark">{error}</p>}
      </div>

      {roomId > 0 && (
        <form onSubmit={addOffline} className="card h-fit space-y-3">
          <h3 className="font-bold text-forest">Add Offline Reservation</h3>
          <p className="text-xs text-ink/70">Offline bookings automatically reduce online room availability.</p>
          <input className="input" placeholder="Guest Name" value={offline.guest_name} onChange={(e) => setOffline({ ...offline, guest_name: e.target.value })} required />
          <input className="input" placeholder="Guest Phone" value={offline.guest_phone} onChange={(e) => setOffline({ ...offline, guest_phone: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <input className="input" type="date" value={offline.check_in} onChange={(e) => setOffline({ ...offline, check_in: e.target.value })} required />
            <input className="input" type="date" value={offline.check_out} onChange={(e) => setOffline({ ...offline, check_out: e.target.value })} required />
            <input className="input" type="number" min={1} placeholder="Rooms" value={offline.rooms} onChange={(e) => setOffline({ ...offline, rooms: e.target.value })} required />
            <input className="input" type="number" min={0} placeholder="Total ₹" value={offline.total_price} onChange={(e) => setOffline({ ...offline, total_price: e.target.value })} required />
          </div>
          {msg && <p className="text-xs text-green-800">{msg}</p>}
          <button className="btn w-full">Record Offline Booking</button>
        </form>
      )}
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

function EditPropertyForm({ listing, onCancel, onSaved }: { listing: Listing; onCancel: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    title: listing.title,
    description: listing.description,
    price_per_night: listing.price_per_night,
    max_guests: listing.max_guests,
    check_in_time: "12:00",
    check_out_time: "11:00",
    cancellation_policy: "flexible",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/host/properties/${listing.id}`, {
        method: "PUT",
        body: {
          ...f,
          price_per_night: Number(f.price_per_night),
          max_guests: Number(f.max_guests),
        },
      });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card space-y-3 border-forest bg-cream/60">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-forest">Edit Property: {listing.title}</h3>
        <button type="button" className="text-sm underline" onClick={onCancel}>Cancel</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={5} />
        <input className="input" type="number" min={500} max={100000} value={f.price_per_night} onChange={(e) => setF({ ...f, price_per_night: Number(e.target.value) })} required />
      </div>
      <textarea className="input" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required minLength={20} />
      <div className="grid gap-3 sm:grid-cols-4">
        <input className="input" type="number" min={1} max={30} value={f.max_guests} onChange={(e) => setF({ ...f, max_guests: Number(e.target.value) })} placeholder="Max guests" />
        <input className="input" value={f.check_in_time} onChange={(e) => setF({ ...f, check_in_time: e.target.value })} placeholder="Check-in (12:00)" />
        <input className="input" value={f.check_out_time} onChange={(e) => setF({ ...f, check_out_time: e.target.value })} placeholder="Check-out (11:00)" />
        <select className="input" value={f.cancellation_policy} onChange={(e) => setF({ ...f, cancellation_policy: e.target.value })}>
          <option value="flexible">Flexible Policy</option>
          <option value="moderate">Moderate Policy</option>
          <option value="strict">Strict Policy</option>
        </select>
      </div>
      {error && <p className="text-sm text-coral-dark">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? "Saving…" : "Save Property Changes"}</button>
    </form>
  );
}

function RoomManagement({ listings, rooms, reload }: { listings: Listing[]; rooms: RoomType[]; reload: () => void }) {
  const [form, setForm] = useState({
    property_id: String(listings[0]?.id || ""),
    name: "",
    description: "",
    total_inventory: "2",
    max_guests: "2",
    adults: "2",
    children: "1",
    price_per_night: "2000",
    bed_type: "Queen",
    room_size: "250 sq ft",
    bathroom_type: "Private",
  });
  const [images, setImages] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!listings.length) return <p className="card">Add a property first before adding rooms.</p>;

  const addPhotos = async (files: FileList | null) => {
    setError("");
    for (const file of Array.from(files ?? []).slice(0, 5 - images.length)) {
      try {
        const url = await uploadPhoto(file);
        setImages((p) => [...p, url]);
      } catch (e) {
        setError((e as Error).message);
      }
    }
  };

  const addRoom = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/host/rooms", {
        body: {
          property_id: Number(form.property_id || listings[0].id),
          name: form.name,
          description: form.description,
          total_inventory: Number(form.total_inventory),
          max_guests: Number(form.max_guests),
          adults: Number(form.adults),
          children: Number(form.children),
          price_per_night: Number(form.price_per_night),
          bed_type: form.bed_type,
          room_size: form.room_size,
          bathroom_type: form.bathroom_type,
          images,
        },
      });
      setForm({ ...form, name: "", description: "" });
      setImages([]);
      reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={addRoom} className="card space-y-3">
        <h2 className="text-lg font-bold text-forest">Add Room Type</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <select className="input" value={form.property_id} onChange={(e) => setForm({ ...form, property_id: e.target.value })}>
            {listings.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
          <input className="input" placeholder="Room name (e.g. Deluxe Suite)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
          <input className="input" type="number" min={500} max={100000} placeholder="Price / night" value={form.price_per_night} onChange={(e) => setForm({ ...form, price_per_night: e.target.value })} required />
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <input className="input" type="number" min={1} max={100} placeholder="Total rooms" value={form.total_inventory} onChange={(e) => setForm({ ...form, total_inventory: e.target.value })} required />
          <input className="input" type="number" min={1} max={20} placeholder="Max guests" value={form.max_guests} onChange={(e) => setForm({ ...form, max_guests: e.target.value })} required />
          <input className="input" placeholder="Bed type" value={form.bed_type} onChange={(e) => setForm({ ...form, bed_type: e.target.value })} />
          <input className="input" placeholder="Room size" value={form.room_size} onChange={(e) => setForm({ ...form, room_size: e.target.value })} />
        </div>
        <input className="input" placeholder="Room description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <label className="block text-xs font-bold">
          Room Images (under 5 MB each)
          <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="mt-1 block font-normal" onChange={(e) => addPhotos(e.target.files)} />
        </label>
        {error && <p className="text-sm text-coral-dark">{error}</p>}
        <button className="btn" disabled={busy}>{busy ? "Adding…" : "+ Add Room Type"}</button>
      </form>

      <div className="space-y-3">
        {rooms.map((r) => {
          const prop = listings.find((l) => l.id === r.property_id);
          return (
            <div key={r.id} className="card flex flex-wrap items-center justify-between gap-3 text-sm">
              <div>
                <p className="font-bold text-forest">{r.name} <span className="text-xs font-normal text-ink/60">({prop?.title})</span></p>
                <p>{inr(r.price_per_night)}/night · {r.total_inventory} rooms · {r.max_guests} guests · {r.bed_type} · {r.room_size}</p>
              </div>
              <div className="flex gap-2">
                <button
                  className="btn-ghost !py-1 text-xs"
                  onClick={() => {
                    const next = prompt("New price per night (₹):", String(r.price_per_night));
                    if (next && Number(next) >= 500) {
                      api(`/host/rooms/${r.id}`, { method: "PUT", body: { price_per_night: Number(next) } }).then(reload).catch((e) => setError(e.message));
                    }
                  }}
                >
                  Edit Price
                </button>
                <button
                  className="btn-ghost !py-1 text-xs text-coral-dark"
                  onClick={() => api(`/host/rooms/${r.id}`, { method: "DELETE" }).then(reload).catch((e) => setError(e.message))}
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
