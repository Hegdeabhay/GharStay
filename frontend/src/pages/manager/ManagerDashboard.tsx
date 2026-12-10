import { useEffect, useState } from "react";
import ManagerNav from "../../components/ManagerNav";
import { addDays, api, inr, isoDay } from "../../lib/api";
import type { Listing } from "../../lib/types";

interface Stats {
  total_properties: number;
  occupancy_pct: number;
  month_revenue: number;
  pending_cleanings: number;
  pending_messages: number;
  subscription: { plan: string; price: number; listings_limit: number };
  properties: Listing[];
}

interface CalData {
  start: string;
  end: string;
  properties: { id: number; title: string; city: string; state: string; price_per_night: number }[];
  events: { booking_id: number; listing_id: number; guest_name: string; check_in: string; check_out: string; status: string }[];
  blocked: { listing_id: number; day: string }[];
}

export default function ManagerDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [cal, setCal] = useState<CalData | null>(null);
  const [startDay, setStartDay] = useState(isoDay(0));
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async (s = startDay) => {
    try {
      const end = addDays(s, 13);
      const [st, cl] = await Promise.all([
        api<Stats>("/manager/stats"),
        api<CalData>(`/manager/calendar?start=${s}&end=${end}`),
      ]);
      setStats(st);
      setCal(cl);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    load(startDay);
  }, [startDay]);

  const days = Array.from({ length: 14 }, (_, i) => addDays(startDay, i));

  const toggleDateAll = async (day: string, currentlyAllBlocked: boolean) => {
    setBusy(true);
    setMsg("");
    try {
      const res = await api<{ updated_properties: number; blocked: boolean }>("/manager/calendar/bulk-block", {
        method: "PUT",
        body: { day, blocked: !currentlyAllBlocked },
      });
      setMsg(`${!currentlyAllBlocked ? "Blocked" : "Unblocked"} ${day} across ${res.updated_properties} properties.`);
      await load(startDay);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const upgradePlan = async (plan: "free" | "pro" | "enterprise") => {
    setBusy(true);
    setError("");
    try {
      const res = await api<{ plan: string; price: number; listings_limit: number }>("/manager/subscription", {
        body: { plan },
      });
      setMsg(`Plan updated to ${res.plan.toUpperCase()} (up to ${res.listings_limit} listings).`);
      await load(startDay);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cellState = (listingId: number, day: string) => {
    if (!cal) return null;
    if (cal.blocked.some((b) => b.listing_id === listingId && b.day === day)) return { kind: "blocked", label: "Blocked" };
    const ev = cal.events.find((e) => e.listing_id === listingId && day >= e.check_in && day < e.check_out);
    if (ev) return { kind: ev.status === "pending" ? "pending" : "confirmed", label: ev.guest_name };
    return null;
  };

  return (
    <ManagerNav title="Property Manager Dashboard">
      {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-coral-dark">{error}</p>}
      {msg && <p className="mb-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">{msg}</p>}

      {stats && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            ["Total Properties", `${stats.total_properties} / ${stats.subscription.listings_limit}`],
            ["Occupancy (30d)", `${stats.occupancy_pct}%`],
            ["This Month Revenue", inr(stats.month_revenue)],
            ["Pending Cleanings", stats.pending_cleanings],
            ["Pending Messages", stats.pending_messages],
          ].map(([k, v]) => (
            <div key={String(k)} className="card">
              <p className="text-xs text-ink/60">{k}</p>
              <p className="mt-1 text-2xl font-bold text-forest">{v}</p>
            </div>
          ))}
        </div>
      )}

      <section className="card mb-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-forest">Multi-Calendar View</h2>
            <p className="text-xs text-ink/65">
              Click any date column header to Block / Unblock that date for all properties at once.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="badge bg-green-100 text-green-800">Green = Confirmed</span>
            <span className="badge bg-amber-100 text-amber-800">Yellow = Pending</span>
            <span className="badge bg-red-100 text-red-800">Red = Blocked</span>
            <button className="btn-ghost !py-1.5" onClick={() => setStartDay(addDays(startDay, -7))}>← Prev</button>
            <button className="btn-ghost !py-1.5" onClick={() => setStartDay(addDays(startDay, 7))}>Next →</button>
          </div>
        </div>

        {cal && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-sand bg-cream">
                  <th className="sticky left-0 z-10 min-w-[180px] bg-cream p-2 text-left font-bold">Property</th>
                  {days.map((d) => {
                    const allBlocked =
                      cal.properties.length > 0 &&
                      cal.properties.every((p) => cal.blocked.some((b) => b.listing_id === p.id && b.day === d));
                    return (
                      <th key={d} className="min-w-[72px] p-1 text-center">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => toggleDateAll(d, allBlocked)}
                          title="Click to block/unblock all properties on this date"
                          className={`w-full rounded-lg px-1 py-1 font-semibold transition ${
                            allBlocked ? "bg-red-100 text-red-800" : "hover:bg-sand"
                          }`}
                        >
                          {d.slice(5)}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {cal.properties.map((p) => (
                  <tr key={p.id} className="border-b border-sand/60">
                    <td className="sticky left-0 z-10 bg-white p-2 font-semibold">
                      {p.title}
                      <span className="block text-[10px] font-normal text-ink/60">{p.city} · {inr(p.price_per_night)}</span>
                    </td>
                    {days.map((d) => {
                      const st = cellState(p.id, d);
                      const cls =
                        st?.kind === "confirmed"
                          ? "bg-green-200 text-green-900"
                          : st?.kind === "pending"
                          ? "bg-amber-200 text-amber-900"
                          : st?.kind === "blocked"
                          ? "bg-red-200 text-red-900"
                          : "bg-cream/40 text-ink/30";
                      return (
                        <td key={d} className="p-0.5 text-center">
                          <div className={`truncate rounded px-1 py-1.5 text-[10px] font-medium ${cls}`} title={st?.label || "Available"}>
                            {st ? st.label.split(" ")[0] : "—"}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-forest">Manager Plan & Billing</h2>
            <p className="text-xs text-ink/65">Current Plan: <b className="uppercase">{stats?.subscription.plan || "free"}</b></p>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { id: "free" as const, name: "Free", price: "₹0/month", desc: "1–3 listings" },
            { id: "pro" as const, name: "Pro", price: "₹999/month", desc: "Up to 50 listings" },
            { id: "enterprise" as const, name: "Enterprise", price: "₹4,999/month", desc: "Up to 500 listings" },
          ].map((p) => {
            const active = stats?.subscription.plan === p.id;
            return (
              <div key={p.id} className={`rounded-2xl border p-4 ${active ? "border-forest bg-cream" : "border-sand"}`}>
                <p className="font-bold text-forest">{p.name}</p>
                <p className="text-xl font-bold">{p.price}</p>
                <p className="mb-3 text-xs text-ink/70">{p.desc}</p>
                <button
                  className={active ? "btn-ghost w-full" : "btn w-full"}
                  disabled={busy || active}
                  onClick={() => upgradePlan(p.id)}
                >
                  {active ? "Current Plan" : p.id === "free" ? "Select Free" : `Pay ${p.price} (Demo)`}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </ManagerNav>
  );
}
