import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import Img from "../components/Img";
import { FoodBadge } from "../components/ListingCard";
import MapView from "../components/MapView";
import { addDays, api, inr, isoDay, label } from "../lib/api";
import { useApp } from "../lib/app";
import { useI18n } from "../lib/i18n";
import type { ListingDetail as Detail } from "../lib/types";

const ICONS: Record<string, string> = { WiFi: "📶", "Hot Water": "🚿", Parking: "🅿️", "Home Food": "🍛", Kitchen: "🍳", "Power Backup": "🔋", AC: "❄️", Bonfire: "🔥", Garden: "🌿", TV: "📺" };
const RULES: [string, string][] = [["bachelors_allowed", "Bachelors allowed?"], ["smoking_allowed", "Smoking allowed?"], ["pets_allowed", "Pets allowed?"]];

export const nightsBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export const guestFee = (subtotal: number) => Math.floor((subtotal * 5 + 50) / 100);

export default function ListingDetail() {
  const { id } = useParams();
  const { t } = useI18n();
  const { user, openLogin, saved, toggleSaved } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [listing, setListing] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [checkIn, setCheckIn] = useState(params.get("check_in") ?? "");
  const [checkOut, setCheckOut] = useState(params.get("check_out") ?? "");
  const [guests, setGuests] = useState(1);
  const [photo, setPhoto] = useState<string | null>(null);
  const [verifyPopup, setVerifyPopup] = useState(false);
  const [placeFilter, setPlaceFilter] = useState<"All" | "Cultural" | "Tourist">("All");
  const [selectedRoomId, setSelectedRoomId] = useState<number>(0);
  const [roomsCount, setRoomsCount] = useState(1);

  useEffect(() => {
    setListing(null); setError("");
    api<Detail>(`/listings/${id}`).then((d) => {
      setListing(d);
      if (d.room_types?.length) setSelectedRoomId(d.room_types[0].id);
    }).catch((e) => setError(e.message));
    if (user) api(`/guest/recently-viewed/${id}`, { method: "POST" }).catch(() => {});
  }, [id, user?.id]);

  if (error) return <p className="p-16 text-center">{error}</p>;
  if (!listing) return <p className="p-16 text-center">Loading…</p>;

  const nights = checkIn && checkOut ? nightsBetween(checkIn, checkOut) : 0;
  const clash = nights > 0 && listing.unavailable.some((d) => d >= checkIn && d < checkOut);
  const problem = nights < 0 || (checkOut && nights === 0) ? "Check-out must be after check-in"
    : nights > 30 ? "Maximum stay is 30 nights" : clash ? "Some of these dates are already taken"
    : user?.id === listing.host_id ? "This is your own listing" : "";
  const activeRoom = listing.room_types?.find((r) => r.id === selectedRoomId) || listing.room_types?.[0];
  const nightPrice = activeRoom ? activeRoom.price_per_night : listing.price_per_night;
  const subtotal = Math.max(nights, 0) * nightPrice * roomsCount;

  const book = () => {
    if (!user) return openLogin();
    if (!user.email_verified) return setVerifyPopup(true);
    navigate(`/checkout?listing=${listing.id}&check_in=${checkIn}&check_out=${checkOut}&guests=${guests}&rooms=${roomsCount}${activeRoom ? `&room_type=${activeRoom.id}` : ""}`);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="flex items-start justify-between gap-3">
        <h1 className="text-3xl font-bold text-forest">{listing.title}</h1>
        <button className="btn-ghost shrink-0" onClick={() => toggleSaved(listing.id)}>{saved.has(listing.id) ? "♥ Saved" : "♡ Save"}</button>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
        <b>★ {listing.total_reviews ? listing.rating.toFixed(1) : "New"}</b>
        <span>({listing.total_reviews} {t("reviews")})</span>·<span>{listing.city}, {listing.state}</span>
        <FoodBadge food={listing.food_type} />
      </p>

      <div className="mt-4 grid h-72 grid-cols-4 grid-rows-2 gap-2 overflow-hidden rounded-3xl md:h-[26rem]">
        {Array.from({ length: 5 }, (_, i) => listing.images[i]).map((src, i) => (
          <button key={i} onClick={() => src && setPhoto(src)} className={i === 0 ? "col-span-4 row-span-2 min-h-0 md:col-span-2" : "hidden min-h-0 md:block"}>
            <Img src={src} alt={`${listing.title} photo ${i + 1}`} className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
      <div className="mt-2 flex gap-2 overflow-x-auto md:hidden">
        {listing.images.slice(1).map((src, i) => (
          <button key={i} className="shrink-0" onClick={() => setPhoto(src)}><Img src={src} alt="" className="h-20 w-28 rounded-xl object-cover" /></button>
        ))}
      </div>
      {photo && (
        <button className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/85 p-4" onClick={() => setPhoto(null)} aria-label="Close photo">
          <Img src={photo} alt={listing.title} className="max-h-full max-w-full rounded-xl" />
        </button>
      )}

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-8">
          <div className="flex items-center gap-3 border-b border-sand pb-5">
            {listing.host.avatar_url ? <Img src={listing.host.avatar_url} alt="" className="h-14 w-14 rounded-full object-cover" />
              : <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-forest text-xl font-bold text-cream">{listing.host.name[0]}</div>}
            <div>
              <p className="font-bold">Hosted by {listing.host.name}</p>
              {listing.host.aadhaar_verified && <span className="badge bg-green-100 text-green-800">✓ {t("aadhaar")}</span>}
              <p className="text-sm text-ink/60">Speaks {listing.languages.join(", ")}</p>
            </div>
          </div>
          <div>
            <p className="font-semibold">{label(listing.property_type)} · {listing.max_guests} {t("guests")} · {listing.bedrooms} bedrooms · {listing.beds} beds · {listing.bathrooms} bathrooms</p>
            <p className="mt-1 text-xs text-ink/70">
              Check-in: <b>{listing.check_in_time || "12:00"}</b> · Check-out: <b>{listing.check_out_time || "11:00"}</b> · Cancellation: <b className="capitalize">{listing.cancellation_policy || "flexible"}</b>
            </p>
            <p className="mt-2 leading-relaxed">{listing.description}</p>
          </div>
          {listing.room_types && listing.room_types.length > 0 && (
            <section>
              <h2 className="mb-3 text-xl font-bold">Room Categories</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {listing.room_types.map((rt) => (
                  <button
                    key={rt.id}
                    type="button"
                    onClick={() => setSelectedRoomId(rt.id)}
                    className={`card text-left transition ${selectedRoomId === rt.id ? "border-forest bg-cream" : "hover:border-forest/40"}`}
                  >
                    <div className="flex items-center justify-between">
                      <b className="text-forest">{rt.name}</b>
                      <b>{inr(rt.price_per_night)} / night</b>
                    </div>
                    <p className="mt-1 text-xs text-ink/70">{rt.total_inventory} rooms · Max {rt.max_guests} guests · {rt.bed_type} · {rt.room_size}</p>
                  </button>
                ))}
              </div>
            </section>
          )}
          <section>
            <h2 className="mb-3 text-xl font-bold">{t("amenities")}</h2>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {listing.amenities.map((a) => <li key={a} className="card flex items-center gap-2 !p-3 text-sm"><span aria-hidden>{ICONS[a] ?? "✨"}</span>{a}</li>)}
            </ul>
          </section>
          <section>
            <h2 className="mb-3 text-xl font-bold">{t("rules")}</h2>
            <ul className="space-y-1 text-sm">
              {RULES.map(([key, text]) => <li key={key}>{text} <b>{listing.rules[key] ? "Yes ✅" : "No ❌"}</b></li>)}
            </ul>
          </section>
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold">{listing.exact_location ? "Location & Nearby Destinations" : "Where you'll be & Nearby Destinations"}</h2>
              {listing.places && listing.places.length > 0 && (
                <div className="flex gap-1.5 text-xs">
                  {(["All", "Cultural", "Tourist"] as const).map((cat) => (
                    <button key={cat} type="button" onClick={() => setPlaceFilter(cat)} className={placeFilter === cat ? "btn !px-3 !py-1 text-xs" : "btn-ghost !px-3 !py-1 text-xs"}>
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="grid gap-4 md:grid-cols-[1.3fr_1fr]">
              <div>
                <MapView
                  listings={[listing]}
                  places={(listing.places || []).filter((p) => placeFilter === "All" || p.category === placeFilter)}
                  className="h-72"
                />
                <p className="mt-2 text-xs text-ink/60">{listing.exact_location ? listing.address : t("approx")}</p>
              </div>
              {listing.places && listing.places.length > 0 && (
                <div className="max-h-72 space-y-2 overflow-y-auto">
                  {listing.places.filter((p) => placeFilter === "All" || p.category === placeFilter).map((p) => (
                    <div key={p.id} className="card !p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <b className="text-sm text-forest">{p.name}</b>
                        <span className={`badge ${p.category === "Cultural" ? "bg-purple-100 text-purple-800" : "bg-teal-100 text-teal-800"}`}>{p.category}</span>
                      </div>
                      <p className="text-ink/70">{p.subcategory} · {p.distance_km ?? "?"} km away</p>
                      <div className="mt-1 flex gap-3">
                        <a href={`https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-coral-dark underline">Directions (Google)</a>
                        <a href={`https://www.openstreetmap.org/directions?to=${p.latitude}%2C${p.longitude}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-forest underline">OSM</a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
          {listing.nearby.length > 0 && (
            <section>
              <h2 className="mb-3 text-xl font-bold">{t("nearby")}</h2>
              <ul className="space-y-1 text-sm">
                {listing.nearby.map((n, i) => <li key={i}>{n.type === "Temple" ? "🛕" : "🚆"} {n.name} <span className="text-ink/60">· about {n.km} km</span></li>)}
              </ul>
            </section>
          )}
          <section>
            <h2 className="mb-3 text-xl font-bold">{t("reviews")}</h2>
            {!listing.reviews.length && <p className="text-sm text-ink/60">No reviews yet.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {listing.reviews.map((r) => (
                <div key={r.id} className="card">
                  <p className="font-bold">{r.guest_name} <span className="text-coral-dark">{"★".repeat(r.rating)}</span></p>
                  <p className="text-sm">{r.comment}</p>
                  <div className="mt-2 flex gap-2">{r.photos.map((p) => <Img key={p} src={p} alt="Guest photo" className="h-16 w-16 rounded-lg object-cover" />)}</div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="card h-fit space-y-3 lg:sticky lg:top-20">
          <p><b className="text-2xl">{inr(nightPrice)}</b> / {t("perNight")}</p>
          {listing.room_types && listing.room_types.length > 0 && (
            <div className="grid grid-cols-[1.5fr_1fr] gap-2">
              <label className="text-xs font-bold">Room Type
                <select className="input mt-1 font-normal" value={selectedRoomId} onChange={(e) => setSelectedRoomId(Number(e.target.value))}>
                  {listing.room_types.map((rt) => <option key={rt.id} value={rt.id}>{rt.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold">Rooms
                <select className="input mt-1 font-normal" value={roomsCount} onChange={(e) => setRoomsCount(Number(e.target.value))}>
                  {Array.from({ length: activeRoom?.total_inventory || 1 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
                </select>
              </label>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-bold">{t("checkIn")}
              <input type="date" className="input mt-1 font-normal" min={isoDay()} max={isoDay(365)} value={checkIn}
                onChange={(e) => { setCheckIn(e.target.value); if (checkOut && checkOut <= e.target.value) setCheckOut(""); }} />
            </label>
            <label className="text-xs font-bold">{t("checkOut")}
              <input type="date" className="input mt-1 font-normal" min={addDays(checkIn || isoDay(), 1)} value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
            </label>
          </div>
          <label className="block text-xs font-bold">{t("guests")}
            <select className="input mt-1 font-normal" value={guests} onChange={(e) => setGuests(Number(e.target.value))}>
              {Array.from({ length: listing.max_guests }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </label>
          {nights > 0 && (
            <dl className="space-y-1 border-t border-sand pt-3 text-sm">
              <div className="flex justify-between"><dt>{inr(nightPrice)} × {nights} × {roomsCount} rm</dt><dd>{inr(subtotal)}</dd></div>
              <div className="flex justify-between"><dt>{t("guestFee")}</dt><dd>{inr(guestFee(subtotal))}</dd></div>
              <div className="flex justify-between text-base font-bold"><dt>{t("total")}</dt><dd>{inr(subtotal + guestFee(subtotal))}</dd></div>
            </dl>
          )}
          {problem && <p role="alert" className="text-sm text-coral-dark">{problem}</p>}
          <button className="btn w-full" disabled={nights <= 0 || !!problem} onClick={book}>{t("bookNow")}</button>
          {verifyPopup && (
            <div className="rounded-xl border border-coral bg-red-50 p-3 text-xs text-coral-dark">
              <p className="font-bold">Please verify your email to book</p>
              <p className="mt-1">Verify your email address first to complete bookings.</p>
              <Link to={`/verify-email${user?.email ? `?email=${encodeURIComponent(user.email)}` : ""}`} className="btn mt-2 w-full !py-1.5 text-xs">
                Verify Email Now
              </Link>
            </div>
          )}
          {listing.unavailable.length > 0 && <p className="text-xs text-ink/60">Unavailable: {listing.unavailable.slice(0, 8).join(", ")}{listing.unavailable.length > 8 ? "…" : ""}</p>}
        </aside>
      </div>
    </div>
  );
}
