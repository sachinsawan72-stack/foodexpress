// customer/cart.js - cart, bill, coupons, wallet, loyalty, schedule, payment
C.cartState = { coupon: '', use_wallet: false, use_points: false, method: 'upi', schedule: false, schedule_at: '', address: FE.store.get('address', ''), instructions: '' };

C.cartPage = async (p, query, root) => {
  const S = C.cartState;
  if (!C.cart.items.length) {
    return `<div class="container"><div class="empty"><div class="emo">🛒</div><h2>Your cart is empty</h2><p>Add something tasty from a restaurant.</p><br><a class="btn" href="#/">Browse restaurants</a></div></div>`;
  }
  const publicCoupons = await FE.api('/coupons/public').catch(() => []);
  let wallet = { balance: 0, points: 0, point_value: 0.5 };
  if (FE.user) wallet = await FE.api('/wallet').catch(() => wallet);
  if (!S.address && FE.user && C.loc) S.address = '';

  root.innerHTML = `<div class="container"><h1>Checkout</h1><p class="muted mb">From <b>${FE.esc(C.cart.rname)}</b></p>
    <div class="cartwrap">
      <div>
        <div class="panel"><div class="segment" id="otype">
          <button data-t="delivery">🛵 Delivery</button><button data-t="takeaway">🛍 Takeaway</button><button data-t="dine_in">🍽 Dine-in</button></div>
          <div id="otypebody"></div></div>
        <div class="panel"><h3 class="mb">Your items</h3><div id="lines"></div>
          <label class="l">Special instructions for the restaurant</label><input class="f" id="instr" maxlength="200" placeholder="Optional" value="${FE.esc(S.instructions)}"></div>
        <div class="panel"><h3 class="mb">Schedule order</h3>
          <label class="row"><input type="checkbox" id="sch" ${S.schedule ? 'checked' : ''}> Deliver / prepare later</label><div id="schbody"></div></div>
        <div class="panel"><h3 class="mb">Payment method</h3><div id="pay"></div></div>
      </div>
      <div>
        <div class="panel"><h3 class="mb">Coupons & savings</h3>
          <div class="row"><input class="f" id="cpn" placeholder="Enter coupon code" value="${FE.esc(S.coupon)}" style="text-transform:uppercase"><button class="btn sm" id="capply">Apply</button></div>
          <div id="cmsg"></div>
          <div class="chips mt-s">${publicCoupons.slice(0, 6).map((c) => `<button class="chip" data-cp="${c.code}" title="${FE.esc(c.description)}">${c.code}</button>`).join('')}</div>
          <div class="divider"></div>
          <label class="row"><input type="checkbox" id="upts" ${S.use_points ? 'checked' : ''} ${wallet.points ? '' : 'disabled'}> Use loyalty points <span class="muted small">(${wallet.points} pts = ${FE.rupee(wallet.points * wallet.point_value)})</span></label>
          <label class="row mt-s"><input type="checkbox" id="uwal" ${S.use_wallet ? 'checked' : ''} ${wallet.balance > 0 ? '' : 'disabled'}> Pay from wallet <span class="muted small">(${FE.rupee(wallet.balance)})</span></label></div>
        <div class="panel bill"><h3 class="mb">Bill details</h3><div id="bill"><div class="spinner"></div></div>
          <div class="err hidden" id="perr"></div>
          <button class="btn block mt" id="place">Place order</button></div>
      </div>
    </div></div>`;

  let quote = null, pending = null;
  const addrBox = () => `<label class="l">Delivery address</label><textarea class="f" id="addr" rows="2" placeholder="Flat / house no, building, street, landmark">${FE.esc(S.address)}</textarea>
    <div class="small muted mt-s">📍 Delivering to: <b>${C.loc ? FE.esc(C.loc.label) : 'not set'}</b> <button class="link" id="chgloc">${C.loc ? 'Change' : 'Set location'}</button></div>`;
  const drawType = () => {
    FE.$$('#otype button').forEach((b) => b.classList.toggle('on', b.dataset.t === C.cart.order_type));
    const t = C.cart.order_type, body = FE.$('#otypebody');
    if (t === 'delivery') body.innerHTML = addrBox();
    else if (t === 'takeaway') body.innerHTML = '<div class="small muted">Pick up your order from the restaurant. You will get a pickup code once it is placed. No delivery fee.</div>';
    else body.innerHTML = `<label class="l">Table number</label><input class="f" type="number" id="tbl" min="1" placeholder="Scan the QR on your table or enter number" value="${C.cart.table_no || ''}"><div class="small muted mt-s">Tip: scan the QR code on your table to fill this automatically.</div>`;
    const ch = FE.$('#chgloc'); if (ch) ch.onclick = () => C.pickLocation();
    const a = FE.$('#addr'); if (a) a.oninput = () => { S.address = a.value; FE.store.set('address', S.address); };
    const tb = FE.$('#tbl'); if (tb) tb.onchange = () => { C.cart.table_no = parseInt(tb.value, 10) || null; C.saveCart(); requote(); };
  };
  const drawLines = () => {
    FE.$('#lines').innerHTML = C.cart.items.map((i) => `<div class="line"><div class="row gap-s">${FE.veg(i.veg)}<div><div>${FE.esc(i.name)}</div>${i.addons.length ? `<div class="tiny muted">+ ${i.addons.map((a) => FE.esc(a.name)).join(', ')}</div>` : ''}</div></div>
      <div class="row"><div class="qty"><button data-q="${i.key}" data-d="-1">−</button><span>${i.qty}</span><button data-q="${i.key}" data-d="1">+</button></div><b style="min-width:64px;text-align:right">${FE.rupee(i.qty * (i.price + i.addons.reduce((s, a) => s + a.price, 0)))}</b></div></div>`).join('');
  };
  const drawSchedule = () => {
    const box = FE.$('#schbody');
    if (!S.schedule) { box.innerHTML = ''; return; }
    const d = new Date(Date.now() + 90 * 60000); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
    if (!S.schedule_at) S.schedule_at = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    box.innerHTML = `<input class="f mt-s" type="datetime-local" id="schat" value="${S.schedule_at}"><div class="tiny muted mt-s">At least 30 minutes from now, up to 3 days ahead.</div>`;
    FE.$('#schat').onchange = (e) => { S.schedule_at = e.target.value; requote(); };
  };
  const drawPay = () => {
    const full = quote && quote.payable <= 0;
    const opts = [['upi', '📱', 'UPI', 'Google Pay, PhonePe, Paytm…'], ['card', '💳', 'Credit / Debit card', 'Visa, Mastercard, RuPay'], ['netbanking', '🏦', 'Net banking', 'All major banks'], ['cod', '💵', 'Cash on delivery', 'Pay when you receive']];
    FE.$('#pay').innerHTML = full ? '<div class="ok-box">Fully paid using wallet / points. No payment needed 🎉</div>'
      : opts.filter((o) => !(o[0] === 'cod' && C.cart.order_type === 'dine_in' && false)).map((o) => `<label class="opt ${S.method === o[0] ? 'on' : ''}"><input type="radio" name="pm" value="${o[0]}" ${S.method === o[0] ? 'checked' : ''}><span style="font-size:1.4rem">${o[1]}</span><div><b>${o[2]}</b><div class="tiny muted">${o[3]}</div></div></label>`).join('');
    FE.$$('input[name=pm]').forEach((i) => (i.onchange = () => { S.method = i.value; drawPay(); }));
  };
  const payload = () => ({
    restaurant_id: C.cart.rid, order_type: C.cart.order_type, table_no: C.cart.table_no, lat: C.loc ? C.loc.lat : null, lng: C.loc ? C.loc.lng : null,
    items: C.cart.items.map((i) => ({ id: i.id, qty: i.qty, addons: i.addons.map((a) => a.id), note: i.note })),
    coupon_code: S.coupon || undefined, use_wallet: S.use_wallet, use_points: S.use_points, scheduled_for: S.schedule && S.schedule_at ? new Date(S.schedule_at).toISOString() : undefined,
    address: S.address, payment_method: S.method, special_instructions: S.instructions,
  });
  const drawBill = () => {
    const b = FE.$('#bill'), q = quote;
    if (!q) return;
    const L = (a, v, cls = '') => `<div class="line ${cls}"><span>${a}</span><span>${v}</span></div>`;
    b.innerHTML = L('Item total', FE.rupee(q.subtotal))
      + (q.offer_discount ? L(`🏷 ${FE.esc(q.offer_title)}`, `<span class="green">− ${FE.rupee(q.offer_discount)}</span>`) : '')
      + L('GST', FE.rupee(q.gst))
      + (q.order_type === 'delivery' ? L(`Delivery (${q.distance_km} km)`, q.delivery_fee === 0 && q.delivery_fee_raw ? `<s class="muted">${FE.rupee(q.delivery_fee_raw)}</s> <span class="green">FREE</span>` : FE.rupee(q.delivery_fee)) : '')
      + (q.delivery_waived_reason ? `<div class="tiny green" style="text-align:right">${FE.esc(q.delivery_waived_reason)}</div>` : '')
      + (q.platform_fee ? L('Platform fee', FE.rupee(q.platform_fee)) : (q.member ? L('Platform fee', '<span class="green">FREE (Gold)</span>') : ''))
      + (q.coupon && q.coupon.type !== 'free_delivery' ? L(`Coupon ${q.coupon.code}`, `<span class="green">− ${FE.rupee(q.coupon_discount)}</span>`) : '')
      + (q.loyalty_discount ? L(`Loyalty points (${q.loyalty_points_used})`, `<span class="green">− ${FE.rupee(q.loyalty_discount)}</span>`) : '')
      + L('Grand total', FE.rupee(q.total), 'total')
      + (q.wallet_used ? L('Paid from wallet', `− ${FE.rupee(q.wallet_used)}`) + L('To pay', `<b>${FE.rupee(q.payable)}</b>`) : '')
      + (q.savings > 0 ? `<div class="ok-box center mt-s">🎉 You save ${FE.rupee(q.savings)} on this order</div>` : '')
      + (q.free_delivery_hint ? `<div class="note">Add items worth ${FE.rupee(q.free_delivery_hint.remaining)} more for free delivery</div>` : '')
      + `<div class="tiny muted mt-s">Estimated time: ${q.eta_min} min${q.scheduled_for ? ' (scheduled)' : ''}</div>`;
    const cm = FE.$('#cmsg');
    cm.innerHTML = q.coupon_error ? `<div class="err">${FE.esc(q.coupon_error)}</div>` : q.coupon ? `<div class="ok-box">✅ ${FE.esc(q.coupon.code)} applied – ${FE.esc(q.coupon.description)} <button class="link" id="crm">Remove</button></div>` : '';
    const rm = FE.$('#crm'); if (rm) rm.onclick = () => { S.coupon = ''; FE.$('#cpn').value = ''; requote(); };
    FE.$('#place').textContent = q.payable <= 0 ? 'Place order' : S.method === 'cod' ? `Place order · ${FE.rupee(q.payable)} (COD)` : `Pay ${FE.rupee(q.payable)} & place order`;
  };
  const requote = async () => {
    const pe = FE.$('#perr'); pe.classList.add('hidden');
    try {
      quote = await FE.api('/cart/quote', { method: 'POST', body: payload() });
      if (quote.payable <= 0) S.method = 'wallet'; else if (S.method === 'wallet') S.method = 'upi';
      drawBill(); drawPay(); FE.$('#place').disabled = false;
    } catch (e) {
      if (e.status === 401) { FE.$('#bill').innerHTML = '<div class="muted">Login to see the final bill.</div>'; quote = null; FE.$('#place').disabled = false; return; }
      FE.$('#bill').innerHTML = `<div class="err">${FE.esc(e.message)}</div>`; quote = null; FE.$('#place').disabled = true;
    }
  };
  // A quote needs a logged-in user (coupons / wallet are per user). Show a preview for guests.
  if (!FE.user) {
    FE.$('#bill').innerHTML = `<div class="line"><span>Item total</span><span>${FE.rupee(C.cartTotal())}</span></div><div class="note">Login to see taxes, delivery fee and apply coupons.</div>`;
    FE.$('#pay').innerHTML = '<div class="muted small">Choose payment after login.</div>'; FE.$('#place').textContent = 'Login to place order';
  }

  drawType(); drawLines(); drawSchedule(); drawPay(); if (FE.user) requote();
  FE.$('#otype').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; C.cart.order_type = b.dataset.t; C.saveCart(); drawType(); if (S.schedule && b.dataset.t === 'dine_in') { S.schedule = false; FE.$('#sch').checked = false; drawSchedule(); } if (FE.user) requote(); };
  FE.$('#lines').onclick = (e) => { const b = e.target.closest('[data-q]'); if (!b) return; C.changeQty(b.dataset.q, Number(b.dataset.d)); if (!C.cart.items.length) return C.route(); drawLines(); if (FE.user) requote(); };
  FE.$('#instr').oninput = (e) => { S.instructions = e.target.value; };
  FE.$('#sch').onchange = (e) => { S.schedule = e.target.checked; drawSchedule(); if (FE.user) requote(); };
  FE.$('#capply').onclick = () => { S.coupon = FE.$('#cpn').value.trim().toUpperCase(); if (!FE.user) return C.requireLogin(); requote(); };
  FE.$$('[data-cp]').forEach((b) => (b.onclick = () => { if (!FE.user) return C.requireLogin(); S.coupon = b.dataset.cp; FE.$('#cpn').value = S.coupon; requote(); }));
  FE.$('#upts').onchange = (e) => { S.use_points = e.target.checked; requote(); };
  FE.$('#uwal').onchange = (e) => { S.use_wallet = e.target.checked; requote(); };

  FE.$('#place').onclick = (ev) => FE.busy(ev.target, async () => {
    if (!C.requireLogin()) return;
    const pe = FE.$('#perr');
    pe.classList.add('hidden');
    try {
      if (C.cart.order_type === 'delivery' && (!C.loc || !C.loc.serviceable)) throw new Error('Please set a valid delivery location in Hyderabad');
      const res = await FE.api('/orders', { method: 'POST', body: payload() });
      if (res.requires_payment) { pending = res; await C.paymentModal(res, S.method); return; }
      C.orderDone(res.id);
    } catch (e) { pe.textContent = e.message; pe.classList.remove('hidden'); }
  });
};

C.orderDone = (id) => {
  C.clearCart(); C.cartState.coupon = ''; C.cartState.use_wallet = false; C.cartState.use_points = false;
  FE.toast('Order placed successfully! 🎉', 'ok');
  location.hash = '#/order/' + id;
};

// Payment popup (demo gateway). Test: UPI success@upi | Card 4111 1111 1111 1111 | fail@upi / 4000 0000 0000 0002 to see failures
C.paymentModal = (order, method) => new Promise((resolve) => {
  const banks = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank', 'Punjab National Bank'];
  const bodies = {
    upi: '<label class="l">UPI ID</label><input class="f" id="upi" placeholder="yourname@upi" value="success@upi"><div class="tiny muted mt-s">Demo: any valid UPI ID works. Use fail@upi to test a failed payment.</div>',
    card: '<label class="l">Card number</label><input class="f" id="cn" inputmode="numeric" maxlength="19" value="4111 1111 1111 1111"><div class="grid2"><div><label class="l">Expiry (MM/YY)</label><input class="f" id="ce" value="12/30" maxlength="5"></div><div><label class="l">CVV</label><input class="f" id="cc" type="password" maxlength="4" value="123"></div></div><div class="tiny muted mt-s">Demo card: 4111 1111 1111 1111. Use 4000 0000 0000 0002 to test a decline.</div>',
    netbanking: `<label class="l">Select bank</label><select class="f" id="nb">${banks.map((b) => `<option>${b}</option>`).join('')}</select>`,
  };
  const m = FE.modal(`<div class="row between"><h3>Complete payment</h3><b>${FE.rupee(order.payable)}</b></div>
    <div class="segment mt"><button data-m="upi">UPI</button><button data-m="card">Card</button><button data-m="netbanking">Net banking</button></div>
    <div class="err hidden" id="pyerr"></div><div id="pybody"></div>
    <button class="btn block mt" id="paygo">Pay ${FE.rupee(order.payable)}</button>
    <button class="btn ghost block mt-s" id="paycancel">Cancel order</button>
    <div class="tiny muted center mt-s">🔒 Demo payment gateway. No real money is charged.</div>`, { sticky: true });
  let cur = ['upi', 'card', 'netbanking'].includes(method) ? method : 'upi';
  const draw = () => { m.$$('[data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === cur)); m.$('#pybody').innerHTML = bodies[cur]; };
  draw();
  m.$$('[data-m]').forEach((b) => (b.onclick = () => { cur = b.dataset.m; draw(); }));
  m.$('#paygo').onclick = async (e) => {
    const err = m.$('#pyerr'); err.classList.add('hidden'); e.target.disabled = true; e.target.textContent = 'Processing…';
    try {
      const body = { method: cur, upi_id: m.$('#upi') && m.$('#upi').value, card_number: m.$('#cn') && m.$('#cn').value, card_expiry: m.$('#ce') && m.$('#ce').value, card_cvv: m.$('#cc') && m.$('#cc').value, bank: m.$('#nb') && m.$('#nb').value };
      await FE.api(`/orders/${order.id}/pay`, { method: 'POST', body });
      m.close(); C.orderDone(order.id); resolve(true);
    } catch (er) { err.textContent = er.message + ' You can retry or choose another method.'; err.classList.remove('hidden'); e.target.disabled = false; e.target.textContent = `Pay ${FE.rupee(order.payable)}`; }
  };
  m.$('#paycancel').onclick = async () => {
    try { await FE.api(`/orders/${order.id}/cancel`, { method: 'POST', body: { reason: 'Payment cancelled' } }); } catch { /* ignore */ }
    m.close(); FE.toast('Order cancelled'); resolve(false);
  };
});
