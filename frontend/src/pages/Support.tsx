import { FormEvent, useEffect, useState } from "react";
import { api, uploadPhoto } from "../lib/api";
import { useApp } from "../lib/app";

interface Ticket {
  id: number;
  ticket_code: string;
  category: string;
  subject: string;
  description: string;
  status: string;
  admin_notes: string;
  attachments: string[];
  created_at: string;
}

interface TicketMsg {
  id: number;
  sender_name: string;
  sender_role: string;
  message: string;
  created_at: string;
}

const GUEST_CATS = ["Incorrect property information", "Poor room conditions", "Host misconduct", "Booking problems", "Payment problems", "Refund problems", "Safety concerns", "Other issues"];
const HOST_CATS = ["Guest misconduct", "Property damage", "Payment issues", "Fraudulent bookings", "Platform issues", "Other issues"];

export default function Support() {
  const { user } = useApp();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [active, setActive] = useState<Ticket | null>(null);
  const [msgs, setMsgs] = useState<TicketMsg[]>([]);
  const [reply, setReply] = useState("");
  const [form, setForm] = useState({ category: "", booking_id: "", subject: "", description: "" });
  const [attachments, setAttachments] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const cats = user?.role === "host" ? HOST_CATS : GUEST_CATS;

  const load = () => api<Ticket[]>("/support/tickets").then(setTickets).catch((e) => setError(e.message));
  useEffect(() => {
    setForm((f) => ({ ...f, category: cats[0] }));
    load();
  }, [user?.role]);

  useEffect(() => {
    if (!active) return;
    api<TicketMsg[]>(`/support/tickets/${active.id}/messages`).then(setMsgs).catch(() => {});
  }, [active?.id]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setMsg("");
    try {
      const created = await api<Ticket>("/support/tickets", {
        body: {
          category: form.category || cats[0],
          booking_id: form.booking_id ? Number(form.booking_id) : null,
          subject: form.subject,
          description: form.description,
          attachments,
        },
      });
      setMsg(`Ticket ${created.ticket_code} created!`);
      setForm({ category: cats[0], booking_id: "", subject: "", description: "" });
      setAttachments([]);
      load();
      setActive(created);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const sendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!active || !reply.trim()) return;
    await api(`/support/tickets/${active.id}/messages`, { body: { message: reply } });
    setReply("");
    api<TicketMsg[]>(`/support/tickets/${active.id}/messages`).then(setMsgs);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-bold text-forest">Support &amp; Complaints</h1>
      {msg && <p className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{msg}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-coral-dark">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <form onSubmit={submit} className="card h-fit space-y-3">
          <h2 className="text-lg font-bold text-forest">Raise a Complaint / Ticket</h2>
          <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {cats.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input className="input" type="number" placeholder="Related Booking ID (optional)" value={form.booking_id} onChange={(e) => setForm({ ...form, booking_id: e.target.value })} />
          <input className="input" placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required minLength={3} />
          <textarea className="input" rows={4} placeholder="Detailed description..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required minLength={10} />
          <label className="block text-xs font-bold">
            Evidence Photos (optional, under 5 MB)
            <input type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block font-normal" onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) uploadPhoto(file).then((u) => setAttachments((p) => [...p, u].slice(0, 5))).catch((err) => setError(err.message));
            }} />
          </label>
          {attachments.length > 0 && <p className="text-xs text-forest">{attachments.length} attachment(s) added</p>}
          <button className="btn w-full">Submit Ticket</button>
        </form>

        <div className="space-y-4">
          <div className="card space-y-2">
            <h2 className="text-lg font-bold text-forest">My Tickets ({tickets.length})</h2>
            {!tickets.length && <p className="text-sm text-ink/60">No support tickets yet.</p>}
            {tickets.map((t) => (
              <button
                key={t.id}
                onClick={() => setActive(t)}
                className={`w-full rounded-xl border p-3 text-left text-sm transition ${active?.id === t.id ? "border-forest bg-cream" : "border-sand hover:bg-cream/50"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <b className="font-mono text-xs text-forest">{t.ticket_code}</b>
                  <span className="badge bg-sand text-ink">{t.status}</span>
                </div>
                <p className="mt-1 font-bold">{t.subject}</p>
                <p className="text-xs text-ink/60">{t.category}</p>
              </button>
            ))}
          </div>

          {active && (
            <div className="card space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-forest">{active.ticket_code}: {active.subject}</h3>
                <span className="badge bg-sand">{active.status}</span>
              </div>
              <p className="text-sm">{active.description}</p>
              {active.admin_notes && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900"><b>Resolution Notes:</b> {active.admin_notes}</p>}
              <div className="max-h-48 space-y-2 overflow-y-auto border-t border-sand pt-2 text-xs">
                {msgs.map((m) => (
                  <div key={m.id} className="rounded-lg bg-cream p-2">
                    <p className="font-bold">{m.sender_name} ({m.sender_role})</p>
                    <p>{m.message}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={sendReply} className="flex gap-2">
                <input className="input flex-1" placeholder="Add a follow-up message..." value={reply} onChange={(e) => setReply(e.target.value)} />
                <button className="btn">Send</button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
