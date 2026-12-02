'use strict';

/**
 * Optional: forward each order to a Google Apps Script web app that appends a
 * row to a Google Sheet (free). See README for the script. The order is always
 * saved locally first; a Sheets failure never loses the order.
 */
async function pushOrderToSheets(url, order, { timeoutMs = 10000 } = {}) {
  if (!url) return 'skipped';
  const row = {
    orderNo: order.orderNo,
    createdAt: order.createdAt,
    callerPhone: order.callerPhone,
    customerName: order.customerName,
    address: order.address,
    area: order.area,
    items: order.items.map((i) => `${i.name} x${i.qty} @${i.price}`).join('; '),
    subtotal: order.subtotal,
    deliveryCharge: order.deliveryCharge,
    total: order.total,
    notes: order.notes,
    agentName: order.agentName,
    paymentMethod: order.paymentMethod,
  };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(row),
      redirect: 'follow', // Apps Script answers with a 302 to the result
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok ? 'synced' : `failed: HTTP ${res.status}`;
  } catch (err) {
    return `failed: ${err.message}`;
  }
}

module.exports = { pushOrderToSheets };
