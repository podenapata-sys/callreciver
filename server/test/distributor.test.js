'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { CallDistributor } = require('../src/distributor');

function setup(names = ['a', 'b', 'c']) {
  const timers = [];
  const d = new CallDistributor({
    ringTimeoutMs: 1000,
    setTimer: (fn) => { const t = { fn, cleared: false }; timers.push(t); return t; },
    clearTimer: (t) => { t.cleared = true; },
  });
  for (const n of names) {
    d.addAgent({ id: n, name: n });
    d.setOnline(n, true);
    d.setStatus(n, 'Available');
  }
  const fireTimers = () => timers.filter((t) => !t.cleared).forEach((t) => { t.cleared = true; t.fn(); });
  return { d, fireTimers };
}

function takeCall(d, call) {
  d.accept(call.agentId, call.id);
  d.end(call.agentId, call.id);
}

test('round-robin rotates across available agents', () => {
  const { d } = setup();
  const got = [];
  for (let i = 0; i < 6; i += 1) {
    const c = d.receiveCall({ from: `+8801700000${i}` });
    got.push(c.agentId);
    takeCall(d, c);
  }
  assert.deepEqual(got, ['a', 'b', 'c', 'a', 'b', 'c']);
});

test('skips Busy and Offline agents', () => {
  const { d } = setup();
  d.setStatus('b', 'Busy');
  d.setStatus('c', 'Offline');
  const c1 = d.receiveCall({ from: '1111' });
  takeCall(d, c1);
  const c2 = d.receiveCall({ from: '2222' });
  assert.equal(c1.agentId, 'a');
  assert.equal(c2.agentId, 'a');
});

test('agent on a call does not get a second call; it queues', () => {
  const { d } = setup(['a']);
  const c1 = d.receiveCall({ from: '1111' });
  d.accept('a', c1.id);
  const c2 = d.receiveCall({ from: '2222' });
  assert.equal(c2.state, 'queued');
  d.end('a', c1.id);
  assert.equal(c2.state, 'ringing');
  assert.equal(c2.agentId, 'a');
});

test('queued call goes out when an agent becomes Available', () => {
  const { d } = setup(['a']);
  d.setStatus('a', 'Busy');
  const c = d.receiveCall({ from: '1111' });
  assert.equal(c.state, 'queued');
  d.setStatus('a', 'Available');
  assert.equal(c.state, 'ringing');
});

test('reject passes the call to the next agent and never back to the rejecter', () => {
  const { d } = setup(['a', 'b']);
  const c = d.receiveCall({ from: '1111' });
  assert.equal(c.agentId, 'a');
  d.reject('a', c.id);
  assert.equal(c.agentId, 'b');
  d.reject('b', c.id);
  assert.equal(c.state, 'queued');
  assert.deepEqual(c.rejectedBy, ['a', 'b']);
  // a new agent comes online and gets it
  d.addAgent({ id: 'z', name: 'z' });
  d.setOnline('z', true);
  d.setStatus('z', 'Available');
  assert.equal(c.agentId, 'z');
});

test('ring timeout moves the call on and marks the silent agent Busy', () => {
  const { d, fireTimers } = setup(['a', 'b']);
  const c = d.receiveCall({ from: '1111' });
  assert.equal(c.agentId, 'a');
  fireTimers();
  assert.equal(c.agentId, 'b');
  assert.equal(d.getAgent('a').status, 'Busy');
});

test('agent disconnect hands a ringing call to someone else', () => {
  const { d } = setup(['a', 'b']);
  const c = d.receiveCall({ from: '1111' });
  d.setOnline('a', false);
  assert.equal(c.agentId, 'b');
  assert.equal(d.getAgent('a').status, 'Offline');
});

test('caller hang-up while queued/ringing marks call abandoned and frees agent', () => {
  const { d } = setup(['a']);
  const c = d.receiveCall({ from: '1111' });
  d.hangup(c.id);
  assert.equal(c.state, 'abandoned');
  assert.equal(d.getAgent('a').currentCallId, null);
  assert.equal(d.listLiveCalls().length, 0);
});

test('oldest waiting call is served first', () => {
  const { d } = setup(['a']);
  d.setStatus('a', 'Busy');
  const first = d.receiveCall({ from: '1' });
  const second = d.receiveCall({ from: '2' });
  d.setStatus('a', 'Available');
  assert.equal(first.state, 'ringing');
  assert.equal(second.state, 'queued');
});

test('only the ringing agent can accept', () => {
  const { d } = setup(['a', 'b']);
  const c = d.receiveCall({ from: '1' });
  assert.throws(() => d.accept('b', c.id));
});
