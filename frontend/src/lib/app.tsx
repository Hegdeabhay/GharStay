import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import LoginModal from "../components/LoginModal";
import { api, store, TOKEN_KEY } from "./api";
import type { Config, User } from "./types";

interface AppState {
  user: User | null; ready: boolean; config: Config | null;
  setUser: (u: User | null) => void; openLogin: () => void; logout: () => void;
  saved: Set<number>; toggleSaved: (id: number) => void;
}
const Context = createContext<AppState>(null!);
export const useApp = () => useContext(Context);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<Config | null>(null);
  const [login, setLogin] = useState(false);
  const [saved, setSaved] = useState<Set<number>>(new Set());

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
  const logout = () => { store(TOKEN_KEY, null); setUser(null); };

  return (
    <Context.Provider value={{ user, ready, config, setUser, logout, openLogin: () => setLogin(true), saved, toggleSaved }}>
      {children}
      {login && <LoginModal onClose={() => setLogin(false)} />}
    </Context.Provider>
  );
}
