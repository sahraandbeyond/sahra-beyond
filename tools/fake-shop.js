/* A stand-in for Shopify for browser tests (r221): the built site on a local port, a catalogue with the stock of content/stock.json,
   and a cart that adds, removes, prices and converts. Every other host is blocked, so nothing is ordered and nothing is measured.
   const F = require('./fake-shop.js')(ROOT); const b = await F.launch(); const g = await F.page(b, '/shop/', { w: 360, h: 616, cc: 'AE' }); */
'use strict';
require('./notrack.js');
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2' };
const G = 'gid://shopify/ProductVariant/', TOTE = G + '47389880615100', CR = { [G + '71325267067068']: 30, [G + '71325267361980']: 50 };
const CC = { AE: ['AED', 1], SA: ['SAR', 1.02], US: ['USD', 0.2725] };
module.exports = function (ROOT, stockIn) {
  const stock = stockIn || JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'stock.json'), 'utf8')).stock;
  const PRICE = {}, TITLE = {};
  require(path.join(ROOT, 'build-products.js')).loadProducts(ROOT).forEach(p => { PRICE[p.id] = +p.price; TITLE[p.id] = p.name; });
  require(path.join(ROOT, 'preorder-page.js')).products().forEach(p => { PRICE[p.handle] = +p.price; TITLE[p.handle] = String(p.plain || p.name).replace(/&amp;/g, '&'); });
  PRICE['sahra-tote'] = 50; TITLE['sahra-tote'] = 'The Sahra Tote';
  const V = {}, ID = {}; let n = 1000;
  Object.keys(PRICE).forEach(h => Object.keys(stock[h] || {}).forEach(s => { const id = G + (++n); V[id] = { h, s, p: PRICE[h] }; (ID[h] = ID[h] || {})[s] = id; }));
  V[TOTE] = { h: 'sahra-tote-founding-edition-gift', s: 'Default Title', p: 0 }; Object.keys(CR).forEach(id => { V[id] = { h: 'next-order-credit-' + CR[id], s: 'Default Title', p: 0 }; });
  const bag = /BAG_VARIANT = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'assets', 'sahra-cart.js'), 'utf8')); if (bag) V[bag[1]] = { h: 'trailhead-bag', s: 'Default Title', p: 50 };
  const srv = http.createServer((q, s) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); try { if (fs.statSync(p).isDirectory()) p += '/index.html'; const b = fs.readFileSync(p); s.setHeader('content-type', TYPE[p.split('.').pop()] || 'application/octet-stream'); s.end(b); } catch (e) { s.statusCode = 404; s.end(); } }).listen(0);
  function shop(st, cc) {
    st.lines = []; st.codes = []; st.cc = cc; let k = 0;
    const money = (x, c) => ({ amount: (x * CC[c][1]).toFixed(2), currencyCode: CC[c][0] });
    const cart = () => { const c = CC[st.cc] ? st.cc : 'US', sub = st.lines.reduce((t, l) => t + V[l.v].p * l.q, 0);
      return { id: 'gid://shopify/Cart/t', checkoutUrl: 'https://checkout.example.com/c/t', totalQuantity: st.lines.reduce((t, l) => t + l.q, 0), buyerIdentity: { countryCode: st.cc }, discountCodes: st.codes.map(code => ({ code, applicable: sub >= 199 })), cost: { subtotalAmount: money(sub, c) },
        lines: { edges: st.lines.slice().reverse().map(l => { const v = V[l.v], t = money(v.p * l.q, c); return { node: { id: l.id, quantity: l.q, attributes: l.a || [], discountAllocations: [], cost: { totalAmount: t, subtotalAmount: t }, merchandise: { id: l.v, title: v.s, availableForSale: true, quantityAvailable: 9, price: money(v.p, c), compareAtPrice: null, product: { id: 'gid://shopify/Product/' + (Object.keys(PRICE).indexOf(v.h) + 1), title: TITLE[v.h] || v.h, handle: v.h, productType: '', featuredImage: null } } } }; }) } }; };
    const put = l => { const f = st.lines.find(x => x.v === l.merchandiseId && !(l.attributes || []).length); if (f) f.q += l.quantity || 1; else st.lines.push({ id: 'L' + (++k), v: l.merchandiseId, q: l.quantity || 1, a: l.attributes }); };
    return b => {
      const q = b.query, v = b.variables || {}, R = name => ({ data: { [name]: { cart: cart(), userErrors: [], warnings: [] } } });
      if (/localization/.test(q)) return { data: { localization: { availableCountries: Object.keys(CC).map(c => ({ isoCode: c, currency: { isoCode: CC[c][0] } })) } } };
      if (/variants\(first/.test(q) && v.h) { st.asked = (st.asked || []).concat(v.h); const s = stock[v.h]; return { data: { product: s ? { id: 'gid://shopify/Product/' + (Object.keys(PRICE).indexOf(v.h) + 1), variants: { edges: Object.keys(s).map(t => ({ node: { id: ID[v.h][t], title: t, availableForSale: s[t], quantityAvailable: s[t] ? 9 : 0 } })) } } : null } }; }
      const ctx = /@inContext\(country: (\w+)\)/.exec(q);
      if (/p0: product\(/.test(q)) { const c = ctx && CC[ctx[1]] ? ctx[1] : 'AE', d = {}; [...q.matchAll(/(p\d+): product\(handle: "([^"]+)"\)/g)].forEach(m => { d[m[1]] = PRICE[m[2]] ? { handle: m[2], priceRange: { minVariantPrice: money(PRICE[m[2]], c) }, compareAtPriceRange: { minVariantPrice: money(0, c) } } : null; }); return { data: d }; }
      if (/cartCreate/.test(q)) { st.lines = []; if (v.cc) st.cc = v.cc; (v.l || []).forEach(put); return R('cartCreate'); }
      if (/cartLinesAdd/.test(q)) { (v.l || []).forEach(put); return R('cartLinesAdd'); }
      if (/cartLinesRemove/.test(q)) { st.lines = st.lines.filter(l => !(v.l || []).includes(l.id)); return R('cartLinesRemove'); }
      if (/cartLinesUpdate/.test(q)) { (v.l || []).forEach(u => { const l = st.lines.find(x => x.id === u.id); if (l) { if (u.quantity != null) l.q = u.quantity; if (u.merchandiseId) l.v = u.merchandiseId; } }); return R('cartLinesUpdate'); }
      if (/cartDiscountCodesUpdate/.test(q)) { st.codes = v.c || []; return R('cartDiscountCodesUpdate'); }
      if (/cartBuyerIdentityUpdate/.test(q)) { const c = JSON.stringify(v).match(/"([A-Z]{2})"/); if (c) st.cc = c[1]; return R('cartBuyerIdentityUpdate'); }
      if (/cartAttributesUpdate/.test(q)) return R('cartAttributesUpdate');
      if (/cartNoteUpdate/.test(q)) return R('cartNoteUpdate');
      if (/cart\(/.test(q)) return { data: { cart: st.lines.length ? cart() : null } };
      return { data: {} };
    };
  }
  return {
    ID, V, stock, close: () => srv.close(), launch: () => chromium.launch(),
    /* o: w, h, cc (AE, SA, US), dsf, desktop, ua, code (the welcome code was signed up for on this device) */
    page: async (b, url, o = {}) => {
      const base = 'http://127.0.0.1:' + srv.address().port, st = {}, answer = shop(st, o.cc || 'AE');
      const c = await b.newContext(Object.assign({ viewport: { width: o.w || 360, height: o.h || 640 }, deviceScaleFactor: o.dsf || 1 }, o.desktop ? {} : { isMobile: true, hasTouch: true }, o.ua ? { userAgent: o.ua } : {}));
      await c.route('**/*', r => { const u = r.request().url(); if (/\/api\/geo/.test(u)) return r.fulfill({ json: { c: o.cc || 'AE' } }); if (u.startsWith(base)) return /\/api\//.test(u) ? r.abort() : r.continue(); if (/graphql\.json/.test(u)) return r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }) : r.fulfill({ json: answer(r.request().postDataJSON()), headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }); return r.abort(); });
      await c.addInitScript(code => { try { localStorage.setItem('sb_welcome_seen', '1'); if (code) localStorage.setItem('sb_wc', String(Date.now())); } catch (e) {} }, !!o.code);
      const g = await c.newPage(); g.errs = []; g.on('pageerror', e => g.errs.push(e.message)); g.st = st;
      await g.goto(base + url, { waitUntil: 'load' }); await g.evaluate(() => document.fonts.ready); await g.waitForTimeout(400);
      g.events = name => g.evaluate(x => (window.dataLayer || []).map(a => [].slice.call(a)).filter(a => a[0] === 'event' && a[1] === x).map(a => a[2] || {}), name);
      g.bag = () => st.lines.filter(l => V[l.v].p > 0 && !(l.a || []).length).map(l => V[l.v].h + ':' + V[l.v].s + ':' + l.q);
      g.put = async (h, s) => { await g.evaluate(v => window.SahraCart.add(v, 1, { open: false }), ID[h][s]); await g.waitForTimeout(500); };
      g.openBag = async () => { await g.evaluate(() => window.SahraCart.open()); await g.waitForTimeout(700); };
      g.done = () => c.close();
      return g;
    }
  };
};
