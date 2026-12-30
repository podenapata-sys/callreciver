import { LeadMap } from "@/components/lead-map";
import { UsageSync } from "@/components/usage-sync";
import { loadLeadDetails } from "@/lib/lead-details";
import { detailsSetup } from "@/lib/scout-service";
import type { Store } from "@/lib/store/types";
import { classifyWebsite, WEBSITE_STATE_LABEL } from "@/lib/website-state";

/** Live Google details. Fetched on every open, shown, never saved. */
export async function GoogleDetails({ placeId, store }: { placeId: string; store: Store }) {
  const setup = detailsSetup();
  const mapsKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "").trim();
  const mapId = (process.env.NEXT_PUBLIC_GOOGLE_MAP_ID ?? "").trim();

  // Google rule: without a Google Map, Places data needs Google's logo; we always show it on a map.
  if (!setup.sample && !mapsKey) {
    return <Note>Set NEXT_PUBLIC_GOOGLE_MAPS_KEY to see live Google details. No request was made.</Note>;
  }

  const res = await loadLeadDetails(placeId, { store, ...setup });

  if (res.kind === "skipped") return <Note>{res.reason}</Note>;
  if (res.kind === "blocked") {
    return (
      <>
        <UsageSync used={res.used} />
        <Note tone="red">Monthly Places limit reached ({res.used} / {res.limit}). Live details are paused until next month.</Note>
      </>
    );
  }
  if (res.kind === "not_found") {
    return (
      <>
        <UsageSync used={res.used} />
        <Note tone="red">Google no longer has this place. It may have closed or moved.</Note>
      </>
    );
  }
  if (res.kind === "error") {
    return (
      <>
        <UsageSync used={res.used} />
        <Note tone="red">{res.message}</Note>
      </>
    );
  }

  const d = res.details;
  const state = classifyWebsite(d.websiteUri);
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <UsageSync used={res.used} />
      <dl className="grid flex-1 grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1.5 text-sm">
        <dt className="text-muted">Name</dt>
        <dd className="font-medium">{d.name}</dd>
        <dt className="text-muted">Address</dt>
        <dd>{d.address || "—"}</dd>
        <dt className="text-muted">Phone</dt>
        <dd>{d.phone ? <a className="text-accent underline" href={`tel:${(d.internationalPhone ?? d.phone).replace(/\s/g, "")}`}>{d.phone}</a> : "—"}</dd>
        <dt className="text-muted">Website</dt>
        <dd>
          {d.websiteUri ? (
            <a className="break-all text-accent underline" href={d.websiteUri} target="_blank" rel="noopener noreferrer">
              {d.websiteUri}
            </a>
          ) : (
            "None"
          )}{" "}
          <span className="whitespace-nowrap text-xs text-muted">({WEBSITE_STATE_LABEL[state]} now)</span>
        </dd>
        <dt className="text-muted">Status</dt>
        <dd>{d.businessStatus === "OPERATIONAL" ? "Open" : d.businessStatus.replace(/_/g, " ").toLowerCase()}</dd>
        {d.mapsUri && (
          <>
            <dt className="text-muted">Google Maps</dt>
            <dd>
              <a className="text-accent underline" href={d.mapsUri} target="_blank" rel="noopener noreferrer">
                Open listing
              </a>
            </dd>
          </>
        )}
      </dl>
      {d.location && mapsKey && (
        <div className="h-48 overflow-hidden rounded-md border border-line sm:h-auto sm:w-64">
          <LeadMap mapsKey={mapsKey} mapId={mapId} location={d.location} title={d.name} />
        </div>
      )}
      {setup.sample && <p className="text-xs text-muted sm:hidden">Sample data, not from Google.</p>}
    </div>
  );
}

function Note({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "red" }) {
  return <p className={`text-sm ${tone === "red" ? "text-red-700" : "text-muted"}`}>{children}</p>;
}
