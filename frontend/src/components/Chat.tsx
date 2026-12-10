import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { useApp } from "../lib/app";

interface Msg { id: number; sender_id: number; message: string }

export default function Chat({ bookingId, title, onClose }: { bookingId: number; title: string; onClose: () => void }) {
  const { user } = useApp();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const load = () => api<Msg[]>(`/bookings/${bookingId}/messages`).then(setMessages).catch((e) => setError(e.message));

  useEffect(() => {
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [bookingId]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages.length]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      await api(`/bookings/${bookingId}/messages`, { body: { message: text } });
      setText(""); setError(""); load();
    } catch (err) { setError((err as Error).message); }
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[1500] mx-auto flex h-[28rem] max-w-md flex-col rounded-t-3xl border border-sand bg-white shadow-2xl sm:right-4 sm:left-auto">
      <div className="flex items-center justify-between border-b border-sand px-4 py-3">
        <b className="truncate text-forest">{title}</b>
        <button onClick={onClose} aria-label="Close chat" className="text-2xl leading-none">×</button>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {!messages.length && <p className="text-center text-sm text-ink/50">Say namaste 🙏</p>}
        {messages.map((m) => (
          <p key={m.id} className={`w-fit max-w-[80%] rounded-2xl px-3 py-2 text-sm break-words ${m.sender_id === user?.id ? "ml-auto bg-forest text-white" : "bg-sand"}`}>{m.message}</p>
        ))}
        <div ref={end} />
      </div>
      {error && <p className="px-3 text-xs text-coral-dark">{error}</p>}
      <form onSubmit={send} className="flex gap-2 p-3">
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" maxLength={1000} />
        <button className="btn">Send</button>
      </form>
    </div>
  );
}
