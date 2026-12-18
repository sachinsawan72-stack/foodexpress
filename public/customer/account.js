// customer/account.js - login (OTP / Google / password), profile, wallet, loyalty, membership, offers, support, bookings
C.loginPage = async (p, q, root) => {
  if (FE.user) { location.hash = '#/'; return ''; }
  const cfg = await FE.api('/auth/config').catch(() => ({}));
  let phone = '', mode = 'otp';
  const draw = () => {
    root.innerHTML = `<div class="container"><div class="panel" style="max-width:420px;margin:24px auto">
      <h1>Login or Sign up</h1><p class="muted mb">Enter your mobile number to continue</p>
      <div class="err hidden" id="le"></div><div id="lbody"></div>
      <div class="divider"></div><div id="gbox" class="center"></div>
      <div class="center mt"><button class="link small" id="swm">${mode === 'otp' ? 'Login with email / password instead' : 'Login with mobile OTP instead'}</button></div>
      ${cfg.demoMode ? '<div class="note">Demo mode: the OTP is shown on screen (no real SMS is sent). Demo customer: <b>9000000001</b> / password <b>demo123</b></div>' : ''}</div></div>`;
    const err = (t) => { const e = FE.$('#le'); e.textContent = t || ''; e.classList.toggle('hidden', !t); };
    const body = FE.$('#lbody');
    FE.$('#swm').onclick = () => { mode = mode === 'otp' ? 'pass' : 'otp'; draw(); };
    if (mode === 'pass') {
      body.innerHTML = '<label class="l">Email or mobile</label><input class="f" id="id" autocomplete="username"><label class="l">Password</label><input class="f" id="pw" type="password" autocomplete="current-password"><button class="btn block mt" id="go">Login</button>';
      FE.$('#go').onclick = (e) => FE.busy(e.target, async () => { try { C.afterLogin(await FE.api('/auth/login', { method: 'POST', body: { identifier: FE.$('#id').value, password: FE.$('#pw').value } })); } catch (er) { err(er.message); } });
    } else {
      const step1 = () => {
        body.innerHTML = '<label class="l">Mobile number</label><div class="row"><span class="chip">+91</span><input class="f" id="ph" inputmode="numeric" maxlength="10" placeholder="10-digit mobile number" autofocus></div><button class="btn block mt" id="send">Send OTP</button>';
        FE.$('#send').onclick = (e) => FE.busy(e.target, async () => {
          err('');
          try { const d = await FE.api('/auth/otp/send', { method: 'POST', body: { phone: FE.$('#ph').value } }); phone = d.phone; step2(d.dev_otp); } catch (er) { err(er.message); }
        });
        FE.$('#ph').onkeydown = (e) => { if (e.key === 'Enter') FE.$('#send').click(); };
      };
      const step2 = (dev) => {
        body.innerHTML = `<div class="small muted mb">OTP sent to +91 ${phone} <button class="link" id="chg">Change</button></div>
          ${dev ? `<div class="ok-box">Demo OTP: <b style="letter-spacing:.2em">${dev}</b></div>` : ''}
          <label class="l">Enter 6-digit OTP</label><input class="f" id="otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" value="${dev || ''}">
          <label class="l">Your name (new users)</label><input class="f" id="nm" placeholder="Optional for existing users">
          <button class="btn block mt" id="vf">Verify & continue</button><div class="center mt-s"><button class="link small" id="rs">Resend OTP</button></div>`;
        FE.$('#chg').onclick = step1;
        FE.$('#rs').onclick = (e) => FE.busy(e.target, async () => { try { const d = await FE.api('/auth/otp/send', { method: 'POST', body: { phone } }); FE.toast('OTP resent', 'ok'); step2(d.dev_otp); } catch (er) { err(er.message); } });
        FE.$('#vf').onclick = (e) => FE.busy(e.target, async () => { err(''); try { C.afterLogin(await FE.api('/auth/otp/verify', { method: 'POST', body: { phone, otp: FE.$('#otp').value, name: FE.$('#nm').value } })); } catch (er) { err(er.message); } });
      };
      step1();
    }
    // Google login
    const g = FE.$('#gbox');
    if (cfg.googleClientId) {
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => { google.accounts.id.initialize({ client_id: cfg.googleClientId, callback: async (r) => { try { C.afterLogin(await FE.api('/auth/google', { method: 'POST', body: { id_token: r.credential } })); } catch (er) { err(er.message); } } }); google.accounts.id.renderButton(g, { theme: 'outline', size: 'large', width: 300 }); };
      document.head.appendChild(s);
    } else {
      g.innerHTML = '<button class="btn ghost block" id="gl"><b style="color:#4285f4">G</b> Continue with Google (demo)</button>';
      FE.$('#gl').onclick = async () => {
        const v = await FE.prompt('Google sign-in (demo)', [{ name: 'demo_email', label: 'Google email', type: 'email', required: true, placeholder: 'you@gmail.com' }, { name: 'demo_name', label: 'Name', placeholder: 'Your name' }], 'Continue');
        if (!v) return; try { C.afterLogin(await FE.api('/auth/google', { method: 'POST', body: v })); } catch (er) { err(er.message); }
      };
    }
  };
  draw();
};

C.accountPage = async () => {
  if (!C.requireLogin()) return '';
  const { user } = await FE.api('/auth/me');
  FE.setSession(FE.token, user);
  const w = await FE.api('/wallet');
  setTimeout(() => {
    FE.$('#sp').onclick = (e) => FE.busy(e.target, async () => { const d = await FE.api('/auth/profile', { method: 'PUT', body: { name: FE.$('#pn').value, email: FE.$('#pe').value } }); FE.setSession(FE.token, d.user); C.renderNav(); FE.toast('Profile updated', 'ok'); });
    FE.$('#lo').onclick = () => { FE.clearSession(); C.wish = new Set(); C.mountBell(); C.renderNav(); location.hash = '#/login'; };
    FE.$('#sw').onclick = async () => {
      const v = await FE.prompt(user.has_password ? 'Change password' : 'Set a password', [...(user.has_password ? [{ name: 'old_password', label: 'Current password', type: 'password', required: true }] : []), { name: 'new_password', label: 'New password (min 6)', type: 'password', required: true }], 'Save');
      if (!v) return; try { await FE.api('/auth/password', { method: 'POST', body: v }); FE.toast('Password saved', 'ok'); } catch (e) { FE.fail(e); }
    };
  });
  return `<div class="container"><h1>My account</h1><div class="grid2 mt">
    <div class="panel"><h3 class="mb">Profile</h3><label class="l">Name</label><input class="f" id="pn" value="${FE.esc(user.name)}"><label class="l">Email (for invoices)</label><input class="f" id="pe" type="email" value="${FE.esc(user.email || '')}" placeholder="you@example.com">
      <label class="l">Mobile</label><input class="f" value="${FE.esc(user.phone || 'Not added')}" disabled><div class="row mt"><button class="btn" id="sp">Save</button><button class="btn ghost" id="sw">${user.has_password ? 'Change' : 'Set'} password</button><button class="btn ghost" id="lo">Logout</button></div></div>
    <div class="col"><a class="panel row between" href="#/wallet"><div><b>💰 Wallet & loyalty</b><div class="muted small">${FE.rupee(w.balance)} · ${w.points} points</div></div><span>›</span></a>
      <a class="panel row between" href="#/membership"><div><b>👑 Gold membership</b><div class="muted small">${w.is_member ? 'Active till ' + FE.day(w.member_until) : 'Free delivery on every order'}</div></div><span>›</span></a>
      <a class="panel row between" href="#/bookings"><div><b>🪑 Table bookings</b></div><span>›</span></a>
      <a class="panel row between" href="#/support"><div><b>💬 Help & support</b></div><span>›</span></a></div></div></div>`;
};

C.walletPage = async () => {
  if (!C.requireLogin()) return '';
  const w = await FE.api('/wallet');
  setTimeout(() => {
    FE.$('#topup').onclick = async () => {
      const v = await FE.prompt('Add money to wallet', [{ name: 'amount', label: 'Amount (₹)', type: 'number', value: 500, min: 10, step: '1', required: true }, { name: 'method', label: 'Pay using', type: 'select', value: 'upi', options: [{ value: 'upi', label: 'UPI' }, { value: 'card', label: 'Card' }, { value: 'netbanking', label: 'Net banking' }] },
        { name: 'upi_id', label: 'UPI ID (for UPI)', value: 'success@upi' }, { name: 'card_number', label: 'Card number (for card)', value: '4111 1111 1111 1111' }, { name: 'card_expiry', label: 'Expiry MM/YY', value: '12/30' }, { name: 'card_cvv', label: 'CVV', value: '123' }], 'Add money');
      if (!v) return; try { await FE.api('/wallet/topup', { method: 'POST', body: { ...v, bank: 'HDFC Bank' } }); FE.toast('Money added to wallet', 'ok'); C.route(); } catch (e) { FE.fail(e); }
    };
  });
  return `<div class="container"><h1>Wallet & loyalty</h1><div class="grid2 mt"><div class="walletbox"><div class="muted" style="color:#bbb">Wallet balance</div><div style="font-size:2.2rem;font-weight:800">${FE.rupee(w.balance)}</div><button class="btn mt" id="topup">+ Add money</button></div>
    <div class="walletbox" style="background:linear-gradient(135deg,#b8860b,#f5a623)"><div style="color:#fff9">Loyalty points</div><div style="font-size:2.2rem;font-weight:800">${w.points} pts</div><div class="small">Worth ${FE.rupee(w.points * w.point_value)} · earn 1 point per ₹10 spent, use at checkout</div></div></div>
    <h2>Transactions</h2>${FE.table([{ h: 'Date', f: (r) => FE.date(r.created_at) }, { h: 'Details', k: 'reason' }, { h: 'Amount', num: 1, f: (r) => `<b class="${r.type === 'credit' ? 'green' : 'red'}">${r.type === 'credit' ? '+' : '−'}${FE.rupee(r.amount)}</b>` }, { h: 'Balance', num: 1, f: (r) => FE.rupee(r.balance_after) }], w.transactions, { empty: 'No transactions yet' })}</div>`;
};

C.membershipPage = async () => {
  const [plans, w] = await Promise.all([FE.api('/plans'), FE.user ? FE.api('/wallet') : null]);
  setTimeout(() => FE.$$('[data-plan]').forEach((b) => (b.onclick = async () => {
    if (!C.requireLogin()) return;
    const pl = plans.find((x) => x.id === Number(b.dataset.plan));
    const v = await FE.prompt(`Buy ${pl.name} – ${FE.rupee(pl.price)}`, [{ name: 'method', label: 'Pay using', type: 'select', value: 'wallet', options: [{ value: 'wallet', label: `Wallet (${FE.rupee(w.balance)})` }, { value: 'upi', label: 'UPI' }, { value: 'card', label: 'Card' }] },
      { name: 'upi_id', label: 'UPI ID', value: 'success@upi' }, { name: 'card_number', label: 'Card number', value: '4111 1111 1111 1111' }, { name: 'card_expiry', label: 'Expiry', value: '12/30' }, { name: 'card_cvv', label: 'CVV', value: '123' }], 'Buy now');
    if (!v) return; try { const r = await FE.api('/membership/buy', { method: 'POST', body: { ...v, plan_id: pl.id } }); FE.toast('Welcome to Gold! 👑', 'ok'); C.route(); } catch (e) { FE.fail(e); }
  })));
  return `<div class="container"><div class="gold"><h1>👑 FoodExpress Gold</h1><p>Save on every order with membership benefits.</p>
    ${w && w.is_member ? `<div class="ok-box" style="color:#14602a">✅ You are a Gold member till <b>${FE.day(w.member_until)}</b></div>` : ''}
    <div class="grid2 mt">${plans.map((pl) => `<div class="plan"><h3>${FE.esc(pl.name)}</h3><div style="font-size:1.8rem;font-weight:800">${FE.rupee(pl.price)} <span class="muted small">/ ${pl.days} days</span></div>
      <ul style="margin:10px 0 14px 18px">${pl.benefits.map((b) => `<li>${FE.esc(b)}</li>`).join('')}</ul><button class="btn block" data-plan="${pl.id}">${w && w.is_member ? 'Extend' : 'Join now'}</button></div>`).join('')}</div></div></div>`;
};

C.offersPage = async () => {
  const [cs, ads] = await Promise.all([FE.api('/coupons/public'), FE.api('/ads?placement=home')]);
  const rs = await FE.api('/restaurants?offers=1' + (C.loc ? '&' + C.locQuery() : ''));
  setTimeout(() => FE.$$('[data-copy]').forEach((b) => (b.onclick = () => { C.cartState.coupon = b.dataset.copy; navigator.clipboard && navigator.clipboard.writeText(b.dataset.copy).catch(() => { }); FE.toast(`Code ${b.dataset.copy} selected. Apply it in your cart.`, 'ok'); })));
  return `<div class="container"><h1>Offers & coupons</h1><div class="cards mt">${cs.map((c) => `<div class="panel" style="border:2px dashed var(--red)"><div class="row between"><b style="font-size:1.2rem;color:var(--red);letter-spacing:.08em">${c.code}</b>${c.membership_only ? '<span class="pill purple">Gold only</span>' : c.first_order_only ? '<span class="pill blue">First order</span>' : ''}</div>
    <div class="mt-s">${FE.esc(c.description)}</div><div class="tiny muted mt-s">${c.min_order ? 'Min order ' + FE.rupee(c.min_order) + ' · ' : ''}${c.expires_at ? 'Valid till ' + FE.day(c.expires_at) : ''}</div><button class="btn outline sm mt" data-copy="${c.code}">Use code</button></div>`).join('')}</div>
    <h2>Restaurants with offers</h2><div class="cards">${rs.map(C.restaurantCard).join('') || '<div class="muted">No offers right now</div>'}</div></div>`;
};

// ---------- support ----------
C.newTicket = async (orderId) => {
  if (!C.requireLogin()) return;
  const v = await FE.prompt(orderId ? `Help with order #${orderId}` : 'Contact support', [{ name: 'type', label: 'Type', type: 'select', value: 'support', options: [{ value: 'support', label: 'Question / help' }, { value: 'complaint', label: 'Complaint' }] }, { name: 'subject', label: 'Subject', required: true, placeholder: 'e.g. Item missing' }, { name: 'message', label: 'Describe the issue', type: 'textarea', required: true }], 'Submit');
  if (!v) return;
  try { const d = await FE.api('/tickets', { method: 'POST', body: { ...v, order_id: orderId } }); FE.toast('Support request created', 'ok'); location.hash = '#/support/' + d.id; } catch (e) { FE.fail(e); }
};
C.supportPage = async () => {
  if (!C.requireLogin()) return '';
  const [ts, info] = await Promise.all([FE.api('/tickets'), FE.api('/support-info')]);
  setTimeout(() => { FE.$('#nt').onclick = () => C.newTicket(null); });
  return `<div class="container"><div class="row between wrap"><h1>Help & support</h1><button class="btn" id="nt">+ New request</button></div>
    <div class="panel mt">📞 ${FE.esc(info.phone)} &nbsp; ✉️ ${FE.esc(info.email)}</div>
    <h2>Your requests</h2>${ts.length ? ts.map((t) => `<a class="panel row between" href="#/support/${t.id}" style="margin-bottom:10px"><div><b>#${t.id} ${FE.esc(t.subject)}</b><div class="tiny muted">${t.type} · ${FE.date(t.updated_at)}</div></div>${FE.pill(t.status)}</a>`).join('') : '<div class="empty"><div class="emo">💬</div>No requests yet</div>'}</div>`;
};
C.ticketPage = async (p) => {
  if (!C.requireLogin()) return '';
  const t = await FE.api('/tickets/' + p.id);
  setTimeout(() => { FE.$('#sm').onclick = (e) => FE.busy(e.target, async () => { const v = FE.$('#msg').value.trim(); if (!v) return; await FE.api(`/tickets/${t.id}/messages`, { method: 'POST', body: { message: v } }); C.route(); }); });
  return `<div class="container"><a href="#/support" class="muted small">← Support</a><h1>#${t.id} ${FE.esc(t.subject)} ${FE.pill(t.status)}</h1>
    <div class="col mt">${t.messages.map((m) => `<div class="panel" style="${m.sender_role === 'admin' ? 'background:#f0f7ff;margin-right:40px' : 'margin-left:40px'}"><b>${m.sender_role === 'admin' ? 'FoodExpress Support' : 'You'}</b> <span class="tiny muted">${FE.date(m.created_at)}</span><div>${FE.esc(m.message)}</div></div>`).join('')}</div>
    ${t.status !== 'resolved' ? '<div class="panel mt"><textarea class="f" id="msg" rows="2" placeholder="Write a message…"></textarea><button class="btn mt-s" id="sm">Send</button></div>' : '<div class="ok-box mt">This request is resolved. Send a new message to reopen it.<br><textarea class="f mt-s" id="msg" rows="2"></textarea><button class="btn mt-s" id="sm">Reopen</button></div>'}</div>`;
};

// ---------- bookings ----------
C.bookingsPage = async () => {
  if (!C.requireLogin()) return '';
  const rows = await FE.api('/bookings');
  setTimeout(() => FE.$$('[data-cb]').forEach((b) => (b.onclick = async () => { if (!(await FE.confirm('Cancel this booking?'))) return; await FE.api(`/bookings/${b.dataset.cb}/cancel`, { method: 'POST' }); C.route(); })));
  return `<div class="container"><h1>Table bookings</h1><div class="col mt">${rows.length ? rows.map((b) => `<div class="panel row between wrap"><div><b>${b.emoji} ${FE.esc(b.restaurant_name)}</b> ${FE.pill(b.status)}<div class="muted small">${FE.date(b.booking_time, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · ${b.guests} guests${b.table_no ? ` · Table ${b.table_no}` : ''}</div></div>
    ${['pending', 'confirmed'].includes(b.status) ? `<button class="btn ghost sm" data-cb="${b.id}">Cancel</button>` : ''}</div>`).join('') : '<div class="empty"><div class="emo">🪑</div>No bookings yet. Open a restaurant and tap "Book a table".</div>'}</div></div>`;
};
