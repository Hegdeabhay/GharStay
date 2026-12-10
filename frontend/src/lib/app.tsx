import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import LoginModal from "../components/LoginModal";
import { api, REFRESH_KEY, store, TOKEN_KEY } from "./api";
import type { Config, User } from "./types";

export function roleHome(role?: User["role"]): string {
  if (role === "host") return "/host/dashboard";
  if (role === "admin") return "/admin/dashboard";
  if (role === "property_manager") return "/manager/dashboard";
  return "/guest/dashboard";
}

interface AppState {
  user: User | null; ready: boolean; config: Config | null;
  setUser: (u: User | null) => void; openLogin: () => void; logout: () => void;
  saved: Set<number>; toggleSaved: (id: number) => void;
  theme: "light" | "dark"; toggleTheme: () => void;
}
const Context = createContext<AppState>(null!);
export const useApp = () => useContext(Context);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<Config | null>(null);
  const [login, setLogin] = useState(false);
  const [saved, setSaved] = useState<Set<number>>(new Set());
  const [theme, setTheme] = useState<"light" | "dark">(() => (store("gharstay_theme") === "dark" ? "dark" : "light"));

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    store("gharstay_theme", theme);
  }, [theme]);

  useEffect(() => {
    if (user?.theme && (user.theme === "light" || user.theme === "dark")) {
      setTheme(user.theme);
    }
  }, [user?.id, user?.theme]);

  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    if (user) {
      api<User>("/auth/me", { method: "PATCH", body: { theme: next } }).then(setUser).catch(() => {});
    }
  };

  useEffect(() => {
    api<Config>("/config").then(setConfig).catch(() => {});
    if (!store(TOKEN_KEY)) return setReady(true);
    api<User>("/auth/me").then(setUser).catch(() => store(TOKEN_KEY, null)).finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!user) return setSaved(new Set());
    api<{ id: number }[]>("/wishlist").then((rows) => setSaved(new Set(rows.map((r) => r.id)))).catch(() => {});
  }, [user?.id]);

  const toggleSaved = async (id: number) => {
    if (!user) return setLogin(true);
    const res = await api<{ saved: boolean }>(`/wishlist/${id}`, { method: "PUT" });
    setSaved((prev) => {
      const next = new Set(prev);
      res.saved ? next.add(id) : next.delete(id);
      return next;
    });
  };
  const logout = () => {
    api("/auth/logout", { method: "POST" }).catch(() => {});
    store(TOKEN_KEY, null);
    store(REFRESH_KEY, null);
    setUser(null);
  };

  return (
    <Context.Provider value={{ user, ready, config, setUser, logout, openLogin: () => setLogin(true), saved, toggleSaved, theme, toggleTheme }}>
      {children}
      {login && <LoginModal onClose={() => setLogin(false)} />}
    </Context.Provider>
  );
}
