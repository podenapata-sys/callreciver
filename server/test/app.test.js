'use strict';
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { io: connect } = require('socket.io-client');
const { createApp } = require('../src/app');
const { JsonDB } = require('../src/db');

function fakeHours() {
  const h = { open: true };
  h.status = () => ({ open: h.open, timeZone: 'Asia/Dhaka', localTime: h.open ? '12:00' : '23:00', opensAt: '08:00', closesAt: '22:00' });
  h.isOpen = () => h.open;
  return h;
}

async function start(config = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'callrouter-'));
  const db = new JsonDB(path.join(dir, 'db.json'));
  const hours = fakeHours();
  const ctx = createApp({ db, hours, config: { clientDist: dir, ...config } });
  await new Promise((r) => ctx.server.listen(0, r));
  const base = `http://127.0.0.1:${ctx.server.address().port}`;
  const sockets = [];
  const agent = async (name, extra = {}) => {
    const s = connect(base, { transports: ['websocket'], forceNew: true });
    sockets.push(s);
    const res = await s.emitWithAck('agent:login', { name, ...extra });
    return { s, res };
  };
  const stop = async () => {
    sockets.forEach((s) => s.close());
    ctx.io.close();
    await new Promise((r) => ctx.server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return { ...ctx, db, hours, base, agent, stop };
}

const post = (url, body, headers = {}) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const waitFor = (s, ev) => new Promise((r) => s.once(ev, r));

test('after-hours call is refused and logged; nobody rings', async () => {
  const t = await start();
  try {
    const { s } = await t.agent('Asha', { status: 'Available' });
    let rang = false;
    s.on('ring', () => { rang = true; });
    t.hours.open = false;
    const res = await post(`${t.base}/api/calls/inbound`, { from: '01711000001' });
    const body = await res.json();
    assert.equal(body.accepted, false);
    assert.equal(body.reason, 'outside_business_hours');
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(rang, false);
    assert.equal(t.db.recentCalls(1)[0].state, 'after_hours');
  } finally { await t.stop(); }
});

test('full flow: login -> inbound call rings agent -> accept -> COD order -> end', async () => {
  const t = await start();
  try {
    const { s, res } = await t.agent('Asha', { status: 'Available' });
    assert.equal(res.ok, true);
    assert.equal(res.agent.status, 'Available');

    const ring = waitFor(s, 'ring');
    const r = await (await post(`${t.base}/api/calls/inbound`, { from: '+880 1711-000002', callId: 'prov-1' })).json();
    assert.equal(r.accepted, true);
    assert.equal(r.agent.name, 'Asha');
    const call = await ring;
    assert.equal(call.from, '+8801711000002');

    // Duplicate webhook from provider retry returns the same call
    const dup = await (await post(`${t.base}/api/calls/inbound`, { from: '+8801711000002', callId: 'prov-1' })).json();
    assert.equal(dup.callId, call.id);

    assert.equal((await s.emitWithAck('call:accept', { callId: call.id })).ok, true);

    const orderRes = await post(`${t.base}/api/orders`, {
      agentId: 'asha', callId: call.id, callerPhone: call.from, customerName: 'Karim',
      address: 'Flat 3B, Road 7, Mirpur 10, Dhaka', items: [{ name: 'Panjabi', qty: 1, price: 1200 }], deliveryCharge: 60,
    });
    assert.equal(orderRes.status, 201);
    const order = await orderRes.json();
    assert.equal(order.total, 1260);
    assert.equal(order.agentName, 'Asha');
    assert.equal(order.orderNo, 1001);

    assert.equal((await s.emitWithAck('call:end', { callId: call.id })).ok, true);
    const persisted = JSON.parse(fs.readFileSync(t.db.file, 'utf8'));
    assert.equal(persisted.orders.length, 1);
    assert.equal(persisted.calls.find((c) => c.id === call.id).state, 'ended');
  } finally { await t.stop(); }
});

test('round-robin across two live dashboards', async () => {
  const t = await start();
  try {
    const a = await t.agent('Asha', { status: 'Available' });
    const b = await t.agent('Bilal', { status: 'Available' });
    const r1 = await (await post(`${t.base}/api/calls/inbound`, { from: '01700000001' })).json();
    const r2 = await (await post(`${t.base}/api/calls/inbound`, { from: '01700000002' })).json();
    assert.deepEqual([r1.agent.name, r2.agent.name], ['Asha', 'Bilal']);
    // Both busy on calls -> third call queues
    const r3 = await (await post(`${t.base}/api/calls/inbound`, { from: '01700000003' })).json();
    assert.equal(r3.state, 'queued');
    // Asha rejects -> goes to queue head; Bilal is still ringing so it waits
    await a.s.emitWithAck('call:reject', { callId: r1.callId });
    assert.equal(t.router.getCall(r1.callId).state, 'queued');
    void b;
  } finally { await t.stop(); }
});

test('Twilio form webhook gets TwiML; closing time gets a closed message', async () => {
  const t = await start();
  try {
    await t.agent('Asha', { status: 'Available', phone: '+8801711999999' });
    const form = (body) => fetch(`${t.base}/api/calls/inbound`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body),
    });
    let res = await form({ CallSid: 'CA1', From: '+8801711000003', To: '+10000000000' });
    assert.match(res.headers.get('content-type'), /xml/);
    assert.match(await res.text(), /<Dial timeout="20">\+8801711999999<\/Dial>/);
    t.hours.open = false;
    res = await form({ CallSid: 'CA2', From: '+8801711000004' });
    assert.match(await res.text(), /08:00 to 22:00/);
  } finally { await t.stop(); }
});

test('secrets: webhook secret and dashboard PIN are enforced', async () => {
  const t = await start({ webhookSecret: 's3cret', dashboardPin: '4321' });
  try {
    assert.equal((await post(`${t.base}/api/calls/inbound`, { from: '01711000005' })).status, 401);
    assert.equal((await post(`${t.base}/api/calls/inbound?secret=s3cret`, { from: '01711000005' })).status, 200);
    assert.equal((await post(`${t.base}/api/orders`, {})).status, 401);
    const bad = await t.agent('Asha', { pin: '0000' });
    assert.equal(bad.res.ok, false);
    const good = await t.agent('Asha', { pin: '4321' });
    assert.equal(good.res.ok, true);
  } finally { await t.stop(); }
});

test('order validation errors come back as 400', async () => {
  const t = await start();
  try {
    const res = await post(`${t.base}/api/orders`, { callerPhone: '1', address: '', items: [] });
    assert.equal(res.status, 400);
    assert.ok((await res.json()).errors.length >= 3);
  } finally { await t.stop(); }
});
