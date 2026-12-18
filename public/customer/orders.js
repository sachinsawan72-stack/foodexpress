// customer/orders.js - order history, live tracking, review / refund / cancel / invoice, wishlist
C.STEPS = {
  delivery: [['placed', 'Placed'], ['accepted', 'Accepted'], ['preparing', 'Preparing'], ['ready', 'Ready'], ['picked_up', 'On the way'], ['delivered', 'Delivered']],
  takeaway: [['placed', 'Placed'], ['accepted', 'Accepted'], ['preparing', 'Preparing'], ['ready', 'Ready for pickup'], ['completed', 'Picked up']],
  dine_in: [['placed', 'Placed'], ['accepted', 'Accepted'], ['preparing', 'Preparing'], ['ready', 'Ready'], ['completed', 'Served']],
};
C.typeLabel = { delivery: '🛵 Delivery', takeaway: '🛍 Takeaway', dine_in: '🍽 Dine-in' };

C.ordersPage = async () => {
  if (!C.requireLogin()) return '';
  const rows = await FE.api('/orders');
  return `<div class="container"><h1>Your orders</h1><div class="col mt">${rows.length ? rows.map((o) => `
    <a class="panel row between wrap" href="#/order/${o.id}" style="gap:14px">
      <div class="row" style="gap:14px"><div style="font-size:2.4rem">${o.emoji}</div><div><b>${FE.esc(o.restaurant_name)}</b> ${FE.pill(o.status)}
        <div class="muted small">${o.items.map((i) => `${FE.esc(i.name)} × ${i.qty}`).join(', ')}</div><div class="tiny muted">#${o.id} · ${FE.date(o.created_at)} · ${C.typeLabel[o.order_type]}</div></div></div>
      <div class="right"><b>${FE.rupee(o.total)}</b>${o.review ? `<div>${FE.stars(o.review.rating)}</div>` : ''}</div></a>`).join('') : '<div class="empty"><div class="emo">📦</div>No orders yet. <a class="red bold" href="#/">Order now</a></div>'}</div></div>`;
};

C.orderPage = async (p, q, root) => {
  if (!C.requireLogin()) return '';
  const o = await FE.api('/orders/' + p.id);
  const steps = C.STEPS[o.order_type];
  const closed = ['cancelled', 'rejected'].includes(o.status);
  const idx = steps.findIndex((s) => s[0] === o.status);
  const active = !['delivered', 'completed', 'cancelled', 'rejected'].includes(o.status);
  const L = (a, v, c = '') => `<div class="line ${c}"><span>${a}</span><span>${v}</span></div>`;

  root.innerHTML = `<div class="container"><div class="row between wrap"><div><a href="#/orders" class="muted small">← All orders</a><h1>Order #${o.id} ${FE.pill(o.status)}</h1>
      <div class="muted">${C.typeLabel[o.order_type]} · ${FE.esc(o.restaurant.name)} · ${FE.date(o.created_at)}${o.scheduled_for ? ` · <b>Scheduled for ${FE.date(o.scheduled_for)}</b>` : ''}</div></div>
      <div class="row wrap">${o.status !== 'pending_payment' ? '<button class="btn ghost sm" id="inv">📄 Invoice (PDF)</button>' : ''}<button class="btn ghost sm" id="reorder">🔁 Reorder</button><button class="btn ghost sm" id="help">💬 Help</button></div></div>
    ${closed ? `<div class="err mt"><b>${o.status === 'rejected' ? 'Restaurant could not accept the order' : 'Order cancelled'}.</b> ${FE.esc(o.cancel_reason || '')} ${o.refunds.length ? '<br>💰 Refund added to your wallet.' : ''}</div>` : `
    <div class="panel mt"><div class="row between wrap"><b id="etatxt">${active ? 'Estimated time: …' : o.status === 'delivered' ? '✅ Delivered' : '✅ Completed'}</b>
      ${o.status === 'pending_payment' ? '<span class="pill amber">Awaiting payment</span>' : ''}</div>
      <div class="progress" id="prog">${steps.map((s, i) => `<div class="st ${i <= idx ? 'done' : ''}"><i>${i <= idx ? '✓' : ''}</i>${s[1]}</div>`).join('')}</div>
      <div id="partnerbox"></div>
      ${active && ['delivery', 'takeaway'].includes(o.order_type) && o.status !== 'pending_payment' ? `<div class="center mt"><div class="muted small">${o.order_type === 'delivery' ? 'Share this OTP with the delivery partner when your food arrives' : 'Show this code at the restaurant counter to collect your order'}</div><div class="bigcode" id="otp">••••</div></div>` : ''}
      ${active && o.order_type === 'delivery' ? '<div class="map mt" id="map"></div>' : ''}</div>`}
    <div class="grid2 mt"><div class="panel"><h3 class="mb">Items</h3>${o.items.map((i) => `<div class="line"><span>${FE.veg(i.veg)} ${FE.esc(i.name)} × ${i.qty}${i.addons.length ? `<div class="tiny muted">+ ${i.addons.map((a) => FE.esc(a.name)).join(', ')}</div>` : ''}</span><span>${FE.rupee(i.line_total)}</span></div>`).join('')}
        <div class="divider"></div><div class="bill">${L('Item total', FE.rupee(o.subtotal))}${o.offer_discount ? L(FE.esc(o.offer_title || 'Offer'), '− ' + FE.rupee(o.offer_discount)) : ''}${L('GST', FE.rupee(o.gst))}
        ${o.order_type === 'delivery' ? L('Delivery fee', o.delivery_fee ? FE.rupee(o.delivery_fee) : 'FREE') : ''}${o.platform_fee ? L('Platform fee', FE.rupee(o.platform_fee)) : ''}${o.coupon_discount && o.coupon_code ? L('Coupon ' + o.coupon_code, '− ' + FE.rupee(o.coupon_discount)) : ''}
        ${o.loyalty_discount ? L('Loyalty points', '− ' + FE.rupee(o.loyalty_discount)) : ''}${L('Total', FE.rupee(o.total), 'total')}${o.wallet_used ? L('Paid from wallet', FE.rupee(o.wallet_used)) : ''}${L('Payment', `${o.payment_method.toUpperCase()} · ${FE.pill(o.payment_status)}`)}</div>
        ${o.loyalty_earned ? `<div class="ok-box mt-s">⭐ You earned ${o.loyalty_earned} loyalty points</div>` : ''}</div>
      <div class="col"><div class="panel"><h3 class="mb">${o.order_type === 'delivery' ? 'Delivery address' : 'Restaurant'}</h3><div>${FE.esc(o.address)}</div>${o.special_instructions ? `<div class="small muted mt-s">📝 ${FE.esc(o.special_instructions)}</div>` : ''}
        ${o.order_type === 'dine_in' ? `<div class="mt-s bold">Table ${o.table_no}</div>` : ''}</div>
        <div class="panel"><h3 class="mb">Order timeline</h3><ul class="timeline">${[...o.events].reverse().map((e) => `<li><b>${FE.esc(e.note || e.status)}</b><div class="tiny muted">${FE.date(e.created_at)}</div></li>`).join('')}</ul></div></div></div>
    <div class="row wrap mt">${o.can_cancel ? '<button class="btn outline" id="cancel">Cancel order</button>' : ''}
      ${o.status === 'pending_payment' ? '<button class="btn outline" id="cancel">Cancel order</button>' : ''}
      ${o.can_review ? '<button class="btn" id="review">⭐ Rate & review</button>' : ''}
      ${o.can_request_refund ? '<button class="btn ghost" id="refund">Request refund</button>' : ''}</div>
    ${o.review ? `<div class="panel mt"><b>Your review</b> ${FE.stars(o.review.rating)}<div class="small">${FE.esc(o.review.comment || '')}</div>${o.review.reply ? `<div class="small muted mt-s"><b>Restaurant replied:</b> ${FE.esc(o.review.reply)}</div>` : ''}</div>` : ''}
    ${o.refunds.length ? `<div class="panel mt"><b>Refunds</b>${o.refunds.map((r) => `<div class="line"><span>${FE.rupee(r.amount)} · ${FE.esc(r.reason || '')}</span>${FE.pill(r.status)}</div>`).join('')}</div>` : ''}</div>`;

  // ----- buttons -----
  const b = (id, fn) => { const el = FE.$(id); if (el) el.onclick = (e) => FE.busy(e.currentTarget, () => fn(e)); };
  b('#inv', () => FE.download(`/orders/${o.id}/invoice.pdf`, `invoice-${o.invoice_no}.pdf`));
  b('#reorder', async () => {
    const d = await FE.api(`/orders/${o.id}/reorder`, { method: 'POST' });
    if (!d.items.length) return FE.toast('These items are not available anymore', 'err');
    const r = await FE.api('/restaurants/' + d.restaurant_id + '?' + C.locQuery());
    C.cart = { rid: r.id, rname: r.name, order_type: d.order_type, table_no: null, items: [] };
    for (const it of d.items) {
      const mi = r.items.find((x) => x.id === it.id); if (!mi) continue;
      const addons = it.addons.map((id) => mi.addons.find((a) => a.id === id)).filter(Boolean).map((a) => ({ id: a.id, name: a.name, price: a.price }));
      C.cart.items.push({ key: C.lineKey(mi.id, addons), id: mi.id, name: mi.name, price: mi.price, veg: mi.veg, qty: it.qty, addons, note: '' });
    }
    C.saveCart();
    if (d.skipped.length) FE.toast('Some items are unavailable: ' + d.skipped.join(', '));
    location.hash = '#/cart';
  });
  b('#help', async () => C.newTicket(o.id));
  b('#cancel', async () => {
    if (!(await FE.confirm('Cancel this order? Any amount you paid is refunded to your wallet instantly.', 'Cancel order', 'Keep order'))) return;
    await FE.api(`/orders/${o.id}/cancel`, { method: 'POST', body: { reason: 'Cancelled by customer' } });
    FE.toast('Order cancelled. Refund (if any) added to wallet.', 'ok'); C.route();
  });
  b('#review', async () => C.reviewModal(o));
  b('#refund', async () => {
    const v = await FE.prompt('Request a refund', [{ name: 'reason', label: 'What went wrong?', type: 'textarea', required: true, placeholder: 'Missing item, cold food, wrong order…' }, { name: 'amount', label: 'Refund amount (₹)', type: 'number', value: o.total, step: '1', min: 1 }], 'Submit request');
    if (!v) return;
    await FE.api(`/orders/${o.id}/refund-request`, { method: 'POST', body: v }); FE.toast('Refund request sent. We will review it soon.', 'ok'); C.route();
  });

  // ----- live tracking -----
  if (!active || closed) return;
  let map, markers = {}, L_;
  const upd = async () => {
    const t = await FE.api(`/orders/${o.id}/track`);
    if (t.status !== o.status || (!!t.partner !== !!(o._p))) { o._p = !!t.partner; if (t.status !== o.status) return C.route(); }
    o._p = !!t.partner;
    FE.$('#etatxt').textContent = t.eta_min != null ? `⏱ Arriving in about ${t.eta_min} min` : '⏳ Waiting for the restaurant to accept';
    if (t.status === 'placed') FE.$('#etatxt').textContent = '⏳ Waiting for the restaurant to accept';
    const otp = FE.$('#otp'); if (otp && t.delivery_otp) otp.textContent = t.delivery_otp;
    FE.$('#partnerbox').innerHTML = t.partner ? `<div class="panel" style="background:#f8f8f8"><div class="row between"><div>🛵 <b>${FE.esc(t.partner.name)}</b> <span class="muted small">${FE.esc(t.partner.vehicle_type || '')} ${FE.esc(t.partner.vehicle_no || '')}</span>${t.partner.rating_avg ? ` · ★ ${t.partner.rating_avg}` : ''}</div>
      ${t.partner.phone ? `<a class="btn sm outline" href="tel:${FE.esc(t.partner.phone)}">📞 Call</a>` : ''}</div></div>` : (t.order_type === 'delivery' && ['accepted', 'preparing', 'ready'].includes(t.status) ? '<div class="muted small">Looking for a delivery partner near the restaurant…</div>' : '');
    if (L_ && map) {
      if (t.partner && t.partner.lat != null) {
        const ll = [t.partner.lat, t.partner.lng];
        if (markers.p) markers.p.setLatLng(ll); else markers.p = L_.marker(ll, { icon: FE.emojiIcon(L_, '🛵') }).addTo(map).bindPopup('Delivery partner');
        const pts = [ll, [t.restaurant.lat, t.restaurant.lng]]; if (t.customer) pts.push([t.customer.lat, t.customer.lng]);
        map.fitBounds(pts, { padding: [40, 40], maxZoom: 16 });
      }
    }
  };
  FE.loadLeaflet().then((L) => {
    L_ = L; const el = FE.$('#map'); if (!el) return;
    return upd().then(async () => {
      const t = await FE.api(`/orders/${o.id}/track`);
      map = L.map(el).setView([t.restaurant.lat, t.restaurant.lng], 14);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 19 }).addTo(map);
      markers.r = L.marker([t.restaurant.lat, t.restaurant.lng], { icon: FE.emojiIcon(L, '🍽️') }).addTo(map).bindPopup(t.restaurant.name);
      if (t.customer) markers.c = L.marker([t.customer.lat, t.customer.lng], { icon: FE.emojiIcon(L, '🏠') }).addTo(map).bindPopup('You');
      const pts = [[t.restaurant.lat, t.restaurant.lng]]; if (t.customer) pts.push([t.customer.lat, t.customer.lng]);
      map.fitBounds(pts, { padding: [40, 40], maxZoom: 15 });
    });
  }).catch(() => { const el = FE.$('#map'); if (el) el.innerHTML = '<div class="empty small">Map unavailable (no internet). Live status above still updates.</div>'; });
  o._p = false;
  upd().catch(() => { });
  FE.poll(upd, 5000);
};

C.reviewModal = (o) => {
  let rating = 0, drating = 0;
  const m = FE.modal(`<h3>How was your order?</h3><div class="err hidden" id="re"></div>
    <div class="mt"><b>${FE.esc(o.restaurant.name)}</b><div class="starpick" id="sp1">${[1, 2, 3, 4, 5].map((n) => `<button data-n="${n}">★</button>`).join('')}</div></div>
    ${o.order_type === 'delivery' && o.partner ? `<div><b>Delivery by ${FE.esc(o.partner.name)}</b><div class="starpick" id="sp2">${[1, 2, 3, 4, 5].map((n) => `<button data-n="${n}">★</button>`).join('')}</div></div>` : ''}
    <label class="l">Write a review (optional)</label><textarea class="f" id="rc" rows="3" maxlength="500" placeholder="Tell others about the food, packaging, service…"></textarea>
    <button class="btn block mt" id="rs">Submit review</button>`);
  const wire = (id, set) => { const box = m.$(id); if (!box) return; box.onclick = (e) => { const b = e.target.closest('[data-n]'); if (!b) return; set(Number(b.dataset.n)); box.querySelectorAll('button').forEach((x) => x.classList.toggle('on', Number(x.dataset.n) <= Number(b.dataset.n))); }; };
  wire('#sp1', (n) => (rating = n)); wire('#sp2', (n) => (drating = n));
  m.$('#rs').onclick = (e) => FE.busy(e.target, async () => {
    if (!rating) { const x = m.$('#re'); x.textContent = 'Please select a star rating'; x.classList.remove('hidden'); return; }
    try { await FE.api(`/orders/${o.id}/review`, { method: 'POST', body: { rating, delivery_rating: drating || undefined, comment: m.$('#rc').value } }); m.close(); FE.toast('Thanks for your feedback! ⭐', 'ok'); C.route(); }
    catch (er) { const x = m.$('#re'); x.textContent = er.message; x.classList.remove('hidden'); }
  });
};

C.wishlistPage = async () => {
  if (!C.requireLogin()) return '';
  const items = await FE.api('/wishlist');
  return `<div class="container"><h1>Saved dishes</h1><div class="mt">${items.length ? items.map((i) => `<div class="item"><div class="grow"><div class="row gap-s">${FE.veg(i.veg)}<b>${FE.esc(i.name)}</b></div><div class="muted small">${i.emoji} ${FE.esc(i.restaurant_name)}</div><div class="bold">${FE.rupee(i.price)}</div></div>
    <div class="col"><a class="btn sm" href="#/restaurant/${i.restaurant_id}">Order</a><button class="btn ghost sm" data-rm="${i.id}">Remove</button></div></div>`).join('') : '<div class="empty"><div class="emo">🤍</div>No saved dishes. Tap the heart on any dish to save it.</div>'}</div></div>`;
};
C.wishlistBind = () => {
  document.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => { await FE.api('/wishlist/' + b.dataset.rm, { method: 'DELETE' }); await C.loadWish(); C.route(); }));
};
