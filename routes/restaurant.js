// routes/restaurant.js - Restaurant Partner Dashboard API (mounted at /api/partner)
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { wrap, bad, r2, dbNow, intOr, sendCsv, ISTDATE, normPhone } = require('../lib/util');
const { auth, requireRole, sign, publicUser } = require('../lib/auth');
const { upload, urlOf } = require('../lib/upload');
const O = require('../lib/orders');
const { notify } = require('../lib/notify');
const { checkOtp } = require('../lib/otp');

const router = express.Router();

// ---------- Registration (public) ----------
router.post('/register', wrap((req, res) => {
  const b = req.body || {};
  const name = String(b.owner_name || '').trim(), rname = String(b.restaurant_name || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const phone = normPhone(b.phone);
  if (name.length < 2 || rname.length < 2) bad('Enter owner name and restaurant name');
  if (!/^\S+@\S+\.\S+$/.test(email)) bad('Enter a valid email');
  if (String(b.password || '').length < 6) bad('Password must be at least 6 characters');
  if (!String(b.address || '').trim()) bad('Enter the restaurant address');
  if (Number.isNaN(+b.lat) || Number.isNaN(+b.lng) || b.lat === undefined) bad('Select the restaurant location on the map / use "Detect location"');
  if (!/^[0-9A-Z]{15}$/i.test(String(b.gst_no || '').trim()) && b.gst_no) bad('GSTIN must be 15 characters');
  if (b.fssai_no && !/^\d{14}$/.test(String(b.fssai_no).trim())) bad('FSSAI number must be 14 digits');
  if (db.prepare('SELECT 1 FROM users WHERE email=? OR phone=?').get(email, phone)) bad('An account with this email or mobile already exists');
  const tx = db.transaction(() => {
    const uid = Number(db.prepare('INSERT INTO users (name,phone,email,password,role) VALUES (?,?,?,?,?)').run(name, phone, email, bcrypt.hashSync(String(b.password), 10), 'restaurant').lastInsertRowid);
    const rid = Number(db.prepare(`INSERT INTO restaurants (owner_id,name,cuisine,description,address,phone,lat,lng,city_id,pure_veg,status,gst_no,fssai_no,commission_pct)
      VALUES (?,?,?,?,?,?,?,?,1,?,'pending',?,?,?)`).run(uid, rname, String(b.cuisine || '').slice(0, 100), String(b.description || '').slice(0, 300), String(b.address).trim(), phone, +b.lat, +b.lng,
      b.pure_veg ? 1 : 0, b.gst_no || null, b.fssai_no || null, require('../lib/settings').num('default_commission', 20)).lastInsertRowid);
    return { uid, rid };
  });
  const { uid } = tx();
  for (const a of db.prepare("SELECT id FROM users WHERE role='admin'").all()) notify(a.id, 'New restaurant registration', `${rname} is waiting for approval`, { kind: 'restaurant_pending' });
  res.status(201).json({ token: sign({ id: uid, role: 'restaurant' }), user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(uid)) });
}));

// everything below needs a restaurant login
router.use(auth, requireRole('restaurant'));

// attaches req.rest ; `approved` = must be approved by admin
const withRest = (approved = true) => (req, res, next) => {
  const r = db.prepare('SELECT * FROM restaurants WHERE owner_id=?').get(req.user.id);
  if (!r) return next(Object.assign(new Error('No restaurant is linked to this account'), { status: 404 }));
  if (approved && r.status !== 'approved') return next(Object.assign(new Error(r.status === 'pending' ? 'Your restaurant is waiting for admin approval' : `Your restaurant is ${r.status}`), { status: 403 }));
  req.rest = r;
  next();
};

// ---------- Profile ----------
router.get('/profile', withRest(false), wrap((req, res) => {
  const { owner_id, ...r } = req.rest;
  res.json(r);
}));

const PROFILE_FIELDS = ['name', 'cuisine', 'description', 'address', 'phone', 'opening_time', 'closing_time', 'prep_time', 'free_delivery_above', 'tables_count', 'gst_no', 'fssai_no'];
router.put('/profile', withRest(false), wrap((req, res) => {
  const b = req.body || {}, r = req.rest;
  const v = { ...r };
  for (const k of PROFILE_FIELDS) if (b[k] !== undefined) v[k] = b[k];
  for (const k of ['pure_veg', 'takeaway', 'dine_in', 'accepts_booking', 'is_open']) if (b[k] !== undefined) v[k] = b[k] ? 1 : 0;
  if (b.lat !== undefined && b.lng !== undefined && !Number.isNaN(+b.lat) && !Number.isNaN(+b.lng)) { v.lat = +b.lat; v.lng = +b.lng; }
  if (String(v.name).trim().length < 2) bad('Restaurant name is required');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.opening_time) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.closing_time)) bad('Enter times as HH:MM');
  v.prep_time = Math.min(120, Math.max(5, intOr(v.prep_time, 20)));
  v.tables_count = Math.min(200, Math.max(0, intOr(v.tables_count, 10)));
  v.free_delivery_above = Math.max(0, r2(v.free_delivery_above));
  db.prepare(`UPDATE restaurants SET name=?,cuisine=?,description=?,address=?,phone=?,opening_time=?,closing_time=?,prep_time=?,free_delivery_above=?,tables_count=?,
    gst_no=?,fssai_no=?,pure_veg=?,takeaway=?,dine_in=?,accepts_booking=?,is_open=?,lat=?,lng=? WHERE id=?`)
    .run(String(v.name).trim(), v.cuisine, v.description, String(v.address).trim(), v.phone, v.opening_time, v.closing_time, v.prep_time, v.free_delivery_above, v.tables_count,
      v.gst_no || null, v.fssai_no || null, v.pure_veg, v.takeaway, v.dine_in, v.accepts_booking, v.is_open, v.lat, v.lng, r.id);
  res.json({ ok: true });
}));
router.post('/profile/image', withRest(false), upload.single('image'), wrap((req, res) => {
  if (!req.file) bad('Choose an image');
  db.prepare('UPDATE restaurants SET image=? WHERE id=?').run(urlOf(req.file), req.rest.id);
  res.json({ image: urlOf(req.file) });
}));
router.post('/toggle-open', withRest(), wrap((req, res) => {
  const open = req.rest.is_open ? 0 : 1;
  db.prepare('UPDATE restaurants SET is_open=? WHERE id=?').run(open, req.rest.id);
  res.json({ is_open: open });
}));

// ---------- Menu ----------
const ownItem = (req) => {
  const m = db.prepare('SELECT * FROM menu_items WHERE id=? AND restaurant_id=?').get(req.params.id, req.rest.id);
  if (!m) bad('Menu item not found', 404);
  return m;
};
router.get('/menu', withRest(false), wrap((req, res) => {
  const items = db.prepare('SELECT * FROM menu_items WHERE restaurant_id=? ORDER BY category,id').all(req.rest.id);
  const addons = db.prepare('SELECT a.* FROM addons a JOIN menu_items m ON m.id=a.item_id WHERE m.restaurant_id=?').all(req.rest.id);
  res.json(items.map((i) => ({ ...i, addons: addons.filter((a) => a.item_id === i.id) })));
}));

function itemValues(b, cur = {}) {
  const name = String(b.name ?? cur.name ?? '').trim();
  const price = r2(b.price ?? cur.price);
  if (name.length < 2) bad('Enter the item name');
  if (!(price > 0 && price <= 50000)) bad('Enter a valid price');
  const meals = String(b.meal_types ?? cur.meal_types ?? 'lunch,dinner').split(',').map((s) => s.trim()).filter((s) => ['breakfast', 'lunch', 'dinner', 'snacks'].includes(s));
  return {
    name, price, description: String(b.description ?? cur.description ?? '').slice(0, 250), veg: (b.veg ?? cur.veg ?? 1) ? 1 : 0,
    category: String(b.category ?? cur.category ?? 'Main Course').trim().slice(0, 40) || 'Main Course', meal_types: (meals.length ? meals : ['lunch', 'dinner']).join(','),
    gst_pct: [0, 5, 12, 18].includes(Number(b.gst_pct ?? cur.gst_pct ?? 5)) ? Number(b.gst_pct ?? cur.gst_pct ?? 5) : 5,
    bestseller: (b.bestseller ?? cur.bestseller ?? 0) ? 1 : 0, available: (b.available ?? cur.available ?? 1) ? 1 : 0,
  };
}
router.post('/menu', withRest(false), wrap((req, res) => {
  const v = itemValues(req.body);
  if (req.rest.pure_veg && !v.veg) bad('A pure-veg restaurant cannot add non-veg items');
  const id = Number(db.prepare('INSERT INTO menu_items (restaurant_id,name,description,price,veg,category,meal_types,gst_pct,bestseller,available) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(req.rest.id, v.name, v.description, v.price, v.veg, v.category, v.meal_types, v.gst_pct, v.bestseller, v.available).lastInsertRowid);
  res.status(201).json({ id });
}));
router.put('/menu/:id', withRest(false), wrap((req, res) => {
  const cur = ownItem(req), v = itemValues(req.body, cur);
  if (req.rest.pure_veg && !v.veg) bad('A pure-veg restaurant cannot add non-veg items');
  db.prepare('UPDATE menu_items SET name=?,description=?,price=?,veg=?,category=?,meal_types=?,gst_pct=?,bestseller=?,available=? WHERE id=?')
    .run(v.name, v.description, v.price, v.veg, v.category, v.meal_types, v.gst_pct, v.bestseller, v.available, cur.id);
  res.json({ ok: true });
}));
router.patch('/menu/:id/price', withRest(false), wrap((req, res) => {
  const m = ownItem(req), price = r2(req.body.price);
  if (!(price > 0 && price <= 50000)) bad('Enter a valid price');
  db.prepare('UPDATE menu_items SET price=? WHERE id=?').run(price, m.id);
  res.json({ ok: true });
}));
router.patch('/menu/:id/availability', withRest(false), wrap((req, res) => {
  const m = ownItem(req);
  const a = req.body.available === undefined ? (m.available ? 0 : 1) : (req.body.available ? 1 : 0);
  db.prepare('UPDATE menu_items SET available=? WHERE id=?').run(a, m.id);
  res.json({ available: a });
}));
router.delete('/menu/:id', withRest(false), wrap((req, res) => {
  const m = ownItem(req);
  db.prepare('DELETE FROM addons WHERE item_id=?').run(m.id);
  db.prepare('DELETE FROM wishlist WHERE item_id=?').run(m.id);
  db.prepare('DELETE FROM menu_items WHERE id=?').run(m.id);
  res.json({ ok: true });
}));
router.post('/menu/:id/image', withRest(false), upload.single('image'), wrap((req, res) => {
  const m = ownItem(req);
  if (!req.file) bad('Choose an image');
  db.prepare('UPDATE menu_items SET image=? WHERE id=?').run(urlOf(req.file), m.id);
  res.json({ image: urlOf(req.file) });
}));
// add-ons (customisation)
router.post('/menu/:id/addons', withRest(false), wrap((req, res) => {
  const m = ownItem(req), name = String(req.body.name || '').trim(), price = r2(req.body.price);
  if (name.length < 2 || price < 0 || price > 5000) bad('Enter add-on name and a valid price');
  const id = Number(db.prepare('INSERT INTO addons (item_id,name,price) VALUES (?,?,?)').run(m.id, name.slice(0, 40), price).lastInsertRowid);
  res.status(201).json({ id });
}));
router.delete('/addons/:id', withRest(false), wrap((req, res) => {
  const a = db.prepare('SELECT a.id FROM addons a JOIN menu_items m ON m.id=a.item_id WHERE a.id=? AND m.restaurant_id=?').get(req.params.id, req.rest.id);
  if (!a) bad('Add-on not found', 404);
  db.prepare('DELETE FROM addons WHERE id=?').run(a.id);
  res.json({ ok: true });
}));

// ---------- Orders & KOT ----------
const ownOrder = (req) => {
  const o = db.prepare('SELECT * FROM orders WHERE id=? AND restaurant_id=?').get(req.params.id, req.rest.id);
  if (!o) bad('Order not found', 404);
  return o;
};
function orderView(o) {
  const items = db.prepare('SELECT name,qty,addons,note,veg FROM order_items WHERE order_id=?').all(o.id).map((i) => ({ ...i, addons: JSON.parse(i.addons || '[]') }));
  const partner = o.delivery_partner_id ? db.prepare('SELECT name,phone FROM users WHERE id=?').get(o.delivery_partner_id) : null;
  return {
    id: o.id, status: o.status, order_type: o.order_type, table_no: o.table_no, customer_name: o.customer_name, created_at: o.created_at,
    scheduled_for: o.scheduled_for, prep_time: o.prep_time, special_instructions: o.special_instructions, subtotal: o.subtotal,
    taxable: o.taxable, gst: o.gst, commission_amount: o.commission_amount, restaurant_payout: o.restaurant_payout,
    payment_method: o.payment_method, payment_status: o.payment_status, items, partner, accepted_at: o.accepted_at, ready_at: o.ready_at,
  };
}
// GET /orders?scope=active|history|new
router.get('/orders', withRest(false), wrap((req, res) => {
  const scope = req.query.scope || 'active';
  const where = scope === 'history' ? "status IN ('delivered','completed','rejected','cancelled')" :
    scope === 'new' ? "status='placed'" : "status IN ('placed','accepted','preparing','ready','picked_up')";
  const rows = db.prepare(`SELECT * FROM orders WHERE restaurant_id=? AND ${where} ORDER BY id DESC LIMIT 100`).all(req.rest.id);
  res.json(rows.map(orderView));
}));
router.post('/orders/:id/accept', withRest(), wrap((req, res) => { O.acceptOrder(ownOrder(req), req.body.prep_time); res.json({ ok: true }); }));
router.post('/orders/:id/reject', withRest(), wrap((req, res) => {
  const o = ownOrder(req);
  if (!['placed', 'accepted'].includes(o.status)) bad('This order can no longer be rejected');
  O.cancelOrder(o, String(req.body.reason || 'Restaurant could not accept the order').slice(0, 200), 'restaurant', 'rejected');
  res.json({ ok: true });
}));
router.post('/orders/:id/preparing', withRest(), wrap((req, res) => { O.setPreparing(ownOrder(req)); res.json({ ok: true }); }));
router.post('/orders/:id/ready', withRest(), wrap((req, res) => { O.setReady(ownOrder(req)); res.json({ ok: true }); }));
router.post('/orders/:id/prep-time', withRest(), wrap((req, res) => { O.setPrepTime(ownOrder(req), req.body.minutes); res.json({ ok: true }); }));
router.post('/orders/:id/complete', withRest(), wrap((req, res) => { O.completeServed(ownOrder(req)); res.json({ ok: true }); }));
// Takeaway pickup check: customer shows the 4 digit code
router.post('/orders/:id/verify-pickup', withRest(), wrap((req, res) => {
  const o = ownOrder(req);
  if (o.order_type !== 'takeaway') bad('Only takeaway orders need a pickup code');
  if (String(req.body.otp) !== o.delivery_otp) bad('Incorrect pickup code');
  O.completeServed(o);
  res.json({ ok: true });
}));
// KOT: Kitchen Order Ticket data (the dashboard prints it)
router.get('/orders/:id/kot', withRest(false), wrap((req, res) => {
  const o = ownOrder(req);
  res.json({ restaurant: req.rest.name, kot_no: 'KOT-' + String(o.id).padStart(5, '0'), ...orderView(o) });
}));

// ---------- Offers ----------
router.get('/offers', withRest(false), wrap((req, res) => res.json(db.prepare('SELECT * FROM offers WHERE restaurant_id=? ORDER BY id DESC').all(req.rest.id))));
router.post('/offers', withRest(), wrap((req, res) => {
  const b = req.body, pct = r2(b.discount_pct);
  if (String(b.title || '').trim().length < 3) bad('Enter an offer title');
  if (!(pct > 0 && pct <= 70)) bad('Discount must be between 1% and 70%');
  const id = Number(db.prepare('INSERT INTO offers (restaurant_id,title,discount_pct,max_discount,min_order) VALUES (?,?,?,?,?)')
    .run(req.rest.id, String(b.title).trim().slice(0, 60), pct, Math.max(0, r2(b.max_discount)), Math.max(0, r2(b.min_order))).lastInsertRowid);
  res.status(201).json({ id });
}));
router.patch('/offers/:id', withRest(), wrap((req, res) => {
  const o = db.prepare('SELECT * FROM offers WHERE id=? AND restaurant_id=?').get(req.params.id, req.rest.id);
  if (!o) bad('Offer not found', 404);
  db.prepare('UPDATE offers SET active=? WHERE id=?').run(o.active ? 0 : 1, o.id);
  res.json({ active: o.active ? 0 : 1 });
}));
router.delete('/offers/:id', withRest(), wrap((req, res) => {
  db.prepare('DELETE FROM offers WHERE id=? AND restaurant_id=?').run(req.params.id, req.rest.id);
  res.json({ ok: true });
}));

// ---------- Reviews ----------
router.get('/reviews', withRest(false), wrap((req, res) => {
  const rows = db.prepare(`SELECT v.id,v.order_id,v.rating,v.comment,v.reply,v.created_at,u.name FROM reviews v JOIN users u ON u.id=v.user_id
    WHERE v.restaurant_id=? ORDER BY v.id DESC LIMIT 100`).all(req.rest.id);
  res.json({ avg: req.rest.rating_avg, count: req.rest.rating_count, reviews: rows });
}));
router.post('/reviews/:id/reply', withRest(false), wrap((req, res) => {
  const v = db.prepare('SELECT * FROM reviews WHERE id=? AND restaurant_id=?').get(req.params.id, req.rest.id);
  if (!v) bad('Review not found', 404);
  const reply = String(req.body.reply || '').trim();
  if (!reply) bad('Write a reply');
  db.prepare('UPDATE reviews SET reply=? WHERE id=?').run(reply.slice(0, 300), v.id);
  notify(v.user_id, 'Restaurant replied to your review', reply.slice(0, 100), { order_id: v.order_id });
  res.json({ ok: true });
}));

// ---------- Table bookings ----------
router.get('/bookings', withRest(false), wrap((req, res) => {
  res.json(db.prepare(`SELECT b.*, u.name AS customer_name, u.phone AS customer_phone FROM bookings b JOIN users u ON u.id=b.user_id
    WHERE b.restaurant_id=? ORDER BY b.booking_time DESC LIMIT 100`).all(req.rest.id));
}));
router.post('/bookings/:id/status', withRest(), wrap((req, res) => {
  const b = db.prepare('SELECT * FROM bookings WHERE id=? AND restaurant_id=?').get(req.params.id, req.rest.id);
  if (!b) bad('Booking not found', 404);
  const status = req.body.status;
  if (!['confirmed', 'rejected', 'completed'].includes(status)) bad('Invalid status');
  let table = b.table_no;
  if (status === 'confirmed') {
    table = intOr(req.body.table_no, 0) || b.table_no;
    if (!table || table < 1 || table > req.rest.tables_count) bad(`Assign a table number from 1 to ${req.rest.tables_count}`);
    const clash = db.prepare(`SELECT 1 FROM bookings WHERE restaurant_id=? AND table_no=? AND status='confirmed' AND id!=?
      AND abs(strftime('%s',booking_time)-strftime('%s',?)) < 5400`).get(req.rest.id, table, b.id, b.booking_time);
    if (clash) bad('That table is already booked around this time. Pick another table.');
  }
  db.prepare('UPDATE bookings SET status=?, table_no=? WHERE id=?').run(status, table, b.id);
  notify(b.user_id, 'Table booking ' + status, `Your booking at ${req.rest.name} is ${status}${status === 'confirmed' ? ` (Table ${table})` : ''}.`, { kind: 'booking' });
  res.json({ ok: true });
}));

// ---------- Reports ----------
// period: daily (last 30 days) | monthly (last 12 months) | yearly
function range(req) {
  const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : null;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '') ? req.query.to : null;
  return { from, to };
}
const DONE_SQL = "status IN ('delivered','completed')";
const rangeSql = (f) => `${f.from ? ` AND ${ISTDATE('created_at')} >= '${f.from}'` : ''}${f.to ? ` AND ${ISTDATE('created_at')} <= '${f.to}'` : ''}`;

router.get('/reports/summary', withRest(false), wrap((req, res) => {
  const id = req.rest.id;
  const q = (where) => db.prepare(`SELECT COUNT(*) orders, COALESCE(SUM(taxable+gst),0) sales FROM orders WHERE restaurant_id=? AND ${DONE_SQL} AND ${where}`).get(id);
  const today = db.prepare(`SELECT ${ISTDATE("'now'")} d`).get().d;
  res.json({
    today: q(`${ISTDATE('created_at')}='${today}'`),
    month: q(`strftime('%Y-%m', created_at, '+330 minutes')='${today.slice(0, 7)}'`),
    year: q(`strftime('%Y', created_at, '+330 minutes')='${today.slice(0, 4)}'`),
    pending_orders: db.prepare("SELECT COUNT(*) n FROM orders WHERE restaurant_id=? AND status='placed'").get(id).n,
    active_orders: db.prepare("SELECT COUNT(*) n FROM orders WHERE restaurant_id=? AND status IN ('accepted','preparing','ready','picked_up')").get(id).n,
    pending_settlement: r2(db.prepare(`SELECT COALESCE(SUM(restaurant_payout),0) s FROM orders WHERE restaurant_id=? AND ${DONE_SQL} AND settlement_id IS NULL`).get(id).s),
    rating: req.rest.rating_avg, reviews: req.rest.rating_count,
    top_items: db.prepare(`SELECT oi.name, SUM(oi.qty) qty FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.restaurant_id=? AND o.${DONE_SQL}
      GROUP BY oi.name ORDER BY qty DESC LIMIT 5`).all(id),
  });
}));

function salesRows(restId, period, f) {
  const fmt = period === 'yearly' ? '%Y' : period === 'monthly' ? '%Y-%m' : '%Y-%m-%d';
  const limit = period === 'yearly' ? 5 : period === 'monthly' ? 12 : 31;
  return db.prepare(`SELECT strftime('${fmt}', created_at, '+330 minutes') AS period, COUNT(*) AS orders,
      ROUND(SUM(subtotal),2) AS item_total, ROUND(SUM(offer_discount),2) AS restaurant_discount, ROUND(SUM(taxable),2) AS taxable_sales, ROUND(SUM(gst),2) AS gst,
      ROUND(SUM(taxable+gst),2) AS gross_sales, ROUND(SUM(commission_amount),2) AS commission, ROUND(SUM(restaurant_payout),2) AS net_payout
    FROM orders WHERE restaurant_id=? AND ${DONE_SQL}${rangeSql(f)} GROUP BY period ORDER BY period DESC LIMIT ${limit}`).all(restId);
}
router.get('/reports/sales', withRest(false), wrap((req, res) => {
  const period = ['daily', 'monthly', 'yearly'].includes(req.query.period) ? req.query.period : 'daily';
  const rows = salesRows(req.rest.id, period, range(req));
  return req.query.format === 'csv' ? sendCsv(res, rows, `sales-${period}`) : res.json(rows);
}));
router.get('/reports/gst', withRest(false), wrap((req, res) => {
  const f = range(req);
  const rows = db.prepare(`SELECT oi.gst_pct AS gst_rate, ROUND(SUM(oi.line_total),2) AS item_value,
    ROUND(SUM(oi.line_total * oi.gst_pct / 100.0 * (o.taxable / o.subtotal)),2) AS gst_collected,
    ROUND(SUM(oi.line_total * oi.gst_pct / 200.0 * (o.taxable / o.subtotal)),2) AS cgst, ROUND(SUM(oi.line_total * oi.gst_pct / 200.0 * (o.taxable / o.subtotal)),2) AS sgst
    FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.restaurant_id=? AND o.${DONE_SQL}${rangeSql(f)} GROUP BY oi.gst_pct ORDER BY oi.gst_pct`).all(req.rest.id);
  return req.query.format === 'csv' ? sendCsv(res, rows, 'gst-report') : res.json(rows);
}));
router.get('/reports/discounts', withRest(false), wrap((req, res) => {
  const f = range(req);
  const rows = db.prepare(`SELECT ${ISTDATE('created_at')} AS date, id AS order_id, COALESCE(offer_title,'-') AS offer, offer_discount AS restaurant_funded_discount,
    COALESCE(coupon_code,'-') AS coupon, coupon_discount AS platform_coupon_discount FROM orders
    WHERE restaurant_id=? AND ${DONE_SQL} AND (offer_discount>0 OR coupon_discount>0)${rangeSql(f)} ORDER BY id DESC LIMIT 500`).all(req.rest.id);
  return req.query.format === 'csv' ? sendCsv(res, rows, 'discount-report') : res.json(rows);
}));
router.get('/reports/commission', withRest(false), wrap((req, res) => {
  const f = range(req);
  const rows = db.prepare(`SELECT ${ISTDATE('created_at')} AS date, id AS order_id, ROUND(taxable+gst,2) AS order_value, commission_pct, commission_amount, restaurant_payout AS net_payout
    FROM orders WHERE restaurant_id=? AND ${DONE_SQL}${rangeSql(f)} ORDER BY id DESC LIMIT 500`).all(req.rest.id);
  return req.query.format === 'csv' ? sendCsv(res, rows, 'commission-report') : res.json(rows);
}));
router.get('/reports/settlements', withRest(false), wrap((req, res) => {
  const rows = db.prepare('SELECT id,period_from,period_to,orders_count,gross,commission,net,status,reference,created_at,paid_at FROM settlements WHERE restaurant_id=? ORDER BY id DESC').all(req.rest.id);
  const pending = db.prepare(`SELECT COUNT(*) orders, ROUND(COALESCE(SUM(restaurant_payout),0),2) amount FROM orders WHERE restaurant_id=? AND ${DONE_SQL} AND settlement_id IS NULL`).get(req.rest.id);
  return req.query.format === 'csv' ? sendCsv(res, rows, 'settlements') : res.json({ pending, settlements: rows });
}));

module.exports = router;
