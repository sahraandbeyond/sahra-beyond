/* The quote form on /corporate-gifts/ and /custom-t-shirts/ in a real browser (r206, r208). Run: node tools/quote-test.js
   A local copy of the built site; every other host is blocked, and window.open and mailto are caught, so nothing reaches
   WhatsApp, an inbox or analytics. Every event the page queues is searched for the typed words. */
'use strict';
require('./notrack.js');
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2' };
const srv = http.createServer((q, s) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); try { if (fs.statSync(p).isDirectory()) p += '/index.html'; const b = fs.readFileSync(p); s.setHeader('content-type', TYPE[p.split('.').pop()] || 'application/octet-stream'); s.end(b); } catch (e) { s.statusCode = 404; s.end(); } }).listen(0);
let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('  FAIL ' + m, x === undefined ? '' : x); } };
const ORG = 'Zzorgword Team', WHY = 'Zzwhyword day';
(async () => {
  const base = 'http://127.0.0.1:' + srv.address().port, b = await chromium.launch();
  await Promise.all([['', 'corporate-gifts'], ['ar/', 'corporate-gifts'], ['', 'custom-t-shirts'], ['ar/', 'custom-t-shirts']].map(async ([l, pg]) => {
    const c = await b.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true }), reqs = [], errs = [];
    await c.route('**/*', r => { const u = r.request().url(); reqs.push(u + ' ' + (r.request().postData() || '')); return u.startsWith(base) ? r.continue() : r.abort(); });
    await c.addInitScript(() => { window.__open = []; window.open = u => { window.__open.push(String(u)); return { opener: 1 }; }; });
    const g = await c.newPage(); g.on('pageerror', e => errs.push(e.message));
    await g.goto(base + '/' + l + pg + '/', { waitUntil: 'load' }); await g.waitForTimeout(500);
    const shown = () => g.evaluate(() => ['cgN50', 'cgN10', 'cgErr'].filter(i => !document.getElementById(i).hidden).join());
    const pick = v => g.locator('input[name=cgNeed][value=' + v + ']').check({ force: true }), opened = () => g.evaluate(() => window.__open), evs = () => g.evaluate(() => (window.dataLayer || []).map(a => JSON.stringify([].slice.call(a))).filter(x => /company_quote/.test(x)));
    const wa = g.locator('[data-cg=whatsapp]');
    ok(await shown() === '', l + 'no note at first'); ok(await g.evaluate(() => document.querySelector('input[name=cgNeed]:checked').value) === (pg === 'custom-t-shirts' ? 'custom' : 'unsure'), l + pg + ' starts on the right choice'); await pick('unsure');
    await wa.click(); ok(await shown() === 'cgErr' && !(await opened()).length && !(await evs()).length, l + 'no company: asks for it, opens and records nothing');
    await g.fill('#cgOrg', ORG); ok(await shown() === '', l + 'the message leaves once filled');
    await g.fill('#cgQty', '5'); ok(await shown() === 'cgN10', l + 'under 10 note'); await pick('custom'); ok(await shown() === 'cgN50', l + 'one note only: custom');
    await wa.click(); ok((await opened()).length === 1, l + 'a note never blocks sending');
    await g.fill('#cgQty', '60'); ok(await shown() === '', l + 'no note at 60');
    await g.fill('#cgDate', '2027-02-05'); await g.fill('#cgFor', WHY); await wa.click();
    const u = (await opened())[1] || '', t = decodeURIComponent(u.split('?text=')[1] || '');
    ok(u.startsWith('https://wa.me/971585449946?text=') && [ORG, WHY, '60', l ? '5 فبراير 2027' : '5 February 2027', l ? 'تصميم خاص بنا' : 'Our own design'].every(x => t.includes(x)), l + 'the message holds the answers', t);
    console.log('\n' + (l ? 'Arabic' : 'English') + ' message:\n' + t + '\n');
    let mail = ''; g.on('request', r => { if (/^mailto:/.test(r.url())) mail = r.url(); });
    const cdp = await c.newCDPSession(g); await cdp.send('Page.enable'); cdp.on('Page.frameRequestedNavigation', e => { mail = e.url; }); cdp.on('Page.frameScheduledNavigation', e => { mail = mail || e.url; });
    await g.locator('[data-cg=email]').click(); await g.waitForTimeout(400);
    ok(mail.startsWith('mailto:hello@sahraandbeyond.ae?') && decodeURIComponent(mail).includes(WHY), l + 'email opens with the message', mail.slice(0, 80));
    const e = await evs(); ok(e.length === 3 && e.every(x => x.includes('"page":"' + pg + '"')) && /"via":"email"/.test(e[2]) && /"qty_band":"50 or more"/.test(e[1]) && /"need":"custom"/.test(e[1]), l + 'one event for each send', e.join('\n'));
    await g.press('#cgFor', 'Enter'); await g.waitForTimeout(200);
    const all = await g.evaluate(() => JSON.stringify((window.dataLayer || []).map(a => [].slice.call(a))) + JSON.stringify((window.fbq && window.fbq.queue || []).map(a => [].slice.call(a))) + JSON.stringify((window.ttq || []).map ? (window.ttq || []).map(a => a) : '') + location.href + JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(Object.assign({}, sessionStorage)));
    ok(![ORG, WHY, '2027-02-05', 'Zzorgword', 'Zzwhyword'].some(x => (all + reqs.join()).includes(x) || (all + reqs.join()).includes(encodeURIComponent(x))), l + 'nothing typed is in any event, request, address or storage');
    ok(!errs.length, l + 'no page errors', errs[0]); ok(await g.evaluate(() => document.documentElement.scrollWidth) === 360, l + 'no sideways scroll at 360');
    await c.close();
  }));
  await b.close(); srv.close(); console.log((bad ? 'FAILED ' : 'ok ') + (n - bad) + '/' + n + ' quote form checks'); process.exit(bad ? 1 : 0);
})();
