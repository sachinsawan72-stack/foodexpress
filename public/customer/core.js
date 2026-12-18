// customer/core.js - state (location, cart), navbar, login, location picker
FE.init('fe_cust');
const C = (window.C = {});

// ---------- location ----------
C.loc = FE.store.get('loc', null); // { lat, lng, label, serviceable }
C.setLoc = (loc) => {
  C.loc = loc; FE.store.set('loc', loc);
  FE.$('#loctext').textContent = loc ? loc.label : 'Set location';
  if (FE.user && loc) FE.api('/auth/location', { method: 'POST', body: { lat: loc.lat, lng: loc.lng, address: loc.label } }).catch(() => { });
};
C.locQuery = () => (C.loc ? `lat=${C.loc.lat}&lng=${C.loc.lng}` : '');

C.detectLocation = async () => {
  const p = await FE.getLocation();
  const chk = await FE.api(`/location/check?lat=${p.lat}&lng=${p.lng}`);
  C.setLoc({ lat: p.lat, lng: p.lng, label: chk.area ? chk.area + ', ' + (chk.city ? chk.city.name : 'Hyderabad') : (chk.city ? chk.city.name : 'Outside service area'), serviceable: chk.serviceable });
  if (!chk.serviceable) FE.toast(chk.message, 'err'); else FE.toast('📍 ' + chk.message, 'ok');
  return chk;
};

C.pickLocation = async () => {
  const areas = await FE.api('/areas');
  const m = FE.modal(`<h3>Choose delivery location</h3>
    <button class="btn block mt" id="gps">📍 Detect my location (GPS)</button>
    <div class="err hidden" id="le"></div>
    <div class="muted small center mt-s mt">or pick your area in Hyderabad</div>
    <div class="chips mt">${areas.map((a, i) => `<button class="chip" data-i="${i}">${FE.esc(a.name)}</button>`).join('')}</div>
    <details class="mt"><summary class="small muted" style="cursor:pointer">Enter coordinates manually</summary>
      <div class="grid2 mt-s"><input class="f" id="mlat" placeholder="Latitude (17.44)"><input class="f" id="mlng" placeholder="Longitude (78.39)"></div>
      <button class="btn sm mt-s" id="mgo">Use these</button></details>`);
  const show = (t) => { const e = m.$('#le'); e.textContent = t; e.classList.toggle('hidden', !t); };
  m.$('#gps').onclick = async (ev) => {
    ev.target.textContent = 'Detecting…'; ev.target.disabled = true; show('');
    try { const chk = await C.detectLocation(); if (chk.serviceable) { m.close(); C.afterLocation(); } else show(chk.message); }
    catch (e) { show(e.message); }
    ev.target.textContent = '📍 Detect my location (GPS)'; ev.target.disabled = false;
  };
  m.$$('[data-i]').forEach((b) => (b.onclick = async () => {
    const a = areas[b.dataset.i];
    C.setLoc({ lat: a.lat, lng: a.lng, label: a.name + ', Hyderabad', serviceable: true }); m.close(); C.afterLocation();
  }));
  m.$('#mgo').onclick = async () => {
    const lat = parseFloat(m.$('#mlat').value), lng = parseFloat(m.$('#mlng').value);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return show('Enter valid coordinates');
    try {
      const chk = await FE.api(`/location/check?lat=${lat}&lng=${lng}`);
      if (!chk.serviceable) return show(chk.message);
      C.setLoc({ lat, lng, label: (chk.area || 'Selected location') + ', ' + chk.city.name, serviceable: true }); m.close(); C.afterLocation();
    } catch (e) { show(e.message); }
  };
};
C.afterLocation = () => { if (location.hash === '' || location.hash === '#/' || location.hash.startsWith('#/?')) C.route(); else if (location.hash.startsWith('#/cart')) C.route(); };

// ---------- cart (stored in browser; prices re-checked by server at quote/order time) ----------
C.cart = FE.store.get('cart', { rid: null, rname: '', order_type: 'delivery', table_no: null, items: [] });
C.saveCart = () => { FE.store.set('cart', C.cart); C.renderNav(); };
C.cartCount = () => C.cart.items.reduce((s, i) => s + i.qty, 0);
C.cartTotal = () => C.cart.items.reduce((s, i) => s + i.qty * (i.price + i.addons.reduce((a, x) => a + x.price, 0)), 0);
C.lineKey = (id, addons) => id + ':' + addons.map((a) => a.id).sort().join(',');
C.addToCart = async (rest, item, addons = [], note = '') => {
  if (C.cart.rid && C.cart.rid !== rest.id && C.cart.items.length) {
    if (!(await FE.confirm(`Your cart has items from ${C.cart.rname}. Clear it and add items from ${rest.name}?`, 'Clear & add', 'Keep'))) return false;
    C.cart.items = [];
  }
  if (C.cart.rid !== rest.id) { C.cart.rid = rest.id; C.cart.rname = rest.name; C.cart.table_no = null; }
  const key = C.lineKey(item.id, addons);
  const ex = C.cart.items.find((i) => i.key === key);
  if (ex) { if (ex.qty >= 20) { FE.toast('Maximum 20 per item'); return true; } ex.qty++; }
  else C.cart.items.push({ key, id: item.id, name: item.name, price: item.price, veg: item.veg, qty: 1, addons, note });
  C.saveCart();
  return true;
};
C.changeQty = (key, d) => {
  const i = C.cart.items.find((x) => x.key === key);
  if (!i) return;
  i.qty = Math.min(20, i.qty + d);
  if (i.qty <= 0) C.cart.items = C.cart.items.filter((x) => x.key !== key);
  if (!C.cart.items.length) C.cart.rid = null;
  C.saveCart();
};
C.clearCart = () => { C.cart = { rid: null, rname: '', order_type: 'delivery', table_no: null, items: [] }; C.saveCart(); };

// ---------- wishlist ----------
C.wish = new Set();
C.loadWish = async () => { if (!FE.user) { C.wish = new Set(); return; } try { C.wish = new Set(await FE.api('/wishlist/ids')); } catch { /* ignore */ } };

// ---------- navbar ----------
C.renderNav = () => {
  const n = C.cartCount(), u = FE.user, h = location.hash || '#/';
  const on = (p) => (h.startsWith('#' + p) ? 'on' : '');
  const links = [
    `<a href="#/" class="${h === '#/' || h === '' ? 'on' : ''}">Home</a>`,
    `<a href="#/offers" class="${on('/offers')}">Offers</a>`,
    `<a href="#/membership" class="${on('/membership')}">👑 Gold</a>`,
  ];
  if (u) links.push(`<a href="#/orders" class="${on('/orders')}">Orders</a>`, `<a href="#/wishlist" class="${on('/wishlist')}">♥ Saved</a>`, `<a href="#/account" class="${on('/account') || on('/wallet') || on('/support') || on('/bookings')}">👤 ${FE.esc(u.name.split(' ')[0])}</a>`);
  links.push(`<a href="#/cart" class="${on('/cart')}">🛒 Cart${n ? `<span class="dot">${n}</span>` : ''}</a>`);
  if (!u) links.push('<a href="#/login">Login</a>');
  const box = FE.$('#navlinks');
  const bell = box.querySelector('[data-bell]');
  box.innerHTML = links.join('');
  if (bell) box.prepend(bell);
};
C.mountBell = () => {
  const box = FE.$('#navlinks');
  if (C.bell) { C.bell.stop(); C.bell = null; }
  if (!FE.user) return;
  const holder = document.createElement('span'); holder.dataset.bell = '1'; box.prepend(holder);
  C.bell = FE.notifications(holder);
};

// ---------- login ----------
FE.onUnauthorized = () => { FE.toast('Session expired. Please login again.', 'err'); C.mountBell(); C.renderNav(); location.hash = '#/login'; };
C.requireLogin = () => {
  if (FE.user) return true;
  FE.store.set('after_login', location.hash || '#/');
  location.hash = '#/login';
  return false;
};
C.afterLogin = async (data) => {
  FE.setSession(data.token, data.user);
  await C.loadWish(); C.mountBell(); C.renderNav();
  FE.toast(`Welcome, ${data.user.name}! 🎉`, 'ok');
  const back = FE.store.get('after_login', '#/');
  FE.store.set('after_login', null);
  location.hash = back && back !== '#/login' ? back : '#/';
  if (location.hash === back) C.route();
};
