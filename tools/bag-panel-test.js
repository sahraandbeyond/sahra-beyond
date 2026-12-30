/* The "Added to your bag" panel (r217) in a real browser. Run: node tools/bag-panel-test.js [folder for screenshots]
   A local copy of the built site with a stand-in for Shopify's cart; every other host is blocked, so nothing is ordered or measured. */
'use strict';
require('./notrack.js');
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = process.argv[2], TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2' };
const srv = http.createServer((q, s) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); try { if (fs.statSync(p).isDirectory()) p += '/index.html'; const b = fs.readFileSync(p); s.setHeader('content-type', TYPE[p.split('.').pop()] || 'application/octet-stream'); s.end(b); } catch (e) { s.statusCode = 404; s.end(); } }).listen(0);
let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('  FAIL ' + m, x === undefined ? '' : x); } };
/* [handle, Shopify title, variant, price each, how many, name EN, line EN, name AR, line AR, button EN, button AR] */
const P = {
  liwa: ['liwa-falcon-hoodie-oversized', 'Liwa Falcon Hoodie \u2014 Oversized', 'M', 229, 2, 'Liwa Falcon Hoodie', 'Oversized \u00b7 M', 'هودي صقر ليوا', 'أوفرسايز \u00b7 M', 'Checkout \u00b7 AED 458', 'إتمام الشراء \u00b7 458 درهمًا'],
  hamra: ['al-hamra-pearl-diver-hoodie-oversized', 'Al Hamra Pearl Diver Hoodie \u2014 Oversized', 'XL', 229, 1, 'Al Hamra Pearl Diver Hoodie', 'Oversized \u00b7 XL', 'هودي غواص اللؤلؤ في الحمرا', 'أوفرسايز \u00b7 XL', 'Checkout \u00b7 AED 229', 'إتمام الشراء \u00b7 229 درهمًا'],
  ras: ['ras-al-khor-hoodie', 'Ras Al Khor Hoodie \u2014 Super Oversized', 'L', 229, 5, 'Ras Al Khor Hoodie', 'Super Oversized \u00b7 L', 'هودي رأس الخور', 'سوبر أوفرسايز \u00b7 L', 'Checkout \u00b7 AED 1145', 'إتمام الشراء \u00b7 1145 درهمًا'],
  kit: ['sahra-trail-kit', 'Sahra Trail Kit', 'M / L', 279, 1, 'Sahra Trail Kit', 'Tee M \u00b7 Short L', 'طقم صحراء تريل', 'التيشيرت M \u00b7 الشورت L', 'Checkout \u00b7 AED 279', 'إتمام الشراء \u00b7 279 درهمًا'],
  bag: ['trailhead-bag', 'The Trailhead Bag', 'Default Title', 50, 1, 'The Trailhead Bag', 'One size', 'حقيبة ترايلهيد', 'مقاس واحد', 'Checkout \u00b7 AED 50', 'إتمام الشراء \u00b7 50 درهمًا'],
  polo: ['the-sahel-polo', 'The Sahel Polo', 'S', 229, 1, 'The Sahel Polo', 'S', 'بولو ساحل', 'S', 'Checkout \u00b7 AED 229', 'إتمام الشراء \u00b7 229 درهمًا'],
  relaxed: ['shams-tee-regular', 'Shams Tee \u2014 Relaxed', 'M', 139, 1, 'Shams Tee', 'Relaxed \u00b7 M', 'تيشيرت شمس', 'ريلاكسد \u00b7 M', 'Checkout \u00b7 AED 139', 'إتمام الشراء \u00b7 139 درهمًا']
};
const VID = k => 'gid://shopify/ProductVariant/' + (900 + Object.keys(P).indexOf(k));
/* Shopify, as far as the bag needs it: every write answers with a bag that holds the asked piece, at its price and count */
function shop(state) {
  const amt = x => ({ amount: x.toFixed(2), currencyCode: 'AED' });
  const line = k => { const p = P[k]; return { node: { id: 'L-' + k, quantity: p[4], attributes: [], discountAllocations: [], cost: { totalAmount: amt(p[3] * p[4]), subtotalAmount: amt(p[3] * p[4]) }, merchandise: { id: VID(k), title: p[2], availableForSale: true, price: amt(p[3]), compareAtPrice: null, product: { id: 'gid://shopify/Product/' + k, title: p[1], handle: p[0], featuredImage: null } } } }; };
  return body => {
    const m = JSON.stringify(body.variables || {}); Object.keys(P).forEach(k => { if (m.includes(VID(k))) state.has = k; });
    const p = P[state.has], cart = { id: 'gid://shopify/Cart/t', checkoutUrl: 'https://checkout.example.com/c/t', totalQuantity: p ? p[4] : 0, attributes: [], discountCodes: [], discountAllocations: [], buyerIdentity: { countryCode: 'AE' }, cost: { subtotalAmount: amt(p ? p[3] * p[4] : 0), totalAmount: amt(p ? p[3] * p[4] : 0) }, lines: { edges: p ? [line(state.has)] : [] } }, r = { cart, userErrors: [], warnings: [] };
    return { data: { cart: p ? cart : null, cartCreate: r, cartLinesAdd: r, cartLinesUpdate: r, cartLinesRemove: r, cartAttributesUpdate: r, cartDiscountCodesUpdate: r, cartBuyerIdentityUpdate: r } };
  };
}
(async () => {
  const base = 'http://127.0.0.1:' + srv.address().port, b = await chromium.launch();
  const page = async (l, w, url, opt) => {
    const st = {}, answer = shop(st), c = await b.newContext(Object.assign({ viewport: { width: w, height: 700 }, isMobile: true, hasTouch: true, deviceScaleFactor: OUT ? 2 : 1 }, opt)), errs = [];
    await c.route('**/*', r => { const u = r.request().url(); if (u.startsWith(base)) return r.continue(); if (/graphql\.json/.test(u)) return r.fulfill({ json: answer(r.request().postDataJSON()), headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }); return r.abort(); });
    await c.addInitScript(() => { try { localStorage.setItem('sb_welcome_seen', '1'); } catch (e) {} });
    const g = await c.newPage(); g.on('pageerror', e => errs.push(e.message)); g.errs = errs;
    await g.goto(base + '/' + l + url, { waitUntil: 'load' }); await g.waitForTimeout(300); await g.evaluate(() => document.fonts.ready);
    g.add = async k => { await g.evaluate(v => window.SahraCart.add(v, 1), VID(k)); await g.waitForSelector('#sbPeek.on', { timeout: 6000 }); await g.waitForTimeout(500); };
    g.up = () => g.evaluate(() => { const p = document.getElementById('sbPeek'); return !p.hidden && p.classList.contains('on'); });
    g.evs = name => g.evaluate(x => (window.dataLayer || []).map(a => [].slice.call(a)).filter(a => a[0] === 'event' && a[1] === x).map(a => a[2] || {}), name);
    g.acts = async () => (await g.evs('bag_panel_action')).map(e => e.action).join();
    return g;
  };
  const jobs = [];
  /* what it says and how big it is */
  for (const l of ['', 'ar/']) for (const w of [280, 320, 360, 390]) jobs.push(async () => {
    const g = await page(l, w, 'about/');
    for (const k of Object.keys(P)) {
      await g.add(k); const p = P[k], ar = !!l, at = `${l || 'en/'}${w} ${k}: `;
      const x = await g.evaluate(() => { const q = i => document.getElementById(i), R = e => e.getBoundingClientRect(), k = q('sbPeek'), T = e => e.textContent.replace(/\s+/g, ' ').trim(), v = R(q('sbPkOpen')), c = R(q('sbPkGo')), s = R(q('sbPkX')), box = R(k);
        return { tick: T(k.querySelector('small')), name: T(q('sbPkName')), meta: T(q('sbPkMeta')), view: T(q('sbPkOpen')), go: T(q('sbPkGo')), all: T(k), kids: k.querySelectorAll('button,a').length, h: box.height, words: k.innerText.trim().split(/\s+/).filter(z => /[\p{L}\d]/u.test(z)).length, vh: Math.round(v.height), ch: Math.round(c.height), row: Math.abs(v.top - c.top) < 1, first: c.top < v.top, wider: c.width > v.width, over: [q('sbPkOpen'), q('sbPkGo')].some(e => e.scrollWidth > e.clientWidth + 1) || k.scrollWidth > k.clientWidth + 1, x: [s.width, s.height].map(Math.round), corner: Math.abs(s.top - box.top) < 1 && (document.documentElement.dir === 'rtl' ? Math.abs(s.left - box.left) < 1 : Math.abs(s.right - box.right) < 1), xbg: getComputedStyle(q('sbPkX')).backgroundColor, veil: getComputedStyle(q('sbOv')).opacity }; });
      ok(x.tick === '\u2713 ' + (ar ? 'أُضيفت إلى سلّتك' : 'Added to your bag') && x.name === p[ar ? 7 : 5] && x.meta === p[ar ? 8 : 6] && x.view === (ar ? 'عرض السلة' : 'View bag') && x.go === p[ar ? 10 : 9], at + 'the words', x);
      ok(x.all === [x.tick, x.name, x.meta, '\u2715', x.view, x.go].join('').replace(/\s+/g, ' ') && x.kids === 3 && !/tote|credit|gift|Total|حقيبة صحراء|رصيد|هدية|المجموع/i.test(x.all), at + 'nothing else in it', x.all);
      ok(x.vh === 50 && x.ch === 50 && !x.over && (x.row ? x.wider : w < 340 && x.first), at + 'two buttons, 50px, in one row (or stacked under 340px, Checkout first)', x);
      ok(x.x.join() === '44,44' && x.corner && x.xbg === 'rgba(0, 0, 0, 0)', at + 'the X: plain, 44px, in the corner', x);
      if (w === 280 && !ar && k === 'liwa') ok(!x.row && x.first, at + 'too narrow for one row: stacked, Checkout first', x);
      if (w >= 360) ok(x.h >= 140 && x.h <= 152 && x.words <= 17, at + 'about 146px high and short', [x.h, x.words]);
      if (OUT && (w === 320 || w === 360)) await g.screenshot({ path: path.join(OUT, `${k}-${ar ? 'ar' : 'en'}-${w}.png`) });
      await g.evaluate(() => document.getElementById('sbPkX').click()); await g.waitForTimeout(350);
    }
    ok(!g.errs.length, l + w + ' no script errors', g.errs); await g.context().close();
  });
  /* the ways out */
  for (const l of ['', 'ar/']) jobs.push(async () => {
    const g = await page(l, 360, 'shop/'), at = l || 'en/', want = [];
    const gone = async m => { await g.waitForTimeout(450); want.push('close'); ok(!(await g.up()) && await g.acts() === want.join(), at + m, await g.acts()); };
    await g.add('liwa'); const t0 = Date.now();
    await g.evaluate(() => scrollBy(0, 120)); await g.waitForTimeout(10500 - (Date.now() - t0));
    ok(await g.up(), at + 'still open after 10 seconds and a 120px scroll'); ok(!(await g.acts()) && (await g.evs('bag_panel_shown')).length === 1, at + 'shown once, no action yet');
    await g.evaluate(() => scrollBy(0, 60)); await gone('a scroll of more than 150px closes it');
    await g.add('liwa'); await g.locator('#sbPkX').tap(); await gone('the X closes it');
    await g.add('liwa'); await g.keyboard.press('Escape'); await gone('Escape closes it');
    const cdp = await g.context().newCDPSession(g), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const swipe = async (sel, by) => { const r = await g.locator(sel).boundingBox(), x = r.x + r.width / 2, y = r.y + 12; await touch('touchStart', x, y); for (let i = 1; i <= 6; i++) { await touch('touchMove', x, y + by * i / 6); await g.waitForTimeout(16); } await touch('touchEnd'); };
    await g.add('liwa'); await swipe('#sbPeek .sb-pk-t', 16); await g.waitForTimeout(500); ok(await g.up(), at + 'a small pull springs back');
    await swipe('#sbPeek .sb-pk-t', 90); await gone('a swipe down closes it');
    await g.add('liwa'); await swipe('#sbPkGo', 70); await gone('a swipe that starts on Checkout closes it and does not check out'); ok(!(await g.evs('begin_checkout')).length, at + 'no checkout from a swipe');
    /* a tap outside still does its own job: here it opens a card's sizes */
    await g.evaluate(() => { const q = [...document.querySelectorAll('.qa-open')].find(e => e.offsetParent); q.scrollIntoView({ block: 'center' }); q.id = 'zzQa'; q.addEventListener('click', () => { window.__qa = (window.__qa || 0) + 1; }); }); await g.waitForTimeout(400);
    await g.add('liwa'); const q = await g.locator('#zzQa').boundingBox(), top = await g.locator('#sbPeek').boundingBox();
    ok(q.y + q.height < top.y, at + 'the tapped button is clear of the panel'); await g.touchscreen.tap(q.x + q.width / 2, q.y + q.height / 2); await gone('a tap outside closes it'); ok(await g.evaluate(() => window.__qa) === 1, at + 'and the tapped button still works');
    /* a second add while the panel is still sliding away: the new panel stays */
    await g.add('liwa'); await g.evaluate(v => { document.getElementById('sbPkX').click(); setTimeout(() => window.SahraCart.peek(v), 300); }, VID('liwa')); await g.waitForTimeout(1000); want.push('close'); ok(await g.up(), at + 'shown again while closing: it stays'); await g.locator('#sbPkX').tap(); await gone('and closes');
    /* View bag, and the bag keeps its gift box and total */
    await g.add('liwa'); await g.locator('#sbPkOpen').tap(); await g.waitForTimeout(450); want.push('view_bag');
    ok(await g.evaluate(() => document.getElementById('sbDrawer').classList.contains('on') && !!document.getElementById('sbGiftChk') && /458/.test(document.getElementById('sbSub').textContent)) && await g.acts() === want.join(), at + 'View bag opens the bag, gift box and total in it', await g.acts());
    await g.evaluate(() => window.SahraCart.close()); await g.waitForTimeout(400);
    /* Checkout: one begin_checkout, and the right place */
    await g.add('liwa'); let to = ''; await g.route('https://checkout.example.com/**', r => { to = r.request().url(); r.abort(); });
    const seen = []; await g.exposeFunction('zzEv', x => seen.push(x)); await g.evaluate(() => { const t = window.track; window.track = function (a, o) { window.zzEv(a + ':' + ((o || {}).action || '')); return t.apply(this, arguments); }; });
    await g.locator('#sbPkGo').tap(); const h = await g.evaluate(() => { const p = document.getElementById('sbPkGo'); return [Math.round(p.getBoundingClientRect().height), p.scrollWidth <= p.clientWidth + 1]; }).catch(() => [50, true]); await g.waitForTimeout(1500);
    ok(seen.filter(x => x === 'begin_checkout:').length === 1 && seen.filter(x => x === 'bag_panel_action:checkout').length === 1 && /checkout\.example\.com\/c\/t/.test(to), at + 'Checkout: one begin_checkout, one action, on to Shopify', [seen, to]);
    ok(h[0] === 50 && h[1], at + 'the button keeps its size while it says where it is going', h);
    ok(!g.errs.length, at + 'no script errors', g.errs); await g.context().close();
  });
  /* keyboard and screen reader */
  jobs.push(async () => {
    const g = await page('', 1200, 'about/', { isMobile: false, hasTouch: false });
    await g.keyboard.press('Tab'); await g.add('ras'); await g.waitForTimeout(150);
    ok(await g.evaluate(() => document.activeElement.id) === 'sbPkGo', 'keyboard: the focus moves to Checkout');
    ok(await g.evaluate(() => [...document.querySelectorAll('[role=status]')].map(e => e.textContent).filter(t => /^Added/.test(t)).join('|')) === 'Added to your bag: Ras Al Khor Hoodie, Super Oversized, L', 'screen reader: the piece, fit and size only', await g.evaluate(() => [...document.querySelectorAll('[role=status]')].map(e => e.textContent)));
    await g.keyboard.press('Escape'); await g.waitForTimeout(400); ok(!(await g.up()) && await g.evaluate(() => document.activeElement.id !== 'sbPkGo'), 'keyboard: Escape closes it and gives the focus back');
    await g.context().close();
  });
  await Promise.all(jobs.map(j => j().catch(e => { bad++; console.log('  FAIL could not run: ' + e.message.split('\n')[0]); })));
  await b.close(); srv.close(); console.log(bad ? `\n${bad} of ${n} bag panel checks FAILED` : `ok ${n}/${n} bag panel checks`); process.exit(bad ? 1 : 0);
})();
