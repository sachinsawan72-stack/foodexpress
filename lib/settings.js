// lib/settings.js - key/value platform settings stored in DB
const db = require('../db');

const get = (key, def = null) => {
  const r = db.prepare('SELECT value FROM settings WHERE key=?').get(key);
  return r ? r.value : def;
};
const num = (key, def = 0) => {
  const v = parseFloat(get(key, def));
  return Number.isNaN(v) ? def : v;
};
const set = (key, value) => db.prepare(
  'INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value'
).run(key, String(value));
const all = () => Object.fromEntries(db.prepare('SELECT key,value FROM settings').all().map((r) => [r.key, r.value]));

module.exports = { get, num, set, all };
