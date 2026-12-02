'use strict';

const { EventEmitter } = require('node:events');
const crypto = require('node:crypto');

const STATUSES = ['Available', 'Busy', 'Offline'];

/**
 * Round-robin call distributor.
 *
 * Agents have a status chosen by the agent (Available / Busy / Offline) and a
 * presence flag (dashboard socket connected). A call is only offered to an agent
 * who is Available, online and not already ringing / on a call.
 *
 * Call lifecycle:
 *   queued  -> ringing (offered to one agent)
 *   ringing -> active  (agent accepted)          | queued again (rejected / ring timeout)
 *   active  -> ended   (agent ended)
 *   queued|ringing -> abandoned (caller hung up)
 *
 * Fairness: a pointer walks the agent list; after an agent is offered a call the
 * pointer moves past them, so the next call starts with the next agent.
 * An agent who lets a call ring out is set to Busy so calls stop going to an
 * empty desk. An agent who rejects a call is not offered that same call again.
 *
 * Events: 'agents' (list), 'call' (call object, on every change),
 *         'ring' ({ agentId, call }), 'ring:cancel' ({ agentId, callId })
 */
class CallDistributor extends EventEmitter {
  constructor({ ringTimeoutMs = 20000, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
    super();
    this.ringTimeoutMs = ringTimeoutMs;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.agents = new Map(); // id -> agent
    this.order = []; // agent ids, round-robin order
    this.rrIndex = 0;
    this.calls = new Map(); // id -> call (live calls only: queued/ringing/active)
    this.queue = []; // call ids waiting for an agent, FIFO
    this.timers = new Map(); // callId -> ring timer
  }

  // ---------- agents ----------

  addAgent({ id, name, phone = '' }) {
    if (this.agents.has(id)) return this.agents.get(id);
    const agent = { id, name, phone, status: 'Offline', online: false, currentCallId: null };
    this.agents.set(id, agent);
    this.order.push(id);
    return agent;
  }

  getAgent(id) {
    return this.agents.get(id) || null;
  }

  listAgents() {
    return this.order.map((id) => ({ ...this.agents.get(id) }));
  }

  setOnline(agentId, online) {
    const agent = this._agent(agentId);
    agent.online = online;
    if (!online) {
      // Dashboard closed: never route to them, and hand back any ringing call.
      agent.status = 'Offline';
      this._releaseRinging(agent, { excludeAgent: false });
    }
    this._emitAgents();
    this.dispatch();
    return agent;
  }

  setStatus(agentId, status) {
    if (!STATUSES.includes(status)) throw new Error(`Invalid status "${status}"`);
    const agent = this._agent(agentId);
    agent.status = status;
    if (status !== 'Available') this._releaseRinging(agent, { excludeAgent: false });
    this._emitAgents();
    this.dispatch();
    return agent;
  }

  // ---------- calls ----------

  /** Register a new inbound call and try to route it immediately. */
  receiveCall({ from, to = '', providerCallId = '', source = 'webhook' }) {
    const call = {
      id: crypto.randomUUID(),
      providerCallId,
      from,
      to,
      source,
      state: 'queued',
      agentId: null,
      rejectedBy: [],
      receivedAt: new Date().toISOString(),
      answeredAt: null,
      endedAt: null,
    };
    this.calls.set(call.id, call);
    this.queue.push(call.id);
    this._emitCall(call);
    this.dispatch();
    return call;
  }

  getCall(id) {
    return this.calls.get(id) || null;
  }

  findByProviderId(providerCallId) {
    if (!providerCallId) return null;
    for (const c of this.calls.values()) if (c.providerCallId === providerCallId) return c;
    return null;
  }

  listLiveCalls() {
    return [...this.calls.values()];
  }

  accept(agentId, callId) {
    const call = this._call(callId);
    if (call.state !== 'ringing' || call.agentId !== agentId) {
      throw new Error('This call is no longer ringing for you');
    }
    this._clearRingTimer(callId);
    call.state = 'active';
    call.answeredAt = new Date().toISOString();
    this._emitCall(call);
    this._emitAgents();
    return call;
  }

  reject(agentId, callId) {
    const call = this._call(callId);
    if (call.state !== 'ringing' || call.agentId !== agentId) {
      throw new Error('This call is no longer ringing for you');
    }
    this._returnToQueue(call, { excludeAgent: true });
    this._emitAgents();
    this.dispatch();
    return call;
  }

  end(agentId, callId) {
    const call = this._call(callId);
    if (call.agentId !== agentId || call.state !== 'active') {
      throw new Error('You are not on this call');
    }
    return this._finish(call, 'ended');
  }

  /** Caller hung up before / during the call (provider status callback). */
  hangup(callId) {
    const call = this._call(callId);
    if (call.state === 'active') return this._finish(call, 'ended');
    return this._finish(call, 'abandoned');
  }

  /** Offer queued calls (oldest first) to the next free agents in round-robin order. */
  dispatch() {
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const callId of this.queue) {
        const call = this.calls.get(callId);
        const agent = this._nextAgent(new Set(call.rejectedBy));
        if (!agent) continue; // try later calls: they may have a different reject list
        this._ring(call, agent);
        progressed = true;
        break; // queue changed; restart scan from the oldest call
      }
    }
  }

  // ---------- internals ----------

  _isFree(agent) {
    return agent.online && agent.status === 'Available' && !agent.currentCallId;
  }

  _nextAgent(excluded) {
    const n = this.order.length;
    for (let i = 0; i < n; i += 1) {
      const idx = (this.rrIndex + i) % n;
      const agent = this.agents.get(this.order[idx]);
      if (this._isFree(agent) && !excluded.has(agent.id)) {
        this.rrIndex = (idx + 1) % n;
        return agent;
      }
    }
    return null;
  }

  _ring(call, agent) {
    this.queue = this.queue.filter((id) => id !== call.id);
    call.state = 'ringing';
    call.agentId = agent.id;
    agent.currentCallId = call.id;
    const timer = this.setTimer(() => this._ringTimeout(call.id), this.ringTimeoutMs);
    if (timer && typeof timer.unref === 'function') timer.unref();
    this.timers.set(call.id, timer);
    this._emitCall(call);
    this._emitAgents();
    this.emit('ring', { agentId: agent.id, call: { ...call } });
  }

  _ringTimeout(callId) {
    const call = this.calls.get(callId);
    if (!call || call.state !== 'ringing') return;
    const agent = this.agents.get(call.agentId);
    this.timers.delete(callId);
    this._returnToQueue(call, { excludeAgent: true, putFirst: true });
    if (agent) agent.status = 'Busy'; // nobody at the desk: stop routing to them
    this._emitAgents();
    this.dispatch();
  }

  _releaseRinging(agent, { excludeAgent }) {
    if (!agent.currentCallId) return;
    const call = this.calls.get(agent.currentCallId);
    if (call && call.state === 'ringing') this._returnToQueue(call, { excludeAgent, putFirst: true });
  }

  _returnToQueue(call, { excludeAgent, putFirst = true }) {
    const agent = this.agents.get(call.agentId);
    this._clearRingTimer(call.id);
    if (agent) {
      agent.currentCallId = null;
      this.emit('ring:cancel', { agentId: agent.id, callId: call.id });
    }
    if (excludeAgent && call.agentId && !call.rejectedBy.includes(call.agentId)) {
      call.rejectedBy.push(call.agentId);
    }
    call.state = 'queued';
    call.agentId = null;
    // A call that was already waiting keeps its place at the front of the line.
    if (putFirst) this.queue.unshift(call.id);
    else this.queue.push(call.id);
    this._emitCall(call);
  }

  _finish(call, state) {
    this._clearRingTimer(call.id);
    this.queue = this.queue.filter((id) => id !== call.id);
    const agent = call.agentId ? this.agents.get(call.agentId) : null;
    if (agent && agent.currentCallId === call.id) {
      agent.currentCallId = null;
      if (state === 'abandoned') this.emit('ring:cancel', { agentId: agent.id, callId: call.id });
    }
    call.state = state;
    call.endedAt = new Date().toISOString();
    this.calls.delete(call.id);
    this._emitCall(call);
    this._emitAgents();
    this.dispatch();
    return call;
  }

  _clearRingTimer(callId) {
    const t = this.timers.get(callId);
    if (t) {
      this.clearTimer(t);
      this.timers.delete(callId);
    }
  }

  _agent(id) {
    const a = this.agents.get(id);
    if (!a) throw new Error('Unknown agent');
    return a;
  }

  _call(id) {
    const c = this.calls.get(id);
    if (!c) throw new Error('Unknown or finished call');
    return c;
  }

  _emitAgents() {
    this.emit('agents', this.listAgents());
  }

  _emitCall(call) {
    this.emit('call', { ...call, rejectedBy: [...call.rejectedBy] });
  }
}

module.exports = { CallDistributor, STATUSES };
