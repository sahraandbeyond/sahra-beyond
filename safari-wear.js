/* ------------------------------------------------------------------------
   /what-to-wear-desert-safari/ (r208, 29 Dec 2026, Faheem): a practical list, the answer first. It is a guide that sells
   three pieces in the middle, so it wears the house look with one grid, and carries the "we make clothes, not trips" line.
   Copy rules for this page: no temperatures, laws or dress-code claims (there is no source on the page), apart from Faheem's own answer on the dress code (r216); shoulders and knees
   are common sense, not a rule; no photo is said to be taken at a named place.
   ------------------------------------------------------------------------ */
'use strict';
const SLUG = 'what-to-wear-desert-safari', URL = '/' + SLUG + '/';
const T = {
  title: 'What to Wear on a Desert Safari in Dubai: Outfit Ideas',
  h1: 'What to wear on a desert safari in Dubai',
  desc: 'Desert safari outfits for men, women and children: light layers, closed shoes and a hoodie for after sunset. What to wear in Dubai\'s desert, by season.',
  answer: 'Wear light, loose clothes you can move in, shoes you do not mind filling with sand, and bring a layer for after sunset. From November to March, make that layer a hoodie. The desert cools quickly once the sun is down.'
};
const FAQS = [
  ['Can I wear shorts?', 'Yes. Knee-length shorts are fine for the day. Long trousers are more comfortable on a camel or a quad bike, and after sunset.'],
  ['Do I need a jacket?', 'From November to March, bring a hoodie or a light jacket and keep it within reach for after sunset. In the warmer months, one light layer is enough.'],
  ['What shoes are best?', 'Closed shoes you can shake the sand out of, such as old trainers or light boots. Leave new white shoes at home.'],
  ['What should women wear?', 'A loose top with light trousers, closed shoes, a scarf for blowing sand and a layer for after sunset. Covered shoulders and knees help with sun and sand. That is common sense, not a rule.'],
  ['Is there a dress code for a desert safari?', 'Usually not, but check with your tour company. The best attire is light and loose. Covered shoulders and knees help with sun and sand.']   /* r216 (30 Dec 2026), Faheem's wording */
];
/* the row: four cards (Faheem, 29 Dec 2026), each a different design (r221, 31 Dec 2026: one card per design). A design is named by
   its Regular fit; its card opens whichever fit one-card.js picks. A design with no size in stock in either fit leaves, the polo
   takes its place, and the row stays even; the hoodie, when in stock, always closes it. */
const FOUNDING = ['empty-quarter-regular', 'al-quaa-galaxy-regular', 'hajar-mountains-regular'], SPARE = ['sand-polo'], HOODIE = 'liwa-falcon-hoodie-oversized';
const CSS = `<style>
html body.ls-page main .sw-a{margin:18px auto 0;font:500 var(--h-lead)/1.6 Archivo,SB Fallback,system-ui,sans-serif;color:var(--h-ink)}
html body.ls-page main .sw-a+.sw-p{margin-top:10px}
html body.ls-page main .sw-p,html body.ls-page main .guide-sec li{font:400 var(--h-body)/1.6 Archivo,SB Fallback,system-ui,sans-serif;color:var(--h-ink)}
html body.ls-page main .guide-sec ul{margin:0;padding-inline-start:20px}
html body.ls-page main .guide-sec li{margin:0 0 8px}
html body.ls-page main .sw-two{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:22px auto 30px}
html body.ls-page main .sw-two img,html body.ls-page main .sw-one img{display:block;width:100%;height:auto;aspect-ratio:4/5;object-fit:cover}
html body.ls-page main .sw-one{max-width:420px;margin:14px 0 4px}
</style>`;
function row(inStock, hoodieOn) {
  const has = h => inStock(h) || (/-regular$/.test(h) && inStock(h.replace(/-regular$/, '-oversized'))), four = FOUNDING.concat(HOODIE).filter(h => has(h) && (h !== HOODIE || hoodieOn)), spare = SPARE.filter(has);
  while (four.length < 4 && spare.length) { const x = spare.shift(), i = four.indexOf(HOODIE); four.splice(i < 0 ? four.length : i, 0, x); }
  return four.length % 2 ? four.filter((h, i) => i !== four.length - (four.includes(HOODIE) ? 2 : 1)) : four;
}
function page({ SITE, esc, HEROES, houseGrid, founding, hoodie, inStock, notOperator, newsletterBlock }) {
  const canonical = SITE + URL;
  const list = row(inStock, !!hoodie), f = list.map(h => founding.find(p => p.id === h)).filter(Boolean), n = list.includes(HOODIE) ? [hoodie] : [];
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: T.h1, description: T.desc, url: canonical },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: T.h1, item: canonical }] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQS.map(q => ({ '@type': 'Question', name: q[0], acceptedAnswer: { '@type': 'Answer', text: q[1] } })) }
  ];
  const sec = (h, ...ps) => `<section class="guide-sec"><h2>${h}</h2><div class="content">${ps.map(p => /^<(ul|figure)/.test(p) ? p : `<p>${p}</p>`).join('')}</div></section>`;
  const ul = l => `<ul>${l.map(x => `<li>${x}</li>`).join('')}</ul>`;
  const img = (b, alt, w, h) => `<img src="/shirts/${b}.webp" alt="${esc(alt)}" width="${w}" height="${h}" loading="lazy" decoding="async">`;
  const grid = houseGrid({ founding: f, news: n, label: 'Our pieces for the desert', note: 'Not sure of your size? <a href="/size-guide/">See the size guide</a>.' });
  const bodyHtml = `${CSS}${HEROES.house(SLUG, { h1: esc(T.h1), crumbs: `<a href="/">Home</a> &rsaquo; <span>${esc(T.h1)}</span>`, free: false })}
  <main>
    <p class="sw-a">${esc(T.answer)}</p>
    <p class="sw-p">Covered shoulders and knees are common sense, not a rule: they help with sun and sand.</p>
    ${sec('Outfits for men', 'A loose cotton tee with light trousers or knee-length shorts. Trousers are easier on a camel saddle and on warm sand.')}
    ${sec('Outfits for women', 'A loose tee or shirt with light trousers. Trousers are easier than a skirt for climbing dunes, riding a camel or getting in and out of a 4x4. If you prefer a dress, wear shorts or leggings under it. Tie long hair back.', `<figure class="sw-one">${img('alquaa-lake-back-her', 'Model wearing the Al Quaa Galaxy tee by a lake, the Milky Way printed across the back', 1080, 1350)}</figure>`)}
    ${sec('Outfits for children', 'The same idea with one more layer: soft trousers, a long-sleeved top, a hat that stays on and closed shoes. Pack a full change of clothes, because the sand gets everywhere.')}
    <figure class="sw-two">${img('emptyquarter-model-sunset', 'Model wearing the Empty Quarter tee on the dunes at sunset, back view', 1234, 1275)}${img('alquaa-model-front', 'Model wearing the Al Quaa Galaxy tee on the dunes at sunset, front view', 1067, 1600)}</figure>
    ${grid ? `<h2>From our range</h2>${grid}` : ''}
    ${notOperator()}
    ${sec('Winter evenings (November to March)', 'Dinner at a camp usually means sitting outside after dark. Keep a hoodie within reach and put it on before you feel cold. Long trousers and socks help too.', `<figure class="sw-one"><img src="/assets/preorder/ph-lfal-07-worn-back-720.webp" srcset="/assets/preorder/ph-lfal-07-worn-back-480.webp 480w, /assets/preorder/ph-lfal-07-worn-back-720.webp 720w" sizes="(min-width:460px) 420px, 100vw" alt="Model wearing the Liwa Falcon Hoodie on the dunes at sunset, seen from behind with the hood up" width="720" height="900" loading="lazy" decoding="async"></figure>`)}
    ${sec('Summer', 'Wear the lightest, loosest clothes you have, with a hat and sunglasses. Go late in the day, stay in the shade when you can and drink water before you feel thirsty.')}
    ${sec('Shoes', 'Closed shoes you can shake the sand out of: old trainers or light boots. Sandals let the sand in, and it can be hot during the day. Bring socks for the evening.')}
    ${sec('What to bring', ul(['Sunglasses', 'Sun cream', 'Water', 'A scarf for blowing sand, tucked in when you ride']))}
    ${sec('What to leave at home', ul(['Long loose skirts, which can catch on quad bikes and camels', 'New white shoes', 'Heavy jewellery']))}
    ${sec('Camping overnight', 'Bring everything for a winter evening, plus dry clothes to sleep in, warm socks and a hat for the night. Our <a href="/camping/">camping guide</a> covers the places and the rest of the kit.')}
    <section class="faq"><h2>Questions</h2>${FAQS.map(q => `<details><summary>${esc(q[0])}</summary><p>${esc(q[1])}</p></details>`).join('')}</section>
    <nav class="catnav" aria-label="Related"><a href="/desert-safari/"><b>Desert safari guide</b></a><a href="/locations/liwa/"><b>Liwa</b></a><a href="/hoodies/"><b>Hoodies</b></a><a href="/desert-t-shirts/"><b>Desert t-shirts</b></a></nav>
    ${newsletterBlock()}
  </main>`;
  return { title: T.title, desc: T.desc, canonical, jsonld, bodyHtml, image: `${SITE}/shirts/emptyquarter-model-front.jpg`, bodyClass: 'buy-page ls-page', guide: true };
}
/* the line the desert guides, the two place pages and /hoodies/ carry */
const link = `<p class="sw-link" style="max-width:760px;margin:18px auto;font:16px/1.5 Archivo,SB Fallback,system-ui,sans-serif">Going on a desert safari? <a href="${URL}">What to wear, by season</a></p>`;
module.exports = { SLUG, URL, T, FAQS, FOUNDING, SPARE, HOODIE, row, page, link };
