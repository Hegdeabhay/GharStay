import { FormEvent, useEffect, useState } from "react";
import ManagerNav from "../../components/ManagerNav";
import { api, inr } from "../../lib/api";

interface PricingRow {
  id: number;
  title: string;
  city: string;
  state: string;
  base_price: number;
  suggested_price: number;
  occupancy_7d: number;
  competitor_avg_price: number;
  rule_applied: string;
}

export default function ManagerPricing() {
  const [rows, setRows] = useState<PricingRow[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [bulkPrice, setBulkPrice] = useState("5000");
  const [reason, setReason] = useState("Diwali Week");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const res = await api<{ listings: PricingRow[] }>("/manager/pricing");
      setRows(res.listings);
      setSelected(res.listings.map((r) => r.id));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggle = (id: number) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const applyBulk = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected.length) return setError("Select at least one property");
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const res = await api<{ updated: number; price: number }>("/manager/bulk-price-update", {
        body: { listing_ids: selected, price: Number(bulkPrice), reason },
      });
      setMsg(`Updated ${res.updated} properties to ${inr(res.price)}/night (${reason}).`);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const applySuggested = async (row: PricingRow) => {
    setBusy(true);
    try {
      await api("/manager/bulk-price-update", {
        body: { listing_ids: [row.id], price: row.suggested_price, reason: row.rule_applied },
      });
      setMsg(`Applied suggested price ${inr(row.suggested_price)} to ${row.title}.`);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ManagerNav title="PriceOptimizer & Bulk Pricing">
      {error && <p role="alert" className="mb-3 text-sm text-coral-dark">{error}</p>}
      {msg && <p className="mb-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">{msg}</p>}

      <form onSubmit={applyBulk} className="card mb-5 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-bold">Bulk Price (₹/night)</label>
          <input
            className="input mt-1 w-36"
            type="number"
            min={500}
            max={100000}
            value={bulkPrice}
            onChange={(e) => setBulkPrice(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="block text-xs font-bold">Season / Event</label>
          <input
            className="input mt-1 w-48"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Diwali Week"
          />
        </div>
        <button className="btn" disabled={busy}>
          Update {selected.length} Selected Properties in One Click
        </button>
      </form>

      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-sand text-xs text-ink/60">
              <th className="p-2">
                <input
                  type="checkbox"
                  checked={rows.length > 0 && selected.length === rows.length}
                  onChange={(e) => setSelected(e.target.checked ? rows.map((r) => r.id) : [])}
                />
              </th>
              <th className="p-2">Property</th>
              <th className="p-2">Base Price</th>
              <th className="p-2">Suggested Price</th>
              <th className="p-2">7d Occupancy</th>
              <th className="p-2">City Competitor Avg</th>
              <th className="p-2">Rule Engine</th>
              <th className="p-2">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-sand/60">
                <td className="p-2">
                  <input type="checkbox" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} />
                </td>
                <td className="p-2 font-semibold">
                  {r.title}
                  <span className="block text-xs font-normal text-ink/60">{r.city}, {r.state}</span>
                </td>
                <td className="p-2 font-bold">{inr(r.base_price)}</td>
                <td className="p-2 font-bold text-forest">{inr(r.suggested_price)}</td>
                <td className="p-2">{r.occupancy_7d}%</td>
                <td className="p-2">{inr(r.competitor_avg_price)}</td>
                <td className="p-2 text-xs text-ink/75">{r.rule_applied}</td>
                <td className="p-2">
                  {r.suggested_price !== r.base_price && (
                    <button className="btn-ghost !py-1 text-xs" disabled={busy} onClick={() => applySuggested(r)}>
                      Apply {inr(r.suggested_price)}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ManagerNav>
  );
}
