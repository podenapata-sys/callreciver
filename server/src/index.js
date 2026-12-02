'use strict';

require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env') });

const path = require('node:path');
const { createApp } = require('./app');
const { createBusinessHours } = require('./hours');
const { JsonDB } = require('./db');

const env = process.env;

const hours = createBusinessHours({
  timeZone: env.BUSINESS_TZ || 'Asia/Dhaka',
  open: env.OPEN_TIME || '08:00',
  close: env.CLOSE_TIME || '22:00',
});

const db = new JsonDB(path.resolve(__dirname, '..', env.DATA_FILE || './data/db.json'));

const { server } = createApp({
  db,
  hours,
  config: {
    ringTimeoutMs: (Number(env.RING_TIMEOUT_SEC) || 20) * 1000,
    webhookSecret: env.WEBHOOK_SECRET || '',
    dashboardPin: env.DASHBOARD_PIN || '',
    sheetsWebhookUrl: env.SHEETS_WEBHOOK_URL || '',
  },
});

const port = Number(env.PORT) || 4000;
server.listen(port, () => {
  const h = hours.status();
  console.log(`Call router listening on http://localhost:${port}`);
  console.log(`Business hours ${h.opensAt}–${h.closesAt} ${h.timeZone} (now ${h.localTime}, ${h.open ? 'OPEN' : 'CLOSED'})`);
});
