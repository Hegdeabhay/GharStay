import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { inr } from "../lib/api";
import type { Listing } from "../lib/types";

interface Props {
  listings?: Listing[];
  picked?: [number, number] | null;
  onPick?: (lat: number, lng: number) => void;
  zoom?: number;
  className?: string;
}

const INDIA: [number, number] = [22.5, 80];

/** OpenStreetMap + Leaflet. Public listings get a 500 m circle instead of an exact pin. */
export default function MapView({ listings = [], picked, onPick, zoom, className = "h-96" }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>();
  const layer = useRef<L.LayerGroup>();
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const navigate = useNavigate();

  useEffect(() => {
    const m = L.map(el.current!, { scrollWheelZoom: false }).setView(INDIA, 4);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(m);
    m.on("click", (e) => pickRef.current?.(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)));
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    return () => { m.remove(); };
  }, []);

  const key = listings.map((l) => `${l.id}:${l.latitude}`).join(",");
  useEffect(() => {
    const m = map.current!, group = layer.current!;
    group.clearLayers();
    for (const l of listings) {
      const at: [number, number] = [l.latitude, l.longitude];
      if (!l.exact_location) L.circle(at, { radius: 500, color: "#FF5A5F", fillOpacity: 0.15 }).addTo(group);
      const popup = document.createElement("button");
      popup.textContent = `${l.title}, ${l.city} · ${inr(l.price_per_night)}`;
      popup.style.cssText = "font-weight:700;color:#14463a;text-decoration:underline";
      popup.onclick = () => navigate(`/listing/${l.id}`);
      L.marker(at, { title: l.title, icon: L.divIcon({ className: "price-pin", html: inr(l.price_per_night) }) })
        .bindPopup(popup).addTo(group);
    }
    if (listings.length === 1) m.setView([listings[0].latitude, listings[0].longitude], zoom ?? 14);
    else if (listings.length > 1) m.fitBounds(L.latLngBounds(listings.map((l) => [l.latitude, l.longitude])), { padding: [30, 30], maxZoom: 12 });
    else if (!onPick) m.setView(INDIA, 4);
  }, [key]);

  useEffect(() => {
    if (!onPick || !picked) return;
    const group = layer.current!;
    group.clearLayers();
    L.circleMarker(picked, { radius: 9, color: "#14463a", fillColor: "#FF5A5F", fillOpacity: 1 }).addTo(group);
    map.current!.setView(picked, Math.max(map.current!.getZoom(), 12));
  }, [picked?.[0], picked?.[1]]);

  return <div ref={el} className={`w-full overflow-hidden rounded-2xl border border-sand ${className}`} />;
}
