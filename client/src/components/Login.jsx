import { useState } from 'react';

export default function Login({ initial, error, onSubmit, connecting }) {
  const [name, setName] = useState(initial?.name || '');
  const [phone, setPhone] = useState(initial?.phone || '');
  const [pin, setPin] = useState(initial?.pin || '');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    await onSubmit({ name: name.trim(), phone: phone.trim(), pin });
    setBusy(false);
  }

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <h1>☎ Call Desk</h1>
        <p className="muted">Sales agent sign-in</p>
        <label>
          Your name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Asha" required autoFocus />
        </label>
        <label>
          Your phone <span className="muted">(optional — calls can be forwarded here)</span>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+8801XXXXXXXXX" inputMode="tel" />
        </label>
        <label>
          Team PIN <span className="muted">(if your manager set one)</span>
          <input value={pin} onChange={(e) => setPin(e.target.value)} type="password" inputMode="numeric" />
        </label>
        {error && <div className="error">{error}</div>}
        {connecting && !error && <div className="muted">Reconnecting…</div>}
        <button className="btn primary" disabled={busy || !name.trim()}>
          {busy ? 'Signing in…' : 'Start shift'}
        </button>
      </form>
    </div>
  );
}
