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
  const [tab, setTab] = useState<"overview" | "users" | "places" | "bookings" | "reviews" | "support" | "logs">("overview");
  const [data, setData] = useState<Data | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [hosts, setHosts] = useState<any[]>([]);
  const [places, setPlaces] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = () => api<Data>("/admin/dashboard").then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (tab === "users") {
      api<User[]>("/admin/users").then(setUsers).catch(() => {});
      api<any[]>("/admin/hosts").then(setHosts).catch(() => {});
    } else if (tab === "places") {
      api<any[]>("/admin/places").then(setPlaces).catch(() => {});
    } else if (tab === "bookings") {
      api<any[]>("/admin/bookings").then(setBookings).catch(() => {});
    } else if (tab === "reviews") {
      api<any[]>("/admin/reviews").then(setReviews).catch(() => {});
    } else if (tab === "support") {
      api<any[]>("/support/tickets").then(setTickets).catch(() => {});
    } else if (tab === "logs") {
      api<any[]>("/admin/logs").then(setLogs).catch(() => {});
    }
  }, [tab]);

  const approve = (path: string) => api(path, { method: "POST" }).then(() => { setMsg("Action completed."); load(); }).catch((e) => setError(e.message));
  if (!data) return <p className="p-16 text-center">{error || "Loading…"}</p>;
  const maxRevenue = Math.max(1, ...data.monthly.map((m) => m.revenue));
  const maxGross = Math.max(1, ...data.states.map((s) => s.gross));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-forest">Admin Dashboard</h1>
        <div className="flex flex-wrap gap-1.5">
          {([
            ["overview", "Overview"],
            ["users", "Users & Hosts"],
            ["places", "Places"],
            ["bookings", "Bookings & Refunds"],
            ["reviews", "Reviews"],
            ["support", "Support"],
            ["logs", "Audit Logs"],
          ] as const).map(([k, lbl]) => (
            <button key={k} onClick={() => setTab(k)} className={tab === k ? "btn !py-1.5 text-xs" : "btn-ghost !py-1.5 text-xs"}>
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {msg && <p className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{msg}</p>}
      {error && <p className="text-coral-dark">{error}</p>}

      {tab === "overview" && (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[["Total bookings", data.total_bookings], ["Booking value", inr(data.gross_value)], ["Platform revenue", inr(data.revenue)], ["Listings / Users", `${data.total_listings} / ${data.total_users}`]].map(([k, v]) => (
              <div key={String(k)} className="card"><p className="text-xs text-ink/60">{k}</p><p className="text-2xl font-bold">{v}</p></div>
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
              <h2 className="text-lg font-bold">Pending host KYC ({data.pending_kyc.length})</h2>
              {data.pending_kyc.map((u) => (
                <div key={u.id} className="flex items-center justify-between border-t border-sand pt-2 text-sm">
                  <span><b>{u.name}</b> · {u.state}</span>
                  <button className="btn" onClick={() => approve(`/admin/kyc/${u.id}/approve`)}>Approve</button>
                </div>
              ))}
            </section>
            <section className="card space-y-2">
              <h2 className="text-lg font-bold">Pending listings ({data.pending_listings.length})</h2>
              {data.pending_listings.map((l) => (
                <div key={l.id} className="flex items-center justify-between border-t border-sand pt-2 text-sm">
                  <Link to={`/listing/${l.id}`} className="font-bold underline">{l.title}</Link>
                  <button className="btn" onClick={() => approve(`/admin/listings/${l.id}/approve`)}>Approve</button>
                </div>
              ))}
            </section>
          </div>
        </>
      )}

      {tab === "users" && (
        <div className="space-y-6">
          <div className="card space-y-2">
            <h2 className="text-lg font-bold">Host Onboarding Applications ({hosts.length})</h2>
            {hosts.map((hp) => (
              <div key={hp.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-sand pt-2 text-sm">
                <div>
                  <b>{hp.business_name}</b> ({hp.host_type}) · {hp.city}, {hp.state} - {hp.pincode}
                  <span className="badge ml-2 bg-sand">{hp.approval_status}</span>
                </div>
                <div className="flex gap-2">
                  <button className="btn !py-1 text-xs" onClick={() => api(`/admin/hosts/${hp.user_id}/approve`, { method: "POST" }).then(() => setTab("overview"))}>Approve</button>
                  <button className="btn-ghost !py-1 text-xs text-coral-dark" onClick={() => {
                    const reason = prompt("Reason for rejection:") || "Incomplete verification";
                    api(`/admin/hosts/${hp.user_id}/reject`, { method: "POST", body: { reason } }).then(() => setMsg("Host rejected."));
                  }}>Reject</button>
                </div>
              </div>
            ))}
          </div>
          <div className="card overflow-x-auto">
            <h2 className="mb-2 text-lg font-bold">All Users ({users.length})</h2>
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-sand"><th className="p-2">Name</th><th className="p-2">Email</th><th className="p-2">Role</th><th className="p-2">Status</th><th className="p-2">Actions</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-sand/60">
                    <td className="p-2 font-bold">{u.name}</td>
                    <td className="p-2">{u.email || u.phone}</td>
                    <td className="p-2 uppercase">{u.role}</td>
                    <td className="p-2">{u.status || "active"}</td>
                    <td className="p-2 flex gap-2">
                      {u.role !== "admin" && (
                        <>
                          <button className="underline text-forest" onClick={() => {
                            const reason = prompt("Reason:") || "Admin moderation";
                            api(`/admin/users/${u.id}/suspend`, { method: "POST", body: { reason } }).then(() => api<User[]>("/admin/users").then(setUsers));
                          }}>{u.status === "suspended" ? "Activate" : "Suspend"}</button>
                          <button className="underline text-coral-dark" onClick={() => {
                            if (!confirm(`Delete ${u.name}?`)) return;
                            api(`/admin/users/${u.id}`, { method: "DELETE" }).then(() => api<User[]>("/admin/users").then(setUsers));
                          }}>Delete</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "places" && (
        <div className="card space-y-2">
          <h2 className="text-lg font-bold">Tourist &amp; Cultural Places ({places.length})</h2>
          {places.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-sand pt-2 text-sm">
              <div>
                <b>{p.name}</b> ({p.category} · {p.subcategory}) · {p.city}, {p.state}
                <span className="badge ml-2 bg-sand">{p.approval_status}</span>
              </div>
              <div className="flex gap-2">
                {p.approval_status !== "approved" && (
                  <button className="btn !py-1 text-xs" onClick={() => api(`/admin/places/${p.id}/approve`, { method: "POST" }).then(() => api<any[]>("/admin/places").then(setPlaces))}>Approve</button>
                )}
                <button className="btn-ghost !py-1 text-xs text-coral-dark" onClick={() => api(`/admin/places/${p.id}/reject`, { method: "POST", body: { reason: "Rejected by admin" } }).then(() => api<any[]>("/admin/places").then(setPlaces))}>Reject</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "bookings" && (
        <div className="card overflow-x-auto">
          <h2 className="mb-2 text-lg font-bold">Recent Bookings &amp; Refunds</h2>
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b border-sand"><th className="p-2">ID</th><th className="p-2">Dates</th><th className="p-2">Amount</th><th className="p-2">Status</th><th className="p-2">Action</th></tr></thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id} className="border-b border-sand/60">
                  <td className="p-2 font-mono">#{b.id}</td>
                  <td className="p-2">{b.check_in} → {b.check_out}</td>
                  <td className="p-2 font-bold">{inr(b.total_price)}</td>
                  <td className="p-2">{b.status}</td>
                  <td className="p-2">
                    <button className="underline text-coral-dark" onClick={() => {
                      const reason = prompt("Refund reason:") || "Admin refund";
                      api(`/admin/bookings/${b.id}/refund`, { method: "POST", body: { reason } }).then(() => api<any[]>("/admin/bookings").then(setBookings));
                    }}>Mark Refunded</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "reviews" && (
        <div className="card space-y-2">
          <h2 className="text-lg font-bold">Review Moderation ({reviews.length})</h2>
          {reviews.map((r) => (
            <div key={r.id} className="flex items-center justify-between border-t border-sand pt-2 text-sm">
              <div><b>Listing #{r.listing_id}</b> · {"★".repeat(r.rating)} · {r.comment}</div>
              <button className="btn-ghost !py-1 text-xs text-coral-dark" onClick={() => api(`/admin/reviews/${r.id}`, { method: "DELETE" }).then(() => api<any[]>("/admin/reviews").then(setReviews))}>Remove</button>
            </div>
          ))}
        </div>
      )}

      {tab === "support" && (
        <div className="card space-y-3">
          <h2 className="text-lg font-bold">Support Tickets ({tickets.length})</h2>
          {tickets.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-sand pt-2 text-sm">
              <div>
                <b className="font-mono text-xs">{t.ticket_code}</b> · {t.subject} <span className="badge bg-sand">{t.status}</span>
                <p className="text-xs text-ink/70">{t.user_name} ({t.role}): {t.description}</p>
              </div>
              <select
                className="input w-48"
                value={t.status}
                onChange={(e) => {
                  const notes = prompt("Resolution / status notes:") || "";
                  api(`/admin/support/tickets/${t.id}`, { method: "PATCH", body: { status: e.target.value, admin_notes: notes } })
                    .then(() => api<any[]>("/support/tickets").then(setTickets));
                }}
              >
                {["Open", "Under Review", "Awaiting User Response", "Resolved", "Closed", "Reopened"].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}

      {tab === "logs" && (
        <div className="card space-y-2 text-xs">
          <h2 className="text-lg font-bold">Admin Audit Logs</h2>
          {logs.map((l) => (
            <div key={l.id} className="border-t border-sand pt-2">
              <b>{l.admin_name || `Admin #${l.admin_id}`}</b> · <span className="font-mono">{l.action}</span> on {l.target_type} #{l.target_id}
              {l.reason && ` — ${l.reason}`} · <span className="text-ink/50">{l.created_at.slice(0, 19)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
