// common.js - tiny framework shared by all four apps (no build step, no dependencies except Leaflet for maps)
(function () {
  const FE = (window.FE = {});

  // ---------- helpers ----------
  FE.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  FE.rupee = (n) => '₹' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  FE.$ = (sel, root) => (root || document).querySelector(sel);
  FE.$$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
  // server times are UTC 'YYYY-MM-DD HH:MM:SS' -> show in the viewer's timezone (India)
  FE.date = (s, opt) => {
    if (!s) return '-';
    const d = new Date(String(s).replace(' ', 'T') + (String(s).length <= 10 ? '' : 'Z'));
    return d.toLocaleString('en-IN', opt || { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  };
  FE.day = (s) => FE.date(s, { day: 'numeric', month: 'short', year: 'numeric' });
  FE.ago = (s) => {
    const m = Math.round((Date.now() - new Date(String(s).replace(' ', 'T') + 'Z').getTime()) / 60000);
    return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' hr ago' : Math.round(m / 1440) + ' d ago';
  };
  FE.veg = (v) => `<span class="veg ${v ? '' : 'non'}" title="${v ? 'Veg' : 'Non-veg'}"></span>`;
  FE.stars = (n) => `<span class="stars">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`;
  FE.ratingBadge = (r, c) => (c ? `<span class="rating ${r < 3.5 ? 'low' : ''}">★ ${Number(r).toFixed(1)}</span>` : '<span class="rating none">New</span>');
  FE.pill = (st) => {
    const map = { placed: 'blue', accepted: 'purple', preparing: 'amber', ready: 'amber', picked_up: 'purple', delivered: 'green', completed: 'green', rejected: 'red', cancelled: 'red', pending: 'amber', approved: 'green',
      suspended: 'red', open: 'amber', in_progress: 'blue', resolved: 'green', processed: 'green', paid: 'green', confirmed: 'green', pending_payment: 'amber', high: 'red', medium: 'amber', low: 'blue', dismissed: '', actioned: 'green', not_submitted: '' };
    return `<span class="pill ${map[st] || ''}">${FE.esc(String(st).replace(/_/g, ' '))}</span>`;
  };
  FE.debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  FE.csvUrl = (path) => path + (path.includes('?') ? '&' : '?') + 'format=csv';

  // ---------- session ----------
  FE.init = (key) => {
    FE.key = key;
    try { FE.token = localStorage.getItem(key + '_token'); FE.user = JSON.parse(localStorage.getItem(key + '_user') || 'null'); } catch { FE.token = null; FE.user = null; }
  };
  FE.setSession = (token, user) => {
    FE.token = token; FE.user = user;
    try { localStorage.setItem(FE.key + '_token', token); localStorage.setItem(FE.key + '_user', JSON.stringify(user)); } catch { /* private mode */ }
  };
  FE.clearSession = () => {
    FE.token = null; FE.user = null;
    try { localStorage.removeItem(FE.key + '_token'); localStorage.removeItem(FE.key + '_user'); } catch { /* ignore */ }
  };
  FE.store = {
    get: (k, d) => { try { const v = localStorage.getItem(FE.key + '_' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(FE.key + '_' + k, JSON.stringify(v)); } catch { /* ignore */ } },
  };

  // ---------- api ----------
  FE.onUnauthorized = () => { };
  FE.api = async (path, opt = {}) => {
    const headers = {};
    if (FE.token) headers.Authorization = 'Bearer ' + FE.token;
    let body;
    if (opt.form) body = opt.form;
    else if (opt.body !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opt.body); }
    let res;
    try { res = await fetch('/api' + path, { method: opt.method || (body ? 'POST' : 'GET'), headers, body }); }
    catch { throw new Error('Cannot reach the server. Check your internet connection.'); }
    const isJson = (res.headers.get('content-type') || '').includes('json');
    const data = isJson ? await res.json() : await res.text();
    if (!res.ok) {
      if (res.status === 401 && FE.token) { FE.clearSession(); FE.onUnauthorized(); }
      const e = new Error((data && data.error) || 'Something went wrong'); e.status = res.status; throw e;
    }
    return data;
  };
  // download a protected file (csv / pdf) with the auth header
  FE.download = async (path, filename) => {
    const res = await fetch('/api' + path, { headers: { Authorization: 'Bearer ' + FE.token } });
    if (!res.ok) { let m = 'Download failed'; try { m = (await res.json()).error; } catch { /* ignore */ } throw new Error(m); }
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };

  // ---------- toast / modal ----------
  FE.toast = (msg, type) => {
    let box = FE.$('#toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const t = document.createElement('div');
    t.className = 'toast ' + (type || ''); t.textContent = msg; box.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  };
  FE.fail = (e) => FE.toast(e && e.message ? e.message : String(e), 'err');
  FE.modal = (html, opt = {}) => {
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `<div class="modal ${opt.wide ? 'wide' : ''}" role="dialog">${html}</div>`;
    const close = () => { ov.remove(); document.removeEventListener('keydown', esc); if (opt.onClose) opt.onClose(); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    ov.addEventListener('mousedown', (e) => { if (e.target === ov && !opt.sticky) close(); });
    document.addEventListener('keydown', esc);
    document.body.appendChild(ov);
    const el = ov.firstChild;
    FE.$$('[data-close]', el).forEach((b) => b.addEventListener('click', close));
    return { el, close, $: (s) => FE.$(s, el), $$: (s) => FE.$$(s, el) };
  };
  FE.confirm = (msg, yes = 'Yes', no = 'No') => new Promise((resolve) => {
    const m = FE.modal(`<p style="margin-bottom:16px">${FE.esc(msg)}</p><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>${no}</button><button class="btn" id="cy">${yes}</button></div>`, { onClose: () => resolve(false) });
    m.$('#cy').onclick = () => { resolve(true); m.el.parentNode.remove(); };
  });
  // Modal with a form. fields: [{name,label,type,value,options,placeholder,required}]. Resolves with object or null.
  FE.prompt = (title, fields, submit = 'Save') => new Promise((resolve) => {
    const f = fields.map((x) => {
      const id = 'pf_' + x.name;
      let input;
      if (x.type === 'select') input = `<select class="f" id="${id}">${x.options.map((o) => `<option value="${FE.esc(o.value ?? o)}" ${(o.value ?? o) == x.value ? 'selected' : ''}>${FE.esc(o.label ?? o)}</option>`).join('')}</select>`;
      else if (x.type === 'textarea') input = `<textarea class="f" id="${id}" rows="3" placeholder="${FE.esc(x.placeholder || '')}">${FE.esc(x.value || '')}</textarea>`;
      else if (x.type === 'checkbox') input = `<label class="row"><input type="checkbox" id="${id}" ${x.value ? 'checked' : ''}> ${FE.esc(x.label)}</label>`;
      else input = `<input class="f" id="${id}" type="${x.type || 'text'}" value="${FE.esc(x.value ?? '')}" placeholder="${FE.esc(x.placeholder || '')}" ${x.step ? `step="${x.step}"` : ''} ${x.min !== undefined ? `min="${x.min}"` : ''}>`;
      return x.type === 'checkbox' ? `<div class="mt-s">${input}</div>` : `<label class="l" for="${id}">${FE.esc(x.label)}</label>${input}`;
    }).join('');
    let done = false;
    const m = FE.modal(`<h3 class="mb">${FE.esc(title)}</h3><div class="err hidden" id="pe"></div>${f}<div class="row mt" style="justify-content:flex-end"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="ps">${FE.esc(submit)}</button></div>`,
      { onClose: () => { if (!done) resolve(null); } });
    m.$('#ps').onclick = () => {
      const out = {};
      for (const x of fields) { const el = m.$('#pf_' + x.name); out[x.name] = x.type === 'checkbox' ? el.checked : el.value; if (x.required && !String(out[x.name]).trim()) { const e = m.$('#pe'); e.textContent = `${x.label} is required`; e.classList.remove('hidden'); return; } }
      done = true; resolve(out); m.close();
    };
  });
  FE.busy = async (btn, fn) => {
    const t = btn && btn.textContent;
    if (btn) { btn.disabled = true; }
    try { return await fn(); } catch (e) { FE.fail(e); } finally { if (btn) { btn.disabled = false; btn.textContent = t; } }
  };

  // ---------- router ----------
  // routes: { '/': fn, '/restaurant/:id': fn(params, query) }. fn returns html string or writes to root itself.
  FE.cleanups = [];
  FE.onLeave = (fn) => FE.cleanups.push(fn);
  FE.startRouter = (root, routes, notFound) => {
    const compiled = Object.entries(routes).map(([p, fn]) => ({ keys: [...p.matchAll(/:(\w+)/g)].map((m) => m[1]), re: new RegExp('^' + p.replace(/:\w+/g, '([^/]+)') + '$'), fn }));
    const go = async () => {
      FE.cleanups.splice(0).forEach((f) => { try { f(); } catch { /* ignore */ } });
      const raw = location.hash.slice(1) || '/';
      const [path, qs] = raw.split('?');
      const query = Object.fromEntries(new URLSearchParams(qs || ''));
      for (const r of compiled) {
        const m = r.re.exec(path);
        if (!m) continue;
        const params = {}; r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
        root.innerHTML = '<div class="spinner"></div>';
        window.scrollTo(0, 0);
        try { const out = await r.fn(params, query, root); if (typeof out === 'string') root.innerHTML = out; }
        catch (e) { root.innerHTML = `<div class="container"><div class="empty"><div class="emo">⚠️</div><p>${FE.esc(e.message)}</p><br><button class="btn" onclick="location.reload()">Retry</button></div></div>`; }
        if (FE.afterRoute) FE.afterRoute(path);
        return;
      }
      root.innerHTML = notFound || '<div class="container"><div class="empty"><div class="emo">🤷</div>Page not found</div></div>';
    };
    window.addEventListener('hashchange', go);
    go();
    return go;
  };
  // Re-run polling callbacks only while the user stays on the same page
  FE.poll = (fn, ms) => { const id = setInterval(() => { if (!document.hidden) fn().catch(() => { }); }, ms); FE.onLeave(() => clearInterval(id)); };

  // ---------- notifications bell ----------
  FE.notifications = (mount, { onOpen } = {}) => {
    const wrap = document.createElement('span');
    wrap.style.position = 'relative'; wrap.innerHTML = '<button class="nl" style="background:none;border:none;padding:6px 10px;font-size:1.1rem" title="Notifications">🔔<span class="dot hidden" id="nb"></span></button><div class="notifs hidden" id="np"></div>';
    mount.appendChild(wrap);
    const btn = wrap.firstChild, panel = wrap.lastChild, badge = FE.$('#nb', wrap);
    let last = 0, first = true;
    const load = async () => {
      if (!FE.token) return;
      const d = await FE.api('/notifications');
      badge.textContent = d.unread; badge.classList.toggle('hidden', !d.unread);
      const maxId = d.items.length ? d.items[0].id : 0;
      if (!first && maxId > last && d.items[0] && !d.items[0].is_read) { FE.toast('🔔 ' + d.items[0].title); if (onOpen) onOpen(d.items[0]); }
      last = Math.max(last, maxId); first = false;
      panel.innerHTML = d.items.length ? d.items.map((n) => `<div class="n ${n.is_read ? '' : 'unread'}"><b>${FE.esc(n.title)}</b><div class="muted small">${FE.esc(n.body)}</div><div class="muted tiny">${FE.ago(n.created_at)}</div></div>`).join('') : '<div class="n muted">No notifications yet</div>';
    };
    btn.onclick = async (e) => {
      e.stopPropagation();
      panel.classList.toggle('hidden');
      if (!panel.classList.contains('hidden')) { await load().catch(() => { }); await FE.api('/notifications/read', { method: 'POST' }).catch(() => { }); badge.classList.add('hidden'); }
    };
    document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) panel.classList.add('hidden'); });
    load().catch(() => { });
    const id = setInterval(() => { if (!document.hidden) load().catch(() => { }); }, 8000);
    return { reload: load, stop: () => { clearInterval(id); wrap.remove(); } };
  };

  // ---------- location / maps ----------
  FE.getLocation = () => new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('GPS is not supported on this device'));
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject(new Error(e.code === 1 ? 'Location permission denied. Please allow location access or choose your area manually.' : 'Could not get your location. Please try again.')),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  });
  FE.leafletReady = null;
  FE.loadLeaflet = () => {
    if (window.L) return Promise.resolve(window.L);
    if (FE.leafletReady) return FE.leafletReady;
    FE.leafletReady = new Promise((resolve, reject) => {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.appendChild(css);
      const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
      s.onload = () => resolve(window.L); s.onerror = () => reject(new Error('Map could not be loaded')); document.head.appendChild(s);
    });
    return FE.leafletReady;
  };
  FE.emojiIcon = (L, emoji) => L.divIcon({ html: `<div style="font-size:26px;line-height:26px;text-shadow:0 1px 4px #0006">${emoji}</div>`, className: '', iconSize: [28, 28], iconAnchor: [14, 24] });
  FE.navLink = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=two-wheeler`;

  // ---------- misc ----------
  FE.printHtml = (html, title) => {
    const w = window.open('', '_blank', 'width=420,height=640');
    if (!w) return FE.toast('Allow pop-ups to print', 'err');
    w.document.write(`<html><head><title>${FE.esc(title)}</title><style>body{font-family:monospace;padding:12px;font-size:14px}h2{margin:0 0 6px}hr{border:0;border-top:1px dashed #000}li{margin:3px 0}</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  };
  FE.table = (cols, rows, opt = {}) => rows.length
    ? `<div class="tablewrap"><table class="t"><thead><tr>${cols.map((c) => `<th class="${c.num ? 'num' : ''}">${FE.esc(c.h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr>${cols.map((c) => `<td class="${c.num ? 'num' : ''}">${c.f ? c.f(r, i) : FE.esc(r[c.k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
    : `<div class="empty">${opt.empty || 'Nothing to show'}</div>`;
  FE.bars = (data, valKey, labelKey, fmt) => {
    const max = Math.max(1, ...data.map((d) => d[valKey]));
    return `<div class="bars">${data.map((d) => `<div style="height:${Math.max(2, (d[valKey] / max) * 100)}%" data-t="${FE.esc(d[labelKey])}: ${FE.esc(fmt ? fmt(d[valKey]) : d[valKey])}"></div>`).join('')}</div>`;
  };
  FE.fileForm = (inputs) => { const f = new FormData(); for (const [k, el] of Object.entries(inputs)) { if (el && el.files && el.files[0]) f.append(k, el.files[0]); else if (typeof el === 'string') f.append(k, el); } return f; };
})();
