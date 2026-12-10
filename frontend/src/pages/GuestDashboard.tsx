import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ListingCard from "../components/ListingCard";
import { api, inr } from "../lib/api";
import { useApp } from "../lib/app";
import type { Booking, Listing } from "../lib/types";

interface GuestDashData {
  upcoming: Booking[];
  past: Booking[];
  cancelled: Booking[];
  wishlist: Listing[];
  recently_viewed: Listing[];
  unread_notifications: number;
  open_tickets: number;
  reviews_count: number;
}

export default function GuestDashboard() {
  const { user } = useApp();
  const [data, setData] = useState<GuestDashData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<GuestDashData>("/guest/dashboard")
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="p-16 text-center text-coral-dark">{error}</p>;
  if (!data) return <p className="p-16 text-center">Loading your dashboard…</p>;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-forest p-6 text-cream">
        <div>
          <h1 className="text-3xl font-bold">Namaste, {user?.name || "Traveller"}!</h1>
          <p className="mt-1 text-sm text-cream/80">Explore homestays across India, manage trips, wishlist, and support tickets.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/search" className="btn">Search Stays</Link>
          <Link to="/support" className="btn-ghost">Support ({data.open_tickets})</Link>
          <Link to="/profile" className="btn-ghost">Profile &amp; Settings</Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          ["Upcoming Trips", data.upcoming.length, "/my-trips"],
          ["Completed Stays", data.past.length, "/my-trips"],
          ["Saved Wishlist", data.wishlist.length, "/my-trips"],
          ["Notifications", data.unread_notifications, "/profile"],
        ].map(([label, val, to]) => (
          <Link key={String(label)} to={String(to)} className="card transition hover:border-forest">
            <p className="text-xs text-ink/60">{label}</p>
            <p className="mt-1 text-2xl font-bold text-forest">{val}</p>
          </Link>
        ))}
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-forest">Upcoming Bookings</h2>
          <Link to="/my-trips" className="text-sm font-semibold text-coral-dark underline">View all trips</Link>
        </div>
        {!data.upcoming.length ? (
          <p className="card text-sm text-ink/70">No upcoming trips. <Link to="/search" className="text-coral-dark underline">Find your next stay</Link></p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {data.upcoming.slice(0, 4).map((b) => (
              <div key={b.id} className="card flex items-center justify-between gap-3 text-sm">
                <div>
                  <Link to={`/listing/${b.listing_id}`} className="font-bold text-forest hover:underline">{b.listing.title}</Link>
                  <p className="text-xs text-ink/70">{b.check_in} → {b.check_out} · {b.guests} guests</p>
                  <p className="mt-1 font-semibold">{inr(b.total_price)} · <span className="uppercase">{b.status}</span></p>
                </div>
                <Link to="/my-trips" className="btn-ghost !py-1.5 text-xs">Manage</Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {data.recently_viewed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-bold text-forest">Recently Viewed Properties</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {data.recently_viewed.slice(0, 4).map((l) => (
              <ListingCard key={l.id} listing={l} />
            ))}
          </div>
        </section>
      )}

      {data.wishlist.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-forest">Your Wishlist</h2>
            <Link to="/my-trips" className="text-sm font-semibold text-coral-dark underline">Compare in Wishlist</Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {data.wishlist.slice(0, 4).map((l) => (
              <ListingCard key={l.id} listing={l} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
