// lib/util.js - small shared helpers
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (msg, status = 400) => { throw new HttpError(status, msg); };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const intOr = (v, d) => { const n = parseInt(v, 10); return Number.isNaN(n) ? d : n; };
const dbNow = (d = new Date()) => d.toISOString().slice(0, 19).replace('T', ' ');

// Wraps a route handler so both thrown errors and rejected promises reach the error middleware
const wrap = (fn) => (req, res, next) => {
  try {
    const out = fn(req, res, next);
    if (out && typeof out.then === 'function') out.catch(next);
  } catch (e) { next(e); }
};

const toCsv = (rows) => {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v) => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
};
const sendCsv = (res, rows, name) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.csv"`);
  res.send(toCsv(rows));
};

// SQL snippet: convert a UTC datetime column to an IST calendar date
const ISTDATE = (col) => `date(${col}, '+330 minutes')`;

const pickKeys = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

// Indian mobile number: 10 digits starting with 6-9 (accepts +91 / 0 prefix)
const normPhone = (p) => {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (!/^[6-9]\d{9}$/.test(d)) bad('Enter a valid 10-digit mobile number');
  return d;
};

module.exports = { HttpError, bad, r2, intOr, dbNow, wrap, toCsv, sendCsv, ISTDATE, pickKeys, normPhone };
