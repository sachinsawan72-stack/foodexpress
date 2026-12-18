// lib/pricing.js - the single source of truth for cart totals.
// Used by /api/cart/quote (live bill) AND by order creation, so the client can never fake a price.
const db = require('../db');
const { r2, bad, dbNow } = require('./util');
const { haversine, travelMinutes } = require('./geo');
const S = require('./settings');

const isMember = (u) => !!(u && u.member_until && u.member_until > dbNow());

function isOpenNow(r) {
  if (!r.is_open) return false;
  if (S.num('enforce_hours', 0) !== 1) return true;
  const hm = new Date(Date.now() + 330 * 60000).toISOString().slice(11, 16);
  const o = r.opening_time || '00:00', c = r.closing_time || '23:59';
  return o <= c ? hm >= o && hm <= c : hm >= o || hm <= c;
}

// Which active city (service area) contains this point?
function findCity(lat, lng) {
  let best = null;
  for (const c of db.prepare('SELECT * FROM cities WHERE active=1').all()) {
    const d = haversine(lat, lng, c.lat, c.lng);
    if (d <= c.radius_km && (!best || d < best.d)) best = { city: c, d };
  }
  return best ? best.city : null;
}

function checkCoupon(user, code, ctx) {
  const c = db.prepare('SELECT * FROM coupons WHERE code=?').get(String(code || '').trim().toUpperCase());
  if (!c || !c.active) bad('Invalid coupon code');
  const now = dbNow();
  if (c.starts_at && c.starts_at > now) bad('This coupon is not active yet');
  if (c.expires_at && c.expires_at < now) bad('This coupon has expired');
  if (c.usage_limit && c.used_count >= c.usage_limit) bad('This coupon has reached its usage limit');
  if (c.restaurant_id && c.restaurant_id !== ctx.restaurant_id) bad('This coupon is not valid for this restaurant');
  if (c.membership_only && !isMember(user)) bad('This coupon is for Gold members only');
  if (ctx.subtotal < c.min_order) bad(`Add items worth Rs.${r2(c.min_order - ctx.subtotal)} more to use this coupon`);
  const used = db.prepare('SELECT COUNT(*) n FROM coupon_uses WHERE coupon_id=? AND user_id=?').get(c.id, user.id).n;
  if (used >= c.per_user_limit) bad('You have already used this coupon');
  if (c.first_order_only) {
    const prev = db.prepare("SELECT COUNT(*) n FROM orders WHERE user_id=? AND status NOT IN ('pending_payment','cancelled','rejected')").get(user.id).n;
    if (prev > 0) bad('This coupon is only for your first order');
  }
  if (c.type === 'free_delivery' && ctx.order_type !== 'delivery') bad('This coupon is valid on delivery orders only');
  return c;
}

/**
 * p = { restaurant_id, items:[{id, qty, addons:[addonId], note}], order_type, table_no, lat, lng,
 *       scheduled_for(ISO), coupon_code, use_wallet, use_points }
 * opts.strict = throw on invalid coupon (order creation) instead of returning coupon_error (live quote)
 */
function quote(user, p, opts = {}) {
  const r = db.prepare("SELECT * FROM restaurants WHERE id=? AND status='approved'").get(p.restaurant_id);
  if (!r) bad('This restaurant is not available right now');
  const order_type = ['delivery', 'takeaway', 'dine_in'].includes(p.order_type) ? p.order_type : 'delivery';
  if (order_type === 'takeaway' && !r.takeaway) bad('Takeaway is not available at this restaurant');
  if (order_type === 'dine_in' && !r.dine_in) bad('Dine-in is not available at this restaurant');

  let scheduled_for = null;
  if (p.scheduled_for) {
    const t = Date.parse(p.scheduled_for);
    if (Number.isNaN(t)) bad('Invalid schedule time');
    if (order_type === 'dine_in') bad('Scheduling is not available for dine-in orders');
    if (t < Date.now() + 25 * 60000) bad('Please schedule at least 30 minutes from now');
    if (t > Date.now() + 3 * 86400000) bad('You can schedule up to 3 days ahead');
    scheduled_for = dbNow(new Date(t));
  }
  if (!isOpenNow(r) && !scheduled_for) bad('This restaurant is currently closed. You can schedule your order for later.');

  let table_no = null;
  if (order_type === 'dine_in') {
    table_no = parseInt(p.table_no, 10);
    if (!(table_no >= 1 && table_no <= r.tables_count)) bad('Please select your table number');
  }

  // ---- lines ----
  const lines = []; let subtotal = 0, gstRaw = 0;
  for (const it of p.items || []) {
    const qty = parseInt(it.qty, 10);
    if (!(qty >= 1 && qty <= 20)) bad('Invalid quantity');
    const m = db.prepare('SELECT * FROM menu_items WHERE id=? AND restaurant_id=?').get(it.id, r.id);
    if (!m) bad('An item in your cart no longer exists');
    if (!m.available) bad(`${m.name} is currently unavailable. Please remove it from your cart.`);
    const addons = [];
    for (const aid of it.addons || []) {
      const a = db.prepare('SELECT * FROM addons WHERE id=? AND item_id=? AND available=1').get(aid, m.id);
      if (!a) bad(`An add-on for ${m.name} is no longer available`);
      addons.push({ id: a.id, name: a.name, price: a.price });
    }
    const unit = r2(m.price + addons.reduce((s, a) => s + a.price, 0));
    const lt = r2(unit * qty);
    lines.push({ item_id: m.id, name: m.name, veg: m.veg, price: m.price, addons, qty, unit_price: unit, line_total: lt, gst_pct: m.gst_pct, image: m.image, note: String(it.note || '').slice(0, 140) });
    subtotal += lt; gstRaw += (lt * m.gst_pct) / 100;
  }
  if (!lines.length) bad('Your cart is empty');
  subtotal = r2(subtotal);

  // ---- restaurant offer (automatic discount) ----
  let offer_discount = 0, offer_title = null;
  for (const o of db.prepare('SELECT * FROM offers WHERE restaurant_id=? AND active=1').all(r.id)) {
    if (subtotal < o.min_order) continue;
    let d = r2((subtotal * o.discount_pct) / 100);
    if (o.max_discount > 0) d = Math.min(d, o.max_discount);
    if (d > offer_discount) { offer_discount = d; offer_title = o.title; }
  }
  const taxable = r2(subtotal - offer_discount);
  const gst = r2(gstRaw * (taxable / subtotal));

  // ---- delivery ----
  const member = isMember(user);
  let distance_km = null, delivery_fee_raw = 0, delivery_fee = 0, delivery_waived_reason = null, city_id = null, free_delivery_hint = null;
  const hasLoc = p.lat != null && p.lng != null && p.lat !== '' && !Number.isNaN(+p.lat) && !Number.isNaN(+p.lng);
  if (hasLoc) distance_km = r2(haversine(r.lat, r.lng, +p.lat, +p.lng));
  if (order_type === 'delivery') {
    if (!hasLoc) bad('Please set your delivery location');
    const city = findCity(+p.lat, +p.lng);
    if (!city) bad('Sorry, we do not deliver to this location yet. Currently serving: Hyderabad.');
    city_id = city.id;
    const maxKm = S.num('max_delivery_km', 12);
    if (distance_km > maxKm) bad(`This restaurant is ${distance_km} km away. We deliver up to ${maxKm} km.`);
    delivery_fee_raw = r2(city.base_fee + city.per_km_fee * distance_km);
    delivery_fee = delivery_fee_raw;
    if (member) { delivery_fee = 0; delivery_waived_reason = 'Gold membership'; }
    else if (r.free_delivery_above > 0 && taxable >= r.free_delivery_above) { delivery_fee = 0; delivery_waived_reason = 'Free delivery offer'; }
    else if (city.free_above > 0 && taxable >= city.free_above) { delivery_fee = 0; delivery_waived_reason = 'Free delivery offer'; }
    else if (r.free_delivery_above > 0) free_delivery_hint = { remaining: r2(r.free_delivery_above - taxable), above: r.free_delivery_above };
  }
  const platform_fee = member ? 0 : S.num('platform_fee', 5);

  // ---- coupon ----
  let coupon = null, coupon_discount = 0, coupon_error = null;
  if (p.coupon_code) {
    try {
      coupon = checkCoupon(user, p.coupon_code, { subtotal, restaurant_id: r.id, order_type });
      if (coupon.type === 'free_delivery' && delivery_fee <= 0) { coupon = null; bad('Delivery is already free on this order'); }
    } catch (e) { if (opts.strict) throw e; coupon_error = e.message; coupon = null; }
  }
  let couponOnTotal = 0;
  if (coupon) {
    if (coupon.type === 'percent') { coupon_discount = r2((taxable * coupon.value) / 100); if (coupon.max_discount > 0) coupon_discount = Math.min(coupon_discount, coupon.max_discount); couponOnTotal = coupon_discount; }
    else if (coupon.type === 'flat') { coupon_discount = Math.min(coupon.value, taxable); couponOnTotal = coupon_discount; }
    else { coupon_discount = delivery_fee; delivery_fee = 0; delivery_waived_reason = 'Coupon ' + coupon.code; }
  }

  // ---- loyalty points ----
  let loyalty_points_used = 0, loyalty_discount = 0;
  if (p.use_points && user.loyalty_points > 0) {
    const pv = S.num('loyalty_point_value', 0.5);
    const maxD = r2(((taxable + gst) * S.num('loyalty_max_pct', 20)) / 100);
    loyalty_points_used = Math.min(user.loyalty_points, Math.floor(maxD / pv));
    loyalty_discount = r2(loyalty_points_used * pv);
  }

  const total = r2(Math.max(0, taxable + gst + delivery_fee + platform_fee - couponOnTotal - loyalty_discount));
  const wallet_used = p.use_wallet ? r2(Math.min(user.wallet, total)) : 0;
  const payable = r2(total - wallet_used);
  const eta_min = order_type === 'delivery' ? r.prep_time + travelMinutes(distance_km || 0) : r.prep_time;
  const delivery_saved = delivery_fee_raw - delivery_fee;

  return {
    restaurant: { id: r.id, name: r.name, emoji: r.emoji, image: r.image, address: r.address, lat: r.lat, lng: r.lng, tables_count: r.tables_count, free_delivery_above: r.free_delivery_above },
    order_type, table_no, scheduled_for, city_id, distance_km, eta_min, lines,
    subtotal, offer_title, offer_discount, taxable, gst,
    delivery_fee_raw, delivery_fee, delivery_waived_reason, free_delivery_hint, platform_fee,
    coupon: coupon ? { code: coupon.code, type: coupon.type, description: coupon.description } : null, coupon_discount, coupon_error,
    loyalty_points_used, loyalty_discount, total, wallet_used, payable,
    savings: r2(offer_discount + coupon_discount + loyalty_discount + (coupon && coupon.type === 'free_delivery' ? 0 : delivery_saved)),
    member,
  };
}

module.exports = { quote, isMember, isOpenNow, findCity, checkCoupon };
