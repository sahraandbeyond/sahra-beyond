/* The bag under Checkout (r221) in a real browser, EN and AR, with a stand-in for Shopify: at most three short lines, each one line at
   360px, the welcome code above the total, everything in view at 360x616. Run: node tools/bag-foot-test.js [folder for screenshots] */
'use strict';
const path = require('path'), ROOT = path.join(__dirname, '..'), OUT = process.argv[2];
let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('  FAIL ' + m, x === undefined ? '' : JSON.stringify(x)); } };
const F = require('./fake-shop.js')(ROOT, Object.assign({}, JSON.parse(require('fs').readFileSync(path.join(ROOT, 'content', 'stock.json'), 'utf8')).stock, { 'khor-fakkan-bay-tee-regular': { S: true, M: true, L: true, XL: true }, 'shams-tee-regular': { S: true, M: true }, 'sahra-tote': { 'Default Title': true }, 'trailhead-bag': { 'Default Title': true }, 'the-sahel-polo': { M: true } }));
const IG = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 340.0';
const T1 = ['khor-fakkan-bay-tee-regular', 'M'], WA = ['Ask about your bag on WhatsApp', 'اسألنا عن سلّتك عبر واتساب'], FREE = ['✓ Free next-working-day delivery · free returns', '✓ توصيل مجاني في يوم العمل التالي · إرجاع مجاني'];
const TAB = (e, a) => [`Or 4 × AED ${e} with [Tabby], no interest`, `أو 4 × ${a || e} درهمًا مع [تابي]، بلا فوائد`];
const D2 = ['3–5 working days · 30-day returns', 'من 3 إلى 5 أيام عمل · إرجاع خلال 30 يومًا'];
/* name, country, pieces, code, lines under Checkout [EN, AR] (a RegExp where the rate decides), the code line */
const CASES = [
  ['tee', 'AE', [T1], 0, [FREE, TAB('49.75'), WA], null],
  ['tee-code', 'AE', [T1], 1, [FREE, TAB('49.75'), WA], ['AED 50 code, first order: comes off at checkout', 'رمز 50 درهمًا للطلب الأول: يُخصم عند إتمام الشراء']],
  ['shams-code', 'AE', [['shams-tee-regular', 'M']], 1, [FREE, TAB('34.75'), WA], ['Add AED 60 to use your AED 50 code', 'أضف 60 درهمًا لاستخدام رمز 50 درهمًا']],
  ['under100', 'AE', [['sahra-tote', 'Default Title']], 0, [['AED 15 delivery. Add AED 50 for free delivery', 'التوصيل 15 درهمًا. أضف 50 درهمًا ليصبح مجانيًا'], WA], null],
  ['under100-code', 'AE', [['sahra-tote', 'Default Title']], 1, [['AED 15 delivery. Add AED 50 for free delivery', 'التوصيل 15 درهمًا. أضف 50 درهمًا ليصبح مجانيًا'], WA], ['Add AED 149 to use your AED 50 code', 'أضف 149 درهمًا لاستخدام رمز 50 درهمًا']],
  ['gcc', 'SA', [T1], 0, [[/^SAR 51 delivery, free over SAR 23[34](\.\d\d)?$/, /^التوصيل 51 ريال سعودي، ومجاني فوق 23[34](\.\d\d)? ريال سعودي$/], D2, WA], null],
  ['intl', 'US', [T1], 0, [[/^USD 22 delivery · 7–14 working days · 30-day returns$/, /^التوصيل 22 دولار أمريكي · من 7 إلى 14 يوم عمل$/], [null, 'إرجاع خلال 30 يومًا'], WA], null],
  ['intl-code', 'US', [T1], 1, [[/^USD 22 delivery/, /^التوصيل 22/], [null, 'إرجاع خلال 30 يومًا'], WA], ['USD 13.60 code, first order: comes off at checkout', 'رمز 13.60 دولار أمريكي للطلب الأول: يُخصم عند إتمام الشراء']],
  ['instagram', 'AE', [T1], 0, [FREE, TAB('49.75'), ['For Apple Pay, open checkout in Safari', 'للدفع بـ Apple Pay، افتح صفحة الدفع في Safari'], WA], null, IG]
];
(async () => {
  const b = await F.launch(), jobs = [];
  for (const [i, l] of ['', 'ar/'].entries()) for (const [name, cc, pcs, code, all, wc, ua] of CASES) jobs.push(async () => {
    const want = all.filter(w => w[i] !== null);   /* the worldwide line takes two in Arabic */
    const at = `${l || 'en/'}${name}: `, g = await F.page(b, `/${l}about/`, { h: 616, cc, code, ua, dsf: OUT ? 2 : 1 });
    for (const [h, s] of pcs) await g.put(h, s);
    if (code) { await g.evaluate(() => window.SahraCart.applyWelcome && window.SahraCart.applyWelcome('')); await g.waitForTimeout(300); }
    await g.waitForTimeout(500); await g.openBag(); await g.waitForTimeout(300);
    const x = await g.evaluate(() => { const q = i => document.getElementById(i), R = e => e.getBoundingClientRect(), txt = e => { const c = e.cloneNode(true); c.querySelectorAll('img').forEach(m => m.replaceWith('[' + m.alt + ']')); return c.textContent.replace(/\s+/g, ' ').trim(); };
      const rows = []; [...q('sbFoot').children].slice([...q('sbFoot').children].indexOf(q('sbGo')) + 1).filter(e => !e.hidden && e.offsetHeight).forEach(e => { const two = e.querySelector('.sb-free-2'); if (two) { const c = e.cloneNode(true); c.querySelector('.sb-free-2').remove(); rows.push([txt(c), e, two]); rows.push([txt(two), two]); } else rows.push([txt(e), e]); });
      const lines = (e, not) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), tops = []; while (w.nextNode()) { if (not && not.contains(w.currentNode)) continue; const r = document.createRange(); r.selectNodeContents(w.currentNode); [...r.getClientRects()].forEach(c => { if (c.width > 1 && !tops.some(t => Math.abs(t - (c.top + c.height / 2)) < 9)) tops.push(c.top + c.height / 2); }); } return tops.length; };
      const w = q('sbWc'), go = R(q('sbGo')), foot = R(q('sbFoot')), it = q('sbScroll');
      return { rows: rows.map(r => [r[0], lines(r[1], r[2])]), wc: w.hidden ? null : txt(w), wcLines: w.hidden ? 1 : lines(w), above: w.hidden || R(w).bottom <= R(q('sbSub')).top + 1, direct: Math.round(go.top - R(q('sbSub')).bottom), end: Math.max(...rows.map(r => R(r[1]).bottom)), goIn: go.top > 0 && go.bottom < innerHeight, vh: innerHeight, foot: Math.round(foot.height), items: Math.round(it.clientHeight), over: q('sbFoot').scrollWidth > q('sbFoot').clientWidth, bar: !!q('sbFree').querySelector('.sb-free-bar'), href: q('sbGo').getAttribute('href'), wa: decodeURIComponent(q('sbBagWa').href), saf: q('sbInappGo').getAttribute('href') }; });
    ok(x.rows.length === want.length && want.every((w, k) => w[i] instanceof RegExp ? w[i].test(x.rows[k][0]) : w[i] === x.rows[k][0]), at + 'the lines under Checkout', x.rows);
    ok(x.rows.length <= (ua ? 4 : 3) && x.rows.every(r => r[1] === 1) && x.wcLines === 1 && !x.over, at + 'each on one line', x.rows);
    ok((wc ? wc[i] : null) === x.wc && x.above, at + 'the code line, above the total', x.wc);
    ok(x.direct < 16 && x.goIn && x.end <= x.vh, at + 'Checkout under the total, everything in view at 360x616', x);
    ok(x.bar === /^under100/.test(name), at + 'the thin bar only while it counts down');
    ok(/^https:\/\/checkout\.example\.com\/c\/t/.test(x.href) && (!ua || x.saf.startsWith('x-safari-https://checkout')), at + 'Checkout address', [x.href, x.saf]);
    ok(/^https:\/\/wa\.me\/971585449946\?text=/.test(x.wa) && x.wa.includes(l ? 'المجموع:' : 'Total:') && x.wa.includes(l ? 'لدي سؤال عن سلّتي' : 'I have a question about my bag'), at + 'the WhatsApp message', x.wa);
    if (name === 'tee') console.log(`  ${at}foot ${x.foot}px, items area ${x.items}px`);
    if (OUT) await g.screenshot({ path: path.join(OUT, `new-bag-${name}-${l ? 'ar' : 'en'}.png`) });
    ok(!g.errs.length, at + 'no script errors', g.errs); await g.done();
  });
  const q = jobs.slice(); await Promise.all([1, 2, 3, 4].map(async () => { while (q.length) { const j = q.shift(); try { await j(); } catch (e) { bad++; console.log('  FAIL (crashed) ' + e.stack.split('\n').slice(0, 3).join(' ')); } } }));
  await b.close(); F.close(); console.log(`${n - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
