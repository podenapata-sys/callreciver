# ShopScout

Private, single-user tool for FutureStack Solutions: find local businesses with no website, save them as leads, and (in later milestones) build preview sites and track the sale. The product spec and rules are in [CLAUDE.md](CLAUDE.md).

**Status: Milestones 1 (Scout) and 2 (Pipeline) done.** Previews (Milestone 3) and outreach drafting (Milestone 4) are next.

## Run it (free, no keys)

Needs Node 20.9 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. With no keys set, the app runs in two free modes at once:

| Missing | What happens |
|---|---|
| `GOOGLE_PLACES_KEY` | **Sample data mode.** Any search returns the same 25 invented businesses, in 3 pages. Sample searches have their own counter and never touch your real quota. |
| `NEXT_PUBLIC_GOOGLE_MAPS_KEY` | A plain placeholder map, labelled "Sample data · not Google Maps". |
| Supabase URL + key | **Local dev database.** Leads and usage are saved to `.data/local-db.json`, with no login. Works only in `npm run dev`; a production server refuses to start pages without Supabase. |

Reset the local database: delete the `.data` folder.

## Checks

```bash
npm run check
```

Runs the type check, lint, all tests, then a production build with fake secret values, and scans the browser bundle to make sure no server-only key (or its value) is in it.

## Going live: Supabase

1. Create a project at supabase.com.
2. **SQL Editor** → run every file in `supabase/migrations/` in name order (`20261230…_init.sql`, then `20261231…_pipeline.sql`). They create the tables, row level security, the usage guard and the pipeline stage dates.
3. **Authentication → Users → Add user**: create your account with email and password.
4. **Authentication → Sign In / Providers**: turn off **Allow new users to sign up**, so nobody else can create an account.
5. **Project Settings → API Keys**: copy the project URL and the **publishable** key into `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Do not use the secret/service role key there.

## Going live: Google

In Google Cloud Console, create two separate keys:

- `GOOGLE_PLACES_KEY` (server only): restrict it to **Places API (New)**.
- `NEXT_PUBLIC_GOOGLE_MAPS_KEY` (visible in the browser): restrict it to **Maps JavaScript API** and to your domain (HTTP referrers).
- Optional `NEXT_PUBLIC_GOOGLE_MAP_ID`: a Map ID for the pins. Without it the app uses Google's `DEMO_MAP_ID`, which is fine for testing.

**Cost guard.** Each result page is one Places request (up to 3 pages per search). Because we need `websiteUri`, every page is billed as **Text Search Enterprise**. Google's docs (checked 2026-12-30) give 1,000 free Enterprise requests a month, so `MONTHLY_SEARCH_LIMIT=900` keeps you under that. Map loads are billed separately and are not counted here.

**Lead page cost.** Opening a saved lead fetches its Google details live (Place Details, Enterprise tier because of phone and website). Each open is one request and counts toward the same monthly limit as searches. Saving fields on the lead page never triggers another lookup, and the Pipeline board turns off link prefetching so just viewing it costs nothing.

**Data rules.** Only `place_id` is saved. Names, addresses, coordinates and website links from Google are shown on screen and never stored.

## Pipeline and Numbers

- **Pipeline**: one column per status. Overdue follow-ups (date before today, lead still open) come first, then the soonest follow-up, then the newest. Move a lead with the status menu on its card or on the lead page.
- **Lead page**: live Google details, "Verified by me" fields, follow-up date, notes, deal value, website state (set `Weak` by hand here), and a manual outreach log.
- **Numbers** (all time): a lead counts as contacted or replied once it reaches that stage, even if it is lost later. Moving a lead back below a stage undoes it, so a mis-click doesn't inflate the count. Revenue adds up won deals only, per currency.
- "Today" uses `APP_TIMEZONE` (default `Asia/Dhaka`).
