import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useApp } from "../lib/app";
import { Lang, LANGUAGES, useI18n } from "../lib/i18n";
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

export default function Layout({ children }: { children: ReactNode }) {
  const { user, openLogin, logout, config, theme, toggleTheme } = useApp();
  const { t, lang, setLang } = useI18n();
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [pathname]);

  const links = (
    <>
      <Link to="/experiences" className="py-2 font-semibold hover:text-coral-dark">{t("experiences")}</Link>
      {user && <Link to="/guest/dashboard" className="py-2 font-semibold hover:text-coral-dark">Dashboard</Link>}
      {user && <Link to="/my-trips" className="py-2 font-semibold hover:text-coral-dark">{t("myTrips")}</Link>}
      <Link to="/host" className="py-2 font-semibold hover:text-coral-dark">{user && user.role !== "guest" ? t("hostDashboard") : t("becomeHost")}</Link>
      {(user?.role === "property_manager" || user?.role === "admin") && (
        <Link to="/manager/dashboard" className="py-2 font-semibold text-forest hover:text-coral-dark">Manager PRO</Link>
      )}
      {user?.role === "admin" && <Link to="/admin" className="py-2 font-semibold hover:text-coral-dark">{t("admin")}</Link>}
      {user && <Link to="/support" className="py-2 font-semibold hover:text-coral-dark">Support</Link>}
      {user && <Link to="/profile" className="py-2 font-semibold hover:text-coral-dark">Profile</Link>}
      {!user && <Link to="/signup" className="py-2 font-semibold hover:text-coral-dark">Sign up</Link>}
    </>
  );

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-[1000] border-b border-sand bg-cream/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <Link to="/" className="mr-auto flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="h-8 w-8" />
            <span className="font-display text-xl font-bold text-forest">GharStay</span>
          </Link>
          <nav className="hidden items-center gap-5 text-sm lg:flex">{links}</nav>
          <button type="button" onClick={toggleTheme} className="rounded-full border border-forest/30 bg-white px-2.5 py-1.5 text-sm" aria-label="Toggle theme">
            {theme === "dark" ? "☀️" : "🌙"}
          </button>
          {user && <NotificationsBell />}
          <select aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value as Lang)}
            className="rounded-full border border-forest/30 bg-white px-2 py-1.5 text-sm">
            {Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {user ? <button className="btn-ghost" onClick={logout} title={user.name}>{t("logout")}</button>
            : <button className="btn" onClick={openLogin}>{t("login")}</button>}
          <button className="text-2xl lg:hidden" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>☰</button>
        </div>
        {menu && <nav className="flex flex-col border-t border-sand px-4 py-2 lg:hidden">{links}</nav>}
      </header>
      {pathname === "/search" && <div className="mx-auto w-full max-w-5xl px-4 pt-3"><SearchBar /></div>}
      <main className="flex-1">{children}</main>
      <footer className="mt-12 bg-forest px-4 py-8 text-center text-sm text-cream">
        <p className="font-display text-lg">GharStay - Poora India, Apna Ghar</p>
        <span className="badge mt-2 bg-coral-dark text-white">🇮🇳 {t("madeFor")}</span>
        {config?.demo_mode && <p className="mx-auto mt-3 max-w-xl text-xs text-cream/70">Demo site. Hosts, listings, ratings, reviews, verification badges and payments are sample data. Photos are illustrative.</p>}
      </footer>
    </div>
  );
}
