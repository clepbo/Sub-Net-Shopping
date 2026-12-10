"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { Circle, CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import type { LatLngBoundsExpression } from "leaflet";
import { TILE_ATTRIBUTION, TILE_URL, type MapPoint } from "./leaflet-map";

export type Me = { lat: number; lng: number; accuracy?: number };

function Fit({ points, path, fitKey }: { points: MapPoint[]; path: [number, number][]; fitKey: string }) {
  const map = useMap();
  useEffect(() => {
    const all: [number, number][] = [...points.map((p) => [p.lat, p.lng] as [number, number]), ...path];
    if (all.length === 1) map.setView(all[0], 15);
    else if (all.length > 1) map.fitBounds(all as LatLngBoundsExpression, { padding: [36, 36] });
    // Refit only when asked to (new route, new set of places).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, map]);
  return null;
}

function Follow({ me, follow, onUserMove }: { me: Me | null; follow: boolean; onUserMove: () => void }) {
  const map = useMap();
  const programmatic = useRef(false);
  useMapEvents({
    dragstart: () => {
      if (!programmatic.current) onUserMove();
    },
  });
  useEffect(() => {
    if (!follow || !me) return;
    programmatic.current = true;
    map.setView([me.lat, me.lng], Math.max(map.getZoom(), 16), { animate: true });
    const t = setTimeout(() => (programmatic.current = false), 400);
    return () => clearTimeout(t);
  }, [follow, me, map]);
  return null;
}

/** Keeps Leaflet's size right when the container grows (full screen). */
function Resize({ sizeKey }: { sizeKey: string }) {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 50);
    return () => clearTimeout(t);
  }, [sizeKey, map]);
  return null;
}

/** A map with a route line, place markers and the traveller's live position. */
export default function RouteMap({
  points,
  path,
  me,
  follow,
  onUserMove,
  fitKey,
  sizeKey,
  className,
}: {
  points: MapPoint[];
  path: [number, number][];
  me: Me | null;
  follow: boolean;
  onUserMove: () => void;
  fitKey: string;
  sizeKey: string;
  className?: string;
}) {
  const start = points[0] ?? me ?? { lat: 6.335, lng: 5.6037 };
  return (
    <MapContainer center={[start.lat, start.lng]} zoom={14} scrollWheelZoom={false} className={className} style={{ zIndex: 0 }}>
      <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} />
      {path.length > 1 && (
        <>
          <Polyline positions={path} pathOptions={{ color: "#003b3f", weight: 9, opacity: 0.35 }} />
          <Polyline positions={path} pathOptions={{ color: "#0d7d82", weight: 5, opacity: 1 }} />
        </>
      )}
      {points.map((p) => (
        <CircleMarker key={p.label} center={[p.lat, p.lng]} radius={9} pathOptions={{ color: "#fff", weight: 3, fillColor: p.color, fillOpacity: 1 }}>
          <Tooltip permanent direction="top" offset={[0, -8]}>
            {p.label}
          </Tooltip>
        </CircleMarker>
      ))}
      {me && (
        <>
          {me.accuracy && me.accuracy < 300 && (
            <Circle center={[me.lat, me.lng]} radius={me.accuracy} pathOptions={{ color: "#2563eb", weight: 0, fillOpacity: 0.12 }} />
          )}
          <CircleMarker center={[me.lat, me.lng]} radius={8} pathOptions={{ color: "#fff", weight: 3, fillColor: "#2563eb", fillOpacity: 1 }}>
            <Tooltip direction="top" offset={[0, -8]}>
              You
            </Tooltip>
          </CircleMarker>
        </>
      )}
      <Fit points={points} path={path} fitKey={fitKey} />
      <Follow me={me} follow={follow} onUserMove={onUserMove} />
      <Resize sizeKey={sizeKey} />
    </MapContainer>
  );
}
