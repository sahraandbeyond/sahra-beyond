/* one-card.js (r221, 31 Dec 2026). Faheem: "One design shows as two or three cards, some with a confusing fit label."
   Every grid that mixes fits shows a design ONCE. This replaces his 22 Nov 2026 decision (r155: one card per fit). The fit
   tabs and pills stay off the cards (14 and 22 Nov); the fits are one plain line of text under the name.
   - pick(): the fit a card shows and opens. Among the fits in stock (content/stock.json, read on every build) the first one
     with worn photos of its own; with none, the first in stock; all sold out, the first with worn photos, else the first.
     A page's own preference for a photo (/women/) counts only while at least two sizes of that fit are in stock (r221 fixes).
   - line(): "Regular or Oversized", "3 fits, Relaxed to Super Oversized". Sealed for the Arabic mirror (ar-reviews.js 'fits').
   - data(): the fits on the card itself (data-fits), for Quick add and for the fit words in the shop search
     (assets/sahra-cart.js). [handle, fit as shown, chest of a size M in inches and cm, first photo, fit worn if another, in stock 1 or 0]
   /t-shirts/oversized/ has one card per design too, with only its own two fits (r221 fixes). Pages about one fit
   (/t-shirts/regular/, /fit/...) and the homepage keep one card per product. */
'use strict';
const fs = require('fs'), path = require('path');
const stock = () => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'stock.json'), 'utf8')).stock || {}; } catch (e) { return {}; } };
/* a product missing from the snapshot counts as in stock, as everywhere else on the site */
const inStock = (h, st) => { const s = (st || stock())[h]; return !s || !Object.keys(s).length || Object.keys(s).some(k => s[k]); };
/* enough to lead a page with: at least two sizes in stock */
const enough = (h, st) => { const s = (st || stock())[h]; return !s || !Object.keys(s).length || Object.keys(s).filter(k => s[k]).length > 1; };
const esc = s => String(s == null ? '' : s).replace(/&(?!amp;|quot;|#\d+;)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* fits: [{ handle, fit, worn, first }] in size order; first: a page's own reason to lead with this fit (/women/) */
function pick(fits, st) {
  const s = st || stock(), live = fits.filter(f => inStock(f.handle, s)), from = live.length ? live : fits;
  return from.find(f => f.worn && f.first && enough(f.handle, s)) || from.find(f => f.worn) || from[0];
}
function lineText(names) {
  return names.length === 2 ? names.join(' or ') : `${names.length} fits, ${names[0]} to ${names[names.length - 1]}`;
}
const line = names => `<span class="pcard-fits" data-ar-rule="fits|${names.join('|')}">${lineText(names)}</span>`;
const data = (fits, s = stock()) => ` data-fits="${esc(JSON.stringify(fits.map(f => [f.handle, f.fit, f.chest ? f.chest[0] : 0, f.chest ? f.chest[1] : 0, f.img || '', f.wornIn || '', inStock(f.handle, s) ? 1 : 0])))}"`;
/* r221 fixes: the order of /women/. Cards whose first photo shows a woman, then the flat photos, then those that show a man, each
   group in the page's own order. Who is in a photo: "model": "female" on the piece's modelShots, else content/photo-people.json;
   a photo in neither counts as flat, and homepage-test.js fails until it is marked. */
const photo = src => path.basename(String(src || '')).replace(/\.\w+$/, '').replace(/-(480|720|1200)$/, '');
let PEOPLE = null;
function who(src) {
  if (!PEOPLE) {
    PEOPLE = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'photo-people.json'), 'utf8'));
    const dir = path.join(__dirname, 'content', 'products');
    fs.readdirSync(dir).filter(f => /\.json$/.test(f)).forEach(f => (JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).modelShots || []).forEach(m => { if (m.model === 'female') PEOPLE[photo(m.src)] = 'woman'; }));
  }
  return PEOPLE[photo(src)] || '';
}
const cardWho = html => who((/<img[^>]*? src="([^"]+)"/.exec(html) || [])[1]);
function womenFirst(html) {
  const cards = html.split(/(?=<article class="pcard[ "])/).filter(c => c.trim()), at = c => ({ woman: 0, man: 2 })[cardWho(c)] ?? 1;
  return [0, 1, 2].map(g => cards.filter(c => at(c) === g).join('')).join('');
}
module.exports = { who, cardWho, womenFirst, pick, line, lineText, data, inStock, enough };
