import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import BookingTicketModal from "../components/BookingTicketModal";
import Img from "../components/Img";
import MapView from "../components/MapView";
import { api, ApiError, inr } from "../lib/api";
import { useApp } from "../lib/app";
import { useI18n } from "../lib/i18n";
import type { Booking, ListingDetail } from "../lib/types";
import { guestFee, nightsBetween } from "./ListingDetail";

const METHODS = [["upi", "UPI (GPay / PhonePe / Paytm)"], ["card", "Credit / Debit Card"], ["netbanking", "Net Banking"], ["emi", "EMI"], ["pay_at_property", "Pay at Property"]];
interface Payment { provider: "mock" | "razorpay"; order_id: string; amount: number; key_id?: string }

function loadRazorpay() {
  return new Promise<void>((resolve, reject) => {
    if ((window as any).Razorpay) return resolve();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load Razorpay"));
    document.body.appendChild(s);
  });
}

export default function Checkout() {
  const { t } = useI18n();
  const { user, config } = useApp();
  const [params] = useSearchParams();
  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [method, setMethod] = useState("upi");
  const [app, setApp] = useState("GPay");
  const [months, setMonths] = useState(3);
  const [done, setDone] = useState<Booking | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // An unpaid booking holds the dates, so a retry must reuse it.
  const pending = useRef<{ booking: Booking; payment: Payment } | null>(null);

  const id = params.get("listing");
  const roomTypeId = params.get("room_type") ? Number(params.get("room_type")) : undefined;
  const rooms = Number(params.get("rooms") ?? 1);
  const checkIn = params.get("check_in") ?? "";
  const checkOut = params.get("check_out") ?? "";
  const guests = Number(params.get("guests") ?? 1);
  const nights = nightsBetween(checkIn, checkOut);

  useEffect(() => { api<ListingDetail>(`/listings/${id}`).then(setListing).catch((e) => setError(e.message)); }, [id]);

  if (done) return <Confirmation booking={done} />;
  if (user && !user.email_verified) {
    return (
      <div className="mx-auto my-12 max-w-md px-4">
        <div className="card space-y-3 text-center">
          <h1 className="text-xl font-bold text-coral-dark">Please verify your email to book</h1>
          <p className="text-sm text-ink/75">Email verification is required before confirming a stay.</p>
          <Link to={`/verify-email${user.email ? `?email=${encodeURIComponent(user.email)}` : ""}`} className="btn w-full">Verify Email Now</Link>
        </div>
      </div>
    );
  }
  if (!listing || !(nights > 0)) return <p className="p-16 text-center">{error || (listing ? "Pick your dates on the listing page first." : "Loading…")}</p>;

  const activeRoom = listing.room_types?.find((r) => r.id === roomTypeId) || listing.room_types?.[0];
  const unitPrice = activeRoom ? activeRoom.price_per_night : listing.price_per_night;
  const subtotal = nights * unitPrice * rooms;
  const total = subtotal + guestFee(subtotal);

  const finish = async (bookingId: number, body: object) => {
    setDone(await api<Booking>(`/bookings/${bookingId}/pay`, { body }));
  };

  const pay = async () => {
    setBusy(true); setError("");
    try {
      if (pending.current && pending.current.booking.payment_method !== method) {
        await api(`/bookings/${pending.current.booking.id}/cancel`, { method: "POST" }).catch(() => {});
        pending.current = null;
      }
      if (!pending.current) {
        const res = await api<{ booking: Booking; payment: Payment | null }>("/bookings", {
          body: { listing_id: listing.id, room_type_id: activeRoom?.id, rooms, check_in: checkIn, check_out: checkOut, guests, payment_method: method },
        });
        if (!res.payment) return setDone(res.booking);
        pending.current = { booking: res.booking, payment: res.payment };
      }
      const { booking, payment } = pending.current;
      if (payment.provider === "mock") return await finish(booking.id, {});
      await loadRazorpay();
      const checkout = new (window as any).Razorpay({
        key: payment.key_id, order_id: payment.order_id, amount: payment.amount, currency: "INR",
        name: "GharStay", description: listing.title,
        prefill: { name: user?.name, contact: user?.phone, email: user?.email },
        theme: { color: "#FF5A5F" },
        handler: (r: any) => finish(booking.id, { razorpay_payment_id: r.razorpay_payment_id, razorpay_signature: r.razorpay_signature }).catch((e) => setError(e.message)),
      });
      checkout.open();
    } catch (e) {
      setError((e as Error).message);
      // Keep the hold for a retry unless the server says it is gone.
      if (e instanceof ApiError && e.status === 409) pending.current = null;
    } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto grid max-w-4xl gap-6 px-4 py-8 md:grid-cols-2">
      <section className="card h-fit">
        <h1 className="mb-3 text-2xl font-bold text-forest">{t("checkout")}</h1>
        <Img src={listing.images[0]} alt="" className="mb-3 h-40 w-full rounded-xl object-cover" />
        <b>{listing.title}</b>
        <p className="text-sm text-ink/60">{listing.city}, {listing.state}</p>
        <p className="mt-2 text-sm">{checkIn} → {checkOut} · {nights} nights · {guests} {t("guests")}</p>
        <dl className="mt-3 space-y-1 border-t border-sand pt-3 text-sm">
          <div className="flex justify-between"><dt>{inr(listing.price_per_night)} × {nights}</dt><dd>{inr(subtotal)}</dd></div>
          <div className="flex justify-between"><dt>{t("guestFee")}</dt><dd>{inr(guestFee(subtotal))}</dd></div>
          <div className="flex justify-between text-lg font-bold"><dt>{t("total")}</dt><dd>{inr(total)}</dd></div>
        </dl>
      </section>

      <section className="card h-fit space-y-3">
        <h2 className="text-lg font-bold">Payment method</h2>
        {METHODS.map(([value, text]) => (
          <label key={value} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${method === value ? "border-coral bg-coral/5" : "border-sand"}`}>
            <input type="radio" name="method" className="accent-coral" checked={method === value} onChange={() => setMethod(value)} />{text}
          </label>
        ))}
        {method === "upi" && !config?.razorpay && (
          <div className="flex gap-2">
            {["GPay", "PhonePe", "Paytm"].map((a) => <button key={a} className={app === a ? "btn !px-4 !py-1.5" : "btn-ghost"} onClick={() => setApp(a)}>{a}</button>)}
          </div>
        )}
        {method === "emi" && (
          <label className="block text-sm">Tenure (illustrative, before bank interest)
            <select className="input mt-1" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
              {[3, 6, 9].map((m) => <option key={m} value={m}>{m} months × about {inr(Math.ceil(total / m))}</option>)}
            </select>
          </label>
        )}
        {method !== "pay_at_property" && (
          <p className="rounded-xl bg-sand p-3 text-xs">
            {config?.razorpay ? "Razorpay test mode: no real money moves." : `Simulated payment${method === "upi" ? ` via ${app}` : ""}: no money moves and no bank or card details are asked for.`}
          </p>
        )}
        {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
        <button className="btn w-full" onClick={pay} disabled={busy || !user}>
          {busy ? "Processing…" : method === "pay_at_property" ? "Confirm booking" : `Pay ${inr(total)}`}
        </button>
      </section>
    </div>
  );
}

function Confirmation({ booking }: { booking: Booking }) {
  const l = booking.listing;
  const [showTicket, setShowTicket] = useState(false);
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="card space-y-3 text-center">
        <div className="text-5xl">🎉</div>
        <h1 className="text-3xl font-bold text-forest">Booking Confirmed</h1>
        <p>Booking #{booking.id} · {l.title} · {booking.check_in} → {booking.check_out}</p>
        <p className="font-bold">{booking.payment_method === "pay_at_property" ? `Pay ${inr(booking.total_price)} at the property` : `Paid ${inr(booking.total_price)}`}</p>
        {booking.payment_id && <p className="text-xs text-ink/60">Payment ID: {booking.payment_id}</p>}
        <div className="rounded-xl bg-sand p-4 text-left text-sm">
          <p><b>Address:</b> {l.address}, {l.city}, {l.state} {l.pincode}</p>
          <p><b>Host:</b> {l.host.name} · <a className="underline" href={`tel:+91${booking.host_phone}`}>+91 {booking.host_phone}</a></p>
        </div>
        <MapView listings={[l]} className="h-64" />
        <div className="flex flex-wrap justify-center gap-3">
          <button className="btn-ghost" onClick={() => setShowTicket(true)}>🎫 View QR Ticket</button>
          <Link to="/my-trips" className="btn">Go to My Trips</Link>
        </div>
      </div>
      {showTicket && <BookingTicketModal bookingId={booking.id} onClose={() => setShowTicket(false)} />}
    </div>
  );
}
