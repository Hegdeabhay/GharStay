import { FormEvent, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import type { Listing } from "../lib/types";

interface PlaceItem {
  id: number;
  name: string;
  category: "Cultural" | "Tourist";
  subcategory: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  distance_km?: number;
  approval_status?: string;
}

const SUBCATS: Record<"Cultural" | "Tourist", string[]> = {
  Cultural: ["Temples", "Historical monuments", "Museums", "Heritage villages", "Cultural centres", "Historical sites"],
  Tourist: ["Waterfalls", "Beaches", "Hills", "Viewpoints", "Parks", "Trekking locations", "Wildlife and nature attractions"],
};

export default function PlacesPicker({ listings }: { listings: Listing[] }) {
  const { config } = useApp();
  const [propId, setPropId] = useState<number>(listings[0]?.id || 0);
  const [places, setPlaces] = useState<PlaceItem[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [q, setQ] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [suggestions, setSuggestions] = useState<PlaceItem[]>([]);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const prop = listings.find((l) => l.id === propId) || listings[0];

  const [form, setForm] = useState({
    name: "",
    category: "Cultural" as "Cultural" | "Tourist",
    subcategory: "Temples",
    description: "",
    address: "",
    pincode: prop?.pincode || "",
    city: prop?.city || "",
    district: "",
    state: prop?.state || "",
    latitude: String(prop?.latitude || 26.9124),
    longitude: String(prop?.longitude || 75.7873),
    opening_time: "06:00",
    closing_time: "20:00",
    weekly_holidays: "None",
    entry_fee: "Free",
  });

  useEffect(() => {
    if (!prop) return;
    api<{ place_ids: number[] }>(`/host/places/${prop.id}`)
      .then((res) => setSelected(res.place_ids))
      .catch(() => {});
    api<PlaceItem[]>(`/places/nearby?lat=${prop.latitude}&lng=${prop.longitude}&radius_km=100`)
      .then(setPlaces)
      .catch(() => {});
  }, [propId]);

  useEffect(() => {
    if (!showAdd || (!form.name.trim() && !form.pincode.trim())) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      api<PlaceItem[]>(`/places/suggestions?name=${encodeURIComponent(form.name)}&pincode=${encodeURIComponent(form.pincode)}&lat=${form.latitude}&lng=${form.longitude}`)
        .then(setSuggestions)
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [showAdd, form.name, form.pincode]);

  if (!listings.length) return <p className="card">Add a property first before linking nearby places.</p>;

  const searchAll = async (e: FormEvent) => {
    e.preventDefault();
    const res = await api<PlaceItem[]>(`/places/search?q=${encodeURIComponent(q)}`);
    setPlaces(res);
  };

  const toggle = (id: number) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const saveLinks = async () => {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await api(`/host/places/${prop.id}`, { method: "PUT", body: { place_ids: selected } });
      setMsg(`Saved ${selected.length} nearby place(s) for ${prop.title}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submitPlace = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const created = await api<PlaceItem>("/places", {
        body: {
          ...form,
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
        },
      });
      setMsg(`Suggested "${created.name}" for admin approval.`);
      setShowAdd(false);
      setForm({ ...form, name: "", description: "" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-bold">Property:</label>
          <select className="input w-60" value={propId} onChange={(e) => setPropId(Number(e.target.value))}>
            {listings.map((l) => <option key={l.id} value={l.id}>{l.title} ({l.city})</option>)}
          </select>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost" onClick={() => setShowAdd(!showAdd)}>
            {showAdd ? "Close New Place Form" : "+ Suggest New Place"}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={saveLinks}>
            Save Selected Places ({selected.length})
          </button>
        </div>
      </div>

      {msg && <p className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{msg}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-coral-dark">{error}</p>}

      {showAdd && (
        <form onSubmit={submitPlace} className="card space-y-3 border-forest bg-cream/50">
          <h3 className="font-bold text-forest">Suggest New Cultural / Tourist Place</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <input className="input" placeholder="Place Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <select
              className="input"
              value={form.category}
              onChange={(e) => {
                const cat = e.target.value as "Cultural" | "Tourist";
                setForm({ ...form, category: cat, subcategory: SUBCATS[cat][0] });
              }}
            >
              <option value="Cultural">Cultural</option>
              <option value="Tourist">Tourist</option>
            </select>
            <select className="input" value={form.subcategory} onChange={(e) => setForm({ ...form, subcategory: e.target.value })}>
              {SUBCATS[form.category].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          {suggestions.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs">
              <p className="font-bold text-amber-900">Existing matching places found (avoid duplicates):</p>
              <ul className="mt-1 space-y-1">
                {suggestions.map((s) => (
                  <li key={s.id} className="flex items-center justify-between">
                    <span>{s.name} · {s.city}, {s.state} {s.distance_km !== undefined ? `(${s.distance_km} km)` : ""}</span>
                    <button type="button" className="font-semibold text-forest underline" onClick={() => { if (!selected.includes(s.id)) setSelected([...selected, s.id]); setShowAdd(false); }}>
                      Select Existing
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-4">
            <input className="input" placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required />
            <input className="input" placeholder="District" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />
            <select className="input" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} required>
              <option value="">State</option>
              {config?.states.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input className="input" placeholder="Pincode" value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <input className="input" type="number" step="any" placeholder="Latitude" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} required />
            <input className="input" type="number" step="any" placeholder="Longitude" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} required />
            <input className="input" placeholder="Opening Time" value={form.opening_time} onChange={(e) => setForm({ ...form, opening_time: e.target.value })} />
            <input className="input" placeholder="Entry Fee" value={form.entry_fee} onChange={(e) => setForm({ ...form, entry_fee: e.target.value })} />
          </div>
          <input className="input" placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <button className="btn" disabled={busy}>Submit Place for Admin Approval</button>
        </form>
      )}

      <div className="card space-y-3">
        <form onSubmit={searchAll} className="flex gap-2">
          <input className="input flex-1" placeholder="Search places by name, city, or subcategory..." value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn-ghost">Search</button>
        </form>
        <div className="grid gap-2 sm:grid-cols-2">
          {places.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-start gap-2 rounded-xl border border-sand p-3 text-sm hover:bg-cream/50">
              <input type="checkbox" className="mt-1 accent-forest" checked={selected.includes(p.id)} onChange={() => toggle(p.id)} />
              <div>
                <p className="font-bold">{p.name}</p>
                <p className="text-xs text-ink/70">
                  {p.category} · {p.subcategory} · {p.city}, {p.state}
                  {p.distance_km !== undefined ? ` · ${p.distance_km} km` : ""}
                </p>
              </div>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
