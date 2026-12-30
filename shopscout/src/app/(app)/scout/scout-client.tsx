"use client";

import { useMemo, useState, useTransition } from "react";
import { ResultsMap } from "@/components/results-map";
import { STATE_STYLE } from "@/components/state-style";
import { useUsage } from "@/components/usage";
import type { ScoutResult } from "@/lib/search";
import { lacksWebsite, WEBSITE_STATE_LABEL } from "@/lib/website-state";
import { saveLeadAction, searchAction, type SearchActionResult } from "./actions";

type Props = { mapsKey: string; mapId: string; sample: boolean };
type Done = Extract<SearchActionResult, { ok: true }>;

export function ScoutClient({ mapsKey, mapId, sample }: Props) {
  const { used, limit, setUsed } = useUsage();
  const blocked = used >= limit;

  const [niche, setNiche] = useState("");
  const [city, setCity] = useState("");
  const [search, setSearch] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noWebsiteOnly, setNoWebsiteOnly] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [pending, startSearch] = useTransition();

  const results = useMemo(() => search?.results ?? [], [search]);
  const shown = useMemo(
    () => (noWebsiteOnly ? results.filter((r) => lacksWebsite(r.websiteState)) : results),
    [results, noWebsiteOnly],
  );

  function onSearch(e: React.FormEvent) {
    e.preventDefault();
    if (blocked) return;
    setError(null);
    startSearch(async () => {
      const res = await searchAction({ niche, city });
      if (typeof res.usage === "number") setUsed(res.usage);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSearch(res);
      setSelectedId(null);
    });
  }

  async function onSave(r: ScoutResult) {
    if (!search) return;
    setSaving(r.placeId);
    const res = await saveLeadAction({
      placeId: r.placeId,
      niche: search.niche,
      city: search.city,
      websiteState: r.websiteState,
    });
    setSaving(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSearch((s) =>
      s ? { ...s, results: s.results.map((x) => (x.placeId === r.placeId ? { ...x, saved: true } : x)) } : s,
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={onSearch} className="flex flex-col gap-2 rounded-lg border border-line bg-white p-3 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1 text-xs font-medium text-muted">
          Niche
          <input
            value={niche}
            onChange={(e) => setNiche(e.target.value)}
            placeholder="dentist"
            required
            minLength={2}
            maxLength={80}
            className="rounded-md border border-line px-3 py-2 text-sm text-ink"
          />
        </label>
        <label className="flex flex-1 flex-col gap-1 text-xs font-medium text-muted">
          City
          <input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Dhaka"
            required
            minLength={2}
            maxLength={80}
            className="rounded-md border border-line px-3 py-2 text-sm text-ink"
          />
        </label>
        <button
          type="submit"
          disabled={pending || blocked}
          className="rounded-md bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? "Searching…" : "Search"}
        </button>
      </form>

      {blocked && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Monthly limit reached ({used} / {limit} requests). Searching is blocked until next month, or raise
          MONTHLY_SEARCH_LIMIT.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-label="Map" className="h-72 overflow-hidden rounded-lg border border-line bg-white sm:h-96 lg:h-[calc(100vh-11rem)]">
          <ResultsMap results={shown} selectedId={selectedId} onSelect={setSelectedId} mapsKey={mapsKey} mapId={mapId} />
        </section>

        <section aria-label="Results" className="flex min-h-0 flex-col rounded-lg border border-line bg-white lg:h-[calc(100vh-11rem)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={noWebsiteOnly}
                onChange={(e) => setNoWebsiteOnly(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              No website
            </label>
            <span className="text-xs text-muted" aria-live="polite">
              {search ? `${shown.length} shown of ${results.length}` : "No search yet"}
            </span>
          </div>

          {search && (
            <p className="border-b border-line px-3 py-1.5 text-xs text-muted">
              {search.pagesFetched} page{search.pagesFetched === 1 ? "" : "s"} fetched
              {search.skippedClosed > 0 && ` · ${search.skippedClosed} permanently closed skipped`}
              {search.incomplete && " · stopped early: monthly limit reached"}
              {sample && " · sample data"}
            </p>
          )}

          <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
            {shown.map((r) => {
              const s = STATE_STYLE[r.websiteState];
              const selected = r.placeId === selectedId;
              return (
                <li key={r.placeId} className={`flex items-start gap-3 px-3 py-2.5 ${selected ? "bg-accent-soft/50" : ""}`}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(r.placeId)}
                    className="min-w-0 flex-1 text-left"
                    aria-pressed={selected}
                  >
                    <div className="truncate text-sm font-semibold">{r.name}</div>
                    <div className="truncate text-xs text-muted">{r.address}</div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ${s.badge}`}>
                        {WEBSITE_STATE_LABEL[r.websiteState]}
                      </span>
                      {r.temporarilyClosed && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200">
                          Temporarily closed
                        </span>
                      )}
                    </div>
                  </button>
                  {r.saved ? (
                    <span className="shrink-0 rounded-md bg-canvas px-2.5 py-1.5 text-xs font-semibold text-muted">Saved ✓</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSave(r)}
                      disabled={saving === r.placeId}
                      className="shrink-0 rounded-md border border-accent px-2.5 py-1.5 text-xs font-semibold text-accent hover:bg-accent-soft disabled:opacity-50"
                    >
                      {saving === r.placeId ? "Saving…" : "Save lead"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          {search && shown.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted">
              {results.length === 0 ? "No businesses found." : "Every result has a website. Untick “No website” to see them."}
            </p>
          )}

          {mapsKey && !sample && (
            <p className="border-t border-line px-3 py-1.5 text-[11px] text-muted">Business data from Google Maps.</p>
          )}
        </section>
      </div>
    </div>
  );
}
