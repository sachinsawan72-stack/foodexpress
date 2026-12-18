// lib/fraud.js - rule based fraud detection. Flags show up in Super Admin > Fraud Detection.
const db = require('../db');
const S = require('./settings');

function flag(type, { severity = 'medium', user_id = null, order_id = null, detail = '' } = {}) {
  // avoid duplicate open flags of same type for same user/order in 24h
  const dup = db.prepare(`SELECT id FROM fraud_flags WHERE type=? AND COALESCE(user_id,0)=COALESCE(?,0) AND COALESCE(order_id,0)=COALESCE(?,0)
    AND status='open' AND created_at >= datetime('now','-1 day')`).get(type, user_id, order_id);
  if (dup) return;
  db.prepare('INSERT INTO fraud_flags (type,severity,user_id,order_id,detail) VALUES (?,?,?,?,?)').run(type, severity, user_id, order_id, detail);
}

// Called after an order is confirmed
function checkOrder(order) {
  const uid = order.user_id;
  // 1. many orders in a short time
  const rapid = db.prepare("SELECT COUNT(*) n FROM orders WHERE user_id=? AND status!='pending_payment' AND created_at >= datetime('now','-30 minutes')").get(uid).n;
  if (rapid >= 4) flag('rapid_orders', { severity: 'medium', user_id: uid, order_id: order.id, detail: `${rapid} orders in 30 minutes` });
  // 2. high value COD from a brand new customer
  if (order.payment_method === 'cod') {
    const done = db.prepare("SELECT COUNT(*) n FROM orders WHERE user_id=? AND status IN ('delivered','completed')").get(uid).n;
    if (done === 0 && order.payable > S.num('fraud_cod_new_user_limit', 1500))
      flag('high_value_cod_new_user', { severity: 'high', user_id: uid, order_id: order.id, detail: `New customer placed COD order of Rs.${order.payable}` });
  }
  // 3. coupon abuse: same address used by several accounts with coupons
  if (order.coupon_code && order.address) {
    const accounts = db.prepare(`SELECT COUNT(DISTINCT user_id) n FROM orders WHERE lower(address)=lower(?) AND coupon_code IS NOT NULL
      AND created_at >= datetime('now','-1 day')`).get(order.address).n;
    if (accounts >= 3) flag('coupon_abuse', { severity: 'high', user_id: uid, order_id: order.id, detail: `${accounts} different accounts used coupons for the same address` });
  }
}

// Called after a customer cancels
function checkCancellations(userId) {
  const n = db.prepare("SELECT COUNT(*) n FROM orders WHERE user_id=? AND status='cancelled' AND cancelled_by='customer' AND created_at >= datetime('now','-1 day')").get(userId).n;
  if (n >= S.num('fraud_cancel_limit', 3)) flag('excessive_cancellations', { severity: 'medium', user_id: userId, detail: `${n} customer cancellations in 24 hours` });
}

// Called after a refund request
function checkRefundRequests(userId) {
  const n = db.prepare("SELECT COUNT(*) n FROM refunds WHERE user_id=? AND kind='request' AND created_at >= datetime('now','-30 days')").get(userId).n;
  if (n >= 3) flag('refund_abuse', { severity: 'medium', user_id: userId, detail: `${n} refund requests in 30 days` });
}

module.exports = { flag, checkOrder, checkCancellations, checkRefundRequests };
