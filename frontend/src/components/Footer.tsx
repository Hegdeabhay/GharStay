import { useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../lib/app";
import { useI18n } from "../lib/i18n";

const GETAWAYS: Record<string, [string, string, string][]> = {
  Popular: [
    ["Jaipur", "Heritage havelis", "q=Jaipur"],
    ["Gokarna", "Beach homestays", "q=Gokarna"],
    ["Honavar", "Backwater stays", "q=Honavar"],
    ["Manali", "Snow cottages", "q=Manali"],
    ["Munnar", "Tea garden stays", "q=Munnar"],
    ["Udaipur", "Lake view villas", "q=Udaipur"],
    ["Rishikesh", "Ganga view homes", "q=Rishikesh"],
    ["Coorg", "Coffee estates", "q=Madikeri"],
    ["North Goa", "Coastal villas", "q=Candolim"],
    ["Darjeeling", "Hill bungalows", "q=Darjeeling"],
    ["Hampi", "Temple heritage", "q=Hampi"],
    ["Pondicherry", "French villas", "q=Puducherry"],
  ],
  "Arts & culture": [
    ["Jaipur", "Forts & palaces", "q=Jaipur&place_category=Cultural"],
    ["Hampi", "UNESCO ruins", "q=Hampi&place_category=Cultural"],
    ["Udaipur", "Royal heritage", "q=Udaipur&place_category=Cultural"],
    ["Jodhpur", "Blue city homes", "q=Jodhpur&place_category=Cultural"],
    ["Kochi", "Spice & fort history", "q=Kochi&place_category=Cultural"],
    ["Rishikesh", "Temple town stays", "q=Rishikesh&place_category=Cultural"],
  ],
  Beach: [
    ["Candolim", "North Goa villas", "q=Candolim&category=beach"],
    ["Palolem", "South Goa huts", "q=Palolem&category=beach"],
    ["Anjuna", "Goa homestays", "q=Anjuna&category=beach"],
    ["Puducherry", "Promenade stays", "q=Puducherry&category=beach"],
    ["Kochi", "Coastal heritage", "q=Kochi&category=beach"],
    ["Gokarna", "Konkan coast", "q=Gokarna"],
  ],
  Mountains: [
    ["Manali", "Himalayan cottages", "q=Manali&category=snow"],
    ["Shimla", "Pine hill homes", "q=Shimla&category=hills"],
    ["Dharamshala", "Dhauladhar views", "q=Dharamshala&category=hills"],
    ["Nainital", "Lake & hills", "q=Nainital&category=hills"],
    ["Mussoorie", "Queen of hills", "q=Mussoorie&category=hills"],
    ["Gangtok", "Sikkim stays", "q=Gangtok&category=snow"],
  ],
  Outdoors: [
    ["Alappuzha", "Backwater houseboats", "q=Alappuzha&category=backwaters"],
    ["Wayanad", "Forest treehouses", "q=Wayanad&category=hills"],
    ["Jaisalmer", "Thar desert camps", "q=Jaisalmer&category=desert"],
    ["Dhordo", "Rann of Kutch", "q=Dhordo&category=desert"],
    ["Gosaba", "Sundarbans village", "q=Gosaba&category=village"],
    ["Shillong", "Meghalaya hills", "q=Shillong&category=hills"],
  ],
  "Things to do": [
    ["Jaipur", "Rajasthani cooking", "experiences"],
    ["Alappuzha", "Houseboat day cruise", "experiences"],
    ["Manali", "Himalayan day trek", "experiences"],
    ["Bhuj", "Kutch pottery craft", "experiences"],
    ["Udupi", "Yakshagana evening", "experiences"],
    ["Jorhat", "Assam tea tasting", "experiences"],
  ],
};

const TABS = Object.keys(GETAWAYS);

export default function Footer() {
  const { config } = useApp();
  const { t } = useI18n();
  const [tab, setTab] = useState(TABS[0]);

  return (
    <footer className="mt-14 border-t border-sand bg-sand/35 text-ink">
      <div className="mx-auto max-w-7xl px-4 py-10">
        <h2 className="text-xl font-bold text-forest">Inspiration for future getaways</h2>
        <div className="mt-3 flex gap-5 overflow-x-auto border-b border-sand text-sm">
          {TABS.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setTab(name)}
              className={`shrink-0 border-b-2 pb-3 font-semibold transition ${
                tab === name ? "border-forest text-forest" : "border-transparent text-ink/60 hover:text-ink"
              }`}
            >
              {name}
            </button>
          ))}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
          {GETAWAYS[tab].map(([city, desc, query]) => (
            <Link
              key={city}
              to={query === "experiences" ? "/experiences" : `/search?${query}`}
              className="group block text-sm"
            >
              <p className="font-semibold group-hover:underline">{city}</p>
              <p className="text-xs text-ink/60">{desc}</p>
            </Link>
          ))}
        </div>

        <div className="mt-10 grid gap-8 border-t border-sand pt-8 text-sm sm:grid-cols-3">
          <div className="space-y-2.5">
            <h3 className="font-sans text-xs font-bold uppercase tracking-wider text-forest">Support</h3>
            <ul className="space-y-2 text-ink/80">
              <li><Link to="/support" className="hover:underline">Help Centre</Link></li>
              <li><Link to="/support" className="hover:underline">Get help with a safety issue</Link></li>
              <li><Link to="/my-trips" className="hover:underline">Cancellation options</Link></li>
              <li><Link to="/support" className="hover:underline">Report a property concern</Link></li>
              <li><Link to="/guest/dashboard" className="hover:underline">Guest Dashboard</Link></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="font-sans text-xs font-bold uppercase tracking-wider text-forest">Hosting</h3>
            <ul className="space-y-2 text-ink/80">
              <li><Link to="/host" className="hover:underline">GharStay your home</Link></li>
              <li><Link to="/host/dashboard" className="hover:underline">Host Dashboard &amp; Rooms</Link></li>
              <li><Link to="/manager/dashboard" className="hover:underline">Property Manager PRO</Link></li>
              <li><Link to="/host" className="hover:underline">Nearby Places Directory</Link></li>
              <li><Link to="/host" className="hover:underline">Availability Calendar</Link></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="font-sans text-xs font-bold uppercase tracking-wider text-forest">GharStay</h3>
            <ul className="space-y-2 text-ink/80">
              <li><Link to="/search" className="hover:underline">Explore All India Stays</Link></li>
              <li><Link to="/experiences" className="hover:underline">Local Experiences</Link></li>
              <li><Link to="/search?place_category=Cultural" className="hover:underline">Cultural Destinations</Link></li>
              <li><Link to="/search?place_category=Tourist" className="hover:underline">Tourist Attractions</Link></li>
              <li><a href="mailto:hegdeaigal@gmail.com" className="hover:underline">Contact: hegdeaigal@gmail.com</a></li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-sand pt-6 text-xs text-ink/70">
          <div className="flex flex-wrap items-center gap-3">
            <span>© 2026 GharStay · Poora India, Apna Ghar</span>
            <span className="badge bg-coral-dark text-white">🇮🇳 {t("madeFor")}</span>
          </div>
          {config?.demo_mode && (
            <span className="text-ink/60">Demo environment · Sample Indian homestays &amp; test bookings.</span>
          )}
        </div>
      </div>
    </footer>
  );
}
