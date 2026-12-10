import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, inr } from "../lib/api";
import type { Listing, User } from "../lib/types";

interface Data {
  total_bookings: number; gross_value: number; revenue: number; total_users: number; total_listings: number;
  monthly: { month: string; revenue: number; bookings: number }[];
  states: { state: string; bookings: number; gross: number }[];
  pending_kyc: User[]; pending_listings: Listing[];
}

export default function Admin() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const load = () => api<Data>("/admin/dashboard").then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  const approve = (path: string) => api(path, { method: "POST" }).then(load).catch((e) => setError(e.message));
  if (!data) return <p className="p-16 text-center">{error || "Loading…"}</p>;
  const maxRevenue = Math.max(1, ...data.monthly.map((m) => m.revenue));
  const maxGross = Math.max(1, ...data.states.map((s) => s.gross));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-bold text-forest">Admin Dashboard</h1>
      {error && <p className="text-coral-dark">{error}</p>}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[["Total bookings", data.total_bookings], ["Booking value", inr(data.gross_value)], ["Platform revenue", inr(data.revenue)], ["Listings / Users", `${data.total_listings} / ${data.total_users}`]].map(([k, v]) => (
          <div key={k} className="card"><p className="text-xs text-ink/60">{k}</p><p className="text-2xl font-bold">{v}</p></div>
        ))}
      </div>

      <section className="card">
        <h2 className="mb-3 text-lg font-bold">Platform revenue by booking month</h2>
        <div className="flex h-56 items-end gap-2 overflow-x-auto">
          {data.monthly.map((m) => (
            <div key={m.month} className="flex h-full min-w-12 flex-1 flex-col items-center justify-end" title={`${m.month}: ${inr(m.revenue)} from ${m.bookings} bookings`}>
              <span className="text-xs">{inr(m.revenue)}</span>
              <div className="w-full max-w-16 rounded-t bg-forest" style={{ height: `${(m.revenue / maxRevenue) * 80}%` }} />
              <span className="mt-1 text-xs text-ink/60">{m.month}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <h2 className="text-lg font-bold">State-wise analytics</h2>
        {data.states[0] && <p className="mb-3 text-sm">Top state: <b>{data.states[0].state}</b> with {inr(data.states[0].gross)} in bookings</p>}
        <ul className="space-y-2">
          {data.states.map((s) => (
            <li key={s.state} className="grid grid-cols-[9rem_1fr_auto] items-center gap-3 text-sm">
              <span className="truncate">{s.state}</span>
              <div className="h-3 rounded bg-sand"><div className="h-3 rounded bg-coral-dark" style={{ width: `${(s.gross / maxGross) * 100}%` }} /></div>
              <span>{inr(s.gross)} · {s.bookings}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card space-y-2">
          <h2 className="text-lg font-bold">Pending KYC</h2>
          {!data.pending_kyc.length && <p className="text-sm">All caught up.</p>}
          {data.pending_kyc.map((u) => (
            <div key={u.id} className="flex items-center justify-between gap-2 text-sm">
              <span>{u.name} · {u.state} · {u.phone}</span>
              <button className="btn" onClick={() => approve(`/admin/kyc/${u.id}/approve`)}>Approve</button>
            </div>
          ))}
        </section>
        <section className="card space-y-2">
          <h2 className="text-lg font-bold">Approve listings</h2>
          {!data.pending_listings.length && <p className="text-sm">No listings waiting. New listings are auto-approved unless AUTO_APPROVE_LISTINGS=false.</p>}
          {data.pending_listings.map((l) => (
            <div key={l.id} className="flex items-center justify-between gap-2 text-sm">
              <Link to={`/listing/${l.id}`} className="underline">{l.title}, {l.state}</Link>
              <button className="btn" onClick={() => approve(`/admin/listings/${l.id}/approve`)}>Approve</button>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
