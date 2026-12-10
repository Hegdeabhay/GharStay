import { FormEvent, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { addDays, api, isoDay } from "../lib/api";
import { useI18n } from "../lib/i18n";

interface Suggestion { label: string; type: string; city?: string }

export default function SearchBar() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const read = () => ({
    q: params.get("q") ?? "", check_in: params.get("check_in") ?? "",
    check_out: params.get("check_out") ?? "", guests: params.get("guests") ?? "",
  });
  const [form, setForm] = useState(read);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  useEffect(() => setForm(read()), [params]);

  useEffect(() => {
    if (form.q.trim().length < 2) { setSuggestions([]); return; }
    const timer = setTimeout(() => {
      api<Suggestion[]>(`/listings/autocomplete?q=${encodeURIComponent(form.q.trim())}`)
        .then(setSuggestions)
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [form.q]);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSuggestions([]);
    const next = new URLSearchParams(params);
    next.delete("city");
    if (form.q) { next.delete("state"); next.delete("region"); }
    const dates = form.check_in && form.check_out > form.check_in;
    for (const [k, v] of Object.entries(form)) {
      if (v && (dates || !k.startsWith("check_"))) next.set(k, v);
      else next.delete(k);
    }
    navigate(`/search?${next}`);
  };

  return (
    <form onSubmit={submit} className="relative grid grid-cols-2 gap-2 rounded-3xl border border-sand bg-white p-3 text-ink shadow-lg md:grid-cols-[2fr_1.2fr_1.2fr_.8fr_auto]">
      <label className="relative col-span-2 text-xs font-bold md:col-span-1">{t("where")}
        <input className="input mt-1 font-normal" placeholder={t("city")} value={form.q} onChange={set("q")} autoComplete="off" />
        {suggestions.length > 0 && (
          <ul className="absolute left-0 right-0 top-full z-50 mt-1 max-h-48 overflow-y-auto rounded-xl border border-sand bg-white shadow-lg">
            {suggestions.map((s, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => { setForm({ ...form, q: s.city || s.label }); setSuggestions([]); }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-normal hover:bg-cream"
                >
                  <span>{s.label}</span>
                  <span className="badge bg-sand/70 text-[10px] uppercase">{s.type}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </label>
      <label className="text-xs font-bold">{t("checkIn")}
        <input type="date" className="input mt-1 font-normal" min={isoDay()} value={form.check_in} onChange={set("check_in")} />
      </label>
      <label className="text-xs font-bold">{t("checkOut")}
        <input type="date" className="input mt-1 font-normal" min={addDays(form.check_in || isoDay(), 1)} value={form.check_out} onChange={set("check_out")} />
      </label>
      <label className="col-span-2 text-xs font-bold md:col-span-1">{t("guests")}
        <input type="number" min={1} max={30} className="input mt-1 font-normal" value={form.guests} onChange={set("guests")} />
      </label>
      <button className="btn col-span-2 self-end md:col-span-1">{t("search")}</button>
    </form>
  );
}
