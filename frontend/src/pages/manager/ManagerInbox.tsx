import { FormEvent, useEffect, useState } from "react";
import ManagerNav from "../../components/ManagerNav";
import { api } from "../../lib/api";

interface MsgItem {
  id: number;
  sender_id: number;
  is_manager: boolean;
  channel: string;
  is_read: boolean;
  message: string;
  created_at: string;
}

interface Thread {
  booking_id: number;
  listing_id: number;
  listing_title: string;
  guest_name: string;
  check_in: string;
  check_out: string;
  channel: string;
  unread_count: number;
  pending_reply: boolean;
  last_message: string;
  last_message_at: string;
  messages: MsgItem[];
}

const QUICK_REPLIES = [
  "Check-in time is 12 PM",
  "WiFi password is GharStay@2026",
  "Thanks for booking",
];

const CHANNEL_BADGE: Record<string, string> = {
  gharstay: "bg-coral/15 text-coral-dark",
  airbnb: "bg-rose-100 text-rose-800",
  booking: "bg-blue-100 text-blue-800",
};

export default function ManagerInbox() {
  const [filter, setFilter] = useState<"all" | "unread" | "pending_reply">("all");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [autoReply10pm, setAutoReply10pm] = useState(true);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async (f = filter) => {
    try {
      const res = await api<{ threads: Thread[]; auto_reply_after_10pm: boolean }>(`/manager/inbox?filter=${f}`);
      setThreads(res.threads);
      setAutoReply10pm(res.auto_reply_after_10pm);
      if (res.threads.length && !res.threads.some((t) => t.booking_id === activeId)) {
        setActiveId(res.threads[0].booking_id);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    load(filter);
  }, [filter]);

  const active = threads.find((t) => t.booking_id === activeId) || null;

  const sendReply = async (msgText: string) => {
    if (!active || !msgText.trim()) return;
    setBusy(true);
    try {
      await api(`/manager/inbox/${active.booking_id}/reply`, { body: { message: msgText } });
      setText("");
      await load(filter);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const simulateNightMsg = async () => {
    if (!active) return;
    setBusy(true);
    try {
      await api(`/manager/inbox/${active.booking_id}/simulate-guest-message?after_10pm=true`, {
        body: { message: "Hi, is late check-in available tonight?" },
      });
      await load(filter);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ManagerNav title="Unified Inbox">
      {error && <p role="alert" className="mb-3 text-sm text-coral-dark">{error}</p>}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {(
            [
              ["all", "All"],
              ["unread", "Unread"],
              ["pending_reply", "Pending Reply"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} className={filter === k ? "btn !py-1.5 text-xs" : "btn-ghost !py-1.5 text-xs"} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
        <span className="badge bg-sand text-forest">
          Auto-Reply after 10 PM: {autoReply10pm ? "ON (\"We will reply tomorrow morning\")" : "OFF"}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        <div className="card max-h-[600px] space-y-2 overflow-y-auto">
          {!threads.length && <p className="p-4 text-sm text-ink/60">No messages match this filter.</p>}
          {threads.map((t) => (
            <button
              key={t.booking_id}
              onClick={() => setActiveId(t.booking_id)}
              className={`w-full rounded-xl border p-3 text-left transition ${
                t.booking_id === activeId ? "border-forest bg-cream" : "border-sand hover:bg-cream/50"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-sm">{t.guest_name}</span>
                <span className={`badge uppercase ${CHANNEL_BADGE[t.channel] || "bg-sand"}`}>{t.channel}</span>
              </div>
              <p className="text-xs font-semibold text-forest">{t.listing_title}</p>
              <p className="mt-1 truncate text-xs text-ink/70">{t.last_message}</p>
              {t.unread_count > 0 && <span className="badge mt-1 bg-coral-dark text-white">{t.unread_count} unread</span>}
            </button>
          ))}
        </div>

        <div className="card flex min-h-[480px] flex-col justify-between">
          {active ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sand pb-3">
                <div>
                  <h2 className="font-bold text-forest">{active.guest_name} · {active.listing_title}</h2>
                  <p className="text-xs text-ink/60">{active.check_in} → {active.check_out} · Channel: {active.channel.toUpperCase()}</p>
                </div>
                <button type="button" className="btn-ghost !py-1 text-xs" onClick={simulateNightMsg} disabled={busy}>
                  Simulate Guest Msg (After 10 PM)
                </button>
              </div>

              <div className="my-3 flex-1 space-y-2 overflow-y-auto">
                {active.messages.map((m) => (
                  <div key={m.id} className={`flex ${m.is_manager ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${m.is_manager ? "bg-forest text-cream" : "bg-sand/60 text-ink"}`}>
                      <p>{m.message}</p>
                      <p className="mt-1 text-[10px] opacity-60">{m.created_at.slice(0, 16).replace("T", " ")}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2 border-t border-sand pt-3">
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_REPLIES.map((qr) => (
                    <button key={qr} type="button" onClick={() => sendReply(qr)} disabled={busy} className="rounded-full border border-forest/30 bg-cream px-3 py-1 text-xs font-medium text-forest hover:bg-sand">
                      ⚡ {qr}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e: FormEvent) => { e.preventDefault(); sendReply(text); }}
                  className="flex gap-2"
                >
                  <input
                    className="input flex-1"
                    placeholder="Type your reply..."
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                  <button className="btn" disabled={busy || !text.trim()}>Send</button>
                </form>
              </div>
            </>
          ) : (
            <p className="m-auto text-sm text-ink/60">Select a conversation to view messages.</p>
          )}
        </div>
      </div>
    </ManagerNav>
  );
}
