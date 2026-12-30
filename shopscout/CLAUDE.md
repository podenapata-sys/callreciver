# ShopScout (working name)

Private, single-user tool for FutureStack Solutions. It finds local businesses with no website, builds each one a preview site, and tracks the sale.

Goal: from "search a niche and city" to "preview link ready to send" in under 10 minutes per lead.

## Rules for Claude Code

- Build one milestone at a time. After each one, run the checks, show me the result, and stop until I say continue.
- Do not add anything from the "Out of scope" list, even if it seems useful.
- Original design only. Do not copy the layout, text, icons or branding of any existing product.
- Never print, log or commit API keys. Keep them in `.env.local`, add it to `.gitignore`, and give me an `.env.example` with empty values.
- The app must run on sample data when no Google key is set, so I can test for free.
- Check current official docs before using the Google Places, Supabase or Claude APIs.

## Stack

- Next.js (App Router), TypeScript, Tailwind
- Supabase: Postgres and login (one user: me)
- Google Maps JavaScript API for the map, Places API (New) for search
- Claude API, server side only, for site copy and outreach drafts. Default model: `claude-sonnet-5-6`, set through an env variable
- Zod to validate every Claude response

Env variables:

```
GOOGLE_PLACES_KEY=            # server only, restricted to Places API
NEXT_PUBLIC_GOOGLE_MAPS_KEY=  # browser, restricted by domain and to Maps JavaScript API
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=    # server only
ANTHROPIC_API_KEY=            # server only
CLAUDE_MODEL=claude-sonnet-5-6
MONTHLY_SEARCH_LIMIT=900
```

## Google data rules (must follow)

- Show Places results only on a Google Map, with Google's attribution visible.
- Save only the `place_id` from Google. Do not save names, phones, addresses, ratings, reviews or photos returned by the API.
- When I open a saved lead, fetch its Google details live by `place_id`.
- Contact details and business facts in our database are ones I typed in after checking them with the business or its own public pages. Label these fields "Verified by me".
- Do not use Google photos or reviews on preview sites.

## Cost guard

- Request only the fields we need through the field mask. Website and phone fields are billed at a higher tier.
- Count every Places request in `api_usage`. Block new requests at `MONTHLY_SEARCH_LIMIT` and show the count in the header.
- Never search automatically when the map moves. Search only when I press the button.
- Live detail lookups are billed separately from searches. Count them too.

## Database

**leads**: id, place_id (unique), niche, city, status, website_state, verified_name, verified_phone, verified_email, verified_address, verified_services, notes, next_follow_up, deal_upfront, deal_monthly, currency, created_at, updated_at

- status: `new`, `contacted`, `replied`, `meeting`, `won`, `lost`
- website_state: `none`, `social_only`, `weak`, `has_site`

**previews**: id, lead_id, slug (random, unguessable), template, content (jsonb), status (`draft`, `live`, `expired`), expires_at, view_count, last_viewed_at

**outreach**: id, lead_id, channel (`email`, `whatsapp`, `call`), draft, sent_at, outcome

**api_usage**: id, month, service, request_count

Turn on row level security for every table. Only my account can read or write. The public preview route reads through a server function that returns one live preview by slug and nothing else.

## Screens

1. **Scout**: niche, city and search button at the top. Google Map beside a results list. Pins coloured by website state, with a text label too so colour is not the only signal. Filter: "No website" on by default. Button: Save lead.
2. **Pipeline**: board with one column per status. Each card shows next follow-up date and deal value. Overdue follow-ups go first.
3. **Lead**: live Google details, my verified fields, preview, outreach history, deal value.
4. **Preview editor**: pick a template, generate, edit text and images, publish.
5. **Numbers**: contacted, replied, won, upfront revenue, monthly revenue. Nothing else.

Design: light, calm, dense enough for daily work. Side navigation, one accent colour, readable on a phone.

---

## Milestone 1: Scout

- Project setup, login, database, sample data mode with 25 invented businesses
- Search with Places Text Search. Page through all available results
- Website state: no URL is `none`; a Facebook, Instagram or similar link is `social_only`; anything else is `has_site`. I can set `weak` by hand
- Skip permanently closed businesses. Mark leads I have already saved
- Usage counter and monthly block

**Done when:** I can search one niche and city, see only businesses without a website, and save one. Running the same search twice creates no duplicates. The usage limit blocks requests when set to 1.

## Milestone 2: Pipeline

- Board, lead page, notes, follow-up dates, outreach log, deal value

**Done when:** I can move a lead from new to won, and the Numbers screen updates correctly.

## Milestone 3: Previews

- Three original templates: clinic, restaurant, local service. Mobile first, fast, accessible
- Claude writes the copy as JSON from my verified fields only. Validate with Zod and retry once if invalid
- Claude must never invent reviews, awards, prices, staff, qualifications, years in business or medical claims. Missing facts become a clearly marked placeholder in the editor, and publishing is blocked until I fill or remove them
- Public link at `/p/[slug]`, live for 7 days, then an "expired, contact us" page. I can extend it
- Each preview has `noindex` and a visible bar: "Concept design by FutureStack Solutions. Not the official website of this business."
- Images: my uploads or licensed stock only
- Slots for a Botpress chatbot and a booking button, off by default

**Done when:** I can go from saved lead to published link in under 10 minutes, and an expired link shows the expired page.

## Milestone 4: Outreach

- Claude drafts a short message using the lead's verified details and preview link: email, WhatsApp or call script
- I edit it, then copy it, or open it in my mail app or WhatsApp. The app never sends anything itself
- Marking it sent sets the status to `contacted` and a follow-up in 3 days
- "Do not contact" option that hides the lead from all outreach

**Done when:** I can draft, send by hand and log a message in under 2 minutes.

## Out of scope until 2 paying clients are closed

Mobile apps, billing, domain purchase, multiple users, credits, automatic sending, bulk messaging, 3D map, more templates.

## Checks before every milestone is called done

- Type check, lint and production build pass
- Tests cover website state, duplicates, usage limit, preview expiry and invalid Claude output
- No server-only key appears in the browser bundle
- Tested at phone width and desktop width
