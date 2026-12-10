import { FormEvent, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { addDays, isoDay } from "../lib/api";
import { useI18n } from "../lib/i18n";

export default function SearchBar() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const read = () => ({
    q: params.get("q") ?? "", check_in: params.get("check_in") ?? "",
    check_out: params.get("check_out") ?? "", guests: params.get("guests") ?? "",
  });
  const [form, setForm] = useState(read);
  useEffect(() => setForm(read()), [params]);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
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
    <form onSubmit={submit} className="grid grid-cols-2 gap-2 rounded-3xl border border-sand bg-white p-3 text-ink shadow-lg md:grid-cols-[2fr_1.2fr_1.2fr_.8fr_auto]">
      <label className="col-span-2 text-xs font-bold md:col-span-1">{t("where")}
        <input className="input mt-1 font-normal" placeholder={t("city")} value={form.q} onChange={set("q")} />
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
