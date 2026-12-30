/* ==========================================================================
   specimen.js: the Specimen Sheet, one product-page layout for every piece
   (30 Oct 2026, Faheem approved the Specimen Sheet and the Fold and Drop bag
   from the design-review prototype; brief SPEC-BAG-BRIEF.md).
   ==========================================================================
   Used by build-products.js (Founding Edition, 7 pages) and preorder-page.js
   (Sahel and Sahra Trail, 21 pages), so both page families open the same way:

     the art side first (the back for back-art pieces), with Back / Front / Art /
     Worn tabs for the photos that exist; numbered notes pinned to the artwork,
     written only from the piece's own story text; a short spec line from real
     data; and one sticky buy sheet with the sizes, Add to bag, the price
     (.sb-price, converted by sahra-market.js), the Tabby line (UAE and AED
     only), free delivery and 30-day returns, and the fit switch.

   Rules kept here: mock-ups always carry a visible "Mock-up" label; no photo is
   captioned with a place; a model's height or size appears only where the site
   already states it; no GSM figures (9 Nov 2026); neck labels printed.
   The drag-to-turn interaction of the prototype is deliberately not included.
   Client side: assets/sahra-specimen.js + assets/sahra-specimen.css.
   ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;

const esc = s => String(s == null ? '' : s).replace(/&(?![a-z#0-9]+;)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = n => 'AED ' + (Math.round(n * 100) % 100 === 0 ? String(Math.round(n)) : (Math.round(n * 100) / 100).toFixed(2));
const quarter = n => { const v = Math.round(Number(n) * 25) / 100; return v % 1 === 0 ? v.toFixed(0) : v.toFixed(2); };

/* real pixel size of a WebP, so every <img> reserves its box */
const _dims = new Map();
function dims(rel) {
  if (_dims.has(rel)) return _dims.get(rel);
  let out = null;
  try {
    const b = fs.readFileSync(path.join(ROOT, rel.replace(/^\//, '')));
    const t = b.toString('ascii', 12, 16);
    if (t === 'VP8X') out = [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    else if (t === 'VP8L') { const v = b.readUInt32LE(21); out = [1 + (v & 0x3FFF), 1 + ((v >> 14) & 0x3FFF)]; }
    else if (t === 'VP8 ') out = [b.readUInt16LE(26) & 0x3FFF, b.readUInt16LE(28) & 0x3FFF];
  } catch (e) {}
  _dims.set(rel, out);
  return out;
}

/* ---- photographs ----------------------------------------------------------
   An image is { src, srcset, w, h, mock, pos, full }. Founding photos are the
   /shirts/ masters (about 1080 px) with their /shirts/card/ copies (800 px);
   Sahel and Trail photos are the /assets/preorder/ 480/720/1200 set. */
function shirt(name, pos) {
  const full = `/shirts/${name}.webp`, card = `/shirts/card/${name}.webp`;
  const fd = dims(full) || [1080, 1350], cd = dims(card);
  const srcset = cd ? `${card} ${cd[0]}w, ${full} ${fd[0]}w` : `${full} ${fd[0]}w`;
  return { src: cd ? card : full, srcset, srcsetLo: cd ? `${card} ${cd[0]}w` : srcset, w: fd[0], h: fd[1], pos: pos != null ? `50% ${pos}%` : '', full };
}
function pre(k, o = {}) {
  const d7 = dims(`/assets/preorder/${k}-720.webp`) || [720, 900];
  const d12 = dims(`/assets/preorder/${k}-1200.webp`) || [1200, 1500];
  const base = `/assets/preorder/${k}`;
  return { src: `${base}-720.webp`, srcset: `${base}-480.webp 480w, ${base}-720.webp ${d7[0]}w, ${base}-1200.webp ${d12[0]}w`,
    srcsetLo: `${base}-480.webp 480w, ${base}-720.webp ${d7[0]}w`, w: d7[0], h: d7[1], pos: '', full: `${base}-1200.webp`, mock: !!o.mock };
}

/* ---- the art notes ----------------------------------------------------------
   Each note is written only from the piece's own story or description text on
   the site (no new claims). x / y are percentages of the 4:5 Art photo as shown
   (object-fit: cover), placed against each photograph in the design-review
   prototype. Pieces with no printed art carry none (the Sahel Polo and Sahra
   Trail mock-ups); embroidered marks carry one or two. */
const NOTES = {
  'khor-fakkan-bay-tee': [[46, 27, 'Bare ridges: the Hajar Mountains coming straight down to the Gulf of Oman.'], [13, 46, 'One sweep of pale sand, in the curve between two headlands.'], [34, 70, 'A dhow resting on still water.']],
  'al-aqah-reef-tee': [[50, 17, 'The rock above the waterline: a small island a few hundred metres off Al Aqah beach.'], [38, 56, 'The reef beneath it, where turtles, blacktip reef sharks and parrotfish are reported.']],
  'al-hamra-pearl-diver-tee': [[55, 9, 'The boat above. Every summer the boats of this coast sailed for the big dive, from June to the end of September.'], [64, 30, 'The rope he tugged to be hauled up.'], [46, 57, 'A diver going down on a stone weight to fill his basket with oysters.']],
  'shams-tee': [[61, 50, 'The sun, resting on a dune crest.'], [47, 66, 'sahra, written beneath it, stitched in sand thread.']],
  'barr-and-bahr-hoodie': [[22, 40, 'Contour-line dunes: barr, the open land.'], [46, 50, 'Running down into a stream.'], [67, 55, 'And a wave: bahr, the sea.']],
  'ras-al-khor-hoodie': [[33, 5, 'The whole UAE coast in a single line of sand thread.'], [67, 10, 'Sahel, written beneath it in Arabic and English.'], [55, 58, 'Greater flamingos wading at dusk.'], [13, 52, 'The mangroves behind them.']],
  'al-quaa-galaxy': [[57, 30, 'The galaxy, printed large: the part of the sky you only see once you are far enough from the city.'], [27, 72, 'The gold stipple of the Milky Way over the dune line.']],
  'empty-quarter': [[59, 49, 'A low sun setting across the dune lines of Liwa, worked in tonal thread.'], [77, 68, 'A small صحراء mark beneath it: Arabic for “desert”.']],
  'hajar-mountains': [[63, 44, 'The red rock of the Hajar, the colour that gives Wadi Naqab its walls.'], [56, 69, 'The coordinates, printed beneath the art.']],
  'sand-polo': [[50, 63, 'The mark is stitched into the cloth rather than printed onto it: tonal and raised.']]
};

/* 12 Nov 2026 (Faheem: "why the art note numbers are not appearing?", then "Numbers on the model photo"). Since 8 Nov the
   Sahel tee pages show a model photo in the Art tab, so the numbers placed on the flat artwork above no longer fit. These
   place the same notes, in the same order, on each page's own Art photo (content/sahel-photos.json stage.art), as % of the
   4:5 photo; placed by eye against each photograph. null = that part of the art is not in the photo (the number stays in
   the list below). Two notes that sit close together are nudged apart so the numbers do not touch. */
const NOTES_MODEL = {
  'khor-fakkan-bay-tee-regular': [[42, 40], [33, 56], [53, 63]],
  'khor-fakkan-bay-tee-super-oversized': [[52, 30], [25, 80], null],
  'al-hamra-pearl-diver-tee-regular': [[50, 39], [53, 74], [44, 57]],
  'al-hamra-pearl-diver-tee-super-oversized': [[41, 35], [47, 55], [34, 46]],
  'al-aqah-reef-tee-regular': [[40, 26], [45, 52]],
  'al-aqah-reef-tee-super-oversized': [[56, 21], [58, 43]],
  'shams-tee-regular': [[52, 41], [40, 51]],
  'shams-tee-super-oversized': [[57, 40], [48, 52]]
};

/* ---- the photographs of each piece -----------------------------------------
   face: which side opens the page (the art side). Founding: per fit; the
   Regular dune shoot and the Oversized dune model (182 cm, wears L). */
const FOUNDING = {
  'al-quaa-galaxy': { face: 'back', regular: { back: ['alquaa-dune-back'], front: ['alquaa-dune-front'] }, oversized: { back: ['alquaa-model-back', 55], front: ['alquaa-model-front', 45] }, art: ['alquaa-dune-print'], worn: ['alquaa-lake-back-her'] },
  'empty-quarter': { face: 'front', regular: { back: ['emptyquarter-dune-back'], front: ['emptyquarter-dune-front'] }, oversized: { back: ['emptyquarter-model-sunset', 50], front: ['emptyquarter-model-stand', 35] }, art: ['emptyquarter-dune-chest'], worn: ['emptyquarter-female-3', 35] },
  'hajar-mountains': { face: 'back', regular: { back: ['hajar-dune-back', 40], front: ['hajar-dune-front'] }, oversized: { back: ['hajar-model-back', 55], front: ['hajar-model-front', 40] }, art: ['hajar-lake-back-kneel'], worn: ['hajar-lake-back-her'] },
  'sand-polo': { face: 'front', regular: { back: ['polo-dune-back'], front: ['polo-dune-front'] }, art: ['polo-dune-collar'], worn: ['polo-dune-three-quarter'] }
};
const PRE = {
  'khor-fakkan-bay-tee': { face: 'back', back: 'ph-kfb-01-back', front: 'ph-kfb-06-front', art: 'ph-kfb-02-detail-ridges' },
  'al-aqah-reef-tee': { face: 'back', back: 'ph-reef-01-back', front: 'ph-reef-02-front', art: 'ph-reef-03-detail-reef' },
  'al-hamra-pearl-diver-tee': { face: 'back', back: 'ph2-pearl-01-back', front: 'ph2-pearl-02-front', art: 'ph2-pearl-03-detail-dhow' },
  'shams-tee': { face: 'front', back: 'ph2-shams-04-back', front: 'ph-shams-01-front', art: 'ph-shams-02-detail-mark' },
  'barr-and-bahr-hoodie': { face: 'back', back: 'ph-barr-01-back', front: 'ph-barr-04-front', art: 'ph-barr-05-detail-dunes-wave', worn: 'ph-barr-02-back-hood-down', wornCap: 'Worn with the hood down' },
  'ras-al-khor-hoodie': { face: 'back', back: 'ph-rakh-01-back', front: 'ph-rakh-06-front', art: 'ph-rakh-04-detail-flamingos', worn: 'ph-rakh-05-front-model' },
  /* 14 Nov 2026 (Faheem): two new Sahel pieces, Oversized only, on studio images until they are photographed; (16 Nov) no Mock-up label */
  'al-qudra-lakes-tee': { face: 'back', back: 'qudra-back', front: 'qudra-front' },
  'khor-fakkan-hoodie': { face: 'back', back: 'kfhd-back', front: 'kfhd-front' },
  /* 16 Dec 2026: the Liwa Falcon Hoodie, each photo with its Shopify alt text. 17 Dec 2026 (handoff Liwa-Falcon-flatlays): 01 and 02 are
     the approved flat lays under new names (-flat) so no browser keeps the rail photos; the chest-mark detail (08) is gone: six photos */
  'liwa-falcon-hoodie': { face: 'back', back: 'ph-lfal-01-back-flat', front: 'ph-lfal-02-front-flat', wornAfter: 2,   /* r205 (28 Dec 2026): four worn photos (sahel-photos.json onModel) after the two flat lays; 03 and 04 left the gallery, photo 10 shows the print on the hoodie */
    more: [['ph-lfal-05-detail-night-wing', 'Night wing'], ['ph-lfal-06-detail-moreeb-palms', 'Moreeb']],
    alts: { 'ph-lfal-01-back-flat': 'Liwa Falcon Hoodie in Black (Jet Set), back, laid flat, with the falcon print', 'ph-lfal-02-front-flat': 'Liwa Falcon Hoodie in Black (Jet Set), front, laid flat, with the embroidered Sahra mark',
      'ph-lfal-05-detail-night-wing': 'Detail: the night wing, with Suhail over the dunes and a campfire', 'ph-lfal-06-detail-moreeb-palms': 'Detail: Moreeb Dune over the Liwa palms, with a houbara' } },   /* 25 Nov 2026 (Faheem): the studio images darkened to Salute, almost black; new names so no browser keeps the grey ones */
  /* r201 (22 Dec 2026): the Al Hamra Pearl Diver Hoodie: two studio images (r202, 26 Dec 2026, Faheem: no Mock-up label; the note in Details says what they are), then the print artwork, captioned as artwork */
  'al-hamra-pearl-diver-hoodie': { face: 'back', back: 'ph-apdh-01-back-mock', front: 'ph-apdh-02-front-mock', art: 'ph-apdh-03-back-print', artCap: 'Print artwork',
    more: [['ph-apdh-04-detail-diver', 'Diver', 'Print artwork'], ['ph-apdh-05-detail-oysters', 'Oysters', 'Print artwork']],
    alts: {'ph-apdh-01-back-mock': 'Al Hamra Pearl Diver Hoodie in Navy (Estate Blue), back, with the pearl diver print', 'ph-apdh-02-front-mock': 'Al Hamra Pearl Diver Hoodie in Navy (Estate Blue), front, with the embroidered Sahra mark', 'ph-apdh-03-back-print': 'The back print artwork: a dhow on the surface and a pearl diver following the rope to the oyster beds', 'ph-apdh-04-detail-diver': 'Artwork detail: the diver and the rope, with light coming down through the water', 'ph-apdh-05-detail-oysters': 'Artwork detail: an open oyster with a pearl on the sea bed'} },
  /* 8 Nov 2026 (Faheem: "real photos first"): the polo and Trail pages open on a male model photo (the Worn view, shown first), then the studio images */
  'the-sahel-polo': { face: 'worn', back: 'polo-back', front: 'polo-front', worn: 'pm-the-sahel-polo-01-front' },   /* 8 Nov 2026: no Mock-up label (Faheem) */
  'sahra-trail-tee': { face: 'worn', back: 'trail-tee-back', front: 'trail-tee-front', art: 'trail-chest', artCap: 'Close-up of the sample', worn: 'pm2-sahra-trail-kit-01-lunge' },   /* 9 Nov 2026: the daylight model leads */
  'sahra-trail-2-in-1-short': { face: 'worn', back: 'trail-short-back', front: 'trail-short-front', art: 'trail-shortsymbol', artCap: 'Close-up of the sample', worn: 'pm2-sahra-trail-short-04-side' },
  'sahra-trail-kit': { face: 'worn', back: 'trail-kit-back', front: 'trail-kit-front', worn: 'pm2-sahra-trail-kit-01-lunge' },   /* 9 Nov 2026 (Faheem): the lunge photo is the kit's primary image */
  'trailhead-bag': { face: 'front', front: 'trail-bag-front', frontCap: 'The real bag' }
};
/* "Next piece" runs through each line in the order of its collection page */
const ORDER = {
  founding: ['al-quaa-galaxy', 'empty-quarter', 'hajar-mountains', 'sand-polo'],
  sahel: ['khor-fakkan-bay-tee', 'al-aqah-reef-tee', 'al-hamra-pearl-diver-tee', 'al-qudra-lakes-tee', 'shams-tee', 'barr-and-bahr-hoodie', 'ras-al-khor-hoodie', 'khor-fakkan-hoodie', 'the-sahel-polo'],
  trail: ['sahra-trail-tee', 'sahra-trail-2-in-1-short', 'sahra-trail-kit', 'trailhead-bag']
};
const FITTED = new Set(['al-quaa-galaxy', 'empty-quarter', 'hajar-mountains', 'khor-fakkan-bay-tee', 'al-aqah-reef-tee', 'al-hamra-pearl-diver-tee', 'shams-tee']);
const NAMES = { 'al-quaa-galaxy': 'Al Quaa Galaxy Tee', 'empty-quarter': 'Empty Quarter Tee', 'hajar-mountains': 'Hajar Mountains Tee', 'sand-polo': 'The Sahra Polo',
  'khor-fakkan-bay-tee': 'Khor Fakkan Bay Tee', 'al-aqah-reef-tee': 'Al Aqah Reef Tee', 'al-hamra-pearl-diver-tee': 'Al Hamra Pearl Diver Tee', 'shams-tee': 'Shams Tee',
  'barr-and-bahr-hoodie': 'Barr &amp; Bahr Hoodie', 'ras-al-khor-hoodie': 'Ras Al Khor Hoodie', 'the-sahel-polo': 'The Sahel Polo',
  'al-qudra-lakes-tee': 'Al Qudra Lakes Tee', 'khor-fakkan-hoodie': 'Khor Fakkan Hoodie', 'liwa-falcon-hoodie': 'Liwa Falcon Hoodie', 'al-hamra-pearl-diver-hoodie': 'Al Hamra Pearl Diver Hoodie',
  'sahra-trail-tee': 'Sahra Trail Tee', 'sahra-trail-2-in-1-short': 'Sahra Trail 2-in-1 Short', 'sahra-trail-kit': 'Sahra Trail Kit', 'trailhead-bag': 'The Trailhead Bag' };
const LINES = { founding: 'Founding Edition', sahel: 'Sahel, the Coast Edition', trail: 'Sahra Trail' };
/* 22 Nov 2026 (Faheem, fit panel): each fit says how it really fits, and the chest of a size M under it, so the fits can be
   compared at a glance. The Sahel 'Regular' is printed as Relaxed (it is cut larger than a usual regular tee). */
const FIT_COPY = { founding: { Regular: 'Sits on the shoulder', Oversized: 'Dropped shoulder, wider body' },
  sahel: { Regular: 'Straight cut, roomy through the body', Oversized: 'Dropped shoulder, boxier', 'Super Oversized': 'Drop shoulder, our roomiest cut' },
  hoodie: { Oversized: 'Roomy, closer than Super Oversized', 'Super Oversized': 'Drop shoulder, our roomiest cut' } };
const fitShown = (s, f) => s.line === 'sahel' && f === 'Regular' ? 'Relaxed' : f;
/* the chest of a size M, flat, from the published charts: [inches, cm] */
const CHEST_M = (function () {
  const row = rows => { const r = (rows || []).find(x => x[0] === 'M'); return r ? [r[1], Math.round(r[2])] : null; };
  let F = {}, D = {};
  try { F = require('./content/sizing.json'); } catch (e) {}
  try { D = require('./sahel-sizing.js').D || {}; } catch (e) {}
  const g = k => D[k] && row(D[k].rows);
  return { founding: { Regular: row(F.regular), Oversized: row(F.oversized) },
    sahel: { Regular: g('teeRegular'), Oversized: g('teeOversized'), 'Super Oversized': g('teeSuperOversized') },
    hoodie: { Oversized: g('hoodieOversized'), 'Super Oversized': g('hoodie') } };
})();
/* 31 Oct 2026 (Faheem: Super Oversized with drop shoulder, a third fit): the handle suffix of each fit, per design.
   Sahel tees: Regular, Oversized (paused, being re-cut) and Super Oversized (the current stock). Sahel hoodies:
   Oversized (paused) and Super Oversized, which keeps the hoodie's original handle so its links keep working. */
const HOODIES = new Set(['barr-and-bahr-hoodie', 'ras-al-khor-hoodie', 'khor-fakkan-hoodie', 'liwa-falcon-hoodie', 'al-hamra-pearl-diver-hoodie']);
/* 14 Nov 2026: pieces made in one fit only, Oversized (handle <key>-oversized) */
const ONLY_OVERSIZED = new Set(['al-qudra-lakes-tee', 'khor-fakkan-hoodie', 'liwa-falcon-hoodie', 'al-hamra-pearl-diver-hoodie']);
const FIT_ORDER = ['Regular', 'Oversized', 'Super Oversized'];
/* 13 Nov 2026 (Faheem): the Oversized fit of these two is not coming back (preorder-page.js RETIRED) */
const NO_OVERSIZED = new Set(['al-aqah-reef-tee', 'barr-and-bahr-hoodie', 'shams-tee']);   /* 22 Nov 2026: and the Shams Tee */
function suffixes(k) {
  if (ONLY_OVERSIZED.has(k)) return { Oversized: '-oversized' };
  const x = HOODIES.has(k) ? { Oversized: '-oversized', 'Super Oversized': '' }
    : FITTED.has(k) ? (FOUNDING[k] ? { Regular: '-regular', Oversized: '-oversized' } : { Regular: '-regular', Oversized: '-oversized', 'Super Oversized': '-super-oversized' }) : null;
  if (x && NO_OVERSIZED.has(k)) delete x.Oversized;
  return x;
}

/* Founding captions: the size of the person in the photo, from the product JSON (tags) or its modelInfo */
let _ftags = null;
function foundingTags() {
  if (_ftags) return _ftags;
  _ftags = {};
  try {
    for (const f of fs.readdirSync(path.join(ROOT, 'content/products'))) {
      const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/products', f), 'utf8'));
      (p.modelShots || []).forEach(m => { if (m.tag) _ftags[path.basename(m.src).replace(/\.\w+$/, '')] = m.tag; });
    }
  } catch (e) {}
  return _ftags;
}
function foundingCap(name, p, fitKey) {
  /* 27 Nov 2026 (Faheem, on the audit: "Remove model height"): the size only, as on every other page */
  if (/^(alquaa|emptyquarter|hajar)-model-/.test(name) && /dunes wears L/.test(p.modelInfo || '')) return 'Model wears L · Oversized fit';
  if (/-model-/.test(name)) return foundingTags()[name] || '';
  const t = foundingTags()[name]; if (t) return t;
  if (/-dune-(back|front)$/.test(name) && fitKey === 'regular' && !/^polo/.test(name)) {
    const m = /wears (S|M|L|XL)\b/.exec(p.modelInfo || ''); return m ? `Model wears ${m[1]} · Regular fit` : '';
  }
  return '';
}

/* ---- one normalised description of a piece, from either generator ---------- */
function fromFounding(p, all) {
  const key = p.siblingOf || p.id;
  const D = FOUNDING[key]; if (!D) return null;
  const fitKey = p.garment === 'polo' ? 'regular' : (p.fit === 'oversized' ? 'oversized' : 'regular');
  const set = D[fitKey] || D.regular;
  const view = (k, label, a) => a ? Object.assign(shirt(a[0], a[1]), { k, label, cap: foundingCap(a[0], p, fitKey), name: a[0] }) : null;
  const views = [view('back', 'Back', set.back), view('front', 'Front', set.front), view('art', 'Art', D.art), view('worn', 'Worn', D.worn)].filter(Boolean);
  const tee = p.garment !== 'polo';
  const deco = { 'al-quaa-galaxy': ['DTG printed back', 'Embroidered logo on the front'], 'empty-quarter': ['Embroidered throughout, no print'], 'hajar-mountains': ['DTG graphic, with the logo above it embroidered'], 'sand-polo': ['Embroidered mark'] }[key] || [];
  const spec = (tee ? ['Heavyweight', '100% combed ring-spun cotton, pre-washed'] : ['Heavyweight', '100% cotton piqué, pre-washed']).concat(deco, ['Printed collar label']);   /* S11: the full fabric phrase, as FABRIC_LINE */
  const short = String(p.name).replace(/\s+[—-]\s+(Regular|Oversized)$/, '');
  const mi = /wears (S|M|L|XL)\b/.exec(p.modelInfo || '');
  return {
    handle: p.id, key, line: 'founding', price: Number(p.price), name: short, h1: null,
    fit: tee ? (fitKey === 'oversized' ? 'Oversized' : 'Regular') : null,
    fits: tee && p.siblingOf ? [{ fit: 'Regular', href: `/products/${key}-regular/`, onSale: true }, { fit: 'Oversized', href: `/products/${key}-oversized/`, onSale: true }] : null,
    kind: tee ? 'T-shirt' : 'Polo shirt', cut: tee ? 'Unisex' : 'Men’s cut', colour: p.colourName || '',
    place: p.placeSlug ? [p.placeName, p.placeEmirate === 'RAK' ? 'Ras Al Khaimah' : p.placeEmirate, `/locations/${p.placeSlug}/`] : null,
    face: D.face, views, notes: (NOTES[key] || []).map(n => ({ x: n[0], y: n[1], t: n[2] })), spec,
    pair: tee, gift: true, chart: '#fit', chartNote: tee ? null : 'The polo is graded to the Regular tee chart.',
    model: mi ? `Model wears ${mi[1]}` : '', kit: false, oneSize: false,
    wornSizes: [...String(p.modelInfo || '').matchAll(/\bwears? (S|M|L|XL)\b/g)].map(m => m[1])
  };
}
function fromPreorder(p) {
  const D = PRE[p.key]; if (!D) return null;
  const mk = (k, label, file, cap) => file ? Object.assign(pre(file, { mock: !!D.mock && k !== 'art' }), { k, label, cap: cap || '', name: file }) : null;
  /* 8 Nov 2026 (Faheem: "Replace front back and art with real model shots on all shirts"): a Sahel tee page with a `stage` in
     content/sahel-photos.json shows model photos in its Back, Front and Art tabs (female model first); the flat-lays leave the
     tabs. The alt is the model-photo alt. Art pins are not drawn on a model photo (stage(): v.model). */
  /* 27 Nov 2026 (site audit): a fit with no model photos of its own (Khor Fakkan Bay and Pearl Diver Oversized) opened on a
     flat-lay; it now leads with the same print's Super Oversized model photos, captioned with the fit the model wears, as
     its cards do (r165) */
  const BM = !(p.onModel && p.onModel.stage) && p.borrowedModel;
  const ST = (p.onModel && p.onModel.stage) || (BM && BM.stage);
  const views = ST ? ['back', 'front', 'art'].filter(k => ST[k]).map(k => Object.assign(pre(ST[k].k), { k, label: k[0].toUpperCase() + k.slice(1), cap: BM ? `Model wears ${BM.worn}` : '', name: ST[k].k, model: true, mAlt: BM ? `Model wearing the ${String(p.name).replace(/&amp;/g, '&')} in ${BM.worn}, ${ST[k].view}` : modelAlt(p, ST[k].view) }))
    : [mk('back', 'Back', D.back), mk('front', 'Front', D.front, D.frontCap), mk('art', 'Art', D.art, D.artCap), mk('worn', 'Worn', D.worn, D.wornCap)].filter(Boolean);
  if (D.face === 'worn' && views.some(v => v.k === 'worn')) views.unshift(views.splice(views.findIndex(v => v.k === 'worn'), 1)[0]);
  /* 16 Dec 2026 (Liwa Falcon Hoodie): extra photos after the three tabs, and each photo's own alt text */
  if (!ST && D.more) D.more.forEach(([file, label, cap], i) => views.push(Object.assign(pre(file), { k: 'd' + (i + 1), label, cap: cap || '', name: file })));
  if (D.alts) views.forEach(v => { if (D.alts[v.name]) v.mAlt = D.alts[v.name]; });   /* the model photo is the first tab too */
  const OM = onModelSet(p);
  if (ST && !BM && OM && (OM.size || OM.msize)) views.forEach(v => { if (v.model && !v.cap) v.cap = `Model wears ${OM.size || OM.msize}`; });
  mergeOnModel(views, OM, D.wornAfter);
  views.forEach(v => { if (v.h / v.w > 1.35) v.tall = true; });
  const fitted = !!(p.fit && p.fitsList);
  const spec = (p.details || []).filter(d => !/ fit$/.test(d)).map(d => String(d).replace(/^(\d{3})gsm/i, '$1 GSM').replace(/^Our mark/, 'Mark'));
  if (spec[0] === 'Drop shoulder' && spec.length > 1) spec.splice(0, 2, spec[1], spec[0]);   /* the cloth first, then the cut (31 Oct 2026) */
  return {
    handle: p.handle, key: p.key, line: p.line, own: p.own || '', lede: p.lede || '', price: Number(p.price), name: p.name, h1: p.title,
    fit: fitted ? p.fit : null,
    fits: fitted ? p.fitsList.slice().sort((a, b) => FIT_ORDER.indexOf(a.fit) - FIT_ORDER.indexOf(b.fit)).map(f => ({ fit: f.fit, href: `/products/${f.handle}/`, onSale: !PAUSED[f.handle] })) : null,
    kind: p.kind, cut: p.oneSize ? 'One size' : (p.line === 'trail' || /polo/i.test(p.kind || '') ? 'Men’s cut' : 'Unisex'), colour: p.colour || '',
    place: p.place ? [p.place[0], null, `/locations/${p.place[1]}/`] : null,
    face: D.face, views, notes: (NOTES[p.key] || []).map((n, i) => { const m = ST && !BM && NOTES_MODEL[p.handle]; const at = m ? m[i] : [n[0], n[1]]; return { x: at ? at[0] : null, y: at ? at[1] : null, t: n[2] }; }),
    modelPins: !!(ST && !BM && NOTES_MODEL[p.handle]), spec,
    pair: p.line === 'sahel' && /T-shirt/i.test(p.kind || '') && Number(p.price) === 199,   /* 18 Nov 2026: the pair price covers every AED 199 tee */
    gift: !p.noTote && !/^sahra-trail-(tee|2-in-1-short|kit)$/.test(p.handle), trailBag: /^sahra-trail-(tee|2-in-1-short|kit)$/.test(p.handle),   /* 21 Nov 2026: Trail pieces earn the bag, not the tote */   /* 20 Nov 2026: the Trailhead Bag free with any Trail piece */
    chart: p.line === 'sahel' ? '#size-chart' : null,   /* 18 Nov 2026: the Sahel Polo has the Sahel Regular tee chart */
    chartNote: null, model: '', kit: !!p.kit, oneSize: !!p.oneSize,
    onModel: OM, wornSizes: OM ? OM.photos.filter(x => !x.worn).map(x => x.size) : [],
    loop: loopFor(p)
  };
}
/* 19 Nov 2026 (Faheem approved the eight beach-shoot loops; handoff claude/HANDOFF-Website-beach-shoot-loops-19-Nov-2026.md):
   a silent 7-second loop of the model wearing the design, on every fit page of that design. Faheem: "Don't say a size on it",
   so it sits in its own spot, apart from the "Model wears" row. Files: assets/loops/<design>-720.mp4 and -poster.webp. */
const VFIRST = ['al-aqah-reef', 'al-hamra-pearl-diver'];
const LOOPS = { 'al-aqah-reef': 'The Al Aqah Reef Tee', 'al-hamra-pearl-diver': 'The Al Hamra Pearl Diver Tee', 'khor-fakkan-bay': 'The Khor Fakkan Bay Tee', 'the-sahel-polo': 'The Sahel Polo' };
function loopFor(p) {
  const d = Object.keys(LOOPS).find(k => p.handle === k || p.handle.indexOf(k + '-tee-') === 0); if (!d) return null;
  const fs = require('fs'), path = require('path'), dir = path.join(__dirname, 'assets', 'loops');
  const mp4 = path.join(dir, d + '-720.mp4'), poster = path.join(dir, d + '-poster.webp');
  if (!fs.existsSync(mp4) || !fs.existsSync(poster)) return null;
  const v = f => require('crypto').createHash('md5').update(fs.readFileSync(f)).digest('hex').slice(0, 8);
  return { src: `/assets/loops/${d}-720.mp4?v=${v(mp4)}`, poster: `/assets/loops/${d}-poster.webp?v=${v(poster)}`, label: `${LOOPS[d]} worn by the sea`,
    /* 19 Nov 2026 (Faheem chose "Ad visitors: Reef + Pearl" after the video-first review): visitors from the Meta video ads open
       on the loop on these two designs, whose loops start on the back artwork; everyone else keeps the back photo first */
    first: VFIRST.indexOf(d) !== -1 };
}
/* 2 Nov 2026 (Faheem approved every photo and its order): the five model photos of a Sahel page (content/sahel-photos.json
   onModel, per handle), with the size the model wears. The alt says what the photo shows, never where it was taken. */
function modelAlt(p, view) {
  const nm = String(p.name).replace(/&amp;/g, '&').replace(/^The /, ''), fit = p.fit && !HOODIES.has(p.key) ? ` in ${p.line === 'sahel' && p.fit === 'Regular' ? 'Relaxed' : p.fit}` : '';
  return `Model wearing the ${nm}${fit}, ${view}`;
}
function onModelSet(p) {
  const M = p.onModel; if (!M || !M.photos || !M.photos.length) return null;
  /* 9 Nov 2026: a photo may carry its own size (two Trail models: L and M); the row then shows the size on each photo */
  /* 30 Nov 2026: a photo borrowed from the design's other fit (preorder-page.js withMale) carries `worn`, the fit he wears;
     its label then reads "Wears S · Relaxed" and the alt names that fit */
  const photos = M.photos.map(x => Object.assign(pre(x.k), { key: x.k, alt: x.alt ? x.alt : x.worn ? `Model wearing the ${String(p.name).replace(/&amp;/g, '&').replace(/^The /, '')} in ${x.worn}, ${x.view}` : modelAlt(p, x.view), size: x.size || M.size || '', worn: x.worn || '' }));
  const mixed = new Set(photos.map(x => x.size + '|' + x.worn)).size > 1 || photos.some(x => x.worn);
  const own = photos.filter(x => !x.worn), one = own.length && new Set(own.map(x => x.size)).size === 1 ? own[0].size : '';   /* the page's own fit only */
  return { size: mixed ? '' : (M.size || ''), msize: one, mixed, photos };
}

/* 2 Dec 2026 (product page panel; Faheem chose "Merge On the model"). In 28 days 3,187 people viewed a product, 534 swiped the
   main photos and 33 opened a photo in the separate "On the model" row lower down. The row's photos now join the main photos,
   in Faheem's approved order, right after the model photos the stage already opens on (and before any studio shot), each with
   the size worn as its caption. A photo already in the stage is not shown twice. The row itself is gone; s.onModel stays for
   the size chart's "Model wears" mark. */
function mergeOnModel(views, M, after) {
  if (!M || !M.photos || !M.photos.length) return views;
  const have = new Set(views.map(v => v.name));
  const extra = M.photos.filter(x => !have.has(x.key)).map((x, i) => Object.assign({}, x, {
    k: 'm' + (i + 1), label: 'Model', name: x.key, model: true, mAlt: x.alt,
    cap: x.worn ? (x.size ? `Model wears ${x.size} \u00b7 ${x.worn} fit` : `${x.worn} fit`) : (x.size ? `Model wears ${x.size}` : '')
  }));
  let at = after || 0; while (at < views.length && (views[at].model || (views[at].k === 'worn' && !views[at].mock))) at++;
  views.splice(at, 0, ...extra);
  return views;
}

/* ---- markup ---------------------------------------------------------------- */
function imgTag(v, first) {
  const fit = v.tall ? 'contain' : 'cover';
  const style = `object-fit:${fit}${v.pos ? `;object-position:${v.pos}` : ''}`;
  const sizes = '(max-width: 899px) 92vw, 560px';
  const alt = esc(v.alt || '');
  if (first) return `<img class="ss-img" src="${v.src}" srcset="${v.srcset}" sizes="${sizes}" width="${v.w}" height="${v.h}" alt="${alt}" fetchpriority="high" decoding="async" style="${style}">`;
  /* r88 speed: frames after the first carry data-src and are fetched after the page has loaded or at the first tap */
  return `<img class="ss-img" data-src="${v.src}" data-srcset="${v.srcsetLo}" data-sizes="${sizes}" width="${v.w}" height="${v.h}" alt="${alt}" decoding="async" style="${style}">`;
}
/* ---- the size chart: last view of the stage, and a sheet from the link by the sizes (25 Nov 2026) ----------------
   Faheem asked a panel whether a size chart at the end of the photos would help buyers; it said yes with conditions (live
   text, never first, site only, Arabic in step) and that a link beside the sizes matters more; he chose both. The words are
   written here so the Arabic mirror translates them; the table itself is copied in the browser from the page's own chart
   (#size-chart on Sahel and Sahra Trail pages, #fit on the Founding Edition), so it always shows the same numbers. A page
   with no chart (one-size pieces) drops all three. */
function chartOn(s) { return !s.oneSize && !PAUSED[s.handle]; }
function chartFig(s) {
  const msize = s.onModel && (s.onModel.size || s.onModel.msize) ? (s.onModel.size || s.onModel.msize) : '';
  const how = s.kit ? 'Measure your chest at its fullest point, with the tape level and snug, and find it in the chart.'
    : 'Lay a top you own flat and measure straight across the chest, just under the arms. Compare it with the chest row.';
  return `<figure class="ss-v ss-v-chart" id="ssV-chart" role="tabpanel" aria-labelledby="ssT-chart" data-v="chart" data-cap=""${msize ? ` data-msize="${esc(msize)}"` : ''}><div class="ss-chv"><p class="ss-chv-k"><span class="ss-chv-h">Size chart</span><span class="ss-chv-fit">${s.handle === 'the-sahel-polo' ? ', Sahel Polo' : ''}</span></p>${msize ? `<p class="ss-chv-mw"><i aria-hidden="true"></i>Model wears <bdi>${esc(msize)}</bdi></p>` : ''}<div class="ss-chv-t" data-chv></div><p class="ss-chv-m">${how}</p><p class="ss-chv-a"><a class="ss-chv-f" href="#size-finder" data-chf="slide">Find your size</a><button type="button" class="ss-chv-all" data-chart-open="slide">Full size chart</button></p></div></figure>`;
}
function chartSheet(s) {
  if (!chartOn(s)) return '';
  return `<div class="ss-chs" id="ssChs" role="dialog" aria-modal="true" aria-labelledby="ssChsH" hidden><div class="ss-chs-bg" data-chs-x></div><div class="ss-chs-p" tabindex="-1"><div class="ss-chs-hd"><h2 id="ssChsH"><span class="ss-chv-h">Size chart</span><span class="ss-chv-fit">${s.handle === 'the-sahel-polo' ? ', Sahel Polo' : ''}</span></h2><button type="button" class="ss-chs-x" data-chs-x aria-label="Close the size chart"><span aria-hidden="true">&times;</span></button></div>${/* 27 Nov 2026 (placement panel, C): the finder first, above the table */''}<p class="ss-chv-a ss-chs-top"><a class="ss-chv-f" href="#size-finder" data-chf="sheet">Find your size</a><span class="ss-chs-or">or read the chart below</span></p><div class="ss-chs-b" data-chs></div></div></div>`;
}
function stage(s, altBase) {
  const order = s.views.slice();
  const first = order.find(v => v.k === s.face) || order[0];
  const on = first.k;
  /* no pins on a model photo (8 Nov 2026), unless that photo has its own pin places (NOTES_MODEL, 12 Nov 2026) */
  const notes = s.notes.length && s.views.some(v => v.k === 'art' && (!v.model || s.modelPins));
  /* 30 Oct 2026 (QA B1): the tabs sit ON the photo, at the top, so the buy sheet can never cover them */
  const VF = s.loop && s.loop.first;   /* the loop as the first view, for Meta ad visitors only (html.sb-vf, set in the head) */
  const vfTab = VF ? `<button type="button" role="tab" class="ss-tab ss-tab-loop" id="ssT-loop" data-v="loop" aria-selected="false" aria-controls="ssV-loop">Video</button>` : '';
  /* 25 Nov 2026 (Faheem, after the size chart panel: "Both now"): the size chart is the last view of the stage, never the first.
     The table is the page's own chart, copied in by assets/sahra-specimen.js, so its numbers can never differ from it. */
  const CH = chartOn(s);
  const chTab = CH ? `<button type="button" role="tab" class="ss-tab ss-tab-chart" id="ssT-chart" data-v="chart" aria-selected="false" aria-controls="ssV-chart">Size chart</button>` : '';
  const tabs = s.views.length > 1 || VF || CH ? `<div class="ss-tabs" role="tablist" aria-label="Photos">${s.views.map((v, vi) => (vi === 1 ? vfTab : '') + `<button type="button" role="tab" class="ss-tab${v.k === on ? ' on' : ''}" id="ssT-${v.k}" data-v="${v.k}" aria-selected="${v.k === on}" aria-controls="ssV-${v.k}">${v.label}</button>`).join('')}${s.views.length < 2 ? vfTab : ''}${chTab}</div>` : '';
  /* 2 Dec 2026 (product page panel; Faheem chose "Model photo first for ads"): Meta ad visitors on Al Aqah Reef and Pearl Diver
     open on the model photo like everyone else; the beach loop is their second view (it was the first since 19 Nov) */
  const VFIG = VF ? `<figure class="ss-v ss-v-loop" id="ssV-loop" role="tabpanel" aria-labelledby="ssT-loop" data-v="loop" data-cap="" data-full="${s.loop.poster}"><img class="ss-img ss-lp-img" data-src="${s.loop.poster}" width="720" height="900" alt="" decoding="async" style="object-fit:cover"><video class="ss-lp-v" poster="${s.loop.poster}" muted loop playsinline preload="none" disablepictureinpicture disableremoteplayback width="720" height="900" data-src="${s.loop.src}" aria-label="${esc(s.loop.label)}"></video><button type="button" class="ss-loop-t" hidden>Pause</button></figure>` : '';
  const pins = notes ? `<div class="ss-pins" aria-label="Numbered notes on the artwork">${s.notes.map((n, i) => n.x == null ? '' : `<button type="button" class="ss-pin" data-i="${i}" style="left:${n.x}%;top:${n.y}%" aria-label="Note ${i + 1}: ${esc(n.t)}">${i + 1}</button>`).join('')}</div>` : '';
  const figs = s.views.map((v, vi) => {
    v.alt = v.mAlt || `${altBase}, ${v.k === 'art' ? 'close-up of the artwork' : v.k === 'worn' ? 'worn' : v.k}${v.mock ? ', studio mock-up' : ''}`;
    const boxed = v.k === 'art' && notes;   /* the annotated photo sits between the tabs and the note, whole, so no pin hides under either */
    const blur = (v.tall || boxed) ? `<span class="ss-blur" aria-hidden="true"${v === first ? ` style="background-image:url(${v.src})"` : ` data-bg="${v.src}"`}></span>` : '';
    return (vi === 1 ? VFIG : '') + `<figure class="ss-v${v.k === on ? ' on' : ''}${v.tall ? ' tall' : ''}${boxed ? ' boxed' : ''}" id="ssV-${v.k}"${s.views.length > 1 || CH ? ` role="tabpanel" aria-labelledby="ssT-${v.k}"` : ''} data-v="${v.k}" data-cap="${esc(v.cap)}"${v.mock ? ' data-mock="1"' : ''} data-full="${v.full}">${blur}${boxed ? `<div class="ss-artbox">${imgTag(v, v === first)}${pins}</div>` : imgTag(v, v === first)}</figure>`;
  }).join('') + (s.views.length < 2 ? VFIG : '');
  const many = s.views.length + (CH ? 1 : 0) + (VF ? 1 : 0) > 5;   /* 2 Dec 2026: more than five views show as dots with arrows at every width */
  return `<div class="ss-stage${s.views.some(v => v.tall) ? ' has-tall' : ''}${tabs ? ' has-tabs' : ''}${many ? ' many' : ''}" id="ssStage" tabindex="0" role="group" aria-roledescription="photos" aria-label="${esc(altBase)}: photos. Tap to zoom." data-handle="${s.handle}">
      ${figs}${CH ? chartFig(s) : ''}
      ${tabs}${many ? `<button type="button" class="ss-arw ss-arw-p" data-d="-1" aria-label="Previous photo"><span aria-hidden="true">&lsaquo;</span></button><button type="button" class="ss-arw ss-arw-n" data-d="1" aria-label="Next photo"><span aria-hidden="true">&rsaquo;</span></button>` : ''}
      <span class="ss-mock"${first.mock ? '' : ' hidden'}>Mock-up</span>
      <span class="ss-cap"${first.cap ? '' : ' hidden'}>${esc(first.cap)}</span>
      ${notes ? `<p class="ss-note" id="ssNote" aria-live="polite" hidden></p>` : ''}
    </div>`;
}
/* 2 Nov 2026: "On the model", right after the stage (on phones after the name and price, so they stay on the first screen).
   The stage keeps its first photo and its tabs; the model photos sit in their own row, in Faheem's order, each opening the
   zoom viewer. Every photo carries data-src and is fetched only after the page has loaded and the row is near the screen
   (assets/sahra-specimen.js), so it never competes with the first photo (LCP). The size worn is in Latin, isolated for Arabic. */
function onModel(s) {
  const M = s.onModel; if (!M) return '';
  const sizes = '(max-width: 899px) calc(62vw - 20px), 250px';   /* 62% of the row inside its 16px gutters: a 3x phone takes the 720 file */
  const figs = M.photos.map((v, i) => `<li><button type="button" class="ss-om-f" data-i="${i}" data-full="${v.full}"><img class="ss-om-img" data-src="${v.src}" data-srcset="${v.srcset}" data-sizes="${sizes}" width="${v.w}" height="${v.h}" alt="${esc(v.alt)}" loading="lazy" decoding="async">${M.mixed && v.size ? `<span class="ss-om-tag">Wears <bdi>${esc(v.size)}</bdi>${v.worn ? ` &middot; ${esc(v.worn)}` : ''}</span>` : ''}</button></li>`).join('');
  return `<section class="ss-om" id="on-model" aria-labelledby="ssOmH" data-om>
      <div class="ss-om-hd"><h2 class="ss-om-h" id="ssOmH">On the model</h2>${M.size ? `<p class="ss-om-sz">Model wears <bdi>${esc(M.size)}</bdi></p>` : M.mixed ? '<p class="ss-om-sz">Size worn is on each photo</p>' : ''}<span class="ss-om-nav"><button type="button" class="ss-om-b" data-d="-1" aria-label="Previous photo">&lsaquo;</button><button type="button" class="ss-om-b" data-d="1" aria-label="Next photo">&rsaquo;</button></span></div>
      <ul class="ss-om-row">${figs}</ul>
    </section>`;
}
function loopBlock(s) {
  const L = s.loop; if (!L) return '';
  return `<section class="ss-loop${L.first ? ' ss-loop-vf' : ''}" data-loop>
      <video class="ss-loop-v" muted loop playsinline preload="none" disablepictureinpicture disableremoteplayback width="720" height="900" poster="${L.poster}" data-src="${L.src}" aria-label="${esc(L.label)}"></video>
      <button type="button" class="ss-loop-t" hidden>Pause</button>
    </section>`;
}
function artBlock(s) {
  const hasArt = s.notes.length && s.views.some(v => v.k === 'art');
  const spec = `<p class="ss-spec">${s.spec.map(esc).join('<i aria-hidden="true"> · </i>')}</p>`;
  if (!hasArt) return `<section class="ss-art" aria-label="How it is made">${spec}</section>`;
  return `<section class="ss-art" id="art" aria-labelledby="ssArtH"><p class="ss-k">The artwork, annotated</p><h2 id="ssArtH">What is drawn on it</h2>
      <ol class="ss-notes">${s.notes.map((n, i) => `<li><button type="button" data-i="${i}"><b>${i + 1}</b><span>${esc(n.t)}</span></button></li>`).join('')}</ol>
      ${spec}</section>`;
}
function priceSpan(s) { return `<span class="sb-price" data-handle="${s.handle}" data-aed="${s.price}">${money(s.price)}</span>`; }
/* every fit of the design, in the order Regular, Oversized, Super Oversized (31 Oct 2026). On the page (ss-fits) a fit that is
   not for sale stays listed with "Back soon" as its small line; the compact switch in the buy sheet (ssb-fit) shows only the
   fits on sale, plus the page's own fit. */
const fitHref = (s, f) => { const x = (s.fits || []).find(o => o.fit === f && o.onSale); return x ? x.href : ''; };
function fitSwitch(s, cls) {
  if (!s.fits) return '';
  const grp = HOODIES.has(s.key) ? 'hoodie' : s.line === 'founding' ? 'founding' : 'sahel';
  const copy = FIT_COPY[grp] || FIT_COPY.sahel, chest = CHEST_M[grp] || {};
  const list = cls === 'ss-fits' ? s.fits : s.fits.filter(f => f.onSale || f.fit === s.fit);
  if (list.length < 2) return '';
  const cm = f => chest[f] ? `<small class="ss-fitm">M is ${chest[f][1]} cm (${chest[f][0]}&Prime;) across</small>` : '';
  return `<div class="${cls}" role="group" aria-label="Fit"${list.length > 2 ? ' data-n="' + list.length + '"' : ''}>${list.map(({ fit: f, href, onSale }) => `<a href="${href}" class="${s.fit === f ? 'on' : ''}"${s.fit === f ? ' aria-current="page"' : ''}><b>${fitShown(s, f)}</b>${cls === 'ss-fits' ? `<span>${onSale ? copy[f] : 'Back soon'}</span>${onSale ? cm(f) : ''}` : ''}</a>`).join('')}</div>`;
}
/* Handles not for sale (their pages say "Back soon"). 30 Oct 2026: the Sahel Oversized tees and the hoodies ran
   a size large and were withdrawn. 31 Oct 2026 (Faheem): "For all new oversized shirts and hoodies, let's rebrand
   them as Super Oversized with drop shoulder ... Keep oversized as coming back soon and make super oversized drop
   shoulder fits live with our current inventory." The current stock is unaltered and sold as Super Oversized
   (tees: <design>-super-oversized; hoodies: their original handle). The Oversized fit returns later, in a new
   production run cut to the original (Founding Edition) Oversized size; until then these six handles have no
   Shopify product. Remove a handle from this list to sell it again. */
/* 13 Nov 2026: al-aqah-reef-tee-oversized and barr-and-bahr-hoodie-oversized are retired, not paused (preorder-page.js RETIRED) */
/* 14 Nov 2026 (Faheem: "The updated oversized sizes are back"): the Khor Fakkan Bay and Al Hamra Pearl Diver tees and the
   Ras Al Khor Hoodie are back in Oversized, cut to the original Oversized size; the Shams Tee's Oversized stays paused */
const PAUSED = {};   /* 22 Nov 2026: the Shams Oversized is retired, not paused (preorder-page.js RETIRED) */
/* the note on a paused Oversized page (31 Oct 2026): what is happening, and where the design can be bought now */
function pausedNote(s) {
  const sup = fitHref(s, 'Super Oversized'), reg = fitHref(s, 'Regular');
  if (HOODIES.has(s.key)) return `Our Oversized hoodie is being re-cut and will be back soon. ${sup ? `This hoodie is available now in <a href="${sup}">Super Oversized</a>, with a dropped shoulder.` : '<a href="/sahel/">See what is available from Sahel</a>.'}`;
  const now = [sup ? `<a href="${sup}">Super Oversized</a> (drop shoulder)` : '', reg ? `<a href="${reg}">${fitShown(s, 'Regular')}</a>` : ''].filter(Boolean);
  return `Our Oversized fit is being re-cut to our original Oversized size and will be back soon.${now.length ? ` This design is available now in ${now.join(' and ')}.` : ''}`;
}
/* 18 Nov 2026 (persona audit; Faheem chose "Honest stock, no flicker"): the sizes for sale at the last build
   (content/stock.json, written by stock-snapshot.js); the page script replaces it with live stock a moment later */
const STOCK = (function () { try { return JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'content', 'stock.json'), 'utf8')).stock || {}; } catch (e) { return {}; } })();
function snapOut(handle, g, z) {
  const st = STOCK[handle]; if (!st) return false;
  const t = Object.keys(st); if (!t.length) return false;
  if (g === 'size') return st[z] === false;
  const i = g === 'tee' ? 0 : 1;
  return !t.some(k => k.split(' / ')[i] === z && st[k]);
}
function allOut(handle) { const st = STOCK[handle]; return !!st && Object.keys(st).length > 0 && Object.keys(st).every(k => !st[k]); }
/* a small standing figure, the size finder's mark (27 Nov 2026) */
const SF_GLYPH = '<svg viewBox="0 0 16 22" width="14" height="19" focusable="false"><circle cx="8" cy="3.2" r="2.6" fill="currentColor"/><path d="M4.2 7.4h7.6l1.3 6.3-1.6.4-1.1-4.3v11.6H8.9l-.9-6.6-.9 6.6H5.6V9.8l-1.1 4.3-1.6-.4z" fill="currentColor"/></svg>';
/* r218 (30 Dec 2026, Faheem): what sits between the sizes and Add to bag. The size the model wears (only photos of this very
   fit count; Arabic says العارضة where the lead photos show a woman), the free size exchange for UAE visitors, and, when some
   sizes are sold out, a link to the "Tell me when it's back" form. The page script keeps the link in step with live stock. */
const SIZES = ['S', 'M', 'L', 'XL'], andList = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const WOMAN = /^(khor-fakkan-bay|al-hamra-pearl-diver|al-aqah-reef|shams)-tee|^(barr-and-bahr|ras-al-khor)-hoodie/;
function underSizes(s) {
  if (s.oneSize || PAUSED[s.handle]) return '';
  const w = SIZES.filter(z => (s.wornSizes || []).includes(z)), out = s.kit ? [] : SIZES.filter(z => snapOut(s.handle, 'size', z));
  const model = w.length ? `<span data-ar-rule="mw|${w.join(',')}|${WOMAN.test(s.handle) ? 'f' : 'm'}">${w.length > 1 ? 'Models wear' : 'Model wears'} ${andList(w)}</span>` : '';
  return `<div class="ssb-un"><p class="ssb-mw${w.length ? '' : ' sb-ship-uae'}">${model}<span class="sb-ship-uae">${w.length ? ' \u00b7 ' : ''}Free size exchange in the UAE</span></p>${s.kit ? '' : `<p class="ssb-so"${out.length && out.length < SIZES.length ? '' : ' hidden'}><button type="button" class="ssb-so-go" data-ar-rule="so|${out.join(',')}">${out.length ? `<span>${andList(out)} ${out.length > 1 ? 'are' : 'is'} sold out.</span> <b>Tell me when it\u2019s back</b>` : ''}</button></p>`}</div>`;
}
function sheet(s) {
  const btn = (z, g) => snapOut(s.handle, g, z) ? `<button type="button" data-size="${z}" aria-pressed="false" class="is-out" aria-disabled="true" aria-label="${z}, sold out">${z}</button>` : `<button type="button" data-size="${z}" aria-pressed="false">${z}</button>`;
  const group = (g, label, show) => `<div class="ssb-sz" role="group" aria-label="${label}" data-group="${g}">${show ? `<span class="ssb-gl">${show}</span>` : ''}${['S', 'M', 'L', 'XL'].map(z => btn(z, g)).join('')}</div>`;
  const sizes = s.oneSize ? `<span class="ssb-one">One size</span>` : s.kit ? `<div class="ssb-kit">${group('tee', 'Tee size', 'Tee')}${group('short', 'Short size', 'Short')}</div>` : group('size', 'Size');
  return `<div class="ssb${s.kit ? ' kit' : ''}${s.oneSize ? ' one' : ''}" id="ssBuy" role="region" aria-label="Buy ${esc(s.name.replace(/&amp;/g, '&'))}" data-handle="${s.handle}" data-kit="${s.kit ? 1 : 0}" data-one="${s.oneSize ? 1 : 0}" data-gift="${s.gift ? 1 : 0}" data-line="${s.line}" data-price="${s.price}"${PAUSED[s.handle] ? ' data-paused="1"' : ''}${(s.fits || []).some(f => f.fit === 'Super Oversized') ? ' data-fitwide="1"' : ''}>
      ${/* 27 Nov 2026 (size finder placement panel; Faheem chose A + B): the size finder is a button right above the sizes in the
         card, and a pill beside "Size chart" in the bar at the bottom, so it is on the first screen; after first use both read
         "Your size" (assets/sahra-sizefinder.js yours()) */''}${chartOn(s) ? `<a class="ssb-sf" href="#size-finder" data-sf-entry="card"><span class="ssb-sf-i" aria-hidden="true">${SF_GLYPH}</span><span class="ssb-sf-t"><span class="ssb-sf-a">Not sure of your size? <b>Find your size</b></span><small class="ssb-sf-s">From your height and weight</small></span><span class="ssb-sf-c" aria-hidden="true">&rsaquo;</span></a>
      <div class="ssb-r0"><a class="ssb-sfp" href="#size-finder" data-sf-entry="bar"><span class="ssb-sf-i" aria-hidden="true">${SF_GLYPH}</span><span class="ssb-sfp-t">Find your size</span></a><button type="button" class="ssb-chl" data-chart-open="link" aria-haspopup="dialog" aria-controls="ssChs"><i aria-hidden="true"></i>Size chart</button>${s.fit && !fitSwitch(s, 'ss-fits') ? `<span class="ssb-fitn">${fitShown(s, s.fit)} fit</span>` : ''}</div>` : ''}
      <div class="ssb-r1">${sizes}${underSizes(s)}<button type="button" class="ssb-add" id="ssAdd"${PAUSED[s.handle] ? ' disabled' : ''}>${PAUSED[s.handle] ? 'Back soon' : 'Add to bag'}</button></div>${PAUSED[s.handle] ? `
      <p class="ssb-paused">${pausedNote(s)}</p>` : ''}
      <div class="ssb-r2"><p class="ssb-meta"><span class="ssb-l1"><span class="ssb-p">${priceSpan(s)}</span><span class="ssb-tb sb-ship-uae sb-aed-only"> · 4 × ${quarter(s.price)} with <img class="sb-tlogo" src="/assets/tabby-badge.svg" alt="Tabby" width="41" height="16" decoding="async"></span></span><span class="ssb-dl"><span class="sb-ship-uae">Free delivery over AED 100</span><span class="sb-ship-gcc">GCC delivery 3–5 days</span><span class="sb-ship-intl">Worldwide delivery</span> · 30-day returns</span></p>${fitSwitch(s, 'ssb-fit')}</div>
      <p class="ssb-msg" id="ssMsg" role="status" aria-live="polite"></p>
    </div>`;
}
/* 17 Nov 2026 (Faheem, from the ads review: "Add Whatsapp link near fit selection to encourage users to reach out to us to
   confirm sizes"; claude/HANDOFF-Website-whatsapp-fit-help-17-Nov-2026.md). One quiet line straight under the fit tabs (or
   under the cut line on a one-fit piece), above the sizes, so the question can be asked at the moment of doubt. No reply-time
   promise (Faheem, 17 Nov). The prefilled message names the piece and fit; assets/sahra-specimen.js adds the chosen size and
   the Arabic message at tap time, and sends whatsapp_click (placement fit_help) and Meta/TikTok Contact. Not on one-size
   pieces (the tote, the bag) or fits not for sale. */
const WA_NUM = '971585449946';
const plainText = h => String(h || '').replace(/<[^>]*>/g, '').replace(/&mdash;/g, '\u2014').replace(/&amp;/g, '&').replace(/&rsquo;/g, '\u2019').replace(/&eacute;/g, '\u00e9').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
const WA_GLYPH = '<svg class="ss-wa-i" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" focusable="false"><path fill="currentColor" d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15s-.77.96-.94 1.16c-.17.2-.35.22-.65.07a8.2 8.2 0 0 1-2.4-1.48 9 9 0 0 1-1.66-2.07c-.17-.3 0-.46.13-.6.13-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.38-.02-.53-.08-.15-.67-1.6-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.3 1.27.49 1.7.63.72.23 1.37.2 1.88.12.58-.09 1.76-.72 2-1.41.25-.7.25-1.29.18-1.41-.08-.13-.27-.2-.57-.35z"/><path fill="currentColor" d="M12.04 2A9.9 9.9 0 0 0 2.1 11.9c0 1.75.46 3.46 1.33 4.97L2 22l5.28-1.38a9.9 9.9 0 0 0 4.76 1.21h.01A9.9 9.9 0 0 0 22 11.94 9.9 9.9 0 0 0 12.04 2zm0 18.1a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.13.82.84-3.05-.2-.31a8.2 8.2 0 0 1-1.26-4.38 8.24 8.24 0 0 1 14.07-5.83 8.2 8.2 0 0 1 2.42 5.84 8.24 8.24 0 0 1-8.25 8.24z"/></svg>';
function waMsg(name, fit) {
  const the = /^The /.test(name) ? name : 'the ' + name;
  if (fit && name.toLowerCase().indexOf(fit.toLowerCase()) >= 0) fit = '';   /* "Hajar Mountains Oversized T-Shirt" already says it */
  return `Hi, I'm looking at ${the}${fit ? ` (${fit})` : ''}. Which size should I get? I'm __ cm, __ kg and usually wear __.`;
}
function waLine(s, h1) {
  if (s.oneSize || PAUSED[s.handle]) return '';
  const fit = s.fit ? fitShown(s, s.fit) : '';   /* 22 Nov 2026: the Sahel Regular is Relaxed in the message too */
  let name = plainText(h1 || s.name);
  if (fit) name = name.replace(new RegExp('\\s*\u2014\\s*' + fit + '$'), '');
  const href = `https://wa.me/${WA_NUM}?text=${encodeURIComponent(waMsg(name, fit))}`;
  return `<p class="ss-wa"><a class="ss-wa-a" href="${href}" target="_blank" rel="noopener" data-wa="fit_help" data-wa-name="${esc(name)}" data-wa-fit="${esc(fit)}" data-handle="${s.handle}">${WA_GLYPH}<span>Not sure about the fit or size? <b>Ask us on WhatsApp</b></span></a></p>`;
}
/* The top of every product page. o: { crumb, h1, rating, help, extra, tabby } (HTML strings)
   14 Nov 2026 (Faheem: "Our product pages still look very cluttered compared to other major brands"; review panel of a
   consumer psychologist, a premium creative director and a conversion strategist, claude/REVIEW-product-pages-panel-14-Nov-2026.md).
   The page answers the shopper's questions in the order they come: what is it and what does it cost (title, price, the
   Tabby line, stars), which fit and which size (the fit switch, then the sizes and Add to bag, then one line with the size
   finder), then one promise line (delivery, returns, tote). The stock line, the three ticks and the secure-checkout line
   became that one line; the payment logos live in the footer. */
const TBL = '<img class="sb-tlogo" src="/assets/tabby-badge.svg" alt="Tabby" width="41" height="16" decoding="async">';
function promise(s) {
  if (PAUSED[s.handle]) return `<p class="ss-stat">Not available to order while this fit is re-cut. Back soon.</p>`;
  /* 2 Dec 2026 (product page panel; Faheem chose "Tidy the block under sizes"): the UAE promise was one four-line paragraph,
     read as a grey block in a 13-second visit. It is now three short lines, each with its tick; the third names the free gift
     and the gift message the bag already offers. */
  /* r218 (30 Dec 2026, Faheem; replaces the longer r190 / r197 lines): three ticks for the UAE, one more on tees in the pair offer.
     Every market sees the free bag and the credit. The AED 50 credit, the pair details, Al Ain and gift cards are in the
     "Delivery, returns and exchanges" section (delivery-block.js). */
  const gift = s.trailBag ? 'Free <a href="/products/trailhead-bag/">Trailhead Bag</a> and ' : s.gift ? 'Free <a href="/tote/">Sahra Tote</a> and ' : '', out = allOut(s.handle);
  const free = `<span class="ss-pl ss-free">${gift}AED 30 credit for your next order</span>${s.pair ? '<span class="ss-pl ss-pair2 sb-aed-only">Any 2 tees for AED 359</span>' : ''}`;
  return `<p class="ss-promise1 ss-p3${out ? ' is-out' : ''}"><span class="sb-ship-uae"><span class="ss-pl"><span class="ss-instock">In stock. </span>Next working day in the UAE, order by 2 pm</span><span class="ss-pl">Free delivery over AED 100 \u00b7 free 30-day returns</span></span><span class="sb-ship-gcc"><span class="ss-instock">In stock. </span>GCC delivery in 3\u20135 working days, free over <span class="sb-thr" data-aed="229">AED 229</span> \u00b7 30-day returns</span><span class="sb-ship-intl"><span class="ss-instock">In stock. </span>Worldwide delivery in 7\u201314 working days \u00b7 30-day returns</span>${out ? '' : free}</p>`;
}
function top(s, o = {}) {
  const altBase = s.name.replace(/&amp;/g, '&') + (s.colour ? ` in ${s.colour}` : '');
  const eyebrow = `<p class="ss-eb"><span>${s.own || LINES[s.line]}</span>${s.place ? ` \u00b7 <a href="${s.place[2]}">${esc(s.place[0])}${s.place[1] ? ', ' + esc(s.place[1]) : ''}</a>` : ''}</p>`;
  const kind = [s.kind, s.colour ? `Colour: ${esc(s.colour)}` : '', s.cut].filter(Boolean).join(' \u00b7 ');
  return `<section class="ss ss-${s.line}" data-ss style="--ss-top:${s.line === 'founding' ? 151 : 135}px">
  <div class="ss-media">
    ${o.crumb || ''}
    ${stage(s, altBase)}${chartSheet(s)}
    ${loopBlock(s)}
    ${artBlock(s)}
  </div>
  <div class="ss-info">
    <div class="ss-head">
      ${eyebrow}
      <h1 class="ss-h1">${o.h1 || esc(s.name)}</h1>${s.lede ? `<p class="ss-lede">${s.lede}</p>` : ''}
      ${/* 14 Nov 2026 (site scorecard r139: the sticky size bar hid the stars on a phone's first screen): the stars sit under the title */''}${o.rating || ''}
      ${o.proof || ''}
      <p class="ss-pr"><span class="ss-price">${priceSpan(s)}</span>${/* r193 (13 Dec 2026, Faheem chose "Price line with code"): the price with the AED 50 first-order code, on pieces of AED 199 or more (the code's minimum); opens the sign-up sheet */''}${!PAUSED[s.handle] && Number(s.price) >= 199 ? `<a class="ss-wc sb-aed-only" href="#welcome-code" data-sbc-open="price"><span class="sb-amt" data-aed="${Number(s.price) - 50}">${money(Number(s.price) - 50)}</span> with your first-order code</a>` : ''}${/* r197 (17 Dec 2026, Faheem chose "Product page offer lines"): the pair price moved into the one "What comes with your order" line below the buy box */''}${s.handle === 'sahra-trail-kit' ? `<span class="ss-pair"><span class="sb-amt" data-aed="29" data-diff="sahra-trail-tee,sahra-trail-2-in-1-short|sahra-trail-kit">AED 29</span> less than the tee and short bought apart</span>` : ''}</p>${!PAUSED[s.handle] ? `
      <p class="ss-tbp"><button type="button" class="ssb-tb ss-tb-open sb-ship-uae sb-aed-only" aria-expanded="false" aria-controls="ssTbT-${s.handle}">4 \u00d7 ${quarter(s.price)} with ${TBL} <span class="ss-tb-nf">interest-free</span></button></p>
      <p class="ss-tb-t" id="ssTbT-${s.handle}" hidden>${/* 18 Nov 2026 (persona audit; Faheem chose "Payment line by the price"): what Tabby means, in plain words, one tap away */''}Split ${money(s.price)} into 4 payments of ${money(Number(quarter(s.price)))}: the first today, then one every 2 weeks. No interest, and no fees when you pay on time. Tabby confirms at checkout.</p>` : ''}
      ${!PAUSED[s.handle] ? `<p class="ss-pay">${/* 2 Dec 2026 (panel): Tabby has its own line above, and "No cash on delivery" moved to the delivery details */''}<span class="sb-ship-uae"><span class="sb-apw">Apple Pay \u00b7 </span><span class="sb-gpw">Google Pay \u00b7 </span>Card</span><span class="sb-ship-gcc"><span class="sb-apw">Apple Pay \u00b7 </span><span class="sb-gpw">Google Pay \u00b7 </span>Card \u00b7 Tabby</span><span class="sb-ship-intl"><span class="sb-apw">Apple Pay \u00b7 </span><span class="sb-gpw">Google Pay \u00b7 </span>Card</span></p>` : ''}
      <p class="ss-kind">${kind}</p>
      ${fitSwitch(s, 'ss-fits')}
    </div>
    <div class="ss-body">
      ${sheet(s)}
      ${o.help || ''}
      ${/* 27 Nov 2026 (Faheem, placement panel: "Move it below the buy card"): the size finder leads; WhatsApp is the fallback */''}${waLine(s, o.h1)}
      ${/* 14 Nov 2026 (Faheem, after the r139 scorecard: "Line under price only"): Tabby shows once, as the line under the price; the widget box is gone */''}
      ${promise(s)}
      ${/* 2 Dec 2026 (panel): Tabby's legal line (o.extra) moved below the details; each page places it */''}
    </div>
  </div>
</section>`;
}
/* the last thing before the footer */
function nextPiece(s) {
  const list = ORDER[s.line] || [];
  const i = list.indexOf(s.key); if (i < 0) return '';
  /* skip pieces withdrawn from sale (PAUSED): the next design opens in the same fit where it has one on sale,
     else in Super Oversized, else Regular (31 Oct 2026) */
  let nk = null, suffix = '';
  for (let j = 1; j < list.length; j++) {
    const k = list[(i + j) % list.length], sx = suffixes(k);
    const cands = sx ? [s.fit, 'Super Oversized', 'Regular', 'Oversized'].map(f => sx[f]).filter(x => x != null) : [''];
    const ok = cands.find(x => !PAUSED[k + x]);
    if (ok == null) continue;
    nk = k; suffix = ok; break;
  }
  if (!nk) return '';
  let im, mock = false;
  if (FOUNDING[nk]) { const D = FOUNDING[nk]; const set = D[suffix === '-oversized' ? 'oversized' : 'regular'] || D.regular; const a = set[D.face] || set.back; im = shirt(a[0], a[1]); }
  else {
    const D = PRE[nk];
    /* 8 Nov 2026 (Faheem: "Everywhere should be models first"): the next piece shows the model photo that opens its page */
    let OM = {}; try { OM = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/sahel-photos.json'), 'utf8')).onModel || {}; } catch (e) {}
    const ST = OM[nk + suffix] && OM[nk + suffix].stage, sk = ST && (ST[D.face] || ST.back || ST.front);
    if (sk) im = pre(sk.k); else { im = pre(D[D.face] || D.front || D.back); mock = !!D.mock; }
  }
  return `<div class="ss-next"><a href="/products/${nk}${suffix}/"><span class="ss-next-i"><img src="${im.src}" width="${im.w}" height="${im.h}" alt="" loading="lazy" decoding="async"${im.pos ? ` style="object-position:${im.pos}"` : ''}>${mock ? '<i>Mock-up</i>' : ''}</span><span class="ss-next-t"><small>Next piece</small><b>${NAMES[nk]}</b><span>${LINES[FOUNDING[nk] ? 'founding' : ORDER.sahel.includes(nk) ? 'sahel' : 'trail']}</span></span><span class="ss-next-a" aria-hidden="true">→</span></a></div>`;
}
const HEAD = '<link rel="stylesheet" href="/assets/sahra-specimen.css">';
const SCRIPT = '<script src="/assets/sahra-specimen.js" defer></script>';
/* the first photograph, preloaded so it paints with the page (LCP) */
function preload(s) {
  const v = s.views.find(x => x.k === s.face) || s.views[0]; if (!v) return '';
  /* 19 Nov 2026: a visitor from a Meta ad (fbclid, or utm_source meta / facebook / instagram, kept for the session) opens on the
     loop on the Al Aqah Reef and Pearl Diver pages; the flag is set before the page paints. Since 2 Dec 2026 the loop is their second
     view, so its still is no longer fetched first */
  const vf = s.loop && s.loop.first ? `<script>(function(){var m=/[?&](fbclid=|utm_source=(meta|facebook|fb|instagram|ig)(&|$))/i.test(location.search);try{if(m)sessionStorage.setItem('sb_meta','1');else m=sessionStorage.getItem('sb_meta')==='1';}catch(e){}try{if(!m||(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)||(navigator.connection&&navigator.connection.saveData))return;document.documentElement.classList.add('sb-vf');}catch(e){}})();</script>` : '';
  return `${vf}<link rel="preload" as="image" href="${v.src}" imagesrcset="${v.srcset}" imagesizes="(max-width: 899px) 92vw, 560px" fetchpriority="high">`;
}

module.exports = { PAUSED, CHEST_M, fromFounding, fromPreorder, top, sheet, nextPiece, preload, HEAD, SCRIPT, NOTES, LINES, money };
