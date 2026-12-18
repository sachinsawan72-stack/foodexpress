// server.js - FoodExpress platform: one Express server for the API and all four web apps.
//   /            Customer website          /partner    Restaurant dashboard
//   /delivery    Delivery partner app      /admin      Super admin dashboard
const express = require('express');
const path = require('path');
const QRCode = require('qrcode');
const db = require('./db');
const { HttpError, wrap, bad } = require('./lib/util');
const O = require('./lib/orders');

const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');
app.use(express.json({ limit: '200kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// ---------- API ----------
app.use('/api/auth', require('./routes/auth'));
app.use('/api/partner', require('./routes/restaurant'));
app.use('/api/delivery', require('./routes/delivery'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/public'));
app.use('/api', require('./routes/customer'));

// QR code for a restaurant table. Customers scan it and land on the menu in dine-in mode:  /?r=<id>&table=<no>
app.get('/api/qr/:restaurantId/:table.png', wrap(async (req, res) => {
  const r = db.prepare("SELECT id,tables_count FROM restaurants WHERE id=? AND status='approved'").get(req.params.restaurantId);
  const t = parseInt(req.params.table, 10);
  if (!r || !(t >= 1 && t <= r.tables_count)) bad('Invalid table', 404);
  const base = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  const png = await QRCode.toBuffer(`${base}/#/restaurant/${r.id}?table=${t}`, { width: 360, margin: 2 });
  res.type('png').send(png);
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found' }));

// ---------- Static front-ends ----------
const pub = path.join(__dirname, 'public');
app.use(express.static(pub, { extensions: ['html'] }));
for (const dir of ['partner', 'delivery', 'admin']) app.get(`/${dir}`, (req, res) => res.sendFile(path.join(pub, dir, 'index.html')));

// ---------- Errors ----------
app.use((err, req, res, next) => {
  if (err instanceof HttpError || err.status) return res.status(err.status || 400).json({ error: err.message });
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'Image must be smaller than 3 MB' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

setInterval(() => { try { O.housekeeping(); } catch (e) { console.error('housekeeping:', e.message); } }, 60000);

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`\nFoodExpress running on http://localhost:${PORT}`);
    console.log(`  Customer  : http://localhost:${PORT}/`);
    console.log(`  Restaurant: http://localhost:${PORT}/partner`);
    console.log(`  Delivery  : http://localhost:${PORT}/delivery`);
    console.log(`  Admin     : http://localhost:${PORT}/admin\n`);
  });
}
module.exports = app;
