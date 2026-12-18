// routes/public.js - browse endpoints that need no login (mounted at /api)
const express = require('express');
const db = require('../db');
const { wrap, bad, r2, dbNow } = require('../lib/util');
const { haversine, travelMinutes } = require('../lib/geo');
const { findCity, isOpenNow } = require('../lib/pricing');
const S = require('../lib/settings');

const router = express.Router();

const AREAS = [
  ['Banjara Hills', 17.4126, 78.4482], ['Jubilee Hills', 17.4326, 78.4071], ['Madhapur', 17.4486, 78.3908],
  ['Gachibowli', 17.4401, 78.3489], ['Hitech City', 17.4435, 78.3772], ['Kondapur', 17.46, 78.3648],
  ['Kukatpally', 17.4948, 78.3996], ['Secunderabad', 17.4399, 78.4983], ['Ameerpet', 17.4375, 78.4483],
  ['Begumpet', 17.4447, 78.4664], ['Charminar', 17.3616, 78.4747], ['Dilsukhnagar', 17.3688, 78.5247],
  ['Uppal', 17.4058, 78.5591], ['Miyapur', 17.4968, 78.3614], ['Mehdipatnam', 17.395, 78.44],
  ['Somajiguda', 17.4239, 78.4573], ['Tolichowki', 17.4014, 78.4119], ['Manikonda', 17.4048, 78.3828],
].map(([name, lat, lng]) => ({ name, lat, lng }));

const FOOD_CATEGORIES = [
  { name: 'Biryani', emoji: '🍛' }, { name: 'Pizza', emoji: '🍕' }, { name: 'Burgers', emoji: '🍔' },
  { name: 'South Indian', emoji: '🥞' }, { name: 'Chinese', emoji: '🥡' }, { name: 'North Indian', emoji: '🍲' },
  { name: 'Kebabs', emoji: '🍢' }, { name: 'Desserts', emoji: '🍰' }, { name: 'Cafe', emoji: '☕' },
  { name: 'Healthy', emoji: '🥗' }, { name: 'Beverages', emoji: '🥤' }, { name: 'Momos', emoji: '🥟' },
];
const MEALS = [
  { key: 'breakfast', name: 'Breakfast', emoji: '🍳' }, { key: 'lunch', name: 'Lunch', emoji: '🍱' },
  { key: 'dinner', name: 'Dinner', emoji: '🍽️' }, { key: 'snacks', name: 'Snacks', emoji: '🍟' },
];

router.get('/areas', (req, res) => res.json(AREAS));
router.get('/categories', (req, res) => res.json({ foods: FOOD_CATEGORIES, meals: MEALS }));

// Is this GPS point inside one of our active service areas?
router.get('/location/check', wrap((req, res) => {
  const lat = parseFloat(req.query.lat), lng = parseFloat(req.query.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) bad('Invalid location');
  const city = findCity(lat, lng);
  const nearest = AREAS.map((a) => ({ ...a, d: haversine(lat, lng, a.lat, a.lng) })).sort((a, b) => a.d - b.d)[0];
  res.json({
    serviceable: !!city, city: city ? { id: city.id, name: city.name } : null,
    area: city && nearest.d < 8 ? nearest.name : null,
    message: city ? `Great! We deliver in ${city.name}.` : 'Sorry, we are not available at your location yet. We currently serve Hyderabad.',
  });
}));

function offersOf(rid) { return db.prepare('SELECT id,title,discount_pct,max_discount,min_order FROM offers WHERE restaurant_id=? AND active=1').all(rid); }

function card(r, extra) {
  const dist = extra.dist;
  return {
    id: r.id, name: r.name, cuisine: r.cuisine, image: r.image, emoji: r.emoji, address: r.address,
    rating_avg: r.rating_avg, rating_count: r.rating_count, pure_veg: r.pure_veg, is_open: isOpenNow(r),
    prep_time: r.prep_time, free_delivery_above: r.free_delivery_above, takeaway: r.takeaway, dine_in: r.dine_in, accepts_booking: r.accepts_booking,
    distance_km: dist == null ? null : r2(dist),
    eta_min: r.prep_time + (dist == null ? 10 : travelMinutes(dist)),
    price_for_one: extra.avg ? Math.round(extra.avg / 10) * 10 : null,
    offers: extra.offers, matched_items: extra.matched || [],
  };
}

// GET /api/restaurants?lat&lng&q&veg=veg|nonveg|pure&meal=&category=&sort=&open=1&offers=1&free_delivery=1&rating4=1
router.get('/restaurants', wrap((req, res) => {
  const { q, veg, meal, category, sort, open, offers, free_delivery, rating4, all } = req.query;
  const lat = parseFloat(req.query.lat), lng = parseFloat(req.query.lng);
  const hasLoc = !Number.isNaN(lat) && !Number.isNaN(lng);
  const maxKm = S.num('max_delivery_km', 12);
  const items = db.prepare('SELECT restaurant_id,name,category,veg,meal_types,price FROM menu_items WHERE available=1').all();
  const byRest = {};
  for (const it of items) (byRest[it.restaurant_id] = byRest[it.restaurant_id] || []).push(it);
  const term = String(q || '').trim().toLowerCase();

  let list = [];
  for (const r of db.prepare("SELECT * FROM restaurants WHERE status='approved'").all()) {
    const its = byRest[r.id] || [];
    if (!its.length) continue;
    const dist = hasLoc ? haversine(lat, lng, r.lat, r.lng) : null;
    if (hasLoc && all !== '1' && dist > maxKm) continue;
    const off = offersOf(r.id);
    if (veg === 'pure' && !r.pure_veg) continue;
    if (veg === 'veg' && !its.some((i) => i.veg)) continue;
    if (veg === 'nonveg' && !its.some((i) => !i.veg)) continue;
    if (meal && !its.some((i) => i.meal_types.split(',').includes(meal))) continue;
    if (category) {
      const c = category.toLowerCase();
      if (!(r.cuisine.toLowerCase().includes(c) || its.some((i) => i.category.toLowerCase().includes(c) || i.name.toLowerCase().includes(c)))) continue;
    }
    if (open === '1' && !isOpenNow(r)) continue;
    if (offers === '1' && !off.length) continue;
    if (free_delivery === '1' && !(r.free_delivery_above > 0)) continue;
    if (rating4 === '1' && r.rating_avg < 4) continue;
    let matched = [];
    if (term) {
      const nameHit = r.name.toLowerCase().includes(term) || r.cuisine.toLowerCase().includes(term);
      matched = its.filter((i) => i.name.toLowerCase().includes(term) || i.category.toLowerCase().includes(term)).map((i) => i.name).slice(0, 3);
      if (!nameHit && !matched.length) continue;
    }
    const avg = its.reduce((s, i) => s + i.price, 0) / its.length;
    list.push(card(r, { dist, offers: off, matched, avg }));
  }
  const key = sort || (hasLoc ? 'distance' : 'rating');
  const cmp = {
    distance: (a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999),
    rating: (a, b) => b.rating_avg - a.rating_avg,
    time: (a, b) => a.eta_min - b.eta_min,
    cost: (a, b) => (a.price_for_one ?? 0) - (b.price_for_one ?? 0),
  }[key] || (() => 0);
  list.sort(cmp);
  res.json(list);
}));

// Dishes list (for meal / category browsing and dish search)
router.get('/dishes', wrap((req, res) => {
  const { q, veg, meal } = req.query;
  const lat = parseFloat(req.query.lat), lng = parseFloat(req.query.lng);
  const hasLoc = !Number.isNaN(lat) && !Number.isNaN(lng);
  const maxKm = S.num('max_delivery_km', 12);
  const rows = db.prepare(`SELECT m.*, r.name AS restaurant_name, r.emoji AS restaurant_emoji, r.lat, r.lng, r.is_open FROM menu_items m
    JOIN restaurants r ON r.id=m.restaurant_id WHERE r.status='approved' AND m.available=1`).all();
  const term = String(q || '').toLowerCase();
  const out = [];
  for (const m of rows) {
    if (veg === 'veg' && !m.veg) continue;
    if (veg === 'nonveg' && m.veg) continue;
    if (meal && !m.meal_types.split(',').includes(meal)) continue;
    if (term && !(m.name.toLowerCase().includes(term) || m.category.toLowerCase().includes(term))) continue;
    const dist = hasLoc ? haversine(lat, lng, m.lat, m.lng) : null;
    if (hasLoc && dist > maxKm) continue;
    out.push({ id: m.id, name: m.name, price: m.price, veg: m.veg, category: m.category, image: m.image, restaurant_id: m.restaurant_id, restaurant_name: m.restaurant_name, restaurant_emoji: m.restaurant_emoji, distance_km: dist == null ? null : r2(dist), bestseller: m.bestseller });
  }
  out.sort((a, b) => (b.bestseller - a.bestseller) || ((a.distance_km ?? 0) - (b.distance_km ?? 0)));
  res.json(out.slice(0, 40));
}));

// Search suggestions (restaurants + dishes)
router.get('/search', wrap((req, res) => {
  const term = `%${String(req.query.q || '').trim()}%`;
  if (term.length < 3) return res.json({ restaurants: [], dishes: [] });
  res.json({
    restaurants: db.prepare("SELECT id,name,cuisine,emoji FROM restaurants WHERE status='approved' AND (name LIKE ? OR cuisine LIKE ?) LIMIT 5").all(term, term),
    dishes: db.prepare(`SELECT m.id,m.name,m.restaurant_id,r.name AS restaurant_name FROM menu_items m JOIN restaurants r ON r.id=m.restaurant_id
      WHERE r.status='approved' AND m.available=1 AND m.name LIKE ? LIMIT 6`).all(term),
  });
}));

router.get('/restaurants/:id', wrap((req, res) => {
  const r = db.prepare("SELECT * FROM restaurants WHERE id=? AND status='approved'").get(req.params.id);
  if (!r) bad('Restaurant not found', 404);
  const lat = parseFloat(req.query.lat), lng = parseFloat(req.query.lng);
  const dist = !Number.isNaN(lat) && !Number.isNaN(lng) ? haversine(lat, lng, r.lat, r.lng) : null;
  const items = db.prepare('SELECT * FROM menu_items WHERE restaurant_id=? ORDER BY bestseller DESC, id').all(r.id);
  const addons = db.prepare(`SELECT a.* FROM addons a JOIN menu_items m ON m.id=a.item_id WHERE m.restaurant_id=? AND a.available=1`).all(r.id);
  for (const it of items) it.addons = addons.filter((a) => a.item_id === it.id);
  const categories = [...new Set(items.map((i) => i.category))];
  const breakdown = db.prepare('SELECT rating, COUNT(*) n FROM reviews WHERE restaurant_id=? GROUP BY rating').all(r.id);
  const reviews = db.prepare(`SELECT v.rating,v.comment,v.reply,v.created_at,u.name FROM reviews v JOIN users u ON u.id=v.user_id
    WHERE v.restaurant_id=? ORDER BY v.id DESC LIMIT 15`).all(r.id).map((v) => ({ ...v, name: v.name.split(' ')[0] }));
  const { owner_id, gst_no, fssai_no, commission_pct, ...pub } = r;
  res.json({
    ...pub, is_open: isOpenNow(r), distance_km: dist == null ? null : r2(dist),
    eta_min: r.prep_time + (dist == null ? 10 : travelMinutes(dist)), offers: offersOf(r.id), categories, items, reviews, rating_breakdown: breakdown, fssai_no,
  });
}));

router.get('/ads', wrap((req, res) => {
  const now = dbNow();
  const ads = db.prepare(`SELECT id,title,subtitle,emoji,color,restaurant_id,link FROM ads WHERE active=1 AND placement=?
    AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>=?)`).all(req.query.placement || 'home', now, now);
  if (ads.length) db.prepare(`UPDATE ads SET impressions=impressions+1 WHERE id IN (${ads.map(() => '?').join(',')})`).run(...ads.map((a) => a.id));
  res.json(ads);
}));
router.post('/ads/:id/click', wrap((req, res) => { db.prepare('UPDATE ads SET clicks=clicks+1 WHERE id=?').run(req.params.id); res.json({ ok: true }); }));

router.get('/coupons/public', wrap((req, res) => {
  const now = dbNow();
  res.json(db.prepare(`SELECT code,description,type,value,min_order,max_discount,membership_only,first_order_only,expires_at FROM coupons
    WHERE active=1 AND restaurant_id IS NULL AND (expires_at IS NULL OR expires_at>=?) ORDER BY id`).all(now));
}));

router.get('/plans', wrap((req, res) => {
  res.json(db.prepare('SELECT * FROM plans WHERE active=1').all().map((p) => ({ ...p, benefits: JSON.parse(p.benefits || '[]') })));
}));

router.get('/support-info', (req, res) => res.json({ phone: S.get('support_phone'), email: S.get('support_email') }));

module.exports = router;
