/* The Sahra Passport, in the browser (29 Nov 2026). See api/passport.js for the server side and
   passport-page.js for the page. Sign-in is Shopify's email-code login (Customer Account API, public
   client with PKCE). Strings in English and Arabic; the page's lang picks one. Tracking goes through
   window.track, which only sends on www. */
(function () {
  'use strict';
  var app = document.getElementById('pp-app'), dataEl = document.getElementById('pp-data');
  if (!app || !dataEl) return;
  var DATA; try { DATA = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var AR = document.documentElement.lang === 'ar';
  var SHOP = '78456422588', CLIENT = '1ae5bcb1-885b-40da-b98e-74d3768b4818';
  var AUTH = 'https://shopify.com/authentication/' + SHOP + '/oauth/authorize';
  var TOKEN = 'https://shopify.com/authentication/' + SHOP + '/oauth/token';
  var WWW = location.hostname === 'www.sahraandbeyond.ae';
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var REDIRECT = 'https://www.sahraandbeyond.ae' + (AR ? '/ar/passport/' : '/passport/');
  var byId = {}; DATA.cp.forEach(function (c) { byId[c.id] = c; });

  var T = AR ? {
    liveH: 'خريطة الأختام', close: 'إغلاق', collect: 'اجمع الختم', holdStill: 'اثبت لحظة\u2026', nearest: 'أقرب ختم:', inside: 'أنت داخل الدائرة.',
    toCircle: '{d} حتى الدائرة', away: 'على بعد {d}', toGo: 'تبقّى {d}', waitFix: 'ننتظر موقعًا أدق (الآن {a} م، والمطلوب أقل من 100 م).', fixTip: 'اخرج إلى مكان مفتوح بعيدًا عن المباني العالية، وأبقِ هذه الصفحة مفتوحة.', showAll: 'عرض الكل',
    onCheck: '{a} درهم عند جمع الختم', goldNow: 'النافذة الذهبية مفتوحة الآن: {a} درهم', goldTimes: 'ذهبي ({a} درهم): {m} و{e}', chipGot: 'تم جمعه', chipNot: 'لم يُعثر عليه بعد', nightNote: '{a} دراهم إضافية بعد حلول الظلام', dirs: 'الاتجاهات', passenger: 'للراكب فقط. لا تقرأ أثناء القيادة.', details: 'التفاصيل', starter: 'ختم بداية',
    progress: 'الأختام {n} من {t}', nextNear: 'الأقرب التالي: {n}، {d}', share: 'شارك ختمي', shareText: 'جمعتُ ختم {n} في جواز صحراء.', copied: 'تم نسخ الرابط', copyLink: 'انسخ الرابط', places: '{n} مكانًا في أنحاء الإمارات. افتح الخريطة لتراها.', privacy: 'الخصوصية', thisApp: 'هذا التطبيق', accNow: 'دقة الموقع {a} م.', accWait: 'انتظر قراءة أدق أو اخرج إلى مكان مفتوح.', noMap: 'تعذّر تحميل الخريطة. ما زال بإمكانك جمع ختمك بالأسفل.', done: 'تم',
    signinH: 'ابدأ جوازك', signinP: 'سجّل الدخول ببريدك الإلكتروني. سيرسل لك Shopify رمزًا لمرة واحدة، والبريد نفسه يحفظ رصيدك في المتجر.',
    signin: 'تسجيل الدخول بالبريد الإلكتروني', mkt: 'أرسلوا لي رسائل صحراء وما بعدها عن القطع الجديدة والأماكن. (اختياري)',
    adult: 'جواز صحراء للبالغين من عمر 18 عامًا فما فوق.', wwwOnly: 'يعمل تسجيل الدخول على www.sahraandbeyond.ae فقط.',
    inApp: 'الموقع لا يعمل داخل {app}. افتح هذه الصفحة في متصفح هاتفك: انسخ الرابط ثم الصقه في Safari أو Chrome.',
    opens: 'يفتح الجواز في {d}. يمكنك تسجيل الدخول الآن.', hi: 'مرحبًا', stamps: 'الأختام', month: 'رصيد هذا الشهر',
    here: 'افتح الخريطة', park: 'توقّف أولًا، ثم اضغط. لا تستخدم الجواز أثناء القيادة.',
    consentH: 'قبل أن نتحقق', consentP: 'ستتابع خريطة حيّة موقع هاتفك على هذه الصفحة. حين تضغط «اجمع الختم»، تُرسل قراءتان للموقع بينهما ثوانٍ إلى خادمنا للتحقق من أنك هناك، ثم يُتخلّص منهما. لا نخزّنهما أبدًا.',
    agree: 'موافق، افتح الخريطة', cancel: 'إلغاء', locating: 'نحدد موقعك. أبقِ هاتفك ثابتًا…', checking: 'نتحقق…',
    okH: 'تم جمع الختم', golden: 'ختم ذهبي.', night: 'مكافأة الليل في القوع.', set7: 'أكملت الإمارات السبع.',
    creditNote: 'سيُضاف رصيد بقيمة {a} درهم إلى حسابك بعد 24 ساعة، وسنرسل لك بريدًا عند إضافته.', capNote: 'وصلت إلى حد رصيد الجواز لهذا الشهر، لذا لا يضيف هذا الختم رصيدًا.',
    noH: 'لم يُجمع الختم', far: 'أقرب نقطة تفتيش هي {n}، على بعد {d} تقريبًا.', farNone: 'لا توجد نقطة تفتيش قريبة منك.',
    accuracy: 'دقة موقع هاتفك ضعيفة الآن. اخرج إلى مكان مفتوح وحاول مرة أخرى.', moving: 'يبدو أنك تتحرك. توقّف أولًا، ثم اضغط.',
    closed: 'هذه النقطة مغلقة الآن.', have: 'لديك هذا الختم بالفعل.', journey: 'لا يمكن الوصول إلى هنا بهذه السرعة من ختمك السابق. حاول لاحقًا.',
    not_open: 'لم يفتح الجواز بعد.', not_live: 'هذه النقطة غير متاحة الآن.', denied: 'لم يُسمح بالوصول إلى الموقع. فعّله لهذا الموقع في إعدادات هاتفك وحاول مرة أخرى.',
    noGeo: 'لا يستطيع هذا المتصفح مشاركة الموقع.', err: 'حدث خطأ. حاول مرة أخرى بعد قليل.', slow: 'محاولات كثيرة. انتظر بضع دقائق.', busy: 'حدث تحديث آخر في الوقت نفسه. اضغط مرة أخرى.', no_fix: 'لم نحصل على قراءتين للموقع. أبقِ الصفحة مفتوحة وحاول مرة أخرى.',
    signout: 'تسجيل الخروج', del: 'حذف جوازي', delQ: 'سيُحذف سجل أختامك، ونحتفظ فقط بالأماكن التي سبق أن مُنح عنها رصيد كي لا يُدفع مرتين. يبقى الرصيد المضاف في حسابك. هل تريد الحذف؟', delYes: 'نعم، احذف', deleted: 'تم حذف جوازك.',
    got: 'تم الجمع {d}', goldTag: 'ذهبي', signinFail: 'لم يكتمل تسجيل الدخول. حاول مرة أخرى.', ofCap: 'من {c} درهم'
  } : {
    liveH: 'Stamp map', close: 'Close', collect: 'Collect stamp', holdStill: 'Hold still a moment\u2026', nearest: 'Nearest stamp:', inside: 'You are inside the circle.',
    toCircle: '{d} to the circle', away: '{d} away', toGo: '{d} to go', waitFix: 'Waiting for a precise location (now {a} m, need under 100 m).', fixTip: 'Step outside, away from tall buildings, and keep this page open.', showAll: 'Show all',
    onCheck: 'AED {a} on check-in', goldNow: 'Golden window open now: AED {a}', goldTimes: 'Golden (AED {a}): {m} and {e}', chipGot: 'Collected', chipNot: 'Not found yet', nightNote: 'AED {a} extra after dark', dirs: 'Directions', passenger: 'Passenger only. Do not read while driving.', details: 'Details', starter: 'Starter stamp',
    progress: 'Stamps {n} of {t}', nextNear: 'Next nearest: {n}, {d}', share: 'Share my stamp', shareText: 'I collected the {n} stamp in The Sahra Passport.', copied: 'Link copied', copyLink: 'Copy link', places: '{n} places across the UAE. Open the map to see them.', privacy: 'Privacy', thisApp: 'this app\u2019s browser', accNow: 'Location accurate to {a} m.', accWait: 'Wait for a better fix or step into the open.', noMap: 'The map could not load. You can still collect your stamp below.', done: 'Done',
    signinH: 'Start your passport', signinP: 'Sign in with your email. Shopify sends you a one-time code, and the same email holds your store credit.',
    signin: 'Sign in with email', mkt: 'Email me about new pieces and places from Sahra & Beyond. (Optional)',
    adult: 'The Sahra Passport is for adults 18 and over.', wwwOnly: 'Sign-in works on www.sahraandbeyond.ae only.',
    inApp: 'Location does not work inside {app}. Open this page in your phone\u2019s browser: copy the link, then paste it into Safari or Chrome.',
    opens: 'The passport opens on {d}. You can sign in now.', hi: 'Signed in as', stamps: 'Stamps', month: 'Credit this month',
    here: 'Open the map', park: 'Park first, then tap. Never use the passport while driving.',
    consentH: 'Before we check', consentP: 'A live map will follow your phone\u2019s location on this page. When you tap Collect stamp, two location readings taken a few seconds apart go to our server to check you are there, and are then discarded. We never store them.',
    agree: 'OK, open the map', cancel: 'Cancel', locating: 'Finding you. Hold your phone still…', checking: 'Checking…',
    okH: 'Stamp collected', golden: 'A golden stamp.', night: 'The Al Quaa night bonus.', set7: 'You hold all seven emirates.',
    creditNote: 'AED {a} store credit will be added to your account in 24 hours, and we will email you when it lands.', capNote: 'You have reached this month’s passport credit, so this stamp adds no credit.',
    noH: 'No stamp yet', far: 'The nearest checkpoint is {n}, about {d} away.', farNone: 'There is no checkpoint near you.',
    accuracy: 'Your phone’s location is not precise enough right now. Step into the open and try again.', moving: 'You seem to be moving. Park first, then tap.',
    closed: 'This checkpoint is closed right now.', have: 'You already hold this stamp.', journey: 'You could not have got here this fast from your last stamp. Try again later.',
    not_open: 'The passport has not opened yet.', not_live: 'This checkpoint is not live right now.', denied: 'Location access was not allowed. Turn it on for this site in your phone’s settings and try again.',
    noGeo: 'This browser cannot share its location.', err: 'Something went wrong. Please try again in a moment.', slow: 'Too many tries. Please wait a few minutes.', busy: 'Another update happened at the same moment. Please tap again.', no_fix: 'We could not get two location readings. Keep this page open and try again.',
    signout: 'Sign out', del: 'Delete my passport', delQ: 'Your stamp record will be deleted. We keep only which places have already earned credit, so it is never paid twice. Credit already added stays on your account. Delete it?', delYes: 'Yes, delete', deleted: 'Your passport has been deleted.',
    got: 'Collected {d}', goldTag: 'Golden', signinFail: 'Sign-in did not complete. Please try again.', ofCap: 'of AED {c}'
  };
  function f(s, o) { return String(s).replace(/\{(\w+)\}/g, function (_, k) { return o && o[k] != null ? o[k] : ''; }); }
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function nm(c) { return AR && c.a ? c.a : c.n; }
  function track(ev, p) { try { if (window.track) window.track(ev, p || {}); } catch (e) { } }
  function store(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function sread(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function swrite(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { } }

  var S = { session: read('sb_pp_s'), email: read('sb_pp_e'), state: null, msg: '', busy: false, ask: null };
  var UA = navigator.userAgent || '', IN_APP = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Bytedance|Snapchat|Line\//i.test(UA);
  var APP = /Instagram/i.test(UA) ? 'Instagram' : /FBAN|FBAV|FB_IAB/i.test(UA) ? 'Facebook' : /TikTok|musical_ly|Bytedance/i.test(UA) ? 'TikTok' : /Snapchat/i.test(UA) ? 'Snapchat' : '';

  function api(body) {
    return fetch('/api/passport', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, S.session ? { Authorization: 'Bearer ' + S.session } : {}), body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, reason: 'server' }; }); });
  }

  /* ---------- PKCE sign-in ---------- */
  function rnd(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return b64(a); }
  function b64(buf) { var s = '', a = new Uint8Array(buf); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function startSignin(mkt) {
    var mock = LOCAL && /[?&]mock=(\w+)/.exec(location.search);
    if (mock) { finishWithToken('test-token-' + mock[1], mkt); return; }
    if (!WWW) { S.msg = T.wwwOnly; render(); return; }
    var verifier = rnd(48), state = rnd(16), nonce = rnd(16);
    swrite('sb_pp_v', verifier); swrite('sb_pp_st', state); swrite('sb_pp_m', mkt ? '1' : '0');
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)).then(function (d) {
      var q = { scope: 'openid email customer-account-api:full', client_id: CLIENT, response_type: 'code', redirect_uri: REDIRECT,
        state: state, nonce: nonce, code_challenge: b64(d), code_challenge_method: 'S256' };
      location.href = AUTH + '?' + Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&');
    });
  }
  function finishFromRedirect() {
    var p = new URLSearchParams(location.search), code = p.get('code'), st = p.get('state');
    if (!code && !p.get('error')) return false;
    history.replaceState(null, '', location.pathname + location.hash);
    var want = sread('sb_pp_st'), verifier = sread('sb_pp_v'), mkt = sread('sb_pp_m') === '1';
    swrite('sb_pp_st', null); swrite('sb_pp_v', null); swrite('sb_pp_m', null);
    if (!code || !st || st !== want || !verifier) { S.msg = T.signinFail; render(); return true; }
    S.busy = true; render();
    var form = 'grant_type=authorization_code&client_id=' + encodeURIComponent(CLIENT) + '&redirect_uri=' + encodeURIComponent(REDIRECT) +
      '&code=' + encodeURIComponent(code) + '&code_verifier=' + encodeURIComponent(verifier);
    fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.access_token) throw new Error('token');
        /* 1 Dec 2026: keep the Shopify tokens too, so My account (/account/) opens without a second sign-in. Same shape as assets/sahra-account.js */
        try { localStorage.setItem('sb_ca', JSON.stringify({ a: j.access_token, r: j.refresh_token || '', i: j.id_token || '', x: Date.now() + (Number(j.expires_in) || 3600) * 1000 })); } catch (e) { }
        finishWithToken(j.access_token, mkt);
      })
      .catch(function () { S.busy = false; S.msg = T.signinFail; render(); });
    return true;
  }
  function finishWithToken(tok, mkt) {
    S.busy = true; render();
    api({ action: 'signin', token: tok, marketing: !!mkt }).then(function (j) {
      S.busy = false;
      if (!j.ok) { S.msg = j.reason === 'slow_down' ? T.slow : T.signinFail; render(); return; }
      S.session = j.session; S.email = j.email; S.state = j.state; store('sb_pp_s', j.session); store('sb_pp_e', j.email);
      track('passport_signin', { marketing: mkt ? 1 : 0 }); render();
      match();
    }).catch(function () { S.busy = false; S.msg = T.err; render(); });
  }
  /* one sign-in, one sign-out: My account too. 1 Dec 2026: also ends the Shopify session (as My account does), so the next person
     on a shared phone is asked for their own email code. Deleting the passport signs out here only, to show its message. */
  /* 7 Dec 2026: Meta advanced matching for a signed-in passport holder (meta-pixel.js hashes it here and keeps only the hash) */
  function match() { try { if (S.email && window.sbMatch) window.sbMatch({ email: S.email }); } catch (e) { } }
  function signOut(local) {
    var ca = null; try { ca = JSON.parse(read('sb_ca') || 'null'); } catch (e) { }
    S.session = S.email = S.state = null; store('sb_pp_s', null); store('sb_pp_e', null); store('sb_ca', null); S.msg = '';
    try { if (window.sbMatch) window.sbMatch.clear(); } catch (e) { }
    if (local !== true && ca && ca.i && WWW) { location.href = 'https://shopify.com/authentication/' + SHOP + '/logout?id_token_hint=' + encodeURIComponent(ca.i) + '&post_logout_redirect_uri=' + encodeURIComponent(REDIRECT); return; }
    render();
  }

  /* ---------- location ---------- */
  function km(a, b, c, d) { var R = 6371, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r; var q = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) * Math.sin(y / 2); return 2 * R * Math.asin(Math.sqrt(q)); }
  /* ---------- the live map (29 Nov 2026, Faheem: "a live map showing their current location") ----------
     Tapping I'm here opens a full-screen map that follows the phone (watchPosition): a pulsing dot with its accuracy
     ring, the nearest checkpoint with its circle, and a live line telling you how far you are and whether you are
     inside. Collect stamp only lights up inside the circle, with good accuracy and while not moving; it sends two of
     the readings, a few seconds apart, and the server decides. The map is MapLibre with OpenFreeMap's tiles (free,
     no key), loaded only when the map opens. If it cannot load, the same panel works without the map. */
  var ML = { css: 'https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.css', js: 'https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.js',
    rtl: 'https://cdn.jsdelivr.net/npm/@mapbox/mapbox-gl-rtl-text@0.2.3/mapbox-gl-rtl-text.min.js', style: 'https://tiles.openfreemap.org/styles/liberty' };
  var mlReady = null, mlCss = false;
  function loadMap() {
    if (mlReady) return mlReady;
    mlReady = new Promise(function (res, rej) {
      if (window.maplibregl) return res(window.maplibregl);
      if (!mlCss) { mlCss = true; var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = ML.css; document.head.appendChild(l); }
      var timer = setTimeout(function () { if (!window.maplibregl) { mlReady = null; rej(new Error('map_timeout')); } }, 12000);
      var s = document.createElement('script'); s.src = ML.js; s.async = true;
      s.onload = function () {
        clearTimeout(timer);
        /* Arabic place names on the map need the RTL shaping plugin, or they draw back to front */
        try { if (window.maplibregl.getRTLTextPluginStatus() === 'unavailable') window.maplibregl.setRTLTextPlugin(ML.rtl, false); } catch (e) { }
        res(window.maplibregl);
      };
      s.onerror = function () { clearTimeout(timer); mlReady = null; rej(new Error('map')); };
      document.head.appendChild(s);
    });
    return mlReady;
  }
  function circle(lat, lng, m) {
    var pts = [], R = 6371000, d = m / R, la = lat * Math.PI / 180, lo = lng * Math.PI / 180;
    for (var i = 0; i <= 64; i++) {
      var b = i / 64 * 2 * Math.PI, la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
      var lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
      pts.push([lo2 * 180 / Math.PI, la2 * 180 / Math.PI]);
    }
    return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} };
  }
  function dist(m) { return m >= 1000 ? (m >= 10000 ? Math.round(m / 1000) : (m / 1000).toFixed(1)) + (AR ? ' كم' : ' km') : Math.max(10, Math.round(m / 10) * 10) + (AR ? ' م' : ' m'); }
  /* sunrise and sunset for the golden window, the same formulas as the server (api/_sun.js) */
  function sunTimes(lat, lng) {
    var PI = Math.PI, rad = PI / 180, J1970 = 2440588, J2000 = 2451545, e = rad * 23.4397, now = new Date();
    var noon = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 8));   /* 12:00 UAE */
    if (now.getUTCHours() >= 20) noon = new Date(noon.getTime() + 864e5);
    var d = noon.valueOf() / 864e5 - 0.5 + J1970 - J2000, lw = rad * -lng, phi = rad * lat;
    var n = Math.round(d - 0.0009 - lw / (2 * PI)), ds = 0.0009 + lw / (2 * PI) + n;
    var M = rad * (357.5291 + 0.98560028 * ds), C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)), Lg = M + C + rad * 102.9372 + PI;
    var dec = Math.asin(Math.sin(Lg) * Math.sin(e)), Jn = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * Lg);
    var w = Math.acos((Math.sin(-0.833 * rad) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec)));
    var Js = J2000 + (0.0009 + (w + lw) / (2 * PI) + n) + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * Lg);
    var j2d = function (j) { return new Date((j + 0.5 - J1970) * 864e5); };
    return { rise: j2d(Jn - (Js - Jn)), set: j2d(Js) };
  }
  function hm(d) { try { return d.toLocaleTimeString(AR ? 'ar-AE' : 'en-AE', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dubai' }); } catch (e) { return ''; } }
  function got(id) { var st = (S.state && S.state.stamps) || {}; return st[id] || null; }
  function liveCps() { return DATA.cp.filter(function (c) { return c.lat != null; }); }
  function art(c) { var x = got(c.id); return x && x.g && c.g ? c.g : c.i; }
  function link(u) { return u ? (AR ? '/ar' + u : u) : ''; }
  /* the tap-a-stamp window: what it is, what it pays, how far, how to get there */
  function openPop(me, c) {
    if (L !== me) return;
    me.sel = c.id;
    var el = me.box.querySelector('.pp-pop'), x = me.buf.length ? me.buf[me.buf.length - 1] : null, cr = DATA.credit || {};
    var have = got(c.id), product = c.k === 'true' || c.k === 'assigned';
    var amt = c.k === 'city' ? cr.city : c.k === 'stall' ? cr.stall : cr.stamp, gold = '';
    if (product) {
      var t = sunTimes(c.lat, c.lng), w = 30 * 60000, now = Date.now();
      var open = [t.rise, t.set].some(function (z) { return Math.abs(now - z) <= w; });
      gold = open ? f(T.goldNow, { a: cr.golden }) : f(T.goldTimes, { a: cr.golden, m: hm(new Date(t.rise - w)) + '–' + hm(new Date(+t.rise + w)), e: hm(new Date(t.set - w)) + '–' + hm(new Date(+t.set + w)) });
    }
    var dm = x ? Math.max(0, km(x.lat, x.lng, c.lat, c.lng) * 1000 - c.r) : null;
    var dirs = 'https://www.google.com/maps/dir/?api=1&destination=' + c.lat + ',' + c.lng;
    el.innerHTML = '<button type="button" class="pp-pop-x" aria-label="' + h(T.close) + '">×</button>' +
      '<div class="pp-pop-row"><img src="' + h(art(c)) + '" alt="" width="64" height="79"><div>' +
      '<b class="pp-pop-n">' + h(nm(c)) + '</b><span class="pp-pop-e">' + h(AR ? (EM_AR[c.e] || c.e) : c.e) + '</span>' +
      '<span class="pp-chip' + (have ? ' on' : '') + '">' + h(have ? T.chipGot : T.chipNot) + '</span></div></div>' +
      (have ? '' : '<p class="pp-pop-c">' + h(f(T.onCheck, { a: amt })) + (c.k === 'city' ? ' · ' + h(T.starter) : '') + '</p>') +
      (gold && !have ? '<p class="pp-pop-g">' + h(gold) + '</p>' : '') + (c.nt && !have ? '<p class="pp-pop-g">' + h(f(T.nightNote, { a: cr.night })) + '</p>' : '') +
      ((AR ? c.ha : c.he) ? '<p class="pp-pop-h">' + h(AR ? c.ha : c.he) + '</p>' : '') +
      '<p class="pp-pop-d">' + (dm != null ? h(dm === 0 ? T.inside : f(dm > 1000 ? T.away : T.toGo, { d: dist(dm) })) : '') + '</p>' +
      '<div class="pp-pop-b"><a class="pp-btn" href="' + h(dirs) + '" target="_blank" rel="noopener">' + h(T.dirs) + '</a>' +
      (c.u ? '<a class="pp-btn pp-ghost" href="' + h(link(c.u)) + '">' + h(T.details) + '</a>' : '') + '</div>' +
      '<p class="pp-small">' + h(T.passenger) + '</p>';
    el.hidden = false; el.setAttribute('aria-label', nm(c));
    el.querySelector('.pp-pop-x').addEventListener('click', function () { closePop(me); });
    try { el.querySelector('.pp-pop-x').focus(); } catch (e) { }
    el.querySelector('.pp-pop-b a').addEventListener('click', function () { track('passport_directions', { checkpoint: c.id }); });
    if (me.map && me.ready) {
      me.map.getSource('pp-cp').setData(circle(c.lat, c.lng, c.r));
      Object.keys(me.pins || {}).forEach(function (id) { me.pins[id].getElement().classList.toggle('sel', id === c.id); });
    }
    track('passport_stamp_tap', { checkpoint: c.id });
  }
  function closePop(me) {
    if (L !== me) return;
    var was = me.sel; me.sel = null; var el = me.box.querySelector('.pp-pop'); el.hidden = true; el.innerHTML = '';
    if (was && me.pins && me.pins[was]) { try { me.pins[was].getElement().focus({ preventScroll: true }); } catch (e) { } }
    Object.keys(me.pins || {}).forEach(function (id) { me.pins[id].getElement().classList.remove('sel'); });
    if (me.cp && me.map && me.ready) me.map.getSource('pp-cp').setData(circle(me.cp.lat, me.cp.lng, me.cp.r));
  }
  function showAll(me) {
    if (L !== me || !me.map) return;
    var gl = window.maplibregl, cs = liveCps(), b = new gl.LngLatBounds([cs[0].lng, cs[0].lat], [cs[0].lng, cs[0].lat]);
    cs.forEach(function (c) { b.extend([c.lng, c.lat]); });
    var x = me.buf.length ? me.buf[me.buf.length - 1] : null; if (x) b.extend([x.lng, x.lat]);
    me.map.fitBounds(b, { padding: 50, duration: 800 });
  }
  var EM_AR = { 'Abu Dhabi': 'أبوظبي', 'Dubai': 'دبي', 'Sharjah': 'الشارقة', 'Ajman': 'عجمان', 'Umm Al Quwain': 'أم القيوين', 'Ras Al Khaimah': 'رأس الخيمة', 'Fujairah': 'الفجيرة' };
  var L = null;   /* the open live view; every callback checks it is still its own view (L === me) */
  function here() {
    if (S.busy || L) return;
    if (read('sb_pp_c') !== '1') { S.ask = 'consent'; render(); return; }
    if (!navigator.geolocation) { S.result = { no: T.noGeo }; render(); return; }
    S.result = null; render(); openLive();
  }
  function noMap(me) {
    if (L !== me || me.ready) return;
    var el = me.box.querySelector('#pp-lv-map'); if (!el) return;
    try { if (me.map) me.map.remove(); } catch (e) { } me.map = null;
    el.classList.add('pp-lv-nomap'); el.innerHTML = '<p class="pp-lv-wait">' + h(T.noMap) + '</p>';
  }
  function openLive() {
    var box = document.createElement('div');
    box.className = 'pp-live'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', T.liveH);
    box.innerHTML = '<div class="pp-lv-top"><b class="pp-lv-h">' + h(T.liveH) + '</b><button type="button" class="pp-lv-x" aria-label="' + h(T.close) + '">×</button></div>' +
      '<div class="pp-lv-wrap"><div class="pp-lv-map" id="pp-lv-map"><p class="pp-lv-wait">' + h(T.locating) + '</p></div>' +
      '<button type="button" class="pp-lv-all">' + h(T.showAll) + '</button><div class="pp-pop" role="dialog" hidden></div></div>' +
      '<div class="pp-lv-sheet"><p class="pp-lv-cp"></p><p class="pp-lv-d" aria-live="polite">' + h(T.locating) + '</p><p class="pp-lv-a"></p>' +
      '<button type="button" class="pp-btn pp-big pp-lv-go" disabled>' + h(T.collect) + '</button><p class="pp-small pp-lv-park">' + h(T.park) + '</p><div class="pp-lv-res"></div></div>';
    document.body.appendChild(box); document.documentElement.classList.add('pp-live-on');
    var me = L = { box: box, buf: [], map: null, cp: null, fitted: '', watch: null, busy: false, done: false, back: document.activeElement };
    var q = function (s) { return me.box.querySelector(s); };
    q('.pp-lv-x').addEventListener('click', closeLive);
    q('.pp-lv-go').addEventListener('click', collect);
    q('.pp-lv-all').addEventListener('click', function () { showAll(me); });
    document.addEventListener('keydown', escClose);
    try { q('.pp-lv-x').focus(); } catch (e) { }
    me.watch = navigator.geolocation.watchPosition(function (p) { onFix(me, p); }, function (e) {
      if (L !== me) return; q('.pp-lv-d').textContent = e && e.code === 1 ? T.denied : T.err;
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
    loadMap().then(function (gl) {
      if (L !== me) return;
      var el = q('#pp-lv-map');
      try {
        me.map = new gl.Map({ container: el, style: ML.style, center: [54.9, 24.6], zoom: 6, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
      } catch (e) { return noMap(me); }   /* no WebGL */
      var w = el.querySelector('.pp-lv-wait'); if (w) w.remove();
      me.map.touchZoomRotate.disableRotation();
      var styleTimer = setTimeout(function () { noMap(me); }, 15000);
      me.map.on('error', function () { if (!me.ready) { clearTimeout(styleTimer); noMap(me); } });
      me.map.on('load', function () {
        clearTimeout(styleTimer);
        if (L !== me || !me.map) return;
        try { var at = el.querySelector('.maplibregl-ctrl-attrib'); if (at) at.classList.remove('maplibregl-compact-show'); } catch (e) { }
        me.map.addSource('pp-cp', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        me.map.addLayer({ id: 'pp-cp-f', type: 'fill', source: 'pp-cp', paint: { 'fill-color': '#3B2F5C', 'fill-opacity': 0.14 } });
        me.map.addLayer({ id: 'pp-cp-l', type: 'line', source: 'pp-cp', paint: { 'line-color': '#3B2F5C', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } });
        me.map.addSource('pp-acc', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        me.map.addLayer({ id: 'pp-acc-f', type: 'fill', source: 'pp-acc', paint: { 'fill-color': '#3F6B3A', 'fill-opacity': 0.12 } });
        /* every live stamp on the map, tappable; collected in colour (gold if golden), the rest greyed */
        me.pins = {};
        liveCps().forEach(function (c) {
          var e = document.createElement('button'); e.type = 'button'; e.className = 'pp-pinm' + (got(c.id) ? ' on' : '') + (got(c.id) && got(c.id).g ? ' gold' : '');
          e.setAttribute('aria-label', nm(c)); e.innerHTML = '<img src="' + h(art(c)) + '" alt="">';
          e.addEventListener('click', function (ev) { ev.stopPropagation(); openPop(me, c); });
          me.pins[c.id] = new gl.Marker({ element: e }).setLngLat([c.lng, c.lat]).addTo(me.map);
          e.setAttribute('aria-label', nm(c)); e.setAttribute('data-id', c.id);   /* MapLibre writes its own label */
        });
        me.map.on('click', function () { closePop(me); });
        me.ready = true; if (me.buf.length) paintLive(me, me.buf[me.buf.length - 1]); else showAll(me);
      });
    }).catch(function () { noMap(me); });
    track('passport_live_open', {});
  }
  function escClose(e) { if (e.key !== 'Escape') return; if (L && L.sel) closePop(L); else closeLive(); }
  function closeLive() {
    var me = L; if (!me) return;
    L = null;
    try { navigator.geolocation.clearWatch(me.watch); } catch (e) { }
    try { if (me.map) me.map.remove(); } catch (e) { }
    me.map = null; me.box.remove(); me.buf = [];   /* drop every reading */
    document.documentElement.classList.remove('pp-live-on'); document.removeEventListener('keydown', escClose);
    render();
    try { var b = document.getElementById('pp-here'); (b || me.back).focus(); } catch (e) { }
  }
  function onFix(me, p) {
    if (L !== me || me.done) return;
    /* the fix's own time, measured against the freshest fix seen, so a cached or late fix is dropped even when the
       location clock and the page clock disagree */
    var lag = p.timestamp ? Date.now() - p.timestamp : 0;
    me.lag = me.lag == null ? lag : Math.min(me.lag, lag);
    var age = lag - me.lag;
    if (age > 15000) return;
    var t = Date.now() - age;
    var x = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, speed: p.coords.speed, t: t };
    me.buf.push(x); me.buf = me.buf.filter(function (y) { return x.t - y.t < 60000; });
    paintLive(me, x);
  }
  /* an earlier reading 3 to 60 seconds old that shows the phone standing still: the pair the server will check */
  function calm(y, x) { var dt = x.t - y.t; return dt >= 3000 && dt <= 60000 && km(y.lat, y.lng, x.lat, x.lng) * 1e6 / dt <= 5; }
  function nearest(x) {
    var best = null, bd = 1e12;
    DATA.cp.forEach(function (c) { if (c.lat == null) return; var d = km(x.lat, x.lng, c.lat, c.lng) * 1000; if (d < bd) { bd = d; best = c; } });
    return best ? { c: best, d: bd } : null;
  }
  function paintLive(me, x) {
    if (L !== me || !x) return;
    var q = function (s) { return me.box.querySelector(s); }, n = nearest(x), gl = window.maplibregl;
    var prev = me.buf.length > 1 ? me.buf[me.buf.length - 2] : null;
    var moving = (x.speed != null && x.speed > 7) || !!(prev && x.t - prev.t >= 2000 && km(prev.lat, prev.lng, x.lat, x.lng) * 1e6 / (x.t - prev.t) > 7);
    var inside = !!(n && n.d <= n.c.r), okAcc = x.acc <= 100;
    var older = me.buf.filter(function (y) { return calm(y, x); });
    q('.pp-lv-cp').textContent = n ? (T.nearest + ' ' + nm(n.c)) : T.farNone;
    var gap = n ? n.d - n.c.r : 0;
    if (me.sel && byId[me.sel]) { var sc = byId[me.sel], sd = Math.max(0, km(x.lat, x.lng, sc.lat, sc.lng) * 1000 - sc.r), pd = me.box.querySelector('.pp-pop-d'); if (pd) pd.textContent = sd === 0 ? T.inside : f(sd > 1000 ? T.away : T.toGo, { d: dist(sd) }); }
    q('.pp-lv-d').textContent = !n ? '' : inside ? T.inside : f(gap > 1000 ? T.away : T.toGo, { d: dist(gap) });
    q('.pp-lv-d').className = 'pp-lv-d' + (inside ? ' in' : '');
    q('.pp-lv-a').textContent = moving ? T.moving : !okAcc ? f(T.waitFix, { a: Math.round(x.acc) }) + ' ' + T.fixTip : f(T.accNow, { a: Math.round(x.acc) });
    q('.pp-lv-a').className = 'pp-lv-a' + (!okAcc || moving ? ' warn' : '');
    var go = q('.pp-lv-go');
    if (me.busy) { go.disabled = true; go.textContent = T.checking; }
    else { go.disabled = !(inside && okAcc && !moving && older.length > 0); go.textContent = inside && !older.length && okAcc && !moving ? T.holdStill : T.collect; }
    if (!me.map || !me.ready || !gl) return;
    if (!me.me) { var d = document.createElement('div'); d.className = 'pp-me'; d.innerHTML = '<i></i>'; me.me = new gl.Marker({ element: d }).setLngLat([x.lng, x.lat]).addTo(me.map); }
    else me.me.setLngLat([x.lng, x.lat]);
    /* a weak fix (indoors, 2 km) gets no giant ring; the dot alone says where we think you are */
    me.map.getSource('pp-acc').setData(x.acc <= 1000 ? circle(x.lat, x.lng, x.acc) : { type: 'FeatureCollection', features: [] });
    if (n && (!me.cp || me.cp.id !== n.c.id)) {
      me.cp = n.c; if (!me.sel) me.map.getSource('pp-cp').setData(circle(n.c.lat, n.c.lng, n.c.r));
      Object.keys(me.pins || {}).forEach(function (id) { me.pins[id].getElement().classList.toggle('near', id === n.c.id); });
    }
    var key = n ? n.c.id : '';
    if (me.fitted !== key && !me.sel) {
      me.fitted = key;
      var b = new gl.LngLatBounds([x.lng, x.lat], [x.lng, x.lat]);
      if (n) circle(n.c.lat, n.c.lng, n.c.r).geometry.coordinates[0].forEach(function (pt) { b.extend(pt); });
      me.map.fitBounds(b, { padding: 70, maxZoom: 17, duration: me.fits ? 900 : 0 }); me.fits = (me.fits || 0) + 1;
    } else if (!me.sel && !me.map.getBounds().contains([x.lng, x.lat])) me.map.easeTo({ center: [x.lng, x.lat], duration: 600 });
  }
  function collect() {
    var me = L; if (!me || me.busy) return;
    var b = me.buf[me.buf.length - 1]; if (!b || Date.now() - b.t > 20000) return;
    var a = null;
    for (var i = me.buf.length - 2; i >= 0; i--) { if (calm(me.buf[i], b)) { a = me.buf[i]; break; } }
    var n = nearest(b); if (!a || !n) return;
    me.busy = true; var q = function (s) { return me.box.querySelector(s); }, go = q('.pp-lv-go'), at = { lat: b.lat, lng: b.lng };
    go.disabled = true; go.textContent = T.checking;
    var again = function () { me.busy = false; paintLive(me, me.buf[me.buf.length - 1]); };
    api({ action: 'stamp', id: n.c.id, fix: { lat: b.lat, lng: b.lng, acc: b.acc, speed: b.speed },
      fix2: { lat: a.lat, lng: a.lng, speed: a.speed, dt: Math.round((b.t - a.t) / 1000) } }).then(function (j) {
      a = b = null;
      if (j.state) S.state = j.state;
      if (j.reason === 'signed_out') { if (L === me) closeLive(); signOut(); return; }
      var c = byId[j.id] || n.c;
      if (j.ok) {
        /* the stamp is recorded whatever happens to this view, so track it and show it on the page first */
        track('stamp_collected', { checkpoint: j.id, golden: j.golden ? 1 : 0 });
        if (j.golden) track('golden_stamp', { checkpoint: j.id });
        if (j.set7) track('set_completed', { set: 'seven-emirates' });
        if (j.credit) track('credit_issued', { value: j.credit, currency: 'AED', checkpoint: j.id });
        S.result = { ok: nm(c), j: j };
        if (L !== me) { render(); return; }
        me.done = true; me.busy = false; try { navigator.geolocation.clearWatch(me.watch); } catch (e) { } me.buf = []; closePop(me);
        var extra = [j.golden ? T.golden : '', j.night ? T.night : '', j.set7 ? T.set7 : ''].filter(Boolean).join(' '), res = q('.pp-lv-res');
        var src = j.golden && c.g ? c.g : c.i, rot = (Math.random() * 6 - 3).toFixed(1);
        res.innerHTML = '<div class="pp-lv-stamp" style="--rot:' + rot + 'deg">' + (src ? '<img src="' + h(src) + '" alt="">' : '') + '</div><h3>' + h(T.okH) + ': ' + h(nm(c)) + '</h3>' +
          (extra ? '<p>' + h(extra) + '</p>' : '') + (j.credit ? '<p>' + h(f(T.creditNote, { a: j.credit })) + '</p>' : '') + (j.capped ? '<p>' + h(T.capNote) + '</p>' : '') +
          '<p class="pp-lv-prog">' + h(f(T.progress, { n: liveCps().filter(function (k) { return got(k.id); }).length, t: liveCps().length })) + '</p>' +
          (function () { var nx = null, nd = 1e12; liveCps().forEach(function (k) { if (got(k.id) || k.id === c.id) return; var dd = km(at.lat, at.lng, k.lat, k.lng) * 1000; if (dd < nd) { nd = dd; nx = k; } });
            return nx ? '<p class="pp-small">' + h(f(T.nextNear, { n: nm(nx), d: dist(nd) })) + '</p>' : ''; })() +
          '<div class="pp-row" style="justify-content:center"><button type="button" class="pp-btn pp-lv-share">' + h(T.share) + '</button><button type="button" class="pp-btn pp-ghost pp-lv-done">' + h(T.done) + '</button></div>';
        res.className = 'pp-lv-res ok'; ['.pp-lv-cp', '.pp-lv-d', '.pp-lv-a', '.pp-lv-go', '.pp-lv-park'].forEach(function (k) { var e = q(k); if (e) e.style.display = 'none'; });
        var dn = res.querySelector('.pp-lv-done'); dn.addEventListener('click', closeLive); try { dn.focus(); } catch (e) { }
        res.querySelector('.pp-lv-share').addEventListener('click', function (ev) { shareStamp(c, j.golden, ev.currentTarget); });
        if (me.pins && me.pins[c.id]) { var pe = me.pins[c.id].getElement(); pe.classList.add('on'); if (j.golden) pe.classList.add('gold'); var pi = pe.querySelector('img'); if (pi) pi.src = art(c); }
      } else {
        if (L !== me) return;
        var why = j.reason === 'far' ? f(T.far, { n: nm(n.c), d: j.away || '' }) : (T[j.reason] || (j.reason === 'slow_down' ? T.slow : T.err));
        var r = q('.pp-lv-res'); r.className = 'pp-lv-res no'; r.innerHTML = '<p>' + h(why) + '</p>';
        again();
      }
    }).catch(function (err) { try { console.error('[passport] collect', err && err.message); } catch (x) { } if (L !== me) return; var r = q('.pp-lv-res'); r.className = 'pp-lv-res no'; r.innerHTML = '<p>' + h(T.err) + '</p>'; again(); });
  }

  /* share: the stamp image and a line, never the location or the credit */
  function shareStamp(c, golden, btn) {
    var url = 'https://www.sahraandbeyond.ae' + (AR ? '/ar/passport/' : '/passport/'), text = f(T.shareText, { n: nm(c) }), src = golden && c.g ? c.g : c.i;
    track('card_shared', { checkpoint: c.id, golden: golden ? 1 : 0 });
    var copy = function () { try { navigator.clipboard.writeText(text + ' ' + url).then(function () { btn.textContent = T.copied; }).catch(function () { }); } catch (e) { } };
    if (!navigator.share) return copy();
    fetch(src).then(function (r) { return r.blob(); }).then(function (bl) {
      var file = new File([bl], c.id + '-stamp.webp', { type: bl.type || 'image/webp' });
      var data = navigator.canShare && navigator.canShare({ files: [file] }) ? { files: [file], text: text + ' ' + url } : { text: text, url: url };
      return navigator.share(data);
    }).catch(function (e) { if (!e || e.name !== 'AbortError') { try { navigator.share({ text: text, url: url }).catch(function (e2) { if (!e2 || e2.name !== 'AbortError') copy(); }); } catch (x) { copy(); } } });
  }

  /* ---------- render ---------- */
  function fmtLaunch() {
    var d = new Date(DATA.launch);
    try { return d.toLocaleString(AR ? 'ar-AE' : 'en-AE', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dubai' }); } catch (e) { return d.toUTCString(); }
  }
  function paintStamps() {
    var st = (S.state && S.state.stamps) || {};
    [].forEach.call(document.querySelectorAll('.pp-card'), function (el) {
      var x = st[el.getAttribute('data-id')]; el.classList.toggle('on', !!x); el.classList.toggle('gold', !!(x && x.g));
      var im = el.querySelector('.pp-art img');
      if (im) { if (!im.getAttribute('data-plain')) im.setAttribute('data-plain', im.getAttribute('src')); var gsrc = im.getAttribute('data-gold'); im.setAttribute('src', x && x.g && gsrc ? gsrc : im.getAttribute('data-plain')); }
      var s = el.querySelector('.pp-state'); if (s) s.textContent = x ? f(T.got, { d: x.d }) + (x.g ? ' · ' + T.goldTag : '') : '';
    });
    [].forEach.call(document.querySelectorAll('.pp-dot'), function (el) {
      var x = st[el.getAttribute('data-id')]; el.classList.toggle('on', !!x); el.classList.toggle('gold', !!(x && x.g));
    });
  }
  function render() {
    var html = '';
    if (IN_APP) html += '<div class="pp-warn"><p>' + h(f(T.inApp, { app: APP || T.thisApp })) + '</p><button type="button" class="pp-btn pp-ghost" id="pp-copy">' + h(T.copyLink) + '</button></div>';
    var open = new Date() >= new Date(DATA.launch);
    if (!S.session) {
      html += '<div class="pp-panel"><h2>' + h(T.signinH) + '</h2><p>' + h(T.signinP) + '</p>' +
        (open ? '' : '<p class="pp-small">' + h(f(T.opens, { d: fmtLaunch() })) + '</p>') +
        '<label class="pp-check"><input type="checkbox" id="pp-mkt"> <span>' + h(T.mkt) + '</span></label>' +
        '<button class="pp-btn pp-big" id="pp-in" type="button"' + (S.busy ? ' disabled' : '') + '>' + h(T.signin) + '</button>' +
        '<p class="pp-small" style="margin-top:12px">' + h(T.adult) + '</p>' + (S.msg ? '<p class="pp-msg no">' + h(S.msg) + '</p>' : '') + '</div>';
    } else {
      var st = S.state || { stamps: {}, credit: 0, cap: DATA.cap };
      var n = Object.keys(st.stamps || {}).length, tot = DATA.cp.filter(function (c) { return c.lat != null; }).length;
      var pct = Math.min(100, Math.round((st.credit || 0) / (st.cap || DATA.cap) * 100));
      html += '<div class="pp-panel"><p class="pp-small">' + h(T.hi) + ' ' + h(S.email || '') + '</p>' +
        '<div class="pp-stats"><span>' + h(T.stamps) + ' <b>' + n + '/' + tot + '</b></span><span>' + h(T.month) + ' <b>AED ' + (st.credit || 0) + '</b> ' + h(f(T.ofCap, { c: st.cap || DATA.cap })) + '</span></div>' +
        '<div class="pp-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></div>' +
        (open ? '' : '<p class="pp-small">' + h(f(T.opens, { d: fmtLaunch() })) + '</p>');
      if (S.ask === 'consent') {
        html += '<div class="pp-msg ok"><h3>' + h(T.consentH) + '</h3><p>' + h(T.consentP) + ' <a href="#privacy">' + h(T.privacy) + '</a></p><div class="pp-row"><button class="pp-btn" id="pp-ok" type="button">' + h(T.agree) + '</button><button class="pp-btn pp-ghost" id="pp-no" type="button">' + h(T.cancel) + '</button></div></div>';
      } else if (S.ask === 'delete') {
        html += '<div class="pp-msg no"><p>' + h(T.delQ) + '</p><div class="pp-row"><button class="pp-btn" id="pp-dy" type="button">' + h(T.delYes) + '</button><button class="pp-btn pp-ghost" id="pp-dn" type="button">' + h(T.cancel) + '</button></div></div>';
      } else {
        html += '<p style="margin:12px 0 0">' + h(f(T.places, { n: tot })) + '</p><button class="pp-btn pp-big" id="pp-here" type="button" style="margin-top:12px"' + (S.busy || !open ? ' disabled' : '') + '>' + h(S.busy && S.msg ? S.msg : T.here) + '</button>' +
          '<p class="pp-small" style="margin-top:10px">' + h(T.park) + '</p>';
      }
      if (S.result && S.result.ok) {
        var j = S.result.j, extra = [j.golden ? T.golden : '', j.night ? T.night : '', j.set7 ? T.set7 : ''].filter(Boolean).join(' ');
        html += '<div class="pp-msg ok" role="status"><h3>' + h(T.okH) + ': ' + h(S.result.ok) + '</h3>' + (extra ? '<p>' + h(extra) + '</p>' : '') +
          (j.credit ? '<p>' + h(f(T.creditNote, { a: j.credit })) + '</p>' : '') + (j.capped ? '<p>' + h(T.capNote) + '</p>' : '') + '</div>';
      } else if (S.result && S.result.no) {
        html += '<div class="pp-msg no" role="status"><h3>' + h(T.noH) + '</h3><p>' + h(S.result.no) + '</p></div>';
      } else if (S.msg && !S.busy) html += '<p class="pp-msg no">' + h(S.msg) + '</p>';
      html += '<p class="pp-links"><button type="button" id="pp-out">' + h(T.signout) + '</button> · <button type="button" id="pp-del">' + h(T.del) + '</button></p></div>';
    }
    app.innerHTML = html;
    var on = function (id, fn) { var e = document.getElementById(id); if (e) e.addEventListener('click', fn); };
    on('pp-in', function () { var m = document.getElementById('pp-mkt'); S.msg = ''; startSignin(!!(m && m.checked)); });
    on('pp-here', here);
    on('pp-copy', function (ev) { var b = ev.currentTarget; try { navigator.clipboard.writeText(location.href.split('?')[0]).then(function () { b.textContent = T.copied; }); } catch (e) { } });
    on('pp-ok', function () { store('sb_pp_c', '1'); S.ask = null; here(); });
    on('pp-no', function () { S.ask = null; render(); });
    on('pp-out', function () { signOut(); });
    on('pp-del', function () { S.ask = 'delete'; render(); });
    on('pp-dn', function () { S.ask = null; render(); });
    on('pp-dy', function () {
      S.ask = null; S.busy = true; render();
      api({ action: 'delete' }).then(function (j) { S.busy = false; if (j.ok) { signOut(true); S.msg = ''; app.insertAdjacentHTML('beforeend', '<p class="pp-msg ok">' + h(T.deleted) + '</p>'); store('sb_pp_c', null); } else { S.msg = T.err; render(); } });
    });
    paintStamps();
  }

  if (!finishFromRedirect()) {
    render();
    if (S.session) api({ action: 'state' }).then(function (j) { if (j.reason === 'signed_out') return signOut(); if (j.ok) { S.state = j.state; if (j.email) S.email = j.email; render(); match(); } }).catch(function () { });
  }
})();
