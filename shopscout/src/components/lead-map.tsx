"use client";

import { AdvancedMarker, APIProvider, Map } from "@vis.gl/react-google-maps";

/** Small Google Map for one place. Google's logo and attribution stay visible. */
export function LeadMap({ mapsKey, mapId, location, title }: { mapsKey: string; mapId: string; location: { lat: number; lng: number }; title: string }) {
  return (
    <APIProvider apiKey={mapsKey}>
      <Map mapId={mapId || "DEMO_MAP_ID"} defaultCenter={location} defaultZoom={16} gestureHandling="cooperative" className="h-full w-full">
        <AdvancedMarker position={location} title={title} />
      </Map>
    </APIProvider>
  );
}
