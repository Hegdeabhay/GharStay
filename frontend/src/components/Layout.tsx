import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../lib/app";
import { Lang, LANGUAGES, useI18n } from "../lib/i18n";
import Footer from "./Footer";
import NotificationsBell from "./NotificationsBell";
import SearchBar from "./SearchBar";

type RoleReq = "admin" | "property_manager" | ("admin" | "property_manager")[];

export function RequireLogin({ children, role }: { children: ReactNode; role?: RoleReq }) {
  const { user, ready, openLogin } = useApp();
  const { t } = useI18n();
  if (!ready) return <p className="p-10 text-center">Loading…</p>;
  if (!user) return <div className="p-16 text-center"><p className="mb-4">Please log in to continue.</p><button className="btn" onClick={openLogin}>{t("login")}</button></div>;
  const allowed = role ? (Array.isArray(role) ? role.includes(user.role as any) : user.role === role) : true;
  if (!allowed) return <p className="p-16 text-center">You do not have permission to view this page.</p>;
  return <>{children}</>;
}

function GharStayLogo() {
  return (
    <Link to="/" className="flex items-center gap-2 shrink-0">
      <svg viewBox="0 0 64 64" className="h-8 w-8" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill="#ff385c" />
        <path d="M14 31L32 15L50 31V48C50 50.2 48.2 52 46 52H18C15.8 52 14 50.2 14 48V31Z" fill="#fff8ec" />
        <path d="M25 52V37C25 33.1 28.1 30 32 30C35.9 30 39 33.1 39 37V52" fill="#14463a" />
        <circle cx="32" cy="23.5" r="3" fill="#ff385c" />
      </svg>
      <span className="font-display text-xl font-bold tracking-tight text-coral-dark">gharstay</span>
    </Link>
  );
}

const CENTER_TABS = [
  { key: "all", label: "All", to: "/search", icon: "🧭" },
  { key: "homes", label: "Homes", to: "/", icon: "🏡" },
  { key: "experiences", label: "Experiences", to: "/experiences", icon: "🎈" },
  { key: "destinations", label: "Destinations", to: "/search?place_category=Cultural", icon: "🛕" },
] as const;

export default function Layout({ children }: { children: ReactNode }) {
  const { user, openLogin, logout, theme, toggleTheme } = useApp();
  const { t, lang, setLang } = useI18n();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    setMenu(false);
    window.scrollTo(0, 0);
  }, [pathname, search]);

  const activeTab =
    pathname === "/experiences"
      ? "experiences"
      : pathname === "/search" && search.includes("place_category")
      ? "destinations"
      : pathname === "/search"
      ? "all"
      : pathname === "/"
      ? "homes"
      : "";

  return (
    <div className="flex min-h-screen flex-col pb-16 md:pb-0">
      <header className="sticky top-0 z-[1000] border-b border-sand bg-white/95 backdrop-blur">
        {/* Desktop Header */}
        <div className="mx-auto hidden max-w-7xl items-center justify-between gap-4 px-4 py-3 md:flex">
          <GharStayLogo />

          <nav className="flex items-center gap-6" aria-label="Main categories">
            {CENTER_TABS.map((item) => {
              const active = activeTab === item.key;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  className={`flex items-center gap-2 border-b-2 pb-1.5 text-sm font-semibold transition ${
                    active ? "border-ink text-ink" : "border-transparent text-ink/65 hover:text-ink"
                  }`}
                >
                  <span className="text-lg leading-none" aria-hidden>{item.icon}</span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="relative flex items-center gap-2.5">
            <Link to={user && user.role !== "guest" ? "/host/dashboard" : "/host"} className="rounded-full px-3 py-2 text-sm font-semibold hover:bg-sand/50">
              {user && user.role !== "guest" ? t("hostDashboard") : "Become a host"}
            </Link>
            {user && <NotificationsBell />}
            <button
              type="button"
              onClick={() => (user ? navigate("/profile") : openLogin())}
              aria-label="Profile"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-sand bg-sand/40 text-sm font-bold text-forest hover:shadow-sm"
            >
              {user ? (user.name?.[0]?.toUpperCase() || "U") : "👤"}
            </button>
            <button
              type="button"
              aria-label="Menu"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-sand bg-white text-base hover:shadow-sm"
            >
              ☰
            </button>

            {menu && (
              <div className="card absolute right-0 top-full z-[1500] mt-2 w-72 space-y-1 !p-2 text-sm shadow-2xl">
                <div className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-cream">
                  <span className="flex items-center gap-2 font-medium">🌐 Language</span>
                  <select
                    aria-label="Language"
                    value={lang}
                    onChange={(e) => setLang(e.target.value as Lang)}
                    className="rounded-lg border border-sand bg-white px-2 py-1 text-xs"
                  >
                    {Object.entries(LANGUAGES).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-medium hover:bg-cream"
                >
                  <span>{theme === "dark" ? "☀️ Light theme" : "🌙 Dark theme"}</span>
                  <span className="text-xs text-ink/60 capitalize">{theme}</span>
                </button>
                <Link to="/support" className="flex items-center gap-2 rounded-xl px-3 py-2 font-medium hover:bg-cream">
                  ❓ Help Centre &amp; Support
                </Link>
                <div className="my-1 border-t border-sand" />
                <Link to={user && user.role !== "guest" ? "/host/dashboard" : "/host"} className="flex items-center justify-between rounded-xl px-3 py-2.5 hover:bg-cream">
                  <div>
                    <p className="font-bold text-forest">{user && user.role !== "guest" ? t("hostDashboard") : "Become a host"}</p>
                    <p className="text-xs text-ink/60">Start hosting homestays &amp; earn income.</p>
                  </div>
                  <span className="text-xl" aria-hidden>🏡</span>
                </Link>
                {(user?.role === "property_manager" || user?.role === "admin") && (
                  <Link to="/manager/dashboard" className="block rounded-xl px-3 py-2 font-semibold text-forest hover:bg-cream">
                    🏢 Property Manager PRO
                  </Link>
                )}
                {user?.role === "admin" && (
                  <Link to="/admin/dashboard" className="block rounded-xl px-3 py-2 font-semibold text-coral-dark hover:bg-cream">
                    🛡️ Admin Dashboard
                  </Link>
                )}
                <div className="my-1 border-t border-sand" />
                {user ? (
                  <>
                    <Link to="/guest/dashboard" className="block rounded-xl px-3 py-2 hover:bg-cream">Guest Dashboard</Link>
                    <Link to="/my-trips" className="block rounded-xl px-3 py-2 hover:bg-cream">{t("myTrips")} &amp; Wishlists</Link>
                    <Link to="/profile" className="block rounded-xl px-3 py-2 hover:bg-cream">Profile &amp; Settings</Link>
                    <button type="button" onClick={() => { setMenu(false); logout(); }} className="block w-full rounded-xl px-3 py-2 text-left font-semibold text-coral-dark hover:bg-cream">
                      {t("logout")}
                    </button>
                  </>
                ) : (
                  <>
                    <Link to="/login" className="block rounded-xl px-3 py-2 font-semibold hover:bg-cream">Log in</Link>
                    <Link to="/signup" className="block rounded-xl px-3 py-2 hover:bg-cream">Sign up</Link>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mobile Header (matching reference Image 3) */}
        <div className="space-y-2.5 px-4 py-3 md:hidden">
          <div className="flex items-center justify-between gap-2">
            <GharStayLogo />
            <div className="flex items-center gap-2">
              <button type="button" onClick={toggleTheme} className="rounded-full border border-sand px-2.5 py-1 text-xs" aria-label="Toggle theme">
                {theme === "dark" ? "☀️" : "🌙"}
              </button>
              {user && <NotificationsBell />}
              <button type="button" onClick={() => setMenu(!menu)} className="rounded-full border border-sand px-2.5 py-1 text-sm" aria-label="Menu">☰</button>
            </div>
          </div>
          <Link
            to="/search"
            className="flex w-full items-center justify-center gap-2 rounded-full border border-sand bg-white py-2.5 text-sm font-semibold shadow-sm"
          >
            <span aria-hidden>🔍</span> Start your search
          </Link>
          <div className="flex gap-2 overflow-x-auto pb-0.5">
            {CENTER_TABS.map((item) => {
              const active = activeTab === item.key;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                    active ? "border-ink bg-sand/50 text-ink" : "border-sand bg-white text-ink/70"
                  }`}
                >
                  <span aria-hidden>{item.icon}</span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
          {menu && (
            <div className="card space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span>Language</span>
                <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} className="rounded border border-sand px-2 py-1 text-xs">
                  {Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <Link to="/host" className="block font-semibold text-forest">{user && user.role !== "guest" ? t("hostDashboard") : "Become a host"}</Link>
              <Link to="/support" className="block">Help Centre &amp; Support</Link>
              {user ? (
                <button type="button" onClick={logout} className="font-semibold text-coral-dark">{t("logout")}</button>
              ) : (
                <div className="flex gap-3"><Link to="/login" className="font-semibold text-forest">Log in</Link><Link to="/signup" className="font-semibold text-coral-dark">Sign up</Link></div>
              )}
            </div>
          )}
        </div>
      </header>

      {pathname === "/search" && <div className="mx-auto w-full max-w-5xl px-4 pt-3"><SearchBar /></div>}
      <main className="flex-1">{children}</main>
      <Footer />

      {/* Mobile Bottom Navigation Bar (matching reference Image 3) */}
      <nav className="fixed bottom-0 left-0 right-0 z-[1000] flex items-center justify-around border-t border-sand bg-white py-2 text-[11px] font-medium md:hidden" aria-label="Mobile navigation">
        <Link to="/" className={`flex flex-col items-center ${pathname === "/" ? "text-coral-dark font-bold" : "text-ink/70"}`}>
          <span className="text-lg">🔍</span><span>Explore</span>
        </Link>
        <Link to="/my-trips" className={`flex flex-col items-center ${pathname === "/my-trips" ? "text-coral-dark font-bold" : "text-ink/70"}`}>
          <span className="text-lg">♡</span><span>Wishlists</span>
        </Link>
        <Link to="/guest/dashboard" className={`flex flex-col items-center ${pathname === "/guest/dashboard" ? "text-coral-dark font-bold" : "text-ink/70"}`}>
          <span className="text-lg">🏡</span><span>Trips</span>
        </Link>
        <Link to="/support" className={`flex flex-col items-center ${pathname === "/support" ? "text-coral-dark font-bold" : "text-ink/70"}`}>
          <span className="text-lg">💬</span><span>Support</span>
        </Link>
        <button
          type="button"
          onClick={() => (user ? navigate("/profile") : openLogin())}
          className={`flex flex-col items-center ${pathname === "/profile" ? "text-coral-dark font-bold" : "text-ink/70"}`}
        >
          <span className="text-lg">👤</span><span>{user ? "Profile" : "Log in"}</span>
        </button>
      </nav>
    </div>
  );
}
