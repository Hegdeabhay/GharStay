import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import ListingCard from "../components/ListingCard";
import { api } from "../lib/api";
import type { Listing } from "../lib/types";

interface DirectSite {
  slug: string;
  brand_name: string;
  zero_commission: boolean;
  listings: Listing[];
}

export default function DirectWebsite() {
  const { slug } = useParams();
  const [data, setData] = useState<DirectSite | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<DirectSite>(`/direct/${slug}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [slug]);

  if (error) return <p className="p-16 text-center text-coral-dark">{error}</p>;
  if (!data) return <p className="p-16 text-center">Loading direct booking website…</p>;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-8 rounded-3xl bg-forest p-6 text-cream">
        <span className="badge bg-coral-dark text-white">Direct Booking · 0% Commission</span>
        <h1 className="mt-2 text-3xl font-bold">{data.brand_name}</h1>
        <p className="mt-1 text-sm text-cream/80">manager.gharstay.in/{data.slug}</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {data.listings.map((l) => (
          <ListingCard key={l.id} listing={l} />
        ))}
      </div>
    </div>
  );
}
