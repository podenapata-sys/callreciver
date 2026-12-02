'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { buildOrder, normalizePhone } = require('../src/orders');

test('normalizes phone numbers', () => {
  assert.equal(normalizePhone('+880 1711-123456'), '+8801711123456');
  assert.equal(normalizePhone('01711 123456'), '01711123456');
});

test('builds a valid COD order with totals; skips blank rows', () => {
  const { order, errors } = buildOrder({
    callerPhone: '01711-123456',
    customerName: 'Rahim',
    address: 'House 12, Road 5, Dhanmondi, Dhaka',
    items: [{ name: 'T-shirt', qty: 2, price: 450 }, { name: '', qty: '', price: '' }],
    deliveryCharge: 60,
  }, { agent: { id: 'a', name: 'A' } });
  assert.equal(errors, undefined);
  assert.equal(order.paymentMethod, 'COD');
  assert.equal(order.items.length, 1);
  assert.equal(order.subtotal, 900);
  assert.equal(order.total, 960);
  assert.equal(order.agentName, 'A');
});

test('rejects missing address, bad phone, bad items', () => {
  const { errors } = buildOrder({ callerPhone: '12', address: '', items: [{ name: 'x', qty: 0, price: -1 }] });
  assert.ok(errors.some((e) => e.includes('phone')));
  assert.ok(errors.some((e) => e.includes('address')));
  assert.ok(errors.some((e) => e.includes('quantity')));
  assert.ok(errors.some((e) => e.includes('price')));
});

test('requires at least one item', () => {
  const { errors } = buildOrder({ callerPhone: '01711123456', address: 'Some address 1', items: [] });
  assert.ok(errors.includes('Add at least one item'));
});
