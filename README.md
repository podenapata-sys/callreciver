# Call Desk — inbound call router + COD order desk

A free, self-hosted web app for an e-commerce sales team:

1. **Inbound call webhook** with a strict **08:00–22:00 Asia/Dhaka** check. Calls outside those hours are refused and logged as "after hours".
2. **Round-robin distributor.** Each new call rings the next *Available* agent in turn. An agent can **Accept** or **Pass**. A call nobody picks up in 20 s moves to the next agent, and the silent agent is switched to *Busy*. Calls wait in a queue (oldest first) while everyone is busy.
3. **Agent status toggle:** Available / Busy / Offline. Closing the dashboard sets the agent to Offline automatically.
4. **Cash-on-Delivery order form** next to the call panel. The caller's number is filled in when you accept a call. Orders are saved to a local JSON database, and to Google Sheets too if you set that up.

Stack: Node.js + Express + Socket.io (server) and React + Vite (dashboard). There is no paid service and no native database build step.

```
server/   Express API, Socket.io, round-robin router, JSON DB, tests
client/   React agent dashboard
```

## Run it

Needs Node 18 or newer.

```bash
npm run install:all
```

```bash
npm run build
```

```bash
cp server/.env.example server/.env
```

```bash
npm start
```

Open http://localhost:4000. Each agent enters their name and clicks **Start shift**. Use **Send a test call** on the dashboard to try a call without a phone line. Test calls get the same hours check as real ones.

For development with hot reload, run `npm run dev:server` and `npm run dev:client` in two terminals, then open http://localhost:5173.

Run the tests with `npm test`. They cover the hours boundaries, round-robin, pass/timeout/disconnect, order validation, and the full HTTP + Socket.io flow.

## Settings (`server/.env`)

| Variable | Default | Meaning |
|---|---|---|
| `BUSINESS_TZ` | `Asia/Dhaka` | Time zone for the hours check (independent of the server's clock) |
| `OPEN_TIME` / `CLOSE_TIME` | `08:00` / `22:00` | Open window `[open, close)`: 21:59 is open, 22:00 is closed |
| `RING_TIMEOUT_SEC` | `20` | How long a call rings one agent before moving on |
| `WEBHOOK_SECRET` | empty | If set, callers of the webhook must send `x-webhook-secret` or `?secret=` |
| `DASHBOARD_PIN` | empty | If set, agents need this PIN to log in and to save orders |
| `SHEETS_WEBHOOK_URL` | empty | Google Apps Script URL. Every order is also appended to your sheet |
| `DATA_FILE` | `./data/db.json` | Where calls, orders and agents are stored |

**Set `WEBHOOK_SECRET` and `DASHBOARD_PIN` before putting this on the internet.**

## Connecting a real phone line

`POST /api/calls/inbound` accepts JSON or form data:

```json
{ "from": "+8801711223344", "to": "", "callId": "optional-provider-id" }
```

The response is `{ "accepted": true, "callId", "state": "ringing"|"queued", "agent": {...} }`. After hours it is `{ "accepted": false, "reason": "outside_business_hours" }`. If the same `callId` arrives twice (a provider retry), you get the same call back instead of a duplicate.

When the caller hangs up, send `POST /api/calls/hangup` with `{ "callId": "..." }` (your provider's id works too).

### Free option: Android phone with your shop SIM (MacroDroid)

1. Install **MacroDroid** (free) on the phone that holds the shop number.
2. Trigger: **Call Incoming** (any number).
3. Action: **HTTP Request**, method POST, URL `https://YOUR-SERVER/api/calls/inbound?secret=YOUR_SECRET`, body `{"from":"[call_number]"}`, content type `application/json`.

Each call now pops up on the next free agent's dashboard with the caller's number, and the agent fills the COD form. If you set up the shop SIM to forward calls to agents' phones, the agent takes the voice call on their phone.

### Twilio (or any provider that sends `CallSid`)

Point the voice webhook at `/api/calls/inbound`. When the request contains `CallSid`, the server replies with **TwiML**:

- After hours: a spoken "we're closed, open 08:00 to 22:00" message, then hang up.
- Routed to an agent who entered a phone number at login: `<Dial>` to that phone.
- Otherwise: a "we'll call you back" message. The caller's number stays on the dashboard for a callback.

Note that Twilio numbers cost money. The routing and order capture here are free.

## Google Sheets (optional, free)

1. Create a sheet. In row 1, add headers: `orderNo, createdAt, callerPhone, customerName, address, area, items, subtotal, deliveryCharge, total, notes, agentName, paymentMethod`.
2. Go to **Extensions → Apps Script** and paste:

```js
function doPost(e) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  const o = JSON.parse(e.postData.contents);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  sheet.appendRow(headers.map((h) => o[h] ?? ''));
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}
```

3. Go to **Deploy → New deployment → Web app**. Set "Execute as" to *Me* and "Who has access" to *Anyone*. Copy the URL into `SHEETS_WEBHOOK_URL`.

The order is always saved locally first. If Sheets is down, the order is not lost: the dashboard shows "Sheets: failed" on that order.

## Free hosting

Any Node host with WebSockets works. Options include Render's free web service, Fly.io, Railway's trial, or an old PC or VPS with a free Cloudflare Tunnel. Run `npm run install:all && npm run build` as the build step and `npm start` as the start step.

On hosts with ephemeral disks, such as Render's free tier, `server/data/db.json` is wiped on each redeploy. Turn on the Google Sheets sync there so you have a durable copy of every order.

## API reference

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/calls/inbound` | webhook secret | New inbound call (JSON, form, or Twilio) |
| POST | `/api/calls/hangup` | webhook secret | Caller hung up |
| POST | `/api/calls/simulate` | dashboard PIN | Test call from the dashboard |
| GET | `/api/hours` | none | Current open/closed status in Dhaka time |
| GET | `/api/agents` | dashboard PIN | Agents with live status |
| GET | `/api/calls` | dashboard PIN | Live calls and recent call log |
| GET/POST | `/api/orders` | dashboard PIN | List or create COD orders |

Socket.io events from the dashboard: `agent:login`, `agent:status`, `call:accept`, `call:reject`, `call:end`. Events from the server: `agents`, `call`, `ring`, `ring:cancel`, `order`, `hours`.

## Limits to know

- Agents log in by name plus the shared PIN. There are no per-agent passwords, so anyone with the PIN can log in as anyone.
- Live call state is held in memory. A server restart clears calls that were ringing or waiting; the call log and orders are kept on disk.
- The JSON database is meant for one server process and a sales team's volume (thousands of orders). If you outgrow it, swap `server/src/db.js` for SQLite or Postgres.
