/* Sahra & Beyond — Meta Pixel + Conversions API bridge
   -----------------------------------------------------------------------
   Pixel ID 1392180882887027 (Sahra & Beyond). A Pixel ID is not a secret —
   it is visible in page source by design. The CAPI *access token* is the
   secret, and it lives only in a Vercel env var, never in this repo.

   What this does:
     - loads the Meta browser pixel and fires PageView
     - fires ViewContent automatically on product pages, read from the
       Product JSON-LD already in the page head (no per-product wiring)
     - exposes window.sbMeta(name, customData, userData) for other scripts
     - manual advanced matching: window.sbMatch(...) keeps SHA-256 hashes of what a known shopper told us (7 Dec 2026)
     - sends a matching server-side copy of every event to /api/meta-capi

   Deduplication: every event carries an event_id sent BOTH browser-side and
   server-side. Meta collapses the pair into one event. Without this you would
   double-count everything.
*/
(function () {
  'use strict';

  var PIXEL_ID = '1392180882887027';

  var CAPI_ENDPOINT = '/api/meta-capi';

  if (!PIXEL_ID || PIXEL_ID.indexOf('REPLACE') === 0) {
    if (window.console && console.warn) {
      console.warn('[sahra] Meta pixel not configured — set PIXEL_ID in /assets/meta-pixel.js');
    }
    window.sbMeta = function () {};
    return;
  }

  /* ---- Meta base pixel (standard snippet) ----------------------------- */
  !function (f, b, e, v, n, t, s) {
    if (f.fbq) return; n = f.fbq = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
    };
    if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = [];
    /* 29 Oct 2026 (site speed): the library downloads once the page has loaded (ga4.js sbLater); fbq queues until then */
    (window.sbLater || function (g) { g(); })(function () {
      t = b.createElement(e); t.async = !0; t.src = v;
      s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    });
  }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');

  /* ---- Manual advanced matching (7 Dec 2026) ----------------------------
     Handoff claude/HANDOFF-Website-checkout-event-and-advanced-matching-7-Dec-2026.md. Meta's diagnostic: "You have not
     set up manual advanced matching" (match quality 6.1/10). When a shopper tells us who they are (My account or Passport
     sign-in, an email sign-up form), window.sbMatch({ email, phone, first, last, city, country }) puts each detail in the
     form Meta asks for, hashes it with SHA-256 in this browser, and keeps ONLY the hashes (localStorage 'sb_um', 180 days).
     Nothing plain is stored, and nothing goes in a URL. Faheem, 7 Dec 2026: "Hash in browser, keep hashes only".
     The hashes go to the browser pixel through fbq('init', PIXEL_ID, hashes) on every later page (Meta takes values that
     are already hashed as they are), and to /api/meta-capi as user_data on every event (it passes 64-character hashes on,
     beside fbp and fbc). A different email starts a fresh set (a shared phone). Signing out of My account or the Passport
     calls sbMatch.clear(). The privacy policy names this (policies.html, r182). */
  var UM_KEY = 'sb_um', HEX64 = /^[a-f0-9]{64}$/, UM_FIELDS = ['em', 'ph', 'fn', 'ln', 'ct', 'country'];
  function umRead() {
    try {
      var o = JSON.parse(localStorage.getItem(UM_KEY) || 'null');
      if (!o || typeof o !== 'object') return null;
      if (o.at && Date.now() - o.at > 180 * 864e5) { localStorage.removeItem(UM_KEY); return null; }
      return o;
    } catch (e) { return null; }
  }
  function umWrite(o) { try { if (o) localStorage.setItem(UM_KEY, JSON.stringify(o)); else localStorage.removeItem(UM_KEY); } catch (e) {} }
  /* the stored hashes, in Meta's field names, or null */
  function umHashes() {
    var o = umRead(), out = {}, n = 0;
    if (!o) return null;
    UM_FIELDS.forEach(function (k) { if (HEX64.test(o[k] || '')) { out[k] = o[k]; n++; } });
    return n ? out : null;
  }
  /* Meta's normalising rules (developers.facebook.com, Customer information parameters) */
  function nEmail(v) { v = String(v == null ? '' : v).trim().toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : ''; }
  /* digits only, country code first, no + or 00. UAE numbers written 05x... or 5x... get 971. */
  function nPhone(v) {
    var d = String(v == null ? '' : v).replace(/\D/g, '').replace(/^00/, '');
    if (/^0\d{8,9}$/.test(d)) d = '971' + d.slice(1);
    else if (/^5\d{8}$/.test(d)) d = '971' + d;
    else if (/^9710\d{8,9}$/.test(d)) d = '971' + d.slice(4);   /* +971 050... -> 97150... */
    return d.length >= 8 && d.length <= 15 ? d : '';
  }
  /* names and city: lower case, no spaces or punctuation (Abu Dhabi -> abudhabi); Arabic letters are kept */
  var STRIP = null;
  try { STRIP = new RegExp('[\\s\\p{P}\\p{S}]', 'gu'); } catch (e) {}
  function nText(v) {
    v = String(v == null ? '' : v);
    try { v = v.normalize('NFKC'); } catch (e) {}
    v = v.trim().toLowerCase();
    return STRIP ? v.replace(STRIP, '') : v.replace(/[\s.,'"`~!@#$%^&*()_+=\[\]{}|\\:;<>?\/-]/g, '');
  }
  function nCountry(v) { v = String(v == null ? '' : v).trim().toLowerCase(); return /^[a-z]{2}$/.test(v) ? v : ''; }
  function sha256(s) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }
  function sbMatch(info) {
    try {
      if (!info || !window.crypto || !crypto.subtle || !window.TextEncoder) return Promise.resolve(umHashes());
      var plain = { em: nEmail(info.email), ph: nPhone(info.phone), fn: nText(info.first), ln: nText(info.last), ct: nText(info.city), country: nCountry(info.country) };
      var keys = UM_FIELDS.filter(function (k) { return plain[k]; });
      if (!keys.length) return Promise.resolve(umHashes());
      return Promise.all(keys.map(function (k) { return sha256(plain[k]); })).then(function (hs) {
        var fresh = {}, cur = umRead() || {}, next, k;
        keys.forEach(function (key, i) { fresh[key] = hs[i]; });
        next = (fresh.em && cur.em && fresh.em !== cur.em) ? {} : cur;   /* someone else's email: start again */
        for (k in fresh) next[k] = fresh[k];
        next.at = Date.now();
        umWrite(next);
        return umHashes();
      }).catch(function () { return umHashes(); });
    } catch (e) { return Promise.resolve(null); }
  }
  sbMatch.clear = function () { umWrite(null); };
  window.sbMatch = sbMatch;

  /* ---- Browser IDs for matching (11 Dec 2026, Faheem: "send IP, user agent, fbp/fbc, external_id and the matching
     event_id on every server event") ------------------------------------------------------------------------------
     The library loads only after the page has (sbLater), so on a shopper's first page Meta had not yet written _fbp,
     and _fbc only once it ran: the server copies of the first PageView and ViewContent went without either. Meta's own
     formats are written here first (fb.1.<ms>.<random> and fb.1.<ms>.<fbclid>, which the pixel adopts as they are), on
     .sahraandbeyond.ae so the Shopify checkout subdomain reads the same ones. external_id is a random visitor ID
     (cookie sb_vid, no personal data), sent SHA-256 hashed to both the pixel and the server copy, so Meta can join a
     visitor's events across pages and days. The privacy policy already names "a cookie ID". */
  var LIVE_HOST = /(^|\.)sahraandbeyond\.ae$/i.test(location.hostname);
  function ck(n) { try { var m = document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)')); return m ? decodeURIComponent(m[1]) : ''; } catch (e) { return ''; } }
  function setCk(n, v, days) {
    try { document.cookie = n + '=' + encodeURIComponent(v) + '; Max-Age=' + Math.round(days * 86400) + '; Path=/; SameSite=Lax' + (LIVE_HOST ? '; Domain=.sahraandbeyond.ae' : '') + (location.protocol === 'https:' ? '; Secure' : ''); } catch (e) {}
  }
  var FBP_RE = /^fb\.\d\.\d{10,13}\.[A-Za-z0-9_-]+$/;
  (function () {
    try {
      if (!FBP_RE.test(ck('_fbp'))) setCk('_fbp', 'fb.1.' + Date.now() + '.' + Math.floor(1e9 + Math.random() * 9e9), 90);
      var clid = new URLSearchParams(location.search).get('fbclid');
      if (clid && /^[A-Za-z0-9_-]{8,500}$/.test(clid)) {
        var cur = ck('_fbc');
        if (cur.split('.').slice(3).join('.') !== clid) setCk('_fbc', 'fb.1.' + Date.now() + '.' + clid, 90);
      }
      if (!/^[a-f0-9-]{16,40}$/.test(ck('sb_vid'))) setCk('sb_vid', (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(16) + Math.random().toString(16).slice(2, 14)), 400);
    } catch (e) {}
  })();
  /* Events Manager > Test events: open any page with ?fbtest=TEST12345 (the code Meta shows) and the server copies
     from this tab carry it, so they show in Test events without the env var that would turn every real event into a test */
  var TEST_CODE = '';
  try {
    var tq = new URLSearchParams(location.search).get('fbtest');
    if (tq && /^TEST[A-Z0-9]{2,16}$/.test(tq)) sessionStorage.setItem('sb_fbtest', tq);
    TEST_CODE = sessionStorage.getItem('sb_fbtest') || '';
  } catch (e) {}
  /* the hashed visitor ID, once: init and every event wait for it (a few milliseconds; at most 400 ms) */
  var XID = '';
  var READY = new Promise(function (done) {
    var vid = ck('sb_vid');
    if (!vid || !window.crypto || !crypto.subtle || !window.TextEncoder) return done('');
    var t = setTimeout(function () { done(''); }, 400);
    sha256(vid).then(function (h) { clearTimeout(t); XID = h; done(h); }, function () { clearTimeout(t); done(''); });
  });

  READY.then(function (xid) {
    var ud = umHashes() || {};
    if (xid) ud.external_id = xid;
    for (var k in ud) { fbq('init', PIXEL_ID, ud); return; }
    fbq('init', PIXEL_ID);
  });

  /* ---- Shopify product IDs (24 Nov 2026) -------------------------------
     Meta's catalogue (1599085961950546, synced from Shopify) groups every product
     under its numeric Shopify product ID (Group ID 9629119217852 = Sahra Trail Tee).
     The pixel used to send the site handle (ViewContent) and Shopify variant GIDs
     (AddToCart, InitiateCheckout), so Commerce Manager matched only 10.1% of
     product events. Product events now send content_type 'product_group' and the
     numeric product ID. The table maps the Shopify handle the cart buys by
     (#ssBuy data-handle) to that ID, read from Shopify Admin on 24 Nov 2026. A
     handle missing here (a new product) is looked up at run time through the cart's
     Storefront query instead, and homepage-test.js fails the push until it is added. */
  var PIDS = {
    'al-quaa-galaxy-regular': '9498369491132',
    'al-quaa-galaxy-oversized': '9498369720508',
    'empty-quarter-regular': '9498369818812',
    'empty-quarter-oversized': '9498369884348',
    'hajar-mountains-regular': '9498369917116',
    'hajar-mountains-oversized': '9498370113724',
    'sand-polo': '9498370146492',
    'sahra-tote-founding-edition-gift': '9548565086396',
    'sahra-tote': '9599228018876',
    'sahra-trail-tee': '9629119217852',
    'sahra-trail-2-in-1-short': '9629119250620',
    'sahra-trail-kit': '9629119316156',
    'khor-fakkan-bay-tee-regular': '9629119611068',
    'khor-fakkan-bay-tee-super-oversized': '9629119643836',
    'al-hamra-pearl-diver-tee-regular': '9629119676604',
    'al-hamra-pearl-diver-tee-super-oversized': '9629119709372',
    'al-aqah-reef-tee-regular': '9629119873212',
    'al-aqah-reef-tee-super-oversized': '9629119905980',
    'shams-tee-regular': '9629119938748',
    'shams-tee-super-oversized': '9629119971516',
    'the-sahel-polo': '9629120069820',
    'barr-and-bahr-hoodie': '9629120102588',
    'ras-al-khor-hoodie': '9629120135356',
    'trailhead-bag': '9631658541244',
    'khor-fakkan-bay-tee-oversized': '15229661151420',
    'al-hamra-pearl-diver-tee-oversized': '15229661184188',
    'ras-al-khor-hoodie-oversized': '15229661216956',
    'al-qudra-lakes-tee-oversized': '15229661249724',
    'khor-fakkan-hoodie-oversized': '15229661282492',
    'liwa-falcon-hoodie-oversized': '15276473516220',   /* 16 Dec 2026 */
    'al-hamra-pearl-diver-hoodie-oversized': '15283820757180'   /* 22 Dec 2026, r201 */
  };
  /* numeric id from a Product GID ('gid://shopify/Product/123' -> '123'); numbers pass through */
  function pidNum(g) { var m = /(\d+)\s*$/.exec(String(g || '')); return m ? m[1] : ''; }
  var SBP = window.sbPid = window.sbPid || { byHandle: {}, byVariant: {} };
  for (var _h in PIDS) if (Object.prototype.hasOwnProperty.call(PIDS, _h) && !SBP.byHandle[_h]) SBP.byHandle[_h] = PIDS[_h];

  /* ---- helpers -------------------------------------------------------- */

  function eventId() {
    try {
      if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    } catch (e) {}
    return 'sb-' + Date.now() + '-' + Math.random().toString(16).slice(2, 10);
  }

  function clean(o) {
    var out = {}, k;
    for (k in o) {
      if (!Object.prototype.hasOwnProperty.call(o, k)) continue;
      if (o[k] === undefined || o[k] === null || o[k] === '') continue;
      out[k] = o[k];
    }
    return out;
  }

  /* Standard events go through fbq('track'); anything else is a custom event.
     Sending a custom name through 'track' silently drops it. */
  var STANDARD = {
    PageView: 1, ViewContent: 1, AddToCart: 1, InitiateCheckout: 1, Purchase: 1,
    Lead: 1, CompleteRegistration: 1, Search: 1, AddToWishlist: 1, Contact: 1,
    AddPaymentInfo: 1, Subscribe: 1, StartTrial: 1
  };

  /* userData is optional. Pass plain email/phone — it is hashed on the SERVER,
     never here, and never stored. */
  function sbMeta(name, customData, userData) {
    var id = eventId();
    var cd = clean(customData || {});
    /* keys starting with _ are for other scripts (the TikTok mirror reads _tt), never sent to Meta */
    for (var _k in cd) if (_k.charAt(0) === '_') delete cd[_k];

    /* after init (READY): the browser event and its server copy share this event_id, so Meta keeps one */
    READY.then(function () { send(name, id, cd, userData); });
    return id;
  }
  function send(name, id, cd, userData) {
    try {
      if (STANDARD[name]) fbq('track', name, cd, { eventID: id });
      else fbq('trackCustom', name, cd, { eventID: id });
    } catch (e) {}

    try {
      var payload = {
        event_name: name,
        event_id: id,
        event_source_url: location.href,
        custom_data: cd
      };
      /* the browser IDs as well as the cookies the request carries, in case a cookie is refused on the way */
      var fbp = ck('_fbp'), fbc = ck('_fbc');
      if (FBP_RE.test(fbp)) payload.fbp = fbp;
      if (FBP_RE.test(fbc)) payload.fbc = fbc;
      if (XID) payload.external_id = XID;
      if (TEST_CODE) payload.test_event_code = TEST_CODE;
      /* the stored advanced-matching hashes (sbMatch), plus anything this call passes (plain email/phone are hashed on the server) */
      var um = umHashes(), ud = {}, uk;
      if (um) for (uk in um) ud[uk] = um[uk];
      if (userData) for (uk in userData) if (Object.prototype.hasOwnProperty.call(userData, uk)) ud[uk] = userData[uk];
      for (uk in ud) { payload.user_data = ud; break; }

      if (window.SB_LIVE === false) return;   /* 13 Nov 2026: no server-side copy from test copies or previews (ga4.js) */
      fetch(CAPI_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
        credentials: 'same-origin'
      }).catch(function () {});
    } catch (e) {}
  }

  window.sbMeta = sbMeta;

  /* ---- PageView ------------------------------------------------------- */
  sbMeta('PageView');

  /* ---- ViewContent, read from Product JSON-LD -------------------------- */
  /* Every product page already carries a schema.org Product block, so reading
     it means new products need no pixel changes at all.

     This MUST wait for DOMContentLoaded. This script sits in <head>, above the
     JSON-LD, so at execution time those blocks are not in the DOM yet and a
     direct read finds nothing — which silently cost us every ViewContent. */
  /* The Shopify handle of the product on this page: the buy block's data-handle (product pages, EN and AR),
     else the /products/<handle>/ in the JSON-LD url, else the tote page. */
  function pageHandle(d) {
    var b = document.getElementById('ssBuy') || document.getElementById('ssStage');
    var h = b && b.getAttribute('data-handle');
    if (h) return h;
    var m = /\/products\/([a-z0-9-]+)\//.exec((d && d.url) || location.pathname);
    if (m) return m[1];
    if (/^\/(ar\/)?tote\/?$/.test(location.pathname)) return 'sahra-tote';
    return '';
  }
  function fireViewContent() {
    try {
      var nodes = document.querySelectorAll('script[type="application/ld+json"]');
      for (var i = 0; i < nodes.length; i++) {
        var data;
        try { data = JSON.parse(nodes[i].textContent); } catch (e) { continue; }
        var list = Array.isArray(data) ? data : [data];
        for (var j = 0; j < list.length; j++) {
          var d = list[j];
          /* 11 Dec 2026: product pages describe the design as a ProductGroup (Regular/Oversized, r150 SEO) with each
             size a Product under hasVariant, so a top-level Product was never found and ViewContent stopped firing on
             every page but the tote and the Trailhead Bag. The group's first size gives the price; the ID is still the
             numeric Shopify product ID from the table below. */
          if (d && d['@type'] === 'ProductGroup' && d.hasVariant && d.hasVariant.length) {
            var v0 = d.hasVariant[0] || {};
            d = { '@type': 'Product', name: v0.name || d.name, offers: v0.offers, sku: d.productGroupID || v0.sku, url: d.url };
          }
          if (!d || d['@type'] !== 'Product') continue;

          var offer = d.offers || {};
          var price = offer.price;
          var currency = offer.priceCurrency || 'AED';
          var sku = d.sku || d.name;
          var handle = pageHandle(d);

          /* Stash it so the cart can attach real value to AddToCart. */
          window.__SB_PRODUCT = { sku: sku, price: price, currency: currency, name: d.name, handle: handle, pid: SBP.byHandle[handle] || '' };

          /* no product ID found (should not happen; homepage-test.js checks the table): send what was sent before */
          var send = function (pid) {
            sbMeta('ViewContent', {
              content_type: pid ? 'product_group' : 'product',
              content_ids: [pid || sku],
              contents: pid ? [{ id: pid, quantity: 1 }] : undefined,
              content_name: d.name,
              value: price ? Number(price) : undefined,
              currency: currency
            });
          };
          if (window.__SB_PRODUCT.pid || !handle) { send(window.__SB_PRODUCT.pid); return; }
          /* a handle not in the table: ask the cart's Storefront query once it has loaded (at most ~6 s) */
          var tries = 0;
          (function look() {
            var C = window.SahraCart;
            if (C && C.productId) {
              C.productId(handle).then(function (pid) { window.__SB_PRODUCT.pid = pid || ''; send(pid); }, function () { send(''); });
            } else if (tries++ < 40) setTimeout(look, 150);
            else send('');
          })();
          return;
        }
      }
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fireViewContent);
  } else {
    fireViewContent();
  }
})();
