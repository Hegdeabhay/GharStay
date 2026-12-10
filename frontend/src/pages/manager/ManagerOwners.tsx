import { useEffect, useState } from "react";
import ManagerNav from "../../components/ManagerNav";
import { api, inr } from "../../lib/api";

interface OwnerRow {
  listing_id: number;
  owner_id: number;
  owner_name: string;
  property: string;
  city: string;
  this_month_earning: number;
  commission_pct: number;
  commission: number;
  owner_payout: number;
  payout_status: string;
}

export default function ManagerOwners() {
  const [owners, setOwners] = useState<OwnerRow[]>([]);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ owners: OwnerRow[] }>("/manager/owners")
      .then((res) => setOwners(res.owners))
      .catch((e) => setError(e.message));
  }, []);

  const sendPayout = async (listingId: number) => {
    setError("");
    setMsg("");
    try {
      const res = await api<{ message: string }>(`/manager/owners/${listingId}/payout`, { method: "POST" });
      setMsg(res.message);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <ManagerNav title="Owner Reports & Payouts">
      {error && <p role="alert" className="mb-3 text-sm text-coral-dark">{error}</p>}
      {msg && <p className="mb-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">{msg}</p>}

      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-sand text-xs text-ink/60">
              <th className="p-3">Owner Name</th>
              <th className="p-3">Property</th>
              <th className="p-3">This Month Earning</th>
              <th className="p-3">Your Commission (20%)</th>
              <th className="p-3">Owner Net Payout</th>
              <th className="p-3">Payout Status</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {owners.map((o) => (
              <tr key={o.listing_id} className="border-b border-sand/60">
                <td className="p-3 font-semibold">{o.owner_name}</td>
                <td className="p-3">
                  {o.property}
                  <span className="block text-xs text-ink/60">{o.city}</span>
                </td>
                <td className="p-3 font-bold">{inr(o.this_month_earning)}</td>
                <td className="p-3 font-semibold text-forest">{inr(o.commission)}</td>
                <td className="p-3 font-bold">{inr(o.owner_payout)}</td>
                <td className="p-3">
                  <span className={`badge ${o.payout_status === "Paid" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>
                    {o.payout_status}
                  </span>
                </td>
                <td className="p-3">
                  <button className="btn-ghost !py-1 text-xs" onClick={() => sendPayout(o.listing_id)}>
                    Send Payout Email
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ManagerNav>
  );
}
