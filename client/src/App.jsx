import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { socket, emit, loadSession, saveSession, postJSON } from './api.js';
import Login from './components/Login.jsx';
import StatusToggle from './components/StatusToggle.jsx';
import CallPanel from './components/CallPanel.jsx';
import OrderForm from './components/OrderForm.jsx';
import AgentsList from './components/AgentsList.jsx';
import RecentOrders from './components/RecentOrders.jsx';
import { useRinger } from './useRinger.js';

const LIVE = ['queued', 'ringing', 'active'];

export default function App() {
  const [session, setSession] = useState(loadSession);
  const [me, setMe] = useState(null);
  const [connected, setConnected] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [agents, setAgents] = useState([]);
  const [calls, setCalls] = useState([]); // live + recent, newest first
  const [orders, setOrders] = useState([]);
  const [hours, setHours] = useState(null);
  const [ringing, setRinging] = useState(null);
  const [toast, setToast] = useState('');
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const meIdRef = useRef(null);

  const flash = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  }, []);

  const login = useCallback(async (s) => {
    if (!socket.connected) socket.connect();
    const res = await emit('agent:login', s);
    if (!res.ok) {
      setLoginError(res.error);
      return false;
    }
    setLoginError('');
    meIdRef.current = res.agent.id;
    setMe(res.agent);
    setAgents(res.agents);
    setCalls(mergeCalls(res.liveCalls, res.recentCalls));
    setOrders(res.orders);
    setHours(res.hours);
    return true;
  }, []);

  // socket wiring
  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      // (Re)login on every (re)connect so a dropped wifi doesn't leave you invisible.
      if (sessionRef.current) login(sessionRef.current);
    };
    const onDisconnect = () => setConnected(false);
    const onAgents = (list) => {
      setAgents(list);
      const mine = list.find((a) => a.id === meIdRef.current);
      if (mine) setMe(mine);
    };
    const onCall = (call) => {
      setCalls((prev) => mergeCalls([call], prev));
      setRinging((r) => (r && r.id === call.id && call.state !== 'ringing' ? null : r));
    };
    const onRing = (call) => setRinging(call);
    const onRingCancel = ({ callId }) => setRinging((r) => (r && r.id === callId ? null : r));
    const onOrder = (o) => setOrders((prev) => [o, ...prev.filter((x) => x.id !== o.id)].slice(0, 50));

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('agents', onAgents);
    socket.on('call', onCall);
    socket.on('ring', onRing);
    socket.on('ring:cancel', onRingCancel);
    socket.on('order', onOrder);
    socket.on('hours', setHours);
    if (sessionRef.current) socket.connect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('agents', onAgents);
      socket.off('call', onCall);
      socket.off('ring', onRing);
      socket.off('ring:cancel', onRingCancel);
      socket.off('order', onOrder);
      socket.off('hours', setHours);
    };
  }, [login]);

  useRinger(Boolean(ringing));

  const myActiveCall = useMemo(
    () => (me ? calls.find((c) => c.agentId === me.id && c.state === 'active') : null),
    [calls, me],
  );
  const queue = useMemo(() => calls.filter((c) => c.state === 'queued'), [calls]);

  async function handleLogin(form) {
    const s = { ...form, status: 'Available' };
    const ok = await login(s);
    if (ok) {
      setSession(s);
      saveSession(s);
    }
  }

  async function handleLogout() {
    await emit('agent:status', { status: 'Offline' });
    saveSession(null);
    setSession(null);
    setMe(null);
    meIdRef.current = null;
    socket.disconnect();
  }

  async function changeStatus(status) {
    const res = await emit('agent:status', { status });
    if (!res.ok) return flash(res.error);
    const s = { ...session, status };
    setSession(s);
    saveSession(s);
  }

  async function callAction(event, callId) {
    const res = await emit(event, { callId });
    if (!res.ok) flash(res.error);
    if (event !== 'call:end') setRinging(null);
  }

  async function simulateCall(from) {
    const { data, status } = await postJSON('/api/calls/simulate', { from }, session.pin);
    if (status === 401) return flash('Wrong PIN');
    if (data && data.accepted === false) {
      flash(data.reason === 'outside_business_hours' ? `Closed: calls only ${data.hours.opensAt}–${data.hours.closesAt} Dhaka time` : data.error);
    }
  }

  if (!session || !me) {
    return <Login initial={session} error={loginError} onSubmit={handleLogin} connecting={Boolean(session) && !loginError} />;
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">☎</span> Call Desk
        </div>
        <HoursBadge hours={hours} />
        <div className={`conn ${connected ? 'ok' : 'bad'}`}>{connected ? 'Live' : 'Reconnecting…'}</div>
        <div className="spacer" />
        <StatusToggle value={me.status} onChange={changeStatus} disabled={!connected} />
        <div className="me">
          {me.name}
          <button className="link" onClick={handleLogout}>Log out</button>
        </div>
      </header>

      <main className="workspace">
        <section className="col">
          <CallPanel
            me={me}
            ringing={ringing}
            activeCall={myActiveCall}
            queue={queue}
            recent={calls.filter((c) => !LIVE.includes(c.state)).slice(0, 15)}
            onAccept={(id) => callAction('call:accept', id)}
            onReject={(id) => callAction('call:reject', id)}
            onEnd={(id) => callAction('call:end', id)}
            onSimulate={simulateCall}
          />
          <AgentsList agents={agents} meId={me.id} />
        </section>
        <section className="col">
          <OrderForm me={me} pin={session.pin} activeCall={myActiveCall} onSaved={(o) => flash(`Order #${o.orderNo} saved — ${o.customerName || o.callerPhone}`)} />
          <RecentOrders orders={orders} />
        </section>
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function HoursBadge({ hours }) {
  if (!hours) return null;
  return (
    <div className={`hours ${hours.open ? 'open' : 'closed'}`} title={`Business hours ${hours.opensAt}–${hours.closesAt} ${hours.timeZone}`}>
      {hours.open ? 'Open' : 'Closed'} · {hours.localTime} Dhaka
    </div>
  );
}

function mergeCalls(incoming, existing) {
  const map = new Map(existing.map((c) => [c.id, c]));
  for (const c of incoming) map.set(c.id, c);
  return [...map.values()].sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1)).slice(0, 100);
}
