'use strict';

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const { Server } = require('socket.io');

const { CallDistributor, STATUSES } = require('./distributor');
const { buildOrder, normalizePhone } = require('./orders');
const { pushOrderToSheets } = require('./sheets');

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function slug(name) {
  return String(name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

function xmlEscape(s) {
  return String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);
}

/**
 * Build the HTTP server. Everything external (hours, db, config) is injected so
 * tests can run it with a fake clock and a temp database.
 */
function createApp({ db, hours, config = {} }) {
  const {
    ringTimeoutMs = 20000,
    webhookSecret = '',
    dashboardPin = '',
    sheetsWebhookUrl = '',
    clientDist = path.join(__dirname, '..', '..', 'client', 'dist'),
  } = config;

  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: true } });
  const router = new CallDistributor({ ringTimeoutMs });

  // Restore known agents (everyone starts Offline until their dashboard connects).
  for (const a of db.listAgents()) router.addAgent(a);

  app.set('trust proxy', true);
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' })); // Twilio & form posts

  // ---------- realtime fan-out ----------
  router.on('agents', (agents) => io.emit('agents', agents));
  router.on('call', (call) => {
    db.logCall(call);
    io.emit('call', call);
  });
  router.on('ring', ({ agentId, call }) => io.to(`agent:${agentId}`).emit('ring', call));
  router.on('ring:cancel', ({ agentId, callId }) => io.to(`agent:${agentId}`).emit('ring:cancel', { callId }));

  // ---------- auth helpers ----------
  function pinOk(pin) {
    return !dashboardPin || safeEqual(pin || '', dashboardPin);
  }
  function requirePin(req, res, next) {
    if (pinOk(req.get('x-dashboard-pin'))) return next();
    return res.status(401).json({ error: 'Wrong or missing dashboard PIN' });
  }
  function requireWebhookSecret(req, res, next) {
    if (!webhookSecret) return next();
    const given = req.get('x-webhook-secret') || req.query.secret || '';
    if (safeEqual(given, webhookSecret)) return next();
    return res.status(401).json({ error: 'Bad webhook secret' });
  }

  // ---------- inbound call handling ----------
  function handleInbound(body, source) {
    const isTwilio = Boolean(body.CallSid);
    const from = normalizePhone(body.from || body.From || body.caller || body.phone || '');
    const to = normalizePhone(body.to || body.To || '');
    const providerCallId = String(body.callId || body.CallSid || '').slice(0, 64);
    const hoursNow = hours.status(new Date());

    if (!from || from.replace('+', '').length < 3) {
      return { httpStatus: 400, isTwilio, json: { accepted: false, error: 'Missing caller number (from)' } };
    }

    if (!hoursNow.open) {
      const closed = {
        id: crypto.randomUUID(),
        providerCallId,
        from,
        to,
        source,
        state: 'after_hours',
        agentId: null,
        rejectedBy: [],
        receivedAt: new Date().toISOString(),
        answeredAt: null,
        endedAt: new Date().toISOString(),
      };
      db.logCall(closed);
      io.emit('call', closed);
      return {
        httpStatus: 200,
        isTwilio,
        json: { accepted: false, reason: 'outside_business_hours', hours: hoursNow, callId: closed.id },
        twiml:
          `<Response><Say>Thank you for calling. Our sales team is available from ${xmlEscape(hoursNow.opensAt)} ` +
          `to ${xmlEscape(hoursNow.closesAt)}, Bangladesh time. Please call again then.</Say><Hangup/></Response>`,
      };
    }

    // Duplicate webhook (provider retry) -> return the existing call.
    const existing = router.findByProviderId(providerCallId);
    const call = existing || router.receiveCall({ from, to, providerCallId, source });
    const agent = call.agentId ? router.getAgent(call.agentId) : null;

    let twiml;
    if (agent && agent.phone) {
      twiml = `<Response><Dial timeout="20">${xmlEscape(agent.phone)}</Dial></Response>`;
    } else {
      twiml =
        '<Response><Say>Thank you for calling. All our agents are busy right now. ' +
        'We have your number and will call you back shortly.</Say><Hangup/></Response>';
    }
    return {
      httpStatus: 200,
      isTwilio,
      json: {
        accepted: true,
        callId: call.id,
        state: call.state,
        agent: agent ? { id: agent.id, name: agent.name } : null,
      },
      twiml,
    };
  }

  function send(res, result) {
    if (result.isTwilio && result.twiml) {
      return res.status(result.httpStatus).type('text/xml').send(result.twiml);
    }
    return res.status(result.httpStatus).json(result.json);
  }

  app.post('/api/calls/inbound', requireWebhookSecret, (req, res) => {
    send(res, handleInbound(req.body || {}, 'webhook'));
  });

  // Dashboard "test call" button: same path as a real call, incl. the hours check.
  app.post('/api/calls/simulate', requirePin, (req, res) => {
    send(res, handleInbound({ from: req.body && req.body.from }, 'simulator'));
  });

  // Caller hung up (provider status callback). Accepts our id or the provider's id.
  app.post('/api/calls/hangup', requireWebhookSecret, (req, res) => {
    const b = req.body || {};
    const call = router.getCall(b.callId) || router.findByProviderId(b.callId || b.CallSid);
    if (!call) return res.json({ ok: true, note: 'call already finished or unknown' });
    const done = router.hangup(call.id);
    return res.json({ ok: true, state: done.state });
  });

  // ---------- read APIs ----------
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.get('/api/hours', (req, res) => res.json(hours.status(new Date())));
  app.get('/api/agents', requirePin, (req, res) => res.json(router.listAgents()));
  app.get('/api/calls', requirePin, (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 50, 500);
    res.json({ live: router.listLiveCalls(), recent: db.recentCalls(limit) });
  });
  app.get('/api/orders', requirePin, (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 50, 500);
    res.json(db.recentOrders(limit));
  });

  // ---------- COD orders ----------
  app.post('/api/orders', requirePin, async (req, res) => {
    const agent = router.getAgent(req.body && req.body.agentId);
    const { order, errors } = buildOrder(req.body, { agent });
    if (errors) return res.status(400).json({ errors });

    if (sheetsWebhookUrl) order.sheetsSync = 'pending';
    const saved = db.addOrder(order);
    io.emit('order', saved);

    if (sheetsWebhookUrl) {
      // Respond right away; the sheet sync finishes in the background.
      pushOrderToSheets(sheetsWebhookUrl, saved).then((result) => {
        const updated = db.updateOrder(saved.id, { sheetsSync: result });
        if (updated) io.emit('order', updated);
      });
    }
    return res.status(201).json(saved);
  });

  // ---------- agent dashboard sockets ----------
  const socketsPerAgent = new Map();

  io.on('connection', (socket) => {
    let agentId = null;

    const reply = (ack, payload) => typeof ack === 'function' && ack(payload);
    const guarded = (handler) => (data, ack) => {
      try {
        if (!agentId) throw new Error('Log in first');
        reply(ack, { ok: true, ...handler(data || {}) });
      } catch (err) {
        reply(ack, { ok: false, error: err.message });
      }
    };

    socket.on('agent:login', (data = {}, ack) => {
      try {
        if (!pinOk(data.pin)) throw new Error('Wrong dashboard PIN');
        const name = String(data.name || '').trim().slice(0, 60);
        const id = slug(name);
        if (!id) throw new Error('Enter your name');
        const phone = normalizePhone(data.phone || '');

        if (agentId && agentId !== id) throw new Error('Already logged in as someone else');
        const known = router.getAgent(id);
        if (known) {
          if (phone) known.phone = phone;
          known.name = name;
        } else {
          router.addAgent({ id, name, phone });
        }
        const a = router.getAgent(id);
        db.upsertAgent({ id: a.id, name: a.name, phone: a.phone });

        if (!agentId) {
          agentId = id;
          socketsPerAgent.set(id, (socketsPerAgent.get(id) || 0) + 1);
          socket.join(`agent:${id}`);
        }
        router.setOnline(id, true);
        if (STATUSES.includes(data.status) && data.status !== 'Offline') router.setStatus(id, data.status);

        // If a call is still ringing for this agent (e.g. page refresh), show it again.
        const cur = a.currentCallId && router.getCall(a.currentCallId);
        if (cur && cur.state === 'ringing') socket.emit('ring', cur);

        reply(ack, {
          ok: true,
          agent: router.getAgent(id),
          agents: router.listAgents(),
          liveCalls: router.listLiveCalls(),
          recentCalls: db.recentCalls(30),
          orders: db.recentOrders(30),
          hours: hours.status(new Date()),
        });
      } catch (err) {
        reply(ack, { ok: false, error: err.message });
      }
    });

    socket.on('agent:status', guarded(({ status }) => ({ agent: router.setStatus(agentId, status) })));
    socket.on('call:accept', guarded(({ callId }) => ({ call: router.accept(agentId, callId) })));
    socket.on('call:reject', guarded(({ callId }) => ({ call: router.reject(agentId, callId) })));
    socket.on('call:end', guarded(({ callId }) => ({ call: router.end(agentId, callId) })));

    socket.on('disconnect', () => {
      if (!agentId) return;
      const left = (socketsPerAgent.get(agentId) || 1) - 1;
      if (left > 0) {
        socketsPerAgent.set(agentId, left);
      } else {
        socketsPerAgent.delete(agentId);
        router.setOnline(agentId, false);
      }
    });
  });

  // Push the open/closed badge to dashboards once a minute.
  const hoursTimer = setInterval(() => io.emit('hours', hours.status(new Date())), 60000);
  hoursTimer.unref();
  server.on('close', () => clearInterval(hoursTimer));

  // ---------- serve the built React dashboard ----------
  if (fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api\/|\/socket\.io\/).*/, (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  return { app, server, io, router };
}

module.exports = { createApp };
