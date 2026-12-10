import { useEffect, useState } from "react";
import { api, inr } from "../lib/api";

interface TicketData {
  ticket_code: string;
  booking_id: number;
  guest_name: string;
  property_name: string;
  property_address: string;
  room_type: string;
  rooms: number;
  guests: number;
  check_in: string;
  check_out: string;
  total_price: number;
  status: string;
  host_name: string | null;
  host_phone: string | null;
  qr_svg: string;
}

export default function BookingTicketModal({ bookingId, onClose }: { bookingId: number; onClose: () => void }) {
  const [ticket, setTicket] = useState<TicketData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<TicketData>(`/bookings/${bookingId}/ticket`)
      .then(setTicket)
      .catch((e) => setError(e.message));
  }, [bookingId]);

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-3xl bg-cream p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xl font-bold text-forest">GharStay Booking Ticket</h2>
          <button onClick={onClose} aria-label="Close" className="text-2xl leading-none">×</button>
        </div>
        {error && <p className="text-sm text-coral-dark">{error}</p>}
        {!ticket && !error && <p className="py-8 text-center text-sm">Generating ticket…</p>}
        {ticket && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-col items-center rounded-2xl border border-sand bg-white p-4">
              <div className="h-36 w-36 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: ticket.qr_svg }} />
              <p className="mt-2 font-mono text-xs font-bold text-forest">{ticket.ticket_code}</p>
            </div>
            <div className="rounded-2xl border border-sand bg-white p-4 space-y-1 text-xs">
              <p className="text-sm font-bold text-forest">{ticket.property_name}</p>
              <p className="text-ink/70">{ticket.property_address}</p>
              <div className="grid grid-cols-2 gap-1 pt-2">
                <span><b>Guest:</b> {ticket.guest_name}</span>
                <span><b>Status:</b> <span className="uppercase">{ticket.status}</span></span>
                <span><b>Room:</b> {ticket.room_type} × {ticket.rooms}</span>
                <span><b>Guests:</b> {ticket.guests}</span>
                <span><b>Check-in:</b> {ticket.check_in}</span>
                <span><b>Check-out:</b> {ticket.check_out}</span>
                <span><b>Total Paid:</b> {inr(ticket.total_price)}</span>
                {ticket.host_phone && <span><b>Host:</b> {ticket.host_name} (+91 {ticket.host_phone})</span>}
              </div>
            </div>
            <button className="btn w-full" onClick={() => window.print()}>Print / Save Ticket</button>
          </div>
        )}
      </div>
    </div>
  );
}
