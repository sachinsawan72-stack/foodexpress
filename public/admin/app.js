// admin/app.js - Super Admin Dashboard (menu items are hidden when the admin's role lacks the permission)
FE.init('fe_admin');
const A = { perms: [], bell: null };
const root = FE.$('#root');
const NAV = [['/', '📊', 'Overview', 'analytics'], ['/analytics', '📈', 'Revenue analytics', 'analytics'], ['sep', 'Operations'], ['/orders', '🧾', 'Live orders', 'orders'], ['/customers', '👥', 'Customers', 'customers'], ['/restaurants', '🏪', 'Restaurants', 'restaurants'],
  ['/partners', '🛵', 'Delivery partners', 'delivery'], ['/tickets', '💬', 'Complaints', 'complaints'], ['/fraud', '🚨', 'Fraud detection', 'fraud'], ['sep', 'Finance'], ['/commission', '💼', 'Commission', 'commission'],
  ['/settlements', '🏦', 'Payment settlement', 'settlements'], ['/refunds', '↩️', 'Refunds', 'refunds'], ['sep', 'Setup'], ['/cities', '📍', 'Cities & areas', 'cities'], ['/charges', '🛵', 'Delivery charges', 'charges'],
  ['/coupons', '🎟', 'Coupons', 'coupons'], ['/ads', '📣', 'Advertisements', 'ads'], ['/roles', '🔐', 'Roles & permissions', 'roles']];
const can = (p) => A.perms.includes('*') || A.perms.includes(p);

function authScreen() {
  root.innerHTML = `<div style="max-width:380px;margin:60px auto;padding:0 16px"><div class="logo center" style="font-size:1.8rem">Food<span>Express</span><small>ADMIN</small></div><div class="panel mt"><h2 style="margin-top:0">Admin login</h2><div class="err hidden" id="ae"></div>
    <label class="l">Email</label><input class="f" id="id"><label class="l">Password</label><input class="f" id="pw" type="password"><button class="btn block mt" id="go">Login</button>
    <div class="note">Demo: admin@foodexpress.com / admin123 (all access)<br>support@foodexpress.com / support123 (limited role)</div></div></div>`;
  const go = (e) => FE.busy(e.target, async () => {
    try { const d = await FE.api('/auth/login', { method: 'POST', body: { identifier: FE.$('#id').value, password: FE.$('#pw').value } }); if (d.user.role !== 'admin') throw new Error('Admin access only'); FE.setSession(d.token, d.user); boot(); }
    catch (x) { const er = FE.$('#ae'); er.textContent = x.message; er.classList.remove('hidden'); }
  });
  FE.$('#go').onclick = go; FE.$('#pw').onkeydown = (e) => { if (e.key === 'Enter') FE.$('#go').click(); };
}
FE.onUnauthorized = authScreen;
const view = () => FE.$('#view');
const guard = (p, fn) => async (...a) => (can(p) ? fn(...a) : `<div class="empty"><div class="emo">🔒</div>Your role does not have the "${p}" permission.</div>`);
const money = FE.rupee;
const reload = () => A.route();
const act = (btn, fn) => FE.busy(btn, async () => { await fn(); });

function shell(me) {
  root.innerHTML = `<div class="shell"><aside class="side" id="side"><a class="logo" href="#/">Food<span>Express</span><small>ADMIN</small></a>
    ${NAV.filter((n) => n[0] === 'sep' || can(n[3])).map((n) => (n[0] === 'sep' ? `<div class="sep">${n[1]}</div>` : `<a href="#${n[0]}" data-p="${n[0]}">${n[1]} ${n[2]}</a>`)).join('')}</aside>
    <div class="main"><div class="topbar"><button class="menubtn" id="mb">☰</button><span class="grow"></span><span id="bellbox"></span><span class="small muted">${FE.esc(me.name)}</span><button class="btn ghost sm" id="lo">Logout</button></div><div class="content" id="view"></div></div></div>`;
  FE.$('#mb').onclick = () => FE.$('#side').classList.toggle('open'); FE.$('#side').onclick = () => FE.$('#side').classList.remove('open');
  FE.$('#lo').onclick = () => { FE.clearSession(); if (A.bell) A.bell.stop(); authScreen(); };
  if (A.bell) A.bell.stop(); A.bell = FE.notifications(FE.$('#bellbox'));
}

// ---------- overview ----------
const overview = guard('analytics', async () => {
  const o = await FE.api('/admin/overview');
  const s = (t, v, link) => `<div class="stat"><span>${t}</span><b>${link ? `<a href="#${link}">${v}</a>` : v}</b></div>`;
  FE.poll(async () => { const n = await FE.api('/admin/overview'); if (JSON.stringify(n) !== JSON.stringify(o)) reload(); }, 15000);
  return `<h1>Overview</h1><div class="stats">${s("Today's orders", o.today.orders)}${s("Today's GMV", money(o.today.gmv))}${s("Today's commission", money(o.today.commission))}${s('Live orders', o.live_orders, '/orders?scope=live')}
    ${s('Customers', o.customers)}${s('Restaurants', o.restaurants)}${s('Partners online', o.partners_online)}</div>
    <h2>Needs your attention</h2><div class="stats">${s('Restaurants to approve', o.pending_restaurants, '/restaurants?status=pending')}${s('KYC pending', o.pending_kyc, '/partners?kyc=pending')}${s('Open complaints', o.open_complaints, '/tickets')}${s('Refunds pending', o.pending_refunds, '/refunds')}${s('Fraud alerts', o.open_fraud, '/fraud')}</div>`;
});

// ---------- analytics ----------
const analytics = guard('analytics', async (p, q) => {
  const days = Number(q.days || 30); const d = await FE.api('/admin/analytics?days=' + days);
  const t = d.total; const maxH = Math.max(1, ...d.by_hour.map((x) => x.orders));
  setTimeout(() => FE.$('#days').onchange = (e) => (location.hash = '#/analytics?days=' + e.target.value));
  return `<div class="row between wrap"><h1>Revenue analytics</h1><select class="f" id="days" style="width:auto">${[7, 30, 90].map((n) => `<option value="${n}" ${n === days ? 'selected' : ''}>Last ${n} days</option>`).join('')}</select></div>
    <div class="stats"><div class="stat"><span>Orders completed</span><b>${t.orders}</b></div><div class="stat"><span>GMV</span><b>${money(t.gmv)}</b></div><div class="stat"><span>Platform revenue</span><b>${money(t.revenue)}</b><span>commission + fees</span></div>
    <div class="stat"><span>Avg order value</span><b>${money(t.avg_order)}</b></div><div class="stat"><span>Cancelled / rejected</span><b>${t.cancelled}</b></div></div>
    <div class="grid2"><div class="panel"><h3>GMV per day</h3>${FE.bars(d.daily, 'gmv', 'date', money)}</div><div class="panel"><h3>Platform revenue per day</h3>${FE.bars(d.daily, 'revenue', 'date', money)}</div></div>
    <div class="grid2 mt"><div class="panel"><h3 class="mb">Top restaurants</h3>${d.top_restaurants.map((r) => `<div class="line"><span>${FE.esc(r.name)}</span><b>${money(r.gmv)} <span class="muted small">(${r.orders})</span></b></div>`).join('')}</div>
    <div class="panel"><h3 class="mb">Orders by hour (IST)</h3>${d.by_hour.map((h) => `<div class="row small"><span style="width:34px">${h.hour}:00</span><div class="hbar grow"><i style="width:${(h.orders / maxH) * 100}%"></i></div><span style="width:30px" class="right">${h.orders}</span></div>`).join('')}</div></div>
    <div class="grid3 mt"><div class="panel"><h3 class="mb">Payment methods</h3>${d.payment_split.map((r) => `<div class="line"><span>${r.method.toUpperCase()}</span><b>${r.orders} · ${money(r.amount)}</b></div>`).join('')}</div>
    <div class="panel"><h3 class="mb">Order types</h3>${d.order_types.map((r) => `<div class="line"><span>${r.type.replace('_', '-')}</span><b>${r.orders}</b></div>`).join('')}</div>
    <div class="panel"><h3 class="mb">Revenue split</h3><div class="line"><span>Commission</span><b>${money(t.commission)}</b></div><div class="line"><span>Platform fees</span><b>${money(t.platform_fees)}</b></div><div class="line"><span>Delivery fees collected</span><b>${money(t.delivery_fees)}</b></div></div></div>
    <h2>New customers per day</h2><div class="panel">${FE.bars(d.new_customers, 'n', 'date')}</div>`;
});

// ---------- live orders ----------
const orders = guard('orders', async (p, q) => {
  const scope = q.scope === 'live' ? 'live' : 'all'; const search = q.q || '';
  const rows = await FE.api(`/admin/orders?${scope === 'live' ? 'scope=live&' : ''}q=${encodeURIComponent(search)}`);
  const partners = can('delivery') ? (await FE.api('/admin/partners')).filter((x) => x.kyc_status === 'approved' && !x.blocked) : [];
  if (scope === 'live') FE.poll(async () => { const n = await FE.api('/admin/orders?scope=live'); if (JSON.stringify(n.map((x) => x.id + x.status + x.delivery_partner_id)) !== JSON.stringify(rows.map((x) => x.id + x.status + x.delivery_partner_id))) reload(); }, 8000);
  setTimeout(() => {
    FE.$('#sq').onkeydown = (e) => { if (e.key === 'Enter') location.hash = `#/orders?${scope === 'live' ? 'scope=live&' : ''}q=${encodeURIComponent(e.target.value)}`; };
    view().onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return; const id = b.dataset.id;
      try {
        if (b.dataset.a === 'view') { const o = await FE.api('/admin/orders/' + id); FE.modal(`<h3>Order #${o.id} ${FE.pill(o.status)}</h3><div class="muted small">${FE.esc(o.restaurant)} · ${FE.esc(o.customer_name)} · ${FE.date(o.created_at)}</div><div class="mt">${o.items.map((i) => `<div class="line"><span>${i.qty} × ${FE.esc(i.name)}</span><span>${money(i.line_total)}</span></div>`).join('')}</div>
          <div class="divider"></div><div class="line"><span>Total</span><b>${money(o.total)}</b></div><div class="small muted">${o.payment_method.toUpperCase()} · ${o.payment_status} · commission ${money(o.commission_amount)}</div><h3 class="mt">Timeline</h3><ul class="timeline">${[...o.events].reverse().map((x) => `<li><b>${FE.esc(x.note || x.status)}</b><div class="tiny muted">${FE.date(x.created_at)}</div></li>`).join('')}</ul>`, { wide: true }); }
        else if (b.dataset.a === 'cancel') { const v = await FE.prompt(`Cancel order #${id}`, [{ name: 'reason', label: 'Reason', required: true, value: 'Cancelled by support' }], 'Cancel order'); if (!v) return; await FE.api(`/admin/orders/${id}/cancel`, { method: 'POST', body: v }); FE.toast('Order cancelled and refunded', 'ok'); reload(); }
        else if (b.dataset.a === 'assign') { const v = await FE.prompt(`Assign partner to #${id}`, [{ name: 'partner_id', label: 'Delivery partner', type: 'select', options: partners.map((x) => ({ value: x.id, label: `${x.name} ${x.is_online ? '🟢' : '⚪'}` })) }], 'Assign'); if (!v) return; await FE.api(`/admin/orders/${id}/assign`, { method: 'POST', body: v }); reload(); }
      } catch (x) { FE.fail(x); }
    };
  });
  return `<div class="row between wrap"><h1>${scope === 'live' ? 'Live orders' : 'All orders'}</h1><div class="row"><input class="f" id="sq" placeholder="Search order #, customer, restaurant" value="${FE.esc(search)}" style="width:280px"></div></div>
    <div class="tabs"><a class="tab ${scope === 'live' ? 'on' : ''}" href="#/orders?scope=live">Live</a><a class="tab ${scope === 'all' ? 'on' : ''}" href="#/orders">All</a></div>
    ${FE.table([{ h: '#', f: (o) => `<b>${o.id}</b>` }, { h: 'Restaurant', k: 'restaurant_name' }, { h: 'Customer', k: 'customer_name' }, { h: 'Type', f: (o) => o.order_type.replace('_', '-') }, { h: 'Total', num: 1, f: (o) => money(o.total) }, { h: 'Payment', f: (o) => `${o.payment_method.toUpperCase()} ${FE.pill(o.payment_status)}` }, { h: 'Partner', f: (o) => FE.esc(o.partner_name || '-') }, { h: 'Status', f: (o) => FE.pill(o.status) }, { h: 'When', f: (o) => FE.date(o.created_at) },
      { h: '', f: (o) => `<button class="btn ghost sm" data-a="view" data-id="${o.id}">View</button> ${!['delivered', 'completed', 'cancelled', 'rejected'].includes(o.status) ? `<button class="btn ghost sm" data-a="cancel" data-id="${o.id}">Cancel</button>` : ''} ${o.order_type === 'delivery' && ['accepted', 'preparing', 'ready'].includes(o.status) && can('delivery') ? `<button class="btn ghost sm" data-a="assign" data-id="${o.id}">Assign</button>` : ''}` }], rows, { empty: 'No orders' })}`;
});

// ---------- customers ----------
const customers = guard('customers', async (p, q) => {
  const search = q.q || ''; const rows = await FE.api('/admin/customers?q=' + encodeURIComponent(search));
  setTimeout(() => {
    FE.$('#sq').onkeydown = (e) => { if (e.key === 'Enter') location.hash = '#/customers?q=' + encodeURIComponent(e.target.value); };
    view().onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return; const id = b.dataset.id;
      try {
        if (b.dataset.a === 'block') { await FE.api(`/admin/customers/${id}/block`, { method: 'POST', body: {} }); reload(); }
        else if (b.dataset.a === 'wallet') { const v = await FE.prompt('Adjust wallet', [{ name: 'amount', label: 'Amount (+ to credit, − to debit)', type: 'number', required: true }, { name: 'reason', label: 'Reason', required: true, value: 'Goodwill credit' }], 'Apply'); if (!v) return; await FE.api(`/admin/customers/${id}/wallet`, { method: 'POST', body: v }); FE.toast('Wallet updated', 'ok'); reload(); }
        else if (b.dataset.a === 'view') { const c = await FE.api('/admin/customers/' + id); FE.modal(`<h3>${FE.esc(c.name)}</h3><div class="muted small">${FE.esc(c.phone || '')} ${FE.esc(c.email || '')} · joined ${FE.day(c.created_at)}</div><div class="stats"><div class="stat"><span>Wallet</span><b>${money(c.wallet)}</b></div><div class="stat"><span>Points</span><b>${c.loyalty_points}</b></div></div>
          <h3>Recent orders</h3>${c.orders.map((o) => `<div class="line"><span>#${o.id} ${FE.pill(o.status)}</span><span>${money(o.total)}</span></div>`).join('') || '<div class="muted">None</div>'}${c.flags.length ? `<h3 class="mt">Fraud flags</h3>${c.flags.map((f) => `<div class="small">${FE.pill(f.severity)} ${FE.esc(f.detail)}</div>`).join('')}` : ''}`, { wide: true }); }
      } catch (x) { FE.fail(x); }
    };
  });
  return `<div class="row between wrap"><h1>Customers</h1><input class="f" id="sq" placeholder="Search name / mobile / email" value="${FE.esc(search)}" style="width:280px"></div><div class="mt">${FE.table([{ h: 'Name', f: (c) => `<b>${FE.esc(c.name)}</b>${c.member_until ? ' 👑' : ''}` }, { h: 'Mobile', k: 'phone' }, { h: 'Email', k: 'email' }, { h: 'Orders', num: 1, k: 'orders' }, { h: 'Spent', num: 1, f: (c) => money(c.spent) }, { h: 'Wallet', num: 1, f: (c) => money(c.wallet) }, { h: 'Joined', f: (c) => FE.day(c.created_at) }, { h: 'Status', f: (c) => (c.blocked ? '<span class="pill red">Blocked</span>' : '<span class="pill green">Active</span>') },
    { h: '', f: (c) => `<button class="btn ghost sm" data-a="view" data-id="${c.id}">View</button> <button class="btn ghost sm" data-a="wallet" data-id="${c.id}">Wallet</button> <button class="btn ghost sm" data-a="block" data-id="${c.id}">${c.blocked ? 'Unblock' : 'Block'}</button>` }], rows, { empty: 'No customers' })}</div>`;
});

// ---------- restaurants ----------
const restaurants = guard('restaurants', async (p, q) => {
  const status = q.status || ''; const rows = await FE.api('/admin/restaurants' + (status ? '?status=' + status : ''));
  setTimeout(() => view().onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    try { let note; if (['rejected', 'suspended'].includes(b.dataset.a)) { const v = await FE.prompt('Reason (shown to the owner)', [{ name: 'note', label: 'Reason' }], 'Confirm'); if (!v) return; note = v.note; } await FE.api(`/admin/restaurants/${b.dataset.id}/status`, { method: 'POST', body: { status: b.dataset.a, note } }); reload(); } catch (x) { FE.fail(x); }
  });
  return `<h1>Restaurants</h1><div class="tabs">${[['', 'All'], ['pending', 'Pending approval'], ['approved', 'Approved'], ['suspended', 'Suspended'], ['rejected', 'Rejected']].map(([v, l]) => `<a class="tab ${status === v ? 'on' : ''}" href="#/restaurants${v ? '?status=' + v : ''}">${l}</a>`).join('')}</div>
    ${FE.table([{ h: 'Restaurant', f: (r) => `${r.emoji} <b>${FE.esc(r.name)}</b><div class="tiny muted">${FE.esc(r.cuisine)}</div>` }, { h: 'Owner', f: (r) => `${FE.esc(r.owner_name)}<div class="tiny muted">${FE.esc(r.owner_phone || '')}</div>` }, { h: 'GST / FSSAI', f: (r) => `<span class="tiny">${FE.esc(r.gst_no || '-')}<br>${FE.esc(r.fssai_no || '-')}</span>` }, { h: 'Orders', num: 1, k: 'orders' }, { h: 'Rating', f: (r) => (r.rating_count ? `${r.rating_avg} ★ (${r.rating_count})` : '-') }, { h: 'Commission', num: 1, f: (r) => r.commission_pct + '%' }, { h: 'Status', f: (r) => FE.pill(r.status) },
      { h: '', f: (r) => (r.status !== 'approved' ? `<button class="btn green sm" data-a="approved" data-id="${r.id}">Approve</button> ` : '') + (r.status === 'pending' ? `<button class="btn ghost sm" data-a="rejected" data-id="${r.id}">Reject</button>` : '') + (r.status === 'approved' ? `<button class="btn ghost sm" data-a="suspended" data-id="${r.id}">Suspend</button>` : '') }], rows, { empty: 'No restaurants' })}`;
});

// ---------- delivery partners ----------
const partners = guard('delivery', async (p, q) => {
  const kyc = q.kyc || ''; const [rows, inc] = await Promise.all([FE.api('/admin/partners' + (kyc ? '?kyc=' + kyc : '')), FE.api('/admin/incentives')]);
  setTimeout(() => view().onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return; const id = b.dataset.id, a = b.dataset.a;
    try {
      if (a === 'kycview') { const x = rows.find((r) => r.id === Number(id)); FE.modal(`<h3>KYC – ${FE.esc(x.name)}</h3><div class="small muted">${FE.esc(x.vehicle_type)} ${FE.esc(x.vehicle_no || '')} · Aadhaar ••••${FE.esc(x.aadhaar_last4 || '')} · PAN ${FE.esc(x.pan_no || '')} · DL ${FE.esc(x.dl_no || '')}</div>
        <div class="grid3 mt">${[['Selfie', x.selfie_url], ['Aadhaar', x.aadhaar_url], ['Licence', x.license_url]].map(([t, u]) => `<div class="center small">${t}${u ? `<a href="${FE.esc(u)}" target="_blank"><img src="${FE.esc(u)}" style="height:110px;margin:auto;object-fit:cover;border-radius:8px"></a>` : '<div class="muted">not uploaded</div>'}</div>`).join('')}</div>`, { wide: true }); }
      else if (a === 'approve') { await FE.api(`/admin/partners/${id}/kyc`, { method: 'POST', body: { status: 'approved' } }); reload(); }
      else if (a === 'reject') { const v = await FE.prompt('Reject KYC', [{ name: 'note', label: 'Reason (sent to partner)', required: true }], 'Reject'); if (!v) return; await FE.api(`/admin/partners/${id}/kyc`, { method: 'POST', body: { status: 'rejected', ...v } }); reload(); }
      else if (a === 'block') { await FE.api(`/admin/customers/${id}/block`, { method: 'POST', body: {} }); reload(); }
      else if (a === 'cash') { const x = rows.find((r) => r.id === Number(id)); const v = await FE.prompt('Cash deposit received', [{ name: 'amount', label: `Amount (cash in hand ${money(x.cash_in_hand)})`, type: 'number', value: x.cash_in_hand, step: '1' }], 'Record'); if (!v) return; await FE.api(`/admin/partners/${id}/cash-deposit`, { method: 'POST', body: v }); reload(); }
      else if (a === 'addinc') { const v = await FE.prompt('New incentive', [{ name: 'name', label: 'Name', required: true, placeholder: 'Daily 15' }, { name: 'description', label: 'Description' }, { name: 'min_deliveries', label: 'Deliveries needed per day', type: 'number', value: 15, min: 1 }, { name: 'bonus', label: 'Bonus ₹', type: 'number', value: 200, min: 1 }], 'Create'); if (!v) return; await FE.api('/admin/incentives', { method: 'POST', body: v }); reload(); }
      else if (a === 'tginc') { await FE.api('/admin/incentives/' + id, { method: 'PATCH' }); reload(); }
    } catch (x) { FE.fail(x); }
  });
  return `<h1>Delivery partners</h1><div class="tabs">${[['', 'All'], ['pending', 'KYC pending'], ['approved', 'Approved'], ['rejected', 'Rejected']].map(([v, l]) => `<a class="tab ${kyc === v ? 'on' : ''}" href="#/partners${v ? '?kyc=' + v : ''}">${l}</a>`).join('')}</div>
    ${FE.table([{ h: 'Partner', f: (r) => `<b>${FE.esc(r.name)}</b>${r.is_online ? ' 🟢' : ''}<div class="tiny muted">${FE.esc(r.phone || '')}</div>` }, { h: 'Vehicle', f: (r) => `${FE.esc(r.vehicle_type || '')} ${FE.esc(r.vehicle_no || '')}` }, { h: 'KYC', f: (r) => FE.pill(r.kyc_status) }, { h: 'Deliveries', num: 1, k: 'total_deliveries' }, { h: 'Rating', f: (r) => r.rating_avg || '-' }, { h: 'Wallet', num: 1, f: (r) => money(r.wallet) }, { h: 'Cash in hand', num: 1, f: (r) => money(r.cash_in_hand) },
      { h: '', f: (r) => `${r.kyc_status !== 'not_submitted' ? `<button class="btn ghost sm" data-a="kycview" data-id="${r.id}">Docs</button> ` : ''}${r.kyc_status === 'pending' ? `<button class="btn green sm" data-a="approve" data-id="${r.id}">Approve</button> <button class="btn ghost sm" data-a="reject" data-id="${r.id}">Reject</button> ` : ''}${r.cash_in_hand > 0 ? `<button class="btn ghost sm" data-a="cash" data-id="${r.id}">Cash</button> ` : ''}<button class="btn ghost sm" data-a="block" data-id="${r.id}">${r.blocked ? 'Unblock' : 'Block'}</button>` }], rows, { empty: 'No partners' })}
    <div class="row between mt"><h2>Incentive management</h2><button class="btn sm" data-a="addinc">+ New incentive</button></div>
    ${FE.table([{ h: 'Incentive', f: (i) => `<b>${FE.esc(i.name)}</b><div class="tiny muted">${FE.esc(i.description || '')}</div>` }, { h: 'Target', f: (i) => i.min_deliveries + ' deliveries/day' }, { h: 'Bonus', num: 1, f: (i) => money(i.bonus) }, { h: 'Status', f: (i) => (i.active ? '<span class="pill green">Active</span>' : '<span class="pill">Off</span>') }, { h: '', f: (i) => `<button class="btn ghost sm" data-a="tginc" data-id="${i.id}">${i.active ? 'Turn off' : 'Turn on'}</button>` }], inc)}`;
});

// ---------- commission ----------
const commission = guard('commission', async () => {
  const d = await FE.api('/admin/commission');
  setTimeout(() => {
    FE.$('#gd').onclick = async () => { const v = await FE.prompt('Default settings', [{ name: 'default_commission', label: 'Default commission % for new restaurants', type: 'number', value: d.default_commission, step: '0.5' }, { name: 'platform_fee', label: 'Platform fee per order (₹, charged to customer)', type: 'number', value: d.platform_fee, step: '1' }], 'Save'); if (!v) return; try { await FE.api('/admin/commission-default', { method: 'PUT', body: v }); reload(); } catch (x) { FE.fail(x); } };
    view().onclick = async (e) => { const b = e.target.closest('[data-id]'); if (!b) return; const v = await FE.prompt('Set commission – ' + b.dataset.n, [{ name: 'commission_pct', label: 'Commission %', type: 'number', value: b.dataset.c, step: '0.5', min: 0 }], 'Save'); if (!v) return; try { await FE.api('/admin/commission/' + b.dataset.id, { method: 'PUT', body: v }); reload(); } catch (x) { FE.fail(x); } };
  });
  return `<div class="row between wrap"><h1>Commission management</h1><button class="btn" id="gd">Default settings</button></div><div class="stats"><div class="stat"><span>Default commission</span><b>${d.default_commission}%</b></div><div class="stat"><span>Platform fee</span><b>${money(d.platform_fee)}</b></div></div>
    ${FE.table([{ h: 'Restaurant', k: 'name' }, { h: 'Commission', num: 1, f: (r) => r.commission_pct + '%' }, { h: 'Earned so far', num: 1, f: (r) => money(r.earned) }, { h: '', f: (r) => `<button class="btn ghost sm" data-id="${r.id}" data-n="${FE.esc(r.name)}" data-c="${r.commission_pct}">Change</button>` }], d.restaurants)}`;
});

// ---------- settlements ----------
const settlements = guard('settlements', async () => {
  const d = await FE.api('/admin/settlements');
  setTimeout(() => {
    FE.$('#gen').onclick = (e) => act(e.target, async () => { try { const r = await FE.api('/admin/settlements/generate', { method: 'POST', body: {} }); FE.toast(`${r.created} settlement(s) created`, 'ok'); reload(); } catch (x) { FE.fail(x); } });
    FE.$('#csv').onclick = (e) => act(e.target, () => FE.download('/admin/settlements?format=csv', 'settlements.csv'));
    view().onclick = async (e) => { const b = e.target.closest('[data-id]'); if (!b) return; const v = await FE.prompt('Mark settlement paid', [{ name: 'reference', label: 'Bank transaction / UTR reference', required: true }], 'Mark paid'); if (!v) return; try { await FE.api(`/admin/settlements/${b.dataset.id}/pay`, { method: 'POST', body: v }); reload(); } catch (x) { FE.fail(x); } };
  });
  return `<div class="row between wrap"><h1>Payment settlement</h1><div class="row"><button class="btn outline" id="csv">⬇ CSV</button><button class="btn" id="gen">Generate settlements</button></div></div>
    <h2>Pending (unsettled orders)</h2>${FE.table([{ h: 'Restaurant', k: 'name' }, { h: 'Orders', num: 1, k: 'orders' }, { h: 'Gross', num: 1, f: (r) => money(r.gross) }, { h: 'Commission', num: 1, f: (r) => money(r.commission) }, { h: 'Net payable', num: 1, f: (r) => `<b>${money(r.net)}</b>` }], d.pending, { empty: 'Everything is settled 🎉' })}
    <h2>Settlement history</h2>${FE.table([{ h: '#', k: 'id' }, { h: 'Restaurant', k: 'restaurant_name' }, { h: 'Period', f: (s) => `${s.period_from} → ${s.period_to}` }, { h: 'Orders', num: 1, k: 'orders_count' }, { h: 'Net', num: 1, f: (s) => `<b>${money(s.net)}</b>` }, { h: 'Status', f: (s) => FE.pill(s.status) }, { h: 'Bank ref', f: (s) => FE.esc(s.reference || '-') }, { h: '', f: (s) => (s.status === 'pending' ? `<button class="btn green sm" data-id="${s.id}">Mark paid</button>` : '') }], d.settlements, { empty: 'No settlements yet' })}`;
});

// ---------- refunds ----------
const refunds = guard('refunds', async (p, q) => {
  const st = q.status || ''; const rows = await FE.api('/admin/refunds' + (st ? '?status=' + st : ''));
  setTimeout(() => view().onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return; const approve = b.dataset.a === 'ok';
    const v = await FE.prompt(approve ? 'Approve refund' : 'Reject refund', [...(approve ? [{ name: 'method', label: 'Refund to', type: 'select', value: 'wallet', options: [{ value: 'wallet', label: 'Customer wallet (instant)' }, { value: 'original', label: 'Original payment method (3-5 days)' }] }] : []), { name: 'note', label: 'Note to customer', required: !approve }], approve ? 'Approve' : 'Reject'); if (!v) return;
    try { await FE.api(`/admin/refunds/${b.dataset.id}/resolve`, { method: 'POST', body: { approve, ...v } }); reload(); } catch (x) { FE.fail(x); }
  });
  return `<h1>Refund management</h1><div class="tabs">${[['', 'All'], ['pending', 'Pending'], ['processed', 'Processed'], ['rejected', 'Rejected']].map(([v, l]) => `<a class="tab ${st === v ? 'on' : ''}" href="#/refunds${v ? '?status=' + v : ''}">${l}</a>`).join('')}</div>
    ${FE.table([{ h: '#', k: 'id' }, { h: 'Order', f: (r) => '#' + r.order_id }, { h: 'Customer', k: 'customer_name' }, { h: 'Type', f: (r) => (r.kind === 'request' ? 'Customer request' : 'Auto (cancelled)') }, { h: 'Amount', num: 1, f: (r) => money(r.amount) }, { h: 'Reason', k: 'reason' }, { h: 'To', k: 'method' }, { h: 'Status', f: (r) => FE.pill(r.status) }, { h: 'Date', f: (r) => FE.date(r.created_at) },
      { h: '', f: (r) => (r.status === 'pending' ? `<button class="btn green sm" data-a="ok" data-id="${r.id}">Approve</button> <button class="btn ghost sm" data-a="no" data-id="${r.id}">Reject</button>` : '') }], rows, { empty: 'No refunds' })}`;
});

// ---------- cities / charges ----------
const cities = guard('cities', async () => {
  const rows = await FE.api('/admin/cities');
  const form = (c = {}) => [{ name: 'name', label: 'City name', value: c.name, required: true }, { name: 'lat', label: 'Centre latitude', type: 'number', step: 'any', value: c.lat, required: true }, { name: 'lng', label: 'Centre longitude', type: 'number', step: 'any', value: c.lng, required: true }, { name: 'radius_km', label: 'Service radius (km)', type: 'number', value: c.radius_km || 30 },
    { name: 'base_fee', label: 'Base delivery fee ₹', type: 'number', value: c.base_fee ?? 20 }, { name: 'per_km_fee', label: 'Per km fee ₹', type: 'number', value: c.per_km_fee ?? 6 }, { name: 'free_above', label: 'Free delivery above ₹ (0=off)', type: 'number', value: c.free_above || 0 }, { name: 'active', label: 'Service active', type: 'checkbox', value: c.id ? c.active : 1 }];
  setTimeout(() => {
    FE.$('#add').onclick = async () => { const v = await FE.prompt('Add city', form(), 'Add'); if (!v) return; try { await FE.api('/admin/cities', { method: 'POST', body: v }); reload(); } catch (x) { FE.fail(x); } };
    view().onclick = async (e) => { const b = e.target.closest('[data-id]'); if (!b) return; const c = rows.find((x) => x.id === Number(b.dataset.id)); const v = await FE.prompt('Edit ' + c.name, form(c), 'Save'); if (!v) return; try { await FE.api('/admin/cities/' + c.id, { method: 'PUT', body: v }); reload(); } catch (x) { FE.fail(x); } };
  });
  return `<div class="row between wrap"><h1>Cities & service areas</h1><button class="btn" id="add">+ Add city</button></div><p class="muted mb">Customers can order only when their GPS location is inside an active city's radius.</p>
    ${FE.table([{ h: 'City', f: (c) => `<b>${FE.esc(c.name)}</b>` }, { h: 'Centre', f: (c) => `${c.lat}, ${c.lng}` }, { h: 'Radius', f: (c) => c.radius_km + ' km' }, { h: 'Delivery fee', f: (c) => `${money(c.base_fee)} + ${money(c.per_km_fee)}/km` }, { h: 'Status', f: (c) => (c.active ? '<span class="pill green">Active</span>' : '<span class="pill">Inactive</span>') }, { h: '', f: (c) => `<button class="btn ghost sm" data-id="${c.id}">Edit</button>` }], rows)}`;
});
const charges = guard('charges', async () => {
  const d = await FE.api('/admin/charges'); const S = d.settings;
  const field = (k, l, hint) => `<div><label class="l">${l}</label><input class="f" data-s="${k}" type="number" step="any" min="0" value="${FE.esc(S[k] ?? '')}"><div class="tiny muted">${hint || ''}</div></div>`;
  setTimeout(() => FE.$('#save').onclick = (e) => act(e.target, async () => {
    const settings = {}; FE.$$('[data-s]').forEach((i) => (settings[i.dataset.s] = i.value));
    const cs = d.cities.map((c) => ({ id: c.id, base_fee: FE.$(`[data-c="${c.id}b"]`).value, per_km_fee: FE.$(`[data-c="${c.id}k"]`).value, free_above: FE.$(`[data-c="${c.id}f"]`).value }));
    await FE.api('/admin/charges', { method: 'PUT', body: { cities: cs, settings } }); FE.toast('Charges saved', 'ok');
  }));
  return `<h1>Delivery charges</h1><div class="panel"><h3 class="mb">Customer delivery fee per city</h3>${d.cities.map((c) => `<div class="grid3 mb"><div><b>${FE.esc(c.name)}</b></div><div><label class="l">Base fee ₹</label><input class="f" data-c="${c.id}b" type="number" value="${c.base_fee}"></div><div><label class="l">Per km ₹</label><input class="f" data-c="${c.id}k" type="number" value="${c.per_km_fee}"></div><div><label class="l">Free above ₹</label><input class="f" data-c="${c.id}f" type="number" value="${c.free_above}"></div></div>`).join('')}</div>
    <div class="panel"><h3 class="mb">Platform rules</h3><div class="grid3">${field('platform_fee', 'Platform fee ₹')}${field('max_delivery_km', 'Max delivery distance (km)')}${field('cod_max', 'Max COD amount ₹')}${field('partner_base_pay', 'Partner base pay ₹')}${field('partner_per_km_pay', 'Partner pay per km ₹')}${field('partner_max_active', 'Max parallel orders per partner')}${field('auto_reject_minutes', 'Auto-reject unaccepted orders after (min)')}${field('loyalty_earn_per', 'Loyalty: ₹ spent per point')}${field('loyalty_point_value', 'Loyalty: ₹ value per point')}${field('loyalty_max_pct', 'Loyalty: max % of bill')}${field('enforce_hours', 'Enforce restaurant hours (1 = yes)', '0 for demo so restaurants stay open 24h')}</div></div>
    <button class="btn mt" id="save">Save all</button>`;
});

// ---------- coupons ----------
const coupons = guard('coupons', async () => {
  const rows = await FE.api('/admin/coupons');
  setTimeout(() => {
    FE.$('#add').onclick = async () => {
      const v = await FE.prompt('Create coupon', [{ name: 'code', label: 'Code (4-15 letters/numbers)', required: true, placeholder: 'FEAST100' }, { name: 'description', label: 'Description', required: true }, { name: 'type', label: 'Type', type: 'select', value: 'percent', options: [{ value: 'percent', label: 'Percent off' }, { value: 'flat', label: 'Flat ₹ off' }, { value: 'free_delivery', label: 'Free delivery' }] },
        { name: 'value', label: 'Value (% or ₹)', type: 'number', value: 10 }, { name: 'min_order', label: 'Min order ₹', type: 'number', value: 199 }, { name: 'max_discount', label: 'Max discount ₹ (0 = none)', type: 'number', value: 100 }, { name: 'usage_limit', label: 'Total usage limit (0 = unlimited)', type: 'number', value: 0 }, { name: 'per_user_limit', label: 'Uses per customer', type: 'number', value: 1 },
        { name: 'expires_at', label: 'Expires on', type: 'date' }, { name: 'first_order_only', label: 'First order only', type: 'checkbox' }, { name: 'membership_only', label: 'Gold members only', type: 'checkbox' }], 'Create');
      if (!v) return; try { await FE.api('/admin/coupons', { method: 'POST', body: { ...v, expires_at: v.expires_at ? v.expires_at + 'T23:59:00' : null } }); reload(); } catch (x) { FE.fail(x); }
    };
    view().onclick = async (e) => { const b = e.target.closest('[data-a]'); if (!b) return; try { if (b.dataset.a === 'tg') await FE.api('/admin/coupons/' + b.dataset.id, { method: 'PATCH' }); else { const r = await FE.api('/admin/coupons/' + b.dataset.id, { method: 'DELETE' }); if (r.note) FE.toast(r.note); } reload(); } catch (x) { FE.fail(x); } };
  });
  return `<div class="row between wrap"><h1>Coupons</h1><button class="btn" id="add">+ New coupon</button></div><div class="mt">${FE.table([{ h: 'Code', f: (c) => `<b style="letter-spacing:.06em">${c.code}</b><div class="tiny muted">${FE.esc(c.description)}</div>` }, { h: 'Discount', f: (c) => (c.type === 'percent' ? c.value + '%' + (c.max_discount ? ' up to ' + money(c.max_discount) : '') : c.type === 'flat' ? money(c.value) : 'Free delivery') }, { h: 'Min order', num: 1, f: (c) => money(c.min_order) }, { h: 'Used', num: 1, f: (c) => c.used_count + (c.usage_limit ? '/' + c.usage_limit : '') }, { h: 'Rules', f: (c) => `${c.first_order_only ? '<span class="pill blue">1st order</span> ' : ''}${c.membership_only ? '<span class="pill purple">Gold</span> ' : ''}` }, { h: 'Expires', f: (c) => (c.expires_at ? FE.day(c.expires_at) : '-') }, { h: 'Status', f: (c) => (c.active ? '<span class="pill green">Active</span>' : '<span class="pill">Off</span>') },
    { h: '', f: (c) => `<button class="btn ghost sm" data-a="tg" data-id="${c.id}">${c.active ? 'Disable' : 'Enable'}</button> <button class="btn ghost sm" data-a="del" data-id="${c.id}">Delete</button>` }], rows)}</div>`;
});

// ---------- ads ----------
const ads = guard('ads', async () => {
  const [rows, rests] = await Promise.all([FE.api('/admin/ads'), can('restaurants') ? FE.api('/admin/restaurants?status=approved') : []]);
  setTimeout(() => {
    FE.$('#add').onclick = async () => { const v = await FE.prompt('Create advertisement banner', [{ name: 'title', label: 'Headline', required: true }, { name: 'subtitle', label: 'Sub-text' }, { name: 'emoji', label: 'Emoji', value: '🍔' }, { name: 'color', label: 'Colour', type: 'color', value: '#e23744' }, { name: 'restaurant_id', label: 'Links to restaurant', type: 'select', options: [{ value: '', label: 'None (Gold page)' }, ...rests.map((r) => ({ value: r.id, label: r.name }))] }, { name: 'ends_at', label: 'Ends on (optional)', type: 'date' }], 'Publish'); if (!v) return; try { await FE.api('/admin/ads', { method: 'POST', body: { ...v, ends_at: v.ends_at ? v.ends_at + 'T23:59:00' : null } }); reload(); } catch (x) { FE.fail(x); } };
    view().onclick = async (e) => { const b = e.target.closest('[data-a]'); if (!b) return; try { if (b.dataset.a === 'tg') await FE.api('/admin/ads/' + b.dataset.id, { method: 'PATCH' }); else await FE.api('/admin/ads/' + b.dataset.id, { method: 'DELETE' }); reload(); } catch (x) { FE.fail(x); } };
  });
  return `<div class="row between wrap"><h1>Advertisements</h1><button class="btn" id="add">+ New banner</button></div><div class="mt">${FE.table([{ h: 'Banner', f: (a) => `<span style="background:${FE.esc(a.color)};color:#fff;padding:4px 10px;border-radius:8px">${a.emoji} ${FE.esc(a.title)}</span><div class="tiny muted">${FE.esc(a.subtitle || '')}</div>` }, { h: 'Impressions', num: 1, k: 'impressions' }, { h: 'Clicks', num: 1, k: 'clicks' }, { h: 'CTR', num: 1, f: (a) => (a.impressions ? ((a.clicks / a.impressions) * 100).toFixed(1) + '%' : '-') }, { h: 'Ends', f: (a) => (a.ends_at ? FE.day(a.ends_at) : '-') }, { h: 'Status', f: (a) => (a.active ? '<span class="pill green">Live</span>' : '<span class="pill">Paused</span>') },
    { h: '', f: (a) => `<button class="btn ghost sm" data-a="tg" data-id="${a.id}">${a.active ? 'Pause' : 'Resume'}</button> <button class="btn ghost sm" data-a="del" data-id="${a.id}">Delete</button>` }], rows)}</div>`;
});

// ---------- complaints ----------
const tickets = guard('complaints', async (p, q) => {
  const st = q.status || ''; const rows = await FE.api('/admin/tickets' + (st ? '?status=' + st : ''));
  setTimeout(() => view().onclick = async (e) => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    const t = await FE.api('/admin/tickets/' + b.dataset.id);
    const m = FE.modal(`<h3>#${t.id} ${FE.esc(t.subject)} ${FE.pill(t.status)}</h3><div class="muted small">${FE.esc(t.customer_name)}${t.order_id ? ` · order #${t.order_id}` : ''} · ${t.type}</div>
      <div class="col mt" style="max-height:280px;overflow:auto">${t.messages.map((x) => `<div class="panel" style="${x.sender_role === 'admin' ? 'background:#f0f7ff' : 'background:#fafafa'}"><b>${x.sender_role === 'admin' ? 'Support' : FE.esc(t.customer_name)}</b> <span class="tiny muted">${FE.date(x.created_at)}</span><div>${FE.esc(x.message)}</div></div>`).join('')}</div>
      <textarea class="f mt" id="rp" rows="3" placeholder="Write a reply…"></textarea><label class="row mt-s"><input type="checkbox" id="rs"> Mark as resolved</label><button class="btn mt" id="sr">Send reply</button>`, { wide: true });
    m.$('#sr').onclick = async () => { const msg = m.$('#rp').value.trim(); if (!msg) return; try { await FE.api(`/admin/tickets/${t.id}/reply`, { method: 'POST', body: { message: msg, resolve: m.$('#rs').checked } }); m.close(); reload(); } catch (x) { FE.fail(x); } };
  });
  return `<h1>Complaint management</h1><div class="tabs">${[['', 'All'], ['open', 'Open'], ['in_progress', 'In progress'], ['resolved', 'Resolved']].map(([v, l]) => `<a class="tab ${st === v ? 'on' : ''}" href="#/tickets${v ? '?status=' + v : ''}">${l}</a>`).join('')}</div>
    ${FE.table([{ h: '#', k: 'id' }, { h: 'Subject', f: (t) => `<b>${FE.esc(t.subject)}</b>` }, { h: 'Customer', f: (t) => `${FE.esc(t.customer_name)}<div class="tiny muted">${FE.esc(t.customer_phone || '')}</div>` }, { h: 'Type', k: 'type' }, { h: 'Order', f: (t) => (t.order_id ? '#' + t.order_id : '-') }, { h: 'Status', f: (t) => FE.pill(t.status) }, { h: 'Updated', f: (t) => FE.date(t.updated_at) }, { h: '', f: (t) => `<button class="btn ghost sm" data-id="${t.id}">Open</button>` }], rows, { empty: 'No complaints 🎉' })}`;
});

// ---------- fraud ----------
const fraud = guard('fraud', async (p, q) => {
  const st = q.status || 'open'; const rows = await FE.api('/admin/fraud?status=' + st);
  setTimeout(() => view().onclick = async (e) => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'block' && !(await FE.confirm('Block this user account?', 'Block user'))) return; try { await FE.api('/admin/fraud/' + b.dataset.id, { method: 'POST', body: { action: b.dataset.a } }); reload(); } catch (x) { FE.fail(x); } });
  const label = { rapid_orders: 'Rapid orders', high_value_cod_new_user: 'High-value COD (new user)', coupon_abuse: 'Coupon abuse', excessive_cancellations: 'Excessive cancellations', refund_abuse: 'Refund abuse', otp_abuse: 'OTP abuse' };
  return `<h1>Fraud detection</h1><p class="muted mb">Rules run automatically on every order, cancellation, refund request and OTP request.</p><div class="tabs">${[['open', 'Open'], ['actioned', 'Actioned'], ['dismissed', 'Dismissed']].map(([v, l]) => `<a class="tab ${st === v ? 'on' : ''}" href="#/fraud?status=${v}">${l}</a>`).join('')}</div>
    ${FE.table([{ h: 'Severity', f: (f) => FE.pill(f.severity) }, { h: 'Type', f: (f) => `<b>${FE.esc(label[f.type] || f.type)}</b>` }, { h: 'User', f: (f) => (f.user_name ? `${FE.esc(f.user_name)}<div class="tiny muted">${FE.esc(f.user_phone || '')}${f.user_blocked ? ' · blocked' : ''}</div>` : '-') }, { h: 'Order', f: (f) => (f.order_id ? '#' + f.order_id : '-') }, { h: 'Detail', k: 'detail' }, { h: 'When', f: (f) => FE.ago(f.created_at) },
      { h: '', f: (f) => (f.status === 'open' ? `${f.user_id && !f.user_blocked ? `<button class="btn sm" data-a="block" data-id="${f.id}">Block user</button> ` : ''}<button class="btn ghost sm" data-a="dismiss" data-id="${f.id}">Dismiss</button>` : FE.pill(f.status)) }], rows, { empty: 'No alerts here 🎉' })}`;
});

// ---------- roles & permissions ----------
const roles = guard('roles', async () => {
  const [rs, perms, admins] = await Promise.all([FE.api('/admin/roles'), FE.api('/admin/permissions'), FE.api('/admin/admins')]);
  const permBoxes = (sel = []) => perms.map((p) => ({ name: 'p_' + p, label: p, type: 'checkbox', value: sel.includes(p) }));
  const collect = (v) => perms.filter((p) => v['p_' + p]);
  setTimeout(() => {
    FE.$('#addr').onclick = async () => { const v = await FE.prompt('Create role', [{ name: 'name', label: 'Role name', required: true }, ...permBoxes()], 'Create'); if (!v) return; try { await FE.api('/admin/roles', { method: 'POST', body: { name: v.name, permissions: collect(v) } }); reload(); } catch (x) { FE.fail(x); } };
    FE.$('#adda').onclick = async () => { const v = await FE.prompt('Add admin user', [{ name: 'name', label: 'Name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'phone', label: 'Mobile (optional)' }, { name: 'password', label: 'Password (min 6)', type: 'password', required: true }, { name: 'admin_role_id', label: 'Role', type: 'select', options: rs.map((r) => ({ value: r.id, label: r.name })) }], 'Create admin'); if (!v) return; try { await FE.api('/admin/admins', { method: 'POST', body: v }); reload(); } catch (x) { FE.fail(x); } };
    view().onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return; const id = Number(b.dataset.id);
      try {
        if (b.dataset.a === 'edit') { const r = rs.find((x) => x.id === id); const v = await FE.prompt('Permissions – ' + r.name, permBoxes(r.permissions), 'Save'); if (!v) return; await FE.api('/admin/roles/' + id, { method: 'PUT', body: { permissions: collect(v) } }); reload(); }
        else if (b.dataset.a === 'del') { if (!(await FE.confirm('Delete this role?', 'Delete'))) return; await FE.api('/admin/roles/' + id, { method: 'DELETE' }); reload(); }
        else if (b.dataset.a === 'arole') { const a = admins.find((x) => x.id === id); const v = await FE.prompt('Change role – ' + a.name, [{ name: 'admin_role_id', label: 'Role', type: 'select', value: a.admin_role_id, options: rs.map((r) => ({ value: r.id, label: r.name })) }, { name: 'blocked', label: 'Block this admin', type: 'checkbox', value: a.blocked }], 'Save'); if (!v) return; await FE.api('/admin/admins/' + id, { method: 'PUT', body: v }); reload(); }
      } catch (x) { FE.fail(x); }
    };
  });
  return `<div class="row between wrap"><h1>Roles & permissions</h1><div class="row"><button class="btn outline" id="addr">+ New role</button><button class="btn" id="adda">+ New admin</button></div></div>
    <h2>Roles</h2>${FE.table([{ h: 'Role', f: (r) => `<b>${FE.esc(r.name)}</b>` }, { h: 'Permissions', f: (r) => (r.permissions.includes('*') ? '<span class="pill purple">Full access</span>' : r.permissions.map((p) => `<span class="pill">${p}</span>`).join(' ') || '-') }, { h: '', f: (r) => (r.permissions.includes('*') ? '' : `<button class="btn ghost sm" data-a="edit" data-id="${r.id}">Edit</button> <button class="btn ghost sm" data-a="del" data-id="${r.id}">Delete</button>`) }], rs)}
    <h2>Admin users</h2>${FE.table([{ h: 'Name', k: 'name' }, { h: 'Email', k: 'email' }, { h: 'Role', f: (a) => FE.esc(a.role_name || 'Super Admin') }, { h: 'Status', f: (a) => (a.blocked ? '<span class="pill red">Blocked</span>' : '<span class="pill green">Active</span>') }, { h: '', f: (a) => `<button class="btn ghost sm" data-a="arole" data-id="${a.id}">Change</button>` }], admins)}`;
});

// ---------- boot ----------
async function boot() {
  if (!FE.token) return authScreen();
  let me;
  try { const d = await FE.api('/auth/me'); if (d.user.role !== 'admin') { FE.clearSession(); return authScreen(); } me = d.user; A.perms = d.permissions; FE.setSession(FE.token, me); } catch { return authScreen(); }
  shell(me);
  FE.afterRoute = (path) => FE.$$('.side a[data-p]').forEach((a) => a.classList.toggle('on', a.dataset.p === path));
  A.route = FE.startRouter(view(), { '/': overview, '/analytics': analytics, '/orders': orders, '/customers': customers, '/restaurants': restaurants, '/partners': partners, '/commission': commission, '/settlements': settlements, '/refunds': refunds, '/cities': cities, '/charges': charges, '/coupons': coupons, '/ads': ads, '/tickets': tickets, '/fraud': fraud, '/roles': roles });
}
boot();
