#!/usr/bin/env node
/* r213 (30 Dec 2026, Faheem): the homepage's first screen on phones. The print on the photo stays clear, and the button is in view.
   Runs the built page in a real browser, in English and Arabic, with every top-bar message the calendar still holds (a long
   seasonal line makes the bar taller). Sends nothing: only this local server is reachable.
   USAGE: node tools/first-screen-test.js   (part of prepush.js) */
require('./notrack.js');
const http = require('http'), fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..');
let chromium; try { chromium = require('playwright').chromium; } catch (e) { console.log('  ✗ first screen: Playwright not found (export NODE_PATH=$(npm root -g))'); process.exit(1); }
const SIZES = [[360, 616], [375, 553], [390, 664], [412, 730]], BOAT = .6445;   /* the boat's lowest line, as a share of the photo file's height */
const TYPE = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.jpg': 'image/jpeg' };
const server = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
server.listen(0, '127.0.0.1', async () => {
  const base = 'http://127.0.0.1:' + server.address().port, fails = []; let n = 0, b;
  try {
    b = await chromium.launch();
    /* stage 7 is the everyday line; stage 6 the New Year line, the tallest bar so far (four lines in Arabic) */
    const jobs = []; for (const l of ['', 'ar/']) for (const st of [6, 7]) jobs.push([l, st]);
    await Promise.all(jobs.map(async ([l, st]) => { for (const [w, h] of SIZES) {
      const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
      await c.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
      const g = await c.newPage(); await g.goto(base + '/' + l + '?sbstage=' + st);
      await g.waitForFunction(() => document.querySelector('.sbw-wrap') && (i => i && i.complete && i.naturalWidth)(document.querySelector('.op-img'))); await g.evaluate(() => document.fonts.ready); await g.waitForTimeout(700);
      const d = await g.evaluate(BOAT => { const B = q => document.querySelector(q).getBoundingClientRect(), i = B('.op-img'), t = document.querySelector('#opH'), r = document.createRange(); r.selectNodeContents(t);
        const btn = B('.op-b'), hit = document.elementFromPoint(btn.left + btn.width / 2, btn.bottom - 3);
        return { photo: i.height, top: i.top, nav: B('#nav').bottom, h1: t.getBoundingClientRect().top - i.top, boat: Math.max(i.width / 1080, i.height / 1350) * 1350 * BOAT, lines: new Set([...r.getClientRects()].map(x => Math.round(x.top))).size,
          b: [btn.left, btn.right, btn.top, btn.bottom], hit: !!hit && !!hit.closest('.op-b'), band: Math.min(...['.op-d', '.op-tr', '.op-cats'].map(q => B(q).top)) - i.bottom, lead: B('.op-lead').width, vh: innerHeight, sw: document.documentElement.scrollWidth }; }, BOAT);
      n++; const bad = [];
      if (d.h1 <= d.photo * .66) bad.push(`headline starts ${(d.h1 / d.photo * 100).toFixed(1)}% down the photo (needs more than 66%)`);
      if (d.h1 <= d.boat) bad.push('headline touches the print');
      if (d.lines !== 2) bad.push(`headline on ${d.lines} line(s)`);
      if (d.b[2] < 0 || d.b[3] > d.vh || !d.hit) bad.push(`button not fully visible (ends at ${Math.round(d.b[3])} of ${d.vh})`);
      if (Math.abs(d.b[0] - 16) > 1 || Math.abs(w - d.b[1] - 16) > 1) bad.push('button not full width with 16 px margins');
      if (d.photo < 439 || d.photo > 641) bad.push(`photo ${Math.round(d.photo)} px tall`);
      if (d.top < d.nav - 1) bad.push('the header covers the top of the photo');
      if (d.band < -1 || d.lead) bad.push('text other than the headline sits on the photo');
      if (d.sw > w) bad.push('page scrolls sideways');
      if (bad.length) fails.push(`/${l} ${w}x${h}${st === 6 ? ' (long top bar)' : ''}: ${bad.join('; ')}`);
      await c.close(); } }));
    /* r215: the header never cuts off a letter of the name (the letter-space after its last letter does not count), on the three header types (homepage, listing pages, product pages) */
    await Promise.all(['', 'shop/', 'products/empty-quarter-oversized/'].flatMap(p => ['', 'ar/'].map(async l => {
      const c = await b.newContext({ viewport: { width: 412, height: 700 }, isMobile: true, hasTouch: true });
      await c.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
      const g = await c.newPage(); await g.goto(base + '/' + l + p); await g.evaluate(() => document.fonts.ready); await g.waitForTimeout(700); const cut = [];
      /* r222: the phone's own Arabic font draws the language link; one a fifth wider than ours must not push the name out (it did on GitHub's machine) */
      await g.evaluate(() => document.querySelectorAll('.sbl-m .sbl-short').forEach(e => { if (/[\u0600-\u06FF]/.test(e.textContent)) e.style.setProperty('font-size', '18px', 'important'); }));
      for (const w of [320, 341, 344, 359, 360, 375, 390, 400, 401, 403, 407, 408, 412, 414, 420, 427, 428, 430, 440, 480]) {
        await g.setViewportSize({ width: w, height: 700 }); await g.waitForTimeout(60);
        const x = await g.evaluate(() => { const L = document.querySelector('.logo,.brand'), a = L.getBoundingClientRect(); let seen = 0, bad = 0;
          for (const e of L.querySelectorAll('.logo-a,.logo-b,.brand-sahra,.brand-beyond')) { if (!e.offsetWidth) continue; seen++; const r = document.createRange(); r.selectNodeContents(e); const q = r.getBoundingClientRect(), sp = parseFloat(getComputedStyle(e).letterSpacing) || 0;   if (q.right - sp > a.right + .5 || q.left < a.left - 1) bad = 1; }
          return { seen, bad }; });
        if (x.bad || (w > 340 && !x.seen)) cut.push(w); }
      n++; if (cut.length) fails.push(`/${l}${p}: the header cuts off the name at ${cut.join(', ')} px`); await c.close(); })));
  } catch (e) { fails.push('could not run: ' + e.message.split('\n')[0]); }
  if (b) await b.close(); server.close();
  if (fails.length) { console.log('  ✗ homepage first screen on phones:\n     ' + fails.join('\n     ')); process.exit(1); }
  console.log(`  ✓ homepage first screen on phones: print clear, button in view, header name whole (${n} checks, EN and AR)`);
});
