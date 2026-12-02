'use strict';

/**
 * Business-hours check, evaluated in a fixed IANA time zone (default Asia/Dhaka)
 * regardless of the server's own clock zone. The window is [open, close):
 * 08:00:00 is open, 21:59:59 is open, 22:00:00 is closed.
 */

function parseHHMM(value, label) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value).trim());
  if (!m) throw new Error(`${label} must look like HH:MM, got "${value}"`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min !== 0)) {
    throw new Error(`${label} is not a valid time: "${value}"`);
  }
  return h * 60 + min;
}

function createBusinessHours({ timeZone = 'Asia/Dhaka', open = '08:00', close = '22:00' } = {}) {
  const openMin = parseHHMM(open, 'OPEN_TIME');
  const closeMin = parseHHMM(close, 'CLOSE_TIME');
  if (closeMin <= openMin) throw new Error('CLOSE_TIME must be later than OPEN_TIME');

  // Throws RangeError early if the zone name is invalid.
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  function localMinutes(date) {
    let hour = 0;
    let minute = 0;
    for (const p of fmt.formatToParts(date)) {
      if (p.type === 'hour') hour = Number(p.value);
      if (p.type === 'minute') minute = Number(p.value);
    }
    return hour * 60 + minute;
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function isOpen(date = new Date()) {
    const t = localMinutes(date);
    return t >= openMin && t < closeMin;
  }

  function status(date = new Date()) {
    const t = localMinutes(date);
    return {
      open: t >= openMin && t < closeMin,
      timeZone,
      localTime: `${pad(Math.floor(t / 60))}:${pad(t % 60)}`,
      opensAt: open,
      closesAt: close,
    };
  }

  return { isOpen, status };
}

module.exports = { createBusinessHours, parseHHMM };
