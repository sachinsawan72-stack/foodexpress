// routes/customer.js - logged-in customer endpoints (mounted at /api). Every route uses `auth`.
const express = require('express');
const db = require('../db');
const { wrap, bad, r2, dbNow, intOr } = require('../lib/util');
const { auth } = require('../lib/auth');
const { quote } = require('../lib/pricing');
const O = require('../lib/orders');
const { charge } = require('../lib/payments');
const { haversine, travelMinutes } = require('../lib/geo');
const { notify } = require('../lib/notify');
const { buildInvoice, invoiceNo } = require('../lib/invoice');

const router = express.Router();
const ONLINE = ['upi', 'card', 'netbanking'];

function own(req) {
  const o = db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
  if (!o) bad('Order not found', 404);
  return o;
}
const parseItems = (rows) => rows.map((i) => ({ ...i, addons: JSON.parse(i.addons || '[]') }));

// ---------- cart / orders ----------
router.post('/cart/quote', auth, wrap((req, res) => res.json(quote(req.user, req.body || {}))));

router.post('/orders', auth, wrap((req, res) => res.status(201).json(O.createOrder(req.user, req.body || {}))));

// Pay for a pending online order (MOCK gateway - see lib/payments.js)
router.post('/orders/:id/pay', auth, wrap((req, res) => {
  const o = own(req);
  if (o.status !== 'pending_payment') bad('This order does not need payment');
  const method = ONLINE.includes(req.body.method) ? req.body.method : o.payment_method;
  const result = charge({ ...req.body, method });
  db.prepare('INSERT INTO payments (user_id,order_id,purpose,amount,method,status,reference,error) VALUES (?,?,?,?,?,?,?,?)')
    .run(req.user.id, o.id, 'order', o.payable, method, result.ok ? 'success' : 'failed', result.reference || null, result.error || null);
  if (!result.ok) return res.status(402).json({ error: result.error });
  db.prepare("UPDATE orders SET payment_status='paid', payment_method=?, payment_ref=? WHERE id=?").run(method, result.reference, o.id);
  O.confirmOrder(o.id);
  res.json({ ok: true, reference: result.reference });
}));

router.get('/orders', auth, wrap((req, res) => {
  const rows = db.prepare(`SELECT o.*, r.name AS restaurant_name, r.emoji, r.image AS restaurant_image FROM orders o JOIN restaurants r ON r.id=o.restaurant_id
    WHERE o.user_id=? AND o.status!='pending_payment' ORDER BY o.id DESC LIMIT 100`).all(req.user.id);
  const itemsQ = db.prepare('SELECT name,qty FROM order_items WHERE order_id=?');
  const revQ = db.prepare('SELECT rating FROM reviews WHERE order_id=?');
  res.json(rows.map((o) => ({ ...o, items: itemsQ.all(o.id), review: revQ.get(o.id) || null, delivery_otp: undefined })));
}));

router.get('/orders/:id', auth, wrap((req, res) => {
  const o = own(req);
  const r = db.prepare('SELECT id,name,address,lat,lng,phone,emoji,image,accepts_booking FROM restaurants WHERE id=?').get(o.restaurant_id);
  const partner = o.delivery_partner_id ? db.prepare(`SELECT u.name,u.phone,d.vehicle_type,d.vehicle_no,d.rating_avg FROM users u
    JOIN delivery_profiles d ON d.user_id=u.id WHERE u.id=?`).get(o.delivery_partner_id) : null;
  const events = db.prepare('SELECT status,note,created_at FROM order_events WHERE order_id=? ORDER BY id').all(o.id);
  const review = db.prepare('SELECT * FROM reviews WHERE order_id=?').get(o.id) || null;
  const refunds = db.prepare('SELECT * FROM refunds WHERE order_id=? ORDER BY id DESC').all(o.id);
  const done = O.DONE.includes(o.status);
  res.json({
    ...o, items: parseItems(db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id)), restaurant: r, partner, events, review, refunds,
    invoice_no: invoiceNo(o),
    can_cancel: ['placed', 'accepted'].includes(o.status), can_review: done && !review,
    can_request_refund: done && !refunds.some((x) => x.kind === 'request' && x.status !== 'rejected'),
  });
}));

// Live tracking: poll every few seconds
router.get('/orders/:id/track', auth, wrap((req, res) => {
  const o = own(req);
  const r = db.prepare('SELECT name,lat,lng,address FROM restaurants WHERE id=?').get(o.restaurant_id);
  let partner = null, eta = null;
  if (o.delivery_partner_id) {
    const p = db.prepare(`SELECT u.name,u.phone,d.lat,d.lng,d.vehicle_type,d.vehicle_no,d.rating_avg,d.loc_updated_at FROM users u
      JOIN delivery_profiles d ON d.user_id=u.id WHERE u.id=?`).get(o.delivery_partner_id);
    partner = p;
  }
  if (o.order_type === 'delivery' && !O.FINAL.includes(o.status)) {
    if (o.status === 'picked_up' && partner && partner.lat != null) eta = travelMinutes(haversine(partner.lat, partner.lng, o.lat, o.lng)) + 1;
    else {
      const placedAt = Date.parse((o.accepted_at || o.created_at).replace(' ', 'T') + 'Z');
      const prepLeft = o.status === 'ready' ? 0 : Math.max(2, (o.prep_time || 20) - Math.round((Date.now() - placedAt) / 60000));
      eta = prepLeft + travelMinutes(o.distance_km || 3);
    }
  } else if (!O.FINAL.includes(o.status) && o.prep_time) eta = o.prep_time;
  res.json({
    status: o.status, order_type: o.order_type, eta_min: eta, delivery_otp: ['delivery', 'takeaway'].includes(o.order_type) ? o.delivery_otp : null,
    restaurant: r, customer: o.order_type === 'delivery' ? { lat: o.lat, lng: o.lng, address: o.address } : null,
    partner: partner && ['accepted', 'preparing', 'ready', 'picked_up'].includes(o.status) ? partner : null,
    events: db.prepare('SELECT status,note,created_at FROM order_events WHERE order_id=? ORDER BY id').all(o.id),
  });
}));

router.post('/orders/:id/cancel', auth, wrap((req, res) => {
  const o = own(req);
  O.cancelOrder(o, String(req.body.reason || 'Changed my mind').slice(0, 200), 'customer');
  res.json({ ok: true, order: O.getOrder(o.id) });
}));

router.post('/orders/:id/refund-request', auth, wrap((req, res) => {
  O.requestRefund(own(req), req.body.reason, req.body.amount);
  res.json({ ok: true });
}));

router.post('/orders/:id/review', auth, wrap((req, res) => {
  const o = own(req);
  if (!O.DONE.includes(o.status)) bad('You can review an order after it is delivered');
  if (db.prepare('SELECT 1 FROM reviews WHERE order_id=?').get(o.id)) bad('You have already reviewed this order');
  const rating = intOr(req.body.rating, 0);
  if (rating < 1 || rating > 5) bad('Please select a rating from 1 to 5');
  const dr = req.body.delivery_rating ? Math.min(5, Math.max(1, intOr(req.body.delivery_rating, 0))) : null;
  db.prepare('INSERT INTO reviews (order_id,user_id,restaurant_id,delivery_partner_id,rating,delivery_rating,comment) VALUES (?,?,?,?,?,?,?)')
    .run(o.id, req.user.id, o.restaurant_id, o.delivery_partner_id, rating, dr, String(req.body.comment || '').slice(0, 500));
  O.recomputeRatings(o.restaurant_id, o.delivery_partner_id);
  notify(O.restaurantOwner(o.restaurant_id), 'New review', `${rating}★ review for order #${o.id}`, { order_id: o.id });
  res.json({ ok: true });
}));

router.get('/orders/:id/invoice.pdf', auth, wrap(async (req, res) => {
  const o = own(req);
  if (!O.DONE.includes(o.status) && !['placed', 'accepted', 'preparing', 'ready', 'picked_up'].includes(o.status)) bad('Invoice is not available for this order');
  const pdf = await buildInvoice(o.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoiceNo(o)}.pdf"`);
  res.send(pdf);
}));

// Reorder: returns current items/prices so the client can refill the cart
router.post('/orders/:id/reorder', auth, wrap((req, res) => {
  const o = own(req);
  const items = [], skipped = [];
  for (const it of db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id)) {
    const m = db.prepare('SELECT * FROM menu_items WHERE id=? AND restaurant_id=? AND available=1').get(it.item_id, o.restaurant_id);
    if (!m) { skipped.push(it.name); continue; }
    const addons = JSON.parse(it.addons || '[]').filter((a) => db.prepare('SELECT 1 FROM addons WHERE id=? AND item_id=? AND available=1').get(a.id, m.id)).map((a) => a.id);
    items.push({ id: m.id, qty: it.qty, addons });
  }
  const r = db.prepare('SELECT id,name FROM restaurants WHERE id=?').get(o.restaurant_id);
  res.json({ restaurant_id: r.id, restaurant_name: r.name, order_type: o.order_type, items, skipped });
}));

// ---------- wishlist ----------
router.get('/wishlist', auth, wrap((req, res) => {
  res.json(db.prepare(`SELECT m.id,m.name,m.price,m.veg,m.image,m.available,m.restaurant_id,r.name AS restaurant_name,r.emoji FROM wishlist w
    JOIN menu_items m ON m.id=w.item_id JOIN restaurants r ON r.id=m.restaurant_id WHERE w.user_id=? ORDER BY w.created_at DESC`).all(req.user.id));
}));
router.get('/wishlist/ids', auth, wrap((req, res) => res.json(db.prepare('SELECT item_id FROM wishlist WHERE user_id=?').all(req.user.id).map((x) => x.item_id))));
router.post('/wishlist', auth, wrap((req, res) => {
  if (!db.prepare('SELECT 1 FROM menu_items WHERE id=?').get(req.body.item_id)) bad('Item not found', 404);
  db.prepare('INSERT OR IGNORE INTO wishlist (user_id,item_id) VALUES (?,?)').run(req.user.id, req.body.item_id);
  res.json({ ok: true });
}));
router.delete('/wishlist/:item_id', auth, wrap((req, res) => {
  db.prepare('DELETE FROM wishlist WHERE user_id=? AND item_id=?').run(req.user.id, req.params.item_id);
  res.json({ ok: true });
}));

// ---------- wallet, loyalty, membership ----------
router.get('/wallet', auth, wrap((req, res) => {
  const u = db.prepare('SELECT wallet,loyalty_points,member_until FROM users WHERE id=?').get(req.user.id);
  const S = require('../lib/settings');
  res.json({
    balance: u.wallet, points: u.loyalty_points, point_value: S.num('loyalty_point_value', 0.5), member_until: u.member_until,
    is_member: !!(u.member_until && u.member_until > dbNow()),
    transactions: db.prepare('SELECT * FROM wallet_tx WHERE user_id=? ORDER BY id DESC LIMIT 100').all(req.user.id),
  });
}));

router.post('/wallet/topup', auth, wrap((req, res) => {
  const amount = r2(req.body.amount);
  if (!(amount >= 10 && amount <= 20000)) bad('Enter an amount between Rs.10 and Rs.20,000');
  const result = charge({ ...req.body, method: ONLINE.includes(req.body.method) ? req.body.method : 'upi' });
  db.prepare('INSERT INTO payments (user_id,purpose,amount,method,status,reference,error) VALUES (?,?,?,?,?,?,?)')
    .run(req.user.id, 'wallet_topup', amount, req.body.method, result.ok ? 'success' : 'failed', result.reference || null, result.error || null);
  if (!result.ok) return res.status(402).json({ error: result.error });
  O.walletTx(req.user.id, 'credit', amount, 'Wallet top-up', result.reference);
  res.json({ ok: true, balance: db.prepare('SELECT wallet FROM users WHERE id=?').get(req.user.id).wallet });
}));

router.post('/membership/buy', auth, wrap((req, res) => {
  const plan = db.prepare('SELECT * FROM plans WHERE id=? AND active=1').get(req.body.plan_id);
  if (!plan) bad('Plan not found', 404);
  let ref = 'WALLET';
  if (req.body.method === 'wallet') {
    if (req.user.wallet < plan.price) bad('Not enough wallet balance. Top up your wallet or pay online.');
    O.walletTx(req.user.id, 'debit', plan.price, `Membership: ${plan.name}`, 'plan:' + plan.id);
  } else {
    const result = charge({ ...req.body, method: ONLINE.includes(req.body.method) ? req.body.method : 'upi' });
    db.prepare('INSERT INTO payments (user_id,purpose,amount,method,status,reference,error) VALUES (?,?,?,?,?,?,?)')
      .run(req.user.id, 'membership', plan.price, req.body.method, result.ok ? 'success' : 'failed', result.reference || null, result.error || null);
    if (!result.ok) return res.status(402).json({ error: result.error });
    ref = result.reference;
  }
  const base = req.user.member_until && req.user.member_until > dbNow() ? new Date(req.user.member_until.replace(' ', 'T') + 'Z') : new Date();
  const until = dbNow(new Date(base.getTime() + plan.days * 86400000));
  db.prepare('UPDATE users SET member_until=? WHERE id=?').run(until, req.user.id);
  notify(req.user.id, 'Welcome to Gold!', `Your ${plan.name} membership is active till ${until.slice(0, 10)}.`, {});
  res.json({ ok: true, member_until: until, reference: ref });
}));

// ---------- notifications ----------
router.get('/notifications', auth, wrap((req, res) => {
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 40').all(req.user.id).map((n) => ({ ...n, data: JSON.parse(n.data || '{}') }));
  res.json({ unread: rows.filter((n) => !n.is_read).length, items: rows });
}));
router.post('/notifications/read', auth, wrap((req, res) => {
  db.prepare('UPDATE notifications SET is_read=1 WHERE user_id=?').run(req.user.id);
  res.json({ ok: true });
}));

// ---------- support tickets ----------
router.post('/tickets', auth, wrap((req, res) => {
  const subject = String(req.body.subject || '').trim(), message = String(req.body.message || '').trim();
  if (subject.length < 3 || message.length < 5) bad('Please enter a subject and describe your issue');
  const orderId = req.body.order_id ? Number(req.body.order_id) : null;
  if (orderId && !db.prepare('SELECT 1 FROM orders WHERE id=? AND user_id=?').get(orderId, req.user.id)) bad('Order not found');
  const type = req.body.type === 'complaint' ? 'complaint' : 'support';
  const id = Number(db.prepare('INSERT INTO tickets (user_id,order_id,type,subject) VALUES (?,?,?,?)').run(req.user.id, orderId, type, subject.slice(0, 120)).lastInsertRowid);
  db.prepare('INSERT INTO ticket_messages (ticket_id,sender_id,sender_role,message) VALUES (?,?,?,?)').run(id, req.user.id, 'customer', message.slice(0, 1000));
  res.status(201).json({ id });
}));
router.get('/tickets', auth, wrap((req, res) => {
  res.json(db.prepare('SELECT * FROM tickets WHERE user_id=? ORDER BY updated_at DESC').all(req.user.id));
}));
router.get('/tickets/:id', auth, wrap((req, res) => {
  const t = db.prepare('SELECT * FROM tickets WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
  if (!t) bad('Ticket not found', 404);
  res.json({ ...t, messages: db.prepare('SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY id').all(t.id) });
}));
router.post('/tickets/:id/messages', auth, wrap((req, res) => {
  const t = db.prepare('SELECT * FROM tickets WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
  if (!t) bad('Ticket not found', 404);
  const message = String(req.body.message || '').trim();
  if (!message) bad('Write a message');
  db.prepare('INSERT INTO ticket_messages (ticket_id,sender_id,sender_role,message) VALUES (?,?,?,?)').run(t.id, req.user.id, 'customer', message.slice(0, 1000));
  db.prepare("UPDATE tickets SET status='open', updated_at=? WHERE id=?").run(dbNow(), t.id);
  res.json({ ok: true });
}));

// ---------- table bookings ----------
router.post('/bookings', auth, wrap((req, res) => {
  const r = db.prepare("SELECT * FROM restaurants WHERE id=? AND status='approved'").get(req.body.restaurant_id);
  if (!r || !r.accepts_booking) bad('This restaurant does not accept table bookings');
  const t = Date.parse(req.body.booking_time);
  if (Number.isNaN(t) || t < Date.now() + 30 * 60000) bad('Please choose a time at least 30 minutes from now');
  if (t > Date.now() + 30 * 86400000) bad('You can book up to 30 days ahead');
  const guests = intOr(req.body.guests, 0);
  if (guests < 1 || guests > 20) bad('Guests must be between 1 and 20');
  const id = Number(db.prepare('INSERT INTO bookings (user_id,restaurant_id,booking_time,guests,note) VALUES (?,?,?,?,?)')
    .run(req.user.id, r.id, dbNow(new Date(t)), guests, String(req.body.note || '').slice(0, 200)).lastInsertRowid);
  notify(r.owner_id, 'New table booking', `${req.user.name} for ${guests} guests`, { booking_id: id, kind: 'booking' });
  res.status(201).json({ id });
}));
router.get('/bookings', auth, wrap((req, res) => {
  res.json(db.prepare(`SELECT b.*, r.name AS restaurant_name, r.emoji, r.address FROM bookings b JOIN restaurants r ON r.id=b.restaurant_id
    WHERE b.user_id=? ORDER BY b.booking_time DESC`).all(req.user.id));
}));
router.post('/bookings/:id/cancel', auth, wrap((req, res) => {
  const b = db.prepare('SELECT * FROM bookings WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
  if (!b) bad('Booking not found', 404);
  if (!['pending', 'confirmed'].includes(b.status)) bad('This booking cannot be cancelled');
  db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(b.id);
  res.json({ ok: true });
}));

module.exports = router;
