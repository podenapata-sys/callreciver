"use client";

import { useEffect } from "react";
import { AdvancedMarker, APIProvider, Map, useMap } from "@vis.gl/react-google-maps";
import type { ScoutResult } from "@/lib/search";
import { STATE_STYLE } from "./state-style";

type Props = {
  results: ScoutResult[];
  selectedId: string | null;
  onSelect: (placeId: string) => void;
  mapsKey: string;
  mapId: string;
};

/** Google Map when a Maps key is set (Google's logo and attribution stay visible); a plain sample map otherwise. */
export function ResultsMap(props: Props) {
  return props.mapsKey ? <GoogleResultsMap {...props} /> : <SampleMap {...props} />;
}

function PinLabel({ r, selected }: { r: ScoutResult; selected: boolean }) {
  const s = STATE_STYLE[r.websiteState];
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border-2 border-white px-2 py-0.5 text-[11px] font-semibold text-white shadow ${
        selected ? "scale-110 ring-2 ring-ink" : ""
      }`}
      style={{ background: s.pin }}
    >
      {s.short}
    </span>
  );
}

function GoogleResultsMap({ results, selectedId, onSelect, mapsKey, mapId }: Props) {
  const withLoc = results.filter((r) => r.location);
  return (
    <APIProvider apiKey={mapsKey}>
      <Map
        mapId={mapId || "DEMO_MAP_ID"}
        defaultCenter={{ lat: 23.78, lng: 90.41 }}
        defaultZoom={12}
        gestureHandling="greedy"
        disableDefaultUI={false}
        className="h-full w-full"
      >
        {withLoc.map((r) => (
          <AdvancedMarker
            key={r.placeId}
            position={r.location!}
            title={`${r.name} – ${STATE_STYLE[r.websiteState].short}`}
            onClick={() => onSelect(r.placeId)}
            zIndex={r.placeId === selectedId ? 1000 : undefined}
          >
            <PinLabel r={r} selected={r.placeId === selectedId} />
          </AdvancedMarker>
        ))}
        <FitBounds results={withLoc} />
      </Map>
    </APIProvider>
  );
}

/** Fits the map to the results once per search. The map never triggers a search. */
function FitBounds({ results }: { results: ScoutResult[] }) {
  const map = useMap();
  const key = results.map((r) => r.placeId).join(",");
  useEffect(() => {
    if (!map || results.length === 0) return;
    const bounds = new google.maps.LatLngBounds();
    results.forEach((r) => bounds.extend(r.location!));
    map.fitBounds(bounds, 48);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

/** Placeholder map for sample data without a Maps key. Not a Google Map. */
function SampleMap({ results, selectedId, onSelect }: Props) {
  const pts = results.filter((r) => r.location);
  const lats = pts.map((r) => r.location!.lat);
  const lngs = pts.map((r) => r.location!.lng);
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  // Keep pins inside the box and clear of the label strip at the bottom.
  const pos = (v: number, lo: number, hi: number, from: number, to: number) =>
    hi === lo ? (from + to) / 2 : from + ((v - lo) / (hi - lo)) * (to - from);

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-slate-100"
      style={{
        backgroundImage:
          "linear-gradient(#e2e8f0 1px, transparent 1px), linear-gradient(90deg, #e2e8f0 1px, transparent 1px)",
        backgroundSize: "32px 32px",
      }}
      role="img"
      aria-label="Sample map showing result pins. Use the list for details."
    >
      {pts.map((r) => (
        <button
          key={r.placeId}
          type="button"
          onClick={() => onSelect(r.placeId)}
          className={`absolute -translate-x-1/2 -translate-y-1/2 ${r.placeId === selectedId ? "z-20" : "z-10"}`}
          style={{ left: `${pos(r.location!.lng, minLng, maxLng, 10, 90)}%`, top: `${100 - pos(r.location!.lat, minLat, maxLat, 22, 92)}%` }}
          aria-label={`${r.name}, ${STATE_STYLE[r.websiteState].short}`}
        >
          <PinLabel r={r} selected={r.placeId === selectedId} />
        </button>
      ))}
      <div className="absolute bottom-2 left-2 z-30 rounded bg-white/90 px-2 py-1 text-[11px] font-medium text-muted shadow-sm">
        Sample data · not Google Maps
      </div>
      {pts.length === 0 && (
        <div className="absolute inset-0 grid place-items-center text-sm text-muted">Search to see pins</div>
      )}
    </div>
  );
}
