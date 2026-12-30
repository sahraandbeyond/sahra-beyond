/* r218 (30 Dec 2026, Faheem): phone visitors reach a product and a clear size step sooner. Run: node tools/shorter-path-test.js
   The built site in a real browser, EN and AR, with a stand-in for Shopify's stock; every other host is blocked. */
'use strict';
require('./notrack.js');
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..');
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2' };
const srv = http.createServer((q, s) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); try { if (fs.statSync(p).isDirectory()) p += '/index.html'; const b = fs.readFileSync(p); s.setHeader('content-type', TYPE[p.split('.').pop()] || 'application/octet-stream'); s.end(b); } catch (e) { s.statusCode = 404; s.end(); } }).listen(0);
let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('  FAIL ' + m, x === undefined ? '' : JSON.stringify(x)); } };
const rd = p => fs.readFileSync(path.join(ROOT, p, 'index.html'), 'utf8');
/* every page with the plain opener; the safari page is a guide whose pieces come after its answer */
const LIST = fs.readdirSync(ROOT).concat(['t-shirts/regular', 't-shirts/oversized']).filter(d => { try { return d !== 'ar' && /class="ho ho-p/.test(rd(d)); } catch (e) { return false; } });
/* the emirate shopping pages (dark band on computers) and the r219 pages (photo hero on computers): the plain opener on phones */
const EMI = fs.readdirSync(ROOT).filter(d => { try { return d !== 'ar' && /class="loc-hero (lh-ph (lh-split )?)?lh-em"/.test(rd(d)); } catch (e) { return false; } });
const PH = require('../heroes.js').PLAIN; if (EMI.length !== 5 + PH.filter(p => fs.existsSync(path.join(ROOT, p))).length) { console.log('  FAIL the plain phone opener is not on the expected pages: ' + EMI.join()); bad++; }
const PDP = fs.readdirSync(path.join(ROOT, 'products')).filter(h => fs.existsSync(path.join(ROOT, 'products', h, 'index.html')));
(async () => {
  const base = 'http://127.0.0.1:' + srv.address().port, b = await chromium.launch();
  const page = async (url, { w = 360, h = 616, geo = 'AE', out = [], down = false } = {}) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, reducedMotion: 'reduce' }), errs = [], imgs = [];
    await c.route('**/*', r => { const u = r.request().url(); if (u.startsWith(base) || u.startsWith('data:')) { if (/\/assets\/(open|heroes)\//.test(u)) imgs.push(u); return r.continue(); }
      if (/graphql\.json/.test(u) && !down) { const q = r.request().postDataJSON() || {}, kit = /kit/.test((q.variables || {}).h || ''), one = /bag|tote/.test((q.variables || {}).h || ''), S = ['S', 'M', 'L', 'XL'], t = one ? ['Default Title'] : kit ? S.flatMap(a => S.map(x => a + ' / ' + x)) : S;
        return r.fulfill({ json: { data: { product: { id: 'p', variants: { edges: t.map((x, i) => ({ node: { id: 'v' + i, title: x, availableForSale: !out.includes(x), quantityAvailable: null } })) } } } }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }); }
      return r.abort(); });
    await c.addInitScript(g => { try { sessionStorage.setItem('sb_geo', g); } catch (e) {} }, geo);
    const g = await c.newPage(); g.setDefaultTimeout(6000); g.on('pageerror', e => errs.push(e.message)); g.errs = errs; g.imgs = imgs;
    await g.goto(base + '/' + url, { waitUntil: 'load' }); await g.evaluate(() => document.fonts.ready); await g.waitForTimeout(500); return g;
  };
  const jobs = [];
  for (const l of ['', 'ar/']) {
    for (const p of LIST) jobs.push(async () => {
      const at = `/${l}${p}/: `, g = await page(l + p + '/'), guide = p === 'what-to-wear-desert-safari';
      const d = await g.evaluate(() => { const R = e => e.getBoundingClientRect(), h = document.querySelector('.ho h1'), r = document.createRange(); r.selectNodeContents(h); const cs = getComputedStyle(h), cards = [...document.querySelectorAll('.pcards .pcard-img')].filter(e => e.offsetWidth).slice(0, 2), grid = document.querySelector('.pcards');
        return { size: parseFloat(cs.fontSize), lines: new Set([...r.getClientRects()].map(x => Math.round(x.top))).size, bg: getComputedStyle(document.querySelector('.ho')).backgroundImage + getComputedStyle(document.querySelector('.ho')).backgroundColor, pic: getComputedStyle(document.querySelector('.ho picture')).display, photos: cards.map(e => [R(e).top, R(e).bottom].map(Math.round)), img: cards.map(e => { const i = e.querySelector('img'); return i.complete && i.naturalWidth > 0; }),
          low: ['.ho-u', '.ho-free', '.ho-d.is-low', '.gcard'].map(q => document.querySelector(q)).filter(Boolean).map(e => e.offsetHeight > 0 && R(e).top >= R(grid).bottom - 1), sw: document.documentElement.scrollWidth, vh: innerHeight }; });
      ok(d.size === 20 && d.lines <= 3 && d.pic === 'none' && /nonergba\(0, 0, 0, 0\)/.test(d.bg), at + 'the H1 on the plain ground, 20px, up to three lines', d);
      ok(!g.imgs.length, at + 'the opener photo is not fetched on a phone', g.imgs);
      if (!guide) ok(d.photos.length === (p === 'accessories' || d.photos.length === 2 ? d.photos.length : 2) && d.photos.every(x => x[0] > 0 && x[1] <= d.vh) && d.img.every(Boolean), at + 'the first two product photos are whole on the first screen', d.photos);
      ok(d.low.every(Boolean) && (guide || d.low.length > 0), at + 'the moved texts show below the products', d.low); ok(d.sw <= 360, at + 'no sideways scroll', d.sw);
      const src = rd(l + p); if (!guide) ok(/class="ho-free">[^<]+</.test(src) && src.indexOf('class="ho-free"') < src.indexOf('class="pcards'), at + 'the text is in the HTML, once', 0);
      ok(!g.errs.length, at + 'no script errors', g.errs); await g.context().close();
    });
    jobs.push(async () => { for (const p of ['shop', 't-shirts']) {
      const g = await page(l + p + '/', { w: 1280, h: 900 }), d = await g.evaluate(() => { const T = q => { const e = document.querySelector(q); return e && e.offsetHeight ? e.getBoundingClientRect().top : null; }; return { ho: document.querySelector('.ho').offsetHeight, free: T('.ho-free'), grid: T('.pcards'), d: T('.ho .ho-d'), low: document.querySelectorAll('.is-low').length }; });
      ok(d.ho >= 360 && g.imgs.some(u => !/gif/.test(u)) && d.free < d.grid && d.d !== null && !d.low, `/${l}${p}/ on a computer: the photo opener and its texts stay above the products`, d); await g.context().close(); } });
    jobs.push(async () => {
      for (const w of [320, 360, 390]) { const g = await page(l + 'shop/', { w }), at = `/${l}shop/ ${w}: `;
        const box = () => g.evaluate(() => ['.sx-q', '.sx-sort', '.sx-sf', '#shopGrid'].map(q => { const r = document.querySelector(q).getBoundingClientRect(); return [Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)]; }));
        const a = await box(), sw = await g.evaluate(() => document.documentElement.scrollWidth);
        ok(sw <= w && a[1][0] === a[2][0] && (w < 350 ? a[0][0] < a[1][0] && a[0][1] === w - 32 : a[0][0] === a[1][0] && a[0][1] === 44), at + 'search, sort and the size link in one row (search on its own under 350px)', a);
        ok(await g.evaluate(() => { const e = document.querySelector('.sx-sf'); return e.scrollWidth <= e.clientWidth + 1; }), at + 'the size link is not cut off');
        if (w === 360) { await g.locator('.sx-q').tap(); await g.waitForTimeout(150); let o = await box(); ok(o[0][1] >= 200 && o[3][0] === a[3][0], at + 'search opens wide and the products do not move', o);
          await g.locator('#shopQ').fill(l ? 'فلامنجو zzz' : 'zzz'); ok(await g.evaluate(() => document.querySelectorAll('#shopGrid .sg-i:not(.sg-off)').length) === 0, at + 'search filters'); await g.evaluate(() => document.activeElement.blur()); o = await box(); ok(o[0][1] >= 200, at + 'and stays open while it holds words', o); }
        await g.context().close(); }
    });
    for (const p of EMI) jobs.push(async () => {
      const at = `/${l}${p}/: `, look = g => g.evaluate(() => { const R = e => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }, h = document.querySelector('.lh-em h1') || document.querySelector('.ho h1'), c = getComputedStyle(h), em = document.querySelector('.lh-em'), cr = document.querySelector('.crumbs'), le = document.querySelector('.lede'), grid = document.querySelector('.pcards');
        return { type: [c.fontFamily, c.fontSize, c.lineHeight, c.letterSpacing, c.fontWeight, c.color, c.textTransform, c.textShadow].join('|'), h: R(h), bg: em && getComputedStyle(em).backgroundImage + getComputedStyle(em).backgroundColor, cr: cr && [cr.scrollWidth <= cr.clientWidth + 1, ...R(cr), parseFloat(getComputedStyle(cr).fontSize)], le: le && [le.offsetHeight > 0, ...R(le)], grid: R(grid), ph: [...grid.querySelectorAll('.pcard-img')].slice(0, 2).map(R), img: [...grid.querySelectorAll('.pcard-img')].slice(0, 2).every(e => { const i = e.querySelector('img'); return i.complete && i.naturalWidth > 0; }), dark: cr && [cr, ...cr.children].every(e => getComputedStyle(e).color === 'rgb(68, 79, 82)'), nw: [...h.querySelectorAll('span')].every(s => s.getClientRects().length <= 1 && getComputedStyle(s).fontWeight === c.fontWeight && getComputedStyle(s).fontFamily === c.fontFamily), n: grid.querySelectorAll('.pcard').length, sw: document.documentElement.scrollWidth, vh: innerHeight }; });
      let g = await page(l + p + '/'); const d = await look(g), errs = g.errs, ph = PH.includes(p); ok(!g.imgs.length, at + 'no opener photo is fetched on a phone', g.imgs);
      const low = await g.evaluate(() => { const G = document.querySelector('.pcards').getBoundingClientRect(), T = e => e.getBoundingClientRect(), c = document.querySelector('.gift-chips'); return { below: [...document.querySelectorAll('main .gcard,main .pcta-head,.lede')].map(e => e.offsetHeight > 0 && T(e).top >= G.bottom - 1), chips: !c || c.offsetHeight > 0 && T(c).bottom <= G.top, k: [...document.querySelectorAll('.lh-k')].every(e => !e.offsetHeight) }; });
      ok(low.below.length === (p === 'christmas-gifts' ? 3 : 1) && low.below.every(Boolean) && low.chips && low.k, at + 'every text and box from above the products shows below them; the filter buttons stay above', low); await g.context().close(); g = await page(l + 'hoodies/'); const o = await look(g); await g.context().close();
      ok(d.type === o.type && /nonergba\(0, 0, 0, 0\)/.test(d.bg), at + 'the H1 on the plain ground, set as on /hoodies/', [d.type, o.type, d.bg]);
      ok(d.ph.length === Math.min(2, d.n) && d.ph.every(x => x[0] >= d.h[1] && x[1] <= d.vh) && d.img, at + 'the first two product photos are whole on the first screen', d.ph);
      ok(d.le[0] && d.le[1] >= d.grid[1] - 1, at + 'the line under the H1 shows below the products', d.le); ok(d.nw, at + '"T-Shirts" stays on one line, in the same type'); ok((d.cr[0] || p === 'matching-t-shirts') && d.dark && d.cr[2] <= d.h[0] && d.cr[3] <= 13, at + 'the breadcrumb: small, dark, whole, above the H1', [d.cr, d.dark]);
      ok(d.sw <= 360 && !errs.length, at + 'no sideways scroll, no script errors', [d.sw, errs]);
      g = await page(l + p + '/', { w: 1280, h: 900 }); const c = await look(g), pic = await g.evaluate(() => { const i = document.querySelector('.lh-em .lh-img'); return !!i && i.naturalWidth > 1 && i.offsetHeight >= 400 && getComputedStyle(document.querySelector('.lh-em h1')).color === 'rgb(255, 255, 255)' && !document.querySelector('.is-low'); }); await g.context().close();
      ok((ph ? pic && g.imgs.length > 0 : /\|52px\|/.test(c.type) && /gradient/.test(c.bg)) && c.le[0] && c.le[2] <= c.grid[0], at + 'on a computer: the band or photo and its line, above the products', [c, pic]);
    });
    for (const h of PDP) jobs.push(async () => {
      const at = `/${l}products/${h}/: `, one = h === 'trailhead-bag', kit = h === 'sahra-trail-kit', g = await page(l + 'products/' + h + '/', { out: kit || one ? [] : ['S'] });
      await g.evaluate(() => scrollTo(0, document.querySelector('.ssb-ph-m').getBoundingClientRect().top + scrollY - 160)); await g.waitForTimeout(250);
      const see = () => g.evaluate(() => { const V = q => { const e = document.querySelector(q); if (!e || !e.offsetHeight) return null; const r = e.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), x: e.innerText.replace(/\s+/g, ' ').trim() }; }, buy = document.getElementById('ssBuy'); return { inl: buy.classList.contains('inl'), chl: V('.ssb-chl'), fit: V('.ssb-fitn'), fits: !!document.querySelector('.ss-fits'), sz: V('.ssb-kit') || V('.ssb-sz'), mw: V('.ssb-mw'), so: V('.ssb-so'), add: V('#ssAdd'), tk: [...document.querySelectorAll('.ss-pl')].filter(e => e.offsetHeight).map(e => e.innerText.trim()), h: buy.offsetHeight - (m => m.offsetHeight ? m.offsetHeight + 8 : 0)(document.getElementById('ssMsg')), rows: V('.ssb-r0'), sw: document.documentElement.scrollWidth }; });
      const d = await see(), AR = !!l;
      ok(d.inl && d.sw <= 360 && !g.errs.length, at + 'the card is in the page, nothing wider than the screen, no errors', [d.inl, d.sw, g.errs]);
      ok(one ? !d.chl && !d.fit && !d.mw && !d.so : d.chl && d.chl.b <= d.sz.t + 1 && !(d.fit && d.fits) && d.mw && d.mw.t >= d.sz.b && d.mw.b <= d.add.t && (AR ? /استبدال المقاس مجاني داخل الإمارات$/ : /Free size exchange in the UAE$/).test(d.mw.x), at + 'Size chart above the sizes; the model and the exchange under them, above Add to bag', d);
      if (!one && !kit) ok(d.so && d.so.t >= d.mw.b - 1 && d.so.b <= d.add.t && d.so.x === (AR ? 'نفد المقاس S. أخبروني عند توفره' : 'S is sold out. Tell me when it\u2019s back'), at + 'the sold-out link', d.so);
      const pair = /ss-pair2/.test(rd('products/' + h)); ok(d.tk.length === (pair ? 4 : 3), at + 'three ticks, four on a tee in the pair offer', d.tk);
      if (h === 'liwa-falcon-hoodie-oversized') {
        ok(d.fit && Math.abs(d.fit.t - d.chl.t) < 12, at + 'the fit beside Size chart', d.fit);
        await g.locator('.ssb-sz button[data-size="S"]').tap({ force: true }); await g.waitForTimeout(200); ok(await g.evaluate(() => { const e = document.querySelector('.ssb-dup'); return !!e && e.getBoundingClientRect().height <= 1; }), at + 'a tap on the sold-out size does not say it twice');
        await g.locator('.ssb-so-go').tap(); await g.waitForTimeout(700); ok(await g.evaluate(() => { const f = document.querySelector('#sbcBis form'), r = f && f.getBoundingClientRect(); return !!r && r.height > 40 && r.top < innerHeight && r.bottom > 0 && f.querySelector('input[name=size]').value === 's' && f.querySelector('input[name=piece]').value === 'liwa-falcon-hoodie-oversized'; }), at + 'the link opens the back-in-stock form for that size');
      }
      await g.evaluate(() => scrollTo(0, document.querySelector('.po-wrap,.pdp-rv-up').getBoundingClientRect().top + scrollY + 300)); await g.waitForTimeout(300);
      const f = await see(); ok(!f.inl && !f.mw && !f.so && !f.fit && (kit || (f.rows ? f.h <= 112 : f.h <= 80)), at + 'the bar at the bottom: two rows', f); await g.context().close();
    });
    jobs.push(async () => { const u = l + 'products/liwa-falcon-hoodie-oversized/', go = async o => { const g = await page(u, o), t = await g.evaluate(() => { const s = document.querySelector('.ssb-so'); return { so: s.hidden ? '' : s.textContent.trim(), mw: [...document.querySelectorAll('.ssb-mw>*')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.textContent.trim()).join(' ') }; }); await g.context().close(); return t; };
      const two = await go({ out: ['S', 'M'] }), none = await go({}), all = await go({ out: ['S', 'M', 'L', 'XL'] }), gcc = await go({ geo: 'SA' });
      ok(two.so === (l ? 'نفد المقاسان S وM. أخبروني عند توفرهما' : 'S and M are sold out. Tell me when it\u2019s back'), u + ' two sizes out', two); ok(!none.so && !all.so, u + ' no link with none or all out', [none, all]); ok(gcc.mw === (l ? 'العارض يرتدي M' : 'Model wears M'), u + ' outside the UAE: the model only', gcc); });
    /* r219: the sentence is on screen once "Delivery, returns and exchanges" is open */
    for (const k of [0, 1, 2]) jobs.push(async () => { for (const h of PDP.filter((x, i) => i % 3 === k)) { const g = await page(l + 'products/' + h + '/'), d = await g.evaluate(() => { const e = [...document.querySelectorAll('p')].filter(p => /(Your order comes with a free|Every order comes with AED 30|تأتيك مع طلبك|مع كل طلب رصيد 30)/.test(p.textContent)), box = e[0] && e[0].closest('.pdp-acc'); if (!box) return [e.length, 'not in the section']; const was = e[0].checkVisibility(); box.querySelector('.pdp-acc-h').click(); return new Promise(r => setTimeout(() => r([e.length, box.querySelector('.pdp-acc-h').textContent.trim(), was, e[0].checkVisibility() && e[0].offsetHeight, !!box.querySelector('.shipcards'), document.documentElement.scrollWidth]), 500)); });
      ok(d[0] === 1 && /^(Delivery, returns and exchanges|التوصيل والإرجاع والاستبدال)/.test(d[1]) && d[2] === false && d[3] > 20 && d[4] && d[5] <= 360, `/${l}products/${h}/: what comes with the order shows in the delivery section`, d); await g.context().close(); } });
    jobs.push(async () => { const h = PDP.find(x => /class="ssb-so"><button/.test(rd('products/' + x))); if (!h) return;   /* live stock does not answer: the link still opens the form */
      const g = await page(l + 'products/' + h + '/', { down: true }); await g.evaluate(() => document.querySelector('.ssb-so-go').click()); await g.waitForTimeout(500);
      ok(await g.evaluate(() => { const f = document.querySelector('#sbcBis form'); return !!f && f.offsetHeight > 40; }), `/${l}products/${h}/: the link opens the form before live stock`); await g.context().close(); });
    jobs.push(async () => { const g = await page(l + 'products/empty-quarter-regular/', { w: 1280, h: 900, out: ['L'] }), d = await g.evaluate(() => { const R = q => document.querySelector(q).getBoundingClientRect(); return [R('.ssb-sz').bottom, R('.ssb-mw').top, R('.ssb-so').top, R('#ssAdd').top, R('.ssb-so').height]; }); ok(d[0] <= d[1] && d[1] < d[2] && d[2] < d[3] && d[4] > 0, `/${l} product page on a computer: sizes, model line, sold-out link, Add to bag`, d); await g.context().close(); });
  }
  let i = 0; await Promise.all(Array.from({ length: Math.min(6, require('os').cpus().length + 1) }, async () => { while (i < jobs.length) await jobs[i++]().catch(e => { bad++; console.log('  FAIL could not run: ' + e.message.split('\n').slice(0, 9).join(' | ')); }); }));
  await b.close(); srv.close(); console.log(bad ? `\n${bad} of ${n} shorter path checks FAILED` : `ok ${n}/${n} shorter path checks (${LIST.length} listing pages, ${EMI.length} emirate and photo-hero pages, ${PDP.length} product pages, EN and AR)`); process.exit(bad ? 1 : 0);
})();
