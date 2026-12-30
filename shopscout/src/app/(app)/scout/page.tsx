import { sampleMode } from "@/lib/config";
import { ScoutClient } from "./scout-client";

export const metadata = { title: "Scout · ShopScout" };

export default function ScoutPage() {
  return (
    <ScoutClient
      sample={sampleMode()}
      mapsKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? ""}
      mapId={process.env.NEXT_PUBLIC_GOOGLE_MAP_ID ?? ""}
    />
  );
}
