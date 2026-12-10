import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

interface Notif {
  id: number;
  title: string;
  message: string;
  is_read: boolean;
  link: string;
  created_at: string;
}

export default function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notif[]>([]);
  const [unread, setUnread] = useState(0);

  const load = () => {
    api<{ unread_count: number; items: Notif[] }>("/notifications")
      .then((res) => {
        setUnread(res.unread_count);
        setItems(res.items);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const readAll = async () => {
    await api("/notifications/read-all", { method: "POST" }).catch(() => {});
    load();
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => { setOpen(!open); if (!open) load(); }}
        className="relative rounded-full border border-forest/20 bg-white px-2.5 py-1.5 text-sm"
        aria-label="Notifications"
      >
        🔔
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 rounded-full bg-coral-dark px-1.5 text-[10px] font-bold text-white">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-[1500] mt-2 w-80 rounded-2xl border border-sand bg-white p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between border-b border-sand pb-2">
            <b className="text-sm text-forest">Notifications</b>
            {unread > 0 && (
              <button type="button" onClick={readAll} className="text-xs text-coral-dark underline">
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto text-xs">
            {!items.length && <p className="py-4 text-center text-ink/60">No notifications yet.</p>}
            {items.map((n) => (
              <Link
                key={n.id}
                to={n.link || "/"}
                onClick={() => {
                  setOpen(false);
                  if (!n.is_read) api(`/notifications/${n.id}/read`, { method: "PATCH" }).catch(() => {});
                }}
                className={`block rounded-xl p-2 ${n.is_read ? "bg-white" : "bg-cream font-medium"}`}
              >
                <p className="font-bold text-forest">{n.title}</p>
                <p className="text-ink/75">{n.message}</p>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
