export const TOKEN_KEY = "gharstay_token";
export const REFRESH_KEY = "gharstay_refresh";

export function store(key: string, value?: string | null): string | null {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* private browsing */ }
  return value ?? null;
}

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = store(TOKEN_KEY);
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) body = options.body;
  else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  let res = await fetch(`/api${path}`, { method: options.method ?? (body ? "POST" : "GET"), headers, body });
  if (res.status === 401 && !path.startsWith("/auth/")) {
    const refresh = store(REFRESH_KEY);
    if (refresh) {
      const r = await fetch("/api/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refresh }),
      });
      if (r.ok) {
        const auth = await r.json();
        store(TOKEN_KEY, auth.access_token);
        store(REFRESH_KEY, auth.refresh_token);
        headers.Authorization = `Bearer ${auth.access_token}`;
        res = await fetch(`/api${path}`, { method: options.method ?? (body ? "POST" : "GET"), headers, body });
      } else {
        store(TOKEN_KEY, null);
        store(REFRESH_KEY, null);
      }
    }
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const detail = data?.detail;
    const message = Array.isArray(detail)
      ? detail.map((d) => `${d.loc?.slice(1).join(".")}: ${d.msg}`).join(", ")
      : detail || `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return res.json();
}

export async function uploadPhoto(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Photo must be under 5 MB");
  }
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Only JPG, PNG, or WEBP photos are allowed");
  }
  const form = new FormData();
  form.append("file", file);
  return (await api<{ url: string }>("/uploads", { body: form })).url;
}

export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** YYYY-MM-DD for a day offset from today, in India time. */
export function isoDay(offset = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

export const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const label = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
