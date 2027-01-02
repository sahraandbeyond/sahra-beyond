#!/usr/bin/env node
/**
 * homepage-test.js — regression tests for the homepage Shopify hydrator, fill().
 * Run: node homepage-test.js
 *
 * WHY THIS EXISTS (Faheem, 31 Aug — "wrong photos are showing for wrong shirts
 * on phone... some shirts don't show at all... I'm seeing the mountain shirt
 * photos on empty quarter shirt's thumbnails"):
 *
 * The homepage ships curated static cards and then hydrates live title/price
 * from Shopify. It used to pair card[i] with product[i]. Shopify's order is
 * arbitrary and the grid is curated, so the two lists drifted and one tee's
 * name and price landed on another tee's photographs. Worse, the hydrator
 * replaced the card's image — written when a card held exactly ONE image. Once
 * every card became a multi-photo [data-cycle] stack it deleted the frame
 * carrying .on (the only visible one) and inserted a foreign image without it,
 * so cards rendered BLANK and then cycled a different product's photos.
 *
 * The contracts now under test:
 *   1. PAIRING IS BY IDENTITY, never position — a card takes the product whose
 *      product page matches its own href.
 *   2. PHOTOGRAPHS ARE NEVER HYDRATED — the static stack is authoritative.
 *   3. NO CARD IS EVER BLANK — exactly one .on frame per stack, always.
 *   4. CLONES CARRY THEIR OWN PHOTO — never the template's.
 *   5. ONE CARD PER PRODUCT — Regular and Oversized are separate products
 *      and each keeps its own card; no product is missing and none duplicates.
 *   6. IDENTITY IS NEVER INHERITED — a clone clears any field it cannot fill,
 *      so a product with no place shows no place line.
 *
 * The product list below is deliberately in an order that does NOT match the
 * grid, which is what made the old code fail.
 */
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  \x1b[32m✓\x1b[0m ' + name); }
  else { fail++; console.log('  \x1b[31m✗ ' + name + '\x1b[0m' + (detail ? '\n      ' + detail : '')); }
}

/* ---- a DOM small enough to read, real enough to run fill() -------------- */
function matches(el, sel) {
  sel = sel.trim();
  if (sel.indexOf(',') > -1) return sel.split(',').some(s => matches(el, s));
  let m = /^([a-zA-Z]*)((?:[.#][\w-]+)*)(\[[\w-]+\])?$/.exec(sel);
  if (!m) return false;
  if (m[1] && el.tagName !== m[1].toUpperCase()) return false;
  const bits = m[2] ? m[2].match(/[.#][\w-]+/g) || [] : [];
  for (const b of bits) {
    if (b[0] === '.' && !el.classList.contains(b.slice(1))) return false;
    if (b[0] === '#' && el.getAttribute('id') !== b.slice(1)) return false;
  }
  if (m[3]) { const a = m[3].slice(1, -1); if (el.getAttribute(a) === null) return false; }
  return true;
}

class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.attrs = {}; this.children = []; this.parentNode = null;
    this._text = ''; this.style = { cssText: '', opacity: '' };
    const self = this;
    this.classList = {
      contains: c => (self.attrs.class || '').split(/\s+/).indexOf(c) > -1,
      add(...cs) { const s = new Set((self.attrs.class || '').split(/\s+/).filter(Boolean)); cs.forEach(c => s.add(c)); self.attrs.class = [...s].join(' '); },
      remove(...cs) { const s = new Set((self.attrs.class || '').split(/\s+/).filter(Boolean)); cs.forEach(c => s.delete(c)); self.attrs.class = [...s].join(' '); }
    };
  }
  get className() { return this.attrs.class || ''; }
  set className(v) { this.attrs.class = v; }
  // Real elements mirror these properties onto attributes; the shim must too,
  // or `img.src = x` silently sets nothing and the test lies about the product.
  get src() { return this.attrs.src || ''; }
  set src(v) { this.attrs.src = String(v); }
  get alt() { return this.attrs.alt || ''; }
  set alt(v) { this.attrs.alt = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  hasAttribute(k) { return this.getAttribute(k) !== null; }
  removeAttribute(k) { delete this.attrs[k]; }
  appendChild(n) { n.parentNode = this; this.children.push(n); return n; }
  insertBefore(n, ref) {
    n.parentNode = this;
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i < 0) this.children.push(n); else this.children.splice(i, 0, n);
    return n;
  }
  removeChild(n) { const i = this.children.indexOf(n); if (i > -1) this.children.splice(i, 1); n.parentNode = null; return n; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  cloneNode() {
    const c = new El(this.tagName);
    c.attrs = Object.assign({}, this.attrs); c._text = this._text;
    this.children.forEach(k => c.appendChild(k.cloneNode(true)));
    return c;
  }
  get childNodes() { return this.children; }
  get firstChild() { return this.children[0] || null; }
  get descendants() { const out = []; const walk = n => n.children.forEach(c => { out.push(c); walk(c); }); walk(this); return out; }
  querySelectorAll(sel) {
    const parts = sel.trim().split(/\s+(?![^\[]*\])/);
    let pool = this.descendants;
    if (parts.length === 1) return pool.filter(e => matches(e, parts[0]));
    const roots = pool.filter(e => matches(e, parts[0]));
    const out = [];
    roots.forEach(r => r.descendants.forEach(d => { if (matches(d, parts[1]) && out.indexOf(d) < 0) out.push(d); }));
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  get textContent() {
    if (!this.children.length) return this._text;
    return this._text + this.children.map(c => c.textContent).join('');
  }
  set textContent(v) { this._text = String(v); this.children = []; }
}

function mkDoc() {
  const doc = new El('body');
  doc.createElement = t => new El(t);
  doc.getElementById = id => doc.querySelectorAll('[id]').find(e => e.getAttribute('id') === id) || null;
  return doc;
}

function img(src, alt, on, loaded) {
  const i = new El('img');
  i.setAttribute('src', src); i.setAttribute('alt', alt || ''); i.setAttribute('loading', 'lazy');
  i.loading = 'lazy';
  /* the browser's readiness signals - loaded unless a test says otherwise */
  i.complete = loaded !== false; i.naturalWidth = loaded !== false ? 10 : 0;
  if (on) i.classList.add('on');
  return i;
}

/* A card exactly as build/index.html ships it: an <a> to its own PDP wrapping a
   [data-cycle] stack of that product's photographs. */
function mkCard(href, place, name, handle, aed, shots) {
  const a = new El('a'); a.classList.add('card', 'reveal', 'tilt'); a.setAttribute('href', href);
  const ci = new El('div'); ci.classList.add('card-img'); ci.setAttribute('data-cycle', '');
  const tag = new El('span'); tag.classList.add('card-tag'); tag.textContent = 'Limited'; ci.appendChild(tag);
  shots.forEach((s, i) => ci.appendChild(img(s, name, i === 0)));
  a.appendChild(ci);
  const b = new El('div'); b.classList.add('card-body');
  const pl = new El('div'); pl.classList.add('card-place'); pl.textContent = 'Inspired by ' + place;
  const nm = new El('div'); nm.classList.add('card-name'); nm.textContent = name;
  const pr = new El('div'); pr.classList.add('card-price');
  const sp = new El('span'); sp.classList.add('sb-price'); sp.setAttribute('data-handle', handle); sp.setAttribute('data-aed', String(aed)); sp.textContent = 'AED ' + aed;
  pr.appendChild(sp); b.appendChild(pl); b.appendChild(nm); b.appendChild(pr); a.appendChild(b);
  return a;
}

/* The fixture is DERIVED FROM THE CATALOGUE, never hand-typed. Twelve
   fit-labelled images sat unreferenced for five days because a hand-maintained
   list and the CMS drifted apart (Faheem, 31 Aug); a fixture copied by hand is
   the same trap. Rules encoded here:
     - one static card per PRODUCT (Regular and Oversized are separate products)
     - model photos show the OVERSIZED cut, so they appear only on oversized
       cards - a regular card has no disclosure badge to carry the difference
     - a product with no placeName gets no place line at all
   Pass handles to `omit` to model a product that has a PDP but no static card. */
const CMS = fs.readdirSync(path.join(__dirname, 'content', 'products'))
  .filter(n => n.endsWith('.json'))
  .map(n => JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'products', n), 'utf8')))
  .sort((a, b) => (a.order || 9999) - (b.order || 9999) || String(a.id).localeCompare(String(b.id)));

function shotsFor(p) {
  /* imgCard holds the fit-labelled photos. They are used ONLY on the square
     homepage cards: a 4:5 or 4:3 frame crops 153+ px off each side and cuts the
     label to "ULAR FIT", so shop cards, PDP galleries and category blocks keep
     the plain images. */
  const out = (p.imgCard && p.imgCard.length) ? p.imgCard.slice() : [p.imgMain, p.imgFront, p.imgBack];
  if (String(p.fit || '').toLowerCase() === 'oversized') (p.modelShots || []).forEach(m => out.push(m.src));
  return out.filter((v, i, a) => v && a.indexOf(v) === i);
}
const GRID = CMS.map(p => [p.id, p.placeName || '', p.name, Number(p.price), shotsFor(p)]);

function scene(omit) {
  omit = omit || [];
  const doc = mkDoc();
  const grid = new El('div'); grid.classList.add('grid'); grid.setAttribute('id', 'grid');
  GRID.filter(r => omit.indexOf(r[0]) < 0)
      .forEach(r => grid.appendChild(mkCard('/products/' + r[0] + '/', r[1], r[2], r[0], r[3], r[4])));
  doc.appendChild(grid);

  const spot = new El('div'); spot.setAttribute('id', 'spot');
  for (let i = 0; i < 3; i++) { const f = new El('div'); f.classList.add('frame'); spot.appendChild(f); }
  const sl = new El('a'); sl.classList.add('spot-link'); spot.appendChild(sl);
  doc.appendChild(spot);
  const cap = new El('div'); cap.setAttribute('id', 'spotcap'); doc.appendChild(cap);
  return doc;
}

/* Shopify's real shape and a deliberately NON-matching order. */
const CDN = 'https://cdn.shopify.com/s/files/1/0784/5642/2588/files/';
const PRODUCTS = [
  { title: 'Hajar Mountains Tee — Oversized', handle: 'hajar-mountains-oversized', place: 'Wadi Naqab', img: CDN + 'hajar-oversized-back.jpg', price: '199.00', cur: 'AED' },
  { title: 'Empty Quarter Tee — Regular', handle: 'empty-quarter-regular', place: 'Liwa', img: CDN + 'emptyquarter-regular-front.jpg', price: '199.00', cur: 'AED' },
  { title: 'Al Quaa Galaxy Tee — Oversized', handle: 'al-quaa-galaxy-oversized', place: 'Al Quaa', img: CDN + 'alquaa-oversized-back.jpg', price: '209.00', cur: 'AED' },
  { title: 'Hajar Mountains Tee — Regular', handle: 'hajar-mountains-regular', place: 'Wadi Naqab', img: CDN + 'hajar-regular-back.jpg', price: '199.00', cur: 'AED' },
  { title: 'Al Quaa Galaxy Tee — Regular', handle: 'al-quaa-galaxy-regular', place: 'Al Quaa', img: CDN + 'alquaa-regular-back.jpg', price: '199.00', cur: 'AED' },
  { title: 'Empty Quarter Tee — Oversized', handle: 'empty-quarter-oversized', place: 'Liwa', img: CDN + 'emptyquarter-oversized-front.jpg', price: '209.00', cur: 'AED' },
  /* The polo genuinely carries NO place: tag in Shopify (checked against the
     Admin API) and none in the CMS - it is not a location piece. Modelled as
     undefined so the "Inspired by Al Quaa" inheritance bug stays covered. */
  { title: 'Sand Polo', handle: 'sand-polo', img: CDN + 'polo-front.jpg', price: '249.00', cur: 'AED' },
  /* A brand-new Shopify product with no page on the site yet. It must NOT get
     a card - a card would link to a URL that 404s. */
  { title: 'Jebel Jais — Regular', handle: 'jebel-jais-regular', place: 'Jebel Jais', img: CDN + 'jebeljais-regular-front.jpg', price: '199.00', cur: 'AED' }
];

/* ---- load the REAL fill() out of index.html ----------------------------- */
function loadFill(file) {
  const html = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const a = html.indexOf('  var PDP_SLUGS=');
  const b = html.indexOf("  var q='{products(first:12)");
  if (a < 0 || b < 0 || b <= a) throw new Error('could not slice fill() out of ' + file);
  const src = html.slice(a, b);
  const make = new Function('document', 'window', 'SHOP_URL', 'money',
    src + '\n; return { fill: fill, productPageFor: productPageFor };');
  return doc => make(doc, {}, '/shop/', (amt, cur) => (cur || 'AED') + ' ' + Math.round(parseFloat(amt)));
}

const DESIGN = s => String(s || '').toLowerCase().replace(/^.*\/products\//, '').replace(/\/+$/, '').replace(/-(regular|oversized)$/, '');
const PROD   = s => String(s || '').toLowerCase().replace(/^.*\/products\//, '').replace(/\/+$/, '');
/* Every product that must own a card in the static grid. */
const CURATED = ['al-quaa-galaxy-regular', 'al-quaa-galaxy-oversized', 'empty-quarter-regular', 'empty-quarter-oversized', 'hajar-mountains-regular', 'hajar-mountains-oversized', 'sand-polo'];

for (const file of ['index.html', 'classic/index.html', 'homepage-preview.html']) {
  console.log('\n\x1b[1m' + file + '\x1b[0m');
  const doc = scene();
  const api = loadFill(file)(doc);
  api.fill(PRODUCTS.slice());

  const cards = doc.querySelectorAll('#grid .card');

  // 1. Every card's photographs still belong to that card's own design.
  let crossed = [];
  cards.forEach(c => {
    const key = DESIGN(c.getAttribute('href'));
    const stem = { 'al-quaa-galaxy': 'alquaa', 'empty-quarter': 'emptyquarter', 'hajar-mountains': 'hajar', 'sand-polo': 'polo', 'jebel-jais': 'jebeljais' }[key] || key;
    c.querySelectorAll('img').forEach(i => {
      const src = i.getAttribute('src') || '';
      if (src.indexOf(stem) < 0) crossed.push(key + ' <- ' + src);
    });
  });
  check('no card shows another product\'s photograph', crossed.length === 0, crossed.slice(0, 4).join('\n      '));

  // 2. The static stacks were not rewritten from Shopify.
  const cdnInStacks = cards.reduce((n, c) => n + c.querySelectorAll('img').filter(i => (i.getAttribute('src') || '').indexOf('cdn.shopify') > -1).length, 0);
  check('photographs are never hydrated from Shopify', cdnInStacks === 0, cdnInStacks + ' CDN image(s) pushed into a static stack');

  // 3. Nothing is blank: exactly one visible frame per card.
  const blanks = cards.filter(c => c.querySelectorAll('img.on').length !== 1)
    .map(c => c.getAttribute('href') + ' has ' + c.querySelectorAll('img.on').length + ' visible');
  check('every card has exactly one visible frame', blanks.length === 0, blanks.join('\n      '));

  // 4. Names and prices landed on the right card.
  const wrong = [];
  cards.forEach(c => {
    const key = DESIGN(c.getAttribute('href'));
    const nm = (c.querySelector('.card-name') || {}).textContent || '';
    const want = { 'al-quaa-galaxy': /al quaa|galaxy/i, 'empty-quarter': /empty quarter/i, 'hajar-mountains': /hajar/i, 'sand-polo': /polo/i }[key];
    if (want && !want.test(nm)) wrong.push(key + ' titled "' + nm + '"');
  });
  check('titles hydrate onto the matching card, not by position', wrong.length === 0, wrong.join('\n      '));

  // 5. One card per PRODUCT — every product present, none duplicated.
  //    Regular and Oversized are separate products (Faheem, 31 Aug): collapsing
  //    them to one card per design hid half the catalogue.
  const keys = cards.map(c => PROD(c.getAttribute('href')));
  const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
  check('one card per product (no duplicates)', dupes.length === 0, 'duplicated: ' + dupes.join(', '));
  const missing = CURATED.filter(h => keys.indexOf(h) < 0);
  check('every catalogue product has its own card', missing.length === 0, 'missing: ' + missing.join(', '));
  ['al-quaa-galaxy', 'empty-quarter', 'hajar-mountains'].forEach(d => {
    const fits = keys.filter(k => DESIGN(k) === d);
    check('both fits of ' + d + ' keep separate cards', fits.length === 2, 'got ' + fits.length + ': ' + fits.join(', '));
  });

  // 6. A product with a page but no static card is cloned in, carrying ITS OWN
  //    photo. A product with no page at all is skipped - never linked to a 404.
  check('a product with no page on the site gets no card',
    keys.indexOf('jebel-jais-regular') < 0, 'jebel-jais was given a card');
  {
    const d2 = scene(['hajar-mountains-oversized']);
    loadFill(file)(d2).fill(PRODUCTS.slice());
    const c2 = d2.querySelectorAll('#grid .card');
    const cl = c2.find(c => PROD(c.getAttribute('href')) === 'hajar-mountains-oversized');
    check('a product with no static card gets a clone', !!cl, 'no clone appeared');
    if (cl) {
      const srcs = cl.querySelectorAll('img').map(i => i.getAttribute('src'));
      check('the clone carries its own photo, not the template\'s',
        srcs.length === 1 && srcs[0].indexOf('hajar-oversized') > -1, JSON.stringify(srcs));
      check('the clone is visible', cl.querySelectorAll('img.on').length === 1);
      check('the clone prices itself', (cl.querySelector('.sb-price') || {}).getAttribute('data-handle') === 'hajar-mountains-oversized');
      const pl2 = cl.querySelector('.card-place');
      check('the clone carries its own place, not the template\'s',
        !pl2 || (pl2.textContent || '').trim() === 'Wadi Naqab', 'clone says "' + ((pl2 || {}).textContent || '') + '"');
    }
  }

  /* ---- the free tote must never be listed (Faheem, 2 Sep 2026) ------------
     It is a real Shopify product, published to the headless channel so the
     cart can add it - and that is exactly what put it on the shop page with
     its internal notes and "AED 0.0". Tagged not-for-sale / gift-with-purchase
     and priced at zero: fill() must drop it, and must never clone a card for
     it. The same rule guards the shop page (checked below on its source). */
  {
    const TOTE = { title: 'Sahra Tote — Founding Edition gift', handle: 'sahra-tote-founding-edition-gift', place: '', img: CDN + 'sahra-tote-founding-edition.jpg', price: '0.0', cur: 'AED', tags: ['founding-edition', 'gift-with-purchase', 'not-for-sale'] };
    const d3 = scene();
    const api3 = loadFill(file)(d3);
    api3.fill(PRODUCTS.concat([TOTE]));
    const c3 = d3.querySelectorAll('#grid .card');
    check('the free tote never gets a homepage card', !c3.some(c => /tote/i.test(c.getAttribute('href') || '')) && c3.length === CURATED.length, c3.length + ' cards');
    check('the free tote never appears in the hero carousel', !(d3.querySelectorAll('#spot .frame').some(f => /tote/.test(f.style.backgroundImage || ''))));
    /* each signal on its own is enough */
    const byTag = Object.assign({}, TOTE, { price: '49.00', tags: ['not-for-sale'] });
    const byGift = Object.assign({}, TOTE, { price: '49.00', tags: ['gift-with-purchase'] });
    const byPrice = Object.assign({}, TOTE, { price: '0', tags: [] });
    [['tag not-for-sale', byTag], ['tag gift-with-purchase', byGift], ['price zero', byPrice]].forEach(([why, p]) => {
      const d = scene(); loadFill(file)(d).fill(PRODUCTS.concat([p]));
      check('unsellable by ' + why + ' alone is still hidden', !d.querySelectorAll('#grid .card').some(c => /tote/i.test(c.getAttribute('href') || '')));
    });
    /* and the guard must sit on the API path too, before fill() */
    const src3 = fs.readFileSync(path.join(__dirname, file), 'utf8');
    check(file + ': the Storefront list is filtered before it reaches fill()', /,tags:n\.tags\|\|\[\]\};\}\)\.filter\(forSale\);fill\(products\);/.test(src3));
  }

  // 6b. The hand-maintained grid must not drift from the catalogue. This is the
  //     check that would have caught 12 fit-labelled images sitting unused.
  {
    const raw = fs.readFileSync(path.join(__dirname, file), 'utf8');
    const m = raw.match(/<div class="grid" id="grid">([\s\S]*?)\n    <\/div>/);
    /* r195 (16 Dec 2026): the homepage ring and its static grid are gone; the eight-piece shop grid stands in */
    if (file === 'index.html') check('r195: index.html has no ring grid, and the shop grid stands in', !m && /<section class="hl hs" id="s-shopnow"/.test(raw));
    else check('the static grid block is findable in ' + file, !!m);
    if (m) {
      const got = m[1].split('<a class="card')
        .slice(1)
        .map(chunk => ({
          handle: (chunk.match(/href="\/products\/([^\/]+)\//) || [])[1],
          /* build.js serves a .webp sibling where one exists (23 Sep 2026); the
             catalogue names the master file, so compare the image, not the format */
          srcs: (chunk.match(/src="([^"]+)"/g) || []).map(x => x.slice(5, -1).replace(/\.webp$/, '.jpg'))
        }));
      const wantH = GRID.map(r => r[0]).join(',');
      check('the grid lists exactly the catalogue, in order',
        got.map(g => g.handle).join(',') === wantH,
        'html: ' + got.map(g => g.handle).join(',') + '\n      cms:  ' + wantH);
      const drift = [];
      GRID.forEach((r, i) => {
        const want = r[4].join(','), have = (got[i] || {}).srcs ? got[i].srcs.join(',') : '(missing)';
        if (want !== have) drift.push(r[0] + '\n        html: ' + have + '\n        cms:  ' + want);
      });
      check('every card\'s photos match the catalogue exactly', drift.length === 0, drift.join('\n      '));
    }
  }

  // 7. Identity is never inherited: no place tag means no place line.
  //    The polo rendered "Inspired by Al Quaa" because `if(x) set(x)` left the
  //    template's text in place (Faheem, 31 Aug).
  const poloCard = cards.find(c => PROD(c.getAttribute('href')) === 'sand-polo');
  if (poloCard) {
    const pl = poloCard.querySelector('.card-place');
    const txt = pl ? (pl.textContent || '').trim() : '';
    check('a product with no place shows no place line', txt === '', 'polo says "' + txt + '"');
  }
  const strays = cards.filter(c => {
    const p = PRODUCTS.find(x => x.handle === PROD(c.getAttribute('href')));
    const pl = c.querySelector('.card-place');
    const txt = pl ? (pl.textContent || '').trim() : '';
    return p && p.place && txt !== p.place && txt.indexOf(p.place + ' · ') !== 0;   /* 29 Nov 2026 (Passport): the place label, "Al Quaa · Abu Dhabi" */
  }).map(c => PROD(c.getAttribute('href')));
  check('every place line matches its own product', strays.length === 0, 'wrong: ' + strays.join(', '));
}

/* ---- the engine-level guard in sahra-market.js -------------------------- */
/* ---- the film-grain overlay must never be the tablet's problem again ------
   A 200%x200% fixed feTurbulence layer stepped 8x per 7s evicted and
   re-rasterised on tablet GPUs, painting one frame without it every ~0.85s:
   the whole page flashed (Faheem's recording, 2 Sep 2026). Every page that
   carries #grain must hide it on touch devices and keep it small on desktop. */
console.log('\n\x1b[1mfilm grain — every page that carries it\x1b[0m');
{
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) return (e.name === 'node_modules' || e.name === '_backup' || e.name.startsWith('.')) ? [] : walk(p);
    return e.name.endsWith('.html') ? [p] : [];
  });
  const pages = walk(__dirname).filter(p => fs.readFileSync(p, 'utf8').includes('id="grain"'));
  const oversized = pages.filter(p => /inset:-50%;width:200%;height:200%/.test(fs.readFileSync(p, 'utf8')));
  const unguarded = pages.filter(p => !/pointer:coarse\),\(hover:none\)\{#grain\{display:none\}/.test(fs.readFileSync(p, 'utf8')));
  check('pages carrying the grain overlay were found', pages.length > 0, 'none found');
  check('no page still uses the 200% grain layer', oversized.length === 0, oversized.map(p => path.relative(__dirname, p)).join(', '));
  check('every grain page hides it on touch devices', unguarded.length === 0, unguarded.map(p => path.relative(__dirname, p)).join(', '));

  /* Section-level backdrop-filter over the animated sky: suspended by Android
     during touch scroll, resumed at rest, re-sampled on every card fade -
     "stops while scrolling, resumes when I stop" (Faheem, 2 Sep 2026). Any page
     that blurs a whole section must switch it off for touch devices. */
  const sectionBlur = pages.filter(p => /\.shop,\.story-sec,\.places,\.mission\{[^}]*backdrop-filter:blur/.test(fs.readFileSync(p, 'utf8')));
  const blurUnguarded = sectionBlur.filter(p => !/hover:none\)\{\.shop,\.story-sec,\.places,\.mission\{[^}]*backdrop-filter:none/.test(fs.readFileSync(p, 'utf8')));
  check('section-wide backdrop blur is switched off for touch devices', blurUnguarded.length === 0,
    blurUnguarded.map(p => path.relative(__dirname, p)).join(', '));
}

/* ---- the wordmark was cut to "SAH|" on the shop page on a phone ----------
   (Faheem, 2 Sep 2026). The 18px phone rule for the mark named only the
   homepage's .mark class; the shop and product pages use .logo-img, so their
   195px mark pushed the wordmark under the cart and .logo{overflow:hidden}
   clipped it. Every page that renders a header must carry the phone rules
   for the mark class it actually uses, and the narrow-phone fallbacks. */
console.log('\n\x1b[1mheader on phones - every built page\x1b[0m');
{
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) return (e.name === 'node_modules' || e.name === '_backup' || e.name.startsWith('.')) ? [] : walk(p);
    return e.name.endsWith('.html') ? [p] : [];
  });
  const pages = walk(__dirname).filter(p => !/preview\.html$|^admin|^coming-soon\.html$/.test(path.relative(__dirname, p)) && /<a class="(logo|brand)"/.test(fs.readFileSync(p, 'utf8')));
  check('pages with a header were found', pages.length > 20, pages.length + ' found');
  const bad = [];
  pages.forEach(p => {
    const h = fs.readFileSync(p, 'utf8');
    const usesImg = /<a class="logo"[^>]*><img class="logo-img"/.test(h), usesMark = /<img class="mark mark-l"/.test(h), usesBrand = /<a class="brand"[^>]*><img /.test(h);
    const small = (h.match(/\.logo \.mark,\.logo-img,\.brand img\{height:18px\}/) || [])[0];
    const narrow = /@media\(max-width:400px\)\{\.logo-a(,\.brand-sahra)?\{font-size:13px/.test(h);
    const tiny = usesBrand ? /@media\(max-width:340px\)\{\.logo>div,\.logo-text,\.brand-text\{display:none\}\}/.test(h) : /@media\(max-width:340px\)\{\.logo>div,\.logo-text(,\.brand-text)?\{display:none\}\}/.test(h);
    if (!(usesImg || usesMark || usesBrand)) bad.push(path.relative(__dirname, p) + ': unknown header markup');
    else if (!small) bad.push(path.relative(__dirname, p) + ': mark not shrunk to 18px on phones');
    else if (!narrow || !tiny) bad.push(path.relative(__dirname, p) + ': missing narrow-phone wordmark fallback');
  });
  check('every header shrinks its mark on phones and drops the wordmark below 340px', bad.length === 0, bad.slice(0, 5).join('\n      '));
  /* the shop's announcement bar is one line on phones */
  const shop = fs.readFileSync(path.join(__dirname, 'shop-preview.html'), 'utf8');
  check('shop: the announcement extras are wrapped so phones can hide them',
    /<span class=\\'note-x\\'> &nbsp;&middot;&nbsp; order by 2 pm &nbsp;&middot;&nbsp; free over AED 100<\/span>/.test(shop) && /<span class=\\'note-x\\'> &nbsp;&middot;&nbsp; &#10022; Designed in the UAE/.test(shop) && /<span class="note-x"> &middot; order by 2 pm/.test(shop) && /@media\(max-width:560px\)\{\.note-x\{display:none\}/.test(shop));
  const pdp = fs.readFileSync(path.join(__dirname, 'build-products.js'), 'utf8');
  check('product pages: the same one-line announcement on phones',
    /<span class="note-x"> &nbsp;·&nbsp; order by 2 pm/.test(pdp) && /@media\(max-width:560px\)\{\.note-x\{display:none\}/.test(pdp));
}

console.log('\n\x1b[1mshop page - the free tote is never listed\x1b[0m');
{
  const shop = fs.readFileSync(path.join(__dirname, 'shop-preview.html'), 'utf8');
  const a = shop.indexOf('edges=edges.filter(function(e){'), b = shop.indexOf('PRODUCTS=edges.map(', a);
  check('the shop filters the Storefront list before drawing', a > -1 && b > a);
  if (a > -1) {
    const fn = new Function('return function(edges){' + shop.slice(a, b) + 'return edges;}')();
    const mk = (tags, price) => ({ node: { title: 't', handle: 'h', tags, priceRange: { minVariantPrice: { amount: price, currencyCode: 'AED' } } } });
    const out = fn([mk(['fit:regular'], '199.0'), mk(['founding-edition', 'gift-with-purchase', 'not-for-sale'], '0.0'), mk(['not-for-sale'], '49.0'), mk(['Gift-With-Purchase'], '49.0'), mk([], '0')]);
    check('a paid product stays', out.length === 1 && out[0].node.tags[0] === 'fit:regular', out.length + ' kept');
  }
  const built = path.join(__dirname, 'shop', 'index.html');
  /* 10 Nov 2026 (r120): /shop/ is one grid built from the product files, not from Shopify's list, so the guard there is
     structural: no Storefront product loop on the page, and the free gift tote's handle is nowhere in the grid */
  const bs = fs.existsSync(built) ? fs.readFileSync(built, 'utf8') : '';
  const grid = (bs.match(/<div class="pcards nb-pc" id="shopGrid">[\s\S]*?<p class="sx-none"/) || [''])[0];
  check('the built shop page draws its grid from the product files (no Storefront loop)', !!grid && !/PRODUCTS=edges\.map\(/.test(bs), 'run node build.js');
  check('the free gift tote is not in the shop grid', !!grid && !/gift-with-purchase|not-for-sale|free-tote|sahra-tote-gift/i.test(grid));
  check('the only tote in the grid is the paid Sahra Tote (AED 50, linked to /tote/)', (grid.match(/data-handle="sahra-tote"/g) || []).length === 1 && /data-handle="sahra-tote" data-aed="50"/.test(grid));
  console.log('\n\x1b[1mshop page - one grid with category chips (r120)\x1b[0m');
  const items = grid.match(/<div class="sg-i" data-line="[a-z]+" data-kind="[a-z]+"(?: data-aed="[\d.]+")?(?: data-q="[^"]*")?>/g) || [];
  const nLine = l => items.filter(x => x.indexOf('data-line="' + l + '"') > -1).length;
  check('20 cards (r221, 31 Dec: one per design, it was one per fit): 9 Sahel, 4 Founding Edition, 4 Sahra Trail, the tote, (16 Dec) the Liwa Falcon Hoodie and (r201) the Al Hamra Pearl Diver Hoodie', items.length === 20 && nLine('own') === 2 && nLine('sahel') === 9 && nLine('founding') === 4 && nLine('trail') === 4 && nLine('extra') === 1, items.length + ' items');
  check('Polos and hoodies picks out seven cards (two polos, five hoodies with the Liwa Falcon and Al Hamra Pearl Diver hoodies)', items.filter(x => /data-kind="(polo|hoodie)"/.test(x)).length === 7);
  check('r166 (site audit #12): eight chips, by type first (T-shirts, Hoodies, Polos, Activewear, Under AED 150) then the ranges, All pressed first', (bs.match(/<button type="button" data-f="(all|tee|hoodie|polo|trail|under-150|sahel|founding)"/g) || []).length === 8 && /data-f="all" aria-pressed="true"/.test(bs) && /data-f="under-150"[^>]*>Under AED 150</.test(bs));
  check('r166: every cell carries its price, and Under AED 150 picks the Shams Tee, the Trail Tee and the two bags', items.every(x => /data-aed="/.test(x)) && items.filter(x => +x.match(/data-aed="([\d.]+)"/)[1] < 150).length === 4);
  check('r166: a search box and a price sort above the grid; #search focuses it; old #polos-hoodies links still filter', /<input type="search" id="shopQ"/.test(bs) && /<select id="shopSort"[^>]*><option value="">Featured<\/option><option value="price-asc">/.test(bs) && /h==='search'&&qIn/.test(bs) && /'polos-hoodies':'polos-hoodies'/.test(bs) && bs.indexOf('id="shopQ"') < bs.indexOf('id="shopGrid"'));
  check('the count in the bar matches the grid', /<span class="sx-n" aria-live="polite">20 pieces<\/span>/.test(bs));
  check('each Founding Edition tee is one card (r221), no switch', (grid.match(/<div class="sg-i" data-line="founding" data-kind="tee"(?: data-aed="[\d.]+")?(?: data-q="[^"]*")?>\s*<article class="pcard/g) || []).length === 3 && !/class="sfp-sw/.test(grid));
  check('the chips bar sits inside main, so it stops sticking where the grid ends', bs.indexOf('<main class="sx-wrap" id="products">') > -1 && bs.indexOf('id="shopBar"') > bs.indexOf('<main class="sx-wrap"') && bs.indexOf('id="shopBar"') < bs.indexOf('</main>'));
  check('the opener is a model photo of a product, one h1', /<section class="ho ho-p ho-top"[\s\S]*?<img src="\/assets\/open\/shop-720\.webp"[^>]*alt="Model wearing the Al Quaa Galaxy Tee/.test(bs) && (bs.match(/<h1[ >]/g) || []).length === 1);
  check('no spin carousel and no per-product viewers', !/class="sring|id="shopRing|data-viewer=|class="pv-stage|id="filtPanel"|id="filtToggle"|<model-viewer/.test(bs));
  check('the places map is the last block before the footer', bs.indexOf('id="s-places"') > bs.indexOf('</main>') && bs.indexOf('id="s-places"') > bs.indexOf('id="shopGrid"'));
  check('old links still land: #shop-sahel and #shop-trail are mapped', /'shop-sahel':'sahel','shop-trail':'trail'/.test(bs));
  check('no category row on the shop page (the chips do that job)', !/class="sb-cats"|class="op-cats"/.test(bs));
  const ars = fs.readFileSync(path.join(__dirname, 'ar', 'shop', 'index.html'), 'utf8');
  { /* r166 (27 Nov 2026): the site audit fixes, Faheem: "Make all updates. Hoodies are 100% cotton. Sahel polo is 100% mercerized cotton. Remove model height. Made in Pakistan and no need to mention vat." */
    const rp = f => { try { return fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch (e) { return ''; } };
    const pdps = fs.readdirSync(path.join(__dirname, 'products')).filter(d => fs.existsSync(path.join(__dirname, 'products', d, 'index.html')));
    const all = pdps.map(d => [d, rp('products/' + d + '/index.html')]), allAr = pdps.map(d => [d, rp('ar/products/' + d + '/index.html')]);
    const fc = all.filter(([, h]) => /<details class="pdp-acc po-acc" id="fabric-care">/.test(h));
    check('r166 #3/#4: 22 product pages (with the Liwa Falcon and Al Hamra Pearl Diver hoodies) have a Fabric and care and a Delivery, returns and exchanges section', fc.length === 22 && fc.every(([, h]) => /id="delivery-g"/.test(h)), fc.length + ' of ' + all.length);
    check('r166: every product page says Made in Pakistan, in English and Arabic', all.every(([, h]) => /Made in Pakistan/.test(h)) && allAr.every(([, h]) => /صُنع في باكستان/.test(h)), all.filter(([, h]) => !/Made in Pakistan/.test(h)).map(x => x[0]).join(' '));
    check('r166: no model height and no VAT line on any product page', all.every(([, h]) => !/model[^<.]{0,40}\b1[5-9]\d cm|is 1[5-9]\d cm, wearing/i.test(h) && !/\bVAT\b/.test(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ''))));
    check('r166: hoodies read 100% cotton; the Sahel Polo reads 100% mercerised cotton', all.filter(([d]) => /hoodie/.test(d)).every(([, h]) => /<b>100% cotton\.<\/b>|100% cotton\./.test(h)) && /100% mercerised cotton piqué/.test(rp('products/the-sahel-polo/index.html')));
    check('r166 #7: no "No chart yet" for the Sahel Polo anywhere', !/No chart yet/.test(rp('shop/index.html') + rp('hoodies/index.html') + rp('polos/index.html')));
    check('r166 #8: the policies page has one refund timeline and no 30 October date', !/30 Oct/.test(rp('policies.html')) && (rp('policies.html').match(/5–7 working days/g) || []).length >= 1 && !/30 أكتوبر/.test(rp('ar/policies.html')));
    check('r166 #5: the bag only calls a price "pre-order" while pieces are not in hand', /if \(isPre\(l\) && !PRE_IN_HAND\)/.test(rp('assets/sahra-cart.js')));
    check('r166 #2: the welcome sheet never opens by itself on a product page', /PDP_RX/.test(rp('assets/sahra-welcome.js')));
    check('r166 #26: the chart slide puts "Model wears" above the table, and a tall chart scrolls clear of the dots', /<p class="ss-chv-mw">[\s\S]{0,120}<\/p><div class="ss-chv-t" data-chv>/.test(rp('products/ras-al-khor-hoodie/index.html')) && /\.ss-v-chart\{display:block;overscroll-behavior:contain\}/.test(rp('assets/sahra-specimen.css')));
    check('r166 #11: the size guide opens with the finder, above the charts', (h => h.indexOf('id="finder"') > -1 && h.indexOf('id="finder"') < h.indexOf('class="sg-jump sg-tabs"'))(rp('size-guide/index.html')));
  }
  { /* r167 (27 Nov 2026): audit round 2 */
    const rp = f => { try { return fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch (e) { return ''; } };
    const SF = rp('assets/sahra-sizefinder.js'), MK = rp('assets/sahra-market.js'), CT = rp('assets/sahra-cart.js'), WL = rp('assets/sahra-welcome.js');
    check('r167 blocker: the size finder stops the figure sticking when the sliders would have no room (large text, short phones)', /function tight\(\)/.test(SF) && /\.sf3-tight \.sf3-view\{position:static\}/.test(SF));
    check('r167: /shop/ hides the welcome card while a chip or a search is on', /tile\.style\.display=\(cur!=='all'\|\|/.test(bs));
    check('r167: one reference rate for every page (an AED 229 piece), and AED amounts outside prices follow the visitor\'s currency', /REF_H = 'the-sahel-polo', REF_AED = 229/.test(MK) && /window\.SBMoney = /.test(MK) && /\.sb-amt\[data-aed\]/.test(MK));
    check('r167: GCC and worldwide visitors read their own delivery line in the banner and the bag, with fee and threshold', /SHIP_GCC = /.test(WL) && /SBMoney\.paint\(bar\)/.test(WL) && /dGccX: '<span class="sb-amt" data-aed="50">/.test(CT) && /SBMoney\.paint\(el\)/.test(CT));
    const pdps = ['empty-quarter-regular', 'khor-fakkan-bay-tee-regular', 'sahra-trail-kit', 'trailhead-bag'].map(h => rp('products/' + h + '/index.html'));
    check('r167: Founding and Sahel pages carry the same delivery cards and refund line', pdps.every(h => /<span class="sb-amt" data-aed="80">AED 80<\/span>/.test(h) && /Refunds are issued within 5–7 working days of the return arriving/.test(h)) && !/🌍 Worldwide/.test(pdps[0]));   /* r170: the shorter closing line */
    check('r167: the proof quote under the title comes only from the piece\'s own design', /if \(!r && opts\.store === true\)/.test(rp('reviews-render.js')));
    check('r167: Arabic pages tag every English review body, not only the list', /!\/class="rv-title"\/\.test\(el\.open\)/.test(rp('ar-reviews.js')));
    check('r167: policies: no Pre-orders section, no "from Dubai", updated date, EN and AR', ['policies.html', 'ar/policies.html'].every(f => !/id="preorders"|#preorders/.test(rp(f))) && /We ship from the UAE, worldwide/.test(rp('policies.html')) && /Last updated: (27 November|7 December) 2026/.test(rp('policies.html')));
    check('r167: keyboard: Escape on the bag peek alone returns focus; skip link on product pages', /if \(dd && dd\.classList\.contains\('on'\)\) close\(\)/.test(CT) && /<a class="sb-skip" href="#[^"]+">Skip to content<\/a>/.test(pdps[1]) && /<a class="sb-skip" href="#[^"]+">انتقل إلى المحتوى<\/a>/.test(rp('ar/products/khor-fakkan-bay-tee-regular/index.html')));
    check('r167: shop search knows both languages (data-q)', /data-q="Khor Fakkan Bay Tee تيشيرت خليج خورفكان/.test(bs));
    check('r167: Sahel Polo chart says it is the polo', /<caption>The Sahel Polo &middot; measured flat/.test(rp('products/the-sahel-polo/index.html')));
  }
  { /* r168 (27 Nov 2026): audit round 3 */
    const rp = f => { try { return fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch (e) { return ''; } };
    const WL = rp('assets/sahra-welcome.js'), eq = rp('products/empty-quarter-regular/index.html');
    check('r168: the offer rewriter only touches whole amounts ("150 درهمًا" stays) and uses the site-wide rate', /\(\^\|\[\^\\d\.,\]\)50 درهمًا/.test(WL) && /window\.SBMoney\.rate\(\)/.test(WL));
    check('r168: Founding pages use the shared delivery closing line with the refund timing', /<section class="sec reveal" id="delivery"><h2 class="dl-vh">Delivery, returns and exchanges<\/h2><p class="dl-foot">Pay by Apple Pay, Google Pay, card or Tabby; no cash on delivery\. Returns must be unworn with tags[^<]*Refunds are issued within 5–7 working days/.test(eq) && !/Next-working-day UAE delivery and free/.test(eq));
    check('r168: the top banner grows with large text instead of clipping', /\.sbw-wrap\{min-height:var\(--sbw-h\);overflow:hidden\}/.test(rp('assets/sahra-welcome.css')));
    check('r168: the size finder close button sits in the header corner at every text size', /\.sf3-hd \.sfx-x\{position:absolute;top:4px;inset-inline-end:4px\}/.test(rp('assets/sahra-sizefinder.js')));
    check('r168: the Sahel Polo chart slide names the polo', /<span class="ss-chv-fit">, Sahel Polo<\/span>/.test(rp('products/the-sahel-polo/index.html')));
    check('r168: the Kit teaser\'s AED figures follow the visitor\'s currency', /<span class="pdp-acc-ts">[^]*?<span class="sb-amt" data-aed="139" data-of="sahra-trail-tee">AED 139<\/span>/.test(rp('products/sahra-trail-kit/index.html')));
  }
  { /* r173 (29 Nov 2026): passport flow fixes after the panel (Faheem: all stamps on the map, tap for details, "Open the map") */
    const PJ = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-passport.js'), 'utf8');
    check('r173: the button says "Open the map" (EN) and "افتح الخريطة" (AR); the map is the "Stamp map"', /here: 'Open the map'/.test(PJ) && /here: 'افتح الخريطة'/.test(PJ) && /liveH: 'Stamp map'/.test(PJ) && !/I\u2019m here'|I’m here'/.test(PJ));
    check('r173: every live stamp is a tappable pin; the window shows credit, golden times, distance, Directions with the passenger warning', /liveCps\(\)\.forEach\(function \(c\) \{\s*var e = document\.createElement\('button'\)/.test(PJ) && /function openPop\(/.test(PJ) && /google\.com\/maps\/dir/.test(PJ) && /passenger: 'Passenger only\. Do not read while driving\.'/.test(PJ));
    check('r173: weak location says what is needed; success shows progress, next nearest and Share', /waitFix: 'Waiting for a precise location/.test(PJ) && /progress: 'Stamps \{n\} of \{t\}'/.test(PJ) && /function shareStamp\(/.test(PJ) && /track\('card_shared'/.test(PJ));
  }
  { /* r172 (29 Nov 2026): The Sahra Passport (Faheem: "Everything tomorrow"), EN and AR */
    const rp = f => { try { return fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch (e) { return ''; } };
    const en = rp('passport/index.html'), ar = rp('ar/passport/index.html'), PJ = rp('assets/sahra-passport.js');
    const vis = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
    check('r172: /passport/ and /ar/passport/ exist with the checkpoints, the app and the privacy and safety copy', /id="pp-app"/.test(en) && /id="pp-data"/.test(en) && /We never store it/.test(en) && /adults 18 and over/.test(en) && /id="pp-app"/.test(ar) && /dir="rtl"/.test(ar) && /لا نخزّنه أبدًا/.test(ar));
    check('r172: no exclamation marks, no GSM and never "founding pricing" on the passport pages', !/!/.test(vis(en)) && !/!/.test(vis(ar)) && !/GSM|founding pricing/i.test(vis(en)));
    check('r172: a "Stamp here" line on product and place pages; assigned places never say "drawn from"', /class="pp-here"[^]*?drawn from Al Quaa/.test(rp('products/al-quaa-galaxy-regular/index.html')) && /class="pp-here"[^]*?Hunt this piece at Dibba/.test(rp('products/barr-and-bahr-hoodie/index.html')) && !/drawn from Dibba/.test(rp('products/barr-and-bahr-hoodie/index.html')) && /class="pp-here"/.test(rp('locations/hatta/index.html')) && /class="pp-here"/.test(rp('ar/products/barr-and-bahr-hoodie/index.html')));
    check('r172: the browser side signs in with Shopify (PKCE), asks before using location and tracks through window.track only', /code_challenge_method: 'S256'/.test(PJ) && /sb_pp_c/.test(PJ) && /track\('stamp_collected'/.test(PJ) && !/gtag\(/.test(PJ) && /T = AR \?/.test(PJ));
    let srv = 1; try { require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'tools', 'passport-test.js')], { stdio: 'pipe', env: Object.assign({}, process.env, { PASSPORT_MOCK: '1' }) }); } catch (e) { srv = 0; }
    check('r172: the passport server checks pass (tools/passport-test.js, offline)', srv === 1);
  }
  { /* r171 (29 Nov 2026): send the bag on WhatsApp (Faheem chose it to reach shoppers who leave in the bag) */
    const CT = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-cart.js'), 'utf8');
    check('r171, r221: the bag offers "Ask about your bag on WhatsApp" with the pieces, sizes and total written, EN and AR, and tracks the tap', /id="sbBagWa" href="https:\/\/wa\.me\/971585449946"/.test(CT) && /waBag: 'Ask about your bag on WhatsApp'/.test(CT) && /waBag: 'اسألنا عن سلّتك عبر واتساب'/.test(CT) && /track\('bag_whatsapp'/.test(CT) && /T\('waTotal'\)/.test(CT));
  }
  { /* r170 (29 Nov 2026): text panel (Faheem chose A, B, C, D and the homepage trims; the line difference nowhere on product pages) */
    const rp = f => { try { return fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch (e) { return ''; } };
    const eq = rp('products/empty-quarter-oversized/index.html'), eqr = rp('products/empty-quarter-regular/index.html'), kf = rp('products/khor-fakkan-bay-tee-regular/index.html'), po = rp('products/the-sahel-polo/index.html'), sg = rp('size-guide/index.html'), ar = rp('ar/products/empty-quarter-oversized/index.html');
    const fitOf = h => (h.split('id="fit"')[1] || '').split('</section>')[0], chartOf = h => (h.split('id="size-chart"')[1] || '').split('</section>')[0];
    check('r170 A: the Founding chart is the finder, the table and one line (no line note, no method, no cut links)', /class="sz-note sz-one">Chest is measured across, pit to pit/.test(fitOf(eq)) && !/Founding Edition|Sahel|How these are measured|Compare the two cuts|Prefer the/.test(fitOf(eq).replace(/data-sf='[^']*'/g, '')) && /data-sizefinder|size-finder/.test(fitOf(eq)));
    check('r170 A: Sahel charts say nothing about the Founding Edition and carry the one line', [kf, po].every(h => /sz-one/.test(chartOf(h)) && !/Founding Edition|ssz-diff|ssz-how|po-match/.test(chartOf(h))));
    check('r170 A: the chart sheet carries the one line', /\.sz-one'\), function \(n\)/.test(rp('assets/sahra-specimen.js')));
    check('r170 B: no example-people fit guide anywhere', ![eq, eqr, kf, po].some(h => /ss-glance/.test(h)));
    check('r170 C: questions keep size, shrink, Tabby and cash on delivery; the embroidery and summer answers live on /fabric/', /Is cash on delivery available\?/.test(eq) && !/too warm for UAE weather|How is embroidery different/.test(eq) && /Is a heavyweight tee too hot for the UAE\?/.test(rp('fabric/index.html')));
    check('r170 C: long reviews show four lines and Read more', /class="rv-text rv-long"/.test(eq) && /class="rv-open"/.test(eq));
    check('r170 D: size guide: tabs, one measuring block, no conversion table, no product grid, essays folded', /class="sg-jump sg-tabs" role="tablist"/.test(sg) && (sg.match(/id="measure"/g) || []).length === 1 && !/How these are measured/.test(sg) && !/<table class="ssz ssz-match"/.test(sg) && !/class="pcard/.test(sg.split('id="measure"')[1] || '') && /More on fit/.test(sg));
    check('r170 D: the line difference is said once, on the size guide', /Sahel runs larger than the Founding Edition/.test(sg));
    check('r170 E: homepage: no line-difference sentence, place sentences hidden on phones', !/cut larger than the Founding Edition/.test(rp('index.html')) && /\.p7-s\{display:none\}/.test(rp('index.html')));
    check('r170 Arabic: the product page carries the translated one line and cash on delivery', /كيف نقيس/.test(ar) && /هل الدفع عند الاستلام متاح؟/.test(ar));
  }
  { /* r169 (27 Nov 2026): size finder placement panel (A, B, C, D, E, F; WhatsApp below the buy card) */
    const rp = f => { try { return fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch (e) { return ''; } };
    const SF = rp('assets/sahra-sizefinder.js'), k = rp('products/khor-fakkan-bay-tee-regular/index.html');
    check('r169 A: a "Find your size" button above the sizes and a pill beside "Size chart" in the bar; no old text link', k.indexOf('class="ssb-sf"') > -1 && k.indexOf('class="ssb-sf"') < k.indexOf('class="ssb-r1"') && /<a class="ssb-sfp" href="#size-finder" data-sf-entry="bar">/.test(k) && !/class="pdp-chart">Find your fit/.test(k));
    check('r169 B: answers kept in this browser after Select, "Your size" shown on every product page and the size ringed', /localStorage\.setItem\('sbsf_sel'/.test(SF) && /function yours\(\)/.test(SF) && /sf-yours/.test(SF));
    check('r169 C: the chart sheet leads with Find your size', /<p class="ss-chv-a ss-chs-top"><a class="ss-chv-f" href="#size-finder" data-chf="sheet">Find your size<\/a>/.test(k));
    check('r169 D: a fully sold-out fit sends the finder to the other fit', /TX\.goFit\(ofit\.name\)/.test(SF));
    check('r169 E: Select says what it chose', /picked: function \(s\) \{ return 'Size ' \+ s \+ ' selected, from your size finder\.'/.test(SF));
    check('r169 F: /shop/ has a Find your size link to the size guide finder', /<a class="sx-sf" href="\/size-guide\/#finder"/.test(rp('shop/index.html')));
  }
  check('/ar/shop/ is the same grid, in Arabic', (ars.match(/<div class="sg-i" /g) || []).length === 20 && /id="shopBar"/.test(ars) && !/UAE graphic|Polos and hoodies|20 pieces|Nothing in this range|Graphic t-shirts, polos|Search tees|Price, low to high/.test(ars));
}

/* ---- the hero->cards scroll freeze on a tablet (Faheem, 2 Sep 2026) -------
   Lenis registers a NON-passive touchmove listener, so on Android every
   scroll frame waits for the main thread - which was decoding seven 1536px
   photos for 230px card slots and firing 22 downloads the moment the grid
   appeared. Touch must scroll natively, the cards must ship a card-sized
   photo, and the warm-up must run ahead of the viewport. */
console.log('\n\x1b[1mhero -> cards on touch\x1b[0m');
['classic/index.html', 'homepage-preview.html'].forEach(pg => {
  const page = fs.readFileSync(path.join(__dirname, pg), 'utf8');
  check(pg + ': Lenis smooth scroll is not started on touch devices',
    /if\(window\.Lenis&&!reduced&&!isTouch\)/.test(page), 'a non-passive touchmove listener will stall native scrolling');
  check(pg + ': the marquee bar is hidden on touch, so hero flows into the collection',
    /hover:none\)\{\.marquee\{display:none\}\}/.test(page));
  /* an earlier .hero::after rule sets inset:0; without top:auto the bottom
     dissolve is positioned at the TOP of the hero and never seen */
  /* an earlier .hero::after rule sets inset:0; with top and bottom both 0
     plus a height, top wins and the bottom dissolve sits invisibly at the top.
     top:auto fixes that - on TOUCH only, where the marquee is gone. Desktop
     is left exactly as it was. */
  const touchBlock = (page.match(/@media\(pointer:coarse\),\(hover:none\)\{\s*\.hero::after\{top:auto\}[\s\S]*?\n\}/) || [''])[0];
  check(pg + ': the hero\'s bottom dissolve is placed at the bottom on touch (top:auto)', touchBlock.length > 0);
  check(pg + ': ...and only on touch - the desktop rule is untouched',
    /\.hero::after\{content:"";position:absolute;left:0;right:0;bottom:0;height:34vh/.test(page) && !/\.hero::after\{content:"";position:absolute;left:0;right:0;top:auto/.test(page));
  check(pg + ': on touch the hero\'s dusk carries on into the collection (no edge)',
    /\.melt\{display:none\}\s*\.shop\{background:linear-gradient\(180deg,rgba\(20,16,42,\.5\) 0,rgba\(20,16,42,0\) 180px\)/.test(touchBlock));
  check(pg + ': touch gets a quick fade reveal, no slide, no stagger',
    /if\(isTouch\)\{[\s\S]{0,400}gsap\.set\('\.reveal',\{y:0,scale:1\}\);[\s\S]{0,300}duration:\.35/.test(page) && !/stagger:/.test(page.slice(page.indexOf('if(isTouch){'), page.indexOf('}else{', page.indexOf('if(isTouch){')))));
  const a = page.indexOf('<div class="grid" id="grid">'), b = page.indexOf('<div class="qual-band', a);
  const imgs = page.slice(a, b).match(/<img [^>]*>/g) || [];
  const noSet = imgs.filter(t => !/srcset="\/shirts\/card\/[^"]+ 800w, \/shirts\/[^"]+ \d+w"/.test(t));
  const noAsync = imgs.filter(t => !/decoding="async"/.test(t));
  /* derive the card width from the page's own CSS rather than trusting a
     constant: wrap max-width and padding, grid columns and gap */
  const wrapMax = +((page.match(/\.wrap\{max-width:(\d+)px;margin:0 auto;padding:0 (\d+)px\}/) || [])[1] || 0);
  const wrapPad = +((page.match(/\.wrap\{max-width:(\d+)px;margin:0 auto;padding:0 (\d+)px\}/) || [])[2] || 0);
  const cols = +((page.match(/\n\.grid\{display:grid;grid-template-columns:repeat\((\d+),1fr\);gap:(\d+)px\}/) || [])[1] || 0);
  const gap = +((page.match(/\n\.grid\{display:grid;grid-template-columns:repeat\((\d+),1fr\);gap:(\d+)px\}/) || [])[2] || 0);
  const chrome = 2 * wrapPad + (cols - 1) * gap;                       // 48 + 52 = 100
  const cardAtMax = Math.round((wrapMax - chrome) / cols);              // 367 at 1200
  const expectSizes = 'sizes="(max-width:760px) 46vw, (max-width:' + wrapMax + 'px) calc((100vw - ' + chrome + 'px)/' + cols + '), ' + (cardAtMax + 3) + 'px"';
  check(pg + ': the grid CSS was read (3 columns inside a 1200px wrap)', cols === 3 && wrapMax === 1200 && chrome === 100, 'cols=' + cols + ' wrap=' + wrapMax + ' chrome=' + chrome);
  const noSizes = imgs.filter(t => t.indexOf(expectSizes) < 0);
  const expectImgs = GRID.reduce((n, r) => n + r[4].length, 0);   /* 22 before the female shots, 35 after (8 Sep) */
  check(pg + ': every card photo offers an 800px card-sized candidate', imgs.length === expectImgs && noSet.length === 0, imgs.length + ' imgs (want ' + expectImgs + '), ' + noSet.length + ' without srcset');
  check(pg + ': every card photo decodes off the main thread', noAsync.length === 0, noAsync.length + ' without decoding=async');
  check(pg + ': sizes follows the grid at every width (2 columns on tablets, 3 up to the wrap, then fixed)', noSizes.length === 0, noSizes.length + ' wrong sizes; expected ' + expectSizes);
  /* the w descriptor must be the file's real width - 1536w on a 1076px model
     shot lets the browser believe it picked a sharper file than it did */
  /* a .webp is served in place of its JPEG master at the same pixel size (23 Sep 2026): measure the master */
  const jpegW = f => { f = f.replace(/\.webp$/, '.jpg'); const d = fs.readFileSync(path.join(__dirname, f)); let i = 2; while (i < d.length && d[i] === 0xFF) { const m = d[i + 1]; if (m === 0xC0 || m === 0xC1 || m === 0xC2) return d.readUInt16BE(i + 7); i += 2 + d.readUInt16BE(i + 2); } return 0; };
  const wrongW = imgs.filter(t => { const m = t.match(/srcset="\/shirts\/card\/[^ ]+ 800w, (\/shirts\/[^ ]+) (\d+)w"/); return !m || jpegW(m[1]) !== +m[2]; });
  check(pg + ': every full-size candidate declares its true pixel width', wrongW.length === 0, wrongW.length + ' wrong: ' + wrongW.map(t => (t.match(/srcset="[^"]*"/) || [''])[0]).slice(0, 2).join(' '));
  const cardFiles = imgs.map(t => (t.match(/srcset="(\/shirts\/card\/[^ ]+) 800w/) || [])[1]).filter(Boolean);
  const absent = cardFiles.filter(f => !fs.existsSync(path.join(__dirname, f)));
  check(pg + ': every 800px candidate exists on disk', absent.length === 0, absent.join(', '));
  const mismatch = imgs.filter(t => { const m = t.match(/src="\/shirts\/([^"]+)"[^>]*srcset="\/shirts\/card\/([^ ]+) 800w/); return m && m[1] !== m[2]; });
  check(pg + ': the card-sized file is the same photograph as src', mismatch.length === 0, mismatch.length + ' mismatched');
});
{
  const eng = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-market.js'), 'utf8');
  const aheadSrc = (eng.match(/var ahead = new IntersectionObserver\([\s\S]*?\}, \{ rootMargin: '600px 0px' \}\);/) || [''])[0];
  check('the warm-up observer runs 600px ahead of the viewport', aheadSrc.length > 0);
  check('...and it is the one that warms the next frames and decodes the lead (28 Oct 2026: next two only; the rest after 3 s on screen)', /warm\(/.test(aheadSrc) && /lead\.decode\(\)/.test(aheadSrc));
  check('the beat observer has no margin (cards only beat when actually on screen)',
    /var io = new IntersectionObserver\(function \(es\) \{[\s\S]{0,1200}\}\);\n\s+hosts\.forEach\(function \(h\) \{ io\.observe\(h\); \}\);/.test(eng) && !/io = new IntersectionObserver\([\s\S]{0,500}rootMargin/.test(eng));
}

console.log('\n\x1b[1massets/sahra-market.js — normCycle\x1b[0m');
(async () => {
  const src = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-market.js'), 'utf8');
  const a = src.indexOf('  function normCycle(h)');
  const b = src.indexOf('  function cycles()');
  check('normCycle exists and runs before cycles()', a > -1 && b > a);
  const norm = new Function(src.slice(a, b) + '\n; return normCycle;')();

  /* ---- THE BEAT: every card turns over together, every 1.5s (3s until 4 Sep) --
     The per-stack cadence + half-tick phase offset (9.50) stopped the A/B
     blink but made the grid change somewhere all the time: "very chaotic,
     doesn't give that premium feel" (Faheem, 2 Sep 2026). Decision: one
     shared beat (1.5s since 4 Sep 2026); if any visible card's next photo is not
     loaded, everyone waits (up to 3 beats), and all switches land in ONE
     synchronous pass so they share a paint. */
  {
    check('the per-stack cadence is gone', src.indexOf('function framePeriod') < 0 && src.indexOf('(tick + n)') < 0,
      'framePeriod / phase offset still present - cards will not change together');
    check('the beat is 2 seconds (expert timing, 28 Oct 2026; 1.5s from 4 Sep, 3s before)', /var BEAT = 2000\b/.test(src));
    check('a card rests on its cover at least 1.2 s before joining the beat', /REST = 1200\b/.test(src));
    check('the grid waits at most 3 beats for a missing photo', /MAX_WAIT = 3\b/.test(src));
    const fr0 = src.indexOf('  function frameReady(img)');
    let eng = null;
    try {
      /* from normCycle: the driver's visibleStacks() repairs each stack first */
      eng = new Function(src.slice(a, b) + '\n; return { beatPlan: beatPlan, flipAll: flipAll, decodeAll: decodeAll, makeBeat: makeBeat, HOLD: HOLD, MAX_WAIT: MAX_WAIT };')();
    } catch (e) {}
    if (!eng) {
      check('the beat engine (beatPlan / decodeAll / flipAll / makeBeat) exists', false, 'could not evaluate it');
    } else {
      const mk = (n, unloadedAt) => {
        const h = new El('div'); h.setAttribute('data-cycle', '');
        for (let i = 0; i < n; i++) {
          const im = img('/shirts/s' + i + '.jpg', '', i === 0, i !== unloadedAt);
          im.parentNode = h; h.appendChild(im);
        }
        return h;
      };
      const onIdx = h => h.querySelectorAll('img').findIndex(i => i.classList.contains('on'));
      /* the real homepage shape: 7 cards, four of them two-frame */
      const FRAMES = [2, 5, 2, 5, 2, 4, 2];
      const grid = FRAMES.map(n => mk(n));
      const stacks = () => grid.map(h => h.querySelectorAll('img'));
      const state = { grace: [] };

      const plan = eng.beatPlan(stacks(), state);
      check('with every photo loaded, all seven cards are due on the beat', !!plan && plan.length === 7, 'due: ' + (plan && plan.length));
      const n = eng.flipAll(plan, false);
      check('all seven switch in one synchronous pass', n === 7 && grid.every(h => onIdx(h) === 1),
        'on-index per card: ' + grid.map(onIdx).join(','));
      check('every card still shows exactly one frame', grid.every(h => h.querySelectorAll('img.on').length === 1));
      check('every outgoing frame is held opaque', grid.every(h => h.querySelectorAll('img.was').length === 1));
      eng.flipAll(eng.beatPlan(stacks(), state), false);
      check('two-frame cards wrap while rich ones move on - still on the same beat',
        grid.map(onIdx).join(',') === '0,2,0,2,0,2,0', 'got ' + grid.map(onIdx).join(','));
      check('the previous hold is released grid-wide on the next flip', grid.every(h => h.querySelectorAll('img.was').length === 1));

      /* EVERYONE WAITS: one card's next photo has no pixels */
      const grid2 = FRAMES.map((n, i) => mk(n, i === 3 ? 1 : -1));
      const st2 = { grace: [] };
      const s2 = () => grid2.map(h => h.querySelectorAll('img'));
      check('one unloaded photo holds the whole grid', eng.beatPlan(s2(), st2) === null && st2.grace.length === 1 && st2.grace[0].beats === 1);
      check('the missing photo is asked for eagerly', grid2[3].querySelectorAll('img')[1].loading === 'eager');
      check('the grid keeps waiting on beats 2 and 3', eng.beatPlan(s2(), st2) === null && eng.beatPlan(s2(), st2) === null && st2.grace[0].beats === 3);
      const esc = eng.beatPlan(s2(), st2);
      check('after 3 beats the ready cards go without it (never a frozen grid)', !!esc && esc.length === 6,
        'due: ' + (esc && esc.length));
      check('the lagging card is left showing its current photo', !esc.some(p => p.out.parentNode === grid2[3]));
      eng.flipAll(esc, false);
      /* the reviewer's catch: a grid-wide counter re-armed the 3-beat wait
         after every escape, so one dead photo throttled everyone to one
         change per 12s. The grace is per frame - a dead photo is skipped
         from then on and the rest keep their 3s beat. */
      const again = eng.beatPlan(s2(), st2);
      check('a photo that never arrives does not hold the grid a second time', !!again && again.length === 6,
        'due on the beat after the escape: ' + (again && again.length));
      const again2 = eng.beatPlan(s2(), st2);
      check('...nor on any later beat', !!again2 && again2.length === 6);
      /* a DIFFERENT photo goes missing later (a card scrolled in): it earns its own wait */
      const lateMiss = grid2[0].querySelectorAll('img');
      const cur0 = lateMiss.findIndex(i => i.classList.contains('on'));
      const nxt0 = lateMiss[(cur0 + 1) % lateMiss.length]; nxt0.complete = false; nxt0.naturalWidth = 0;
      check('a photo that goes missing later gets its own 3-beat wait', eng.beatPlan(s2(), st2) === null && st2.grace.length === 2);
      nxt0.complete = true; nxt0.naturalWidth = 10;
      const back = eng.beatPlan(s2(), st2);
      check('once it lands the grid goes together and its grace is forgotten', !!back && back.length === 6 && st2.grace.length === 1);

      /* the photo arrives mid-wait: nobody waits any longer */
      const grid3 = FRAMES.map((n, i) => mk(n, i === 0 ? 1 : -1));
      const st3 = { grace: [] };
      const s3 = () => grid3.map(h => h.querySelectorAll('img'));
      eng.beatPlan(s3(), st3);
      const late = grid3[0].querySelectorAll('img')[1]; late.complete = true; late.naturalWidth = 10;
      const p3 = eng.beatPlan(s3(), st3);
      check('once the photo lands the whole grid goes together on the next beat', !!p3 && p3.length === 7 && st3.grace.length === 0);

      /* a repair re-elected a different frame while we were decoding: the
         flip must not leave two frames .on (reviewer finding) */
      {
        const h = mk(3); const f = h.querySelectorAll('img');
        const pair = { out: f[0], nxt: f[1] };
        f[0].classList.remove('on'); f[2].classList.add('on');   // normCycle-style re-election
        eng.flipAll([pair], false);
        check('a flip after a re-election still leaves exactly one visible frame',
          h.querySelectorAll('img.on').length === 1 && f[1].classList.contains('on'),
          'on: ' + f.map(i => i.classList.contains('on')).join(','));
      }

      /* ---- the beat driver itself (makeBeat): what the interval runs ---- */
      try {
        const gridB = FRAMES.map(n => mk(n));
        const seenB = new Set(gridB.slice(0, 6));            // the 7th is below the fold
        let decodes = 0;
        gridB.forEach(h => h.querySelectorAll('img').forEach(i => { i.decode = () => { decodes++; return Promise.resolve(); }; }));
        const bt = eng.makeBeat(gridB, h => seenB.has(h));
        const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
        bt.prime(); await flush();
        check('priming decodes the next frame of every visible card ahead of the beat', bt.primedCount() === 6 && decodes === 6, 'primed=' + bt.primedCount() + ' decodes=' + decodes);
        bt.tick();
        check('a primed beat flips synchronously, on the timer', gridB.slice(0, 6).every(h => onIdx(h) === 1) && onIdx(gridB[6]) === 0,
          'on-index: ' + gridB.map(onIdx).join(','));
        await flush();
        check('after a flip the following frames are primed again', bt.primedCount() === 6, 'primed=' + bt.primedCount());
        /* the 7th card scrolls in: it joins the next beat */
        seenB.add(gridB[6]); bt.prime(); await flush();
        bt.tick();
        check('a card that scrolls in joins the very next beat', gridB.every(h => h.querySelectorAll('img.on').length === 1) && onIdx(gridB[6]) === 1);
        /* a finger on a card: it sits out, the others go on */
        gridB[1].setAttribute('data-hold', '1');
        const before1 = onIdx(gridB[1]);
        await flush(); bt.tick();
        check('a held card sits the beat out while the others advance', onIdx(gridB[1]) === before1 && onIdx(gridB[0]) !== 0);
        gridB[1].removeAttribute('data-hold');
        /* an unprimed beat (e.g. after reset) decodes first, then lands once */
        bt.reset(); await flush();
        check('a return from a background tab re-primes from scratch', bt.primedCount() === 7, 'primed=' + bt.primedCount());
        /* two primes in flight at once (scroll-in + post-flip) must not double up */
        bt.prime(); bt.prime(); await flush();
        check('overlapping primes never duplicate a frame', bt.primedCount() === 7, 'primed=' + bt.primedCount());
        /* a prime that was in flight when the grid flipped is stale and dropped */
        let relP; const slow = new Promise(r => { relP = r; });
        gridB.forEach(h => h.querySelectorAll('img').forEach(i => { i.decode = () => slow; }));
        bt.reset();                       // starts a slow prime
        gridB.forEach(h => h.querySelectorAll('img').forEach(i => { i.decode = () => Promise.resolve(); }));
        bt.tick(); await flush();         // unprimed: decodes, lands, primes again (fast)
        relP(); await flush();
        check('a stale prime from before the flip is dropped, not merged',
          bt.primedCount() === 7 && gridB.every(h => h.querySelectorAll('img.on').length === 1), 'primed=' + bt.primedCount());
        /* every flip still exactly one .on per card */
        check('the driver never double-exposes or blanks a card', gridB.every(h => h.querySelectorAll('img.on').length === 1));
        /* hold released after 'HOLD' ms is a real timer: make sure flipAll(hold=true) schedules it */
        const hh = mk(2); const ff = hh.querySelectorAll('img');
        eng.flipAll([{ out: ff[0], nxt: ff[1] }]);
        check('the hold frame is scheduled to release after HOLD ms', ff[0].classList.contains('was'));
        await new Promise(r => setTimeout(r, eng.HOLD + 60));
        check('...and it is released', !ff[0].classList.contains('was') && ff[1].classList.contains('on'));
      } catch (e) { check('the beat driver runs without throwing', false, String(e && e.stack || e)); }

      /* decodeAll: done() exactly once, whatever decode() does */
      {
        let calls = 0; let rel; const pend = new Promise(r => { rel = r; });
        const a1 = img('/shirts/a.jpg'), a2 = img('/shirts/b.jpg'); a1.decode = () => pend; a2.decode = () => Promise.resolve();
        eng.decodeAll([a1, a2], () => calls++);
        await Promise.resolve(); await Promise.resolve();
        check('no card switches until EVERY incoming frame is decoded', calls === 0);
        rel(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        check('all decoded: the flip fires exactly once', calls === 1, 'calls=' + calls);
        let c2 = 0; const r1 = img('/shirts/r.jpg'); r1.decode = () => Promise.reject(new Error('EncodingError'));
        const r2 = img('/shirts/t.jpg'); r2.decode = () => { throw new Error('boom'); };
        eng.decodeAll([r1, r2, img('/shirts/nodecode.jpg')], () => c2++);
        await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        check('a rejected, a throwing and a decode-less frame still let the beat land once', c2 === 1, 'calls=' + c2);
        let c3 = 0; eng.decodeAll([], () => c3++);
        check('an empty beat completes immediately', c3 === 1);
        check('a decode that never settles is capped so the grid cannot freeze', /DECODE_CAP = 1500\b/.test(src) && /setTimeout\(fin, DECODE_CAP\)/.test(src));
      }

      /* the hold must outlast the CSS fade on every page that renders a stack */
      const fadeMs = pg => {
        const m = fs.readFileSync(path.join(__dirname, pg), 'utf8').match(/\[data-cycle\] img\{[^}]*transition:opacity ([\d.]+)s/);
        return m ? Math.round(parseFloat(m[1]) * 1000) : NaN;
      };
      ['index.html', 'classic/index.html', 'homepage-preview.html', 'build.js', 'build-products.js'].forEach(pg => {
        check(pg + ': the engine holds the outgoing frame longer than the fade (' + fadeMs(pg) + 'ms)', eng.HOLD > fadeMs(pg), 'HOLD=' + eng.HOLD);
      });
    }
  }

  const host = new El('div'); host.setAttribute('data-cycle', '');
  ['a.jpg', 'b.jpg', 'c.jpg'].forEach((s, i) => host.appendChild(img('/shirts/' + s, '', i === 0)));

  norm(host);
  check('a healthy stack is left alone', host.querySelectorAll('img.on').length === 1 &&
    host.querySelectorAll('img')[0].classList.contains('on'));

  // the exact corruption the old hydrator caused: the visible frame is removed
  host.removeChild(host.querySelectorAll('img.on')[0]);
  check('reproduces the blank card (no visible frame)', host.querySelectorAll('img.on').length === 0);
  norm(host);
  check('normCycle rescues a blank stack', host.querySelectorAll('img.on').length === 1);

  /* ---- the cross-fade must never uncover the card background ----------
     Both frames used to fade at once, leaving the stack 1 - (.5*.5) = 75%
     covered at the midpoint, so the sand gradient pulsed through on every
     transition. Reported as "the slideshow looks flickery, not smooth"
     (Faheem, 2 Sep 2026). The outgoing frame must be HELD opaque underneath. */
  {
    const as0 = src.indexOf('  function advanceStack(im');
    /* frameReady() and warm() sit just above advanceStack and it depends on
       both - slice from the first of them so the evaluated code is complete */
    const fr0 = src.indexOf('  function frameReady(img)');
    check('advanceStack exists', as0 > -1);
    let advance = null;
    if (as0 > -1) {
      const from = (fr0 > -1 && fr0 < as0) ? fr0 : as0;
      try { advance = new Function(src.slice(from, b) + '\n; return advanceStack;')(); } catch (e) {}
    }
    if (typeof advance !== 'function') {
      check('the engine holds the outgoing frame opaque', false, 'advanceStack not found');
    } else {
      const st = new El('div');
      ['a.jpg', 'b.jpg', 'c.jpg'].forEach((x, i) => st.appendChild(img('/shirts/' + x, '', i === 0)));
      const frames = st.querySelectorAll('img');

      advance(frames, false);
      check('the incoming frame becomes the visible one',
        frames[1].classList.contains('on') && !frames[0].classList.contains('on'));
      check('the OUTGOING frame is held opaque beneath it',
        frames[0].classList.contains('was'), 'no hold frame - the background will pulse through');
      check('exactly one visible and one held frame',
        st.querySelectorAll('img.on').length === 1 && st.querySelectorAll('img.was').length === 1);

      advance(frames, false);
      check('the previous hold is released on the next advance',
        !frames[0].classList.contains('was') && frames[1].classList.contains('was'));
      check('still never two held frames', st.querySelectorAll('img.was').length === 1);

      advance(frames, false);
      check('the stack wraps back to the first frame', frames[0].classList.contains('on'));

      /* ---- THE TABLET BLANK CARD (Faheem's video, 2 Sep 2026) ----------
         Seven cards, 26 lazy images on mobile data, and the cycle switched to
         frames that had no pixels yet. The hold released, and the card went
         white. The engine must refuse to advance onto an unloaded frame. */
      {
        const st2 = new El('div');
        st2.appendChild(img('/shirts/x1.jpg', '', true));
        st2.appendChild(img('/shirts/x2.jpg', '', false, false));   // NOT loaded
        st2.appendChild(img('/shirts/x3.jpg', '', false));
        const fr = st2.querySelectorAll('img');
        const r = advance(fr, false);
        check('the engine refuses to switch onto a frame with no pixels',
          r === null && fr[0].classList.contains('on') && !fr[1].classList.contains('on'),
          'on: ' + fr.map(i => i.classList.contains('on')).join(','));
        check('the current frame is never dropped while waiting',
          st2.querySelectorAll('img.on').length === 1);
        check('the missing frame is asked for eagerly instead of lazily',
          fr[1].loading === 'eager', 'loading=' + fr[1].loading);
        /* the image arrives */
        fr[1].complete = true; fr[1].naturalWidth = 10;
        advance(fr, false);
        check('once the frame has pixels the stack advances onto it',
          fr[1].classList.contains('on') && fr[0].classList.contains('was'));
      }

      /* ---- the decode path: the Android-specific half of the fix ---------
         Every test above passes hold=false, which skips decode() entirely -
         the reviewer was right that the busy-flag guard had no coverage. */
      {
        const mkStack = (decodeImpl) => {
          const h = new El('div'); h.setAttribute('data-cycle', '');
          ['d1.jpg', 'd2.jpg', 'd3.jpg'].forEach((x, i) => {
            const im = img('/shirts/' + x, '', i === 0);
            im.decode = decodeImpl; im.parentNode = h; h.appendChild(im);
          });
          return h;
        };
        /* decode resolves later: the switch must wait, then land exactly once */
        let release; const pending = new Promise(r => { release = r; });
        const h1 = mkStack(() => pending); const f1 = h1.querySelectorAll('img');
        const first = advance(f1);
        check('a decode in flight marks the stack busy', h1.getAttribute('data-busy') === '1');
        check('no switch happens before decode resolves', f1[0].classList.contains('on') && !f1[1].classList.contains('on'));
        check('a second advance while busy is refused', advance(f1) === null);
        release();
        await Promise.resolve(); await Promise.resolve();
        check('after decode the switch lands once', f1[1].classList.contains('on') && h1.querySelectorAll('img.on').length === 1);
        check('the busy flag is cleared afterwards', !h1.getAttribute('data-busy'));

        /* decode REJECTS (Chrome does this for evicted images): still advance, never freeze */
        const h2 = mkStack(() => Promise.reject(new Error('EncodingError'))); const f2 = h2.querySelectorAll('img');
        advance(f2); await Promise.resolve(); await Promise.resolve();
        check('a rejected decode still advances rather than freezing the card', f2[1].classList.contains('on'));
        check('a rejected decode clears the busy flag', !h2.getAttribute('data-busy'));

        /* decode THROWS synchronously: also never freeze */
        const h3 = mkStack(() => { throw new Error('boom'); }); const f3 = h3.querySelectorAll('img');
        advance(f3);
        check('a throwing decode still advances', f3[1].classList.contains('on') && !h3.getAttribute('data-busy'));

        /* the stack is rebuilt while a decode is pending: the stale switch must not fire */
        let rel2; const p2 = new Promise(r => { rel2 = r; });
        const h4 = mkStack(() => p2); const f4 = h4.querySelectorAll('img');
        advance(f4);
        h4.removeChild(f4[1]);                 // the frame we were switching TO is gone
        norm(h4);                              // MutationObserver path repairs the stack
        rel2(); await Promise.resolve(); await Promise.resolve();
        check('a switch whose target vanished does nothing', h4.querySelectorAll('img.on').length === 1 && f4[0].classList.contains('on'));
        check('normCycle clears a busy flag left by a dead switch', !h4.getAttribute('data-busy'));
      }

      /* a repaired stack must not leave a stranded hold frame visible */
      frames.forEach(i => { i.classList.add('on'); i.classList.add('was'); });
      norm(st);
      check('normCycle clears a stranded hold frame', st.querySelectorAll('img.was').length === 0);
    }

    /* The CSS and the engine live in different files and must agree - and the
       rule is duplicated across every page that renders a stack, so check them
       all rather than trusting one. */
    ['index.html', 'classic/index.html', 'homepage-preview.html', 'build.js', 'build-products.js'].forEach(pg => {
      const page = fs.readFileSync(path.join(__dirname, pg), 'utf8');
      const wasRule = (page.match(/\[data-cycle\] img\.was\{([^}]*)\}/) || [])[1] || '';
      const onRule = (page.match(/\[data-cycle\] img\.on\{([^}]*)\}/) || [])[1] || '';
      check(pg + ': the held frame is fully opaque and does not animate',
        /opacity:1/.test(wasRule) && /transition:none/.test(wasRule), 'was rule: "' + wasRule + '"');
      check(pg + ': the incoming frame stacks above the held one',
        /z-index:3/.test(onRule) && /z-index:2/.test(wasRule), 'on: "' + onRule + '" was: "' + wasRule + '"');
      /* the "sudden flashes" (2 Sep 2026): a frame promoted only while its
         opacity animates is re-rasterised when the fade ends. Both active
         frames stay on their own compositor layer for the whole switch. */
      check(pg + ': both active frames stay composited through the switch',
        /will-change:opacity/.test(onRule) && /will-change:opacity/.test(wasRule), 'on: "' + onRule + '" was: "' + wasRule + '"');
    });
  }

  // and the other direction: two frames marked visible
  host.querySelectorAll('img').forEach(i => i.classList.add('on'));
  norm(host);
  check('normCycle collapses a double-exposed stack', host.querySelectorAll('img.on').length === 1);

  const empty = new El('div'); empty.setAttribute('data-cycle', '');
  norm(empty);
  check('an empty stack does not throw', true);
})().then(() => {


/* ---- the scroll-journey homepage (4 Sep 2026) ----------------------------
   index.html is the journey page; the previous homepage lives at /classic/
   (noindex). What must hold on the live homepage, in the order it broke. */
console.log('\n\x1b[1mhomepage - the scroll journey\x1b[0m');
{
  const page = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const head = page.slice(0, page.indexOf('</head>'));
  check('index.html is indexable (no robots noindex)', !/name="robots"[^>]*noindex/.test(head));
  check('index.html title carries no preview suffix', /<title>Sahra &amp; Beyond \| UAE Clothing Brand: Tees &amp; Hoodies in Dubai<\/title>/.test(page));   /* 24 Oct 2026: homepage SEO panel title; 24 Nov 2026: Dubai (brand search) */
  /* r163 (25 Nov 2026, size chart panel; Faheem: "Both now"): the size chart as the last view of the stage, and a "Size chart"
     link by the sizes that opens it in a sheet; words in the page (so the Arabic mirror translates them), table copied in the
     browser from the page's own chart; never on a one-size piece */
  (function () {
    const rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
    const sized = ['products/khor-fakkan-bay-tee-regular/index.html', 'products/al-quaa-galaxy-oversized/index.html', 'products/sahra-trail-kit/index.html', 'products/ras-al-khor-hoodie/index.html', 'ar/products/khor-fakkan-bay-tee-regular/index.html'];
    check('r163: sized product pages carry the chart view (last), its tab, the link above the sizes and the sheet', sized.every(f => { const h = rd(f); const figs = [...h.matchAll(/<figure class="ss-v[^"]*" id="ssV-([a-z-]+)"/g)].map(m => m[1]); return figs[figs.length - 1] === 'chart' && /id="ssT-chart"/.test(h) && /class="ssb-chl" data-chart-open="link"/.test(h) && /id="ssChs" role="dialog"/.test(h); }));
    check('r163: one-size pieces have no size chart view, link or sheet', !/ss-v-chart|ssb-chl|id="ssChs"/.test(rd('products/trailhead-bag/index.html')));
    check('r163: the chart view never comes first', sized.every(f => !/<figure class="ss-v on[^"]*" id="ssV-chart"/.test(rd(f))));
    check('r163: Arabic chart words are translated', /جدول المقاسات كاملًا/.test(rd('ar/products/khor-fakkan-bay-tee-regular/index.html')) && !/Full size chart/.test(rd('ar/products/khor-fakkan-bay-tee-regular/index.html')));
    /* r164 (26 Nov 2026, Faheem: "Simplify the size finder... sliding scales and live animated dummy"; chose "A: drawn figure") */
    { const sj = rd('assets/sahra-sizefinder.js');
      check('r164: size finder 3: sliders with steppers and unit chips, a drawn figure, try-on chips, the answer badge', /type="range"/.test(sj) && /data-st="/.test(sj) && /data-unit="/.test(sj) && /function figure\(stage, api\)/.test(sj) && /data-try="/.test(sj) && /sf3-badge/.test(sj));
      check('r164: inputs folded: usual size and measurements under Fine-tune, waist only where there is a short', /class="sf3-fine"/.test(sj) && /hasShort \? '<label><span class="sf3-lb">' \+ TX\.waist/.test(sj));
      check('r164: Arabic in the same push (start, sliders, units, figure note)', /اضغط للبدء/.test(sj) && /وحدة الطول/.test(sj) && /المجسّم توضيح للمقاس/.test(sj));
      check('r164: inputs remembered for the visit, GA4 try event, page behind made inert while open', /sessionStorage\.setItem\('sbsf'/.test(sj) && /size_finder_try/.test(sj) && /setAttribute\('inert', ''\)/.test(sj));
      check('r164: the figure wears the piece in its cloth colour', /"color":"#272C2A"/.test(rd('products/khor-fakkan-bay-tee-regular/index.html')) && /"color":"#282B34"/.test(rd('products/barr-and-bahr-hoodie/index.html')));
      check('r164: the figure is described as an illustration, not a photo', /The figure is an illustration of fit drawn from our size chart/.test(sj)); }
    /* r165 (26 Nov 2026, Faheem: "On shop page, the old flat lay photos are showing. We need model photos on all photo slides";
       chose "All product cards" and "Same design, other fit") */
    { const FLAT = /\/assets\/preorder\/(ph\d?-(kfb|pearl|reef|shams)-|polo-(front|back)-|trail-(tee|short|kit|chest|mesh|backsymbol|shortsymbol|shortname)-)/;
      const stacks = h => (h.match(/<(a|span|div)\b[^>]*\sdata-cycle\b[^>]*>[\s\S]*?<\/\1>/g) || []);
      const pages = ['shop/index.html', 'ar/shop/index.html', 'index.html', 'ar/index.html', 'sahel/index.html', 't-shirts/index.html', 'polos/index.html', 'hoodies/index.html', 'activewear/index.html', 'trail/index.html', 'fit/oversized/index.html', 'products/khor-fakkan-bay-tee-regular/index.html'].filter(f => fs.existsSync(path.join(__dirname, f)));
      const bad = pages.filter(f => stacks(rd(f)).some(x => FLAT.test(x)));
      check('r165: no flat-lay or studio photo in any card slideshow (shop, home, category, Sahel, Trail pages, EN and AR)', !bad.length, bad.join(' '));
      const sh = rd('shop/index.html'), fo = rd('fit/oversized/index.html'), card = (h, x) => ((x || sh).match(new RegExp('<article class="pcard" data-handle="' + h + '"[^>]*>[\\s\\S]*?</article>')) || [''])[0];
      check('r165, r221: on a page about one fit, a card with no model photos of its own shows the same print in Super Oversized, and says so', /pm-khor-fakkan-bay-tee-super-oversized-/.test(card('khor-fakkan-bay-tee-oversized', fo)) && /<i class="cyc-worn">Shown in Super Oversized<\/i>/.test(card('khor-fakkan-bay-tee-oversized', fo)) && /cyc-worn/.test(card('al-hamra-pearl-diver-tee-oversized', fo)) && !/Model wears Super Oversized/.test(fo));
      check('r165: the card zoom opens a model photo too', !/data-zoom="\/assets\/preorder\/(ph\d?-(kfb|pearl|reef|shams)-|polo-(front|back)-)/.test(sh));
      check('r165: model cards show more of the approved model photos (up to eight)', (card('khor-fakkan-bay-tee-regular', rd('fit/regular/index.html')).match(/pm-khor-fakkan-bay-tee-regular-/g) || []).length >= 10 && (card('barr-and-bahr-hoodie').match(/<img/g) || []).length <= 8); }
  })();
  /* r162 (25 Nov 2026, Faheem: "our mark needs to have Arabic Sahra below it"): every header shows the whole mark */
  (function () {
    const pages = ['index.html', 'ar/index.html', 'shop/index.html', 'products/sand-polo/index.html', 'products/khor-fakkan-bay-tee-regular/index.html', 'trail/index.html', 'about/index.html', 'locations/khor-fakkan-beach/index.html', 'policies.html'];
    check('r162: headers use the whole mark (ridges, sun and صحراء), never the old line-only strip', pages.every(f => { const x = fs.readFileSync(path.join(__dirname, f), 'utf8'); return /src="\/logo\/mark-full-dark\.png"/.test(x) && !/src="\/logo\/mark-(dark|light)\.png"/.test(x); }) && fs.existsSync(path.join(__dirname, 'logo/mark-full-dark.png')) && fs.existsSync(path.join(__dirname, 'logo/mark-full-light.png')));
  })();
  /* r161 (25 Nov 2026, Faheem: "The hero slides don't have Khor fakkan hoodie"): every piece in its category slide */
  (function () {
    const h = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    const slide = c => { const i = h.indexOf('data-cat="' + c + '"'); return h.slice(i, h.indexOf('</div></div>', i)); };
    const hd = slide('hoodies'), ts = slide('t-shirts');
    /* r195 (16 Dec 2026): the hero slider left the homepage; the Khor Fakkan Hoodie images are still checked on its pages */
    check('r195: the hero slider is gone from the homepage', !/data-cat="hoodies"/.test(h) && !/class="hx-c[ "]/.test(h) && !/id="s-hero"/.test(h));
    check('r161: the Khor Fakkan Hoodie shows the darkened Salute images (kfhd-*), never the grey kfh-*', ['products/khor-fakkan-hoodie-oversized/index.html', 'hoodies/index.html'].every(f => { const x = fs.readFileSync(path.join(__dirname, f), 'utf8'); return /kfhd-/.test(x) && !/\/kfh-\d/.test(x); }));
  })();
  /* r160 (25 Nov 2026, "We should be the first result for Sahra trail"): /trail/ is the Sahra Trail brand's home page */
  (function () {
    const lds = h => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { try { const d = JSON.parse(m[1]); return Array.isArray(d) ? d : [d]; } catch (e) { return [{ bad: 1 }]; } });
    const t = fs.readFileSync(path.join(__dirname, 'trail/index.html'), 'utf8'), L = lds(t), b = L.find(x => x['@type'] === 'Brand');
    check('r160: /trail/ leads its title with Sahra Trail and declares the brand (home page, parent, account)', /<title>Sahra Trail \| /.test(t) && !!b && b['@id'] === 'https://www.sahraandbeyond.ae/trail/#brand' && b.parentOrganization['@id'] === 'https://www.sahraandbeyond.ae/#organization' && (b.sameAs || []).includes('https://www.instagram.com/sahratrail/') && !L.some(x => x.bad));
    const titles = ['sahra-trail-tee', 'sahra-trail-2-in-1-short', 'sahra-trail-kit', 'trailhead-bag'].map(h => (fs.readFileSync(path.join(__dirname, 'products', h, 'index.html'), 'utf8').match(/<title>([^<]*)<\/title>/) || [])[1] || '');
    check('r160: every Trail product title leads with Sahra Trail', titles.every(x => /^Sahra Trail /.test(x)));
    const tee = lds(fs.readFileSync(path.join(__dirname, 'products/sahra-trail-tee/index.html'), 'utf8')).find(x => x['@type'] === 'Product' || x['@type'] === 'ProductGroup');   /* r184: a size group */
    check('r160: Trail products name the Sahra Trail brand by its @id', !!tee && tee.brand && tee.brand['@id'] === 'https://www.sahraandbeyond.ae/trail/#brand');
  })();
  /* r181 (3 Dec 2026, OpenAI Ads pixel): one tag on every page, after the Meta and TikTok tags; production never debugs */
  (function () {
    const op = fs.readFileSync(path.join(__dirname, 'assets/openai-pixel.js'), 'utf8');
    check('r181: the OpenAI pixel has its ID, debug off unless ?oaiq_debug=1, and loads through sbLater', /var PIXEL_ID = 'SoEjAiswpqJM2RTbVAJHTs'/.test(op) && /var DEBUG = false;/.test(op) && /oaiq_debug=1/.test(op) && /w\.sbLater/.test(op) && !/debug:\s*true/.test(op));
    check('r181: the OpenAI pixel mirrors AddToCart and InitiateCheckout with amounts in fils', /AddToCart: 'items_added', InitiateCheckout: 'checkout_started'/.test(op) && /Math\.round\(n \* 100\)/.test(op));
    const bad = [];
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin'].includes(e.name)) continue;
        const f = path.join(d, e.name);
        if (e.isDirectory()) { walk(f); continue; }
        if (!e.name.endsWith('.html')) continue;
        const h = fs.readFileSync(f, 'utf8'); if (!/<\/head>/i.test(h)) continue;
        const n = (h.match(/\/assets\/openai-pixel\.js/g) || []).length, t = h.indexOf('/assets/tiktok-pixel.js'), o = h.indexOf('/assets/openai-pixel.js');
        if (n !== 1 || (t !== -1 && o < t)) bad.push(path.relative(__dirname, f));
      }
    })(__dirname);
    check('r181: every page (EN and AR) loads the OpenAI pixel once, after the TikTok pixel' + (bad.length ? ' — ' + bad.slice(0, 5).join(', ') : ''), bad.length === 0);
  })();
  /* r188 (9 Dec 2026): the stall QR and the invite email land on /whatsapp/ */
  (function () {
    const rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
    const w = rd('whatsapp/index.html'), api = rd('api/subscribe.js'), js = rd('assets/sahra-welcome.js');
    check('r188: /whatsapp/ reads ?from= in any case and the API accepts order, credit, stall and email', /\[\?&\]from=\(\[a-z\]\+\)\/i/.test(w) && /const WA_FROM = \['order', 'credit', 'stall', 'email'\]/.test(api));
    check('r188: the welcome sheet never opens over /whatsapp/', /SKIP_SHEET = \/\^\\\/\(ar\\\/\)\?\(admin\|h\|whatsapp\)/.test(js));
    check('r188: phone-friendly form: tel keypad, 50px fields, a plain "Your email" label (EN and AR)', /type="tel" name="phone" inputmode="tel"/.test(w) && /\.wa-form input\{height:50px/.test(w) && /<label for="waEmail">Your email<\/label>/.test(w) && /بريدك الإلكتروني/.test(rd('ar/whatsapp/index.html')));
  })();
  /* r187 (8 Dec 2026, Faheem: "Do all 4" ways to more WhatsApp opt-ins): the WhatsApp sign-up page and the welcome-sheet box */
  (function () {
    const rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
    const w = rd('whatsapp/index.html'), wa = rd('ar/whatsapp/index.html'), sm = rd('sitemap.xml');
    check('r187: /whatsapp/ exists in English and Arabic, noindex, out of the sitemap', /noindex/.test(w) && /noindex/.test(wa) && !/\/whatsapp\/<\/loc>/.test(sm));
    check('r187: the page names the business and WhatsApp in its consent line, and posts as a WhatsApp-only sign-up', /agree to receive marketing messages from Sahra &amp; Beyond on WhatsApp/.test(w) && /source:'whatsapp'/.test(w) && /wa_phone/.test(w));
    check('r187: the Arabic page is translated', /انضم إلينا على واتساب/.test(wa) && /بانضمامك، توافق/.test(wa));
    const js = rd('assets/sahra-welcome.js'), api = rd('api/subscribe.js');
    check('r187: welcome sheet offers an optional WhatsApp box with a phone field (EN and AR)', /formHtml\('sheet', \{ id: 'sbcEmail', wa: true \}\)/.test(js) && /name="wa_phone"/.test(js) && /from Sahra &amp; Beyond on WhatsApp/.test(js) && /على واتساب/.test(js) && /function phoneOk/.test(js));
    check('r187: the API records WhatsApp consent, and a WhatsApp-only sign-up gets no email consent or welcome code', /whatsAppMarketingConsent/.test(api) && /const waOnly = source === 'whatsapp'/.test(api) && /if \(!waOnly\) \{\s*const up = await shopify\(domain, token, CONSENT/.test(api));
  })();
  /* r185 (8 Dec 2026, SEO audit: pages for apparel searches, keyword gaps, press page) */
  (function () {
    const rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
    const ex = f => fs.existsSync(path.join(__dirname, f));
    const title = f => (rd(f).match(/<title>([^<]*)/) || [])[1] || '';
    const lds = h => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { try { const d = JSON.parse(m[1]); return Array.isArray(d) ? d : [d]; } catch (e) { return [{ bad: 1 }]; } });
    const NEW = ['hiking-t-shirts', 'embroidered-t-shirts', 'matching-t-shirts', 'press'];
    check('r185: the four new pages exist in English and Arabic', NEW.every(s => ex(s + '/index.html') && ex('ar/' + s + '/index.html')));
    const sm = rd('sitemap.xml');
    check('r185: the four new pages are in the sitemap, English and Arabic', NEW.every(s => sm.includes('/' + s + '/</loc>') && sm.includes('/ar/' + s + '/</loc>')));
    const cards = f => [...new Set((((rd(f).match(/<article class="pcard[\s\S]*?<\/article>/g) || []).join(' ')).match(/href="\/products\/[a-z0-9-]+\//g) || []).map(x => x.slice(16, -1)))];   /* product cards only, not reviews or menus */
    const hk = cards('hiking-t-shirts/index.html'), em = cards('embroidered-t-shirts/index.html'), mt = cards('matching-t-shirts/index.html');
    check('r185: hiking t-shirts shows the Trail tee and Hajar Mountains, not the desert tees', hk.includes('sahra-trail-tee') && hk.some(h => /^hajar-mountains/.test(h)) && !hk.some(h => /^(al-quaa|empty-quarter)/.test(h)));
    check('r185: embroidered t-shirts shows only embroidered pieces', em.some(h => /^empty-quarter/.test(h)) && em.some(h => /^shams-tee/.test(h)) && em.includes('the-sahel-polo') && !em.some(h => /^(al-quaa|hajar|khor-fakkan-bay-tee|al-aqah)/.test(h)));
    check('r185: matching t-shirts shows only AED 199 tees (no Shams or Trail tee)', mt.length === 7 && !mt.some(h => /^(shams-tee|sahra-trail)/.test(h)));
    check('r185: new category pages are CollectionPages with FAQs', ['hiking-t-shirts', 'embroidered-t-shirts', 'matching-t-shirts'].every(s => { const L = lds(rd(s + '/index.html')); return L.some(x => x['@type'] === 'CollectionPage') && L.some(x => x['@type'] === 'FAQPage') && !L.some(x => x.bad); }));
    check('r185: /t-shirts/ is a CollectionPage and links the new pages', lds(rd('t-shirts/index.html')).some(x => x['@type'] === 'CollectionPage') && ['/matching-t-shirts/', '/embroidered-t-shirts/', '/hiking-t-shirts/'].every(u => rd('t-shirts/index.html').includes('href="' + u + '"')));
    check('r185: search titles: oversized says baggy, activewear says running, Sahel says beach', /Baggy/.test(title('t-shirts/oversized/index.html')) && /Running Tops &amp; Shorts/.test(title('activewear/index.html')) && /^Beach &amp; Coast T-Shirts/.test(title('sahel/index.html')));
    check('r185: the guides and footer link the new pages', ['hiking', 'wadis', 'mountain-escapes'].every(s => rd(s + '/index.html').includes('href="/hiking-t-shirts/"')) && /href="\/press\/"/.test(rd('index.html')) && /href="\/ar\/matching-t-shirts\/"/.test(rd('ar/index.html')));
    const pr = rd('press/index.html');
    check('r185: press page: AboutPage, the press email, made in Pakistan, no founder name, no exclamation marks', lds(pr).some(x => x['@type'] === 'AboutPage') && pr.includes('mailto:hello@sahraandbeyond.ae') && /Designed in the UAE\. Made in Pakistan\./.test(pr) && !/Faheem/.test(pr.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '')) && !/!\s/.test(pr.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ')));
    const arP = ['ar/press/index.html', 'ar/hiking-t-shirts/index.html', 'ar/matching-t-shirts/index.html', 'ar/embroidered-t-shirts/index.html'];
    check('r185: Arabic pages are translated (Arabic h1, no English h1 left)', arP.every(f => /<h1[^>]*>[^<]*[؀-ۿ]/.test(rd(f).replace(/<h1([^>]*)>\s*<span[^>]*>/, '<h1$1>'))));
    check('r185: no struck prices and no GSM on the new pages', NEW.every(s => !/<(s|del|strike)\b/.test(rd(s + '/index.html')) && !/\bGSM\b/i.test(rd(s + '/index.html').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' '))));
  })();
  /* r184 (8 Dec 2026, SEO audit quick wins): size groups for Google Shopping, coast pieces on coast guides, redirects, share images */
  (function () {
    const rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
    const lds = h => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { try { const d = JSON.parse(m[1]); return Array.isArray(d) ? d : [d]; } catch (e) { return [{ bad: 1 }]; } });
    const bad = [];
    for (const d of fs.readdirSync(path.join(__dirname, 'products'))) {
      const f = path.join('products', d, 'index.html'); if (!fs.existsSync(path.join(__dirname, f))) continue;
      const L = lds(rd(f)), g = L.find(x => x['@type'] === 'ProductGroup'), pr = L.find(x => x['@type'] === 'Product');
      if (L.some(x => x.bad)) { bad.push(d + ' (JSON)'); continue; }
      if (g) { if (!(g.hasVariant || []).length || !g.hasVariant.every(v => v.size && v.offers && v.offers.validFrom && JSON.stringify(v.offers).includes('deliveryTime'))) bad.push(d); }
      else if (!pr || !JSON.stringify(pr.offers || {}).includes('validFrom')) bad.push(d + ' (no group)');
    }
    check('r184: every product page is a size group (size, validFrom, deliveryTime on each variant) or a one-size Product' + (bad.length ? ' — ' + bad.join(', ') : ''), bad.length === 0);
    const links = f => [...new Set((rd(f).match(/href="\/products\/[a-z0-9-]+\//g) || []).map(x => x.slice(16, -1)))];
    check('r184: coast places and the beaches guide show coast pieces, not the desert tees', links('locations/al-rams-beach/index.html').includes('al-hamra-pearl-diver-tee-regular') && links('locations/dibba/index.html').includes('al-aqah-reef-tee-regular') && links('best-beaches/index.html').includes('khor-fakkan-bay-tee-regular') && !links('best-beaches/index.html').includes('hajar-mountains-regular'));
    const vj = JSON.parse(rd('vercel.json')).redirects, r = s => (vj.find(x => x.source === s) || {}).destination;
    check('r184: /products/, /locations/ and /shirts/ redirect to real pages', r('/products/') === '/shop/' && r('/locations/') === '/places/' && r('/shirts/') === '/shop/' && r('/policies') === '/policies.html');
    check('r184: guides share their own photo, not the site icon', !/og:image" content="[^"]*icon-512/.test(rd('wadis/index.html')) && !/og:image" content="[^"]*icon-512/.test(rd('ar/camping/index.html')) && !/og:image" content="[^"]*icon-512/.test(rd('t-shirts/index.html')));
  })();
  /* r203 (28 Dec 2026, Faheem): the gift pages. /christmas-gifts/ holds the New Year gifts until 1 Jan, then redirects 301 to /gifts/;
     /gifts/ leads with souvenirs. The checks follow the clock, as the build does (gift-season.js). */
  (function () {
    const GS = require('./gift-season.js'), rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
    const text = h => h.replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
    const ld = h => (h.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) || []).join('');
    const gf = rd('gifts/index.html'), ga = rd('ar/gifts/index.html'), live = GS.pageLive(), order = !GS.past(GS.ORDER_BY);
    const inOrder = (h, l) => l.map(x => h.indexOf('<summary><h2>' + x)).every((n, i, a) => n > 0 && (!i || n > a[i - 1]));
    check('r203 /gifts/: souvenir title, H1 and description; sections in order; no Christmas section, FAQ or date, EN and AR', /<title>Dubai &amp; UAE Souvenirs and Gifts That Aren&#39;t Touristy<\/title>|<title>Dubai &amp; UAE Souvenirs and Gifts That Aren't Touristy<\/title>/.test(gf) && /<h1[^>]*>UAE Gifts and Souvenirs from Real Places<\/h1>/.test(gf) && /<meta name="description" content="Dubai and UAE souvenirs that are not fridge magnets: tees, polos and hoodies drawn from real Emirati places\. Gifts for him, for her and for someone leaving\."/.test(gf) && inOrder(gf, ['For a visitor', 'Gifts for him', 'Gifts for her', 'A farewell gift', 'For someone who loves', 'Practical things']) && !/(22|14) Dec/.test(text(gf) + ld(gf)) && !/before Christmas|For Christmas/.test(text(gf) + ld(gf)) && !/(22|14) ديسمبر|الكريسماس/.test(text(ga) + ld(ga)));
    check('r203 /feed/: no Christmas gifts link label, EN and AR', !/Christmas gifts/.test(text(rd('feed/index.html'))) && !/هدايا الكريسماس/.test(text(rd('ar/feed/index.html'))));
    check('r203: worldwide "from the UAE", never "from Dubai", on the page and in its data, EN and AR', /worldwide, from the UAE\. GCC/.test(text(gf)) && /worldwide, from the UAE\. GCC/.test(ld(gf)) && !/worldwide, from Dubai/.test(gf) && !/العالم من دبي/.test(ga));
    check('r203: no page says a pre-order ships or gives 30 October, EN and AR', ['shop', 'gifts', 'new', 'sahel', 'places', 'hoodies', 't-shirts'].every(d => !/30 Oct|pre-order/i.test(text(rd(d + '/index.html'))) && !/30 أكتوبر|الطلبات المسبقة/.test(text(rd('ar/' + d + '/index.html')))));
    const OLD_CARD = /Christmas or New Year card|لعيد الميلاد أو رأس السنة/;
    check('r203 card: "a card with your message" on the gift pages, bag, top bar and feed; no Christmas or New Year card anywhere, EN and AR', /in your bag and we add a card with your message\. Only orders/.test(gf) && !['assets/sahra-cart.js', 'assets/sahra-welcome.js', 'content/instagram.json', 'gifts/index.html', 'ar/gifts/index.html', 'feed/index.html', 'ar/feed/index.html', 'index.html', 'ar/index.html', 'products/al-quaa-galaxy-regular/index.html', 'ar/products/al-quaa-galaxy-regular/index.html'].concat(live ? ['christmas-gifts/index.html', 'ar/christmas-gifts/index.html'] : []).some(f => OLD_CARD.test(rd(f))));
    check('r203 /gifts/: all four fits, and both AED 139 tees in the cost answer and its data', /The tees come in Regular, Relaxed, Oversized and Super Oversized fits, depending on the design/.test(gf) && [text(gf), ld(gf)].every(h => /apart from the Shams Tee and the Sahra Trail Tee at AED 139, and any two AED 199 tees are AED 359\./.test(h)) && [text(ga), ld(ga)].every(h => /عدا تيشيرت شمس وتيشيرت صحراء تريل بـ139/.test(h)));
    if (live) {
      const xm = rd('christmas-gifts/index.html'), xa = rd('ar/christmas-gifts/index.html');
      check('r203 New Year gifts at /christmas-gifts/: title, H1, description, FAQPage and Arabic twin', /<title>New Year Gifts in the UAE: For Him, For Her, For the Office<\/title>/.test(xm) && /<h1[^>]*>New Year Gifts in the UAE<\/h1>/.test(xm) && new RegExp('content="New Year gifts from a UAE brand: tees, polos and hoodies drawn from real UAE places\\. Gift message and free tote\\.' + (order ? ' Order by 2 pm on 30 December\\.' : '') + '"').test(xm) && /"@type":\s*"FAQPage"/.test(xm) && /hreflang="ar" href="https:\/\/www\.sahraandbeyond\.ae\/ar\/christmas-gifts\/"/.test(xm) && /هدايا رأس السنة في الإمارات/.test(xa));
      check('r203: no 21, 22 or 14 December and no "until 4 January"; the 30 December line only until 2 pm that day, and it leaves by itself', !/(21|22|14) Dec|4 January|Secret Santa/.test(text(xm) + ld(xm)) && !/(21|22|14) ديسمبر|4 يناير|سيكرت/.test(text(xa) + ld(xa)) && /30 Dec/.test(text(xm) + ld(xm)) === order && /30 ديسمبر/.test(text(xa) + ld(xa)) === order && (!order || [xm, xa].every(h => !/30 Dec|30 ديسمبر/.test(text(h.replace(new RegExp('<(span|details)([^>]*) data-sb-until="' + GS.ORDER_BY + '"[^>]*>[\\s\\S]*?</\\1>', 'g'), ''))))));
      check('r203: sitemap, footer and search name the New Year page; no exclamation mark in its copy', /\/christmas-gifts\/<\/loc>/.test(rd('sitemap.xml')) && /href="\/christmas-gifts\/"[^>]*>New Year gifts/.test(rd('about/index.html')) && /New Year gifts/.test(rd('search-index.json')) && !/!/.test(text(xm).replace(/!important/g, '')));
    } else {
      check('r203: /christmas-gifts/ redirects 301 to /gifts/ (EN and AR); no built page, link, sitemap or search entry is left', GS.redirected() && !fs.existsSync(path.join(__dirname, 'christmas-gifts')) && !fs.existsSync(path.join(__dirname, 'ar/christmas-gifts')) && !/christmas-gifts/.test(rd('sitemap.xml') + rd('search-index.json') + ['index.html', 'gifts/index.html', 'ar/gifts/index.html', 'feed/index.html', 'ar/feed/index.html', 'about/index.html', 'polos/index.html', 'press/index.html', 'matching-t-shirts/index.html', 't-shirts/oversized/index.html', 'shop/index.html'].map(rd).map(h => h.replace(/\/assets\/heroes\/[^"' ]*/g, '')).join('')));
    }
    /* r222 (2 Jan 2027, Faheem): the New Year page's switch did not publish by itself. Once the page redirects, no built page (EN or AR)
       names New Year or Christmas in its text, data, title, description or links; customer reviews and our Instagram posts are left out. */
    if (!live) {
      const skip = new Set(['node_modules', '_backup', '.git', '_drafts', 'content', 'tools', 'uploads', 'assets']), left = [], SEASON = /New Year|Christmas|christmas-gifts|رأس السنة|الكريسماس|عيد الميلاد|30 Dec(ember)?\b(?! 20)|30 ديسمبر/;
      const walk = d => fs.readdirSync(path.join(__dirname, d), { withFileTypes: true }).forEach(e => { const f = path.join(d, e.name); if (e.isDirectory()) { if (!skip.has(e.name)) walk(f); return; } if (!f.endsWith('.html')) return;
        const h = rd(f).replace(/&#39;|&rsquo;/g, "'").replace(/\/assets\/heroes\/[^"' ]*/g, '').replace(/<li class="rv-card"[\s\S]*?<\/li>/g, '').replace(/<article class="ig-card[" ][\s\S]*?<\/article>/g, '').replace(/"reviewBody":\s*"(?:[^"\\]|\\.)*"/g, '');
        const m = SEASON.exec(h.replace(/<!--[\s\S]*?-->|<style[\s\S]*?<\/style>|<script(?![^>]*ld\+json)[\s\S]*?<\/script>/g, '')); if (m) left.push(f + ' (' + m[0] + ')'); });
      walk('.');
      check('r222: after 1 January no page names New Year or Christmas, EN and AR' + (left.length ? ': ' + left.slice(0, 5).join(', ') : ''), !left.length);
      check('r222 /gifts/: the links row has its five cards, none of them New Year, EN and AR', [gf, ga].every(h => { const n = (/<nav class="catnav cn5" aria-label="[^"]*">((?:(?!<\/nav>)[\s\S])*?gcc-delivery[\s\S]*?)<\/nav>/.exec(h) || [])[1] || ''; return (n.match(/<a /g) || []).length === 5 && !/christmas-gifts/.test(n); }));
    }
    { const d = require('./ar-mirror.js')._test.loadDict(), Y = new Date().getFullYear(), K = y => '\u00a9 ' + y + ' Sahra &amp; Beyond \u00b7 \u27e61\u27e7Shop the tees';
      check('r222: the copyright line has its Arabic in every year, so a new year never stops the dated switch or the reviews job', [Y, Y + 1, Y + 2].every(y => String(d[K(y)] || '').indexOf('\u00a9 ' + y + ' ') === 0)); }
    /* every workflow that runs the gate, today's and any added later, installs the browser first and under the same condition */
    { const dir = '.github/workflows', BR = 'playwright install --with-deps chromium', gate = fs.readdirSync(path.join(__dirname, dir)).filter(f => /\.ya?ml$/.test(f)).filter(f => /^\s*(- )?run:.*\bprepush\.js|^\s+node prepush\.js/m.test(rd(dir + '/' + f)));
      const bad = gate.filter(f => { const st = rd(dir + '/' + f).replace(/^\s*#.*$/gm, '').split(/^      - /m).slice(1), at = st.findIndex(s => s.includes(BR) && s.includes('NODE_PATH=')), cond = s => (/^\s*if: (.*)$/m.exec(s) || [])[1] || '';
        return !st.some(s => s.includes('prepush.js')) || st.some((s, i) => s.includes('prepush.js') && (at < 0 || at > i || (cond(st[at]) && cond(st[at]) !== cond(s)))); });
      check('r222: every job that runs the tests before publishing installs the browser first: ' + gate.join(', '), gate.includes('stage-switch.yml') && gate.includes('sync-reviews.yml') && !bad.length, bad.join(' ')); }
    /* the copyright year is written by the build on every page, so no page can keep an old one */
    { const skip = new Set(['node_modules', '_backup', '.git', '_drafts', 'content', 'tools', 'uploads', 'assets']), by = {}, none = [];
      const walk = d => fs.readdirSync(path.join(__dirname, d), { withFileTypes: true }).forEach(e => { const f = path.join(d, e.name); if (e.isDirectory()) { if (!skip.has(e.name)) walk(f); return; } if (!f.endsWith('.html')) return;
        const h = rd(f), ys = [...h.matchAll(/(?:\u00a9|&copy;|&#169;)\s*(20\d\d)/g)].map(m => m[1]); ys.forEach(y => (by[y] = by[y] || new Set()).add(f)); if (!ys.length && /class="foot-copy"|<footer/.test(h)) none.push(f); });
      walk('.');
      const ys = Object.keys(by).sort((a, b) => by[b].size - by[a].size);
      check('r222: every built page shows the same copyright year, EN and AR', ys.length === 1 && by[ys[0]].size > 250 && ['index.html', 'policies.html', 'products/sand-polo/index.html'].every(f => by[ys[0]].has(f) && by[ys[0]].has('ar/' + f)), ys.slice(1).map(y => y + ': ' + [...by[y]].slice(0, 5).join(' ')).join('; '));
      check('r222: every page with a footer carries the copyright year', !none.length, none.slice(0, 5).join(' '));
      check('r222: no build file has a copyright year typed in by hand', fs.readdirSync(__dirname).filter(f => f.endsWith('.js') && f !== 'homepage-test.js').every(f => !/(?:\u00a9|&copy;|\\u00a9) ?20\d\d/.test(rd(f).replace(/\/\*[\s\S]*?\*\//g, '')))); }
    /* Search Console, 28 Dec 2026: 80 warnings, "Missing field description" on the sizes */
    const bad = []; ['products', 'ar/products'].forEach(b => fs.readdirSync(path.join(__dirname, b)).forEach(d => { const f = path.join(__dirname, b, d, 'index.html'); if (!fs.existsSync(f)) return;
      (fs.readFileSync(f, 'utf8').match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || []).forEach(s => { [].concat(JSON.parse(s.replace(/^<script[^>]*>|<\/script>$/g, ''))).forEach(o => { if (o && o['@type'] === 'ProductGroup' && !(o.description && o.hasVariant.every(v => v.description === o.description))) bad.push(b + '/' + d); }); }); }));
    /* r204 (28 Dec 2026, Faheem approved the list): the plain colour comes before the supplier's name, in the data and on the page */
    const raw = [], ar0 = [], SUP = /(?<!\()\b(Jet Set|Salute|Estate Blue|Demitasse|Lagoon|Flint Gray|Powder Blue)\b(?! Hide)/, PLAIN = { 'Jet Set': 'Black', Salute: 'Black', 'Estate Blue': 'Navy', Demitasse: 'Dark Brown', Lagoon: 'Turquoise', 'Flint Gray': 'Grey', 'Powder Blue': 'Light Blue' };
    const pages = ['index.html', 'shop/index.html', 'new/index.html', 'sahel/index.html', 'hoodies/index.html', 't-shirts/index.html'].concat(fs.readdirSync(path.join(__dirname, 'products')).map(d => 'products/' + d + '/index.html')).filter(f => fs.existsSync(path.join(__dirname, f)));
    pages.forEach(f => { const h = rd(f).replace(/<!--[\s\S]*?-->/g, ''); if (SUP.test(h) || [...h.matchAll(/([A-Z][a-z]+(?: [A-Z][a-z]+)?) \((Jet Set|Salute|Estate Blue|Demitasse|Lagoon|Flint Gray|Powder Blue)[,)]/g)].some(m => !m[1].endsWith(PLAIN[m[2]]))) raw.push(f); if (/سالوت|ديميتاس|لاجون|رمادي صخري/.test(rd('ar/' + f))) ar0.push(f); });
    check('r204: every colour reads plain colour first, e.g. Black (Jet Set); Arabic uses the plain Arabic colour', !raw.length && !ar0.length && /"color":\s*"Black \(Salute, Pantone 19-4011 TCX\)"/.test(rd('products/al-quaa-galaxy-regular/index.html')) && /Turquoise \(Lagoon\)/.test(rd('products/al-aqah-reef-tee-regular/index.html')) && /فيروزي \(Lagoon\)/.test(rd('ar/products/al-aqah-reef-tee-regular/index.html')), raw.concat(ar0).join(' '));
    check('r203: every size in the product data carries the piece\'s description, EN and AR', !bad.length, bad.join(' '));
  })();
  /* r206 (28 Dec 2026, Faheem): /corporate-gifts/, company and team orders. The form in a real browser: tools/quote-test.js */
  (function () {
    const rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), U = '/corporate-gifts/', CP = require('./corporate-page.js'), Q = require('./assets/sahra-quote.js');
    const en = rd('corporate-gifts/index.html'), ar = rd('ar/corporate-gifts/index.html');
    const bit = h => (h.slice(h.indexOf('<section class="ho'), h.indexOf('</main>'))).replace(/<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ''), txt = h => bit(h).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&rsquo;/g, '\u2019').replace(/\s+/g, ' ');
    const title = h => /<title>([^<]*)<\/title>/.exec(h)[1].replace(/&amp;/g, '&'), desc = h => /<meta name="description" content="([^"]*)"/.exec(h)[1].replace(/&amp;/g, '&');
    const et = txt(en), at = txt(ar), PO = require('./preorder-page.js');
    check('r206: /corporate-gifts/ and its Arabic twin: title, H1, one H1, hreflang both ways, indexable', title(en) === 'Corporate Gifts & Giveaways Dubai, UAE: Tees, Polos, Hoodies' && /<h1[^>]*>Corporate gifts from real UAE places<\/h1>/.test(en) && /هدايا الشركات/.test(title(ar)) && /<h1[^>]*>[^<]*هدايا الشركات/.test(ar) && [en, ar].every(h => (h.match(/<h1[\s>]/g) || []).length === 1 && /hreflang="ar" href="https:\/\/www\.sahraandbeyond\.ae\/ar\/corporate-gifts\/"/.test(h) && /hreflang="en" href="https:\/\/www\.sahraandbeyond\.ae\/corporate-gifts\/"/.test(h) && !/content="noindex/.test(h)));
    check('r206: title up to 60 and description 70 to 160 characters, EN and AR', [en, ar].every(h => title(h).length <= 60 && desc(h).length >= 70 && desc(h).length <= 160), [title(en), desc(en), title(ar), desc(ar)].map(x => x.length).join(' '));
    check('r206: breadcrumb and FAQ data, seven questions on the page, EN and AR', [en, ar].every(h => /"BreadcrumbList"/.test(h) && (JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(h)[1]).find(x => x['@type'] === 'FAQPage') || { mainEntity: [] }).mainEntity.length === 7 && (bit(h).match(/<details/g) || []).length === 7));
    check('r206: linked from the footer, gifts, polos, hoodies, t-shirts and contact, EN and AR; in the sitemap, search and llms.txt', ['', 'ar/'].every(l => { const u = 'href="/' + l + 'corporate-gifts/'; return rd(l + 'about/index.html').includes(u + '"') && ['gifts', 'polos', 'hoodies', 't-shirts'].every(p => new RegExp('<p class="co-line"[^>]*>[^<]*<a href="/' + l + 'corporate-gifts/"').test(rd(l + p + '/index.html'))) && rd(l + 'contact/index.html').includes(u + '#quote"'); }) && ['https://www.sahraandbeyond.ae/corporate-gifts/', 'https://www.sahraandbeyond.ae/ar/corporate-gifts/'].every(u => rd('sitemap.xml').includes('<loc>' + u + '</loc>')) && JSON.parse(rd('search-index.json')).some(x => x.u === U && x.ua === '/ar' + U && /هدايا الشركات/.test(x.a)) && rd('llms.txt').includes(U));
    check('r206: not in the header, the top bar or on a product page', !/corporate-gifts/.test(rd('assets/sahra-nav.js')) && !/href: '\/corporate-gifts/.test(rd('assets/sahra-welcome.js')) && ['products/sand-polo/index.html', 'products/liwa-falcon-hoodie-oversized/index.html'].every(f => (rd(f).match(/corporate-gifts/g) || []).length <= 1));
    const src = fs.readdirSync(path.join(__dirname, 'content/products')).filter(f => /\.json$/.test(f)).map(f => JSON.parse(rd('content/products/' + f))), pr = CP.prices(src, PO.products().filter(PO.onSale)), m = n => (n * 0.9).toFixed(2).replace(/\.00$/, '');
    const L = [pr.polo, pr.tee, pr.shams, pr.hoodie], raw = h => bit(h).replace(/\s+/g, ' ');
    check('r206: price lines: the company price first and alone in bold, then the normal price; both from the pieces, EN and AR', L.every(n => raw(en).includes('<b>AED ' + m(n) + '</b> each from 10 pieces. Normal price AED ' + n + '.') && raw(ar).includes('<b>' + m(n) + ' درهم</b> للقطعة عند طلب 10 قطع أو أكثر. السعر العادي ' + n + ' درهمًا.')) && [en, ar].every(h => (raw(h).match(/<b>[^<]*\d/g) || []).length === 4), JSON.stringify(pr));
    check('r206: "Sizes S to XL" is the size guide link, EN and AR; the Arabic footer tagline reads right to left', /<a href="\/size-guide\/">Sizes S to XL<\/a>\./.test(en) && /<a href="\/ar\/size-guide\/">المقاسات من S إلى XL<\/a>\./.test(ar) && [en, ar].every(h => (bit(h).match(/\/size-guide\//g) || []).length === 1) && /html\[dir="rtl"\] \.ftr \.ftr-tagline:not\(#sb-ar-a\)\{direction:rtl\}/.test(rd('assets/sahra-rtl.css')));
    check('r206: the build stops when the pieces of a line no longer share a price', (() => { try { CP.onePrice('polos', [{ id: 'a', price: 229 }, { id: 'b', price: 249 }]); return false; } catch (e) { return /FATAL/.test(e.message); } })());
    const A = { org: 'Test Team & Co', need: 'custom', qty: '٦٠', date: '2027-02-05', why: 'a "welcome" gift' }, me = Q.message(A, 'en'), ma = Q.message(A, 'ar');
    check('r206: the message holds every typed answer, in the page\'s language', ['Company or team: Test Team & Co', 'What we need: Our own design', 'How many pieces: 60', 'Needed by: 5 February 2027', 'What it is for: a "welcome" gift'].every(x => me.includes(x)) && ['الشركة أو الفريق: Test Team & Co', 'ما نحتاجه: تصميم خاص بنا', 'عدد القطع: 60', 'مطلوب بحلول: 5 فبراير 2027', 'a "welcome" gift'].every(x => ma.includes(x)) && decodeURIComponent(Q.link('whatsapp', A, 'ar').split('?text=')[1]) === ma && Q.link('email', A, 'en').startsWith('mailto:hello@sahraandbeyond.ae?subject='));
    check('r206: a blank number, date or purpose leaves its line out', !/pieces|Needed|What it is for/.test(Q.message({ org: 'X', need: 'stock' }, 'en')) && Q.message({ org: 'X', need: 'stock' }, 'en').split('\n').length === 4);
    check('r206: one note at most: under 50 for a custom design, else under 10, none when blank', Q.note('custom', '49') === '50' && Q.note('custom', '5') === '50' && Q.note('custom', '50') === '' && Q.note('stock', '9') === '10' && Q.note('unsure', '3') === '10' && Q.note('stock', '10') === '' && Q.note('stock', '') === '' && Q.note('custom', '') === '' && Q.note('custom', '1,000') === '' && Q.note('stock', '1.000') === '' && /Custom designs start at 50 pieces\./.test(et) && /Company prices start at 10 pieces\. For fewer, <a href="\/shop\/">/.test(en));
    const ev = Q.event('whatsapp', A), qj = rd('assets/sahra-quote.js');
    check('r206, r208: analytics gets four fixed words (the page is one of two) and nothing typed', JSON.stringify(ev) === '{"page":"corporate-gifts","via":"whatsapp","need":"custom","qty_band":"50 or more","transport_type":"beacon"}' && ['3', '10', '49', '50', ''].map(Q.band).join() === 'under 10,10 to 49,10 to 49,50 or more,unknown' && (qj.match(/\btrack\(/g) || []).length === 1 && !/gtag|fbq|ttq|sbMeta|fetch\(|sendBeacon|localStorage|sessionStorage/.test(qj) && [en, ar].every(h => /data-track="company_quote_open"/.test(h) && (bit(h).match(/<(input|select|textarea)[^>]* name="(?!cgNeed")/g) || []).length === 0 && /<button type="button"[^>]*data-cg="email"/.test(h)));
    check('r206: no banned words on the page or in its search details, EN and AR', [et, title(en), desc(en)].every(x => !/!|\u2014|\bGSM\b|\bVAT\b|based in Dubai|cash on delivery|\btote\b|gift box|\d+ (teams|companies|clients)|trusted by|our clients/i.test(x)) && [at, title(ar), desc(ar)].every(x => !/!|\u2014|غرام|ضريبة|الدفع عند الاستلام|حقيبة|صندوق/.test(x)) && [en, ar].every(h => !/<(em|i)[\s>]|font-style:\s*italic/.test(bit(h)) && !/class="ho-free"/.test(h) && !/data-waitlist-wrap/.test(bit(h))));
    check('r206: the welcome-code sheet never opens over the quote form', /SKIP_SHEET = [^\n]*corporate-gifts/.test(rd('assets/sahra-welcome.js')));
  })();
  /* r207 (29 Dec 2026, Faheem): a sitemap date moves only when that page's own main content changes (lastmod.js) */
  (function () {
    const LM = require('./lastmod.js'), rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), store = JSON.parse(rd(LM.STORE)), today = new Date().toISOString().slice(0, 10);
    const map = [...rd('sitemap.xml').matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]*)<\/lastmod>/g)].map(m => ({ u: m[1].slice(LM.SITE.length), d: m[2] }));
    const bad = map.filter(x => !store[x.u] || store[x.u].d !== x.d || !/^\d{4}-\d\d-\d\d$/.test(x.d) || x.d > today), old = map.filter(x => store[x.u] && LM.signPage(__dirname, x.u) !== store[x.u].h);
    check('r207: every sitemap address, EN and AR, carries its saved date, and none is in the future', map.length === (rd('sitemap.xml').match(/<url>/g) || []).length && map.length === Object.keys(store).length && map.some(x => /^\/ar\//.test(x.u)) && map.some(x => !/^\/ar\//.test(x.u)) && !bad.length, bad.slice(0, 5).map(x => x.u).join(' '));
    check('r207: the saved code of each page matches the page as built (build again, then commit content/lastmod.json)', !old.length, old.slice(0, 5).map(x => x.u).join(' '));
    const has = (u, re) => LM.linesOf(__dirname, u).some(x => re.test(x));
    check('r207: copy inside scroll-in blocks counts: the shop map and the Sahel intro, EN and AR', ['', '/ar'].every(l => { const h = rd(LM.fileOf(l + '/shop/')), s = rd(LM.fileOf(l + '/sahel/')); return LM.sign(LM.content(h.replace(/(<div class="pm rv"[^>]*>)/, '$1<p>Zz</p>'))) !== LM.sign(LM.content(h)) && LM.sign(LM.content(s.replace(/(<div class="sh-rv[^>]*>)/, '$1<p>Zz</p>'))) !== LM.sign(LM.content(s)); }) && has('/policies.html', /30 days/) && has('/hoodies/', /AED 229/));
    check('r207: the dates are not one build date', new Set(map.map(x => x.d)).size >= 5);
    const code = (h, u) => LM.sign(LM.content(h, /\/products\//.test(u), false, LM.isPlace(u))), moved = [], stuck = [];
    const into = (h, x) => { const i = h.search(/<\/main>|<footer\b/i); return h.slice(0, i) + x + h.slice(i); };   /* the homepage has no <main> */
    ['/', '/shop/', '/t-shirts/', '/camping/', '/locations/liwa/', '/trail/hikes/wadi-shees/', '/corporate-gifts/', '/products/sand-polo/', '/products/liwa-falcon-hoodie-oversized/'].forEach(e => ['', '/ar'].forEach(l => {
      const u = l + e, h = rd(LM.fileOf(u)), c = code(h, u), same = {
        header: h.replace(/<\/header>/i, '<p>Zz new header words</p></header>').replace(/(<nav\b[^>]*>)/i, '$1<a href="/zz/">Zz new menu words</a>'),
        footer: h.replace(/<\/footer>/i, '<p>Zz new footer words</p></footer>'),
        script: h.replace(/<\/body>/i, '<script>var zz="Zz new words"</script></body>').replace(/<\/head>/i, '<script src="/assets/zz.js"></script><style>.zz{color:#111A1F}</style></head>'),
        markup: h.replace(/<main\b/i, '<main data-zz="1"').replace(/\.webp"/g, '.webp?v=99"'),
        shared: into(h, '<section class="reviews"><p>Zz new review</p></section><section class="news"><p>Zz new offer</p></section><p class="ss-promise1">Zz delivery</p><span class="soldout">Zz sold out</span>'),
        stock: h.replace(/schema\.org\/InStock/g, 'schema.org/OutOfStock').replace(/"reviewCount":\s*"?\d+"?/g, '"reviewCount":999')
      }, other = {
        copy: into(h, '<p>Zz new words</p>'),
        price: into(h, '<p>AED 777</p>'),
        photo: into(h, '<img src="/assets/zz-worn-720.webp" alt="">'),
        title: h.replace(/<title>/i, '<title>Zz ')
      };
      if (/\/products\//.test(u)) other.data = h.replace(/"price":\s*"?[\d.]+"?/, '"price":"777"');
      Object.keys(same).forEach(k => { if (same[k] !== h && code(same[k], u) !== c) moved.push(k + ' ' + u); });
      ['header', 'footer', 'script', 'shared'].forEach(k => { if (same[k] === h) moved.push(k + ' not tried ' + u); });
      Object.keys(other).forEach(k => { if (code(other[k], u) === c) stuck.push(k + ' ' + u); });
    }));
    check('r207: header, menu, footer, script, style, review, stock and shared-block changes leave the date alone, EN and AR', !moved.length, moved.slice(0, 6).join(', '));
    check('r207: a change of copy, price, photo, title or product data moves it, EN and AR', !stuck.length, stuck.slice(0, 6).join(', '));
    /* a new piece on a place page (Faheem, 29 Dec 2026): its own text or photo counts, its price line and the short links to it do not */
    const pp = ['', '/ar'].map(l => { const u = l + '/locations/liwa/', h = rd(LM.fileOf(u)), c = code(h, u), sec = (t, p) => `<section class="spb" id="piece-new" data-match="own"><a class="spb-f"><img src="/assets/preorder/${p}-720.webp" alt=""></a><div><h2>${t}</h2><p class="spb-p">AED 777</p></div></section>`;
      return code(into(h, sec('Zz Hoodie', 'ph-lfal-09-worn-back-dune')), u) !== c && code(into(h, sec('Liwa Falcon Hoodie', 'ph-zz-01')), u) !== c && code(h.replace(/<section class="spb" id="piece-new"[\s\S]*?<\/section>/, ''), u) !== c && code(into(h, '<p class="spb-p">AED 777</p><aside class="minitee"><b>Zz piece</b></aside><section class="lg-wear"><p>Zz piece</p></section>'), u) === c; });
    check('r207: a new piece with its own text or photo moves the date of a place page, EN and AR', pp.every(Boolean) && has('/locations/liwa/', /^Liwa Falcon Hoodie$/) && has('/ar/locations/liwa/', /photo: ph-lfal-09/), pp.join());
    const s = { h: 'a', d: '2026-10-01' };
    check('r207: same content keeps its date; new content gets today; undone before the commit goes back; Vercel uses the saved dates', LM.dateFor('a', s, s, '2027-01-01') === '2026-10-01' && LM.dateFor('b', s, s, '2027-01-01') === '2027-01-01' && LM.dateFor('b', undefined, undefined, '2027-01-01') === '2027-01-01' && LM.dateFor('a', { h: 'b', d: '2027-01-01' }, s, '2027-01-02') === '2026-10-01' && LM.dateFor('b', { h: 'b', d: '2027-01-01' }, s, '2027-01-02') === '2027-01-01' && LM.dateFor('b', s, null, '2027-01-01', true) === '2026-10-01');
    check('r207: the dates are set after every other step of the build', /require\('\.\/lastmod\.js'\)\.run\(ROOT\);\s*$/.test(rd('build.js')));
  })();
  /* r208 (29 Dec 2026, Faheem): found for "local t shirt brand", "what to wear on a desert safari" and "custom t shirts Dubai" */
  (function () {
    const rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), RG = require('./range.js'), SW = require('./safari-wear.js'), CP = require('./corporate-page.js'), Q = require('./assets/sahra-quote.js'), PO = require('./preorder-page.js');
    const un = x => String(x).replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&middot;/g, '·'), one = x => x.replace(/\s+/g, ' ').trim();
    const pg = {}; ['t-shirts', 'about', 'what-to-wear-desert-safari', 'custom-t-shirts', 'gifts', 'hoodies', 'activewear'].forEach(p => ['', 'ar/'].forEach(l => { pg[l + p] = rd(l + p + '/index.html'); }));
    const title = h => un(/<title>([^<]*)<\/title>/.exec(h)[1]), desc = h => un(/<meta name="description" content="([^"]*)"/.exec(h)[1]), h1 = h => one(un(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(h)[1].replace(/<[^>]+>/g, '')));
    const body = h => { const a = h.indexOf('<section class="ho'), i = a < 0 ? h.indexOf('<h1') : a; return h.slice(i, h.lastIndexOf('</main>')).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<!--[\s\S]*?-->/g, ''); }, txt = h => one(un(body(h).replace(/<[^>]+>/g, ' ')));
    const ld = h => { const o = []; for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { const j = JSON.parse(m[1]); o.push(...(Array.isArray(j) ? j : [j])); } return o; }, faq = h => (ld(h).find(x => x['@type'] === 'FAQPage') || { mainEntity: [] }).mainEntity.map(q => [un(q.name), un(q.acceptedAnswer.text)]);
    const heads = { 't-shirts': ['T-Shirts in Dubai by a Local UAE Brand | Sahra & Beyond', 'Graphic T-Shirts by a Local UAE Brand', 'Graphic t-shirts from a local UAE brand, drawn from real places in the Emirates. AED 139 to AED 199, Regular to Super Oversized. Next-day delivery in Dubai.'],
      'what-to-wear-desert-safari': ['What to Wear on a Desert Safari in Dubai: Outfit Ideas', 'What to wear on a desert safari in Dubai', 'Desert safari outfits for men, women and children: light layers, closed shoes and a hoodie for after sunset. What to wear in Dubai\'s desert, by season.'],
      'custom-t-shirts': ['Custom T-Shirts Dubai & UAE for Teams, from 50 Pieces', 'Custom T-shirts for your team, from 50 pieces', 'Custom t-shirts, polos and hoodies for teams, runs and events in the UAE. We design them with you, printed or embroidered. From 50 pieces, in about 3 weeks.'] };
    Object.keys(heads).forEach(p => check('r208: /' + p + '/: title, H1 and description as approved', title(pg[p]) === heads[p][0] && h1(pg[p]) === heads[p][1] && desc(pg[p]) === heads[p][2], [title(pg[p]), h1(pg[p]), desc(pg[p])].join(' | ')));
    check('r208: Arabic titles and H1s: علامة إماراتية محلية, ماذا ترتدي في رحلة سفاري الصحراء, هودي, ملابس رياضية', [[title, h1]].every(([a, b]) => [a, b].every(f => /علامة إماراتية محلية/.test(f(pg['ar/t-shirts'])) && /ماذا ترتدي في رحلة سفاري الصحراء/.test(f(pg['ar/what-to-wear-desert-safari'])) && /بتصميم خاص/.test(f(pg['ar/custom-t-shirts'])) && /(^|\s)هودي(\s|$|:)/.test(f(pg['ar/hoodies'])) && /ملابس رياضية/.test(f(pg['ar/activewear'])))));
    check('r208: Arabic titles carry no shadda, up to 60 characters, with a description of 70 to 160', Object.keys(heads).every(p => !/\u0651/.test(title(pg['ar/' + p])) && title(pg['ar/' + p]).length <= 60 && desc(pg['ar/' + p]).length >= 70 && desc(pg['ar/' + p]).length <= 160), Object.keys(heads).map(p => title(pg['ar/' + p]).length + '/' + desc(pg['ar/' + p]).length).join(' '));
    check('r208: one H1, both hreflangs, indexable, on the two new pages, EN and AR', ['what-to-wear-desert-safari', 'custom-t-shirts'].every(p => ['', 'ar/'].every(l => { const h = pg[l + p]; return (h.match(/<h1[\s>]/g) || []).length === 1 && h.includes('hreflang="ar" href="https://www.sahraandbeyond.ae/ar/' + p + '/"') && h.includes('hreflang="en" href="https://www.sahraandbeyond.ae/' + p + '/"') && !/content="noindex/.test(h); })));
    /* the count and the prices, worked out here from the source files and not through range.js */
    const src = fs.readdirSync(path.join(__dirname, 'content/products')).filter(f => /\.json$/.test(f)).map(f => JSON.parse(rd('content/products/' + f))).filter(p => p.garment !== 'polo'), nu = PO.products().filter(p => PO.onSale(p) && PO.isTee(p)), strip = n => un(n).replace(/\s*(\u2014|,).*$/, '');
    const N = new Set(src.map(p => strip(p.name)).concat(nu.map(p => strip(p.plain || p.name)))).size, pr = src.concat(nu).map(p => Number(p.price)), lo = Math.min(...pr), hi = Math.max(...pr);
    const first = `Sahra & Beyond is a local T-shirt brand from the UAE. We make ${N} UAE-inspired cotton T-shirt designs, each drawn from a real place or a mark of our own, from AED ${lo} to AED ${hi}. Sizes S to XL. Free delivery in the UAE on orders of AED 100 or more, the next working day if you order by 2 pm.`;
    const under = h => one(un((/<\/section>\s*<p class="ho-u">([\s\S]*?)<\/p>/.exec(h) || ['', ''])[1])), au = under(pg['ar/t-shirts']);
    check('r208: /t-shirts/: the first lines sit directly under the opener, above the products; count and prices match the products', under(pg['t-shirts']) === first && pg['t-shirts'].indexOf('class="ho-u"') < pg['t-shirts'].indexOf('class="sp-card') === (pg['t-shirts'].indexOf('class="sp-card') > 0) && desc(pg['t-shirts']).includes(`AED ${lo} to AED ${hi}`), under(pg['t-shirts']));
    check('r208: the same count and prices in Arabic', au.startsWith('صحراء وما بعدها علامة إماراتية محلية للتيشيرتات. لدينا ' + N + ' تصاميم') && au.includes(`من ${lo} إلى ${hi} درهمًا`) && desc(pg['ar/t-shirts']).includes(`من ${lo} إلى ${hi} درهمًا`), au);
    const tt = txt(pg['t-shirts']);
    check('r208: /t-shirts/: four fits, five Sahel tees with Al Qudra Lakes, no Christmas gifts card', !/both a Regular and an Oversized|adds four tees|comes in Regular and Oversized/.test(tt) && /adds five tees/.test(tt) && /Al Qudra Lakes Tee, drawn from/.test(tt) && /There are four fits: Regular, Relaxed, Oversized and Super Oversized/.test(tt) && ['', 'ar/'].every(l => !/christmas-gifts/.test(body(pg[l + 't-shirts']).replace(/<footer[\s\S]*/, ''))));
    const has = (h, q, a) => faq(h).some(x => x[0] === q && x[1] === a) && txt(h).includes(q) && txt(h).includes(a);
    check('r208: /t-shirts/ answers "local T-shirt brands" and "made in the UAE?", on the page and in its FAQ data', has(pg['t-shirts'], 'Which local T-shirt brands are there in the UAE?', 'Sahra & Beyond is one. We are a UAE brand, and most designs are drawn from a place in the Emirates, such as Al Quaa, Liwa or Khor Fakkan.') && has(pg['t-shirts'], 'Are your T-shirts made in the UAE?', 'They are designed in the UAE and made in Pakistan.') && has(pg['ar/t-shirts'], 'هل تُصنع تيشيرتاتكم في الإمارات؟', 'صُمّمت في الإمارات وصُنعت في باكستان.'));
    /* r210 (29 Dec 2026, Faheem): found for "uae inspired clothing", "uae themed clothes" and "dubai inspired t shirts" */
    const sh = rd('shop/index.html'), ash = rd('ar/shop/index.html'), du = rd('dubai/index.html'), adu = rd('ar/dubai/index.html');
    check('r210: /shop/: the UAE-inspired line under the H1 and the description, with the lowest tee price from the products, EN and AR', new RegExp('</h1><p class="ho-d">UAE-inspired clothes: T-shirts, polos, hoodies and running wear. Most designs carry a place.</p>').test(sh) && desc(sh) === `UAE-inspired graphic T-shirts, polos, hoodies and running wear, designed in the UAE. Tees from AED ${lo}. Next-day UAE delivery; pay by card, Apple Pay or Tabby.` && new RegExp('</h1><p class="ho-d">ملابس مستوحاة من الإمارات: تيشيرتات وبولو وهوديات وملابس جري. معظم التصاميم تحمل مكانًا.</p>').test(ash) && desc(ash) === `تيشيرتات برسومات وبولو وهوديات وملابس جري مستوحاة من الإمارات بتصميم إماراتي. تيشيرتات من ${lo} درهمًا. توصيل في اليوم التالي. ادفع بالبطاقة أو Apple Pay أو تابي.` && desc(ash).length <= 160, desc(sh) + ' | ' + desc(ash));
    check('r210: /t-shirts/: "UAE-inspired" in the first lines and the UAE-themed question, on the page and in its FAQ data, EN and AR', /مستوحاة من الإمارات/.test(au) && has(pg['t-shirts'], 'Where can I buy UAE-themed clothes?', 'Here, online. Our T-shirts, polos and hoodies are inspired by the UAE, and most designs are drawn from a real place, such as Liwa, Khor Fakkan or Al Qudra Lakes.') && has(pg['ar/t-shirts'], 'أين أشتري ملابس مستوحاة من الإمارات؟', 'من هنا، عبر الإنترنت. تيشيرتاتنا وقمصان البولو والهوديات مستوحاة من الإمارات، ومعظم التصاميم مأخوذة من أماكن حقيقية، مثل ليوا أو خورفكان أو بحيرات القدرة.'));
    check('r210, r218: the line under the /shop/ H1 is still in the page and shows below the products on phones, EN and AR', [sh, ash].every(h => /\.ho-d\.is-low\{/.test(h) && /<p class="ho-d">/.test(h)));
    check('r210: /dubai/: the Dubai-inspired line under the H1, EN and AR', new RegExp('</h1>\\s*<p[^>]*>Dubai-inspired designs from Al Qudra Lakes, Ras Al Khor and Dubai Creek at night, designed in the UAE</p>').test(du) && new RegExp('</h1>\\s*<p[^>]*>تصاميم مستوحاة من دبي: بحيرات القدرة ورأس الخور وخور دبي ليلًا، بتصميم إماراتي</p>').test(adu));
    check('r210: the titles and H1s of the three pages are unchanged', title(sh) === 'Shop UAE T-Shirts, Polos & Hoodies | Sahra & Beyond' && h1(sh) === 'UAE graphic t-shirts, drawn from real places' && title(du) === 'Dubai T-Shirts, Hoodies & Polos: Designs from Real Places' && h1(du) === 'Dubai T-Shirts & Hoodies', [title(sh), h1(sh), title(du), h1(du)].join(' | '));
    /* r211 (30 Dec 2026, Faheem): at 360 px the /dubai/ H1 broke as "DUBAI T-" / "SHIRTS"; the word stays whole */
    check('r211: "T-Shirts" stays on one line in the /dubai/ H1, EN and AR', du.includes('<h1>Dubai <span style="white-space:nowrap">T-Shirts</span> &amp; Hoodies</h1>') && adu.includes('<h1><span style="white-space:nowrap">تيشيرتات</span> وهوديات دبي</h1>'));
    /* r212 (30 Dec 2026, Faheem): the same break on /fabric/ and /feed/, and the /policies.html footer links that widened the page on a phone */
    const H23 = h => [...h.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/g)].map(m => m[1].replace(/<span style="white-space:nowrap">[^<]*<\/span>/g, '').replace(/<[^>]+>/g, ''));
    check('r212: "T-shirt" never breaks at its hyphen in the /fabric/ weight heading and the /feed/ captions', rd('fabric/index.html').includes('<h2>Every <span style="white-space:nowrap">t-shirt</span> weight, compared</h2>') && !H23(rd('feed/index.html')).some(x => /T-shirt/i.test(x)) && /<h3 class="ig-label">/.test(rd('feed/index.html')));
    check('r212: the /policies.html footer links wrap on a phone, EN and AR', ['policies.html', 'ar/policies.html'].every(f => /\.ftr a\{[^}]*display:inline-block\}/.test(rd(f))));
    check('r214: /feed/ caption size follows the card width on phones, so long words never split (English only)', rd('feed/index.html').includes('@media(max-width:440px){html:not([dir="rtl"]) .ig-grid .ig-label{font-size:min(17px,calc(5vw - 4.8px))}}') && /<html[^>]*dir="rtl"/.test(rd('ar/feed/index.html')));
    /* r216 (30 Dec 2026, Faheem): the words people search for: outfit, attire, personalised, T-shirt printing, giveaways,
       promotional gifts, farewell gift, Dubai-themed, Dubai hoodie, sportswear. H1s and addresses stay as they were. */
    (function () {
      const p6 = {}; ['what-to-wear-desert-safari', 'custom-t-shirts', 'corporate-gifts', 'gifts', 'dubai', 'activewear'].forEach(p => ['', 'ar/'].forEach(l => { p6[l + p] = rd(l + p + '/index.html'); }));
      const hoodie = PO.products().filter(p => /^ras-al-khor-hoodie/.test(p.handle)), hp = hoodie[0].price, h2s = h => [...body(h).matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map(m => un(m[1]));
      const QA = {
        'what-to-wear-desert-safari': ["Is there a dress code for a desert safari?", "Usually not, but check with your tour company. The best attire is light and loose. Covered shoulders and knees help with sun and sand.", "ما هي قواعد اللباس في رحلة سفاري الصحراء؟", "لا توجد قواعد محددة في الغالب، لكن اسأل الشركة المنظّمة لرحلتك. أفضل لباس هو الخفيف والواسع. وتغطية الكتفين والركبتين تحميك من الشمس والرمل."],
        'custom-t-shirts': ["Do you do T-shirt printing for companies in Dubai?", "Yes, as part of a full order. We design, make and print the T-shirts for you, from 50 pieces, and deliver anywhere in the UAE. We do not print single shirts.", "هل تقدمون خدمة طباعة تيشيرتات للشركات في دبي؟", "نعم، ضمن طلب كامل. نصمم التيشيرتات وننتجها ونطبعها لكم، من 50 قطعة، ونوصلها إلى أي مكان في الإمارات. لا نطبع القطع المفردة."],
        'corporate-gifts': ["Do you make promotional gifts and event giveaways?", "Yes. Choose tees, polos or hoodies from stock, from 10 pieces, or have your own design with your logo, from 50 pieces.", "هل تقدمون هدايا ترويجية وتوزيعات للفعاليات؟", "نعم. اختاروا تيشيرتات أو بولو أو هوديات من المخزون، من 10 قطع، أو اطلبوا تصميمًا خاصًا بكم عليه شعاركم، من 50 قطعة."],
        'dubai': ["Do you have a Dubai hoodie?", `Yes. The Ras Al Khor Flamingo Hoodie has flamingos at dusk in the Ras Al Khor Wildlife Sanctuary. It is AED ${hp}, in Oversized and Super Oversized.`, "هل لديكم هودي دبي؟", `نعم. هودي فلامنغو رأس الخور عليه طيور الفلامنغو عند الغسق في محمية رأس الخور للحياة البرية. سعره ${hp} درهمًا، بقصة أوفرسايز وسوبر أوفرسايز.`]
      };
      Object.keys(QA).forEach(p => check('r216: /' + p + '/: the new question is on the page and in its FAQ data, EN and AR', has(p6[p], QA[p][0], QA[p][1]) && has(p6['ar/' + p], QA[p][2], QA[p][3])));
      check('r216: the Dubai hoodie answer matches the product: one price, Oversized and Super Oversized', hoodie.length === 2 && hoodie.every(p => p.price === hp) && hoodie.map(p => p.fit).sort().join() === 'Oversized,Super Oversized');
      const H = { 'what-to-wear-desert-safari': [['Outfits for men', 'Outfits for women', 'Outfits for children'], ['إطلالات للرجال', 'إطلالات للنساء', 'إطلالات للأطفال'], ['For men', 'For women', 'For children']], 'custom-t-shirts': [['T-shirt printing'], ['طباعة تيشيرتات'], ['Print']], 'gifts': [['A farewell gift for someone moving away'], ['هدية وداع لمن يغادر الإمارات'], ['A leaving gift for someone moving away']] };
      Object.keys(H).forEach(p => check('r216: /' + p + '/: the new headings, and none of the old ones, EN and AR', H[p][0].every(x => h2s(p6[p]).includes(x)) && H[p][1].every(x => h2s(p6['ar/' + p]).includes(x)) && !H[p][2].some(x => h2s(p6[p]).includes(x)), h2s(p6[p]).join(' | ')));
      const line = { 'custom-t-shirts': ['We design and make custom T-shirts, polos and hoodies, personalised with your logo or artwork, for companies, clubs and events in the UAE, from 50 pieces. They are ready to send 3 weeks', 'نصمم وننتج تيشيرتات مخصصة وبولو وهوديات بشعاركم أو رسمتكم'], 'corporate-gifts': [CP.T.lede, 'هدايا شركات وتوزيعات يرتديها فريقكم'], 'dubai': ['Here. Our Dubai-themed pieces are drawn from Al Qudra Lakes', 'قطعنا المستوحاة من دبي'], 'activewear': ['Sahra Trail is the activewear and sportswear line of Sahra & Beyond, a clothing brand based in the UAE.', 'خط الملابس الرياضية'] };
      Object.keys(line).forEach(p => check('r216: /' + p + '/: the new line, EN and AR', txt(p6[p]).includes(line[p][0]) && txt(p6['ar/' + p]).includes(line[p][1])));
      check('r216: "sportswear" is in one place on /activewear/, not in the question', (txt(p6.activewear).match(/sportswear/gi) || []).length === 1 && !faq(p6.activewear).some(x => /sportswear/i.test(x.join(' '))));
      check('r216: /gifts/: the farewell section ends with the colleague line and the leaving gift question stays, EN and AR', /moving away<\/h2>[\s\S]*?<p>It works as a farewell gift for a colleague too\. Mark the order as a gift and we add a card with your message\.<\/p>\s*<\/div><\/details>/.test(p6.gifts) && /<p>وتصلح أيضًا هدية وداع لزميل في العمل\. حدّد الطلب كهدية ونضيف بطاقة برسالتك\.<\/p>\s*<\/div><\/details>/.test(p6['ar/gifts']) && faq(p6.gifts).some(x => x[0] === 'What is a good leaving gift for an expat in the UAE?'));
      check('r216: Arabic titles and the safari description carry the search words', /إطلالات/.test(title(p6['ar/what-to-wear-desert-safari'])) && /ملابس رحلة السفاري/.test(desc(p6['ar/what-to-wear-desert-safari'])) && /توزيعات/.test(title(p6['ar/corporate-gifts'])));
      check('r216: the H1s are unchanged', JSON.stringify(['what-to-wear-desert-safari', 'custom-t-shirts', 'corporate-gifts', 'gifts', 'dubai', 'activewear'].map(p => h1(p6[p]))) === "[\"What to wear on a desert safari in Dubai\",\"Custom T-shirts for your team, from 50 pieces\",\"Corporate gifts from real UAE places\",\"UAE Gifts and Souvenirs from Real Places\",\"Dubai T-Shirts & Hoodies\",\"Activewear, designed in the UAE\"]");
    })();
    const home = rd('index.html'), hq = 'Is Sahra & Beyond a local brand?', ha = 'Yes. We are a UAE clothing brand. Every piece is designed here and most are drawn from a real place in the Emirates.';
    check('r208: homepage FAQ: the local brand question, on the page and in its FAQ data if it has any, EN and AR', un(home).includes('<summary>' + hq + '</summary><p>' + ha + '</p>') && (!faq(home).length || faq(home).some(x => x[0] === hq && x[1] === ha)) && rd('ar/index.html').includes('هل صحراء وما بعدها علامة محلية؟'));
    const at = txt(pg.about), names = [RG.tees(), RG.polos(), RG.hoodies(), RG.trail()];
    check('r208: /about/ opens with the local brand line and lists the whole current range, EN and AR', /<p class="lede ab-copy c3">Sahra &amp; Beyond is a local, homegrown clothing brand from the UAE\. /.test(pg.about) && /<p class="lede ab-copy c3">صحراء وما بعدها علامة إماراتية محلية للملابس\. /.test(pg['ar/about']) && names.every(l => l.length && l.every(d => at.includes(d.name))) && names[0].length === N && ['/t-shirts/', '/polos/', '/hoodies/', '/activewear/'].every(u => body(pg.about).includes('href="' + u + '"')) && !/Three landscapes, three designs|two fits|mark on every chest/.test(at) && !/every piece in the range carries stitching/.test(tt) && /Regular, Relaxed, Oversized and Super Oversized/.test(at));
    const w = 'what-to-wear-desert-safari', wt = txt(pg[w]), H2 = h => [...body(h).matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map(m => un(m[1]));
    check('r208: the safari page starts with the answer, then the approved sections in order', body(pg[w]).indexOf('<p class="sw-a">' + SW.T.answer) > 0 && body(pg[w]).indexOf('class="sw-a"') < body(pg[w]).indexOf('<h2') && ['Outfits for men', 'Outfits for women', 'Outfits for children', 'Winter evenings (November to March)', 'Summer', 'Shoes', 'What to bring', 'What to leave at home', 'Camping overnight', 'Questions'].map(x => H2(pg[w]).indexOf(x)).every((n, i, a) => n >= 0 && (!i || n > a[i - 1])), H2(pg[w]).join(' | '));
    const STK = JSON.parse(rd('content/stock.json')), inS = h => { const x = (STK.stock || {})[h]; return !x || Object.keys(x).some(k => x[k]); }, links = h => [...new Set([...body(h).matchAll(/href="\/(?:ar\/)?products\/([^/"]+)\//g)].map(m => m[1]))];
    const want = ['empty-quarter-regular', 'al-quaa-galaxy-regular', 'hajar-mountains-regular', 'liwa-falcon-hoodie-oversized'], rowOf = out => SW.row(h => !out.includes(h), true), dz = l => l.map(h => h.replace(/-(regular|oversized)$/, '')).join();
    check('r208, r221: the safari row: four different designs in stock, the same in EN and AR', links(pg[w]).join() === links(pg['ar/' + w]).join() && dz(links(pg[w])) === dz(SW.row(inS, true)) && links(pg[w]).length === 4 && links(pg[w]).every(inS), links(pg[w]).join(' '));
    check('r208, r221: a design sold out in both fits gives its place to the polo, so the row stays even; one fit sold out changes nothing', rowOf([]).join() === want.join() && rowOf([want[0]]).join() === want.join() && want.slice(0, 3).every(x => { const l = rowOf([x, x.replace('regular', 'oversized')]); return l.length === 4 && !l.includes(x) && l.includes('sand-polo'); }) && rowOf(['sand-polo', want[0], 'empty-quarter-oversized']).length % 2 === 0);
    const fw = h => /<h2>(?:Outfits for women|إطلالات للنساء)<\/h2>([\s\S]*?)<\/section>/.exec(h)[1];
    check('r208: "Outfits for women" has a photo from the lake shoot, and its alt text says so, EN and AR', /src="\/shirts\/alquaa-lake-back-her\.webp" alt="[^"]*by a lake[^"]*"/.test(fw(pg[w])) && !/alt="[^"]*dune/i.test(fw(pg[w])) && /alquaa-lake-back-her\.webp" alt="[^"]*بحيرة/.test(fw(pg['ar/' + w])));
    check('r208: scarves: tucked in when you ride, and only skirts under what to leave at home', wt.includes('A scarf for blowing sand, tucked in when you ride') && wt.includes('Long loose skirts, which can catch on quad bikes and camels') && !/skirts or scarves/.test(wt));
    /* Faheem, 29 Dec 2026: Shams, the polos and Sahra Trail are not drawn from a place, so no line may say that everything is */
    const ALLP = /\b(every|each)( of our)?( sahra (&|and) beyond)? (design|piece|tee|t-shirt|shirt|polo|hoodie)s? [^.?!]{0,60}\b(place|somewhere|pin on|location)\b|t-shirts are each based|(?<!most of )our tees are drawn from/i, ARP = /(كل|لكل) (قطعة|تصميم|تيشيرت)[^.؟]{0,60}(مكان|موقع)|(?<!معظم )تيشيرتاتنا مستوحاة/, liars = [];
    const walk = d => fs.readdirSync(path.join(__dirname, d), { withFileTypes: true }).forEach(e => { if (/^(node_modules|_drafts|classic|\.git|\.vercel)$/.test(e.name)) return; const f = path.join(d, e.name); if (e.isDirectory()) return walk(f); if (e.name !== 'index.html') return;
      const h = un(rd(f).replace(/<style[\s\S]*?<\/style>|<script(?! type="application\/ld)[\s\S]*?<\/script>|<!--[\s\S]*?-->/g, '\n').replace(/<\/?(a|b|em|span|strong|i)\b[^>]*>/g, '').replace(/<[^>]+>/g, '\n')).replace(/Every piece is designed here and most|كل قطعة مصممة هنا، ومعظمها/g, ''), m = ALLP.exec(h) || ARP.exec(h); if (m) liars.push(f + ': ' + m[0].slice(0, 90)); });
    walk('.');
    check('r208: no page says that every piece or design is drawn from a place, EN and AR', !liars.length && !ALLP.test(rd('assets/sahra-cart.js')) && !ARP.test(rd('assets/sahra-cart.js')) && /Most of our T-shirts are based on a real location/.test(txt(pg.gifts)), liars.slice(0, 5).join(' | '));
    check('r208: the homepage names the four fits, with the size guide link, EN and AR', rd('index.html').includes('<p>The tees and hoodies are cut unisex, in sizes S to XL. The fits are Regular, Relaxed, Oversized and Super Oversized, and each product page shows the fits that design comes in. The Sahra Polo, the Sahel Polo and the Sahra Trail running pieces are cut for men. The <a href="/size-guide/">size guide</a> has the measurements.</p>') && /القصات هي عادية ومريحة وأوفرسايز وسوبر أوفرسايز[\s\S]{0,260}<a href="\/ar\/size-guide\/">/.test(rd('ar/index.html')));
    check('r208: the custom page says how running tees are made, EN and AR', txt(pg['custom-t-shirts']).includes('On running tees, the pattern is dyed into the fabric rather than printed on top.') && rd('ar/custom-t-shirts/index.html').includes('أما في تيشيرتات الجري، فالنقشة مصبوغة في القماش نفسه، لا مطبوعة فوقه.'));
    check('r208: the safari page: we make clothes, not trips; no temperatures or laws; no photo said to be taken in Liwa', /We make clothes, not trips\./.test(wt) && !/\u00b0|\bdegrees\b|\bcelsius\b|\blaws?\b|illegal|\bfined\b|dress code|must (wear|cover)/i.test(wt.replace('Is there a dress code for a desert safari?', '')) /* r216: that one question is Faheem's; the words stay out of the rest */ && [...body(pg[w]).matchAll(/alt="([^"]*)"/g)].every(m => !/in Liwa|at Liwa|Liwa dunes/i.test(m[1])));
    ['what-to-wear-desert-safari', 'custom-t-shirts'].forEach(p => check('r208: /' + p + '/: every question on the page is in its FAQ data, EN and AR', ['', 'ar/'].every(l => { const f = faq(pg[l + p]), t = txt(pg[l + p]); return f.length === (p[0] === 'w' ? 5 : 6) && (body(pg[l + p]).match(/<details/g) || []).length === f.length && f.every(x => t.includes(x[0]) && t.includes(x[1])); })));
    check('r208: the safari page is linked from the safari and camping guides, Liwa, the Empty Quarter and hoodies, EN and AR', ['desert-safari', 'camping', 'locations/liwa', 'locations/empty-quarter', 'hoodies'].every(p => ['', 'ar/'].every(l => { const h = rd(l + p + '/index.html'); return (h.match(new RegExp('class="sw-link"[^>]*>[^<]*<a href="/' + l + w + '/"', 'g')) || []).length === 1; })));
    const c = 'custom-t-shirts', ct = txt(pg[c]);
    check('r208: the custom page: first lines, the four company steps, stock under 50, price line', body(pg[c]).indexOf(CP.C.first) > 0 && body(pg[c]).indexOf(CP.C.first) < body(pg[c]).indexOf('<h2') && ['', 'ar/'].every(l => { const how = h => /<section class="cg cg-n"><h2>[^<]*<\/h2><ol[\s\S]*?<\/section>/.exec(h) || /<section class="cg cg-n"><h2>[\s\S]*?<\/section>/.exec(h); return how(pg[l + c]) && how(pg[l + c])[0] === how(rd(l + 'corporate-gifts/index.html'))[0] && new RegExp('cg-few">[^<]*<a href="/' + l + 'corporate-gifts/"').test(pg[l + c]); }) && ct.includes('Priced for your order. We send a written quote first.') && ['T-shirts', 'Polos', 'Hoodies', 'Running tees', 'T-shirt printing', 'Embroidery'].every(x => ct.includes(x)));
    check('r208: "Our own design" is already chosen there and "Not sure yet" on the company page, EN and AR', ['', 'ar/'].every(l => /value="custom" checked/.test(pg[l + c]) && (pg[l + c].match(/name="cgNeed"[^>]* checked/g) || []).length === 1 && /value="unsure" checked/.test(rd(l + 'corporate-gifts/index.html'))));
    check('r208: company_quote names the page with one of two fixed words', ['/custom-t-shirts/', '/ar/custom-t-shirts/'].every(p => Q.event('email', {}, p).page === 'custom-t-shirts') && ['/corporate-gifts/', '/ar/corporate-gifts/', '/zz-typed/', undefined].every(p => Q.event('email', {}, p).page === 'corporate-gifts'));
    check('r208: the custom page is linked from corporate gifts, polos, t-shirts and the footer beside Company orders; no welcome-code sheet on it', ['', 'ar/'].every(l => ['corporate-gifts', 'polos', 't-shirts'].every(p => body(rd(l + p + '/index.html')).includes('href="/' + l + c + '/"')) && new RegExp('href="/' + l + 'corporate-gifts/"[^>]*>[^<]*</a>[^<]*<a href="/' + l + c + '/"').test(pg[l + 'about'])) && /SKIP_SHEET = [^\n]*custom-t-shirts/.test(rd('assets/sahra-welcome.js')));
    const gt = txt(pg.gifts), bd = h => (/<section class="bday"[\s\S]*?<\/section>/.exec(h) || [''])[0], bl = [...bd(pg.gifts).matchAll(/href="\/products\/([^/"]+)\/"[\s\S]*?>AED (\d+)</g)].map(m => [m[1], m[2]]);
    check('r208: /gifts/: birthday gifts for him and her, every piece in stock at its own price, EN and AR', /Birthday gifts for him and her/.test(bd(pg.gifts)) && /هدايا عيد ميلاد له ولها/.test(bd(pg['ar/gifts'])) && bl.length >= 2 && bl.every(([hh, a]) => { const p = PO.products().find(x => x.handle === hh); return p && PO.onSale(p) && String(p.price) === a && JSON.stringify(STK).includes(hh); }), bl.join(' '));
    check('r208: /gifts/ answers the souvenir shop and pasalubong questions, with the lowest tee price', has(pg.gifts, "Is there a souvenir shop in Dubai that isn't touristy?", 'We are online only. Most of our designs are drawn from a real UAE place, and orders placed by 2 pm arrive the next working day.') && has(pg.gifts, 'What is a good pasalubong from Dubai?', `A tee from a place you visited packs flat and gets worn. Tees start at AED ${lo}.`) && faq(pg['ar/gifts']).some(x => x[1].includes(`من ${lo} درهمًا`)));
    const every = ['t-shirts', 'about', w, c, 'gifts'];
    check('r208: no banned words on the five pages, EN and AR', every.every(p => { const t = txt(pg[p]), a = txt(pg['ar/' + p]); return !/!|\bGSM\b|based in Dubai|shop in Dubai(?! that isn't)|cash on delivery|UAE-made|locally made|made locally|made in the Emirates|\bCOD\b/i.test(t.replace(/There is no cash on delivery|no cash on delivery/gi, '')) && !/(?<!T-shirts )made in the UAE/i.test(t) && !/!|غرامًا|الدفع عند الاستلام/.test(a.replace(/لا يوجد الدفع عند الاستلام/g, '')); }));
    /* the product cards' own names and labels are left out: they are the same on every page of the site */
    const nog = h => body(h).replace(/<h2>(From our range|من مجموعتنا)<\/h2>[\s\S]*?(?=<aside|<div class="not-op|<p class="not-op|<section class="guide-sec")/, '');
    check('r208: no em dash, italics, countdown or "next-day" in the text of the new pages, EN and AR', [w, c].every(p => ['', 'ar/'].every(l => { const x = nog(pg[l + p]); return (p === c || !/data-handle=/.test(x)) && !/\u2014|&mdash;|next-day|countdown/i.test(x) && !/<(em|i)[\s>]|font-style:\s*italic/.test(x); })) && !/next-day/i.test(tt));
    check('r208: both new pages are in the sitemap, search and llms.txt', [w, c].every(p => ['', 'ar/'].every(l => rd('sitemap.xml').includes('<loc>https://www.sahraandbeyond.ae/' + l + p + '/</loc>')) && JSON.parse(rd('search-index.json')).some(x => x.u === '/' + p + '/' && x.ua === '/ar/' + p + '/') && rd('llms.txt').includes('/' + p + '/')));
  })();
  /* r182 (7 Dec 2026, handoff checkout-event-and-advanced-matching): Meta InitiateCheckout comes only from Shopify's channel;
     manual advanced matching keeps SHA-256 hashes only; the privacy policy (EN and AR) says so */
  (function () {
    const rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
    const cart = rd('assets/sahra-cart.js'), op = rd('assets/openai-pixel.js'), mp = rd('assets/meta-pixel.js'), capi = rd('api/meta-capi.js');
    check('r182: the cart no longer sends Meta InitiateCheckout, and still sends OpenAI checkout_started', !/sbMeta\('InitiateCheckout'/.test(cart) && /window\.sbOpenAIFrom\('InitiateCheckout'/.test(cart) && /window\.sbOpenAIFrom = function \(metaName, customData\)/.test(op));
    check('r182: no other script sends Meta InitiateCheckout', fs.readdirSync(path.join(__dirname, 'assets')).filter(f => /\.js$/.test(f)).every(f => !/sbMeta\(\s*'InitiateCheckout'/.test(rd('assets/' + f))));
    check('r182: sbMatch hashes in the browser and stores only hashes; the pixel starts with them', /crypto\.subtle\.digest\('SHA-256'/.test(mp) && /fresh\[key\] = hs\[i\]/.test(mp) && /var ud = umHashes\(\) \|\| \{\};/.test(mp) && /fbq\('init', PIXEL_ID, ud\)/.test(mp) && /sbMatch\.clear = function/.test(mp));
    check('r182: the CAPI relay passes on only 64-character hex for em, ph, fn, ln, ct, country', /\['em', 'ph', 'fn', 'ln', 'ct', 'country'\]\.forEach/.test(capi) && /\/\^\[a-f0-9\]\{64\}\$\/\.test\(v\)/.test(capi));
    check('r182: sign-up forms, My account and the Passport call sbMatch; both sign-outs clear it',
      /window\.sbMatch\(\{ email: email \}\)/.test(rd('assets/sahra-welcome.js')) && /window\.sbMatch\(\{email:em\}\)/.test(rd('places-page.js')) &&
      /window\.sbMatch\(\{ email: m\.email, phone: m\.phone/.test(rd('assets/sahra-account.js')) && /window\.sbMatch\.clear\(\)/.test(rd('assets/sahra-account.js')) &&
      /window\.sbMatch\(\{ email: S\.email \}\)/.test(rd('assets/sahra-passport.js')) && /window\.sbMatch\.clear\(\)/.test(rd('assets/sahra-passport.js')));
    const en = rd('policies.html'), ar = rd('ar/policies.html');
    check('r182: the privacy policy names Meta, TikTok, OpenAI and the hashed matching (EN and AR)', /Advertising and matching/.test(en) && /Hashing \(SHA-256\)/.test(en) && !/We do not use cookies for third-party advertising/.test(en) && /الإعلانات والمطابقة/.test(ar) && /SHA-256/.test(ar) && !/لا نستخدم ملفات تعريف الارتباط للإعلانات التابعة لأطراف ثالثة/.test(ar));
  })();
  /* r159 (24 Nov 2026, Meta catalogue match): product events name the numeric Shopify product ID (the catalogue's Group ID) */
  (function () {
    const mp = fs.readFileSync(path.join(__dirname, 'assets/meta-pixel.js'), 'utf8');
    const cart = fs.readFileSync(path.join(__dirname, 'assets/sahra-cart.js'), 'utf8');
    const ids = {}; (mp.match(/var PIDS = \{([\s\S]*?)\};/) || ['', ''])[1].replace(/'([a-z0-9-]+)': '(\d+)'/g, (m, h, n) => { ids[h] = n; });
    check('r159: Sahra Trail Tee maps to catalogue group 9629119217852', ids['sahra-trail-tee'] === '9629119217852' && ids['hajar-mountains-regular'] === '9498369917116');
    const miss = [];
    for (const dir of ['products', 'ar/products']) for (const d of fs.readdirSync(path.join(__dirname, dir))) {
      const f = path.join(__dirname, dir, d, 'index.html'); if (!fs.existsSync(f)) continue;
      const m = /id="ssBuy"[^>]*data-handle="([^"]+)"|data-handle="([^"]+)"[^>]*id="ssBuy"/.exec(fs.readFileSync(f, 'utf8'));
      const h = m && (m[1] || m[2]); if (h && !ids[h]) miss.push(dir + '/' + d + ' (' + h + ')');
    }
    check('r159: every product page (EN and AR) has its Shopify product ID in meta-pixel.js' + (miss.length ? ' — missing: ' + miss.join(', ') : ''), miss.length === 0);
    check('r159: ViewContent, AddToCart and InitiateCheckout send content_type product_group', /sbMeta\('ViewContent', \{\s*content_type: pid \? 'product_group'/.test(mp) && /sbMeta\('AddToCart', \{\s*content_type: pid \? 'product_group'/.test(cart) && /'InitiateCheckout'[\s\S]{0,300}content_type: 'product_group'/.test(cart));
    check('r159: keys starting with _ (the TikTok mirror\'s _tt) are never sent to Meta', /if \(_k\.charAt\(0\) === '_'\) delete cd\[_k\]/.test(mp));
  })();
  /* r158 (24 Nov 2026, brand search): one brand description everywhere, every official account, the Follow line in every footer */
  (function () {
    const lds = h => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { try { const d = JSON.parse(m[1]); return Array.isArray(d) ? d : [d]; } catch (e) { return [{ bad: 1 }]; } });
    const L = lds(page), org = L.find(x => x['@type'] === 'Organization');
    check('r158: home Organization lists Instagram, TikTok, YouTube and Facebook', !!org && ['instagram.com/sahraandbeyond.ae', 'tiktok.com/@sahraandbeyond.ae', 'youtube.com/channel/', 'facebook.com/sahraandbeyond.ae'].every(u => (org.sameAs || []).some(s => s.includes(u))));
    check('r158: home Organization names Sahra and serves Dubai, address stays Sharjah', !!org && org.alternateName.includes('Sahra') && JSON.stringify(org.areaServed).includes('Dubai') && org.address.addressLocality === 'Sharjah');
    check('r158: exactly one Sahra Trail brand on the home page (idempotent build)', L.filter(x => x['@type'] === 'Brand' && x.name === 'Sahra Trail').length === 1 && !L.some(x => x.bad));
    const ab = fs.readFileSync(path.join(__dirname, 'about/index.html'), 'utf8');
    check('r158: About carries the same Organization @id', lds(ab).some(x => x['@type'] === 'Organization' && x['@id'] === 'https://www.sahraandbeyond.ae/#organization' && (x.sameAs || []).length === 4));
    const pages = ['index.html', 'products/sand-polo/index.html', 'locations/khor-fakkan-beach/index.html', 'shop/index.html', 'ar/index.html', 'ar/products/sand-polo/index.html'];
    check('r158: the Follow line is in the footer once, on hand-made, product, place, listing and Arabic pages', pages.every(f => { const h = fs.readFileSync(path.join(__dirname, f), 'utf8'); return (h.match(/class="fg-soc"/g) || []).length === 1 && /tiktok\.com\/@sahraandbeyond\.ae/.test(h); }));
    const nd = fs.readFileSync(path.join(__dirname, 'national-day/index.html'), 'utf8');
    check('r158: National Day page leads with "UAE National Day T-Shirts"', /<title>UAE National Day T-Shirts 2026 \| Eid Al Etihad Shirts &amp; Gifts<\/title>/.test(nd) && !/\. cotton,/.test(nd));
  })();
  check('index.html canonical is the root', /<link rel="canonical" href="https:\/\/www\.sahraandbeyond\.ae\/">/.test(head));
  check('index.html does not load Lenis (native scroll drives the journey)', !/lenis/i.test(head));
  /* r195 (16 Dec 2026, Faheem: "Homepage should be simple and lead to products quickly"): the eight pieces right after the opener
     (r200: then reviews, twelve more since r201, Passport, places, FAQ). The slider, the Sahel band, the Founding ring and the Sahel and Trail rows left the homepage. */
  (function () {
    const a = page.indexOf('id="s-shopnow"'), sec = page.slice(a, page.indexOf('</section>', a));
    const hs = (sec.match(/<article class="pcard" data-handle="([^"]+)"/g) || []).map(x => x.match(/data-handle="([^"]+)"/)[1]);
    check('r195: the shop grid shows the eight agreed pieces in order, Liwa Falcon first, each a real link',
      hs.join(',') === 'liwa-falcon-hoodie-oversized,ras-al-khor-hoodie,sahra-trail-kit,khor-fakkan-bay-tee-regular,barr-and-bahr-hoodie,hajar-mountains-regular,empty-quarter-regular,al-aqah-reef-tee-regular' && hs.every(h => sec.includes('<a class="pcard-t" data-cut') && sec.includes('href="/products/' + h + '/"')) && !/class="card href/.test(page), hs.join(','));
    /* r200 (22 Dec 2026, Faheem): every design once, in two grids with the reviews between them; a text link replaces "Shop all N pieces" */
    const secOf = (h, id) => { const i = h.indexOf('id="' + id + '"'); return i < 0 ? '' : h.slice(i, h.indexOf('</section>', i)); };
    const names = h => (h.match(/<article class="pcard"[\s\S]*?<\/article>/g) || []).map(c => (c.match(/class="pcard-t"[^>]*href="(?:\/ar)?\/(?:products\/)?([a-z0-9-]+)\/"/) || [])[1]);
    const MORE = 'al-hamra-pearl-diver-hoodie-oversized,al-hamra-pearl-diver-tee-regular,al-qudra-lakes-tee-oversized,shams-tee-regular,al-quaa-galaxy-regular,khor-fakkan-hoodie-oversized,sand-polo,the-sahel-polo,sahra-trail-tee,sahra-trail-2-in-1-short,trailhead-bag,tote';
    const design = h => h.replace(/-(regular|oversized|super-oversized)$/, '').replace(/-super$/, '');
    const shopPage = fs.readFileSync(path.join(__dirname, 'shop/index.html'), 'utf8');
    [['EN', page, '/shop/', 'More pieces', 'See every fit in the shop &rarr;'], ['AR', fs.readFileSync(path.join(__dirname, 'ar/index.html'), 'utf8'), '/ar/shop/', 'قطع أخرى', 'شاهد كل القصّات في المتجر &larr;']].forEach(([L, h, shop, title, link]) => {
      const one = secOf(h, 's-shopnow'), two = secOf(h, 's-more'), all = names(one).concat(names(two));
      check(`r200 ${L}: "${title}" holds the twelve agreed pieces in order`, two.includes(`<h2 id="moreH">${title}</h2>`) && names(two).join(',') === MORE, names(two).join(','));
      check(`r200 ${L}: 20 cards, no design twice`, all.length === 20 && new Set(all.map(design)).size === 20, all.length + ' cards');
      check(`r200 ${L}: between them the grids show every design in the shop`, names(shopPage).map(design).filter((d, i, a) => a.indexOf(d) === i).sort().join() === all.map(design).sort().join());
      const ids = [...h.matchAll(/<section[^>]* id="(s-[a-z-]+)"/g)].map(m => m[1]);
      check(`r200 ${L}: section order is opener, Shop, reviews, More pieces, Passport, places, brand paragraph, FAQ`, ids.join(' ') === 's-open s-shopnow s-reviews s-more s-passport s-origin s-shop s-faq', ids.join(' '));
      check(`r200 ${L}: one text link to the shop, after the last card; no "Shop all" button`, two.lastIndexOf('</article>') < two.indexOf('class="hs-all"') && two.includes(`<p class="hs-all"><a href="${shop}" data-track="home_shop_all">${link}</a></p>`) && (h.match(/data-track="home_shop_all"/g) || []).length === 1 && !/data-ar-rule="shop-all/.test(h));
      check(`r200 ${L}: the welcome line and the gift line sit under that link, not under the first grid`, two.indexOf('class="hs-all"') < two.indexOf('data-sbc-open="home"') && !/data-sbc-open|hs-gcard/.test(one) && (Date.now() >= Date.parse('2026-12-31T20:00:00Z') || /<p class="hs-gcard sb-ship-uae" data-sb-until="2026-12-31T20:00:00Z">/.test(two)));
      check(`r200 ${L}: after the eighth card one button says how many more pieces there are and jumps to them`, one.lastIndexOf('</article>') < one.indexOf('class="hs-more"') && one.includes(`<p class="hs-more"><a href="#moreH">${L === 'EN' ? 'See ' + names(two).length + ' more pieces' : 'شاهد ' + names(two).length + ' قطعة أخرى'} &darr;</a></p>`));
      check(`r200 ${L}: the reviews heading does not slide in over the stars`, /#s-reviews \.rv\{opacity:1;visibility:visible;transform:none\}/.test(h) && /s\.id === 's-reviews'\) return/.test(h));
      check(`r200 ${L}: every card photo is lazy and only the first of each card has a src`, (one + two).match(/<article class="pcard"[\s\S]*?<\/article>/g).every(c => { const im = c.match(/<img\b[^>]*>/g); return / src="/.test(im[0]) && / loading="lazy"/.test(im[0]) && im.slice(1).every(x => !/ src="/.test(x) && / data-src="/.test(x)); }));
      check(`r200 ${L}: the place label is split so the emirate, never the place, gives way on one line`, /<span class="pl-n">[^<]+<\/span><span class="pl-e"> · [^<]+<\/span>/.test(one) && !/class="pcard-place"[^>]*>[^<]* · /.test(one + two));
    });
    check('r200: the header reads as over paper on both grids and the reviews', /var paperStops = \['s-open', 's-shopnow', 's-reviews', 's-more', 's-passport', 's-shop', 's-faq'\]/.test(page));
    check('r200: no stock numbers on the homepage grids', !/\b\d+ left\b|only \d+/i.test(sec + secOf(page, 's-more')));
    const sysCss = fs.readFileSync(path.join(__dirname, 'assets/sahra-system.css'), 'utf8');
    check('r200: homepage and /shop/ cards line up (place on one line, Quick add at the foot of the card)', /html :is\(body \.hs,body\.shop-page\) \.pcard\.pcard \.pcard-place\{height:1\.45em;overflow:hidden!important\}/.test(sysCss) && /html :is\(body \.hs,body\.shop-page\) \.pcard\.pcard \.pcard-foot>:is\(\.qa,\.pcard-cta\)\{margin-top:auto/.test(sysCss) && /<body class="[^"]*shop-page/.test(shopPage));
    check('r200: a card photo\'s description never pulls the Arabic font onto an English page', /html:not\(\[lang="ar"\]\) :is\(body \.hs,body\.shop-page\) \.pcard-img img\{font-family:system-ui/.test(sysCss));
    /* home_pieces_seen, run for real with a stand-in page: furthest half-seen card, once per page view, GA4's track only */
    (function () {
      const src = (page.match(/<script>\s*\/\* r200 \(22 Dec 2026, Faheem\): home_pieces_seen[\s\S]*?<\/script>/) || [''])[0].replace(/<\/?script>/g, '');
      const run = () => {
        const sentEv = [], on = {}, mk = (i, more) => ({ i, closest: s => s === '#s-more' && more ? {} : null });
        const a = Array.from({ length: 8 }, (_, i) => mk(i, false)), b = Array.from({ length: 12 }, (_, i) => mk(i, true)); let cb;
        const win = { SB_LAST: Date.now(), SB_POS: c => c.i + 1, track: (n, p) => sentEv.push([n, p.seen]) };
        const IO = win.IntersectionObserver = function (f) { cb = f; this.observe = () => {}; };
        const doc = { visibilityState: 'visible', querySelectorAll: s => s.includes('#s-more') ? a.concat(b) : a, addEventListener: (t, f) => { on[t] = f; } };
        new Function('window', 'document', 'addEventListener', 'IntersectionObserver', src)(win, doc, (t, f) => { on[t] = f; }, IO);
        return { sentEv, on, win, doc, a, b, see: (c, r) => cb([{ target: c, intersectionRatio: r }]) };
      };
      const x = run(); x.see(x.a[1], 0.6); x.see(x.b[2], 0.5); x.see(x.b[5], 0.4); x.see(x.a[0], 1); x.on.pagehide(); x.on.pagehide();
      check('r200: home_pieces_seen sends the furthest card at least half seen (1 to 20 over both grids), once', JSON.stringify(x.sentEv) === '[["home_pieces_seen",11]]', JSON.stringify(x.sentEv));
      const y = run(); y.doc.visibilityState = 'hidden'; y.on.visibilitychange(); const z = run(); z.win.SB_LAST = Date.now() - 30 * 60000; z.on.pagehide();
      check('r200: home_pieces_seen is 0 when no card was seen, and is skipped after 29 idle minutes', JSON.stringify(y.sentEv) === '[["home_pieces_seen",0]]' && z.sentEv.length === 0);
      check('r200: a card in More pieces reports its place after the first eight', y.win.SB_POS(y.b[0]) === 9 && y.win.SB_POS(y.a[7]) === 8);
      check('r200: home_pieces_seen goes to GA4 only', !/fbq|ttq|oaiq|meta-capi/.test(src) && ['meta-pixel', 'tiktok-pixel', 'openai-pixel'].every(f => !/home_pieces_seen/.test(fs.readFileSync(path.join(__dirname, 'assets/' + f + '.js'), 'utf8'))) && !/home_pieces_seen/.test(shopPage));
    })();
    check('r195: no slider, Sahel band, Founding ring or Sahel and Trail rows on the homepage', !/id="s-hero"|id="s-collection"|id="s-sahel-now"|<!--NOWBAND:START-->|<!--HOMELINES:START-->|id="grid"/.test(page));
    check('r195: /#collection links land on the shop grid', /<h2 id="collection">Shop<\/h2>/.test(sec));
    check('r195: with no photographic stop left, the WebGL stage is never built', /var STAGE_ON = STOPS\.some/.test(page) && /if \(STAGE_ON && hasThree/.test(page) && /if \(!STAGE_ON \|\| hasThree/.test(page));
    const ar = fs.readFileSync(path.join(__dirname, 'ar/index.html'), 'utf8');
    check('r195: the Arabic homepage has the same shop grid and order', /id="s-shopnow"/.test(ar) && ar.indexOf('id="s-shopnow"') < ar.indexOf('id="s-passport"') && !/id="s-collection"/.test(ar));
  })();
  check('r116: the place cards with their fit switch and quick-add slots left the homepage with the three stories', !/data-fit-pick="/.test(page) && !/<div class="qa" data-qa="/.test(page));
  check('the quick-add engine is on the page', /function quickAdd\(\)/.test(page) && /SahraCart\.variants\(handle\)/.test(page));
  check('the ring re-collects its cards and clears them once open', /cards = \[\]\.slice\.call\(grid\.querySelectorAll\('\.card'\)\);/.test(page) && /clearProps: 'transform,opacity,zIndex'/.test(page));
  check('the ring front card faces the viewer', /rotateY: Math\.sin\(a\) \* 22 \* \(1 - open\)/.test(page));
  check('the ring cards run their slideshow when the scroll rests (holds only while moving)', /if \(moving\) st\.setAttribute\('data-hold', '1'\)/.test(page) && /function holdRing\(on\)/.test(page) && /restT = setTimeout\(function \(\) \{ moving = false; if \(!settled\) holdRing\(false\); \}, 350\)/.test(page));
  check('the collection section is re-measured as the scroll leaves the pin (phone rows grow at settle)', /onLeave: function \(\) \{ if \(phone\) setTimeout\(function \(\) \{ ScrollTrigger\.refresh\(\); \}, 0\); \}/.test(page) && /if \(!ScrollTrigger\.isRefreshing\) section\.classList\.toggle\('ring-on'/.test(page));
  check('the Made-to-last band is two columns on phones', /@media\(max-width:760px\)\{\.qual\{grid-template-columns:1fr 1fr/.test(page));
  check('the ring can be swiped on a loop (spin on its own axis, snaps to a card); only the scroll opens the grid', /function swipe\(\)/.test(page) && /touch-action:pan-y/.test(page) && /ring\.theta \+ ring\.spin/.test(page) && /ring\.spin = drag\.spin \+ dx \/ step \* stepA/.test(page) && /dragstart/.test(page) && !/window\.scrollTo\(0, Math\.max\(st\.start/.test(page));
  check('review filter chips carry no counts (the band caps at 6 while the aggregate counts all)', !/rv-chip[^>]*>All \(/.test(page) && !/★ \(\d+\)<\/button>/.test(page) && /data-star="all">All</.test(fs.readFileSync(path.join(__dirname, 'reviews-render.js'), 'utf8')));
  check('the plates are referenced from /journey/plates/', /\/journey\/plates\/[a-z-]+\.(jpg|webp)/.test(page));
  check('the Storefront list is filtered before fill() (free tote never listed)', /\.filter\(forSale\);fill\(products\);/.test(page));
  check('the review band markers are present', /<!--REVIEWS:START-->/.test(page) && /<!--REVIEWS:END-->/.test(page));
  /* 10 Nov 2026 (r115, landing-page audit): the homepage went from 22 phone screens to a short page. The brand film, the ring
     section, the place map and the story section left it; the Instagram strip stays in #s-film. */
  check('the film has left the homepage (r115); the Instagram strip left too (r140, 14 Nov: "Drop Tote and Instagram")', !/id="brandVideo"/.test(page) && !/<!--IG:STRIP-->/.test(page) && !/id="s-film"/.test(page) && !/id="home-tote"/.test(page));
  check('r115: one full-photo opener leads the page and holds the only h1', /<section class="op" id="s-open"/.test(page) && (page.match(/<h1[\s>]/g) || []).length === 1 && /<h1 id="opH">Wear a place, not a logo<\/h1>/.test(page) && page.indexOf('id="s-open"') < page.indexOf('id="s-shopnow"'));
  /* 10 Nov 2026 (r116; Faheem: one screen, "and do the same for Sahel places"): the three full-screen stories are one row of seven places */
  check('r116: one row of seven places sits after the Passport band (r195)', /<section class="p7" id="s-origin"/.test(page) && (page.match(/class="p7-t"/g) || []).length === 7 && page.indexOf('id="s-origin"') > page.indexOf('id="s-passport"') && page.indexOf('id="s-origin"') < page.indexOf('id="s-shop"') && !/id="s-alquaa"|id="s-liwa"|id="s-naqab"/.test(page));
  check('r116: place tiles carry no price and use the place photos, with the Commons credits on the page', (function () { var a = page.indexOf('id="s-origin"'), z = page.indexOf('</section>', a), sec = page.slice(a, z); return !/AED|sb-price|% off/.test(sec) && (sec.match(/\/assets\/places\/[a-z-]+-400\.webp" srcset/g) || []).length === 7 && !/Kamyana/.test(sec) && (function (ft) { return /Kamyana/.test(ft) && /Karachun/.test(ft) && /Mohammed Abdul Haris/.test(ft) && /Xiaotong Gao/.test(ft) && /CC BY-SA 4\.0/.test(ft) && /CC BY-SA 3\.0/.test(ft); })(page.slice(page.indexOf('<footer'))); })());   /* r140 (14 Nov): the credits moved to the footer */
  check('r116: data-track clicks are sent to GA4 by one listener in the shared head', /closest\('\[data-track\]'\)/.test(page));
  /* 10 Nov 2026 (r117): Sahra Trail size charts, from the supplier spec (content/trail-sizing.json) */
  (function () {
    var rd = function (f) { return fs.readFileSync(path.join(__dirname, f), 'utf8'); };
    var tee = rd('products/sahra-trail-tee/index.html'), sh = rd('products/sahra-trail-2-in-1-short/index.html'), kit = rd('products/sahra-trail-kit/index.html'), bag = rd('products/trailhead-bag/index.html'), sg = rd('size-guide/index.html');
    var TS = JSON.parse(rd('content/trail-sizing.json'));
    var has = function (h, k) { return TS[k].rows.every(function (r) { return r.slice(1).every(function (c) { return h.indexOf('>' + String(Math.round(c[0] * 10) / 10).replace(/\.0$/, '') + '&nbsp;cm<small dir="ltr">' + c[1] + '&Prime;</small>') > -1; }); }); };
    check('r117: the Trail Tee page carries the tee chart and not the short chart', /id="size-chart"/.test(tee) && has(tee, 'tee') && !/Waist, relaxed/.test(tee));
    check('r117: the Trail Short page carries the short chart and not the tee chart', /id="size-chart"/.test(sh) && has(sh, 'short') && !/Sleeve, from the neck/.test(sh));
    check('r117: the Trail Kit page carries both charts; the one-size bag has none', has(kit, 'tee') && has(kit, 'short') && !/id="size-chart"/.test(bag));
    check('r117: the size guide has a Sahra Trail section with both charts', /<section class="guide-sec sg-tp" id="trail" role="tabpanel">/.test(sg) && has(sg, 'tee') && has(sg, 'short') && /href="#trail" data-tab="trail">Sahra Trail</.test(sg));
    check('r117: no Trail page still says there is no size chart', [tee, sh, kit, rd('trail/index.html'), rd('activewear/index.html'), page].every(function (h) { return !/No size chart for this piece yet|No size chart yet|no size chart for these yet/.test(h); }) && !/Sahra Trail have no chart yet/.test(sg));
    check('r117: Trail charts say allow 1 cm, carry no fabric weight and no XXL', /Sahra Trail: &plusmn;1&nbsp;cm/.test(sg) && /class="sz-note sz-one"/.test(tee) && !/gsm/i.test(tee.slice(tee.indexOf('id="size-chart"'), tee.indexOf('id="size-chart"') + 6000)) && !/XXL|2XL/.test(JSON.stringify(TS.tee.sizes) + JSON.stringify(TS.short.sizes)));
    check('r117: the bag no longer says Trail has no size chart; it links to the Trail chart', (function () { var c = rd('assets/sahra-cart.js'); return !/No size chart yet/.test(c) && /size-guide\/#trail/.test(c) && /trailChart/.test(c); })());
    /* 10 Nov 2026 (r118, site scorecard; Faheem: "Quiet it today", "One-row buy bar", "Reviews and fit line") */
    var kfb = rd('products/khor-fakkan-bay-tee-regular/index.html'), scss = rd('assets/sahra-specimen.css'), wel = rd('assets/sahra-welcome.js');
    check('r118: the filled % off pill is off cards; the percentage shows once, as plain text, beside a product page price (from 16 Nov, the 11.11 sale over: no struck price left on the home page)', Date.now() >= Date.parse('2026-11-15T20:00:00Z') ? !/<s class="sbs-was/.test(page) : /sbs-t\{display:none/.test(page) && /html\[data-sale="1"\] \.ss-price sbs-t\.sbs-tag/.test(page) && !/sbs-t\{[^}]*background:#3B2F5C/.test(page) && /<s class="sbs-was|sbs-was/.test(page));
    check('r118: the sale line in the top bar shows on shopping pages only', /var SHOPPING = /.test(wel) && /STAGES\[k\]\.promo && !SHOPPING/.test(wel));
    check('tabby (14 Nov, r140: "Line under price only"): the price line shows Tabby\'s badge, no widget box, and Tabby\'s legal line', /with <img class="sb-tlogo"/.test(kfb) && !/with Tabby</.test(kfb) && !/class="ss-trust"/.test(kfb) && !/sb-tabby-pdp/.test(kfb) && /Tabby LLC/.test(kfb) && /Tabby LLC/.test(rd('products/al-quaa-galaxy-regular/index.html')) && !/sb-tabby-pdp/.test(rd('products/al-quaa-galaxy-regular/index.html')));
    check('r140: the stars sit under the title, above the price; the eyebrow names the place without "Drawn from"; the size the model wears is not repeated in the help line', (function (h) { var a = h.indexOf('class="ss-h1"'), r = h.indexOf('class="pdp-rating', a) > 0 ? h.indexOf('class="pdp-rating', a) : h.indexOf('rating', a), pr = h.indexOf('class="ss-pr"', a); return a > 0 && r > a && r < pr && !/class="ss-eb"[^]*?Drawn from[^]*?<\/p>/.test(h.slice(h.indexOf('class="ss-eb"'), h.indexOf('class="ss-eb"') + 400)) && !/size finder<\/a>\. Model wears/.test(h); })(rd('products/al-quaa-galaxy-regular/index.html')));
    check('r141 (14 Nov: Oversized back): the Khor Fakkan Bay, Pearl Diver and Ras Al Khor Oversized pages sell (no Back soon) and show the original Oversized chart; Shams Oversized stays paused', ['khor-fakkan-bay-tee-oversized', 'al-hamra-pearl-diver-tee-oversized', 'ras-al-khor-hoodie-oversized'].every(h => { const x = rd('products/' + h + '/index.html'); return !/data-paused="1"/.test(x) && !/Back soon/.test(x) && /Oversized fit/.test(x) && /id="size-finder"|data-sf/.test(x); }) && !fs.existsSync(path.join(__dirname, 'products', 'shams-tee-oversized')) && !/Founding Edition/.test(rd('products/khor-fakkan-bay-tee-oversized/index.html').split('id="size-chart"')[1].split('</section>')[0])   /* r170: the line note is gone from product charts */);
    check('r141/r144: the Al Qudra Lakes Tee and the Khor Fakkan Hoodie have pages in EN and AR, Oversized only, with no Mock-up label (16 Nov), with Tabby and sizes', ['al-qudra-lakes-tee-oversized', 'khor-fakkan-hoodie-oversized'].every(h => { const x = rd('products/' + h + '/index.html'), a = rd('ar/products/' + h + '/index.html'); return /data-handle="/.test(x) && !/class="ss-mock">Mock-up|data-mock="1"|studio mock-up/.test(x) && !/class="ss-fits"/.test(x) && /4 × /.test(x) && a.length > 1000 && /dir="rtl"/.test(a); }));
    check('r221 grid (31 Dec, replaces r155): no fit switch on any card; a design with several fits is one card, named without a fit, its fits as text', (function (h) { return !/class="sfp-sw/.test(h) && !/<div class="sfp">/.test(h) && (h.match(/>Khor Fakkan Bay Tee<\/a><span class="pcard-fits"[^>]*>3 fits, Relaxed to Super Oversized<\/span>/g) || []).length === 1 && !/class="pcard-t"[^>]*>Khor Fakkan Bay Tee &mdash;/.test(h); })(rd('t-shirts/index.html')));
    check('r144 (16 Nov: "remove mockup and mention oversized in shirt title"): the two one-fit pieces carry "— Oversized" in their card title and no Mock-up tag, EN and AR', ['shop/index.html', 'index.html', 'ar/shop/index.html', 'hoodies/index.html'].every(f => { const x = rd(f); return ['al-qudra-lakes-tee-oversized', 'khor-fakkan-hoodie-oversized'].every(h => { const cards = x.match(new RegExp('<article class="pcard[^"]*" data-handle="' + h + '"[^]*?</article>', 'g')) || []; return cards.every(c => !/<i>Mock-up<\/i>|<i>نموذج توضيحي<\/i>|data-mock="1"/.test(c) && /<a class="pcard-t"[^>]*>[^<]*&mdash; (Oversized|أوفرسايز)<\/a>/.test(c)); }); }) && /<a class="pcard-t"[^>]*>Al Qudra Lakes Tee &mdash; Oversized<\/a>/.test(rd('shop/index.html')) && /<a class="pcard-t"[^>]*>تيشيرت بحيرات القدرة &mdash; أوفرسايز<\/a>/.test(rd('ar/shop/index.html')));
    { const fs = require('fs'), path = require('path');
      const pdps = [].concat(...['products', 'ar/products'].map(d => { try { return fs.readdirSync(path.join(__dirname, d)).map(x => d + '/' + x + '/index.html').filter(f => fs.existsSync(path.join(__dirname, f))); } catch (e) { return []; } }));
      const sellable = pdps.filter(f => { const x = rd(f); return /id="ssBuy"/.test(x) && !/data-one="1"/.test(x) && !/data-paused="1"/.test(x); });
      check('r145 (17 Nov: WhatsApp fit help): one "Ask us on WhatsApp" line on every sellable product page, EN and AR (' + sellable.length + ' pages), below the buy card (27 Nov, placement panel)', sellable.length > 40 && sellable.every(f => { const x = rd(f), i = x.indexOf('class="ss-wa"'), k = x.indexOf('class="ss-fits"'); return (x.match(/class="ss-wa"/g) || []).length === 1 && i > 0 && i > x.indexOf('id="ssAdd"') /* 27 Nov: moved below the buy card */ && (k < 0 || k < i) && /href="https:\/\/wa\.me\/971585449946\?text=Hi%2C%20I'm%20looking%20at%20/.test(x); }));
      check('r145: the prefilled WhatsApp message names the piece and the fit', /wa\.me\/971585449946\?text=Hi%2C%20I'm%20looking%20at%20the%20Khor%20Fakkan%20Bay%20Tee%20\(Super%20Oversized\)\.%20Which%20size%20should%20I%20get%3F/.test(rd('products/khor-fakkan-bay-tee-super-oversized/index.html')) && /data-wa-fit="Super Oversized"/.test(rd('products/khor-fakkan-bay-tee-super-oversized/index.html')));
      check('r145: the old "Still unsure? Message us." size links are gone from product pages; r218: the line under the sizes carries "Free size exchange in the UAE" (UAE visitors only)', pdps.every(f => !/Still unsure\?|Message us before you order|ما زلت غير متأكد/.test(rd(f))) && sellable.every(f => /data-one="1"/.test(rd(f)) || /<p class="ssb-mw[^>]*>(<span[^>]*>[^<]*<\/span>)?<span class="sb-ship-uae">[^<]*(Free size exchange in the UAE|استبدال المقاس مجاني داخل الإمارات)<\/span><\/p>/.test(rd(f))));
      check('r145: tapping the line sends GA4 whatsapp_click (placement fit_help, product, fit and size) and Meta Contact', (function (j) { return /window\.track\('whatsapp_click', \{ placement: 'fit_help', item_id: h/.test(j) && /item_variant: variant/.test(j) && /window\.sbMeta\('Contact'/.test(j) && /a\[data-wa="fit_help"\]/.test(j); })(rd('assets/sahra-specimen.js')));
    }
    { const j = rd('assets/sahra-specimen.js'), c = rd('assets/sahra-specimen.css'), w = rd('assets/sahra-welcome.js');
      check('r145 audit fix 1: on a phone the bar button carries the price (data-pr from the page price, shown only on the bar)', /function barPrice\(\)/.test(j) && /add\.setAttribute\('data-pr', t\)/.test(j) && /\.ssb:not\(\.inl\) \.ssb-add\[data-pr\]::after\{content:attr\(data-pr\)/.test(c));
      check('r145 audit fix 2: a sold-out size is marked and tappable, and says it is sold out with "Tell me when it\'s back"', /b\.classList\.toggle\('is-out'/.test(j) && /function soldOut\(z\)/.test(j) && /is sold out\. /.test(j) && /\.ssb-sz button\.is-out::after/.test(c) && /b\.classList\.contains\('is-out'\)/.test(rd('assets/sahra-sizefinder.js')));
      check('r145 audit fix 3, r218: the /shop/ opener is its H1 on the plain ground on phones', ['shop', 'ar/shop'].every(p => /<section class="ho ho-p[^>]*data-ho="shop"/.test(rd(p + '/index.html'))) && /html body \.ho\.ho-p\{height:auto;min-height:0;overflow:visible;background:none/.test(rd('shop/index.html')));
      check('r145 audit fix 4: Trail Kit sizes at 44 px; no Vercel Web Analytics tag (it answered 404)', /\.ssb\.kit \.ssb-sz button,html body \.ssb\.inl\.kit \.ssb-sz button\{min-width:44px;height:44px\}/.test(c) && !/\/_vercel\/insights\/script\.js/.test(rd('products/hajar-mountains-oversized/index.html')) && !/\/_vercel\/insights\/script\.js/.test(page));
      check('r145 audit fix 5: the welcome offer follows the visitor\'s currency (AED 50 rounded down, AED 199 rounded up)', /function offerLocal\(\)/.test(w) && /data-price-cur/.test(w) && /AED 50\\b/.test(w)); }
    { const hj = rd('products/hajar-mountains-oversized/index.html'), kfb = rd('products/khor-fakkan-bay-tee-super-oversized/index.html'), arh = rd('ar/products/hajar-mountains-oversized/index.html'), kit = rd('products/sahra-trail-kit/index.html');
      check('r146 proof: a buyer quote sits under the stars (Founding and Sahel pages); the typo review no longer leads Hajar', /<p class="ss-proof"><q data-ar-rule="ugc">/.test(hj) && !/<p class="ss-proof">/.test(kfb) && /* r167: own reviews only (KFB Relaxed has none) */ (function (x) { return x.indexOf('Happy with the product') > -1 && x.indexOf('Happy with the product') < x.indexOf('graphics deaign'); })(hj.slice(hj.indexOf('id="reviews"'))));
      check('r146b: the Sahel Polo has the Sahel Regular tee chart and the size finder', (function () { var h = fs.readFileSync(path.join(__dirname, 'products', 'the-sahel-polo', 'index.html'), 'utf8'); return /data-sizefinder/.test(h) && /Same sizes as our Sahel Relaxed tee/.test(h) && /<caption>The Sahel Polo &middot; measured flat/.test(h) && !/No size chart for this piece yet/.test(h);   /* r170: the chart intro and the fit guide are gone */ })());
      check('r147 loops: the beach-shoot loop is on the nine Sahel fit pages and the polo (EN and AR), silent, lazy, with a poster and no size line', (function () {
        var H = ['al-aqah-reef-tee-regular', 'al-aqah-reef-tee-super-oversized', 'al-hamra-pearl-diver-tee-regular', 'al-hamra-pearl-diver-tee-oversized', 'al-hamra-pearl-diver-tee-super-oversized', 'khor-fakkan-bay-tee-regular', 'khor-fakkan-bay-tee-oversized', 'khor-fakkan-bay-tee-super-oversized', 'the-sahel-polo'];
        var ok = H.every(function (h) { return ['', 'ar/'].every(function (a) { var x = fs.readFileSync(path.join(__dirname, a + 'products', h, 'index.html'), 'utf8'); var m = /<section class="ss-loop[^"]*" data-loop>([\s\S]*?)<\/section>/.exec(x); return m && /<video[^>]* muted loop playsinline preload="none"[^>]* poster="\/assets\/loops\/[a-z-]+-poster\.webp\?v=[0-9a-f]{8}" data-src="\/assets\/loops\/[a-z-]+-720\.mp4\?v=[0-9a-f]{8}"/.test(m[1]) && !/wears|يرتدي/i.test(m[1]) && fs.existsSync(path.join(__dirname, m[1].match(/data-src="\/([^"?]+)/)[1])); }); });
        var others = fs.readdirSync(path.join(__dirname, 'products')).filter(function (h) { return H.indexOf(h) < 0 && fs.existsSync(path.join(__dirname, 'products', h, 'index.html')); }).every(function (h) { return !/data-loop/.test(fs.readFileSync(path.join(__dirname, 'products', h, 'index.html'), 'utf8')); });
        return ok && others;
      })());
      check('r148 video first: only the Reef and Pearl Diver pages carry the Meta-visitor video view (EN and AR), hidden by default, with the head flag', (function () {
        var on = ['al-aqah-reef-tee-regular', 'al-aqah-reef-tee-super-oversized', 'al-hamra-pearl-diver-tee-regular', 'al-hamra-pearl-diver-tee-oversized', 'al-hamra-pearl-diver-tee-super-oversized'];
        var ok = on.every(function (h) { return ['', 'ar/'].every(function (a) { var x = fs.readFileSync(path.join(__dirname, a + 'products', h, 'index.html'), 'utf8'); return /<figure class="ss-v ss-v-loop" id="ssV-loop"/.test(x) && /class="ss-tab ss-tab-loop"/.test(x) && x.indexOf("sessionStorage.setItem('sb_meta','1')") > -1 && x.indexOf("sessionStorage.setItem('sb_meta','1')") < x.indexOf('id="ssStage"') && /saveData\)\)return;document\.documentElement\.classList\.add\('sb-vf'\)/.test(x) && /class="ss-loop ss-loop-vf"/.test(x); }); });
        var off = ['khor-fakkan-bay-tee-regular', 'the-sahel-polo', 'hajar-mountains-oversized'].every(function (h) { var x = fs.readFileSync(path.join(__dirname, 'products', h, 'index.html'), 'utf8'); return !/ss-v-loop|sb_meta/.test(x); });
        var css = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-specimen.css'), 'utf8');
        return ok && off && /html:not\(\.sb-vf\) \.ss-v-loop/.test(css);
      })());
      check('r149 fit menu: three fit pages (EN and AR), each listing only its own fit, linked from the phone and desktop menus in both languages', (function () {
        var nav = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-nav.js'), 'utf8');
        var F = { regular: /-regular\/|sand-polo|the-sahel-polo/, oversized: /-oversized\//, 'super-oversized': /-super-oversized\/|barr-and-bahr-hoodie\/|ras-al-khor-hoodie\// };
        var pages = Object.keys(F).every(function (k) { return ['', 'ar/'].every(function (a) { var x = fs.readFileSync(path.join(__dirname, a + 'fit', k, 'index.html'), 'utf8'); var hs = (x.match(/href="(?:\/ar)?\/products\/[a-z0-9-]+\/"/g) || []).filter(function (h) { return !/'\+/.test(h); }); return hs.length >= 5 && hs.every(function (h) { return F[k].test(h) && (k === 'oversized' ? !/super-oversized/.test(h) : true); }); }); });
        return pages && /\['\/fit\/regular\/', 'Regular and Relaxed', 'Straight cut'\]/.test(nav) && /mh\('Shop by fit'\)/.test(nav) && /'Shop by fit': '[^']+'/.test(nav) && /a\[href="\/ar\/shop\/"\]/.test(nav);
      })());
      /* r170 (29 Nov 2026, text panel, Faheem chose B): the example-people fit guide is gone, so the r155 guide checks retire with it */
      check('r155 fit buttons and names: the Sahel Regular shows as Relaxed, every fit button gives the chest of a size M, a Sahel piece with no reviews of its own shows no Founding Edition rating, and the quoted buyer has no exclamation mark', (function () {
        var k = rd('products/khor-fakkan-bay-tee-regular/index.html'), rk = rd('products/ras-al-khor-hoodie/index.html'), aq = rd('products/al-quaa-galaxy-regular/index.html');
        var fits = /<div class="ss-fits"[^>]*><a[^>]*class="on"[^>]*><b>Relaxed<\/b><span>[^<]+<\/span><small class="ss-fitm">M is 58 cm \(23&Prime;\) across<\/small>/.test(k) && /<b>Regular<\/b><span>Sits on the shoulder<\/span><small class="ss-fitm">M is 51 cm/.test(aq);
        var name = /<h1[^>]*>Khor Fakkan Bay Tee &mdash; Relaxed/.test(k) || /Khor Fakkan Bay Tee &mdash; Relaxed<\/h1>/.test(k);
        var noF = !/rv-founding/.test(rk) && !/rv-founding/.test(k);
        var q = (rk.match(/<p class="ss-proof"><q data-ar-rule="ugc">([^<]*)<\/q>/) || [])[1] || '';
        return fits && name && noF && (q === '' || (q.length > 20 && q.indexOf('!') < 0)) && !/class="ss-proof-on"/.test(rk + k);   /* r167: no quote from another piece */
      })());
      check('r157 activewear SEO: /activewear/ targets "UAE activewear brand" with Brand data and brand questions, /trail/ targets trail running clothing, the trail running guide exists in EN and AR and is in the sitemap, and hike and mountain pages link the Trail pieces', (function () {
        var a = rd('activewear/index.html'), t = rd('trail/index.html'), g = rd('trail/running-in-the-uae/index.html'), ga = rd('ar/trail/running-in-the-uae/index.html'), sm = rd('sitemap.xml'), hk = rd('trail/hikes/al-rabi/index.html'), jj = rd('locations/jebel-jais/index.html'), kf = rd('locations/khor-fakkan-beach/index.html');
        var lds = [a, g].every(function (x) { return (x.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || []).every(function (b) { try { JSON.parse(b.replace(/^<script[^>]*>|<\/script>$/g, '')); return true; } catch (e) { return false; } }); });
        return /<title>UAE Activewear Brand: Running Tops &amp; Shorts \| Sahra Trail<\/title>/.test(a)   /* r185: + running tops and shorts */ && /"@type":\s*"Brand",\s*"name":\s*"Sahra Trail"/.test(a) && /Is Sahra Trail a UAE brand\?/.test(a)
          && /<title>Sahra Trail \| Trail Running Clothing Designed in the UAE<\/title>/.test(t) && /href="\/trail\/running-in-the-uae\/"/.test(t)
          && /<h1>Trail running in the UAE<\/h1>/.test(g) && /Six rules for the mountains/.test(g) && !/\b(is|are) (perfectly |completely |very )?safe\b/i.test(g) && ga.length > 1000 && /trail\/running-in-the-uae\//.test(sm) && lds
          && /What to wear<\/h2>[\s\S]*?products\/sahra-trail-tee\//.test(hk) && /What to wear on the trail/.test(jj) && !/What to wear on the trail/.test(kf);
      })());
      check('r154 gifts: a Trail piece in the bag means the Trailhead Bag replaces the tote, Trail pages never seed the tote, and no page says Trail orders also get the tote', (function () {
        var cj = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-cart.js'), 'utf8');
        var rule = /function giftEarningQty\(\) \{[\s\S]{0,600}if \(trailQty\(\) > 0\) return 0;/.test(cj);
        var tp = fs.readFileSync(path.join(__dirname, 'products', 'sahra-trail-tee', 'index.html'), 'utf8');
        var noSeed = /data-gift="0"/.test(tp) && !/Free <a href="\/tote\/">Sahra Tote<\/a>/.test(tp) && /Free <a href="\/products\/trailhead-bag\/">Trailhead Bag<\/a> and AED 30 credit for your next order/.test(tp);
        var aw = fs.readFileSync(path.join(__dirname, 'activewear', 'index.html'), 'utf8');
        return rule && noSeed && !/and the Sahra Tote too/.test(aw) && /in place of the Sahra Tote/.test(aw);
      })());
      check('r150 SEO: product titles fit in 60 characters and descriptions in 160, hoodies carry their fabric, a fully sold-out piece says OutOfStock, and Activewear has its questions', (function () {
        var ent = function (x) { return x.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"'); };
        var ok = fs.readdirSync(path.join(__dirname, 'products')).filter(function (h) { return fs.existsSync(path.join(__dirname, 'products', h, 'index.html')); }).every(function (h) {
          var x = fs.readFileSync(path.join(__dirname, 'products', h, 'index.html'), 'utf8'), t = ent((/<title>([^<]*)/.exec(x) || [])[1] || ''), d = ent((/<meta name="description" content="([^"]*)"/.exec(x) || [])[1] || '');
          return t.length > 20 && t.length <= 60 && d.length > 60 && d.length <= 160; });
        var hood = /"material":"100% cotton brushed-back fleece"/.test(fs.readFileSync(path.join(__dirname, 'products', 'ras-al-khor-hoodie', 'index.html'), 'utf8'));
        var st = {}; try { st = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'stock.json'), 'utf8')).stock || {}; } catch (e) {}
        var sold = Object.keys(st).filter(function (h) { var v = st[h]; return Object.keys(v).length && Object.keys(v).every(function (k) { return !v[k]; }) && fs.existsSync(path.join(__dirname, 'products', h, 'index.html')); }).every(function (h) { return /schema\.org\/OutOfStock/.test(fs.readFileSync(path.join(__dirname, 'products', h, 'index.html'), 'utf8')); });
        var aw = fs.readFileSync(path.join(__dirname, 'activewear', 'index.html'), 'utf8');
        return ok && hood && sold && /"@type":\s*"FAQPage"/.test(aw) && /How much do I save with the Kit\?/.test(aw);
      })());
      check('r146 payment: the Tabby line opens a plain explanation; r180: "No cash on delivery" is said in the delivery details, not on the payment line', /class="ssb-tb ss-tb-open[^"]*" aria-expanded="false"/.test(hj) && /No interest, and no fees when you pay on time/.test(hj) && !/<p class="ss-pay">[^\n]*No cash on delivery/.test(hj) && /no cash on delivery\. Returns must be unworn/.test(hj));
      check('r146 fit guide (r170: replaced by the size finder): no example-people fit guide on product pages', !/class="ss-glance"/.test(hj) && !/class="ss-glance"/.test(kfb));
      check('r146 stock: a size sold out at build is marked from the first paint (Hajar Oversized L), and "In stock" can step aside', (function () { try { const st = JSON.parse(rd('content/stock.json')).stock['hajar-mountains-oversized']; return st && st.L === false ? /<button type="button" data-size="L" aria-pressed="false" class="is-out" aria-disabled="true"/.test(hj) : true; } catch (e) { return false; } })() && /<span class="ss-instock">In stock\. <\/span>/.test(hj));
      check('21 Dec 2026: the desktop bar carries T-shirts, Hoodies and Activewear after Shop (EN and AR); Sahra Trail and Sahel only in the phone menu, no New badge', (function () { const nv = rd('assets/sahra-nav.js'); return /\['\/t-shirts\/', 'T-shirts'\], \['\/hoodies\/', 'Hoodies'\], \['\/activewear\/', 'Activewear'\]/.test(nv) && /\['\/ar\/t-shirts\/', /.test(nv) && /l\.className = 'sbn-cat'/.test(nv) && !/row\.insertBefore\((a|s), /.test(nv) && /BADGE = STG === 0 \? 'Soon' : STG === 1 \? 'Pre-order' : '';/.test(nv); })());
      check('r146 Arabic: English reviews carry an Arabic tag; the header switch says العربية; Arabic phones are offered the Arabic page', /<span class="rv-lang"[^>]*>بالإنجليزية<\/span>/.test(arh) && /'EN' : 'عربي'/.test(rd('assets/sahra-nav.js')) && /function offer\(\)/.test(rd('assets/sahra-nav.js')));
      check('r146 offers: Trail Kit AED 279 (saves AED 29), pair price on AED 199 Sahel tees, GCC free from AED 229', /data-aed="279"/.test(kit) && /the kit saves <span class="sb-amt" data-aed="29" data-diff="sahra-trail-tee,sahra-trail-2-in-1-short\|sahra-trail-kit">AED 29<\/span>/.test(kit) && /Any two AED 199 tees: AED 359; each extra one AED 179\.50\./.test(kfb) && /<span class="sb-amt" data-aed="29" data-diff="[^"]+">AED 29<\/span> less than the tee and short bought apart/.test(kit) && /free over <span class="sb-thr" data-aed="229">AED 229<\/span>/.test(hj) && !/AED 390/.test(hj));
      check('r146 gift pages: For him / hiker / teen / under AED 200 picks on /national-day/ and /gifts/', ['national-day/index.html', 'gifts/index.html'].every(f => /<div class="gift-chips" role="group" aria-label="Gift ideas">/.test(rd(f)) && /data-g="teen"/.test(rd(f))));
      check('r146 bag: gift row above suggestions, "+ free tote" in the count, checkout loading state', (function (j) { return j.indexOf("id=\"sbGiftRow\"") < j.indexOf("id=\"sbBundle\"") && /plusTote: ' \+ free tote'/.test(j) && /el\.textContent = T\('going'\)/.test(j); })(rd('assets/sahra-cart.js')));
    }
    /* r195: the homepage swipe rows (Sahel, Trail) left with the rows; the shop grid is a plain two-column grid on phones */
    check('r195: the homepage has no swipe rows; the shop grid is two columns on phones', !/class="hl-swipe"/.test(page) && /@media\(max-width:860px\)\{html body \.hs \.hs-g\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(page));
    check('r140: one badge per card: the cut tag is drawn under the name (data-cut), the photo tag is hidden', /<a class="pcard-t" data-cut="Unisex"/.test(rd('shop/index.html')) && /<a class="pcard-t" data-cut="[^"a-zA-Z]+"/.test(rd('ar/shop/index.html')) && /\.pcard-img \.cut-b\{display:none!important\}/.test(rd('assets/sahra-system.css')));
    /* r195: the Sahel and Trail rows left the homepage (see the r195 checks) */
    check('r118 + r140 (14 Nov: Tabby as the line under the price only): the phone buy bar is one row (its second row is hidden under 900px), no widget slot, the price line on every page', /@media\(max-width:899px\)\{\s*html body \.ssb \.ssb-r2\{display:none\}/.test(scss) && !/<div class="sb-tabby sb-tabby-pdp/.test(kfb) && !/<div class="sb-tabby sb-tabby-pdp/.test(tee) && /<p class="ss-tbp"><(span|button type="button") class="ssb-tb[^"]*"[^>]*>4 × [^<]*(<[^>]*>[^<]*)*? with <img class="sb-tlogo"/.test(kfb) && /<p class="ss-tbp">/.test(rd('products/al-quaa-galaxy-regular/index.html')));
    check('r118: Sahel pages show two labelled Founding Edition reviews and the size the model wears; Sahra Trail pages show neither reviews nor a rating', (function () {
      /* 12 Nov 2026: once a piece has reviews of its own (the Judge.me sync brings them in with nobody watching), its page shows those instead, so this check follows the review files */
      var RVt = require('./reviews-render.js'), ownOf = function (hs) { return !!RVt.merge(hs); };
      var kOwn = ownOf(['khor-fakkan-bay-tee-regular', 'khor-fakkan-bay-tee-super-oversized', 'khor-fakkan-bay-tee-oversized']);
      var kOk = kOwn ? (/<section class="po-rv po-rv-own reviews" id="reviews"/.test(kfb) && !/id="first-reviews"/.test(kfb) && /<a class="po-rate sb-store-rv" href="#reviews">/.test(kfb))
        : (/id="first-reviews"/.test(kfb) && /no reviews of its own yet/.test(kfb) && (kfb.match(/<li><b class="po-rv-s"/g) || []).length === 2);
      /* r193 (13 Dec 2026, Faheem chose "Store-wide review count"): every piece shows the store's verified count under its title,
         a link to its reviews when it has its own, plain text when it has none */
      var tOk = function (h, hs) { return ownOf(hs) ? /<a class="po-rate sb-store-rv" href="#reviews">/.test(h) && /id="reviews"/.test(h) : !/<a class="po-rate/.test(h) && /<span class="po-rate sb-store-rv">/.test(h); };
      return kOk && /class="ssb-mw"><span[^>]*>Model wears S</.test(kfb) && !/id="first-reviews"/.test(tee) && tOk(tee, ['sahra-trail-tee']) && tOk(kit, ['sahra-trail-kit']);
    })());
    /* 10 Nov 2026 (r119, site scorecard; Faheem: "Phone category row", "Lighter pages") */
    var tsh = rd('t-shirts/index.html'), shp = rd('shop/index.html');
    { const act = rd('activewear/index.html'), trl = rd('trail/index.html'), arh = rd('ar/index.html');
      check('category row: the fourth link is named Activewear, a category, not the Sahra Trail sub-brand, and opens the Trail range page (Faheem, 11 Nov 2026)',
        /<a href="\/trail\/" data-track="cat_row">Activewear<\/a><a href="\/shop\/" data-track="cat_row">Shop all<\/a><\/nav>/.test(page) && !/data-track="cat_row">Sahra Trail</.test(page + tsh + act + trl) &&
        /<a href="\/trail\/" aria-current="true" data-track="cat_row">Activewear</.test(act) && /<a href="\/trail\/" aria-current="page" data-track="cat_row">Activewear</.test(trl) && /<a href="\/ar\/trail\/" data-track="cat_row">ملابس رياضية</.test(arh)); }
    check('r119: a category row sits under the header on the listing pages and across the top of the homepage opener (phones only)', /<\/header>\s*<nav class="sb-cats" aria-label="Shop by category"><a href="\/t-shirts\/" aria-current="page"/.test(tsh) && /\.sb-cats\{display:none\}/.test(tsh) && /<nav class="op-cats" aria-label="Shop by category">/.test(page) && /\.op-cats\{display:none\}/.test(page) && !/class="sb-cats"/.test(kfb) && !/class="sb-cats"/.test(rd('sahel/index.html')));
    /* 10 Nov 2026 (r121; Faheem, tablet screenshot: "The category menu gets cut off on tablet"): the homepage row is a <nav>, so it
       inherited the site bar's top offset and sat part-way under the bar (52px on a phone, 66px from about 620px wide). It now
       starts where the bar ends: a rule that outranks `body.has-topbar nav`, fed by the bar's measured height. */
    { const hp = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'), hpa = fs.readFileSync(path.join(__dirname, 'ar', 'index.html'), 'utf8');
      [['/', hp], ['/ar/', hpa]].forEach(([u, h]) => check('r121 ' + u + ': the homepage category row starts below the site bar at every width', /html body nav\.op-cats\{top:var\(--op-nav,52px\)\}/.test(h) && /setProperty\('--op-nav',h\+'px'\)/.test(h) && /new ResizeObserver\(f\)\.observe\(n\)/.test(h))); }

/* ---- Stage 3, the house look (10 Nov 2026; Faheem: "Execute stage 3") -------------------------------------------
   Every listing page opens on the house opener (a real model photo of a piece sold there, heroes.js), carries the
   house stylesheet (house.js: plain ground, one card, seven text sizes) and lists its products ONCE, in one grid. */
console.log('\n\x1b[1mStage 3 - the house look on every listing page\x1b[0m');
{
  const OPEN = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'openers.json'), 'utf8')); delete OPEN._;
  const slugs = Object.keys(OPEN);
  check('twenty listing and range pages have an opener photo, each with alt text and a kicker', slugs.length === 20 && slugs.every(k => OPEN[k].alt && OPEN[k].kicker && fs.existsSync(path.join(__dirname, OPEN[k].src))), slugs.length + ' pages');
  check('every opener image is built in three sizes', slugs.every(k => ['-m-780', '-720', '-1076'].every(x => fs.existsSync(path.join(__dirname, 'assets', 'open', k.replace(/\//g, '-') + x + '.webp')))));
  check('no opener alt names a place the photo could not vouch for (it says what is worn)', slugs.every(k => /^(Model wearing|Runner stretching in|Runner warming up in|The Sahra Tote)/.test(OPEN[k].alt)));
  slugs.filter(k => k !== 'corporate-gifts' && k !== 'custom-t-shirts').forEach(k => {   /* r206: the company page sells no single piece, so it has no grid; its own checks are below */
    const h = fs.readFileSync(path.join(__dirname, k, 'index.html'), 'utf8'), ar = fs.readFileSync(path.join(__dirname, 'ar', k, 'index.html'), 'utf8');
    const main = h.slice(h.indexOf('<main'), h.indexOf('</main>'));
    check('/' + k + '/: house opener, house stylesheet, one h1, no old hero', /<body[^>]*class="[^"]*\bls-page\b/.test(h) && /<section class="ho ho-p( ho-top)?" aria-labelledby=/.test(h) && /<style id="house">/.test(h) && (h.match(/<h1[\s>]/g) || []).length === 1 && !/class="loc-hero/.test(h));
    check('/' + k + '/: products listed once, in one grid', (main.match(/<div class="pcards/g) || []).length === 1 && !/<section class="pcta"/.test(main) && (() => { const hs = (main.match(/<article[^>]*class="pcard[^"]*"[^>]*data-handle="([^"]+)"/g) || []).map(x => /data-handle="([^"]+)"/.exec(x)[1]); return hs.length > 0 && new Set(hs).size === hs.length; })());
    check('/ar/' + k + '/: the same opener and grid in Arabic', /<section class="ho ho-p( ho-top)?" aria-labelledby=/.test(ar) && /<style id="house">/.test(ar) && (ar.match(/<div class="pcards/g) || []).length === 1);
  });
  /* 11 Nov 2026 (the Trail merge; Faheem: "Proceed with trail merge"): Sahra Trail is a range inside the house brand */
  {
    const tr = fs.readFileSync(path.join(__dirname, 'trail', 'index.html'), 'utf8'), tar = fs.readFileSync(path.join(__dirname, 'ar', 'trail', 'index.html'), 'utf8');
    check('/trail/: a range page in the house look, with the range line as its title', /<h1 id="hoH">Choose the climb\.<\/h1>/.test(tr) && /<body[^>]*class="[^"]*\bls-page\b/.test(tr) && !/\btrail-page\b/.test(tr));
    check('/trail/: the Two Ridges is a small range mark beside the name, not a brand logo', /<p class="ho-k"><svg class="ho-mk" viewBox="31 31 205 183" aria-hidden="true"/.test(tr) && /<\/svg>Sahra Trail<\/p>/.test(tr) && !/class="tr-lockup|A new line from Sahra/.test(tr));
    check('/trail/: no night scene, no reveal film, no rendered plates', !/sahra-trail\.js|tr-film|hajar-night|hajar-dawn|trail-reveal/.test(tr));
    check('/trail/: the pieces are the house card, and #pieces still lands', /<section id="pieces" class="nb hg/.test(tr) && (tr.match(/<article[^>]*class="pcard/g) || []).length === 4);
    check('/ar/trail/: the automatic mirror of the range page', /<section class="ho ho-p" aria-labelledby="hoH"/.test(tar) && /<style id="house">/.test(tar) && (tar.match(/<article[^>]*class="pcard/g) || []).length === 4 && !/sahra-trail\.js/.test(tar));
    const hpT = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'), feed = fs.readFileSync(path.join(__dirname, 'feed', 'index.html'), 'utf8');
    check('/ar/trail/: the range line stays in English (Faheem, 6 Oct and 11 Nov 2026)', /<h1 id="hoH">Choose the climb\.\u200e<\/h1>/.test(tar) && !/اختر الصعود/.test(tar));
    check('posts from the old Trail account are left off the site feed (Faheem, 11 Nov 2026)', (() => { const IGD = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'instagram.json'), 'utf8')); const ids = IGD.posts.filter(p => p.account === 'trail').map(p => p.id); return ids.length > 0 && ids.every(id => !feed.includes('data-id="' + id + '"') && !hpT.includes('data-id="' + id + '"')); })());
    /* 25 Nov 2026 (Faheem chose "Sahra Trail brand data ... the @sahratrail Instagram as its account"): the account may appear in the
       Sahra Trail Brand's sameAs for Google, and nowhere a visitor can see or tap */
    check('the old Trail account is not named anywhere a visitor sees on the built site', ['index.html','feed/index.html','trail/index.html','hiking/index.html','ar/index.html','ar/feed/index.html','ar/trail/index.html','products/sahra-trail-tee/index.html','products/sahra-trail-kit/index.html','products/sahra-trail-2-in-1-short/index.html'].every(f => !/sahratrail/i.test(fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, ''))));
    check('one Instagram account to follow: no "Follow @sahratrail" button on the site', !/Follow @sahratrail/.test(hpT) && !/Follow @sahratrail/.test(feed) && /Follow @sahraandbeyond\.ae/.test(hpT + feed));
  }
  /* 11 Nov 2026 (r126): Google Analytics. Every product event carries the same product fields, and the card Quick add reaches GA4. */
  {
    const vm = require('vm');
    const run = (file, pathname, bodyClass) => {
      const html = fs.readFileSync(path.join(__dirname, file), 'utf8');
      const src = (html.match(/<!-- Google Analytics 4 -->\s*<script>([\s\S]*?)<\/script>/) || [])[1] || '';
      const noop = () => {};
      const sb = { location: { pathname, search: '' }, performance: { now: () => 5 }, sessionStorage: { getItem: () => null, setItem: noop }, setTimeout: noop, addEventListener: noop, removeEventListener: noop, scrollY: 0, innerHeight: 800,
        document: { body: { className: bodyClass }, readyState: 'complete', visibilityState: 'visible', referrer: '', addEventListener: noop, documentElement: { classList: { add: noop }, scrollHeight: 2000 }, createElement: () => ({}), head: { appendChild: noop }, querySelectorAll: () => [] } };
      sb.window = sb; vm.createContext(sb);
      let ok = true; try { vm.runInContext(src, sb); } catch (e) { ok = false; }
      const send = (n, p) => { sb.track(n, p); const a = sb.dataLayer[sb.dataLayer.length - 1]; return a && a[1] === n ? a[2] : {}; };
      return { ok, src, send };
    };
    const A = run('men/index.html', '/ar/men/', 'buy-page ls-page');
    check('analytics: the head script runs and is plain ASCII', A.ok && A.src.length > 3000 && !/[^\x00-\x7f]/.test(A.src));
    const add = A.send('add_to_cart', { item_id: 'hajar-mountains-regular', size: 'L', via: 'card', position: 3 });
    check('analytics: an add from a card carries product, design, line, category, fit, size, placement, page type and language',
      add.product === 'Hajar Mountains — Regular' && add.product_design === 'Hajar Mountains' && add.product_id === 'hajar-mountains-regular' && add.product_line === 'Founding Edition' && add.product_category === 'T-shirt' &&
      add.fit === 'Regular' && add.size === 'L' && add.placement === 'Product card' && add.page_type === 'category' && add.site_lang === 'ar');
    check('analytics: the same add carries GA4 items[] with the size as the variant and the card position', add.items && add.items.length === 1 && add.items[0].item_variant === 'L' && add.items[0].index === 3 && add.items[0].item_category2 === 'Founding Edition' && add.currency === 'AED' && add.value > 0);
    const sz = A.send('size_select', { item_id: 'sahra-trail-tee', size: 'M', via: 'specimen' });
    check('analytics: a size tap names its product', sz.product === 'Sahra Trail Tee' && sz.product_line === 'Sahra Trail' && sz.size === 'M' && sz.placement === 'Product page');
    const fs2 = A.send('fit_switch', { item_id: 'al-quaa-galaxy-oversized', fit: 'whatever the button said', via: 'card' });
    check('analytics: a fit switch takes its fit from the product it switched to, in English', fs2.fit === 'Oversized' && fs2.product_design === 'Al Quaa Galaxy');
    const P = run('products/sahra-trail-kit/index.html', '/products/sahra-trail-kit/', 'buy-page');
    const ve = P.send('size_finder', { size: 'M' });
    check('analytics: an event with no product of its own takes the product page it happened on', ve.product === 'Sahra Trail Kit' && ve.page_type === 'product' && ve.site_lang === 'en');
    const bc = P.send('begin_checkout', { items: [{ item_id: 'sahra-trail-tee', item_variant: 'M', index: 1 }, { item_id: 'sand-polo', item_variant: 'L', index: 2 }] });
    check('analytics: an event about several products is not given one product', bc.product === undefined && bc.items.length === 2 && bc.items[1].item_name === 'The Sahra Polo');
    const promo = P.send('view_promotion', { promotion_name: '11.11' }), end = P.send('visit_end', { ms: 9 });
    check('analytics: top bar, menu and header events are not given the page product; time on page is', promo.product === undefined && end.product === 'Sahra Trail Kit');
    const prodPage = fs.readFileSync(path.join(__dirname, 'products', 'al-quaa-galaxy-regular', 'index.html'), 'utf8');
    check('analytics: related and pair clicks name the product clicked, not the page', /track\('related_click',\{item_id:\(\(a\.getAttribute\('href'\)/.test(prodPage) && /track\('pair_click',\{item_id:/.test(prodPage));
    const cartJs = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-cart.js'), 'utf8'), measJs = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-measure.js'), 'utf8'), specJs = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-specimen.js'), 'utf8');
    check('analytics: the card Quick add sends the open, the size tap and the add', /ga\('quick_add_open'\)/.test(cartJs) && /ga\('size_select', \{ size: v\.title \}\)/.test(cartJs) && /ga\('add_to_cart', \{ size: v\.title \}\)/.test(cartJs));
    check('analytics: a click through to a product is sent as select_item from anywhere', /track\('select_item', o\)/.test(measJs) && /a\[href\*="\/products\/"\]/.test(measJs));
    check('analytics: the product page names the kit part and sends the fit link tap', /sp\.part = g/.test(specJs) && /tr\('fit_switch', \{ item_id: m\[1\]/.test(specJs));
    const menA = fs.readFileSync(path.join(__dirname, 'men', 'index.html'), 'utf8');
    check('analytics: the card fit switch sends the product, not a fixed line', !/line:'sahel'/.test(menA) && /track\('fit_switch',on&&on\.getAttribute\('data-handle'\)/.test(menA));
    check('analytics: the release and the ad-session flag are written onto every event and onto the page view', add.site_build === 'r179' && add.ad_session === 0 && sz.site_build === 'r179' && /gtag\('config','G-[A-Z0-9]+',\{site_build:'r179',ad_session:window\.SB_AD\?1:0\}\)/.test(A.src));
  }
  /* r190 (9 Dec 2026): the free tote (or Trailhead Bag) and next-order credit are said before the bag, so its FREE lines are no surprise */
  {
    const r = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
    const pq = r('products/al-quaa-galaxy-regular/index.html'), pa = r('ar/products/al-quaa-galaxy-regular/index.html'), pt = r('products/sahra-trail-tee/index.html'), pb = r('products/trailhead-bag/index.html');
    check('r190, r218 product page: every market sees the free Sahra Tote and AED 30 next-order credit, in English and Arabic', /<span class="ss-pl ss-free">Free <a href="\/tote\/">Sahra Tote<\/a> and AED 30 credit for your next order<\/span>/.test(pq) && /<span class="ss-pl ss-free"><a href="\/ar\/tote\/">حقيبة صحراء<\/a> مجانًا ورصيد 30 درهمًا لطلبك القادم<\/span>/.test(pa) && /7\u201314 working days \u00b7 30-day returns<\/span><span class="ss-pl ss-free">/.test(pq));
    check('r190, r218 product page: Trail names the Trailhead Bag, never the tote; the bag on its own names only the credit', /<span class="ss-pl ss-free">Free <a href="\/products\/trailhead-bag\/">Trailhead Bag<\/a> and AED 30 credit/.test(pt) && !/ss-free">[^<]*<a href="\/tote\/"/.test(pt) && /<span class="ss-pl ss-free">AED 30 credit for your next order<\/span>/.test(pb));
    /* r218 (30 Dec 2026, Faheem): products and a clear size step sooner on phones. In a real browser: tools/shorter-path-test.js */
    {
      const bar = h => (/<aside class="sb-notop"[\s\S]*?<\/aside>/.exec(h) || [''])[0].replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replace(/&rsquo;/g, '\u2019').replace(/&[rl]arr;/g, '').trim();
      const EN_B = 'We make clothes, not trips. We are a UAE clothing brand and this is a free guide. We don\u2019t run or sell tours. See the clothes', AR_B = 'نصنع الملابس ولا ننظم الرحلات. نحن علامة ملابس إماراتية وهذا دليل مجاني. لا ننظم الجولات ولا نبيعها. شاهد الملابس';
      const locs = fs.readdirSync(path.join(__dirname, 'locations')).filter(d => fs.existsSync(path.join(__dirname, 'locations', d, 'index.html'))).map(d => 'locations/' + d), G = locs.concat(['places', 'camping', 'wadis', 'hiking', 'stargazing', 'best-beaches', 'desert-safari']);
      const badB = G.concat(['what-to-wear-desert-safari']).filter(p => bar(r(p + '/index.html')) !== EN_B || bar(r('ar/' + p + '/index.html')) !== AR_B);
      check('r218 guides: one short band on every guide, EN and AR', !badB.length, badB.slice(0, 5).join(' '));
      const badP = G.filter(p => [p, 'ar/' + p].some(q => { const h = r(q + '/index.html'), i = h.indexOf('class="sb-notop-px"'); return i < h.indexOf('class="sb-notop"') || h.split('class="sb-notop-px"').length !== 2 || !(q === p ? /Any prices here are charged by the sites and operators named\./ : /أي أسعار مذكورة هنا تحددها المواقع والجهات المذكورة\./).test(h); }));
      check('r218 guides: the line about prices is a small line at the end', !badP.length, badP.slice(0, 5).join(' '));
      const pd = fs.readdirSync(path.join(__dirname, 'products')).filter(h => fs.existsSync(path.join(__dirname, 'products', h, 'index.html'))), pp = pd.map(h => [h, r('products/' + h + '/index.html'), r('ar/products/' + h + '/index.html')]);
      check('r218 product pages: gone, EN and AR: the gift tick and sentence, "The model wears", "Free size exchange" above the sizes and in the bar', pp.every(x => !/ssb-ex|ss-gcard|ss-exch|Gift message and hidden prices|The model wears|What comes with your order|رسالة إهداء وإخفاء الأسعار/.test(x[1] + x[2])));
      check('r218 product pages: Al Ain, the AED 50 credit, the pair price, gift cards and size exchanges stay in the delivery section, EN and AR', pp.every(x => ['Al Ain included', 'AED 50 when you spend AED 359 or more', 'each extra one AED 179.50', 'we add a card with your message', 'Free returns and size exchanges within 30 days'].every(t => x[1].includes(t)) && ['والعين', '50 درهمًا عند الشراء بـ 359', '179.50', 'ونضيف بطاقة برسالتك'].every(t => x[2].includes(t))));
      check('r218 product pages: "Any 2 tees for AED 359" on the six Founding tees and the AED 199 Sahel tees only', pp.every(x => /ss-pair2/.test(x[1]) === (/ data-price="199"/.test(x[1]) && /<p class="ss-kind">(Graphic )?T-shirt/.test(x[1]))));
      check('r218 product pages: the model\u2019s size matches the photos, and Arabic says who wears it', ['liwa-falcon-hoodie-oversized|Model wears M|العارض يرتدي M', 'empty-quarter-regular|Model wears XL|العارض يرتدي XL', 'khor-fakkan-bay-tee-regular|Model wears S|العارضة ترتدي S', 'sahra-trail-2-in-1-short|Models wear M and L|مقاسات العارضين: M وL'].every(t => { const [h, e, a] = t.split('|'), x = pp.find(y => y[0] === h); return x[1].includes('>' + e + '</span>') && x[2].includes('>' + a + '</span>'); }) && !/Models? wears? /.test((/<div class="ssb-un">[\s\S]*?<\/div>/.exec(r('products/al-hamra-pearl-diver-hoodie-oversized/index.html')) || ['Model wears '])[0]));
    }
    check('r190 listing pages: a line under the opener names the tote and credit (Trail listings the Trailhead Bag)', ['t-shirts', 'shop', 'hoodies', 'ar/t-shirts'].every(f => /<p class="ho-free">/.test(r(f + '/index.html'))) && /<p class="ho-free">Every Sahra Trail order comes with a free <a href="\/products\/trailhead-bag\/">Trailhead Bag<\/a>/.test(r('activewear/index.html')));
    const cj = r('assets/sahra-cart.js');
    check('r190 bag: the UAE payment line names the Tabby instalment from AED 100', /T\('payTabby', \{ p: peekMoney\(/.test(cj) && cj.includes('Or 4 \\u00d7 <span class="sb-nw">{p}</span> with') && cj.includes("market() === 'uae' && cur === 'AED' && amt >= 100"));
  }
  /* r191 (11 Dec 2026, Faheem: "send IP, user agent, fbp/fbc, external_id and the matching event_id on every server event") */
  {
    const mp = fs.readFileSync(path.join(__dirname, 'assets', 'meta-pixel.js'), 'utf8'), mc = fs.readFileSync(path.join(__dirname, 'api', 'meta-capi.js'), 'utf8');
    check('r191 pixel: _fbp, _fbc (from fbclid) and a visitor ID are written on .sahraandbeyond.ae before the first event', /setCk\('_fbp', 'fb\.1\.'/.test(mp) && /setCk\('_fbc', 'fb\.1\.'/.test(mp) && /setCk\('sb_vid'/.test(mp) && /Domain=\.sahraandbeyond\.ae/.test(mp));
    check('r191 pixel: init carries the hashed external_id and every event waits for it, browser and server sharing one event_id', /if \(xid\) ud\.external_id = xid;/.test(mp) && /READY\.then\(function \(\) \{ send\(name, id, cd, userData\); \}\);/.test(mp) && /\{ eventID: id \}/.test(mp) && /event_id: id,/.test(mp) && /if \(XID\) payload\.external_id = XID;/.test(mp) && /payload\.fbp = fbp/.test(mp));
    check('r191 server: IP (Vercel header first), user agent, fbp, fbc, external_id and event_id on every event; ?fbtest marks only that tab', /x-vercel-forwarded-for/.test(mc) && /client_user_agent: req\.headers\['user-agent'\]/.test(mc) && /if \(fbp\) userData\.fbp = fbp;/.test(mc) && /if \(fbc\) userData\.fbc = fbc;/.test(mc) && /userData\.external_id = \[externalId\]/.test(mc) && /event_id: body\.event_id/.test(mc) && /\^TEST\[A-Z0-9\]\{2,16\}\$/.test(mc));
    check('r191 ViewContent: product pages (ProductGroup schema) fire it again', /d\['@type'\] === 'ProductGroup' && d\.hasVariant/.test(mp));
  }
  /* r192 (12 Dec 2026, outside checkout audit; Faheem chose auto-apply, honest Apple Pay, one returns phrase and 30 days) */
  {
    const cj = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-cart.js'), 'utf8'), wj = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-welcome.js'), 'utf8'), cc = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-cart.css'), 'utf8');
    check('r192 welcome code: a sign-up applies WELCOME50 to the cart and gives checkout the email; the email is never stored', /var WC_CODE = 'WELCOME50'/.test(cj) && /cartDiscountCodesUpdate/.test(cj) && /cartBuyerIdentityUpdate\(cartId:\$id,buyerIdentity:\$b\)/.test(cj) && /then\(syncWelcome\)/.test(cj) && /SahraCart\.applyWelcome\(email\)/.test(wj) && !/localStorage\.setItem\(WC_KEY, [^)]*email/.test(cj) && /id="sbWc"/.test(cj));
    check('r192 Apple Pay: named only where this browser can pay with it; Google Pay hidden inside Instagram/Facebook; Safari link there', /ApplePaySession\.canMakePayments\(\)/.test(cj) && /deAP\.classList\.add\('sb-ap'\)/.test(cj) && /\.sb-apw\{display:none\}/.test(cc) && /html\.sb-ap \.sb-apw\{display:inline\}/.test(cc) && /html\.sb-inapp \.sb-gpw\{display:none\}/.test(cc) && /'x-safari-' \+ coUrl\(CART\.checkoutUrl\)/.test(cj) && /<span class="sb-apw">Apple Pay \u00b7 <\/span>/.test(fs.readFileSync(path.join(__dirname, 'products', 'al-quaa-galaxy-regular', 'index.html'), 'utf8')));
    const pages = ['products/al-quaa-galaxy-regular', 'ar/products/al-quaa-galaxy-regular', 'gifts', 'christmas-gifts', 'size-guide', 'fit', 'matching-t-shirts', 'shop', 't-shirts'].map(f => path.join(__dirname, f, 'index.html')).filter(f => fs.existsSync(f)).concat([path.join(__dirname, 'policies.html'), path.join(__dirname, 'ar', 'policies.html')]);
    const old = pages.filter(f => /14-day returns|14-day exchanges|within 14 days|for 14 days, unworn|same 14 days|خلال 14 يومًا من التوصيل|إرجاع خلال 14 يومًا|استبدال مجاني خلال 14 يومًا/.test(fs.readFileSync(f, 'utf8')));
    check('r192 returns: 30 days everywhere, one phrase ("returns and size exchanges"); no page still says 14 days for returns', !old.length && /within 30 days of receiving it/.test(fs.readFileSync(path.join(__dirname, 'policies.html'), 'utf8')) && /free 30-day returns<\/span>/.test(fs.readFileSync(path.join(__dirname, 'products', 'al-quaa-galaxy-regular', 'index.html'), 'utf8')), old.join(' '));
  }
  /* r193 (13 Dec 2026, outside audit "Website fix list for Shopify"; Faheem chose all four offer and proof fixes, Marjan 18-20 Dec
     cancelled, "'Next working day' everywhere") */
  {
    const rf = f => { const p = path.join(__dirname, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; };
    const RVx = require('./reviews-render.js'), st = RVx.storeStats();
    const home = rf('index.html'), arHome = rf('ar/index.html'), wj = rf('assets/sahra-welcome.js');
    const polo = rf('products/sand-polo/index.html'), tee = rf('products/al-quaa-galaxy-regular/index.html'), sahel = rf('products/al-aqah-reef-tee-regular/index.html'), trailP = rf('products/sahra-trail-tee/index.html'), tote = rf('products/sahra-tote/index.html');
    check('r193 code on screen: the success lines name WELCOME50 with a Copy button, in English and Arabic, and say "AED 199 or more"', /var CODE = 'WELCOME50'/.test(wj) && /yes: t\('Your code is ' \+ CODE_HTML/.test(wj) && /data-sbc-copy/.test(wj) && /COPY_HTML/.test(wj) && /'رمزك هو ' \+ CODE_HTML/.test(wj) && /Your code is <b class="sbc-code" dir="ltr">WELCOME50<\/b>/.test(rf('desert-t-shirts/index.html')) && /رمزك هو <b class="sbc-code" dir="ltr">WELCOME50<\/b>/.test(rf('ar/desert-t-shirts/index.html')) && !/over AED 199/.test(wj.replace(/\/\*[\s\S]*?\*\//g, '')));
    check('r193 price line: AED 50 off shown beside the price on pieces of AED 199 or more only (the code minimum)', /<span class="sb-amt" data-aed="149">AED 149<\/span> with your first-order code/.test(tee) && /<span class="sb-amt" data-aed="179">AED 179<\/span> with your first-order code/.test(polo) && /179 درهمًا<\/span> مع رمز الطلب الأول/.test(rf('ar/products/sand-polo/index.html')) && (!tote || !/with your first-order code/.test(tote)));
    check('r193 store-wide reviews: every product title carries the store\'s verified count, read from content/reviews', st && st.n >= 1 && [tee, polo, sahel, trailP].every(h => new RegExp(st.avg.replace('.', '\\.') + ' &middot; ' + st.n + ' verified reviews across Sahra &amp; Beyond').test(h)) && /تقييم[^<]*موثّق[^<]*على كل قطع صحراء وما بعدها/.test(rf('ar/products/sand-polo/index.html')));
    check('r193 hero: the line under the heading carries the offer and the store score from the review files', new RegExp('<span class="op-lead">Tees drawn from real UAE places\\. </span><a class="sbc-hero" href="#welcome-code" data-sbc-open="hero">AED 50 off your first order of AED 199 or more\\. Get your code, valid 14 days\\.</a> <span class="hx-rv"><b aria-hidden="true">&#9733;&#9733;&#9733;&#9733;&#9733;</b> <span data-ar-rule="rv-hero\\|' + st.avg.replace('.', '\\.') + '\\|' + st.n + '">').test(home) && new RegExp(st.avg.replace('.', '\\.') + ' من ' + st.n).test(arHome) && !/data-hero-rv/.test(home));
    check('r193 homepage: no October pre-order question and no "on pre-order, 20% off" tile label', !/How does the pre-order for Sahel/.test(home) && !/on pre-order, 20% off/.test(home) && !/بطلب مسبق، بخصم 20%/.test(arHome));
    check('r193 Christmas: the top bar carries the UAE order-by line from 13 Dec until 2 pm UAE on 22 Dec', /from: Date\.UTC\(2026, 11, 12, 20, 0, 0\), href: '\/christmas-gifts\/',\s*en: 'Christmas in the UAE: order by 2 pm on Tue 22 Dec\.'/.test(wj) && /from: Date\.UTC\(2026, 11, 22, 10, 0, 0\), href: '\/christmas-gifts\/',\s*en: 'New Year\\u2019s Eve in the UAE: order by 2 pm on Wed 30 Dec\.'/.test(wj) && /from: Date\.UTC\(2026, 11, 30, 10, 0, 0\), href: '\/shop\/'/.test(wj));   /* r198: New Year until 2 pm UAE on 30 Dec */
    const D = require('./api/_passport-data.js');
    check('r193 Marjan cancelled: no stall stamp in the Passport and no stall line on its page', !D.CHECKPOINTS.some(c => c.kind === 'stall') && !/Marjan Winter Garden|at our stall/.test(rf('passport/index.html')) && !/حديقة الشتاء/.test(rf('ar/passport/index.html')));
    /* r199 (21 Dec 2026, Faheem: "Allow next-day in titles"): search titles and descriptions may say next-day; the page itself keeps "next working day" */
    const noMeta = h => h.replace(/<title>[\s\S]*?<\/title>/gi, '').replace(/<meta [^>]*>/gi, '').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/gi, '');
    const nd = ['index.html', 'shop/index.html', 't-shirts/index.html', 'products/al-quaa-galaxy-regular/index.html', 'products/al-aqah-reef-tee-regular/index.html', 'gifts/index.html', 'national-day/index.html'].filter(f => /next-day|Next-day/.test(noMeta(rf(f)).replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '')));
    const ndAr = ['ar/index.html', 'ar/products/al-quaa-galaxy-regular/index.html', 'ar/shop/index.html'].filter(f => /توصيل[^<]{0,20}في اليوم التالي/.test(noMeta(rf(f))));
    check('r193 next working day: no page promises "next-day" delivery; the Arabic says يوم العمل التالي', !nd.length && !ndAr.length && /Free next-working-day UAE delivery over AED 100/.test(wj), nd.concat(ndAr).join(' '));
    check('r193 returns schema: 30 days in the product and homepage return policy markup', /"merchantReturnDays":30/.test(tee) && /"merchantReturnDays":30/.test(home) && !/"merchantReturnDays":14/.test(tee + home + sahel));
  }
  /* r194 (16 Dec 2026): outside homepage audit (Faheem's notes on top) and the Liwa Falcon Hoodie */
  {
    const rf = f => { const p = path.join(__dirname, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; };
    const home = rf('index.html'), lf = rf('products/liwa-falcon-hoodie-oversized/index.html'), lfAr = rf('ar/products/liwa-falcon-hoodie-oversized/index.html'), cj = rf('assets/sahra-cart.js'), wj = rf('assets/sahra-welcome.js');
    const txt = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
    check('r194 offer: hero and every offer link say the AED 199 minimum and the 14 days', /data-sbc-open="hero">AED 50 off your first order of AED 199 or more\. Get your code, valid 14 days\.<\/a>/.test(home) && /AED 50 off your first order of AED 199 or more\. <span>Get your code, valid 14 days\.<\/span>/.test(rf('products/sand-polo/index.html')));
    check('r221 bag: the code line above the total, then Checkout, then delivery, Tabby and WhatsApp; no list of cards and wallets; the 30 days and size exchanges stay on the product pages and in the policies', (o => o.every((p, i) => p > 0 && (!i || p > o[i - 1])))(['id="sbWc"', 'id="sbSub"', 'id="sbGo"', 'id="sbFree"', 'id="sbTab"', 'id="sbInapp"', 'id="sbBagWa"'].map(x => cj.indexOf(x))) && !/Shop Pay, card|payUae|payX/.test(cj) && ['khor-fakkan-bay-tee-regular', 'al-quaa-galaxy-regular', 'the-sahel-polo'].every(h => /Free returns and size exchanges within 30 days/.test(fs.readFileSync(path.join(__dirname, 'products', h, 'index.html'), 'utf8'))) && /within 30 days of receiving it/.test(fs.readFileSync(path.join(__dirname, 'policies.html'), 'utf8')) && /[Ee]xchange/.test(fs.readFileSync(path.join(__dirname, 'policies.html'), 'utf8')));
    check('r194 bag: under AED 199 with the code in, the bag says how much more', /wcAdd: 'Add \{x\} to use your AED 50 code'/.test(cj) && /wcD\.applicable === false/.test(cj));
    check('r194 combining: the sign-up small print states only what a cart showed', /does not combine with Any 2 tees for AED 359; the free tote still comes with your order/.test(wj) && !/Passport credit can still be used/.test(wj + rf('capture.js')));
    check('r194 trust line under the hero button, and the AED 15 fee in the FAQ', /<p class="op-tr"><span class="sb-ship-uae">Free next-working-day UAE delivery on orders of AED 100 or more &middot; Free 30-day returns &middot; Cards, /.test(home) && /AED 15 below that/.test(home));
    check('r194 ambient sound button carries a visible label', /<button id="ambient" class="ambient-btn" aria-label="Desert sound, off"[^>]*>.*<span class="amb-l">Desert sound<\/span><\/button>/.test(home));
    /* r196 (17 Dec 2026, handoff Liwa-Falcon-flatlays): flat lays 01 and 02 under new names, 08 gone everywhere */
    /* r197 (17 Dec 2026, 18 Dec website handoff after the panel review) */
    (function () {
      const TOP = { 'khor-fakkan-beach': 'khor-fakkan-bay-tee-oversized', 'hajar-mountains': 'hajar-mountains-oversized', 'ras-al-khor': 'ras-al-khor-hoodie', 'liwa': 'liwa-falcon-hoodie-oversized', 'al-quaa-desert': 'al-quaa-galaxy-regular' };
      check('r197 guides: the matching piece opens each of the five guides (before the overview), with the delivery line, and closes it under "Wear this place" with two more drawn places', Object.keys(TOP).every(id => { const x = rf('locations/' + id + '/index.html'), a = rf('ar/locations/' + id + '/index.html'); const top = x.indexOf('<aside class="minitee" data-top="' + TOP[id] + '"'); return top > -1 && top < x.indexOf('id="overview"') && /class="minitee-ship"><span class="sb-ship-uae">Free next-working-day UAE delivery over AED 100/.test(x) && /<h2 id="lg-wear-h">Wear this place<\/h2>/.test(x) && (x.match(/<div class="lg-wear-m">([\s\S]*?)<\/div>/) || ['', ''])[1].split('<a href="/locations/').length === 3 && /ارتدِ هذا المكان/.test(a) && a.indexOf('data-top="' + TOP[id] + '"') > -1; }));
      check('r197 guides: the piece is also linked in the first screen, under the place name (EN and AR)', Object.keys(TOP).every(id => new RegExp('<a class="lg-hero-tee" href="/products/' + TOP[id] + '/"').test(rf('locations/' + id + '/index.html')) && new RegExp('<a class="lg-hero-tee" href="/ar/products/' + TOP[id] + '/"').test(rf('ar/locations/' + id + '/index.html'))));
      check('r197 header: on phones up to 400px the account icon steps back to the menu so the logo is never clipped', /@media\(max-width:400px\)\{\.sbn-acct\{display:none!important\}/.test(rf('assets/sahra-nav.css')) && /sbn-macct/.test(rf('assets/sahra-nav.js')));
      check('r197 products: "The place behind this design", and Hajar Oversized also links the Hajar Mountains guide', /The place behind this design: <a href="\/locations\/wadi-naqab\/">Wadi Naqab, RAK<\/a>, in the <a href="\/locations\/hajar-mountains\/">Hajar Mountains<\/a>\./.test(rf('products/hajar-mountains-oversized/index.html')) && /The place behind this design: <a href="\/locations\/khor-fakkan-beach\/">/.test(rf('products/khor-fakkan-bay-tee-oversized/index.html')) && !/>The place: <a/.test(rf('products/khor-fakkan-bay-tee-oversized/index.html')));
      check('r197 press and About: lockup, one-line boilerplate, name variants, best sellers, Passport', (x => /class="press-lock"><img src="\/logo\/mark-full-dark\.png" alt="Sahra &amp; Beyond"/.test(x) && /Sahra &amp; Beyond: Wear a place, not a logo\. Designed in the UAE for everyone who loves it\./.test(x) && /also written Sahra and Beyond/.test(x) && (x.match(/<ul class="press-best">([\s\S]*?)<\/ul>/) || ['', ''])[1].split('<li>').length === 9 && /href="\/passport\/">Sahra Passport/.test(x))(rf('press/index.html')) && /You may also see us written as Sahra and Beyond/.test(rf('about/index.html')));
      check('r197 hubs: /hiking/, /wadis/, /mountain-escapes/ name the Sahra Trail pieces', ['hiking', 'wadis', 'mountain-escapes'].every(f => /<nav class="hub-tw"[^>]*><h2>What to wear on the trail<\/h2>[\s\S]*?href="\/products\/sahra-trail-tee\/"/.test(rf(f + '/index.html'))));
      const idx = JSON.parse(rf('search-index.json')), nav = rf('assets/sahra-nav.js');
      check('r197 header search: icon and panel in sahra-nav.js; the index lists pieces, places and collections with Arabic names and Arabic URLs; no sold-out piece', /className = 'sbn-srch'/.test(nav) && /fetch\('\/search-index\.json'/.test(nav) && idx.some(e => e.k === 'p' && e.u === '/products/liwa-falcon-hoodie-oversized/' && /صقر ليوا/.test(e.a)) && idx.some(e => e.k === 'l' && e.u === '/locations/hajar-mountains/') && idx.some(e => e.k === 'c' && e.u === '/hoodies/') && idx.every(e => e.a && e.ua === '/ar' + e.u) && idx.filter(e => e.k === 'p').every(e => { const st = JSON.parse(rf('content/stock.json')).stock[e.u.split('/')[2]]; return !st || Object.keys(st).some(k => st[k]); }));
      check('r197 UX: hero stars on their own line; the product page ticks carry the pair price; bag Checkout sits under the total', /\.op-d \.hx-rv\{display:block;/.test(home) && !/class="ss-pair sb-aed-only">Any two/.test(rf('products/khor-fakkan-bay-tee-oversized/index.html')) && /<span class="ss-pl ss-pair2 sb-aed-only">Any 2 tees for AED 359<\/span>/.test(rf('products/khor-fakkan-bay-tee-oversized/index.html')) && (c => c.indexOf('id="sbGo"') < c.indexOf('id="sbFree"') && c.indexOf('id="sbSub"') < c.indexOf('id="sbGo"'))(rf('assets/sahra-cart.js')));
      check('r197 readability: the smallest shopper text is 13px and #444F52 in the legibility layer, on every page', /html body \.pcard-place,html body \.ss-fitm,[^{]*\{font-size:13px!important\}/.test(rf('legibility.js')) && /html body \.pcard-place,html body \.ss-fitm[^{]*\{color:#444F52\}/.test(home) && /html body \.lg-hero \.lg-credit\{top:auto;bottom:56px/.test(rf('locations/khor-fakkan-beach/index.html')));
    })();
    /* r198 (18 Dec 2026, claude/HANDOFF-Website-gift-card-18-Dec-2026.md): the card for orders marked as a gift */
    (function () {
      const cj = rf('assets/sahra-cart.js'), wj2 = rf('assets/sahra-welcome.js'), nyp = f => fs.existsSync(path.join(__dirname, f)) ? rf(f) : '', xm = nyp('christmas-gifts/index.html'), gf = rf('gifts/index.html'), xa = nyp('ar/christmas-gifts/index.html'), pk = rf('products/khor-fakkan-bay-tee-oversized/index.html'), pa = rf('ar/products/khor-fakkan-bay-tee-oversized/index.html');
      const all = [cj, wj2, xm, gf, xa, pk, pa, home].join('\n');
      check('r198 bag, r203: the gift row says "a card with your message"; the box is still in the bag', !/CARD_SEASON|Merry Christmas/.test(cj) && /STR\.en\.gift = 'This is a gift \\u00b7 we add a card with your message'/.test(cj) && /STR\.en\.giftNote = 'We write your message on a card and pack it with their piece\.'/.test(cj) && /maxlength="250"/.test(cj) && /id="sbGiftChk"/.test(cj) && (cj.match(/STR\.ar\.gift = /g) || []).length === 1);
      /* r217 (31 Dec 2026, Faheem): the short "Added to your bag" panel. In a real browser: tools/bag-panel-test.js */
      const cc = rf('assets/sahra-cart.css'), pn = cj.slice(cj.indexOf('id="sbPeek"'), cj.indexOf("while (wrap.firstChild)"));
      check('r217 bag panel: the free tote and credit line, the gift link, the Total row and the timer are gone, with their words and styles', !/pkFree|pkGift|sbPkFree|sbPkGift|sbPkTot|gift_link|peekT\b/.test(cj) && !/sb-pk-(free|gift|tot)\b/.test(cc) && !/T\('total'\)/.test(pn) && (pn.match(/<button|<a /g) || []).length === 3);
      check('r217 bag panel: measured as bag_panel_shown and bag_panel_action (checkout, view_bag, close)', /window\.track\('bag_panel_shown', \{\}\)/.test(cj) && /window\.track\('bag_panel_action', \{ action: a \}\)/.test(cj) && ["hidePeek('view_bag')", "hidePeek('close')", "panelAction('checkout')"].every(x => cj.includes(x)));
      check('r217 bag: the bag itself still lists the free tote, the credit and the gift box', /toteSub/.test(cj) && /creditSub/.test(cj) && /id="sbGiftMsg"/.test(cj));
      check('r198 top bar: the card rotates in beside Christmas, then New Year (order by 2 pm Wed 30 Dec), then gone', /alt: \{ en: 'Marked as a gift\? We add a card with your message\.'/.test(wj2) && (wj2.match(/alt: \{ en:/g) || []).length === 2 && /setInterval\(function \(\) \{ bar\.classList\.toggle\('sbw-alt2'\); \}, 6000\)/.test(wj2) && /prefers-reduced-motion/.test(wj2));
      check('r198 pages, r203: r218: product pages carry the UAE gift line in the delivery details only; the gift pages open with "A card with every gift" and answer "Can you add a card?" in the FAQ and its schema; the homepage has the line until 31 Dec', !/ss-gcard/.test(pk + pa) && /<p class="[^"]* sb-ship-uae">Gift\? Tick \u201cThis is a gift\u201d in your bag and we add a card with your message\./.test(pk) && /sb-ship-uae"[^>]*>هدية؟/.test(pa) && [xm, gf].filter(Boolean).every(x => /<h2 id="gcardH">A card with every gift<\/h2>/.test(x) && x.indexOf('id="gcardH"') < x.indexOf('class="faq"') && /"name":"Can you add a card\?"/.test(x.replace(/\s/g, ' ').replace(/": "/g, '":"').replace(/", "/g, '","')) ) && (!xa || /بطاقة مع كل هدية/.test(xa)) && /<p class="hs-gcard sb-ship-uae"/.test(home) === (Date.now() < Date.UTC(2026, 11, 31, 20, 0, 0)));
      check('r198 copy: the card is never promised for every order, no countdown or exclamation in the new lines', !/(every order|with every purchase)[^.]{0,60}card/i.test(all) && !/Marked as a gift\?[^<']*!/.test(all) && !/A card with every gift[^<]*!/.test(all));
    })();
    /* r201 (22 Dec 2026, Faheem): the Al Hamra Pearl Diver Hoodie, built as the Liwa Falcon Hoodie; images 01 and 02 are studio mock-ups, 03 to 05 the print artwork.
       r202 (26 Dec 2026, Faheem): no Mock-up tag on them, as the Sahel Polo and Al Qudra Lakes Tee; the note in Details stays */
    (function () {
      const H = 'al-hamra-pearl-diver-hoodie-oversized', pg = rf('products/' + H + '/index.html'), pa = rf('ar/products/' + H + '/index.html');
      const title = h => (h.match(/<title>([^<]*)<\/title>/) || [])[1], meta = h => (h.match(/<meta name="description" content="([^"]*)"/) || [])[1];
      const cardOf = (h, x) => (h.match(/<article class="pcard[\s\S]*?<\/article>/g) || []).filter(c => c.includes('data-handle="' + (x || H) + '"'));
      check('r201: page in EN and AR, own label, line, five images in order, AED 229, Passport line', /<span>New<\/span> \u00b7 <a href="\/locations\/al-jazirah-al-hamra\/">Al Jazirah Al Hamra<\/a>/.test(pg) && /<p class="ss-lede">A pearl diver follows the rope down to the oyster beds\.<\/p>/.test(pg) && [...pg.matchAll(/<figure class="ss-v[^>]*id="ssV-[^>]*data-full="[^"]*\/(ph-apdh-[a-z0-9-]+)-1200/g)].map(m => m[1]).join() === 'ph-apdh-01-back-mock,ph-apdh-02-front-mock,ph-apdh-03-back-print,ph-apdh-04-detail-diver,ph-apdh-05-detail-oysters' && /data-aed="229"/.test(pg) && /class="pp-here"/.test(pg) && /هودي غواص اللؤلؤ في الحمرا/.test(pa) && /جديد<\/span>/.test(pa));
      check('r201/r202: no photo on the page is tagged Mock-up; 03 to 05 are captioned Print artwork, 01 and 02 carry no caption', [pg, pa].every((h, i) => { const f = [...h.matchAll(/<figure class="ss-v[^>]*data-full="[^"]*\/ph-apdh-0(\d)[^>]*>/g)]; return f.length === 5 && f.every(m => !/data-mock/.test(m[0]) && m[0].includes(+m[1] < 3 ? 'data-cap=""' : 'data-cap="Print artwork"')) && !/<span class="ss-mock">/.test(h) && /<span class="ss-mock" hidden>/.test(h); }) && /Print artwork/.test(rf('assets/sahra-ar-ui.js')) && /رسمة الطبعة/.test(rf('assets/sahra-ar-ui.js')));
      check('r201: the image note is exact, and no line says photographed, arrive or sample', pg.includes('The hoodie images are studio mock-ups made with the real print artwork. Photos of the finished hoodie will follow.') && !/Photographed from the real piece|close-ups are photographed|when they arrive|from the sample/.test(pg));
      const seq = c => (c.match(/<img[^>]*>/g) || []).map(t => (t.match(/(ph-apdh-[a-z0-9-]+?)-(?:480|720|1200)\./) || [])[1]).filter(Boolean).join();
      const lists = ['index.html', 'shop/index.html', 'hoodies/index.html', 'men/index.html', 'women/index.html', 'ras-al-khaimah/index.html'];
      check('r201: a card on the homepage, /shop/, /hoodies/, /men/, /women/ and /ras-al-khaimah/, EN and AR, showing only the two studio images, the back view first (r202: no Mock-up tag)', lists.every(f => ['', 'ar/'].every(d => { const c = cardOf(rf(d + f)); return c.length === 1 && !/نموذج توضيحي|mock-up/i.test(c[0]) && seq(c[0]) === 'ph-apdh-01-back-mock,ph-apdh-02-front-mock'; })), lists.join());
      /* r202 (26 Dec 2026, Faheem): the Mock-up tag and alt note are gone from the hoodie everywhere, EN and AR; the only line that says mock-up is the note in Details */
      const NOTE = { '': 'The hoodie images are studio mock-ups made with the real print artwork. Photos of the finished hoodie will follow.', 'ar/': 'صور الهودي نماذج توضيحية من الاستوديو أُعدّت برسمة الطبعة الحقيقية. وسنضيف صور الهودي النهائي لاحقًا.' };
      const MK = /mock-up|نموذج توضيحي|نماذج توضيحية/i, bare = h => h.replace(/<!--[\s\S]*?-->|<style[\s\S]*?<\/style>|<script(?![^>]*ld\+json)[\s\S]*?<\/script>/g, '').replace(/<span class="ss-mock" hidden>[^<]*<\/span>/g, '');
      check('r202: the product page says mock-up once only, in the Details note, EN and AR (no tag, alt, share or schema text)', ['', 'ar/'].every(d => { const h = bare(d ? pa : pg); return h.split(NOTE[d]).length === 2 && !MK.test(h.replace(NOTE[d], '')); }));
      check('r202: no Mock-up tag or "studio mock-up" alt with the hoodie on any list, place page, /places/ or the tee pages that link to it, EN and AR', ['', 'ar/'].every(d => lists.concat('locations/al-jazirah-al-hamra/index.html', 'places/index.html', 'products/liwa-falcon-hoodie-oversized/index.html', 'products/al-hamra-pearl-diver-tee-regular/index.html').every(f => { const h = bare(rf(d + f)); return !/>\s*(Mock-up|نموذج توضيحي)\s*</.test(h) && !/alt="[^"]*(studio mock-up|نموذج توضيحي)[^"]*"/.test(h) && !/\(mock-up\)|\(نموذج توضيحي\)|The image is a studio mock-up/.test(h); })));
      check('r202: every slideshow of the hoodie opens on the back view, then the front, and never shows the artwork', ['', 'ar/'].every(d => lists.concat('locations/al-jazirah-al-hamra/index.html', 'products/liwa-falcon-hoodie-oversized/index.html').every(f => { const g = (rf(d + f).match(/data-cycle[^>]*>(?:\s*<img[^>]*>)+/g) || []).filter(x => /ph-apdh/.test(x)); return g.length && g.every(x => seq(x) === 'ph-apdh-01-back-mock,ph-apdh-02-front-mock'); })));
      check('r202: the bag has no Mock-up label for any piece', /var MOCKS = \{\}/.test(cj));
      const hs = [...rf('shop/index.html').matchAll(/<article class="pcard[^>]*data-handle="([^"]+)"/g)].map(m => m[1]);
      check('r201: second on /shop/, after the Liwa Falcon Hoodie, with a New tag', hs[0] === 'liwa-falcon-hoodie-oversized' && hs[1] === H && /<em class="new-b">New<\/em>/.test(cardOf(rf('shop/index.html'))[0]));
      check('r201: not in any Sahel list, page or count', !new RegExp('href="/products/' + H).test(rf('sahel/index.html') + rf('new/index.html')) && /Nine designs/.test(rf('assets/sahra-nav.js')) && !/khor-fakkan-hoodie\|al-hamra-pearl-diver\|/.test(cj));
      check('r201 SEO: the hoodie is described as a fleece hoodie, EN and AR, never with the tee\'s line', title(pg) === 'Al Hamra Pearl Diver Hoodie from RAK, Oversized Fit' && /Hoodie from RAK, Oversized fit: navy cotton fleece, a pearl diver and dhow printed on the back/.test(meta(pg)) && meta(pg).length <= 160 && !/navy cotton, a pearl/.test(pg) && /هودي/.test(title(pa)) && /فليس/.test(meta(pa)) && !/تيشيرت/.test(title(pa) + meta(pa)) && !/\u0651/.test(title(pa)));
      const TT = { regular: 'Al Hamra Pearl Diver T-Shirt from RAK, Relaxed Fit', oversized: 'Al Hamra Pearl Diver T-Shirt from RAK, Oversized Fit', 'super-oversized': 'Al Hamra Pearl Diver T-Shirt from RAK, Super Oversized Fit' };
      const TA = { regular: 'تيشيرت غواص اللؤلؤ في الحمرا من رأس الخيمة، قصة مريحة', oversized: 'تيشيرت غواص اللؤلؤ في الحمرا من رأس الخيمة، قصة أوفرسايز', 'super-oversized': 'تيشيرت غواص اللؤلؤ في الحمرا من رأس الخيمة، قصة سوبر أوفرسايز' };
      check('r201: the Pearl Diver Tee pages keep their titles and cotton line; one link to the hoodie each, and one back', Object.keys(TT).every(f => { const e = rf('products/al-hamra-pearl-diver-tee-' + f + '/index.html'), a = rf('ar/products/al-hamra-pearl-diver-tee-' + f + '/index.html'); return title(e) === TT[f] && title(a) === TA[f] && /navy cotton, a pearl diver and dhow/.test(meta(e)) && !/fleece/.test(meta(e)) && [e, a].every(h => (h.match(new RegExp('<a href="(/ar)?/products/' + H + '/"', 'g')) || []).length === 1); }) && (pg.match(/<a href="\/products\/al-hamra-pearl-diver-tee-/g) || []).length === 1, Object.keys(TT).map(f => title(rf('products/al-hamra-pearl-diver-tee-' + f + '/index.html')) + ' | ' + title(rf('ar/products/al-hamra-pearl-diver-tee-' + f + '/index.html'))).join('\n      '));
      const pl = rf('locations/al-jazirah-al-hamra/index.html'), rk = rf('ras-al-khaimah/index.html');
      check('r201: on the Al Jazirah Al Hamra page the tee leads and the hoodie follows as a new piece', /class="minitee" data-top="al-hamra-pearl-diver-tee-/.test(pl) && pl.indexOf('id="tee" data-match="sahel"') > -1 && pl.indexOf('id="tee" data-match="sahel"') < pl.indexOf('id="piece-new"') && pl.indexOf('/products/' + H + '/', pl.indexOf('id="piece-new"')) > -1);
      check('r201: /ras-al-khaimah/ names the hoodie in the title, H1, intro and the "where can I buy" answer', /<title>Ras Al Khaimah T-Shirts &amp; Hoodies: Pearl Diver &amp; Hajar/.test(rk) && title(rk).replace(/&amp;/g, '&').length <= 60 && meta(rk).replace(/&amp;/g, '&').length <= 160 && /<h1[^>]*>Ras Al Khaimah T-Shirts &amp; Hoodies<\/h1>/.test(rk.replace(/<span class="nw">([^<]*)<\/span>/g, '$1')) && /The Al Hamra Pearl Diver Hoodie is AED 229, in the Oversized fit/.test(rk) && /The Al Hamra Pearl Diver Hoodie comes from the same town/.test(rk));
      check('r201: Passport checkpoint, back-in-stock list, bag thumbnail, search, sitemap and share image', /id: 'al-hamra'[\s\S]{0,700}'al-hamra-pearl-diver-hoodie-oversized'/.test(rf('api/_passport-data.js')) && rf('api/subscribe.js').includes("'" + H + "'") && (cj.match(/'al-hamra-pearl-diver-hoodie-oversized': 'ph-apdh-01-back-mock'/g) || []).length === 2 && JSON.parse(rf('search-index.json')).some(e => e.u === '/products/' + H + '/' && /هودي غواص/.test(e.a)) && ['/products/', '/ar/products/'].every(u => rf('sitemap.xml').includes('https://www.sahraandbeyond.ae' + u + H + '/')) && /<meta property="og:image" content="[^"]*og\/ph-apdh-01-back-mock-og\.jpg"/.test(pg) && fs.existsSync(path.join(__dirname, 'assets/preorder/og/ph-apdh-01-back-mock-og.jpg')));
      check('r201 copy: no fabric weights, exclamation marks or em dashes in the hoodie\'s own text', !/\bGSM\b|\b\d{3} ?gsm\b/i.test(txt(pg)) && !/(pearl diver|oyster|dhow|mock-ups)[^<.]*!/i.test(txt(pg)) && !/Pearl Diver Hoodie[^<]{0,3}(—|&mdash;)/.test(pg));
    })();
    check('r196 Liwa Falcon: flat lay 01 leads, no rail photo and no old chest-mark photo (08-detail-chest-mark) on any page or in the bag', ['products/liwa-falcon-hoodie-oversized/index.html', 'ar/products/liwa-falcon-hoodie-oversized/index.html', 'shop/index.html', 'hoodies/index.html', 'locations/liwa/index.html', 'index.html'].every(f => { const x = rf(f); return !/ph-lfal-08-detail|ph-lfal-01-back-(480|720|1200)|ph-lfal-02-front-(480|720|1200)/.test(x); }) && /'liwa-falcon-hoodie-oversized': 'ph-lfal-01-back-flat'/.test(rf('assets/sahra-cart.js')) && !fs.existsSync(path.join(__dirname, 'assets/preorder/ph-lfal-08-detail-chest-mark-720.webp')) && lf.indexOf('ph-lfal-01-back-flat') > -1 && lf.indexOf('ph-lfal-01-back-flat') < lf.indexOf('ph-lfal-02-front-flat') && /laid flat, with the falcon print/.test(lf) && fs.existsSync(path.join(__dirname, 'assets/preorder/og/ph-lfal-01-back-flat-og.jpg')) && !/on a rail/i.test(txt(lf)));
    check('Liwa Falcon Hoodie: page, eight photos, its own label, Passport line, no GSM, no exclamation mark', !!lf && ['01-back-flat', '02-front-flat', '09-worn-back-dune', '08-worn-front', '07-worn-back', '10-worn-print', '05-detail-night-wing', '06-detail-moreeb-palms'].every(k => lf.indexOf('ph-lfal-' + k) > -1) && /<span>New<\/span> \u00b7 <a href="\/locations\/liwa\/">Liwa<\/a>/.test(lf) && /class="pp-here"/.test(lf) && !/GSM|gsm/.test(txt(lf)) && !/A saker[^<]*!/.test(lf) && /هودي صقر ليوا|صقر الحرّ/.test(lfAr));
    /* r205 (28 Dec 2026): the Liwa Falcon Hoodie's first worn photos */
    (() => {
      const H = 'liwa-falcon-hoodie-oversized', W = ['09-worn-back-dune', '08-worn-front', '07-worn-back', '10-worn-print'].map(k => 'ph-lfal-' + k);
      const ORDER = ['ph-lfal-01-back-flat', 'ph-lfal-02-front-flat', ...W, 'ph-lfal-05-detail-night-wing', 'ph-lfal-06-detail-moreeb-palms'];
      const figs = h => [...h.matchAll(/<figure class="ss-v[^>]*>/g)].map(m => m[0]);
      const at = (t, a) => (t.match(new RegExp(a + '="([^"]*)"')) || [])[1] || '';
      const en = lf, ar = lfAr, both = [en, ar];
      const key = t => (at(t, 'data-full').match(/ph-lfal-[a-z0-9-]+?(?=-1200)/) || [at(t, 'data-v')])[0];
      check('r205: eight photos in the approved order, then the size chart, EN and AR', both.every(h => figs(h).map(key).join() === ORDER.concat('chart').join()), figs(en).map(key).join());
      check('r205: "Model wears M" on the four worn photos only, EN and AR', figs(en).every(t => at(t, 'data-cap') === (W.includes(key(t)) ? 'Model wears M' : '')) && figs(ar).every(t => W.includes(key(t)) ? /M/.test(at(t, 'data-cap')) : at(t, 'data-cap') === ''), figs(ar).map(t => at(t, 'data-cap')).join(' | '));
      { const css = rf('assets/sahra-rtl.css'), own = css.match(/html\[dir="rtl"\] \.ss-stage\[data-handle="([^"]+)"\] \.ss-cap[^{]*\{[^}]*\}/g) || [];
        check('r205: the Arabic size label sits top left on the Liwa Falcon Hoodie only; every other piece keeps it top right', own.length === 1 && own.every(x => x.includes(H)) && /right:auto;left:8px;top:8px/.test(own[0]) && /html\[dir="rtl"\] \.ss-cap:not\(#sb-ar-a\)\{left:auto;right:12px/.test(css) && ar.includes('data-handle="' + H + '"')); }
      check('r205: M is marked as the model\'s size in the size chart, EN and AR', both.every(h => figs(h).some(t => at(t, 'data-v') === 'chart' && at(t, 'data-msize') === 'M')) && /Model wears <bdi>M<\/bdi>/.test(en));
      check('r205: no model height and no Mock-up label on the photos', both.every(h => !/\b1[5-9]\d ?(cm|سم) (tall|طول)|model is 1\d\d|data-mock="1"/i.test(h)) && /class="ss-mock" hidden/.test(en));
      const ALT = ['Liwa Falcon Hoodie in black worn on a sand dune, back view, with the falcon print', 'Front of the Liwa Falcon Hoodie in black, worn, with the embroidered Sahra mark on the chest', 'Back of the Liwa Falcon Hoodie worn in low sun, one arm raised, with the falcon print across the shoulders', 'Close-up of the falcon print on the back of the Liwa Falcon Hoodie, worn'];
      check('r205: the four approved alt texts, and none left in English on the Arabic page', ALT.every(a => en.includes('alt="' + a + '"') && !ar.includes(a)));
      const stacks = h => [...h.matchAll(new RegExp('<a\\b[^>]*href="(?:/ar)?/products/' + H + '/"[^>]*>[\\s\\S]*?</a>', 'g'))].map(m => m[0]).filter(x => /ph-lfal/.test(x));
      const lead = x => [...x.matchAll(/<img\b[^>]*>/g)].map(m => (m[0].match(/ph-lfal-[a-z0-9-]+?(?=-(?:480|720)\.webp)/) || [''])[0]);
      const PG = ['index.html', 'shop/index.html', 'hoodies/index.html', 'men/index.html', 'women/index.html', 'locations/liwa/index.html', 'abu-dhabi/index.html', 'products/al-hamra-pearl-diver-hoodie-oversized/index.html'];
      const bad = PG.concat(PG.map(f => 'ar/' + f)).filter(f => { const s = stacks(rf(f)); return !s.length || s.some(x => lead(x).join() !== (/data-cycle/.test(x) ? W.join() : W[0])) || /ph-lfal-0[1-6]-/.test(s.join('')); });
      check('r205: every card of the hoodie shows the four worn photos, opening on 09, EN and AR', !bad.length, bad.map(f => f + ': ' + stacks(rf(f)).map(x => lead(x).join('+')).join(' / ')).join('\n      '));
      check('r205: the place tile on /places/ opens on 09 too', stacks(rf('places/index.html')).every(x => lead(x).join() === W[0]));
      check('r205: share image unchanged; structured data starts with the flat lay, then the four worn photos', both.every(h => /<meta property="og:image" content="[^"]*og\/ph-lfal-01-back-flat-og\.jpg"/.test(h)) && (() => { const m = en.match(/"image":\[([^\]]*)\]/); const k = m ? m[1].match(/ph-lfal-[a-z0-9-]+?(?=-og|-1200)/g) : []; return k.slice(0, 5).join() === [ORDER[0], ...W].join(); })());
      const cap = h => (h.match(/<caption>([^<]*)<\/caption>/) || [])[1] || '';
      check('r205: the size chart heading is "Oversized hoodie" on the two hoodies outside Sahel, EN and AR', [H, 'al-hamra-pearl-diver-hoodie-oversized'].every(h => cap(rf('products/' + h + '/index.html')) === 'Oversized hoodie &middot; measured flat' && /^هودي أوفرسايز/.test(cap(rf('ar/products/' + h + '/index.html')))));
      check('r205: the Sahel hoodies keep their own chart heading, and no Sahel page shows the Liwa photos', cap(rf('products/khor-fakkan-hoodie-oversized/index.html')) === 'Sahel &middot; hoodies, Oversized fit &middot; measured flat' && !/ph-lfal/.test(rf('sahel/index.html')));
      check('r205: every new photo has its three sizes', W.every(k => [480, 720, 1200].every(s => fs.existsSync(path.join(__dirname, `assets/preorder/${k}-${s}.webp`)))));
    })();
    check('Liwa Falcon Hoodie: on /shop/ with a New tag, on /hoodies/ and the Liwa page; not in any Sahel list', /<em class="new-b">New<\/em>/.test(rf('shop/index.html')) && /href="\/products\/liwa-falcon-hoodie-oversized\/"/.test(rf('hoodies/index.html')) && /id="piece-new"/.test(rf('locations/liwa/index.html')) && !/class="sh-sc" href="\/products\/liwa-falcon/.test(rf('sahel/index.html')));
  }
  /* 12 Nov 2026: one brand palette (Faheem: "B"). */
  {
    const PG = require('./palette-guard.js'); const sc = PG.scan();
    check('palette: no colour outside the brand palette on any built page', sc.off.size === 0, [...sc.off.keys()].slice(0, 6).join(' '));
    check('palette: the eight Passport colours (29 Nov 2026)', PG.PALETTE.ground === 'E9ECE6' && PG.PALETTE.panel === 'CFDAD5' && PG.PALETTE.ink === '111A1F' && PG.PALETTE.soft === '444F52' && PG.PALETTE.mute === '5A6568' && PG.PALETTE.accent === '3B2F5C' && PG.PALETTE.frond === 'C6D34A' && PG.PALETTE.line === 'BFC6C0');
    const ab = fs.readFileSync(path.join(__dirname, 'about', 'index.html'), 'utf8'), sh = fs.readFileSync(path.join(__dirname, 'sahel', 'index.html'), 'utf8');
    check('palette: About and Sahel carry no navy or purple ground', !/#0E0A1F|#14102A|#39295A|#0E1A2E|#0B1526|rgba?\(20, ?16, ?42|rgba?\(14, ?26, ?46/i.test(ab + sh));
    check('palette: the sign-up block is a solid ink ground', /\.news\{[^}]*#111A1F/.test(fs.readFileSync(path.join(__dirname, 'men', 'index.html'), 'utf8')));
  }
  /* 12 Nov 2026 (Faheem: "Why does judge me review sync keep failing"; "As written, automatic"). A new
     Judge.me review must never need a new Arabic dictionary entry, or the twice-daily sync stops at the
     Arabic parity check, as it did from 11 Nov. Review-driven elements carry data-ar-rule and are written
     in Arabic by rule (ar-reviews.js). */
  {
    const AM = require('./ar-mirror.js')._test, AR = require('./ar-reviews.js');
    const dict = AM.loadDict();
    const keysOf = h => { const k = []; AM.extractPage(h, x => k.push(x)); return k; };
    const page = { url: '/x/', rel: 'x/index.html' };
    const mirror = h => AM.mirrorPage('<html><head></head><body>' + h + '</body></html>', page, dict, () => false, new Set(), new Set(), new Set());
    const card = '<li class="rv-card"><span class="rv-stars" aria-hidden="true">★★★★☆</span> <span class="rv-about" data-ar-rule="rv-on|Qqq Piece">On Qqq Piece</span> <strong class="rv-title" data-ar-rule="ugc">Zzq title never seen</strong> <p class="rv-text" data-ar-rule="ugc">Zzq body never seen before.</p> <span class="rv-photos"><a class="rv-photo-a" href="https://x/y.jpg" aria-label="Open customer photo full size"><img class="rv-photo" src="https://x/y.jpg" alt="Customer photo of Qqq Piece" data-ar-rule="rv-alt|Qqq Piece"></a></span> <span class="rv-meta" data-ar-rule="rv-meta|1|2027-01">Zed Buyer · Verified buyer · January 2027</span> <a class="rv-more" href="/products/q/#reviews"><span data-ar-rule="rv-see|Qqq Piece">See it on Qqq Piece &rarr;</span></a> <p class="rv-reply" data-ar-rule="rv-reply"><strong>Sahra &amp; Beyond:</strong> Zzq reply never seen.</p></li>';
    const agg = '<div class="rv-aggregate"><span class="rv-stars" aria-hidden="true">★★★★☆</span> <span class="rv-score">4.8 / 5</span> <span class="rv-count" data-ar-rule="rv-from|41|39">from 41 reviews &middot; 39 verified buyers</span></div>';
    const fresh = keysOf('<ul>' + card + '</ul>' + agg).filter(k => dict[k] == null);
    check('reviews: a review nobody has translated adds no string to the Arabic to-do list', fresh.length === 0, fresh.join(' | ').slice(0, 200));
    const ar = mirror('<ul>' + card + '</ul>' + agg);
    check('reviews: on the Arabic page the review stays as written and its labels are in Arabic', /<p class="rv-text" data-ar-rule="ugc" dir="auto"><span class="rv-lang" dir="rtl" lang="ar">بالإنجليزية<\/span> Zzq body never seen before\.<\/p>/.test(ar) && ar.indexOf('Zed Buyer · مشترٍ موثّق · يناير 2027') > -1 && ar.indexOf('من 41 تقييمًا &middot; 39 مشتريًا موثّقًا') > -1 && ar.indexOf('alt="صورة من عميل: Qqq Piece"') > -1 && !/<arx-/.test(ar), ar.slice(ar.indexOf('<body>'), ar.indexOf('<body>') + 300));
    const name = '<span class="pcard-b"><a class="pcard-t" href="/products/q/">Qqq Piece</a>', rest = '<span class="pcard-place">Inspired by Qqq</span></span>';
    const rated = '<span class="pcard-rv" data-ar-rule="rv-card|5.0|1"><span class="rv-stars" aria-hidden="true">★★★★★</span><span class="pcard-rv-n">5.0 · 1 review</span></span>';
    check('reviews: a card has the same Arabic key with and without its first review', keysOf(name + rated + rest).join('|') === keysOf(name + rest).join('|') && keysOf(name + '\n ' + rated + '\n ' + rest).join('|') === keysOf(name + '\n \n ' + rest).join('|'), keysOf(name + rated + rest).join('|'));
    check('reviews: Arabic counts agree in number', AR.reviews(1) === 'تقييم واحد' && AR.reviews(2) === 'تقييمان' && AR.reviews(2, true) === 'تقييمين' && AR.reviews(7) === '7 تقييمات' && AR.reviews(19) === '19 تقييمًا' && AR.reviews(100) === '100 تقييم' && AR.buyers(2) === 'مشتريان موثّقان' && AR.buyers(7) === '7 مشترين موثّقين');
    const RVsrc = fs.readFileSync(path.join(__dirname, 'reviews-render.js'), 'utf8'), POsrc = fs.readFileSync(path.join(__dirname, 'preorder-page.js'), 'utf8');
    check('reviews: every review-driven element is marked for the Arabic rules', ['class="pcard-rv" data-ar-rule="rv-card|', 'class="pdp-rating-n" data-ar-rule="rv-line|', '<q data-ar-rule="ugc">', 'class="rv-title" data-ar-rule="ugc"', 'class="rv-text" data-ar-rule="ugc"', 'class="rv-meta" data-ar-rule="rv-meta|', 'class="rv-count" data-ar-rule="rv-from|', 'class="rv-about" data-ar-rule="rv-on|', 'class="rv-reply" data-ar-rule="rv-reply"', 'data-ar-rule="rv-alt|'].every(x => RVsrc.indexOf(x) > -1) && (RVsrc.match(/class="rv-text(\$\{LONG\(r\.body\)\})?" data-ar-rule="ugc"/g) || []).length === 2 && ['<p data-ar-rule="ugc">', 'data-ar-rule="rv-bought|', 'data-ar-rule="rv-all|', 'data-ar-rule="rv-founding|', 'data-ar-rule="rv-design|'].every(x => POsrc.indexOf(x) > -1));
    const had = fs.readFileSync(path.join(__dirname, 'ar', 'index.html'), 'utf8'), bodies = had.match(/<p class="rv-text"[^>]*>/g) || [];
    check('reviews: every review on the Arabic homepage is shown as its buyer wrote it', bodies.length >= 3 && bodies.every(t => /data-ar-rule="ugc"(?: lang="(?:en|ar)")? dir="auto"/.test(t)) && AR.apply({ open: '<p data-ar-rule="ugc">', inner: 'Reviews', close: '</p>', tag: 'p' }, { dict: { Reviews: 'x' }, ui: {} }) === '<p data-ar-rule="ugc" dir="auto"><span class="rv-lang" dir="rtl" lang="ar">بالإنجليزية</span> Reviews</p>');
    const hd = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    check('reviews: the built homepage band carries the markers', (hd.match(/<p class="rv-text" data-ar-rule="ugc" lang="(?:en|ar)">/g) || []).length >= 3 && /<span class="rv-count" data-ar-rule="rv-from\|\d+\|0">from \d+ reviews<\/span>/.test(hd));
    const SY = fs.readFileSync(path.join(__dirname, 'sync-reviews.js'), 'utf8');
    check('reviews: the sync knows the Sahel and Sahra Trail products', /require\('\.\/preorder-page\.js'\)\.handles\(\)/.test(SY) && require('./preorder-page.js').handles().indexOf('barr-and-bahr-hoodie') > -1);
    const kinds = s => (s.match(/data-ar-rule="(?:\$\{[^}]*'|\$\{cut \? ')?([a-z-]+)/g) || []).map(x => x.replace(/^.*["']/, ''));
    const used = [...new Set(kinds(RVsrc).concat(kinds(POsrc)).concat(['rv-read', 'rv-see']))].filter(k => k !== 'kind');   /* 'kind' is the word in the explanatory comment */
    check('reviews: every rule named in the page builders exists', used.length >= 14 && used.every(k => typeof AR.RULES[k] === 'function'), used.filter(k => typeof AR.RULES[k] !== 'function').join(' '));
    check('reviews: a dollar sign or a bar in a review cannot break the Arabic page', (function () { const o = AR.apply({ open: '<img alt="x" data-ar-rule="rv-alt|A$&amp;B&#124;C">', inner: '', close: '', tag: 'img' }, { dict: {}, ui: {} }); return o.indexOf('alt="صورة من عميل: A$&B|C"') > -1 && (o.match(/alt="/g) || []).length === 1; })());
    const RV2 = require('./reviews-render.js');
    check('reviews: the stars follow the figure shown beside them', RV2.starCount(4.96) === 5 && RV2.starCount(4.94) === 4 && RV2.starCount(4.5) === 4 && RV2.starCount(5) === 5 && RV2.productName('barr-and-bahr-hoodie') != null);
  }
  /* 12 Nov 2026 (Faheem, two phone screenshots): Founding Edition pages stay cream ("Plain cream, no fade"), and on a
     phone the sizes and Add to bag also sit under the price, with the bar at the bottom when that place is off screen */
  {
    const pq = fs.readFileSync(path.join(__dirname, 'products', 'al-quaa-galaxy-regular', 'index.html'), 'utf8');
    check('product pages: the only scroll colour stop is cream, so the page never fades dark', (pq.match(/data-bg="#[0-9A-Fa-f]{6}"/g) || []).join() === 'data-bg="#E9ECE6"');
    const sjs = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-specimen.js'), 'utf8'), scss2 = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-specimen.css'), 'utf8');
    check('product pages: on a phone the sizes and Add to bag have a place under the price as well as the bar', /phM\.className = 'ssb-ph ssb-ph-m'/.test(sjs) && /head\.parentNode\.insertBefore\(phM, head\.nextSibling\)/.test(sjs) && /\.ssb-ph\.ssb-ph-m\{order:4;height:auto\}/.test(scss2) && /html body \.ssb\.inl\{position:relative/.test(scss2) && /@media\(min-width:900px\)\{\.ssb-ph-m\{display:none\}\}/.test(scss2));
    check('analytics: a size or an add from the bar is told apart from the one under the price', /via: floating \? 'specimen-bar' : 'specimen'/.test(sjs) && /'specimen-bar':'Product page bar'/.test(fs.readFileSync(path.join(__dirname, 'ga4.js'), 'utf8')));
  }
  /* 12 Nov 2026: Size finder 2 (Faheem chose all four upgrades after the panel review: on every product page, better
     questions, an honest answer, opens as a sheet) */
  {
    const has = h => { const pg = fs.readFileSync(path.join(__dirname, 'products', h, 'index.html'), 'utf8'); return /<div class="sfind" id="size-finder" data-sizefinder data-sf='/.test(pg) && /<a class="ssb-sf" href="#size-finder" data-sf-entry="card">/.test(pg) && /<a class="ssb-sfp" href="#size-finder" data-sf-entry="bar">/.test(pg) && /\/assets\/sahra-sizefinder\.js/.test(pg); };
    const withF = ['al-quaa-galaxy-regular', 'al-quaa-galaxy-oversized', 'sand-polo', 'khor-fakkan-bay-tee-regular', 'khor-fakkan-bay-tee-super-oversized', 'barr-and-bahr-hoodie', 'sahra-trail-tee', 'sahra-trail-2-in-1-short', 'sahra-trail-kit'];
    check('size finder: on every product page that has a chart, with a button above the sizes and a pill in the bar (27 Nov placement panel)', withF.every(has), withF.filter(h => !has(h)).join(' '));
    check('size finder: not offered where there is no chart (the bag)', ['trailhead-bag'].every(h => !/data-sizefinder/.test(fs.readFileSync(path.join(__dirname, 'products', h, 'index.html'), 'utf8'))));
    const sfjs = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-sizefinder.js'), 'utf8');
    const W = { readyState: 'complete', documentElement: { getAttribute: () => 'en' }, querySelectorAll: () => [], getElementById: () => 1, head: { appendChild() {} }, createElement: () => ({}) };
    const ctx = { window: {}, document: W }; require('vm').runInNewContext(sfjs, ctx);
    const F = ctx.window.SBSizeFinder, D = require('./sizefinder-data.js');
    const man = F.body({ who: 'm', cm: 175, kg: 85 }), tall = F.body({ who: 'm', cm: 190, kg: 102 }), small = F.body({ who: 'w', cm: 157, kg: 50 });
    const fr = F.garment(D.founding('regular'), man, 'designed'), so = F.garment(D.sahel('teeSuperOversized'), man, 'designed'), fo = F.garment(D.founding('oversized'), small, 'designed');
    const kt = F.bands(D.trail('tee'), tall.chest, 'designed'), ks = F.bands(D.trail('short'), tall.waist, 'designed');
    { const m182 = F.garment(D.founding('oversized'), F.body({ who: 'm', cm: 182, kg: 79 }), 'designed');
      check('size finder (17 Nov, Faheem): a 182 cm, 79 kg man in the Founding Edition Oversized tee, as designed, takes M', m182.best.size === 'M'); }
    check('size finder: the answers for sample people follow the charts', fr.best.size === 'L' && !fr.alt && so.best.size === 'M' && so.alt && so.alt.size === 'S' && fo.best.size === 'S' && kt.best.size === 'XL' && ks.best.size === 'XL' && ks.over,
      [fr.best.size, so.best.size, so.alt && so.alt.size, fo.best.size, kt.best.size, ks.best.size].join(' '));
    check('size finder: "roomier" and "closer" move the answer the right way', F.garment(D.founding('regular'), man, 'closer').best.size === 'M' && F.garment(D.founding('regular'), F.body({ who: 'm', cm: 175, kg: 75 }), 'roomier').best.size === 'L');
    check('size finder: the closed sheet never covers the page, and its text is not overridden by the product page text rule', /\.sfx\[hidden\]\{display:none!important\}/.test(sfjs) && /html body \.sfind \.sf-h\{/.test(sfjs) && /only div and span inside/.test(sfjs));
  }
  /* 12 Nov 2026 (Faheem: "Top banner should also say shipping worldwide" -> "Worldwide only"; "why the art note numbers are not
     appearing?" -> "Numbers on the model photo") */
  {
    const wjs = fs.readFileSync(path.join(__dirname, 'assets', 'sahra-welcome.js'), 'utf8');
    check('top bar (18 Nov, Faheem: "UAE banner for UAE"): UAE visitors read the UAE delivery and exchange line; GCC and worldwide visitors read "We ship worldwide"', /var SHIP = AR \? 'نشحن إلى جميع أنحاء العالم' : 'We ship worldwide';/.test(wjs) && /'Free next-working-day UAE delivery over AED 100<span class="sbw-x"> · free 30-day returns and size exchanges<\/span>'/.test(wjs) && /'<span class="sb-ship-uae">' \+ SHIP_UAE/.test(wjs) && /sbw-msg-ship/.test(wjs) && !/Sahel and Sahra Trail are out/.test(wjs) && /html\[data-market="gcc"\] \.sbw-msg-ship \.sb-ship-uae/.test(fs.readFileSync(path.join(__dirname, 'assets', 'sahra-welcome.css'), 'utf8')));
    const pins = h => (fs.readFileSync(path.join(__dirname, 'products', h, 'index.html'), 'utf8').match(/<button type="button" class="ss-pin" data-i="\d"/g) || []).length;
    const want = { 'khor-fakkan-bay-tee-regular': 3, 'khor-fakkan-bay-tee-super-oversized': 2, 'al-hamra-pearl-diver-tee-regular': 3, 'al-hamra-pearl-diver-tee-super-oversized': 3, 'al-aqah-reef-tee-regular': 2, 'al-aqah-reef-tee-super-oversized': 2, 'shams-tee-regular': 2, 'shams-tee-super-oversized': 2, 'al-quaa-galaxy-regular': 2, 'barr-and-bahr-hoodie': 3 };
    check('art notes: the numbers are on the Art photo of every Sahel tee page (model photos) and the Founding pages', Object.keys(want).every(h => pins(h) === want[h]), Object.keys(want).map(h => h + ':' + pins(h)).join(' '));
  }
  /* 13 Nov 2026 (Faheem: "Al Aqaa tee and Barr and Bahr Hoodie are not coming back in oversized. Remove that fit option for these two") */
  {
    const gone = ['al-aqah-reef-tee-oversized', 'barr-and-bahr-hoodie-oversized', 'shams-tee-oversized'];
    const V = JSON.parse(fs.readFileSync(path.join(__dirname, 'vercel.json'), 'utf8'));
    check('retired fits: no page, no link and no sitemap entry for the Al Aqah Reef and Barr & Bahr Oversized fits', gone.every(h => !fs.existsSync(path.join(__dirname, 'products', h)) && !fs.existsSync(path.join(__dirname, 'ar', 'products', h))) &&
      !gone.some(h => fs.readFileSync(path.join(__dirname, 'sitemap.xml'), 'utf8').indexOf(h) > -1) &&
      !['sahel', 'new', 'shop', 'hoodies', 'products/al-aqah-reef-tee-regular', 'products/barr-and-bahr-hoodie', 'products/khor-fakkan-bay-tee-oversized'].some(pg => gone.some(h => fs.readFileSync(path.join(__dirname, pg, 'index.html'), 'utf8').indexOf('/products/' + h + '/') > -1)));
    check('retired fits: their old addresses go to the fit on sale, in English and Arabic', gone.every(h => ['', '/ar'].every(l => V.redirects.some(r => r.source === l + '/products/' + h + '/' && /\/products\/(al-aqah-reef-tee-super-oversized|barr-and-bahr-hoodie|shams-tee-super-oversized)\/$/.test(r.destination) && r.permanent))));
  }
  const men = fs.readFileSync(path.join(__dirname, 'men', 'index.html'), 'utf8');
  check('/men/: one card per design (r221), no switch', !/class="sfp-sw/.test(men) && ['al-quaa-galaxy', 'empty-quarter', 'hajar-mountains'].every(d => (men.match(new RegExp('<article class="pcard" data-handle="' + d + '-', 'g')) || []).length === 1));
  /* r221 (31 Dec 2026, Faheem: "One design shows as two or three cards, some with a confusing fit label") */
  (function () {
    const rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), ONE = require('./one-card.js'), PO = require('./preorder-page.js');
    const base = h => /^(barr-and-bahr|ras-al-khor)-hoodie$/.test(h) ? h : h.replace(/-(regular|super-oversized|oversized)$/, '');
    const GRIDS = ['shop', 't-shirts', 'hoodies', 'new', 'men', 'women', 'gifts', 'national-day', 'under-150', 'sahel', 't-shirts/oversized', 'embroidered-t-shirts', 'matching-t-shirts', 'desert-t-shirts', 'mountain-t-shirts', 'hiking-t-shirts', 'abu-dhabi', 'dubai', 'sharjah', 'ras-al-khaimah', 'fujairah', 'best-beaches', 'fujairah-beaches', 'snorkeling', 'what-to-wear-desert-safari'];
    const art = h => h.match(/<article[^>]*class="pcard[\s\S]*?<\/article>/g) || [], hOf = c => (/data-handle="([^"]+)"/.exec(c.slice(0, c.indexOf('>'))) || [, 'tote'])[1];
    const st = JSON.parse(rd('content/stock.json')).stock, worn = h => { const p = PO.products().find(x => x.handle === h); return p ? !!(p.fitsList && PO.designFits(p).find(f => f.handle === h && f.worn)) : true; };
    const bad = [];
    GRIDS.forEach(g => ['', 'ar/'].forEach(l => { const h = rd(l + g + '/index.html'), a = art(h), k = a.map(c => base(hOf(c))); if (!a.length || new Set(k).size !== k.length) bad.push(l + g + ' repeats'); if (/cyc-worn|Model wears Super/.test(a.join(''))) bad.push(l + g + ' badge');
      a.forEach(c => { const F = /data-fits="([^"]+)"/.exec(c); if (!F) return; const f = JSON.parse(F[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')), me = hOf(c), nm = /class="pcard-t"[^>]*>([^<]*)</.exec(c)[1];
        if (f.length < 2 || !f.some(x => x[0] === me) || !f.every(x => x[2] && x[3] && x[4])) bad.push(l + g + ' ' + me + ' fits');
        if (g === 't-shirts/oversized' && f.map(x => x[1]).join() !== 'Oversized,Super Oversized') bad.push(l + g + ' ' + me + ' offers another fit');
        if (/&mdash;|\u2014/.test(nm)) bad.push(l + g + ' ' + me + ' name'); if (!ONE.inStock(me, st) || !worn(me)) bad.push(l + g + ' ' + me + ' choice');
        if (!new RegExp('href="' + (l ? '/ar' : '') + '/products/' + me + '/"').test(c)) bad.push(l + g + ' ' + me + ' link');
        if (l ? !/class="pcard-fits"[^>]*>(3 قصّات، من [^<]+ إلى [^<]+|[^<]+ أو [^<]+)</.test(c) : !/class="pcard-fits"[^>]*>(3 fits, \w+ to Super Oversized|[A-Z][\w ]+ or [A-Z][\w ]+)</.test(c)) bad.push(l + g + ' ' + me + ' line'); }); }));
    check('r221: on every grid that mixes fits a design shows once, opens a fit in stock with its own worn photos, and names its fits, EN and AR', !bad.length, bad.join(' | '));
    const F = [{ handle: 'a', fit: 'Regular', worn: true }, { handle: 'b', fit: 'Oversized', worn: false }, { handle: 'c', fit: 'Super Oversized', worn: true }], pk = s => ONE.pick(F, s).handle, no = { S: false }, yes = { S: true };
    check('r221: the fit a card opens: first in stock with worn photos; sold out moves on; nothing worn in stock, the fit in stock; all out, the first', pk({}) === 'a' && pk({ a: no, b: yes, c: yes }) === 'c' && pk({ a: no, b: yes, c: no }) === 'b' && pk({ a: no, b: no, c: no }) === 'a');
    /* r221 fixes (31 Dec 2026) */
    const W = [{ handle: 'a', worn: true }, { handle: 'b', worn: true, first: true }], pw = s => ONE.pick(W, s).handle, sz = (...n) => ({ S: n.includes('S'), M: n.includes('M'), L: n.includes('L') });
    check('r221 fixes: a page\u2019s photo preference counts only with at least two sizes of that fit in stock', pw({ a: sz('S'), b: sz('S', 'M') }) === 'b' && pw({ a: sz('S'), b: sz('L') }) === 'a' && pw({ a: sz('S'), b: sz() }) === 'a' && pw({ a: sz(), b: sz('L') }) === 'b');
    check('r221 fixes: /women/ opens the fit with her photo only when two of its sizes are in stock, EN and AR', ['', 'ar/'].every(l => { const h = art(rd(l + 'women/index.html')).map(hOf); return ['al-quaa-galaxy', 'hajar-mountains'].every(d => h.includes(d + (ONE.enough(d + '-oversized', st) ? '-oversized' : '-regular'))); }));
    check('r221 fixes: /t-shirts/oversized/: Khor Fakkan Bay and Pearl Diver once, in Super Oversized, "Oversized or Super Oversized", EN and AR', ['', 'ar/'].every(l => { const a = art(rd(l + 't-shirts/oversized/index.html')); return a.length === 8 && ['khor-fakkan-bay-tee', 'al-hamra-pearl-diver-tee'].every(d => { const c = a.filter(x => hOf(x).startsWith(d + '-')); return c.length === 1 && hOf(c[0]) === d + '-super-oversized' && c[0].includes(l ? '>أوفرسايز أو سوبر أوفرسايز<' : '>Oversized or Super Oversized<'); }); }));
    const cw = l => art(rd(l + 'women/index.html')), whoW = l => cw(l).map(ONE.cardWho), RANK = { woman: 0, flat: 1, man: 2 };
    check('r221 fixes: /women/: the first four cards show a woman while there are at least four such cards, EN and AR', ['', 'ar/'].every(l => { const w = whoW(l); return w.filter(x => x === 'woman').length < 4 || w.slice(0, 4).every(x => x === 'woman'); }), whoW('').join(' '));
    check('r221 fixes: /women/: women first, then flat photos, then men, each group in the order of /men/, the same in EN and AR', (() => { const men = art(rd('men/index.html')).map(c => base(hOf(c))), k = cw('').map(c => base(hOf(c))), w = whoW(''); return k.length === 15 && cw('ar/').map(c => base(hOf(c))).join() === k.join() && whoW('ar/').join() === w.join() && k.every((x, i) => !i || RANK[w[i]] > RANK[w[i - 1]] || (w[i] === w[i - 1] && men.indexOf(x) > men.indexOf(k[i - 1]))); })(), cw('').map((c, i) => hOf(c) + ':' + whoW('')[i]).join(' '));
    { const lead = PO.products().filter(p => PO.onSale(p) && PO.forWomen(p)).map(p => (/<img[^>]*? src="([^"]+)"/.exec(PO.bigCard(p)) || [])[1]).concat(cw('').map(c => /<img[^>]*? src="([^"]+)"/.exec(c)[1]), ['al-quaa-galaxy', 'empty-quarter', 'hajar-mountains'].flatMap(d => ['regular', 'oversized'].map(f => JSON.parse(rd('content/products/' + d + '-' + f + '.json')).imgMain)));
      const un = lead.filter(s => !(ONE.who(s) in RANK)); check('r221 fixes: every photo that can open a card on /women/ is marked woman, man or flat', !un.length, un.join(' ')); }
    check('r221 fixes: with fewer than four women the order still holds, and an unmarked photo goes to the middle', (() => { const c = s => '<article class="pcard"><img src="/x/' + s + '-720.webp"></article>'; return ONE.womenFirst(['hajar-dune-back', 'zz-new', 'tote-model', 'qudra-back', 'ph-barr-01-back'].map(c).join('')) === ['tote-model', 'zz-new', 'qudra-back', 'hajar-dune-back', 'ph-barr-01-back'].map(c).join(''); })());
    check('r221: the fits line', ONE.lineText(['Regular', 'Oversized']) === 'Regular or Oversized' && ONE.lineText(['Relaxed', 'Oversized', 'Super Oversized']) === '3 fits, Relaxed to Super Oversized');
    const ld = h => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { const j = JSON.parse(m[1]); return Array.isArray(j) ? j : [j]; }).filter(x => x['@type'] === 'ItemList');
    const miss = GRIDS.filter(g => !/^(sahel|what-to-wear-desert-safari|best-beaches|snorkeling|fujairah-beaches)$/.test(g)).filter(g => { const h = rd(g + '/index.html'), L = ld(h).find(x => /\/products\//.test(JSON.stringify(x))); return !L || L.itemListElement.map(i => (i.url || i.item.url).replace(/^https:\/\/[^/]+/, '')).join() !== art(h).map(c => /class="pcard-t"[^>]*href="([^"]+)"/.exec(c)[1]).join() || (L.numberOfItems != null && L.numberOfItems !== L.itemListElement.length); });
    check('r221: the ItemList of each page names the cards it shows, in order', !miss.length, miss.join(' '));
    const all = PO.products().filter(PO.onSale).map(p => p.handle), sm = rd('sitemap.xml'), linked = ['fit/regular', 'fit/oversized', 'fit/super-oversized'].map(f => rd(f + '/index.html')).join('');
    check('r221: every fit page stays in the sitemap, on its /fit/ page and in the fit switch of its design', all.every(h => sm.includes('/products/' + h + '/</loc>')) && PO.products().filter(p => p.fitsList && PO.designFits(p).length > 1).every(p => !ONE.inStock(p.handle, st) || (linked.includes('data-handle="' + p.handle + '"') && PO.designFits(p).every(f => rd('products/' + p.handle + '/index.html').includes('href="/products/' + f.handle + '/"')))));
  })();
  ['size-guide', 'fabric'].forEach(k => check('/' + k + '/ is a reading page: no listing stylesheet', !/<style id="house">/.test(fs.readFileSync(path.join(__dirname, k, 'index.html'), 'utf8'))));
  const nw = fs.readFileSync(path.join(__dirname, 'new', 'index.html'), 'utf8');
  check('/new/: #sahel and #trail still land', (nw.match(/id="sahel"/g) || []).length === 1 && (nw.match(/<article id="trail" class="pcard/g) || []).length === 1);
  const sh = fs.readFileSync(path.join(__dirname, 'sahel', 'index.html'), 'utf8'), shop = sh.slice(sh.indexOf('<section class="sh-shop"'));
  check('/sahel/: the pieces are the house card on a plain ground, one per design', /html body\.sahel-page \.sh-shop\{background:#E9ECE6/.test(sh) && (shop.match(/<div class="pcards nb-pc">/g) || []).length === 1 && !/class="nb-c"/.test(shop.slice(0, shop.indexOf('</section>'))) && !/<div class="sfp">/.test(shop) && (shop.match(/<article class="pcard" data-handle="ras-al-khor-hoodie/g) || []).length === 1);   /* r221: one card per design */
  const HC = require('./house.js').CSS;
  check('the house stylesheet names seven text sizes and eight text colours', ['--h-label:11px', '--h-small:13px', '--h-body:15px', '--h-lead:17px', '--h-h3:22px', '--h-h2:clamp('].every(x => HC.indexOf(x) > -1) && ['--h-ink', '--h-soft', '--h-mute', '--h-clay', '--h-green', '--h-gold', '--h-cream', '--h-sand'].every(x => HC.indexOf(x + ':') > -1));
  check('the house card hides the spec chips and gives the fit switch a real tap target', /\.pcard-spec,html body\.ls-page \.pcard-col,html body\.ls-page \.pcard-bundle\{display:none!important\}/.test(HC) && /\.sfp-sw button\{position:relative;min-height:28px/.test(HC));
  const hp = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  /* 11 Nov 2026 (r123; Faheem: "Bring it into the house look next"): the homepage's product blocks */
  {
    const lines = hp.slice(hp.indexOf('<div class="hl" id="lines">'), hp.indexOf('id="s-reviews"'));
    check('homepage (r195, r200): both grids are the house product card on a plain ground', (hp.match(/<div class="pcards nb-pc hs-g">/g) || []).length === 2 && /\.hs\{position:relative;z-index:2;display:block;background:#E9ECE6/.test(hp) && !/<div class="hl" id="lines">/.test(hp));
    check('homepage: carries the base product-card rules and the house card', /<!--HOMECARD:START--><style>\/\* ---- Product cards/.test(hp) && /<style id="home-house">/.test(hp) && /html body \.hl \.pcard\{/.test(hp));
    check('homepage: its size-chip script leaves the product card\'s Quick add alone', /forEach\(function \(r\) \{ if \(!r\.closest\('\.pcard'\)\) watch\(r\); \}\)/.test(hp));
    check('homepage (r195): the Founding Edition grid left the homepage; two Founding pieces sit in the shop grid', !/<a class="card" href="\/products\/[^"]+\/">/.test(hp) && /data-handle="hajar-mountains-regular"/.test(hp) && /data-handle="empty-quarter-regular"/.test(hp));
    /* r124 (Faheem: "Quick add button everywhere"): one button on the card; a tap swaps it for the sizes */
    check('homepage: Founding Edition cards show one Quick add button that opens the sizes', /var SHELL = '<button class="qa-open" type="button">Quick add<\/button><span class="qa-s" hidden><\/span>';/.test(hp) && /if \(s\) s\.hidden = false; open\.hidden = true; fill\(row\);/.test(hp) && /html body \.collection \.card \.qa-open\{display:block;width:100%;height:40px/.test(hp) && !/Sizes…<\/span>/.test(hp));
  }
  check('homepage: the lead line is "Wear a place, not a logo", and the Al Quaa tile is the night sky', /<h1 id="opH">Wear a place, not a logo<\/h1>/.test(hp) && /al-quaa-night-400\.webp"[^>]*alt="The Milky Way over the dunes at Al Quaa at night"/.test(hp));
}
    check('r119: the character-set tag is in the first 1,024 bytes of the shop page, and the unused wadi plate is no longer fetched', shp.search(/<meta charset=/i) > -1 && shp.search(/<meta charset=/i) < 1024 && !/var PLATES = \{[^}]*wadi/.test(page) && !/var DEPTHS = \{[^}]*wadi/.test(page));
  })();
  check('r115: the ring, map and story sections are off the homepage', !/id="s-ring"/.test(page) && !/id="s-places"/.test(page) && !/id="s-story"/.test(page));
  check('the cart and market engines load', /\/assets\/sahra-cart\.js/.test(page) && /\/assets\/sahra-market\.js/.test(page));
  const classic = fs.readFileSync(path.join(__dirname, 'classic', 'index.html'), 'utf8');
  const chead = classic.slice(0, classic.indexOf('</head>'));
  check('classic/index.html is noindex with its own canonical', /noindex/.test(chead) && /href="https:\/\/www\.sahraandbeyond\.ae\/classic\/"/.test(chead));
  check('journey/index.html is gone (it redirects to /)', !fs.existsSync(path.join(__dirname, 'journey', 'index.html')));
  const vercel = JSON.parse(fs.readFileSync(path.join(__dirname, 'vercel.json'), 'utf8'));
  check('vercel.json redirects /journey/ to /', ['/journey', '/journey/'].every(s => vercel.redirects.some(r => r.source === s && r.destination === '/')));
  const sitemap = fs.existsSync(path.join(__dirname, 'sitemap.xml')) ? fs.readFileSync(path.join(__dirname, 'sitemap.xml'), 'utf8') : '';
  check('the sitemap lists neither /classic/ nor /journey/', !/<loc>[^<]*\/(classic|journey)\//.test(sitemap));   /* r199: image:loc entries may point at /journey/plates/ photos; only page URLs count */
}

/* r199 (21 Dec 2026, SEO plan): emirate pages, emirate words on product pages, the GCC delivery page */
{
  const rf = f => { const p = path.join(__dirname, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; };
  const sm = rf('sitemap.xml'), EM = ['dubai', 'abu-dhabi', 'sharjah', 'ras-al-khaimah', 'fujairah'];
  check('r199 emirate pages: five pages in English and Arabic, each a CollectionPage with FAQs, in the sitemap', EM.every(e => { const h = rf(e + '/index.html'), a = rf('ar/' + e + '/index.html'); return /"@type":"CollectionPage"/.test(h) && /"@type": "FAQPage"|"@type":"FAQPage"/.test(h) && a.length > 1000 && sm.indexOf('<loc>https://www.sahraandbeyond.ae/' + e + '/</loc>') > -1; }));
  check('r199 emirate titles name the emirate and the product', /<title>Dubai T-Shirts/.test(rf('dubai/index.html')) && /<title>Abu Dhabi T-Shirts/.test(rf('abu-dhabi/index.html')) && /<title>Sharjah T-Shirts/.test(rf('sharjah/index.html')) && /<title>[^<]*دبي/.test(rf('ar/dubai/index.html')));
  check('r199 product pages carry their emirate and link its page', /<title>Al Qudra Lakes Flamingo T-Shirt from Dubai/.test(rf('products/al-qudra-lakes-tee-oversized/index.html')) && /More from <a href="\/sharjah\/">Sharjah<\/a>/.test(rf('products/khor-fakkan-bay-tee-regular/index.html')) && /<title>Liwa Falcon Hoodie from Abu Dhabi/.test(rf('products/liwa-falcon-hoodie-oversized/index.html')));
  check('r199 guides link their emirate page; /t-shirts/ shops by emirate', /More from Dubai: <a href="\/dubai\/">/.test(rf('locations/love-lake/index.html')) && /More from Ras Al Khaimah: <a href="\/ras-al-khaimah\/">/.test(rf('locations/jebel-jais/index.html')) && /aria-label="Shop by emirate"/.test(rf('t-shirts/index.html')));
  check('r199 GCC delivery page: terms as policies.html, no cash on delivery, Tabby UAE only, English and Arabic', (h => /AED 50/.test(h) && /free over AED 229/.test(h) && /no cash on delivery/.test(h) && /Tabby is for UAE orders only/.test(h))(rf('gcc-delivery/index.html')) && /السعودية/.test(rf('ar/gcc-delivery/index.html')));
  check('r199 sitemap names page images; llms.txt lists the emirate pages', /xmlns:image=/.test(sm) && /<image:loc>/.test(sm) && /\/dubai\//.test(rf('llms.txt')));
  check('r199 copy: no exclamation marks or em dashes on the new pages', ['dubai', 'abu-dhabi', 'sharjah', 'ras-al-khaimah', 'fujairah', 'gcc-delivery'].every(e => { const m = rf(e + '/index.html').match(/<main[\s\S]*?<\/main>/); const t = m ? m[0].replace(/<section class="reviews rv-band"[\s\S]*?<\/section>/g, '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ') : ''; return t && !/!/.test(t.replace(/<!--/g, '')) && !/\u2014/.test(t.replace(/[A-Za-z ]+ \u2014 (Oversized|Relaxed|Super Oversized|Regular)/g, '').replace(/Our tees are drawn from real places in the Emirates \u2014/g, ''))   /* the older shared newsletter line keeps its dash */; }));
}

/* r218 fixes (30 Dec 2026, Faheem): the delivery section's sentence, the emirate openers, internal files off the public site */
{
  const rf = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), all = fs.readdirSync(path.join(__dirname, 'products')).filter(h => fs.existsSync(path.join(__dirname, 'products', h, 'index.html')));
  const K = 'AED 30 credit for your next order (AED 50 when you spend AED 359 or more).', KA = 'رصيد 30 درهمًا لطلبك القادم (50 درهمًا عند الشراء بـ 359 درهمًا أو أكثر).';
  /* r219 (30 Dec 2026, Faheem): an order with Sahra Trail in it gets the Trailhead Bag in place of the tote, so the tees, hoodies and polos name both */
  const want = (h, ar) => { const B = ar ? '<a href="/ar/products/trailhead-bag/">حقيبة ترايلهيد</a>' : '<a href="/products/trailhead-bag/">Trailhead Bag</a>', T = ar ? '<a href="/ar/tote/">حقيبة صحراء</a>' : '<a href="/tote/">Sahra Tote</a>';
    if (h === 'trailhead-bag') return ar ? 'مع كل طلب ' + KA : 'Every order comes with ' + K;
    const trail = /^sahra-trail-/.test(h);
    return ar ? 'تأتيك مع طلبك ' + (trail ? B + ' مجانًا' : T + ' مجانًا، أو ' + B + ' إذا شمل الطلب صحراء تريل') + '، وتظهر في سلتك مجانية، مع ' + KA
      : 'Your order comes with a free ' + (trail ? B : T + ', or the ' + B + ' if it includes Sahra Trail') + ', shown in your bag as free, and ' + K; };
  const badD = all.flatMap(h => [['', false], ['ar/', true]].filter(([l, ar]) => rf(l + 'products/' + h + '/index.html').split('>' + want(h, ar) + '<').length !== 2).map(([l]) => l + h));
  check('r219 delivery section: the tote, or the Trailhead Bag with Sahra Trail, shows as free; Trail pieces name the Trailhead Bag; the bag page names the credit only', all.length > 20 && !badD.length, badD.join(', '));
  const H = require('./tools/hide-internal.js'), files = H.walk(__dirname), gone = files.filter(H.hidden), live = files.filter(f => !H.hidden(f)), has = new Set(gone);
  /* r220 (30 Dec 2026, Faheem): the strip on the listing pages and the gift answer name both bags too */
  { const P15 = ['accessories', 'desert-t-shirts', 'gifts', 'hoodies', 'men', 'mountain-t-shirts', 'national-day', 'new', 'polos', 'shop', 't-shirts', 't-shirts/oversized', 't-shirts/regular', 'under-150', 'women'], strips = f => [...rf(f).matchAll(/<p class="ho-free">([\s\S]*?)<\/p>/g)].map(m => m[1]);
    const SE = 'Your order comes with a free <a href="/tote/">Sahra Tote</a>, or the <a href="/products/trailhead-bag/">Trailhead Bag</a> if it includes Sahra Trail, and ' + K, SA = 'تأتيك مع طلبك <a href="/ar/tote/">حقيبة صحراء</a> مجانًا، أو <a href="/ar/products/trailhead-bag/">حقيبة ترايلهيد</a> إذا شمل الطلب صحراء تريل، مع ' + KA;
    const badS = P15.flatMap(p => [[p, SE], ['ar/' + p, SA]]).filter(([p, w]) => strips(p + '/index.html').join('|') !== w).map(x => x[0]);
    check('r220 listing strip: the tote, or the Trailhead Bag with Sahra Trail, on the 15 pages, EN and AR', !badS.length, badS.join(', '));
    const old = live.filter(f => /\.html$/.test(f)).filter(f => strips(f).some(s => /Every order comes with a free|كل طلب يأتيك مع/.test(s))); check('r220 no strip says "Every order comes with a free Sahra Tote"', !old.length, old.join(', '));
    const gift = (f, w) => { const h = rf(f), v = [...h.matchAll(/<summary>([^<]*)<\/summary>\s*<p>([^<]*)<\/p>/g)].filter(m => m[2].includes(w)).map(m => [m[1], m[2]]), un = s => s.replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'").replace(/&amp;/g, '&');
      const d = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => [].concat(JSON.parse(m[1]))).filter(x => x['@type'] === 'FAQPage').flatMap(x => x.mainEntity).filter(q => q.acceptedAnswer.text.includes(w)).map(q => [q.name, q.acceptedAnswer.text]); return v.length === 1 && d.length === 1 && un(v[0][0]) === d[0][0] && un(v[0][1]) === d[0][1] && d[0][1].endsWith(w) && !/Every order comes with the Sahra Tote|تأتي كل طلبية/.test(h); };
    check('r220 matching t-shirts: the gift answer names both bags, the same words on the page and in the FAQ data, EN and AR', gift('matching-t-shirts/index.html', 'Your order comes with a free Sahra Tote, or the Trailhead Bag if it includes Sahra Trail.') && gift('ar/matching-t-shirts/index.html', 'تأتيك مع طلبك حقيبة صحراء مجانًا، أو حقيبة ترايلهيد إذا شمل الطلب صحراء تريل.')); }
  /* r220 fix (31 Dec 2026, Faheem): Arabic pages call the gift tick box what the bag calls it. The name is read from the bag itself. */
  { const name = /STR\.ar\.gift = '([^']*?) \\u00b7/.exec(rf('assets/sahra-cart.js'))[1], plain = h => h.replace(/&quot;|&ldquo;|&rdquo;|\\"/g, '"'), count = (h, re) => (plain(h).match(re) || []).length;
    const pages = live.filter(f => /^ar\/.*\.html$/.test(f)), named = h => [...plain(h).matchAll(/اختر\s*[«"“'‘]([^«»"“”'‘’<]*هدية[^«»"“”'‘’<]*)[»"”'’]/g)].map(m => m[1].trim());
    const wrong = pages.filter(f => named(rf(f)).some(n => n !== name) || /[«"“'‘]هذه هدية[»"”'’]/.test(plain(rf(f))));
    const short = pages.filter(f => { const en = f.slice(3); return rf(en) && count(rf(en), /[“"'‘]This is a gift[”"'’]/g) !== count(rf(f), new RegExp('«' + name + '»', 'g')); });
    check('r220 Arabic pages name the gift tick box as the bag does, everywhere the English page names it', name === 'هذا الطلب هدية' && pages.length > 100 && pages.some(f => named(rf(f)).length) && !wrong.length && !short.length, [...wrong, ...short].join(', ')); }
  check('r218 no page says the credit is what shows as FREE', !live.filter(f => /\.html$/.test(f)).some(f => /AED 359 or more\), shown in your bag as free|أو أكثر\)، ويظهر في سل/i.test(rf(f))));
  check('r218 emirate pages: the plain phone opener on all five, EN and AR, and nowhere else', live.filter(f => /\.html$/.test(f) && /class="loc-hero lh-em"/.test(rf(f))).sort().join() === ['', 'ar/'].flatMap(l => ['abu-dhabi', 'dubai', 'fujairah', 'ras-al-khaimah', 'sharjah'].map(e => l + e + '/index.html')).sort().join());
  { const P = require('./heroes.js').PLAIN.filter(p => fs.existsSync(path.join(__dirname, p, 'index.html')));   /* /christmas-gifts/ leaves on 2 Jan 2027 (gift-season.js) */
    check('r219 the last photo openers: plain on phones, EN and AR, and nowhere else', P.length >= 3 && live.filter(f => /\.html$/.test(f) && /class="loc-hero lh-ph (lh-split )?lh-em"/.test(rf(f))).sort().join() === ['', 'ar/'].flatMap(l => P.map(e => l + e + '/index.html')).sort().join());
    check('r219 their hero photo is left out of the phone page', ['', 'ar/'].every(l => P.every(p => /<style media="\(min-width:600px\)">/.test(rf(l + p + '/index.html')) && /<picture><source media="\(max-width:599px\)" srcset="data:image\/gif[^"]+"><img class="lh-img"/.test(rf(l + p + '/index.html'))))); }
  { const h1s = live.filter(f => /^ar\/.*\.html$/.test(f)).flatMap(f => [...rf(f).matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map(m => [f, m[1].replace(/<[^>]+>|&[a-z]+;/g, ' ').trim()]));
    /* the one exception: Faheem chose the English range line "Choose the climb." for /ar/trail/ (6 Oct and 11 Nov 2026); no Arabic version is approved */
    const EN_OK = 'ar/trail/index.html', en = h1s.filter(([f, t]) => f !== EN_OK && !/[\u0600-\u06FF]/.test(t)); check('r219 no Arabic page has an English H1, except /ar/trail/', h1s.length > 100 && !en.length, en.map(x => x.join(': ')).join(', ')); }
  check('r218 internal files: the Vercel build ends by removing them', JSON.parse(rf('vercel.json')).buildCommand === 'node build.js && node tools/hide-internal.js --deploy');
  check('r218 internal files: notes, generators, tests, tools, backups and source data are hidden', ['CLAUDE.md', 'README-tiktok-pixel.md', 'build.js', 'prepush.js', 'homepage-test.js', 'tools/notrack.js', '_backup/index.coming-soon.html', '.github/workflows/sync-reviews.yml', 'netlify.toml', 'product_template.csv', 'content/stock.json', 'content/ar-mirror/t18.json', 'content/hikes/_held/jebel-mebrah.json'].every(f => has.has(f)));
  check('r218 internal files: every page, asset, function, feed and key file stays', gone.every(f => /^(tools|netlify|_backup|\.github|content)\/|^[^/]+\.(js|md|csv|toml)$/.test(f)) && ['sw.js', 'robots.txt', 'sitemap.xml', 'llms.txt', 'ads.txt', 'feed.json', 'search-index.json', 'manifest.json', '768d99bb07dc11484cba9d95de8d7916.txt', '.well-known/assetlinks.json', 'admin/config.yml', 'package.json', 'api/passport.js', 'api/_sun.js'].every(f => files.includes(f) && !has.has(f)));
  /* anything a served file loads by address: src, href, a quoted path in a script, a require inside api/ */
  const refs = live.filter(f => /\.(html|css|xml|txt|webmanifest)$|^(assets|api|admin)\/.*\.(js|json|yml)$|^(sw\.js|feed\.json|manifest\.json|search-index\.json)$/.test(f)).flatMap(f => { const t = rf(f).replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, ''); return [...t.matchAll(/["'(`=>\s](?:https:\/\/www\.sahraandbeyond\.ae)?\/([A-Za-z0-9_.-][A-Za-z0-9_.\/-]*\.[a-z]{2,5})(?=["')`<?#\s])/g)].map(m => [f, m[1]]).concat(/^api\//.test(f) ? [...t.matchAll(/require\(['"](\.[^'"]+)['"]\)/g)].map(m => [f, path.posix.join('api', m[1])]) : []); });
  const lost = refs.filter(r => has.has(r[1])); check('r218 internal files: nothing the site serves loads a hidden file', refs.length > 1000 && refs.some(r => r[1] === 'content/settings.json') && !lost.length, lost.slice(0, 5).map(r => r.join(' -> ')).join(', '));
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'sb-hide-')); ['build.js', 'sw.js', 'index.html', 'content/stock.json', 'content/settings.json', 'tools/a.js', 'assets/a.js', 'api/a.js'].forEach(f => { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.writeFileSync(path.join(tmp, f), 'x'); });
  H.remove(tmp); check('r218 internal files: a real removal, on a small copy', H.walk(tmp).sort().join() === 'api/a.js,assets/a.js,content/settings.json,index.html,sw.js'); fs.rmSync(tmp, { recursive: true });
  check('r218 robots.txt no longer names internal files', !/\.js|\.md|_backup/.test(rf('robots.txt')) && /Sitemap: /.test(rf('robots.txt')));
}

/* ---- the legibility layer (5 Sep 2026) -----------------------------------
   A customer: "too light and small". legibility.js is injected by build.js
   as the last <style> in every page's <head>. */
console.log('\n\x1b[1mlegibility layer - every page\x1b[0m');
{
  const L = require('./legibility');
  check('legibility.js exports the CSS', typeof L.CSS === 'string' && L.CSS.length > 2000);
  check('body copy floor: 16px, weight 400', /body\{font-size:16px;font-weight:400\}/.test(L.CSS));
  check('mono labels floor: 12px', /\.eyebrow,[^{]*\{font-size:12px!important/.test(L.CSS));
  check('secondary copy darker than #5A6568 (via --txt-soft)', /:root\{--txt-soft:#444F52/.test(L.CSS) && /body\.dark-bg\{--txt-soft:rgba\(233,236,230,\.86\)/.test(L.CSS));
  check('product page: grid column may shrink, thumbs wrap (the phone clipping)', /\.pdp>\*\{min-width:0\}/.test(L.CSS) && /\.gal-thumbs\{flex-wrap:wrap\}/.test(L.CSS));
  check('closed mobile menu is hidden (its shadow dimmed the top bar)', /\.m-panel:not\(\.open\)\{visibility:hidden\}/.test(L.CSS) && /\.m-panel\.open\{visibility:visible/.test(L.CSS));
  check('no text muted by opacity in the layer', !/opacity:0?\.[0-8]\d*/.test(L.CSS.replace(/\.pdp-add:disabled\{opacity:1/g, '')));
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => ['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin'].includes(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.html') ? [path.join(d, e.name)] : []);
  const pages = walk(__dirname).filter(p => /<\/head>/i.test(fs.readFileSync(p, 'utf8')));
  const missing = pages.filter(p => (fs.readFileSync(p, 'utf8').match(/<style data-legib>/g) || []).length !== 1);
  check('every built page carries the layer exactly once (' + pages.length + ' pages)', missing.length === 0, missing.slice(0, 5).map(p => path.relative(__dirname, p)).join(', '));
  const stale = pages.filter(p => { const h = fs.readFileSync(p, 'utf8'); const m = h.match(/<style data-legib>([\s\S]*?)<\/style>/); return m && m[1] !== L.CSS; });
  check('the layer on every page matches legibility.js (run node build.js)', stale.length === 0, stale.slice(0, 5).map(p => path.relative(__dirname, p)).join(', '));
  const last = pages.filter(p => { const h = fs.readFileSync(p, 'utf8'); const head = h.slice(0, h.search(/<\/head>/i)); const tags = [...head.matchAll(/<style(?=[\s>])[^>]*>/g)]; return !tags.length || !/data-legib/.test(tags[tags.length - 1][0]); });
  check('the layer is the last <style> in <head> everywhere (it wins by order)', last.length === 0, last.slice(0, 5).map(p => path.relative(__dirname, p)).join(', '));
}

/* ---- buying pages: products first, reading folded (5 Sep 2026) ---------- */
console.log('\n\x1b[1mbuying pages - products first\x1b[0m');
{
  const ts = fs.readFileSync(path.join(__dirname, 't-shirts', 'index.html'), 'utf8');
  const at = s => ts.indexOf(s);
  check('t-shirts: cards come before the review band, the band before the folded essays, the essays before the FAQ',
    at('<section class="nb hg') > 0 && at('<section class="nb hg') < at('class="reviews rv-band"') && at('class="reviews rv-band"') < at('<section class="folds"') && at('<section class="folds"') < at('<section class="faq"'));
  check('t-shirts: the review band is compact (3 shown, a Show-all button)', /rv-list rv-compact/.test(ts) && /class="rv-showall"/.test(ts));
  check('t-shirts: three essays folded under their headings', (ts.match(/class="fold guide-sec"/g) || []).length === 3);   /* 23 Oct 2026: the "Limited runs" essay is gone (no scarcity wording) */
  ['t-shirts/regular', 'polos'].forEach(p => { const h = fs.readFileSync(path.join(__dirname, p, 'index.html'), 'utf8'); check(p + ': products before the folded essays', h.indexOf('<section class="nb hg') > 0 && h.indexOf('<section class="nb hg') < h.indexOf('<section class="folds"')); });   /* 10 Nov 2026 (Stage 3): the one grid of a listing page is section.nb.hg */
  const sg = fs.readFileSync(path.join(__dirname, 'size-guide', 'index.html'), 'utf8');
  check('size guide essays fold closed (r170 text panel) and stay in the page', /class="fold guide-sec"><summary><h2>How to find your size without guessing<\/h2>/.test(sg));
  const home = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  /* 24 Sep 2026 (Faheem, phone layout review): the homepage and shop bands are compact too - three cards, the rest behind Show more */
  /* 10 Nov 2026 (r120): the one-grid shop carries no review band (the ratings are on the cards), so this is the homepage's check now */
  check('the homepage review band is compact (3 shown, a Show-more button)', /rv-list rv-compact/.test(home));
  /* 25 Sep 2026 (Faheem): no fit warnings - the size chips are followed by a 'Check your size' link to the chart,
     with the design's other fit linked beside it (the polo has one cut, so no other-fit link) */
  /* 12 Nov 2026 (Faheem): the help line leads to the size finder ("Find your fit with our size finder"), which sits in the size section */
  /* 30 Oct 2026 (Specimen Sheet): the fit switch is a Regular | Oversized control on the page and in the buy sheet, the
     size-chart link sits in the help line above the sheet, and the sheet carries the sizes and Add to bag */
  const fw = { 'al-quaa-galaxy-regular': /<div class="ss-fits" role="group" aria-label="Fit"><a href="\/products\/al-quaa-galaxy-regular\/" class="on" aria-current="page">[\s\S]*?<a href="\/products\/al-quaa-galaxy-oversized\/" class="">[\s\S]*?<a class="ssb-sf" href="#size-finder" data-sf-entry="card">/, 'al-quaa-galaxy-oversized': /<div class="ss-fits" role="group" aria-label="Fit"><a href="\/products\/al-quaa-galaxy-regular\/" class="">[\s\S]*?<a href="\/products\/al-quaa-galaxy-oversized\/" class="on" aria-current="page">[\s\S]*?<a class="ssb-sf" href="#size-finder" data-sf-entry="card">/, 'sand-polo': /<a class="ssb-sf" href="#size-finder" data-sf-entry="card">[\s\S]*?<p class="ss-help">The polo is graded to the Regular tee chart\.<\/p>/ };
  Object.entries(fw).forEach(([h, re]) => { const pg = fs.readFileSync(path.join(__dirname, 'products', h, 'index.html'), 'utf8'); check('PDP ' + h + ': the size finder above the sizes, no slim-fit warning', re.test(pg) && /<div class="sfind" id="size-finder" data-sizefinder/.test(pg) && !/runs slim|one size up/i.test(pg) && (h !== 'sand-polo' || !/class="ss-fits"/.test(pg)) && pg.indexOf('class="ssb-mw') < pg.indexOf('id="ssAdd"') && pg.indexOf('id="ssBuy"') < pg.indexOf('id="ssAdd"') && /data-size="XL"/.test(pg)); });
}
/* ---- 13 Nov 2026: email capture (Faheem chose the welcome code, a gentle sheet, every product page, Tell me when it's back) ---- */
console.log('\n\x1b[1memail capture\x1b[0m');
{
  const rd = p => fs.readFileSync(path.join(__dirname, p), 'utf8');
  const prods = fs.readdirSync(path.join(__dirname, 'products')).filter(h => fs.existsSync(path.join(__dirname, 'products', h, 'index.html')));
  /* 14 Nov 2026 (Faheem: "Text link only"): on product pages the welcome code is one line that opens the sheet */
  const noBlk = prods.filter(h => { const t = rd('products/' + h + '/index.html'); return (t.match(/class="sbc-link"/g) || []).length !== 1 || /class="sbc-blk/.test(t); });
  check('every product page carries one welcome code line (no form block)', !noBlk.length, noBlk.join(', '));
  const arNo = prods.filter(h => fs.existsSync(path.join(__dirname, 'ar/products', h, 'index.html')) && !/خصم 50 درهمًا على طلبك الأول/.test(rd('ar/products/' + h + '/index.html')));
  check('every Arabic product page carries it in Arabic', !arNo.length, arNo.join(', '));
  const blkForm = /<p class="sbc-link"><a href="#welcome-code" data-sbc-open="pdp">/;
  check('the product line opens the welcome sheet (data-sbc-open, source pdp)', blkForm.test(rd('products/khor-fakkan-bay-tee-regular/index.html')) && blkForm.test(rd('products/al-quaa-galaxy-regular/index.html')) && /data-sbc-open/.test(rd('assets/sahra-welcome.js')));
  const kfb = rd('products/khor-fakkan-bay-tee-regular/index.html');
  check('Sahel page: the line sits after the row of pieces, before the next piece', kfb.indexOf('class="sbc-link"') > kfb.indexOf('class="po-more"') && kfb.indexOf('class="sbc-link"') < kfb.indexOf('class="ss-next"'));
  const aq = rd('products/al-quaa-galaxy-regular/index.html');
  check('Founding page: the line sits after More from the drop, before the next piece', aq.indexOf('class="sbc-link"') > aq.indexOf('id="more"') && aq.indexOf('class="sbc-link"') < aq.indexOf('class="ss-next"'));
  const home = rd('index.html');
  check('homepage (r200): the welcome line is a text link under More pieces, before the Passport', home.indexOf('data-sbc-open="home"') > home.indexOf('id="s-more"') && home.indexOf('data-sbc-open="home"') < home.indexOf('id="s-passport"') && !/id="welcome-code"/.test(home));
  check('homepage: the old newsletter stop is gone and STOPS[] matches the stops (r195: reviews only)', !/id="s-news"/.test(home) && (home.match(/<section class="stop\b/g) || []).length === 1 && (home.slice(home.indexOf('var STOPS'), home.indexOf('];', home.indexOf('var STOPS'))).match(/\{ bg:/g) || []).length === 1 && !/bg: 'night'/.test(home.slice(home.indexOf('var STOPS'), home.indexOf('];', home.indexOf('var STOPS')))));
  const shop = rd('shop/index.html');
  const g = shop.slice(shop.indexOf('id="shopGrid"'), shop.indexOf('id="shopNone"'));
  check('/shop/: the welcome code row sits inside the grid after the first six pieces', /class="sbc-blk sbc-tile"/.test(g) && (g.slice(0, g.indexOf('sbc-tile')).match(/<div class="sg-i"/g) || []).length === 6 && !/<section class="news"/.test(shop));
  check('r221 fixes: at four across the band steps behind the eighth card, EN and AR', ['', 'ar/'].every(l => rd(l + 'shop/index.html').includes('@media(min-width:1000px){#shopGrid>.sbc-tile{order:1}#shopGrid>:nth-child(n+10)>.pcard{order:2}}')));
  const cat = rd('t-shirts/index.html');
  check('category pages: the newsletter block carries the offer', /AED 50 off your first order/.test(cat) && /Get my code/.test(cat) && !/Hear about the next drop/.test(cat));
  const w = rd('assets/sahra-welcome.js');
  check('the sheet: 40% of the page or 25 s past the first screen, once every 14 days, never after signing up',
    /y \/ H < 0\.4 && Date\.now\(\) - t0 < 25000/.test(w) && /innerHeight \* 0\.9/.test(w) && /DAYS14 = 14 \* 864e5/.test(w) && /if \(isDone\(\)/.test(w));
  check('the sheet stays away from the bag, the size finder and a form already on screen', /sbDrawer/.test(w) && /\.sfx:not\(\[hidden\]\)/.test(w) && /\[data-waitlist-wrap\]/.test(w));
  check('the bag line and the shared bind are exported for "Tell me when it\'s back"', /window\.SBCapture = \{ bind: bind/.test(w) && /id = 'sbWc'/.test(w));
  const sp = rd('assets/sahra-specimen.js');
  check('"Tell me when it\'s back": on a paused fit and on sold-out sizes, sends the piece and the size', /function bisMount\(asked\)/.test(sp) && /name="piece"/.test(sp) && /name="size"/.test(sp) && /SBCapture\.form\('bis'/.test(sp));
  const api = rd('api/subscribe.js');
  check('api: a first-time sign-up earns welcome-code and welcome-code-sent, a buyer neither', /const WELCOME = \['welcome-code', 'welcome-code-sent'\]/.test(api) && /numberOfOrders/.test(api));
  check('api: back in stock tag bis-<handle>-<size>', /tags\.push\('bis-' \+ bisPiece/.test(api));
  const css = rd('assets/sahra-welcome.css');
  check('no colour outside the palette in the capture styles', !/#(?!111A1F|E9ECE6|CFDAD5|3B2F5C|444F52|5A6568|BFC6C0|C6D34A|FFFFFF|3F6B3A|A8321F)[0-9A-Fa-f]{6}/.test(css.slice(css.indexOf('13 Nov 2026 — email capture'))));
}
console.log('\n' + (fail ? '\x1b[31m' : '\x1b[32m') + pass + ' passed, ' + fail + ' failed\x1b[0m');
process.exit(fail ? 1 : 0);
}).catch(e => { console.error(e); process.exit(1); });
