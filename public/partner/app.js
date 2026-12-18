// partner/app.js - Restaurant Partner Dashboard
FE.init('fe_partner');
const P = { rest: null, bell: null };
const root = FE.$('#root');
const NAV = [['/', '📊', 'Dashboard'], ['/orders', '🍳', 'Orders & KOT'], ['/menu', '📋', 'Menu'], ['/offers', '🏷', 'Offers'], ['/bookings', '🪑', 'Table bookings'], ['/reviews', '⭐', 'Reviews'],
  ['sep', 'Reports'], ['/reports/sales', '📈', 'Sales'], ['/reports/gst', '🧾', 'GST'], ['/reports/discounts', '🎟', 'Discounts'], ['/reports/commission', '💼', 'Commission'], ['/reports/settlements', '🏦', 'Settlements'],
  ['sep', 'Restaurant'], ['/profile', '🏪', 'Profile & QR']];

// ---------- auth screens ----------
function authScreen(mode = 'login') {
  root.innerHTML = `<div style="max-width:${mode === 'login' ? 400 : 620}px;margin:30px auto;padding:0 16px"><div class="logo center" style="font-size:1.8rem">Food<span>Express</span><small>PARTNER</small></div>
    <div class="panel mt"><h2 style="margin-top:0">${mode === 'login' ? 'Restaurant login' : 'Register your restaurant'}</h2><div class="err hidden" id="ae"></div><div id="ab"></div></div></div>`;
  const err = (t) => { const e = FE.$('#ae'); e.textContent = t || ''; e.classList.toggle('hidden', !t); };
  const ab = FE.$('#ab');
  if (mode === 'login') {
    ab.innerHTML = `<label class="l">Email or mobile</label><input class="f" id="id"><label class="l">Password</label><input class="f" id="pw" type="password"><button class="btn block mt" id="go">Login</button>
      <p class="center mt small">New restaurant? <button class="link" id="reg">Register here</button></p><div class="note">Demo: owner1@foodexpress.com / partner123 (Biryani Blues)</div>`;
    FE.$('#reg').onclick = () => authScreen('register');
    const go = (e) => FE.busy(e.target, async () => {
      try { const d = await FE.api('/auth/login', { method: 'POST', body: { identifier: FE.$('#id').value, password: FE.$('#pw').value } }); if (d.user.role !== 'restaurant') return err('This login is only for restaurant partners'); FE.setSession(d.token, d.user); boot(); } catch (x) { err(x.message); }
    });
    FE.$('#go').onclick = go; FE.$('#pw').onkeydown = (e) => { if (e.key === 'Enter') FE.$('#go').click(); };
  } else {
    ab.innerHTML = `<div class="grid2"><div><label class="l">Owner name</label><input class="f" id="on"></div><div><label class="l">Mobile</label><input class="f" id="ph" maxlength="10" inputmode="numeric"></div>
      <div><label class="l">Email</label><input class="f" id="em" type="email"></div><div><label class="l">Password (min 6)</label><input class="f" id="pw" type="password"></div>
      <div><label class="l">Restaurant name</label><input class="f" id="rn"></div><div><label class="l">Cuisines</label><input class="f" id="cu" placeholder="Biryani, Chinese"></div>
      <div><label class="l">GSTIN (optional)</label><input class="f" id="gs" maxlength="15"></div><div><label class="l">FSSAI number (14 digits)</label><input class="f" id="fs" maxlength="14"></div></div>
      <label class="l">Restaurant address</label><textarea class="f" id="ad" rows="2"></textarea>
      <div class="row mt-s"><input class="f" id="la" placeholder="Latitude"><input class="f" id="lo" placeholder="Longitude"><button class="btn ghost" id="gps" style="white-space:nowrap">📍 Detect</button></div>
      <label class="row mt-s"><input type="checkbox" id="pv"> Pure vegetarian restaurant</label>
      <button class="btn block mt" id="go">Submit for approval</button><p class="center mt small"><button class="link" id="back">← Back to login</button></p>`;
    FE.$('#back').onclick = () => authScreen('login');
    FE.$('#gps').onclick = async () => { try { const p = await FE.getLocation(); FE.$('#la').value = p.lat.toFixed(6); FE.$('#lo').value = p.lng.toFixed(6); } catch (x) { err(x.message); } };
    FE.$('#go').onclick = (e) => FE.busy(e.target, async () => {
      try {
        const d = await FE.api('/partner/register', { method: 'POST', body: { owner_name: FE.$('#on').value, phone: FE.$('#ph').value, email: FE.$('#em').value, password: FE.$('#pw').value, restaurant_name: FE.$('#rn').value, cuisine: FE.$('#cu').value, gst_no: FE.$('#gs').value, fssai_no: FE.$('#fs').value, address: FE.$('#ad').value, lat: FE.$('#la').value, lng: FE.$('#lo').value, pure_veg: FE.$('#pv').checked } });
        FE.setSession(d.token, d.user); FE.toast('Registered! Our team will verify and approve your restaurant.', 'ok'); boot();
      } catch (x) { err(x.message); }
    });
  }
}
FE.onUnauthorized = () => authScreen('login');

// ---------- shell ----------
function shell() {
  root.innerHTML = `<div class="shell"><aside class="side" id="side"><a class="logo" href="#/">Food<span>Express</span><small>PARTNER</small></a>
    ${NAV.map((n) => n[0] === 'sep' ? `<div class="sep">${n[1]}</div>` : `<a href="#${n[0]}" data-p="${n[0]}">${n[1]} ${n[2]}</a>`).join('')}</aside>
    <div class="main"><div class="topbar"><button class="menubtn" id="mb">☰</button><b id="rname" class="grow"></b><span id="bellbox"></span><span id="openbox"></span><button class="btn ghost sm" id="lo">Logout</button></div>
    <div class="content" id="view"></div></div></div>`;
  FE.$('#mb').onclick = () => FE.$('#side').classList.toggle('open');
  FE.$('#side').onclick = () => FE.$('#side').classList.remove('open');
  FE.$('#lo').onclick = () => { FE.clearSession(); if (P.bell) P.bell.stop(); P.bell = null; authScreen('login'); };
  drawTop();
  if (P.bell) P.bell.stop();
  P.bell = FE.notifications(FE.$('#bellbox'), { onOpen: (n) => { if (/new order/i.test(n.title)) { beep(); if (location.hash.startsWith('#/orders')) P.route(); } } });
}
function drawTop() {
  const r = P.rest; if (!r) return;
  FE.$('#rname').textContent = `${r.emoji || '🍽'} ${r.name}`;
  FE.$('#openbox').innerHTML = r.status === 'approved' ? `<label class="row" style="cursor:pointer"><span class="small bold ${r.is_open ? 'green' : 'red'}">${r.is_open ? 'Accepting orders' : 'Closed'}</span><input type="checkbox" id="tg" ${r.is_open ? 'checked' : ''}></label>` : FE.pill(r.status);
  const t = FE.$('#tg'); if (t) t.onchange = async () => { try { const d = await FE.api('/partner/toggle-open', { method: 'POST' }); P.rest.is_open = d.is_open; drawTop(); } catch (e) { FE.fail(e); t.checked = !t.checked; } };
}
function beep() { try { const a = new (window.AudioContext || window.webkitAudioContext)(); const o = a.createOscillator(), g = a.createGain(); o.connect(g); g.connect(a.destination); o.frequency.value = 880; g.gain.value = .15; o.start(); setTimeout(() => { o.stop(); a.close(); }, 350); } catch { /* ignore */ } }
const view = () => FE.$('#view');
const banner = () => P.rest && P.rest.status !== 'approved' ? `<div class="note"><b>Your restaurant is ${P.rest.status}.</b> ${P.rest.status === 'pending' ? 'You can set up your menu now. Orders start once the FoodExpress team approves your restaurant.' : 'Contact support.'}</div>` : '';

// ---------- dashboard ----------
async function dashboard() {
  const s = await FE.api('/partner/reports/summary');
  const c = (t, d) => `<div class="stat"><span>${t}</span><b>${d}</b></div>`;
  return `${banner()}<h1>Dashboard</h1><div class="stats">${c('Today sales', FE.rupee(s.today.sales) + ` <small class="muted">(${s.today.orders} orders)</small>`)}${c('This month', FE.rupee(s.month.sales) + ` <small class="muted">(${s.month.orders})</small>`)}${c('This year', FE.rupee(s.year.sales))}
    ${c('New orders', `<a class="${s.pending_orders ? 'red' : ''}" href="#/orders">${s.pending_orders}</a>`)}${c('In kitchen', s.active_orders)}${c('Rating', `${s.rating || '-'} ★ <small class="muted">(${s.reviews})</small>`)}${c('Pending payout', FE.rupee(s.pending_settlement))}</div>
    <div class="grid2"><div class="panel"><h3 class="mb">Top selling items</h3>${s.top_items.length ? s.top_items.map((i) => `<div class="line"><span>${FE.esc(i.name)}</span><b>${i.qty} sold</b></div>`).join('') : '<div class="muted">No sales yet</div>'}</div>
    <div class="panel"><h3 class="mb">Quick actions</h3><div class="col"><a class="btn" href="#/orders">Open kitchen board</a><a class="btn outline" href="#/menu">Manage menu</a><a class="btn outline" href="#/reports/sales">View sales report</a></div></div></div>`;
}

// ---------- orders / KOT ----------
async function orders(p, q) {
  const tab = q.tab || 'active';
  const rows = await FE.api('/partner/orders?scope=' + (tab === 'history' ? 'history' : 'active'));
  const typ = { delivery: '🛵 Delivery', takeaway: '🛍 Takeaway', dine_in: '🍽 Dine-in' };
  const card = (o) => {
    const late = o.status === 'placed' ? Math.max(0, Math.round((Date.now() - new Date(o.created_at.replace(' ', 'T') + 'Z')) / 60000)) : 0;
    const btn = (a, t, cls = '') => `<button class="btn sm ${cls}" data-a="${a}" data-id="${o.id}">${t}</button>`;
    return `<div class="panel" style="margin-bottom:12px;${o.status === 'placed' ? 'border-left:5px solid var(--red)' : ''}"><div class="row between wrap"><div><b>#${o.id}</b> ${FE.pill(o.status)} <span class="pill">${typ[o.order_type]}${o.table_no ? ' · Table ' + o.table_no : ''}</span>
      ${o.scheduled_for ? `<span class="pill purple">Scheduled ${FE.date(o.scheduled_for)}</span>` : ''}</div><span class="small muted">${FE.date(o.created_at)}${late ? ` · waiting ${late} min` : ''}</span></div>
      <div class="mt-s">${o.items.map((i) => `<div class="row gap-s">${FE.veg(i.veg)}<b>${i.qty} ×</b> ${FE.esc(i.name)}${i.addons.length ? `<span class="muted small">(+ ${i.addons.map((a) => FE.esc(a.name)).join(', ')})</span>` : ''}${i.note ? `<span class="small red">📝 ${FE.esc(i.note)}</span>` : ''}</div>`).join('')}</div>
      ${o.special_instructions ? `<div class="note">📝 ${FE.esc(o.special_instructions)}</div>` : ''}
      <div class="row between wrap mt-s small muted"><span>${FE.esc(o.customer_name)} · ${o.payment_method.toUpperCase()} · ${FE.rupee(o.taxable + o.gst)}${o.prep_time ? ` · prep ${o.prep_time} min` : ''}</span>${o.partner ? `<span>🛵 ${FE.esc(o.partner.name)}</span>` : (o.order_type === 'delivery' && ['accepted', 'preparing', 'ready'].includes(o.status) ? '<span>Finding partner…</span>' : '')}</div>
      ${tab === 'history' ? (o.restaurant_payout ? `<div class="small mt-s">Payout ${FE.rupee(o.restaurant_payout)} (commission ${FE.rupee(o.commission_amount)})</div>` : '') : `<div class="row wrap mt">
        ${o.status === 'placed' ? btn('accept', '✅ Accept', 'green') + btn('reject', 'Reject', 'outline') : ''}
        ${o.status === 'accepted' ? btn('preparing', '🔥 Start preparing') : ''}${['accepted', 'preparing'].includes(o.status) ? btn('ready', '📦 Mark ready', 'green') : ''}
        ${['accepted', 'preparing', 'ready'].includes(o.status) ? btn('preptime', '⏱ Prep time', 'ghost') : ''}
        ${o.status === 'ready' && o.order_type === 'dine_in' ? btn('complete', '🍽 Served', 'green') : ''}${o.status === 'ready' && o.order_type === 'takeaway' ? btn('pickup', '🔑 Verify pickup code', 'green') : ''}
        ${btn('kot', '🖨 KOT', 'ghost')}</div>`}</div>`;
  };
  setTimeout(() => {
    view().onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const id = b.dataset.id, a = b.dataset.a, o = rows.find((x) => x.id === Number(id));
      const done = () => P.route();
      try {
        if (a === 'accept') { const v = await FE.prompt(`Accept order #${id}`, [{ name: 'prep_time', label: 'Preparation time (minutes)', type: 'number', value: P.rest.prep_time, min: 5 }], 'Accept'); if (!v) return; await FE.api(`/partner/orders/${id}/accept`, { method: 'POST', body: v }); done(); }
        else if (a === 'reject') { const v = await FE.prompt(`Reject order #${id}`, [{ name: 'reason', label: 'Reason (shown to customer)', type: 'select', value: 'Items not available', options: ['Items not available', 'Kitchen is too busy', 'Restaurant is closing', 'Other'] }], 'Reject order'); if (!v) return; await FE.api(`/partner/orders/${id}/reject`, { method: 'POST', body: v }); FE.toast('Order rejected. Customer is refunded.'); done(); }
        else if (a === 'preparing' || a === 'ready' || a === 'complete') { await FE.api(`/partner/orders/${id}/${a}`, { method: 'POST' }); done(); }
        else if (a === 'preptime') { const v = await FE.prompt('Update preparation time', [{ name: 'minutes', label: 'Minutes from now', type: 'number', value: o.prep_time || 20, min: 5 }], 'Update'); if (!v) return; await FE.api(`/partner/orders/${id}/prep-time`, { method: 'POST', body: v }); FE.toast('Customer notified', 'ok'); done(); }
        else if (a === 'pickup') { const v = await FE.prompt('Takeaway pickup', [{ name: 'otp', label: 'Enter the 4-digit code shown by the customer', required: true }], 'Verify & hand over'); if (!v) return; await FE.api(`/partner/orders/${id}/verify-pickup`, { method: 'POST', body: v }); done(); }
        else if (a === 'kot') { const k = await FE.api(`/partner/orders/${id}/kot`); FE.printHtml(`<h2>${FE.esc(k.restaurant)}</h2><b>${k.kot_no}</b><br>Order #${k.id} · ${typ[k.order_type]}${k.table_no ? ' · TABLE ' + k.table_no : ''}<br>${FE.date(k.created_at)}<hr><ul style="list-style:none;padding:0">${k.items.map((i) => `<li><b>${i.qty} x ${FE.esc(i.name)}</b>${i.addons.length ? '<br>&nbsp;&nbsp;+ ' + i.addons.map((x) => FE.esc(x.name)).join(', ') : ''}${i.note ? '<br>&nbsp;&nbsp;NOTE: ' + FE.esc(i.note) : ''}</li>`).join('')}</ul><hr>${k.special_instructions ? 'NOTE: ' + FE.esc(k.special_instructions) + '<hr>' : ''}Prep time: ${k.prep_time || '-'} min`, k.kot_no); }
      } catch (er) { FE.fail(er); }
    };
  });
  FE.poll(async () => { const r = await FE.api('/partner/orders?scope=' + (tab === 'history' ? 'history' : 'active')); if (JSON.stringify(r.map((x) => x.id + x.status)) !== JSON.stringify(rows.map((x) => x.id + x.status))) P.route(); }, 6000);
  return `${banner()}<div class="row between wrap"><h1>Orders & KOT</h1><span class="muted small">Auto-refreshes every few seconds</span></div>
    <div class="tabs"><a class="tab ${tab === 'active' ? 'on' : ''}" href="#/orders?tab=active">Live orders</a><a class="tab ${tab === 'history' ? 'on' : ''}" href="#/orders?tab=history">History</a></div>
    ${rows.length ? rows.map(card).join('') : `<div class="empty"><div class="emo">🍳</div>${tab === 'history' ? 'No past orders' : 'No live orders right now. Make sure you are accepting orders.'}</div>`}`;
}

// ---------- menu management ----------
async function menu() {
  const items = await FE.api('/partner/menu');
  const cats = [...new Set(items.map((i) => i.category))];
  const edit = async (it) => {
    const v = await FE.prompt(it ? 'Edit item' : 'Add menu item', [
      { name: 'name', label: 'Item name', value: it && it.name, required: true }, { name: 'description', label: 'Description', value: it && it.description },
      { name: 'price', label: 'Price (₹)', type: 'number', value: it && it.price, step: '1', min: 1, required: true },
      { name: 'category', label: 'Category', value: (it && it.category) || 'Main Course', required: true },
      { name: 'veg', label: 'Vegetarian', type: 'checkbox', value: it ? it.veg : 1 }, { name: 'bestseller', label: 'Mark as bestseller', type: 'checkbox', value: it && it.bestseller },
      { name: 'gst_pct', label: 'GST %', type: 'select', value: (it && it.gst_pct) || 5, options: [0, 5, 12, 18] },
      { name: 'meal_types', label: 'Meal times (comma separated: breakfast,lunch,dinner,snacks)', value: (it && it.meal_types) || 'lunch,dinner' }], 'Save');
    if (!v) return;
    try { if (it) await FE.api('/partner/menu/' + it.id, { method: 'PUT', body: v }); else await FE.api('/partner/menu', { method: 'POST', body: v }); FE.toast('Saved', 'ok'); P.route(); } catch (e) { FE.fail(e); }
  };
  setTimeout(() => {
    FE.$('#add').onclick = () => edit(null);
    view().onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const it = items.find((x) => x.id === Number(b.dataset.id)); const a = b.dataset.a;
      try {
        if (a === 'edit') edit(it);
        else if (a === 'avail') { await FE.api(`/partner/menu/${it.id}/availability`, { method: 'PATCH', body: { available: !it.available } }); P.route(); }
        else if (a === 'price') { const v = await FE.prompt('Update price – ' + it.name, [{ name: 'price', label: 'New price (₹)', type: 'number', value: it.price, step: '1', min: 1 }], 'Update'); if (!v) return; await FE.api(`/partner/menu/${it.id}/price`, { method: 'PATCH', body: v }); P.route(); }
        else if (a === 'del') { if (!(await FE.confirm(`Delete "${it.name}"?`, 'Delete'))) return; await FE.api('/partner/menu/' + it.id, { method: 'DELETE' }); P.route(); }
        else if (a === 'img') { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/jpeg,image/png,image/webp'; inp.onchange = async () => { try { await FE.api(`/partner/menu/${it.id}/image`, { form: FE.fileForm({ image: inp }) }); FE.toast('Photo uploaded', 'ok'); P.route(); } catch (x) { FE.fail(x); } }; inp.click(); }
        else if (a === 'addon') { const v = await FE.prompt('Add-on for ' + it.name, [{ name: 'name', label: 'Add-on name', required: true, placeholder: 'Extra cheese' }, { name: 'price', label: 'Price (₹)', type: 'number', value: 20, min: 0, step: '1' }], 'Add'); if (!v) return; await FE.api(`/partner/menu/${it.id}/addons`, { method: 'POST', body: v }); P.route(); }
        else if (a === 'deladdon') { await FE.api('/partner/addons/' + b.dataset.aid, { method: 'DELETE' }); P.route(); }
      } catch (er) { FE.fail(er); }
    };
  });
  return `${banner()}<div class="row between wrap"><h1>Menu management</h1><button class="btn" id="add">+ Add item</button></div>
    ${cats.length ? cats.map((c) => `<h2>${FE.esc(c)}</h2>` + items.filter((i) => i.category === c).map((i) => `<div class="item ${i.available ? '' : 'off'}" style="${i.available ? '' : 'opacity:1;background:#fafafa'}">
      <div class="thumb" style="width:80px;height:80px">${i.image ? `<img src="${FE.esc(i.image)}" alt="">` : '🍽'}</div>
      <div class="grow"><div class="row gap-s">${FE.veg(i.veg)}<b>${FE.esc(i.name)}</b>${i.bestseller ? '<span class="pill amber">★</span>' : ''}${i.available ? '' : '<span class="pill red">Unavailable</span>'}</div>
        <div class="muted small">${FE.esc(i.description || '')}</div><div class="bold">${FE.rupee(i.price)} <span class="muted small">GST ${i.gst_pct}%</span></div>
        <div class="row gap-s wrap mt-s">${i.addons.map((a) => `<span class="pill">${FE.esc(a.name)} +${a.price} <button class="link" data-a="deladdon" data-id="${i.id}" data-aid="${a.id}">✕</button></span>`).join('')}<button class="link small" data-a="addon" data-id="${i.id}">+ add-on</button></div></div>
      <div class="col" style="min-width:120px"><label class="row small"><input type="checkbox" ${i.available ? 'checked' : ''} data-a="avail" data-id="${i.id}"> In stock</label>
        <button class="btn ghost sm" data-a="price" data-id="${i.id}">₹ Price</button><button class="btn ghost sm" data-a="edit" data-id="${i.id}">Edit</button><button class="btn ghost sm" data-a="img" data-id="${i.id}">📷 Photo</button><button class="btn ghost sm" data-a="del" data-id="${i.id}">Delete</button></div></div>`).join('')).join('')
      : '<div class="empty"><div class="emo">📋</div>No items yet. Add your first dish!</div>'}`;
}

// ---------- offers ----------
async function offers() {
  const rows = await FE.api('/partner/offers');
  setTimeout(() => {
    FE.$('#add').onclick = async () => {
      const v = await FE.prompt('Create offer (automatic discount)', [{ name: 'title', label: 'Offer title', required: true, placeholder: '20% OFF up to ₹100' }, { name: 'discount_pct', label: 'Discount %', type: 'number', value: 10, min: 1 }, { name: 'max_discount', label: 'Max discount ₹ (0 = no cap)', type: 'number', value: 100, min: 0 }, { name: 'min_order', label: 'Minimum order ₹', type: 'number', value: 199, min: 0 }], 'Create');
      if (!v) return; try { await FE.api('/partner/offers', { method: 'POST', body: v }); P.route(); } catch (e) { FE.fail(e); }
    };
    view().onclick = async (e) => { const b = e.target.closest('[data-a]'); if (!b) return; try { if (b.dataset.a === 'tg') await FE.api('/partner/offers/' + b.dataset.id, { method: 'PATCH' }); else await FE.api('/partner/offers/' + b.dataset.id, { method: 'DELETE' }); P.route(); } catch (x) { FE.fail(x); } };
  });
  return `${banner()}<div class="row between wrap"><h1>Offers</h1><button class="btn" id="add">+ New offer</button></div><p class="muted mb">Offers are applied automatically at checkout and funded by your restaurant.</p>
    ${FE.table([{ h: 'Offer', k: 'title' }, { h: 'Discount', f: (o) => o.discount_pct + '%' }, { h: 'Max', f: (o) => (o.max_discount ? FE.rupee(o.max_discount) : '-') }, { h: 'Min order', f: (o) => FE.rupee(o.min_order) }, { h: 'Status', f: (o) => (o.active ? '<span class="pill green">Active</span>' : '<span class="pill">Paused</span>') },
      { h: '', f: (o) => `<button class="btn ghost sm" data-a="tg" data-id="${o.id}">${o.active ? 'Pause' : 'Activate'}</button> <button class="btn ghost sm" data-a="del" data-id="${o.id}">Delete</button>` }], rows, { empty: 'No offers yet' })}`;
}

// ---------- bookings ----------
async function bookings() {
  const rows = await FE.api('/partner/bookings');
  setTimeout(() => { view().onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return; const id = b.dataset.id;
    try {
      if (b.dataset.a === 'confirmed') { const v = await FE.prompt('Confirm booking', [{ name: 'table_no', label: `Assign table (1-${P.rest.tables_count})`, type: 'number', value: 1, min: 1 }], 'Confirm'); if (!v) return; await FE.api(`/partner/bookings/${id}/status`, { method: 'POST', body: { status: 'confirmed', ...v } }); }
      else await FE.api(`/partner/bookings/${id}/status`, { method: 'POST', body: { status: b.dataset.a } });
      P.route();
    } catch (x) { FE.fail(x); } }; });
  return `${banner()}<h1>Table bookings</h1><div class="mt">${FE.table([{ h: 'When', f: (b) => FE.date(b.booking_time, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) }, { h: 'Guest', f: (b) => `${FE.esc(b.customer_name)}<div class="tiny muted">${FE.esc(b.customer_phone || '')}</div>` }, { h: 'Guests', k: 'guests' }, { h: 'Table', f: (b) => b.table_no || '-' }, { h: 'Note', k: 'note' }, { h: 'Status', f: (b) => FE.pill(b.status) },
    { h: '', f: (b) => (b.status === 'pending' ? `<button class="btn green sm" data-a="confirmed" data-id="${b.id}">Confirm</button> <button class="btn ghost sm" data-a="rejected" data-id="${b.id}">Reject</button>` : b.status === 'confirmed' ? `<button class="btn ghost sm" data-a="completed" data-id="${b.id}">Seated</button>` : '') }], rows, { empty: 'No bookings yet' })}</div>`;
}

// ---------- reviews ----------
async function reviews() {
  const d = await FE.api('/partner/reviews');
  setTimeout(() => { view().onclick = async (e) => { const b = e.target.closest('[data-id]'); if (!b) return; const v = await FE.prompt('Reply to review', [{ name: 'reply', label: 'Your reply (public)', type: 'textarea', required: true }], 'Post reply'); if (!v) return; try { await FE.api(`/partner/reviews/${b.dataset.id}/reply`, { method: 'POST', body: v }); P.route(); } catch (x) { FE.fail(x); } }; });
  return `<h1>Customer reviews</h1><div class="stats"><div class="stat"><span>Average rating</span><b>${d.avg || '-'} ★</b></div><div class="stat"><span>Total reviews</span><b>${d.count}</b></div></div>
    ${d.reviews.length ? d.reviews.map((v) => `<div class="panel" style="margin-bottom:10px"><div class="row between"><b>${FE.esc(v.name)} ${FE.stars(v.rating)}</b><span class="tiny muted">Order #${v.order_id} · ${FE.day(v.created_at)}</span></div><div>${FE.esc(v.comment || '')}</div>
      ${v.reply ? `<div class="small muted mt-s">↳ <b>Your reply:</b> ${FE.esc(v.reply)}</div>` : `<button class="btn ghost sm mt-s" data-id="${v.id}">Reply</button>`}</div>`).join('') : '<div class="empty"><div class="emo">⭐</div>No reviews yet</div>'}`;
}

// ---------- reports ----------
const REPORTS = {
  sales: { title: 'Sales report', cols: [['period', 'Period'], ['orders', 'Orders'], ['item_total', 'Item total', 1], ['restaurant_discount', 'Your discounts', 1], ['taxable_sales', 'Taxable sales', 1], ['gst', 'GST', 1], ['gross_sales', 'Gross sales', 1], ['commission', 'Commission', 1], ['net_payout', 'Net payout', 1]] },
  gst: { title: 'GST report', cols: [['gst_rate', 'GST rate %'], ['item_value', 'Item value', 1], ['cgst', 'CGST', 1], ['sgst', 'SGST', 1], ['gst_collected', 'Total GST', 1]] },
  discounts: { title: 'Discount report', cols: [['date', 'Date'], ['order_id', 'Order'], ['offer', 'Your offer'], ['restaurant_funded_discount', 'Your discount', 1], ['coupon', 'Coupon'], ['platform_coupon_discount', 'Platform coupon (not charged to you)', 1]] },
  commission: { title: 'Commission report', cols: [['date', 'Date'], ['order_id', 'Order'], ['order_value', 'Order value', 1], ['commission_pct', 'Rate %'], ['commission_amount', 'Commission', 1], ['net_payout', 'Net payout', 1]] },
  settlements: { title: 'Payment settlements', cols: [['id', 'ID'], ['period_from', 'From'], ['period_to', 'To'], ['orders_count', 'Orders'], ['gross', 'Gross', 1], ['commission', 'Commission', 1], ['net', 'Net paid', 1], ['status', 'Status'], ['reference', 'Bank ref']] },
};
async function report(p) {
  const kind = p.kind, def = REPORTS[kind]; if (!def) return 'Unknown report';
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const period = q.get('period') || 'daily', from = q.get('from') || '', to = q.get('to') || '';
  const qs = new URLSearchParams({ ...(kind === 'sales' ? { period } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();
  const path = `/partner/reports/${kind}${qs ? '?' + qs : ''}`;
  const data = await FE.api(path);
  const rows = kind === 'settlements' ? data.settlements : data;
  const money = new Set(['item_total', 'restaurant_discount', 'taxable_sales', 'gst', 'gross_sales', 'commission', 'net_payout', 'item_value', 'cgst', 'sgst', 'gst_collected', 'restaurant_funded_discount', 'platform_coupon_discount', 'order_value', 'commission_amount', 'gross', 'net']);
  setTimeout(() => {
    FE.$('#csv').onclick = (e) => FE.busy(e.target, () => FE.download(FE.csvUrl(path), `${kind}-report.csv`));
    FE.$('#apply').onclick = () => { const u = new URLSearchParams(); if (kind === 'sales') u.set('period', FE.$('#per').value); if (FE.$('#fr').value) u.set('from', FE.$('#fr').value); if (FE.$('#to').value) u.set('to', FE.$('#to').value); location.hash = `#/reports/${kind}?${u}`; };
  });
  const tot = kind === 'sales' && rows.length ? `<div class="stats"><div class="stat"><span>Gross sales</span><b>${FE.rupee(rows.reduce((s, r) => s + r.gross_sales, 0))}</b></div><div class="stat"><span>Commission</span><b>${FE.rupee(rows.reduce((s, r) => s + r.commission, 0))}</b></div><div class="stat"><span>Net payout</span><b>${FE.rupee(rows.reduce((s, r) => s + r.net_payout, 0))}</b></div></div>` : '';
  return `<div class="row between wrap"><h1>${def.title}</h1><button class="btn outline" id="csv">⬇ Download CSV</button></div>
    <div class="row wrap mb">${kind === 'sales' ? `<select class="f" id="per" style="width:auto">${['daily', 'monthly', 'yearly'].map((x) => `<option ${x === period ? 'selected' : ''}>${x}</option>`).join('')}</select>` : ''}
    ${kind !== 'settlements' ? `<label class="small">From <input class="f" type="date" id="fr" value="${from}" style="width:auto"></label><label class="small">To <input class="f" type="date" id="to" value="${to}" style="width:auto"></label>` : ''}<button class="btn sm" id="apply">Apply</button></div>
    ${kind === 'settlements' ? `<div class="stat" style="display:inline-block;margin-bottom:12px"><span>Pending (not yet settled)</span><b>${FE.rupee(data.pending.amount)}</b><span>${data.pending.orders} orders</span></div>` : ''}${tot}
    ${FE.table(def.cols.map(([k, h, n]) => ({ h, num: n, f: (r) => (money.has(k) ? FE.rupee(r[k]) : k === 'status' ? FE.pill(r[k]) : FE.esc(r[k] ?? '-')) })), rows, { empty: 'No data for this period' })}`;
}

// ---------- profile & QR ----------
async function profile() {
  const r = await FE.api('/partner/profile'); P.rest = { ...P.rest, ...r }; drawTop();
  const tables = Array.from({ length: Math.min(r.tables_count, 30) }, (_, i) => i + 1);
  setTimeout(() => {
    FE.$('#save').onclick = (e) => FE.busy(e.target, async () => {
      const g = (id) => FE.$('#' + id).value; const c = (id) => FE.$('#' + id).checked;
      await FE.api('/partner/profile', { method: 'PUT', body: { name: g('n'), cuisine: g('cu'), description: g('de'), address: g('ad'), phone: g('ph'), opening_time: g('ot'), closing_time: g('ct'), prep_time: g('pt'), free_delivery_above: g('fd'), tables_count: g('tc'), gst_no: g('gs'), fssai_no: g('fs'), lat: g('la'), lng: g('lo'), pure_veg: c('pv'), takeaway: c('tk'), dine_in: c('di'), accepts_booking: c('bk') } });
      FE.toast('Profile saved', 'ok'); P.rest.name = g('n'); drawTop();
    });
    FE.$('#gps').onclick = async () => { try { const p = await FE.getLocation(); FE.$('#la').value = p.lat.toFixed(6); FE.$('#lo').value = p.lng.toFixed(6); } catch (x) { FE.fail(x); } };
    FE.$('#img').onclick = () => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/jpeg,image/png,image/webp'; inp.onchange = async () => { try { const d = await FE.api('/partner/profile/image', { form: FE.fileForm({ image: inp }) }); FE.toast('Photo updated', 'ok'); FE.$('#pimg').src = d.image; } catch (x) { FE.fail(x); } }; inp.click(); };
  });
  const f = (id, label, v, type = 'text') => `<div><label class="l">${label}</label><input class="f" id="${id}" type="${type}" value="${FE.esc(v ?? '')}"></div>`;
  const ck = (id, label, v) => `<label class="row"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}> ${label}</label>`;
  return `${banner()}<h1>Restaurant profile</h1><div class="panel"><div class="row wrap" style="gap:18px"><div>${r.image ? `<img id="pimg" src="${FE.esc(r.image)}" style="width:110px;height:110px;object-fit:cover;border-radius:14px">` : '<div style="font-size:4rem">' + r.emoji + '</div><img id="pimg" style="display:none">'}<button class="btn ghost sm mt-s" id="img">📷 Upload photo</button></div>
    <div class="grow grid2">${f('n', 'Restaurant name', r.name)}${f('cu', 'Cuisines', r.cuisine)}${f('ph', 'Phone', r.phone)}${f('gs', 'GSTIN', r.gst_no)}${f('fs', 'FSSAI no.', r.fssai_no)}${f('ot', 'Opening time', r.opening_time, 'time')}${f('ct', 'Closing time', r.closing_time, 'time')}${f('pt', 'Default prep time (min)', r.prep_time, 'number')}${f('fd', 'Free delivery above ₹ (0 = off)', r.free_delivery_above, 'number')}${f('tc', 'Number of tables', r.tables_count, 'number')}</div></div>
    <label class="l">Description</label><textarea class="f" id="de" rows="2">${FE.esc(r.description)}</textarea><label class="l">Address</label><textarea class="f" id="ad" rows="2">${FE.esc(r.address)}</textarea>
    <div class="grid2 mt-s">${f('la', 'Latitude', r.lat)}${f('lo', 'Longitude', r.lng)}</div><button class="btn ghost sm mt-s" id="gps">📍 Use my current location</button>
    <div class="row wrap mt">${ck('pv', 'Pure veg', r.pure_veg)}${ck('tk', 'Takeaway', r.takeaway)}${ck('di', 'Dine-in', r.dine_in)}${ck('bk', 'Accept table bookings', r.accepts_booking)}</div>
    <button class="btn mt" id="save">Save profile</button></div>
    <h2>QR codes for table ordering</h2><p class="muted small mb">Print and place on tables. Customers scan to order dine-in directly to their table. ${r.status !== 'approved' ? '(Available after approval)' : ''}</p>
    ${r.status === 'approved' ? `<div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))">${tables.map((t) => `<div class="panel center"><img src="/api/qr/${r.id}/${t}.png" alt="Table ${t}" style="margin:auto;width:150px"><b>Table ${t}</b></div>`).join('')}</div>${r.tables_count > 30 ? '<p class="muted small">Showing first 30 tables.</p>' : ''}` : ''}`;
}

// ---------- boot ----------
async function boot() {
  if (!FE.token) return authScreen('login');
  try {
    const d = await FE.api('/auth/me');
    if (d.user.role !== 'restaurant') { FE.clearSession(); return authScreen('login'); }
    P.rest = d.restaurant ? { ...d.restaurant } : null;
    if (P.rest) P.rest = { ...P.rest, ...(await FE.api('/partner/profile')) };
  } catch { return authScreen('login'); }
  shell();
  FE.afterRoute = (path) => FE.$$('.side a[data-p]').forEach((a) => a.classList.toggle('on', a.dataset.p === path || (a.dataset.p !== '/' && path.startsWith(a.dataset.p))));
  P.route = FE.startRouter(view(), { '/': dashboard, '/orders': orders, '/menu': menu, '/offers': offers, '/bookings': bookings, '/reviews': reviews, '/reports/:kind': report, '/profile': profile });
}
boot();
