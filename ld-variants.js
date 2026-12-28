/* ld-variants.js — product structured data as a size group (8 Dec 2026, SEO audit; Faheem chose "Quick wins").
   Search Console, Merchant listings: 13 products invalid, "Missing field 'size'", plus warnings for no validFrom on the
   offers and no description on isVariantOf. Each product page sold sizes S to XL but said so nowhere in its markup.

   group(product, sizes, opts) takes the Product object a page already builds (name, sku, image, description, brand,
   colour, material, offers with shipping and returns, reviews) and returns a ProductGroup for that page:
     - productGroupID = the page's handle; variesBy size; the description, brand, reviews and rating stay on the group
     - hasVariant: one Product per size, each with its own sku, size, colour, image and Offer
       (same price, shipping and return terms; availability from content/stock.json for that size;
       url ?size=M, which the product page already reads to preselect the size: assets/sahra-specimen.js)
     - every Offer gets validFrom, the build date (the price stated is the price on that day)
   Each fit is its own page and its own group. The old isVariantOf link between fits is dropped: Google wants one
   group per set of variants on a page, and that link carried no description (the 19 warnings).
   A product with one size ("Default Title": the totes and bags) stays a Product, with validFrom added. */
'use strict';
const fs = require('fs'), path = require('path');

let STOCK = null;
function stockOf(handle) {
  if (!STOCK) { try { STOCK = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'stock.json'), 'utf8')).stock || {}; } catch (e) { STOCK = {}; } }
  return STOCK[handle] || null;
}
const ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
/* the sizes a handle is sold in, in size order; [] when it has none (one-size pieces) */
function sizesOf(handle) {
  const st = stockOf(handle); if (!st) return [];
  const keys = Object.keys(st).filter(k => k && k !== 'Default Title');
  const rank = k => { const a = k.split(' / ').map(x => ORDER.indexOf(x.trim())); return a.reduce((s, x) => s * 10 + (x < 0 ? 9 : x), 0); };
  return keys.sort((a, b) => rank(a) - rank(b));
}
const today = () => new Date().toISOString().slice(0, 10);
const slug = s => String(s).replace(/\s*\/\s*/g, '-').replace(/[^A-Za-z0-9-]/g, '').toUpperCase();

function group(prod, handle, opts) {
  opts = opts || {};
  const p = JSON.parse(JSON.stringify(prod));
  const offer = p.offers || {};
  offer.validFrom = today();
  const sizes = opts.sizes || sizesOf(handle);
  if (sizes.length < 2) { p.offers = offer; delete p.isVariantOf; delete p.inProductGroupWithID; return p; }
  const st = stockOf(handle) || {};
  const out = offer.availability === 'https://schema.org/OutOfStock';
  const simple = sizes.every(s => /^(XS|S|M|L|XL|XXL)$/.test(s));   /* ?size= works for one-size-letter pages (not the kit) */
  const img = Array.isArray(p.image) ? p.image[0] : p.image;
  const g = {
    '@context': 'https://schema.org', '@type': 'ProductGroup', '@id': (p.url || offer.url) + '#product',
    name: p.name, description: p.description, url: p.url || offer.url, image: p.image, brand: p.brand,
    color: p.color, material: p.material, productGroupID: handle, variesBy: ['https://schema.org/size'],
    aggregateRating: p.aggregateRating, review: p.review,
    hasVariant: sizes.map(sz => {
      const o = Object.assign({}, offer, {
        url: simple ? `${offer.url || p.url}?size=${encodeURIComponent(sz)}` : (offer.url || p.url),
        availability: out || st[sz] === false ? 'https://schema.org/OutOfStock' : offer.availability
      });
      return { '@type': 'Product', name: p.name,   /* the size is in size; one name, so the Arabic mirror translates it too */
        description: p.description,   /* 28 Dec 2026 (Search Console: 80 warnings): each size carries the piece's description */
         sku: `${p.sku}-${slug(sz)}`, mpn: p.mpn ? `${p.mpn}-${slug(sz)}` : undefined,
        size: sz, color: p.color, material: p.material, image: img, brand: p.brand, offers: o };
    })
  };
  Object.keys(g).forEach(k => g[k] === undefined && delete g[k]);
  return g;
}
module.exports = { group, sizesOf };
