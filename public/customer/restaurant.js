// customer/restaurant.js - restaurant page: menu, add-ons, wishlist, reviews, QR dine-in, table booking
C.restaurantPage = async (p, query, root) => {
  const r = await FE.api(`/restaurants/${p.id}?${C.locQuery()}`);
  if (FE.user) await C.loadWish();
  // QR code deep link: ?table=5 puts the cart into dine-in mode for this table
  if (query.table) {
    if (C.cart.rid && C.cart.rid !== r.id && C.cart.items.length) C.clearCart();
    C.cart.rid = r.id; C.cart.rname = r.name; C.cart.order_type = 'dine_in'; C.cart.table_no = parseInt(query.table, 10); C.saveCart();
    FE.toast(`🍽 Dine-in at ${r.name}, table ${query.table}`, 'ok');
  }
  const st = { veg: false, cat: '' };
  const inCart = (id) => (C.cart.rid === r.id ? C.cart.items.filter((i) => i.id === id).reduce((s, i) => s + i.qty, 0) : 0);

  const draw = () => {
    const items = r.items.filter((i) => (!st.veg || i.veg) && (!st.cat || i.category === st.cat));
    const cats = [...new Set(items.map((i) => i.category))];
    FE.$('#menu').innerHTML = cats.length ? cats.map((c) => `<h2 id="c-${FE.esc(c)}">${FE.esc(c)} <span class="muted small">(${items.filter((i) => i.category === c).length})</span></h2>` +
      items.filter((i) => i.category === c).map((i) => {
        const q = inCart(i.id);
        return `<div class="item ${i.available ? '' : 'off'}">
          <div class="grow"><div class="row gap-s">${FE.veg(i.veg)}${i.bestseller ? '<span class="pill amber">★ Bestseller</span>' : ''}</div>
            <div class="bold" style="font-size:1.02rem">${FE.esc(i.name)}</div><div class="bold">${FE.rupee(i.price)}</div>
            <div class="muted small mt-s">${FE.esc(i.description || '')}</div>
            ${i.addons.length ? '<div class="tiny muted mt-s">Customisable</div>' : ''}</div>
          <div class="thumb">${i.image ? `<img src="${FE.esc(i.image)}" alt="" loading="lazy">` : r.emoji}
            <button class="heart" data-wish="${i.id}" title="Save">${C.wish.has(i.id) ? '❤️' : '🤍'}</button></div>
          <div style="width:96px;text-align:center;align-self:center">
            ${!i.available ? '<span class="pill red">Unavailable</span>' : q ? `<div class="qty"><button data-dec="${i.id}">−</button><span>${q}</span><button data-add="${i.id}">+</button></div>` : `<button class="btn outline sm" data-add="${i.id}">ADD</button>`}</div>
        </div>`;
      }).join('')).join('') : '<div class="empty">No items match.</div>';
    const n = C.cartCount();
    let bar = FE.$('#cartbar');
    if (C.cart.rid === r.id && n) {
      if (!bar) { bar = document.createElement('div'); bar.id = 'cartbar'; bar.className = 'sticky-cart'; document.body.appendChild(bar); }
      bar.innerHTML = `<span>${n} item${n > 1 ? 's' : ''} | ${FE.rupee(C.cartTotal())}</span><a href="#/cart">View cart →</a>`;
    } else if (bar) bar.remove();
  };
  FE.onLeave(() => { const b = FE.$('#cartbar'); if (b) b.remove(); });

  const open = r.is_open;
  root.innerHTML = `<div class="container">
    <div class="panel row wrap" style="gap:18px">
      <div style="font-size:4rem">${r.image ? `<img src="${FE.esc(r.image)}" style="width:110px;height:110px;object-fit:cover;border-radius:14px">` : r.emoji}</div>
      <div class="grow"><h1>${FE.esc(r.name)}</h1><div class="muted">${FE.esc(r.cuisine)}</div><div class="muted small">📍 ${FE.esc(r.address)}${r.distance_km != null ? ` · ${r.distance_km} km away` : ''}</div>
        <div class="row gap-s wrap mt-s">${FE.ratingBadge(r.rating_avg, r.rating_count)}<span class="muted small">${r.rating_count} ratings</span><span class="pill ${open ? 'green' : 'red'}">${open ? 'Open' : 'Closed'}</span>
          <span class="muted small">⏱ ${r.eta_min} min</span>${r.pure_veg ? '<span class="pill green">Pure Veg</span>' : ''}</div></div>
      <div class="col" style="min-width:150px">${r.accepts_booking ? '<button class="btn outline" id="book">🪑 Book a table</button>' : ''}${r.fssai_no ? `<span class="tiny muted">FSSAI ${FE.esc(r.fssai_no)}</span>` : ''}</div>
    </div>
    ${!open ? '<div class="note">This restaurant is closed right now. You can still schedule an order for later at checkout.</div>' : ''}
    ${r.offers.length || r.free_delivery_above ? `<div class="offerbox">${r.offers.map((o) => `<span class="o">🏷 ${FE.esc(o.title)}${o.min_order ? ` · above ${FE.rupee(o.min_order)}` : ''}</span>`).join('')}${r.free_delivery_above ? `<span class="o">🛵 Free delivery above ${FE.rupee(r.free_delivery_above)}</span>` : ''}</div>` : ''}
    ${C.cart.order_type === 'dine_in' && C.cart.rid === r.id ? `<div class="ok-box">🍽 Dine-in mode · Table ${C.cart.table_no} <button class="link" id="exitdine">Switch to delivery</button></div>` : ''}
    <div class="row wrap between mt"><div class="chips"><button class="chip" id="vegonly"><span class="veg" style="vertical-align:-2px"></span> Veg only</button></div>
      <input class="f" id="msearch" placeholder="Search in menu" style="max-width:260px"></div>
    <div class="catnav" id="catnav">${r.categories.map((c) => `<button class="chip" data-cat="${FE.esc(c)}">${FE.esc(c)}</button>`).join('')}</div>
    <div id="menu"></div>
    <h2>Ratings & reviews</h2>
    <div class="panel">${r.reviews.length ? r.reviews.map((v) => `<div style="padding:8px 0;border-bottom:1px solid #f0f0f0"><div class="row between"><b>${FE.esc(v.name)}</b><span>${FE.stars(v.rating)}</span></div>
      <div class="small">${FE.esc(v.comment || '')}</div>${v.reply ? `<div class="small muted" style="margin:6px 0 0 14px;border-left:3px solid var(--red);padding-left:8px"><b>Restaurant:</b> ${FE.esc(v.reply)}</div>` : ''}<div class="tiny muted">${FE.day(v.created_at)}</div></div>`).join('') : '<div class="muted">No reviews yet. Order and be the first to review!</div>'}</div></div>`;
  draw();

  FE.$('#vegonly').onclick = (e) => { st.veg = !st.veg; e.currentTarget.classList.toggle('on', st.veg); draw(); };
  FE.$('#catnav').onclick = (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; const el = document.getElementById('c-' + b.dataset.cat); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  FE.$('#msearch').oninput = (e) => {
    const t = e.target.value.toLowerCase();
    FE.$$('#menu .item').forEach((el) => el.classList.toggle('hidden', t && !el.textContent.toLowerCase().includes(t)));
  };
  const bk = FE.$('#book'); if (bk) bk.onclick = () => C.bookTable(r);
  const xd = FE.$('#exitdine'); if (xd) xd.onclick = () => { C.cart.order_type = 'delivery'; C.cart.table_no = null; C.saveCart(); C.route(); };

  FE.$('#menu').onclick = async (e) => {
    const add = e.target.closest('[data-add]'), dec = e.target.closest('[data-dec]'), w = e.target.closest('[data-wish]');
    if (w) {
      if (!C.requireLogin()) return;
      const id = Number(w.dataset.wish);
      try {
        if (C.wish.has(id)) { await FE.api('/wishlist/' + id, { method: 'DELETE' }); C.wish.delete(id); } else { await FE.api('/wishlist', { method: 'POST', body: { item_id: id } }); C.wish.add(id); FE.toast('Saved to wishlist ❤️'); }
        draw();
      } catch (er) { FE.fail(er); }
      return;
    }
    if (add) {
      const item = r.items.find((i) => i.id === Number(add.dataset.add));
      if (item.addons.length && !(e.target.closest('.qty'))) {
        const m = FE.modal(`<h3>${FE.esc(item.name)}</h3><p class="muted small">Customise your order</p>
          ${item.addons.map((a) => `<label class="opt"><input type="checkbox" value="${a.id}"> <span class="grow">${FE.esc(a.name)}</span><b>+${FE.rupee(a.price)}</b></label>`).join('')}
          <label class="l">Cooking instructions (optional)</label><input class="f" id="inote" maxlength="140" placeholder="e.g. less spicy">
          <button class="btn block mt" id="addc">Add to cart</button>`);
        m.$('#addc').onclick = async () => {
          const chosen = m.$$('input[type=checkbox]:checked').map((c) => item.addons.find((a) => a.id === Number(c.value))).map((a) => ({ id: a.id, name: a.name, price: a.price }));
          if (await C.addToCart(r, item, chosen, m.$('#inote').value)) { m.close(); draw(); }
        };
        return;
      }
      // simple item, or "+" on an already added customisable item: add another plain / duplicate last line
      if (item.addons.length) { const last = [...C.cart.items].reverse().find((i) => i.id === item.id); C.changeQty(last.key, 1); draw(); return; }
      if (await C.addToCart(r, item)) draw();
    }
    if (dec) {
      const last = [...C.cart.items].reverse().find((i) => i.id === Number(dec.dataset.dec));
      if (last) { C.changeQty(last.key, -1); draw(); }
    }
  };
};

// Table booking (dine-in reservation)
C.bookTable = (r) => {
  if (!C.requireLogin()) return;
  const d = new Date(Date.now() + 2 * 3600000); d.setMinutes(0, 0, 0);
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const m = FE.modal(`<h3>Book a table at ${FE.esc(r.name)}</h3><div class="err hidden" id="be"></div>
    <label class="l">Date & time</label><input class="f" type="datetime-local" id="bt" value="${local}">
    <label class="l">Number of guests</label><select class="f" id="bg">${[1, 2, 3, 4, 5, 6, 8, 10].map((n) => `<option ${n === 2 ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label class="l">Special request (optional)</label><input class="f" id="bn" maxlength="200" placeholder="Birthday, window seat…">
    <button class="btn block mt" id="bgo">Request booking</button>`);
  m.$('#bgo').onclick = (e) => FE.busy(e.target, async () => {
    try {
      await FE.api('/bookings', { method: 'POST', body: { restaurant_id: r.id, booking_time: new Date(m.$('#bt').value).toISOString(), guests: m.$('#bg').value, note: m.$('#bn').value } });
      m.close(); FE.toast('Booking requested! The restaurant will confirm shortly.', 'ok'); location.hash = '#/bookings';
    } catch (er) { const x = m.$('#be'); x.textContent = er.message; x.classList.remove('hidden'); }
  });
};
