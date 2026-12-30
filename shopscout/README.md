# ShopScout

Private, single-user tool for FutureStack Solutions: find local businesses with no website, save them as leads, and (in later milestones) build preview sites and track the sale. The product spec and rules are in [CLAUDE.md](CLAUDE.md).

**Status: Milestone 1 (Scout) done.** Pipeline, Numbers, previews and outreach are placeholders.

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
2. **SQL Editor** → paste and run `supabase/migrations/20261230000000_init.sql`. It creates the four tables, row level security, and the usage guard.
3. **Authentication → Users → Add user**: create your account with email and password.
4. **Authentication → Sign In / Providers**: turn off **Allow new users to sign up**, so nobody else can create an account.
5. **Project Settings → API Keys**: copy the project URL and the **publishable** key into `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Do not use the secret/service role key there.

## Going live: Google

In Google Cloud Console, create two separate keys:

- `GOOGLE_PLACES_KEY` (server only): restrict it to **Places API (New)**.
- `NEXT_PUBLIC_GOOGLE_MAPS_KEY` (visible in the browser): restrict it to **Maps JavaScript API** and to your domain (HTTP referrers).
- Optional `NEXT_PUBLIC_GOOGLE_MAP_ID`: a Map ID for the pins. Without it the app uses Google's `DEMO_MAP_ID`, which is fine for testing.

**Cost guard.** Each result page is one Places request (up to 3 pages per search). Because we need `websiteUri`, every page is billed as **Text Search Enterprise**. Google's docs (checked 2026-12-30) give 1,000 free Enterprise requests a month, so `MONTHLY_SEARCH_LIMIT=900` keeps you under that. Map loads are billed separately and are not counted here.

**Data rules.** Only `place_id` is saved. Names, addresses, coordinates and website links from Google are shown on screen and never stored.
