// lib/orders.js - order lifecycle: create, confirm, accept, prepare, deliver, cancel, refund, settle.
// Status flow (delivery): pending_payment -> placed -> accepted -> preparing -> ready -> picked_up -> delivered
// Status flow (takeaway / dine_in): placed -> accepted -> preparing -> ready -> completed
// Any non-final status can end as: cancelled | rejected
const db = require('../db');
const S = require('./settings');
const { r2, bad, dbNow, ISTDATE } = require('./util');
const { notify } = require('./notify');
const { quote } = require('./pricing');
const fraud = require('./fraud');
const { sendMail } = require('./mailer');

const FINAL = ['delivered', 'completed', 'rejected', 'cancelled'];
const DONE = ['delivered', 'completed'];

const getOrder = (id) => db.prepare('SELECT * FROM orders WHERE id=?').get(id);
const restaurantOwner = (rid) => (db.prepare('SELECT owner_id FROM restaurants WHERE id=?').get(rid) || {}).owner_id;

function addEvent(orderId, status, note) {
  db.prepare('INSERT INTO order_events (order_id,status,note) VALUES (?,?,?)').run(orderId, status, note || null);
}

// Credit / debit a user's wallet and write a ledger row
function walletTx(userId, type, amount, reason, ref) {
  amount = r2(amount);
  if (amount <= 0) return;
  db.prepare('UPDATE users SET wallet = ROUND(wallet + ?, 2) WHERE id=?').run(type === 'credit' ? amount : -amount, userId);
  const bal = db.prepare('SELECT wallet FROM users WHERE id=?').get(userId).wallet;
  db.prepare('INSERT INTO wallet_tx (user_id,type,amount,reason,ref,balance_after) VALUES (?,?,?,?,?,?)').run(userId, type, amount, reason, ref || null, bal);
}

// ---------- create ----------
function createOrder(user, p) {
  const q = quote(user, p, { strict: true });
  let method = String(p.payment_method || 'cod');
  if (!['cod', 'upi', 'card', 'netbanking', 'wallet'].includes(method)) bad('Invalid payment method');
  if (q.payable <= 0) method = 'wallet';
  else if (method === 'wallet') bad('Wallet balance is not enough for the full amount. Choose a payment method for the remaining amount.');
  if (method === 'cod' && q.payable > S.num('cod_max', 3000)) bad(`Cash on delivery is available up to Rs.${S.num('cod_max', 3000)}. Please pay online.`);

  let address = String(p.address || '').trim();
  if (q.order_type === 'delivery') { if (address.length < 5) bad('Please enter your full delivery address'); }
  else address = q.restaurant.address;

  const online = ['upi', 'card', 'netbanking'].includes(method);
  const info = db.prepare(`INSERT INTO orders (user_id,restaurant_id,order_type,table_no,status,customer_name,customer_phone,address,lat,lng,distance_km,
      subtotal,offer_title,offer_discount,taxable,gst,delivery_fee_raw,delivery_fee,platform_fee,coupon_code,coupon_discount,loyalty_points_used,loyalty_discount,
      total,wallet_used,payable,payment_method,payment_status,scheduled_for,special_instructions,delivery_otp)
    VALUES (@user_id,@restaurant_id,@order_type,@table_no,'pending_payment',@customer_name,@customer_phone,@address,@lat,@lng,@distance_km,
      @subtotal,@offer_title,@offer_discount,@taxable,@gst,@delivery_fee_raw,@delivery_fee,@platform_fee,@coupon_code,@coupon_discount,@lpu,@ld,
      @total,@wallet_used,@payable,@method,'pending',@scheduled_for,@instr,@otp)`).run({
    user_id: user.id, restaurant_id: q.restaurant.id, order_type: q.order_type, table_no: q.table_no,
    customer_name: user.name, customer_phone: user.phone || String(p.phone || '') || null,
    address, lat: q.order_type === 'delivery' ? +p.lat : null, lng: q.order_type === 'delivery' ? +p.lng : null, distance_km: q.distance_km || 0,
    subtotal: q.subtotal, offer_title: q.offer_title, offer_discount: q.offer_discount, taxable: q.taxable, gst: q.gst,
    delivery_fee_raw: q.delivery_fee_raw, delivery_fee: q.delivery_fee, platform_fee: q.platform_fee,
    coupon_code: q.coupon ? q.coupon.code : null, coupon_discount: q.coupon_discount, lpu: q.loyalty_points_used, ld: q.loyalty_discount,
    total: q.total, wallet_used: q.wallet_used, payable: q.payable, method, scheduled_for: q.scheduled_for,
    instr: String(p.special_instructions || '').slice(0, 200) || null, otp: String(Math.floor(1000 + Math.random() * 9000)),
  });
  const id = Number(info.lastInsertRowid);
  const ins = db.prepare('INSERT INTO order_items (order_id,item_id,name,veg,price,addons,qty,unit_price,line_total,gst_pct,note) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  for (const l of q.lines) ins.run(id, l.item_id, l.name, l.veg, l.price, JSON.stringify(l.addons), l.qty, l.unit_price, l.line_total, l.gst_pct, l.note || null);

  if (q.payable <= 0) db.prepare("UPDATE orders SET payment_status='paid' WHERE id=?").run(id);
  if (!online) confirmOrder(id);
  return { id, requires_payment: online, payable: q.payable, total: q.total };
}

// Moves an order from pending_payment to placed: takes wallet / points / coupon, informs restaurant
function confirmOrder(id) {
  const tx = db.transaction(() => {
    const o = getOrder(id);
    if (!o || o.status !== 'pending_payment') return null;
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(o.user_id);
    if (o.wallet_used > 0) {
      if (u.wallet < o.wallet_used) bad('Your wallet balance has changed. Please place the order again.');
      walletTx(u.id, 'debit', o.wallet_used, `Order #${id}`, 'order:' + id);
    }
    if (o.loyalty_points_used > 0) {
      if (u.loyalty_points < o.loyalty_points_used) bad('Your loyalty points have changed. Please place the order again.');
      db.prepare('UPDATE users SET loyalty_points = loyalty_points - ? WHERE id=?').run(o.loyalty_points_used, u.id);
    }
    if (o.coupon_code) {
      const c = db.prepare('SELECT id FROM coupons WHERE code=?').get(o.coupon_code);
      if (c) {
        db.prepare('INSERT INTO coupon_uses (coupon_id,user_id,order_id) VALUES (?,?,?)').run(c.id, u.id, id);
        db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE id=?').run(c.id);
      }
    }
    db.prepare("UPDATE orders SET status='placed' WHERE id=?").run(id);
    addEvent(id, 'placed', 'Order placed');
    return getOrder(id);
  });
  const order = tx();
  if (order) {
    const r = db.prepare('SELECT name FROM restaurants WHERE id=?').get(order.restaurant_id);
    notify(restaurantOwner(order.restaurant_id), 'New order #' + id, `${order.order_type.replace('_', '-')} order worth Rs.${order.total}`, { order_id: id, kind: 'new_order' });
    notify(order.user_id, 'Order placed', `Your order #${id} at ${r.name} has been placed.`, { order_id: id });
    fraud.checkOrder(order);
  }
  return order;
}

// ---------- restaurant actions ----------
function acceptOrder(order, prepTime) {
  if (order.status !== 'placed') bad('Only new orders can be accepted');
  const r = db.prepare('SELECT prep_time FROM restaurants WHERE id=?').get(order.restaurant_id);
  const prep = Math.min(120, Math.max(5, parseInt(prepTime, 10) || r.prep_time));
  db.prepare("UPDATE orders SET status='accepted', prep_time=?, accepted_at=? WHERE id=?").run(prep, dbNow(), order.id);
  addEvent(order.id, 'accepted', `Restaurant accepted. Preparation time ${prep} min`);
  notify(order.user_id, 'Order accepted', `Restaurant accepted your order #${order.id}. Ready in about ${prep} min.`, { order_id: order.id });
}
function setPreparing(order) {
  if (order.status !== 'accepted') bad('Accept the order first');
  db.prepare("UPDATE orders SET status='preparing' WHERE id=?").run(order.id);
  addEvent(order.id, 'preparing', 'Kitchen started preparing your food');
  notify(order.user_id, 'Food is being prepared', `Order #${order.id} is now being prepared.`, { order_id: order.id });
}
function setReady(order) {
  if (!['accepted', 'preparing'].includes(order.status)) bad('Order must be accepted before it can be marked ready');
  db.prepare("UPDATE orders SET status='ready', ready_at=? WHERE id=?").run(dbNow(), order.id);
  addEvent(order.id, 'ready', order.order_type === 'delivery' ? 'Food is ready for pickup' : 'Your order is ready');
  notify(order.user_id, order.order_type === 'delivery' ? 'Food is ready' : 'Order ready!', `Order #${order.id} is ready.`, { order_id: order.id });
  if (order.delivery_partner_id) notify(order.delivery_partner_id, 'Order ready for pickup', `Order #${order.id} is ready. Please pick it up.`, { order_id: order.id });
}
function setPrepTime(order, minutes) {
  if (FINAL.includes(order.status)) bad('Order is already closed');
  const prep = Math.min(120, Math.max(5, parseInt(minutes, 10) || 0));
  if (!prep) bad('Enter preparation time in minutes');
  db.prepare('UPDATE orders SET prep_time=? WHERE id=?').run(prep, order.id);
  addEvent(order.id, order.status, `Preparation time updated to ${prep} min`);
  notify(order.user_id, 'Preparation time updated', `Order #${order.id} will be ready in about ${prep} min.`, { order_id: order.id });
}
// takeaway / dine-in finished
function completeServed(order) {
  if (order.order_type === 'delivery') bad('Delivery orders are completed by the delivery partner');
  if (order.status !== 'ready') bad('Mark the order ready first');
  finalize(order.id, 'completed', order.order_type === 'dine_in' ? 'Served at table' : 'Picked up by customer');
}

// ---------- delivery ----------
function deliverOrder(order) { finalize(order.id, 'delivered', 'Delivered to customer'); }

// Marks the order done: commission, payout, partner earning, loyalty points, invoice email
function finalize(id, status, note) {
  db.transaction(() => {
    const o = getOrder(id);
    if (FINAL.includes(o.status)) bad('Order is already closed');
    const r = db.prepare('SELECT commission_pct FROM restaurants WHERE id=?').get(o.restaurant_id);
    const camt = r2((o.taxable * r.commission_pct) / 100);
    const payout = r2(o.taxable + o.gst - camt);
    const earned = Math.floor(o.taxable / S.num('loyalty_earn_per', 10));
    db.prepare(`UPDATE orders SET status=?, delivered_at=?, payment_status='paid', commission_pct=?, commission_amount=?, restaurant_payout=?, loyalty_earned=? WHERE id=?`)
      .run(status, dbNow(), r.commission_pct, camt, payout, earned, id);
    if (earned > 0) db.prepare('UPDATE users SET loyalty_points = loyalty_points + ? WHERE id=?').run(earned, o.user_id);
    if (o.delivery_partner_id) {
      walletTx(o.delivery_partner_id, 'credit', o.partner_earning, `Delivery earning - order #${id}`, 'order:' + id);
      db.prepare('UPDATE delivery_profiles SET total_deliveries = total_deliveries + 1 WHERE user_id=?').run(o.delivery_partner_id);
      if (o.payment_method === 'cod') db.prepare('UPDATE delivery_profiles SET cash_in_hand = ROUND(cash_in_hand + ?,2) WHERE user_id=?').run(o.payable, o.delivery_partner_id);
      checkIncentives(o.delivery_partner_id);
    }
    addEvent(id, status, note);
  })();
  const o = getOrder(id);
  notify(o.user_id, status === 'delivered' ? 'Order delivered' : 'Order completed',
    `Order #${id} is ${status}. You earned ${o.loyalty_earned} loyalty points. Please rate your experience.`, { order_id: id, kind: 'review' });
  emailInvoice(id).catch((e) => console.error('invoice email failed:', e.message));
}

function checkIncentives(partnerId) {
  const today = db.prepare(`SELECT ${ISTDATE("'now'")} d`).get().d;
  const n = db.prepare(`SELECT COUNT(*) n FROM orders WHERE delivery_partner_id=? AND status='delivered' AND ${ISTDATE('delivered_at')}=?`).get(partnerId, today).n;
  for (const inc of db.prepare('SELECT * FROM incentives WHERE active=1').all()) {
    if (n < inc.min_deliveries) continue;
    const done = db.prepare('SELECT 1 FROM incentive_awards WHERE incentive_id=? AND partner_id=? AND day=?').get(inc.id, partnerId, today);
    if (done) continue;
    db.prepare('INSERT INTO incentive_awards (incentive_id,partner_id,day) VALUES (?,?,?)').run(inc.id, partnerId, today);
    walletTx(partnerId, 'credit', inc.bonus, `Incentive: ${inc.name}`, 'incentive:' + inc.id);
    notify(partnerId, 'Incentive earned!', `You earned Rs.${inc.bonus} for "${inc.name}"`, {});
  }
}

async function emailInvoice(id) {
  const o = getOrder(id);
  const u = db.prepare('SELECT name,email FROM users WHERE id=?').get(o.user_id);
  if (!u || !u.email) return;
  const { buildInvoice, invoiceNo } = require('./invoice');
  const pdf = await buildInvoice(id);
  await sendMail({
    to: u.email, subject: `Your FoodExpress invoice ${invoiceNo(o)}`,
    text: `Hi ${u.name},\n\nThank you for ordering with FoodExpress. Your tax invoice for order #${id} (Rs.${o.total}) is attached.\n\nBon appetit!\nTeam FoodExpress`,
    attachments: [{ filename: `${invoiceNo(o)}.pdf`, content: pdf }],
  });
}

// ---------- cancel / refund ----------
// by: customer | restaurant | admin | system
function cancelOrder(order, reason, by, finalStatus = 'cancelled') {
  if (FINAL.includes(order.status)) bad('This order is already closed');
  if (by === 'customer' && !['pending_payment', 'placed', 'accepted'].includes(order.status))
    bad('Your food is already being prepared, so it cannot be cancelled now. Please contact support.');
  const wasConfirmed = order.status !== 'pending_payment';
  db.transaction(() => {
    db.prepare('UPDATE orders SET status=?, cancel_reason=?, cancelled_by=? WHERE id=?').run(finalStatus, reason || 'Cancelled', by, order.id);
    addEvent(order.id, finalStatus, reason || 'Cancelled');
    if (wasConfirmed) refundOrder(getOrder(order.id), `Order #${order.id} ${finalStatus}`);
  })();
  const msg = `Order #${order.id} was ${finalStatus}${reason ? ': ' + reason : ''}.`;
  if (by !== 'customer') notify(order.user_id, 'Order ' + finalStatus, msg, { order_id: order.id });
  if (by !== 'restaurant') notify(restaurantOwner(order.restaurant_id), 'Order ' + finalStatus, msg, { order_id: order.id });
  if (order.delivery_partner_id) notify(order.delivery_partner_id, 'Order ' + finalStatus, msg, { order_id: order.id });
  if (by === 'customer') fraud.checkCancellations(order.user_id);
}

// Returns money to wallet (instant), restores loyalty points and coupon usage
function refundOrder(order, reason) {
  const paid = order.payment_status === 'paid' ? order.payable : 0;
  const amount = r2(order.wallet_used + paid);
  if (amount > 0) {
    walletTx(order.user_id, 'credit', amount, reason || `Refund for order #${order.id}`, 'refund:' + order.id);
    db.prepare("INSERT INTO refunds (order_id,user_id,amount,reason,kind,status,method,processed_at) VALUES (?,?,?,?,'cancellation','processed','wallet',?)")
      .run(order.id, order.user_id, amount, reason || 'Order cancelled', dbNow());
    if (paid > 0) db.prepare("UPDATE orders SET payment_status='refunded' WHERE id=?").run(order.id);
  }
  if (order.loyalty_points_used > 0) db.prepare('UPDATE users SET loyalty_points = loyalty_points + ? WHERE id=?').run(order.loyalty_points_used, order.user_id);
  if (order.coupon_code) {
    const c = db.prepare('SELECT id FROM coupons WHERE code=?').get(order.coupon_code);
    if (c && db.prepare('DELETE FROM coupon_uses WHERE coupon_id=? AND order_id=?').run(c.id, order.id).changes)
      db.prepare('UPDATE coupons SET used_count = MAX(0, used_count - 1) WHERE id=?').run(c.id);
  }
  if (amount > 0) notify(order.user_id, 'Refund processed', `Rs.${amount} has been added to your FoodExpress wallet.`, { order_id: order.id });
}

// Customer asks for a refund after delivery (admin approves later)
function requestRefund(order, reason, amount) {
  if (!DONE.includes(order.status)) bad('Refund can be requested only after the order is delivered');
  if (db.prepare("SELECT 1 FROM refunds WHERE order_id=? AND kind='request' AND status IN ('pending','processed')").get(order.id)) bad('A refund request already exists for this order');
  const amt = r2(Math.min(order.total, Math.max(1, Number(amount) || order.total)));
  if (!String(reason || '').trim()) bad('Please tell us why you need a refund');
  db.prepare("INSERT INTO refunds (order_id,user_id,amount,reason,kind,status) VALUES (?,?,?,?,'request','pending')").run(order.id, order.user_id, amt, String(reason).slice(0, 300));
  fraud.checkRefundRequests(order.user_id);
}

function resolveRefund(refund, approve, method, note) {
  if (refund.status !== 'pending') bad('This refund is already resolved');
  if (approve) {
    if (method !== 'original') walletTx(refund.user_id, 'credit', refund.amount, `Refund for order #${refund.order_id}`, 'refund:' + refund.order_id);
    db.prepare("UPDATE refunds SET status='processed', method=?, admin_note=?, processed_at=? WHERE id=?").run(method === 'original' ? 'original' : 'wallet', note || null, dbNow(), refund.id);
    notify(refund.user_id, 'Refund approved', `Rs.${refund.amount} refund for order #${refund.order_id} approved (${method === 'original' ? 'to original payment method in 3-5 days' : 'added to wallet'}).`, { order_id: refund.order_id });
  } else {
    db.prepare("UPDATE refunds SET status='rejected', admin_note=?, processed_at=? WHERE id=?").run(note || null, dbNow(), refund.id);
    notify(refund.user_id, 'Refund request declined', note || `Your refund request for order #${refund.order_id} was declined.`, { order_id: refund.order_id });
  }
}

// Keep restaurant / partner rating averages in sync
function recomputeRatings(restaurantId, partnerId) {
  db.prepare(`UPDATE restaurants SET rating_avg=COALESCE((SELECT ROUND(AVG(rating),1) FROM reviews WHERE restaurant_id=?),0),
    rating_count=(SELECT COUNT(*) FROM reviews WHERE restaurant_id=?) WHERE id=?`).run(restaurantId, restaurantId, restaurantId);
  if (partnerId) db.prepare(`UPDATE delivery_profiles SET rating_avg=COALESCE((SELECT ROUND(AVG(delivery_rating),1) FROM reviews WHERE delivery_partner_id=? AND delivery_rating IS NOT NULL),0),
    rating_count=(SELECT COUNT(*) FROM reviews WHERE delivery_partner_id=? AND delivery_rating IS NOT NULL) WHERE user_id=?`).run(partnerId, partnerId, partnerId);
}

// Background jobs: unpaid orders expire, restaurants that never respond are auto-rejected
function housekeeping() {
  for (const o of db.prepare("SELECT * FROM orders WHERE status='pending_payment' AND created_at < datetime('now','-15 minutes')").all()) {
    db.prepare("UPDATE orders SET status='cancelled', cancel_reason='Payment not completed', cancelled_by='system' WHERE id=?").run(o.id);
    addEvent(o.id, 'cancelled', 'Payment not completed');
  }
  const mins = S.num('auto_reject_minutes', 30);
  if (mins > 0) {
    for (const o of db.prepare("SELECT * FROM orders WHERE status='placed' AND created_at < datetime('now', ?) AND (scheduled_for IS NULL OR scheduled_for < datetime('now','+60 minutes'))").all(`-${mins} minutes`)) {
      try { cancelOrder(o, 'Restaurant did not respond in time', 'system', 'rejected'); } catch (e) { console.error(e.message); }
    }
  }
}

module.exports = {
  FINAL, DONE, getOrder, addEvent, walletTx, createOrder, confirmOrder, acceptOrder, setPreparing, setReady, setPrepTime,
  completeServed, deliverOrder, cancelOrder, refundOrder, requestRefund, resolveRefund, recomputeRatings, housekeeping, restaurantOwner, emailInvoice,
};
