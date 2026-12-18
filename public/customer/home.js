// customer/home.js - home page: nearby restaurants, search, categories, filters
C.filters = { veg: '', meal: '', category: '', open: '', offers: '', free_delivery: '', rating4: '', sort: '', q: '' };

C.restaurantCard = (r) => `
  <a class="rcard ${r.is_open ? '' : 'closed'}" href="#/restaurant/${r.id}">
    <div class="pic">${r.image ? `<img src="${FE.esc(r.image)}" alt="" loading="lazy">` : r.emoji}
      ${r.offers && r.offers.length ? `<span class="tag">${FE.esc(r.offers[0].title)}</span>` : ''}
      ${!r.is_open ? '<span class="tag" style="background:#555">Closed</span>' : ''}</div>
    <div class="body">
      <div class="row between"><h3>${FE.esc(r.name)}</h3>${FE.ratingBadge(r.rating_avg, r.rating_count)}</div>
      <div class="muted small" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${FE.esc(r.cuisine)}</div>
      <div class="row between small muted mt-s"><span>⏱ ${r.eta_min} min${r.distance_km != null ? ' · ' + r.distance_km + ' km' : ''}</span>${r.price_for_one ? `<span>${FE.rupee(r.price_for_one)} for one</span>` : ''}</div>
      <div class="row gap-s mt-s wrap">${r.pure_veg ? '<span class="pill green">Pure Veg</span>' : ''}${r.free_delivery_above ? `<span class="pill blue">Free delivery ${FE.rupee(r.free_delivery_above)}+</span>` : ''}${r.dine_in ? '<span class="pill">Dine-in</span>' : ''}</div>
      ${r.matched_items && r.matched_items.length ? `<div class="small mt-s red">🍽 ${r.matched_items.map(FE.esc).join(', ')}</div>` : ''}
    </div>
  </a>`;

C.homePage = async (p, query, root) => {
  if (query.r) { /* QR code deep link handled in restaurant page */ }
  const [cats, ads] = await Promise.all([FE.api('/categories'), FE.api('/ads?placement=home')]);
  const F = C.filters;
  root.innerHTML = `
    <section class="hero"><h1>Hungry? Order from the best restaurants 🍽️</h1><p>Delivery, takeaway, dine-in & table booking in Hyderabad</p>
      <div class="searchbox"><input id="q" placeholder="Search for restaurants, biryani, pizza…" value="${FE.esc(F.q)}" autocomplete="off"><div class="suggest hidden" id="sg"></div></div></section>
    <div class="container">
      ${!C.loc ? `<div class="note row between wrap"><span>📍 Set your location to see restaurants that deliver to you.</span><button class="btn sm" id="setloc">Detect my location</button></div>` : ''}
      ${C.loc && !C.loc.serviceable ? `<div class="err">We are not available at <b>${FE.esc(C.loc.label)}</b> yet. We currently serve Hyderabad. <button class="link" id="chg">Change location</button></div>` : ''}
      ${ads.length ? `<div class="adrow">${ads.map((a) => `<div class="ad" style="background:linear-gradient(135deg,${a.color},${a.color}cc)" data-ad="${a.id}" data-r="${a.restaurant_id || ''}"><div><b>${FE.esc(a.title)}</b><span class="small">${FE.esc(a.subtitle)}</span></div><span class="emo">${a.emoji}</span></div>`).join('')}</div>` : ''}
      <h2>What would you like to eat?</h2>
      <div class="catrow">${cats.meals.map((m) => `<button class="cat ${F.meal === m.key ? 'on' : ''}" data-meal="${m.key}"><div class="circle">${m.emoji}</div><span>${m.name}</span></button>`).join('')}
        ${cats.foods.map((f) => `<button class="cat ${F.category === f.name ? 'on' : ''}" data-cat="${FE.esc(f.name)}"><div class="circle">${f.emoji}</div><span>${FE.esc(f.name)}</span></button>`).join('')}</div>
      <div class="filters" id="filters">
        <button class="chip ${F.veg === 'veg' ? 'on' : ''}" data-f="veg" data-v="veg"><span class="veg" style="vertical-align:-2px"></span> Veg</button>
        <button class="chip ${F.veg === 'nonveg' ? 'on' : ''}" data-f="veg" data-v="nonveg"><span class="veg non" style="vertical-align:-2px"></span> Non-Veg</button>
        <button class="chip ${F.veg === 'pure' ? 'on' : ''}" data-f="veg" data-v="pure">🌿 Pure Veg</button>
        <button class="chip ${F.rating4 ? 'on' : ''}" data-f="rating4" data-v="1">Rating 4.0+</button>
        <button class="chip ${F.offers ? 'on' : ''}" data-f="offers" data-v="1">% Offers</button>
        <button class="chip ${F.free_delivery ? 'on' : ''}" data-f="free_delivery" data-v="1">Free delivery</button>
        <button class="chip ${F.open ? 'on' : ''}" data-f="open" data-v="1">Open now</button>
        <select class="f" id="sort" style="width:auto;padding:6px 10px;border-radius:999px"><option value="">Sort: Relevance</option>${[['distance', 'Nearest'], ['rating', 'Rating'], ['time', 'Delivery time'], ['cost', 'Cost: low to high']].map(([v, l]) => `<option value="${v}" ${F.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        ${Object.entries(F).some(([k, v]) => k !== 'q' && v) ? '<button class="link" id="clear">Clear filters</button>' : ''}
      </div>
      <div id="dishes"></div>
      <h2 id="rtitle">Restaurants near you</h2>
      <div class="cards" id="list"><div class="spinner"></div></div>
    </div>`;

  const list = FE.$('#list');
  const load = async () => {
    const qs = new URLSearchParams({ ...(C.loc ? { lat: C.loc.lat, lng: C.loc.lng } : {}) });
    for (const [k, v] of Object.entries(F)) if (v) qs.set(k, v);
    try {
      const rows = await FE.api('/restaurants?' + qs);
      FE.$('#rtitle').textContent = `${rows.length} restaurant${rows.length === 1 ? '' : 's'} ${C.loc ? 'deliver to you' : 'found'}`;
      list.innerHTML = rows.length ? rows.map(C.restaurantCard).join('') : '<div class="empty" style="grid-column:1/-1"><div class="emo">😕</div>No restaurants match your filters.</div>';
    } catch (e) { list.innerHTML = `<div class="err">${FE.esc(e.message)}</div>`; }
    // matching dishes when searching or browsing a category
    const dishBox = FE.$('#dishes');
    if (F.q || F.meal || F.category) {
      const dq = new URLSearchParams({ ...(C.loc ? { lat: C.loc.lat, lng: C.loc.lng } : {}) });
      if (F.q || F.category) dq.set('q', F.q || F.category);
      if (F.meal) dq.set('meal', F.meal);
      if (F.veg === 'veg' || F.veg === 'pure') dq.set('veg', 'veg'); else if (F.veg === 'nonveg') dq.set('veg', 'nonveg');
      const dishes = await FE.api('/dishes?' + dq).catch(() => []);
      dishBox.innerHTML = dishes.length ? `<h2>Dishes you may like</h2><div class="adrow">${dishes.slice(0, 12).map((d) => `<a class="panel" style="flex:none;width:210px" href="#/restaurant/${d.restaurant_id}">
        <div class="row">${FE.veg(d.veg)}<b>${FE.esc(d.name)}</b></div><div class="muted small">${d.restaurant_emoji} ${FE.esc(d.restaurant_name)}</div><div class="bold mt-s">${FE.rupee(d.price)}</div></a>`).join('')}</div>` : '';
    } else dishBox.innerHTML = '';
  };
  load();

  FE.$('#filters').onclick = (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) { if (e.target.id === 'clear') { Object.keys(F).forEach((k) => { if (k !== 'q') F[k] = ''; }); C.route(); } return; }
    F[b.dataset.f] = F[b.dataset.f] === b.dataset.v ? '' : b.dataset.v; C.route();
  };
  FE.$('#sort').onchange = (e) => { F.sort = e.target.value; load(); };
  root.querySelectorAll('[data-meal]').forEach((b) => (b.onclick = () => { F.meal = F.meal === b.dataset.meal ? '' : b.dataset.meal; F.category = ''; C.route(); }));
  root.querySelectorAll('[data-cat]').forEach((b) => (b.onclick = () => { F.category = F.category === b.dataset.cat ? '' : b.dataset.cat; F.meal = ''; C.route(); }));
  root.querySelectorAll('[data-ad]').forEach((a) => (a.onclick = () => { FE.api(`/ads/${a.dataset.ad}/click`, { method: 'POST' }).catch(() => { }); location.hash = a.dataset.r ? '#/restaurant/' + a.dataset.r : '#/membership'; }));
  const sl = FE.$('#setloc'); if (sl) sl.onclick = () => C.pickLocation();
  const cg = FE.$('#chg'); if (cg) cg.onclick = () => C.pickLocation();

  // search with suggestions
  const q = FE.$('#q'), sg = FE.$('#sg');
  const suggest = FE.debounce(async () => {
    const v = q.value.trim();
    if (v.length < 3) return sg.classList.add('hidden');
    const d = await FE.api('/search?q=' + encodeURIComponent(v)).catch(() => null);
    if (!d || (!d.restaurants.length && !d.dishes.length)) return sg.classList.add('hidden');
    sg.innerHTML = d.restaurants.map((r) => `<a href="#/restaurant/${r.id}">${r.emoji} <b>${FE.esc(r.name)}</b> <span class="muted small">${FE.esc(r.cuisine)}</span></a>`).join('')
      + d.dishes.map((x) => `<a href="#/restaurant/${x.restaurant_id}">🍽 ${FE.esc(x.name)} <span class="muted small">at ${FE.esc(x.restaurant_name)}</span></a>`).join('');
    sg.classList.remove('hidden');
  }, 250);
  q.oninput = suggest;
  q.onkeydown = (e) => { if (e.key === 'Enter') { F.q = q.value.trim(); sg.classList.add('hidden'); load(); } };
  q.onblur = () => setTimeout(() => sg.classList.add('hidden'), 200);
  q.onchange = () => { F.q = q.value.trim(); load(); };
};
