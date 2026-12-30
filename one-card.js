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
module.exports = { pick, line, lineText, data, inStock, enough };
