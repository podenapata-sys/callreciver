'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createBusinessHours } = require('../src/hours');

const h = createBusinessHours({ timeZone: 'Asia/Dhaka', open: '08:00', close: '22:00' });
// Dhaka is UTC+6 all year (no DST). 08:00 Dhaka = 02:00Z, 22:00 Dhaka = 16:00Z.
const at = (iso) => new Date(iso);

test('opens exactly at 08:00 Dhaka', () => {
  assert.equal(h.isOpen(at('2026-12-02T01:59:59Z')), false); // 07:59:59
  assert.equal(h.isOpen(at('2026-12-02T02:00:00Z')), true); // 08:00
});

test('closes exactly at 22:00 Dhaka', () => {
  assert.equal(h.isOpen(at('2026-12-02T15:59:59Z')), true); // 21:59:59
  assert.equal(h.isOpen(at('2026-12-02T16:00:00Z')), false); // 22:00
});

test('midnight and early morning are closed', () => {
  assert.equal(h.isOpen(at('2026-12-02T18:00:00Z')), false); // 00:00 next day
  assert.equal(h.isOpen(at('2026-12-02T23:30:00Z')), false); // 05:30
});

test('status reports local Dhaka time, not server time', () => {
  const s = h.status(at('2026-12-02T06:30:00Z'));
  assert.deepEqual(s, { open: true, timeZone: 'Asia/Dhaka', localTime: '12:30', opensAt: '08:00', closesAt: '22:00' });
});

test('rejects bad config', () => {
  assert.throws(() => createBusinessHours({ open: '22:00', close: '08:00' }));
  assert.throws(() => createBusinessHours({ open: '8am' }));
  assert.throws(() => createBusinessHours({ timeZone: 'Mars/Base' }));
});
