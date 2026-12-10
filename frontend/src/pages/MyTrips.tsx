import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import BookingTicketModal from "../components/BookingTicketModal";
import Chat from "../components/Chat";
import Img from "../components/Img";
import ListingCard from "../components/ListingCard";
import { api, inr, label, uploadPhoto } from "../lib/api";
import { useApp } from "../lib/app";
import { useI18n } from "../lib/i18n";
import type { Booking, Listing } from "../lib/types";

const TABS = ["upcoming", "past", "cancelled", "wishlist"] as const;

export default function MyTrips() {
  const { t } = useI18n();
  const { saved, config } = useApp();
  const [tab, setTab] = useState<(typeof TABS)[number]>("upcoming");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [wishlist, setWishlist] = useState<Listing[]>([]);
  const [chat, setChat] = useState<Booking | null>(null);
  const [ticketId, setTicketId] = useState<number | null>(null);
  const [compare, setCompare] = useState(false);
  const [reviewing, setReviewing] = useState<number | null>(null);
  const [message, setMessage] = useState("");

  const load = () => api<Booking[]>("/bookings/my").then(setBookings).catch((e) => setMessage(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => { api<Listing[]>("/wishlist").then(setWishlist).catch(() => {}); }, [saved]);

  const shown = bookings.filter((b) =>
    tab === "upcoming" ? ["pending", "confirmed"].includes(b.status) : tab === "past" ? b.status === "completed" : b.status === "cancelled");

  const cancel = async (b: Booking) => {
    if (!confirm(`Cancel booking #${b.id}?`)) return;
    try {
      await api(`/bookings/${b.id}/cancel`, { method: "POST" });
      setMessage("Booking cancelled. Refunds are not processed automatically in this demo.");
      load();
    } catch (e) { setMessage((e as Error).message); }
  };
  const payNow = async (b: Booking) => {
    try {
      await api(`/bookings/${b.id}/pay`, { body: {} });
      setMessage("Payment recorded. Booking confirmed.");
    } catch (e) { setMessage(`${(e as Error).message}. Cancel this hold and book again to pay.`); }
    load();
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="mb-4 text-3xl font-bold text-forest">{t("myTrips")}</h1>
      <div className="mb-5 flex gap-2 overflow-x-auto">
        {TABS.map((x) => <button key={x} className={tab === x ? "btn shrink-0" : "btn-ghost shrink-0"} onClick={() => setTab(x)}>{t(x)}</button>)}
      </div>
      {message && <p role="status" className="mb-3 text-sm text-forest">{message}</p>}
      {tab === "wishlist" ? (
        wishlist.length ? (
          <div className="space-y-4">
            {wishlist.length >= 2 && (
              <div className="flex justify-end">
                <button className="btn-ghost text-xs" onClick={() => setCompare(!compare)}>
                  {compare ? "Grid View" : "Compare Saved Stays"}
                </button>
              </div>
            )}
            {compare ? (
              <div className="card overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-sand text-xs text-ink/60">
                      <th className="p-2">Property</th><th className="p-2">City</th><th className="p-2">Price / Night</th>
                      <th className="p-2">Rating</th><th className="p-2">Type</th><th className="p-2">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wishlist.map((l) => (
                      <tr key={l.id} className="border-b border-sand/60">
                        <td className="p-2 font-bold">{l.title}</td>
                        <td className="p-2">{l.city}, {l.state}</td>
                        <td className="p-2 font-semibold">{inr(l.price_per_night)}</td>
                        <td className="p-2">★ {l.total_reviews ? l.rating.toFixed(1) : "New"}</td>
                        <td className="p-2">{label(l.property_type)}</td>
                        <td className="p-2"><Link to={`/listing/${l.id}`} className="btn !px-3 !py-1 text-xs">Book</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3">{wishlist.map((l) => <ListingCard key={l.id} listing={l} />)}</div>
            )}
          </div>
        ) : <p className="card">Tap ♡ on a stay to save it here.</p>
      ) : (
        <div className="space-y-4">
          {!shown.length && <p className="card">Nothing here yet. <Link to="/search" className="text-coral-dark underline">Find a stay</Link></p>}
          {shown.map((b) => (
            <article key={b.id} className="card flex flex-col gap-4 sm:flex-row">
              <Img src={b.listing.images[0]} alt="" className="h-36 w-full rounded-xl object-cover sm:w-44" />
              <div className="flex-1 space-y-1 text-sm">
                <Link to={`/listing/${b.listing_id}`} className="text-lg font-bold">{b.listing.title}</Link>
                <p>{b.listing.city}, {b.listing.state}</p>
                <p>{b.check_in} → {b.check_out} · {b.guests} guests · <b>{inr(b.total_price)}</b></p>
                <p><span className="badge bg-sand">{label(b.status)}</span> {label(b.payment_method)}</p>
                {b.host_phone && <p>📍 {b.listing.address} · 📞 +91 {b.host_phone}</p>}
                <div className="flex flex-wrap gap-2 pt-2">
                  <button className="btn-ghost" onClick={() => setChat(b)}>💬 Chat with host</button>
                  {["confirmed", "completed"].includes(b.status) && (
                    <button className="btn-ghost" onClick={() => setTicketId(b.id)}>🎫 QR Ticket</button>
                  )}
                  {b.status === "pending" && !config?.razorpay && <button className="btn" onClick={() => payNow(b)}>Pay now</button>}
                  {["pending", "confirmed"].includes(b.status) && <button className="btn-ghost" onClick={() => cancel(b)}>Cancel</button>}
                  {b.status === "completed" && <button className="btn-ghost" onClick={() => setReviewing(reviewing === b.id ? null : b.id)}>★ Write review</button>}
                </div>
                {reviewing === b.id && <ReviewForm listingId={b.listing_id} onDone={(m) => { setMessage(m); setReviewing(null); }} />}
              </div>
            </article>
          ))}
        </div>
      )}
      {chat && <Chat bookingId={chat.id} title={chat.listing.host.name} onClose={() => setChat(null)} />}
      {ticketId && <BookingTicketModal bookingId={ticketId} onClose={() => setTicketId(null)} />}
    </div>
  );
}

function ReviewForm({ listingId, onDone }: { listingId: number; onDone: (m: string) => void }) {
  const [rating, setRating] = useState(5);
  const [cleanliness, setCleanliness] = useState(5);
  const [hostBehaviour, setHostBehaviour] = useState(5);
  const [location, setLocation] = useState(5);
  const [roomQuality, setRoomQuality] = useState(5);
  const [comment, setComment] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api("/reviews", {
        body: { listing_id: listingId, rating, cleanliness, host_behaviour: hostBehaviour, location, room_quality: roomQuality, comment, photos },
      });
      onDone("Thank you! Your review is live.");
    } catch (err) { setError((err as Error).message); }
  };
  return (
    <form onSubmit={submit} className="space-y-2 pt-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {([
          ["Overall", rating, setRating],
          ["Cleanliness", cleanliness, setCleanliness],
          ["Host", hostBehaviour, setHostBehaviour],
          ["Location", location, setLocation],
          ["Room", roomQuality, setRoomQuality],
        ] as const).map(([lbl, val, setter]) => (
          <label key={lbl} className="text-xs font-bold">{lbl}
            <select className="input mt-1 font-normal" value={val} onChange={(e) => setter(Number(e.target.value))}>
              {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}★</option>)}
            </select>
          </label>
        ))}
      </div>
      <textarea className="input" placeholder="How was your stay?" value={comment} onChange={(e) => setComment(e.target.value)} required minLength={3} />
      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Add photo" onChange={async (e) => {
        const file = e.target.files?.[0];
        if (file) uploadPhoto(file).then((u) => setPhotos((p) => [...p, u].slice(0, 4))).catch((err) => setError(err.message));
      }} />
      {photos.length > 0 && <p>{photos.length} photo(s) attached</p>}
      {error && <p className="text-coral-dark">{error}</p>}
      <button className="btn">Submit review</button>
    </form>
  );
}
