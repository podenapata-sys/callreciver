import { io } from 'socket.io-client';

export const socket = io({ autoConnect: false, transports: ['websocket', 'polling'] });

const SESSION_KEY = 'calldesk.session';

export function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY)) || null;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

export function emit(event, data) {
  return socket.timeout(8000).emitWithAck(event, data).catch(() => ({ ok: false, error: 'Server did not respond' }));
}

export async function postJSON(url, body, pin) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-dashboard-pin': pin || '' },
    body: JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  return { ok: res.ok, status: res.status, data };
}

export function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' });
}

export function money(n) {
  return `৳${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}
