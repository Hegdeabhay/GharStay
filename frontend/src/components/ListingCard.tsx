import { Link } from "react-router-dom";
import { inr } from "../lib/api";
import { useApp } from "../lib/app";
import { Key, useI18n } from "../lib/i18n";
import type { Listing } from "../lib/types";
import Img from "./Img";

const FOOD: Record<string, [Key, string]> = {
  veg: ["veg", "bg-green-100 text-green-800"],
  jain: ["jain", "bg-amber-100 text-amber-900"],
  "non-veg": ["nonVeg", "bg-red-100 text-red-800"],
  both: ["bothFood", "bg-sand text-ink"],
};

export function FoodBadge({ food }: { food: string }) {
  const { t } = useI18n();
  const [key, cls] = FOOD[food] ?? FOOD.both;
  return <span className={`badge ${cls}`}>{t(key)}</span>;
}

export default function ListingCard({ listing: l }: { listing: Listing }) {
  const { t } = useI18n();
  const { saved, toggleSaved } = useApp();
  return (
    <article className="group relative">
      <Link to={`/listing/${l.id}`} className="block">
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-sand">
          <Img src={l.images[0]} alt={l.title} className="h-full w-full object-cover transition group-hover:scale-105" />
          {l.host.aadhaar_verified && <span className="badge absolute bottom-2 left-2 bg-white text-forest">✓ {t("verified")}</span>}
        </div>
        <div className="mt-2 flex justify-between gap-2">
          <h3 className="truncate font-bold">{l.title}</h3>
          <span className="shrink-0 text-sm">★ {l.total_reviews ? l.rating.toFixed(1) : "New"}</span>
        </div>
        <p className="truncate text-sm text-ink/60">{l.city}, {l.state}</p>
        <div className="mt-1 flex items-center justify-between">
          <p className="text-sm"><b className="text-base">{inr(l.price_per_night)}</b> / {t("perNight")}</p>
          <FoodBadge food={l.food_type} />
        </div>
      </Link>
      <button onClick={() => toggleSaved(l.id)} aria-label="Save to wishlist" aria-pressed={saved.has(l.id)}
        className="absolute top-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-lg text-coral-dark">
        {saved.has(l.id) ? "♥" : "♡"}
      </button>
    </article>
  );
}
