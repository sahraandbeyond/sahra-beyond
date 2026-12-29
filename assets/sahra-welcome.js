/* sahra-welcome.js — the gold announcement bar at the top of every page, and the
 * shared email capture behind every [data-waitlist] form.
 *
 * 22 Oct 2026 (Faheem): the first-order offer is retired (its code is
 * expired in Shopify). The bar no longer carries any offer, the email-capture
 * pop-up and the corner teaser are gone, and nothing on the site hands out a
 * code. The bar now carries the Sahel and Sahra Trail release dates, in stages
 * that switch on their own at fixed UAE times (STAGES below).
 *
 * Capture goes to /api/subscribe, which writes the address to Shopify as a
 * customer with emailMarketingConsent SUBSCRIBED. Kit (ConvertKit) is gone:
 * this file TAKES OVER every [data-waitlist] form on the page (the homepage
 * newsletter, /sahel/, /trail/ and the ones build-products.js emits) and
 * re-points them at that endpoint. The Kit markup left in those pages is inert.
 *
 * The bar is inserted INSIDE .sb-topbar rather than as a sibling above it.
 * body.has-topbar nav{top:var(--topbar-h)} positions the fixed nav, and the
 * page's own inline script sets that variable from .sb-topbar.offsetHeight —
 * it runs after this file and would clobber any value set here. Nesting means
 * that measurement includes this bar automatically and the two agree instead
 * of racing. The re-measure below is belt and braces, not the mechanism.
 */
(function () {
  'use strict';
  if (window.__sbWelcome) return;
  window.__sbWelcome = 1;

  /* Same guard as sahra-nav.js: on 18 Sep one CDN edge answered 404 for a newly
     hashed stylesheet while the script beside it loaded fine, and the offer card
     rendered as unstyled text. If our sheet is present but empty, pull it again
     unhashed rather than showing a broken card to a customer. */
  try {
    var sbwCss = document.querySelector('link[href*="/assets/sahra-welcome.css"]');
    if (sbwCss && sbwCss.sheet && sbwCss.sheet.cssRules.length === 0) {
      var sbwFb = document.createElement('link'); sbwFb.rel = 'stylesheet';
      sbwFb.href = '/assets/sahra-welcome.css?r=' + Date.now(); document.head.appendChild(sbwFb);
    }
  } catch (e) {}

  var API = '/api/subscribe';

  /* POST an address to Shopify. Resolves { stored }. Rejects with 'email' on a 400. */
  function post(email, source, fields) {
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields ? { email: email, source: source, fields: fields } : { email: email, source: source })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 400) throw new Error('email');
        return { stored: !!(j && j.stored), welcome: j ? j.welcome : undefined, wa: j ? j.wa : undefined };
      });
    });
  }
  /* Arabic pages: the form messages below keep their existing Arabic. 30 Oct 2026 (RTL QA B5):
     the bar now has its own Arabic (the same wording the Arabic site's dictionary already used),
     reads right-to-left with lang="ar", and links to the Arabic page. */
  var AR = /^ar\b/i.test(document.documentElement.getAttribute('lang') || '') || /^\/ar\//.test(location.pathname || '');
  function t(en, ar) { return AR ? ar : en; }
  var RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
  /* r187: a phone the API can turn into E.164: a UAE mobile without its code (05x / 5x), or any number with + or 00 */
  function phoneOk(v) { var raw = String(v || '').trim().replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x660); }).replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x6F0); }).replace(/\(0\)/g, ''), d = raw.replace(/[^0-9]/g, ''); if (/^(\+|00)/.test(raw)) { d = d.replace(/^00/, ''); if (/^9710\d{9}$/.test(d)) d = '971' + d.slice(4); return /^[1-9]\d{7,14}$/.test(d); } return /^0?5\d{8}$/.test(d); }   /* the same rules as api/subscribe.js cleanPhone() */
  function ev(name, params) { try { if (window.gtag) window.gtag('event', name, params || {}); } catch (e) {} }

  /* ------------------------------------------------------ the bar's stages */
  /* Faheem, 22 Oct 2026. Each stage starts at a fixed instant (UTC; the UAE is UTC+4, no DST)
     and runs until the next one starts. Exact wording, no exclamation marks, no timers.
       until Wed 28 Oct 08:00 UAE   release dates
       Wed 28 Oct 08:00 UAE         pre-order open, 20% off until Thu 29 Oct 23:59
       Fri 30 Oct 00:00 UAE         launch, full price: no "off" wording anywhere from here on
     The switch uses the visitor's own clock, so it happens to the second wherever they are;
     an open page also switches by itself (see schedule() below). */
  var STAGES = [
    { from: 0, href: '/new/',
      en: 'Sahel and Sahra Trail pre-order opens Wed 28 Oct.',
      ar: 'يبدأ الطلب المسبق لساحل وصحراء تريل يوم الأربعاء 28 أكتوبر.' },
    { from: Date.UTC(2026, 9, 27, 18, 45, 0), href: '/sahel/#pieces',   /* 27 Oct 2026: opened early (Faheem) */
      en: 'Sahel and Sahra Trail: pre-order open, 20% off until Thu 29 Oct, 23:59.',   /* 23 Oct 2026: scoped to the new lines; the 20% is on them only */
      ar: 'ساحل وصحراء تريل: الطلب المسبق متاح بخصم 20% حتى الخميس 29 أكتوبر، 23:59.' },
    { from: Date.UTC(2026, 9, 29, 20, 0, 0), href: '/shop/',
      /* 12 Nov 2026 (Faheem: "Remove Sahel and trail are out now") */
      en: 'Designed in the UAE for everyone who loves it.',
      ar: 'صُمّمت في الإمارات لكل من يحبّها.' },
    /* 3 Nov 2026 (Faheem, r99): the 11.11 sale, live from the push until Sun 15 Nov 23:59 UAE (sale.js END).
       No timer, no urgency beyond the end date. At Mon 16 Nov 00:00 UAE the bar goes back to the stage-2 line. */
    { from: Date.UTC(2026, 10, 2, 20, 0, 0), href: '/shop/', promo: ['sale-1111', '11.11 Sale'],   /* GA4 view_promotion / select_promotion */
      en: '11.11 Sale: up to 70% off. Ends Sun 15 Nov.',
      ar: 'تخفيضات 11.11: خصم يصل إلى 70%. ينتهي العرض الأحد 15 نوفمبر.' },
    { from: Date.UTC(2026, 10, 15, 20, 0, 0), href: '/shop/',
      /* 12 Nov 2026 (Faheem: "Remove Sahel and trail are out now") */
      en: 'Designed in the UAE for everyone who loves it.',
      ar: 'صُمّمت في الإمارات لكل من يحبّها.' },
    /* r193 (13 Dec 2026, outside audit): the Christmas order-by line, from the push until 2 pm UAE on Tue 22 Dec
       (the r183 cut-off: orders placed by 2 pm on a working day arrive the next working day). Worded for the UAE, since
       the GCC cut-off (Mon 14 Dec) has passed. */
    /* r198 (18 Dec 2026, gift-card handoff): the card for gift-ticked orders rotates in as the bar's second message (alt), since
       both sentences and the delivery line do not fit two lines on a 390 px phone; then New Year until 2 pm Wed 30 Dec */
    { from: Date.UTC(2026, 11, 12, 20, 0, 0), href: '/christmas-gifts/',
      en: 'Christmas in the UAE: order by 2 pm on Tue 22 Dec.',
      ar: 'لعيد الميلاد داخل الإمارات: اطلب قبل الساعة 2 ظهرًا يوم الثلاثاء 22 ديسمبر.',
      alt: { en: 'Marked as a gift? We add a card with your message.', ar: 'طلبك هدية؟ نضيف بطاقة برسالتك.' } },
    { from: Date.UTC(2026, 11, 22, 10, 0, 0), href: '/christmas-gifts/',
      en: 'New Year\u2019s Eve in the UAE: order by 2 pm on Wed 30 Dec.',
      ar: 'لليلة رأس السنة داخل الإمارات: اطلب قبل الساعة 2 ظهرًا يوم الأربعاء 30 ديسمبر.',
      alt: { en: 'Marked as a gift? We add a card with your message.', ar: 'طلبك هدية؟ نضيف بطاقة برسالتك.' } },
    { from: Date.UTC(2026, 11, 30, 10, 0, 0), href: '/shop/',
      en: 'Designed in the UAE for everyone who loves it.',
      ar: 'صُمّمت في الإمارات لكل من يحبّها.' }
  ];
  /* ?sbstage=0|1|2|3|4|5|6|7 previews (0 to 7: eight stages) a stage (for checking before the date; nothing is stored) */
  var forced = null;
  try { var fm = /[?&]sbstage=(\d)/.exec(location.search || ''); if (fm && STAGES[+fm[1]]) forced = +fm[1]; } catch (e) {}
  /* 10 Nov 2026 (site scorecard; Faheem: "Quiet it today"): the sale line shows only where there is something to buy
     (home, the shop, the range and category pages, product pages). On every other page (About, the size guide, the place
     guides, the journal, policies) the bar keeps the line it had before the sale. */
  var SHOPPING = /^\/(ar\/?)?($|(shop|new|sahel|trail|t-shirts(\/(regular|oversized))?|polos|hoodies|activewear|accessories|men|women|gifts|christmas-gifts|under-150|national-day|desert-t-shirts|mountain-t-shirts)\/?$|products\/)/.test(location.pathname || '/');
  function stageAt(now) {
    if (forced !== null) return forced;
    var k = 0;
    for (var i = 0; i < STAGES.length; i++) if (now >= STAGES[i].from) k = i;
    if (STAGES[k].promo && !SHOPPING) { for (var j = k - 1; j >= 0; j--) if (!STAGES[j].promo) { k = j; break; } }
    return k;
  }

  /* 12 Nov 2026 (Faheem: "Top banner should also say shipping worldwide"; chose "Worldwide only"): one line for every
     visitor and every screen. The UAE free-delivery promise stays on product pages, in the bag and at checkout. */
  var SHIP = AR ? 'نشحن إلى جميع أنحاء العالم' : 'We ship worldwide';
  /* 18 Nov 2026 (ad-visitor persona audit; Faheem chose "UAE banner for UAE", changing the 12 Nov "Worldwide only"): a
     visitor in the UAE reads the UAE promise; GCC and worldwide visitors keep "We ship worldwide". The market classes
     (html[data-market], assets/sahra-market.js) pick which one shows; before the market is known the UAE line shows. */
  /* r193 (13 Dec 2026, Faheem: "'Next working day' everywhere") */
  var SHIP_UAE = AR ? 'توصيل مجاني داخل الإمارات في يوم العمل التالي للطلبات فوق 100 درهم<span class="sbw-x"> · إرجاع واستبدال مقاسات مجاني خلال 30 يومًا</span>' : 'Free next-working-day UAE delivery over AED 100<span class="sbw-x"> · free 30-day returns and size exchanges</span>';   /* the exchange half steps aside on a narrow phone */
  /* 27 Nov 2026 (audit round 2): GCC and worldwide visitors read their own delivery line, with the cost or the free-delivery
     threshold in their own currency (assets/sahra-market.js window.SBMoney), instead of the bare "We ship worldwide" */
  var SHIP_GCC = AR ? 'التوصيل إلى دول الخليج خلال 3 إلى 5 أيام عمل، مجاني فوق <span class="sb-thr" data-aed="229">229 درهمًا</span>' : 'GCC delivery in 3–5 working days, free over <span class="sb-thr" data-aed="229">AED 229</span>';
  var SHIP_INTL = AR ? 'نشحن إلى جميع أنحاء العالم خلال 7 إلى 14 يوم عمل' : 'We ship worldwide in 7–14 working days';
  var SHIPS = function (dot) { return '<span class="sb-ship-uae">' + SHIP_UAE + dot + '</span><span class="sb-ship-gcc">' + SHIP_GCC + dot + '</span><span class="sb-ship-intl">' + SHIP_INTL + dot + '</span>'; };
  function esc(x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  /* ---------------------------------------------------------------- bar */
  var host = document.querySelector('.sb-topbar');
  var bar = document.createElement('a');
  bar.className = 'sbw-bar sbw-note';
  var current = -1;
  function render() {
    var k = stageAt(Date.now());
    if (k === current) return;
    current = k;
    var S = STAGES[k];
    bar.setAttribute('href', AR ? '/ar' + S.href : S.href);
    bar.setAttribute('data-stage', String(k));
    bar.innerHTML =
      '<span class="sbw-sheen"></span>' +
      '<span class="sbw-bar-in">' +
        '<span class="sbw-dot" aria-hidden="true"></span>' +
        '<span class="sbw-msg"' + (AR ? ' dir="rtl" lang="ar"' : '') + '>' + (S.alt ? '<span class="sbw-mm"><span class="sbw-m1">' + esc(AR ? S.ar : S.en) + '</span><span class="sbw-m2"> ' + esc(AR ? S.alt.ar : S.alt.en) + '</span></span>' : esc(AR ? S.ar : S.en)) +
          /* below 1240px the delivery line has no room beside the message, so it follows it (12 Nov 2026) */
          (k === 1 ? '' : ' <span class="sbw-msg-ship">' + SHIPS('.') + '</span>') + '</span>' +
        /* no next-day promise beside the pre-order stage: those pieces ship from Fri 30 Oct */
        (k === 1 ? '' : '<span class="sbw-sep sbw-shipwrap" aria-hidden="true">&middot;</span>' +
        '<span class="sbw-ship sbw-shipwrap"' + (AR ? ' dir="rtl" lang="ar"' : '') + '>' + SHIPS('') + '</span>') +
      '</span>';
    try { if (window.SBMoney) window.SBMoney.paint(bar); } catch (e) {}
    /* r198: a stage with a second message shows them in turn, 6 s each; with reduced motion both stay, one after the other */
    clearInterval(altT); bar.classList.remove('sbw-alt', 'sbw-alt2');
    if (S.alt) { var rm = false; try { rm = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
      if (!rm) { bar.classList.add('sbw-alt'); altT = setInterval(function () { bar.classList.toggle('sbw-alt2'); }, 6000); } }
  }
  var altT = null;
  render();
  /* a page left open across a stage boundary switches by itself */
  (function schedule() {
    if (forced !== null) return;
    var now = Date.now(), next = null;
    for (var i = 0; i < STAGES.length; i++) if (STAGES[i].from > now) { next = STAGES[i].from; break; }
    if (next === null || next - now > 864e5) return;
    setTimeout(function () { render(); measure(); schedule(); }, next - now + 500);
  })();
  bar.addEventListener('click', function () { ev('topbar_click', { stage: current, page: location.pathname });
    /* 3 Nov 2026 (GA4 detail): the sale bar as a GA4 promotion, so its clicks show in the Promotions report */
    var P = STAGES[current] && STAGES[current].promo; if (P && window.track) try { window.track('select_promotion', { promotion_id: P[0], promotion_name: P[1], creative_slot: 'top_bar' }); } catch (e) {} });
  (function () { var P = STAGES[current] && STAGES[current].promo; if (!P || !window.track) return;
    try { if (sessionStorage.getItem('sb_vp_' + P[0])) return; sessionStorage.setItem('sb_vp_' + P[0], '1'); } catch (e) {}
    try { window.track('view_promotion', { promotion_id: P[0], promotion_name: P[1], creative_slot: 'top_bar' }); } catch (e) {} })();

  var wrap = document.createElement('div');
  wrap.appendChild(bar);
  wrap.className = 'sbw-wrap';

  if (host) { host.classList.add('sbw-host'); host.insertBefore(wrap, host.firstChild); }
  else { wrap.classList.add('sbw-solo'); var sk = document.querySelector('body > .sb-skip, body > .skip-link'); document.body.insertBefore(wrap, sk ? sk.nextSibling : document.body.firstChild); }   /* r167: the skip link stays the first Tab stop */
  document.body.classList.add('sbw-on');


  /* nav is position:fixed and `body.has-topbar nav{top:var(--topbar-h)}` pins it
     that far down the viewport FOREVER — the topbar itself is position:relative
     and scrolls away. At the old ~34px that read as a design detail; at 106px
     with this bar the nav floats over the page. So --topbar-h stays the full
     height (#s-hero sizes off it and should start below the whole bar) and the
     nav's own top is driven from scroll instead, reaching 0 once the bar is
     past. Inline style, so it beats the stylesheet rule without a specificity
     fight; nothing else on the page writes nav.style.top — the page's own nav
     script only toggles the .on-hero / .solid classes. */
  /* ONLY the fixed site nav (#nav on the homepage, shop and previews). Every other
     page's first <nav> is .hdr-nav - the links row INSIDE the sticky header - and
     sahra-sky.css makes every nav position:relative, so writing top:55px to it shoved
     the whole links row out of the header and under the hero (Faheem, 17 Sep: "the top
     bar in other pages is getting cut off"). Those pages have no fixed nav to place. */
  var navEl = document.getElementById('nav');
  if (navEl && getComputedStyle(navEl).position !== 'fixed') navEl = null;
  var navRaf = 0;
  function placeNav() {
    navRaf = 0;
    if (!navEl) return;
    var h = host ? host.offsetHeight : (wrap.parentNode ? wrap.offsetHeight : 0);
    var y = window.scrollY || document.documentElement.scrollTop || 0;
    navEl.style.top = Math.max(0, h - y) + 'px';
  }
  function queueNav() { if (!navRaf) navRaf = (window.requestAnimationFrame || setTimeout)(placeNav); }
  window.addEventListener('scroll', queueNav, { passive: true });

  function measure() {
    var h = host ? host.offsetHeight : wrap.offsetHeight;
    document.documentElement.style.setProperty('--topbar-h', h + 'px');
    document.body.classList.add('has-topbar');
    placeNav();
  }
  measure();
  window.addEventListener('resize', measure);
  window.addEventListener('orientationchange', measure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure).catch(function () {});
  setTimeout(measure, 600);
  setTimeout(measure, 1800);


  /* --------------------------------------------- take the waitlist forms */
  /* index.html (and every page build-products.js emits) binds its own submit
     handler to [data-waitlist] that posts to Kit. Cloning the node drops those
     listeners, which is the only way to retire Kit without hand-editing ~60
     generated pages. Same wrap classes, so the existing CSS states still work. */
  /* 13 Nov 2026: one function per form, exported as window.SBCapture.bind, so forms made after this file has run (the
     sign-up sheet, the bag line, "Tell me when it's back") are handled exactly like the forms in the page. */
  function bind(old) {
      if (old.__sbBound) return;
      var f = old.parentNode ? old.cloneNode(true) : old;
      if (old.parentNode) old.parentNode.replaceChild(f, old);
      f.__sbBound = 1;
      var wrapEl = f.closest('[data-waitlist-wrap]') || f.parentNode;
      var src = f.getAttribute('data-source') || 'waitlist';
      /* 25 Oct 2026: the shared newsletter block says data-source="news"; tag it with the page it sits on */
      if (src === 'news') { var seg = (location.pathname || '/').split('/').filter(Boolean)[0] || 'home'; src = ('news-' + seg).slice(0, 24); }
      f.removeAttribute('data-endpoint');
      var inp = f.querySelector('input[type=email], input[name=email_address], input[name=email]');
      /* the bad-email wording, kept before anything else can write to the error line */
      var e0 = wrapEl.querySelector('.tr-err, .sh-err, [data-err]'); if (e0 && !e0.hasAttribute('data-bad-email')) e0.setAttribute('data-bad-email', e0.textContent);
      /* the error line goes back to its bad-email wording as soon as the visitor edits the address */
      var resetErr = function () { var x = wrapEl.querySelector('[data-err]'); if (x) x.style.display = 'none';
        var y = wrapEl.querySelector('[data-bad-email]'); if (y) y.textContent = y.getAttribute('data-bad-email'); };
      if (inp) inp.addEventListener('input', function () { wrapEl.classList.remove('err'); resetErr(); });
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        resetErr();
        var email = ((inp && inp.value) || '').trim();
        if (!RE.test(email)) { wrapEl.classList.add('err'); if (inp) inp.focus(); return; }
        /* r187: the optional WhatsApp box (welcome sheet): ticked means a phone is needed */
        var waBox = f.querySelector('input[name=wa]'), waPh = f.querySelector('input[name=wa_phone]');
        var waOn = !!(waBox && waBox.checked);
        if (waOn && !phoneOk(waPh && waPh.value)) {
          var pe = wrapEl.querySelector('[data-err]');
          if (pe) { pe.textContent = t('Please enter your WhatsApp number, for example 050 123 4567 or +44 7700 900123.', 'يُرجى إدخال رقم واتساب، مثل 0501234567 أو ‎+44 7700 900123'); pe.style.display = 'block'; }
          wrapEl.classList.add('err'); if (waPh) waPh.focus(); return;
        }
        wrapEl.classList.remove('err'); wrapEl.classList.add('loading');
        var b = f.querySelector('button'), label = b ? b.textContent : '';
        if (b) { b.disabled = true; b.textContent = t('Adding…', 'جارٍ الإضافة…'); }
        var errEl = wrapEl.querySelector('.tr-err, .sh-err, [data-err]');
        if (errEl && !errEl.hasAttribute('data-bad-email')) errEl.setAttribute('data-bad-email', errEl.textContent);
        var settle = function (o) {
          /* the success line says whether a welcome code is on its way: the API knows if this address has ordered before */
          if (o && o.welcome === false) wrapEl.classList.add('w-no');
          else if (o && o.welcome === 'sent') wrapEl.classList.add('w-sent');
          if (o && o.wa === false) wrapEl.classList.add('wa-no');   /* r187: email saved, WhatsApp number not */
          /* r192 (12 Dec 2026): the code is on its way (or went before), so the bag applies it and checkout gets their email */
          if (o && (o.welcome === true || o.welcome === 'sent')) { try { if (window.SahraCart && window.SahraCart.applyWelcome) window.SahraCart.applyWelcome(email); } catch (e) {} }
          if (o && o.wa === true) ev('whatsapp_optin', { source: src });
          wrapEl.classList.remove('loading', 'err');
          wrapEl.classList.add('done');
          done(true, wrapEl);
          ev('waitlist_signup', { source: src });
          /* 25 Oct 2026 (retention audit): the standard lead events, so ads can learn from sign-ups.
             Meta Lead is mirrored to TikTok SubmitForm by assets/tiktok-pixel.js. */
          ev('generate_lead', { lead_source: src, currency: 'AED', value: 0 });
          var lead = function () { try { if (window.sbMeta) window.sbMeta('Lead', { content_name: src }); } catch (e) {} };
          /* 7 Dec 2026: the address they just gave becomes Meta advanced matching (hashed in this browser, meta-pixel.js
             sbMatch) before the Lead goes, so the Lead's server copy carries it too */
          try { if (window.sbMatch) window.sbMatch({ email: email }).then(lead, lead); else lead(); } catch (e) { lead(); }
        };
        /* 8 Oct 2026 (Faheem): the success line shows only once Shopify has the address. If saving fails
           we try once more, then say so plainly instead of pretending, so nobody thinks they are on a list
           they are not on. */
        var fail = function (badEmail) {
          wrapEl.classList.remove('loading'); wrapEl.classList.add('err');
          if (b) { b.disabled = false; b.textContent = label; }
          var msg = badEmail ? (errEl && errEl.getAttribute('data-bad-email')) :
            t('That did not save. Please try again, or message us on WhatsApp: +971 58 544 9946.', 'لم يتم حفظ بياناتك. يُرجى المحاولة مرة أخرى، أو راسلنا على واتساب: ‎+971 58 544 9946');
          if (errEl) errEl.textContent = msg;
          else { errEl = document.createElement('p'); errEl.setAttribute('data-err', ''); errEl.setAttribute('role', 'alert'); errEl.style.cssText = 'margin:12px 0 0;color:#3B2F5C;font-size:15px'; errEl.textContent = msg; f.parentNode.insertBefore(errEl, f.nextSibling); }
          if (errEl.hasAttribute('data-err')) errEl.style.display = 'block';
          if (!badEmail) ev('waitlist_fail', { source: src });
        };
        /* 4 Oct 2026: named selects in the form (sizes on /trail/) ride along as fields */
        var fields = null;
        [].forEach.call(f.querySelectorAll('select[name], input[type=hidden][name]'), function (el) { if (el.value) { fields = fields || {}; fields[el.name] = el.value; } });
        if (AR) { fields = fields || {}; fields.lang = 'ar'; }
        if (waOn) { fields = fields || {}; fields.wa_phone = waPh.value.trim(); }
        var attempt = function (n) {
          post(email, src, fields).then(function (o) {
            if (o.stored) return settle(o);
            if (n < 1) return setTimeout(function () { attempt(n + 1); }, 1500);
            fail(false);
          }, function (err) {
            if (err && err.message === 'email') return fail(true);
            if (n < 1) return setTimeout(function () { attempt(n + 1); }, 1500);
            fail(false);
          });
        };
        attempt(0);
      });
      return f;
  }

  /* ------------------------------------------------ the welcome code offer */
  /* 13 Nov 2026 (Faheem: "we need to maximize email capture"). He chose a welcome code (AED 50 off a first order over
     AED 199, valid for 14 days, emailed by Shopify Flow, never shown on the site), said on the forms and in a gentle sheet. */
  var CODE = 'WELCOME50';
  var CODE_HTML = '<b class="sbc-code" dir="ltr">' + CODE + '</b>';
  var COPY_HTML = ' <button type="button" class="sbc-copy" data-sbc-copy="' + CODE + '">' + t('Copy code', 'انسخ الرمز') + '</button>';
  var OFFER = {
    eye: t('Welcome', 'أهلًا بك'),
    h: t('AED 50 off your first order', 'خصم 50 درهمًا على طلبك الأول'),
    p: t('On a first order of AED 199 or more. Leave your email and your code shows here straight away, valid for 14 days. We email it too, and you hear about each new release first.',
         'على الطلب الأول بقيمة 199 درهمًا أو أكثر. اترك بريدك الإلكتروني ويظهر رمزك هنا فورًا، صالحًا لمدة 14 يومًا. نرسله إليك بالبريد أيضًا، وتكون أول من يعرف بكل إصدار جديد.'),
    btn: t('Get my code', 'أريد الرمز'),
    /* r193 (13 Dec 2026, outside audit; Faheem chose "Show code on screen", changing the 13 Nov "sent only by email"): the code
       shows the moment the address is saved. It only works for a signed-up address with no order yet (the Shopify segment),
       so showing it gives nothing away. */
    yes: t('Your code is ' + CODE_HTML + '. It is already in your bag and comes off at checkout on a first order of AED 199 or more. We have emailed it too. It lasts 14 days.' + COPY_HTML,
           'رمزك هو ' + CODE_HTML + '. أضفناه إلى حقيبتك، ويُخصم عند الدفع على الطلب الأول بقيمة 199 درهمًا أو أكثر. أرسلناه إليك بالبريد أيضًا، وهو صالح لمدة 14 يومًا.' + COPY_HTML),
    no: t('You are on the list. The welcome code is for a first order, and this email has ordered with us before.', 'أنت الآن على القائمة. رمز الترحيب للطلب الأول فقط، وقد سبق الطلب بهذا البريد الإلكتروني.'),
    sent: t('You are on the list. Your welcome code is ' + CODE_HTML + ', and it is already in your bag.' + COPY_HTML, 'أنت الآن على القائمة. رمز الترحيب هو ' + CODE_HTML + '، وقد أضفناه إلى حقيبتك.' + COPY_HTML),
    bad: t('Please enter a valid email address.', 'يُرجى إدخال بريد إلكتروني صحيح.'),
    fine: t('One code per person. It does not combine with Any 2 tees for AED 359; the free tote still comes with your order. Unsubscribe any time.', 'رمز واحد لكل شخص. لا يُجمع مع عرض أي تيشيرتين بسعر 359 درهمًا، وتبقى الحقيبة القماشية المجانية مع طلبك. يمكنك إلغاء الاشتراك في أي وقت.'),   /* r194 (16 Dec 2026): checked on a cart, see capture.js */
    no2: t('No thanks', 'لا، شكرًا'),
    close: t('Close', 'إغلاق'),
    ph: t('you@email.com', 'you@email.com')
  };
  /* remembered in this browser only: a sign-up hides the sheet and the bag line for good, a dismissal for 14 days */
  var K_DONE = 'sb_cap_done', K_SEEN = 'sb_cap_seen', DAYS14 = 14 * 864e5;
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function isDone() { return !!lsGet(K_DONE); }
  /* signed up through any form: the sheet goes, unless it was the sheet's own form (it shows its confirmation) */
  function done(v, from) { if (v) lsSet(K_DONE, String(Date.now())); document.documentElement.classList.add('sb-cap-done');
    if (v && sheet && !sheet.hidden && !(from && sheet.contains(from))) hideSheet(); }
  if (isDone()) document.documentElement.classList.add('sb-cap-done');

  function formHtml(src, opts) {
    opts = opts || {};
    return '<form class="sbc-form" data-waitlist data-source="' + src + '" novalidate>' +
      '<input type="email" name="email" placeholder="' + OFFER.ph + '" aria-label="' + t('Email address', 'البريد الإلكتروني') + '" autocomplete="email" required' + (opts.id ? ' id="' + opts.id + '"' : '') + '>' +
      '<button type="submit">' + (opts.btn || OFFER.btn) + '</button>' +
      (opts.wa ? '<div class="sbc-wa"><label><input type="checkbox" name="wa" value="1"> <span>' + t('Also send me new drops, offers and credit reminders from Sahra &amp; Beyond on WhatsApp, up to two a week. Reply STOP to leave.', 'أرسلوا لي أيضًا الإصدارات الجديدة والعروض وتذكيرات الرصيد من صحراء وما بعدها على واتساب، حتى رسالتين في الأسبوع. أرسل STOP للمغادرة.') + '</span></label>' +
        '<input type="tel" name="wa_phone" inputmode="tel" autocomplete="tel" dir="ltr" placeholder="050 123 4567" aria-label="' + t('WhatsApp number', 'رقم واتساب') + '" hidden></div>' : '') +
      '</form>' +
      '<p class="sbc-err" data-err role="alert">' + OFFER.bad + '</p>' +
      '<p class="sbc-ok" role="status">' + (opts.yes || OFFER.yes) + '</p><p class="sbc-ok sbc-ok-no" role="status">' + (opts.no || OFFER.no) + '</p><p class="sbc-ok sbc-ok-sent" role="status">' + (opts.sent || OFFER.sent) + '</p>' +
      (opts.wa ? '<p class="sbc-wa-no" role="status">' + t('Your WhatsApp number did not save. You can join from our WhatsApp page:', 'لم يُحفظ رقم واتساب. يمكنك الانضمام من صفحة واتساب:') + ' <a href="' + (AR ? '/ar' : '') + '/whatsapp/">' + t('Join on WhatsApp', 'انضم على واتساب') + '</a></p>' : '');
  }

  /* the sheet: rises once the visitor has read some of the page (40% of it, or 25 seconds once past the first screen),
     never on the first screen, never over the bag, the size finder or a form already in view, once every 14 days,
     and never again after signing up */
  var sheet = null;
  function makeSheet() {
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.className = 'sbc-sheet';
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'false'); sheet.setAttribute('aria-labelledby', 'sbcH');
    if (AR) { sheet.setAttribute('dir', 'rtl'); sheet.setAttribute('lang', 'ar'); }
    sheet.hidden = true;
    sheet.innerHTML = '<div class="sbc-card" data-waitlist-wrap>' +
      '<button type="button" class="sbc-x" aria-label="' + OFFER.close + '">&#10005;</button>' +
      '<span class="sbc-eye">' + OFFER.eye + '</span><h2 id="sbcH">' + OFFER.h + '</h2><p class="sbc-p">' + OFFER.p + '</p>' +
      formHtml('sheet', { id: 'sbcEmail', wa: true }) +
      '<p class="sbc-fine">' + OFFER.fine + ' <button type="button" class="sbc-no">' + OFFER.no2 + '</button></p></div>';
    document.body.appendChild(sheet);
    bind(sheet.querySelector('form'));
    /* r187: the phone field shows once the WhatsApp box is ticked */
    var wb = sheet.querySelector('input[name=wa]'), wp = sheet.querySelector('input[name=wa_phone]');
    if (wb && wp) wb.addEventListener('change', function () { wp.hidden = !wb.checked; if (wb.checked) wp.focus(); });
    var shut = function (why) { hideSheet(why); };
    sheet.querySelector('.sbc-x').addEventListener('click', function () { shut('close'); });
    sheet.querySelector('.sbc-no').addEventListener('click', function () { shut('no_thanks'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet && !sheet.hidden) shut('escape'); });
    return sheet;
  }
  var sheetFrom = '';
  function showSheet(from) {
    makeSheet();
    if (!sheet.hidden) return;
    sheetFrom = from || 'auto';
    sheet.hidden = false;
    requestAnimationFrame(function () { sheet.classList.add('on'); });
    lsSet(K_SEEN, String(Date.now()));
    ev('signup_sheet', { action: 'shown', trigger: sheetFrom, page: location.pathname });
  }
  function hideSheet(why) {
    if (!sheet || sheet.hidden) return;
    sheet.classList.remove('on');
    var s0 = sheet; setTimeout(function () { s0.hidden = true; }, 260);
    if (why) ev('signup_sheet', { action: why, trigger: sheetFrom, page: location.pathname });
  }
  var SKIP_SHEET = /^\/(ar\/)?(admin|h|whatsapp)(\/|$)|^\/(ar\/)?(corporate-gifts|custom-t-shirts)(\/|$)/;   /* r206: nor over the company quote form, whose price takes no code */   /* r188: never over the WhatsApp sign-up (the stall QR lands there) */
  function busy() {
    var d = document.getElementById('sbDrawer'); if (d && d.classList.contains('on')) return true;
    var pk = document.getElementById('sbPeek'); if (pk && !pk.hidden) return true;
    if (document.querySelector('.sfx:not([hidden])')) return true;
    var a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
    var w = document.querySelectorAll('[data-waitlist-wrap]');
    for (var i = 0; i < w.length; i++) { if (sheet && sheet.contains(w[i])) continue; var r = w[i].getBoundingClientRect(); if (r.height && r.top < innerHeight && r.bottom > 0) return true; }
    return false;
  }
  /* 27 Nov 2026 (site audit, Faheem: "Make all updates"): the sheet covered 35-45% of the screen while all five phone
     shoppers read fabric, reviews and the size table. It no longer opens by itself on a product page (the bag line and the
     page's own text link stay), and elsewhere only from the second page of a visit, so a first look is never covered. */
  var PDP_RX = /^\/(ar\/)?products\//;
  var VIEWS = (function () { try { var n = (+sessionStorage.getItem('sbw_pv') || 0) + 1; sessionStorage.setItem('sbw_pv', String(n)); return n; } catch (e) { return 1; } })();
  (function autoSheet() {
    if (isDone() || SKIP_SHEET.test(location.pathname || '/')) return;
    if (PDP_RX.test(location.pathname || '/') || VIEWS < 2) return;
    var seen = +lsGet(K_SEEN) || 0; if (seen && Date.now() - seen < DAYS14) return;
    var t0 = Date.now(), fired = false, iv = 0, raf = 0;
    function check() {
      raf = 0;
      if (fired || isDone()) return stop();
      var y = window.scrollY || document.documentElement.scrollTop || 0;
      var H = Math.max(1, document.documentElement.scrollHeight - innerHeight);
      var past = y > innerHeight * 0.9;
      if (!past) return;
      if (y / H < 0.4 && Date.now() - t0 < 25000) return;
      if (busy()) return;
      fired = true; stop(); showSheet(y / H >= 0.4 ? 'scroll' : 'time');
    }
    function q() { if (!raf) raf = requestAnimationFrame(check); }
    function stop() { removeEventListener('scroll', q); if (iv) clearInterval(iv); }
    addEventListener('scroll', q, { passive: true });
    iv = setInterval(check, 2000);
  })();

  /* the line in the bag: opens a small form in place, so nobody leaves the bag to get the code */
  function bagLine() {
    var foot = document.getElementById('sbFoot'); if (!foot || document.getElementById('sbWc')) return !!foot;
    var box = document.createElement('div');
    box.className = 'sbc-bag'; box.id = 'sbWc'; box.setAttribute('data-waitlist-wrap', '');
    box.innerHTML = '<button type="button" class="sbc-bag-t" aria-expanded="false">' + t('First order? AED 50 off from AED 199.', 'طلبك الأول؟ خصم 50 درهمًا من 199 درهمًا.') +
      ' <u>' + t('Get code', 'الرمز') + '</u></button><div class="sbc-bag-f" hidden>' +
      formHtml('bag', { btn: t('Send', 'أرسل'), yes: OFFER.yes }) + '</div>';
    foot.insertBefore(box, foot.firstChild);
    bind(box.querySelector('form'));
    var tg = box.querySelector('.sbc-bag-t'), fm = box.querySelector('.sbc-bag-f');
    tg.addEventListener('click', function () { var open = fm.hidden; fm.hidden = !open; tg.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) { ev('signup_sheet', { action: 'bag_open', page: location.pathname }); var i = fm.querySelector('input'); if (i) try { i.focus(); } catch (e) {} } });
    return true;
  }
  /* 2 Dec 2026 (conversion audit; Faheem chose "Remove the line"): the bag no longer shows the first-order code line.
     It told a shopper with a full bag that a cheaper price existed elsewhere, and sent them off to fetch it. The
     welcome sheet still offers the code to new visitors. bagLine() is kept, unused, in case the line comes back. */

  /* r193: "Copy" beside the code */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-sbc-copy]'); if (!b) return;
    e.preventDefault();
    var code = b.getAttribute('data-sbc-copy'), ok = function () { b.textContent = t('Copied', 'تم النسخ'); ev('welcome_code_copy', { page: location.pathname }); };
    var old = function () { try { var ta = document.createElement('textarea'); ta.value = code; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; document.body.appendChild(ta); ta.select(); var r = document.execCommand('copy'); document.body.removeChild(ta); if (r) ok(); } catch (x) {} };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(ok, old); else old(); } catch (x) { old(); }
  });
  /* 14 Nov 2026: the one-line link on product pages opens the sheet (capture.js link) */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-sbc-open]'); if (!a) return;
    e.preventDefault(); showSheet(a.getAttribute('data-sbc-open') || 'link');
  });
  /* 14 Nov 2026 (homepage: the welcome block became the one-line link): an old /#welcome-code link opens the sheet */
  if (location.hash === '#welcome-code' && !document.getElementById('welcome-code') && !isDone()) setTimeout(function () { showSheet('hash'); }, 600);
  window.SBCapture = { bind: bind, open: showSheet, form: formHtml, offer: OFFER, done: isDone };

  (function takeover() {
    var forms = document.querySelectorAll('form[data-waitlist]');
    for (var i = 0; i < forms.length; i++) bind(forms[i]);
  })();

  /* 17 Nov 2026 (blocker audit, Faheem: the welcome offer outside the UAE in the visitor's "own currency"). A visitor whose
     prices show in another currency read "AED 50 off over AED 199" beside a bag in USD. The offer lines (forms, the sheet,
     the bag line, the "Tell me when it's back" thanks) now follow the prices: the rate comes from the prices Shopify
     itself shows on the page (a AED 199 tee in USD), the AED 199 threshold reads as that converted price, rounded up, and
     the AED 50 off is rounded down, so the line never promises more than checkout gives. Shopify converts the code. */
  (function offerLocal() {
    /* r168 (audit round 3): whole numbers only ("150 درهمًا" in the menu was read as "1" + "50 درهمًا") */
    var de = document.documentElement, AEDRX = [[/(^|[^\d.,])AED 50\b/g, 50, 'd'], [/(^|[^\d.,])AED 199\b/g, 199, 't'], [/(^|[^\d.,])50 درهمًا/g, 50, 'd'], [/(^|[^\d.,])199 درهمًا/g, 199, 't']];
    var SEL = '[class*="sbc"],[class*="sbw"],[id^="sbw"],[id^="sbc"],[id="sbWc"]';
    function rate() {
      var cur = de.getAttribute('data-price-cur'); if (!cur || cur === 'AED') return null;
      /* r168 (audit round 3): the same rate as every other converted amount on the site (assets/sahra-market.js), so the
         offer reads the same on every page (it was SAR 208 on one page and SAR 209 on another) */
      try { var sr = window.SBMoney && window.SBMoney.rate(); if (sr) return { cur: cur, r: sr }; } catch (e) {}
      var els = document.querySelectorAll('.sb-price[data-aed]');
      for (var i = 0; i < els.length; i++) {
        var a = parseFloat(els[i].getAttribute('data-aed')), tx = els[i].textContent || '';
        if (!a || /AED|درهم/.test(tx)) continue;
        var n = parseFloat(tx.replace(/[^0-9.]/g, '')); if (n > 0) return { cur: cur, r: n / a };
      }
      return null;
    }
    function amt(v, up) { var k = v < 20 ? 10 : 1; return (up ? Math.ceil(v * k) : Math.floor(v * k)) / k; }
    function fmt(v, cur) { try { if (window.SahraMarket && window.SahraMarket.fmt) return window.SahraMarket.fmt(v, cur); } catch (e) {} return cur + ' ' + v; }
    var busy = false, done = false;
    function run() {
      if (busy) return; busy = true;
      try {
        var R = rate();
        if (!R && !done) { busy = false; return; }   /* prices in AED and nothing rewritten yet: nothing to do */
        if (R) done = true;
        [].forEach.call(document.querySelectorAll(SEL), function (box) {
          var w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, null), node;
          while ((node = w.nextNode())) {
            var orig = node.__sbo != null ? node.__sbo : node.nodeValue;
            if (!/(^|[^\d.,])(AED 50\b|AED 199\b|50 درهمًا|199 درهمًا)/.test(orig)) continue;
            node.__sbo = orig;
            var out = orig;
            if (R) AEDRX.forEach(function (x) { out = out.replace(x[0], function (m, pre) { return pre + fmt(amt(x[1] * R.r, x[2] === 't'), R.cur); }); });
            if (node.nodeValue !== out) node.nodeValue = out;
          }
        });
      } catch (e) {}
      busy = false;
    }
    var t = 0; function soon() { if (!t) t = setTimeout(function () { t = 0; run(); }, 60); }
    try {
      new MutationObserver(soon).observe(de, { attributes: true, attributeFilter: ['data-price-cur'] });
      new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes && ms[i].addedNodes.length) { soon(); return; } }).observe(document.body || de, { childList: true, subtree: true });
    } catch (e) {}
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', soon); else soon();
  })();
})();
