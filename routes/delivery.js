// routes/delivery.js - Delivery Partner App API (mounted at /api/delivery)
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { wrap, bad, r2, intOr, normPhone, ISTDATE } = require('../lib/util');
const { auth, requireRole, sign, publicUser } = require('../lib/auth');
const { upload, urlOf } = require('../lib/upload');
const { haversine, travelMinutes } = require('../lib/geo');
const O = require('../lib/orders');
const S = require('../lib/settings');
const { notify } = require('../lib/notify');

const router = express.Router();

// ---------- Registration (public) ----------
router.post('/register', wrap((req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim(), phone = normPhone(b.phone);
  if (name.length < 2) bad('Enter your full name');
  if (String(b.password || '').length < 6) bad('Password must be at least 6 characters');
  if (b.email && !/^\S+@\S+\.\S+$/.test(b.email)) bad('Enter a valid email');
  if (!['Bike', 'Scooter', 'Bicycle'].includes(b.vehicle_type)) bad('Select your vehicle type');
  if (db.prepare('SELECT 1 FROM users WHERE phone=? OR (email IS NOT NULL AND email=?)').get(phone, b.email ? String(b.email).toLowerCase() : null)) bad('An account with this mobile/email already exists');
  const uid = Number(db.prepare('INSERT INTO users (name,phone,email,password,role) VALUES (?,?,?,?,?)').run(name, phone, b.email ? String(b.email).toLowerCase() : null, bcrypt.hashSync(String(b.password), 10), 'delivery').lastInsertRowid);
  db.prepare('INSERT INTO delivery_profiles (user_id,vehicle_type,vehicle_no,city_id,kyc_status) VALUES (?,?,?,1,?)').run(uid, b.vehicle_type, String(b.vehicle_no || '').toUpperCase().slice(0, 15), 'not_submitted');
  res.status(201).json({ token: sign({ id: uid, role: 'delivery' }), user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(uid)) });
}));

router.use(auth, requireRole('delivery'));
const prof = (id) => db.prepare('SELECT * FROM delivery_profiles WHERE user_id=?').get(id);
const needApproved = (req, res, next) => {
  const p = prof(req.user.id);
  if (!p || p.kyc_status !== 'approved') return next(Object.assign(new Error('Your KYC is not approved yet'), { status: 403 }));
  req.profile = p; next();
};

// ---------- KYC ----------
router.get('/profile', wrap((req, res) => {
  const p = prof(req.user.id);
  res.json({ ...p, name: req.user.name, phone: req.user.phone, email: req.user.email, wallet: req.user.wallet });
}));
router.post('/kyc', upload.fields([{ name: 'selfie', maxCount: 1 }, { name: 'aadhaar', maxCount: 1 }, { name: 'license', maxCount: 1 }]), wrap((req, res) => {
  const b = req.body || {}, p = prof(req.user.id);
  if (p.kyc_status === 'approved') bad('Your KYC is already approved');
  if (!/^\d{12}$/.test(String(b.aadhaar_no || '').replace(/\s/g, ''))) bad('Aadhaar number must be 12 digits');
  if (!/^[A-Z]{5}\d{4}[A-Z]$/i.test(String(b.pan_no || '').trim())) bad('Enter a valid PAN (for example ABCDE1234F)');
  if (b.vehicle_type !== 'Bicycle' && String(b.dl_no || '').trim().length < 8) bad('Enter your driving licence number');
  const f = req.files || {};
  if (!f.selfie && !p.selfie_url) bad('Upload a selfie');
  if (!f.aadhaar && !p.aadhaar_url) bad('Upload your Aadhaar card photo');
  if (b.vehicle_type !== 'Bicycle' && !f.license && !p.license_url) bad('Upload your driving licence photo');
  // only the last 4 digits of Aadhaar are stored
  db.prepare(`UPDATE delivery_profiles SET aadhaar_last4=?, pan_no=?, dl_no=?, vehicle_type=COALESCE(?,vehicle_type), vehicle_no=COALESCE(?,vehicle_no), payout_upi=?,
    selfie_url=COALESCE(?,selfie_url), aadhaar_url=COALESCE(?,aadhaar_url), license_url=COALESCE(?,license_url), kyc_status='pending', kyc_note=NULL WHERE user_id=?`)
    .run(String(b.aadhaar_no).replace(/\s/g, '').slice(-4), String(b.pan_no).toUpperCase(), String(b.dl_no || '').toUpperCase(), b.vehicle_type || null, b.vehicle_no ? String(b.vehicle_no).toUpperCase() : null,
      b.payout_upi || null, f.selfie ? urlOf(f.selfie[0]) : null, f.aadhaar ? urlOf(f.aadhaar[0]) : null, f.license ? urlOf(f.license[0]) : null, req.user.id);
  for (const a of db.prepare("SELECT id FROM users WHERE role='admin'").all()) notify(a.id, 'KYC submitted', `${req.user.name} submitted KYC documents`, { kind: 'kyc' });
  res.json({ ok: true });
}));

// ---------- Online / offline + GPS ----------
router.post('/status', needApproved, wrap((req, res) => {
  const online = req.body.online ? 1 : 0;
  if (online && (Number.isNaN(+req.body.lat) || req.body.lat == null)) bad('Turn on GPS to go online');
  if (!online && db.prepare("SELECT COUNT(*) n FROM orders WHERE delivery_partner_id=? AND status IN ('accepted','preparing','ready','picked_up')").get(req.user.id).n)
    bad('Finish your active deliveries before going offline');
  db.prepare('UPDATE delivery_profiles SET is_online=?, lat=COALESCE(?,lat), lng=COALESCE(?,lng), loc_updated_at=datetime(\'now\') WHERE user_id=?')
    .run(online, req.body.lat == null ? null : +req.body.lat, req.body.lng == null ? null : +req.body.lng, req.user.id);
  res.json({ online });
}));
router.post('/location', needApproved, wrap((req, res) => {
  if (Number.isNaN(+req.body.lat) || Number.isNaN(+req.body.lng) || req.body.lat == null) bad('Invalid location');
  db.prepare("UPDATE delivery_profiles SET lat=?, lng=?, loc_updated_at=datetime('now') WHERE user_id=?").run(+req.body.lat, +req.body.lng, req.user.id);
  res.json({ ok: true });
}));

// ---------- Delivery requests ----------
const earningFor = (km) => r2(S.num('partner_base_pay', 25) + S.num('partner_per_km_pay', 7) * km);

// Orders waiting for a partner: delivery orders that are accepted/preparing/ready and have nobody assigned
router.get('/requests', needApproved, wrap((req, res) => {
  const p = req.profile;
  if (!p.is_online) return res.json([]);
  const rows = db.prepare(`SELECT o.*, r.name AS rname, r.address AS raddr, r.lat AS rlat, r.lng AS rlng FROM orders o JOIN restaurants r ON r.id=o.restaurant_id
    WHERE o.order_type='delivery' AND o.delivery_partner_id IS NULL AND o.status IN ('accepted','preparing','ready')
    AND (o.scheduled_for IS NULL OR o.scheduled_for <= datetime('now','+45 minutes'))
    AND NOT EXISTS (SELECT 1 FROM delivery_rejections d WHERE d.order_id=o.id AND d.partner_id=?) ORDER BY o.id`).all(req.user.id);
  const out = [];
  for (const o of rows) {
    const toRest = p.lat != null ? haversine(p.lat, p.lng, o.rlat, o.rlng) : 0;
    if (toRest > 6) continue; // only show requests within 6 km of the partner
    out.push({
      id: o.id, restaurant: o.rname, restaurant_address: o.raddr, drop_address: o.address, status: o.status, payment_method: o.payment_method,
      collect_cash: o.payment_method === 'cod' ? o.payable : 0, pickup_km: r2(toRest), trip_km: r2(o.distance_km), earning: earningFor(o.distance_km), items: db.prepare('SELECT SUM(qty) n FROM order_items WHERE order_id=?').get(o.id).n,
    });
  }
  res.json(out);
}));
router.post('/requests/:id/accept', needApproved, wrap((req, res) => {
  const p = req.profile;
  if (!p.is_online) bad('Go online to accept deliveries');
  const active = db.prepare("SELECT COUNT(*) n FROM orders WHERE delivery_partner_id=? AND status IN ('accepted','preparing','ready','picked_up')").get(req.user.id).n;
  if (active >= S.num('partner_max_active', 2)) bad(`You can carry at most ${S.num('partner_max_active', 2)} orders at a time`);
  const o = db.prepare("SELECT * FROM orders WHERE id=? AND order_type='delivery'").get(req.params.id);
  if (!o) bad('Order not found', 404);
  // atomic claim: only succeeds if nobody else got it
  const claimed = db.prepare("UPDATE orders SET delivery_partner_id=?, partner_earning=?, partner_assigned_at=datetime('now') WHERE id=? AND delivery_partner_id IS NULL AND status IN ('accepted','preparing','ready')")
    .run(req.user.id, earningFor(o.distance_km), o.id).changes;
  if (!claimed) bad('Sorry, this order was taken by another partner or cancelled');
  O.addEvent(o.id, o.status, 'Delivery partner assigned: ' + req.user.name);
  notify(o.user_id, 'Delivery partner assigned', `${req.user.name} will deliver your order #${o.id}.`, { order_id: o.id });
  notify(O.restaurantOwner(o.restaurant_id), 'Delivery partner assigned', `${req.user.name} will pick up order #${o.id}.`, { order_id: o.id });
  res.json({ ok: true });
}));
router.post('/requests/:id/reject', needApproved, wrap((req, res) => {
  db.prepare('INSERT OR IGNORE INTO delivery_rejections (order_id,partner_id) VALUES (?,?)').run(req.params.id, req.user.id);
  res.json({ ok: true });
}));
// If a partner abandons before pickup, the order goes back to the pool
router.post('/orders/:id/release', needApproved, wrap((req, res) => {
  const o = mine(req);
  if (o.status === 'picked_up') bad('You have already picked up this order');
  db.prepare('UPDATE orders SET delivery_partner_id=NULL, partner_earning=0 WHERE id=?').run(o.id);
  db.prepare('INSERT OR IGNORE INTO delivery_rejections (order_id,partner_id) VALUES (?,?)').run(o.id, req.user.id);
  O.addEvent(o.id, o.status, 'Delivery partner released the order. Finding another partner');
  res.json({ ok: true });
}));

// ---------- My active / past deliveries ----------
function mine(req) {
  const o = db.prepare('SELECT * FROM orders WHERE id=? AND delivery_partner_id=?').get(req.params.id, req.user.id);
  if (!o) bad('Order not found', 404);
  return o;
}
function view(o) {
  const r = db.prepare('SELECT name,address,lat,lng,phone FROM restaurants WHERE id=?').get(o.restaurant_id);
  return {
    id: o.id, status: o.status, payment_method: o.payment_method, collect_cash: o.payment_method === 'cod' ? o.payable : 0, earning: o.partner_earning,
    restaurant: r, drop: { name: o.customer_name, phone: o.customer_phone, address: o.address, lat: o.lat, lng: o.lng },
    items: db.prepare('SELECT name,qty FROM order_items WHERE order_id=?').all(o.id), special_instructions: o.special_instructions, distance_km: o.distance_km, delivered_at: o.delivered_at,
  };
}
router.get('/orders/active', needApproved, wrap((req, res) => {
  res.json(db.prepare("SELECT * FROM orders WHERE delivery_partner_id=? AND status IN ('accepted','preparing','ready','picked_up') ORDER BY id").all(req.user.id).map(view));
}));
router.get('/orders/history', needApproved, wrap((req, res) => {
  res.json(db.prepare("SELECT * FROM orders WHERE delivery_partner_id=? AND status IN ('delivered','cancelled') ORDER BY id DESC LIMIT 60").all(req.user.id).map(view));
}));
router.post('/orders/:id/pickup', needApproved, wrap((req, res) => {
  const o = mine(req);
  if (o.status !== 'ready') bad(o.status === 'picked_up' ? 'Already picked up' : 'Food is not ready yet. Please wait for the restaurant.');
  db.prepare("UPDATE orders SET status='picked_up', picked_at=datetime('now') WHERE id=?").run(o.id);
  O.addEvent(o.id, 'picked_up', 'Order picked up. On the way to you');
  notify(o.user_id, 'Order on the way!', `Your order #${o.id} is out for delivery. Share OTP ${o.delivery_otp} with the delivery partner.`, { order_id: o.id });
  res.json({ ok: true });
}));
// Delivery OTP verification
router.post('/orders/:id/deliver', needApproved, wrap((req, res) => {
  const o = mine(req);
  if (o.status !== 'picked_up') bad('Pick up the order first');
  if (String(req.body.otp || '').trim() !== o.delivery_otp) bad('Incorrect delivery OTP. Ask the customer for the 4-digit code.');
  O.deliverOrder(o);
  res.json({ ok: true, earned: o.partner_earning });
}));

// ---------- Earnings, incentives, wallet ----------
router.get('/earnings', needApproved, wrap((req, res) => {
  const id = req.user.id;
  const today = db.prepare(`SELECT ${ISTDATE("'now'")} d`).get().d;
  const sum = (cond) => db.prepare(`SELECT COUNT(*) deliveries, ROUND(COALESCE(SUM(partner_earning),0),2) earnings FROM orders WHERE delivery_partner_id=? AND status='delivered' AND ${cond}`).get(id);
  const bonus = (cond) => r2(db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM wallet_tx WHERE user_id=? AND type='credit' AND ref LIKE 'incentive:%' AND ${cond}`).get(id).s);
  const days = db.prepare(`SELECT ${ISTDATE('delivered_at')} AS date, COUNT(*) deliveries, ROUND(SUM(partner_earning),2) earnings FROM orders
    WHERE delivery_partner_id=? AND status='delivered' GROUP BY date ORDER BY date DESC LIMIT 14`).all(id);
  const prog = db.prepare('SELECT * FROM incentives WHERE active=1').all().map((i) => {
    const n = sum(`${ISTDATE('delivered_at')}='${today}'`).deliveries;
    return { ...i, done: n, completed: n >= i.min_deliveries, remaining: Math.max(0, i.min_deliveries - n) };
  });
  res.json({
    today: { ...sum(`${ISTDATE('delivered_at')}='${today}'`), incentives: bonus(`${ISTDATE('created_at')}='${today}'`) },
    week: sum(`${ISTDATE('delivered_at')} >= date('${today}','-6 days')`), month: sum(`strftime('%Y-%m', delivered_at,'+330 minutes')='${today.slice(0, 7)}'`),
    days, incentives: prog, cash_in_hand: req.profile.cash_in_hand, total_deliveries: req.profile.total_deliveries, rating: req.profile.rating_avg,
  });
}));
router.get('/wallet', needApproved, wrap((req, res) => {
  const u = db.prepare('SELECT wallet FROM users WHERE id=?').get(req.user.id);
  res.json({ balance: u.wallet, cash_in_hand: req.profile.cash_in_hand, payout_upi: req.profile.payout_upi, transactions: db.prepare('SELECT * FROM wallet_tx WHERE user_id=? ORDER BY id DESC LIMIT 100').all(req.user.id) });
}));
// Withdraw to UPI (payout is manual / via payout API in production)
router.post('/wallet/withdraw', needApproved, wrap((req, res) => {
  const amount = r2(req.body.amount);
  const u = db.prepare('SELECT wallet FROM users WHERE id=?').get(req.user.id);
  if (!(amount >= 100)) bad('Minimum withdrawal is Rs.100');
  if (amount > u.wallet) bad('Amount is more than your wallet balance');
  if (req.profile.cash_in_hand > 2000) bad('Deposit the cash you collected (Rs.' + req.profile.cash_in_hand + ') before withdrawing');
  if (!req.profile.payout_upi) bad('Add your UPI ID in your profile first');
  O.walletTx(req.user.id, 'debit', amount, 'Withdrawal to ' + req.profile.payout_upi, 'withdraw');
  res.json({ ok: true, message: `Rs.${amount} will reach ${req.profile.payout_upi} within 24 hours` });
}));
router.post('/profile/upi', wrap((req, res) => {
  if (!/^[a-z0-9.\-_]{2,}@[a-z]{2,}$/i.test(String(req.body.upi || ''))) bad('Enter a valid UPI ID');
  db.prepare('UPDATE delivery_profiles SET payout_upi=? WHERE user_id=?').run(String(req.body.upi).toLowerCase(), req.user.id);
  res.json({ ok: true });
}));

module.exports = router;
