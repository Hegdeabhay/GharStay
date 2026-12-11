import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ListingCard from "../components/ListingCard";
import MapView from "../components/MapView";
import SearchBar from "../components/SearchBar";
import { api } from "../lib/api";
import { useI18n } from "../lib/i18n";
import type { Listing } from "../lib/types";

const STATES: [string, string, string][] = [
  ["Karnataka", "☕", "state=Karnataka"], ["Rajasthan", "🏰", "state=Rajasthan"], ["Kerala", "🌴", "state=Kerala"],
  ["Himachal", "🏔️", "state=Himachal+Pradesh"], ["Goa", "🏖️", "state=Goa"], ["Uttarakhand", "🕉️", "state=Uttarakhand"],
  ["Tamil Nadu", "🛕", "state=Tamil+Nadu"], ["West Bengal", "🐅", "state=West+Bengal"], ["Kashmir", "❄️", "state=Jammu+and+Kashmir"],
  ["Northeast", "🌄", "region=northeast"],
];
const CHIPS: [string, string, string][] = [
  ["Hills", "⛰️", "category=hills"], ["Beach", "🏝️", "category=beach"], ["Temple Town", "🛕", "category=temple"],
  ["Desert", "🐪", "category=desert"], ["Backwaters", "🛶", "category=backwaters"], ["Snow", "❄️", "category=snow"],
  ["Tea Garden", "🍃", "category=tea_garden"], ["Village", "🛖", "category=village"], ["Houseboat", "🚤", "property_type=houseboat"],
  ["Treehouse", "🌳", "property_type=treehouse"],
];
const TRENDING = [["Manali", "Manali"], ["Jaipur", "Jaipur"], ["Alleppey", "Alappuzha"], ["Rishikesh", "Rishikesh"], ["Coorg", "Madikeri"], ["Darjeeling", "Darjeeling"]];

export default function Home() {
  const { t } = useI18n();
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<"list" | "map">("list");

  useEffect(() => { api<Listing[]>("/listings").then(setListings).catch((e) => setError(e.message)); }, []);

  return (
    <>
      <section
        className="relative flex min-h-[440px] items-center justify-center overflow-hidden bg-cover bg-center px-4 py-14 text-center text-cream md:min-h-[520px] md:py-24"
        style={{ backgroundImage: "url('/hero-bg.jpg')" }}
      >
        <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/35 to-black/65" aria-hidden="true" />
        <div className="relative z-10 w-full max-w-5xl">
          <span className="badge bg-coral-dark text-white shadow-md">🇮🇳 {t("madeFor")}</span>
          <h1 className="mt-4 text-4xl font-bold drop-shadow-lg md:text-6xl">{t("heroTitle")}</h1>
          <p className="mt-3 mb-8 text-lg text-white/90 drop-shadow md:text-xl">{t("heroSub")}</p>
          <div className="mx-auto max-w-5xl text-left"><SearchBar /></div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-10 px-4 pt-8">
        <div className="flex gap-2 overflow-x-auto pb-2">
          {CHIPS.map(([name, icon, query]) => (
            <Link key={name} to={`/search?${query}`} className="btn-ghost shrink-0 gap-2"><span aria-hidden>{icon}</span>{name}</Link>
          ))}
        </div>

        {listings && listings.length > 0 && (
          <section>
            <div className="mb-4 flex items-center justify-between">
              <Link to="/search" className="group flex items-center gap-2 text-2xl font-bold text-forest">
                <span>Guest favourites across India</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sand text-sm transition group-hover:translate-x-0.5">→</span>
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {listings.slice(0, 5).map((l) => (
                <ListingCard key={`fav-${l.id}`} listing={l} />
              ))}
            </div>
          </section>
        )}

        <section>
          <h2 className="mb-4 text-2xl font-bold text-forest">{t("byState")}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {STATES.map(([name, icon, query]) => (
              <Link key={name} to={`/search?${query}`} className="card text-center transition hover:-translate-y-1 hover:border-coral">
                <div className="text-3xl" aria-hidden>{icon}</div><div className="mt-1 font-semibold">{name}</div>
              </Link>
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-2xl font-bold text-forest">{t("trending")}</h2>
          <div className="flex flex-wrap gap-2">
            {TRENDING.map(([name, city], i) => (
              <Link key={name} to={`/search?city=${city}`} className="rounded-full bg-sand px-4 py-2 text-sm font-semibold hover:bg-coral-dark hover:text-white">#{i + 1} {name}</Link>
            ))}
          </div>
        </section>

        <section>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-2xl font-bold text-forest">{t("allStays")}</h2>
            <div className="flex shrink-0 rounded-full border border-forest/30 bg-white p-1 text-sm font-semibold">
              {(["list", "map"] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`rounded-full px-4 py-1 ${view === v ? "bg-forest text-white" : ""}`}>{t(v)}</button>
              ))}
            </div>
          </div>
          {error && <p role="alert" className="text-coral-dark">{error}</p>}
          {!listings && !error && <p>Loading…</p>}
          {listings && (view === "map"
            ? <><MapView listings={listings} className="h-[70vh]" /><p className="mt-2 text-xs text-ink/60">{t("approx")}</p></>
            : <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{listings.map((l) => <ListingCard key={l.id} listing={l} />)}</div>)}
        </section>
      </div>
    </>
  );
}
