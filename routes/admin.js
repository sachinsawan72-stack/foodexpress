// routes/admin.js - Super Admin Dashboard API (mounted at /api/admin). Each section is guarded by a permission.
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { wrap, bad, r2, dbNow, intOr, sendCsv, ISTDATE, normPhone } = require('../lib/util');
const { auth, requireRole, perm, permissionsOf, PERMISSIONS } = require('../lib/auth');
const O = require('../lib/orders');
const S = require('../lib/settings');
const { notify } = require('../lib/notify');

const router = express.Router();
router.use(auth, requireRole('admin'));

const DONE_SQL = "status IN ('delivered','completed')";
const pageOf = (req, def = 50) => ({ limit: Math.min(200, intOr(req.query.limit, def)), offset: Math.max(0, intOr(req.query.offset, 0)) });
const like = (q) => `%${String(q || '').trim()}%`;

// ---------- Dashboard / analytics ----------
router.get('/overview', perm('analytics'), wrap((req, res) => {
  const today = db.prepare(`SELECT ${ISTDATE("'now'")} d`).get().d;
  const c = (sql, ...a) => db.prepare(sql).get(...a);
  const day = c(`SELECT COUNT(*) orders, ROUND(COALESCE(SUM(total),0),2) gmv, ROUND(COALESCE(SUM(commission_amount),0),2) commission FROM orders WHERE ${DONE_SQL} AND ${ISTDATE('created_at')}=?`, today);
  res.json({
    today: day,
    live_orders: c("SELECT COUNT(*) n FROM orders WHERE status IN ('placed','accepted','preparing','ready','picked_up')").n,
    customers: c("SELECT COUNT(*) n FROM users WHERE role='customer'").n,
    restaurants: c("SELECT COUNT(*) n FROM restaurants WHERE status='approved'").n,
    pending_restaurants: c("SELECT COUNT(*) n FROM restaurants WHERE status='pending'").n,
    partners_online: c('SELECT COUNT(*) n FROM delivery_profiles WHERE is_online=1').n,
    pending_kyc: c("SELECT COUNT(*) n FROM delivery_profiles WHERE kyc_status='pending'").n,
    open_complaints: c("SELECT COUNT(*) n FROM tickets WHERE status!='resolved'").n,
    pending_refunds: c("SELECT COUNT(*) n FROM refunds WHERE status='pending'").n,
    open_fraud: c("SELECT COUNT(*) n FROM fraud_flags WHERE status='open'").n,
  });
}));

router.get('/analytics', perm('analytics'), wrap((req, res) => {
  const days = Math.min(90, intOr(req.query.days, 30));
  const q = (sql, ...a) => db.prepare(sql).all(...a);
  const since = `${ISTDATE('created_at')} >= date('now','+330 minutes','-${days - 1} days')`;
  const total = db.prepare(`SELECT COUNT(*) orders, ROUND(COALESCE(SUM(total),0),2) gmv, ROUND(COALESCE(SUM(commission_amount),0),2) commission, ROUND(COALESCE(SUM(platform_fee),0),2) platform_fees,
    ROUND(COALESCE(SUM(delivery_fee),0),2) delivery_fees, ROUND(COALESCE(AVG(total),0),2) avg_order FROM orders WHERE ${DONE_SQL} AND ${since}`).get();
  const cancelled = db.prepare(`SELECT COUNT(*) n FROM orders WHERE status IN ('cancelled','rejected') AND ${since}`).get().n;
  res.json({
    days, total: { ...total, cancelled, revenue: r2(total.commission + total.platform_fees + total.delivery_fees) },
    daily: q(`SELECT ${ISTDATE('created_at')} AS date, COUNT(*) orders, ROUND(SUM(total),2) gmv, ROUND(SUM(commission_amount + platform_fee),2) revenue FROM orders WHERE ${DONE_SQL} AND ${since} GROUP BY date ORDER BY date`),
    top_restaurants: q(`SELECT r.name, COUNT(*) orders, ROUND(SUM(o.total),2) gmv FROM orders o JOIN restaurants r ON r.id=o.restaurant_id WHERE o.${DONE_SQL} AND ${since.replace(/created_at/g, 'o.created_at')} GROUP BY r.id ORDER BY gmv DESC LIMIT 6`),
    payment_split: q(`SELECT payment_method AS method, COUNT(*) orders, ROUND(SUM(total),2) amount FROM orders WHERE ${DONE_SQL} AND ${since} GROUP BY payment_method`),
    order_types: q(`SELECT order_type AS type, COUNT(*) orders FROM orders WHERE ${DONE_SQL} AND ${since} GROUP BY order_type`),
    by_hour: q(`SELECT strftime('%H', created_at, '+330 minutes') AS hour, COUNT(*) orders FROM orders WHERE ${DONE_SQL} AND ${since} GROUP BY hour ORDER BY hour`),
    new_customers: q(`SELECT ${ISTDATE('created_at')} AS date, COUNT(*) n FROM users WHERE role='customer' AND ${since} GROUP BY date ORDER BY date`),
  });
}));

// ---------- Customers ----------
router.get('/customers', perm('customers'), wrap((req, res) => {
  const { limit, offset } = pageOf(req);
  const rows = db.prepare(`SELECT u.id,u.name,u.phone,u.email,u.wallet,u.loyalty_points,u.member_until,u.blocked,u.created_at,
    (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id AND ${DONE_SQL.replace('status', 'o.status')}) AS orders,
    (SELECT ROUND(COALESCE(SUM(o.total),0),2) FROM orders o WHERE o.user_id=u.id AND ${DONE_SQL.replace('status', 'o.status')}) AS spent
    FROM users u WHERE u.role='customer' AND (u.name LIKE ? OR u.phone LIKE ? OR COALESCE(u.email,'') LIKE ?) ORDER BY u.id DESC LIMIT ? OFFSET ?`).all(like(req.query.q), like(req.query.q), like(req.query.q), limit, offset);
  res.json(rows);
}));
router.get('/customers/:id', perm('customers'), wrap((req, res) => {
  const u = db.prepare("SELECT id,name,phone,email,wallet,loyalty_points,member_until,blocked,created_at FROM users WHERE id=? AND role='customer'").get(req.params.id);
  if (!u) bad('Customer not found', 404);
  res.json({ ...u, orders: db.prepare('SELECT id,status,total,payment_method,created_at FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 20').all(u.id),
    tickets: db.prepare('SELECT id,subject,status FROM tickets WHERE user_id=? ORDER BY id DESC LIMIT 10').all(u.id), flags: db.prepare('SELECT id,type,severity,status,detail FROM fraud_flags WHERE user_id=? ORDER BY id DESC LIMIT 10').all(u.id) });
}));
router.post('/customers/:id/block', perm('customers'), wrap((req, res) => {
  const u = db.prepare("SELECT * FROM users WHERE id=? AND role IN ('customer','restaurant','delivery')").get(req.params.id);
  if (!u) bad('User not found', 404);
  const blocked = req.body.blocked === undefined ? (u.blocked ? 0 : 1) : (req.body.blocked ? 1 : 0);
  db.prepare('UPDATE users SET blocked=? WHERE id=?').run(blocked, u.id);
  if (blocked && u.role === 'delivery') db.prepare('UPDATE delivery_profiles SET is_online=0 WHERE user_id=?').run(u.id);
  res.json({ blocked });
}));
router.post('/customers/:id/wallet', perm('customers'), wrap((req, res) => {
  const u = db.prepare("SELECT id FROM users WHERE id=? AND role='customer'").get(req.params.id);
  if (!u) bad('Customer not found', 404);
  const amt = r2(req.body.amount);
  if (!amt || Math.abs(amt) > 5000) bad('Enter an amount between -5000 and 5000');
  O.walletTx(u.id, amt > 0 ? 'credit' : 'debit', Math.abs(amt), String(req.body.reason || 'Admin adjustment').slice(0, 100), 'admin:' + req.user.id);
  res.json({ ok: true });
}));

// ---------- Restaurants ----------
router.get('/restaurants', perm('restaurants'), wrap((req, res) => {
  const where = req.query.status ? 'AND r.status=@status' : '';
  res.json(db.prepare(`SELECT r.id,r.name,r.cuisine,r.address,r.status,r.is_open,r.commission_pct,r.rating_avg,r.rating_count,r.gst_no,r.fssai_no,r.created_at,r.emoji,
    u.name AS owner_name,u.phone AS owner_phone,u.email AS owner_email,
    (SELECT COUNT(*) FROM orders o WHERE o.restaurant_id=r.id AND ${DONE_SQL.replace('status', 'o.status')}) AS orders
    FROM restaurants r JOIN users u ON u.id=r.owner_id WHERE (r.name LIKE @q OR r.cuisine LIKE @q) ${where} ORDER BY (r.status='pending') DESC, r.id DESC`).all({ q: like(req.query.q), status: req.query.status }));
}));
router.post('/restaurants/:id/status', perm('restaurants'), wrap((req, res) => {
  const r = db.prepare('SELECT * FROM restaurants WHERE id=?').get(req.params.id);
  if (!r) bad('Restaurant not found', 404);
  const st = req.body.status;
  if (!['approved', 'rejected', 'suspended', 'pending'].includes(st)) bad('Invalid status');
  db.prepare('UPDATE restaurants SET status=? WHERE id=?').run(st, r.id);
  notify(r.owner_id, 'Restaurant ' + st, st === 'approved' ? `${r.name} is approved. You can now receive orders!` : `${r.name} was marked ${st}.${req.body.note ? ' ' + req.body.note : ''}`, { kind: 'restaurant_status' });
  res.json({ ok: true });
}));

// ---------- Commission ----------
router.get('/commission', perm('commission'), wrap((req, res) => {
  res.json({
    default_commission: S.num('default_commission', 20), platform_fee: S.num('platform_fee', 5),
    restaurants: db.prepare(`SELECT r.id,r.name,r.commission_pct,
      ROUND(COALESCE((SELECT SUM(o.commission_amount) FROM orders o WHERE o.restaurant_id=r.id AND ${DONE_SQL.replace('status', 'o.status')}),0),2) AS earned FROM restaurants r WHERE r.status='approved' ORDER BY r.name`).all(),
  });
}));
router.put('/commission/:id', perm('commission'), wrap((req, res) => {
  const pct = r2(req.body.commission_pct);
  if (!(pct >= 0 && pct <= 50)) bad('Commission must be between 0% and 50%');
  if (!db.prepare('UPDATE restaurants SET commission_pct=? WHERE id=?').run(pct, req.params.id).changes) bad('Restaurant not found', 404);
  res.json({ ok: true });
}));
router.put('/commission-default', perm('commission'), wrap((req, res) => {
  const pct = r2(req.body.default_commission), fee = r2(req.body.platform_fee);
  if (!(pct >= 0 && pct <= 50) || !(fee >= 0 && fee <= 50)) bad('Enter valid values');
  S.set('default_commission', pct); S.set('platform_fee', fee);
  res.json({ ok: true });
}));

// ---------- Delivery partners ----------
router.get('/partners', perm('delivery'), wrap((req, res) => {
  const where = req.query.kyc ? 'AND d.kyc_status=@kyc' : '';
  res.json(db.prepare(`SELECT u.id,u.name,u.phone,u.email,u.blocked,u.wallet,d.vehicle_type,d.vehicle_no,d.kyc_status,d.kyc_note,d.is_online,d.total_deliveries,d.rating_avg,d.cash_in_hand,
    d.aadhaar_last4,d.pan_no,d.dl_no,d.selfie_url,d.aadhaar_url,d.license_url,u.created_at FROM users u JOIN delivery_profiles d ON d.user_id=u.id
    WHERE (u.name LIKE @q OR u.phone LIKE @q) ${where} ORDER BY (d.kyc_status='pending') DESC, u.id DESC`).all({ q: like(req.query.q), kyc: req.query.kyc }));
}));
router.post('/partners/:id/kyc', perm('delivery'), wrap((req, res) => {
  const d = db.prepare('SELECT * FROM delivery_profiles WHERE user_id=?').get(req.params.id);
  if (!d) bad('Partner not found', 404);
  const st = req.body.status;
  if (!['approved', 'rejected'].includes(st)) bad('Invalid status');
  if (st === 'rejected' && !String(req.body.note || '').trim()) bad('Tell the partner why the KYC was rejected');
  db.prepare('UPDATE delivery_profiles SET kyc_status=?, kyc_note=? WHERE user_id=?').run(st, req.body.note || null, d.user_id);
  if (st === 'rejected') db.prepare('UPDATE delivery_profiles SET is_online=0 WHERE user_id=?').run(d.user_id);
  notify(d.user_id, 'KYC ' + st, st === 'approved' ? 'Your KYC is approved. Go online and start earning!' : `Your KYC was rejected: ${req.body.note}`, { kind: 'kyc' });
  res.json({ ok: true });
}));
router.post('/partners/:id/cash-deposit', perm('delivery'), wrap((req, res) => {
  const amt = r2(req.body.amount);
  const d = db.prepare('SELECT * FROM delivery_profiles WHERE user_id=?').get(req.params.id);
  if (!d) bad('Partner not found', 404);
  if (!(amt > 0 && amt <= d.cash_in_hand)) bad(`Enter an amount up to Rs.${d.cash_in_hand}`);
  db.prepare('UPDATE delivery_profiles SET cash_in_hand=ROUND(cash_in_hand-?,2) WHERE user_id=?').run(amt, d.user_id);
  res.json({ ok: true });
}));
router.get('/incentives', perm('delivery'), wrap((req, res) => res.json(db.prepare('SELECT * FROM incentives ORDER BY min_deliveries').all())));
router.post('/incentives', perm('delivery'), wrap((req, res) => {
  const n = intOr(req.body.min_deliveries, 0), bonus = r2(req.body.bonus);
  if (String(req.body.name || '').trim().length < 3 || n < 1 || bonus <= 0) bad('Enter a name, deliveries target and bonus amount');
  const id = Number(db.prepare('INSERT INTO incentives (name,description,min_deliveries,bonus) VALUES (?,?,?,?)').run(String(req.body.name).trim(), req.body.description || '', n, bonus).lastInsertRowid);
  res.status(201).json({ id });
}));
router.patch('/incentives/:id', perm('delivery'), wrap((req, res) => { db.prepare('UPDATE incentives SET active=1-active WHERE id=?').run(req.params.id); res.json({ ok: true }); }));

// ---------- Live orders ----------
router.get('/orders', perm('orders'), wrap((req, res) => {
  const { limit, offset } = pageOf(req);
  const live = req.query.scope === 'live';
  const where = live ? "o.status IN ('placed','accepted','preparing','ready','picked_up')" : req.query.status ? 'o.status=@status' : '1=1';
  const rows = db.prepare(`SELECT o.id,o.status,o.order_type,o.total,o.payment_method,o.payment_status,o.created_at,o.customer_name,o.address,o.delivery_partner_id,r.name AS restaurant_name,
    (SELECT name FROM users WHERE id=o.delivery_partner_id) AS partner_name FROM orders o JOIN restaurants r ON r.id=o.restaurant_id
    WHERE ${where} AND o.status!='pending_payment' AND (CAST(o.id AS TEXT)=@exact OR @q='%%' OR r.name LIKE @q OR o.customer_name LIKE @q) ORDER BY o.id DESC LIMIT @limit OFFSET @offset`)
    .all({ status: req.query.status, q: like(req.query.q), exact: String(req.query.q || '').trim(), limit, offset });
  res.json(rows);
}));
router.get('/orders/:id', perm('orders'), wrap((req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);
  if (!o) bad('Order not found', 404);
  res.json({ ...o, restaurant: db.prepare('SELECT name FROM restaurants WHERE id=?').get(o.restaurant_id).name,
    items: db.prepare('SELECT name,qty,line_total FROM order_items WHERE order_id=?').all(o.id), events: db.prepare('SELECT status,note,created_at FROM order_events WHERE order_id=? ORDER BY id').all(o.id) });
}));
router.post('/orders/:id/cancel', perm('orders'), wrap((req, res) => {
  const o = O.getOrder(req.params.id);
  if (!o) bad('Order not found', 404);
  O.cancelOrder(o, String(req.body.reason || 'Cancelled by support').slice(0, 200), 'admin');
  res.json({ ok: true });
}));
router.post('/orders/:id/assign', perm('orders'), wrap((req, res) => {
  const o = O.getOrder(req.params.id);
  if (!o || o.order_type !== 'delivery' || O.FINAL.includes(o.status) || o.status === 'placed') bad('This order cannot be assigned right now');
  const p = db.prepare("SELECT u.id,u.name FROM users u JOIN delivery_profiles d ON d.user_id=u.id WHERE u.id=? AND d.kyc_status='approved' AND u.blocked=0").get(req.body.partner_id);
  if (!p) bad('Choose an approved delivery partner');
  const km = o.distance_km || 3;
  db.prepare('UPDATE orders SET delivery_partner_id=?, partner_earning=?, partner_assigned_at=? WHERE id=?').run(p.id, r2(S.num('partner_base_pay', 25) + S.num('partner_per_km_pay', 7) * km), dbNow(), o.id);
  O.addEvent(o.id, o.status, 'Delivery partner assigned by admin: ' + p.name);
  notify(p.id, 'New delivery assigned', `Order #${o.id} was assigned to you.`, { order_id: o.id });
  notify(o.user_id, 'Delivery partner assigned', `${p.name} will deliver your order #${o.id}.`, { order_id: o.id });
  res.json({ ok: true });
}));

// ---------- Settlements ----------
router.get('/settlements', perm('settlements'), wrap((req, res) => {
  const pending = db.prepare(`SELECT r.id AS restaurant_id, r.name, COUNT(o.id) AS orders, ROUND(SUM(o.taxable+o.gst),2) AS gross, ROUND(SUM(o.commission_amount),2) AS commission, ROUND(SUM(o.restaurant_payout),2) AS net
    FROM orders o JOIN restaurants r ON r.id=o.restaurant_id WHERE o.${DONE_SQL} AND o.settlement_id IS NULL GROUP BY r.id ORDER BY net DESC`).all();
  const rows = db.prepare('SELECT s.*, r.name AS restaurant_name FROM settlements s JOIN restaurants r ON r.id=s.restaurant_id ORDER BY s.id DESC LIMIT 100').all();
  return req.query.format === 'csv' ? sendCsv(res, rows, 'settlements') : res.json({ pending, settlements: rows });
}));
// Generate a settlement covering all unsettled completed orders of a restaurant
router.post('/settlements/generate', perm('settlements'), wrap((req, res) => {
  const out = db.transaction(() => {
    const ids = req.body.restaurant_id ? [Number(req.body.restaurant_id)] : db.prepare(`SELECT DISTINCT restaurant_id FROM orders WHERE ${DONE_SQL} AND settlement_id IS NULL`).all().map((x) => x.restaurant_id);
    const made = [];
    for (const rid of ids) {
      const a = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(taxable+gst),0) g, COALESCE(SUM(commission_amount),0) c, COALESCE(SUM(restaurant_payout),0) p, MIN(date(created_at)) f, MAX(date(created_at)) t
        FROM orders WHERE restaurant_id=? AND ${DONE_SQL} AND settlement_id IS NULL`).get(rid);
      if (!a.n) continue;
      const sid = Number(db.prepare('INSERT INTO settlements (restaurant_id,period_from,period_to,orders_count,gross,commission,net) VALUES (?,?,?,?,?,?,?)').run(rid, a.f, a.t, a.n, r2(a.g), r2(a.c), r2(a.p)).lastInsertRowid);
      db.prepare(`UPDATE orders SET settlement_id=? WHERE restaurant_id=? AND ${DONE_SQL} AND settlement_id IS NULL`).run(sid, rid);
      made.push(sid);
    }
    return made;
  })();
  if (!out.length) bad('Nothing to settle right now');
  res.json({ created: out.length, ids: out });
}));
router.post('/settlements/:id/pay', perm('settlements'), wrap((req, res) => {
  const s = db.prepare('SELECT * FROM settlements WHERE id=?').get(req.params.id);
  if (!s) bad('Settlement not found', 404);
  if (s.status === 'paid') bad('Already paid');
  const ref = String(req.body.reference || '').trim();
  if (ref.length < 4) bad('Enter the bank transaction / UTR reference');
  db.prepare("UPDATE settlements SET status='paid', reference=?, paid_at=? WHERE id=?").run(ref, dbNow(), s.id);
  const r = db.prepare('SELECT owner_id FROM restaurants WHERE id=?').get(s.restaurant_id);
  notify(r.owner_id, 'Payout sent', `Rs.${s.net} settled to your bank. Ref ${ref}.`, { kind: 'settlement' });
  res.json({ ok: true });
}));

// ---------- Refunds ----------
router.get('/refunds', perm('refunds'), wrap((req, res) => {
  const where = req.query.status ? 'AND f.status=@status' : '';
  res.json(db.prepare(`SELECT f.*, u.name AS customer_name, o.total AS order_total FROM refunds f JOIN users u ON u.id=f.user_id JOIN orders o ON o.id=f.order_id
    WHERE 1=1 ${where} ORDER BY (f.status='pending') DESC, f.id DESC LIMIT 100`).all({ status: req.query.status }));
}));
router.post('/refunds/:id/resolve', perm('refunds'), wrap((req, res) => {
  const f = db.prepare('SELECT * FROM refunds WHERE id=?').get(req.params.id);
  if (!f) bad('Refund not found', 404);
  db.transaction(() => O.resolveRefund(f, !!req.body.approve, req.body.method, req.body.note))();
  res.json({ ok: true });
}));

// ---------- Cities & delivery charges ----------
router.get('/cities', perm('cities'), wrap((req, res) => res.json(db.prepare('SELECT * FROM cities ORDER BY id').all())));
function cityVals(b) {
  const name = String(b.name || '').trim();
  if (name.length < 2) bad('Enter the city name');
  if (Number.isNaN(+b.lat) || Number.isNaN(+b.lng) || b.lat === '' || b.lng === '') bad('Enter latitude and longitude');
  return { name, lat: +b.lat, lng: +b.lng, radius_km: Math.min(200, Math.max(1, r2(b.radius_km) || 30)), active: b.active ? 1 : 0, base_fee: Math.max(0, r2(b.base_fee)), per_km_fee: Math.max(0, r2(b.per_km_fee)), free_above: Math.max(0, r2(b.free_above)) };
}
router.post('/cities', perm('cities'), wrap((req, res) => {
  const v = cityVals(req.body);
  const id = Number(db.prepare('INSERT INTO cities (name,lat,lng,radius_km,active,base_fee,per_km_fee,free_above) VALUES (@name,@lat,@lng,@radius_km,@active,@base_fee,@per_km_fee,@free_above)').run(v).lastInsertRowid);
  res.status(201).json({ id });
}));
router.put('/cities/:id', perm('cities'), wrap((req, res) => {
  const v = cityVals(req.body);
  if (!db.prepare('UPDATE cities SET name=@name,lat=@lat,lng=@lng,radius_km=@radius_km,active=@active,base_fee=@base_fee,per_km_fee=@per_km_fee,free_above=@free_above WHERE id=@id').run({ ...v, id: req.params.id }).changes) bad('City not found', 404);
  res.json({ ok: true });
}));
router.get('/charges', perm('charges'), wrap((req, res) => {
  res.json({ cities: db.prepare('SELECT id,name,base_fee,per_km_fee,free_above,active FROM cities').all(), settings: S.all() });
}));
router.put('/charges', perm('charges'), wrap((req, res) => {
  const b = req.body;
  db.transaction(() => {
    for (const c of b.cities || []) db.prepare('UPDATE cities SET base_fee=?, per_km_fee=?, free_above=? WHERE id=?').run(Math.max(0, r2(c.base_fee)), Math.max(0, r2(c.per_km_fee)), Math.max(0, r2(c.free_above)), c.id);
    const allowed = ['platform_fee', 'partner_base_pay', 'partner_per_km_pay', 'max_delivery_km', 'cod_max', 'partner_max_active', 'auto_reject_minutes', 'loyalty_earn_per', 'loyalty_point_value', 'loyalty_max_pct', 'enforce_hours'];
    for (const k of allowed) if (b.settings && b.settings[k] !== undefined && !Number.isNaN(+b.settings[k]) && +b.settings[k] >= 0) S.set(k, +b.settings[k]);
  })();
  res.json({ ok: true });
}));

// ---------- Coupons ----------
router.get('/coupons', perm('coupons'), wrap((req, res) => res.json(db.prepare('SELECT * FROM coupons ORDER BY id DESC').all())));
router.post('/coupons', perm('coupons'), wrap((req, res) => {
  const b = req.body, code = String(b.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,15}$/.test(code)) bad('Coupon code must be 4-15 letters/numbers');
  if (!['percent', 'flat', 'free_delivery'].includes(b.type)) bad('Choose a coupon type');
  const value = r2(b.value);
  if (b.type === 'percent' && !(value > 0 && value <= 100)) bad('Percent must be between 1 and 100');
  if (b.type === 'flat' && !(value > 0)) bad('Enter the flat discount amount');
  if (db.prepare('SELECT 1 FROM coupons WHERE code=?').get(code)) bad('This coupon code already exists');
  const id = Number(db.prepare(`INSERT INTO coupons (code,description,type,value,min_order,max_discount,usage_limit,per_user_limit,first_order_only,membership_only,restaurant_id,starts_at,expires_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, String(b.description || '').slice(0, 150), b.type, value, Math.max(0, r2(b.min_order)), Math.max(0, r2(b.max_discount)), Math.max(0, intOr(b.usage_limit, 0)),
    Math.max(1, intOr(b.per_user_limit, 1)), b.first_order_only ? 1 : 0, b.membership_only ? 1 : 0, b.restaurant_id ? Number(b.restaurant_id) : null,
    b.starts_at ? dbNow(new Date(b.starts_at)) : null, b.expires_at ? dbNow(new Date(b.expires_at)) : null).lastInsertRowid);
  res.status(201).json({ id });
}));
router.patch('/coupons/:id', perm('coupons'), wrap((req, res) => { db.prepare('UPDATE coupons SET active=1-active WHERE id=?').run(req.params.id); res.json({ ok: true }); }));
router.delete('/coupons/:id', perm('coupons'), wrap((req, res) => {
  if (db.prepare('SELECT 1 FROM coupon_uses WHERE coupon_id=?').get(req.params.id)) { db.prepare('UPDATE coupons SET active=0 WHERE id=?').run(req.params.id); return res.json({ ok: true, note: 'Coupon was used before, so it was deactivated instead of deleted' }); }
  db.prepare('DELETE FROM coupons WHERE id=?').run(req.params.id);
  res.json({ ok: true });
}));

// ---------- Advertisements ----------
router.get('/ads', perm('ads'), wrap((req, res) => res.json(db.prepare('SELECT * FROM ads ORDER BY id DESC').all())));
router.post('/ads', perm('ads'), wrap((req, res) => {
  const b = req.body;
  if (String(b.title || '').trim().length < 3) bad('Enter the ad title');
  const id = Number(db.prepare('INSERT INTO ads (title,subtitle,emoji,color,restaurant_id,placement,starts_at,ends_at) VALUES (?,?,?,?,?,?,?,?)').run(String(b.title).trim().slice(0, 60), String(b.subtitle || '').slice(0, 100),
    String(b.emoji || '🍔').slice(0, 4), /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#e23744', b.restaurant_id ? Number(b.restaurant_id) : null, 'home',
    b.starts_at ? dbNow(new Date(b.starts_at)) : null, b.ends_at ? dbNow(new Date(b.ends_at)) : null).lastInsertRowid);
  res.status(201).json({ id });
}));
router.patch('/ads/:id', perm('ads'), wrap((req, res) => { db.prepare('UPDATE ads SET active=1-active WHERE id=?').run(req.params.id); res.json({ ok: true }); }));
router.delete('/ads/:id', perm('ads'), wrap((req, res) => { db.prepare('DELETE FROM ads WHERE id=?').run(req.params.id); res.json({ ok: true }); }));

// ---------- Complaints / support tickets ----------
router.get('/tickets', perm('complaints'), wrap((req, res) => {
  const where = req.query.status ? 'AND t.status=@status' : '';
  res.json(db.prepare(`SELECT t.*, u.name AS customer_name, u.phone AS customer_phone FROM tickets t JOIN users u ON u.id=t.user_id WHERE 1=1 ${where}
    ORDER BY (t.status='resolved') ASC, t.updated_at DESC LIMIT 100`).all({ status: req.query.status }));
}));
router.get('/tickets/:id', perm('complaints'), wrap((req, res) => {
  const t = db.prepare('SELECT t.*, u.name AS customer_name FROM tickets t JOIN users u ON u.id=t.user_id WHERE t.id=?').get(req.params.id);
  if (!t) bad('Ticket not found', 404);
  res.json({ ...t, messages: db.prepare('SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY id').all(t.id) });
}));
router.post('/tickets/:id/reply', perm('complaints'), wrap((req, res) => {
  const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(req.params.id);
  if (!t) bad('Ticket not found', 404);
  const msg = String(req.body.message || '').trim();
  if (!msg) bad('Write a reply');
  db.prepare('INSERT INTO ticket_messages (ticket_id,sender_id,sender_role,message) VALUES (?,?,?,?)').run(t.id, req.user.id, 'admin', msg.slice(0, 1000));
  db.prepare('UPDATE tickets SET status=?, updated_at=? WHERE id=?').run(req.body.resolve ? 'resolved' : 'in_progress', dbNow(), t.id);
  notify(t.user_id, 'Support replied', msg.slice(0, 100), { kind: 'ticket', ticket_id: t.id });
  res.json({ ok: true });
}));
router.post('/tickets/:id/status', perm('complaints'), wrap((req, res) => {
  if (!['open', 'in_progress', 'resolved'].includes(req.body.status)) bad('Invalid status');
  db.prepare('UPDATE tickets SET status=?, updated_at=? WHERE id=?').run(req.body.status, dbNow(), req.params.id);
  res.json({ ok: true });
}));

// ---------- Fraud detection ----------
router.get('/fraud', perm('fraud'), wrap((req, res) => {
  const where = req.query.status ? 'AND f.status=@status' : '';
  res.json(db.prepare(`SELECT f.*, u.name AS user_name, u.phone AS user_phone, u.blocked AS user_blocked FROM fraud_flags f LEFT JOIN users u ON u.id=f.user_id WHERE 1=1 ${where}
    ORDER BY (f.status='open') DESC, CASE f.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, f.id DESC LIMIT 100`).all({ status: req.query.status }));
}));
router.post('/fraud/:id', perm('fraud'), wrap((req, res) => {
  const f = db.prepare('SELECT * FROM fraud_flags WHERE id=?').get(req.params.id);
  if (!f) bad('Flag not found', 404);
  if (req.body.action === 'block' && f.user_id) { db.prepare("UPDATE users SET blocked=1 WHERE id=? AND role!='admin'").run(f.user_id); db.prepare("UPDATE fraud_flags SET status='actioned' WHERE id=?").run(f.id); }
  else if (req.body.action === 'dismiss') db.prepare("UPDATE fraud_flags SET status='dismissed' WHERE id=?").run(f.id);
  else bad('Invalid action');
  res.json({ ok: true });
}));

// ---------- Roles, permissions, admin users ----------
router.get('/permissions', perm('roles'), wrap((req, res) => res.json(PERMISSIONS)));
router.get('/roles', perm('roles'), wrap((req, res) => res.json(db.prepare('SELECT * FROM admin_roles ORDER BY id').all().map((r) => ({ ...r, permissions: JSON.parse(r.permissions) })))));
router.post('/roles', perm('roles'), wrap((req, res) => {
  const name = String(req.body.name || '').trim();
  if (name.length < 3) bad('Enter a role name');
  if (db.prepare('SELECT 1 FROM admin_roles WHERE name=?').get(name)) bad('A role with this name exists');
  const perms = (req.body.permissions || []).filter((p) => PERMISSIONS.includes(p));
  const id = Number(db.prepare('INSERT INTO admin_roles (name,permissions) VALUES (?,?)').run(name, JSON.stringify(perms)).lastInsertRowid);
  res.status(201).json({ id });
}));
router.put('/roles/:id', perm('roles'), wrap((req, res) => {
  const r = db.prepare('SELECT * FROM admin_roles WHERE id=?').get(req.params.id);
  if (!r) bad('Role not found', 404);
  if (JSON.parse(r.permissions).includes('*')) bad('The Super Admin role cannot be edited');
  db.prepare('UPDATE admin_roles SET permissions=? WHERE id=?').run(JSON.stringify((req.body.permissions || []).filter((p) => PERMISSIONS.includes(p))), r.id);
  res.json({ ok: true });
}));
router.delete('/roles/:id', perm('roles'), wrap((req, res) => {
  const r = db.prepare('SELECT * FROM admin_roles WHERE id=?').get(req.params.id);
  if (!r) bad('Role not found', 404);
  if (JSON.parse(r.permissions).includes('*')) bad('The Super Admin role cannot be deleted');
  if (db.prepare('SELECT 1 FROM users WHERE admin_role_id=?').get(r.id)) bad('Some admins still use this role. Reassign them first.');
  db.prepare('DELETE FROM admin_roles WHERE id=?').run(r.id);
  res.json({ ok: true });
}));
router.get('/admins', perm('roles'), wrap((req, res) => {
  res.json(db.prepare("SELECT u.id,u.name,u.email,u.phone,u.blocked,u.admin_role_id,r.name AS role_name FROM users u LEFT JOIN admin_roles r ON r.id=u.admin_role_id WHERE u.role='admin' ORDER BY u.id").all());
}));
router.post('/admins', perm('roles'), wrap((req, res) => {
  const b = req.body, email = String(b.email || '').trim().toLowerCase();
  if (String(b.name || '').trim().length < 2 || !/^\S+@\S+\.\S+$/.test(email)) bad('Enter name and a valid email');
  if (String(b.password || '').length < 6) bad('Password must be at least 6 characters');
  if (!db.prepare('SELECT 1 FROM admin_roles WHERE id=?').get(b.admin_role_id)) bad('Select a role');
  const phone = b.phone ? normPhone(b.phone) : null;
  if (db.prepare('SELECT 1 FROM users WHERE email=? OR (phone IS NOT NULL AND phone=?)').get(email, phone)) bad('Email or mobile already in use');
  const id = Number(db.prepare("INSERT INTO users (name,email,phone,password,role,admin_role_id) VALUES (?,?,?,?, 'admin', ?)").run(String(b.name).trim(), email, phone, bcrypt.hashSync(String(b.password), 10), b.admin_role_id).lastInsertRowid);
  res.status(201).json({ id });
}));
router.put('/admins/:id', perm('roles'), wrap((req, res) => {
  const a = db.prepare("SELECT * FROM users WHERE id=? AND role='admin'").get(req.params.id);
  if (!a) bad('Admin not found', 404);
  if (a.id === req.user.id) bad('You cannot change your own role or block yourself');
  const rid = req.body.admin_role_id || a.admin_role_id;
  if (!db.prepare('SELECT 1 FROM admin_roles WHERE id=?').get(rid)) bad('Select a role');
  db.prepare('UPDATE users SET admin_role_id=?, blocked=? WHERE id=?').run(rid, req.body.blocked ? 1 : 0, a.id);
  res.json({ ok: true });
}));

module.exports = router;
module.exports.permissionsOf = permissionsOf;
