/* ------------------------------------------------------------------------
   /corporate-gifts/ (r206, 28 Dec 2026, Faheem): company and team orders. From 10 pieces, 10% off each piece, applied by us
   on the quote and never by a code; from 50 pieces, a design made for the team. The form (assets/sahra-quote.js) only writes
   a WhatsApp message or an email in the visitor's own app: the site sends and stores nothing. The prices come from the
   pieces themselves, and the build stops when the pieces of one line no longer share a price.
   Copy rules for this page: no client names, no fabric weights, no VAT, no free tote or gift box.
   ------------------------------------------------------------------------ */
'use strict';
const SLUG = 'corporate-gifts';
const T = {
  title: 'Corporate Gifts & Giveaways Dubai, UAE: Tees, Polos, Hoodies',
  desc: 'Corporate gifts from a UAE brand: tees, polos and hoodies drawn from real UAE places. 10% off from 10 pieces, or your own design from 50.',
  h1: 'Corporate gifts from real UAE places',
  lede: 'Corporate gifts and giveaways your team will wear after the event: tees, polos and hoodies. Choose from stock, or have us design one for you.'
};
const FAQS = [
  ['What is the minimum order?', '10 pieces from stock, in any mix of designs and sizes. Custom designs start at 50 pieces.'],
  ['How long does it take?', 'In the UAE, pieces from stock arrive the next working day if your payment reaches us by 2 pm, Monday to Saturday. Custom designs are ready to send 3 weeks after you confirm the order.'],
  ['Can you add our logo?', 'Yes, on custom orders from 50 pieces. Pieces from stock come as they are.'],
  ['Can we exchange sizes?', 'Pieces from stock can be returned or exchanged within 30 days of delivery, unworn and with their tags, subject to stock. Returns and exchanges are free in the UAE. Custom pieces are made for you, so we only replace them if something is wrong with them.'],
  ['Can we use another offer or code as well?', 'No. The company price is not combined with other offers or codes.'],
  ['Do you deliver outside the UAE?', 'Yes. Tell us the country and we will include delivery in the quote.'],
  ['Do you make promotional gifts and event giveaways?', 'Yes. Choose tees, polos or hoodies from stock, from 10 pieces, or have your own design with your logo, from 50 pieces.']   /* r216 */
];
/* one price per line of pieces: [{ id, price }] in, the shared price out */
function onePrice(name, list) {
  const set = [...new Set(list.map(p => Number(p.price)))];
  if (!list.length || set.length !== 1 || !(set[0] > 0)) throw new Error(`FATAL: /${SLUG}/ shows one price for ${name}, but its pieces have ${list.length ? list.map(p => p.id + ' ' + p.price).join(', ') : 'no entries'}. Change the copy in corporate-page.js.`);
  return set[0];
}
const company = n => { const c = Math.round(n * 90); return c % 100 ? (c / 100).toFixed(2) : String(c / 100); };
/* founding: content/products; news: preorder-page.js. Both are what the product cards are drawn from. */
function prices(founding, news) {
  const all = founding.map(p => ({ id: p.id, price: p.price, kind: /polo/i.test(p.garment) ? 'polo' : 'tee' }))
    .concat(news.filter(p => p.line === 'sahel').map(p => ({ id: p.handle, price: p.price, kind: /polo/i.test(p.kind) ? 'polo' : /hoodie/i.test(p.kind) ? 'hoodie' : /^shams-tee/.test(p.handle) ? 'shams' : 'tee' })));   /* Sahra Trail is activewear, not one of these lines */
  const of = k => all.filter(p => p.kind === k);
  return { polo: onePrice('polos', of('polo')), tee: onePrice('T-shirts', of('tee')), shams: onePrice('the Shams Tee', of('shams')), hoodie: onePrice('hoodies', of('hoodie')) };
}
const CSS = `<style>
html body .ho[data-ho="corporate-gifts"] .ho-d{display:block;margin:10px 0 0;font-size:15px;line-height:1.5;max-width:44ch}
.cg-btns{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0 0}
html body.ls-page .cg-b{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:48px;padding:0 20px;border:1px solid #111A1F;border-radius:0;background:#111A1F;color:#E9ECE6;font:600 14px/1.25 Archivo,SB Fallback,system-ui,sans-serif;text-align:center;text-decoration:none;cursor:pointer}
html body.ls-page .cg-b.cg-o{background:#FFFFFF;color:#111A1F}
html body.ls-page .ho .cg-b{border-color:#E9ECE6;background:#E9ECE6;color:#111A1F}
html body.ls-page .ho .cg-b.cg-o{background:rgba(17,26,31,.55);color:#E9ECE6}
html body.ls-page .cg-b:focus-visible{outline:2px solid #3B2F5C;outline-offset:3px}
html body.ls-page .ho .cg-b:focus-visible{outline-color:#E9ECE6}
@media(max-width:599px){html body .ho[data-ho="corporate-gifts"]{height:560px}html body .ho[data-ho="corporate-gifts"]::after{background:linear-gradient(to top,rgba(17,26,31,.92) 0,rgba(17,26,31,.84) 38%,rgba(17,26,31,.5) 56%,rgba(17,26,31,0) 72%)}html body.ls-page .ho .cg-b{flex:1 1 130px;padding:0 10px}}
@media(min-width:600px){html body .ho[data-ho="corporate-gifts"]{height:clamp(440px,60vh,540px)}}
html body.ls-page main>.cg{max-width:1100px;margin:34px auto 0}
html body.ls-page main>.cg.cg-n{max-width:820px}
html body.ls-page main .cg>h2{margin:0 0 14px;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:500;font-size:var(--h-h2)!important;line-height:1.2!important;color:var(--h-ink)}
.cg-two,.cg-three{display:grid;gap:14px}
@media(min-width:700px){.cg-two{grid-template-columns:1fr 1fr;gap:20px}.cg-three{grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}}
.cg-box,.cg-card{background:#FFFFFF;border:1px solid rgba(17,26,31,.14)}
.cg-box{padding:20px 18px}
html body.ls-page .cg-box h2,html body.ls-page .cg-card h3{margin:0 0 10px;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:500;font-size:var(--h-h3)!important;line-height:1.2!important;color:var(--h-ink)}
.cg-box ul,.cg-steps{margin:0;padding:0;list-style:none}
.cg-box li{padding:10px 0;border-top:1px solid rgba(17,26,31,.12)}
html body.ls-page .cg :is(li,.cg-p,.cg-note){font:400 var(--h-body)/1.6 Archivo,SB Fallback,system-ui,sans-serif;color:var(--h-ink)}
.cg-card{display:flex;flex-direction:column;color:#111A1F;text-decoration:none}
.cg-card img{display:block;width:100%;height:auto;aspect-ratio:4/5;object-fit:cover}
.cg-card>span{display:block;padding:14px 16px 18px}
html body.ls-page .cg-card h3{color:#3B2F5C;text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:1px}
html body.ls-page .cg-card .cg-p{display:block;margin:0 0 8px}
html body.ls-page .cg-card .cg-p:last-child{margin:0}
.cg-card b{font-weight:600;white-space:nowrap}
@media(min-width:640px){html body.ls-page main>.cg-end+.catnav{grid-template-columns:repeat(4,1fr)}}
html body.ls-page .cg .cg-note{margin:14px 0 0;color:var(--h-soft)}
.cg-note a,.cg-hint a{color:#3B2F5C;text-underline-offset:3px}
.cg-steps{counter-reset:s}
.cg-steps li{counter-increment:s;position:relative;padding-block:12px;padding-inline:44px 0;border-top:1px solid rgba(17,26,31,.14)}
.cg-steps li::before{content:counter(s);position:absolute;inset-inline-start:0;top:10px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;background:#111A1F;color:#E9ECE6;font:600 14px/1 Archivo,SB Fallback,system-ui,sans-serif}
#quote{scroll-margin-top:110px}
.cg-form{display:grid;gap:18px;padding:20px 18px;background:#FFFFFF;border:1px solid rgba(17,26,31,.14)}
@media(min-width:700px){.cg-form{grid-template-columns:1fr 1fr;padding:26px}.cg-w{grid-column:1/-1}}
.cg-form fieldset{min-width:0;margin:0;padding:0;border:0}
html body.ls-page .cg-form :is(label.cg-l,legend){display:block;margin:0 0 6px;padding:0;font:600 15px/1.4 Archivo,SB Fallback,system-ui,sans-serif;color:#111A1F}
.cg-form legend span,.cg-form label.cg-l span{font-weight:400;color:#444F52}
html body.ls-page .cg-form input:not([type=radio]){display:block;box-sizing:border-box;width:100%;min-width:0;height:48px;margin:0;padding:0 12px;border:1px solid #5A6568;border-radius:0;background:#FFFFFF;color:#111A1F;font:400 16px/1.3 Archivo,SB Fallback,system-ui,sans-serif;text-align:start;-webkit-appearance:none;appearance:none}
html body.ls-page .cg-form input[aria-invalid="true"]{border-color:#A8321F}
html body.ls-page .cg-form input:not([type=radio]):focus-visible{outline:2px solid #3B2F5C;outline-offset:1px}
.cg-opts{display:flex;flex-wrap:wrap;gap:8px}
html body.ls-page .cg-opts label{position:relative;display:inline-flex;align-items:center;min-height:46px;padding:0 14px;border:1px solid #5A6568;background:#FFFFFF;color:#111A1F;font:500 15px/1.3 Archivo,SB Fallback,system-ui,sans-serif;cursor:pointer}
html body.ls-page .cg-opts input{position:absolute;inset:0;width:100%;height:100%;min-height:0;margin:0;padding:0;opacity:0;cursor:pointer}
html body.ls-page .cg-opts label:has(input:checked){background:#111A1F;border-color:#111A1F;color:#E9ECE6}
.cg-opts label:has(input:focus-visible){outline:2px solid #3B2F5C;outline-offset:2px}
html body.ls-page .cg-form .cg-hint{margin:6px 0 0;font:400 14px/1.5 Archivo,SB Fallback,system-ui,sans-serif;color:#444F52}
html body.ls-page .cg-form .cg-err{color:#A8321F}
.cg-form [hidden]{display:none!important}
.cg-send{display:flex;flex-wrap:wrap;gap:10px}
.cg-send .cg-b{flex:1 1 200px}
html body.ls-page main>.cg-end{margin-top:30px;font:500 var(--h-lead)/1.5 Archivo,SB Fallback,system-ui,sans-serif;color:var(--h-ink)}
</style>`;
/* shared with /custom-t-shirts/ (r208): the four steps and the quote form, with one of the three needs already chosen */
const HOW = `<section class="cg cg-n"><h2>How it works</h2><ol class="cg-steps"><li>Tell us what you need: how many pieces, the date and what it is for.</li><li>We reply with a written quote. For a custom design, we also send the artwork for you to approve.</li><li>We send an invoice, and you pay by bank transfer or a card payment link.</li><li>We deliver to one address, with a card carrying your message if you want one.</li></ol></section>`;
function form(esc, need = 'unsure') {
  const opt = (v, t) => `<label><input type="radio" name="cgNeed" value="${v}"${v === need ? ' checked' : ''}><span>${t}</span></label>`;
  return `${/* the fields have no name (the radios need one to act as a group) and the form never submits, so nothing typed can reach the address bar */''}<form class="cg-form" id="cgForm" novalidate onsubmit="return false">
        <div class="cg-w"><label class="cg-l" for="cgOrg">Company or team <span>(required)</span></label><input type="text" id="cgOrg" maxlength="100" autocomplete="organization" required aria-describedby="cgErr"><p class="cg-hint cg-err" id="cgErr" role="alert" hidden>Please add your company or team name.</p></div>
        <fieldset class="cg-w"><legend>What do you need</legend><div class="cg-opts">${opt('stock', 'From stock')}${opt('custom', 'Our own design')}${opt('unsure', 'Not sure yet')}</div></fieldset>
        <div><label class="cg-l" for="cgQty">How many pieces <span>(optional)</span></label><input type="text" inputmode="numeric" id="cgQty" maxlength="12" autocomplete="off" aria-describedby="cgN50 cgN10"><p class="cg-hint" id="cgN50" hidden>Custom designs start at 50 pieces.</p><p class="cg-hint" id="cgN10" hidden>Company prices start at 10 pieces. For fewer, <a href="/shop/">order from the shop</a>.</p></div>
        <div><label class="cg-l" for="cgDate">Needed by <span>(optional)</span></label><input type="date" id="cgDate"></div>
        <div class="cg-w"><label class="cg-l" for="cgFor">What is it for <span>(optional)</span></label><input type="text" id="cgFor" maxlength="200" autocomplete="off"></div>
        <div class="cg-w"><div class="cg-send"><button type="button" class="cg-b" data-cg="whatsapp">Send on WhatsApp</button><button type="button" class="cg-b cg-o" data-cg="email">Send by email</button></div><p class="cg-hint">This opens your own WhatsApp or email with the message ready to send.</p></div>
      </form>`;
}
function page({ SITE, esc, HEROES, founding, news, WA }) {
  const P = prices(founding, news), canonical = `${SITE}/${SLUG}/`;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: T.h1, description: T.desc, url: canonical },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: T.h1, item: canonical }] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQS.map(q => ({ '@type': 'Question', name: q[0], acceptedAnswer: { '@type': 'Answer', text: q[1] } })) }
  ];
  const line = n => `<b>AED ${company(n)}</b> each from 10 pieces. Normal price AED ${n}.`;
  const card = (href, img, alt, h, use, rows) => `<a class="cg-card" href="${href}"><img src="/assets/preorder/${img}-720.webp" srcset="/assets/preorder/${img}-480.webp 480w, /assets/preorder/${img}-720.webp 720w" sizes="(min-width:700px) 350px, 100vw" width="720" height="900" alt="${esc(alt)}" loading="lazy" decoding="async"><span><h3>${h}</h3><span class="cg-p">${use}</span>${rows.map(r => `<span class="cg-p">${r}</span>`).join('')}</span></a>`;
  const bodyHtml = `${CSS}${HEROES.house(SLUG, { h1: esc(T.h1), line: esc(T.lede), crumbs: `<a href="/">Home</a> &rsaquo; <span>${esc(T.h1)}</span>`, free: false, photo: true,
    after: `<div class="cg-btns"><a class="cg-b" href="#quote">Get a quote</a><a class="cg-b cg-o" href="${WA}" target="_blank" rel="noopener" data-track="company_quote_open">Message us on WhatsApp</a></div>` })}
  <main>
    <div class="cg cg-two">
      <section class="cg-box"><h2>From stock</h2><ul><li>From 10 pieces in total. Mix designs, fits and sizes.</li><li>10% off each piece.</li><li>Free delivery in the UAE. If your payment reaches us by 2 pm, Monday to Saturday, it arrives the next working day.</li></ul></section>
      <section class="cg-box"><h2>Your own design</h2><ul><li>From 50 pieces.</li><li>We design it with you, with your logo or an artwork made for your team.</li><li>Ready to send 3 weeks after you confirm the order: design and sizes approved, and payment made as agreed in the quote.</li><li>Priced for your order. We send a written quote first.</li><li><a href="/custom-t-shirts/" style="color:#3B2F5C">More about custom T-shirts</a></li></ul></section>
    </div>
    <section class="cg"><h2>What teams can choose</h2><div class="cg-three">
      ${card('/polos/', 'pm-the-sahel-polo-01-front', 'Model wearing the Sahel Polo in Black, front view', 'Polos', 'For the office and client days.', [line(P.polo), 'A men&rsquo;s cut.'])}
      ${card('/t-shirts/', 'pm-khor-fakkan-bay-tee-super-oversized-02-back', 'Model wearing the Khor Fakkan Bay Tee, the bay printed across the back', 'T-shirts', 'For team days and welcome gifts.', [line(P.tee), 'The Shams Tee, with our mark embroidered on the chest: ' + line(P.shams), 'Unisex.'])}
      ${card('/hoodies/', 'pm-ras-al-khor-hoodie-02-back', 'Model wearing the Ras Al Khor Hoodie, flamingos printed on the lower back', 'Hoodies', 'For winter trips and year-end gifts.', [line(P.hoodie), 'Unisex.'])}
    </div><p class="cg-note"><a href="/size-guide/">Sizes S to XL</a>. We hold small runs of each design, so for larger orders we may suggest a mix of designs. We confirm every design and size before you pay.</p></section>
    ${HOW}
    <section class="cg cg-n" id="quote"><h2>Get a quote</h2>
      ${form(esc)}</section>
    <section class="faq"><h2>Questions</h2>${FAQS.map(q => `<details><summary>${esc(q[0])}</summary><p>${esc(q[1])}</p></details>`).join('')}</section>
    <p class="cg-end">Designed in the UAE. Made in Pakistan.</p>
    <nav class="catnav" aria-label="Related"><a href="/gifts/"><b>Gifts</b></a><a href="/polos/"><b>Polos</b></a><a href="/hoodies/"><b>Hoodies</b></a><a href="/t-shirts/"><b>T-shirts</b></a></nav>
  </main>
  <script src="/assets/sahra-quote.js" defer></script>`;
  return { title: T.title, desc: T.desc, canonical, jsonld, bodyHtml, image: `${SITE}/shirts/polo-dune-front.jpg`, bodyClass: 'buy-page ls-page' };
}
/* the quiet link other pages carry */
const LINK_CSS = 'style="margin:18px auto 0;font-size:15px;line-height:1.6"';
const gifts = `<p class="co-line" ${LINK_CSS}>Buying for a team? <a href="/${SLUG}/" style="color:#3B2F5C">From 10 pieces, each one is 10% off.</a></p>`;
const quiet = `<p class="co-line" ${LINK_CSS}><a href="/${SLUG}/" style="color:#3B2F5C">Company and team orders</a></p>`;
/* /polos/ and /t-shirts/ name both pages (r208) */
const both = quiet.replace('</p>', ` &middot; <a href="/custom-t-shirts/" style="color:#3B2F5C">Custom T-shirts from 50 pieces</a></p>`);
/* ---- /custom-t-shirts/ (r208, 29 Dec 2026, Faheem): custom orders from 50 pieces. The same steps, form and event as above. ---- */
const C = {
  SLUG: 'custom-t-shirts',
  title: 'Custom T-Shirts Dubai & UAE for Teams, from 50 Pieces',
  desc: 'Custom t-shirts, polos and hoodies for teams, runs and events in the UAE. We design them with you, printed or embroidered. From 50 pieces, in about 3 weeks.',
  h1: 'Custom T-shirts for your team, from 50 pieces',
  first: 'We design and make custom T-shirts, polos and hoodies, personalised with your logo or artwork, for companies, clubs and events in the UAE, from 50 pieces. They are ready to send 3 weeks after you confirm the order. We do not print single shirts.'
};
const C_FAQS = [
  ['What is the minimum order?', '50 pieces for your own design. For fewer, you can choose pieces from stock, from 10 pieces.'],
  ['How long does it take?', 'Your order is ready to send 3 weeks after you confirm it: design and sizes approved, and payment made as agreed in the quote.'],
  ['Can you use our logo?', 'Yes. Send us your logo and we place it in the design with you. You approve the artwork before we make anything.'],
  ['What sizes do you make?', 'S to XL. Tell us how many of each size you need, and we confirm them in the quote. Custom pieces are made for you, so we only replace them if something is wrong with them.'],
  ['How much does it cost?', 'Priced for your order. We send a written quote first.'],
  ['Do you do T-shirt printing for companies in Dubai?', 'Yes, as part of a full order. We design, make and print the T-shirts for you, from 50 pieces, and deliver anywhere in the UAE. We do not print single shirts.']   /* r216 */
];
const C_CSS = `<style>
html body.ls-page main .cg-first{margin:18px auto 0;font:500 var(--h-lead)/1.6 Archivo,SB Fallback,system-ui,sans-serif;color:var(--h-ink)}
.cg-four{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}@media(max-width:599px){html body.ls-page main .cg-four h3{font-size:15px!important;letter-spacing:.02em}.cg-four .cg-card>span{padding:12px 12px 14px}}
@media(min-width:800px){.cg-four{grid-template-columns:repeat(4,minmax(0,1fr));gap:20px}}
@media(max-width:599px){html body .ho[data-ho="custom-t-shirts"]{height:470px}}
</style>`;
function customPage({ SITE, esc, HEROES, WA }) {
  const canonical = `${SITE}/${C.SLUG}/`;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: C.h1, description: C.desc, url: canonical },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: C.h1, item: canonical }] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: C_FAQS.map(q => ({ '@type': 'Question', name: q[0], acceptedAnswer: { '@type': 'Answer', text: q[1] } })) }
  ];
  const card = (href, img, alt, h, use) => `<a class="cg-card" href="${href}"><img src="/assets/preorder/${img}-720.webp" srcset="/assets/preorder/${img}-480.webp 480w, /assets/preorder/${img}-720.webp 720w" sizes="(min-width:800px) 260px, 50vw" width="720" height="900" alt="${esc(alt)}" loading="lazy" decoding="async"><span><h3>${h}</h3><span class="cg-p">${use}</span></span></a>`;
  const bodyHtml = `${CSS.split('data-ho="corporate-gifts"').join(`data-ho="${C.SLUG}"`)}${C_CSS}${HEROES.house(C.SLUG, { h1: esc(C.h1), crumbs: `<a href="/">Home</a> &rsaquo; <span>${esc(C.h1)}</span>`, free: false, photo: true,
    after: `<div class="cg-btns"><a class="cg-b" href="#quote">Get a quote</a><a class="cg-b cg-o" href="${WA}" target="_blank" rel="noopener" data-track="company_quote_open">Message us on WhatsApp</a></div>` })}
  <main>
    <p class="cg-first">${esc(C.first)}</p>
    <section class="cg"><h2>What we can make</h2><div class="cg-four">
      ${card('/t-shirts/', 'pm-khor-fakkan-bay-tee-super-oversized-02-back', 'Model wearing the Khor Fakkan Bay Tee, the bay printed across the back', 'T-shirts', 'Cotton, for team days and events.')}
      ${card('/polos/', 'pm-the-sahel-polo-01-front', 'Model wearing the Sahel Polo in Black, front view', 'Polos', 'Cotton piqu&eacute;, for the office and client days.')}
      ${card('/hoodies/', 'pm-ras-al-khor-hoodie-02-back', 'Model wearing the Ras Al Khor Hoodie, flamingos printed on the lower back', 'Hoodies', 'Cotton fleece, for winter trips and evenings.')}
      ${card('/activewear/', 'pm2-sahra-trail-kit-01-lunge', 'Runner stretching in the Sahra Trail Tee and 2-in-1 Short', 'Running tees', 'A light, stretchy knit, for clubs and race days.')}
    </div><p class="cg-note">The photos show pieces from our own range.</p></section>
    <div class="cg cg-two">
      <section class="cg-box"><h2>T-shirt printing</h2><p class="cg-p">We print the artwork straight into the cotton, so it moves with the cloth. It suits large designs and many colours, such as a full back. On running tees, the pattern is dyed into the fabric rather than printed on top.</p></section>
      <section class="cg-box"><h2>Embroidery</h2><p class="cg-p">We stitch the design in thread, so it sits slightly raised on the cloth. It suits a logo on the chest, and it is what we use on our own polos.</p></section>
    </div>
    <p class="cg cg-note cg-few">Need fewer than 50? <a href="/${SLUG}/">Choose from stock, from 10 pieces, with 10% off each piece.</a></p>
    ${HOW}
    <section class="cg cg-n" id="quote"><h2>Get a quote</h2>
      ${form(esc, 'custom')}</section>
    <section class="faq"><h2>Questions</h2>${C_FAQS.map(q => `<details><summary>${esc(q[0])}</summary><p>${esc(q[1])}</p></details>`).join('')}</section>
    <p class="cg-end">Designed in the UAE. Made in Pakistan.</p>
    <nav class="catnav" aria-label="Related"><a href="/${SLUG}/"><b>Company orders</b></a><a href="/t-shirts/"><b>T-shirts</b></a><a href="/polos/"><b>Polos</b></a><a href="/hoodies/"><b>Hoodies</b></a></nav>
  </main>
  <script src="/assets/sahra-quote.js" defer></script>`;
  return { title: C.title, desc: C.desc, canonical, jsonld, bodyHtml, image: `${SITE}/shirts/alquaa-dune-back.jpg`, bodyClass: 'buy-page ls-page' };
}
module.exports = { SLUG, T, FAQS, C, C_FAQS, both, customPage, page, prices, onePrice, company, gifts, quiet };
