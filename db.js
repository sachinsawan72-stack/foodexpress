// db.js - SQLite schema. Seed data lives in seed.js
const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'foodexpress.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = OFF');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS cities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  lat REAL NOT NULL, lng REAL NOT NULL,
  radius_km REAL NOT NULL DEFAULT 30,
  active INTEGER NOT NULL DEFAULT 1,
  base_fee REAL NOT NULL DEFAULT 20,       -- delivery charge = base_fee + per_km_fee * distance
  per_km_fee REAL NOT NULL DEFAULT 6,
  free_above REAL NOT NULL DEFAULT 0       -- platform-wide free delivery above this food value (0 = off)
);

CREATE TABLE IF NOT EXISTS admin_roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  permissions TEXT NOT NULL DEFAULT '[]'   -- JSON array, '*' = everything
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT UNIQUE,
  email TEXT UNIQUE,
  password TEXT,
  google_id TEXT,
  role TEXT NOT NULL DEFAULT 'customer',   -- customer | restaurant | delivery | admin
  admin_role_id INTEGER,
  wallet REAL NOT NULL DEFAULT 0,
  loyalty_points INTEGER NOT NULL DEFAULT 0,
  member_until TEXT,
  blocked INTEGER NOT NULL DEFAULT 0,
  last_lat REAL, last_lng REAL, last_address TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS otps (
  phone TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL DEFAULT 0,
  last_sent INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS restaurants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  cuisine TEXT NOT NULL DEFAULT '',
  description TEXT DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT,
  lat REAL NOT NULL, lng REAL NOT NULL,
  city_id INTEGER,
  image TEXT,
  emoji TEXT NOT NULL DEFAULT '🍽️',
  pure_veg INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',  -- pending | approved | rejected | suspended
  is_open INTEGER NOT NULL DEFAULT 1,
  opening_time TEXT NOT NULL DEFAULT '10:00',
  closing_time TEXT NOT NULL DEFAULT '23:00',
  prep_time INTEGER NOT NULL DEFAULT 20,
  gst_no TEXT, fssai_no TEXT,
  commission_pct REAL NOT NULL DEFAULT 20,
  free_delivery_above REAL NOT NULL DEFAULT 0,
  takeaway INTEGER NOT NULL DEFAULT 1,
  dine_in INTEGER NOT NULL DEFAULT 1,
  tables_count INTEGER NOT NULL DEFAULT 10,
  accepts_booking INTEGER NOT NULL DEFAULT 1,
  rating_avg REAL NOT NULL DEFAULT 0,
  rating_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS menu_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  price REAL NOT NULL,
  veg INTEGER NOT NULL DEFAULT 1,
  category TEXT NOT NULL DEFAULT 'Main Course',
  meal_types TEXT NOT NULL DEFAULT 'lunch,dinner',  -- breakfast,lunch,dinner,snacks
  image TEXT,
  available INTEGER NOT NULL DEFAULT 1,
  gst_pct REAL NOT NULL DEFAULT 5,
  bestseller INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS addons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0,
  available INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS wishlist (
  user_id INTEGER NOT NULL, item_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, item_id)
);

CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  type TEXT NOT NULL,                       -- percent | flat | free_delivery
  value REAL NOT NULL DEFAULT 0,
  min_order REAL NOT NULL DEFAULT 0,
  max_discount REAL NOT NULL DEFAULT 0,     -- 0 = no cap
  usage_limit INTEGER NOT NULL DEFAULT 0,   -- 0 = unlimited
  used_count INTEGER NOT NULL DEFAULT 0,
  per_user_limit INTEGER NOT NULL DEFAULT 5,
  first_order_only INTEGER NOT NULL DEFAULT 0,
  membership_only INTEGER NOT NULL DEFAULT 0,
  restaurant_id INTEGER,
  starts_at TEXT, expires_at TEXT,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS coupon_uses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  coupon_id INTEGER NOT NULL, user_id INTEGER NOT NULL, order_id INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS offers (          -- restaurant funded automatic discounts
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  discount_pct REAL NOT NULL,
  max_discount REAL NOT NULL DEFAULT 0,
  min_order REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS ads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL, subtitle TEXT DEFAULT '',
  emoji TEXT DEFAULT '🍔', color TEXT DEFAULT '#e23744',
  restaurant_id INTEGER, link TEXT,
  placement TEXT NOT NULL DEFAULT 'home',
  active INTEGER NOT NULL DEFAULT 1,
  starts_at TEXT, ends_at TEXT,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, price REAL NOT NULL, days INTEGER NOT NULL,
  benefits TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  restaurant_id INTEGER NOT NULL,
  delivery_partner_id INTEGER,
  order_type TEXT NOT NULL DEFAULT 'delivery',   -- delivery | takeaway | dine_in
  table_no INTEGER,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  -- pending_payment, placed, accepted, preparing, ready, picked_up, delivered, completed, rejected, cancelled
  customer_name TEXT, customer_phone TEXT,
  address TEXT, lat REAL, lng REAL, distance_km REAL DEFAULT 0,
  subtotal REAL NOT NULL DEFAULT 0,
  offer_title TEXT, offer_discount REAL NOT NULL DEFAULT 0,
  taxable REAL NOT NULL DEFAULT 0,
  gst REAL NOT NULL DEFAULT 0,
  delivery_fee_raw REAL NOT NULL DEFAULT 0,
  delivery_fee REAL NOT NULL DEFAULT 0,
  platform_fee REAL NOT NULL DEFAULT 0,
  coupon_code TEXT, coupon_discount REAL NOT NULL DEFAULT 0,
  loyalty_points_used INTEGER NOT NULL DEFAULT 0,
  loyalty_discount REAL NOT NULL DEFAULT 0,
  loyalty_earned INTEGER NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  wallet_used REAL NOT NULL DEFAULT 0,
  payable REAL NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'cod',     -- cod | upi | card | netbanking | wallet
  payment_status TEXT NOT NULL DEFAULT 'pending', -- pending | paid | refunded | failed
  payment_ref TEXT,
  scheduled_for TEXT,
  special_instructions TEXT,
  delivery_otp TEXT,
  prep_time INTEGER,
  partner_earning REAL NOT NULL DEFAULT 0,
  commission_pct REAL NOT NULL DEFAULT 0,
  commission_amount REAL NOT NULL DEFAULT 0,
  restaurant_payout REAL NOT NULL DEFAULT 0,
  settlement_id INTEGER,
  cancel_reason TEXT, cancelled_by TEXT,
  partner_assigned_at TEXT, accepted_at TEXT, ready_at TEXT, picked_at TEXT, delivered_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_rest ON orders(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_menu_rest ON menu_items(restaurant_id);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  item_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  veg INTEGER NOT NULL DEFAULT 1,
  price REAL NOT NULL,
  addons TEXT NOT NULL DEFAULT '[]',   -- JSON [{id,name,price}]
  qty INTEGER NOT NULL,
  unit_price REAL NOT NULL,
  line_total REAL NOT NULL,
  gst_pct REAL NOT NULL DEFAULT 5,
  note TEXT
);

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,
  restaurant_id INTEGER NOT NULL,
  delivery_partner_id INTEGER,
  rating INTEGER NOT NULL,
  delivery_rating INTEGER,
  comment TEXT DEFAULT '',
  reply TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  order_id INTEGER,
  type TEXT NOT NULL DEFAULT 'support',     -- support | complaint
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',      -- open | in_progress | resolved
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ticket_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL,
  sender_id INTEGER NOT NULL,
  sender_role TEXT NOT NULL,               -- customer | admin
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  restaurant_id INTEGER NOT NULL,
  booking_time TEXT NOT NULL,              -- UTC 'YYYY-MM-DD HH:MM:SS'
  guests INTEGER NOT NULL,
  table_no INTEGER,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending',  -- pending | confirmed | rejected | cancelled | completed
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS refunds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  reason TEXT,
  kind TEXT NOT NULL DEFAULT 'cancellation', -- cancellation | request
  status TEXT NOT NULL DEFAULT 'pending',    -- pending | processed | rejected
  method TEXT NOT NULL DEFAULT 'wallet',
  admin_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  processed_at TEXT
);

CREATE TABLE IF NOT EXISTS wallet_tx (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL,                       -- credit | debit
  amount REAL NOT NULL,
  reason TEXT,
  ref TEXT,
  balance_after REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  order_id INTEGER,
  purpose TEXT NOT NULL,                    -- order | wallet_topup | membership
  amount REAL NOT NULL,
  method TEXT,
  status TEXT NOT NULL,                     -- success | failed
  reference TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  data TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS delivery_profiles (
  user_id INTEGER PRIMARY KEY,
  vehicle_type TEXT, vehicle_no TEXT,
  city_id INTEGER,
  kyc_status TEXT NOT NULL DEFAULT 'not_submitted', -- not_submitted | pending | approved | rejected
  kyc_note TEXT,
  aadhaar_last4 TEXT, pan_no TEXT, dl_no TEXT,
  selfie_url TEXT, aadhaar_url TEXT, license_url TEXT,
  is_online INTEGER NOT NULL DEFAULT 0,
  lat REAL, lng REAL, loc_updated_at TEXT,
  rating_avg REAL NOT NULL DEFAULT 0, rating_count INTEGER NOT NULL DEFAULT 0,
  total_deliveries INTEGER NOT NULL DEFAULT 0,
  cash_in_hand REAL NOT NULL DEFAULT 0,
  payout_upi TEXT
);
CREATE TABLE IF NOT EXISTS delivery_rejections (
  order_id INTEGER NOT NULL, partner_id INTEGER NOT NULL,
  PRIMARY KEY (order_id, partner_id)
);
CREATE TABLE IF NOT EXISTS incentives (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, description TEXT DEFAULT '',
  min_deliveries INTEGER NOT NULL, bonus REAL NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS incentive_awards (
  incentive_id INTEGER NOT NULL, partner_id INTEGER NOT NULL, day TEXT NOT NULL,
  PRIMARY KEY (incentive_id, partner_id, day)
);

CREATE TABLE IF NOT EXISTS settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL,
  period_from TEXT, period_to TEXT,
  orders_count INTEGER NOT NULL DEFAULT 0,
  gross REAL NOT NULL DEFAULT 0,       -- food value after restaurant offers + GST
  commission REAL NOT NULL DEFAULT 0,
  net REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | paid
  reference TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT
);

CREATE TABLE IF NOT EXISTS fraud_flags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',  -- low | medium | high
  user_id INTEGER, order_id INTEGER,
  detail TEXT,
  status TEXT NOT NULL DEFAULT 'open',      -- open | dismissed | actioned
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

require('./seed')(db);

module.exports = db;
