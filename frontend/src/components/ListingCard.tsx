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
  const { saved, toggleSaved } = useApp();
  const isSaved = saved.has(l.id);
  const isFav = l.rating >= 4.5 || l.total_reviews > 0;

  return (
    <article className="group relative">
      <Link to={`/listing/${l.id}`} className="block">
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-sand">
          <Img src={l.images[0]} alt={l.title} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
          {isFav && (
            <span className="absolute left-2.5 top-2.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-ink shadow-sm">
              Guest favourite
            </span>
          )}
        </div>
        <div className="mt-2.5 space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate font-sans text-sm font-bold text-ink">{l.title}</h3>
            <span className="shrink-0 text-xs font-semibold">
              ★ {l.total_reviews ? l.rating.toFixed(2) : "New"}
            </span>
          </div>
          <p className="truncate text-xs text-ink/60">{l.city}, {l.state}</p>
          <p className="pt-0.5 text-xs text-ink/80">
            <b className="text-sm text-ink">{inr(l.price_per_night)}</b> for 1 night
          </p>
        </div>
      </Link>
      <button
        type="button"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleSaved(l.id); }}
        aria-label={isSaved ? "Remove from wishlist" : "Save to wishlist"}
        aria-pressed={isSaved}
        className="absolute right-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full transition hover:scale-110"
      >
        <svg viewBox="0 0 32 32" className="h-6 w-6 drop-shadow" aria-hidden="true">
          <path
            d="M16 28c7-4.73 14-10 14-17a6.98 6.98 0 0 0-7-7c-1.8 0-3.58.68-4.95 2.05L16 8.1l-2.05-2.05a6.98 6.98 0 0 0-9.9 0A6.98 6.98 0 0 0 2 11c0 7 7 12.27 14 17z"
            fill={isSaved ? "#ff385c" : "rgba(0,0,0,0.45)"}
            stroke="#ffffff"
            strokeWidth="2.2"
          />
        </svg>
      </button>
    </article>
  );
}
