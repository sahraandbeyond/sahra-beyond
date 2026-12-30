/* ------------------------------------------------------------------------
   Photo heroes for the category, guide and shop pages (23 Oct 2026, Faheem:
   "This banner and all the others without hero banners look really basic.
   There need to be appropriate photo realistic graphics... Each banner needs a
   full professional overhaul!"). Every page that used the plain gradient
   .loc-hero gets a full-bleed photograph from the brand's own library: Faheem's
   product shoots (shirts/hero-*), the place-guide covers (uploads/) and the
   cinematic plates already used on the homepage and /trail/ (journey/plates,
   assets/trail). No mock-ups are used as heroes.
   shell() in build.js calls apply(); the images are resized by
   tools/make-heroes.py into assets/heroes/<key>-1920.webp and -960.webp.
   [source, object-position on desktop, object-position on phones, kicker, layout]
   layout 'split': portrait sources sit in the right 58% on desktop and fade into a dark ground
   ------------------------------------------------------------------------ */
const HERO = {
  'accessories':              ['shirts/tote-band.jpg', '55% 45%', '64% 45%', 'Shop · Accessories'],
  'activewear':               ['assets/trail/hajar-dawn-d.webp', '50% 62%', '46% 60%', 'Sahra Trail · Activewear'],
  'best-beaches':             ['uploads/places/khor-fakkan-beach.jpg', '50% 60%', '35% 60%', 'Guide · Beaches'],
  'camping':                  ['uploads/places/zakher-lake.jpg', '50% 55%', '50% 55%', 'Guide · Camping'],
  'camping-near-dubai':       ['uploads/places/love-lake.jpg', '50% 55%', '40% 55%', 'Guide · Camping'],
  'contact':                  ['shirts/hero-trust.webp', '50% 35%', '70% 35%', 'Sahra & Beyond'],
  'desert-camping-beginners': ['uploads/sahra_and_beyond_widedunes_dji_0457_t24.5s.jpg', '50% 55%', '60% 55%', 'Guide · Desert camping'],
  'desert-safari':            ['uploads/places/big-red.jpg', '50% 60%', '55% 60%', 'Guide · Desert'],
  'desert-t-shirts':          ['uploads/places/moreeb-dune.jpg', '50% 55%', '55% 55%', 'Shop · Desert t-shirts'],
  'fabric':                   ['shirts/hero-fabric.webp', '50% 45%', '48% 45%', 'How we make them'],
  'family-friendly-outdoors': ['uploads/places/al-rafisah-dam.jpg', '50% 55%', '40% 55%', 'Guide · Family days out'],
  'fujairah-beaches':         ['uploads/places/dibba.jpg', '50% 55%', '70% 55%', 'Guide · Fujairah coast'],
  'gifts':                    ['shirts/hero-fits.webp', '50% 35%', '62% 35%', 'Shop · Gifts'],
  /* r185 (8 Dec 2026): the new apparel-search pages */
  'hiking-t-shirts':          ['uploads/places/hajar-mountains.jpg', '50% 50%', '45% 50%', 'Shop · Hiking t-shirts'],
  'embroidered-t-shirts':     ['shirts/emptyquarter-model-sunset.jpg', '50% 40%', '50% 40%', 'Shop · Embroidered', 'split'],
  'matching-t-shirts':        ['shirts/hero-fits.webp', '50% 35%', '62% 35%', 'Shop · Any two for AED 359'],
  'christmas-gifts':          ['journey/plates/alquaa-night.webp', '50% 45%', '35% 45%', 'New Year · Gifts'],   /* 7 Dec 2026 */
  'hatta-guide':              ['uploads/places/hatta.jpg', '50% 50%', '45% 50%', 'Guide · Hatta'],
  'hiking':                   ['uploads/places/hajar-mountains.jpg', '50% 50%', '45% 50%', 'Guide · Hiking'],
  'hoodies':                  ['uploads/places/ras-al-khor.jpg', '50% 55%', '50% 55%', 'Sahel · Hoodies'],
  'journal':                  ['uploads/places/liwa.jpg', '50% 55%', '50% 55%', 'Journal'],
  'men':                      ['shirts/alquaa-model-dusk.jpg', '50% 30%', '50% 22%', 'Shop · Men', 'split'],
  'women':                    ['shirts/hajar-lake-back-her.jpg', '50% 40%', '50% 30%', 'Shop · Women', 'split'],
  'under-150':                ['shirts/emptyquarter-model-sunset.jpg', '50% 40%', '50% 40%', 'Shop by price', 'split'],
  'mountain-escapes':         ['uploads/places/jebel-jais.jpg', '50% 50%', '45% 50%', 'Guide · Mountains'],
  'mountain-t-shirts':        ['journey/plates/wadi-naqab.webp', '50% 45%', '50% 45%', 'Shop · Mountain t-shirts'],
  'national-day':             ['journey/plates/liwa-sunset.webp', '50% 55%', '50% 55%', 'Eid Al Etihad · 2 December'],
  'outdoor-things-to-do':     ['uploads/places/jebel-hafeet.jpg', '50% 55%', '60% 55%', 'Guide · Outdoors'],
  'polos':                    ['shirts/polo-dune-sunset.jpg', '50% 52%', '60% 50%', 'Shop · Polos', 'split'],
  'secluded-camping':         ['uploads/places/empty-quarter.jpg', '50% 55%', '50% 55%', 'Guide · Camping'],
  'shop':                     ['shirts/hero-print.webp', '50% 45%', '42% 45%', 'Shop · All pieces'],   /* used by the /shop/ hero (shop-preview.html), not apply() */
  'size-guide':               ['shirts/hero-making.webp', '50% 35%', '42% 35%', 'Size and fit'],
  'snorkeling':               ['uploads/unsorted-no-geotag_01.webp', '50% 45%', '50% 45%', 'Guide · Snorkelling'],
  'stargazing':               ['journey/plates/alquaa-night.webp', '50% 45%', '35% 45%', 'Guide · Stargazing'],
  't-shirts/oversized':       ['shirts/hero-places.webp', '50% 35%', '72% 35%', 'Shop · Oversized fit'],
  't-shirts/regular':         ['shirts/hero-cloth.webp', '50% 40%', '68% 40%', 'Shop · Regular fit'],
  'wadis':                    ['uploads/places/wadi-wurayah.jpg', '50% 55%', '45% 55%', 'Guide · Wadis']
};
let SIZES = {}; try { SIZES = require('./assets/heroes/sizes.json'); } catch (e) {}
const key = slug => slug.replace(/\//g, '-');
const CSS = `
html body .loc-hero.lh-ph.lh-ph{background:#111A1F!important;min-height:clamp(420px,58vh,620px);display:flex;flex-direction:column;justify-content:flex-end;padding:clamp(28px,4vw,48px) clamp(16px,5vw,48px) clamp(34px,5vw,64px)!important;animation:none!important}
html body .loc-hero.lh-ph.lh-ph::before{display:none!important}
html body .loc-hero.lh-ph.lh-ph::after{background:linear-gradient(180deg,rgba(17,26,31,.40) 0%,rgba(17,26,31,.06) 20%,rgba(17,26,31,.30) 44%,rgba(17,26,31,.70) 70%,rgba(17,26,31,.88) 100%),linear-gradient(90deg,rgba(17,26,31,.55) 0%,rgba(17,26,31,.18) 50%,rgba(17,26,31,0) 75%)!important;z-index:1}
html body .loc-hero.lh-ph.lh-ph .lh-img{position:absolute;inset:0;width:100%;height:100%;max-width:none;object-fit:cover;object-position:var(--lh-pos,50% 50%);z-index:0;transform:scale(1.02);animation:lhIn 1.6s cubic-bezier(.2,.7,.2,1) both}
@keyframes lhIn{from{transform:scale(1.07);opacity:.6}to{transform:scale(1.02);opacity:1}}
html body .loc-hero.lh-ph.lh-ph .dune-far,html body .loc-hero.lh-ph.lh-ph .dune-near,html body .loc-hero.lh-ph.lh-ph .glow,html body .loc-hero.lh-ph.lh-ph .loc-emoji{display:none!important}
html body .loc-hero.lh-ph.lh-ph .grain{opacity:.08}
html body .loc-hero.lh-ph.lh-ph .loc-hero-inner{position:relative;z-index:3;width:100%;max-width:820px;margin:0 auto;padding:0 clamp(0px,2.2vw,32px);text-align:left}
html body .loc-hero.lh-ph.lh-ph .crumbs{margin-bottom:18px}
html body .loc-hero.lh-ph.lh-ph .lh-k{display:block;font:700 12px/1.4 SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.18em;text-transform:uppercase;color:#CFDAD5;margin:0 0 12px;text-shadow:0 1px 12px rgba(0,0,0,.7)}
html body .loc-hero.lh-ph.lh-ph h1{font-size:clamp(40px,6.4vw,84px)!important;line-height:1.02!important;letter-spacing:-.01em;max-width:18ch;text-wrap:balance;margin:0 0 14px!important;text-shadow:0 2px 28px rgba(0,0,0,.45)}
html body .loc-hero.lh-ph.lh-ph h1::after{margin-top:18px;width:64px}
html body .loc-hero.lh-ph.lh-ph .lede{font-size:clamp(17px,1.6vw,21px)!important;line-height:1.5;max-width:52ch;margin:0!important;color:rgba(255,255,255,.95)}
@media(min-width:821px){
  html body .loc-hero.lh-ph.lh-ph{padding-bottom:clamp(96px,9vw,120px)!important}
  html body .loc-hero.lh-ph.lh-ph+main{margin-top:-64px;position:relative;z-index:4}
}
@media(min-width:821px){
  html body .loc-hero.lh-ph.lh-ph.lh-split{background:#111A1F!important}
  html body .loc-hero.lh-ph.lh-ph.lh-split .lh-img{left:auto;right:0;width:60%;-webkit-mask-image:linear-gradient(90deg,transparent 0,#000 38%);mask-image:linear-gradient(90deg,transparent 0,#000 38%)}
  html body .loc-hero.lh-ph.lh-ph.lh-split::after{background:linear-gradient(180deg,rgba(17,26,31,.25) 0%,rgba(17,26,31,0) 30%,rgba(17,26,31,0) 60%,rgba(17,26,31,.55) 100%)!important}
}
@media(max-width:700px){
  html body .loc-hero.lh-ph.lh-ph .crumbs{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  html body .loc-hero.lh-ph.lh-ph{min-height:max(460px,68svh);padding:20px 16px 30px!important}
  html body .loc-hero.lh-ph.lh-ph .loc-hero-inner{padding:0}
  html body .loc-hero.lh-ph.lh-ph .lh-img{object-position:var(--lh-pos-m,50% 50%)}
  html body .loc-hero.lh-ph.lh-ph h1{font-size:clamp(36px,10.5vw,48px)!important;max-width:none}
  html body .loc-hero.lh-ph.lh-ph .crumbs{margin-bottom:12px}
}
@media(prefers-reduced-motion:reduce){html body .loc-hero.lh-ph.lh-ph .lh-img{animation:none}}
`;
/* turn the plain gradient hero into the photo hero for pages in HERO */
function apply(slug, bodyHtml) {
  const h = HERO[slug]; if (!h || !/<section class="loc-hero"/.test(bodyHtml)) return bodyHtml;
  const k = key(slug);
  const W = SIZES[k] || [1920, 960];
  const img = `<img class="lh-img" src="/assets/heroes/${k}-1920.webp" srcset="/assets/heroes/${k}-960.webp ${W[1]}w, /assets/heroes/${k}-1920.webp ${W[0]}w" sizes="100vw" alt="" fetchpriority="high" decoding="async">`;
  const plain = PLAIN.includes(slug);
  return bodyHtml.replace(/<section class="loc-hero"( style="[^"]*")?>/, (m, st) => {
    const style = (st ? st.slice(8, -1) + ';' : '') + `--lh-pos:${h[1]};--lh-pos-m:${h[2]}`;
    return `${plain ? '<style media="(min-width:600px)">' : '<style>'}${CSS}</style>${plain ? EM_HEAD : ''}<section class="loc-hero lh-ph${h[4] === 'split' ? ' lh-split' : ''}${plain ? ' lh-em' : ''}" style="${style}">${plain ? `<picture><source media="(max-width:599px)" srcset="${NO_IMG}">${img}</picture>` : img}`;
  }).replace(/(<h1[^>]*>)([^<]*)<\/h1>/, (m, o, t) => o + t.replace(/\bT-Shirts\b/g, '<span style="white-space:nowrap">T-Shirts</span>') + '</h1>')
    .replace(/(<section class="loc-hero lh-ph[^"]*"[^>]*>(?:(?!<\/section>)[\s\S])*?)(<h1[ >])/, `$1<span class="lh-k">${h[3].replace(/&/g, '&amp;')}</span>$2`);
}

/* ------------------------------------------------------------------------
   THE HOUSE OPENER (Stage 3, 10 Nov 2026; Faheem: "Execute stage 3", after the audit decision "one house look on
   every landing page"). Every listing page opens the same way: a real model photo of a piece sold on that page,
   with the kicker and the title, on a dark ground at every width (his choices: "Photo full width, words over it"
   for phones, "Dark photo, words over it" for desktop). From 600px the one-line description and the breadcrumb join. Photos and crops: content/openers.json, tools/make-open.py.
   The place guides keep the photo hero above: they are reading pages, not shop pages.
   ------------------------------------------------------------------------ */
const fs = require('fs'), path = require('path');
let OPEN = {}; try { OPEN = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'openers.json'), 'utf8')); delete OPEN._; } catch (e) {}
const HOUSE_CSS = `<style>
.ho{position:relative;display:block;overflow:hidden;background:#111A1F;color:#E9ECE6;height:min(104vw,460px)}
.ho picture{position:absolute;inset:0;display:block}
.ho img{position:absolute;inset:0;width:100%;height:100%;max-width:none;object-fit:cover;object-position:var(--ho-m,50% 30%)}
.ho::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(to top,rgba(17,26,31,.86) 0,rgba(17,26,31,.7) 22%,rgba(17,26,31,.48) 38%,rgba(17,26,31,.16) 50%,rgba(17,26,31,0) 60%)}
.ho.ho-top::after{background:linear-gradient(to bottom,rgba(17,26,31,.72) 0,rgba(17,26,31,.5) 26%,rgba(17,26,31,0) 50%)}
.ho-t{position:absolute;left:0;right:0;bottom:0;z-index:1;padding:0 16px 18px}
.ho-top .ho-t{top:0;bottom:auto;padding:18px 16px 0}
html body .ho .ho-k{display:block;margin:0 0 8px;font:400 11px/1.5 SB Label,SB Fallback,system-ui,sans-serif!important;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.2em!important;text-transform:uppercase;color:#E9ECE6;text-shadow:0 1px 8px rgba(17,26,31,.75)}
html body .ho h1{margin:0;padding:0;max-width:17ch;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:500;font-size:clamp(26px,7.4vw,32px)!important;line-height:1.08!important;letter-spacing:.2px;color:#FFFFFF;text-wrap:balance;text-shadow:0 1px 18px rgba(17,26,31,.6)}
html body .ho h1::after{display:none}
.ho h1 .nw{white-space:nowrap}
/* a range mark beside the kicker (Sahra Trail's Two Ridges): small, in the kicker's own colour */
.ho-k .ho-mk{display:inline-block;width:2em;height:1.78em;margin-inline-end:.7em;vertical-align:-.5em;fill:currentColor}
html body .ho .ho-d{display:none;margin:0;font:400 16px/1.5 Archivo,SB Fallback,system-ui,sans-serif;color:#E9ECE6;max-width:40ch}
html body .ho .ho-c{display:none;margin:0 0 14px;font:400 13px/1.5 Archivo,SB Fallback,system-ui,sans-serif;color:#E9ECE6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html body .ho .ho-c a{color:#E9ECE6;text-decoration:none}
html body .ho .ho-c a:hover{text-decoration:underline}
/* Arabic sets wider: full-width lines keep the words in their band, clear of the model */
@media(max-width:599px){html[dir="rtl"] body .ho h1{max-width:none;font-size:clamp(23px,6.6vw,28px)!important;line-height:1.25!important}}
/* From 600px (Faheem, 10 Nov 2026, shown both: "Dark photo, words over it"): the opener stays dark and full width. The
   photo sits in the right-hand part and fades into the dark ground, and the words sit over the ground on the left,
   so they never cross the model. The one-line description and the breadcrumb join here. */
@media(min-width:600px){
  .ho{height:clamp(360px,50vh,480px);background:#111A1F}
  .ho picture{inset-block:0;inset-inline:auto 0;width:62%;-webkit-mask-image:linear-gradient(90deg,transparent 0,#000 42%);mask-image:linear-gradient(90deg,transparent 0,#000 42%)}
  html[dir="rtl"] .ho picture{-webkit-mask-image:linear-gradient(270deg,transparent 0,#000 42%);mask-image:linear-gradient(270deg,transparent 0,#000 42%)}
  .ho img{object-position:var(--ho-d,50% 40%)}
  .ho::after,.ho.ho-top::after{background:linear-gradient(180deg,rgba(17,26,31,.22) 0,rgba(17,26,31,0) 30%,rgba(17,26,31,0) 62%,rgba(17,26,31,.45) 100%)}
  /* the words start on the same line as the product grid below (a 1240px column with a 16px gutter) */
  .ho-t,.ho-top .ho-t{top:auto;bottom:0;padding:0 32px clamp(28px,5vh,46px);padding-inline:max(32px,calc((100vw - 1208px)/2)) 32px}
  html body .ho .ho-k{margin-bottom:12px}
  html body .ho h1{max-width:18ch;font-size:clamp(34px,3.6vw,56px)!important;line-height:1.04!important;margin-bottom:12px;text-shadow:0 2px 26px rgba(17,26,31,.5)}
  html[dir="rtl"] body .ho h1{line-height:1.2!important}
  html body .ho .ho-d{display:block;max-width:44ch;font-size:clamp(16px,1.3vw,18px);color:rgba(255,255,255,.94);text-shadow:0 1px 12px rgba(17,26,31,.5)}
  html body .ho .ho-c{display:block;max-width:50%;color:rgba(255,255,255,.82);text-shadow:0 1px 10px rgba(17,26,31,.5)}
  html body .ho .ho-c a{color:rgba(255,255,255,.82)}
  html body .ho .ho-c a:hover{color:#FFFFFF}
}
/* r218 (30 Dec 2026, Faheem; replaces the 10 Nov photo opener on phones): a page with a product grid opens with its H1 on the
   plain ground, about 20px, and the products straight after it. The intro text, the /shop/ line, the tote and credit strip
   and the gift card box go below the grid (LOW_JS). They stay hidden until moved, so nothing jumps. */
@media(max-width:599px){
  html body .ho.ho-p{height:auto;min-height:0;overflow:visible;background:none;color:#111A1F}
  html body .ho.ho-p picture,html body .ho.ho-p::after,html body .ho.ho-p .ho-k,html body .ho.ho-p .ho-d{display:none}
  html body .ho.ho-p .ho-t{position:static;padding:14px 16px 10px}
  html body .ho.ho-p h1{max-width:none;font-size:20px!important;line-height:1.25!important;color:#111A1F;text-shadow:none}
  .ho-p~.ho-u:not(.is-low),.ho-p~.ho-free:not(.is-low),.ho-p~main .gcard:not(.is-low){display:none}
  .ho-d.is-low{margin:0;padding:18px 16px;font:500 17px/1.6 Archivo,SB Fallback,system-ui,sans-serif;color:#111A1F}
  .sx-main .is-low:not(.ho-free){padding-inline:0}
  .ho-free.is-low{margin:14px 0;border:0}
}
</style>`;
/* phones: the opener's texts move to just below the first product grid, and back if the screen grows past 599px */
const LOW_JS = `<noscript><style>.ho-p~.ho-u,.ho-p~.ho-free,.ho-p~main .gcard{display:block!important}</style></noscript><script>(function(){var q=window.matchMedia&&matchMedia('(max-width:599px)');if(!q)return;var L;
function go(){if(!L)L=[].map.call(document.querySelectorAll('.ho[data-ho="shop"] .ho-d,.ho-p~.ho-u,.ho-p~.ho-free,.ho-p~main .gcard,.lh-em .lede,.lh-em~main .gcard,.lh-em~main .pcta-head'),function(e){var c=document.createComment('');e.parentNode.insertBefore(c,e);return[e,c]});
var g=document.querySelector('main .pcards'),at=g&&(g.closest('.nb')||g);
L.forEach(function(x){var on=q.matches&&at;x[0].classList.toggle('is-low',!!on);if(on){at.parentNode.insertBefore(x[0],at.nextSibling);at=x[0]}else x[1].parentNode.insertBefore(x[0],x[1])})}
document.addEventListener('DOMContentLoaded',go);if(q.addEventListener)q.addEventListener('change',function(){if(document.readyState!=='loading')go()})})()</script>`;
/* r218 (30 Dec 2026, Faheem): the five emirate shopping pages keep their dark band from 600px; phones get the same plain opener
   as the pages above, and the line under the H1 moves below the products (LOW_JS). The breadcrumb stays, small. */
const EM_HEAD = `<style>html body .loc-hero.lh-em h1 .nw{all:unset!important}
@media(max-width:599px){
  html body.buy-page .loc-hero.lh-em{padding:8px 16px 10px!important;min-height:0;overflow:visible;background:none!important;color:#111A1F}
  html body .loc-hero.lh-em::before,html body .loc-hero.lh-em::after,html body .loc-hero.lh-em h1::after,.lh-em>:not(.loc-hero-inner),html body.buy-page .lh-em .loc-emoji,.lh-em .lh-k{display:none!important}
  html body.buy-page .loc-hero.lh-em .crumbs,html body.buy-page .loc-hero.lh-em .crumbs a,html body.buy-page .loc-hero.lh-em .crumbs span{display:inline;min-height:0;padding:0;font-size:13px!important;color:#444F52!important;text-shadow:none}
  html body.buy-page .loc-hero.lh-em .crumbs{display:block;margin:0 0 4px;padding:0!important;font-size:13px!important;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  html body.buy-page .loc-hero.lh-em h1{margin:0;max-width:none;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;font-size-adjust:.44;font-weight:500;text-transform:uppercase;letter-spacing:.2px;font-size:20px!important;line-height:1.25!important;color:#111A1F;text-shadow:none;text-wrap:balance}
  html body .loc-hero.lh-em h1 .nw{white-space:nowrap!important}
  html body.buy-page .loc-hero.lh-em h1 span{font:inherit!important;letter-spacing:inherit}   /* the Arabic font rule set the first word lighter */
  html body.buy-page .loc-hero.lh-em.lh-em h1.h1-long{font-size:20px!important}   /* its own rule sizes a long word for the photo hero */
  .lh-em~main>.gift-chips{padding-inline:0}
  .lh-em .lede,.lh-em~main :is(.gcard,.pcta-head):not(.is-low){display:none}
  html body.buy-page .lede.is-low{margin:0;padding:18px 0;max-width:none;font:500 17px/1.6 Archivo,SB Fallback,system-ui,sans-serif!important;color:#111A1F;text-shadow:none}
}</style><noscript><style>.lh-em .lede{display:block!important;color:#111A1F!important;text-shadow:none!important}.lh-em~main :is(.gcard,.pcta-head){display:block!important}</style></noscript>${LOW_JS}`;
/* r219 (30 Dec 2026, Faheem): the last four shopping pages with the photo hero above open the same way on phones. From 600px the
   photo hero stays as it was: its own styles, and its photo, are left out below that width. */
const PLAIN = ['embroidered-t-shirts', 'hiking-t-shirts', 'matching-t-shirts', 'christmas-gifts'];
const NO_IMG = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const escA = s => String(s).replace(/&(?![a-z]+;|#\d+;)/gi, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/* r190 (9 Dec 2026, Faheem: "shouldn't we have something on our site saying tote and store credit come free to keep people
   from being surprised"; chose the listing pages among others): one slim line under every listing opener. Sahra Trail
   listings name the Trailhead Bag, which replaces the tote on Trail orders (21 Nov 2026). */
const FREE_CSS = '<style>.ho-free{margin:0;padding:11px 16px;text-align:center;font:400 14px/1.45 Archivo,SB Fallback,system-ui,sans-serif;color:#111A1F;background:#CFDAD5;border-bottom:1px solid rgba(17,26,31,.08)}.ho-free a{color:inherit;text-decoration:underline;text-underline-offset:3px}</style>';
function freeStrip(slug) {
  const trail = slug === 'trail' || slug === 'activewear';
  const bag = '<a href="/products/trailhead-bag/">Trailhead Bag</a>';
  /* r220 (30 Dec 2026, Faheem): an order that includes Sahra Trail gets the Trailhead Bag in place of the tote, so the other listings name both, as the delivery section does */
  return `${trail ? FREE_CSS : FREE_CSS.replace('</style>', '@media(min-width:600px){.ho-free{text-wrap:balance}}</style>')}<p class="ho-free">${trail ? `Every Sahra Trail order comes with a free ${bag}` : `Your order comes with a free <a href="/tote/">Sahra Tote</a>, or the ${bag} if it includes Sahra Trail,`} and AED 30 credit for your next order (AED 50 when you spend AED 359 or more).</p>`;
}
/* the opener for one page: h1 is HTML, line and crumbs are optional HTML */
/* kickerHtml: a kicker with markup of its own (the Two Ridges range mark beside "Sahra Trail") */
/* photo: true keeps the photo opener on phones, for a page with no product grid (/corporate-gifts/, /custom-t-shirts/) */
/* after: HTML under the line; free: false leaves out the free-tote strip (r206, /corporate-gifts/) */
function house(slug, { h1, line = '', crumbs = '', id = 'hoH', kickerHtml = '', after = '', under = '', free = true, photo = false }) {
  const o = OPEN[slug]; if (!o) return '';
  const k = key(slug);
  return `${HOUSE_CSS}
  <section class="ho${photo ? '' : ' ho-p'}${o.words === 'top' ? ' ho-top' : ''}" aria-labelledby="${id}" data-ho="${slug}" style="--ho-m:${o.mpos || '50% 30%'};--ho-d:${o.dpos || '50% 40%'}">
    <picture><source media="(max-width:599px)" srcset="${photo ? `/assets/open/${k}-m-780.webp` : NO_IMG}" width="780" height="936"><img src="/assets/open/${k}-720.webp" srcset="/assets/open/${k}-720.webp 720w, /assets/open/${k}-1076.webp 1076w" sizes="(min-width:600px) 62vw, 100vw" width="1076" height="1345" alt="${escA(o.alt)}" fetchpriority="high" decoding="async"></picture>
    <div class="ho-t">${crumbs ? `<nav class="ho-c" aria-label="Breadcrumb">${crumbs}</nav>` : ''}<p class="ho-k">${kickerHtml || escA(o.kicker)}</p><h1 id="${id}">${h1}</h1>${line ? `<p class="ho-d">${line}</p>` : ''}${after}</div>
  </section>
  ${under}${free ? freeStrip(slug) : ''}${photo ? '' : LOW_JS}`;
}
/* a listing page built with the old .loc-hero block: lift its breadcrumb, title and line into the house opener */
function applyHouse(slug, bodyHtml) {
  const m = /<section class="loc-hero[^"]*"[^>]*>[\s\S]*?<\/section>/.exec(bodyHtml); if (!m) return bodyHtml;
  const sec = m[0];
  const h1 = (/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(sec) || [])[1]; if (!h1) return bodyHtml;
  const crumbs = (/<nav class="crumbs"[^>]*>([\s\S]*?)<\/nav>/.exec(sec) || [])[1] || '';
  const line = (/<p class="lede"[^>]*>([\s\S]*?)<\/p>/.exec(sec) || [])[1] || '';
  /* r208: text between <!--under--> marks sits directly under the opener, before the free-tote strip */
  const u = /<!--under-->([\s\S]*?)<!--\/under-->/.exec(bodyHtml); if (u) bodyHtml = bodyHtml.replace(u[0], '');
  return bodyHtml.replace(sec, () => house(slug, { under: u ? u[1] : '', h1: /</.test(h1) ? h1 : h1.replace(/\bT-Shirts\b/g, '<span style="white-space:nowrap">T-Shirts</span>'), line, crumbs }));
}
const applyOld = apply;
/* r218: with no photo above them on phones, the first two product photos are the first thing to paint, so they do not wait */
const eager = h => { const i = /class="(ho ho-p|loc-hero (lh-ph (lh-split )?)?lh-em)/.test(h) ? h.indexOf('class="pcards') : -1; if (i < 0) return h; let n = 0;
  return h.slice(0, i) + h.slice(i).replace(/<article class="pcard[\s\S]*?<\/article>/g, a => n++ < 2 ? a.replace('loading="lazy"', 'loading="eager" fetchpriority="high"') : a); };
module.exports = { eager, PLAIN, EM_HEAD, HERO, OPEN, apply: (slug, bodyHtml) => OPEN[slug] ? applyHouse(slug, bodyHtml) : applyOld(slug, bodyHtml), house, key };

