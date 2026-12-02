'use strict';

const crypto = require('node:crypto');

/** Keep a leading + and digits only: "+880 1711-123456" -> "+8801711123456". */
function normalizePhone(raw) {
  const s = String(raw || '').trim();
  const digits = s.replace(/\D/g, '');
  return (s.startsWith('+') ? '+' : '') + digits;
}

function str(v, max) {
  return String(v ?? '').trim().slice(0, max);
}

/**
 * Validate a Cash-on-Delivery order coming from the dashboard form.
 * Returns { order } or { errors: [...] }.
 */
function buildOrder(input, { agent = null } = {}) {
  const errors = [];
  const body = input || {};

  const callerPhone = normalizePhone(body.callerPhone);
  const digitCount = callerPhone.replace('+', '').length;
  if (digitCount < 6 || digitCount > 15) errors.push('Caller phone must have 6–15 digits');

  const customerName = str(body.customerName, 120);

  const address = str(body.address, 500);
  if (address.length < 5) errors.push('Delivery address is required');

  const area = str(body.area, 120);
  const notes = str(body.notes, 500);

  const rawItems = Array.isArray(body.items) ? body.items : [];
  const items = [];
  rawItems.forEach((it, i) => {
    const name = str(it && it.name, 200);
    const qty = Number(it && it.qty);
    const price = Number(it && it.price);
    if (!name && !qty && !price) return; // blank row in the form
    if (!name) errors.push(`Item ${i + 1}: name is required`);
    if (!Number.isInteger(qty) || qty < 1 || qty > 10000) errors.push(`Item ${i + 1}: quantity must be a whole number ≥ 1`);
    if (!Number.isFinite(price) || price < 0) errors.push(`Item ${i + 1}: price must be 0 or more`);
    items.push({ name, qty, price });
  });
  if (items.length === 0) errors.push('Add at least one item');

  const deliveryCharge = body.deliveryCharge === undefined || body.deliveryCharge === '' ? 0 : Number(body.deliveryCharge);
  if (!Number.isFinite(deliveryCharge) || deliveryCharge < 0) errors.push('Delivery charge must be 0 or more');

  if (errors.length) return { errors };

  const subtotal = round2(items.reduce((sum, it) => sum + it.qty * it.price, 0));
  const total = round2(subtotal + deliveryCharge);

  return {
    order: {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      paymentMethod: 'COD',
      status: 'new',
      callerPhone,
      customerName,
      address,
      area,
      items,
      subtotal,
      deliveryCharge: round2(deliveryCharge),
      total,
      notes,
      callId: str(body.callId, 64) || null,
      agentId: agent ? agent.id : null,
      agentName: agent ? agent.name : null,
      sheetsSync: 'skipped',
    },
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

module.exports = { buildOrder, normalizePhone };
