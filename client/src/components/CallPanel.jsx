import { useEffect, useState } from 'react';
import { formatTime } from '../api.js';

const STATE_LABEL = {
  queued: 'Waiting',
  ringing: 'Ringing',
  active: 'On call',
  ended: 'Answered',
  abandoned: 'Missed',
  after_hours: 'After hours',
};

export default function CallPanel({ me, ringing, activeCall, queue, recent, onAccept, onReject, onEnd, onSimulate }) {
  const [testNumber, setTestNumber] = useState('01711000000');

  return (
    <div className="card">
      <div className="card-head">
        <h2>Calls</h2>
        <span className="pill">{queue.length} waiting</span>
      </div>

      {ringing && (
        <div className="ringing">
          <div className="ring-icon">📞</div>
          <div className="ring-body">
            <div className="label">Incoming call</div>
            <div className="number">{ringing.from}</div>
          </div>
          <div className="ring-actions">
            <button className="btn success" onClick={() => onAccept(ringing.id)}>Accept</button>
            <button className="btn ghost" onClick={() => onReject(ringing.id)}>Pass</button>
          </div>
        </div>
      )}

      {activeCall && (
        <div className="active-call">
          <div>
            <div className="label">On call with</div>
            <div className="number">{activeCall.from}</div>
            <Timer since={activeCall.answeredAt} />
          </div>
          <button className="btn danger" onClick={() => onEnd(activeCall.id)}>End call</button>
        </div>
      )}

      {!ringing && !activeCall && (
        <div className="idle muted">
          {me.status === 'Available' ? 'Waiting for the next call…' : `You are ${me.status} — set Available to receive calls.`}
        </div>
      )}

      {queue.length > 0 && (
        <>
          <h3>Waiting</h3>
          <ul className="call-list">
            {queue.map((c) => (
              <li key={c.id}>
                <span className="number-sm">{c.from}</span>
                <span className="muted">{formatTime(c.receivedAt)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3>Recent</h3>
      {recent.length === 0 ? (
        <div className="muted small">No calls yet today.</div>
      ) : (
        <ul className="call-list">
          {recent.map((c) => (
            <li key={c.id}>
              <span className="number-sm">{c.from}</span>
              <span className={`tag ${c.state}`}>{STATE_LABEL[c.state] || c.state}</span>
              <span className="muted">{formatTime(c.receivedAt)}</span>
            </li>
          ))}
        </ul>
      )}

      <details className="simulate">
        <summary>Send a test call</summary>
        <div className="row">
          <input value={testNumber} onChange={(e) => setTestNumber(e.target.value)} inputMode="tel" />
          <button className="btn" onClick={() => onSimulate(testNumber)}>Ring</button>
        </div>
        <div className="muted small">Goes through the same hours check and round-robin as a real call.</div>
      </details>
    </div>
  );
}

function Timer({ since }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!since) return null;
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  return <div className="timer">{String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}</div>;
}
