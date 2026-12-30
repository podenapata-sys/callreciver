# ShopScout

Private, single-user tool for FutureStack Solutions: find local businesses with no website, save them as leads, and (in later milestones) build preview sites and track the sale. The product spec and rules are in [CLAUDE.md](CLAUDE.md).

**Status: Milestones 1–4 done (Scout, Pipeline, Previews, Outreach).** Everything else waits until 2 paying clients are closed (see CLAUDE.md).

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
| `ANTHROPIC_API_KEY` | **Sample copy writer.** Previews are filled from your verified fields with highlighted placeholders, at no cost. |
| Supabase URL + key | **Local dev database.** Leads and usage are saved to `.data/local-db.json`, with no login. Works only in `npm run dev`; a production server refuses to start pages without Supabase. |

Reset the local database: delete the `.data` folder.

## Checks

```bash
npm run check
```

Runs the type check, lint, all tests, then a production build with fake secret values, and scans the browser bundle to make sure no server-only key (or its value) is in it.

## Going live: Supabase

1. Create a project at supabase.com.
2. **SQL Editor** → run every file in `supabase/migrations/` in name order (`20261230…_init.sql`, `20261231…_pipeline.sql`, `20270101…_previews.sql`, `20270102…_outreach.sql`). They create the tables, row level security, the usage guard, the pipeline stage dates and the public preview functions.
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

## Previews

- From a lead, **Create preview** → pick a template (clinic, restaurant, local service) → **Generate preview**.
- **Claude writes only the copy**, from your "Verified by me" fields and the search niche and city. It never sees Google data or your private notes. Contact details are copied from your verified fields by code, not written by Claude.
- Model: `CLAUDE_MODEL` (default `claude-sonnet-5-6`). Structured output with Zod, then a second Zod check plus an invented-claims check (reviews, awards, prices, staff names, qualifications, years in business, medical claims, superlatives, and any number not in your facts). If a reply fails, Claude gets one retry with the reasons; if that fails too, safe template copy is used. Refusal fallback is on (`server-side-fallback-2026-07-01`, `fallbacks: "default"`).
- **Placeholders** look like `[[ADD: opening hours]]` and are highlighted in yellow. **Publish is blocked** until every one is filled or removed, every image has alt text, and any turned-on extra has a valid link.
- **Public link** `/p/<random slug>`, live for 7 days, then an "expired, contact us" page (set `AGENCY_CONTACT_EMAIL` / `AGENCY_CONTACT_PHONE`). **Extend 7 days** or **Take offline** from the editor. Links are `noindex` (meta tag and `X-Robots-Tag` header) and every page carries the bar "Concept design by FutureStack Solutions. Not the official website of this business."
- **Images**: your own uploads (shrunk to WebP in the browser, file type checked on the server) or stock links from Unsplash or Pexels with a credit. Never Google photos.
- **Extras, off by default**: a booking button (any `https://` link) and a Botpress chatbot (paste the script links from Botpress; only Botpress hosts are accepted, and it loads only on the public page).
- Visitors read through three database functions that return one live preview by slug and nothing else; they cannot read any table.

## Outreach

- On a lead, pick **WhatsApp**, **Email** or **Call script** and click **Draft**. Claude (or the free sample writer) writes a short message from your verified fields and the live preview link. Set `AGENCY_SENDER_NAME` so it can sign with your name; otherwise it's a placeholder.
- Drafts are checked like preview copy (no invented reviews, years, prices and so on), must include the live link, must not mention Google, and must fit the channel (WhatsApp under 700 characters, email with a subject). One retry, then a safe sample message.
- Edit it, then **Copy**, **Open in mail app** (your verified email), **Open WhatsApp** (your verified phone; local numbers get `DEFAULT_PHONE_COUNTRY_CODE`, default 880) or **Call now**. **The app never sends anything itself.**
- **Mark as sent** logs the exact text you sent, moves a New lead to Contacted, and sets the follow-up 3 days from today. Leads further along keep their status. You can also **Save as draft** and mark it sent later from the log.
- **Do not contact** on the lead hides drafting and logging, and the server refuses any send for that lead, even from a page that was already open.
