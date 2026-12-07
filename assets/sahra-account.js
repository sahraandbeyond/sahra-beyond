/* My account, in the browser (1 Dec 2026). See api/account.js for the server side and account-page.js for the page.
   Faheem, 1 Dec 2026: a customer area where people see their orders, their passport stamps, their store credit and
   their details, signed in with Shopify.

   Sign-in is the same Shopify email-code login as The Sahra Passport (Customer Account API, public client, PKCE),
   so one sign-in serves both pages. The Customer Account tokens are kept in this browser (localStorage 'sb_ca':
   access token, refresh token, expiry, id token), as Shopify's guide for public web clients does; they are sent only
   to Shopify and to our own /api/account and /api/passport. Signing out clears them and ends the Shopify session.
   Strings in English and Arabic; the page's lang picks one. Tracking goes through window.track (www only). */
(function () {
  'use strict';
  var app = document.getElementById('ac-app'), dataEl = document.getElementById('ac-data');
  if (!app || !dataEl) return;
  var DATA; try { DATA = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var AR = document.documentElement.lang === 'ar';
  var SHOP = '78456422588', CLIENT = '1ae5bcb1-885b-40da-b98e-74d3768b4818';
  var AUTH = 'https://shopify.com/authentication/' + SHOP + '/oauth/authorize';
  var TOKEN = 'https://shopify.com/authentication/' + SHOP + '/oauth/token';
  var LOGOUT = 'https://shopify.com/authentication/' + SHOP + '/logout';
  var PROFILE = 'https://shopify.com/' + SHOP + '/account/profile' + (AR ? '?locale=ar' : '');
  var WWW = location.hostname === 'www.sahraandbeyond.ae';
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var HOME = 'https://www.sahraandbeyond.ae' + (AR ? '/ar/account/' : '/account/');
  var U = function (p) { return (AR ? '/ar' : '') + p; };

  var T = AR ? {
    signinH: 'سجّل الدخول إلى حسابك', signinP: 'سجّل الدخول ببريدك الإلكتروني، وسيرسل لك Shopify رمزًا لمرة واحدة. هو تسجيل الدخول نفسه المستخدم عند الدفع وفي جواز صحراء.',
    signin: 'تسجيل الدخول بالبريد الإلكتروني', wwwOnly: 'يعمل تسجيل الدخول على www.sahraandbeyond.ae فقط.', signinFail: 'لم يكتمل تسجيل الدخول. حاول مرة أخرى.',
    loading: 'نحمّل حسابك…', hi: 'مسجّل الدخول باسم', signout: 'تسجيل الخروج', err: 'تعذّر تحميل حسابك. حاول مرة أخرى بعد قليل.', retry: 'حاول مرة أخرى', slow: 'محاولات كثيرة. انتظر بضع دقائق.',
    creditH: 'رصيد المتجر', creditP: 'يُخصم من طلبك التالي حين تسجّل الدخول عند الدفع بهذا البريد.', creditNone: 'لا يوجد رصيد في حسابك الآن. اجمع أختام جواز صحراء لتكسب رصيدًا.', expires: 'ينتهي في {d}', noExp: 'بلا تاريخ انتهاء', creditFail: 'تعذّر تحميل رصيد المتجر الآن.',
    ppH: 'جواز صحراء', ppStamps: 'الأختام {n} من {t}', ppMonth: 'رصيد الجواز هذا الشهر: {a} من {c} درهم', ppNone: 'لم تجمع أي ختم بعد.', ppOpen: 'افتح الجواز', ppFail: 'تعذّر تحميل أختامك الآن.',
    ordersH: 'طلباتك', ordersNone: 'لا توجد طلبات بعد.', shop: 'تسوّق المجموعة', order: 'الطلب {n}', qty: 'الكمية {q}', total: 'المجموع', details: 'تفاصيل الطلب', track: 'تتبّع الشحنة', trackWith: 'تتبّع الشحنة ({c})', trackNo: 'رقم التتبّع {n}',
    stPrep: 'قيد التجهيز', stPart: 'أُرسل جزء منه', stWay: 'في الطريق', stOut: 'خرج للتوصيل', stDone: 'تم التوصيل', stSent: 'أُرسل', stCancel: 'أُلغي', stRefund: 'تم استرداد المبلغ', stPartRefund: 'استُرد جزء من المبلغ',
    meH: 'بياناتك', name: 'الاسم', email: 'البريد الإلكتروني', phone: 'الهاتف', addr: 'العناوين', addrDef: 'العنوان الأساسي', addrNone: 'لا توجد عناوين محفوظة بعد. يُحفظ عنوانك عند طلبك الأول.', edit: 'عدّل بياناتك وعناوينك',
    editNote: 'يفتح صفحة حسابك على Shopify، حيث تُحفظ بياناتك.', help: 'هل تحتاج مساعدة في طلب؟', contact: 'تواصل معنا', aed: '{a} درهم'
  } : {
    signinH: 'Sign in to your account', signinP: 'Sign in with your email and Shopify sends you a one-time code. It is the same sign-in you use at checkout and in The Sahra Passport.',
    signin: 'Sign in with email', wwwOnly: 'Sign-in works on www.sahraandbeyond.ae only.', signinFail: 'Sign-in did not complete. Please try again.',
    loading: 'Loading your account…', hi: 'Signed in as', signout: 'Sign out', err: 'Your account could not load. Please try again in a moment.', retry: 'Try again', slow: 'Too many tries. Please wait a few minutes.',
    creditH: 'Store credit', creditP: 'Comes off your next order when you sign in at checkout with this email.', creditNone: 'No store credit on your account right now. Collect stamps in The Sahra Passport to earn some.', expires: 'expires {d}', noExp: 'no expiry date', creditFail: 'Your store credit could not load right now.',
    ppH: 'The Sahra Passport', ppStamps: 'Stamps {n} of {t}', ppMonth: 'Passport credit this month: AED {a} of AED {c}', ppNone: 'No stamps collected yet.', ppOpen: 'Open the passport', ppFail: 'Your stamps could not load right now.',
    ordersH: 'Your orders', ordersNone: 'No orders yet.', shop: 'Shop the collection', order: 'Order {n}', qty: 'Qty {q}', total: 'Total', details: 'Order details', track: 'Track parcel', trackWith: 'Track parcel ({c})', trackNo: 'Tracking number {n}',
    stPrep: 'Being prepared', stPart: 'Partly sent', stWay: 'On its way', stOut: 'Out for delivery', stDone: 'Delivered', stSent: 'Sent', stCancel: 'Cancelled', stRefund: 'Refunded', stPartRefund: 'Partly refunded',
    meH: 'Your details', name: 'Name', email: 'Email', phone: 'Phone', addr: 'Addresses', addrDef: 'Default address', addrNone: 'No saved addresses yet. Your address is saved with your first order.', edit: 'Change your details and addresses',
    editNote: 'Opens your account page on Shopify, where your details are kept.', help: 'Need help with an order?', contact: 'Contact us', aed: 'AED {a}'
  };
  function f(s, o) { return String(s).replace(/\{(\w+)\}/g, function (_, k) { return o && o[k] != null ? o[k] : ''; }); }
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function track(ev, p) { try { if (window.track) window.track(ev, p || {}); } catch (e) { } }
  function store(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function sread(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function swrite(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { } }
  function num(n) { var x = Math.round(Number(n) * 100) / 100; return x % 1 ? x.toFixed(2) : String(x); }
  function aed(n) { return f(T.aed, { a: num(n) }); }
  function day(iso) {
    try { return new Date(iso).toLocaleDateString(AR ? 'ar-AE-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dubai' }); }
    catch (e) { return String(iso || '').slice(0, 10); }
  }

  /* ---------- tokens (shared with the passport) ---------- */
  function tokens() { try { var t = JSON.parse(read('sb_ca') || 'null'); return t && t.a ? t : null; } catch (e) { return null; } }
  function saveTokens(j) {
    var old = tokens() || {};
    var t = { a: j.access_token, r: j.refresh_token || old.r || '', i: j.id_token || old.i || '', x: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
    store('sb_ca', JSON.stringify(t)); return t;
  }
  function clearTokens() { store('sb_ca', null); store('sb_pp_s', null); store('sb_pp_e', null); }
  function freshToken() {
    var t = tokens();
    if (!t) return Promise.resolve(null);
    if (t.x - 60000 > Date.now() || /^test-token-/.test(t.a)) return Promise.resolve(t.a);
    if (!t.r) return Promise.resolve(null);
    var form = 'grant_type=refresh_token&client_id=' + encodeURIComponent(CLIENT) + '&refresh_token=' + encodeURIComponent(t.r);
    return fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.access_token) return saveTokens(j).a;
        /* another tab may have refreshed with the same token a moment ago: use what it stored rather than signing out */
        var now = tokens(); if (now && now.x > t.x && now.x - 60000 > Date.now()) return now.a;
        clearTokens(); return null;
      })
      .catch(function () { return null; });
  }

  /* ---------- PKCE sign-in ---------- */
  function rnd(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return b64(a); }
  function b64(buf) { var s = '', a = new Uint8Array(buf); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function startSignin() {
    var mock = LOCAL && /[?&]mock=(\w+)/.exec(location.search);
    if (mock) { saveTokens({ access_token: 'test-token-' + mock[1], expires_in: 3600 }); afterSignin(); return; }
    if (!WWW) { S.msg = T.wwwOnly; render(); return; }
    var verifier = rnd(48), state = rnd(16), nonce = rnd(16);
    swrite('sb_ac_v', verifier); swrite('sb_ac_st', state);
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)).then(function (d) {
      var q = { scope: 'openid email customer-account-api:full', client_id: CLIENT, response_type: 'code', redirect_uri: HOME,
        state: state, nonce: nonce, code_challenge: b64(d), code_challenge_method: 'S256' };
      if (AR) q.locale = 'ar';
      location.href = AUTH + '?' + Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&');
    });
  }
  function finishFromRedirect() {
    var p = new URLSearchParams(location.search), code = p.get('code'), st = p.get('state');
    if (!code && !p.get('error')) return false;
    history.replaceState(null, '', location.pathname + location.hash);
    var want = sread('sb_ac_st'), verifier = sread('sb_ac_v');
    swrite('sb_ac_st', null); swrite('sb_ac_v', null);
    if (!code || !st || st !== want || !verifier) { S.view = 'out'; S.msg = T.signinFail; render(); return true; }
    S.view = 'loading'; render();
    var form = 'grant_type=authorization_code&client_id=' + encodeURIComponent(CLIENT) + '&redirect_uri=' + encodeURIComponent(HOME) +
      '&code=' + encodeURIComponent(code) + '&code_verifier=' + encodeURIComponent(verifier);
    fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j || !j.access_token) throw new Error('token'); saveTokens(j); track('account_signin', {}); afterSignin(); })
      .catch(function () { S.view = 'out'; S.msg = T.signinFail; render(); });
    return true;
  }
  /* one sign-in serves the passport too: swap the token for a passport session, as the passport page does */
  function passportSignin(tok) {
    return fetch('/api/passport', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signin', token: tok, marketing: false }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.ok && j.session) { store('sb_pp_s', j.session); store('sb_pp_e', j.email); return j.state; } return null; })
      .catch(function () { return null; });
  }
  function afterSignin() { freshToken().then(function (tok) { if (!tok) { S.view = 'out'; S.msg = T.signinFail; render(); return; } passportSignin(tok).then(function (st) { S.pp = st; S.ppTried = true; load(); }); }); }
  function signOut() {
    var t = tokens(); clearTokens(); track('account_signout', {});
    try { if (window.sbMatch) window.sbMatch.clear(); } catch (e) { }   /* 7 Dec 2026: the advanced-matching hashes go with the sign-in */
    if (t && t.i && WWW) { location.href = LOGOUT + '?id_token_hint=' + encodeURIComponent(t.i) + '&post_logout_redirect_uri=' + encodeURIComponent(HOME); return; }
    S = { view: 'out', msg: '' }; render();
  }

  /* ---------- data ---------- */
  var S = { view: tokens() ? 'loading' : 'out', msg: '' };
  function load() {
    S.view = 'loading'; S.msg = ''; render();
    freshToken().then(function (tok) {
      if (!tok) { S.view = 'out'; render(); return; }
      var acc = fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: tok }) })
        .then(function (r) { return r.json().then(function (j) { j.status = r.status; return j; }); }).catch(function () { return { ok: false, reason: 'server' }; });
      var pp = S.pp || S.ppTried ? Promise.resolve(S.pp || null) : passportState(tok);   /* sign-in already asked once */
      S.ppTried = false;
      return Promise.all([acc, pp]).then(function (r) {
        var a = r[0];
        if (!a.ok && a.reason === 'signed_out') { clearTokens(); S.view = 'out'; render(); return; }
        if (!a.ok) { S.view = 'error'; S.msg = a.reason === 'slow_down' ? T.slow : T.err; render(); return; }
        S.acc = a.account; S.partial = !!a.partial; S.pp = r[1]; S.ppFail = !r[1]; S.view = 'in'; render();
        /* 7 Dec 2026: Meta advanced matching. meta-pixel.js hashes these in this browser and keeps only the hashes. */
        try { var m = a.account || {}; if (window.sbMatch) window.sbMatch({ email: m.email, phone: m.phone, first: m.first, last: m.last, city: m.city, country: m.cc }); } catch (e) { }
      });
    });
  }
  function passportState(tok) {
    var sess = read('sb_pp_s');
    var ask = function () {
      return fetch('/api/passport', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sess }, body: JSON.stringify({ action: 'state' }) })
        .then(function (r) { return r.json(); }).catch(function () { return { ok: false }; });
    };
    if (!sess) return passportSignin(tok);
    return ask().then(function (j) { if (j && j.ok) return j.state; if (j && j.reason === 'signed_out') return passportSignin(tok); return null; });
  }

  /* ---------- view ---------- */
  function status(o) {
    if (o.cancelled) return { t: T.stCancel, k: 'x' };
    if (o.pay === 'REFUNDED') return { t: T.stRefund, k: 'x' };
    var s;
    if (o.ful === 'FULFILLED') s = o.ship === 'DELIVERED' ? { t: T.stDone, k: 'ok' } : o.ship === 'OUT_FOR_DELIVERY' ? { t: T.stOut, k: 'go' } : o.ship === 'IN_TRANSIT' ? { t: T.stWay, k: 'go' } : { t: T.stSent, k: 'go' };
    else if (o.ful === 'PARTIALLY_FULFILLED') s = { t: T.stPart, k: 'go' };
    else s = { t: T.stPrep, k: 'w' };
    if (o.pay === 'PARTIALLY_REFUNDED') s = { t: s.t + ' · ' + T.stPartRefund, k: s.k };
    return s;
  }
  function orderHtml(o) {
    var st = status(o);
    var items = (o.items || []).map(function (li) {
      return '<li class="ac-li">' + (li.img ? '<img src="' + h(li.img + (li.img.indexOf('?') > -1 ? '&' : '?') + 'width=120') + '" alt="" width="56" height="70" loading="lazy" decoding="async">' : '<span class="ac-li-ph" aria-hidden="true"></span>') +
        '<span class="ac-li-t"><b>' + h(li.t) + '</b>' + (li.v ? '<span>' + h(li.v) + '</span>' : '') + (li.q > 1 ? '<span>' + h(f(T.qty, { q: li.q })) + '</span>' : '') + '</span></li>';
    }).join('');
    var tr = (o.track || []).map(function (t) {
      if (t.url) return '<a class="ac-btn ac-ghost" href="' + h(t.url) + '" target="_blank" rel="noopener">' + h(t.company ? f(T.trackWith, { c: t.company }) : T.track) + '</a>';
      return '<span class="ac-small">' + h(f(T.trackNo, { n: t.number })) + '</span>';
    }).join('');
    return '<li class="ac-order"><div class="ac-oh"><span class="ac-on">' + f(h(T.order), { n: '<bdi>' + h(o.name) + '</bdi>' }) + '</span><span class="ac-od">' + h(day(o.date)) + '</span>' +
      '<span class="ac-chip ac-' + st.k + '">' + h(st.t) + '</span></div><ul class="ac-lis">' + items + '</ul>' +
      '<div class="ac-of"><span class="ac-tot">' + h(T.total) + ' <b>' + (o.total ? h(aed(o.total.a)) : '') + '</b></span><span class="ac-acts">' + tr +
      (o.url ? '<a class="ac-btn ac-ghost" href="' + h(o.url) + '" target="_blank" rel="noopener">' + h(T.details) + '</a>' : '') + '</span></div></li>';
  }
  function creditHtml(c) {
    if (!c) return '<section class="ac-card ac-credit"><h2>' + h(T.creditH) + '</h2><p class="ac-small">' + h(T.creditFail) + '</p></section>';
    var items = (c.items || []).slice(0, 8).map(function (x) { return '<li><b>' + h(aed(x.rem)) + '</b> <span>' + h(x.exp ? f(T.expires, { d: day(x.exp) }) : T.noExp) + '</span></li>'; }).join('');
    return '<section class="ac-card ac-credit"><h2>' + h(T.creditH) + '</h2><p class="ac-num">' + h(aed(c.balance || 0)) + '</p>' +
      (c.balance > 0 ? '<p>' + h(T.creditP) + '</p>' + (items ? '<ul class="ac-exp">' + items + '</ul>' : '') : '<p>' + h(T.creditNone) + '</p>') + '</section>';
  }
  function passHtml(st) {
    var live = DATA.cp.filter(function (c) { return c.live; });
    if (!st) return '<section class="ac-card ac-pass"><h2>' + h(T.ppH) + '</h2><p class="ac-small">' + h(T.ppFail) + '</p><a class="ac-btn" href="' + U('/passport/') + '">' + h(T.ppOpen) + '</a></section>';
    var got = st.stamps || {}, ids = Object.keys(got);
    var n = live.filter(function (c) { return got[c.id]; }).length;
    var art = ids.map(function (id) { var c = DATA.cp.filter(function (x) { return x.id === id; })[0]; if (!c) return ''; var g = got[id].g && c.g ? c.g : c.i;
      return '<li><img src="' + h(g) + '" alt="' + h(AR && c.a ? c.a : c.n) + '" width="66" height="81" loading="lazy" decoding="async"></li>'; }).join('');
    return '<section class="ac-card ac-pass"><h2>' + h(T.ppH) + '</h2><p class="ac-num">' + h(f(T.ppStamps, { n: n, t: live.length })) + '</p>' +
      (art ? '<ul class="ac-stamps">' + art + '</ul>' : '<p>' + h(T.ppNone) + '</p>') +
      '<p class="ac-small">' + h(f(T.ppMonth, { a: st.credit || 0, c: st.cap || DATA.cap })) + '</p><a class="ac-btn" href="' + U('/passport/') + '">' + h(T.ppOpen) + '</a></section>';
  }
  function meHtml(a) {
    var addr = (a.addresses || []).map(function (x) { return '<li' + (x.def ? ' class="def"' : '') + '>' + (x.def ? '<span class="ac-lab">' + h(T.addrDef) + '</span>' : '') + x.lines.map(h).join('<br>') + '</li>'; }).join('');
    var row = function (k, v) { return v ? '<div class="ac-kv"><dt>' + h(k) + '</dt><dd>' + h(v) + '</dd></div>' : ''; };
    return '<section class="ac-card ac-me"><h2>' + h(T.meH) + '</h2><dl>' + row(T.name, a.name) + row(T.email, a.email) + row(T.phone, a.phone) + '</dl>' +
      '<h3>' + h(T.addr) + '</h3>' + (addr ? '<ul class="ac-addr">' + addr + '</ul>' : '<p class="ac-small">' + h(T.addrNone) + '</p>') +
      '<a class="ac-btn ac-ghost" href="' + h(PROFILE) + '" target="_blank" rel="noopener">' + h(T.edit) + '</a><p class="ac-small">' + h(T.editNote) + '</p></section>';
  }
  function render() {
    var html = '';
    if (S.view === 'out') {
      html = '<div class="ac-panel"><h2>' + h(T.signinH) + '</h2><p>' + h(T.signinP) + '</p><button class="ac-btn ac-big" id="ac-in" type="button">' + h(T.signin) + '</button>' +
        (S.msg ? '<p class="ac-msg" role="status">' + h(S.msg) + '</p>' : '') + '</div>';
    } else if (S.view === 'loading') {
      html = '<div class="ac-panel" aria-busy="true"><p class="ac-load">' + h(T.loading) + '</p></div>';
    } else if (S.view === 'error') {
      html = '<div class="ac-panel"><p>' + h(S.msg || T.err) + '</p><div class="ac-row"><button class="ac-btn" id="ac-re" type="button">' + h(T.retry) + '</button><button class="ac-btn ac-ghost" id="ac-out" type="button">' + h(T.signout) + '</button></div></div>';
    } else {
      var a = S.acc || {};
      html = '<div class="ac-top"><p>' + h(T.hi) + ' <b><bdi>' + h(a.email || read('sb_pp_e') || '') + '</bdi></b></p><button class="ac-link" id="ac-out" type="button">' + h(T.signout) + '</button></div>' +
        '<div class="ac-tiles">' + creditHtml(a.credit) + passHtml(S.pp) + '</div>' +
        '<section class="ac-orders" aria-labelledby="ac-oh"><h2 id="ac-oh">' + h(T.ordersH) + '</h2>' +
        ((a.orders || []).length ? '<ul class="ac-olist">' + a.orders.map(orderHtml).join('') + '</ul>' : '<div class="ac-card"><p>' + h(T.ordersNone) + '</p><a class="ac-btn" href="' + U('/shop/') + '">' + h(T.shop) + '</a></div>') +
        '</section>' + meHtml(a) +
        '<p class="ac-help">' + h(T.help) + ' <a href="' + U('/contact/') + '">' + h(T.contact) + '</a></p>';
    }
    app.innerHTML = html;
    var on = function (id, fn) { var e = document.getElementById(id); if (e) e.addEventListener('click', fn); };
    on('ac-in', function () { S.msg = ''; startSignin(); });
    on('ac-out', signOut);
    on('ac-re', load);
  }

  if (!finishFromRedirect()) { if (tokens()) load(); else render(); }
})();
