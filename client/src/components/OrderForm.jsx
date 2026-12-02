import { useEffect, useMemo, useState } from 'react';
import { postJSON, money } from '../api.js';

const blankItem = () => ({ name: '', qty: 1, price: '' });
const blankForm = () => ({ callerPhone: '', customerName: '', address: '', area: '', notes: '', deliveryCharge: 60, items: [blankItem()] });

export default function OrderForm({ me, pin, activeCall, onSaved }) {
  const [form, setForm] = useState(blankForm);
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState(false);

  // When a call is answered, pre-fill the caller's number.
  useEffect(() => {
    if (activeCall) setForm((f) => (f.callerPhone ? f : { ...f, callerPhone: activeCall.from }));
  }, [activeCall?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const subtotal = useMemo(
    () => form.items.reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.price) || 0), 0),
    [form.items],
  );
  const total = subtotal + (Number(form.deliveryCharge) || 0);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const setItem = (i, key) => (e) => {
    const items = form.items.map((it, j) => (j === i ? { ...it, [key]: e.target.value } : it));
    setForm({ ...form, items });
  };
  const addItem = () => setForm({ ...form, items: [...form.items, blankItem()] });
  const removeItem = (i) => setForm({ ...form, items: form.items.length > 1 ? form.items.filter((_, j) => j !== i) : [blankItem()] });

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setErrors([]);
    const payload = {
      ...form,
      agentId: me.id,
      callId: activeCall?.id || '',
      items: form.items.map((it) => ({ name: it.name, qty: Number(it.qty), price: Number(it.price) })),
    };
    const { ok, status, data } = await postJSON('/api/orders', payload, pin);
    setSaving(false);
    if (ok) {
      onSaved(data);
      setForm(blankForm());
    } else if (status === 401) {
      setErrors(['Wrong team PIN — log out and sign in again.']);
    } else {
      setErrors(data?.errors || ['Could not save the order. Check your connection and try again.']);
    }
  }

  return (
    <form className="card order-form" onSubmit={submit}>
      <div className="card-head">
        <h2>Cash on Delivery order</h2>
        {activeCall && <span className="pill live">Linked to current call</span>}
      </div>

      <div className="grid2">
        <label>
          Caller phone *
          <input value={form.callerPhone} onChange={set('callerPhone')} inputMode="tel" placeholder="01XXXXXXXXX" required />
        </label>
        <label>
          Customer name
          <input value={form.customerName} onChange={set('customerName')} />
        </label>
      </div>
      <label>
        Delivery address *
        <textarea rows={2} value={form.address} onChange={set('address')} placeholder="House, road, area, city" required />
      </label>
      <label>
        Area / thana
        <input value={form.area} onChange={set('area')} placeholder="e.g. Mirpur 10" />
      </label>

      <div className="items">
        <div className="items-head">
          <span>Item</span>
          <span>Qty</span>
          <span>Unit price (৳)</span>
          <span />
        </div>
        {form.items.map((it, i) => (
          <div className="item-row" key={i}>
            <input value={it.name} onChange={setItem(i, 'name')} placeholder="Product / size / colour" aria-label={`Item ${i + 1} name`} />
            <input value={it.qty} onChange={setItem(i, 'qty')} type="number" min="1" step="1" aria-label={`Item ${i + 1} quantity`} />
            <input value={it.price} onChange={setItem(i, 'price')} type="number" min="0" step="any" aria-label={`Item ${i + 1} price`} />
            <button type="button" className="icon-btn" onClick={() => removeItem(i)} aria-label={`Remove item ${i + 1}`}>✕</button>
          </div>
        ))}
        <button type="button" className="btn ghost small" onClick={addItem}>+ Add item</button>
      </div>

      <div className="grid2">
        <label>
          Delivery charge (৳)
          <input value={form.deliveryCharge} onChange={set('deliveryCharge')} type="number" min="0" step="any" />
        </label>
        <label>
          Notes
          <input value={form.notes} onChange={set('notes')} placeholder="Delivery time, landmark…" />
        </label>
      </div>

      <div className="totals">
        <span>Subtotal {money(subtotal)}</span>
        <strong>Collect on delivery: {money(total)}</strong>
      </div>

      {errors.length > 0 && (
        <ul className="error">
          {errors.map((er) => <li key={er}>{er}</li>)}
        </ul>
      )}

      <button className="btn primary wide" disabled={saving}>{saving ? 'Saving…' : 'Save order'}</button>
    </form>
  );
}
