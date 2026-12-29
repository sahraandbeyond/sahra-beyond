/* range.js (r208, 29 Dec 2026, Faheem: "Count N and the prices from the products, not by hand"): the facts about the range that
   the copy on /t-shirts/ and /about/ states, read from the same product data the cards are drawn from. */
'use strict';
const fs = require('fs'), path = require('path');
const PO = () => require('./preorder-page.js');
const founding = () => fs.readdirSync(path.join(__dirname, 'content', 'products')).filter(f => /\.json$/.test(f)).map(f => JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'products', f), 'utf8'))).sort((a, b) => (a.order || 0) - (b.order || 0));
const plain = s => String(s).replace(/&amp;/g, '&');
const base = n => plain(n).replace(/^The /, '').replace(/\s*(\u2014|,)\s*(Regular|Relaxed|Oversized|Super Oversized)$/, '');
/* one entry per design: { name, price, fits, place } */
function group(rows) {
  const out = [];
  rows.forEach(r => { let d = out.find(x => x.name === r.name); if (!d) out.push(d = { name: r.name, price: r.price, fits: [], place: r.place }); if (r.fit) d.fits.push(r.fit); });
  return out;
}
const news = test => PO().products().filter(p => PO().onSale(p) && test(p)).map(p => ({ name: base(p.plain || p.name), price: Number(p.price), fit: p.fitLabel || p.fit || '', place: (p.place || [])[0] || '' }));
const own = test => founding().filter(test).map(p => ({ name: base(p.name), price: Number(p.price), fit: p.fit === 'oversized' ? 'Oversized' : 'Regular', place: p.placeName || '' }));
/* the cotton T-shirts: the Sahra Trail Tee is a running tee and is counted with the activewear */
const tees = () => group(own(p => p.garment !== 'polo').concat(news(p => PO().isTee(p))));
const polos = () => group(own(p => p.garment === 'polo').concat(news(p => /polo/i.test(p.kind))));
const hoodies = () => group(news(p => /hoodie/i.test(p.kind)));
const trail = () => group(news(p => p.line === 'trail' && !p.oneSize));
const prices = list => { const x = list.map(d => d.price); return [Math.min(...x), Math.max(...x)]; };
const and = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
/* the first lines of /t-shirts/ and its description */
function teeLine() { const t = tees(), [a, b] = prices(t); return `Sahra & Beyond is a local T-shirt brand from the UAE. We make ${t.length} UAE-inspired cotton T-shirt designs, each drawn from a real place or a mark of our own, from AED ${a} to AED ${b}. Sizes S to XL. Free delivery in the UAE on orders of AED 100 or more, the next working day if you order by 2 pm.`; }
function teeDesc() { const [a, b] = prices(tees()); return `Graphic t-shirts from a local UAE brand, drawn from real places in the Emirates. AED ${a} to AED ${b}, Regular to Super Oversized. Next-day delivery in Dubai.`; }
module.exports = { tees, polos, hoodies, trail, prices, and, teeLine, teeDesc };
