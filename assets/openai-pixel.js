/* Sahra & Beyond — OpenAI Ads (ChatGPT ads) pixel
   -----------------------------------------------------------------------
   3 Dec 2026 (handoff claude/HANDOFF-Website-openai-ads-pixel-3-Dec-2026.md: Faheem set up
   OpenAI ads and shared the pixel from ads.openai.com > Settings > Conversions).
   Pixel ID SoEjAiswpqJM2RTbVAJHTs. A Pixel ID is not a secret: it is visible in page source.

   What this does (docs: https://developers.openai.com/ads/measurement-pixel):
     - loads OpenAI's pixel (oaiq) and sends page_viewed on every page
     - sends contents_viewed on product pages, with the same product Meta's ViewContent names
       (the numeric Shopify product ID, read from window.__SB_PRODUCT that meta-pixel.js sets)
     - mirrors the cart's Meta AddToCart as items_added, with the same event_id as the Meta
       event, so a later server-side copy (OpenAI Conversions API) can be deduplicated.
     - checkout_started (the conversion Faheem created): since 7 Dec 2026 the cart calls
       window.sbOpenAIFrom('InitiateCheckout', ...) directly, as Meta's InitiateCheckout now
       comes from Shopify's channel only.
     - order_created (purchase) is NOT sent here: checkout is on Shopify's domain; a Shopify
       custom pixel handles it (ads chat).

   Money: OpenAI wants integers in the currency's minor unit (fils for AED: AED 199 -> 19900).
   Testing: add ?oaiq_debug=1 to any page URL on the live site and the SDK logs to the console.
   Like the other tags, the library downloads only on the real site, after the page has loaded
   (ga4.js sbLater); test copies and previews queue events and never send them.
   Load order: after /assets/meta-pixel.js and /assets/tiktok-pixel.js (build.js applyOpenAIPixel).
   No consent gate: the site has none for Meta, GA4 or TikTok either.
*/
(function () {
  'use strict';

  var PIXEL_ID = 'SoEjAiswpqJM2RTbVAJHTs';
  if (window.__sbOaiq) return;   /* once per page */
  window.__sbOaiq = 1;

  var DEBUG = false;
  try { DEBUG = /[?&]oaiq_debug=1(&|$)/.test(location.search); } catch (e) {}

  /* ---- OpenAI base pixel (dashboard snippet; the download waits for sbLater) ---- */
  !function (w, d, s, u) {
    if (w.oaiq) return;
    var q = function () { q.q.push(arguments); };
    q.q = []; w.oaiq = q;
    (w.sbLater || function (g) { g(); })(function () {
      var j = d.createElement(s); j.async = 1; j.src = u;
      var f = d.getElementsByTagName(s)[0];
      f.parentNode.insertBefore(j, f);
    });
  }(window, document, 'script', 'https://bzrcdn.openai.com/sdk/oaiq.min.js');

  oaiq('init', { pixelId: PIXEL_ID, debug: DEBUG });

  /* ---- helpers -------------------------------------------------------- */
  function eventId() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    return 'sb-' + Date.now() + '-' + Math.random().toString(16).slice(2, 10);
  }
  /* AED 199 -> 19900 (fils); anything not a number -> undefined */
  function minor(v) { var n = Number(v); return isFinite(n) && v !== '' && v != null ? Math.round(n * 100) : undefined; }
  function clean(o) { var out = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined && o[k] !== null && o[k] !== '') out[k] = o[k]; return out; }

  function measure(name, data, id) {
    id = id || eventId();
    try { window.oaiq('measure', name, data, { event_id: String(id) }); } catch (e) {}
    return id;
  }
  window.sbOpenAI = measure;

  /* ---- page_viewed ---------------------------------------------------- */
  measure('page_viewed', { type: 'contents' });

  /* ---- contents_viewed (product pages) ---------------------------------
     meta-pixel.js reads the page's Product JSON-LD on DOMContentLoaded and leaves the product in
     window.__SB_PRODUCT (its listener was added first, so it has run when this one runs). A
     product missing from its ID table gets its ID from the cart's Storefront query a moment
     later, so wait for it (at most about 6 s), then send what Meta sent. */
  function contentsViewed() {
    var p = window.__SB_PRODUCT;
    if (!p) return;
    var tries = 0;
    (function go() {
      if (!p.pid && p.handle && tries++ < 40) { setTimeout(go, 150); return; }
      var cur = p.currency || 'AED';
      measure('contents_viewed', {
        type: 'contents',
        contents: [clean({ id: String(p.pid || p.sku || p.handle || ''), name: p.name, content_type: 'product', quantity: 1, amount: minor(p.price), currency: cur })]
      });
    })();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', contentsViewed);
  else setTimeout(contentsViewed, 0);

  /* ---- Mirror the cart's Meta events -----------------------------------
     /assets/sahra-cart.js calls window.sbMeta('AddToCart' | 'InitiateCheckout', customData). The
     TikTok pixel already wraps it; this wraps it again, so the cart needs no OpenAI wiring and the
     OpenAI event fires exactly where the Meta one does, with Meta's event_id. */
  var MIRROR = { AddToCart: 'items_added', InitiateCheckout: 'checkout_started' };
  function toOpenAI(cd, unit) {   /* unit: the event's value is one product's price x quantity (AddToCart), so a per-unit amount can be given */
    cd = cd || {};
    var cur = cd.currency || 'AED', list = cd.contents || (cd.content_ids || []).map(function (i) { return { id: i, quantity: 1 }; });
    var one = list.length === 1;
    var items = list.map(function (c) {
      var q = (c && c.quantity) || 1;
      return clean({ id: String(c.id), name: one ? cd.content_name : undefined, content_type: 'product', quantity: q,
        amount: unit && one && cd.value != null ? minor(Number(cd.value) / q) : undefined, currency: cur });   /* amount: per unit (OpenAI docs) */
    });
    return clean({ type: 'contents', amount: minor(cd.value), currency: cd.value != null ? cur : undefined, contents: items.length ? items : undefined });
  }
  function wrapMeta() {
    var orig = window.sbMeta;
    if (typeof orig !== 'function' || orig.__oaiqWrapped) return !!(orig && orig.__oaiqWrapped);
    var wrapped = function (name, customData) {
      var r = orig.apply(this, arguments);
      try { if (MIRROR[name]) measure(MIRROR[name], toOpenAI(customData, name === 'AddToCart'), r); } catch (e) {}
      return r;
    };
    wrapped.__oaiqWrapped = true;
    for (var k in orig) if (Object.prototype.hasOwnProperty.call(orig, k)) wrapped[k] = orig[k];   /* keep the TikTok wrapper's marker */
    window.sbMeta = wrapped;
    return true;
  }
  if (!wrapMeta()) document.addEventListener('DOMContentLoaded', wrapMeta);

  /* 7 Dec 2026: the cart's Checkout button no longer sends Meta InitiateCheckout (Shopify's channel does; sahra-cart.js
     metaInit), so there is no Meta call to mirror. The cart calls this instead, with the summary it used to give Meta, and
     OpenAI's checkout_started (Faheem's conversion) fires exactly as before. */
  window.sbOpenAIFrom = function (metaName, customData) {
    try { if (MIRROR[metaName]) return measure(MIRROR[metaName], toOpenAI(customData, metaName === 'AddToCart')); } catch (e) {}
  };
})();
