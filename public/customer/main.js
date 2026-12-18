// customer/main.js - wire routes and start the app
FE.afterRoute = (path) => { C.renderNav(); if (path === '/wishlist') C.wishlistBind(); };
FE.$('#loctext').textContent = C.loc ? C.loc.label : 'Set location';
FE.$('#locbtn').onclick = () => C.pickLocation();

C.route = FE.startRouter(FE.$('#app'), {
  '/': C.homePage,
  '/restaurant/:id': C.restaurantPage,
  '/cart': C.cartPage,
  '/orders': C.ordersPage,
  '/order/:id': C.orderPage,
  '/wishlist': C.wishlistPage,
  '/login': C.loginPage,
  '/account': C.accountPage,
  '/wallet': C.walletPage,
  '/membership': C.membershipPage,
  '/offers': C.offersPage,
  '/support': C.supportPage,
  '/support/:id': C.ticketPage,
  '/bookings': C.bookingsPage,
});

(async () => {
  C.renderNav();
  if (FE.token) {
    try { const d = await FE.api('/auth/me'); FE.setSession(FE.token, d.user); await C.loadWish(); C.mountBell(); C.renderNav(); }
    catch { /* token invalid: onUnauthorized clears the session */ }
  }
  // first visit: offer GPS detection once, politely
  if (!C.loc && !FE.store.get('asked_loc', false)) {
    FE.store.set('asked_loc', true);
    setTimeout(() => { if (!C.loc && !document.querySelector('.overlay')) C.pickLocation(); }, 900);
  }
})();
