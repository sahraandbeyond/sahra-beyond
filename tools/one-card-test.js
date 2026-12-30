/* One card per design (r221) in a real browser: Quick add with several fits, the shop filters, EN and AR, with a stand-in for Shopify.
   Run: node tools/one-card-test.js */
'use strict';
const path = require('path'), ROOT = path.join(__dirname, '..'), STOCK = JSON.parse(require('fs').readFileSync(path.join(ROOT, 'content', 'stock.json'), 'utf8')).stock;
let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('  FAIL ' + m, x === undefined ? '' : JSON.stringify(x)); } };
const F = require('./fake-shop.js')(ROOT);
const AR = { Regular: 'ريجولر', Relaxed: 'ريلاكسد', Oversized: 'أوفرسايز', 'Super Oversized': 'سوبر أوفرسايز' };
(async () => {
  const b = await F.launch(), jobs = [];
  for (const l of ['', 'ar/']) {
    /* every fit of every design: the variant that goes in the bag is the fit and the size on the button */
    for (const half of [0, 1]) jobs.push(async () => {
      const g = await F.page(b, `/${l}shop/`, { h: 616 });
      const cards = await g.evaluate(() => [...document.querySelectorAll('.pcard[data-fits]')].map(c => [c.getAttribute('data-handle'), JSON.parse(c.getAttribute('data-fits'))]));
      if (!half) ok(cards.length === 8, l + 'eight designs with several fits', cards.length);
      for (const [home, fits] of cards.filter((c, i) => i % 2 === half)) for (const f of fits) {
        const at = `${l || 'en/'}${f[0]}: `, sizes = Object.keys(STOCK[f[0]]).filter(s => STOCK[f[0]][s]), out = Object.keys(STOCK[f[0]]).filter(s => !STOCK[f[0]][s]), size = sizes[sizes.length - 1];
        await g.evaluate(h => document.querySelector(`.pcard[data-handle="${h}"] .qa-open`).click(), home); await g.waitForTimeout(120);
        const o = await g.evaluate(() => { const q = document.getElementById('sbQa'), B = [...q.querySelectorAll('.sb-qa-f button')]; return { on: B.filter(x => x.getAttribute('aria-pressed') === 'true').map(x => x.dataset.h).join(), txt: B.map(x => x.querySelector('b').textContent + '|' + x.querySelector('small').textContent), go: q.querySelector('.sb-qa-go').disabled, over: q.querySelector('.sb-qa-in').scrollWidth > q.clientWidth }; });
        ok(o.on === home && o.go && !o.over && fits.every((y, i) => o.txt[i].startsWith((l ? AR[y[1]] : y[1]) + '|') && o.txt[i].includes(l ? `المقاس M بعرض ${y[3]} سم (${y[2]}` : `M is ${y[3]} cm (${y[2]}`)), at + 'fits first, the card\u2019s fit chosen, the chest of an M', o);
        const d = await g.evaluate(([h, s]) => { const q = document.getElementById('sbQa'); q.querySelector(`.sb-qa-f button[data-h="${h}"]`).click(); const S = [...q.querySelectorAll('.sb-qa-s button')]; const off = S.filter(x => x.disabled).map(x => x.textContent); S.find(x => x.textContent === s).click(); const go = q.querySelector('.sb-qa-go'), t = go.textContent, link = q.querySelector('.sb-qa-d').getAttribute('href'); go.click(); return { off, t, link }; }, [f[0], size]);
        ok(d.off.join() === out.join(), at + 'sold-out sizes marked', d);
        ok(d.t === (l ? `أضف ${AR[f[1]]}، المقاس ${size}` : `Add ${f[1]}, size ${size}`) && d.link === `${l ? '/ar' : ''}/products/${f[0]}/`, at + 'the button names the fit and the size', d);
        await g.waitForFunction(() => !document.getElementById('sbQa'), null, { timeout: 5000 }).catch(() => {}); await g.waitForTimeout(250);
        const got = g.bag(); ok(got.join() === `${f[0]}:${size}:1`, at + 'the right piece is in the bag', got);   /* GA4 keeps the Shopify name of the Relaxed fit, Regular, as before */
        const ev = (await g.events('add_to_cart')).pop() || {}; ok(ev.item_id === f[0] && ev.size === size && String(ev.fit) === (f[1] === 'Relaxed' ? 'Regular' : f[1]), at + 'add_to_cart names the product, fit and size', [ev.item_id, ev.size, ev.fit]);
        g.st.lines = [];
      }
      if (!half) { const s = (await g.events('fit_switch')).pop() || {}, z = (await g.events('size_select')).pop() || {}; ok(s.item_id && z.size && z.item_id, l + 'the fit and size choices are measured', [s, z]); }
      ok(!g.errs.length, l + 'no script errors', g.errs); await g.done();
    });
    jobs.push(async () => {   /* the filters */
      const g = await F.page(b, `/${l}shop/`, { h: 616 }), seen = () => g.evaluate(() => [...document.querySelectorAll('#shopGrid .sg-i:not(.sg-off) .pcard')].map(c => [c.getAttribute('data-handle') || 'tote', c.querySelector('.pcard-t').getAttribute('href'), (c.querySelector('.sb-price') || { dataset: {} }).dataset.handle]));
      const has = (fit, f) => f.some(y => y[1] === fit), all = await g.evaluate(() => [...document.querySelectorAll('#shopGrid .pcard')].map(c => [c.getAttribute('data-handle') || 'tote', JSON.parse(c.getAttribute('data-fits') || '[]')]));
      const home = (await seen()).map(x => x[0]).join(); ok(all.length === 20, l + '20 cards', all.length);
      const type = async t => { await g.evaluate(t => { const i = document.getElementById('shopQ'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); }, t); await g.waitForTimeout(60); return seen(); };
      for (const w of l ? ['أوفرسايز', 'oversized'] : ['oversized', 'Oversized']) {
        const r = await type(w), want = all.filter(c => has('Oversized', c[1]) || has('Super Oversized', c[1]) || /oversized|barr-and-bahr/.test(c[0]));
        ok(r.length === want.length, `${l}"${w}" finds every design that comes in it`, [r.length, want.length]);
        ok(want.filter(c => c[1].length).every(c => { const h = (c[1].find(y => y[1] === 'Oversized') || c[1].find(y => y[1] === 'Super Oversized'))[0]; return r.some(x => x[0] === h && x[1].includes('/products/' + h + '/') && x[2] === h); }), `${l}"${w}": each card shows and opens that fit`, r);
      }
      await g.evaluate(() => [...document.querySelectorAll('.sg-i:not(.sg-off) .pcard[data-fits] .qa-open')][0].click()); await g.waitForTimeout(100);
      ok(await g.evaluate(() => /-oversized$/.test(document.querySelector('.sb-qa-f [aria-pressed="true"]').dataset.h)), l + 'and Quick add starts on that fit'); await g.keyboard.press('Escape');
      ok(await g.evaluate(() => { const c = document.querySelector('.pcard[data-handle^="khor-fakkan-bay-tee"]'), y = SBFit.fits(c).find(x => x[1] === 'Oversized'); y[6] = 0; SBFit.show(c, ''); SBFit.show(c, ['Oversized', 'Super Oversized']); const h = c.dataset.handle; y[6] = 1; SBFit.show(c, ''); return h; }) === 'khor-fakkan-bay-tee-super-oversized', l + 'a sold-out fit gives way to the next one that matches');
      const su = await type('super oversized'); ok(su.length >= 5 && su.filter(x => /tee/.test(x[0])).every(x => /super-oversized$/.test(x[0])), l + 'super oversized', su);
      ok((await type('')).map(x => x[0]).join() === home, l + 'clearing the search puts every card back');
      const kfb = await type(l ? 'خورفكان' : 'khor fakkan'); ok(kfb.length === 2, l + 'a place finds its two pieces once each', kfb); await type('');
      for (const [c, k] of [['tee', 9], ['hoodie', 5], ['polo', 2], ['trail', 4], ['under-150', 4], ['sahel', 9], ['founding', 4], ['all', 20]]) { await g.evaluate(c => document.querySelector(`#shopBar [data-f="${c}"]`).click(), c); const r = await seen(); ok(r.length === k, `${l}chip ${c}: ${k} cards`, r.length); }
      for (const v of ['price-asc', 'price-desc']) { const p = await g.evaluate(v => { const s = document.getElementById('shopSort'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); return [...document.querySelectorAll('#shopGrid .sg-i')].map(e => +e.dataset.aed); }, v); ok(p.length === 20 && p.every((x, i) => !i || (v === 'price-asc' ? x >= p[i - 1] : x <= p[i - 1])), l + v, p); }
      ok(!g.errs.length, l + 'no script errors (filters)', g.errs); await g.done();
      const u = await F.page(b, `/${l}shop/?fit=oversized`, {}); const r2 = await u.evaluate(() => [document.getElementById('shopQ').value, [...document.querySelectorAll('.sg-i:not(.sg-off) .pcard')].map(c => c.dataset.handle)]); ok(r2[0] === 'oversized' && r2[1].includes('khor-fakkan-bay-tee-oversized') && !r2[1].includes('sand-polo'), l + '/shop/?fit=oversized', r2); await u.done();
    });
    jobs.push(async () => {   /* r221 fixes: the code band comes after full rows only, at every column count, on load, after a sort and after a resize */
      for (const [w, cols, before] of [[360, 2, 6], [600, 2, 6], [768, 3, 6], [999, 3, 6], [1000, 4, 8], [1280, 4, 8]]) {
        const g = await F.page(b, `/${l}shop/`, { w, h: 800, desktop: w > 760 });
        const look = () => g.evaluate(() => { const t = document.querySelector('.sbc-tile'), y = t.getBoundingClientRect().top, c = [...document.querySelectorAll('#shopGrid .pcard')].map(x => x.getBoundingClientRect()), up = c.filter(r => r.top < y), first = up.filter(r => Math.abs(r.top - up[0].top) < 2).length;
          return { cols: first, up: up.length, dom: [...document.querySelectorAll('#shopGrid .sg-i')].filter(x => x.compareDocumentPosition(t) & 4).length, order: c.every((r, i) => !i || r.top > c[i - 1].top + 2 || Math.abs(r.top - c[i - 1].top) <= 2) }; });
        const good = o => o.cols === cols && o.up === before && o.dom === before && o.order;
        let o = await look(); ok(good(o), `${l}${w} px: the band after ${before} cards, ${cols} across`, o);
        await g.evaluate(() => { const s = document.getElementById('shopSort'); s.value = 'price-asc'; s.dispatchEvent(new Event('change', { bubbles: true })); }); o = await look(); ok(good(o), `${l}${w} px: the same after a sort`, o);
        if (w === 1280) { await g.setViewportSize({ width: 800, height: 800 }); await g.waitForTimeout(150); o = await look(); ok(o.cols === 3 && o.up === 6 && o.dom === 6, l + 'and after the window gets narrower', o); }
        ok(!g.errs.length, l + w + ' no script errors (band)', g.errs); await g.done();
      }
    });
    jobs.push(async () => {   /* r221 fixes: /t-shirts/oversized/: only its two fits in Quick add, no badge */
      const g = await F.page(b, `/${l}t-shirts/oversized/`, { h: 616 });
      ok(await g.evaluate(() => document.querySelectorAll('main .pcard').length === 8 && !document.querySelector('main .pcard .cyc-worn')), l + 'oversized page: eight cards, no badge');
      for (const d of ['khor-fakkan-bay-tee', 'al-hamra-pearl-diver-tee']) for (const f of ['oversized', 'super-oversized']) {
        await g.evaluate(h => document.querySelector(`.pcard[data-handle="${h}"] .qa-open`).click(), d + '-super-oversized'); await g.waitForTimeout(200);
        const q = await g.evaluate(() => [...document.querySelectorAll('.sb-qa-f button')].map(x => [x.dataset.h, x.getAttribute('aria-pressed')].join())); ok(q.join(' ') === `${d}-oversized,false ${d}-super-oversized,true`, l + d + ': two fits, the one in the photo chosen', q);
        await g.evaluate(h => { document.querySelector(`.sb-qa-f [data-h="${h}"]`).click(); [...document.querySelectorAll('.sb-qa-s button')].find(x => x.textContent === 'M').click(); document.querySelector('.sb-qa-go').click(); }, `${d}-${f}`);
        await g.waitForFunction(() => !document.getElementById('sbQa'), null, { timeout: 5000 }).catch(() => {}); await g.waitForTimeout(250); ok(g.bag().join() === `${d}-${f}:M:1`, l + d + ' ' + f + ': the right piece is in the bag', g.bag()); g.st.lines = [];
      }
      ok(!g.errs.length, l + 'no script errors (oversized page)', g.errs); await g.done();
    });
    jobs.push(async () => {   /* the gift chips, sold out live, one-fit pieces, keyboard */
      const g = await F.page(b, `/${l}gifts/`, {}); const vis = () => g.evaluate(() => [...document.querySelectorAll('.nb-pc>.pcard:not(.gift-off)')].map(c => c.dataset.handle || 'tote'));
      const h0 = (await vis()).join(); await g.evaluate(() => document.querySelector('.gift-chips [data-g="teen"]').click()); const t = await vis();
      ok(t.includes('khor-fakkan-bay-tee-oversized') && t.includes('hajar-mountains-oversized') && !t.some(h => /-regular$/.test(h)), l + 'gifts, for a teen: the oversized fits', t);
      await g.evaluate(() => document.querySelector('.gift-chips [data-g="all"]').click()); ok((await vis()).join() === h0, l + 'gifts, all: as before'); ok(!g.errs.length, l + 'no script errors (gifts)', g.errs); await g.done();
      const s = await F.page(b, `/${l}shop/`, {}); await s.evaluate(() => { const v = SahraCart.variants; SahraCart.variants = h => v(h).then(a => /empty-quarter-regular|khor-fakkan-bay-tee-regular/.test(h) ? a.map(x => Object.assign({}, x, { availableForSale: false })) : a); });
      await s.evaluate(() => document.querySelector('.pcard[data-handle="empty-quarter-regular"] .qa-open').click()); await s.waitForTimeout(250);
      ok(await s.evaluate(() => { const o = document.querySelector('.sb-qa-f [aria-pressed="true"]'), r = document.querySelector('.sb-qa-f [data-h="empty-quarter-regular"]'); return o.dataset.h === 'empty-quarter-oversized' && r.classList.contains('out') && !r.querySelector('i').hidden; }), l + 'a fit that sold out since the build: marked, and the next fit is chosen');
      await s.evaluate(() => { document.getElementById('sbQa').querySelector('.sb-qa-x').focus(); }); await s.keyboard.press('Shift+Tab'); ok(await s.evaluate(() => !!document.activeElement.closest('#sbQa')), l + 'Tab stays in the panel'); await s.keyboard.press('Escape');
      ok(await s.evaluate(() => !document.getElementById('sbQa') && document.activeElement.classList.contains('qa-open') && !document.body.style.overflow), l + 'Escape closes it and the focus returns');
      await s.evaluate(() => document.querySelector('.pcard[data-handle="sand-polo"] .qa-open').click()); await s.waitForTimeout(250); ok(await s.evaluate(() => !document.getElementById('sbQa') && document.querySelectorAll('.pcard[data-handle="sand-polo"] .qa-sz').length === 4), l + 'a one-fit piece works as before');
      await s.evaluate(() => document.querySelectorAll('.pcard[data-handle="sand-polo"] .qa-sz')[1].click()); await s.waitForTimeout(500); ok(s.bag().join() === 'sand-polo:M:1', l + 'and adds its size', s.bag()); ok(!s.errs.length, l + 'no script errors (one fit)', s.errs); await s.done();
    });
  }
  const q = jobs.slice(); await Promise.all([1, 2, 3, 4].map(async () => { while (q.length) { const j = q.shift(); try { await j(); } catch (e) { bad++; console.log('  FAIL (crashed) ' + e.stack.split('\n').slice(0, 3).join(' ')); } } }));
  await b.close(); F.close(); console.log(`${n - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
