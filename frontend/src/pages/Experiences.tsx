import { useEffect, useState } from "react";
import Img from "../components/Img";
import { api, inr, label } from "../lib/api";
import { useApp } from "../lib/app";
import { useI18n } from "../lib/i18n";

interface Experience { id: number; title: string; city: string; state: string; price: number; duration: string; category: string; description: string; image: string; host_name: string }

export default function Experiences() {
  const { t } = useI18n();
  const { config } = useApp();
  const [state, setState] = useState("");
  const [category, setCategory] = useState("");
  const [rows, setRows] = useState<Experience[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Experience[]>(`/experiences?${new URLSearchParams({ state, category })}`).then(setRows).catch((e) => setError(e.message));
  }, [state, category]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-4 text-3xl font-bold text-forest">{t("experiences")}</h1>
      <div className="mb-6 flex flex-wrap gap-3">
        <select className="input !w-auto" aria-label={t("state")} value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">{t("allStates")}</option>
          {config?.states.map((s) => <option key={s}>{s}</option>)}
        </select>
        {["", "food", "trek", "culture"].map((c) => <button key={c} className={category === c ? "btn" : "btn-ghost"} onClick={() => setCategory(c)}>{c ? label(c) : "All"}</button>)}
      </div>
      {error && <p className="text-coral-dark">{error}</p>}
      {rows && !rows.length && <p className="card">No experiences here yet.</p>}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {rows?.map((e) => (
          <article key={e.id} className="card !p-0 overflow-hidden">
            <Img src={e.image} alt={e.title} className="h-44 w-full object-cover" />
            <div className="space-y-1 p-4">
              <span className="badge bg-sand">{label(e.category)}</span>
              <h3 className="text-lg font-bold">{e.title}</h3>
              <p className="text-sm text-ink/60">{e.city}, {e.state} · {e.duration}</p>
              <p className="text-sm">{e.description}</p>
              <p className="pt-1 text-sm"><b className="text-base">{inr(e.price)}</b> / person · with {e.host_name}</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
