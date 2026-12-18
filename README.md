# FoodExpress – Zomato-style Food Delivery Platform

Ek hi project mein **4 apps**: Customer website, Restaurant Partner Dashboard, Delivery Partner App aur Super Admin Dashboard.
Backend: Node.js + Express + SQLite. Frontend: HTML/CSS/vanilla JavaScript (koi build step nahi).

## Run kaise karein
Node.js **v18+** chahiye.

```bash
cd foodexpress
npm install
npm start
```

| App | URL |
|-----|-----|
| Customer website | http://localhost:3000/ |
| Restaurant dashboard | http://localhost:3000/partner |
| Delivery partner app | http://localhost:3000/delivery |
| Super admin | http://localhost:3000/admin |

Pehli baar chalane par database (`foodexpress.db`) khud ban jata hai: 10 restaurants, 70+ dishes, 150 purane orders (analytics ke liye), coupons, ads, membership plans.
Database reset karna ho to server band karke `foodexpress.db*` files delete kar dein.

## Demo logins
| Role | Login | Password |
|------|-------|----------|
| Customer | mobile `9000000001` (ya koi bhi naya number – OTP screen par dikhega) | `demo123` |
| Restaurant (Biryani Blues) | `owner1@foodexpress.com` (owner2 … owner10 = baaki restaurants) | `partner123` |
| Delivery (approved) | `9000000002` | `delivery123` |
| Delivery (KYC pending) | `9000000003` | `delivery123` |
| Super Admin (full access) | `admin@foodexpress.com` | `admin123` |
| Support role (limited) | `support@foodexpress.com` | `support123` |

**Pura flow test karne ka tarika (3 browser tabs):**
1. Customer site → location set karo (GPS / area) → restaurant (Pizza Palace, Madhapur) → item add → order place.
2. `/partner` (owner2) → order Accept → Start preparing.
3. `/delivery` (Ravi) → Online jao (Madhapur area) → request Accept.
4. Partner → "Mark ready" → Delivery app → "Picked up".
5. Customer ke order page par 4-digit **OTP** dikhega → delivery app mein daalo → Delivered. Customer review/invoice kar sakta hai.

## Feature checklist

### 1. Customer app / website
- Mobile OTP login, Google login, email/password · GPS location detection · Hyderabad service-area verification (city + radius check)
- Nearby restaurants (distance se sort) · search (restaurant + dishes, suggestions) · filters: Veg / Non-Veg / **Pure Veg**, rating, offers, free delivery, open now, sort
- Categories: Breakfast / Lunch / Dinner / Snacks + cuisine categories · restaurant menu, food images (upload ya emoji fallback)
- Customisation & add-ons · cart · wishlist · coupon code · automatic restaurant discount · free-delivery offers
- Schedule delivery · takeaway (pickup code) · dine-in · **table booking** · **QR code table ordering**
- Payment: UPI, Card, Net banking, COD, Wallet (demo gateway)
- Live order tracking (map + status + ETA + partner location) · delivery OTP
- Order cancel + auto refund · refund request · PDF invoice download · automatic email invoice
- Order history + reorder · ratings & reviews (restaurant + delivery partner)
- Wallet · loyalty points · Gold membership · offers page · customer support tickets · notifications

### 2. Restaurant partner dashboard
Registration (admin approval) · profile · menu CRUD · food image upload · price change · available/unavailable toggle · accept/reject orders · **KOT** print · prep time · daily/monthly/yearly sales · **GST** report · discount report · commission report · settlement report (sab CSV download) · offers · reviews + reply · table bookings · QR codes · open/close toggle · new-order sound alert

### 3. Delivery partner app
Registration · **KYC** (Aadhaar last-4 only stored, PAN, DL, selfie/doc upload) · online/offline · GPS location sharing · new request alert (sound) · accept/reject · Google Maps navigation link · pickup · **delivery OTP** · daily/weekly/monthly earnings · **incentives** (daily targets) · wallet · withdrawal · payment history · cash-in-hand tracking

### 4. Super admin dashboard
Customers (block, wallet adjust) · restaurants (approve/reject/suspend) · delivery partners + KYC review · live orders (cancel/assign partner) · commission (default + per restaurant) · payment settlement (generate + mark paid, CSV) · refunds (approve/reject) · cities & areas · delivery charges (+ platform rules) · coupons · ads (impressions/clicks) · complaints (ticket chat) · revenue analytics · **fraud detection** (rapid orders, COD abuse, coupon abuse, cancellations, refund abuse, OTP abuse) · **roles & permissions** (har menu/API permission se locked)

## Demo mode vs Real mode (zaroori)
Ye cheezein bina external account ke "real" nahi ho sakti, isliye **demo mode** mein chalti hain. Code structure real integration ke liye ready hai:

| Feature | Demo mein kya hota hai | Real karne ke liye |
|---------|------------------------|--------------------|
| SMS OTP | OTP screen par + server console mein dikhta hai | `lib/otp.js` ke `sendSms()` mein MSG91/Twilio/Fast2SMS call daalo, `SMS_PROVIDER=1` set karo |
| Online payment | Mock gateway (`lib/payments.js`). UPI `success@upi`, card `4111 1111 1111 1111` pass; `fail@upi`, `4000 0000 0000 0002` fail | Razorpay/Cashfree order + webhook verify, phir `confirmOrder()` call |
| Google login | Demo email prompt | `GOOGLE_CLIENT_ID` env set karo (server token verify karta hai) |
| Email invoice | `outbox/` folder mein PDF + mail file save hoti hai | `SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM` set karo |
| Live tracking / notifications | Polling (har 5-8 sec) | WebSocket / FCM push |
| Maps | Leaflet + OpenStreetMap (internet chahiye) | Google Maps API (optional) |
| Refund | Wallet mein instant; "original method" admin manually mark karta hai | Gateway refund API |

Environment variables: `PORT`, `JWT_SECRET` (production mein zaroor badlein), `DB_PATH`, `PUBLIC_URL` (QR links ke liye), `GOOGLE_CLIENT_ID`, `SMS_PROVIDER`, `SMTP_*`.

## Business rules (viva mein bata sakte hain)
- **Price server pe calculate hota hai** (`lib/pricing.js`) – cart/quote aur order dono wahi function use karte hain, client price fake nahi kar sakta.
- Bill = items − restaurant offer → GST → delivery fee (distance based, Gold/free-offer pe waive) → platform fee → coupon → loyalty points → wallet.
- Commission = taxable value × restaurant commission %; restaurant payout = taxable + GST − commission; settlement mein group hota hai.
- Delivery partner earning = base pay + per-km pay. Daily incentives automatic.
- Delivery partner order "claim" atomic hai (do partners ek order nahi le sakte).
- Order 15 min tak unpaid ho to auto-cancel; restaurant 30 min tak accept na kare to auto-reject + refund.
- Admin ke har route par permission check (`perm('...')`) – Support role commission/roles nahi dekh sakta.

## Folder structure
```
foodexpress/
├── server.js            # Express app, QR endpoint, static apps
├── db.js                # SQLite schema (24 tables)
├── seed.js              # demo data
├── lib/                 # pricing, orders (lifecycle), otp, payments, fraud, invoice (PDF), mailer, auth, geo, upload ...
├── routes/              # auth, public, customer, restaurant, delivery, admin
└── public/
    ├── shared/          # common.css + common.js (mini framework)
    ├── index.html + customer/   # customer website
    ├── partner/         # restaurant dashboard
    ├── delivery/        # delivery partner app
    └── admin/           # super admin
```

## Testing
Is project ka backend ek end-to-end script se aur 4 apps browser automation (Playwright) se test kiye gaye: OTP login, GPS, order, payment, restaurant accept, delivery OTP, refund, reports, admin permissions.

## Honest limitations
- Yeh college/demo project hai: real payment, SMS, push notifications, real KYC verification (DigiLocker) integrated nahi hain.
- SQLite ek server ke liye theek hai; badi scale ke liye PostgreSQL/MySQL + Redis use karein.
- Ye AI (Claude) ki help se bana hai. Submit karne se pehle code padh ke samajh lein – viva mein poochha ja sakta hai.
