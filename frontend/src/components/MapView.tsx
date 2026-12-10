import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { inr } from "../lib/api";
import type { Listing, Place } from "../lib/types";

interface Props {
  listings?: Listing[];
  places?: Place[];
  picked?: [number, number] | null;
  onPick?: (lat: number, lng: number) => void;
  zoom?: number;
  className?: string;
}

const INDIA: [number, number] = [22.5, 80];

/** OpenStreetMap + Leaflet. Public listings get a 500 m circle; linked places get Cultural/Tourist markers. */
export default function MapView({ listings = [], places = [], picked, onPick, zoom, className = "h-96" }: Props) {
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

  const key = listings.map((l) => `${l.id}:${l.latitude}`).join(",") + "|" + places.map((p) => p.id).join(",");
  useEffect(() => {
    const m = map.current!, group = layer.current!;
    group.clearLayers();
    const bounds: [number, number][] = [];

    for (const l of listings) {
      const at: [number, number] = [l.latitude, l.longitude];
      bounds.push(at);
      if (!l.exact_location) L.circle(at, { radius: 500, color: "#FF5A5F", fillOpacity: 0.15 }).addTo(group);
      const popup = document.createElement("button");
      popup.textContent = `${l.title}, ${l.city} · ${inr(l.price_per_night)}`;
      popup.style.cssText = "font-weight:700;color:#14463a;text-decoration:underline";
      popup.onclick = () => navigate(`/listing/${l.id}`);
      L.marker(at, { title: l.title, icon: L.divIcon({ className: "price-pin", html: inr(l.price_per_night) }) })
        .bindPopup(popup).addTo(group);
    }

    for (const p of places) {
      const at: [number, number] = [p.latitude, p.longitude];
      bounds.push(at);
      const isCultural = p.category === "Cultural";
      const badgeColor = isCultural ? "#6d28d9" : "#0f766e";
      const iconHtml = `<span style="background:${badgeColor};color:#fff;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgb(0 0 0 /.25)">${isCultural ? "🛕" : "🏞️"} ${p.name}</span>`;
      const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`;
      const osm = `https://www.openstreetmap.org/directions?to=${p.latitude}%2C${p.longitude}`;
      const popupHtml = `
        <div style="min-width:180px;font-size:12px">
          <div style="font-weight:700;color:#14463a;margin-bottom:2px">${p.name}</div>
          <div style="color:#555;margin-bottom:4px">${p.category} · ${p.subcategory}${p.distance_km !== undefined ? ` · ${p.distance_km} km` : ""}</div>
          ${p.description ? `<div style="margin-bottom:4px">${p.description}</div>` : ""}
          <div style="display:flex;gap:8px">
            <a href="${gmaps}" target="_blank" rel="noopener noreferrer" style="color:#d93f45;font-weight:600;text-decoration:underline">Google Maps</a>
            <a href="${osm}" target="_blank" rel="noopener noreferrer" style="color:#14463a;font-weight:600;text-decoration:underline">OSM Directions</a>
          </div>
        </div>
      `;
      L.marker(at, {
        title: p.name,
        icon: L.divIcon({ className: "", html: iconHtml }),
      }).bindPopup(popupHtml).addTo(group);
    }

    if (listings.length === 1 && places.length === 0) m.setView([listings[0].latitude, listings[0].longitude], zoom ?? 14);
    else if (bounds.length >= 1) m.fitBounds(L.latLngBounds(bounds), { padding: [35, 35], maxZoom: 13 });
    else if (!onPick) m.setView(INDIA, 4);
  }, [key]);

  useEffect(() => {
    if (!onPick || !picked) return;
    const group = layer.current!;
    group.clearLayers();
    L.marker(picked).addTo(group);
    map.current!.setView(picked, Math.max(map.current!.getZoom(), 13));
  }, [picked?.[0], picked?.[1]]);

  return <div ref={el} className={`w-full overflow-hidden rounded-2xl border border-sand ${className}`} aria-label="Map" />;
}
