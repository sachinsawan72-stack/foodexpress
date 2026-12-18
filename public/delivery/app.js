// delivery/app.js - Delivery Partner App (mobile first)
FE.init('fe_delivery');
const D = { prof: null, watch: null, lastSent: 0, pos: null, reqCount: 0, bell: null };
const app = FE.$('#app');

function authScreen(mode = 'login') {
  app.innerHTML = `<div class="pad"><div class="logo center" style="font-size:1.8rem;margin-top:20px">Food<span>Express</span><small>DELIVERY</small></div>
    <div class="panel mt"><h2 style="margin-top:0">${mode === 'login' ? 'Partner login' : 'Become a delivery partner'}</h2><div class="err hidden" id="ae"></div><div id="ab"></div></div></div>`;
  const err = (t) => { const e = FE.$('#ae'); e.textContent = t || ''; e.classList.toggle('hidden', !t); };
  const ab = FE.$('#ab');
  if (mode === 'login') {
    ab.innerHTML = `<label class="l">Mobile number</label><input class="f" id="id" inputmode="numeric" maxlength="10"><label class="l">Password</label><input class="f" id="pw" type="password"><button class="btn block mt" id="go">Login</button>
      <p class="center mt small">New here? <button class="link" id="reg">Register</button></p><div class="note">Demo: 9000000002 / delivery123 (Ravi, approved)</div>`;
    FE.$('#reg').onclick = () => authScreen('register');
    FE.$('#go').onclick = (e) => FE.busy(e.target, async () => { try { const d = await FE.api('/auth/login', { method: 'POST', body: { identifier: FE.$('#id').value, password: FE.$('#pw').value } }); if (d.user.role !== 'delivery') return err('This app is only for delivery partners'); FE.setSession(d.token, d.user); boot(); } catch (x) { err(x.message); } });
    FE.$('#pw').onkeydown = (e) => { if (e.key === 'Enter') FE.$('#go').click(); };
  } else {
    ab.innerHTML = `<label class="l">Full name</label><input class="f" id="nm"><label class="l">Mobile number</label><input class="f" id="ph" inputmode="numeric" maxlength="10"><label class="l">Email (optional)</label><input class="f" id="em" type="email">
      <label class="l">Password (min 6)</label><input class="f" id="pw" type="password"><label class="l">Vehicle</label><select class="f" id="vt"><option>Bike</option><option>Scooter</option><option>Bicycle</option></select><label class="l">Vehicle number</label><input class="f" id="vn" placeholder="TS09AB1234">
      <button class="btn block mt" id="go">Create account</button><p class="center mt small"><button class="link" id="back">← Back</button></p>`;
    FE.$('#back').onclick = () => authScreen('login');
    FE.$('#go').onclick = (e) => FE.busy(e.target, async () => { try { const d = await FE.api('/delivery/register', { method: 'POST', body: { name: FE.$('#nm').value, phone: FE.$('#ph').value, email: FE.$('#em').value, password: FE.$('#pw').value, vehicle_type: FE.$('#vt').value, vehicle_no: FE.$('#vn').value } }); FE.setSession(d.token, d.user); boot(); } catch (x) { err(x.message); } });
  }
}
FE.onUnauthorized = () => { stopGps(); authScreen('login'); };

// ---------- GPS ----------
function startGps() {
  stopGps();
  if (!navigator.geolocation) return;
  D.watch = navigator.geolocation.watchPosition((p) => {
    D.pos = { lat: p.coords.latitude, lng: p.coords.longitude };
    if (Date.now() - D.lastSent > 8000) { D.lastSent = Date.now(); FE.api('/delivery/location', { method: 'POST', body: D.pos }).catch(() => { }); }
  }, () => { }, { enableHighAccuracy: true, maximumAge: 5000 });
}
function stopGps() { if (D.watch != null) navigator.geolocation.clearWatch(D.watch); D.watch = null; }
function beep() { try { const a = new (window.AudioContext || window.webkitAudioContext)(); const o = a.createOscillator(), g = a.createGain(); o.connect(g); g.connect(a.destination); o.frequency.value = 660; g.gain.value = .2; o.start(); setTimeout(() => { o.stop(); a.close(); }, 400); } catch { /* ignore */ } }

// ---------- shell ----------
const TABS = [['/', '🏠', 'Home'], ['/earnings', '💰', 'Earnings'], ['/wallet', '👛', 'Wallet'], ['/history', '📦', 'History'], ['/profile', '👤', 'Profile']];
function shell() {
  app.innerHTML = `<div class="appbar"><span class="logo">Food<span>Express</span></span><span class="grow"></span><span id="bellbox"></span></div><div id="view"></div>
    <nav class="tabbar">${TABS.map((t) => `<a href="#${t[0]}" data-p="${t[0]}"><span>${t[1]}</span>${t[2]}</a>`).join('')}</nav>`;
  if (D.bell) D.bell.stop();
  D.bell = FE.notifications(FE.$('#bellbox'), { onOpen: () => beep() });
}
const view = () => FE.$('#view');

// ---------- KYC ----------
async function kycScreen() {
  const p = D.prof;
  const st = { not_submitted: ['amber', 'Complete your KYC to start earning'], pending: ['blue', 'KYC under review. We will notify you within 24 hours.'], rejected: ['red', 'KYC rejected: ' + (p.kyc_note || '')] }[p.kyc_status];
  const form = p.kyc_status === 'pending' ? '' : `<div class="panel mt"><h3 class="mb">KYC verification</h3><div class="err hidden" id="ke"></div>
    <label class="l">Aadhaar number (12 digits)</label><input class="f" id="aa" inputmode="numeric" maxlength="14" placeholder="XXXX XXXX XXXX"><div class="tiny muted">Only the last 4 digits are stored.</div>
    <label class="l">PAN number</label><input class="f" id="pan" maxlength="10" placeholder="ABCDE1234F" style="text-transform:uppercase">
    <label class="l">Vehicle</label><select class="f" id="vt">${['Bike', 'Scooter', 'Bicycle'].map((v) => `<option ${v === p.vehicle_type ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <label class="l">Vehicle number</label><input class="f" id="vn" value="${FE.esc(p.vehicle_no || '')}"><label class="l">Driving licence number</label><input class="f" id="dl" style="text-transform:uppercase">
    <label class="l">Payout UPI ID</label><input class="f" id="upi" placeholder="name@upi" value="${FE.esc(p.payout_upi || '')}">
    <label class="l">Selfie photo</label><input class="f" type="file" id="selfie" accept="image/*"><label class="l">Aadhaar card photo</label><input class="f" type="file" id="aad" accept="image/*"><label class="l">Driving licence photo</label><input class="f" type="file" id="lic" accept="image/*">
    <button class="btn block mt" id="ks">Submit for verification</button></div>`;
  app.innerHTML = `<div class="appbar"><span class="logo">Food<span>Express</span></span><span class="grow"></span><button class="nl" id="lo" style="background:none;border:none">Logout</button></div><div class="pad"><h2 style="margin-top:0">Hi ${FE.esc(FE.user.name)} 👋</h2><div class="note" style="${st[0] === 'red' ? 'background:#fdecea;color:#b3261e;border-color:#f3b6b0' : ''}">${FE.esc(st[1])}</div>${form}
    ${p.kyc_status === 'pending' ? '<button class="btn block mt" id="rf">Refresh status</button>' : ''}</div>`;
  FE.$('#lo').onclick = () => { FE.clearSession(); authScreen('login'); };
  const rf = FE.$('#rf'); if (rf) rf.onclick = boot;
  const ks = FE.$('#ks');
  if (ks) ks.onclick = (e) => FE.busy(e.target, async () => {
    const err = FE.$('#ke'); err.classList.add('hidden');
    try {
      const f = FE.fileForm({ selfie: FE.$('#selfie'), aadhaar: FE.$('#aad'), license: FE.$('#lic') });
      for (const [k, id] of [['aadhaar_no', 'aa'], ['pan_no', 'pan'], ['vehicle_type', 'vt'], ['vehicle_no', 'vn'], ['dl_no', 'dl'], ['payout_upi', 'upi']]) f.append(k, FE.$('#' + id).value);
      await FE.api('/delivery/kyc', { form: f }); FE.toast('KYC submitted!', 'ok'); boot();
    } catch (x) { err.textContent = x.message; err.classList.remove('hidden'); }
  });
}

// ---------- home ----------
async function home(p, q, root) {
  const prof = await FE.api('/delivery/profile'); D.prof = prof;
  const [earn, active, reqs] = await Promise.all([FE.api('/delivery/earnings'), FE.api('/delivery/orders/active'), prof.is_online ? FE.api('/delivery/requests') : Promise.resolve([])]);
  D.reqCount = reqs.length;
  if (prof.is_online) startGps();
  const stepIdx = (o) => ({ accepted: 0, preparing: 0, ready: 1, picked_up: 2 }[o.status] ?? 0);
  const activeCard = (o) => `<div class="panel mt"><div class="row between"><b>Order #${o.id}</b>${FE.pill(o.status === 'picked_up' ? 'on the way' : o.status === 'ready' ? 'ready for pickup' : 'preparing')}</div>
    <div class="stepper">${[0, 1, 2].map((i) => `<i class="${i <= stepIdx(o) ? 'on' : ''}"></i>`).join('')}</div>
    <div class="small muted">${o.status === 'picked_up' ? 'Deliver to customer' : 'Pickup from restaurant'}</div>
    ${o.status !== 'picked_up' ? `<div class="mt-s"><b>🍽 ${FE.esc(o.restaurant.name)}</b><div class="small muted">${FE.esc(o.restaurant.address)}</div><div class="row mt-s"><a class="btn outline sm" target="_blank" rel="noopener" href="${FE.navLink(o.restaurant.lat, o.restaurant.lng)}">🧭 Navigate</a>${o.restaurant.phone ? `<a class="btn ghost sm" href="tel:${FE.esc(o.restaurant.phone)}">📞 Call</a>` : ''}</div></div>`
      : `<div class="mt-s"><b>🏠 ${FE.esc(o.drop.name)}</b><div class="small muted">${FE.esc(o.drop.address)}</div><div class="row mt-s"><a class="btn outline sm" target="_blank" rel="noopener" href="${FE.navLink(o.drop.lat, o.drop.lng)}">🧭 Navigate</a>${o.drop.phone ? `<a class="btn ghost sm" href="tel:${FE.esc(o.drop.phone)}">📞 Call</a>` : ''}</div></div>`}
    <div class="divider"></div><div class="small">${o.items.map((i) => `${i.qty} × ${FE.esc(i.name)}`).join(', ')}</div>
    ${o.collect_cash ? `<div class="note">💵 Collect cash: <b>${FE.rupee(o.collect_cash)}</b></div>` : '<div class="small green mt-s">✅ Already paid online</div>'}
    ${o.special_instructions ? `<div class="small mt-s">📝 ${FE.esc(o.special_instructions)}</div>` : ''}
    <div class="row between mt"><b class="green">Earn ${FE.rupee(o.earning)}</b>
      ${o.status === 'picked_up' ? `<button class="btn green" data-a="deliver" data-id="${o.id}">Enter OTP & deliver</button>` : o.status === 'ready' ? `<button class="btn" data-a="pickup" data-id="${o.id}">Picked up</button>` : `<button class="btn ghost" disabled>Waiting for food…</button>`}</div>
    ${o.status !== 'picked_up' ? `<button class="link small mt-s" data-a="release" data-id="${o.id}">Can't deliver this order?</button>` : ''}</div>`;
  const reqCard = (r) => `<div class="panel req mt"><div class="row between"><b>🍽 ${FE.esc(r.restaurant)}</b><b class="green big" style="font-size:1.3rem">${FE.rupee(r.earning)}</b></div>
    <div class="small muted">📍 Pickup ${r.pickup_km} km away · trip ${r.trip_km} km · ${r.items} items</div><div class="small mt-s">${FE.esc(r.restaurant_address)} → ${FE.esc(r.drop_address)}</div>
    <div class="small mt-s">${r.collect_cash ? `💵 Collect ${FE.rupee(r.collect_cash)} (COD)` : '✅ Prepaid'} · ${FE.pill(r.status === 'ready' ? 'ready' : 'preparing')}</div>
    <div class="row mt"><button class="btn ghost grow" data-a="rej" data-id="${r.id}">Reject</button><button class="btn green grow" data-a="acc" data-id="${r.id}">Accept</button></div></div>`;
  root.innerHTML = `<div class="pad"><div class="panel row between"><div><b id="onl">${prof.is_online ? '🟢 You are online' : '⚪ You are offline'}</b><div class="small muted">${prof.is_online ? 'Looking for orders near you' : 'Go online to receive orders'}</div></div>
    <label class="switch"><input type="checkbox" id="sw" ${prof.is_online ? 'checked' : ''}><i></i></label></div>
    <div class="stats"><div class="stat"><span>Today earnings</span><b>${FE.rupee(earn.today.earnings + earn.today.incentives)}</b></div><div class="stat"><span>Deliveries</span><b>${earn.today.deliveries}</b></div></div>
    ${earn.cash_in_hand > 0 ? `<div class="note">💵 Cash in hand: <b>${FE.rupee(earn.cash_in_hand)}</b>. Deposit it at the hub.</div>` : ''}
    ${prof.is_online && !D.pos && prof.lat == null ? '<div class="note">Waiting for GPS… <button class="link" id="manual">Set location manually</button></div>' : ''}
    ${active.length ? `<h2>Active deliveries</h2>${active.map(activeCard).join('')}` : ''}
    <h2>${prof.is_online ? `New requests (${reqs.length})` : 'Requests'}</h2>
    ${prof.is_online ? (reqs.length ? reqs.map(reqCard).join('') : '<div class="empty"><div class="emo">🛵</div>No orders nearby right now.<br><span class="small">We will alert you when one comes in.</span><br><button class="link small mt" id="manual">Set location manually (demo)</button></div>') : '<div class="empty"><div class="emo">😴</div>Go online to see delivery requests.</div>'}</div>`;

  FE.$('#sw').onchange = async (e) => {
    const on = e.target.checked;
    try {
      let pos = null;
      if (on) { pos = await FE.getLocation().catch(() => null); if (!pos) pos = D.pos || (prof.lat != null ? { lat: prof.lat, lng: prof.lng } : null); if (!pos) { e.target.checked = false; FE.toast('GPS unavailable. Use "Set location manually" below.', 'err'); return manualLoc(true); } D.pos = pos; }
      await FE.api('/delivery/status', { method: 'POST', body: { online: on, ...(pos || {}) } });
      if (!on) stopGps(); D.route();
    } catch (x) { e.target.checked = !on; FE.fail(x); }
  };
  const mn = FE.$('#manual'); if (mn) mn.onclick = () => manualLoc(false);

  root.onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return; const id = b.dataset.id;
    try {
      if (b.dataset.a === 'acc') { await FE.api(`/delivery/requests/${id}/accept`, { method: 'POST' }); FE.toast('Order accepted! Head to the restaurant.', 'ok'); D.route(); }
      else if (b.dataset.a === 'rej') { await FE.api(`/delivery/requests/${id}/reject`, { method: 'POST' }); D.route(); }
      else if (b.dataset.a === 'pickup') { await FE.api(`/delivery/orders/${id}/pickup`, { method: 'POST' }); FE.toast('Picked up. Drive safe! 🛵', 'ok'); D.route(); }
      else if (b.dataset.a === 'release') { if (!(await FE.confirm('Release this order? It goes back to other partners.', 'Release'))) return; await FE.api(`/delivery/orders/${id}/release`, { method: 'POST' }); D.route(); }
      else if (b.dataset.a === 'deliver') {
        const m = FE.modal(`<h3>Delivery OTP</h3><p class="muted small">Ask the customer for the 4-digit OTP shown in their app.</p><div class="err hidden" id="oe"></div><input class="f otpin" id="otp" inputmode="numeric" maxlength="4" autofocus placeholder="••••"><button class="btn green block mt" id="ov">Verify & complete delivery</button>`);
        m.$('#ov').onclick = async (ev) => { ev.target.disabled = true; try { const d = await FE.api(`/delivery/orders/${id}/deliver`, { method: 'POST', body: { otp: m.$('#otp').value } }); m.close(); FE.toast(`Delivered! You earned ${FE.rupee(d.earned)} 🎉`, 'ok'); D.route(); } catch (x) { const er = m.$('#oe'); er.textContent = x.message; er.classList.remove('hidden'); ev.target.disabled = false; } };
      }
    } catch (x) { FE.fail(x); D.route(); }
  };

  // poll for new requests / status changes
  FE.poll(async () => {
    if (!prof.is_online) return;
    const [r, a] = await Promise.all([FE.api('/delivery/requests'), FE.api('/delivery/orders/active')]);
    const sig = (x) => JSON.stringify(x.map((y) => y.id + (y.status || '')));
    if (r.length > D.reqCount) { beep(); FE.toast('🛵 New delivery request!'); }
    if (sig(r) !== sig(reqs) || sig(a) !== sig(active)) D.route();
  }, 5000);
}

async function manualLoc(goOnline) {
  const areas = await FE.api('/areas');
  const v = await FE.prompt('Set your location', [{ name: 'a', label: 'Area in Hyderabad', type: 'select', value: areas[0].name, options: areas.map((x) => x.name) }], goOnline ? 'Go online here' : 'Set');
  if (!v) return; const a = areas.find((x) => x.name === v.a);
  D.pos = { lat: a.lat, lng: a.lng };
  try { await FE.api('/delivery/status', { method: 'POST', body: { online: true, ...D.pos } }); FE.toast('Location set: ' + a.name, 'ok'); D.route(); } catch (x) { FE.fail(x); }
}

// ---------- earnings ----------
async function earnings() {
  const e = await FE.api('/delivery/earnings');
  const box = (t, d) => `<div class="stat"><span>${t}</span><b>${FE.rupee(d.earnings)}</b><span>${d.deliveries} deliveries</span></div>`;
  return `<div class="pad"><h1>Earnings</h1><div class="stats">${box('Today', e.today)}${box('Last 7 days', e.week)}${box('This month', e.month)}<div class="stat"><span>Today's incentives</span><b>${FE.rupee(e.today.incentives)}</b></div></div>
    <div class="grid2"><div class="stat"><span>Rating</span><b>${e.rating || '-'} ★</b></div><div class="stat"><span>Total deliveries</span><b>${e.total_deliveries}</b></div></div>
    <h2>Today's incentives</h2>${e.incentives.length ? e.incentives.map((i) => `<div class="panel" style="margin-bottom:8px"><div class="row between"><b>${FE.esc(i.name)}</b><b class="green">+${FE.rupee(i.bonus)}</b></div><div class="small muted">${FE.esc(i.description)}</div>
      <div class="hbar mt-s"><i style="width:${Math.min(100, (i.done / i.min_deliveries) * 100)}%;background:var(--green)"></i></div><div class="tiny muted mt-s">${i.completed ? '✅ Earned today!' : `${i.done}/${i.min_deliveries} deliveries – ${i.remaining} more to go`}</div></div>`).join('') : '<div class="muted">No active incentives</div>'}
    <h2>Daily earnings</h2>${FE.table([{ h: 'Date', k: 'date' }, { h: 'Deliveries', num: 1, k: 'deliveries' }, { h: 'Earned', num: 1, f: (r) => FE.rupee(r.earnings) }], e.days, { empty: 'No deliveries yet' })}</div>`;
}

// ---------- wallet ----------
async function wallet() {
  const w = await FE.api('/delivery/wallet');
  setTimeout(() => {
    FE.$('#wd').onclick = async () => { const v = await FE.prompt('Withdraw to ' + (w.payout_upi || 'UPI'), [{ name: 'amount', label: 'Amount (min ₹100)', type: 'number', value: Math.floor(w.balance), min: 100, step: '1' }], 'Withdraw'); if (!v) return; try { const d = await FE.api('/delivery/wallet/withdraw', { method: 'POST', body: v }); FE.toast(d.message, 'ok'); D.route(); } catch (x) { FE.fail(x); } };
    FE.$('#upi').onclick = async () => { const v = await FE.prompt('Payout UPI ID', [{ name: 'upi', label: 'UPI ID', value: w.payout_upi || '', required: true }], 'Save'); if (!v) return; try { await FE.api('/delivery/profile/upi', { method: 'POST', body: v }); D.route(); } catch (x) { FE.fail(x); } };
  });
  return `<div class="pad"><h1>Wallet</h1><div class="panel" style="background:#1f1f24;color:#fff"><div style="color:#bbb">Available balance</div><div class="big">${FE.rupee(w.balance)}</div><div class="row mt"><button class="btn" id="wd">Withdraw</button></div>
    <div class="tiny mt-s" style="color:#bbb">UPI: ${FE.esc(w.payout_upi || 'not added')} <button class="link" id="upi" style="color:#ff8a8a">${w.payout_upi ? 'change' : 'add'}</button></div></div>
    ${w.cash_in_hand ? `<div class="note">Cash collected (COD) not yet deposited: <b>${FE.rupee(w.cash_in_hand)}</b></div>` : ''}
    <h2>Payment history</h2>${FE.table([{ h: 'Date', f: (r) => FE.date(r.created_at) }, { h: 'Details', k: 'reason' }, { h: 'Amount', num: 1, f: (r) => `<b class="${r.type === 'credit' ? 'green' : 'red'}">${r.type === 'credit' ? '+' : '−'}${FE.rupee(r.amount)}</b>` }], w.transactions, { empty: 'No payments yet' })}</div>`;
}

async function history() {
  const rows = await FE.api('/delivery/orders/history');
  return `<div class="pad"><h1>Past deliveries</h1>${rows.length ? rows.map((o) => `<div class="panel" style="margin-bottom:8px"><div class="row between"><b>#${o.id} · ${FE.esc(o.restaurant.name)}</b>${FE.pill(o.status)}</div><div class="small muted">→ ${FE.esc(o.drop.address)}</div><div class="row between small mt-s"><span>${o.delivered_at ? FE.date(o.delivered_at) : ''} · ${o.distance_km} km</span><b class="green">${o.status === 'delivered' ? '+' + FE.rupee(o.earning) : ''}</b></div></div>`).join('') : '<div class="empty"><div class="emo">📦</div>No deliveries yet</div>'}</div>`;
}

async function profilePage() {
  const p = await FE.api('/delivery/profile'); D.prof = p;
  setTimeout(() => FE.$('#lo').onclick = async () => {
    if (p.is_online) { try { await FE.api('/delivery/status', { method: 'POST', body: { online: false } }); } catch (x) { return FE.fail(x); } }
    stopGps(); FE.clearSession(); if (D.bell) D.bell.stop(); authScreen('login');
  });
  return `<div class="pad"><h1>Profile</h1><div class="panel"><div class="row"><div style="font-size:3rem">🧑‍🦱</div><div><b style="font-size:1.2rem">${FE.esc(p.name)}</b><div class="muted">${FE.esc(p.phone || '')}</div>${FE.pill(p.kyc_status)}</div></div>
    <div class="divider"></div><div class="line"><span class="muted">Vehicle</span><span>${FE.esc(p.vehicle_type || '-')} ${FE.esc(p.vehicle_no || '')}</span></div><div class="line"><span class="muted">Rating</span><span>${p.rating_avg || '-'} ★ (${p.rating_count})</span></div>
    <div class="line"><span class="muted">Deliveries</span><span>${p.total_deliveries}</span></div><div class="line"><span class="muted">Aadhaar</span><span>XXXX XXXX ${FE.esc(p.aadhaar_last4 || '----')}</span></div><div class="line"><span class="muted">PAN</span><span>${FE.esc(p.pan_no || '-')}</span></div></div>
    <button class="btn outline block mt" id="lo">Logout</button></div>`;
}

// ---------- boot ----------
async function boot() {
  if (!FE.token) return authScreen('login');
  try {
    const d = await FE.api('/auth/me');
    if (d.user.role !== 'delivery') { FE.clearSession(); return authScreen('login'); }
    FE.setSession(FE.token, d.user); D.prof = await FE.api('/delivery/profile');
  } catch { return authScreen('login'); }
  if (D.prof.kyc_status !== 'approved') return kycScreen();
  shell();
  FE.afterRoute = (path) => FE.$$('.tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.p === path));
  D.route = FE.startRouter(view(), { '/': home, '/earnings': earnings, '/wallet': wallet, '/history': history, '/profile': profilePage });
}
boot();
