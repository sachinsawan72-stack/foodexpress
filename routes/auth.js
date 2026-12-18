// routes/auth.js - /api/auth  (mobile OTP, email+password, Google login, profile)
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { bad, wrap, normPhone } = require('../lib/util');
const { sign, auth, publicUser } = require('../lib/auth');
const { sendOtp, checkOtp, DEV_MODE } = require('../lib/otp');

const router = express.Router();
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';

const session = (user) => ({ token: sign(user), user: publicUser(user) });

// Public config for the frontends
router.get('/config', wrap((req, res) => {
  res.json({ googleClientId: GOOGLE_CLIENT_ID || null, demoMode: DEV_MODE, platform: 'FoodExpress' });
}));

// 1) Mobile number + OTP
router.post('/otp/send', wrap((req, res) => {
  const { phone, dev_otp } = sendOtp(req.body.phone);
  res.json({ ok: true, phone, message: 'OTP sent to +91 ' + phone, dev_otp });
}));

router.post('/otp/verify', wrap((req, res) => {
  const phone = checkOtp(req.body.phone, req.body.otp);
  let user = db.prepare('SELECT * FROM users WHERE phone=?').get(phone);
  let isNew = false;
  if (!user) {
    const name = String(req.body.name || '').trim() || 'Customer';
    const id = db.prepare('INSERT INTO users (name,phone,role) VALUES (?,?,?)').run(name, phone, 'customer').lastInsertRowid;
    user = db.prepare('SELECT * FROM users WHERE id=?').get(id);
    isNew = true;
  }
  if (user.blocked) bad('Your account has been blocked. Contact support.', 403);
  res.json({ ...session(user), isNew });
}));

// 2) Email / mobile + password (admins, restaurant partners, delivery partners, demo customer)
router.post('/login', wrap((req, res) => {
  const id = String(req.body.identifier || req.body.email || '').trim().toLowerCase();
  if (!id || !req.body.password) bad('Enter your email/mobile and password');
  const user = id.includes('@')
    ? db.prepare('SELECT * FROM users WHERE email=?').get(id)
    : db.prepare('SELECT * FROM users WHERE phone=?').get(id.replace(/\D/g, '').slice(-10));
  if (!user || !user.password || !bcrypt.compareSync(String(req.body.password), user.password)) bad('Incorrect login details', 401);
  if (user.blocked) bad('Your account has been blocked. Contact support.', 403);
  res.json(session(user));
}));

// 3) Google login. Production: set GOOGLE_CLIENT_ID and send the Google ID token as `id_token`.
//    Demo (no client id configured): send { demo_email, demo_name }.
router.post('/google', wrap(async (req, res) => {
  let profile;
  if (req.body.id_token) {
    if (!GOOGLE_CLIENT_ID) bad('Google login is not configured on this server', 501);
    const resp = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(req.body.id_token));
    const d = await resp.json();
    if (!resp.ok || d.aud !== GOOGLE_CLIENT_ID) bad('Invalid Google sign-in', 401);
    profile = { email: String(d.email).toLowerCase(), name: d.name || d.email, sub: d.sub };
  } else if (!GOOGLE_CLIENT_ID && req.body.demo_email) {
    if (!/^\S+@\S+\.\S+$/.test(req.body.demo_email)) bad('Enter a valid email');
    profile = { email: String(req.body.demo_email).toLowerCase(), name: req.body.demo_name || String(req.body.demo_email).split('@')[0], sub: 'demo-' + req.body.demo_email };
  } else bad('Google sign-in failed');
  let user = db.prepare('SELECT * FROM users WHERE google_id=? OR email=?').get(profile.sub, profile.email);
  if (!user) {
    const id = db.prepare('INSERT INTO users (name,email,google_id,role) VALUES (?,?,?,?)').run(profile.name, profile.email, profile.sub, 'customer').lastInsertRowid;
    user = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  } else if (!user.google_id) db.prepare('UPDATE users SET google_id=? WHERE id=?').run(profile.sub, user.id);
  if (user.blocked) bad('Your account has been blocked. Contact support.', 403);
  res.json(session(user));
}));

router.get('/me', auth, wrap((req, res) => {
  const out = { user: publicUser(req.user) };
  if (req.user.role === 'restaurant') out.restaurant = db.prepare('SELECT id,name,status,emoji,image FROM restaurants WHERE owner_id=?').get(req.user.id) || null;
  if (req.user.role === 'delivery') out.delivery = db.prepare('SELECT * FROM delivery_profiles WHERE user_id=?').get(req.user.id) || null;
  if (req.user.role === 'admin') out.permissions = require('../lib/auth').permissionsOf(req.user);
  res.json(out);
}));

router.put('/profile', auth, wrap((req, res) => {
  const name = String(req.body.name || req.user.name).trim();
  if (name.length < 2) bad('Enter your name');
  let email = req.body.email === undefined ? req.user.email : String(req.body.email || '').trim().toLowerCase() || null;
  if (email) {
    if (!/^\S+@\S+\.\S+$/.test(email)) bad('Enter a valid email');
    const ex = db.prepare('SELECT id FROM users WHERE email=? AND id!=?').get(email, req.user.id);
    if (ex) bad('This email is already used by another account');
  }
  db.prepare('UPDATE users SET name=?, email=? WHERE id=?').run(name, email, req.user.id);
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)) });
}));

router.post('/password', auth, wrap((req, res) => {
  const { old_password, new_password } = req.body;
  if (!new_password || String(new_password).length < 6) bad('Password must be at least 6 characters');
  if (req.user.password && !bcrypt.compareSync(String(old_password || ''), req.user.password)) bad('Current password is incorrect');
  db.prepare('UPDATE users SET password=? WHERE id=?').run(bcrypt.hashSync(String(new_password), 10), req.user.id);
  res.json({ ok: true });
}));

// Save the customer's last known location / address
router.post('/location', auth, wrap((req, res) => {
  const { lat, lng, address } = req.body;
  if (Number.isNaN(+lat) || Number.isNaN(+lng)) bad('Invalid location');
  db.prepare('UPDATE users SET last_lat=?, last_lng=?, last_address=? WHERE id=?').run(+lat, +lng, String(address || '').slice(0, 250), req.user.id);
  res.json({ ok: true });
}));

module.exports = router;
