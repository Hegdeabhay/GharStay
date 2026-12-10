import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ListingCard from "../components/ListingCard";
import MapView from "../components/MapView";
import { api, inr, label } from "../lib/api";
import { useApp } from "../lib/app";
import { Key, useI18n } from "../lib/i18n";
import type { Listing } from "../lib/types";

export const AMENITIES = ["WiFi", "Hot Water", "Parking", "Home Food", "Kitchen", "Power Backup", "AC", "Bonfire", "Garden", "TV"];
export const TYPES = ["homestay", "farmstay", "villa", "cottage", "treehouse", "houseboat"];
export const CATEGORIES = ["hills", "beach", "temple", "desert", "backwaters", "snow", "village", "tea_garden"];
const FOODS: [string, Key][] = [["veg", "veg"], ["non-veg", "nonVeg"], ["jain", "jain"]];

export default function Search() {
  const { t } = useI18n();
  const { config } = useApp();
  const [params, setParams] = useSearchParams();
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const [mapView, setMapView] = useState(false);
  const [min, setMin] = useState(500);
  const [max, setMax] = useState(10000);

  useEffect(() => {
    setMin(Number(params.get("min_price") ?? 500));
    setMax(Number(params.get("max_price") ?? 10000));
    let stale = false;
    (async () => {
      setNote("");
      try {
        let rows = await api<Listing[]>(`/listings?${params}`);
        const q = params.get("q");
        // Nothing matched by name: geocode the place and search around it with PostGIS.
        if (!rows.length && q && q.length > 1) {
          const places = await api<{ lat: number; lng: number }[]>(`/geocode?q=${encodeURIComponent(q)}`).catch(() => []);
          if (places.length) {
            const near = new URLSearchParams(params);
            near.delete("q");
            near.set("lat", String(places[0].lat));
            near.set("lng", String(places[0].lng));
            rows = await api<Listing[]>(`/listings?${near}`);
            if (rows.length && !stale) setNote(`Showing stays within 100 km of “${q}”`);
          }
        }
        if (!stale) setListings(rows);
      } catch (e) {
        if (!stale) { setListings([]); setNote((e as Error).message); }
      }
    })();
    return () => { stale = true; };
  }, [params]);

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    if (key === "state") { next.delete("region"); next.delete("q"); next.delete("city"); }
    setParams(next, { replace: true });
  };
  const amenities = params.get("amenities")?.split(",").filter(Boolean) ?? [];
  const select = (key: string, title: string, options: string[], all: string) => (
    <label className="block text-xs font-bold">{title}
      <select aria-label={title} className="input mt-1 font-normal" value={params.get(key) ?? ""} onChange={(e) => set(key, e.target.value)}>
        <option value="">{all}</option>
        {options.map((o) => <option key={o} value={o}>{key === "state" ? o : label(o)}</option>)}
      </select>
    </label>
  );
  const slider = (key: "min_price" | "max_price", value: number, setter: (n: number) => void) => {
    const commit = () => {
      const edge = key === "min_price" ? 500 : 10000;
      set(key, value === edge ? "" : String(value));
    };
    return <input type="range" min={500} max={10000} step={100} value={value} aria-label={key === "min_price" ? "Minimum price" : "Maximum price"}
      className="w-full accent-coral" onChange={(e) => setter(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} />;
  };

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-4">
      <div className="mb-3 flex gap-2 lg:hidden">
        <button className="btn-ghost" onClick={() => setOpen(!open)}>{t("filters")}</button>
        <button className="btn-ghost" onClick={() => setMapView(!mapView)}>{mapView ? t("list") : t("map")}</button>
      </div>
      <div className="grid gap-5 lg:grid-cols-[230px_1fr_1fr]">
        <aside className={`${open ? "block" : "hidden"} card h-fit space-y-4 lg:block`}>
          <div className="flex justify-between">
            <h2 className="font-bold text-forest">{t("filters")}</h2>
            <button className="text-xs text-coral-dark underline" onClick={() => setParams({})}>{t("clear")}</button>
          </div>
          {select("state", t("state"), config?.states ?? [], t("allStates"))}
          <label className="block text-xs font-bold">District
            <input className="input mt-1 font-normal" placeholder="Any district" value={params.get("district") ?? ""} onChange={(e) => set("district", e.target.value)} />
          </label>
          <label className="block text-xs font-bold">Pincode
            <input className="input mt-1 font-normal" inputMode="numeric" maxLength={6} placeholder="6-digit pincode" value={params.get("pincode") ?? ""} onChange={(e) => set("pincode", e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs font-bold">Rooms
              <input className="input mt-1 font-normal" type="number" min={1} max={20} value={params.get("rooms") ?? ""} onChange={(e) => set("rooms", e.target.value)} />
            </label>
            <label className="block text-xs font-bold">Min Rating
              <select className="input mt-1 font-normal" value={params.get("min_rating") ?? ""} onChange={(e) => set("min_rating", e.target.value)}>
                <option value="">Any</option>
                <option value="4">4★ &amp; above</option>
                <option value="4.5">4.5★ &amp; above</option>
              </select>
            </label>
          </div>
          {select("place_category", "Nearby Attractions", ["Cultural", "Tourist"], "All places")}
          <div>
            <p className="text-xs font-bold">{t("price")}</p>
            <p className="text-sm">{inr(min)} – {inr(max)}{max === 10000 ? "+" : ""}</p>
            {slider("min_price", min, setMin)}
            {slider("max_price", max, setMax)}
          </div>
          <fieldset>
            <legend className="text-xs font-bold">{t("food")}</legend>
            <div className="mt-1 flex flex-wrap gap-1">
              {FOODS.map(([value, key]) => (
                <button key={value} onClick={() => set("food", params.get("food") === value ? "" : value)} aria-pressed={params.get("food") === value}
                  className={`rounded-full border px-3 py-1 text-xs ${params.get("food") === value ? "border-forest bg-forest text-white" : "border-forest/30"}`}>{t(key)}</button>
              ))}
            </div>
          </fieldset>
          {select("property_type", t("propertyType"), TYPES, "All")}
          {select("category", t("category"), CATEGORIES, "All")}
          <fieldset>
            <legend className="mb-1 text-xs font-bold">{t("amenities")}</legend>
            {AMENITIES.map((a) => (
              <label key={a} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="accent-coral" checked={amenities.includes(a)}
                  onChange={() => set("amenities", (amenities.includes(a) ? amenities.filter((x) => x !== a) : [...amenities, a]).join(","))} />{a}
              </label>
            ))}
          </fieldset>
        </aside>

        <section className={mapView ? "hidden lg:block" : ""}>
          <p className="mb-3 text-sm font-semibold" aria-live="polite">{listings ? `${listings.length} stays` : "Loading…"}</p>
          {note && <p className="mb-3 text-sm text-forest">{note}</p>}
          {listings && !listings.length && <p className="card">{t("noResults")}</p>}
          <div className="grid gap-5 sm:grid-cols-2">{listings?.map((l) => <ListingCard key={l.id} listing={l} />)}</div>
        </section>

        <section className={`${mapView ? "" : "hidden"} lg:block`}>
          <div className="lg:sticky lg:top-20">
            {/* remounts on view change so Leaflet measures a visible container */}
            <MapView key={String(mapView)} listings={listings ?? []} className="h-[65vh]" />
            <p className="mt-2 text-xs text-ink/60">{t("approx")}</p>
          </div>
        </section>
      </div>
    </div>
  );
}
