import { FormEvent, useEffect, useState } from "react";
import ManagerNav from "../../components/ManagerNav";
import { api } from "../../lib/api";
import type { Listing } from "../../lib/types";

interface Rules {
  rule_booking_checkin_msg: boolean;
  rule_checkout_cleaning_task: boolean;
  rule_pre_checkin_otp: boolean;
  rule_checkout_review_request: boolean;
  auto_reply_after_10pm: boolean;
}

interface CleaningTask {
  id: number;
  listing_id: number;
  listing_title: string;
  city: string;
  cleaner_name: string;
  cleaner_phone: string;
  status: "todo" | "in_progress" | "done";
  created_at: string;
}

const RULE_LABELS: [keyof Rules, string, string][] = [
  ["rule_booking_checkin_msg", "Rule 1: After booking confirmed", "Auto send check-in instructions + Google Map link"],
  ["rule_checkout_cleaning_task", "Rule 2: After checkout", "Auto create Cleaning Task for cleaner"],
  ["rule_pre_checkin_otp", "Rule 3: 1 day before check-in", "Auto send reminder + OTP for smart lock"],
  ["rule_checkout_review_request", "Rule 4: After checkout", "Auto send Review Request to guest"],
  ["auto_reply_after_10pm", "Night Auto-Reply (After 10 PM)", "Auto-send \"We will reply tomorrow morning\""],
];

export default function ManagerAutomation() {
  const [rules, setRules] = useState<Rules>({
    rule_booking_checkin_msg: true,
    rule_checkout_cleaning_task: true,
    rule_pre_checkin_otp: true,
    rule_checkout_review_request: true,
    auto_reply_after_10pm: true,
  });
  const [tasks, setTasks] = useState<CleaningTask[]>([]);
  const [properties, setProperties] = useState<Listing[]>([]);
  const [form, setForm] = useState({ listing_id: "", cleaner_name: "", cleaner_phone: "" });
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    try {
      const [r, t, st] = await Promise.all([
        api<Rules>("/manager/automation"),
        api<CleaningTask[]>("/manager/cleaning-tasks"),
        api<{ properties: Listing[] }>("/manager/stats"),
      ]);
      setRules(r);
      setTasks(t);
      setProperties(st.properties);
      if (!form.listing_id && st.properties.length) {
        setForm((f) => ({ ...f, listing_id: String(st.properties[0].id) }));
      }
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleRule = async (key: keyof Rules) => {
    const next = { ...rules, [key]: !rules[key] };
    setRules(next);
    try {
      await api("/manager/automation", { body: next });
      setMsg("Automation rules saved.");
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const addTask = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api("/manager/cleaning-tasks", {
        body: {
          listing_id: Number(form.listing_id),
          cleaner_name: form.cleaner_name,
          cleaner_phone: form.cleaner_phone,
          status: "todo",
        },
      });
      setForm({ ...form, cleaner_name: "", cleaner_phone: "" });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const moveTask = async (id: number, status: "todo" | "in_progress" | "done") => {
    try {
      await api(`/manager/cleaning-tasks/${id}`, { method: "PATCH", body: { status } });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <ManagerNav title="Automation & Cleaning Board">
      {error && <p role="alert" className="mb-3 text-sm text-coral-dark">{error}</p>}
      {msg && <p className="mb-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">{msg}</p>}

      <section className="card mb-6 space-y-3">
        <h2 className="text-xl font-bold text-forest">Automation Rules</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {RULE_LABELS.map(([key, title, desc]) => (
            <label key={key} className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-sand p-3 hover:bg-cream/50">
              <div>
                <p className="font-bold text-sm">{title}</p>
                <p className="text-xs text-ink/70">{desc}</p>
              </div>
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-forest"
                checked={rules[key]}
                onChange={() => toggleRule(key)}
              />
            </label>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-forest">Cleaning Task Board</h2>
          <form onSubmit={addTask} className="flex flex-wrap gap-2">
            <select
              className="input w-48"
              value={form.listing_id}
              onChange={(e) => setForm({ ...form, listing_id: e.target.value })}
              required
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
            <input
              className="input w-36"
              placeholder="Cleaner name"
              value={form.cleaner_name}
              onChange={(e) => setForm({ ...form, cleaner_name: e.target.value })}
              required
            />
            <input
              className="input w-36"
              placeholder="Cleaner phone"
              value={form.cleaner_phone}
              onChange={(e) => setForm({ ...form, cleaner_phone: e.target.value })}
              required
            />
            <button className="btn">+ Assign Task</button>
          </form>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {(
            [
              ["todo", "To Do", "bg-amber-50 border-amber-200"],
              ["in_progress", "In Progress", "bg-blue-50 border-blue-200"],
              ["done", "Done", "bg-green-50 border-green-200"],
            ] as const
          ).map(([col, title, cls]) => (
            <div key={col} className={`rounded-2xl border p-3 ${cls}`}>
              <h3 className="mb-3 font-bold text-sm text-forest">{title} ({tasks.filter((t) => t.status === col).length})</h3>
              <div className="space-y-2">
                {tasks.filter((t) => t.status === col).map((t) => (
                  <div key={t.id} className="card space-y-2 !p-3 text-xs">
                    <p className="font-bold text-sm">{t.listing_title}</p>
                    <p className="text-ink/70">{t.cleaner_name} · {t.cleaner_phone}</p>
                    <div className="flex gap-1 pt-1">
                      {col !== "todo" && <button className="btn-ghost !px-2 !py-1 text-[11px]" onClick={() => moveTask(t.id, "todo")}>To Do</button>}
                      {col !== "in_progress" && <button className="btn-ghost !px-2 !py-1 text-[11px]" onClick={() => moveTask(t.id, "in_progress")}>In Progress</button>}
                      {col !== "done" && <button className="btn !px-2 !py-1 text-[11px]" onClick={() => moveTask(t.id, "done")}>Done ✓</button>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </ManagerNav>
  );
}
