'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_CALL_LOG = 5000;

/**
 * Tiny JSON-file database. Zero native dependencies (no SQLite build step),
 * fine for a sales team's volume of calls and orders. Writes go to a temp file
 * and are renamed into place, so a crash mid-write never corrupts the file.
 */
class JsonDB {
  constructor(file) {
    this.file = path.resolve(file);
    this.data = { agents: [], calls: [], orders: [], nextOrderNo: 1001 };
    this._load();
  }

  _load() {
    if (!fs.existsSync(this.file)) {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      this._save();
      return;
    }
    const raw = fs.readFileSync(this.file, 'utf8');
    const parsed = raw.trim() ? JSON.parse(raw) : {};
    this.data = { ...this.data, ...parsed };
  }

  _save() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  // agents (identity only; live status is kept in memory by the distributor)
  listAgents() {
    return this.data.agents;
  }

  upsertAgent(agent) {
    const i = this.data.agents.findIndex((a) => a.id === agent.id);
    if (i === -1) this.data.agents.push(agent);
    else this.data.agents[i] = { ...this.data.agents[i], ...agent };
    this._save();
    return agent;
  }

  // call log
  logCall(call) {
    const i = this.data.calls.findIndex((c) => c.id === call.id);
    if (i === -1) this.data.calls.push(call);
    else this.data.calls[i] = call;
    if (this.data.calls.length > MAX_CALL_LOG) {
      this.data.calls = this.data.calls.slice(-MAX_CALL_LOG);
    }
    this._save();
  }

  recentCalls(limit = 50) {
    return this.data.calls.slice(-limit).reverse();
  }

  // orders
  addOrder(order) {
    const saved = { ...order, orderNo: this.data.nextOrderNo };
    this.data.nextOrderNo += 1;
    this.data.orders.push(saved);
    this._save();
    return saved;
  }

  updateOrder(id, patch) {
    const o = this.data.orders.find((x) => x.id === id);
    if (!o) return null;
    Object.assign(o, patch);
    this._save();
    return o;
  }

  recentOrders(limit = 50) {
    return this.data.orders.slice(-limit).reverse();
  }
}

module.exports = { JsonDB };
