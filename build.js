/* Sahra & Beyond — static SEO page generator.
   Reads content/*.json and writes pre-rendered, indexable pages:
   - /locations/<slug>/index.html  (one per location)
   - /camping/, /secluded-camping/, /snorkeling/, /stargazing/  (keyword landing pages)
   - sitemap.xml
   Runs at deploy time on Vercel (build command), so pages stay in sync with the CMS. */
const fs = require('fs');
/* 18 Nov 2026 (persona audit, "Honest stock, no flicker"): refresh content/stock.json before anything is built, so the
   product pages carry the sizes on sale now (specimen.js). SB_NO_STOCK=1 skips it (tests that must not touch the network). */
if (!process.env.SB_NO_STOCK) { try { require('child_process').execSync('node stock-snapshot.js', { cwd: __dirname, stdio: 'inherit', timeout: 30000 }); } catch (e) { console.log('  ! stock snapshot did not run: ' + e.message); } }
const VB = require('./video-band.js');
const RV = require('./reviews-render.js');
const path = require('path');
const buildProducts = require('./build-products');

const ROOT = __dirname;
const SITE = 'https://www.sahraandbeyond.ae';
/* 11.11 sale (r99, 3 Nov 2026): take any earlier sale markup off every page before anything reads them;
   the sale is added back after the Arabic mirror, while it runs (sale.js). */
const SALE = require('./sale.js');
SALE.stripAll(ROOT);

// Clean previously-generated output so deleted locations don't leave orphan pages
['locations', '_drafts', 'about', 'shop', 'places', 'camping', 'secluded-camping', 'snorkeling', 'stargazing', 'camping-near-dubai', 'wadis', 'desert-camping-beginners', 'mountain-escapes', 'hatta-guide', 'best-beaches', 'desert-safari', 'family-friendly-outdoors', 'outdoor-things-to-do', 'hiking', 'fujairah-beaches', 'feed', 'q'].forEach(d => { try { fs.rmSync(path.join(ROOT, d), { recursive: true, force: true }); } catch (e) {} });

/* Brand line system (Faheem, 19 Oct 2026, round 6 System A, go live now):
   house line under the wordmark (header and footer), campaign line for the home hero,
   descriptor for meta and collection pages. Never stack house under campaign; no
   quantity in any line; no Arabic version until an Emirati reader approves one. */
const TAGLINE = 'Designed in the UAE for everyone who loves it.';
const CAMPAIGN = 'Wear a place, not a logo';   /* 10 Nov 2026 (Faheem, asked which is the one lead tagline: "Wear a place, not a logo"). Until then: 'Wear what you love about the UAE' (19 Oct). */
const DESCRIPTOR = 'Premium tees, polos and hoodies.';
const HOUSE_CSS = `.logo .sb-house,.brand .sb-house{display:none}
@media(min-width:1280px){.logo .sb-house,.brand .sb-house{display:block;margin:5px 0 -15px;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:8px;font-size-adjust:none;letter-spacing:.3px;text-transform:none;font-weight:400;line-height:1.2;white-space:nowrap;opacity:.82}}`;
// Pre-launch mode: the site opens on the coming-soon experience.
// Flip to true on drop day — enables /shop/, the Shop nav link and shop CTAs everywhere.
const LAUNCHED = true;
// REVEALED: the site is public and browsable but payments are not live, so every
// 'shop' link must lead somewhere browsable rather than to a working cart.
const REVEALED = false;

function readJSON(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; } }
function metaDesc(s) { s = String(s || ''); if (s.length <= 160) return s; const cut = s.slice(0, 157); return cut.slice(0, cut.lastIndexOf(' ')) + '…'; }
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
/* One contextual product link, mid-article, inside a real sentence.
   Every location page already carries the three product cards in its footer
   grid — 65 boilerplate links per page. Search engines discount sitewide
   boilerplate almost entirely; a single editorial link inside body copy is the
   one that counts, and it is also the only one a reader actually follows.
   Placed after the second paragraph so it sits in the middle of the read, not
   bolted to the end. Only rendered where the connection is honest — see
   productLink in the location JSON. There is deliberately no link on the coast
   pages, because there is no coast design. */
function withProductLink(bodyHtml, pl) {
  if (!pl || !pl.slug || !pl.sentence) return bodyHtml;
  const link = `<p class="place-buy">${pl.sentence.replace('{{link}}',
    `<a href="/products/${pl.slug}/">${esc(pl.anchor || 'see the tee')}</a>`)}</p>`;
  const parts = bodyHtml.split('</p>');
  const n = parts.length - 1;              /* number of paragraphs */
  if (n < 1) return bodyHtml + link;
  /* After para 2 normally; after para 1 on a two-paragraph body, which is what
     "mid-article" means there. Appending to the end would make it a sign-off,
     which is the banner behaviour we are avoiding. */
  const at = Math.max(1, Math.min(2, n - 1));
  return parts.slice(0, at).join('</p>') + '</p>' + link + parts.slice(at).join('</p>');
}

function paras(text) { return String(text || '').split(/\n\n+/).filter(Boolean).map(p => '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>').join(''); }
/* Intrinsic image dimensions.
   Without width/height the browser cannot reserve space before the image loads,
   so every image on the page shoves the text below it downwards as it arrives.
   Read the real pixel size straight off the file and stamp it on the tag; CSS
   still controls the displayed size, these attributes only supply the ratio. */
const _dimCache = new Map();
function imgDims(src, baseDir) {
  const clean = String(src).split('?')[0].split('#')[0];
  if (!clean || /^(https?:)?\/\//.test(clean) || clean.startsWith('data:')) return null;
  const key = (clean.startsWith('/') ? '' : (baseDir || '') + '|') + clean;
  if (_dimCache.has(key)) return _dimCache.get(key);
  let out = null;
  try {
    const fp = clean.startsWith('/')
      ? path.join(ROOT, clean.slice(1))
      : path.resolve(ROOT, baseDir || '.', clean);
    if (fs.existsSync(fp)) {
      const b = fs.readFileSync(fp);
      if (b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
        out = { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };                    // PNG
      } else if (b[0] === 0xff && b[1] === 0xd8) {                                  // JPEG
        let i = 2;
        while (i < b.length - 9) {
          if (b[i] !== 0xff) { i++; continue; }
          const m = b[i + 1];
          if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
            out = { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; break;
          }
          i += 2 + b.readUInt16BE(i + 2);
        }
      } else if (b.slice(0, 4).toString('ascii') === 'RIFF' && b.slice(8, 12).toString('ascii') === 'WEBP') {
        const t = b.slice(12, 16).toString('ascii');
        if (t === 'VP8X') out = { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
        else if (t === 'VP8 ') out = { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
        else if (t === 'VP8L') {
          const n = b.readUInt32LE(21);
          out = { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 };
        }
      }
    }
  } catch (e) { out = null; }
  _dimCache.set(key, out);
  return out;
}
function addImgDims(html, baseDir) {
  return html.replace(/<img\b([^>]*)>/g, (tag, attrs) => {
    if (/\bwidth=/.test(attrs) || /\bheight=/.test(attrs)) return tag;
    const m = attrs.match(/\bsrc="([^"]+)"/);
    if (!m) return tag;
    const d = imgDims(m[1], baseDir);
    if (!d || !d.w || !d.h) return tag;
    return `<img${attrs} width="${d.w}" height="${d.h}">`;
  });
}

function write(rel, html) { html = addImgDims(html, path.dirname(rel)); const fp = path.join(ROOT, rel); fs.mkdirSync(path.dirname(fp), { recursive: true }); fs.writeFileSync(fp, html); console.log('  ✓ ' + rel); }

const locDir = path.join(ROOT, 'content/locations');
const allLocations = (fs.existsSync(locDir) ? fs.readdirSync(locDir) : []).filter(f => f.endsWith('.json')).map(f => readJSON(path.join(locDir, f))).filter(Boolean)
  /* 27 Sep 2026: Wadi Shab (Oman) removed and 'Maleiha Desert Drive' merged into Mleiha (Faheem); both redirect in vercel.json */
  .filter(l => !l.hidden);
/* 1 Oct 2026: "draft": true holds a guide back until Faheem has his own photos and a
   real visit behind it (SEO plan rule). Drafts are left out of everything public:
   no /locations/ page, no sitemap, hub, nearby list, guide hub or feed. Draft JSON
   lives in content/drafts/ (in .vercelignore, so it is never served); a local
   preview is written to _drafts/ (gitignored, noindex) and never on Vercel. To
   publish, move the file to content/locations/ and remove "draft": true. */
const draftDir = path.join(ROOT, 'content/drafts');   /* listed in .vercelignore: never uploaded or served */
const draftLocations = (fs.existsSync(draftDir) ? fs.readdirSync(draftDir) : []).filter(f => f.endsWith('.json')).map(f => readJSON(path.join(draftDir, f))).filter(Boolean)
  .map(l => Object.assign(l, { draft: true }))
  .filter(l => !allLocations.some(x => x.id === l.id));   /* once published, a stale draft copy is ignored */
const locations = allLocations.filter(l => !l.draft);
const PLACES = require('./places-page.js');
const FG = require('./footer-guides.js');
const IG = require('./instagram-feed.js');   /* 4 Oct 2026: the Instagram posts on the site, from content/instagram.json */
const settings = readJSON(path.join(ROOT, 'content/settings.json')) || {};
/* 4 Oct 2026 (CRO panel, idea 8): a design's two fits as ONE card with a Regular |
   Oversized switch, so seven cards read as four designs. Works on the home grid
   (<a class="card">) and the product grids (<article class="pcard">). The Oversized
   card is in the HTML (and in the sitemap, as its own page); the switch only chooses
   which one is shown. Without JS the Regular card shows and its page carries the
   same switch. Build-time, so there is no layout shift. */
function pairFits(html) {
  const open = /<(a|article) class="(card|pcard)"[^>]*(?:href|data-handle)="(?:\/products\/)?([a-z-]+?)-(regular|oversized)\/?"[^>]*>/g;
  const cards = []; let m;
  while ((m = open.exec(html))) {
    const close = '</' + m[1] + '>';
    const end = html.indexOf(close, m.index);
    if (end < 0) continue;
    cards.push({ start: m.index, end: end + close.length, design: m[3], fit: m[4], tag: m[1] });
  }
  const byDesign = {};
  cards.forEach(c => { (byDesign[c.design] = byDesign[c.design] || {})[c.fit] = c; });
  /* rebuild the string from pieces, so the pair's order in the source does not matter */
  const pieces = []; let pos = 0; const done = new Set();
  cards.sort((a, b) => a.start - b.start);
  for (const c of cards) {
    const pair = byDesign[c.design];
    if (!pair.regular || !pair.oversized) continue;
    pieces.push(html.slice(pos, c.start));
    if (!done.has(c.design)) {
      done.add(c.design);
      const regHtml = html.slice(pair.regular.start, pair.regular.end), ovHtml = html.slice(pair.oversized.start, pair.oversized.end);
      pieces.push(`<div class="fitpair" data-fit="regular" data-design="${c.design}"><div class="fitpair-sw" role="group" aria-label="Fit"><button type="button" class="on" data-fit="regular" aria-pressed="true">Regular</button><button type="button" data-fit="oversized" aria-pressed="false">Oversized</button></div>${regHtml}${ovHtml}</div>`);
    }
    pos = c.end;
  }
  pieces.push(html.slice(pos));
  return pieces.join('');
}
const FITPAIR_CSS = `.fitpair{position:relative;display:flex;flex-direction:column}.fitpair>.card,.fitpair>.pcard{flex:1}
.fitpair[data-fit="regular"]>[href*="-oversized/"],.fitpair[data-fit="regular"]>[data-handle$="-oversized"],.fitpair[data-fit="oversized"]>[href*="-regular/"],.fitpair[data-fit="oversized"]>[data-handle$="-regular"]{display:none}
.fitpair-sw{position:absolute;top:10px;left:10px;z-index:3;display:inline-flex;padding:3px;border-radius:0;background:rgba(17,26,31,.72);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);gap:2px}
.fitpair-sw button{font:inherit;font-size:11px;letter-spacing:.3px;padding:5px 10px;border:0;border-radius:0;background:transparent;color:rgba(233,236,230,.8);cursor:pointer;line-height:1.2}
.fitpair-sw button.on{background:#E9ECE6;color:#111A1F;font-weight:600}
.fitpair-sw button:focus-visible{outline:2px solid #CFDAD5;outline-offset:1px}
/* 20 Oct 2026 (Faheem: on phones the photos were smaller than the rest of the card; "the focus
   must be product photos"). Two-up product cards on phones: a taller 3:4 photo, and a compact
   body (one-line place, smaller name, the four quick-add sizes on one row, no "Quick add" label,
   no spec chips or "Full details" link, since the photo and name already open the product). */
@media(max-width:560px){
  .collection .card-img,.pcard-img{aspect-ratio:3/4!important}
  .collection .card-img img,.pcard-img img{object-fit:cover;object-position:50% 25%}
  .collection .card-body{padding:10px 11px 12px!important}
  .collection .card-place{font-size:9.5px!important;letter-spacing:.06em!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .collection .card-name{font-size:16px!important;line-height:1.2!important;margin:4px 0 3px!important}
  .collection .card-price,.collection .card-price .sb-price{font-size:14px!important}
  .pcard-b{padding:10px 11px 12px!important;gap:4px!important}
  .pcard-t,body.buy-page .pcard-t{font-size:16px!important;line-height:1.2!important}
  .pcard .pcard-spec,.pcard .pcard-place,.pcard .pcard-col,.pcard .pcard-bundle,.pcard .pcard-cta{display:none!important}
  .pcards>*,.pcards>.fitpair>.pcard,.collection .grid>*{min-width:0}
  .pcard-rv{display:flex;align-items:center;white-space:nowrap;overflow:hidden;font-size:11px!important}
  .pcard-rv .rv-stars{display:none!important}
  .pcard-rv-n{font-size:11px!important;letter-spacing:0!important}
  .pcard-rv-n::before{content:"\\2605\\00a0";color:#3B2F5C}
  .pcard-foot{margin-top:2px!important;padding-top:6px!important;row-gap:6px!important}
  .pcard-p,body.buy-page .pcard-p{font-size:15px!important}
  .collection .card .qa,.pcard .qa{margin-top:8px!important;padding-top:8px!important;gap:0!important}
  .collection .card .qa-l,.pcard .qa-l{display:none!important}
  .collection .card .qa-s,.pcard .qa-s{flex-wrap:nowrap!important;gap:4px!important;width:100%;min-height:0!important}
  .collection .card .qa-b,.pcard .qa-b{flex:1 1 0!important;min-width:0!important;width:auto!important;height:36px!important;min-height:36px!important;padding:0!important;font-size:12px!important;letter-spacing:0!important}
  html body .pcard .qa-open,html body.buy-page .pcard .qa-open{min-height:38px!important;height:38px;font-size:12px!important;letter-spacing:.1em!important;padding:0 8px!important}
  html body .pcard .pcard-rv{margin:0!important}
  html body .pcard .pcard-rv-n,html body.buy-page .pcard .pcard-rv-n{font-size:11.5px!important;letter-spacing:0!important}
  html body .pcard .pcard-foot{row-gap:6px!important}
  html body .pcard .qa{margin-top:0!important;padding-top:0!important;border-top:0!important}
  html body .pcard .qa-sizes{flex-wrap:nowrap!important;gap:4px!important;margin-top:6px!important}
  html body .pcard .qa-sz{flex:1 1 0;min-width:0!important;min-height:38px!important;padding:0!important;font-size:12.5px!important}
  .fitpair-sw{top:8px!important;left:8px!important}
  .fitpair-sw button{font-size:11px!important;padding:5px 9px!important}
}`;
const ONE = require('./one-card.js');
const FITPAIR_JS = `(function(){var pairs=[].slice.call(document.querySelectorAll('.fitpair'));if(!pairs.length)return;var saved=null;try{saved=localStorage.getItem('sb_fit');}catch(e){}
function set(fit,remember){pairs.forEach(function(w){w.setAttribute('data-fit',fit);[].forEach.call(w.querySelectorAll('.fitpair-sw button'),function(b){var on=b.getAttribute('data-fit')===fit;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on?'true':'false');});});if(remember){try{localStorage.setItem('sb_fit',fit);}catch(e){}}}
/* 14 Nov 2026 (Faheem: fit tabs under the name): each card gets the pair's switch as text tabs under its name; the pill over the photo is hidden */
pairs.forEach(function(w){var sw=w.querySelector(':scope>.fitpair-sw');if(!sw)return;[].forEach.call(w.querySelectorAll('.card-name'),function(n){if(n.parentNode.querySelector('.fitpair-tabs'))return;var t=sw.cloneNode(true);t.className='fitpair-sw fitpair-tabs';n.parentNode.insertBefore(t,n.nextSibling);});w.classList.add('fp-tabbed');});
if(saved==='oversized')set('oversized',false);
document.addEventListener('click',function(e){var b=e.target&&e.target.closest&&e.target.closest('.fitpair-sw button');if(!b)return;e.preventDefault();e.stopPropagation();var f=b.getAttribute('data-fit'),w=b.closest('.fitpair');set(f,true);if(e.detail===0&&w){var nb=w.querySelector('.fitpair-tabs button[data-fit="'+f+'"]');var vis=[].filter.call(w.querySelectorAll('.fitpair-tabs button[data-fit="'+f+'"]'),function(x){return x.offsetParent!==null;})[0];if(vis||nb)(vis||nb).focus();}if(window.track)track('fit_switch',{fit:f,via:'card'});},true);
})();`;

/* Arabic core pages (/ar/, /ar/about/, /ar/contact/): false = not in the sitemap and no visible
   'العربية' link on English pages. Flip to true once Faheem signs them off (handover item 11). */
const AR_CORE_PUBLIC = true;   /* Faheem, 1 Oct 2026: the three Arabic core pages stay live (indexable), so they go in the sitemap and the footer links them */
/* 9 Oct 2026: two hand-maintained customer pages never had GA4 (found while fixing /shop/); give them the shared tag */
for (const f of ['policies.html', 'commitment.html']) {
  const fp = path.join(ROOT, f); if (!fs.existsSync(fp)) continue;
  const h = fs.readFileSync(fp, 'utf8'); const G = require('./ga4.js');
  if (h.indexOf(G.GA4_ID) < 0 && h.indexOf('<head>') >= 0) fs.writeFileSync(fp, h.replace('<head>', '<head>\n' + G.GA4_HEAD));
}
/* 13 Oct 2026 (retention re-score, analytics): the hand-maintained pages carried an older
   pasted copy of the GA4 block, so the homepage - where two ads land and the only revenue came
   from - had no ad-session flag, no first_interaction and no visit_end. Swap any pasted copy
   for the shared one (idempotent: the shared block matches the same pattern). */
for (const f of ['index.html', 'homepage-preview.html', 'classic/index.html', 'policies.html', 'commitment.html']) {
  const fp = path.join(ROOT, f); if (!fs.existsSync(fp)) continue;
  const h = fs.readFileSync(fp, 'utf8'); const G = require('./ga4.js');
  const re = /<!-- Google Analytics 4 -->\s*(?:<script async src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=[^"]+"><\/script>\s*)?<script>[\s\S]*?<\/script>(?:\s*<script defer src="\/_vercel\/insights\/script\.js"><\/script>)?(?:\s*<script defer src="\/_vercel\/speed-insights\/script\.js"><\/script>)?/;
  if (re.test(h)) { const n = h.replace(re, () => G.GA4_HEAD); if (n !== h) fs.writeFileSync(fp, n); }
}
/* r222 (2 Jan 2027, Faheem's website chat): the copyright year on the hand-maintained pages is the build's year, as on every other page.
   Their Arabic pages follow through ar-mirror.js; the product pages write it in build-products.js. */
for (const f of ['index.html', 'homepage-preview.html', 'classic/index.html', 'policies.html', 'shop-preview.html', 'coming-soon.html']) {
  const fp = path.join(ROOT, f); if (!fs.existsSync(fp)) continue;
  const h = fs.readFileSync(fp, 'utf8'), n = h.replace(/\u00a9 20\d\d(?= Sahra &amp; Beyond)/g, '\u00a9 ' + new Date().getFullYear());
  if (n !== h) fs.writeFileSync(fp, n);
}
/* footer guide list into the hand-maintained pages (see footer-guides.js) */
/* 13 Oct 2026 (Faheem: "I can still see AI mockups on the site"): the Shopify product images
   are the studio renders, and the home grid and /shop/ draw their pictures from Shopify at run
   time. SB_IMGS gives each handle its real photographs from content/products, and the run-time
   code prefers them. */
const SB_IMGS = (function () { const o = {}; for (const p of require("./build-products.js").loadProducts(ROOT)) { const seen = new Set(), l = [];
  for (const s of [p.heroShot, p.imgMain, p.imgFront, p.imgBack, ...((p.modelShots || []).map(m => m.src))]) { if (!s) continue; const w = String(s).replace(/\.(jpe?g|png)$/i, '.webp'); if (!seen.has(w)) { seen.add(w); l.push(w); } }
  o[p.id] = l; } return o; })();
const SB_IMGS_TAG = '<!--SBIMGS:START--><script>window.SB_IMGS=' + JSON.stringify(SB_IMGS) + ';</script><!--SBIMGS:END-->';
for (const f of ['index.html', 'shop-preview.html']) {
  const fp = path.join(ROOT, f); if (!fs.existsSync(fp)) continue;
  const h0 = fs.readFileSync(fp, 'utf8');
  const h = /<!--SBIMGS:START-->/.test(h0) ? h0.replace(/<!--SBIMGS:START-->[\s\S]*?<!--SBIMGS:END-->/, () => SB_IMGS_TAG) : h0.replace('</head>', () => SB_IMGS_TAG + '\n</head>');
  let n = h.replace(/<!--GUIDES:START-->[\s\S]*?<!--GUIDES:END-->/, '<!--GUIDES:START--><style>' + FG.FOOT_GUIDES_CSS + '</style>' + FG.guidesHtml(null, AR_CORE_PUBLIC) + '<!--GUIDES:END-->');
  /* Instagram blocks (instagram-feed.js): the strip under the film on the home page, the footer row, and one script */
  if (f === 'index.html') { /* the home grid: pair the fits (idempotent) */
    const gs = n.indexOf('<div class="grid" id="grid">');
    if (gs >= 0 && n.indexOf('fitpair', gs) < 0 || (gs >= 0 && n.indexOf('fitpair', gs) > n.indexOf('</section>', gs))) {
      let depth = 0, i = gs, ge = -1; const re = /<div\b|<\/div>/g; re.lastIndex = gs; let m;
      while ((m = re.exec(n))) { depth += m[0] === '</div>' ? -1 : 1; if (depth === 0) { ge = m.index + 6; break; } }
      if (false && ge > gs) n = n.slice(0, gs) + pairFits(n.slice(gs, ge)) + n.slice(ge);   /* 22 Nov 2026 (Faheem, fit panel): one card per fit, no switch */
    }
  }
  /* 8 Oct 2026: the shirt map in the home page's places block (place-map.js) */
  /* 23 Oct 2026: the Sahel + Sahra Trail launch band (preorder-page.js) */
  if (f === 'index.html') n = n.replace(/<!--LAUNCH:START-->[\s\S]*?<!--LAUNCH:END-->/, () => '<!--LAUNCH:START-->' + require('./preorder-page.js').homeBand() + '<!--LAUNCH:END-->');
  /* 27 Oct 2026: the Sahel pre-order hero, first on the page while the 20% runs (preorder-page.js homeHero) */
  if (f === 'index.html') n = n.replace(/<!--PREHERO:START-->[\s\S]*?<!--PREHERO:END-->/, () => '<!--PREHERO:START-->' + require('./preorder-page.js').homeHero() + '<!--PREHERO:END-->');
  /* 3 Nov 2026 (Faheem: "Let's put the hero slides back on top of homepage. Sahel out now can have a narrow band below it"):
     the band sits under the hero's trust strip (preorder-page.js homeNowBand); the markers are added once if missing */
  if (f === 'index.html') {
    /* r195 (16 Dec 2026, Faheem: "remove Sahel is out section. It's old news"): the band is no longer built or re-inserted */
    n = n.replace(/<!--NOWBAND:START-->[\s\S]*?<!--NOWBAND:END-->\n*/, '');
  }
  /* 27 Oct 2026: Sahel in the collection ring, and every line under the Founding Edition grid (preorder-page.js) */
  if (f === 'index.html') n = n.replace(/<!--RINGNEW:START-->[\s\S]*?<!--RINGNEW:END-->/, () => '<!--RINGNEW:START-->' + require('./preorder-page.js').homeRing() + '<!--RINGNEW:END-->')
    .replace(/<!--HOMELINES:START-->[\s\S]*?<!--HOMELINES:END-->/, () => '<!--HOMELINES:START-->' + require('./preorder-page.js').homeLines() + '<!--HOMELINES:END-->');
  if (f === 'index.html') n = n.replace(/<!--PLACEMAP:START-->[\s\S]*?<!--PLACEMAP:END-->/, () => '<!--PLACEMAP:START-->' + require('./place-map.js').homeBlock(ROOT) + '<!--PLACEMAP:END-->');
  n = n.replace(/<!--IG:STRIP-->[\s\S]*?<!--\/IG:STRIP-->/, '<!--IG:STRIP-->' + IG.stripHtml() + '<!--/IG:STRIP-->')
       .replace(/<!--IG:FOOT-->[\s\S]*?<!--\/IG:FOOT-->/, '<!--IG:FOOT--><style>' + IG.CSS + FITPAIR_CSS + '</style>' + IG.footerRowHtml() + '<!--/IG:FOOT-->')
       .replace(/<!--IG:JS-->[\s\S]*?<!--\/IG:JS-->/, '<!--IG:JS--><script>' + IG.JS + '</script><script>' + FITPAIR_JS + '</script><!--/IG:JS-->');
  /* 24 Oct 2026 (homepage SEO panel): intrinsic width and height on every home image, so the browser reserves the space (CLS) */
  /* 13 Nov 2026 (Faheem, email capture): the welcome code block under the Founding Edition grid, from capture.js */
  /* 14 Nov 2026 (r139 scorecard, Faheem: "Welcome block to a text link"): one line that opens the sign-up sheet, as on the product pages */
  /* r193 (13 Dec 2026, outside audit; Faheem chose "Hero with offer + proof"): the line under the opening hero's heading carries the
     first-order offer (opens the sign-up sheet) and the store's review score and count, read from content/reviews at build
     time so the Judge.me sync keeps it current. It replaces "Premium tees, polos, hoodies and running wear." */
  if (f === 'index.html') n = n.replace(/<!--HXPROOF:START-->[\s\S]*?<!--HXPROOF:END-->/, () => {
    const st = require('./reviews-render.js').storeStats();
    return '<!--HXPROOF:START--><span class="op-lead">Tees drawn from real UAE places. </span><a class="sbc-hero" href="#welcome-code" data-sbc-open="hero">AED 50 off your first order of AED 199 or more. Get your code, valid 14 days.</a>' +
      (st && st.n ? ` <span class="hx-rv"><b aria-hidden="true">&#9733;&#9733;&#9733;&#9733;&#9733;</b> <span data-ar-rule="rv-hero|${st.avg}|${st.n}">${st.avg} from ${st.n} review${st.n === 1 ? '' : 's'}.</span></span>` : '') + '<!--HXPROOF:END-->';
  });
  if (f === 'index.html') n = n.replace(/<!--CAPTURE:HOME-->[\s\S]*?<!--CAPTURE:END-->/, () => '<!--CAPTURE:HOME-->' + require('./capture.js').link('home') + '<!--CAPTURE:END-->');
  if (f === 'index.html') n = addImgDims(n, '.');
  /* 24 Nov 2026 (brand search): the home page's WebSite and Organization descriptions come from brand-entity.js, so the
     names, accounts and the Sahra Trail line are the same on every page that describes the brand. Idempotent: the
     Sahra Trail script is removed and written again on every build. */
  if (f === 'index.html') {
    const BEx = require('./brand-entity.js');
    const ORG_EXTRA = { contactPoint: { '@type': 'ContactPoint', telephone: '+971585449946', email: 'hello@sahraandbeyond.ae', contactType: 'customer support', areaServed: 'AE', availableLanguage: ['en', 'ar'] },
      hasMerchantReturnPolicy: { '@type': 'MerchantReturnPolicy', applicableCountry: 'AE', returnPolicyCountry: 'AE', returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: 30, returnMethod: 'https://schema.org/ReturnByMail', returnFees: 'https://schema.org/FreeReturn' } };
    n = n.replace(/<script type="application\/ld\+json">\n\{"@context":"https:\/\/schema\.org","@type":"Brand","name":"Sahra Trail"[^\n]*\n<\/script>\n/g, '')
      .replace(/\{"@context":"https:\/\/schema\.org","@type":"WebSite","@id":"https:\/\/www\.sahraandbeyond\.ae\/#website"[^\n]*\}(?=\n<\/script>)/, () => JSON.stringify(BEx.website()))
      .replace(/(\{"@context":"https:\/\/schema\.org","@type":"Organization","@id":"https:\/\/www\.sahraandbeyond\.ae\/#organization"[^\n]*\}\n<\/script>\n)/, () => JSON.stringify(BEx.org(ORG_EXTRA)) + '\n</script>\n<script type="application/ld+json">\n' + JSON.stringify(BEx.trailBrand()) + '\n</script>\n');
  }
  if (n !== h0) fs.writeFileSync(fp, n);
}
const PRODUCTS_ALL = buildProducts.loadProducts(ROOT);
const PRODUCT_BY_PLACE = {};
PRODUCTS_ALL.forEach(p => { if (p.placeSlug && p.fit === 'regular') PRODUCT_BY_PLACE[p.placeSlug] = p; });
PRODUCTS_ALL.forEach(p => { if (p.placeSlug && !PRODUCT_BY_PLACE[p.placeSlug]) PRODUCT_BY_PLACE[p.placeSlug] = p; });
// one entry per DESIGN for inline modules, so content pages don't show seven near-identical cards
const DESIGNS = PRODUCTS_ALL.filter(p => p.fit !== 'oversized').sort((a,b)=>(a.order||0)-(b.order||0));
const BY_CATEGORY = cat => PRODUCTS_ALL.filter(p => p.category === cat).sort((a,b)=>(a.order||0)-(b.order||0));
/* 24 Nov 2026 (Faheem, brand search): every official account, from content/settings.json via brand-entity.js
   (Instagram, TikTok, YouTube, Facebook). Before this only Instagram was linked. */
const BE = require('./brand-entity.js');
const social = Object.assign({ instagram: 'https://instagram.com/sahraandbeyond.ae' }, settings.social || {});
const CAT_HASH = { Camping: 'camping', Wadis: 'wadis', Mountains: 'mountains', Coast: 'coast', Dunes: 'dunes', Heritage: 'heritage' };
const WEATHER_KEY = settings.weatherKey || '';
const packingData = readJSON(path.join(ROOT, 'content/packing.json'));
const PACKING = (packingData && Array.isArray(packingData.items)) ? packingData.items : [];
// Monetization config (CMS-editable). Each block renders only when its value is set,
// so nothing half-finished ships to visitors.
const MON = settings.monetization || {};
function affLink(template, query) { if (!template) return ''; try { return template.replace(/\{query\}/g, encodeURIComponent(query)); } catch (e) { return ''; } }
function diffText(d) {
  if (d === 'Easy') return 'Most fitness levels and families can manage it with basic preparation.';
  if (d === 'Hard') return 'It suits experienced, well-prepared adventurers — plan carefully and don’t go alone.';
  return 'It suits reasonably active visitors who come prepared with water, sun protection and a plan.';
}
function faqsFor(l) {
  /* A location may supply its own questions. The generated four below are a
     floor, not a ceiling: they are the same on every page, so they answer
     nothing a searcher actually typed. */
  if (Array.isArray(l.faqs) && l.faqs.length) return l.faqs.map(q => [q.q, q.a]);
  const f = [];
  f.push(['When is the best time to visit ' + l.name + '?',
    'The best season for ' + l.name + ' is ' + (l.season || 'the cooler months (roughly October to April)') + ', when conditions in ' + l.emirate + ' are most comfortable for ' + String(l.category).toLowerCase() + '.']);
  f.push(['How difficult is ' + l.name + '?',
    l.name + ' is rated ' + (l.difficulty || 'Moderate').toLowerCase() + '. ' + diffText(l.difficulty)]);
  if (l.distance) f.push(['How far is ' + l.name + '?', l.name + ' is around ' + l.distance + '. Exact GPS coordinates and map links are on this page.']);
  f.push(['What should I bring to ' + l.name + '?',
    'Pack for ' + String(l.category).toLowerCase() + ' conditions in ' + l.emirate + ' — water, sun protection, navigation and the essentials. See the tailored packing checklist on this page.']);
  return f;
}
function toursBlock(l) {
  const url = affLink(MON.toursUrlTemplate, l.name + ' ' + l.emirate);
  if (!url) return '';
  return `<section class="book"><h2>Book a tour or experience near ${esc(l.name)}</h2>
    <p>Prefer a guided trip, rental or organised experience? Browse bookable tours and activities around ${esc(l.emirate)}.</p>
    <a class="btn book-btn" href="${esc(url)}" target="_blank" rel="noopener sponsored">See experiences in ${esc(l.emirate)} &rarr;</a></section>`;
}
function stayBlock(l) {
  const url = affLink(MON.bookingUrlTemplate, l.name + ' ' + l.emirate);
  if (!url) return '';
  return `<section class="book"><h2>Where to stay near ${esc(l.name)}</h2>
    <p>Turning it into an overnight trip? Find hotels and stays close to ${esc(l.name)}.</p>
    <a class="btn book-btn alt" href="${esc(url)}" target="_blank" rel="noopener sponsored">Find places to stay &rarr;</a></section>`;
}
/* ---- The tee inspired by THIS place -------------------------------------
   Closes the loop: location pages are the highest-traffic SEO surface, so when a
   place has a tee, show it here instead of the generic shop CTA. ---------- */
/* Every photo a card should cycle: the mockups plus the worn shots, deduped.
   The fit-comparison image is deliberately excluded - it is a sizing tool,
   not a product photo, and reads as noise at card size. */
function cardShots(p) {
  const raw = [
    [p.imgMain, p.altMain || p.name],
    [p.imgFront, p.altFront || ('Front of ' + p.name)],
    [p.imgBack, p.altBack || ('Back of ' + p.name)],
    ...((p.modelShots || []).map(m => [m.src, m.alt || p.name]))
  ].filter(x => x[0]);
  const seen = new Set(), out = [];
  for (const x of raw) { if (seen.has(x[0])) continue; seen.add(x[0]); out.push(x); }
  return out;
}
function cycleImgs(p) {
  return cardShots(p).map(([src, alt], i) =>
    `<img${i === 0 ? ' class="on"' : ''} src="${esc(src)}" alt="${esc(alt)}" loading="lazy">`).join('');
}

function teeBlock(l, lead) {
  const p = l && l.id ? PRODUCT_BY_PLACE[l.id] : null;
  if (!p) return '';
  const href = `/products/${p.id}/`;
  return `<section class="teecta" style="--tee:${p.theme || '#111A1F'}">
    <div class="teecta-inner">
      <a class="teecta-img" href="${href}" aria-label="${esc(p.name)}" data-cycle>${cycleImgs(p)}</a>
      <div class="teecta-txt">
        <span class="teecta-eyebrow">${lead ? esc(lead) + ' ' : ''}${lead && /Hatta|mountains|hike/i.test(lead) ? 'The tee drawn from these mountains' : 'The tee drawn from this place'}</span>
        <h2>${esc(p.name)}</h2>
        <p>${esc(p.shareDesc || p.lede || '')}</p>
        <div class="teecta-meta"><span class="sb-price" data-handle="${esc(p.id)}" data-aed="${esc(String(p.price))}">AED ${esc(String(p.price))}</span><span>${p.printChip || ''}</span></div>
        <a class="btn" href="${href}">See the tee &rarr;</a>
        ${p.siblingOf ? `<p class="teecta-alt">Also in <a href="/products/${p.siblingOf}-oversized/">Oversized</a></p>` : ''}
        ${/^hajar-mountains-/.test(p.id) ? `<p class="teecta-alt">More <a href="/mountain-t-shirts/">mountain t-shirts</a></p>`
          : /^(empty-quarter|al-quaa-galaxy)-/.test(p.id) ? `<p class="teecta-alt">More <a href="/desert-t-shirts/">desert t-shirts</a></p>` : ''}
      </div>
    </div>
  </section>`;
}
/* A compact product strip for the TOP of location and guide pages (CRO review,
   23 Sep 2026). The full teeBlock still closes the page; this one puts the tee
   and its price in the first screen for a reader who arrived from search. */
function miniTee(placeSlug) {
  const p = placeSlug ? PRODUCT_BY_PLACE[placeSlug] : null;
  if (!p) return `<aside class="minitee minitee-all"><div class="minitee-txt"><span class="minitee-eye">Sahra &amp; Beyond</span><b>T-shirts drawn from real UAE places</b><span class="minitee-sub">From AED 199 &middot; cotton &middot; free next-working-day UAE delivery over AED 100</span></div><a class="minitee-go" href="/t-shirts/">Shop t-shirts &rarr;</a></aside>`;
  const img = cardShots(p)[0];
  return `<aside class="minitee"><a class="minitee-img" href="/products/${p.id}/" tabindex="-1" aria-hidden="true">${img ? `<img src="${esc(img[0])}" alt="" width="72" height="90" loading="lazy" decoding="async">` : ''}</a><div class="minitee-txt"><span class="minitee-eye">The tee drawn from this place</span><b>${esc(p.name)}</b><span class="minitee-sub"><span class="sb-price" data-handle="${esc(p.id)}" data-aed="${esc(String(p.price))}">AED ${esc(String(p.price))}</span></span></div><a class="minitee-go" href="/products/${p.id}/">See the tee &rarr;</a></aside>`;
}
/* 17 Dec 2026 (r197; 18 Dec website handoff, panel review; Faheem chose "Guides: product up top"). Guide readers from Google
   met the matching piece six screens down on Khor Fakkan, Hajar and Ras Al Khor. Every guide with a piece of its own now
   opens with it (the strip at the top of the page), with the delivery and returns line, and closes with "Wear this place".
   The fit a guide leads with is the one asked for in the handoff, unless that fit has one size or none left, when the
   design's fit with the most sizes in stock takes its place (content/stock.json, refreshed at every build). */
const TOP_PIECE = { 'liwa': 'liwa-falcon-hoodie-oversized', 'hajar-mountains': 'hajar-mountains-oversized', 'khor-fakkan-beach': 'khor-fakkan-bay-tee-oversized', 'ras-al-khor': 'ras-al-khor-hoodie' };
const TOP_EYE = { 'hajar-mountains': 'The tee drawn from these mountains' };
const STOCK_NOW = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'stock.json'), 'utf8')).stock || {}; } catch (e) { return {}; } })();
function sizesIn(h) { const s = STOCK_NOW[h]; return s ? Object.keys(s).filter(k => s[k]).length : 4; }
function pieceInfo(h) {
  const f = PRODUCTS_ALL.find(x => x.id === h);
  if (f) { const im = cardShots(f)[0]; return { h, name: f.name, price: f.price, img: im ? im[0] : '', noun: /hoodie/i.test(f.name) ? 'hoodie' : 'tee' }; }
  const PO = require('./preorder-page.js'), p = PO.products().find(x => x.handle === h);
  if (!p || !PO.onSale(p)) return null;
  const im = (p.images || []).length ? PO.cover(p) : null;
  return { h, name: p.plain || p.name, price: p.price, img: im ? `/assets/preorder/${im.k}-480.webp` : '', noun: /hoodie/i.test(p.kind || p.name) ? 'hoodie' : 'tee' };
}
function topPieceFor(l) {
  if (!l || !l.id) return null;
  const PO = require('./preorder-page.js');
  let h = TOP_PIECE[l.id] || (PRODUCT_BY_PLACE[l.id] && PRODUCT_BY_PLACE[l.id].id) || ((PO.pieceFor(l.id) || {}).handle) || '';
  if (!h) return null;
  if (sizesIn(h) <= 1) {
    const base = x => x.replace(/-(regular|oversized|super-oversized)$/, '');
    const sib = PRODUCTS_ALL.map(x => x.id).concat(PO.products().filter(PO.onSale).map(x => x.handle))
      .filter(x => x !== h && base(x) === base(h) && pieceInfo(x)).sort((a, b) => sizesIn(b) - sizesIn(a))[0];
    if (sib && sizesIn(sib) > sizesIn(h)) h = sib;
  }
  const info = pieceInfo(h);
  return info ? Object.assign(info, { eye: TOP_EYE[l.id] || `The ${info.noun} drawn from this place` }) : null;
}
const SHIP_LINE = '<span class="sb-ship-uae">Free next-working-day UAE delivery over AED 100 &middot; free 30-day returns</span><span class="sb-ship-gcc">GCC delivery in 3&ndash;5 working days &middot; 30-day returns</span><span class="sb-ship-intl">Worldwide delivery &middot; 30-day returns</span>';
function topTee(l) {
  const t = topPieceFor(l); if (!t) return '';
  return `<aside class="minitee" data-top="${esc(t.h)}"><a class="minitee-img" href="/products/${t.h}/" tabindex="-1" aria-hidden="true">${t.img ? `<img src="${esc(t.img)}" alt="" width="72" height="90" loading="lazy" decoding="async">` : ''}</a><div class="minitee-txt"><span class="minitee-eye">${esc(t.eye)}</span><b>${esc(t.name)}</b><span class="minitee-sub"><span class="sb-price" data-handle="${esc(t.h)}" data-aed="${esc(String(t.price))}">AED ${esc(String(t.price))}</span></span><span class="minitee-ship">${SHIP_LINE}</span></div><a class="minitee-go" href="/products/${t.h}/">See the ${t.noun} &rarr;</a></aside>`;
}
function shopBlock(l) {
  const place = (l && l.name)
    ? `Original tees inspired by real places like ${esc(l.name)}. Most of our designs carry a place.`
    : 'Original tees inspired by the real deserts, wadis and dark-sky nights of the Emirates. Most of our designs carry a place.';
  const line = LAUNCHED ? place : `The first drop is coming. ${place}`;
  const eyebrow = LAUNCHED ? 'Sahra &amp; Beyond · Original Tees' : 'Sahra &amp; Beyond · First drop coming';
  const cta = LAUNCHED
    ? `<a class="btn" href="/shop/">Shop the collection &rarr;</a>`
    : `<a class="btn" href="/#join">Join the waitlist &rarr;</a>`;
  return `<section class="shopcta"><div class="stars"></div><div class="stars2"></div><div class="shoot"></div>
    <div class="shopcta-eyebrow">${eyebrow}</div>
    <h2>Designs drawn from real places</h2>
    <p>${line}</p>
    ${cta}</section>`;
}
/* 13 Oct 2026 (retention audit, rank 10): /t-shirts/ opened on a heading band and a grid of
   studio shots. Ad visitors arrive from a person in a landscape, so the first thing under the
   heading is the three places, each worn on a model; a tap goes to that design. Photos were
   taken on location shoots, not at the named places, so the captions name what the design is
   drawn from, never where the photo was taken. */
function placeRow() {
  const REG = PRODUCTS_ALL.filter(p => p.garment === 'tee' && p.fit !== 'oversized').sort((a,b)=>(a.order||0)-(b.order||0)).slice(0, 3);
  if (REG.length < 2) return '';
  const card = function (src) { const b = String(src).replace(/\.(jpe?g|png)$/i, '.webp').split('/').pop(); return fs.existsSync(path.join(__dirname, 'shirts', 'card', b)) ? '/shirts/card/' + b : src; };
  return `<section class="prow" aria-labelledby="prowH"><h2 id="prowH" class="prow-h">Pick your place</h2><div class="prow-g">${REG.map((p, i) => `<a class="prow-c" href="/products/${p.id}/"><img src="${card(p.heroShot || p.imgMain)}" alt="${esc(String(p.name).split(' — ')[0])} t-shirt, worn" width="400" height="500"${i ? ' loading="lazy"' : ' fetchpriority="high"'} decoding="async"><span><b>${esc(p.placeName || '')}</b><small><span class="prow-d">${esc(String(p.name).split(' — ')[0])} &middot; </span><span class="sb-price" data-handle="${esc(p.id)}" data-aed="${esc(String(p.price))}">AED ${esc(String(p.price))}</span></small></span></a>`).join('')}</div></section>
  <style>.prow{max-width:1100px;margin:0 auto;padding:18px 16px 22px}
  @media(max-width:700px){.loc-hero.lh-tight{padding:12px 16px 30px!important}.loc-hero.lh-tight h1{font-size:26px!important;line-height:1.08}.loc-hero.lh-tight h1::after{margin-top:6px}.loc-hero.lh-tight .lede{display:none}.loc-hero.lh-tight .loc-emoji{display:none}.loc-hero.lh-tight .dune-far,.loc-hero.lh-tight .dune-near{height:34px}.prow{padding-top:14px}}
  .pcta-eyebrow{display:none}.prow-h{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size:24px;font-weight:600;margin:0 0 10px;color:#111A1F}
  .prow-g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.prow-c{position:relative;display:block;border-radius:0;overflow:hidden;aspect-ratio:4/5;background:#BFC6C0;text-decoration:none}
  .prow-c img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .5s}.prow-c:hover img{transform:scale(1.04)}
  .prow-c>span{position:absolute;left:0;right:0;bottom:0;padding:22px 8px 8px;background:linear-gradient(transparent,rgba(17,26,31,.85));color:#E9ECE6;display:flex;flex-direction:column;gap:2px;line-height:1.2}
  .prow-c b,.prow-c small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .prow-c b{font-size:13.5px;font-weight:600;line-height:1.15}@media(max-width:700px){.prow-d{display:none}.prow-c>span{padding:26px 7px 7px}.prow-c b{font-size:13px}}@media(max-width:380px){.prow-c b{font-size:12px;letter-spacing:-.1px}}.prow-c small{font-size:11px;color:rgba(233,236,230,.88)}
  @media(min-width:760px){.prow{padding-top:28px}.prow-g{gap:14px}.prow-h{font-size:30px}.prow-c b{font-size:16px}.prow-c small{font-size:12.5px}}</style>`;
}

function collectionBlock(ctxName, allFits) {
  if (!PRODUCTS_ALL.length) return shopBlock(null);
  const lead = ctxName
    ? `Heading to ${esc(ctxName)}? Most of our tees are drawn from real places in the Emirates.`
    : 'Most of our tees are drawn from real places in the Emirates. Heavyweight combed cotton.';
  // Tees only. The polo is a different garment and this block's copy says
  // "every t-shirt we make" — listing it here was simply wrong.
  // allFits: the t-shirts page lists Regular AND Oversized (6 cards). Content
  // pages keep the deduped one-per-design list so they don't repeat themselves.
  const SRC = allFits ? PRODUCTS_ALL : DESIGNS;
  const TEES = SRC.filter(p => p.garment !== 'polo').sort((a,b)=>(a.order||0)-(b.order||0));
  const cards = TEES.filter((p, i, a) => a.findIndex(x => (x.siblingOf || x.id) === (p.siblingOf || p.id)) === i).map(p => designCard(p)).join('');   /* r221: one card per design */
  return `<section class="pcta">
    <div class="pcta-head">
      <span class="pcta-eyebrow">Sahra &amp; Beyond &middot; UAE t-shirts</span>
      <h2>Tees drawn from real UAE places</h2>
      <p>${lead}</p>
    </div>
    <div class="pcards">${cards}</div>
    <a class="btn shoplink" href="${(LAUNCHED||REVEALED)?'/shop/':'/t-shirts/'}">Shop the collection &rarr;</a><a class="btn ghost" href="/t-shirts/">See all t-shirts &rarr;</a>
  </section>`;
}
function teeFor(placeSlug, ctxName, lead) {
  const p = PRODUCT_BY_PLACE[placeSlug];
  return p ? teeBlock({ id: placeSlug }, lead) : collectionBlock(ctxName);
}
/* 4 Oct 2026 (CRO panel, idea 3): where no tee is honest (the coast), ask which place
   should be drawn next instead of forcing a match. One tap to WhatsApp, nothing to fill in. */
/* 16 Oct 2026 (Faheem: someone WhatsApped asking to book a tour; "We need to make this very
   clear" that we are a clothing company and the places are inspiration). One band at the top of
   every place guide, topic guide and hike page. Faheem chose: a clear band at the top, the green
   WhatsApp button hidden on guide pages (html[data-guide], see shell + sahra-cart.js), and tour
   wording out of page titles and snippets. */
const NOTOP_CSS = `<style id="sb-notop-css">.sb-notop{box-sizing:border-box;max-width:1180px;margin:18px auto 4px;display:flex;gap:12px;align-items:flex-start;padding:13px 16px;border:1px solid rgba(59,47,92,.28);border-radius:0;background:#E9ECE6;color:#111A1F;font-size:14.5px;line-height:1.5;text-align:left}
.sb-notop svg{flex:0 0 22px;width:22px;height:22px;margin-top:1px;color:#3B2F5C}
.sb-notop p{margin:0!important;max-width:none!important;font-size:inherit!important;line-height:inherit!important;color:inherit!important}
.sb-notop b{font-weight:700;color:#111A1F}
.sb-notop a{color:#3B2F5C;font-weight:600;text-decoration:underline;text-underline-offset:2px;white-space:nowrap}
.sb-notop-w{position:relative;z-index:3;background:#E9ECE6;padding:16px 16px 6px}.sb-notop-w .sb-notop{margin:0 auto}
@media(max-width:700px){.sb-notop{font-size:13.5px;padding:12px 14px;margin-top:14px}.sb-notop-w{padding:14px 14px 4px}}</style>`;
const NOTOP_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 3.5 4 5.8 2.5 10l3.3 1.4V20.5h12.4V11.4l3.3-1.4L20 5.8l-4.5-2.3c-.6 1.5-1.9 2.4-3.5 2.4s-2.9-.9-3.5-2.4Z"/></svg>';
/* r218 (30 Dec 2026, Faheem): one shorter wording on every guide; the line about prices moved to the end of the guides that had it */
const PRICE_NOTE = '<p class="sb-notop-px" style="max-width:760px;margin:22px auto 8px;padding:0 20px;font:13.5px/1.5 Archivo,SB Fallback,system-ui,sans-serif;color:#5A6568">Any prices here are charged by the sites and operators named.</p>';
function notOperator(wrap) {
  const text = '<b>We make clothes, not trips.</b> We are a UAE clothing brand and this is a free guide. We don&rsquo;t run or sell tours.';
  const band = `${NOTOP_CSS}<aside class="sb-notop" role="note" aria-label="About Sahra &amp; Beyond">${NOTOP_ICON}<p>${text} <a href="/shop/" data-track="notop_shop">See the clothes &rarr;</a></p></aside>`;
  return wrap ? `<div class="sb-notop-w">${band}</div>` : band;
}
function askBlock(name, category) {
  /* 6 Oct 2026: the coast IS being drawn (Sahel, the Coast Edition), so coast pages no longer ask
     'which place next' or offer 'a Snoopy Island tee' ('Snoopy' may not name a garment: Peanuts
     trademark, Decision Log 5 Oct). Every coast page gets the same line, so none is singled out
     before the reveal. */
  /* 22 Oct 2026: staged with the Sahel pre-order (preorder-page.js): before Wed 28 Oct 08:00 UAE the teaser, then pre-order, then out */
  if (category === 'Coast') { const PO = require('./preorder-page.js');
    return PO.stageHead() + `<section class="askcta askcta-sahel">` +
      PO.inc('st0', `<div class="st0"><span class="teecta-eyebrow">The coast is next</span><h2>Sahel, the Coast Edition</h2><p>Our next edition is drawn from the coast of the UAE. Pre-order opens Wed 28 Oct.</p><p class="askcta-row"><a class="btn" href="/new/#sahel" data-track="place_sahel">See the pieces &rarr;</a><a class="btn ghost" href="/sahel/">See the page</a></p></div>`) +
      `<div class="st12"><span class="teecta-eyebrow">From the coast</span><h2>Sahel, the Coast Edition</h2><p>Nine pieces drawn from the UAE coast and the Al Qudra lakes. Designed in the UAE.</p><p class="askcta-row"><a class="btn" href="/new/#sahel" data-track="place_sahel">` + PO.inc('st1', '<span class="st1">Pre-order Sahel</span>') + `<span class="st2">Shop Sahel</span> &rarr;</a><a class="btn ghost" href="/sahel/">See the page</a></p></div></section>`; }
  const generic = /^the /.test(name);
  const an = /^[aeiou]/i.test(name) ? 'an' : 'a';   /* 16 Oct 2026: "an Al Rams Beach tee", not "a Al" */
  const msg = encodeURIComponent(generic ? `I'd wear a tee drawn from ${name}` : `I'd wear ${an} ${name} tee`);
  return `<section class="askcta"><span class="teecta-eyebrow">Not drawn yet</span><h2>Which place should be next?</h2><p>Most Sahra &amp; Beyond tees are drawn from a real place in the Emirates. ${generic ? 'Nothing from ' + esc(name) + ' yet.' : esc(name) + ' is not one of them yet.'} If it should be, say so: one tap, no form.</p><p class="askcta-row"><a class="btn" href="https://wa.me/971585449946?text=${msg}" target="_blank" rel="noopener">${generic ? 'Draw ' + esc(name) + ' next' : `I'd wear ${an} ${esc(name)} tee`}</a><a class="btn ghost" href="/t-shirts/">See the places we have drawn &rarr;</a></p></section>`;
}
/* 4 Oct 2026 (CRO panel, idea 2): a slim buy bar for guides and place pages. It appears
   once the top product strip has scrolled away, and a tap opens a size sheet that adds
   to the bag without leaving the page. Sizes come from Shopify at tap time, like the
   product page, so nothing is shown that is not in stock. */
function guideBar(p) {
  if (!p) return '';
  const img = cardShots(p)[0];
  return `<div class="gbar" id="gbar" hidden data-handle="${esc(p.id)}" data-name="${esc(p.name)}" data-aed="${esc(String(p.price))}">
    <a class="gbar-img" href="/products/${p.id}/" tabindex="-1" aria-hidden="true">${img ? `<img src="${esc(img[0])}" alt="" width="40" height="50" loading="lazy" decoding="async">` : ''}</a>
    <div class="gbar-t"><b>${esc(p.name.replace(/ — (Regular|Oversized)$/, ''))}</b><span><span class="sb-price" data-handle="${esc(p.id)}" data-aed="${esc(String(p.price))}">AED ${esc(String(p.price))}</span><span class="sb-ship-uae"> &middot; next working day in the UAE</span></span></div>
    <button type="button" class="gbar-btn" id="gbarOpen">Pick size</button>
  </div>
  <div class="gsheet" id="gsheet" hidden role="dialog" aria-modal="true" aria-label="Choose a size">
    <div class="gsheet-in">
      <div class="gsheet-h"><b>${esc(p.name)}</b><button type="button" class="gsheet-x" id="gsheetX" aria-label="Close">&#10005;</button></div>
      <p class="gsheet-sub"><span class="sb-price" data-handle="${esc(p.id)}" data-aed="${esc(String(p.price))}">AED ${esc(String(p.price))}</span> &middot; ${esc(p.fit === 'oversized' ? 'Oversized fit' : (p.garment === 'polo' ? 'One cut' : 'Regular fit'))} &middot; <a href="/size-guide/">size guide</a></p>
      <div class="gsheet-sizes" id="gsheetSizes" role="group" aria-label="Sizes"><span class="gsheet-wait">Loading sizes&hellip;</span></div>
      <p class="gsheet-msg" id="gsheetMsg" role="status" aria-live="polite"></p>
      <button type="button" class="btn gsheet-add" id="gsheetAdd" disabled>Choose a size</button>
      <p class="gsheet-foot"><span class="sb-ship-uae"><span data-sb-clock>Free next-working-day UAE delivery over AED 100</span> &middot; free 30-day returns and size exchanges</span><span class="sb-ship-gcc">GCC delivery 3–5 days &middot; 30-day returns</span><span class="sb-ship-intl">Worldwide delivery &middot; 30-day returns</span> &middot; <a href="/products/${p.id}/">full details &rarr;</a></p>
    </div>
  </div>`;
}
const GBAR_CSS = `.gbar{position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:117;display:flex;align-items:center;gap:10px;padding:8px 8px 8px 8px;border-radius:0;background:rgba(17,26,31,.94);color:#E9ECE6;box-shadow:0 10px 30px -10px rgba(0,0,0,.5);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);transform:translateY(calc(100% + 20px));transition:transform .35s cubic-bezier(.2,.7,.2,1)}
.gbar.on{transform:none}.gbar[hidden]{display:none}
.gbar-img{flex:none;width:40px;height:50px;border-radius:0;overflow:hidden;background:#111A1F}.gbar-img img{width:100%;height:100%;object-fit:cover;display:block}
.gbar-t{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.25}.gbar-t b{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:600;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.gbar-t span{font-size:12px;color:rgba(233,236,230,.75)}
.gbar-btn{flex:none;font:inherit;font-weight:600;font-size:13.5px;padding:10px 16px;border-radius:0;border:0;background:#CFDAD5;color:#111A1F;cursor:pointer}
@media(min-width:761px){.gbar{left:auto;right:24px;bottom:24px;width:360px}}
html.sb-gbar .sb-wa{bottom:calc(84px + env(safe-area-inset-bottom,0px))!important}
body.sb-gsheet-open .sb-wa,body.sb-gsheet-open .sb-fcart,body.sb-gsheet-open .gbar{display:none!important}
html.sb-gbar .sb-fcart{bottom:calc(84px + env(safe-area-inset-bottom,0px))!important}
html.sb-gbar.sb-fcart-on .sb-wa{bottom:calc(150px + env(safe-area-inset-bottom,0px))!important}
@media(min-width:761px){html.sb-gbar .sb-wa{right:400px!important;bottom:28px!important}}
.gsheet{position:fixed;inset:0;z-index:990;background:rgba(17,26,31,.55);display:flex;align-items:flex-end;justify-content:center}.gsheet[hidden]{display:none}
.gsheet-in{width:100%;max-width:480px;background:#E9ECE6;color:#111A1F;border-radius:0;padding:16px 18px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 40px rgba(0,0,0,.3)}
@media(min-width:761px){.gsheet{align-items:center}.gsheet-in{border-radius:0}}
.gsheet-h{display:flex;justify-content:space-between;align-items:center;gap:10px}.gsheet-h b{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:600;font-size:22px}
.gsheet-x{font:inherit;border:0;background:transparent;font-size:18px;cursor:pointer;padding:6px;color:#5A6568}
.gsheet-sub{margin:4px 0 12px;font-size:13.5px;color:#5A6568}.gsheet-sub a{color:#3B2F5C}
.gsheet-sizes{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:0 0 10px}.gsheet-wait{grid-column:1/-1;font-size:13px;color:#5A6568}
.gsheet-size{font:inherit;font-weight:600;font-size:15px;padding:12px 0;border-radius:0;border:1px solid rgba(17,26,31,.2);background:#fff;cursor:pointer;color:#111A1F}
.gsheet-size[aria-pressed="true"]{background:#111A1F;color:#fff;border-color:#111A1F}.gsheet-size:disabled{opacity:.45;cursor:default;text-decoration:line-through}
.gsheet-msg{min-height:18px;margin:0 0 8px;font-size:13px;color:#3B2F5C}
.gsheet-add{width:100%;display:block;text-align:center}.gsheet-add:disabled{opacity:.55}
.gsheet-foot{margin:10px 0 0;font-size:12.5px;color:#5A6568;text-align:center}.gsheet-foot a{color:#3B2F5C}`;
const GBAR_JS = `(function(){var bar=document.getElementById('gbar');if(!bar)return;
var sheet=document.getElementById('gsheet'),sizes=document.getElementById('gsheetSizes'),addB=document.getElementById('gsheetAdd'),msgEl=document.getElementById('gsheetMsg'),handle=bar.getAttribute('data-handle'),sel=null,loaded=false,on=false;
function show(v){if(v===on)return;on=v;if(v){bar.hidden=false;requestAnimationFrame(function(){bar.classList.add('on');});document.documentElement.classList.add('sb-gbar');}else{bar.classList.remove('on');document.documentElement.classList.remove('sb-gbar');setTimeout(function(){if(!on)bar.hidden=true;},400);}}
/* visible once the top strip is gone, hidden again at the closing tee block and the footer */
var top=document.querySelector('.minitee, .lg-strip, #tee, .teecta'),bottom=document.querySelector('.teecta, .askcta, .folds + .teecta'),foot=document.querySelector('footer');
var topGone=false,bottomNear=false,footNear=false;
var drawer=document.getElementById('sbDrawer');function drawerOpen(){var d=drawer||(drawer=document.getElementById('sbDrawer'));return !!(d&&d.classList.contains('on'));}
function sync(){show(topGone&&!bottomNear&&!footNear&&!drawerOpen());}
try{new MutationObserver(function(){sync();}).observe(document.body,{attributes:true,subtree:true,attributeFilter:['class']});}catch(e){}
try{if(top)new IntersectionObserver(function(es){es.forEach(function(e){topGone=!e.isIntersecting&&e.boundingClientRect.bottom<0;});sync();}).observe(top);
if(bottom&&bottom!==top)new IntersectionObserver(function(es){es.forEach(function(e){bottomNear=e.isIntersecting;});sync();}).observe(bottom);
if(foot)new IntersectionObserver(function(es){es.forEach(function(e){footNear=e.isIntersecting;});sync();}).observe(foot);}catch(e){topGone=true;sync();}
addEventListener('scroll',function(){if(top&&top.getBoundingClientRect().bottom<0!==topGone){topGone=top.getBoundingClientRect().bottom<0;sync();}},{passive:true});
function msg(t){msgEl.textContent=t||'';}
var lastFocus=null;function openSheet(){lastFocus=document.activeElement;sheet.hidden=false;document.body.style.overflow='hidden';document.body.classList.add('sb-gsheet-open');setTimeout(function(){var f=sheet.querySelector('.gsheet-size:not([disabled])')||document.getElementById('gsheetX');if(f)f.focus();},50);setTimeout(function(){if(!sheet.hidden&&sizes.querySelector('.gsheet-wait')&&!sizes.querySelector('.gsheet-size'))sizes.innerHTML='<span class="gsheet-wait">Sizes are taking a while. <a href="/products/'+handle+'/">Open the product page</a>.</span>';},9000);if(window.track)track('guide_bar_open',{item_id:handle});if(!loaded&&window.SahraCart&&SahraCart.variants){loaded=true;SahraCart.variants(handle).then(function(vs){sizes.innerHTML='';vs.forEach(function(v){var b=document.createElement('button');b.type='button';b.className='gsheet-size';b.textContent=v.title;b.setAttribute('aria-pressed','false');if(!v.availableForSale){b.disabled=true;b.setAttribute('aria-label',v.title+' sold out');}b.addEventListener('click',function(){[].forEach.call(sizes.children,function(x){x.setAttribute('aria-pressed','false');});b.setAttribute('aria-pressed','true');sel=v;addB.disabled=false;addB.textContent='Add to bag';msg('');if(window.track)track('size_select',{item_id:handle,size:v.title,via:'guide-bar'});});sizes.appendChild(b);});if(!vs.length)sizes.innerHTML='<span class="gsheet-wait">Sizes unavailable right now. <a href="/products/'+handle+'/">Open the product page</a>.</span>';}).catch(function(){loaded=false;sizes.innerHTML='<span class="gsheet-wait">Could not load sizes. <a href="/products/'+handle+'/">Open the product page</a>.</span>';});}}
function closeSheet(opts){sheet.hidden=true;if(!(opts&&opts.keepLock))document.body.style.overflow='';document.body.classList.remove('sb-gsheet-open');if(lastFocus&&lastFocus.focus&&!(opts&&opts.keepLock)){try{lastFocus.focus();}catch(e){}}}
sheet.addEventListener('keydown',function(e){if(e.key!=='Tab')return;var f=[].slice.call(sheet.querySelectorAll('button:not([disabled]),a[href],select,input')).filter(function(x){return x.offsetParent!==null;});if(!f.length)return;var first=f[0],last=f[f.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
document.getElementById('gbarOpen').addEventListener('click',openSheet);
document.getElementById('gsheetX').addEventListener('click',closeSheet);
sheet.addEventListener('click',function(e){if(e.target===sheet)closeSheet();});
addEventListener('keydown',function(e){if(e.key==='Escape'&&!sheet.hidden)closeSheet();});
addB.addEventListener('click',function(){if(!sel){msg('Choose a size first.');return;}addB.disabled=true;addB.textContent='Adding\u2026';SahraCart.add(sel.id,1,/^sahra-trail-(tee|2-in-1-short|kit)$/.test(handle)?{gift:false}:undefined).then(function(){closeSheet({keepLock:true});addB.disabled=false;addB.textContent='Add another';if(window.track)track('add_to_cart',{item_id:handle,size:sel.title,via:'guide-bar'});}).catch(function(){addB.disabled=false;addB.textContent='Add to bag';msg('Could not add. Please try again.');});});
})();`;
/* essays as folds (5 Sep 2026): products first, reading on request */
function foldsBlock(sections, eyebrow) {
  if (!Array.isArray(sections) || !sections.length) return '';
  return `<section class="folds"><span class="folds-eyebrow">${esc(eyebrow || 'The details')}</span>${sections.map(x =>
    `<details class="fold guide-sec"${x.until ? ` data-sb-until="${x.until}"` : ''}><summary><h2>${esc(x.h2)}</h2></summary><div class="content">${paras(x.body)}</div></details>`).join('')}</section>`;
}
function faqBlock(l) {
  const faqs = faqsFor(l);
  if (!faqs.length) return '';
  return `<section class="faq"><h2>Frequently asked questions</h2>${faqs.map(q => `<details><summary>${esc(q[0])}</summary><p>${esc(q[1])}</p></details>`).join('')}</section>`;
}
function newsletterBlock() {
  if (!MON.newsletterAction) return '';
  /* This block was hardcoded pre-launch copy — eyebrow, blurb, button and the
     success message all still said the first drop was "coming" and asked people
     to join a waitlist, months after the collection went on sale. Unlike
     shopBlock it never had a LAUNCHED branch. It now sells what is live and
     captures email for the NEXT drop, with the old wording kept for rollback. */
  /* 13 Nov 2026 (Faheem, email capture): the block now carries the welcome code offer, in the words of capture.js */
  const CAP = require('./capture.js').T;
  const eyebrow = LAUNCHED
    ? 'Sahra &amp; Beyond &middot; ' + CAP.eye
    : 'Sahra &amp; Beyond &middot; First drop coming';
  const blurb = LAUNCHED
    ? CAP.p   /* 23 Oct 2026: no longer "Next up: Sahel", since the block now sits on pages selling Sahel */
    : 'The first drop of original UAE-inspired tees is coming — plus the places and stories behind every design. Be first to know.';
  const btn = LAUNCHED ? CAP.btn : 'Join the waitlist';
  const ok = LAUNCHED
    ? CAP.yes
    : 'You&rsquo;re on the list. See you at the drop. &#10022;';
  const shopCta = LAUNCHED
    ? `<a class="btn news-shop" href="/shop/">Shop the collection &rarr;</a>`
    : '';
  /* 25 Oct 2026 (retention audit): this form posted to the retired Kit account and showed success
     whatever happened, so sign-ups from ~33 pages were lost. It is now a [data-waitlist] form, taken
     over by assets/sahra-welcome.js: saved to Shopify with consent, success shown only once stored. */
  return `<section class="news" data-waitlist-wrap><div class="news-stars"></div><div class="news-in">
    <span class="news-eyebrow">${eyebrow}</span>
    <h2>${LAUNCHED ? CAP.h : 'Be first to see the next drop'}</h2><p>${esc(blurb)}</p>
    ${shopCta}
    <form class="news-form" data-waitlist data-source="news" novalidate>
      <input type="email" name="email_address" placeholder="you@email.com" required aria-label="Email address">
      <button type="submit">${btn}</button>
    </form>
    <p class="news-err" data-err role="alert" style="display:none;margin:12px 0 0;font-size:15px">Please enter a valid email address.</p>
    <p class="news-ok" style="display:none;margin-top:14px;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-style:normal;font-size:18px;color:#CFDAD5">${ok}</p>
    ${LAUNCHED ? `<p class="news-ok news-ok-no" style="display:none;margin-top:14px;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-style:normal;font-size:18px;color:#CFDAD5">${CAP.no}</p>
    <p class="news-ok news-ok-sent" style="display:none;margin-top:14px;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-style:normal;font-size:18px;color:#CFDAD5">${CAP.sent}</p>
    <p class="news-fine" style="margin:14px 0 0;font-size:13px;color:rgba(255,255,255,.7)">${CAP.fine}</p>` : ''}
    </div>
    </section>`;
}
// Category hero gradients — all within the brand's desert-night palette
// (deep indigo Milky-Way sky melting to a category-tinted horizon)
const CAT_BG = {
  Camping:   'linear-gradient(160deg,#111A1F 0%,#111A1F 42%,#111A1F 74%,#111A1F 100%)',
  Wadis:     'linear-gradient(160deg,#111A1F 0%,#111A1F 44%,#3F6B3A 76%,#5A6568 100%)',
  Coast:     'linear-gradient(160deg,#111A1F 0%,#111A1F 44%,#111A1F 76%,#111A1F 100%)',
  Mountains: 'linear-gradient(160deg,#111A1F 0%,#111A1F 44%,#111A1F 76%,#5A6568 100%)',
  Dunes:     'linear-gradient(160deg,#111A1F 0%,#111A1F 42%,#111A1F 72%,#111A1F 100%)',
  Heritage:  'linear-gradient(160deg,#111A1F 0%,#111A1F 44%,#5A6568 76%,#111A1F 100%)'
};
// Packing items that apply to a location's category (always + this category + overnight-only)
function packItemsFor(l) {
  return PACKING.filter(it => {
    const s = it.show || [];
    if (!s.length) return true;
    if (s.indexOf('Overnight') !== -1) return true;
    return s.indexOf(l.category) !== -1;
  }).map(it => ({ group: it.group, name: it.name, qty: it.qty || '', note: it.note || '', query: it.query || '', overnight: (it.show || []).indexOf('Overnight') !== -1 }));
}

const CSS = `
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:Archivo,SB Fallback,system-ui,sans-serif;color:#111A1F;line-height:1.65;background:#E9ECE6;background-image:radial-gradient(1200px 600px at 50% -10%,rgba(59,47,92,.07),transparent 60%),radial-gradient(900px 500px at 100% 100%,rgba(17,26,31,.05),transparent 60%);background-attachment:scroll}
a{color:#3B2F5C}
.hdr{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:11px max(16px,calc((100% - 1240px)/2));border-bottom:1px solid rgba(17,26,31,.1);position:sticky;top:0;background:rgba(233,236,230,.9);backdrop-filter:blur(16px);z-index:50}
.sb-cats{display:none}
@media(max-width:760px){
  .sb-cats{display:flex;justify-content:space-between;gap:4px;padding:0 14px;background:#E9ECE6;border-bottom:1px solid rgba(17,26,31,.1);overflow-x:auto;scrollbar-width:none}
  .sb-cats::-webkit-scrollbar{display:none}
  html body .sb-cats a{flex:none;display:inline-flex;align-items:center;min-height:44px;padding:0 4px;font:500 14.5px/1 Archivo,SB Fallback,system-ui,sans-serif!important;letter-spacing:.01em!important;text-transform:none!important;color:#111A1F;text-decoration:none;white-space:nowrap}
  html body .sb-cats a[aria-current]{text-decoration:underline;text-underline-offset:6px;text-decoration-thickness:1.5px}
  .sb-cats a:focus-visible{outline:2px solid #3B2F5C;outline-offset:-2px}
}
/* 11 Nov 2026: the Arabic row is a little longer with the Activewear label; on the narrowest phones it steps down a size so all five fit */
@media(max-width:380px){html[lang="ar"] body .sb-cats{padding:0 10px}html[lang="ar"] body .sb-cats a{font-size:13px!important;padding:0 2px}}
.brand{display:flex;align-items:center;gap:9px;text-decoration:none}
.brand img{display:block;height:26px;width:auto}
.brand-text{display:flex;flex-direction:column;line-height:1}
.brand-sahra{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-size:15px;font-weight:600;letter-spacing:3px;color:#111A1F;text-transform:uppercase}
.brand-beyond{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:7px;letter-spacing:2.5px;color:#3B2F5C;text-transform:uppercase;margin-top:2px}
${HOUSE_CSS}
.hero-img{width:100%;max-height:420px;object-fit:cover;border-radius:0;margin:0 0 24px}
.book{margin:26px 0;padding:20px 22px;border:1px solid rgba(59,47,92,.3);background:rgba(233,236,230,.7);border-radius:0}
.book h2{margin:0 0 6px;font-size:18px}
.book p{margin:0 0 14px;color:#5A6568;font-size:14px}
.book-btn{display:inline-block;background:#111A1F;color:#fff;font-weight:700;padding:11px 20px;border-radius:0;text-decoration:none}
.book-btn.alt{background:#111A1F}
.faq{margin:30px 0}
.faq details{border-bottom:1px solid rgba(17,26,31,.12);padding:12px 2px}
.faq summary{cursor:pointer;font-weight:700;font-size:15px;color:#111A1F;list-style:none}
.faq summary::-webkit-details-marker{display:none}
.faq summary::before{content:'+ ';color:#3B2F5C;font-weight:700}
.faq details[open] summary::before{content:'– '}
.faq details p{margin:9px 0 2px;color:#5A6568;font-size:14px}
.news{position:relative;overflow:hidden;margin:34px 0;padding:44px 26px;border-radius:0;background:linear-gradient(180deg,#111A1F 0%,#111A1F 55%,#111A1F 92%);text-align:center;color:#fff}
.news-stars{position:absolute;inset:0;pointer-events:none;background-image:radial-gradient(1.6px 1.6px at 12% 26%,#fff,transparent),radial-gradient(1.2px 1.2px at 34% 14%,#fff,transparent),radial-gradient(1.5px 1.5px at 56% 30%,#fff,transparent),radial-gradient(1.2px 1.2px at 74% 16%,#CFDAD5,transparent),radial-gradient(1.6px 1.6px at 90% 32%,#fff,transparent),radial-gradient(1px 1px at 44% 52%,#fff,transparent);animation:nStar 4.5s ease-in-out infinite}
@keyframes nStar{0%,100%{opacity:.9}50%{opacity:.35}}
.news-in{position:relative;z-index:1;max-width:520px;margin:0 auto}
.news-eyebrow{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10px;letter-spacing:3.5px;text-transform:uppercase;color:#CFDAD5}
.news h2{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:600;font-size:clamp(24px,4vw,36px);line-height:1.1;color:#fff;margin:10px 0 8px}
.news h2 em{font-style:italic;color:#CFDAD5}
.news p{margin:0 0 18px;color:rgba(255,255,255,.82);font-size:14.5px}
.news-shop{display:inline-block;margin:4px 0 18px}
.news-form{display:flex;gap:8px;max-width:430px;margin:0 auto;flex-wrap:wrap;justify-content:center}
.news-form input{flex:1;min-width:200px;padding:13px 16px;border-radius:0;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.96);color:#111A1F;font-size:14px}
.news-form input:focus{outline:none;border-color:#CFDAD5}
.news-form button{padding:13px 24px;border-radius:0;border:none;background:#CFDAD5;color:#111A1F;font-weight:700;letter-spacing:.4px;cursor:pointer;transition:background .25s}
.news-form button:hover{background:#fff}
.guide-sec{margin:24px 0}
.ct-ways{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;margin:26px 0 6px}
.ct-way{display:flex;flex-direction:column;gap:5px;padding:18px 20px;background:#fff;border:1px solid rgba(17,26,31,.12);border-radius:0;text-decoration:none;color:inherit;box-shadow:0 2px 12px rgba(17,26,31,.06);transition:border-color .2s,transform .2s}
.ct-way:hover,.ct-way:focus-visible{border-color:#3B2F5C;transform:translateY(-2px)}

/* ===== About: the mark comes alive (Faheem, 14 Sep: "make the hero alive ... an
   animated render of our mark"). The four layers of mark-paths.js draw on in the
   order a hand would draw them - left ridge, right ridge, then the sun rises into
   its seat and the wordmark surfaces - while the sky behind goes from night to
   dawn. All CSS: the wipes are gradient-edged mask rects translated into place, so
   the leading edge is soft ink rather than a hard cut. Reduced-motion gets the
   finished frame. */
.ab-hero{position:relative;overflow:hidden;color:#E9ECE6;min-height:clamp(560px,82vh,880px);display:flex;align-items:center;justify-content:center;padding:clamp(28px,5vw,56px) clamp(16px,5vw,32px) clamp(40px,6vw,64px);background:#111A1F;isolation:isolate}
.ab-sky,.ab-dawn,.ab-stars,.ab-haze,.ab-grain{position:absolute;inset:0;pointer-events:none}
.ab-sky{background:linear-gradient(180deg,#111A1F 0%,#111A1F 48%,#111A1F 100%)}
.ab-dawn{background:linear-gradient(180deg,#111A1F 0%,#111A1F 34%,#111A1F 66%,#111A1F 100%);opacity:0;animation:abDawn 6s cubic-bezier(.4,0,.2,1) 1.3s both}
/* 12 Nov 2026 (brand palette): the opener is a solid ink ground, so the rising sand haze is off */
.ab-haze{display:none}
.ab-stars{background-image:radial-gradient(1.6px 1.6px at 12% 22%,#fff,transparent),radial-gradient(1.2px 1.2px at 27% 9%,#fff,transparent),radial-gradient(1.5px 1.5px at 41% 31%,#fff,transparent),radial-gradient(1.1px 1.1px at 56% 14%,#CFDAD5,transparent),radial-gradient(1.7px 1.7px at 68% 26%,#fff,transparent),radial-gradient(1.2px 1.2px at 79% 8%,#fff,transparent),radial-gradient(1.5px 1.5px at 88% 30%,#CFDAD5,transparent),radial-gradient(1px 1px at 34% 44%,#fff,transparent),radial-gradient(1px 1px at 62% 41%,#fff,transparent),radial-gradient(1.3px 1.3px at 8% 50%,#fff,transparent),radial-gradient(1px 1px at 93% 48%,#fff,transparent),radial-gradient(1.2px 1.2px at 48% 6%,#fff,transparent);opacity:.95;animation:abStars 6.5s ease-in-out 1.9s both,abTwinkle 5.5s ease-in-out infinite}
.ab-grain{opacity:.07;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");mix-blend-mode:overlay}
.ab-hero-inner{position:relative;z-index:2;width:100%;max-width:820px;margin:0 auto;text-align:center}
.ab-hero .crumbs{color:rgba(233,236,230,.7);text-shadow:0 1px 12px rgba(0,0,0,.35)}
.ab-hero .crumbs a{color:inherit}
.ab-mark{width:min(640px,86vw);margin:clamp(6px,2vw,18px) auto clamp(18px,3vw,30px);filter:drop-shadow(0 10px 30px rgba(0,0,0,.35))}
.ab-mark svg{display:block;width:100%;height:auto;overflow:visible}
.ab-ink{fill:#CFDAD5}
.ab-wipe{transform:translateX(var(--from));animation:abWipe var(--dur) cubic-bezier(.65,0,.3,1) var(--delay) both}
.ab-sun{transform-box:fill-box;transform-origin:50% 50%;opacity:0;transform:translateY(150px) scale(.72);animation:abRise 1.4s cubic-bezier(.2,.7,.2,1) 1.9s both}
.ab-sun .ab-ink{animation:abWarm 2.2s ease-in-out 2.9s both}
.ab-glow{opacity:0;animation:abGlowIn 1.8s ease-out 2.2s both,abBreathe 7s ease-in-out 4s infinite}
.ab-arabic{opacity:0;transform:translateY(38px);animation:abSurface 1.1s cubic-bezier(.2,.7,.2,1) 2.7s both}
.ab-eyebrow{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#CFDAD5;margin:0 0 10px}
.ab-hero h1{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:600;font-size:clamp(30px,4.6vw,52px);line-height:1.08;letter-spacing:-.01em;margin:0 0 14px;color:#E9ECE6;text-shadow:0 2px 24px rgba(0,0,0,.35)}
.ab-hero h1 em{font-style:italic;color:#CFDAD5}
.ab-hero .lede{font-size:clamp(16px,1.6vw,19px);line-height:1.55;color:rgba(233,236,230,.88);max-width:600px;margin:0 auto 22px;text-shadow:0 1px 12px rgba(0,0,0,.35)}
.ab-cta{display:inline-flex;align-items:center;gap:10px;padding:13px 22px;border-radius:0;background:#CFDAD5;color:#111A1F;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12.5px;letter-spacing:.12em;text-transform:uppercase;text-decoration:none;font-weight:700;transition:background .25s,transform .2s}
.ab-cta:hover{background:#fff;transform:translateY(-1px)}
.ab-copy{opacity:0;transform:translateY(14px);animation:abSurface 1s cubic-bezier(.2,.7,.2,1) both}
.ab-copy.c1{animation-delay:2.95s}.ab-copy.c2{animation-delay:3.1s}.ab-copy.c3{animation-delay:3.25s}.ab-copy.c4{animation-delay:3.4s}
@keyframes abWipe{to{transform:translateX(0)}}
@keyframes abRise{to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes abWarm{from{fill:#CFDAD5}to{fill:#CFDAD5}}
@keyframes abGlowIn{to{opacity:.72}}
@keyframes abBreathe{0%,100%{opacity:.72}50%{opacity:.5}}
@keyframes abSurface{to{opacity:1;transform:translateY(0)}}
@keyframes abDawn{to{opacity:1}}
@keyframes abHaze{to{opacity:1}}
@keyframes abStars{to{opacity:.32}}
@keyframes abTwinkle{0%,100%{filter:brightness(1)}50%{filter:brightness(.55)}}
@media(prefers-reduced-motion:reduce){
  .ab-dawn,.ab-haze,.ab-stars,.ab-wipe,.ab-sun,.ab-sun .ab-ink,.ab-glow,.ab-arabic,.ab-copy{animation:none!important}
  .ab-dawn,.ab-haze,.ab-sun,.ab-arabic,.ab-copy{opacity:1;transform:none}
  .ab-wipe{transform:translateX(0)}.ab-sun path{fill:#CFDAD5}.ab-glow{opacity:.6}.ab-stars{opacity:.32}
}
/* the page below the hero */
.ab-intro{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-size:clamp(20px,2.4vw,26px);line-height:1.45;color:#111A1F;margin:0 0 8px}
.ab-intro em{color:#3B2F5C;font-style:italic}
.ab-places{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;margin:18px 0 8px}
.ab-place{display:flex;flex-direction:column;gap:6px;padding:20px 20px 18px;border-radius:0;color:#E9ECE6;text-decoration:none;position:relative;overflow:hidden;min-height:300px;justify-content:flex-end;background:#111A1F;box-shadow:0 2px 14px rgba(17,26,31,.12);transition:transform .2s,box-shadow .2s}
@media(min-width:701px){.ab-place{min-height:400px}}
.ab-place-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;transition:transform .6s ease}
.ab-place:hover .ab-place-img{transform:scale(1.04)}
.ab-place:hover,.ab-place:focus-visible{transform:translateY(-2px);box-shadow:0 8px 24px rgba(17,26,31,.2)}
.ab-place::after{content:"";position:absolute;inset:0;z-index:1;background:linear-gradient(180deg,rgba(17,26,31,.05) 0%,rgba(17,26,31,.35) 45%,rgba(17,26,31,.82) 100%);pointer-events:none}
.ab-place>*:not(.ab-place-img){position:relative;z-index:2}
.ab-place-name{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-size:22px;line-height:1.15}
.ab-place-meta{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11.5px;letter-spacing:.1em;text-transform:uppercase;color:rgba(233,236,230,.85)}
.ab-place-blurb{font-size:14.5px;line-height:1.5;color:rgba(233,236,230,.92);text-shadow:0 1px 8px rgba(0,0,0,.45)}
.ab-place-go{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11.5px;letter-spacing:.1em;text-transform:uppercase;color:#CFDAD5;margin-top:4px}
.ab-facts{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin:16px 0 8px}
@media(max-width:600px){.ab-facts{grid-template-columns:1fr}}
.ab-fact{padding:18px 20px;background:#fff;border:1px solid rgba(17,26,31,.12);border-radius:0;box-shadow:0 2px 12px rgba(17,26,31,.06)}
.ab-fact b{display:block;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#3B2F5C;margin-bottom:6px}
.ab-fact p{margin:0;font-size:15.5px;line-height:1.55;color:#444F52}
.ab-contact-more{font-size:15px;color:#5A6568;margin-top:14px}
.ct-lab{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#3B2F5C}
.ct-val{font-size:19px;line-height:1.3;overflow-wrap:anywhere;hyphens:none}
/* the address is 23 characters - at 19px it broke mid-word inside the card */
.ct-val-em{font-size:15.5px;letter-spacing:-.01em}
.ct-sub{font-size:14px;color:#444F52}
.guide-sec h2{font-size:20px;margin:0 0 8px}
/* the fabric/cut essays fold under their heading on the buying pages: the products come first, the reading is there for whoever wants it */
.fold{border-top:1px solid rgba(17,26,31,.14);margin:0}
.fold summary{cursor:pointer;list-style:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 0}
.fold summary::-webkit-details-marker{display:none}
.fold summary h2{margin:0;font-size:19px}
.fold summary::after{content:'+';font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:20px;color:#3B2F5C;flex:none}
.fold[open] summary::after{content:'\\2212'}
.fold .content{padding:0 0 18px}
.folds{margin:28px 0;border-bottom:1px solid rgba(17,26,31,.14)}
.folds-eyebrow{display:block;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12px;letter-spacing:.09em;text-transform:uppercase;color:#3B2F5C;margin-bottom:4px}
/* ---- spec tables (size guide + fabric GSM) ------------------------------
   These had NO rules at all until 29 Aug 2026 — the size guide shipped a raw
   browser-default table on an otherwise designed page, and overflowed at 390px.
   Both tables share this block; style one, style both. Muting is done with a
   COLOUR (#5A6568, 5.6:1) and never with opacity. */
.guide-sec h3{font-size:15px;letter-spacing:.4px;text-transform:uppercase;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;color:#111A1F;margin:22px 0 4px}
.sgintent{margin:0 0 12px;font-size:14px;color:#5A6568;line-height:1.6}
.sgwrap{overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid rgba(17,26,31,.14);border-radius:0;background:#fff}
.sgwrap::-webkit-scrollbar{height:6px}
.sgwrap::-webkit-scrollbar-thumb{background:rgba(17,26,31,.2);border-radius:0}
table.sg{width:100%;border-collapse:collapse;font-size:13.5px;min-width:460px}
table.sg thead th{background:#E9ECE6;color:#111A1F;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10.5px;letter-spacing:1.4px;text-transform:uppercase;text-align:left;padding:11px 12px;white-space:nowrap;border-bottom:1px solid rgba(17,26,31,.16)}
table.sg tbody th{text-align:left;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-weight:700;color:#111A1F;background:#E9ECE6;white-space:nowrap}
table.sg th,table.sg td{padding:11px 12px;border-bottom:1px solid rgba(17,26,31,.10);vertical-align:top;line-height:1.5}
table.sg tbody tr:last-child th,table.sg tbody tr:last-child td{border-bottom:0}
table.sg td{color:#444F52}
.sz-in{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-weight:700;color:#111A1F}
.sz-sep,.sz-cm{color:#5A6568}
.sgmethod{margin:8px 0 0;padding-left:18px;font-size:14px;color:#5A6568;line-height:1.65}
.sgmethod li{margin:4px 0}
.sgnote{margin:10px 0 0;font-size:13px;color:#5A6568;line-height:1.6}
/* The GSM table carries prose, not numbers, so it needs room to breathe and a
   highlight on the two weights we actually sell. */
table.sg.gsm{min-width:540px}
table.sg.gsm td{font-size:13.5px}
table.sg.gsm tr.is-ours th,table.sg.gsm tr.is-ours td{background:#E9ECE6}
table.sg.gsm tr.is-ours th{color:#3B2F5C}
.gsm-key{display:inline-block;margin:10px 0 0;font-size:12.5px;color:#5A6568;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.3px}
.gsm-key b{color:#3B2F5C;font-weight:700}
@media(max-width:520px){
  table.sg{font-size:13px}
  table.sg th,table.sg td{padding:10px 10px}
  .sgwrap{border-radius:0}
}
/* ---- journal cards -------------------------------------------------------
   One card style for both the hub and the related strip. Auto-fill rather
   than a fixed column count, so it degrades to a single column on a phone
   without a breakpoint. Muted text is a COLOUR, never opacity. */
.jgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px;margin:14px 0 4px}
/* The border is at the CONTROL tone (.58), not the hairline tone (.14).
   A white card on the sand background is only 1.08:1 — invisible — so the
   border is the sole thing showing where the tap target is, which makes it a
   control boundary needing 3:1, not a decorative divider. At .14 it measured
   1.32:1. This is the identical mistake that made the shop filter chips
   disappear; the rule is in MASTER_BRIEF and it applies here too. */
.jcard{display:flex;flex-direction:column;gap:7px;padding:18px 18px 20px;border:1px solid rgba(17,26,31,.58);border-radius:0;background:#fff;text-decoration:none;color:inherit;transition:border-color .25s,transform .25s,box-shadow .25s}
.jcard:hover{border-color:rgba(17,26,31,.85);box-shadow:0 6px 18px rgba(17,26,31,.10);transform:translateY(-2px)}
.jcard:focus-visible{outline:2px solid #3B2F5C;outline-offset:2px}
.jkick{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#3B2F5C}
.jcard b{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:600;font-size:18px;line-height:1.25;color:#111A1F}
.jblurb{font-size:13.5px;line-height:1.6;color:#5A6568}
.jmeta{margin-top:auto;padding-top:6px;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;color:#5A6568}
.jdot{padding:0 6px;color:#5A6568}
.jbyline{margin:0 0 14px;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11.5px;letter-spacing:.4px;color:#5A6568}
/* ---- market-aware shipping copy ------------------------------------------
   All three variants ship in the HTML; CSS shows exactly one, driven by
   data-market on <html>. The UAE variant is the no-JS/crawler default, so
   Google keeps seeing precisely the content it already ranks. JS only ever
   flips an attribute — if it never runs, the site is simply its UAE self. */
.sb-ship-gcc,.sb-ship-intl{display:none}
html[data-market="gcc"] .sb-ship-uae,html[data-market="gcc"] .sb-ship-intl{display:none}
html[data-market="gcc"] .sb-ship-gcc{display:inline}
html[data-market="intl"] .sb-ship-uae,html[data-market="intl"] .sb-ship-gcc{display:none}
html[data-market="intl"] .sb-ship-intl{display:inline}
/* ---- currency selector ---------------------------------------------------
   Injected by sahra-market.js into [data-sb-curslot] ONLY when the store
   offers more than one real currency. Border is the control tone, not the
   hairline — a select the customer cannot find is the filter-chip bug again. */
.sb-curwrap{display:inline-flex;align-items:center;gap:8px}
.sb-aed-alt{display:none}html[data-price-cur]:not([data-price-cur="AED"]) .sb-aed-only{display:none}html[data-price-cur]:not([data-price-cur="AED"]) .sb-aed-alt{display:inline}
.sb-curhint{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#5A6568}
.sb-curpick{appearance:none;-webkit-appearance:none;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12px;color:#111A1F;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%2333271B' fill='none' stroke-width='1.5'/%3E%3C/svg%3E") no-repeat right 12px center;border:1px solid rgba(17,26,31,.58);border-radius:0;padding:10px 32px 10px 14px;min-height:44px;cursor:pointer}
.sb-curpick:focus-visible{outline:2px solid #3B2F5C;outline-offset:2px}
/* ---- product image auto-cycle (Faheem, 31 Aug: every shirt, everywhere,
   shows ALL its photos). Stacked absolutely per the cross-fade guard. ---- */
[data-cycle]{position:relative}
[data-cycle] img{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .6s ease-in-out;z-index:1;
  /* cover, never fill: the stack replaced per-image inline styles, and without
     an explicit object-fit these rules stretched photos to the frame (Faheem's
     mobile report). cover crops to fit; 30% keeps heads/design in frame.
     padding:0 defeats .pcard-img's 6% inset, which fought cover on real-world
     photos. */
  object-fit:cover;object-position:center 30%;padding:0}
[data-cycle] img.on{opacity:1;z-index:3;will-change:opacity}
[data-cycle] img.was{opacity:1;transition:none;z-index:2;will-change:opacity}
/* 26 Nov 2026: a card that borrows another fit's model photos says which fit the model wears */
[data-cycle]>i.cyc-worn{position:absolute;left:8px;top:8px;max-width:calc(100% - 16px);z-index:5;padding:3px 8px;border-radius:0;background:rgba(233,236,230,.92);color:#111A1F;font:500 10.5px/1.2 Archivo,SB Fallback,system-ui,sans-serif;font-style:normal;letter-spacing:0;text-transform:none;pointer-events:none}
[dir=rtl] [data-cycle]>i.cyc-worn{font-family:inherit}
[dir=rtl] [data-cycle]>i.cyc-worn{left:auto;right:8px}
/* .was is the OUTGOING frame, pinned fully opaque beneath the incoming one
   for the length of the fade. Fading both at once left the stack only 75%
   covered at the midpoint (1 - .5*.5), so the card's sand gradient pulsed
   through on every transition - read as flicker on the dark tees
   (Faheem, 2 Sep 2026). One layer fades, the other holds.
   will-change:opacity keeps the two active frames on their own compositor
   layers for the whole switch. Without it Chrome promotes a frame only while
   its opacity animates and re-rasterises the card the moment the fade ends -
   on an Android tablet that repaint shows as a sudden flash (the "sudden
   flashes" report, 2 Sep 2026). Only .on/.was are promoted: promoting all 26
   homepage frames would cost tens of MB of GPU memory on a tablet. The fade
   is .6s ease-in-out and the engine's HOLD (720ms) must stay longer. */

.sb-rot{display:none}
.sb-rot.on{display:inline}
.sb-curwrap--hdr{margin-left:4px}
.sb-curpick--hdr{min-height:34px;padding:6px 24px 6px 10px;font-size:11px;background-position:right 8px center}
@media(max-width:820px){.sb-curwrap--hdr{display:none}}
.ig{margin:30px 0}
.ig-hint{font-size:12px;color:#5A6568;margin:-4px 0 10px}
.ig-strip{display:flex;gap:14px;overflow-x:auto;padding:2px 2px 12px;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch}
.ig-strip::-webkit-scrollbar{height:6px}
.ig-strip::-webkit-scrollbar-thumb{background:rgba(17,26,31,.2);border-radius:0}
.ig-strip .ig-item{flex:0 0 auto;scroll-snap-align:start}
.ig-strip .instagram-media{margin:0!important;min-width:326px!important;width:326px!important;max-width:326px!important}
.hdr-nav{display:flex;gap:3px;min-width:0;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}
.hdr-nav::-webkit-scrollbar{display:none}
.hdr-nav a{flex:0 0 auto;padding:8px 14px;border-radius:0;font-family:Archivo,SB Fallback,system-ui,sans-serif;font-size:12.5px;font-weight:600;color:#5A6568;text-decoration:none;white-space:nowrap;transition:all .2s}
.hdr-nav a:hover{background:rgba(59,47,92,.1);color:#3B2F5C}
.hdr-nav a.active{background:#111A1F;color:#fff;box-shadow:0 4px 12px rgba(59,47,92,.3)}
main{max-width:820px;margin:0 auto;padding:clamp(24px,5vw,56px) clamp(16px,5vw,32px)}
.crumbs{font-size:12px;color:#5A6568;margin-bottom:14px}
.crumbs a{color:#5A6568;text-decoration:none}
h1{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:600;font-size:clamp(28px,5vw,44px);color:#111A1F;line-height:1.1;margin-bottom:10px}
.lede{font-size:14px;color:#3B2F5C;font-weight:600;margin-bottom:22px}
h2{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:600;font-size:24px;color:#111A1F;margin:30px 0 12px}
.place-buy{margin:22px 0}
.place-buy a{color:var(--clay-deep,#3B2F5C);text-decoration:underline;text-underline-offset:3px}
.content p{margin-bottom:16px;font-size:16.5px;color:#444F52}
/* location hero */
.loc-hero{position:relative;color:#fff;padding:clamp(44px,8vw,88px) clamp(16px,5vw,32px) clamp(96px,14vw,164px);overflow:hidden}  /* bottom padding clears the dune silhouettes so the lede is never covered */
.loc-hero::after{content:"";position:absolute;inset:0;z-index:1;background:radial-gradient(120% 80% at 80% 0%,rgba(255,255,255,.14),transparent 55%),linear-gradient(180deg,rgba(0,0,0,0),rgba(0,0,0,.3));pointer-events:none}
/* Milky-Way star layer on every location hero — the brand signature */
.loc-hero::before{content:"";position:absolute;inset:0;z-index:0;pointer-events:none;background-image:radial-gradient(1.5px 1.5px at 14% 22%,#fff,transparent),radial-gradient(1.2px 1.2px at 32% 12%,#fff,transparent),radial-gradient(1.5px 1.5px at 52% 26%,#fff,transparent),radial-gradient(1.2px 1.2px at 72% 14%,#CFDAD5,transparent),radial-gradient(1.5px 1.5px at 88% 28%,#fff,transparent),radial-gradient(1px 1px at 24% 34%,#fff,transparent),radial-gradient(1px 1px at 63% 36%,#fff,transparent);opacity:.85;animation:nStar 5s ease-in-out infinite}
.loc-hero h1::after{content:"";display:block;width:54px;height:3px;margin-top:14px;background:linear-gradient(90deg,#CFDAD5,rgba(207,218,213,0))}
.loc-hero-inner{position:relative;z-index:3;max-width:820px;margin:0 auto}
/* Shared premium hero treatment — the same visual language as the homepage:
   layered dune silhouettes, a warm horizon glow and a fine grain over the top. */
.loc-hero{isolation:isolate}
.loc-hero .dune-far,.loc-hero .dune-near{position:absolute;left:0;right:0;bottom:0;width:100%;height:clamp(70px,11vw,130px);z-index:2;pointer-events:none;display:block}
.loc-hero .dune-far{opacity:.55;transform:translateY(14%)}
.loc-hero .glow{display:none}
.loc-hero .grain{position:absolute;inset:0;z-index:4;pointer-events:none;opacity:.16;mix-blend-mode:overlay;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)' opacity='.5'/%3E%3C/svg%3E")}
@media(prefers-reduced-motion:reduce){.loc-hero::before{animation:none}}

.loc-hero .crumbs,.loc-hero .crumbs a{color:rgba(255,255,255,.85)}
.loc-emoji{font-size:56px;line-height:1;margin-bottom:6px;filter:drop-shadow(0 6px 14px rgba(0,0,0,.3))}
.loc-hero h1{color:#fff;text-shadow:0 2px 22px rgba(0,0,0,.35);margin-bottom:8px}
.loc-hero .lede,.loc-hero .crumbs{text-shadow:0 1px 12px rgba(0,0,0,.35)}
.loc-hero .lede{color:rgba(255,255,255,.96);margin-bottom:16px}
.wx{display:inline-flex;align-items:center;gap:10px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.32);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border-radius:0;padding:9px 15px;font-size:13.5px;font-weight:600;color:#fff;min-height:42px}
.wx .wx-ic{font-size:20px}
.wx .wx-temp{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:20px;font-weight:700}
.wx .wx-desc{text-transform:capitalize;opacity:.95}
/* packing */
.pack{margin:34px 0}
.pack-controls{display:flex;flex-wrap:wrap;gap:18px;margin:12px 0 18px}
.pack-controls .grp{display:flex;gap:6px;flex-wrap:wrap}
.pack-btn{padding:8px 13px;border-radius:0;border:1px solid rgba(17,26,31,.15);background:#fff;color:#444F52;font-size:13px;font-weight:600;cursor:pointer}
.pack-btn.on{background:#111A1F;border-color:#111A1F;color:#E9ECE6}
.pack-grp-title{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10px;letter-spacing:1.5px;text-transform:uppercase;color:#3B2F5C;font-weight:700;margin:18px 0 8px}
.pack-row{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid rgba(17,26,31,.1);border-radius:0;padding:11px 14px;margin-bottom:8px;box-shadow:0 2px 10px rgba(17,26,31,.04)}
.pack-row .pk-main{flex:1;min-width:0}
.pack-row .pk-name{font-size:14.5px;color:#111A1F;font-weight:500}
.pack-row .pk-note{font-size:11.5px;color:#5A6568;margin-top:2px}
.pack-row .pk-qty{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;font-weight:700;color:#3B2F5C;background:rgba(59,47,92,.12);padding:3px 9px;border-radius:0;white-space:nowrap}



.facts{background:#fff;border:1px solid rgba(17,26,31,.1);border-radius:0;padding:20px 22px;margin:26px 0;box-shadow:0 2px 12px rgba(17,26,31,.06)}
.facts h2{margin-top:0;font-size:18px}
.facts ul{list-style:none}
.facts li{padding:6px 0;border-bottom:1px solid rgba(17,26,31,.06);font-size:14px}
.facts li:last-child{border:0}
.facts strong{color:#111A1F}
.cta{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}
.btn{display:inline-block;padding:13px 26px;border-radius:0;background:#111A1F;color:#E9ECE6;text-decoration:none;font-weight:500;font-size:13px;letter-spacing:1px;text-transform:uppercase}
.btn.ghost{background:none;color:#3B2F5C;border:1px solid #3B2F5C}
.btn.ghost:hover{background:rgba(59,47,92,.08)}
.pcta .btn+.btn{margin-left:10px}
@media(max-width:520px){.pcta .btn{display:block;text-align:center}.pcta .btn+.btn{margin:10px 0 0}}
.btn.alt{background:transparent;color:#3B2F5C;border:1px solid rgba(59,47,92,.4)}
.related{margin-top:34px}
.cards{display:grid;grid-template-columns:1fr;gap:12px;margin-top:8px}
@media(min-width:620px){.cards{grid-template-columns:1fr 1fr}}
.card{display:flex;gap:12px;align-items:flex-start;background:#fff;border:1px solid rgba(17,26,31,.1);border-radius:0;padding:14px 16px;text-decoration:none;color:inherit;box-shadow:0 2px 12px rgba(17,26,31,.05);transition:transform .2s,box-shadow .2s}
.card:hover{transform:translateY(-3px);box-shadow:0 14px 30px rgba(17,26,31,.14)}
.card-emoji{font-size:26px;line-height:1.2}
.card-thumb{width:62px;height:62px;border-radius:0;background-size:cover;background-position:center;flex:0 0 auto;box-shadow:0 3px 10px rgba(17,26,31,.18)}
.card-body{display:flex;flex-direction:column;min-width:0}
.card-body strong{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-size:17px;color:#111A1F}
.card-body em{font-style:normal;font-size:11.5px;color:#3B2F5C;font-weight:600;margin:2px 0 5px}
.card-body span{font-size:13px;color:#5A6568}
.back{margin-top:26px;font-weight:700}
.ftr{max-width:820px;margin:0 auto;padding:30px clamp(16px,5vw,32px) 48px;border-top:1px solid rgba(17,26,31,.1);text-align:center;color:#5A6568;font-size:12.5px}
.ftr .soc a{margin:0 7px;font-weight:700;color:#3B2F5C;text-decoration:none}
.ftr .links{margin:12px 0}
.ftr .links a{margin:0 8px;color:#5A6568;text-decoration:none;font-size:12px}
.ftr 
/* premium brand layer */
.ftr-tagline{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-size:17px;color:#3B2F5C;margin-bottom:14px}
.ftr .legal{margin-top:10px;font-weight:600}
.ftr .legal a{text-decoration:underline;text-underline-offset:3px}
.loc-hero::before{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.14) 46%,transparent 62%);background-size:240% 100%;animation:heroSweep 9s ease-in-out infinite;pointer-events:none}
@keyframes heroSweep{0%,100%{background-position:110% 0}50%{background-position:-10% 0}}
.loc-hero h1::after{content:"";display:block;width:52px;height:3px;margin-top:12px;background:linear-gradient(90deg,#CFDAD5,rgba(207,218,213,0))}
.hdr-nav a.shopnav{color:#3B2F5C;font-weight:700}
/* shop CTA band — living night sky */
/* --- the tee inspired by this place (product cross-link) --- */
.askcta{margin:34px 0;padding:26px 24px;border:1px solid rgba(59,47,92,.3);border-radius:0;background:rgba(233,236,230,.7)}.askcta h2{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size:clamp(24px,3.4vw,34px);font-weight:600;margin:6px 0 8px}.askcta p{margin:0 0 12px;color:#5A6568;font-size:14.5px}.askcta-row{display:flex;gap:10px;flex-wrap:wrap}.askcta .btn{display:inline-block;background:#111A1F;color:#E9ECE6;font-weight:700;padding:11px 18px;border-radius:0;text-decoration:none}.askcta .btn.ghost{background:transparent;color:#3B2F5C;border:1px solid rgba(59,47,92,.5)}
.teecta{position:relative;overflow:hidden;margin:34px 0;border-radius:0;background:var(--tee,#111A1F);color:#fff;box-shadow:0 24px 60px rgba(0,0,0,.18)}
.teecta-inner{display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:0;align-items:stretch}
.teecta-img{display:block;position:relative;overflow:hidden;min-height:100%}
.teecta-img img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .7s ease}
.teecta-img:hover img{transform:scale(1.06)}
.teecta-txt{padding:34px 32px;display:flex;flex-direction:column;justify-content:center;background:rgba(0,0,0,.6);backdrop-filter:blur(2px)}   /* 25 Sep typography review: .28 left white and gold text at ~1.3:1 on the light product colours (sand, lilac) */
.teecta-eyebrow{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10px;letter-spacing:3.5px;text-transform:uppercase;color:#CFDAD5;margin-bottom:10px}
.teecta h2{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-size:clamp(24px,3.4vw,34px);font-weight:600;line-height:1.08;color:#fff;margin:0 0 10px}
.teecta p{color:rgba(255,255,255,.82);font-size:15px;line-height:1.7;margin:0 0 16px;max-width:46ch}
.teecta-meta{display:flex;flex-wrap:wrap;gap:8px 14px;margin-bottom:20px;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10.5px;letter-spacing:.8px;color:rgba(255,255,255,.72)}
.teecta .btn{align-self:flex-start;background:#CFDAD5;color:#111A1F;border:none}
.teecta .btn:hover{background:#fff}


/* ---- Living background ----------------------------------------------------
   The main pages blend colour as you scroll; these pages were flat by comparison.
   Hero: the category gradient, oversized and slowly drifting.
   Page: fixed aurora washes that shift, plus a scroll-linked tint on <body>.   */
.loc-hero{background-image:var(--hero-grad,linear-gradient(160deg,#111A1F 0%,#111A1F 40%,#111A1F 72%,#111A1F 100%));
  background-size:220% 220%;background-position:0% 30%;animation:heroDrift 26s ease-in-out infinite alternate}
@keyframes heroDrift{0%{background-position:0% 28%}50%{background-position:60% 62%}100%{background-position:100% 38%}}
body::before{content:"";position:fixed;inset:0;z-index:-2;pointer-events:none;
  background:
   radial-gradient(52% 42% at 12% 8%,rgba(17,26,31,.20),transparent 62%),
   radial-gradient(48% 40% at 88% 16%,rgba(59,47,92,.17),transparent 64%),
   radial-gradient(60% 44% at 50% 104%,rgba(17,26,31,.16),transparent 66%);
  background-size:180% 180%,170% 170%,200% 200%;
  animation:auroraDrift 34s ease-in-out infinite alternate}
@keyframes auroraDrift{
  0%{background-position:0% 0%,100% 0%,50% 100%}
  50%{background-position:40% 30%,60% 40%,40% 70%}
  100%{background-position:100% 40%,0% 60%,60% 100%}}
body::after{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;opacity:.5;
  background:radial-gradient(120% 90% at 50% -20%,var(--scroll-tint,rgba(59,47,92,0)),transparent 58%);
  transition:background .6s linear}
main,.ftr{position:relative;z-index:1}
@media(prefers-reduced-motion:reduce){
  .loc-hero,body::before{animation:none}
  body::after{transition:none}}

/* ---- Mobile navigation ----------------------------------------------------
   The links used to be display:none below the breakpoint with nothing to
   replace them, so phones had no menu at all. Hamburger + slide-down panel. */
.mnav{display:none;position:relative;z-index:120;background:none;border:0;padding:8px;margin:-8px -8px -8px 0;cursor:pointer;line-height:0}
.mnav span{display:block;width:22px;height:2px;margin:4px 0;border-radius:0;background:currentColor;transition:transform .3s,opacity .3s}
.mnav[aria-expanded="true"] span:nth-child(1){transform:translateY(6px) rotate(45deg)}
.mnav[aria-expanded="true"] span:nth-child(2){opacity:0}
.mnav[aria-expanded="true"] span:nth-child(3){transform:translateY(-6px) rotate(-45deg)}
@media(max-width:820px){
  .mnav{display:block}
  .nav-links,.hdr-nav{display:none!important}
  .m-panel{display:block;position:fixed;left:0;right:0;top:0;z-index:110;padding:78px 22px 26px;
    background:rgba(17,26,31,.97);backdrop-filter:blur(14px);
    transform:translateY(-102%);transition:transform .38s cubic-bezier(.4,0,.2,1);
    box-shadow:0 18px 50px rgba(0,0,0,.4);max-height:100dvh;overflow:auto}
  .m-panel.open{transform:translateY(0)}
  .m-panel a{display:block;padding:15px 4px;color:#E9ECE6;text-decoration:none;font-size:19px;
    border-bottom:1px solid rgba(233,236,230,.12)}
  .m-panel a:last-child{border-bottom:0}
  .m-panel a.active,.m-panel a[aria-current="page"]{color:#CFDAD5}
  .m-panel a::after{display:none!important}
  .m-close{position:absolute;top:12px;right:14px;width:44px;height:44px;display:flex;
    align-items:center;justify-content:center;background:none;border:0;cursor:pointer;
    color:#E9ECE6;font-size:34px;line-height:1;padding:0;border-radius:50%}
  .m-close:active{background:rgba(233,236,230,.12)}

  /* The mark is 300x40, so at 26px tall it renders ~195px wide and left the
     hamburger no room — the two collided on a 360px screen. */
  .logo .mark,.logo-img,.brand img{height:18px}
  .logo,.brand{min-width:0;flex:0 1 auto;overflow:hidden}
  .logo>div,.logo-text,.brand-text{white-space:nowrap}
  nav,.hdr{padding-left:16px;padding-right:16px;gap:10px}
  .mnav{flex:0 0 auto}

}
/* Narrow phones: 18px mark (135px) + wordmark + cart + burger is ~356px of
   chrome. Below 400px the wordmark tightens; below 340px only the mark stays.
   (The shop and product pages' mark is .logo-img, the homepage's is .mark -
   the 18px rule above once named only .mark, so on the shop the 195px mark
   pushed the wordmark under the cart and .logo{overflow:hidden} cut it to
   "SAH|". Faheem's phone, 2 Sep 2026.) */
@media(max-width:400px){.logo-a,.brand-sahra{font-size:13px;letter-spacing:2.5px}.logo-b,.brand-beyond{font-size:6.5px;letter-spacing:1.5px}.logo,.brand{gap:8px}}
@media(max-width:340px){.logo>div,.logo-text,.brand-text{display:none}}
@media(min-width:821px){.m-panel{display:none}}
/* ---- Product cards (category + collection blocks) -------------------------
   These classes were emitted but never styled, so 1536px mockups rendered at
   full size and blew past the viewport, with no product information at all.  */
.pcards{display:grid;grid-template-columns:repeat(auto-fill,minmax(268px,1fr));gap:22px;margin:26px 0 30px}
/* A single product (the polo) was landing in the first cell of a multi-column
   grid, so it covered half the screen and sat off to one side. */
.pcards>.pcard:only-child{grid-column:1/-1;max-width:420px;margin-inline:auto}
.pcard{position:relative;display:flex;flex-direction:column;background:#fff;border:1px solid var(--line,rgba(17,26,31,.12));border-radius:0;overflow:hidden;box-shadow:0 1px 2px rgba(17,26,31,.04);transition:box-shadow .3s,transform .3s}
.pcard:hover{box-shadow:0 14px 34px rgba(17,26,31,.13);transform:translateY(-3px)}
.pcard-img{position:relative;display:block;aspect-ratio:4/5;overflow:hidden;background:#E9ECE6}
.pcard-imglink{position:absolute;inset:0;display:block}
.pcard-img img{width:100%;height:100%;object-fit:cover;object-position:50% 30%;display:block;padding:0;transition:transform .6s ease}
/* The photo links to the product, same as the title. The anchor wraps only the
   image and sits BESIDE the zoom button rather than around it: a <button>
   inside an <a> is invalid, and the zoom control needs its own click. It is
   tabindex=-1 so keyboard users get one stop per card (the title) instead of
   two links to the same page. */
.pcard-imglink{display:block;width:100%;height:100%;position:relative;z-index:1}
.pcard:hover .pcard-img img{transform:scale(1.04)}
.pcard-zoom{position:absolute;right:10px;bottom:10px;z-index:2;border:0;border-radius:0;width:34px;height:34px;cursor:pointer;
  background:rgba(255,255,255,.92);color:#111A1F;font-size:15px;line-height:34px;text-align:center;padding:0;
  box-shadow:0 2px 8px rgba(17,26,31,.18);opacity:0;transition:opacity .25s}
.pcard:hover .pcard-zoom,.pcard-zoom:focus-visible{opacity:1}
.pcard-b{display:flex;flex-direction:column;gap:7px;padding:15px 16px 17px}
.pcard-t{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-size:18px;line-height:1.25;color:#111A1F;text-decoration:none}
.pcard-t:hover{color:var(--clay,#3B2F5C)}
.pcard-place{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10px;letter-spacing:1.4px;text-transform:uppercase;color:#5A6568}
.pcard-spec{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}
.pcard-img .cut-b{position:absolute;left:8px;bottom:8px;z-index:2;font:600 10.5px/1 Archivo,SB Fallback,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;font-style:normal;padding:5px 8px;border-radius:0;background:rgba(17,26,31,.82);color:#E9ECE6;pointer-events:none}
.pcard-spec span{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:9.5px;letter-spacing:.8px;text-transform:uppercase;
  border:1px solid var(--line,rgba(17,26,31,.14));border-radius:0;padding:3px 8px;opacity:1}
.pcard-col{display:flex;align-items:center;gap:7px;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10px;letter-spacing:.8px;text-transform:uppercase;opacity:1}
.pcard-sw{width:15px;height:15px;border-radius:0;border:1px solid rgba(0,0,0,.22);box-shadow:inset 0 0 0 1px rgba(255,255,255,.3);flex:0 0 auto}
.pcard-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:6px;padding-top:11px;border-top:1px solid var(--line,rgba(17,26,31,.1))}
.pcard-p{font-weight:700;font-size:15px}
.pcard-cta{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10.5px;letter-spacing:1.2px;text-transform:uppercase;color:var(--clay,#3B2F5C);text-decoration:none;border-bottom:1px solid currentColor;padding-bottom:1px}
/* zoom overlay */
#pzoom{position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;background:rgba(17,26,31,.92);padding:24px}
#pzoom.on{display:flex}
#pzoom img{max-width:92vw;max-height:88vh;width:auto;height:auto;object-fit:contain;border-radius:0}
#pzoom button{position:absolute;top:18px;right:22px;background:none;border:0;color:#fff;font-size:30px;line-height:1;cursor:pointer}
@media(max-width:560px){.pcards{grid-template-columns:1fr 1fr;gap:14px}.pcard-b{padding:12px}.pcard-t{font-size:15px}.pcard-zoom{opacity:1}}
@media(max-width:760px){.teecta-inner{grid-template-columns:1fr}.teecta-img{aspect-ratio:4/3}.teecta-txt{padding:26px 22px}}
.shopcta{position:relative;overflow:hidden;margin:34px 0;border-radius:0;padding:34px 26px;text-align:center;color:#fff;background:linear-gradient(180deg,#111A1F 0%,#111A1F 55%,#111A1F 90%)}
.shopcta .stars,.shopcta .stars2{content:"";position:absolute;inset:0;pointer-events:none;background-image:radial-gradient(1.6px 1.6px at 12% 28%,#fff,transparent),radial-gradient(1.2px 1.2px at 32% 14%,#fff,transparent),radial-gradient(1.6px 1.6px at 54% 34%,#fff,transparent),radial-gradient(1.2px 1.2px at 71% 18%,#fff,transparent),radial-gradient(1.6px 1.6px at 88% 30%,#fff,transparent),radial-gradient(1px 1px at 44% 52%,#fff,transparent);animation:ctaTwinkle 4.5s ease-in-out infinite}
.shopcta .stars2{background-image:radial-gradient(1.2px 1.2px at 22% 44%,#CFDAD5,transparent),radial-gradient(1.5px 1.5px at 62% 12%,#CFDAD5,transparent),radial-gradient(1px 1px at 80% 48%,#fff,transparent),radial-gradient(1.4px 1.4px at 8% 12%,#fff,transparent);animation-delay:2.2s}
@keyframes ctaTwinkle{0%,100%{opacity:.9}50%{opacity:.3}}
.shopcta .shoot{position:absolute;top:16%;left:-12%;width:110px;height:1.5px;background:linear-gradient(90deg,transparent,#E9ECE6);border-radius:0;transform:rotate(9deg);animation:ctaShoot 7.5s ease-in infinite;pointer-events:none}
@keyframes ctaShoot{0%,64%{left:-12%;opacity:0}68%{opacity:1}78%,100%{left:104%;opacity:0}}
.shopcta-eyebrow{position:relative;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10px;letter-spacing:3.5px;text-transform:uppercase;color:#CFDAD5;margin-bottom:10px}
.shopcta h2{position:relative;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:600;font-size:clamp(24px,4.4vw,36px);color:#fff;margin:0 0 8px;line-height:1.12}
.shopcta h2 em{font-style:italic;color:#CFDAD5}
.shopcta p{position:relative;color:rgba(255,255,255,.85);font-size:14.5px;max-width:460px;margin:0 auto 18px}
.shopcta .btn{position:relative;background:#fff;color:#111A1F;border-radius:0;padding:12px 26px}
.shopcta .btn:hover{background:#CFDAD5}
@media(prefers-reduced-motion:reduce){.loc-hero::before,.shopcta .stars,.shopcta .stars2,.shopcta .shoot{animation:none}}
`;

// injected: product-card CSS for the collection module
/* One robots meta for every page (handover item 25): indexable pages allow large image
   previews and full snippets; gated pages (unreviewed Arabic, drafts) are noindex,follow. */
function robotsMeta(noindex) { return `<meta name="robots" content="${noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large,max-snippet:-1'}">`; }
function footerHtml(ar) {
  /* 24 Nov 2026: the account links moved into the guides block ("Follow Sahra & Beyond", brand-entity.js) so every page has them once */
  return `${ar ? '' : `<div class="ftr-tagline">${esc(TAGLINE)}</div>`}
  <div class="links"><a href="/account/">My account</a> · <a href="/passport/">The Sahra Passport</a> · <a href="/about/">About us</a> · <a href="/contact/">Contact</a></div>
  ${FG.guidesHtml(null, AR_CORE_PUBLIC)}
  ${IG.footerRowHtml()}
  <div class="links" style="margin:10px 0 2px"><span data-sb-curslot></span></div>
  <div class="links" style="font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10px;letter-spacing:1.6px;text-transform:uppercase;opacity:.75">Visa · Mastercard · Apple Pay · Google Pay · Shop Pay · <img class="sb-tlogo sb-tlogo-foot" src="/assets/tabby-badge.svg" alt="Tabby" width="41" height="16" decoding="async"></div>
  <div class="links legal"><a href="/policies.html#shipping">Shipping</a> · <a href="/policies.html#returns">Returns &amp; refunds</a> · <a href="/policies.html#terms">Terms of sale</a> · <a href="/policies.html#privacy">Privacy</a> · <a href="/contact/">Contact &amp; business details</a> <span class="ft-wa"> &middot; <a href="https://wa.me/971585449946" target="_blank" rel="noopener">WhatsApp us</a></span></div>
  <div class="links ft-notop" style="font-size:12.5px;max-width:520px;margin:8px auto 10px;opacity:.85">Sahra &amp; Beyond is a UAE clothing brand. Our place guides are free and independent: we don&rsquo;t run, sell or book tours, trips or transport.</div>
  <div>© ${new Date().getFullYear()} Sahra &amp; Beyond · ${LAUNCHED ? '<a href="/shop/" style="color:#3B2F5C;font-weight:600;text-decoration:none">Shop the tees</a>' : '<a href="/#join" style="color:#3B2F5C;font-weight:600;text-decoration:none">Join the waitlist</a>'}</div>`;
}

// Which top-nav item should read as current, derived from the page slug.
// Previously every category page claimed 'tshirts' (so /polos/ highlighted T-Shirts)
// and the commerce pages passed nothing (so they fell back to Home).
function navKeyFor(slug) {
  const s = String(slug || '').replace(/\/index\.html$/, '').replace(/^\/|\/$/g, '');
  if (s === 'polos') return 'polos';
  if (s === 't-shirts' || s.startsWith('t-shirts/') || /^(mountain|desert)-t-shirts$/.test(s)) return 'tshirts';
  if (s === 'places' || s.startsWith('locations/')) return 'places';
  if (s === 'about') return 'about';
  if (s === 'shop') return 'shop';
  return 'none';   // guides, gifts, fabric, size guide: nothing highlighted
}
const HEROES = require('./heroes.js');
const CORP = require('./corporate-page.js');
const SAFARI = require('./safari-wear.js'), RANGE = require('./range.js');   /* r208 */
/* r210 (29 Dec 2026, Faheem): the /shop/ description; the price is the lowest T-shirt price in the product data */
const shopDesc = () => `UAE-inspired graphic T-shirts, polos, hoodies and running wear, designed in the UAE. Tees from AED ${RANGE.prices(RANGE.tees())[0]}. Next-day UAE delivery; pay by card, Apple Pay or Tabby.`;
/* 10 Nov 2026 (site scorecard, navigation 5.6 of 10: on a phone nothing showed the range until the menu was opened;
   Faheem: "Phone category row"). A row of category links under the header, phones only, on the listing and guide pages
   (body class buy-page). Not on product pages, the question pages or the range pages, which have their own way in. */
/* 11 Nov 2026 (Faheem: "In category row, Sahra trail should actually be activewear. Sahra trail is a sub brand, not a category"):
   the fourth link is named for the category, Activewear. It still opens the Sahra Trail range page (Faheem, shown both: "Yes, but link to
   the Trail page"), and it is underlined on that page and on the Activewear category page. */
const CAT_ROW = [['/t-shirts/', 'T-shirts'], ['/polos/', 'Polos'], ['/hoodies/', 'Hoodies'], ['/trail/', 'Activewear'], ['/shop/', 'Shop all']];
function catRow(bodyClass, canonical) {
  if (!/\bbuy-page\b/.test(bodyClass || '') || /\b(q-page|feed-page|shop-page)\b/.test(bodyClass || '')) return '';
  const here = String(canonical || '').replace(/^https?:\/\/[^/]+/, '').replace(/^\/ar\//, '/');
  return `<nav class="sb-cats" aria-label="Shop by category">${CAT_ROW.map(([h, t]) => `<a href="${h}"${here === h ? ' aria-current="page"' : (h === '/trail/' && here === '/activewear/') ? ' aria-current="true"' : ''} data-track="cat_row">${t}</a>`).join('')}</nav>\n`;
}
function shell({ title, desc, canonical, jsonld, bodyHtml, image, activeNav = 'none', bodyClass = '',
                 lang = 'en', altHref = null, noindex = false, guide = false }) {
  /* 16 Oct 2026: guide pages (places, topic guides, hikes) carry data-guide on <html>: the green WhatsApp
     button and the footer WhatsApp link are hidden there, because visitors read them as a tour desk. */
  if (/\/(locations|places|trail\/hikes)\//.test(String(canonical || ''))) guide = true;
  /* Arabic (21 Sep). One shell, two languages - a forked copy would drift within a
     week. `lang` flips the html attributes, the font request, the nav labels and an
     RTL layer; `altHref` is this page's counterpart in the other language and drives
     hreflang both ways; `noindex` holds /ar/ out of the index until Faheem has read
     the Arabic. Everything else is shared. */
  const AR = lang === 'ar';
  /* 23 Oct 2026: photo heroes replace the plain gradient banners (heroes.js) */
  if (!AR && bodyHtml) { const hs = String(canonical || '').replace(SITE, '').replace(/^\/|\/$/g, ''); bodyHtml = HEROES.eager(HEROES.apply(hs, bodyHtml)); }
  /* 10 Nov 2026 (Stage 3): the house look for listing pages, after every other stylesheet (house.js) */
  if (bodyHtml && /\bls-page\b/.test(bodyClass || '')) bodyHtml = require('./house.js').CSS + bodyHtml;
  // SERPs truncate around 60 chars; the brand suffix is the first thing to go.
  if (title.length > 60 && / \| Sahra & Beyond$/.test(title)) title = title.replace(/ \| Sahra & Beyond$/, '');

  /* 8 Dec 2026 (SEO audit): 84 pages shared the site icon as their link preview. A page without its own image now shares
     its hero photo (heroes.js), else the brand photo the home page uses. The Arabic mirror copies this tag. */
  const heroSrc = (() => { const k = String(canonical || '').replace(SITE, '').replace(/^\/|\/$/g, '').replace(/^ar\//, ''); const h = HEROES.HERO && (HEROES.HERO[k] || HEROES.HERO[k.replace(/\//g, '-')]); return h && fs.existsSync(path.join(__dirname, h[0])) ? `${SITE}/${h[0]}` : ''; })();
  const ogImg = image || heroSrc || `${SITE}/shirts/alquaa-dune-front.jpg`;
  const nav = (href, label, key) => `<a href="${href}"${activeNav === key ? ' class="active"' : ''}>${label}</a>`;
  /* Faheem, 13 Sep: Contact belongs in the menu. 'Home' comes out rather than the bar
     growing to eight items - the logo already links home, and three of eleven audit
     personas concluded the site had no contact details at all. */
  /* The Arabic nav lists only what EXISTS in Arabic. Pass 1 is the commercial
     core, so Places / T-Shirts / Polo are not linked from it - sending an Arabic
     reader to an English page from the main nav is worse than not offering it.
     They stay reachable through the language switcher and the footer. */
  const navHtml = AR
    ? nav('/ar/#collection', '\u0627\u0644\u0645\u062c\u0645\u0648\u0639\u0629', 'collection')
      + ((LAUNCHED || REVEALED) ? nav('/ar/shop/', '\u0627\u0644\u0645\u062a\u062c\u0631', 'shop') : '')
      + nav('/ar/about/', '\u0645\u0646 \u0646\u062d\u0646', 'about')
      + nav('/ar/contact/', '\u062a\u0648\u0627\u0635\u0644 \u0645\u0639\u0646\u0627', 'contact')
    : nav('/#collection', 'Collection', 'collection') /* the homepage ring (8 Sep) */ + ((LAUNCHED || REVEALED) ? nav('/shop/', 'Shop', 'shop') : '') + nav('/places/', 'Places', 'places') + nav('/t-shirts/', 'T-Shirts', 'tshirts') + nav('/polos/', 'Polos', 'polos') + nav('/about/', 'About', 'about') + nav('/contact/', 'Contact', 'contact');
  return `<!doctype html>
<html lang="${lang}"${AR ? ' dir="rtl"' : ''} data-market="uae"${guide ? ' data-guide' : ''}>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script>/* Repeat visits: set the market before first paint so the shipping
copy never flashes UAE-then-swaps. First visits paint the UAE default (which
is also what crawlers index) and sahra-market.js corrects after /api/geo. */
try{var g=sessionStorage.getItem('sb_geo');if(g&&/^[A-Z]{2}$/.test(g)){document.documentElement.setAttribute('data-market',g==='AE'?'uae':(['SA','QA','OM','BH','KW'].indexOf(g)>-1?'gcc':'intl'));}}catch(e){}</script>
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
${robotsMeta(noindex)}\n${altHref && !noindex ? `<link rel="alternate" hreflang="${AR ? 'en' : 'ar'}" href="${esc(altHref)}">\n` + `<link rel="alternate" hreflang="${lang}" href="${esc(canonical)}">\n` + `<link rel="alternate" hreflang="x-default" href="${esc(AR ? altHref : canonical)}">` : ''}
<meta name="theme-color" content="#3B2F5C">
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImg)}">${/\/uploads\/og\//.test(ogImg) ? '\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">' : ''}\n<meta property="og:locale" content="${AR ? 'ar_AE' : 'en_AE'}">
<meta property="og:site_name" content="Sahra & Beyond">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(ogImg)}">
<link rel="manifest" href="/manifest.json">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
${require('./ga4.js').GA4_HEAD}
<!-- Meta Pixel + Conversions API -->
<script src="/assets/meta-pixel.js" defer></script>
<noscript><img height="1" width="1" style="display:none" alt="" src="https://www.facebook.com/tr?id=1392180882887027&ev=PageView&noscript=1"></noscript>
<script type="application/ld+json">${JSON.stringify(jsonld)}</script>
<style>${CSS}${PLACES.TABLE_CSS}${FG.FOOT_GUIDES_CSS}${IG.CSS}${GBAR_CSS}${FITPAIR_CSS}${bodyClass === "lg-page" ? PLACES.PLACE_CSS : ""}
/* ---- Mobile polish --------------------------------------------------------
   Measured at 390px on the live site: footer links were 15-21px tall, filter
   chips 38px, the waitlist input 20px, gallery arrows 38px. Apple/Google both
   ask for ~44px. Everything below is scoped to phones only. */
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
img,svg,video{max-width:100%;height:auto}
/* NOT canvas: a WebGL canvas's intrinsic size is its DPR-scaled drawing
   buffer (setPixelRatio x3 on phones), and Three.js setSize(w,h,false)
   deliberately leaves styling to CSS. Clamping it with max-width/height:auto
   rendered the hero ~60% wide on high-DPR phones. Full-bleed canvases are
   sized explicitly instead. */
#hero-canvas,.hero canvas,.shophero canvas,canvas.fill{width:100%!important;height:100%!important;max-width:none}
@media(max-width:820px){
  html,body{overflow-x:hidden}
  /* clip, not hidden: hidden turns body into a scroll container, which silently disables every position:sticky below it (the guide tab bar never stuck on phones; 30 Sep 2026) */
  @supports(overflow:clip){html,body{overflow-x:clip}}
  /* comfortable, thumb-sized targets */
  .foot-links a,.links a,.foot-soc a,.soc a,.crumbs a,.back a,.catnav a,
  .eyebrow.plink,.pm-gps,.read-place,.fitswap,.size-guide-link,.tag-invite a{
    display:inline-flex;align-items:center;min-height:44px;padding-top:2px;padding-bottom:2px}
  .foot-links a,.links a{width:100%}
  button.filt,.filt,.nav-arrow,.pcard-zoom,.pcard-t,.pcard-cta,.filt-clear,.filt-linkish,.chip,.btn,button.cta,.cta,
  .pdp-link,.lb-close,.drawer-close,.mnav,.logo,.skip-link{
    min-height:44px}
  /* dismiss controls need to be easy to hit, not just tall */
  /* Close buttons hold text, so inline-flex centres them correctly. The
     hamburger holds three <span> bars — inline-flex laid them out in a ROW and
     rendered the icon as one wide line across the wordmark. It stays a block. */
  .lb-close,.drawer-close{min-width:44px;display:inline-flex;align-items:center;justify-content:center}
  .mnav{display:block;min-width:44px;min-height:44px;padding:11px;margin:-11px -11px -11px 0}
  .nav-arrow{min-width:44px;min-height:44px}
  /* 16px minimum stops iOS zooming the page when a field is focused */
  /* 16px on FIELDS ONLY - buttons don't trigger iOS zoom and blowing up
     their label wraps the filter chips */
  input,select,textarea{font-size:max(16px,1em);min-height:48px;padding:12px 14px}
  .wl-form input{min-height:48px}
  /* respect the notch / home indicator */
  body{padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)}
  footer{padding-bottom:calc(24px + env(safe-area-inset-bottom))}
  /* stop long words and URLs forcing a sideways scroll */
  h1,h2,h3,p,li,a{overflow-wrap:break-word}
  /* iOS renders background-attachment:fixed badly; keep gradients in flow */
  body,.loc-hero,.hero{background-attachment:scroll!important}
  /* keep the drift alive on phones, just a gentler zoom so it reads as
     movement rather than a cut-off wash */
  .loc-hero{background-size:150% 150%}
}
@media(hover:none){*{-webkit-tap-highlight-color:rgba(207,218,213,.25)}}

${RV.CSS}
</style>
<link rel="stylesheet" href="/assets/sahra-sky.css">
<link rel="stylesheet" href="/assets/sahra-cart.css">
${AR ? `<style data-rtl>
/* ---------------------------------------------------------------- Arabic
   Paired to the Latin system rather than bolted on. SB Display is a
   high-contrast classical serif; Noto Kufi Arabic is its closest Arabic relative - a
   Naskh cut from the Bulaq types, with the same formality. Archivo carries the
   UI in Latin; Noto Sans Arabic is the neutral, wide-weight companion.
   SB Label has NO Arabic coverage at all, so every eyebrow and label that
   used it falls back to Plex here.

   Four things break Arabic if they are inherited from the Latin styles, and
   all four are set across this site:
     1. letter-spacing - Arabic is a CONNECTED script. Any tracking pulls the
        joins apart and renders the word as loose disconnected glyphs. It must
        be zero, everywhere, with no exceptions.
     2. font-size-adjust - the .44 value exists to make Cormorant match
        Playfair's cap height. Applied to an Arabic face it rescales against a
        Latin x-height that Arabic does not have, and the type comes out wrong.
     3. text-transform:uppercase - Arabic has no letter case. Harmless in
        theory, but it also suppresses nothing, so it is cleared for honesty.
     4. font-style:italic - there is no italic in Arabic typography; a browser
        will synthesise a slant, which reads as a rendering fault.
   ---------------------------------------------------------------------- */
[dir="rtl"]{
  --serif:'Noto Kufi Arabic', 'SB Display',system-ui,sans-serif;
  --sans:'Noto Sans Arabic', Archivo, system-ui, sans-serif;
  --mono:'Noto Sans Arabic', Archivo, system-ui, sans-serif;
}
[dir="rtl"] body,[dir="rtl"] p,[dir="rtl"] li,[dir="rtl"] a,[dir="rtl"] span,
[dir="rtl"] div,[dir="rtl"] button,[dir="rtl"] input,[dir="rtl"] label,
[dir="rtl"] td,[dir="rtl"] th{
  font-family:var(--sans);
}
[dir="rtl"] h1,[dir="rtl"] h2,[dir="rtl"] h3,[dir="rtl"] h4,
[dir="rtl"] .wordmark,[dir="rtl"] .logo{
  font-family:var(--serif);
}
/* the four inheritance traps, cleared site-wide */
/* html[dir=rtl], not [dir=rtl]: specificity (0,1,1) not (0,1,0). The legibility
   layer is injected AFTER this block and pins .eyebrow/.card-place/.sb-price and
   ~30 other classes to letter-spacing:.09em!important at (0,1,0). Equal
   specificity + equal !important = source order wins, and it is later - so the
   reset LOST. Measured: an .eyebrow holding Arabic computed to 1.17px tracking,
   which pulls a connected script into loose disconnected glyphs. The three
   current /ar/ pages dodge it only because they use .ar-* classes; it would have
   bitten the moment Arabic reached the shop and product templates.
   ::before/::after are included because bare * does not match generated content. */
html[dir="rtl"] *,
html[dir="rtl"] *::before,
html[dir="rtl"] *::after{
  letter-spacing:0!important;
  font-size-adjust:none!important;
  text-transform:none!important;
  font-style:normal!important;
  font-variant-ligatures:normal;
}
/* The reset above is scoped by ANCESTOR, so it also flattened the Latin wordmark
   that sits inside the RTL page - .brand-sahra lost its designed 3px tracking and
   computed to normal. Isolation fixes bidi ORDER, not tracking. Put it back. */
html[dir="rtl"] .brand-sahra{letter-spacing:3px!important}
html[dir="rtl"] .brand-beyond{letter-spacing:2.5px!important}
/* Latin-tuned underline offset collides with Arabic sub-baseline strokes and the
   tanween in this copy (غرامًا). Relative, so it scales with the type. */
[dir="rtl"] a{text-underline-offset:.15em}
/* Arabic sits smaller than Latin at the same point size and needs more leading;
   these are ratios, so every responsive size rule upstream still governs. */
[dir="rtl"] body{font-size:1.06em;line-height:1.85}
[dir="rtl"] h1,[dir="rtl"] h2,[dir="rtl"] h3{line-height:1.45}
/* mirror the things that were pinned to a physical side */
[dir="rtl"] .crumbs,[dir="rtl"] .back,[dir="rtl"] .eyebrow,
[dir="rtl"] .prod-txt,[dir="rtl"] .foot-links,[dir="rtl"] .links{text-align:right}
[dir="rtl"] .hdr-nav,[dir="rtl"] .nav-links{flex-direction:row-reverse}
/* Latin fragments inside Arabic - prices, GSM, the wordmark, codes - must run
   LTR inside the RTL flow or the digits and units reorder on screen. */
/* Latin-only brand furniture must be ISOLATED from the RTL flow. Without this
   the bidi algorithm reorders "SAHRA & BEYOND" to "Sahra / Beyond &" and the
   copyright line to "2026 \u00a9" \u2014 the ampersand and the symbol are neutral
   characters, so they take the paragraph direction unless told otherwise.
   isolate, not embed: these are self-contained runs, not quotes inside Arabic. */
[dir="rtl"] .brand,[dir="rtl"] .brand-text,[dir="rtl"] .brand-sahra,
[dir="rtl"] .brand-beyond,[dir="rtl"] .logo,[dir="rtl"] .wordmark,
[dir="rtl"] .ftr-tagline,[dir="rtl"] .ftr small,[dir="rtl"] .ftr-legal{
  direction:ltr;unicode-bidi:isolate;
}
/* the footer is still English in pass 1; keep it reading left-to-right as a
   block rather than half-mirrored, which is harder to read than either. */
[dir="rtl"] .ftr{direction:ltr;text-align:center}
/* ---- Arabic core page layout ---- */
.ar-main{max-width:820px;margin:0 auto;padding:118px 22px 70px;text-align:right}
.ar-hero{padding:18px 0 34px;border-bottom:1px solid rgba(207,218,213,.28)}
/* 24 Sep: the Arabic home opened on text alone; the English home leads with the lake photograph */
.ar-hero-img{margin:0 0 22px;border-radius:0;overflow:hidden;aspect-ratio:16/10;background:#111A1F}
.ar-hero-img img{width:100%;height:100%;object-fit:cover;object-position:50% 38%;display:block}
@media(max-width:700px){.ar-hero-img{aspect-ratio:4/3}}
.ar-eyebrow{font-family:var(--sans);font-size:12.5px;color:#3B2F5C;margin:0 0 14px}
.ar-main h1{font-size:clamp(34px,6.4vw,54px);line-height:1.35;margin:0 0 18px;color:#111A1F}
.ar-main h2{font-size:clamp(25px,4vw,34px);margin:0 0 14px;color:#111A1F}
.ar-main h3{font-size:20px;margin:0 0 6px;color:#111A1F}
.ar-lede{font-size:17px;color:#444F52;margin:0 0 22px;max-width:60ch}
.ar-main p{color:#444F52}
.ar-cta{margin:26px 0 16px}
.ar-btn{display:inline-block;background:#111A1F;color:#E9ECE6;text-decoration:none;
  padding:15px 30px;border-radius:0;font-size:16px;min-height:52px;line-height:22px}
.ar-btn:hover{background:#3B2F5C}
.ar-fine{font-size:13.5px;color:#5A6568;margin:10px 0 0}
.ar-sec{padding:38px 0;border-bottom:1px solid rgba(17,26,31,.10)}
.ar-sec:last-child{border-bottom:0}
.ar-places{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:20px;margin-top:22px}
.ar-place{border:1px solid rgba(17,26,31,.16);border-radius:0;padding:20px}
.ar-emirate{font-size:13px;color:#3B2F5C;margin:0 0 8px}
.ar-edition{background:rgba(207,218,213,.10);border-radius:0;padding:30px 24px;border-bottom:0}
@media(max-width:700px){.ar-main{padding:84px 18px 56px}.ar-hero{padding-top:6px}}
/* ---- Arabic product pages + shop (23 Sep 2026) ---- */
.ar-main.arp{max-width:1120px;padding-top:92px}
.arp-top>*{min-width:0}
.arp-price .sb-price{font-size:26px!important;font-weight:700!important;letter-spacing:.01em!important;color:#111A1F!important}
.arp-tile-p .sb-price{font-size:16px!important;font-weight:700!important;letter-spacing:.01em!important;color:#111A1F!important}
.arp-crumb{font-size:13.5px;color:#5A6568;margin:0 0 16px}
.arp-crumb a{color:#3B2F5C}
.arp-top{display:grid;grid-template-columns:1.05fr .95fr;gap:40px;align-items:start}
.arp-main{position:relative;aspect-ratio:4/5;border-radius:0;overflow:hidden;background:#CFDAD5}
.arp-main img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .35s}
.arp-main img.on{opacity:1}
.arp-thumbs{display:flex;gap:8px;margin-top:10px;overflow-x:auto;padding-bottom:4px}
.arp-thumbs button{flex:0 0 64px;height:80px;padding:0;border:1px solid rgba(17,26,31,.25);border-radius:0;overflow:hidden;background:none;cursor:pointer;opacity:.75}
.arp-thumbs button.on{opacity:1;border-color:#3B2F5C}
.arp-thumbs img{width:100%;height:100%;object-fit:cover;display:block}
.arp-model{font-size:14px;color:#444F52;margin:8px 0 0}
.arp-buy{background:#E9ECE6;border:1px solid rgba(17,26,31,.1);border-radius:0;padding:24px 24px 20px;box-shadow:0 14px 40px rgba(17,26,31,.08)}
.arp-buy h1{font-size:clamp(30px,4.4vw,44px);margin:0 0 8px}
.arp-fabric{font-size:14.5px;color:#444F52;margin:0 0 8px}
.arp-rating{display:inline-flex;gap:6px;align-items:center;color:#444F52;text-decoration:none;font-size:14.5px;margin:0 0 6px}
.arp-stars{color:#3B2F5C;letter-spacing:1px}
.arp-price{font-size:26px;font-weight:700;color:#111A1F;margin:6px 0 8px}
.arp-bundle{font-size:14.5px;color:#3B2F5C;margin:0 0 6px}
.arp-ship{font-size:14px;color:#444F52;margin:0 0 16px}
.arp-sizes-l{display:flex;justify-content:space-between;font-size:15px;margin:0 0 8px;color:#111A1F}
.arp-sizes-l a{color:#3B2F5C}
.arp-sizes{display:flex;gap:9px;flex-wrap:wrap;margin:0 0 12px}
.arp-size{min-width:60px;height:50px;padding:0 12px;border:1px solid rgba(17,26,31,.32);border-radius:0;background:#fff;color:#111A1F;font-size:17px;cursor:pointer}
.arp-size.sel{background:#CFDAD5;border-color:#CFDAD5}
.arp-left{display:block;font-size:11px;font-weight:700;line-height:1.1;color:#3B2F5C;white-space:nowrap}
.arp-size.sel .arp-left{color:#111A1F}
.arp-stock{margin:0 0 10px;font-size:14px;font-weight:700;color:#3B2F5C}
.arp-size:disabled{text-decoration:line-through;color:#5A6568;border-style:dashed;background:transparent;cursor:not-allowed}
.arp-fit{font-size:15px;line-height:1.7;color:#111A1F;background:rgba(255,255,255,.6);border:1px solid rgba(17,26,31,.14);border-radius:0;padding:10px 12px;margin:0 0 12px}
.arp-fit a{color:#3B2F5C}
.arp-add,.arp-now{display:block;width:100%;min-height:54px;border-radius:0;font-size:17px;cursor:pointer;font-family:inherit}
.arp-add{background:#111A1F;color:#E9ECE6;border:0;margin:0 0 8px}
.arp-add:disabled{background:transparent;color:#5A6568;border:1px solid #5A6568;cursor:default}
.arp-now{background:transparent;color:#111A1F;border:1px solid rgba(17,26,31,.5)}
.arp-msg{min-height:1.4em;font-size:14.5px;color:#3F6B3A;margin:8px 0 0}
.arp-reassure{font-size:14px;line-height:1.7;color:#444F52;margin:6px 0 10px}
.arp-reassure a{color:#3B2F5C}
.arp-trust{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13.5px;color:#444F52;margin:0}
.arp-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-top:16px}
.arp-card{border:1px solid rgba(17,26,31,.14);border-radius:0;padding:16px}
.arp-card h3{font-size:18px}
.arp-spec,.arp-list{padding-inline-start:20px;line-height:1.9;color:#444F52}
.arp-colour{display:flex;align-items:center;gap:8px;color:#444F52}
.arp-sw{width:16px;height:16px;border-radius:0;border:1px solid rgba(0,0,0,.25);display:inline-block}
.arp-faq{border-bottom:1px solid rgba(17,26,31,.12);padding:12px 0}
.arp-faq summary{cursor:pointer;font-size:17px;color:#111A1F}
.arp-en{margin:28px 0 0;font-size:15px}
.arp-en a{color:#3B2F5C}
.arp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:20px;margin-top:20px}
.arp-tile{display:flex;flex-direction:column;gap:6px;text-decoration:none;color:#111A1F;background:#fff;border:1px solid rgba(17,26,31,.12);border-radius:0;overflow:hidden;padding-bottom:14px}
.arp-tile-img{aspect-ratio:4/5;background:#CFDAD5;display:block}
.arp-tile-img img{width:100%;height:100%;object-fit:cover;display:block}
.arp-tile-t{font-size:19px;padding:4px 14px 0}
.arp-tile-p{font-weight:700;padding:0 14px}
.arp-tile-b{font-size:13.5px;color:#3B2F5C;padding:0 14px}
@media(max-width:760px){.ar-main.arp{padding-top:80px}.arp-top{grid-template-columns:1fr;gap:16px}.arp-buy{padding:18px 16px}.arp-main{aspect-ratio:auto;height:min(40vh,360px)}.arp-grid{grid-template-columns:1fr 1fr;gap:12px}.arp-tile-t{font-size:16px}}
[dir="rtl"] .sb-price:not([dir="rtl"]),[dir="rtl"] .price,[dir="rtl"] .gsm,
[dir="rtl"] code,[dir="rtl"] .sbw-code b{
  direction:ltr;unicode-bidi:embed;display:inline-block;
}
</style>` : ''}
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ''}>
<header class="hdr sb-top"><a class="brand" href="/"><img src="/logo/mark-full-dark.png" alt="Sahra &amp; Beyond" width="375" height="160"><span class="brand-text"><span class="brand-sahra">Sahra</span><span class="brand-beyond">&amp; Beyond</span>${AR ? '' : `<span class="brand-sahra sb-house">${esc(TAGLINE)}</span>`}</span></a><nav class="hdr-nav">${navHtml}</nav><button class="mnav" type="button" aria-label="Menu" aria-expanded="false"><span></span><span></span><span></span></button></header>
${catRow(bodyClass, canonical)}${bodyHtml}
<footer class="ftr">${footerHtml(AR)}</footer>

<script>
/* Scroll-linked tint. The main pages blend section colours as you scroll; this is
   the lightweight equivalent for generated pages — one rAF-throttled listener that
   walks a warm palette from night to sand as the reader moves down the page. */
(function(){
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var STOPS=[[20,16,42],[58,41,90],[122,79,99],[192,112,46],[233,185,120]];
  var raf=0;
  function mix(a,b,t){return [0,1,2].map(function(i){return Math.round(a[i]+(b[i]-a[i])*t);});}
  function update(){
    raf=0;
    var h=document.documentElement.scrollHeight-window.innerHeight;
    var p=h>0?Math.min(1,Math.max(0,window.pageYOffset/h)):0;
    var x=p*(STOPS.length-1), i=Math.min(STOPS.length-2,Math.floor(x));
    var c=mix(STOPS[i],STOPS[i+1],x-i);
    document.documentElement.style.setProperty('--scroll-tint','rgba('+c[0]+','+c[1]+','+c[2]+',.16)');
  }
  function onScroll(){ if(!raf) raf=requestAnimationFrame(update); }
  addEventListener('scroll',onScroll,{passive:true});
  addEventListener('resize',onScroll,{passive:true});
  update();
})();
</script>

<script>
/* Mobile menu: builds its links from the desktop nav so the two can never drift. */
(function(){
  var btn=document.querySelector('.mnav'); if(!btn) return;
  var src=document.querySelector('.nav-links')||document.querySelector('.hdr-nav'); if(!src) return;
  var panel=document.createElement('nav');
  panel.className='m-panel'; panel.id='mobileNav';
  panel.setAttribute('aria-label','Menu');
  /* Explicit close control. The header is position:fixed/sticky with a z-index
     and a backdrop-filter, each of which creates a stacking context, so the
     hamburger's own z-index is trapped below the panel and its X was being
     painted over. This button lives inside the panel, so it always shows. */
  var mclose=document.createElement('button');
  mclose.type='button'; mclose.className='m-close';
  mclose.setAttribute('aria-label','Close menu'); mclose.innerHTML='&times;';
  panel.appendChild(mclose);
  [].slice.call(src.querySelectorAll('a')).forEach(function(a){
    if(a.classList.contains('nav-cart')) return;
    var c=a.cloneNode(true); c.removeAttribute('style'); panel.appendChild(c);
  });
  document.body.appendChild(panel);
  btn.setAttribute('aria-controls','mobileNav');
  function set(open){
    btn.setAttribute('aria-expanded',open?'true':'false');
    panel.classList.toggle('open',open);
    document.body.style.overflow=open?'hidden':'';
  }
  btn.addEventListener('click',function(){ set(btn.getAttribute('aria-expanded')!=='true'); });
  panel.addEventListener('click',function(e){ if(e.target.tagName==='A'||e.target.closest('.m-close')) set(false); });
  addEventListener('keydown',function(e){ if(e.key==='Escape') set(false); });
  addEventListener('resize',function(){ if(innerWidth>820) set(false); });
})();
</script>
<div id="pzoom" role="dialog" aria-modal="true" aria-label="Product image"><button type="button" aria-label="Close">&times;</button><img alt=""></div>
<script>(function(){var z=document.getElementById('pzoom');if(!z)return;var im=z.querySelector('img'),cl=z.querySelector('button');
  function close(){z.classList.remove('on');document.body.style.overflow='';}
  document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('.pcard-zoom');
    if(b){e.preventDefault();im.src=b.dataset.zoom;im.alt=b.getAttribute('aria-label')||'';z.classList.add('on');document.body.style.overflow='hidden';}});
  cl.addEventListener('click',close); z.addEventListener('click',function(e){if(e.target===z)close();});
  addEventListener('keydown',function(e){if(e.key==='Escape')close();});})();</script>
<script>/* time-limited notes (e.g. this month's dark-sky window) hide themselves once their date passes, even before the next build */(function(){var t=new Date().toISOString().slice(0,10);[].forEach.call(document.querySelectorAll('[data-until]'),function(e){if(t>e.getAttribute('data-until'))e.hidden=true;});})();</script>
<!-- one cart and one sky for the whole site, so pages cannot drift apart -->
<script src="/assets/sahra-cart.js" defer></script>
<script src="/assets/sahra-market.js" defer></script>
<script>${IG.JS}</script>
<script>${GBAR_JS}</script>
<script>${FITPAIR_JS}</script>
</body>
</html>`;
}

function igSection(posts) {
  if (!posts || !posts.length) return '';
  const urls = posts.map(p => (typeof p === 'string' ? p : (p && p.url) || '').split('?')[0]).filter(Boolean);
  if (!urls.length) return '';
  const items = urls.map(u => `<div class="ig-item"><blockquote class="instagram-media" data-instgrm-permalink="${u}" data-instgrm-version="14" style="margin:0;min-width:326px;width:326px;max-width:326px"><a href="${u}">View this post on Instagram</a></blockquote></div>`).join('');
  const hint = urls.length > 1 ? '<p class="ig-hint">Swipe to see more &rarr;</p>' : '';
  return `<section class="ig"><h2>On the &rsquo;gram</h2>${hint}<div class="ig-strip">${items}</div><script async src="https://www.instagram.com/embed.js"></script></section>`;
}
function locCard(l) {
  // cover photo thumbnail when one has been uploaded via the CMS; emoji fallback otherwise
  /* 160px thumbnail (uploads/thumbs/<id>.webp) — the hub loaded 2000px heroes into 62px squares (~4.8 MB, 28 Sep 2026) */
  const tsrc = l.cover ? (fs.existsSync(path.join(__dirname, 'uploads', 'thumbs', l.id + '.webp')) ? `/uploads/thumbs/${l.id}.webp` : l.cover) : '';
  const thumb = l.cover
    ? `<span class="card-thumb" style="background-image:url('${esc(tsrc)}')" role="img" aria-label="${esc(l.coverAlt || l.name)}"></span>`
    : `<span class="card-emoji">${l.emoji || '📍'}</span>`;
  const dv = `data-id="${l.id}" data-cat="${esc(l.category)}" data-em="${esc(l.emirate)}" data-v="${esc((l.access && l.access.vehicle) || '')}" data-diff="${esc(l.difficulty || '')}" data-m="${Array.isArray(l.months) ? l.months.join('') : ''}"`;
  return `<a class="card" ${dv} href="/locations/${l.id}/">${thumb}<span class="card-body"><strong>${esc(l.name)}</strong><em>${esc(l.emirate)} · ${esc(l.category)}</em><span>${esc(l.desc)}</span></span></a>`;
}

// ---- per-location pages ----
/* 27 Sep 2026 rebuild (Faheem: accurate, useful guides; expandable sections; graphics;
   motion). Markup, graphics and the client script live in places-page.js; the facts
   live in content/locations/<id>.json, each with its sources. */
const PLACE_CTX = { locations, PRODUCT_BY_PLACE, PRODUCTS_ALL, DESIGNS, CAT_BG, CAT_HASH, WEATHER_KEY,
  teeBlock, miniTee, cardShots, withProductLink, newsletterBlock, locCard, faqsFor, topTee, topPieceFor };
const renderLocationPage = l => {
  const canonical = `${SITE}/locations/${l.id}/`;
  const title = l.seoTitle || `${l.name}: ${l.category} in ${l.emirate}, UAE | Sahra & Beyond`;
  const desc = l.seoDesc || metaDesc(l.desc);
  const abs = p => (!p ? '' : (String(p).charAt(0) === '/' ? SITE + p : p));
  const galleryRaw = Array.isArray(l.gallery) ? l.gallery.map(g => (g && g.image) || g).filter(Boolean) : [];
  const photos = [l.cover].concat(galleryRaw).filter(Boolean);
  /* 1 Oct 2026 (handover item 25): a 1200x630, ~80-150 KB social image per place, cut from the cover */
  const ogImage = fs.existsSync(path.join(ROOT, 'uploads', 'og', l.id + '.jpg')) ? `${SITE}/uploads/og/${l.id}.jpg` : (photos.length ? abs(photos[0]) : (l.ogImage ? abs(l.ogImage) : ''));
  const tourist = {
    "@context": "https://schema.org", "@type": "TouristAttraction",
    "name": l.name, "description": l.desc, "url": canonical,
    "address": { "@type": "PostalAddress", "addressRegion": l.emirate, "addressCountry": "AE" },
    "geo": { "@type": "GeoCoordinates", "latitude": l.lat, "longitude": l.lng },
    "hasMap": `https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`
  };
  if (l.nameAr) tourist.alternateName = l.nameAr;
  if (/^Free\b/i.test(String(l.fees || ''))) tourist.isAccessibleForFree = true;
  if (photos.length) tourist.image = photos.map(abs);
  const faqs = faqsFor(l);
  const jsonld = [
    tourist,
    { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
        { "@type": "ListItem", "position": 2, "name": "Places", "item": SITE + "/places/" },
        { "@type": "ListItem", "position": 3, "name": l.name, "item": canonical } ] },
    { "@context": "https://schema.org", "@type": "FAQPage",
      "mainEntity": faqs.map(q => ({ "@type": "Question", "name": q[0], "acceptedAnswer": { "@type": "Answer", "text": q[1] } })) }
  ];
  const packItems = PLACES.packFor(l, PACKING);
  const r = PLACES.renderPlace(l, PLACE_CTX);
  /* r199 (21 Dec 2026, SEO plan): every guide links the shop page for its emirate, so the guides' search weight reaches it */
  const EM_PAGE = [['Dubai', 'dubai'], ['Abu Dhabi', 'abu-dhabi'], ['Sharjah', 'sharjah'], ['Ras Al Khaimah', 'ras-al-khaimah'], ['Fujairah', 'fujairah']].find(e => String(l.emirate || '').indexOf(e[0]) === 0);
  const emLink = EM_PAGE && !/&|,/.test(l.emirate) ? `<p class="em-shop" style="max-width:760px;margin:22px auto 8px;padding:0 20px;font:16px/1.5 Archivo,SB Fallback,system-ui,sans-serif">More from ${esc(EM_PAGE[0])}: <a href="/${EM_PAGE[1]}/">${esc(EM_PAGE[0])} t-shirts and hoodies</a></p>` : '';
  const under = (/^(liwa|empty-quarter)$/.test(l.id) ? SAFARI.link.replace('margin:18px auto', 'margin:22px auto 8px;padding:0 20px') : '') + emLink + PRICE_NOTE;   /* r208 */
  const mainHtml = under && r.main.lastIndexOf('</main>') > 0 ? r.main.slice(0, r.main.lastIndexOf('</main>')) + under + r.main.slice(r.main.lastIndexOf('</main>')) : r.main + under;
  const body = r.hero + notOperator(true) + mainHtml + PLACES.clientScript(l, PLACE_CTX, packItems);
  const draft = !!l.draft;
  write(`${draft ? '_drafts/' : ''}locations/${l.id}/index.html`, shell({ activeNav: 'places', title, desc, canonical, jsonld, bodyHtml: body, image: ogImage, bodyClass: 'lg-page', noindex: draft }));
};
/* location pages are written after LANDINGS is defined, so each can link the guides that cover it */

// ---- keyword landing pages ----
const LANDINGS = [
  {
    slug: 'camping', h1: 'Best Camping Spots in the UAE',
    title: 'UAE Camping 2026–27: Rules, Permits & Spots | Sahra & Beyond',
    desc: 'UAE camping rules by emirate, permits, fines, free sites and drive times from Dubai, Sharjah and Abu Dhabi, checked 1 October 2026.',
    pick: locations.filter(l => l.category === 'Camping'),
    intro: "A field guide to camping in the UAE for the 2026–27 season: what each emirate asks of campers, where camping is free, how long the drive is from Dubai, Sharjah and Abu Dhabi, and the desert lakes, wadis and mountain sites that people actually use.\n\nEvery place below has GPS coordinates, a best season and a difficulty rating on its own page. Most wild sites have no toilets, bins or water, so come self-sufficient and take all rubbish home. Rules and prices change between seasons: the table notes give the source and date for each, so check the current position before you go.",
    sections: [
      { id: "season-2026-27", h2: "When does the 2026–27 camping season start?",
        body: "No announcement of the 2026–27 winter camping season dates was found as of 1 October 2026. For reference, Dubai Municipality's seasonal winter camping opened on 21 October in 2024 and ran to 30 April 2025 (Dubai Municipality, 17 October 2024), and permit applications for 2025–26 opened on 21 October 2025 at 10am, for a season running from 1 November to the end of April (Khaleej Times, 21 October 2025). Check dm.gov.ae or the DubaiNow app for this year's dates before you plan around one.\n\nThose dates apply to the seasonal camps at Al Aweer in Dubai, which are booked for three to six months. Casual overnight camping in the desert is a separate question, covered in the table below. Umm Al Quwain runs its own winter permits: for 2025–26, applications were reported open from 11 November to 30 April (Gulf News, 24 October 2025)." },
      { id: "camping-rules-by-emirate", h2: "Camping rules by emirate",
        body: "Rules differ by emirate and, within an emirate, by site. Where sources disagree or no official page was found, the table says so rather than guessing. Federal law applies everywhere: dumping, burning or burying rubbish outside designated areas carries fines of up to AED 30,000 for individuals under Federal Law No. 12 of 2018, and driving into a valley during rain carries AED 2,000, 23 traffic points and 60 days' vehicle impoundment (Gulf News, 19 October 2025; What's On, 20 October 2025).",
        table: {
          caption: "Camping rules by emirate (checked 1 October 2026; source dates in the last column)",
          head: ["Emirate", "Permit needed?", "Fires / BBQ", "Fines", "Where (official sites)", "Source & date"],
          rows: [
            ["Abu Dhabi",
              "Not confirmed as a rule. Visit Abu Dhabi says camping is allowed but not on private land or at the base of dunes. No permit is mentioned for Al Wathba Lake Camp; check current terms.",
              "Al Wathba Lake Camp has dedicated barbecue areas; barbecues in public parks are limited to designated areas (AED 500 otherwise). No heated equipment inside tents. Open-fire rules elsewhere: Not confirmed.",
              "Not confirmed (federal waste fines apply).",
              "Al Wathba Lake Camp (run by Abu Dhabi's Department of Municipalities and Transport); visitabudhabi.ae",
              { t: "Visit Abu Dhabi (undated); Gulf News, 21 Nov 2023 and 27 Dec 2024", href: "https://visitabudhabi.ae/en/plan-your-trip/article-hub/10-of-the-best-places-to-camp-in-abu-dhabi" }],
            ["Dubai",
              "No prior permission for a one- or two-day desert camp; longer stays need approval and fees. Seasonal winter camps at Al Aweer need a permit (3 to 6 months). Jebel Ali Beach caravan camping needs a free no-objection certificate, up to 30 days.",
              "Barbecues only in designated park areas (AED 500 otherwise). Winter camps must carry fire extinguishers and ban fireworks. Camping, bonfires and barbecues were banned at Al Qudra Lake (Al Marmoom reserve) in 2018. Hatta campsites have BBQ pits.",
              "AED 500 for leaving waste or lighting fires in public areas.",
              "wintercamp.dm.gov.ae and the DubaiNow app (apply); dm.gov.ae",
              { t: "Khaleej Times, 21 Oct 2025; Dubai Municipality, 17 Oct 2024; Gulf News, 27 Dec 2024 and 1 Nov 2018", href: "https://www.khaleejtimes.com/uae/dubai-winter-camping-applications-open" }],
            ["Sharjah",
              "Reported inconsistently: a law-firm summary says permits are required in designated desert areas; a Sharjah guide says typical weekend camping usually needs none. No official page found.",
              "Fires only in designated fire pits or portable barbecue grills; open fires on sand are generally forbidden (FEW guide, enforcement by the Environment and Protected Areas Authority).",
              "AED 2,000 for unauthorised camping or littering, given as a starting figure by one source and as a maximum by another.",
              "Mleiha National Park (mleihanationalpark.com) for bookable camping; Sharjah EPAA and SPSA named as enforcers",
              { t: "FEW, 16 Jun 2025; Al Kabban & Associates, 23 Nov 2025; Gulf News, 19 Oct 2025", href: "https://www.few.ae/where-can-i-camp-legally-in-designated-sharjah-areas/" }],
            ["Ras Al Khaimah",
              "Camping on public beaches is banned outside allocated sites: the municipality said no permit allows it on open beaches. Elsewhere (mountains, wadis): Not confirmed.",
              "Barbecuing is not allowed in open areas at Jebel Jais, where designated picnic spots exist (operator FAQ). Elsewhere: Not confirmed.",
              "Not confirmed. A third-party guide (Feb 2026) says open fires in restricted areas start around AED 500.",
              "RAK Municipality helpline 800661; visitjebeljais.com for the mountain",
              { t: "Khaleej Times, 18 May 2022; Visit Jebel Jais FAQs; PropertyFinder, 20 Feb 2026", href: "https://www.khaleejtimes.com/uae/uae-camping-banned-on-public-beaches-in-ras-al-khaimah" }],
            ["Fujairah",
              "Reported inconsistently: one guide says no permit is typically needed for casual beach camping; a law-firm summary says special permits are needed for mountain and beach camping. Not confirmed by an official page; ask Fujairah Municipality for longer stays.",
              "Open fires near dry vegetation are barred (law-firm summary). Faqiat Beach is described as having BBQ and bonfire zones (PropertyFinder).",
              "AED 2,000 for unauthorised tent pitching or waste (one source gives it as a maximum, another as a starting figure).",
              "Fujairah Municipality (no direct page found)",
              { t: "PropertyFinder, 30 Jul 2025; Al Kabban & Associates, 23 Nov 2025; Gulf News, 19 Oct 2025", href: "https://www.propertyfinder.ae/blog/beach-camping-fujairah/" }],
            ["Umm Al Quwain",
              "Winter camping permits for Aqran and Thunaiyah (2025–26): 3 to 6 months, private family use only, AED 2,000 fee plus a refundable AED 10,000 deposit. Casual camping rules: Not confirmed.",
              "Not confirmed.",
              "Breaching permit terms cancels the permit and forfeits the deposit. Other fines: Not confirmed.",
              "Umm Al Quwain Municipality (no portal stated)",
              { t: "Gulf News, 24 Oct 2025", href: "https://gulfnews.com/lifestyle/umm-al-quwain-opens-winter-camping-permit-applications-for-20252026-season-1.500320327" }]
          ],
          note: "Ajman is not listed because no source for its camping rules was found. Always follow signs on site; they override any guide."
        } },
      { id: "camping-near-me-drive-times", h2: "Camping near me: drive times",
        body: "Drive times below are the ones given on each place guide, which quote them from central Dubai rather than from Dubai Marina specifically; allow extra on Fridays and weekends and for any unpaved final stretch. \"Not confirmed\" means no source gives a time from that city.",
        table: {
          caption: "Camping spots by drive time (as stated on each place guide, checked 27 Sep to 1 Oct 2026)",
          head: ["Site", "Emirate", "From Dubai", "From Sharjah", "From Abu Dhabi"],
          rows: [
            [{ t: "Half Desert", href: "/locations/half-desert/" }, "Dubai", "About 30–45 min", "Not confirmed", "Not confirmed"],
            [{ t: "Love Lake", href: "/locations/love-lake/" }, "Dubai", "About 50 min–1 h", "Not confirmed", "Not confirmed"],
            [{ t: "Al Qudra Desert Lake", href: "/locations/desert-camping-lake-view/" }, "Dubai", "About 1 h", "Not confirmed", "Not confirmed"],
            [{ t: "Crescent Moon Lake", href: "/locations/crescent-moon-lake/" }, "Dubai", "About 1 h to 1 h 15, including the unpaved final stretch", "Not confirmed", "Not confirmed"],
            [{ t: "Big Red", href: "/locations/big-red/" }, "Sharjah", "About 45–60 min", "Not confirmed", "Not confirmed"],
            [{ t: "Mleiha", href: "/locations/mleiha-desert/" }, "Sharjah", "About 50 min–1 h 15", "About 45 min", "Not confirmed"],
            [{ t: "Wadi Shawka", href: "/locations/wadi-showka/" }, "Ras Al Khaimah", "About 1 h–1 h 15", "Not confirmed", "Not confirmed"],
            [{ t: "Hatta", href: "/locations/hatta/" }, "Dubai", "About 1 h 30 (roughly 105 km via the E44)", "Not confirmed", "Not confirmed"],
            [{ t: "Wadi Kub", href: "/locations/wadi-kub/" }, "Ras Al Khaimah / Fujairah", "About 1 h 45 (approximate)", "Not confirmed", "Not confirmed"],
            [{ t: "Jebel Jais", href: "/locations/jebel-jais/" }, "Ras Al Khaimah", "About 1 h 45–2 h (30–45 min from Ras Al Khaimah city)", "Not confirmed", "Not confirmed"],
            [{ t: "Jebel Hafeet", href: "/locations/jebel-hafeet/" }, "Abu Dhabi (Al Ain)", "About 1 h 45 (roughly 160 km via the E311)", "Not confirmed", "About 1 h 20–1 h 30 (roughly 120 km)"],
            [{ t: "Zakher Lake", href: "/locations/zakher-lake/" }, "Abu Dhabi (Al Ain)", "About 1 h 45–2 h", "Not confirmed", "About 1 h 30–1 h 45"],
            [{ t: "Al Quaa Desert", href: "/locations/al-quaa-desert/" }, "Abu Dhabi", "About 2 h 30", "Not confirmed", "About 1 h 30"],
            [{ t: "Liwa Oasis", href: "/locations/liwa/" }, "Abu Dhabi", "About 3 h 30–4 h (guides vary; see the Moreeb Dune guide)", "Not confirmed", "About 2 h 30–3 h (roughly 250 km to Moreeb Dune)"]
          ],
          note: "Times are as given on each Sahra & Beyond place guide, which cite the sources listed there. Sites with a 4x4 stretch are flagged on their own pages."
        } },
      { id: "free-camping-abu-dhabi", h2: "Free camping in Abu Dhabi",
        body: "Visit Abu Dhabi says camping is allowed in the emirate, but advises against setting up on private land or at the base of dunes, leaving food out overnight or using heated equipment inside the tent. Its list of ten places to camp gives no permit or fire rules and, for most entries, no price, so confirm the current terms before you go. Take all rubbish home: dumping or burning it outside designated areas is a federal offence.\n\nAl Wathba Lake Camp is the best documented public site. Abu Dhabi's Department of Municipalities and Transport opened it in February 2022 with 13 campsites and 24 picnic sites (Visit Abu Dhabi). Gulf News (21 November 2023) describes it as free and open 24 hours, with dedicated barbecue areas, and mentions no permit.\n\nAl Quaa Desert, in southern Abu Dhabi on the Al Ain road, is free with no facilities and no permit needed for a standard visit, according to our guide; it is one of the darkest accessible skies in the UAE, so pick a moonless night. Zakher Lake near Al Ain sees informal camping along the dunes and reed beds, with free parking and no official campsite; swimming is not permitted.\n\nLiwa Oasis sits at the edge of the Rub' al Khali and is on Visit Abu Dhabi's list with no price stated. Our Liwa guide says camping is usually arranged through an operator or, in festival season, the Liwa Sports Club; our Empty Quarter guide reports one Liwa operator saying no permit is needed for wild camping on public land, and not on private land. Visit Abu Dhabi also lists Mirfa Beach and Al Dhafra Beach, and says tents can be set up across the open shoreline at Al Dhafra Beach; neither has a price or permit statement, so read the signs on arrival.\n\nTwo places that come up in searches are not free Abu Dhabi sites. Jebel Hafeet Desert Park, near Al Ain, offers tents, domes and bubbles that Visit Abu Dhabi lists as paid options, from a basic bring-your-own-gear pitch upwards (see our Jebel Hafeet guide). Mleiha is in Sharjah, not Abu Dhabi, about 45 minutes from Sharjah city: Visit Sharjah mentions camping there but gives no price or permit rule, and our Mleiha guide says the park runs a bookable overnight camp rather than casual free camping across the protected desert." },
      { id: "camping-dubai", h2: "Camping in Dubai",
        body: "For a weekend tent in the desert, Gulf News (updated January 2022) reported that campers need no prior permission, while longer stays need approval and fees. Our guides cover the usual choices: Love Lake, where camping is allowed; Crescent Moon Lake; Al Qudra Desert Lake, where reports on camping and fires conflict (Dubai Municipality signboards reported by Gulf News in November 2018 banned camping, bonfires and barbecues at Al Qudra Lake), so read the signs on the day; and Hatta, where Khaleej Times lists designated campsites with barbecue pits but no single official page sets out permit rules.\n\nSeasonal winter camps are different. Dubai Municipality issues permits for plots at Al Aweer through its website (wintercamp.dm.gov.ae) or the DubaiNow app, with a minimum three-month booking and a maximum of six. For 2024–25 the fee was 44 fils per square metre per week for up to 400 square metres (Dubai Municipality, 17 October 2024); the 2025–26 fee was not stated in the Khaleej Times report. Permits are for personal or family use and cannot be used by hotels or companies (Khaleej Times, 21 October 2025); older reports differ on who may apply (Emirates 24|7: citizens only; Gulf News: residents and visitors). Jebel Ali Beach allows caravan camping with a free no-objection certificate for up to 30 days. Burning or burying waste outside designated areas is illegal, per Khaleej Times." },
      { id: "camping-ras-al-khaimah", h2: "Camping in Ras Al Khaimah",
        body: "Jebel Jais has bookable camps on the mountain, listed by Visit Ras Al Khaimah and named on our Jebel Jais guide. A local guide reported the mountain closed for seasonal maintenance on 14 September 2026 with no reopening date, so check visitjebeljais.com before going. PropertyFinder (20 February 2026) reports informal roadside camping at the lower viewpoints and three government-designated campsites, with entry needing a booking or the AED 10 Viewing Deck Park ticket; no official page confirms where camping is permitted, so treat that as reported. The operator's FAQ says barbecuing is not allowed in open areas. PropertyFinder also says camping in wadis is strongly discouraged because of flash floods.\n\nRas Al Khaimah Municipality banned camping on public beaches outside allocated sites in May 2022. Wadi Shawka is described by Visit Ras Al Khaimah as a popular free camping spot, with no permit mentioned; our Wadi Shawka guide gives the facilities. Our Wadi Kub guide covers wild camping near Masafi, and Jebel Yanas has flat ground on its ridge. Visit Ras Al Khaimah describes Al Rams Beach and Saraya Island as suited to pitching a tent and needing a 4x4, yet a visitor reports signage against camping, as our Al Rams Beach guide notes. Check the signs on arrival." },
      { id: "camping-east-coast-sharjah", h2: "Camping on the east coast: Fujairah and Sharjah",
        body: "Sources disagree on permits. A PropertyFinder guide (30 July 2025) says no permit is typically needed for casual beach camping in Fujairah and lists Faqiat Beach as allowing bonfires and barbecues; another PropertyFinder guide (January 2026) says Al Aqah beach camping has no formal fees and inconsistent toilets. A law-firm summary (23 November 2025) says Fujairah requires special permits for mountain and beach camping and bars open fires near dry vegetation. Contact Fujairah Municipality before a longer stay, and keep fires off dry ground.\n\nOn the Sharjah side, a guide dated 16 June 2025 names Mleiha, Al Badayer (Big Red) and the Khor Fakkan and Kalba areas as places to camp, and says fires are allowed only in fire pits or portable barbecues. The law-firm summary cites permits and fines from AED 2,000 for unauthorised camping. Sharjah's ruler announced about 800 campsites at Al Hefaiyah Lake, Kalba, in April 2024; it is not confirmed whether they are open.\n\nOur Dibba Rock and Snoopy Island guides cover snorkelling and access rather than camping. Al Rafisah Dam is a landscaped park, and Wadi Kub sits near Masafi on the RAK and Fujairah border. Never camp in a wadi bed if rain is forecast." },
      { id: "cold-desert-nights", h2: "What to wear on cold desert nights",
        body: "Winter nights in the desert and the mountains are far cooler than the days. Visit Abu Dhabi's camping checklist starts with warm clothes, a charged phone and power bank and a first-aid kit. Pack a warm layer you can put on after sunset, a hat and a dry pair of socks for the morning, and keep heaters and gas stoves out of the tent." }
    ],
    faqs: [
      ["Do I need a permit to camp in Dubai?", "Not for a one- or two-night desert camp: Dubai Municipality has said campers need no prior permission for short stays, while longer stays need approval and fees (Gulf News, updated January 2022). Seasonal winter camps at Al Aweer do need a permit, booked for three to six months through wintercamp.dm.gov.ae or the DubaiNow app. Check signs on the day, because some areas, such as Al Qudra Lake, have carried bans on camping and fires."],
      ["When does the 2026–27 camping season start in Dubai?", "No announcement of the 2026–27 dates was found as of 1 October 2026. The season opened on 21 October in 2024, and permit applications for 2025–26 opened on 21 October 2025. Check dm.gov.ae or the DubaiNow app for this year's dates."],
      ["Can you camp for free in Abu Dhabi?", "Yes, at some sites. Al Wathba Lake Camp is described by Gulf News (21 November 2023) as free and open 24 hours, and Al Quaa Desert is free with no facilities. Visit Abu Dhabi says camping is allowed but not on private land or at the base of dunes. Jebel Hafeet Desert Park and Mleiha (which is in Sharjah) are bookable and not free."],
      ["Can I light a fire or barbecue when camping in the UAE?", "It depends on the site. Barbecues are limited to designated areas in public parks in Abu Dhabi, Dubai and Sharjah, with a reported AED 500 fine otherwise (Gulf News, 27 December 2024). Sharjah guidance says fires only in pits or portable grills, and Jebel Jais does not allow barbecuing in open areas. Dumping or burning rubbish outside designated areas is a federal offence with fines up to AED 30,000."],
      ["Is camping allowed on beaches in Ras Al Khaimah?", "Not on public beaches outside allocated sites. Ras Al Khaimah Municipality said in May 2022 that no permit allows camping on open beaches (Khaleej Times, 18 May 2022). Some sites such as Al Rams Beach are described as suited to camping by the tourism board but carry signage against it, so check the signs on arrival."],
      ["Which camping spot is closest to Dubai?", "Half Desert is about 30 to 45 minutes from central Dubai, followed by Love Lake at about 50 minutes to an hour and Al Qudra Desert Lake at about an hour, per our place guides. See the drive-time table above for Sharjah and Abu Dhabi."]
    ],
    sources: [
      ["Dubai Municipality: Winter camp reservations open with all-new features (17 Oct 2024)", "https://www.dm.gov.ae/winter-camp-reservations-open-with-all-new-features/"],
      ["Khaleej Times: Dubai opens applications for temporary camps (21 Oct 2025)", "https://www.khaleejtimes.com/uae/dubai-winter-camping-applications-open"],
      ["Khaleej Times: Dubai announces start of winter camping season on October 21 (17 Oct 2024)", "https://www.khaleejtimes.com/travel/uae-attractions/dubai-announces-start-of-winter-camping-season-on-october-21"],
      ["Khaleej Times: Camping in Dubai this winter (26 Oct 2025)", "https://www.khaleejtimes.com/uae/dubai-winter-camping-best-spots-how-to-plan"],
      ["Khaleej Times: Camping banned on public beaches in Ras Al Khaimah (18 May 2022)", "https://www.khaleejtimes.com/uae/uae-camping-banned-on-public-beaches-in-ras-al-khaimah"],
      ["Gulf News: Winter camping in UAE, rules and fines every camper should know (19 Oct 2025)", "https://gulfnews.com/uae/people/winter-camping-in-uae-rules-and-fines-every-camper-should-know-1.500313287"],
      ["What's On: Winter camping in the UAE, rules and the Dhs30,000 fine (20 Oct 2025)", "https://whatson.ae/2025/10/winter-camping-in-the-uae-rules-to-know-and-the-dhs30000-fine-to-avoid/"],
      ["Gulf News: Umm Al Quwain opens winter camping permit applications for 2025–2026 (24 Oct 2025)", "https://gulfnews.com/lifestyle/umm-al-quwain-opens-winter-camping-permit-applications-for-20252026-season-1.500320327"],
      ["Gulf News: Fines for barbecuing in public parks (27 Dec 2024)", "https://gulfnews.com/living-in-uae/ask-us/uae-winter-camping-safety-tips-guidelines-and-fines-for-barbecuing-in-public-parks-1.500007839"],
      ["Gulf News: Ban on camping, bonfire, barbecue, dog walking in Al Qudra Lake (1 Nov 2018)", "https://gulfnews.com/uae/environment/ban-on-camping-bonfire-barbecue-dog-walking-in-al-qudra-lake-1.2139118"],
      ["Gulf News: Camping in the UAE, your ultimate guide (updated Jan 2022)", "https://gulfnews.com/going-out/camping-in-the-uae-your-ultimate-guide-1.1545728195812"],
      ["Visit Abu Dhabi: 10 best places to camp in Abu Dhabi", "https://visitabudhabi.ae/en/plan-your-trip/article-hub/10-of-the-best-places-to-camp-in-abu-dhabi"],
      ["Gulf News: Al Wathba Lake Camp, free camping spot (21 Nov 2023)", "https://gulfnews.com/living-in-uae/ask-us/winter-in-uae-al-wathba-lake-camp--free-camping-spot-in-abu-dhabi-1.1700578870128"],
      ["The National: Al Quaa, secluded Abu Dhabi spot for Milky Way views (2020)", "https://www.thenationalnews.com/travel/2020/12/18/al-quaa-secluded-abu-dhabi-spot-that-offers-out-of-this-world-views-of-the-milky-way/"],
      ["PropertyFinder: Stargazing in Abu Dhabi", "https://www.propertyfinder.ae/blog/stargazing-abu-dhabi/"],
      ["PropertyFinder: Desert camping places in Abu Dhabi", "https://www.propertyfinder.ae/blog/desert-camping-places-in-abu-dhabi/"],
      ["Emirates 24|7: Dubai Municipality recreation guide", "https://www.emirates247.com/uae/dubai-municipality-recreation-guide-how-to-book-beach-camping-chalets-fishing-permits-and-sports-fields/1516"],
      ["Gulf News: Winter camps, Dubai Municipality permit (2024-25 season)", "https://gulfnews.com/uae/winter-camps-dubai-municipality-reveals-who-can-apply-for-a-permit-and-how-1.104402786"],
      ["PropertyFinder: Camping on Jebel Jais (20 Feb 2026)", "https://www.propertyfinder.ae/blog/camping-jebel-jais/"],
      ["Visit Jebel Jais: FAQs", "https://visitjebeljais.com/faqs"],
      ["Visit Ras Al Khaimah: Jebel Jais", "https://visitrasalkhaimah.com/location/place/jebel-jais/"],
      ["WOW-RAK: Camping havens in Ras Al Khaimah", "https://wow-rak.com/camping-havens-in-ras-al-khaimah/"],
      ["PropertyFinder: Beach camping in Fujairah (30 Jul 2025)", "https://www.propertyfinder.ae/blog/beach-camping-fujairah/"],
      ["PropertyFinder: Al Aqah beach camping (Jan 2026)", "https://www.propertyfinder.ae/blog/al-aqah-beach-camping/"],
      ["FEW: Where can I camp legally in designated Sharjah areas (16 Jun 2025)", "https://www.few.ae/where-can-i-camp-legally-in-designated-sharjah-areas/"],
      ["Visit Sharjah: Mleiha National Park", "https://www.visitsharjah.com/activities/adventure/mleiha-national-park/"],
      ["Sharjah Update: Ruler announces 800 camping sites at Al Hefaiyah Lake (Apr 2024)", "https://www.sharjahupdate.com/2024/04/sharjah-ruler-announces-800-camping-sites-at-al-hefaiyah-lake/"],
      ["Al Kabban & Associates: UAE camping rules by emirate (23 Nov 2025)", "https://alkabban.com/news/uae-camping-season-2025-rules-permits-fines-guide/"]
    ],
    todo: [
      "TODO for Faheem: confirm the 2026–27 Dubai winter camping season start date once Dubai Municipality announces it (none found on 1 Oct 2026; 2024 start 21 Oct, 2025 applications 21 Oct); then replace the season section with the dated announcement.",
      "TODO for Faheem: list paid camps/glamping operators? Nothing paid or bookable is named in the Abu Dhabi section; the RAK section refers to Jebel Jais camps without names.",
      "TODO for Faheem: drive times are from central Dubai as on the place guides; Dubai Marina, Sharjah and Abu Dhabi times for most sites are Not confirmed. Provide a verified source or time them yourself.",
      "TODO for Faheem: Love Lake page says camping is allowed; Dubai Municipality signboards (Gulf News, 1 Nov 2018) banned camping, bonfires and barbecues at Al Qudra Lake / Al Marmoom reserve. Unresolved; confirm on site or with Dubai Municipality.",
      "TODO for Faheem: the Hatta page says no official campsites or permit rules; Khaleej Times (26 Oct 2025) lists Hatta designated campsites with BBQ pits. Reconcile.",
      "TODO for Faheem: no official page found for Sharjah, Fujairah, RAK or Abu Dhabi camping permits and fine schedules; the table relies on press and law-firm summaries. Ajman has no sourced rules. Ask the municipalities if you want official wording.",
      "TODO for Faheem: Al Wathba Lake Camp picnic sites: Visit Abu Dhabi says 24, Gulf News (21 Nov 2023) says 25; text uses 24.",
      "TODO for lead: add the Barr & Bahr Hoodie and Ras Al Khor Hoodie links to the 'What to wear on cold desert nights' section when they are live (no product link added).",
      "TODO for Faheem: Zawya reports a Dh500 bonfire fine at Jebel Jais and Dh2,000 elsewhere (2022, undated); not used in the table because the date and authority are unclear.",
      "TODO for Faheem: the title now says 2026–27, so it needs updating each season."
    ]
  },
  {
    slug: 'secluded-camping', h1: 'Secluded Camping Spots in the UAE',
    title: 'Secluded Camping Spots in the UAE — Quiet, Hidden Places | Sahra & Beyond',
    desc: 'The most secluded camping spots in the UAE — quiet desert lakes and hidden corners away from the crowds, with GPS and access tips.',
    pick: locations.filter(l => l.category === 'Camping').sort((a, b) => (/(secret|hidden|secluded|quiet|dark)/i.test(b.body || '') ? 1 : 0) - (/(secret|hidden|secluded|quiet|dark)/i.test(a.body || '') ? 1 : 0)),
    intro: "If the popular Al Qudra sites feel too busy, these secluded camping spots in the UAE trade facilities for peace and privacy. They're the quiet desert lakes and hidden corners where you can pitch a tent, watch the sunset over the water and have the stars almost entirely to yourself.\n\nSeclusion comes with responsibility: there are no toilets, bins or shops out here, so plan carefully, carry plenty of water, travel in convoy where the sand gets soft, and leave no trace so these places stay special."
  },
  {
    slug: 'snorkeling', related: [["/fujairah-beaches/", "Fujairah beaches", "Where to swim and snorkel on the east coast"], ["/best-beaches/", "Best beaches in the UAE", "Quiet and natural beaches"]], h1: 'Best Snorkeling in the UAE',
    title: 'Best Snorkeling in the UAE — Top Reefs & Marine Life | Sahra & Beyond',
    desc: 'The best snorkeling in the UAE — coral reefs, turtles and reef sharks you can reach from shore, with seasons and tips for UAE residents.',
    pick: locations.filter(l => l.category === 'Coast'),
    intro: "The UAE's east coast hides some genuinely world-class snorkeling, and the best of it is reachable straight from the beach. Clear Gulf of Oman water, healthy coral and regular sightings of turtles and reef sharks make it a brilliant day out for families and beginners alike.\n\nBelow are our favourite spots for the best snorkeling in the UAE, with the right season, difficulty and access notes. Go early on weekdays for calm, clear water, bring your own mask and fins, and always wear reef-safe sunscreen to protect the coral."
  },
  {
    slug: 'stargazing', h1: 'Best Places to See the Milky Way Galaxy in the UAE',
    productLink: { slug: 'al-quaa-galaxy-regular', anchor: 'the Al Quaa Galaxy tee',
      sentence: 'That view is the one printed on {{link}} — the core as it rises over Al Quaa, mapped rather than illustrated.' },
    title: 'Milky Way in the UAE: 8 Spots & 2026–27 Dates | Sahra & Beyond',
    desc: 'Where and when to see the Milky Way in the UAE: 8 dark spots near the cities, new-moon dates to Sep 2027, the Geminids, and how to plan a night out on your own.',
    pick: ['al-quaa-desert', 'mleiha-desert', 'desert-camping-lake-view', 'crescent-moon-lake', 'wadi-showka', 'liwa'].map(id => locations.find(l => l.id === id)).filter(Boolean),
    intro: "The Milky Way is overhead every night of the year in the UAE; what changes is whether its bright core is above the horizon after dark. That is only roughly May to October, and only on nights when the moon is out of the way. Everything else, from the spot you choose to the date you go, follows from those two facts.\n\nThis guide lists eight dark places within reach of the cities, a moon calendar to September 2027, the next meteor showers, and what a tour costs against going on your own. Go on a moonless night, bring a red-light torch, and give your eyes twenty minutes to adjust before judging the sky.",
    sections: [
      { id: 'this-month', until: '2026-10-15', h2: 'Last Milky Way window of 2026: 6–14 October',
        body: "The new moon falls on Saturday 10 October 2026 at 19:50 UAE time. The nights from about 6 to 14 October are the darkest of the month, and they are the last of the year with the Milky Way core in the evening sky.\n\nIn October the core is only up for a short spell after dusk. Khaleej Times' month-by-month table has it appearing at about 6pm and gone by about 10pm. The galaxy forms an arc from the north-east to the south-west, and its densest part lies towards the constellations Scorpius and Sagittarius. Arrive before dark, find a clear horizon and look for it as soon as the sky has faded.\n\nThe core season runs from May to October, with the clearest views in July and August (Gulf News and Khaleej Times, both quoting the Emirates Astronomical Society chairman). After October the core stays below the horizon at night until spring. The next new moon, on 9 November, is a good night for constellations and camping, but there is no core to see.",
        table: { caption: "New moon, October 2026",
          head: ["New moon (UAE time)", "Darkest nights", "Milky Way core"],
          rows: [["Sat 10 Oct 2026, 19:50", "About 6 to 14 Oct", "In the evening sky, about 6pm to 10pm"]],
          note: "New-moon time is computed, then checked against the Skylive moon calendar (16:50 in its London-time view, which is 19:50 in the UAE) and MoonGiant, which shows a new moon on 10 October. Core hours are from a Khaleej Times table published 7 May 2025 and are approximate. Checked 1 Oct 2026.",
          source: { label: "Khaleej Times: Milky Way visible from May to October", url: "https://www.khaleejtimes.com/space/uae-milky-way-visible-from-may-to-october-2025" } } },
  
      { id: 'where-to-go', h2: 'Where to go: 8 dark spots near the cities',
        body: "Distance from city light matters more than anything else you can choose. Gulf News, quoting the Emirates Astronomical Society chairman, advises getting at least 35 km from urban areas. None of these places has a published sky-brightness rating on this site: to check a site yourself, look it up on the light pollution map at https://www.lightpollutionmap.info before you drive.\n\nAl Quaa is one of the darkest accessible skies in the UAE and is the best-known choice for the core. The others trade some darkness for a shorter drive or for facilities.",
        table: { caption: "Eight places to see the Milky Way, from Dubai",
          head: ["Spot", "Emirate", "Drive from Dubai", "4x4?", "Facilities", "Caveat"],
          rows: [
            [{ t: "Al Quaa", href: "/locations/al-quaa-desert/" }, "Abu Dhabi", "About 2.5 hours (about 90 minutes from Abu Dhabi city)", "A regular car reaches the usual pull-off on packed sand; a 4x4 is for the dunes", "None at the site: no toilets, shops, water or fuel", "One of the darkest accessible skies in the UAE. Fill the tank and bring everything"],
            [{ t: "Wadi Shawka dam", href: "/locations/wadi-showka/" }, "Ras Al Khaimah", "About 1 hour to 1 hour 15", "No for the dam; a 4x4 helps on the trails beyond", "Washrooms, barbecue area, shaded seating, small shops", "The National says the dam is lit by flight paths"],
            [{ t: "Jebel Jais area", href: "/locations/jebel-jais/" }, "Ras Al Khaimah", "About 1 hour 45 to 2 hours", "No: the road is paved", "Two cafés at the viewing deck park; no fuel on the mountain road", "A seasonal closure was reported on 14 September 2026; check the operator before you drive up"],
            [{ t: "Liwa and Tal Moreeb", href: "/locations/moreeb-dune/" }, "Abu Dhabi", "About 3.5 to 4 hours", "Paved to the base of Moreeb; a 4x4 only on the sand", "Limited: resorts and a few stops in Liwa; pack food and water", "Remote. Busy during the Liwa International Festival, 11 December 2026 to 2 January 2027"],
            [{ t: "Al Qudra and Al Marmoom", href: "/locations/desert-camping-lake-view/" }, "Dubai", "About 1 hour", "Paved to Love Lake; the quieter lake spots need a high-clearance vehicle", "Toilets and parking at Love Lake and Expo Lake; none at the quieter spots", "Dubai Astronomy Group held a public event here on 2 May 2026"],
            ["Lahbab red dunes", "Dubai", "Not confirmed", "Not confirmed", "Not confirmed", "Listed by Dubai Desert as a stop for stargazing after a dune tour"],
            [{ t: "Mleiha", href: "/locations/mleiha-desert/" }, "Sharjah", "About 50 minutes to 1 hour 15", "An ordinary car reaches the Archaeological Centre; a 4x4 is needed on the dunes", "Toilets and café at the Archaeological Centre", "Evening stargazing sessions are bookable through the park"],
            [{ t: "Jebel Hafeet", href: "/locations/jebel-hafeet/" }, "Abu Dhabi (Al Ain)", "About 1 hour 45", "No: the summit road is paved", "Hotel restaurant at the summit; shaded lawns and chalets at Green Mubazzarah", "Listed in a PropertyFinder guide to stargazing in Abu Dhabi, with no darkness measurement given"]
          ],
          note: "Drive times and facilities are from the linked place guides; the sky-brightness line is yours to check on the map. Checked 1 Oct 2026.",
          source: { label: "Gulf News: Milky Way season in the UAE", url: "https://gulfnews.com/uae/science/stargazers-in-the-uae-can-catch-the-milky-way-all-summer-long-1.500119274" } } },
  
      { id: 'when', h2: 'When the core is up, month by month',
        body: "Core season is May to October. In May the core only appears after midnight; by October it is a short appearance in the early evening. Khaleej Times, quoting Dubai Astronomy Group, gives a wider season of late March to September, with the best hours from 9pm to 3am, so treat the edges of the season as approximate. In midwinter the core is below the horizon at night: a December trip gives a very dark sky and good constellations, but no core.",
        table: { caption: "When the Milky Way core is visible, by month",
          head: ["Month", "Core first appears", "Core gone by"],
          rows: [["May", "12am", "4am"], ["June", "11pm", "3:30am"], ["July", "10pm", "3am"], ["August", "8:30pm", "2am"], ["September", "7pm", "12:30am"], ["October", "6pm", "10pm"]],
          note: "Times are approximate and from a Khaleej Times table (7 May 2025). The core is clearest in July and August.",
          source: { label: "Khaleej Times: Milky Way visible from May to October", url: "https://www.khaleejtimes.com/space/uae-milky-way-visible-from-may-to-october-2025" } } },
  
      { id: 'moon-calendar', h2: 'Moon calendar 2026–27',
        body: "Pick a date within a few days of the new moon. A bright moon washes out the fainter parts of the Milky Way almost as much as city light, so the dark window matters as much as the month.",
        table: { caption: "New moons from October 2026 to September 2027 (computed)",
          head: ["New moon (UAE time, computed)", "Dark window (4 days either side)", "What is up"],
          rows: [
            ["Sat 10 Oct 2026, 19:50", "6 to 14 Oct", "Core in the evening, about 6pm to 10pm"],
            ["Mon 9 Nov 2026, 11:02", "5 to 13 Nov", "No core; constellations and camping"],
            ["Wed 9 Dec 2026, 04:51", "5 to 13 Dec", "No core; the Geminids peak on 13 to 14 Dec"],
            ["Fri 8 Jan 2027, 00:24", "4 to 12 Jan", "No core; the Quadrantids peak on 4 Jan"],
            ["Sat 6 Feb 2027, 19:56", "2 to 10 Feb", "No core"],
            ["Mon 8 Mar 2027, 13:29", "4 to 12 Mar", "Core not yet in the usual season, which opens in late March"],
            ["Wed 7 Apr 2027, 03:51", "3 to 11 Apr", "Core before dawn only, as the season opens"],
            ["Thu 6 May 2027, 14:58", "2 to 10 May", "Core from about midnight to 4am"],
            ["Fri 4 Jun 2027, 23:40", "31 May to 8 Jun", "Core from about 11pm to 3:30am"],
            ["Sun 4 Jul 2027, 07:01", "30 Jun to 8 Jul", "Core from about 10pm to 3am"],
            ["Mon 2 Aug 2027, 14:05", "29 Jul to 6 Aug", "Core from about 8:30pm to 2am; peak season"],
            ["Tue 31 Aug 2027, 21:41", "27 Aug to 4 Sep", "Core in the evening, about 7pm to 12:30am"]
          ],
          note: "New-moon times are computed with the PyEphem astronomy library for UAE time (GST, UTC+4) and agree with published new-moon tables to the minute. The Skylive moon calendar and MoonGiant confirm the October date. What is up is from the Khaleej Times month table and season dates. Checked 1 Oct 2026.",
          source: { label: "Skylive: Moon calendar, October 2026", url: "https://theskylive.com/moon-calendar?year=2026&month=10" } } },
  
      { id: 'meteor-showers', h2: 'Meteor showers: the next three',
        body: "Meteor showers need no equipment and no core, so they work in the winter months when the Milky Way is not up. Of the next three, the Geminids have the best moon of the year.\n\nThe Geminids peak on the night of 13 to 14 December 2026. The moon is a thin waxing crescent, and by our calculation it sets at about 21:15 on 13 December and about 22:05 on 14 December, so the sky is moonless from about 22:30 to dawn. EarthSky gives the best viewing around 2am, with up to about 120 meteors an hour under ideal dark skies.\n\nThe Orionids peak on 21 October 2026 at 18:00 UTC (22:00 UAE time), with EarthSky quoting 10 to 20 meteors an hour. The moon is about three-quarters lit and sets at about 02:25 on the morning of 22 October (computed), leaving about two and a half hours of dark sky before dawn twilight.\n\nThe Quadrantids peak on 4 January 2027 at 05:47 UTC, which is 09:47 in the UAE, after sunrise. EarthSky describes a peak lasting only about six hours, with over 100 meteors an hour possible under ideal conditions, so expect fewer in the pre-dawn hours here. The moon is a thin waning crescent that rises at about 04:15 (computed).",
        table: { caption: "Meteor showers, October 2026 to January 2027",
          head: ["Shower", "Peak (UAE time)", "Moon", "Rate under ideal skies", "Best window"],
          rows: [
            ["Orionids", "21 Oct 2026, 22:00 (18:00 UTC)", "About 76% lit; sets about 02:25 on 22 Oct", "10 to 20 an hour", "About 02:30 to 05:00 on 22 Oct"],
            ["Geminids", "14 Dec 2026, 09:44 (05:44 UTC), after sunrise", "Waxing crescent; sets about 21:15 on 13 Dec and 22:05 on 14 Dec", "Up to about 120 an hour", "From about 22:30 to dawn on 13 to 14 Dec; best around 2am"],
            ["Quadrantids", "4 Jan 2027, 09:47 (05:47 UTC), after sunrise", "Waning crescent; rises about 04:15", "Over 100 an hour at a narrow peak", "The pre-dawn hours of 4 Jan"]
          ],
          note: "Peak times and rates are from EarthSky; moonset, moonrise and dark windows are computed for Dubai with PyEphem. Checked 1 Oct 2026.",
          source: { label: "EarthSky: Geminid meteor shower", url: "https://earthsky.org/astronomy-essentials/everything-you-need-to-know-geminid-meteor-shower/" } } },
  
      { id: 'tours-or-diy', h2: 'Tours or DIY',
        body: "Going on your own is free: PropertyFinder says there are no charges for independent trips to Al Quaa. A tour costs money but removes the driving, the fuel, the tents and the navigation in the dark. Prices below are what each source lists and are not quotes.",
        table: { caption: "What stargazing tours and events cost",
          head: ["Option", "Price listed", "What it is", "As at"],
          rows: [
            ["Desert Dreams, Al Quaa overnight", "AED 450 per person", "Minimum 4 people; includes barbecue dinner, breakfast, private tent, camp gear, 4x4 and guides; transfers are extra", "Page read 1 Oct 2026 (undated)"],
            ["PropertyFinder, organised tours", "About AED 550 per person", "Full stargazing tours at Al Quaa", "Published 23 Nov 2025"],
            ["Dubai Desert, shared desert tours", "AED 350 to 500 per person", "Shared stargazing tours near Dubai", "Page read 1 Oct 2026 (undated)"],
            ["Dubai Desert, private camps", "AED 600 to 1,200", "Private stargazing camps; price depends on the level of luxury", "Page read 1 Oct 2026 (undated)"],
            ["Al Sadeem Observatory, Abu Dhabi", "AED 300 adult, AED 100 child (8 to 17)", "Guided observatory sessions", "PropertyFinder, 12 Mar 2025"]
          ],
          note: "Prices change. Confirm with the operator before you book.",
          source: { label: "Desert Dreams: Al Quaa overnight stargazing", url: "https://www.desertdreams.ae/al-quaa-desert-milky-way-stargazing-overnight-camping-abu-dhabi" } },
        after: "Dubai Astronomy Group, a volunteer astronomy society, runs public stargazing evenings with telescopes and guided sessions. The most recent we can confirm: a Milky Way event at Al Quaa in late May 2026, which Khaleej Times reported drew hundreds of people, and an event at Al Qudra on 2 May 2026 (7pm to 10pm, AED 200 for adults and AED 150 for children under 13, per Travel And Tour World, 29 April 2026). An earlier Al Quaa evening on 21 June 2025 cost AED 120 including a bus from Jebel Ali Metro (Gulf News). Dates and prices change with each event, so check dubaiastronomy.com for the next one.\n\nAl Thuraya Astronomy Centre is a public astronomy facility in Mushrif Park, Dubai, established in 2018 under directives from Sheikh Mohammed bin Rashid Al Maktoum. MyBayut lists public telescope viewing at AED 20 for 10 minutes, planetarium shows at AED 20 and courses, with hours of Saturday to Thursday 1pm to 9pm and Friday 5pm to 9pm (checked 1 Oct 2026). It is inside the city, so it suits the moon and the planets rather than the Milky Way; phone ahead on +971 4 221 6603." },
  
      { id: 'abu-dhabi', h2: 'The Milky Way in Abu Dhabi',
        body: "For the Milky Way in Abu Dhabi, Al Quaa is the main choice. It lies in southern Abu Dhabi on the Al Ain road, about 90 minutes from Abu Dhabi city and two to three hours from Dubai. Our Al Quaa guide covers the drive, the coordinates and what to bring.\n\nLiwa Oasis appears in PropertyFinder's guide to stargazing in Abu Dhabi, which suggests November to April for cool nights; no darkness measurement is given for it." },
  
      { id: 'gear-tips', h2: 'Gear and phone tips',
        body: "Give your eyes twenty to thirty minutes away from any white light, including headlights and phone screens. A red-light torch keeps your night vision, and binoculars add real depth to the core without the bulk of a telescope.\n\nA phone camera on its own will mostly show black: night skies need a long exposure on a steady tripod, or a night mode pushed well past its automatic setting. Fuel up before you go, download offline maps because signal is patchy, wear closed shoes (Khaleej Times notes scorpions and other wildlife), and stay on the paved or packed surface rather than loose sand at the edges." }
    ],
    faqs: [
      ['When can you see the Milky Way in the UAE?', 'The core is visible from about May to October, clearest in July and August. Khaleej Times quotes a wider season of late March to September, so the edges are approximate. In October it shows only in the early evening, about 6pm to 10pm, and in midwinter it is below the horizon at night.'],
      ['What is the best place near Dubai to see the Milky Way?', 'Al Quaa in southern Abu Dhabi is one of the darkest accessible skies in the UAE, about 2.5 hours from Dubai. Closer options are Wadi Shawka dam (about an hour), Al Qudra and Mleiha, which trade some darkness for a shorter drive.'],
      ['How far from the city do I need to go?', 'The Emirates Astronomical Society chairman, quoted by Gulf News, advises at least 35 km from urban areas. You can check how bright the sky is at a site on the light pollution map at lightpollutionmap.info.'],
      ['Do I need a telescope?', 'No. On a clear, moonless night the Milky Way is visible to the naked eye once your eyes have adjusted, which takes twenty minutes or so. Binoculars add detail.'],
      ['When is the next good Milky Way night?', 'The new moon on Saturday 10 October 2026 gives the last evening window of the season, from about 6 to 14 October. The next core season opens in spring 2027 (see the moon calendar above).'],
      ['What about meteor showers?', 'The Geminids peak on the night of 13 to 14 December 2026, with the moon setting at about 22:05 and a dark sky after about 22:30. The Orionids peak on 21 October and the Quadrantids on 4 January 2027, but the Quadrantid peak falls after sunrise in the UAE.'],
      ['Is stargazing in the UAE free?', 'Yes if you go on your own: Al Quaa and most of the other spots here charge no entry fee. Organised tours and Dubai Astronomy Group events are paid; see the price table above.']
    ],
    sources: [
      ["Khaleej Times: UAE Milky Way visible from May to October (7 May 2025)", "https://www.khaleejtimes.com/space/uae-milky-way-visible-from-may-to-october-2025"],
      ["Khaleej Times: Milky Way season, how to visit Al Quaa (31 May 2026)", "https://www.khaleejtimes.com/uae/milky-way-season-abu-dhabi-al-quaa-location-timing-tips"],
      ["Gulf News: Stargazers in the UAE can catch the Milky Way all summer long (8 May 2025)", "https://gulfnews.com/uae/science/stargazers-in-the-uae-can-catch-the-milky-way-all-summer-long-1.500119274"],
      ["Skylive: Moon calendar, October 2026", "https://theskylive.com/moon-calendar?year=2026&month=10"],
      ["MoonGiant: Moon phase on 10 October 2026", "https://www.moongiant.com/phase/10/10/2026/"],
      ["EarthSky: Orionid meteor shower 2026", "https://earthsky.org/clusters-nebulae-galaxies/everything-you-need-to-know-orionid-meteor-shower/"],
      ["EarthSky: Geminid meteor shower 2026", "https://earthsky.org/astronomy-essentials/everything-you-need-to-know-geminid-meteor-shower/"],
      ["EarthSky: Quadrantid meteor shower 2027", "https://earthsky.org/astronomy-essentials/everything-you-need-to-know-quadrantid-meteor-shower/"],
      ["Light Pollution Map", "https://www.lightpollutionmap.info"],
      ["The National: Al Quaa, secluded Abu Dhabi spot for Milky Way views (updated 8 Oct 2024)", "https://www.thenationalnews.com/travel/2020/12/18/al-quaa-secluded-abu-dhabi-spot-that-offers-out-of-this-world-views-of-the-milky-way/"],
      ["PropertyFinder: Al Quaa Milky Way spot (23 Nov 2025)", "https://www.propertyfinder.ae/blog/al-quaa-milky-way-spot/"],
      ["PropertyFinder: Stargazing in Abu Dhabi (12 Mar 2025)", "https://www.propertyfinder.ae/blog/stargazing-abu-dhabi/"],
      ["Desert Dreams: Al Quaa overnight stargazing and camping", "https://www.desertdreams.ae/al-quaa-desert-milky-way-stargazing-overnight-camping-abu-dhabi"],
      ["Dubai Desert: Stargazing spots in Dubai", "https://dubaidesert.ae/blog/stargazing-spots-in-dubai"],
      ["MyBayut: Al Thuraya Astronomy Centre", "https://www.bayut.com/mybayut/al-thuraya-astronomy-centre/"],
      ["Travel And Tour World: Stargazing at Al Qudra on 2 May 2026 (29 Apr 2026)", "https://www.travelandtourworld.com/news/article/stargazing-in-dubais-desert-unveil-the-mysteries-of-the-night-sky-at-al-qudra-on-2-may-2026/"],
      ["Gulf News: June 21 Milky Way event at Al Quaa (2025, AED 120)", "https://gulfnews.com/things-to-do/events-concerts/mark-your-calendar-june-21-brings-rare-milky-way-spectacle-to-al-quaa-abu-dhabi-1.500166560"],
      ["Dubai Astronomy Group", "https://dubaiastronomy.com/"]
    ],
    todo: [
      "TODO for Faheem: /locations/al-quaa-desert/ Quick answers, FAQ and 'Being honest about the hard parts' still say a 4x4 is required, but The National (updated 8 Oct 2024), PropertyFinder (23 Nov 2025) and Khaleej Times (31 May 2026) say a regular car reaches the usual pull-off. The page's own 27 Sep audit agrees. This guide follows the sources; fix the Al Quaa page to match.",
      "TODO for Faheem: Al Quaa page months conflict (Apr-Oct, May-Oct, Oct-Mar). This guide shows May-Oct as the core season with Khaleej Times' late March to September as the wider range.",
      "TODO for Faheem: the old text said Dubai Astronomy Group held an Al Quaa event on 16 May 2026. I could not open dubaiastronomy.com (robots block) and found no source for that date; Khaleej Times (31 May 2026) says a late-May event. Confirm the date on dubaiastronomy.com; the page now cites late May 2026 and 2 May 2026 (Al Qudra).",
      "TODO for Faheem: 'core low in the south-west after dusk' is not stated by Khaleej Times (it gives an arc from north-east to south-west, centre towards Scorpius and Sagittarius). Left out; add only with a source or your own observation.",
      "TODO for Faheem: Lahbab red dunes drive time, access and facilities not found in any source opened; kept as 'Not confirmed'.",
      "TODO for Faheem: Al Qudra/Al Marmoom drive time (about 1 hour) comes from our own Love Lake and Al Qudra pages; Gulf News and Dubai Desert give none.",
      "TODO for Faheem: Wadi Shawka drive time here is 1 to 1h15 (our page); Gulf News gives 45 minutes from Dubai. Pick one.",
      "TODO for Faheem: Al Thuraya Astronomy Centre hours and prices are from MyBayut (undated). Confirm on althurayaastronomycenter.ae or by phone (+971 4 221 6603).",
      "TODO for Faheem: timeanddate.com returned 403, so the new-moon time is cited to Skylive (16:50 London time on 10 Oct = 19:50 UAE) and MoonGiant (date only). Open timeanddate.com/moon/phases/uae/dubai in a browser to add it as a third check. Moonset/moonrise and dark windows are computed (PyEphem, Dubai 25.2N 55.3E).",
      "TODO for Faheem: Orionids moon: EarthSky says the moon sets before dawn; Royal Museums Greenwich says moonlight interferes with the peak. The 02:25 moonset (computed) reconciles both; the page gives the computed window.",
      "TODO for Faheem: IMO website was down (only its 2027 PDF calendar was available), so showers rest on EarthSky. Check the IMO 2027 PDF for the Quadrantid peak time.",
      "TODO for Faheem: Jebel Jais closure (WOW-RAK, 14 Sep 2026) may have ended; update the table row and remove the caveat when the mountain reopens.",
      "TODO for Faheem: Time Out Dubai (405) and dubaiastronomy.com (robots) could not be opened; no Perseids 2027 or Time Out content used.",
      "TODO for Faheem: the 'until' field on the this-month section is 2026-10-15; the table inside it and the October FAQ answer also refer to 10 October, so review them after that date.",
      "TODO for Faheem: Jebel Hafeet fog caution and Al Qudra/Love Lake facilities come from our own place pages, not re-checked today."
    ]
  },
  {
    slug: 'camping-near-dubai', h1: 'Camping Near Dubai: Best Spots for a Weekend Escape',
    title: 'Camping Near Dubai — Best Spots for a Weekend Escape | Sahra & Beyond',
    desc: 'The best camping spots near Dubai — desert lakes and dunes within a short drive, with GPS, the best season and what to bring for a weekend.',
    pick: ['love-lake', 'crescent-moon-lake', 'desert-camping-lake-view', 'big-red', 'half-desert'].map(id => locations.find(l => l.id === id)).filter(Boolean),
    intro: "You don't have to drive for hours to camp under a sky full of stars. Some of the best camping near Dubai is less than an hour from the city — quiet desert lakes, rolling dunes and wide-open sand where you can pitch a tent, light a fire and watch the sun go down.\n\nThis guide rounds up our favourite weekend camping spots within easy reach of Dubai, each with accurate GPS, the best season to go and a difficulty rating. Most are free, facility-free desert sites, so the trade-off for that solitude is coming fully self-sufficient.",
    sections: [
      { h2: 'How far is each spot from the city?', body: "All of the picks above sit within roughly a 40–75 minute drive of central Dubai, which makes them ideal for a Friday-night-out, Saturday-morning-back weekend. The desert-lake sites are the gentlest introduction; the dune spots reward a bit more confidence behind the wheel. Always check the access notes on each location page, because the last stretch is often soft sand." },
      { h2: 'Do you need a 4x4?', body: "For the lake and lake-view sites you can usually park on firm ground near the edge and walk in. For the dune spots, a 4x4 with lowered tyre pressures is strongly recommended, and you should never head into soft sand alone — go in a convoy of at least two vehicles, carry a tow rope and recovery boards, and know how to air your tyres back up before you hit tarmac." },
      { h2: 'What to bring', body: "These are wild sites with no toilets, bins, water or shops. Bring more water than you think you need (around four litres per person per day), shade, warm layers for the night, a power bank, a first-aid kit and rubbish bags. Each location page on this site has a packing checklist you can tailor to your group size and whether you're staying overnight." },
      { h2: 'Rules and etiquette', body: "Camping in the desert is a privilege, not a right. Pack out everything you bring in, keep fires small and contained, give wildlife and other campers space, and avoid driving over vegetation. Leaving these places exactly as you found them is what keeps them open and beautiful for the next group." },
    ],
    faqs: [
      ['Where can I camp near Dubai for free?', 'Several desert sites near Dubai — including the lakes and dune areas in this guide — are free, wild camping spots with no booking required. They have no facilities, so you must be fully self-sufficient and pack out all your rubbish.'],
      ['Is it safe to camp in the desert near Dubai?', 'Yes, with preparation. Tell someone your plans, carry plenty of water, avoid driving into soft sand alone, bring a first-aid kit and check the weather. The cooler months (October to April) are far safer and more comfortable than the summer heat.'],
      ['When is the best time to camp near Dubai?', 'October to April. Daytime temperatures are pleasant and nights are cool, sometimes cold, so bring warm layers. Summer desert camping is not recommended due to extreme heat.'],
      ['Do I need a permit to camp in the desert?', 'Most wild desert sites near Dubai do not require a permit, but rules vary by emirate and some protected or private areas do. Always respect signage and local regulations, and never camp in clearly restricted zones.']
    ]
  },
  {
    slug: 'wadis', related: [["/hiking/", "Hiking in the UAE", "Trails, heat and flash-flood safety"], ["/mountain-escapes/", "Mountain escapes", "Cooler air in the Hajar"], ["/locations/wadi-wurayah/", "Wadi Wurayah", "UNESCO site, guided tours only"], ["/hiking-t-shirts/", "Hiking t-shirts", "Trail tees for the Hajar"]],
    h1: 'Wadis in the UAE: Pools, Waterfalls and Where to Go',
    title: 'Wadis in the UAE: 10 Compared, Swimming & Near Dubai',   /* 8 Dec 2026 (SEO audit): the words searchers use (wadis in uae, wadi near me) */
    desc: 'Ten wadis in the UAE compared: swimming, 4x4, drive from Dubai, permits and best months, plus the UAE’s waterfalls and flash-flood safety.',
    pick: ['wadi-wurayah', 'wadi-naqab', 'wadi-showka', 'wadi-kub', 'al-rafisah-dam'].map(id => locations.find(l => l.id === id)).filter(Boolean),
    intro: "Wadis are the dry valleys that run through the Hajar Mountains, and the UAE's best-known ones sit in Ras Al Khaimah, Fujairah and Sharjah, within about two hours of Dubai. Some hold pools after rain, one has a waterfall that runs all year, and several are better for walking than for swimming.\n\nThis guide compares ten of them side by side, then covers which have water in summer, which are closest to Dubai, the UAE's waterfalls, and the flash-flood and etiquette rules that apply to every wadi. Details are as at 1 October 2026. Access rules change, so check before you go.",
    sections: [
      {
        id: 'wadis-compared',
        h2: 'The wadis compared',
        body: "The table covers ten wadis, all in the UAE. Where no published source gives a figure, the cell says Not confirmed rather than a guess. The four wadis with their own guide on this site link from the first column.\n\nTwo cautions apply to the whole table. Swimming depends on recent rain and local rules, so treat any pool as a bonus, follow signs and never dive into water you have not checked. And Wadi Wurayah is visited in controlled guided groups, so it is not a turn-up-and-walk wadi.",
        table: {
          caption: 'Ten UAE wadis compared, as at 1 October 2026',
          head: ['Wadi', 'Emirate', 'Can you swim?', '4x4 needed?', 'Drive from Dubai', 'Permit / access', 'Best months'],
          rows: [
            [{ t: 'Wadi Wurayah', href: '/locations/wadi-wurayah/' }, 'Fujairah', 'Not confirmed. A freshwater pool sits below the waterfall, but swimming is not addressed', 'Not confirmed. Access is by guided tour', 'Not confirmed. About 45 km from Fujairah city', 'Guided tours only, booked through Fujairah Holidays, from Dh300 a person (July 2026)', 'Cooler months. Tours restart in early to mid-October'],
            ['Wadi Bih', 'Ras Al Khaimah / Fujairah', 'Shallow pools reported (Visit Ras Al Khaimah, as Al Beeh)', 'An SUV is suggested for the winding roads', 'About 1h30 via the E611', 'Not confirmed', 'October to March'],
            ['Wadi Ghalilah', 'Ras Al Khaimah', 'Not confirmed. Best known for the hard Stairway to Heaven hike', 'Not confirmed', 'Not confirmed', 'Not confirmed', 'Not confirmed'],
            ['Wadi Al Hayl', 'Fujairah', 'Small pools and streams. Swimming not confirmed', 'Not confirmed', 'Not confirmed', 'Not confirmed. Described as an ecologically sensitive site', 'October to March'],
            ['Wadi Siji', 'Fujairah', 'Natural streams and pools. Swimming not confirmed', 'Not confirmed', 'Not confirmed', 'Not confirmed', 'October to March'],
            ['Wadi Abadilah', 'Fujairah', 'Pools in the wadi. What’s On says swimming is possible', 'Not confirmed', 'About 1h30', 'Not confirmed', 'Not confirmed'],
            [{ t: 'Wadi Kub', href: '/locations/wadi-kub/' }, 'Ras Al Khaimah / Fujairah', 'Rock pools after rain. Swimming not confirmed', 'A car reaches the trailhead. High clearance for the wadi bed', 'About 1h45 (approximate)', 'Free, open access, no gate', 'October to April'],
            [{ t: 'Wadi Naqab', href: '/locations/wadi-naqab/' }, 'Ras Al Khaimah', 'Seasonal pools after rain, wading depth', 'Yes, for the last few kilometres to the trailhead', 'About 2 hours', 'No permit. Groups of 10 or more notify RAK tourism authorities', 'October to April'],
            [{ t: 'Wadi Shawka (Showka)', href: '/locations/wadi-showka/' }, 'Ras Al Khaimah', 'Seasonal natural pools that form after rain', 'No for the dam and park. Higher clearance helps beyond', 'About 1h to 1h15 (around 92 km)', 'Free entry', 'November to April'],
            ['Wadi Helo (Al Helo)', 'Sharjah', 'Not confirmed. Wikipedia says the valley’s water has dried up', 'Not confirmed', 'About 1h40', 'Not confirmed', 'Not confirmed']
          ],
          note: 'Not confirmed means no published source gives the detail yet. Drive times are approximate and depend on traffic. Visit Ras Al Khaimah spells Bih as Al Beeh, and Bih runs across the Ras Al Khaimah and Fujairah boundary.',
          source: { label: 'MyBayut Fujairah wadi list, Visit Ras Al Khaimah, What’s On, Khaleej Times and our own place guides (full list under Sources)', url: 'https://www.bayut.com/mybayut/fujairah-wadi-list/' }
        }
      },
      {
        id: 'wadis-water-in-summer',
        h2: 'Which wadis have water in summer?',
        body: "Only one wadi in the UAE is reported to have a waterfall that flows all year: Wadi Wurayah. Khaleej Times gives the waterfall as about 13 metres high and says it flows through the summer months, and What's On calls it the UAE's only permanent year-round waterfall. The catch is access. Visits are by guided tour in the cooler months, so the year-round water is not something you can go and see in August.\n\nEverywhere else, assume the pools depend on rain. Visit Ras Al Khaimah says Wadi Shawka's natural pools form after rainfall, and Wadi Naqab and Wadi Kub fill with seasonal pools after winter rain. Wikipedia says the water in Wadi Helo has dried up.\n\nSummer is also the wrong season for the walk itself. Visit Ras Al Khaimah gives October to April as the best hiking season and says summer conditions make the Wadi Naqab trails inadvisable because of the heat."
      },
      {
        id: 'wadis-near-dubai',
        h2: 'Wadis near Dubai',
        body: "Drive times below are approximate and from Dubai.\n\nWadi Shawka, Ras Al Khaimah: about an hour to an hour and a quarter. It is the easiest first wadi: any car reaches the dam and park area, entry is free, and the dam area has washrooms and shaded seating.\n\nWadi Abadilah and Wadi Bih: both about an hour and a half. What's On puts Abadilah at 1h30, a trail through farmland described as easy to moderate. MyBayut gives about 90 minutes to Wadi Bih via the E611.\n\nRainbow Valley, Wadi Ghub, Fujairah: about an hour and a half from downtown Dubai, an 11 km round trip of four to six hours through multicoloured layered rock. The Road Reel says a sedan can reach the parking area, no permit is needed, and the small seasonal pools are not suitable for swimming. It lists late November to mid-March as the best months.\n\nWadi Helo, Sharjah: about 1h40 (What's On).\n\nWadi Kub, about 1h45, and Wadi Naqab, about two hours, are the two longer drives. Naqab is a hard mountain hike that needs a 4x4 for the final stretch, and Kub is a quiet wild-camping valley with no facilities.\n\nWadi Wurayah is in Fujairah, about 45 km from Fujairah city. Its drive time from Dubai is not confirmed, and it can only be visited as part of a booked tour."
      },
      {
        id: 'waterfalls-in-the-uae',
        h2: 'Waterfalls in the UAE',
        body: "Wadi Wurayah, Fujairah. The UAE's only permanent natural waterfall is about 13 metres high, flows year-round and sits inside a reserve of about 220 square kilometres in the Hajar Mountains (Khaleej Times, 27 July 2026). Wadi Wurayah joined the UNESCO World Heritage List on 25 July 2026 (What's On, 4 August 2026). Visits are by guided tour only, booked through Fujairah Holidays, with packages from Dh300 a person, and individual access is not permitted.\n\nSeasonal waterfalls. Visit Ras Al Khaimah says Wadi Shawka leads past small pools to waterfalls where you can take a dip, and our Wadi Kub guide notes seasonal waterfalls after rain. These appear only after rain, and rain is also what makes a wadi dangerous.\n\nMan-made waterfalls. Two waterfalls on Sharjah's east coast are artificial. PropertyFinder describes the Khorfakkan waterfall as man-made, built into natural rock above Khorfakkan Beach, and free to visit (October 2025). Visit Sharjah calls the waterfall at Al Rafisah Dam man-made, and PropertyFinder puts the dam about 10 to 15 minutes from the Khorfakkan waterfall. Both are worth a stop, but neither is a natural waterfall."
      },
      {
        id: 'wadi-flash-flood-safety',
        h2: 'Flash-flood safety: read this first',
        body: "Wadis can flood fast and without warning, even when it is not raining where you are. Rain in the mountains upstream can send a wall of water down a dry valley. Visit Ras Al Khaimah says Wadi Naqab can fill with water quickly and that you should never attempt the hike when rain is expected.\n\nNever enter a wadi if rain is forecast anywhere in the catchment. Check the National Center of Meteorology forecast before you go, keep an eye on the sky, and know your exit route to higher ground. If water starts rising or turning muddy, get out immediately. Do not camp in the wadi bed."
      },
      {
        id: 'wadi-etiquette',
        h2: 'Wadi etiquette and what to bring',
        body: "Wadi pools and streams are fragile. MyBayut notes that littering is strictly prohibited in the Fujairah wadis, with potential fines, so carry out every scrap of rubbish. Visit Ras Al Khaimah advises dressing modestly and leaving no trace. Keep out of areas marked as protected or under renovation, and stay on the paths at sensitive sites such as Wadi Al Hayl and Wadi Wurayah.\n\nBring plenty of water, sun protection, sturdy shoes that grip when wet, a dry bag for your phone, a small first-aid kit and snacks. Most wadis have no shop or tap, and mobile signal can be patchy. Start early to beat both the heat and the crowds, and tell someone your route."
      },
      {
        id: 'best-season-for-wadis',
        h2: 'Best season for wadis',
        body: "October to April is the usual window, with some wadis quoted slightly narrower: November to April for Shawka, and October to March for the Fujairah wadis in the MyBayut list. Avoid wadis during and just after heavy rain, and avoid summer, when the heat makes the approach walks unsafe."
      },
      {
        id: 'wadi-shab-is-in-oman',
        h2: 'Wadi Shab is in Oman',
        body: "Wadi Shab, the swimming wadi near Tiwi, is in the Al Sharqiyah region of Oman, less than two hours' drive from Muscat (Oman Tripper). It is not in the UAE and is not in this guide."
      }
    ],
    faqs: [
      ['Can you swim in the wadis in the UAE?', "Sometimes. Wadi Shawka, Wadi Naqab and Wadi Kub have seasonal pools that form after rain, and What's On says swimming is possible at Wadi Abadilah. Whether swimming is allowed at Wadi Wurayah is not confirmed, and the small pools in Rainbow Valley are described as not suitable for swimming. Pools depend on recent rain, so check conditions, follow signs and never dive into water you have not checked."],
      ['Is there a waterfall in the UAE?', "Yes. Wadi Wurayah in Fujairah has the UAE's only permanent natural waterfall, about 13 metres high and flowing year-round according to Khaleej Times. Other waterfalls appear only after rain. The waterfalls at Khor Fakkan and Al Rafisah Dam on Sharjah's east coast are man-made."],
      ['Can I visit Wadi Wurayah?', "Only on a guided tour. Khaleej Times (27 July 2026) says tours are booked through Fujairah Holidays, individual access is not permitted, and packages start from Dh300 a person. Tours run in the cooler months and restart in early to mid-October."],
      ['Do I need a 4x4 to reach the wadis?', "It depends on the wadi. A regular car reaches the dam and park area at Wadi Shawka and the trailhead at Wadi Kub. Wadi Naqab needs a 4x4 for the last few kilometres to the trailhead. MyBayut suggests an SUV for the winding roads at Wadi Bih. For several wadis in the table the access is not confirmed."],
      ['Which wadi is closest to Dubai?', "Wadi Shawka in Ras Al Khaimah is the closest of the ten, at about an hour to an hour and a quarter. Wadi Abadilah and Wadi Bih are about an hour and a half away, and Rainbow Valley in Wadi Ghub is about the same."],
      ['When is the best time to visit a wadi in the UAE?', "October to April, with the exact window varying by wadi: November to April for Wadi Shawka and October to March for the Fujairah wadis listed by MyBayut. Avoid summer heat, and never enter a wadi during or just after heavy rain or when rain is forecast upstream."],
      ['Is Wadi Shab in the UAE?', "No. Wadi Shab is in the Al Sharqiyah region of Oman, less than two hours from Muscat. The wadis in this guide are all in the UAE."]
    ],
    sources: [
      ['MyBayut: Fujairah wadis (Wurayah, Al Hayl, Siji, Bih and more)', 'https://www.bayut.com/mybayut/fujairah-wadi-list/'],
      ['MyBayut: Wadi Bih', 'https://www.bayut.com/mybayut/wadi-bih-ras-al-khaimah/'],
      ['Visit Ras Al Khaimah: the UAE’s hidden waterfalls and wadis (27 March 2023)', 'https://visitrasalkhaimah.com/blog/a-guide-to-the-uaes-hidden-waterfalls-and-wadis/'],
      ['Visit Ras Al Khaimah: Wadi Naqab hike', 'https://visitrasalkhaimah.com/blog/wadi-naqab-hike/'],
      ['Visit Ras Al Khaimah: Wadi Shawka', 'https://visitrasalkhaimah.com/location/place/wadi-shawka/'],
      ['What’s On: hiking trails to try in the UAE (3 October 2024)', 'https://whatson.ae/2024/10/hiking-trails-to-try-in-the-uae/'],
      ['Khaleej Times: how to visit Wadi Wurayah (27 July 2026)', 'https://www.khaleejtimes.com/travel/uae-attractions/how-to-visit-wadi-wurayah-fujairah'],
      ['What’s On: Wadi Wurayah, the UAE’s first natural UNESCO World Heritage Site (4 August 2026)', 'https://whatson.ae/2026/08/wadi-wurayah-a-guide-to-the-uaes-first-natural-unesco-world-heritage-site/'],
      ['Wikipedia: Wadi Helo', 'https://en.wikipedia.org/wiki/Wadi_Helo'],
      ['The Road Reel: Rainbow Valley (Spectrum) trail, Fujairah', 'https://www.theroadreel.com/rainbow-valley-hike-fujairah-uae/'],
      ['PropertyFinder: Khorfakkan waterfall guide (October 2025)', 'https://www.propertyfinder.ae/blog/khorfakkan-waterfall/'],
      ['Visit Sharjah: the waterfall at Al Rafisah Dam', 'https://www.visitsharjah.com/al-rafisah-dam/experiences/the-waterfall/'],
      ['Oman Tripper: Wadi Shab', 'https://omantripper.com/wadi-shab/'],
      ['National Center of Meteorology (UAE)', 'https://www.ncm.gov.ae/']
    ],
    todo: [
      'TODO for Faheem: /locations/wadi-wurayah/ is being built in parallel; the table and pick link to it. Confirm the page exists at build time (pick uses .filter(Boolean), the table link would 404 if it does not).',
      'TODO for Faheem: Wadi Wurayah swimming, 4x4 and Dubai drive time are Not confirmed. Khaleej Times mentions a freshwater pool but not whether swimming is allowed; ask Fujairah Holidays. Khaleej Times also says visits run on Saturdays with limited spaces and What’s On says the site has been open since January 2026; neither is published here until Fujairah Holidays confirms the current schedule.',
      'TODO for Faheem: no source found for Ghalilah (swim, 4x4, drive, permit, months), Al Hayl or Siji (4x4, drive, permit), Abadilah (4x4, permit, months; Greenway Adventures, 2022, says a sedan is enough and the fee depends on group size, but it is an old operator page) or Helo (4x4, permit, months). Fill from first-hand notes or an official source, or drop the rows.',
      'TODO for Faheem: Wadi Bih 4x4 conflict. MyBayut says to explore by 4-wheel SUV; wow-rak.com (29 Sep 2026, a minor source) says 4x4 not required and entry free. Table shows the MyBayut line only. Also confirm Visit RAK’s Al Beeh is the same wadi as Wadi Bih (assumed from spelling and the RAK location).',
      'TODO for Faheem: Wadi Helo swimming conflict. What’s On (2024) lists a lagoon and swimming as possible; Wikipedia says the water has dried up. Table shows only the Wikipedia line and Not confirmed.',
      'TODO for Faheem: /locations/wadi-shab.json still exists (category Wadis, emirate Tiwi, desc says swim through turquoise pools). It was in the old pick and is surfaced on /places/ and in the GSC list (14 impressions). It is in Oman. Recommend removing the page or redirecting it, and certainly not listing it as a UAE wadi.',
      'TODO for Faheem: al-rafisah-dam is kept in pick only to support the man-made waterfall paragraph (it is a dam, not a wadi). Drop it from pick if you want only wadis in the cards. jabal-yanas was dropped (a summit, not a wadi).',
      'TODO for Faheem: Khorfakkan waterfall height differs by source (our Khor Fakkan guide says about 45 m from Gulf News; PropertyFinder says 43 m above sea level, 45 m long, 11 m wide), so no height is given here. PropertyFinder opening hours (8am to 6pm) not published here; add with an as-at date if wanted.',
      'TODO for Faheem: Wadi Kub drive time (about 1h45) is our own estimate per the Kub page notes, not an official figure. Shawka 1h to 1h15 is our own page; Visit RAK gives about 92 km.',
      'TODO for Faheem: the Wadi Wurayah Dh300 price and UNESCO date (25 July 2026) are as read on 1 October 2026 from Khaleej Times and What’s On; check them against the new Wurayah location page so both pages agree.'
    ]
  },
  {
    slug: 'desert-camping-beginners', h1: 'Desert Camping for Beginners in the UAE',
    title: 'Desert Camping for Beginners in the UAE — A Complete Guide | Sahra & Beyond',
    desc: 'A beginner-friendly guide to desert camping in the UAE: where to go, what to pack, sand-driving basics, safety and leave-no-trace tips.',
    pick: locations.filter(l => l.category === 'Camping'),
    intro: "Never camped in the desert before? It's one of the most magical things you can do in the UAE — and it's easier to get right than you'd think. This beginner's guide walks you through choosing a spot, packing the essentials, staying safe and camping responsibly, so your first night under the stars is a great one.\n\nStart with one of the gentler, easy-to-reach sites in our picks below, go with a friend or two, and build up from there.",
    sections: [
      { h2: 'Choosing your first spot', body: "For a first trip, pick an easy-rated site with firm ground you can reach without serious off-roading — the desert-lake sites in our picks are ideal. Go on a weekend with good weather in the cooler season, arrive with a couple of hours of daylight left so you can set up your tent and get oriented before dark, and avoid committing to deep, soft dunes until you're confident." },
      { h2: 'The essential kit', body: "You don't need expensive gear to start. The essentials: a tent and pegs that hold in sand, a sleeping bag and mat, four-plus litres of water per person per day, a head torch, warm layers for the night, sun protection, a first-aid kit, a power bank and plenty of rubbish bags. A small shovel and a sturdy ground sheet make life easier. Every location page here has a packing checklist you can tailor." },
      { h2: 'Sand-driving basics', body: "If your spot needs any off-road driving, the golden rules are: lower your tyre pressures (this is the single biggest factor in not getting stuck), keep momentum, steer smoothly, and never drive into soft sand alone. Travel with at least one other vehicle, carry a tow rope and recovery boards, and bring a compressor or have a plan to re-inflate before tarmac. If in doubt, park on firm ground and walk in." },
      { h2: 'Staying safe', body: "Tell someone where you're going and when you'll be back. Download offline maps and note your GPS coordinates — phone signal is patchy. Watch the night-time temperature drop, which catches beginners out in winter. Keep a torch handy, secure food from wildlife, and never leave a campfire unattended. If conditions change, it's always fine to pack up and head home early." },
      { h2: 'Leave no trace', body: "This is the rule that matters most. Take every piece of rubbish home with you, including food scraps and anything that blew away. Keep fires small and fully extinguish them, don't drive over plants, and leave the site cleaner than you found it. Responsible camping is what keeps these places open to everyone." }
    ],
    faqs: [
      ['Is desert camping in the UAE safe for beginners?', 'Yes — choose an easy, accessible site in the cooler months, go with others, carry plenty of water and a first-aid kit, and tell someone your plans. Start simple and build up as you gain confidence.'],
      ['What do I need for my first desert camping trip?', 'A sand-worthy tent, sleeping bag and mat, four-plus litres of water per person per day, a head torch, warm night layers, sun protection, a first-aid kit, a power bank and rubbish bags. Each location page has a full tailored checklist.'],
      ['Do I need a 4x4 to go desert camping?', 'Not always. Several beginner-friendly sites have firm ground you can reach in a normal car and walk in from. For dune sites you need a 4x4, lowered tyre pressures and a convoy — never tackle soft sand alone.'],
      ['When should beginners go desert camping in the UAE?', 'Between October and April, when temperatures are comfortable by day and cool at night. Avoid the extreme summer heat entirely.']
    ]
  },
  {
    slug: 'mountain-escapes', related: [["/hiking/", "Hiking in the UAE", "Trails by emirate, season and safety"], ["/wadis/", "Wadis in the UAE", "Ten wadis compared"], ["/hatta-guide/", "Hatta day trip", "Wadi Hub, heritage village and the dam"], ["/hiking-t-shirts/", "Hiking t-shirts", "Trail tees for the Hajar"]], h1: 'Best Mountain Escapes in the UAE',
    title: 'Best Mountain Escapes in the UAE — Hikes & Cool-Air Getaways | Sahra & Beyond',
    desc: 'The best mountain escapes in the UAE — cooler air, big views and hikes in the Hajar range, with GPS, the best season and what to bring.',
    pick: locations.filter(l => l.category === 'Mountains'),
    intro: "When the lowlands heat up, the mountains are where the UAE goes to cool down. The rugged Hajar range rises dramatically near the east coast and along the Oman border, offering cooler air, sweeping views and proper hiking — a completely different side of the Emirates to the dunes and beaches.\n\nThese are our favourite mountain escapes in the UAE, with access notes, the best season and difficulty. Pack for changeable conditions and respect the terrain — the mountains are unforgiving of the unprepared.",
    sections: [
      { h2: 'Why head for the mountains', body: "Altitude brings noticeably cooler temperatures, which makes the mountains comfortable even on the shoulders of summer. Add big horizon views, winding scenic drives and quiet trails, and they're a brilliant antidote to the city. Some spots are an easy drive-up viewpoint; others are full-day hikes — there's something for every level." },
      { h2: 'Hiking safely in the Hajar', body: "Mountain terrain is rocky, exposed and steep in places. Wear proper hiking shoes, carry far more water than you'd expect (there's rarely any on the trail), start early, and turn back with plenty of daylight to spare. Tell someone your route, download offline maps, and don't rely on phone signal. Loose rock and sudden drop-offs mean this is not the place to wander off-trail." },
      { h2: 'What to bring', body: "Sturdy footwear, sun protection, a hat, two-plus litres of water per person for a half-day (more for longer), snacks, a first-aid kit, a windproof layer for exposed ridges and a fully charged phone with offline maps. Each location page has a packing checklist you can tailor to your trip." },
      { h2: 'Best season for the mountains', body: "October to April is ideal for hiking, with comfortable daytime temperatures. The higher elevations can be genuinely cold and windy in winter, so bring a warm layer. Summer hiking at altitude is possible early in the morning but the heat lower down makes the approach tough — plan accordingly." }
    ],
    faqs: [
      ['Are there mountains to hike in the UAE?', 'Yes — the Hajar mountains near the east coast and the Oman border offer everything from easy drive-up viewpoints to full-day hikes, with cooler air and big views.'],
      ['Is it cooler in the UAE mountains?', 'Yes. Higher elevation means noticeably lower temperatures than the coast or desert, which is why the mountains are a popular escape when the lowlands are hot. Winter at altitude can even be cold and windy.'],
      ['What should I bring for a mountain hike in the UAE?', 'Proper hiking shoes, plenty of water, sun protection, snacks, a first-aid kit, a warm/windproof layer and offline maps. Start early and turn back with daylight to spare.'],
      ['When is the best time to visit the UAE mountains?', 'October to April for comfortable hiking. Bring a warm layer for the higher, windier spots, and avoid strenuous midday hikes in summer.']
    ]
  },
  {
      slug: 'hatta-guide', related: [["/hiking/", "Hiking in the UAE", "Hatta Wadi Hub routes and more"], ["/locations/hatta/", "Hatta Dam", "Kayaking, prices and hours"], ["/mountain-escapes/", "Mountain escapes", "More of the Hajar"]], h1: 'Hatta Day Trip from Dubai: Wadi Hub, Heritage Village and the Dam',
      title: 'Hatta Day Trip from Dubai: Wadi Hub, Heritage Village & Dam',
      desc: 'Plan a Hatta day trip from Dubai: Hatta Wadi Hub season and routes, Hatta Heritage Village hours and entry, the dam and how long the drive takes.',
      pick: ['hatta'].map(id => locations.find(l => l.id === id)).filter(Boolean),
      intro: "Hatta is Dubai's mountain exclave in the Hajar range, about 90 minutes by car from the city according to Visit Hatta. A day there usually combines three stops that sit close together: Hatta Wadi Hub for outdoor activities and trails, Hatta Heritage Village for the old settlement, and Hatta Dam for the turquoise reservoir.\n\nThis guide is the day-trip plan. The dam and the kayak have their own page, with boat types, ages, weight limits, prices and opening hours. Prices, hours and dates below carry the source and the date they were read, and where a source is not official the text says so.",
      sections: [
        { id: 'getting-there', h2: 'Getting there and when to go', body: "Visit Hatta gives the drive from Dubai as about 90 minutes by car. The usual route is the E44 (Dubai-Hatta Road), roughly 105 km, and it is busier on Fridays and weekends, so a weekday start is easier. There is no realistic public transport option for a day trip; the practical choices are your own car, a private driver or an organised tour.\n\nThe cooler months, October to May, are the sensible window. Summer is very hot and best avoided for outdoor activity. Hatta borders Oman, so carry ID in case your route comes near the Hatta-Al Wajajah border post, although the Wadi Hub, the Heritage Village and the dam all sit well inside the UAE." },
        { id: 'wadi-hub', h2: 'Hatta Wadi Hub', body: "Hatta Wadi Hub is the activity centre beside the dam. Visit Hatta's Plan your visit page gives the season as 1 October to 5 May, and its adventures page says Season 9 opens on 28 September (both read 1 October 2026). What's On reported the hub closing for summer on 3 May 2026, with the dam and kayaking staying open. Check the dates before you drive out, because the hub is seasonal.\n\nOn the trails, Visit Hatta describes five routes totalling 32.6 km, graded so that there is something for different levels. Individual route names and lengths are on the operator's Open Trails map, which is linked from its mountain biking page, so download it before you go rather than relying on phone signal.\n\nOther activities listed by Visit Hatta include mountain biking, a pool area and rides for children. Poolside access is listed at AED 25 per person (adventures page, read 1 October 2026). Opening hours are listed differently on different Visit Hatta pages, so confirm with the operators: Hatta Outdoor on +971 50 136 0085 or Go Gravity on +971 50 760 0278, the numbers Visit Hatta publishes.",
          table: { caption: 'Hatta Wadi Hub at a glance (read 1 October 2026)', head: ['Item', 'What the source says'], rows: [
            ['Season', '1 October to 5 May (Visit Hatta, Plan your visit); Season 9 opens 28 September (Visit Hatta, adventures)'],
            ['Trail network', 'Five graded routes, 32.6 km in total (Visit Hatta, mountain biking)'],
            ['Poolside access', 'AED 25 per person (Visit Hatta, adventures)'],
            ['Opening hours', 'Not confirmed: Visit Hatta pages differ'],
            ['Bookings', 'Hatta Outdoor +971 50 136 0085; Go Gravity +971 50 760 0278']
          ], note: 'Fees and hours change; confirm with the operator on the day.', source: { label: 'Visit Hatta: Adventures at Hatta Wadi Hub', url: 'https://www.visithatta.com/en/play/adventures' } } },
        { id: 'heritage-village', h2: 'Hatta Heritage Village', body: "Hatta Heritage Village is a restored settlement of reconstructed homes and stalls offering traditional crafts. Bayut lists Bait Al Wali (the former ruler's residence), Hatta Fort, watchtowers, a heritage museum and the Hatta falaj irrigation system among its features. It is a short drive from the dam and works as a slower stop after the water or the trails.\n\nBayut describes a visit as one of the free things to do in Dubai. Opening hours come from two third-party listings and differ: WhichMuseum lists 7:30am to 8:30pm on most days and 2:30pm to 8:30pm on Fridays, while Bayut lists daily 8am to 8pm (both read 1 October 2026). WhichMuseum advises checking hours before you visit, as they can change on special days and holidays. Neither listing is the village's own, so treat the times as a guide.",
          table: { caption: 'Hatta Heritage Village: published hours (read 1 October 2026)', head: ['Source', 'Hours listed', 'Entry'], rows: [
            ['WhichMuseum', '7:30am to 8:30pm; Friday 2:30pm to 8:30pm', 'Not stated'],
            ['Bayut (MyBayut guide)', 'Daily, 8am to 8pm', 'Free, per Bayut']
          ], note: 'Third-party listings; no official hours were found.', source: { label: 'Bayut: Hatta Heritage Village guide', url: 'https://www.bayut.com/mybayut/hatta-heritage-village/' } } },
        { id: 'dam', h2: 'Hatta Dam, briefly', body: "Hatta Dam is the reservoir most people come to photograph, and it is the base for Hatta Kayak. Swimming in the reservoir is not allowed. For boat types, age and weight limits, prices, opening hours and access, use the dedicated dam and kayak page.",
          table: { caption: 'More on the dam', head: ['Guide', 'What it covers'], rows: [[{ t: 'Hatta Dam and kayaking', href: '/locations/hatta/' }, 'Boats, ages and weight limits, prices, hours, access, swimming']] } },
        { id: 'planning', h2: 'Putting the day together', body: "A simple order is the hub or the dam in the morning, when it is cooler, and the Heritage Village later in the day, since its listed hours run to the evening. Bring water, sun protection, a hat and cash or a card for activities, and fill the tank before leaving the city. Carry snacks and water as well; the Heritage Village has no cafés or shops." }
      ],
      faqs: [
        ['How long is the drive from Dubai to Hatta?', 'Visit Hatta gives about 90 minutes by car. The E44 route is roughly 105 km and is slower on Fridays and weekends.'],
        ['When is the Hatta Wadi Hub season?', 'Visit Hatta gives 1 October to 5 May on its Plan your visit page, and its adventures page says Season 9 opens on 28 September (both read 1 October 2026). Confirm before you go.'],
        ['How many trails does Hatta Wadi Hub have?', 'Visit Hatta describes five graded routes totalling 32.6 km, with route details on the Open Trails map linked from its mountain biking page.'],
        ['Is Hatta Heritage Village free?', 'Bayut describes it as one of the free things to do in Dubai (read 1 October 2026). The village has no listing of its own among the sources checked, so confirm locally.'],
        ['What are the opening hours of Hatta Heritage Village?', 'Third-party listings differ: WhichMuseum gives 7:30am to 8:30pm (Friday from 2:30pm) and Bayut gives daily 8am to 8pm, both read 1 October 2026. Check locally before you go.'],
        ['Can you swim at Hatta Dam?', 'No. Swimming in the reservoir is not allowed for safety reasons (dubaiofw, read 1 October 2026). See the Hatta Dam and kayaking page for what you can do on the water.'],
        ['Where is the Hatta kayak information?', 'On the Hatta Dam and kayaking page at /locations/hatta/, which has boat types, ages, weight limits, prices and hours.']
      ],
      sources: [
        ['Visit Hatta: Plan your visit', 'https://www.visithatta.com/en/explore-hatta/plan-your-visit'],
        ['Visit Hatta: Adventures at Hatta Wadi Hub', 'https://www.visithatta.com/en/play/adventures'],
        ['Visit Hatta: Mountain biking', 'https://www.visithatta.com/en/play/mountain-biking'],
        ['Bayut: Hatta Heritage Village guide', 'https://www.bayut.com/mybayut/hatta-heritage-village/'],
        ['WhichMuseum: Hatta Heritage Village opening hours', 'https://whichmuseum.com/museum/hatta-heritage-village-24030/opening-hours'],
        ['What\'s On: Hatta announces closing date (May 2026)', 'https://whatson.ae/2026/05/hatta-announces-closing-date/'],
        ['dubaiofw: Hatta Dam', 'https://dubaiofw.com/hatta-dam/'],
        ['Uptown DXB: Dubai to Hatta distance', 'https://www.uptowndxb.com/dubai-to-hatta-distance/']
      ],
      todo: [
        'TODO for Faheem: confirm Hatta Wadi Hub opening hours (Visit Hatta pages disagree) and the 2026-27 season dates (1 Oct-5 May vs Season 9 opens 28 Sep).',
        'TODO for Faheem: confirm Hatta Heritage Village hours and entry fee with the site itself (only WhichMuseum and Bayut found; Visit Dubai page returned 404).',
        'TODO for Faheem: confirm Hatta Kayak hours (7am-9pm vs 7am-5:30pm); see /locations/hatta/.',
        'TODO for Faheem: Visit Hatta metadata mentions a 52 km trail with 4 challenge levels, which conflicts with 32.6 km across 5 routes; kept 32.6 km (body text).'
      ]
    },
  {
    slug: 'best-beaches', related: [["/fujairah-beaches/", "Fujairah beaches", "The east coast, beach by beach"], ["/snorkeling/", "Snorkeling in the UAE", "Reefs you can reach from shore"]], h1: 'Best Beaches in the UAE for a Day Out', compare: true,
    title: 'UAE Beaches: The Best Quiet & Natural Beaches, Compared',   /* 8 Dec 2026 (SEO audit): "uae beaches" had 3,026 impressions at #8.8 and 1 click */
    desc: 'Quiet and natural beaches across the UAE compared side by side: which sea, car or 4x4, toilets and the best months, with GPS and a guide for each beach.',
    pick: locations.filter(l => l.category === 'Coast' || l.id === 'al-rams-beach'),
    intro: "With two very different coastlines — the calm Arabian Gulf to the west and the clear, reef-rich Gulf of Oman to the east — the UAE has a beach for every kind of day out. Whether you want gentle water for the family, a snorkel over a living reef or a quiet stretch away from the resorts, the spots below are our favourites.\n\nEach has access notes, the best season and a difficulty rating, so you can pick the right beach for your plans and travel prepared.",
    sections: [
      { h2: 'East coast vs west coast', body: "The west coast (Dubai, Abu Dhabi, Sharjah) has long, sandy, generally calm beaches that are great for families and easy swims. The east coast (Fujairah and the Gulf of Oman) trades some of that calm for clearer water, coral reefs and marine life — it is the place to go for snorkeling and a more natural feel. Pick based on whether you want easy sand or underwater scenery." },
      { h2: 'Best beaches for snorkeling', body: "For snorkeling, the east coast wins. Healthy coral, turtles and reef fish are reachable straight from shore at the best spots, making it a brilliant outing for families and beginners. Go early on a weekday for the calmest, clearest water, bring your own mask and fins, and always wear reef-safe sunscreen to protect the coral." },
      { h2: 'Beach safety and etiquette', body: "Swim where it is permitted, be aware of currents and check for flags or signage. Keep an eye on children near the water, stay hydrated, and use shade and high-SPF sun protection — the UAE sun is strong even in winter. Take all your rubbish home, give wildlife space, and never touch or stand on coral." },
      { h2: 'Best season for the beach', body: "The sea is most comfortable from around October to May, with pleasant air temperatures and warm-but-refreshing water. Summer is swimmable but very hot on the sand, so go early or late in the day. Winter mornings can be breezy on the east coast, so bring a layer." }
    ],
    faqs: [
      ['Which UAE coast is best for snorkeling?', 'The east coast, on the Gulf of Oman around Fujairah, has the clearest water and coral reefs with turtles and reef fish reachable from shore. The west coast is calmer and sandier, better for easy swimming.'],
      ['When is the best time to go to the beach in the UAE?', 'October to May offers the most comfortable air and water temperatures. Summer is hot on the sand, so visit early morning or late afternoon.'],
      ['Are UAE beaches good for families?', 'Yes — the west-coast beaches are generally calm and sandy, ideal for children, while gentler east-coast spots are great for an easy first snorkel. Always supervise kids near the water.'],
      ['Do I need to pay to access UAE beaches?', 'Many public beaches are free, while some managed or resort beaches charge an entry fee. Check the specific beach before you go.']
    ]
  },
  {
    slug: 'desert-safari', h1: 'Desert Safari & Best Dune Spots in the UAE',
    title: 'Desert Safari in the UAE: Best Dune Spots and Self-Drive Safety',
    desc: 'The best dune spots in the UAE, from Liwa to Big Red, with self-drive safety and the best season for the sand.',
    pick: locations.filter(l => l.category === 'Dunes'),
    intro: "Rolling golden dunes are the classic image of the UAE, and there is no better way to experience them than out in the desert itself — whether on a guided safari or a self-drive adventure. From the towering dunes of Liwa to the accessible sands closer to the cities, the spots below are where the desert is at its most spectacular.\n\nThis guide covers what to expect, whether to self-drive or book a tour, dune-driving safety and the best season to go.",
    sections: [
      { h2: 'What to expect from a desert safari', body: "A desert safari can mean many things: a sunset dune drive, sandboarding, a camel ride, an overnight camp under the stars, or simply a quiet walk among the dunes. The dunes change colour through the day and are at their most magical at sunrise and sunset, when the light is soft and the temperatures are bearable." },
      { h2: 'Self-drive or book a tour', body: "If you have a capable 4x4 and the skills, self-driving the dunes is hugely rewarding — but it demands experience, the right recovery gear and never going alone. If you are new to it, a guided tour or experience is the safer, easier option: someone else handles the driving and logistics, and you just enjoy the ride. Many of the dune areas in this guide work for both approaches." },
      { h2: 'Dune-driving safety', body: "Soft sand is unforgiving of mistakes. Lower your tyre pressures, keep momentum, travel in a convoy of at least two vehicles, and carry a tow rope, recovery boards and a way to re-inflate before tarmac. Tell someone your plans, carry plenty of water, and avoid the dunes in the heat of summer. If you are not confident, do not go alone — book a guide instead." },
      { h2: 'Best season for the desert', body: "October to April is the season for the desert — comfortable by day and cool, sometimes cold, at night. Summer brings extreme heat that makes desert trips genuinely dangerous, so plan dune adventures for the cooler months and still carry far more water than you expect to need." }
    ],
    faqs: [
      ['Where are the best dunes in the UAE?', 'The Liwa area in Abu Dhabi has the tallest, most dramatic dunes, while spots like Big Red and the desert near the cities are more accessible. This guide lists the best dune locations with access and safety notes.'],
      ['Should I self-drive the dunes or book a tour?', 'If you are experienced, have a 4x4 with recovery gear and travel in a convoy, self-driving is rewarding. If you are new, book a guided safari — it is safer and handles the driving for you.'],
      ['Is a desert safari safe?', 'Yes, with preparation or a reputable guide. For self-drive, lower tyre pressures, travel in a convoy, carry recovery gear and water, and never go alone. Avoid the summer heat.'],
      ['When is the best time for a desert safari?', 'October to April, when daytime temperatures are comfortable and nights are cool. Avoid the extreme summer heat.']
    ]
  },
  {
    slug: 'family-friendly-outdoors', h1: 'Family-Friendly Outdoor Spots Near Dubai',
    title: 'Family-Friendly Outdoor Spots in the UAE — Easy Days Out | Sahra & Beyond',
    desc: 'The best family-friendly outdoor spots in the UAE — easy, safe places for a day out with kids, from calm lakes to gentle beaches, with tips.',
    pick: ['love-lake', 'crescent-moon-lake', 'snoopy-island', 'sir-bani-yas-island', 'big-red'].map(id => locations.find(l => l.id === id)).filter(Boolean),
    intro: "Getting kids outdoors in the UAE is easier than it looks — you just need spots that are safe, accessible and genuinely fun for all ages. This guide gathers the gentlest, most family-friendly places we love, from calm desert lakes and easy beaches to wildlife and dunes that little ones will remember.\n\nEach has access notes and the best season, so you can plan a relaxed day out without the stress.",
    sections: [
      { h2: 'Choosing a spot for kids', body: "Look for easy access (firm ground you can reach without serious off-roading), shade, and something to do — water to paddle in, wildlife to spot, or gentle dunes to roll down. The calm lakes and accessible beaches in our picks are ideal first outings, while a short, easy desert visit makes a great introduction to camping without committing to a night out." },
      { h2: 'Keeping it safe and comfortable', body: "Sun and heat are the main things to manage. Bring hats, high-SPF sunscreen, plenty of water and snacks, and go in the cooler part of the day. Keep a close eye on children near water and in the desert, where it is easy to wander. A small first-aid kit and a fully charged phone are sensible additions to any family day out." },
      { h2: 'What to pack for a family day out', body: "Water (more than you think), sun protection, snacks, wet wipes, a change of clothes, a picnic blanket and a rubbish bag for the way home. For beaches add towels and reef-safe sunscreen; for the desert add closed shoes and a light layer for later in the day. Each location page has a tailored checklist you can adjust." },
      { h2: 'Best season for family trips', body: "October to April is the sweet spot — comfortable temperatures for kids and adults alike. In summer, stick to early mornings, shaded spots and water-based outings, and keep trips short to avoid the heat." }
    ],
    faqs: [
      ['What are the best outdoor activities for kids in the UAE?', 'Calm desert lakes for paddling, gentle beaches for a first snorkel, wildlife spotting and easy dune visits are all great for families. This guide lists safe, accessible spots near Dubai and beyond.'],
      ['Are these spots safe for young children?', 'The picks here are chosen for easy access and a gentle experience, but always supervise children near water and in the desert, manage sun and heat, and carry water and a first-aid kit.'],
      ['When is the best time for a family day out?', 'October to April for comfortable temperatures. In summer, go early in the day, choose shaded or water-based spots and keep outings short.'],
      ['Do I need a 4x4 for family outdoor trips?', 'Not for most of these. The lakes, beaches and accessible spots can be reached without serious off-roading. Always check the access notes on each location page first.']
    ]
  },
  {
    slug: 'outdoor-things-to-do', h1: 'Outdoor Things to Do in the UAE This Weekend',
    title: 'Outdoor Things to Do in the UAE — Weekend Adventure Ideas | Sahra & Beyond',
    desc: 'Outdoor things to do in the UAE this weekend — camping, wadis, beaches, dunes and mountains, with the best spots, seasons and tips for residents.',
    pick: ['big-red', 'wadi-naqab', 'jebel-hafeet', 'snoopy-island', 'crescent-moon-lake'].map(id => locations.find(l => l.id === id)).filter(Boolean),
    intro: "Stuck for ideas this weekend? The UAE's outdoors offer far more than most people realise — desert camping, wadi swims, mountain hikes, reef snorkeling and golden dunes, all within a couple of hours of the cities. This guide is a quick-start menu of the best outdoor things to do, whatever kind of day you are after.\n\nPick a vibe below, then dive into the full guide or location page for GPS, the best season and what to bring.",
    sections: [
      { h2: 'For a first-time adventure', body: "If you are easing into the outdoors, start gentle: a calm desert lake for an easy camp or picnic, an accessible beach for a first snorkel, or a short scenic drive into the mountains. These give you the scenery and the experience without demanding off-road skills or a big commitment." },
      { h2: 'For a cooler-weather day', body: "When the weather is kind, this is prime time for the bigger trips: a wadi hike to a swimmable pool, a proper mountain hike with views, or a night of desert camping under the stars. The cooler months unlock the full range of what the UAE outdoors has to offer." },
      { h2: 'For a weekend with friends', body: "Make a weekend of it: dune driving or a desert safari by day and a camp by night, a wadi-and-mountain combo, or a coast trip with snorkeling and a beach camp. Travel in a group for the dune and remote trips, share the gear, and plan around the season and the weather." },
      { h2: 'Planning your trip', body: "Whatever you choose, the basics are the same: check the weather, carry plenty of water, tell someone your plans, download offline maps and pack out all your rubbish. Every location and guide on this site includes GPS, the best season, a difficulty rating and a tailored packing list to make planning easy." }
    ],
    faqs: [
      ['What outdoor activities can you do in the UAE?', 'Plenty — desert camping, dune driving and safaris, wadi hikes and swims, mountain hiking, beach days and reef snorkeling, and stargazing, all within a couple of hours of the cities.'],
      ['What can I do outdoors in the UAE this weekend?', 'Pick by mood: an easy lake or beach day for a gentle outing, a wadi or mountain hike in cooler weather, or a desert camp and dune drive for a bigger weekend. This guide links to the best spots for each.'],
      ['When is the best season for outdoor activities in the UAE?', 'October to April offers the most comfortable conditions for camping, hiking and the desert. Summer suits early-morning beach and water trips to avoid the heat.'],
      ['Do I need special gear to start?', 'Not to begin. Gentle lakes, beaches and viewpoints need little more than water, sun protection and good shoes. Bigger desert and mountain trips need more kit — each page has a tailored checklist.']
    ]
  },
  {
    slug: 'fujairah-beaches', related: [["/snorkeling/", "Snorkeling in the UAE", "Reefs you can reach from shore"], ["/best-beaches/", "Best beaches in the UAE", "The country side by side"]],
    h1: 'Fujairah Beaches: A Field Guide to the East Coast',
    title: 'Fujairah Beaches: Swimming & Snorkeling Guide | Sahra & Beyond',
    desc: 'Fujairah beaches from Dibba to Kalba: where to swim, how to snorkel Snoopy Island and Dibba Rock, drive times from Dubai, seasons and water safety.',
    pick: ['dibba', 'snoopy-island', 'khor-fakkan-beach'].map(id => locations.find(l => l.id === id)).filter(Boolean),
    intro: "Fujairah's coast faces the Gulf of Oman, with the Hajar Mountains rising close behind the shore. Its beaches run from the villages around Dibba in the north, through Al Aqah, to Fujairah city and the coast beyond. Most are free public beaches, a few are backed by resorts that sell day passes, and two of the best-known places for snorkelling are reached from the sand or by a short boat ride.\n\nThis guide sorts the coast by area and says which beaches are in Fujairah and which are not. Exact camping rules and road numbers vary between sources, so check locally.\n\nThe three picks above are a good starting set: Dibba Rock for a boat-trip snorkel, Snoopy Island for a swim-out snorkel from Al Aqah beach, and Khor Fakkan, which sits on the same coast but belongs to Sharjah, not Fujairah.",
    sections: [
      { h2: 'How the east coast differs from the Gulf coast', body: "Fujairah City is the only emirate capital on the UAE's east coast, and it sits at the foot of the Hajar Mountains. Dibba Al-Fujairah is described as a group of small villages between the mountains and the sea. The shore is mountain-backed, with offshore rock outcrops such as Snoopy Island and Dibba Rock and, in places, reef within reach of the beach.\n\nThe coast is also not one emirate's alone. Khor Fakkan is an exclave of Sharjah, surrounded by Fujairah territory. Kalba is another Sharjah exclave on the same coast. Dibba is divided three ways, between Fujairah (Dibba Al-Fujairah), Sharjah (Dibba Al-Hisn) and Oman (Dibba Al-Baya). On a map the shoreline reads as one continuous strip, but the emirate can change within a short drive, which matters when you are checking local rules or booking a boat. Several online beach lists file Khor Fakkan under Fujairah, so it is worth knowing which jurisdiction you are standing in." },
      { h2: 'Dibba and Al Aqah: the northern beaches', body: "Dibba Al-Fujairah is described as a tourism area with sandy beaches and hotels. A Bayut list of Fujairah beaches gives Dibba Beach as a free public beach with calm water, space for a picnic or barbecue and a designated camping area. Nemo Diving Center describes the sand there as golden and mentions dhow trips along the coast.\n\nAl Aqah lies about 45 km north of Fujairah city, according to Bayut, and is the access point for Snoopy Island. Bayut lists Al Aqah Beach as a free public beach with water sports, a camping site and bonfires, and Nemo describes white sand, shallow water and views of the Hajar Mountains. A beachfront resort next to Snoopy Island sells optional day passes with toilets, food and gear hire, as our Snoopy Island page notes.\n\nNeither source gives camping rules or fees, so treat the camping areas as listed rather than confirmed, and read the signs on arrival. Dibba Rock is not a beach: it lies offshore and is reached by boat from the Dibba and Al Aqah coast." },
      { h2: 'Fujairah city, Kalba and Khor Fakkan', body: "Around Fujairah city, Bayut lists Murbah, Luluyah, Qidfa and Sambraid among the free public beaches, and Nemo lists a Fujairah Public Beach used for swimming and snorkelling. Their exact positions are not independently verified, so check a current map before you set out. Umbrella Beach appears in both lists as a family-oriented beach: Bayut notes shallow water, and both mention food trucks and children's play areas.\n\nKalba is a Sharjah exclave, not part of Fujairah. Its notable natural feature is Khor Kalba, a mangrove swamp and nature reserve south of the town near the Omani border, which Wikipedia says is open to the public and developed for eco-tourism. A Kalba Beach Corniche project began in April 2021, adding a running track, seating and planting.\n\nKhor Fakkan is also a Sharjah exclave. Wikipedia describes its beach as white sand with coral reefs, and Bayut lists it as a free public beach. A separate Sahra & Beyond page covers Khor Fakkan Beach, and it is the one pick in this guide that is on the Fujairah coast without being in Fujairah." },
      { h2: 'Snorkelling and diving: Snoopy Island and Dibba Rock', body: "Snoopy Island is the usual shore snorkel. Nemo gives it as 150 to 200 metres offshore from Al Aqah beach, with typical depths of 5 to 15 metres and visibility of 10 to 20 metres. Turtles, parrotfish and blacktip reef sharks are listed among the sightings. Our Snoopy Island page explains the crossing: you can wade, swim or paddle, but at high tide it is open water with real current, so weaker swimmers and children are safer on a kayak or paddleboard.\n\nDibba Rock needs a boat. Nemo describes a small rocky island with sloping sides covered in soft and boulder corals, a maximum depth of about 30 metres and shallow reef that suits snorkellers, with green turtles often seen. It also warns of strong currents and thermoclines, and says sleeping turtles must not be disturbed, as a startled turtle can drown.\n\nTripXL also lists Sharm Rock and Martini Rock near Al Aqah and Hole in the Wall near Dibba as further offshore sites. These are tour and dive-centre trips rather than walk-in spots, so check operators and prices before booking." },
      { h2: 'Getting there from Dubai', body: "A family-travel guide to the drive lists three main routes. To Fujairah city it gives about 1 hour 20 minutes from Downtown Dubai, via the E611, E102 and E84. To Al Aqah it gives about 1 hour 50 minutes by the mountain route through Masafi, via the E611 and E99. To Dibba it gives about 1 hour 50 minutes via the E611, Al Shohadaa Road (E87) and E89. Bayut puts Al Aqah at about two hours from Dubai along the E611. Our Dibba Rock and Snoopy Island pages use the range of 1h30 to 2h.\n\nRoad numbers vary between sources, so rely on live navigation rather than the numbers alone. Wikipedia notes that the Sheikh Khalifa Bin Zayed Expressway links Fujairah city with Dubai, passing through the mountains inland of the city.\n\nTraffic is the main variable: the same guide warns of substantial delays on Thursday evenings before the weekend and before public holidays. Without a car, an intercity bus serves Fujairah city, but the northern beaches at Al Aqah and Dibba are realistically reached by car, taxi or a tour that includes transport." },
      { h2: 'Seasons, water and safety', body: "Wikipedia gives Fujairah summer highs of around 41 degrees Celsius and winter averages of around 25, with most of its rain between December and March. Nemo rates October to May as the clearest, coolest period for snorkelling. For diving, it describes winter, December to March, as having some of the best visibility of the year. In summer the water is warmest, but plankton reduces visibility. Nemo gives Snoopy Island water temperatures of about 22 degrees in winter and 30 in summer.\n\nOn safety, Fujairah Police advised in July 2026 that children should swim only in designated areas, should never be left unattended near water, and that families should follow the safety instructions at beaches. No Fujairah-specific warning about rip currents or jellyfish is sourced here, so none is given. Check flags and signs on the day.\n\nThe UAE emergency numbers are police 999, ambulance 998, fire 997 and coastguard 996. As our Snoopy Island page notes, do not touch or stand on coral." }
    ],
    faqs: [
      ['Are Fujairah beaches free?', 'Bayut lists Dibba, Al Aqah, Umbrella Beach and several others around Fujairah city as free public beaches. Resort beaches are different: a resort beside Snoopy Island sells day passes with facilities and gear hire, so check before you go.'],
      ['Where is the best place for snorkeling in Fujairah?', 'Snoopy Island, off Al Aqah beach, is the usual shore snorkel and is reached by wading, swimming or paddling. Dibba Rock is a boat trip arranged with a dive centre or hotel. Nemo rates October to May as the clearest, coolest period.'],
      ['How far are Fujairah beaches from Dubai?', 'A family-travel guide gives about 1 hour 20 minutes to Fujairah city and about 1 hour 50 minutes to Al Aqah or Dibba. Bayut says about two hours to Al Aqah. Expect delays on Thursday evenings and before public holidays.'],
      ['Is Khor Fakkan in Fujairah?', 'No. Khor Fakkan is an exclave of Sharjah, surrounded by Fujairah territory on the east coast. Kalba is also a Sharjah exclave, and Dibba is split between Fujairah, Sharjah and Oman.'],
      ['When is the best time to visit?', 'Nemo rates October to May as the clearest, coolest conditions for snorkelling, with winter visibility among the best of the year for diving. Summer water is warmest, but plankton reduces visibility and the air is hot.'],
      ['Can I camp on Fujairah beaches?', 'Bayut lists camping areas at Dibba Beach and Al Aqah Beach, but gives no rules or fees. Check signs and local guidance on arrival rather than assuming that camping is allowed everywhere.'],
      ['Is it safe to swim at Fujairah beaches?', 'Fujairah Police advise swimming only in designated areas, supervising children constantly and following beach safety instructions. At Snoopy Island the swim out can cross real current at high tide. Emergency numbers are police 999, ambulance 998, fire 997 and coastguard 996.']
    ],
    sources: [
      ['Wikipedia: Fujairah', 'https://en.wikipedia.org/wiki/Fujairah'],
      ['Wikipedia: Khor Fakkan', 'https://en.wikipedia.org/wiki/Khor_Fakkan'],
      ['Wikipedia: Kalba', 'https://en.wikipedia.org/wiki/Kalba,_United_Arab_Emirates'],
      ['Wikipedia: Dibba', 'https://en.wikipedia.org/wiki/Dibba'],
      ['MyBayut: Best beaches in Fujairah', 'https://www.bayut.com/mybayut/beaches-fujairah-list/'],
      ['Nemo Diving Center: Top Fujairah beaches', 'https://nemodivingcenter.com/blog/explore-top-fujairah-beaches-relax-explore-dive/'],
      ['Nemo Diving Center: Best time to dive Fujairah', 'https://nemodivingcenter.com/blog/best-time-to-dive-fujairah/'],
      ['Nemo Diving Center: Dibba Rock dive site', 'https://nemodivingcenter.com/other-diving-sites/dibba-rock-in-fujairah/'],
      ['TripXL: Fujairah snorkelling guide', 'https://tripxl.com/blog/fujairah-snorkeling/'],
      ['Family Travel Middle East: Dubai to Fujairah', 'https://www.familytravel-middleeast.com/dubai-to-fujairah/'],
      ['Khaleej Times: Fujairah Police water safety advice', 'https://www.khaleejtimes.com/uae/fujairah-police-parents-children-safe-water-summer'],
      ['Visit Ras Al Khaimah: UAE emergency numbers', 'https://visitrasalkhaimah.com/blog/what-are-the-emergency-services-numbers-in-uae-police-ambulance-fire-coastguard/']
    ]
  },
  {
    slug: 'hiking', related: [["/wadis/", "Wadis in the UAE", "Ten wadis compared"], ["/mountain-escapes/", "Mountain escapes", "Cooler air in the Hajar"], ["/trail/hikes/", "UAE hikes by grade", "Eleven routes, each with its sources"], ["/hiking-t-shirts/", "Hiking t-shirts", "Trail tees for the Hajar"]],
    h1: 'Hiking in the UAE: Trails in Dubai, RAK & Fujairah',
    title: 'Hiking in the UAE: Trails in Dubai, RAK & Fujairah',
    desc: 'Hiking in the UAE: trails at Jebel Jais, Wadi Naqab, Wadi Shawka, Hatta and Al Rafisah, with the season, heat and water, flash-flood warnings and rules.',
    pick: locations.filter(l => l.category === 'Mountains' || l.category === 'Wadis'),
    intro: "Hiking in the UAE means the Hajar Mountains. The range runs through the northern emirates of Ras Al Khaimah, Sharjah and Fujairah and on into Oman, and almost every marked trail in the country sits on its flanks, in its wadis or around its dams. Dubai has a foothold in the range too, at Hatta. The deserts and beaches are not hiking country in the same sense.\n\nThis guide lays out where the trails are by emirate, when the season runs, how to handle heat and water, what the flash-flood warnings mean, and which places have permits or rules. Trail lengths and times are the figures published by the operators and tourism bodies named at the foot of the page. Conditions in the mountains change after rain and between seasons, so check current status before you set out.\n\nThe places picked out below are the mountain and wadi guides on this site, each with GPS, access notes and a packing list. Read the sections on heat and flash floods first. They apply to every route here.",
    sections: [
      { h2: 'Ras Al Khaimah: Jebel Jais, Jebel Yanas, Wadi Naqab and Wadi Shawka', body: "Ras Al Khaimah has the widest choice. Visit Ras Al Khaimah describes six trails on Jebel Jais with a combined length of 16km. The Bear Grylls Explorers Camp lists guided routes from the 2.5km Upper Shepherd Walk (about two hours, beginner) to the 9.6km Hidden Oasis Loop (five to six hours, experienced hikers), and states that a guide is not required. Jebel Jais was reported closed for seasonal maintenance in September 2026; check visitjebeljais.com before going. An 80km Grand Loop is planned, with work due to begin in January, and trail rehabilitation between Wadi Khammed and Hidden Oasis was reported in September 2026. Wadi Shawka has beginner loops of 3 to 5km (1.5 to 2 hours) and longer routes of up to six hours or more over loose shale. Wadi Naqab is a harder day: the Red Wall route takes about six hours and the route to Sheri and Baqal villages about twelve, both exposed in places and about two hours from Dubai. Jebel Yanas is reached by the Wadi Naqab road and a checkpoint; the Jebel Yanas guide on this site notes that the unpaved climb is harder than the ridge walk, and that a 4x4 is strongly preferred." },
      { h2: 'Hatta, Sharjah and Fujairah', body: "Hatta, Dubai's mountain exclave, has the Hatta Wadi Hub, where the operator lists five graded hiking routes totalling 32.6km, running seasonally. Its guidance is simple: tell a friend or family member where you intend to hike, carry a trail map and the right equipment, keep your phone fully charged and follow the signage. In Sharjah, Al Rafisah Dam above Khor Fakkan is free to enter and has two trails, about 1km (paved, easy and family-friendly) and about 3.5km (a moderate climb into the Hajar with views of the lake and coast), according to ComfortDrive. The same source notes that swimming is not permitted in the reservoir. In Fujairah, Wadi Wurayah is not a walk-up wadi. Khaleej Times reported in July 2026 that it has been open through controlled group visits since January 2026, with visitors registering for an organised tour run by Fujairah Holidays, from AED 300 a person, on Saturdays, with limited places. Reports describe the tour season only loosely, so confirm dates with the operator before planning a trip around it." },
      { h2: 'The hiking season, heat and water', body: "Visit Ras Al Khaimah gives October to April as the best time of year for hiking and does not recommend summer hikes because of the heat; Wadi Shawka is usually put at November to April. Altitude helps but does not remove the problem: Visit Ras Al Khaimah gives daytime averages at the Jebel Jais peak of around 31°C in summer, against 35 to 38°C elsewhere in the emirate. In August 2026 the UAE Ministry of Health and Prevention advised drinking water regularly, even when not thirsty, and postponing demanding exercise in the hottest hours of the day, after the country recorded 51.2°C on 5 August. There is no single UAE figure for water. Visit Jebel Jais asks for at least three litres per person on its trails; carry more for longer or hotter routes." },
      { h2: 'Flash floods and weather warnings', body: "Wadis are flood channels. Visit Ras Al Khaimah warns that Wadi Naqab can fill with water quickly and says never to attempt the hike when rain is expected; hiking after rainfall is described as too dangerous. Visit Ras Al Khaimah makes the same point for Wadi Shawka, where wadis risk flash floods in heavy rain. During the storms of March 2026 the National Centre of Meteorology (NCM) issued a flash flood warning for mountain areas, and Sharjah Police told people to stay away from valleys, dams and water accumulation because levels can rise rapidly, while Ras Al Khaimah Police advised staying away from flood channels during active flow. Check NCM forecasts and warnings before you leave and again that morning, and postpone if rain or an NCM warning covers the mountains. Activities on Jebel Jais can close in extreme weather, and visibility drops in heavy fog or rain. For an emergency, call 999 (police), 998 (ambulance) or 997 (civil defence)." },
      { h2: 'Permits and rules', body: "Most trails here need no permit, but several have conditions. At Wadi Naqab, individuals need no permit, but groups of ten or more should contact Ras Al Khaimah's tourism authority in advance. On Jebel Jais, the trail operator asks that groups be limited to ten unless registered in advance with the Ras Al Khaimah Tourism Development Authority (RAKTDA), and the Jebel Jais FAQ says barbecuing is not permitted in open areas, with designated picnic spots at Jais Viewing Deck Park. Wadi Wurayah is by organised tour only. Wadi Shawka is free to enter, and Visit Ras Al Khaimah describes it as a popular free wild-camping spot, with flat ground near the trails and the dam and no official campsite facilities. Visit Ras Al Khaimah asks hikers to leave their route details with a trusted person. Rules, fees and opening dates change with the season, so confirm them with the operator or the tourism authority for the emirate you are visiting." },
      { h2: 'What to wear and pack', body: "Kit advice from the sources is practical and consistent. Visit Ras Al Khaimah lists more water than you think you will need, light, breathable clothing, sunscreen, a hat and sunglasses, an extra layer for emergencies, and leaving your route details with a trusted person. Visit Jebel Jais adds sturdy shoes and, in winter, a jacket, as temperatures at altitude can drop sharply. Wadi Shawka's guidance asks for proper footwear and enough water, a charged phone and an early start, and Hatta Wadi Hub asks hikers to carry a trail map. Wadi Shawka's page also warns that the shale makes for uneven walking, so choose footwear for loose rock, not for the car park. A head torch, first-aid kit, snacks and a power bank or offline map are sensible additions for longer routes. Carry out all your rubbish." }
    ],
    faqs: [
      ['Where is the best hiking in the UAE?', 'Most marked mountain hiking is in the Hajar Mountains: Jebel Jais, Wadi Shawka and Wadi Naqab in Ras Al Khaimah, Al Rafisah Dam in Sharjah, Hatta in Dubai and, by organised tour, Wadi Wurayah in Fujairah. Which is best depends on your fitness and the season. Jebel Jais was reported closed for seasonal maintenance in September 2026; check visitjebeljais.com before going.'],
      ['Where can I go hiking near Dubai?', 'Hatta Wadi Hub in Dubai has five graded routes totalling 32.6km, according to its operator. Wadi Shawka in Ras Al Khaimah has beginner loops of 3 to 5km, and Wadi Naqab is about two hours from Dubai, though it is a much harder hike.'],
      ['When is the hiking season in the UAE?', 'October to April, according to Visit Ras Al Khaimah, which does not recommend summer hikes. Wadi Shawka is usually put at November to April.'],
      ['Do I need a permit to hike in the UAE?', 'Not for individuals on most trails. At Wadi Naqab, groups of ten or more should contact Ras Al Khaimah tourism authorities in advance, and Jebel Jais trail groups should be limited to ten unless registered with RAKTDA. Wadi Wurayah is by organised tour only.'],
      ['Can you visit Wadi Wurayah in Fujairah?', 'Only on an organised tour. Khaleej Times reported in July 2026 that the reserve has been open through controlled group visits since January 2026, booked through Fujairah Holidays from AED 300 a person, on Saturdays, with limited places. Confirm current dates with the operator.'],
      ['How much water should I carry hiking in the UAE?', 'There is no single UAE figure. Visit Jebel Jais asks for at least three litres per person on its trails. Carry more for longer or hotter routes.'],
      ['Is it safe to hike after rain?', 'No. Visit Ras Al Khaimah says hiking Wadi Naqab after rainfall is too dangerous, and wadis can fill quickly. Check NCM forecasts and warnings, and avoid wadi beds and flood channels when rain is expected. For an emergency, call 999, 998 or 997.']
    ],
    sources: [
      ['Visit Ras Al Khaimah: Wadi Naqab Hike', 'https://visitrasalkhaimah.com/blog/wadi-naqab-hike/'],
      ['Visit Ras Al Khaimah: Jebel Jais', 'https://visitrasalkhaimah.com/location/place/jebel-jais/'],
      ['Visit Ras Al Khaimah: Wadi Shawka', 'https://visitrasalkhaimah.com/location/place/wadi-shawka/'],
      ['Visit Jebel Jais: Hiking Trails', 'https://visitjebeljais.com/jais-hiking'],
      ['Visit Jebel Jais: FAQs', 'https://visitjebeljais.com/faqs'],
      ['The National: Jebel Jais Grand Loop (15 Sep 2026)', 'https://www.thenationalnews.com/news/uae/2026/09/15/ras-al-khaimah-jebel-jais-grand-loop-via-ferrata-hiking/'],
      ['Visit Hatta: Hiking', 'https://www.visithatta.com/en/play/hiking'],
      ['ComfortDrive: Al Rafisah Dam boating and hiking', 'https://www.comfortdrive.ae/al-rafisah-dam-boating-hiking/'],
      ['Khaleej Times: How to visit Wadi Wurayah (27 Jul 2026)', 'https://www.khaleejtimes.com/travel/uae-attractions/how-to-visit-wadi-wurayah-fujairah'],
      ['Khaleej Times: UAE summer heat exhaustion tips (7 Aug 2026)', 'https://www.khaleejtimes.com/uae/summer-tips-prevent-heat-exhaustion-soaring-temperatures'],
      ['Gulf News: UAE heavy rain safety advisories (23 Mar 2026)', 'https://gulfnews.com/uae/weather/heavy-rains-in-uae-live-weather-traffic-updates-and-safety-advisories-1.500483256']
    ]
  }
];

/* 1 Oct 2026: every place page links the guides whose picks include it (SEO handover item 2:
   no orphan guides, contextual links both ways). */
PLACE_CTX.guideBar = guideBar; PLACE_CTX.askBlock = askBlock;
PLACE_CTX.igFor = id => IG.railHtml(IG.forPlace(id), { title: 'From our Instagram' });
PLACE_CTX.guidesFor = id => LANDINGS.filter(L => Array.isArray(L.pick) && L.pick.some(x => x && x.id === id)).map(L => [`/${L.slug}/`, L.h1]);
locations.forEach(renderLocationPage);
if (!process.env.VERCEL) draftLocations.forEach(renderLocationPage);
else if (draftLocations.length) console.log('  – drafts held back: ' + draftLocations.map(l => l.id).join(', '));

const GUIDE_TEE = {
  stargazing: 'al-quaa-desert', camping: 'al-quaa-desert', 'camping-near-dubai': 'al-quaa-desert',
  'secluded-camping': 'al-quaa-desert', 'desert-camping-beginners': 'liwa', 'desert-safari': 'liwa',
  wadis: 'wadi-naqab', 'mountain-escapes': 'wadi-naqab', 'hatta-guide': 'wadi-naqab', hiking: 'wadi-naqab',
  'family-friendly-outdoors': 'liwa'
};
/* coast guides: no tee is drawn from the sea yet, so the closer asks instead of forcing a match */
const GUIDE_ASK = { 'best-beaches': 'the coast', snorkeling: 'Snoopy Island', 'fujairah-beaches': 'the Fujairah coast' };
/* 23 Oct 2026 (site review): guides whose headline place became a Sahel piece show that piece instead of the general coast block */
const GUIDE_PIECE = { snorkeling: ['snoopy-island', 'The tee drawn from Al Aqah'], 'fujairah-beaches': ['snoopy-island', 'The tee drawn from Al Aqah'],
  /* 8 Dec 2026 (SEO audit): the beaches guide showed desert tees; it now leads with a coast piece */
  'best-beaches': ['khor-fakkan-beach', 'The tee drawn from Khor Fakkan Bay'] };
/* 8 Dec 2026 (SEO audit; Faheem chose "Right tees on each guide"): after a coast piece, the rest of the coast line (Sahel,
   the Coast Edition), not the three desert tees */
const COAST_KEYS = ['khor-fakkan-bay-tee', 'al-aqah-reef-tee', 'al-hamra-pearl-diver-tee', 'barr-and-bahr', 'khor-fakkan-hoodie'];   /* drawn from the sea or the coastline */
function coastGrid(placeId) {
  const PO = require('./preorder-page.js'), lead = PO.pieceFor(placeId);
  const list = PO.pickNew(p => p.line === 'sahel', true).filter(p => COAST_KEYS.some(k => p.key === k || String(p.handle).indexOf(k) === 0) && !(lead && p.key === lead.key));
  return list.length ? PO.newBlock({ list, heading: 'More from the coast', kicker: 'Sahel, the Coast Edition', more: '/sahel/', moreText: 'See all of Sahel', fitsLabel: true }) : collectionBlock(null);
}
/* the closer's first words, by guide (CRO panel, idea 3) */
const GUIDE_LEAD = { stargazing: 'Back from the dark?', camping: 'Back from camp?', 'camping-near-dubai': 'Back from camp?', 'secluded-camping': 'Back from camp?', 'desert-camping-beginners': 'Back from the dunes?', 'desert-safari': 'Back from the dunes?', wadis: 'Back from the wadi?', 'mountain-escapes': 'Back from the mountains?', 'hatta-guide': 'Back from Hatta?', hiking: 'After the hike?', 'family-friendly-outdoors': 'Back from the dunes?' };
LANDINGS.forEach(L => {
  const canonical = `${SITE}/${L.slug}/`;
  const jsonld = [
    {
      "@context": "https://schema.org", "@type": "CollectionPage",
      "name": L.h1, "description": L.desc, "url": canonical
    },
    {
      "@context": "https://schema.org", "@type": "ItemList",
      "itemListElement": L.pick.map((l, i) => ({ "@type": "ListItem", "position": i + 1, "name": l.name, "url": `${SITE}/locations/${l.id}/` }))
    },
    {
      "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
        { "@type": "ListItem", "position": 2, "name": L.h1, "item": canonical }
      ]
    }
  ];
  if (Array.isArray(L.faqs) && L.faqs.length) {
    jsonld.push({
      "@context": "https://schema.org", "@type": "FAQPage",
      "mainEntity": L.faqs.map(q => ({ "@type": "Question", "name": q[0], "acceptedAnswer": { "@type": "Answer", "text": q[1] } }))
    });
  }
  const sectionsHtml = Array.isArray(L.sections)
    ? L.sections.filter(s => !s.until || new Date().toISOString().slice(0, 10) <= s.until).map(s => `<section class="guide-sec"${s.id ? ` id="${esc(s.id)}"` : ''}${s.until ? ` data-until="${esc(s.until)}"` : ''}><h2>${esc(s.h2)}</h2><div class="content">${paras(s.body)}</div>${PLACES.tableHtml(s.table)}${s.after ? paras(s.after) : ''}</section>`).join('')
    : '';
  const faqHtml = (Array.isArray(L.faqs) && L.faqs.length)
    ? `<section class="faq"><h2>Frequently asked questions</h2>${L.faqs.map(q => `<details><summary>${esc(q[0])}</summary><p>${esc(q[1])}</p></details>`).join('')}</section>`
    : '';
  // derive brand hero styling from the guide's topic
  const HUB = {
    camping:{c:'Camping',e:'⛺'}, 'secluded-camping':{c:'Camping',e:'🌙'}, 'camping-near-dubai':{c:'Camping',e:'⛺'},
    'desert-camping-beginners':{c:'Dunes',e:'🏜️'}, 'desert-safari':{c:'Dunes',e:'🏜️'},
    snorkeling:{c:'Coast',e:'🐠'}, 'best-beaches':{c:'Coast',e:'🏖️'},
    stargazing:{c:'Camping',e:'🌌'}, wadis:{c:'Wadis',e:'🏞️'},
    'mountain-escapes':{c:'Mountains',e:'⛰️'}, 'hatta-guide':{c:'Mountains',e:'🏕️'},
    'family-friendly-outdoors':{c:'Camping',e:'🌅'}, 'outdoor-things-to-do':{c:'Dunes',e:'🧭'},
    'fujairah-beaches':{c:'Coast',e:'🌊'}, hiking:{c:'Mountains',e:'⛰️'}
  };
  const hub = HUB[L.slug] || { c: 'Dunes', e: '🗺️' };
  const body = `
  <section class="loc-hero" style="--hero-grad:${CAT_BG[hub.c]}">
    <div class="glow"></div><svg class="dune-far" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true"><path fill="#111A1F" d="M0,220 C300,150 560,250 820,200 C1080,150 1300,220 1440,190 L1440,320 L0,320 Z"/></svg><svg class="dune-near" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true"><path fill="#111A1F" d="M0,270 C320,210 620,290 940,250 C1180,220 1330,270 1440,255 L1440,320 L0,320 Z"/></svg><div class="grain"></div><div class="loc-hero-inner">
      <nav class="crumbs"><a href="/">Home</a> &rsaquo; <span>${esc(L.h1)}</span></nav>
      <div class="loc-emoji">${hub.e}</div>
      <h1>${esc(L.h1)}</h1>
      <p class="lede">The places that inspire our designs, and what to know before you go</p>
    </div>
  </section>
  <main>
    ${notOperator()}
    ${miniTee(GUIDE_TEE[L.slug])}
    <div class="content">${withProductLink(paras(L.intro), L.productLink)}</div>
    ${L.pick.length ? `<h2>Our top picks</h2><div class="cards">${L.pick.map(locCard).join('')}</div>` : ''}
    ${L.compare && L.pick.length ? `<section class="guide-sec"><h2>The beaches side by side</h2><div class="cmp-wrap" style="overflow-x:auto"><table class="cmp" style="border-collapse:collapse;width:100%;min-width:560px;font-size:14px"><thead><tr>${['Beach', 'Emirate', 'Sea', 'Getting there', 'Toilets', 'Best months'].map(h => `<th style="text-align:left;padding:8px 10px;border-bottom:2px solid rgba(17,26,31,.2)">${h}</th>`).join('')}</tr></thead><tbody>${L.pick.map(l => { const a = (l.access || {}).vehicle, f = (l.facilities || {}).toilets; const V = { '2wd': 'Any car', '4wd': '4x4', boat: 'Boat', 'on-foot': 'Car, then on foot', 'high-clearance': 'High-clearance car' }; const T = { yes: 'Yes', no: 'No', some: 'Some', nearby: 'Nearby' }; return `<tr>${[`<a href="/locations/${l.id}/">${esc(l.name)}</a>`, esc(l.emirate), Number(l.lng) > 56.2 ? 'Gulf of Oman' : 'Arabian Gulf', V[a] || 'See guide', T[f] || 'Not confirmed', esc(l.season || '')].map(c => `<td style="padding:8px 10px;border-bottom:1px solid rgba(17,26,31,.1)">${c}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div><p style="font-size:13px;opacity:.8">Taken from each beach's guide; open a guide for the detail and its sources.</p></section>` : ''}
    ${/* r197 (17 Dec 2026, 18 Dec handoff; Faheem chose "Trail on hubs"): the hiking, wadi and mountain hubs name the running
       and trail wear, as the mountain and wadi place guides do (names only, no claims: the Sahra Trail rule) */
      /^(hiking|wadis|mountain-escapes|hatta-guide)$/.test(L.slug) ? `<nav class="hub-tw" aria-label="Running and trail wear"><h2>What to wear on the trail</h2><p>Running and trail wear designed in the UAE, from Sahra Trail.</p><div><a href="/products/sahra-trail-tee/">Sahra Trail Tee &rarr;</a><a href="/products/sahra-trail-2-in-1-short/">2-in-1 Running Shorts &rarr;</a><a href="/products/sahra-trail-kit/">The Kit &rarr;</a><a href="/activewear/">All activewear &rarr;</a></div></nav><style>.hub-tw{margin:22px 0}.hub-tw p{margin:0 0 10px;font-size:15px;line-height:1.5;color:#444F52}.hub-tw div{display:flex;flex-wrap:wrap;gap:8px}.hub-tw a{display:inline-block;padding:9px 14px;border:1px solid rgba(17,26,31,.18);background:#fff;color:#111A1F;font-size:14px;text-decoration:none}.hub-tw a:hover{border-color:#3B2F5C}</style>` : ''}
    ${/^(desert-safari|camping)$/.test(L.slug) ? SAFARI.link : ''}
    ${sectionsHtml}
    ${IG.railHtml(IG.forGuide('/' + L.slug + '/'), { title: 'From our Instagram' })}
    ${Array.isArray(L.related) && L.related.length ? `<section class="guide-sec"><h2>Related guides</h2><nav class="catnav" aria-label="Related guides">${L.related.map(r => `<a href="${r[0]}"><b>${esc(r[1])}</b><span>${esc(r[2] || '')}</span></a>`).join('')}</nav></section>` : ''}
    ${faqHtml}
    ${Array.isArray(L.sources) && L.sources.length ? `<section class="guide-sec guide-src"><h2>Sources</h2><ul>${L.sources.map(r => `<li><a href="${esc(r[1])}" target="_blank" rel="noopener nofollow">${esc(r[0])}</a></li>`).join('')}</ul></section>` : ''}
    ${PRICE_NOTE}
    ${GUIDE_TEE[L.slug] ? teeFor(GUIDE_TEE[L.slug], L.h1, GUIDE_LEAD[L.slug]) : GUIDE_PIECE[L.slug] ? require('./preorder-page.js').pieceBlock(GUIDE_PIECE[L.slug][0], GUIDE_PIECE[L.slug][1]) + coastGrid(GUIDE_PIECE[L.slug][0]) : (GUIDE_ASK[L.slug] ? askBlock(GUIDE_ASK[L.slug], 'Coast') + collectionBlock(null) : collectionBlock(null))}
    ${guideBar(GUIDE_TEE[L.slug] ? PRODUCT_BY_PLACE[GUIDE_TEE[L.slug]] : null)}
    ${newsletterBlock()}
    <p class="back"><a href="/">Back to Sahra &amp; Beyond &rarr;</a></p>
  </main>`;
  write(`${L.slug}/index.html`, shell({ title: L.title, desc: L.desc, canonical, jsonld, bodyHtml: body, guide: true }));
});

// The three ways to reach us, shared by /contact/ and the foot of /about/ so the
// two can never disagree (Faheem, 14 Sep: contact info at the bottom of About too).
const WA_URL = 'https://wa.me/971585449946';
function contactWays() {
  return `<p class="ct-notop" style="font-size:14.5px;line-height:1.55;margin:18px 0 0;padding:12px 16px;background:#E9ECE6;border:1px solid rgba(59,47,92,.28);border-radius:0"><b>We&rsquo;re a clothing brand.</b> We can help with orders, sizes, delivery, returns and our designs. We don&rsquo;t run, sell or book tours, trips or transport to the places in our guides.</p>
    <div class="ct-ways">
      <a class="ct-way" href="${WA_URL}" target="_blank" rel="noopener">
        <span class="ct-lab">WhatsApp &middot; fastest</span>
        <span class="ct-val">+971 58 544 9946</span>
        <span class="ct-sub">Usually the same day</span>
      </a>
      <a class="ct-way" href="mailto:hello@sahraandbeyond.ae">
        <span class="ct-lab">Email</span>
        <span class="ct-val ct-val-em">hello@sahraandbeyond.ae</span>
        <span class="ct-sub">Within one working day</span>
      </a>
      <a class="ct-way" href="tel:+971585449946">
        <span class="ct-lab">Phone</span>
        <span class="ct-val">+971 58 544 9946</span>
        <span class="ct-sub">UAE business hours</span>
      </a>
    </div>`;
}

// ---- About page ----
// Rewritten 14 Sep for the apparel brand (Faheem): the old copy still told the
// outdoor-guide story - interactive map, packing lists, live weather, an Android
// app. Every product fact below traces to MASTER_BRIEF / the live product pages:
// tees, pique polo, DTG on Al Quaa + Hajar, embroidery on Empty
// Quarter + polo, printed collar labels, forty per design, the three
// places with their coordinates. Nothing about origin of manufacture is claimed.
// Coordinates live on the PRODUCT PAGES, not the garments: only the Hajar tee prints
// them (brief section 3, Decision Log 1 Sep) - so the copy never says a tee "carries" them.
(function () {
  const MARK = require('./mark-paths.js');
  const canonical = `${SITE}/about/`;
  const title = 'About Sahra & Beyond: A Homegrown UAE Clothing Brand';   /* r199: the words people search ("homegrown", "UAE clothing brand") */
  const desc = 'The story behind Sahra & Beyond, a homegrown UAE clothing brand built around real places: a dark-sky desert, the first dunes of the Empty Quarter, a red-rock wadi in the Hajar. Tees, polos and hoodies, designed in the UAE.';
  const jsonld = [
    { "@context": "https://schema.org", "@type": "AboutPage", "name": title, "description": desc, "url": canonical, "about": { "@id": SITE + "/#organization" } },
    BE.org(), BE.trailBrand(),
    { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
      { "@type": "ListItem", "position": 2, "name": "About", "item": canonical }
    ] }
  ];
  const L = MARK.layers;
  /* mask rects: full height, wider than the ridge by a tail so the gradient's soft
     edge has somewhere to go; they start translated fully off to the left */
  const wipe = (id, layer, dur, delay) => {
    const w = layer.w + 320, x = layer.x - 20;
    return `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="2853" height="1258"><rect class="ab-wipe" style="--from:-${w}px;--dur:${dur}s;--delay:${delay}s" x="${x}" y="0" width="${w}" height="1258" fill="url(#abEdge)"/></mask>`;
  };
  const markSvg = `<svg viewBox="40 30 2780 1190" role="img" aria-label="The Sahra &amp; Beyond mark: three dune ridges under a rising sun, with صحراء beneath" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="abEdge" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff"/><stop offset=".84" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <radialGradient id="abGlow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#CFDAD5" stop-opacity=".85"/><stop offset=".38" stop-color="#CFDAD5" stop-opacity=".22"/><stop offset="1" stop-color="#CFDAD5" stop-opacity="0"/></radialGradient>
      ${wipe('abMA', L.ridgeA, 1.7, 0.25)}
      ${wipe('abMB', L.ridgeB, 1.5, 1.0)}
    </defs>
    <circle class="ab-glow" cx="${L.sun.cx}" cy="${L.sun.cy}" r="560" fill="url(#abGlow)"/>
    <g class="ab-sun"><path class="ab-ink" d="${L.sun.d}"/></g>
    <g mask="url(#abMA)"><path class="ab-ink" d="${L.ridgeA.d}"/></g>
    <g mask="url(#abMB)"><path class="ab-ink" d="${L.ridgeB.d}"/></g>
    <g class="ab-arabic"><path class="ab-ink" fill-rule="evenodd" d="${L.arabic.d}"/></g>
  </svg>`;
  const places = [
    { name: 'Al Quaa', emirate: 'Abu Dhabi', gps: '23.529° N · 54.753° E', blurb: 'One of the darkest accessible skies in the Emirates. Far enough south that no city glow reaches it — on a clear night the Milky Way throws a shadow.', href: '/products/al-quaa-galaxy-regular/', tee: 'Al Quaa Galaxy', img: '/assets/places/alquaa.jpg', alt: 'The Milky Way over the dunes at Al Quaa' },
    { name: 'Liwa', emirate: 'Abu Dhabi', gps: '23.134° N · 53.779° E', blurb: 'Where the Empty Quarter begins. Some of the largest dunes on earth; at sunset the ridges turn gold and the whole horizon goes quiet.', href: '/products/empty-quarter-regular/', tee: 'Empty Quarter', img: '/assets/places/liwa.jpg', alt: 'The sun setting over the dunes of Liwa' },
    { name: 'Wadi Naqab', emirate: 'Ras Al Khaimah', gps: '25.699° N · 56.005° E', blurb: 'Red-rock walls and terraced pools high in the Hajar, below Jebel Yanas — the range that gives the northern Emirates their skyline.', href: '/products/hajar-mountains-regular/', tee: 'Hajar Mountains', img: '/assets/places/wadi-naqab.jpg', alt: 'Red rock peaks above Wadi Naqab in the Hajar Mountains' }
  ];
  /* Faheem, 14 Sep: flat gradients "look like the background didn't load" - the cards
     carry the same three landscape plates the homepage journey uses (journey/plates/),
     cropped to the card. */
  const placeCards = places.map(p => `<a class="ab-place" href="${p.href}">
        <img class="ab-place-img" src="${p.img}" alt="${esc(p.alt)}" loading="lazy" decoding="async" width="900" height="1080">
        <span class="ab-place-meta">${esc(p.emirate)} &middot; ${esc(p.gps)}</span>
        <span class="ab-place-name">${esc(p.name)}</span>
        <span class="ab-place-blurb">${esc(p.blurb)}</span>
        <span class="ab-place-go">The ${esc(p.tee)} tee &rarr;</span>
      </a>`).join('\n      ');
  const body = `
  <section class="ab-hero">
    <div class="ab-sky"></div><div class="ab-dawn"></div><div class="ab-stars"></div><div class="ab-haze"></div><div class="ab-grain"></div>
    <div class="ab-hero-inner">
      <nav class="crumbs ab-copy c1"><a href="/">Home</a> &rsaquo; <span>About</span></nav>
      <div class="ab-mark">${markSvg}</div>
      <p class="ab-eyebrow ab-copy c1">Sahra &amp; Beyond</p>
      <h1 class="ab-copy c2">${CAMPAIGN}</h1>
      <p class="lede ab-copy c3">Sahra &amp; Beyond is a local, homegrown clothing brand from the UAE. Sahra means desert. Beyond is everything the Emirates hold once the tarmac ends &mdash; the dark-sky south, the first dunes of the Empty Quarter, the red rock of the Hajar. We put those places on heavyweight cotton &mdash; and tell you exactly where to find them.</p>
      <p class="ab-copy c4"><a class="ab-cta" href="/shop/">See the collection &rarr;</a></p>
    </div>
  </section>
  <main>
    <p class="ab-intro">Most of our designs start <em>somewhere you can stand.</em> A real place, drawn from its real landscape, and the shirt carries that place with it.</p>

    <section class="guide-sec"><h2>How it started</h2><div class="content">
      <p>It started with a camping trip. One night under a sky thick with stars was enough &mdash; that trip lit something, and every journey after it went further: dunes at first light, wadis running after the rains, mountain roads with nobody on them.</p>
      <p>The further we went, the more we realised how much of the UAE sits beyond the cities &mdash; quiet, and largely unknown to the people who would love it most. Sahra &amp; Beyond grew out of those years. First as a way to share the places. Now as something you can wear.</p>
    </div></section>

    <section class="guide-sec"><h2>The places</h2><div class="content">
      <p>The brand began with three places: Al Quaa, Liwa and Wadi Naqab.</p>
      <p>The range now also draws on ${esc(RANGE.and([...new Set(RANGE.tees().concat(RANGE.hoodies()).map(d => d.place).filter(p => p && !['Al Quaa', 'Liwa', 'Wadi Naqab'].includes(p)))]))}.</p>
    </div>
      <div class="ab-places">
      ${placeCards}
      </div>
    </section>

    ${/* r208 (29 Dec 2026, Faheem: "Update it to the current range: tees, polos, hoodies and Sahra Trail activewear, from the products data"): range.js */''}<section class="guide-sec"><h2>What we make</h2>
      <div class="ab-facts">
        ${[['T-shirts', '/t-shirts/', RANGE.tees()], ['Polos', '/polos/', RANGE.polos()], ['Hoodies', '/hoodies/', RANGE.hoodies()], ['Sahra Trail activewear', '/activewear/', RANGE.trail()]].map(([h, u, l]) => `<div class="ab-fact"><b><a href="${u}" style="color:inherit">${h}</a></b><p>${esc(RANGE.and(l.map(d => d.name)))}.</p></div>`).join('\n        ')}
      </div>
    </section>

    <section class="guide-sec"><h2>Made properly</h2><div class="content">
      <p>Heavyweight cotton, because a shirt for the outdoors has to hold its shape through a long day and a lot of washes.</p>
    </div>
      <div class="ab-facts">
        <div class="ab-fact"><b>The cloth</b><p>Combed ring-spun cotton for the tees, cotton piqu&eacute; for the polos, cotton fleece for the hoodies and a light, stretchy knit for Sahra Trail. The tees come in Regular, Relaxed, Oversized and Super Oversized fits, depending on the design.</p></div>
        <div class="ab-fact"><b>The artwork</b><p>Al Quaa and the Hajar are printed direct-to-garment, so the graphic sits in the cotton rather than on top of it. The Empty Quarter tee, the Shams Tee and both polos are embroidered.</p></div>
        <div class="ab-fact"><b>The details</b><p>Collar labels are printed, not sewn in, so there is nothing to scratch. On the Founding Edition, the mark on the chest is embroidered.</p></div>
        <div class="ab-fact"><b>Founding Edition</b><p>The three tees the brand began with, each drawn from a real place, and the Sahra Polo.</p></div>
      </div>
    </section>

    <section class="guide-sec"><h2>The name</h2><div class="content">
      <p>&ldquo;Sahra&rdquo; &mdash; <span lang="ar" dir="rtl">صحراء</span> &mdash; means desert in Arabic. &ldquo;Beyond&rdquo; is everything else the Emirates hold once you leave the tarmac behind: the wadis, the mountains, the coast and the quiet. That is the invitation. Come and see it, then wear it.</p>
      <p>You may also see us written as Sahra and Beyond. Our shop is online at <a href="/">sahraandbeyond.ae</a>, and journalists will find the brand in brief on our <a href="/press/">press page</a>.</p>
    </div></section>

    ${shopBlock(null)}

    <section class="guide-sec" id="contact"><h2>Say hello</h2><div class="content">
      <p>Questions about an order, sizing, a return &mdash; or just where to go this weekend. WhatsApp is quickest; we normally reply the same day.</p>
    </div>
    ${contactWays()}
      <p class="ab-contact-more">Company and trade-licence details are on the <a href="/contact/">contact page</a>.</p>
    </section>
  </main>`;
  write('about/index.html', shell({ title, desc, canonical, jsonld, bodyHtml: body, activeNav: 'about' }));
})();

// ---- Shop page (generated from shop-preview.html — single source of truth; pre-launch it stays hidden) ----
/* 10 Nov 2026 (r120, Stage 2 of the landing-page audit; Faheem: "One grid with category chips", then "Do shop page as
   well"): /shop/ is now built by shopOneGrid() further down, from the same product cards as every other listing page.
   The template build below is kept, switched off, until the new page has been live for a while. */
const SHOP_FROM_TEMPLATE = false;
if (SHOP_FROM_TEMPLATE && (LAUNCHED || REVEALED)) (function () {
  try {
    let html = fs.readFileSync(path.join(ROOT, 'shop-preview.html'), 'utf8');
    // Revealed but not launched: the shop is browsable, nothing is purchasable.
    if (!LAUNCHED) html = html.replace('<head>', '<head>\n<script>window.__COMMERCE_OFF=true;</script>');
    const canonical = `${SITE}/shop/`;
    // 71 chars truncated in SERPs; 57 keeps the brand visible.
    /* 23 Oct 2026 (site review): no scarcity in the title; hoodies and running wear named */
    const title = 'Shop UAE T-Shirts, Polos & Hoodies | Sahra & Beyond';
    const desc = shopDesc();
    const PO = require('./preorder-page.js');
    // Driven off content/products/*.json — a hardcoded list here silently went stale
    // once the catalogue was restructured, and shipped the old AED 149 price to Google.
    const prod = p => ({
      "@type": "Product",
      "name": p.name,
      "image": SITE + (p.imgMain || p.imgFront || '/shirts/alquaa-dune-back.jpg'),
      "description": p.shareDesc || p.ldDesc || p.seoDesc || '',
      "sku": p.sku || undefined,
      "brand": { "@type": "Brand", "name": "Sahra & Beyond" },
      "url": `${SITE}/products/${p.id}/`,
      "offers": {
        "@type": "Offer", "priceCurrency": "AED", "price": String(p.price),
        "availability": "https://schema.org/InStock", "url": `${SITE}/products/${p.id}/`
      }
    });
    if (!PRODUCTS_ALL.length) throw new Error('FATAL: no products loaded — shop JSON-LD would ship empty');
    const badPrice = PRODUCTS_ALL.filter(p => !/^\d+$/.test(String(p.price || '')));
    if (badPrice.length) throw new Error('FATAL: product(s) without a numeric price: ' + badPrice.map(p => p.id).join(', '));
    const jsonld = [
      { "@context": "https://schema.org", "@type": "CollectionPage", "name": title, "description": desc, "url": canonical },
      { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
        { "@type": "ListItem", "position": 2, "name": "Shop", "item": canonical }
      ] },
      { "@context": "https://schema.org", "@type": "ItemList",
        "numberOfItems": PRODUCTS_ALL.length,
        "itemListElement": PRODUCTS_ALL
          .slice().sort((a, b) => (a.order || 0) - (b.order || 0))
          .map((p, i) => ({ "@type": "ListItem", "position": i + 1, "item": prod(p) }))
          /* the Sahel and Sahra Trail product pages, by URL (their own pages carry the full Product markup) */
          .concat(PO.products().filter(PO.onSale).map((p, i) => ({ "@type": "ListItem", "position": PRODUCTS_ALL.length + i + 1, "url": `${SITE}/products/${p.handle}/`, "name": p.plain })))   /* on sale only (31 Oct 2026: the paused Oversized fits are left out) */
      }
    ];
    jsonld[2].numberOfItems = jsonld[2].itemListElement.length;
    const meta = `\n<meta name="description" content="${esc(desc)}">\n${robotsMeta(false)}\n<meta property="og:locale" content="en_AE">\n<link rel="canonical" href="${canonical}">\n<meta name="theme-color" content="#111A1F">\n<meta property="og:type" content="website">\n<meta property="og:title" content="${esc(title)}">\n<meta property="og:description" content="${esc(desc)}">\n<meta property="og:url" content="${canonical}">\n<meta property="og:image" content="${SITE}/shirts/alquaa-dune-front.jpg">\n<meta property="og:site_name" content="Sahra & Beyond">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="${esc(title)}">\n<meta name="twitter:description" content="${esc(desc)}">\n<meta name="twitter:image" content="${SITE}/shirts/alquaa-dune-front.jpg">\n<script type="application/ld+json">${JSON.stringify(jsonld)}</script>`;
    html = html.replace(/<meta name="robots"[^>]*><!--[^>]*-->\n?/, '');
    // shop-preview.html carries its own canonical/og:image so the preview page is
    // correct on its own; strip them here or /shop/ ends up with two of each.
    html = html.replace(/\n?<link rel="canonical"[^>]*>/g, '');
    /* 1 Oct 2026: the preview's own description / og / twitter tags were surviving next to the
       generated set (two descriptions and two og:titles on /shop/). Strip them all first. */
    html = html.replace(/\n?<meta (name="description"|property="og:[a-z_:]+"|name="twitter:[a-z_:]+")[^>]*>/g, '');
    html = html.replace(/\n?<meta property="og:image(:alt)?"[^>]*>/g, '');
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>` + meta);
    html = html.replace(/(['"])shirts\//g, '$1/shirts/');
    html = html.replace('<a class="logo" href="#">', '<a class="logo" href="/">');
    html = html.replace('<div class="nav-links"><a href="#">Shop</a><a href="#">Places</a><a href="#">About</a>', '<div class="nav-links"><a href="/shop/">Shop</a><a href="/">Places</a><a href="/about/">About</a>');
    html = html.replace(/<footer>© \d{4} Sahra &amp; Beyond · Made in the UAE<\/footer>/, `<footer>${esc(TAGLINE)} · © ${new Date().getFullYear()} Sahra &amp; Beyond</footer>`);
    /* ---- static product grid, so /shop/ is not empty before JS runs ----
       The served HTML shipped `<main id="products"><div class="loading">Loading
       the collection…</div></main>` and nothing else: no product names, no
       prices, no links. The ItemList JSON-LD did carry all seven products, so
       Google was not blind — but the *visible* commercial page had no product
       text at all, which is why /shop/ is the thinnest commercial page on the
       site, and why a visitor with JS blocked saw a permanent spinner.

       This renders the same seven products from content/products/*.json at
       build time. The Shopify fetch still replaces it on load with live stock
       and availability, so nothing about the shopping experience changes — it
       simply is not the only way to see the catalogue. */
    const staticGrid = PRODUCTS_ALL.slice().sort((a, b) => (a.order || 99) - (b.order || 99)).map((p, gi) => `
      <article class="sp-card">
        <a class="sp-img" href="/products/${esc(p.id)}/">
          <img src="${esc(buildProducts.cardOf(p.imgMain || p.imgFront) || (p.imgMain || p.imgFront))}" alt="${esc(p.altMain || p.name)}" width="800" height="800" ${gi === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">${/* 9 Oct 2026: the 800px card image, not the 1536px photo; the first one is the largest paint on a phone, so it loads first */''}
        </a>
        <h2 class="sp-name"><a href="/products/${esc(p.id)}/">${esc(p.name)}</a></h2>
        <p class="sp-meta"><span class="sb-price" data-handle="${esc(p.id)}" data-aed="${esc(String(p.price))}">AED ${esc(String(p.price))}</span> &middot; ${esc(p.garment === 'polo' ? 'piqué' : 'Cotton')} &middot; ${p.garment === 'polo' ? 'men&rsquo;s' : 'unisex'} S&ndash;XL</p>
        <p class="sp-desc">${esc(p.shareDesc || p.ldDesc || p.seoDesc || '')}</p>
        <a class="sp-cta" href="/products/${esc(p.id)}/">View ${esc(p.name)}</a>
      </article>`).join('');

    const gridCss = `<style>
      .sp-grid{display:grid;gap:34px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));margin:0 0 8px}
      .sp-card{margin:0}
      .sp-img{display:block;aspect-ratio:4/5;overflow:hidden;border-radius:0;background:#E9ECE6}
      .sp-img img{width:100%;height:100%;object-fit:cover;object-position:50% 30%;padding:0;display:block}
      .sp-name{font-size:19px;margin:14px 0 4px;font-weight:400}
      .sp-name a{color:inherit;text-decoration:none}
      .sp-meta{margin:0 0 8px;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;letter-spacing:.8px;color:#5A6568}
      .sp-desc{margin:0 0 10px;font-size:14.5px;line-height:1.6}
      .sp-cta{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#3B2F5C}
      /* 8 Oct 2026: Sahra Trail band under the grid, with the revealed prices */
      .sp-trail{position:relative;z-index:3;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0;align-items:stretch;max-width:1120px;margin:48px auto 96px;width:calc(100% - 40px);box-shadow:0 24px 60px rgba(17,26,31,.18);border-radius:0;overflow:hidden;background:#111A1F;color:#CFDAD5}
      .sp-trail img{display:block;width:100%;height:100%;object-fit:cover}.sp-trail-im{position:relative;display:block;min-height:100%}.sp-mock{position:absolute;top:12px;left:12px;padding:4px 9px;border-radius:0;background:rgba(17,26,31,.78);color:#E9ECE6;font:600 11px/1.2 SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.08em;text-transform:uppercase}
      .sp-trail>div{padding:28px 28px 24px}
      .sp-trail-k{margin:0 0 6px;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#CFDAD5}
      .sp-trail h2{margin:0 0 14px;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:500;font-size:clamp(26px,3vw,34px);color:#E9ECE6}
      .sp-trail ul{list-style:none;margin:0 0 14px;padding:0}
      .sp-trail li{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid rgba(207,218,213,.22);font-size:15.5px}
      .sp-trail li b{font-weight:600;color:#E9ECE6;white-space:nowrap}
      .sp-trail-s{margin:0 0 14px;font-size:14px;color:#BFC6C0}
      .sp-trail-a{display:inline-flex;align-items:center;min-height:46px;padding:0 20px;border-radius:0;background:#CFDAD5;color:#111A1F;font-weight:600;text-decoration:none}
      .sp-trail-r{margin:12px 0 0;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10.5px;letter-spacing:1.2px;text-transform:uppercase;color:#CFDAD5}
      @media(max-width:700px){.sp-trail{grid-template-columns:1fr;width:calc(100% - 32px);margin:36px auto 72px}.sp-trail>div{padding:22px 18px 20px}}
      .sp-new{position:relative;z-index:3;background:#E9ECE6;padding:10px 0 56px}
    </style>`;

    /* 23 Oct 2026 (Faheem: "Own cards in /shop/"): Sahel and Sahra Trail get their own cards under the
       Founding grid, with the Mock-up label and the stage-aware price; the Shopify-driven template above
       skips their handles (PRE_HANDLES). Replaces the 8 Oct Trail band. */
    /* 27 Oct 2026 (Faheem: "/shop/ opens with pre-order"): the new lines sit first, under the shop header, with a row
       of jump links to every line, so nothing we sell is hidden below the Founding Edition. */
    const JUMP = `<style>
      .sp-jump{position:relative;z-index:3;max-width:1180px;margin:22px auto 0;padding:0 20px;display:flex;flex-wrap:wrap;gap:8px 10px;align-items:center;font-family:Archivo,SB Fallback,system-ui,sans-serif}
      .sp-jump b{font:400 11px/1.4 SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.12em;text-transform:uppercase;color:#3B2F5C;margin-right:4px}
      .sp-jump a{display:inline-flex;align-items:center;min-height:40px;padding:0 16px;border-radius:0;border:1px solid rgba(17,26,31,.28);background:#E9ECE6;color:#111A1F;font-size:15px;font-weight:500;text-decoration:none}
      .sp-jump a.on{background:#111A1F;border-color:#111A1F;color:#E9ECE6}
      .sp-jump a:hover{border-color:#111A1F}
      .sp-jump a:focus-visible{outline:3px solid #3B2F5C;outline-offset:2px}
      .sp-anchor{scroll-margin-top:104px}
      .sp-fe{max-width:1180px;margin:30px auto 6px;padding:0 20px;position:relative;z-index:3}
      .sp-fe p{font:12px/1.4 SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.12em;text-transform:uppercase;color:#3B2F5C;margin:0 0 8px}
      .sp-fe h2{font:600 clamp(26px,3vw,36px)/1.1 SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;margin:0 0 8px;color:#111A1F}
      .sp-fe span{display:block;font:16px/1.55 Archivo,SB Fallback,system-ui,sans-serif;color:#444F52;max-width:62ch}
      @media(max-width:700px){.sp-jump{padding:0 16px;margin-top:16px;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.sp-jump::-webkit-scrollbar{display:none}.sp-jump a{flex:none;font-size:14px;padding:0 14px}.sp-jump b{flex:none}.sp-fe{padding:0 16px}}
    </style><div class="sp-jump" role="navigation" aria-label="Jump to a line"><b>Jump to</b><a class="on" href="#shop-sahel">Sahel ${PO.inc('st1', '<span class="st1">&middot;&nbsp;20% off</span>')}</a><a href="#shop-trail">Sahra Trail</a><a href="#founding">Founding Edition tees</a><a href="/polos/">Polos</a><a href="/hoodies/">Hoodies</a><a href="/accessories/">Bags</a><a href="/size-guide/">Size guides</a></div>`;
    const FE_HEAD = `<div class="sp-fe sp-anchor" id="founding"><p>The Founding Edition</p><h2>Al Quaa, Liwa and the Hajar</h2><span>The first three designs and the Sahra Polo, in stock and shipping next working day.<span class="sb-aed-only"> Any two AED 199 tees for AED 359.</span></span></div>`;
    /* 3 Nov 2026: the Sahel and Sahra Trail blocks draw the site's product card (.pcard, PO.bigCard); /shop/ is its own
       template without the site CSS, so it carries the product-card rules (and the phone two-up rules) here. No zoom
       overlay on this page, so the zoom button is hidden; the photo and name open the product. */
    const PCARD_CSS = CSS.slice(CSS.indexOf('/* ---- Product cards'), CSS.indexOf('@media(max-width:760px){.teecta-inner')) + FITPAIR_CSS.slice(FITPAIR_CSS.indexOf('@media(max-width:560px)'))
      + '.sp-new .pcard-zoom{display:none!important}.sp-new .nb{max-width:1180px}';
    const TRAIL_BAND = '<style>' + PCARD_CSS + '</style><div class="sp-new" data-bg="#E9ECE6">'
      + '<div class="sp-anchor" id="shop-sahel"></div>' + PO.newBlock({ list: PO.pickNew(p => p.line === 'sahel', true), heading: 'Sahel, the Coast Edition', kicker: 'New &middot; Sahel', lede: PO.newLede(), fitsLabel: true, more: '/sahel/', moreText: 'The story of Sahel' })
      + '<div class="sp-anchor" id="shop-trail"></div>' + PO.newBlock({ list: PO.pickNew(p => p.line === 'trail'), heading: 'Sahra Trail: running tee, 2-in-1 shorts, kit and the Trailhead Bag', kicker: 'New &middot; Sahra Trail', more: '/trail/', moreText: 'About Sahra Trail' })
      + '</div>';
    html = html.replace('/*PRE_HANDLES*/[]', JSON.stringify(PO.handles()));
    /* 23 Oct 2026: the Sahel places on the /shop/ map (Regular fit links for the tees) */
    const SHOP_MAP_EXTRA = PO.products().filter(p => p.place && PO.primary(p)).map(p => {
      const l = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/locations', p.place[1] + '.json'), 'utf8'));
      return { slug: p.place[1], lat: l.lat, lng: l.lng, place: p.place[0], title: p.name.replace(/&amp;/g, '&'), price: p.price, href: `/products/${p.handle}/`,
        img: `/assets/preorder/${p.images[0].k}-720.webp`, cta: /hoodie/i.test(p.kind) ? 'See the hoodie' : 'See the tee' }; });
    html = html.replace('/*SHOP_MAP_EXTRA*/[]', JSON.stringify(SHOP_MAP_EXTRA));
    html = html.replace(
      '<main id="products"><div class="loading">Loading the collection&hellip;</div></main>',
      JUMP + TRAIL_BAND + FE_HEAD + gridCss + '<main id="products"><div class="sp-grid">' + staticGrid + '</div></main>'
    ).replace(
      '<main id="products"><div class="loading">Loading the collection…</div></main>',
      JUMP + TRAIL_BAND + FE_HEAD + gridCss + '<main id="products"><div class="sp-grid">' + staticGrid + '</div></main>'
    );

    /* 9 Oct 2026: the shop template never had GA4; add the shared tag at the top of <head> */
    if (html.indexOf(require('./ga4.js').GA4_ID) < 0) html = html.replace('<head>', '<head>\n' + require('./ga4.js').GA4_HEAD);
    write('shop/index.html', html);
  } catch (e) { console.log('  ! shop page skipped: ' + e.message); }
})();



/* ---- Contact (13 Sep 2026) ----------------------------------------------
   /contact/ and /contact both returned 404, and the only address for the
   company details was an anchor on policies.html labelled "Contact". Three of
   the eleven audit personas concluded the site had no contact details at all;
   one of them spent her whole session looking. Details-only by Faheem's call.
   r206 (28 Dec 2026, Faheem): one line to the company quote form, in place of the
   September decision to have no bulk-order line here. Single source of truth for the
   figures below is policies.html#contact - keep them in step. */
(function () {
  const canonical = `${SITE}/contact/`;
  const title = 'Contact Sahra & Beyond — WhatsApp, Email & Company Details';
  const desc = 'Reach Sahra & Beyond on WhatsApp, by phone or by email. Company name, trade licence and registered address for our UAE apparel brand.';
  const WA = 'https://wa.me/971585449946';
  const jsonld = [{
    "@context": "https://schema.org", "@type": "ContactPage",
    "name": title, "url": canonical,
    /* 24 Nov 2026: the full brand description (brand-entity.js), with the contact point */
    "mainEntity": Object.assign((({ ["@context"]: _c, ...o }) => o)(BE.org()), {
      "contactPoint": [{
        "@type": "ContactPoint",
        "contactType": "customer support",
        "telephone": "+971585449946",
        "email": "hello@sahraandbeyond.ae",
        "areaServed": "Worldwide",
        "availableLanguage": ["en", "ar"]
      }]
    })
  }];
  const body = `
  <section class="loc-hero" style="--hero-grad:linear-gradient(160deg,#111A1F 0%,#111A1F 40%,#111A1F 72%,#111A1F 100%)">
    <div class="stars" style="position:absolute;inset:0;pointer-events:none;background-image:radial-gradient(1.6px 1.6px at 14% 24%,#fff,transparent),radial-gradient(1.2px 1.2px at 36% 12%,#fff,transparent),radial-gradient(1.6px 1.6px at 58% 30%,#fff,transparent),radial-gradient(1.2px 1.2px at 76% 16%,#CFDAD5,transparent),radial-gradient(1.6px 1.6px at 90% 34%,#fff,transparent);animation:ctaTwinkle 4.5s ease-in-out infinite"></div>
    <div class="glow"></div><svg class="dune-far" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true"><path fill="#111A1F" d="M0,220 C300,150 560,250 820,200 C1080,150 1300,220 1440,190 L1440,320 L0,320 Z"/></svg><svg class="dune-near" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true"><path fill="#111A1F" d="M0,270 C320,210 620,290 940,250 C1180,220 1330,270 1440,255 L1440,320 L0,320 Z"/></svg><div class="grain"></div><div class="loc-hero-inner">
      <nav class="crumbs"><a href="/">Home</a> &rsaquo; <span>Contact</span></nav>
      <h1>Contact us</h1>
      <p class="lede">Questions about an order, a return, sizing, or anything else &mdash; we are happy to help.</p>
    </div>
  </section>
  <main>
    <div class="content">
      <p>The quickest way to reach us is <strong>WhatsApp</strong>: we normally reply the same day. You can also call that number during UAE business hours, or email us and we aim to reply within one working day.</p>
    </div>

    ${contactWays()}

    <div class="content"><p>Company or team order? <a href="/corporate-gifts/#quote">Get a quote</a></p></div>

    <section class="guide-sec"><h2>Before you write</h2><div class="content">
      <p>Most answers are already on the site: <a href="/size-guide/">the size guide</a> has garment-flat measurements in inches and centimetres for both fits, <a href="/policies.html#shipping">shipping</a> covers delivery windows and duties, and <a href="/policies.html#returns">returns &amp; refunds</a> covers the 30-day window. If yours is not there, message us.</p>
    </div></section>

    <section class="guide-sec"><h2>Business details</h2>
      <div class="facts">
        <ul>
          <li><strong>Company name</strong> &middot; SAHRA AND BEYOND FZE LLC</li>
          <li><strong>Trading name</strong> &middot; Sahra &amp; Beyond</li>
          <li><strong>Trade licence no.</strong> &middot; 4430808.01, issued by Sharjah Publishing City Free Zone</li>
          <li><strong>VAT / TRN</strong> &middot; Not VAT-registered</li>
          <li><strong>Office address</strong> &middot; Business Centre, Sharjah Publishing City Free Zone, Sharjah, United Arab Emirates</li>
          <li><strong>P.O. Box</strong> &middot; 73111</li>
          <li><strong>Country</strong> &middot; United Arab Emirates</li>
          ${/* 24 Nov 2026: every official account (brand-entity.js) */''}${BE.SOCIAL.map(([n, u]) => `<li><strong>${n}</strong> &middot; <a href="${esc(u)}" target="_blank" rel="noopener me">${n === 'YouTube' ? 'Sahra and Beyond' : '@sahraandbeyond.ae'}</a></li>`).join('\n          ')}
        </ul>
      </div>
      <div class="content"><p class="sgnote">The same details, with our full terms, sit on the <a href="/policies.html#contact">policies page</a>.</p></div>
    </section>

    <p class="back" style="margin-top:26px"><a href="/shop/">Back to the collection &rarr;</a></p>
  </main>`;
  write('contact/index.html', shell({ title, desc, canonical, jsonld, bodyHtml: body, activeNav: 'contact' }));
})();

// ---- The Sahra Passport (29 Nov 2026) ----------------------------------------
// Faheem, 29 Nov 2026: a stamp game at the real places behind the pieces, paying store credit. The page is static
// so the Arabic mirror follows it; the live part is assets/sahra-passport.js and api/passport.js. See passport-page.js.
(function () {
  const PP = require('./passport-page.js');
  const canonical = `${SITE}/passport/`;
  const title = 'The Sahra Passport: Collect Stamps Across the UAE | Sahra & Beyond';
  const desc = 'Collect a stamp at the real UAE places behind our pieces, from Al Quaa to Khor Fakkan, and earn store credit with every stamp.';
  const jsonld = [{ "@context": "https://schema.org", "@type": "WebPage", "name": "The Sahra Passport", "url": canonical, "description": desc,
    "publisher": { "@type": "Organization", "name": "Sahra & Beyond", "url": SITE } }];
  write('passport/index.html', shell({ title, desc, canonical, jsonld, bodyHtml: `<style>${PP.CSS}</style>` + PP.body(), image: SITE + '/icon-512.png' }));
})();

// ---- My account (1 Dec 2026) -------------------------------------------------
// Faheem, 1 Dec 2026: a customer area (orders and tracking, passport stamps, store credit, name and addresses), signed in
// with Shopify. Private, so noindex and out of the sitemap; the sb-mirror tag still gives it an Arabic page. See account-page.js.
(function () {
  const AC = require('./account-page.js');
  const canonical = `${SITE}/account/`;
  const title = 'My account | Sahra & Beyond';
  const desc = 'Your Sahra & Beyond orders, passport stamps and store credit, in one place.';
  const html = shell({ title, desc, canonical, jsonld: [], bodyHtml: `<style>${AC.CSS}</style>` + AC.body(), image: SITE + '/icon-512.png', noindex: true });
  write('account/index.html', html.replace(/<\/head>/i, '<meta name="sb-mirror" content="1">\n</head>'));
})();

// ---- WhatsApp sign-up (r187, 8 Dec 2026) ------------------------------------------
// Faheem asked whether everyone could be opted in to WhatsApp by default; neither Shopify nor Meta allows it, so he chose
// the legitimate ways ("Do all 4"). This page is where the order and store-credit emails send people ("Tap to join").
// It records WhatsApp consent only (api/subscribe.js, source 'whatsapp': no email consent, no welcome code). Meta's rule:
// the opt-in names the business and says it is WhatsApp. Private utility page: noindex, out of the sitemap, mirrored to
// Arabic through sb-mirror. ?from=order|credit only names which email sent the visitor (tag wa-src-<from>); nothing personal
// travels in the URL.
(function () {
  const canonical = `${SITE}/whatsapp/`;
  const title = 'Join Sahra & Beyond on WhatsApp';
  const desc = 'New drops, offers and a reminder before your store credit runs out, from Sahra & Beyond on WhatsApp. Up to two messages a week.';
  const body = `
  <section class="loc-hero wa-hero" style="--hero-grad:${CAT_BG.Coast}">
    <div class="loc-hero-inner">
      <nav class="crumbs"><a href="/">Home</a> &rsaquo; <span>WhatsApp</span></nav>
      <h1>Join us on WhatsApp</h1>
      <p class="lede">New drops, offers and a reminder before your store credit runs out</p>
    </div>
  </section>
  <main>
    <div class="content wa-join" data-wa-wrap>
      <p>Up to two messages a week from Sahra &amp; Beyond, never more. Our messages come from <span dir="ltr">+1 555 838 7582</span>. Reply STOP at any time to leave.</p>
      <form class="wa-form" novalidate>
        <label for="waEmail">Your email</label>
        <input id="waEmail" type="email" name="email" autocomplete="email" required placeholder="you@email.com">
        <label for="waPhone">Your WhatsApp number</label>
        <input id="waPhone" type="tel" name="phone" inputmode="tel" autocomplete="tel" dir="ltr" required placeholder="050 123 4567">
        <p class="wa-fine">By joining, you agree to receive marketing messages from Sahra &amp; Beyond on WhatsApp at this number, up to two a week. Reply STOP at any time to leave. Joining is not a condition of any purchase. <a href="/policies.html">Privacy</a></p>
        <button type="submit">Join on WhatsApp</button>
        <p class="wa-err" role="alert" hidden></p>
      </form>
      <p class="wa-ok" role="status" hidden>You are in. Look out for our next message on WhatsApp, from Sahra &amp; Beyond.</p>
    </div>
    <p class="back"><a href="/shop/">All products &rarr;</a></p>
  </main>
  <style>/* r188: a short hero, so the form starts on the first screen of a phone held at the stall */html body .loc-hero.wa-hero{min-height:0!important;padding-top:22px!important;padding-bottom:18px!important}html body .loc-hero.wa-hero h1{font-size:clamp(30px,8.4vw,44px)!important;margin-bottom:6px}html body .loc-hero.wa-hero .lede{font-size:16px!important;margin:0!important}.wa-join{max-width:560px}.wa-form{display:grid;gap:8px;margin:18px 0 0}.wa-form label{font-weight:600;margin-top:6px}.wa-form input{height:50px;padding:0 14px;border:1px solid rgba(17,26,31,.28);border-radius:0;background:#FFFFFF;color:#111A1F;font:400 16px/1 Archivo,system-ui,sans-serif;box-sizing:border-box;width:100%}.wa-form input:focus-visible{outline:2px solid #3B2F5C;outline-offset:2px}.wa-fine{margin:6px 0 4px;font-size:13.5px;line-height:1.5;color:#5A6568}.wa-form button{height:52px;border:0;border-radius:0;background:#111A1F;color:#E9ECE6;font:600 15px/1 Archivo,system-ui,sans-serif;letter-spacing:.04em;cursor:pointer}.wa-form button:hover{background:#3B2F5C}.wa-form button:disabled{opacity:.7}.wa-err{margin:6px 0 0;color:#3B2F5C;font-weight:500}.wa-ok{margin:18px 0 0;padding:16px;background:#CFDAD5;color:#111A1F;font-weight:600}</style>
  <script>(function(){var w=document.querySelector('[data-wa-wrap]');if(!w)return;var f=w.querySelector('form'),e=f.querySelector('[name=email]'),p=f.querySelector('[name=phone]'),b=f.querySelector('button'),er=w.querySelector('.wa-err'),ok=w.querySelector('.wa-ok');
var AR=/^ar/i.test(document.documentElement.lang||'');function t(a,c){return AR?c:a}
var from=(function(){try{var m=/[?&]from=([a-z]+)/i.exec(location.search);return m?m[1].toLowerCase().slice(0,16):'page'}catch(x){return 'page'}})();
function phoneOk(v) { var raw = String(v || '').trim().replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x660); }).replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x6F0); }).replace(/\\(0\\)/g, ''), d = raw.replace(/[^0-9]/g, ''); if (/^(\\+|00)/.test(raw)) { d = d.replace(/^00/, ''); if (/^9710\\d{9}$/.test(d)) d = '971' + d.slice(4); return /^[1-9]\\d{7,14}$/.test(d); } return /^0?5\\d{8}$/.test(d); }
function say(m){er.textContent=m;er.hidden=false}
f.addEventListener('submit',function(ev){ev.preventDefault();er.hidden=true;var em=e.value.trim(),ph=p.value.trim();
if(!/^[^\\s@]+@[^\\s@]+\\.[a-z]{2,}$/i.test(em)){say(t('Please enter a valid email address.','يُرجى إدخال بريد إلكتروني صحيح.'));e.focus();return}
if(!phoneOk(ph)){say(t('Please enter your WhatsApp number, for example 050 123 4567 or +44 7700 900123.','يُرجى إدخال رقم واتساب، مثل 0501234567 أو \\u200e+44 7700 900123'));p.focus();return}
var lbl=b.textContent;b.disabled=true;b.textContent=t('Joining…','جارٍ الانضمام…');
fetch('/api/subscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:em,source:'whatsapp',fields:{wa_phone:ph,from:from,lang:AR?'ar':'en'}})}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){
if(j&&j.stored&&j.wa){f.hidden=true;ok.hidden=false;try{if(window.gtag)gtag('event','whatsapp_optin',{source:'page-'+from})}catch(x){}return}
b.disabled=false;b.textContent=lbl;if(r.status===400&&j&&j.reason==='email'){say(t('Please enter a valid email address.','يُرجى إدخال بريد إلكتروني صحيح.'));return}say(j&&j.reason==='phone'?t('Please check the number and try again.','يُرجى التحقق من الرقم والمحاولة مرة أخرى.'):t('That did not save. Please try again, or message us on WhatsApp: +971 58 544 9946.','لم يتم الحفظ. يُرجى المحاولة مرة أخرى، أو راسلنا على واتساب: \\u200e+971 58 544 9946'))})},function(){b.disabled=false;b.textContent=lbl;say(t('That did not save. Please try again.','لم يتم الحفظ. يُرجى المحاولة مرة أخرى.'))})})})();</script>`;
  const html = shell({ title, desc, canonical, jsonld: [], bodyHtml: body, image: SITE + '/icon-512.png', noindex: true });
  write('whatsapp/index.html', html.replace(/<\/head>/i, '<meta name="sb-mirror" content="1">\n</head>'));
})();

// ---- The Sahra Tote (19 Sep 2026) ------------------------------------------
// Faheem: put the tote on the store at AED 50 AND keep giving it free with every
// order, so a buyer can see what the gift is worth. The listing is what makes
// "worth AED 50" a checkable fact rather than an invented anchor (the
// substantiation rule) - so this page has to exist and has to carry the price.
//
// It lives at /tote/ rather than /products/<handle>/ on purpose: every page
// under products/ is generated by build-products.js from content/products/*.json
// and is an apparel template end to end - GSM, fit, size chart, place band.
// prepush.js also treats any products/ folder without a matching JSON as stale
// build output. A tote is none of those things, and pushing it through that
// template would print "combed cotton, ribbed crew neck, unisex S-XL"
// over a canvas bag.
(function () {
  const canonical = `${SITE}/tote/`;
  const title = 'The Sahra Tote — Natural Canvas Tote Bag | Sahra & Beyond';
  const desc = 'The Sahra Tote in natural canvas, AED 50, and free with any order that has no Sahra Trail piece. Free next-working-day delivery across the UAE on orders over AED 100.';
  const img = `${SITE}/shirts/tote-model.jpg`;
  const jsonld = [
    { "@context": "https://schema.org", "@type": "Product",
      "name": "The Sahra Tote", "image": [img], "brand": { "@type": "Brand", "name": "Sahra & Beyond" },
      "description": 'A natural canvas tote carrying the Sahra & Beyond mark, printed in terracotta. Free with every order without Sahra Trail; Trail orders get the Trailhead Bag.',
      "offers": Object.assign({ "@type": "Offer", "url": canonical, "priceCurrency": "AED", "price": "50", "priceValidUntil": `${new Date().getFullYear() + 1}-12-31`,
        "availability": "https://schema.org/InStock", "itemCondition": "https://schema.org/NewCondition", "seller": { "@type": "Organization", "name": "Sahra & Beyond" } },
        /* 5 Nov 2026: a tote on its own is under AED 100, so its UAE delivery rate is AED 15 */
        JSON.parse('{' + buildProducts.LD_SHIP.replace('"value":"0","currency":"AED"},"shippingDestination":{"@type":"DefinedRegion","addressCountry":"AE"}', '"value":"15","currency":"AED"},"shippingDestination":{"@type":"DefinedRegion","addressCountry":"AE"}') + '}')) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
      { "@type": "ListItem", "position": 2, "name": "The Sahra Tote", "item": canonical }
    ] }
  ];

  const css = `
/* sahra-sky.css gives an opaque reading surface to <main> and .ftr only —
   anything outside them is dark text on a moving night sky. So this block lives
   inside main, and main is widened for this page alone: 820px is a reading
   column, not a two-column product layout. */
body.tote-page main{max-width:1180px}
.tt-wrap{margin:0 auto}
.tt{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:clamp(24px,4vw,56px);align-items:start;padding-bottom:clamp(30px,5vw,54px)}
.tt-media{position:relative;border-radius:0;overflow:hidden;background:#CFDAD5;aspect-ratio:4/5}
.tt-media img{width:100%;height:100%;object-fit:cover;display:block}
.tt-flag{position:absolute;left:14px;top:14px;z-index:2;display:inline-flex;align-items:center;gap:7px;
  font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;
  color:#3B2F5C;background:rgba(233,236,230,.94);border:1px solid #CFDAD5;padding:5px 10px;border-radius:0}
.tt-buy{position:sticky;top:96px}
.tt-eyebrow{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#5A6568;margin:0 0 8px}
.tt-buy h1{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:600;
  font-size:clamp(34px,4.4vw,52px);line-height:1.04;margin:0 0 10px;color:var(--ink,#111A1F)}
.tt-sub{font-size:16px;color:#444F52;margin:0 0 18px;max-width:46ch}
.tt-price{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin:0 0 20px}
.tt-price .tt-n{font-size:26px;font-weight:700;letter-spacing:.01em}
.tt-gift{border:1px solid #CFDAD5;background:#E9ECE6;border-radius:0;padding:14px 16px;margin:0 0 20px}
.tt-gift b{display:block;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:600;
  font-size:21px;line-height:1.15;color:#111A1F;margin-bottom:4px}
.tt-gift p{margin:0;font-size:14.5px;line-height:1.5;color:#444F52}
.tt-gift a{color:#3B2F5C;font-weight:600}
.tt-add{width:100%;justify-content:center;padding:16px}
.tt-msg{min-height:20px;font-size:13.5px;color:#444F52;margin:10px 0 0}
.tt-ship{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.tt-ship div{border:1px solid var(--line,#BFC6C0);border-radius:0;padding:10px 12px;font-size:13px;color:#444F52}
.tt-ship b{display:block;font-weight:600;color:var(--ink,#111A1F);margin-bottom:2px}
.tt-specs{list-style:none;margin:20px 0 0;padding:18px 0 0;border-top:1px solid var(--line,#BFC6C0)}
.tt-specs li{font-size:14.5px;line-height:1.55;color:#444F52;padding:5px 0 5px 22px;position:relative}
.tt-specs li::before{content:"\\2726";position:absolute;left:0;top:5px;color:#CFDAD5}
.tt-specs b{color:var(--ink,#111A1F);font-weight:600}
@media(max-width:880px){
  .tt{grid-template-columns:1fr;gap:22px}
  .tt-buy{position:static}
  .tt-media{max-width:520px}
}
@media(max-width:430px){.tt-ship{grid-template-columns:1fr}}
`;

  const body = `
  <style>${css}</style>
  <main>
  <div class="tt-wrap">
    <nav class="crumbs"><a href="/">Home</a> &rsaquo; <a href="/shop/">Shop</a> &rsaquo; <span>The Sahra Tote</span></nav>
    <div class="tt">
      <div class="tt-media">
        <span class="tt-flag">Free with any order without Sahra Trail</span>
        <img src="/shirts/tote-model.jpg" alt="The Sahra Tote in natural canvas, carried over the shoulder" width="1080" height="1350" fetchpriority="high" decoding="async">
      </div>
      <div class="tt-buy">
        <p class="tt-eyebrow">Sahra &amp; Beyond &middot; accessory</p>
        <h1>The Sahra Tote</h1>
        <p class="tt-sub">Natural canvas, carrying the mark and the wordmark in terracotta. Flat-bottomed, with long shoulder handles &mdash; sized for a market run, a beach day, or a laptop and a water bottle.</p>
        <p class="tt-price"><span class="tt-n"><span class="sb-price" data-handle="sahra-tote" data-aed="50">AED 50</span></span></p>
        <div class="tt-gift">
          <b>You do not have to buy one</b>
          <p>A tote comes free with every order &mdash; add any Sahel or Founding Edition tee, polo or hoodie to your bag and it is added at no charge. Orders with a Sahra Trail piece get the Trailhead Bag instead. This page is for anyone who wants a second one, or the tote on its own. <a href="/shop/">Shop the collection &rarr;</a></p>
        </div>
        <button class="btn tt-add" id="toteAdd" type="button" disabled>Loading&hellip;</button>
        <p class="tt-also" style="margin:14px 0 0;font-size:15px">Also in canvas: <a href="/products/trailhead-bag/">The Trailhead Bag</a>, the Sahra Trail drawstring bag, AED 50.</p>
        <p class="tt-msg" id="toteMsg" role="status" aria-live="polite"></p>
        <div class="tt-ship">
          <div><b>Next working day, all seven emirates</b>Order by 2 pm UAE time. Free on orders over AED 100, AED 15 below that.</div>
          <div><b>30-day returns</b>Free UAE returns and size exchanges within 30 days, unworn with tags on.</div>
        <div><b>AED 30 credit</b>For your next order.</div>
        </div>
        <ul class="tt-specs">
          <li><b>Natural canvas</b> &mdash; undyed, so it wears in rather than out.</li>
          <li><b>The mark, printed in terracotta</b> &mdash; the same lockup as the collar labels.</li>
          <li><b>Long handles</b>, cut to sit on the shoulder rather than the forearm.</li>
          <li><b>Free with every order</b>, or the Trailhead Bag when the order includes Sahra Trail.</li>
        </ul>
      </div>
    </div>
    ${shopBlock(null)}
    <p class="back" style="margin-top:26px"><a href="/shop/">&larr; Back to the collection</a></p>
  </div>
  </main>
<script>
/* One variant, no options — so the only thing to resolve at runtime is the
   variant id and whether it is in stock. Looked up by handle rather than
   hardcoded: the gift variant id is pinned in sahra-cart.js because the cart
   must add it blind, but a page that is already talking to Shopify has no
   reason to carry a second id that can go stale. */
(function(){
  var S={domain:'sahra-beyond.myshopify.com',token:'cc42ba8e74eb27c4f3c062d93f893fa0',v:'2024-10'};
  var btn=document.getElementById('toteAdd'),msg=document.getElementById('toteMsg');
  if(!btn)return;
  var VID=null;
  function say(t){ if(msg)msg.textContent=t||''; }
  fetch('https://'+S.domain+'/api/'+S.v+'/graphql.json',{method:'POST',
    headers:{'Content-Type':'application/json','X-Shopify-Storefront-Access-Token':S.token},
    body:JSON.stringify({query:'{product(handle:"sahra-tote"){variants(first:1){edges{node{id availableForSale}}}}}'})})
  .then(function(r){return r.json();})
  .then(function(d){
    var e=d&&d.data&&d.data.product&&d.data.product.variants&&d.data.product.variants.edges;
    var n=e&&e[0]&&e[0].node;
    if(!n){ btn.textContent='Open the shop'; btn.disabled=false; btn.onclick=function(){location.href='/shop/';}; return; }
    if(!n.availableForSale){ btn.textContent='Sold out'; say('Out of stock for now — a tote still comes free with every order without Sahra Trail.'); return; }
    VID=n.id; btn.disabled=false; btn.textContent='Add to bag';
  })
  .catch(function(){ btn.textContent='Open the shop'; btn.disabled=false; btn.onclick=function(){location.href='/shop/';}; });
  btn.addEventListener('click',function(){
    if(!VID)return;
    if(!window.SahraCart){ say('The bag is still loading \u2014 give it a second, or message us on WhatsApp.'); return; }
    btn.disabled=true; btn.textContent='Adding\\u2026';
    /* gift:false - a tote does not earn a free tote. It matters on an empty
       cart, where sahra-cart.js must seed the gift before a cart exists to read. */
    Promise.resolve(SahraCart.add(VID,1,{gift:false})).then(function(){
      btn.textContent='Add to bag'; btn.disabled=false; say(''); SahraCart.open&&SahraCart.open();
    }).catch(function(){
      btn.textContent='Add to bag'; btn.disabled=false; say('That did not go through. Try again, or message us on WhatsApp.');
    });
    if(window.track)track('add_to_cart',{item_id:'sahra-tote',via:'tote-page'});
  });
})();
</script>`;

  write('tote/index.html', shell({ title, desc, canonical, jsonld, bodyHtml: body, image: img, activeNav: 'none', bodyClass: 'tote-page' }));
})();

// ---- Places index (the full directory that replaced the old planner grid) ----
(function () {
  const canonical = `${SITE}/places/`;
  const title = 'All Places — Deserts, Wadis, Mountains & Beaches, UAE';
  const desc = 'The full Sahra & Beyond map: ' + locations.length + ' real places across the Emirates — dunes, wadis, mountains and beaches, each with GPS, live weather and a packing list.';
  const jsonld = [
    { "@context": "https://schema.org", "@type": "CollectionPage", "name": title, "description": desc, "url": canonical },
    { "@context": "https://schema.org", "@type": "ItemList", "itemListElement": locations.map((l, i) => ({ "@type": "ListItem", "position": i + 1, "name": l.name, "url": `${SITE}/locations/${l.id}/` })) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
      { "@type": "ListItem", "position": 2, "name": "Places", "item": canonical }
    ] }
  ];
  const CATS = ['Dunes', 'Camping', 'Wadis', 'Mountains', 'Coast', 'Heritage'];
  const seen = new Set();
  const secs = CATS.map(c => {
    const list = locations.filter(l => l.category === c);
    list.forEach(l => seen.add(l.id));
    return list.length ? `<section class="guide-sec" id="cat-${c.toLowerCase()}"><h2>${esc(c)}</h2><div class="cards">${list.map(locCard).join('')}</div></section>` : '';
  }).join('');
  const rest = locations.filter(l => !seen.has(l.id));
  const restHtml = rest.length ? `<section class="guide-sec"><h2>More places</h2><div class="cards">${rest.map(locCard).join('')}</div></section>` : '';
  /* ---- Places hero, rebuilt 18 Sep 2026 (Faheem: "extremely basic, needs an
     overhaul"). Photo-led: five real frames from the location covers in a
     mosaic that fades into the night ground, the numbers computed from the
     location data (never typed), landscape chips that jump to the sections
     below, and the three places that became tees. Its CSS travels with the
     page in a <style> so the shell sheet stays untouched; the legibility layer
     still lands after it. Wadi Shab sits in Tiwi (Oman), so the lede counts
     emirates from the data and says so rather than claiming "across the
     Emirates" for all of them. */
  const byId = Object.fromEntries(locations.map(l => [l.id, l]));
  const MOSAIC = [
    ['wadi-naqab', '50% 45%', 'wide'],
    ['al-quaa-desert', '50% 88%', ''],
    ['snoopy-island', '50% 50%', ''],
    ['shuweihat-island', '42% 60%', 'tall'],
    ['jabal-yanas', '50% 80%', ''],
    ['wadi-showka', '50% 60%', '']
  ].filter(([id]) => byId[id] && byId[id].cover);
  const UAE = new Set(['Abu Dhabi', 'Al Ain', 'Dubai', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah']);
  const emirateOf = e => e === 'Al Ain' ? 'Abu Dhabi' : e;
  const emList = l => String(l.emirate || '').split(' / ');
  const emirates = new Set(locations.flatMap(l => emList(l).filter(e => UAE.has(e)).map(emirateOf)));
  const abroad = locations.filter(l => !emList(l).some(e => UAE.has(e)));
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
  const catCount = c => locations.filter(l => l.category === c).length;
  const CAT_META = { Dunes: 'dune fields', Camping: 'camps', Wadis: 'wadis', Mountains: 'mountain routes', Coast: 'coasts', Heritage: 'heritage sites' };
  const ONE = { Dunes: 'dune field', Camping: 'camp', Wadis: 'wadi', Mountains: 'mountain route', Coast: 'coast', Heritage: 'heritage site' };
  const chips = CATS.filter(catCount).map(c => `<a class="pl-chip" href="#cat-${c.toLowerCase()}"><b>${catCount(c)}</b> ${esc(catCount(c) === 1 ? ONE[c] : (CAT_META[c] || c.toLowerCase()))}</a>`).join('');
  const TEES = [
    ['al-quaa-desert', 'Al Quaa Galaxy', '/shirts/card/alquaa-dune-back.jpg'],
    ['liwa', 'Empty Quarter', '/shirts/card/emptyquarter-dune-front.jpg'],
    ['wadi-naqab', 'Hajar Mountains', '/shirts/card/hajar-dune-back.jpg']
  ].filter(([id]) => byId[id] && byId[id].productLink && byId[id].productLink.slug);
  /* 23 Oct 2026 (site review): the four Sahel places join the three Founding ones (mock-up images, labelled in the alt and the link text) */
  const SAHEL_TEES = require('./preorder-page.js').products().filter(p => p.place && byId[p.place[1]] && require('./preorder-page.js').primary(p))
    .map(p => [p.place[1], p.name.replace(/&amp;/g, '&'), `/assets/preorder/${require('./preorder-page.js').cover(p).k}-720.webp`, `/products/${p.handle}/`, /hoodie/i.test(p.kind) ? 'hoodie' : 'tee', require('./preorder-page.js').cover(p)]);
  const tees = TEES.map(([id, tee, img]) => `<a class="pl-tee" href="/products/${esc(byId[id].productLink.slug)}/"><img src="${esc(img)}" alt="${esc(tee)} tee" loading="lazy" width="120" height="150"><span><em>${esc(byId[id].name)}</em><b>${esc(tee)}</b><i>See the tee &rarr;</i></span></a>`).join('')
    + SAHEL_TEES.map(([id, tee, img, href, noun, im]) => `<a class="pl-tee" href="${esc(href)}"><img src="${esc(img)}" alt="${esc(im && !im.mock ? im.alt : tee + ', studio mock-up')}" loading="lazy" width="120" height="150"${im && im.h / im.w > 1.4 ? ' style="object-fit:contain"' : ''}><span><em>${esc(byId[id].name)}</em><b>${esc(tee)}</b><i${im && !im.mock ? '' : ' class="mk"'}>See the ${noun} ${im && !im.mock ? '' : '(mock-up) '}&rarr;</i></span></a>`).join('');
  const teeCount = new Set(TEES.concat(SAHEL_TEES).map(x => x[0])).size;   /* r201: places, not cards: Liwa, Khor Fakkan and Al Jazirah Al Hamra each have two pieces */
  const lede = `${locations.length} places, ${words[CATS.filter(catCount).length] || CATS.length} kinds of ground, ${words[emirates.size] || emirates.size} emirates` +
    (abroad.length ? ` and ${abroad.length === 1 ? 'one detour' : abroad.length + ' detours'} over the border` : '') +
    ` &mdash; each with a sourced guide: how to get there, when to go, the real risks and what to pack.`;
  const heroCss = `
.pl-hero{position:relative;isolation:isolate;overflow:hidden;background:#111A1F;color:#fff}
.pl-mosaic{position:absolute;inset:0;z-index:0;display:grid;grid-template-columns:1.35fr 1fr 1fr 1fr;grid-template-rows:1fr 1fr;gap:3px;pointer-events:none}
.pl-mosaic figure{margin:0;position:relative;overflow:hidden;background:#111A1F}
.pl-mosaic figure.wide{grid-column:1;grid-row:1/3}
.pl-mosaic figure.tall{grid-column:4;grid-row:1/3}
.pl-mosaic img{width:100%;height:100%;object-fit:cover;object-position:var(--fx,50% 50%);display:block;transform:scale(1.04);animation:plDrift 22s ease-in-out infinite alternate}
.pl-mosaic figure:nth-child(2n) img{animation-delay:-8s}
.pl-mosaic figure:nth-child(3n) img{animation-delay:-14s}
@keyframes plDrift{from{transform:scale(1.04) translate3d(0,0,0)}to{transform:scale(1.1) translate3d(-1.5%,-1.5%,0)}}
.pl-scrim{position:absolute;inset:0;z-index:1;pointer-events:none;background:linear-gradient(180deg,rgba(17,26,31,.38) 0%,rgba(17,26,31,.18) 34%,rgba(17,26,31,.72) 66%,#111A1F 100%),linear-gradient(90deg,rgba(17,26,31,.5),rgba(17,26,31,0) 42%)}
.pl-inner{position:relative;z-index:2;max-width:1180px;margin:0 auto;padding:clamp(120px,22vw,220px) clamp(16px,5vw,32px) clamp(28px,4vw,44px);display:grid;grid-template-columns:minmax(0,1.3fr) minmax(280px,.9fr);gap:32px 48px;align-items:end}
.pl-hero .crumbs,.pl-hero .crumbs a{color:#E9ECE6;text-shadow:0 1px 10px rgba(0,0,0,.5)}
.pl-eyebrow{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#CFDAD5;margin:18px 0 12px}
.pl-hero h1{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:600;font-size:clamp(38px,6vw,76px);line-height:1;letter-spacing:-.01em;color:#fff;margin:0 0 16px;text-shadow:0 2px 26px rgba(0,0,0,.45);text-wrap:balance}
.pl-hero h1 i{font-style:italic;color:#CFDAD5}
.pl-hero h1::after{display:none}
.pl-lede{font-size:clamp(16px,1.6vw,19px);line-height:1.5;color:#E9ECE6;max-width:54ch;margin:0 0 22px;text-shadow:0 1px 12px rgba(0,0,0,.5)}
.pl-chips{display:flex;flex-wrap:wrap;gap:8px}
.pl-chip{display:inline-flex;align-items:baseline;gap:6px;padding:9px 14px;border:1px solid rgba(233,236,230,.35);border-radius:0;background:rgba(17,26,31,.45);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#E9ECE6;text-decoration:none;font-size:14px;font-weight:500;transition:border-color .2s,background .2s}
.pl-chip b{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:700;font-size:19px;color:#CFDAD5}
.pl-chip:hover,.pl-chip:focus-visible{border-color:#CFDAD5;background:rgba(17,26,31,.7)}
.pl-tees{display:grid;gap:10px;align-self:end}
.pl-tees-h{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#CFDAD5;margin:0 0 2px}
.pl-tee{display:grid;grid-template-columns:64px 1fr;gap:12px;align-items:center;padding:8px 12px 8px 8px;border:1px solid rgba(233,236,230,.22);border-radius:0;background:rgba(17,26,31,.55);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:#E9ECE6;text-decoration:none;transition:border-color .2s,transform .2s}
.pl-tee:hover{border-color:#CFDAD5;transform:translateY(-2px)}
.pl-tee img{width:64px;height:80px;object-fit:cover;border-radius:0;display:block;background:#111A1F}
.pl-tee span{display:grid;gap:1px;min-width:0}
.pl-tee em{font-style:normal;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;color:#CFDAD5}
.pl-tee b{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:600;font-size:18px;line-height:1.15;color:#fff}
.pl-tee i{font-style:normal;font-size:12px;color:#CFDAD5}
@media(max-width:880px){
  .pl-inner{grid-template-columns:1fr;padding-top:clamp(150px,44vw,240px);gap:24px}
  .pl-mosaic{grid-template-columns:1.2fr 1fr 1fr;grid-template-rows:1fr 1fr}
  .pl-mosaic figure.wide{grid-column:1;grid-row:1/3}
  .pl-mosaic figure.tall{grid-column:3;grid-row:1/3}
  .pl-mosaic figure:nth-child(n+5){display:none}
  .pl-tees{grid-template-columns:repeat(3,1fr);gap:8px}
  .pl-tees-h{grid-column:1/-1}
  .pl-tee{grid-template-columns:1fr;text-align:center;padding:10px 8px}
  .pl-tee img{margin:0 auto;width:56px;height:70px}
  .pl-tee i{display:none}.pl-tee i.mk{display:block}   /* r201: a mock-up says so on phones too */
}
@media(max-width:480px){.pl-mosaic{grid-template-columns:1fr 1fr}.pl-mosaic figure.tall{display:none}.pl-tee b{font-size:16px}}
@media(prefers-reduced-motion:reduce){.pl-mosaic img{animation:none;transform:none}}
.guide-sec[id]{scroll-margin-top:96px}
`;
  const body = `
  <style>${heroCss}${PLACES.HUB_CSS}</style>
  <section class="pl-hero">
    <div class="pl-mosaic" aria-hidden="true">${MOSAIC.map(([id, fx, cls], i) => `<figure class="${cls}" style="--fx:${fx}"><img src="${esc(byId[id].cover)}" alt="" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></figure>`).join('')}</div>
    <div class="pl-scrim"></div>
    <div class="pl-inner">
      <div>
        <nav class="crumbs"><a href="/">Home</a> &rsaquo; <span>Places</span></nav>
        <p class="pl-eyebrow">The map behind the brand</p>
        <h1>Every place we have explored</h1>
        <p class="pl-lede">${lede}</p>
        <div class="pl-chips">${chips}</div>
      </div>
      ${tees ? `<div class="pl-tees"><p class="pl-tees-h">${(words[teeCount] || String(teeCount)).replace(/^./, c => c.toUpperCase())} of them became pieces</p>${tees}</div>` : ''}
    </div>
  </section>
  <main>
    ${notOperator()}
    <div class="content"><p>This is the map behind the brand: every desert, dune field, wadi, mountain trail and beach we have explored across the UAE. Each place has its own guide: how to get there, when to go, what it costs, the real risks, and a packing list matched to the trip, with the sources for every fact.</p></div>
    ${PLACES.hubExplorer(locations, { tees: Object.assign(Object.fromEntries(Object.entries(PRODUCT_BY_PLACE).filter(([, p]) => p.fit === 'regular').map(([k, p]) => [k, { name: String(p.name || '').replace(/\s+[—-]\s+Regular$/, ''), url: '/products/' + p.id + '/' }])),
      Object.fromEntries(require('./preorder-page.js').products().filter(p => p.place && !p.own && require('./preorder-page.js').primary(p)).map(p => [p.place[1], { name: p.name.replace(/&amp;/g, '&'), url: '/products/' + p.handle + '/' }]))), hikes: fs.readdirSync(path.join(ROOT, 'content/hikes')).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(ROOT, 'content/hikes', f), 'utf8'))).map(h => ({ slug: h.slug, name: h.name, grade: h.grade, lat: h.trailhead.lat, lng: h.trailhead.lng })) })}
    ${secs}
    ${restHtml}
    <section class="guide-sec" id="guides"><h2>Guides that pull these places together</h2><nav class="catnav" aria-label="Guides">${FG.GUIDES.filter(g => g[0] !== '/places/' && g[0] !== '/what-to-wear-desert-safari/').map(g => `<a href="${g[0]}"><b>${esc(g[1])}</b><span>${esc((LANDINGS.find(L => '/' + L.slug + '/' === g[0]) || {}).desc ? (LANDINGS.find(L => '/' + L.slug + '/' === g[0]).pick || []).length + ' places' : '')}</span></a>`).join('')}</nav></section>
    ${PRICE_NOTE}
    ${shopBlock(null)}
    <p class="back" style="margin-top:26px"><a href="/">&larr; Back to Sahra &amp; Beyond</a></p>
  </main>${PLACES.hubScript()}`;
  write('places/index.html', shell({ title, desc, canonical, jsonld, bodyHtml: body, activeNav: 'places' }));
})();

// ---- product detail pages (content/products/*.json) ----

/* ============================================================================
   COMMERCE PAGES — the buy-intent surfaces the site was missing entirely.
   /t-shirts/  hub for "UAE t-shirt brand" style queries
   /gifts/     the uncontested lane: meaningful UAE gifts vs. tacky souvenirs
   /fabric/    spec + trust page ("230gsm t shirt", "combed cotton tee UAE")
   /size-guide/ standalone; was only an anchor buried in the shop page
   ========================================================================== */
const SIZING = (function(){
  const d = readJSON(path.join(ROOT,'content/sizing.json'));
  if (!d || !Array.isArray(d.regular) || !d.regular.length) {
    throw new Error('FATAL: content/sizing.json missing or empty — /size-guide/ and every product size table depend on it.');
  }
  // We produce S–XL only. If XXL is present, content/ is stale or a spec sheet
  // has been transcribed as an order. Fail the deploy rather than publish it.
  const xxl = (d.sizes||[]).includes('XXL')
    || (d.regular||[]).some(r => r[0] === 'XXL')
    || (d.oversized||[]).some(r => r[0] === 'XXL');
  if (xxl) throw new Error('FATAL: content/sizing.json contains XXL. We produce S–XL only. This usually means content/ did not reach the repo — check it is actually updated before deploying.');
  return d;
})();
const SAHEL_SZ = require('./sahel-sizing.js');   /* 27 Oct 2026: Sahel size charts */
const TRAIL_SZ = require('./trail-sizing.js');   /* 10 Nov 2026: Sahra Trail size charts */
/* 27 Nov 2026 (site audit, Lisa on desktop: the chart and the finder started 2.5 screens down, after the hero and three tee
   cards): on the size guide the finder comes first, then the chart links; the tee cards move below the charts */
function sizeFinderTop() {
  const SFD = require('./sizefinder-data.js');
  return `<section class="guide-sec" id="finder"><h2>Find your size</h2><p class="sgintent">Choose a piece, then your height and weight. Every chart is below.</p>${SFD.mount(SFD.all(), { inline: true }) + SFD.SCRIPT}</section>`;
}
/* r170 (29 Nov 2026, text panel: "How these are measured" ran about six times on this page): once, for every line */
const SG_TABS = `<style>.sg-tabs{position:sticky;top:0;z-index:5;background:var(--cream,#E9ECE6);padding:10px 0;margin:0 0 4px}.sg-tabs a[aria-selected="true"]{background:#111A1F;color:#E9ECE6}html.sg-js .sg-tp:not(.on){display:none}</style><script>(function(){var d=document,de=d.documentElement,ts=[].slice.call(d.querySelectorAll('.sg-tabs [data-tab]'));if(!ts.length)return;de.classList.add('sg-js');
function show(k,scroll){var p=d.getElementById(k);if(!p||!p.classList.contains('sg-tp'))return false;[].forEach.call(d.querySelectorAll('.sg-tp'),function(x){x.classList.toggle('on',x===p)});ts.forEach(function(t){t.setAttribute('aria-selected',t.getAttribute('data-tab')===k?'true':'false')});if(scroll)d.querySelector('.sg-tabs').scrollIntoView({block:'start'});return true}
ts.forEach(function(t){t.addEventListener('click',function(e){e.preventDefault();var k=t.getAttribute('data-tab');show(k,false);try{history.replaceState(null,'','#'+k)}catch(x){}})});
var h=(location.hash||'').slice(1),r='';try{r=new URL(d.referrer).pathname}catch(x){}
var P=function(x){return r.indexOf(x)===0},from=P('/products/sahra-trail')||P('/products/trailhead')||P('/trail')?'trail':['al-quaa-galaxy','hajar-mountains','empty-quarter','sand-polo'].some(function(x){return P('/products/'+x)})?'founding':P('/products/')?'sahel':'';
if(!show(h,!!h))show(from||'founding',false);
addEventListener('hashchange',function(){show(location.hash.slice(1),true)});})();</script>`;
function measureHtml() {
  const m = (SIZING.method || []).map(x => `<li>${x}</li>`);
  m.push('<li><strong>Hem and cuff</strong> (hoodies) &mdash; the opening measured flat, straight across.</li>');
  m.push('<li><strong>Sahra Trail</strong> &mdash; the tee sleeve runs from the neck point to the cuff (a raglan sleeve has no shoulder seam); the short is measured flat at the waistband, at the hip 2.5&nbsp;cm below the crotch, and down the inseam to the hem of the outer short.</li>');
  return `<section class="guide-sec" id="measure"><h2>How we measure</h2><p class="sgintent">Measured flat, so the chest is half the way round: double it to compare with your own body.</p><ul class="sgmethod">${m.join('')}</ul><p class="sgnote">Tees, polos and hoodies: &plusmn;0.5&Prime; (&plusmn;1.3&nbsp;cm). Sahra Trail: &plusmn;1&nbsp;cm. Garments outside that are rejected at QC.</p></section>`;
}
function sizeTableHtml() {
  if (!SIZING.regular || !SIZING.regular.length) return '';
  const cell = (i,c) => `<span class="sz-in">${i}&Prime;</span><span class="sz-sep"> / </span><span class="sz-cm">${c}&nbsp;cm</span>`;
  const rows = fit => (SIZING[fit] || []).map(r =>
    `<tr><th scope="row">${esc(String(r[0]))}</th><td>${cell(r[1],r[2])}</td><td>${cell(r[3],r[4])}</td><td>${cell(r[5],r[6])}</td><td>${cell(r[7],r[8])}</td></tr>`).join('');
  const tbl = (label, fit, intent) => `<h3>${label}</h3><p class="sgintent">${intent}</p><div class="sgwrap"><table class="sg">
    <thead><tr><th>Size</th><th>Chest</th><th>Length</th><th>Shoulder</th><th>Sleeve</th></tr></thead>
    <tbody>${rows(fit)}</tbody></table></div>`;
  const method = `<h3>How these are measured</h3><ul class="sgmethod">${(SIZING.method||[]).map(m=>`<li>${m}</li>`).join('')}</ul><p class="sgnote">${SIZING.tolerance||''}</p>`;
  const polo = (SIZING.polo && SIZING.polo.available === false)
    ? `<h3>The polo</h3><p class="sgnote">${SIZING.polo.note}</p>` : '';
  /* 25 Sep 2026: size finder (assets/sahra-sizefinder.js) - height and build to a starting size */
  /* 12 Nov 2026: Size finder 2, every piece on one finder (sizefinder-data.js) */
  const SFD = require('./sizefinder-data.js');
  const finder = SFD.mount(SFD.all(), { inline: true }) + SFD.SCRIPT;
  /* 27 Nov 2026 (site audit): the finder moved to the top of the size guide (sizeFinderTop) */
  /* r170 (29 Nov 2026, text panel): one measuring block for every chart now sits below the tabs (measureHtml) */
  return tbl('Founding Edition, Regular fit','regular',SIZING.regularIntent||'') + tbl('Founding Edition, Oversized fit','oversized',SIZING.oversizedIntent||'') + polo;
}

/* The GSM comparison table.
   No UAE apparel retailer explains fabric weight — the large ones list a GSM
   figure as a bullet and never say what it means. This table is the reason
   /fabric/ can rank for "what is gsm" and "230 gsm t shirt", so it is data,
   not decoration, and it lives here rather than being pasted into prose.
   `ours` marks the two weights we actually sell: 230 (tees) and 240 (polo). */
const GSM_ROWS = [
  ['150 gsm', 'Lightweight', 'Promotional and fast-fashion tees. Thin enough that the light comes through it and the shoulder seams show under the fabric.',
   'Cheap to produce and cheap to replace. Loses its shape within a season.'],
  ['180 gsm', 'Standard', 'The default for most high-street t-shirts, and what people usually picture when they think "t-shirt".',
   'Fine on the body, but drapes onto it rather than holding its own shape. Collars go wavy first.'],
  ['200 gsm', 'Mid-heavy', 'The step where a shirt starts to feel considered rather than disposable. Common in mid-market basics.',
   'Holds shape reasonably. Still thin enough to show what is underneath in strong light.'],
  ['220–240 gsm', 'Heavyweight', 'Premium heavyweight tees, and most piqué polos.',
   'Enough weight to hang away from the body instead of clinging, and enough cotton to survive repeated washing.'],
  ['280 gsm', 'Ultra-heavy', 'Boxy streetwear and premium blanks. Approaching sweatshirt territory.',
   'Structured to the point of stiffness, and genuinely warm. Hard to justify in a Gulf summer.']
];

function gsmTableHtml() {
  const rows = GSM_ROWS.map(r =>
    `<tr${r[4] ? ' class="is-ours"' : ''}><th scope="row">${esc(r[0])}</th><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td></tr>`
  ).join('');
  return `<div class="sgwrap"><table class="sg gsm">
    <thead><tr><th>Weight</th><th>Class</th><th>Where you find it</th><th>How it wears</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

const GS = require('./gift-season.js');   /* 28 Dec 2026: the dated switches of the gift pages */
GS.retire();   /* from 2 Jan 2027: the redirect in vercel.json, and no built /christmas-gifts/ */
const COMMERCE = [
  {
    slug: 't-shirts', emoji: '◈', cat: 'Dunes',
    lede: 'Graphic tees from real UAE places · Heavyweight cotton · Regular to Super Oversized',
    under: () => RANGE.teeLine(),   /* r208 (29 Dec 2026, Faheem): the first lines, counted from the products (range.js) */
    /* 23 Oct 2026 (site review): the Sahel tees, as their own cards (preorder-page.js) */
    newList: () => require('./preorder-page.js').pickNew(p => require('./preorder-page.js').isTee(p), true), newFits: true,
    items: ["al-quaa-galaxy-regular", "al-quaa-galaxy-oversized", "hajar-mountains-regular", "hajar-mountains-oversized", "empty-quarter-regular", "empty-quarter-oversized"],
    /* 25 Oct 2026 (Faheem: be found for "UAE t shirts"): the phrase leads the title, H1 and description; Dubai stays in the title */
    /* 24 Nov 2026 (Faheem, search): retitled for the searches Search Console shows us on page 2 or 3 for */ 
    /* r208: found for "local t shirt brand" */
    h1: 'Graphic T-Shirts by a Local UAE Brand',
    title: 'T-Shirts in Dubai by a Local UAE Brand | Sahra & Beyond',
    desc: RANGE.teeDesc(),
    catNav: true,
    intro: "Most UAE t-shirts fall into two camps: airport souvenirs with a camel and a skyline, or imported fast fashion with nothing to do with this country at all. We wanted a third option — a t-shirt that means something to someone who actually lives here.\n\nMost Sahra & Beyond t-shirts start at a real place in the Emirates. Not a landmark you have seen on a postcard, but the places people drive out to on a Friday: one of the darkest accessible skies in the country, the edge of the Empty Quarter, a wadi in the northern mountains. Each design is original artwork, printed or embroidered on heavyweight combed ring-spun cotton.\n\nThe Founding Edition is three designs in two fits. Al Quaa Galaxy and Hajar Mountains are printed direct to garment, so the ink sits in the cotton rather than on top of it; Empty Quarter is embroidered. Each comes in a straight Regular fit or a drop-shoulder Oversized, S to XL. If you are buying in Dubai, Abu Dhabi or anywhere in the UAE, delivery is free on orders over AED 100 and arrives the next working day on orders placed by 2 pm.\n\nSahel, the Coast Edition, adds five tees, in stock now: Khor Fakkan Bay, Al Hamra Pearl Diver and Al Aqah Reef, drawn from the east coast and the Ras Al Khaimah shore, the Al Qudra Lakes Tee, drawn from the lakes in the Dubai desert, and the Shams Tee, with our mark embroidered in sand thread on the chest. Khor Fakkan Bay and Al Hamra Pearl Diver come in Relaxed, Oversized and Super Oversized, Al Aqah Reef and the Shams Tee in Relaxed and Super Oversized, and Al Qudra Lakes in Oversized.",
    sections: [
      { h2: 'What makes these different from a souvenir t-shirt', body: "A souvenir shirt is designed to be recognised by a tourist. Ours are designed to be recognised by someone who has been there.\n\nThe Al Quaa design maps the Milky Way as it actually rises over one of the darkest accessible skies in the Emirates, far enough south that no city glow reaches it. The Empty Quarter design is a tonal embroidered sun over the dune ridges of Liwa. The Hajar design reduces the peaks above Wadi Naqab to contour lines. If you know the place, the design reads instantly. If you do not, it still works as a graphic." },
      { h2: 'The fabric, plainly', body: "Our cotton t-shirts are all 100% combed ring-spun cotton in a heavyweight cloth, noticeably more substantial than a standard high-street shirt, which is what gives it structure so it hangs properly instead of clinging.\n\nEvery piece has a ribbed crew neck that holds its shape, and taped collar and shoulder seams so the shirt survives washing. Printed graphics are direct-to-garment, which sits the ink into the cotton rather than laying a plastic panel across your back, so the fabric still breathes. The Al Quaa and Hajar designs pair that print with an embroidered logo, and the Empty Quarter design is embroidered throughout, with no print at all." },
      { h2: 'Four fits, from Regular to Super Oversized', body: "The t-shirts are cut unisex, with no separate men's and women's versions, in sizes S to XL. There are four fits: Regular, Relaxed, Oversized and Super Oversized. Not every design has every fit, so the name on each card says which one it is.\n\nRegular is a classic straight cut that layers cleanly under a jacket. Relaxed is a straight cut, roomy through the body. Oversized is wider, with a dropped shoulder. Super Oversized is the roomiest.\n\nThe measurements for every fit are on our size guide." }
    ],
    related: [['/gifts/', 'Gifts from the UAE', 'Leaving gifts that are not touristy'], ['/matching-t-shirts/', 'Matching t-shirts', 'Any two for AED 359'], ['/embroidered-t-shirts/', 'Embroidered t-shirts', 'Stitched, not printed'], ['/hiking-t-shirts/', 'Hiking t-shirts', 'For the Hajar trails'], ['/sahel/', 'Beach and coast t-shirts', 'Sahel, the Coast Edition']],   /* r185: the new apparel pages */
    faqs: [
      ['Which local T-shirt brands are there in the UAE?', 'Sahra & Beyond is one. We are a UAE brand, and most designs are drawn from a place in the Emirates, such as Al Quaa, Liwa or Khor Fakkan.'],   /* r208 */
      ['Where can I buy UAE-themed clothes?', 'Here, online. Our T-shirts, polos and hoodies are inspired by the UAE, and most designs are drawn from a real place, such as Liwa, Khor Fakkan or Al Qudra Lakes.'],   /* r210 */
      ['Are your T-shirts made in the UAE?', 'They are designed in the UAE and made in Pakistan.'],
      ['Where can I buy t-shirts in Dubai that are designed in the UAE?', 'Online, here. Sahra & Beyond is a homegrown UAE clothing brand: most designs are drawn from a real place in the Emirates, from Al Qudra and Ras Al Khor in Dubai to Liwa, Khor Fakkan and Jebel Jais. Orders placed by 2 pm on a working day arrive in Dubai the next working day, free over AED 100.'],
      ['Where can I buy UAE t-shirts online?', 'Here. Sahra & Beyond is a clothing brand designed in the UAE, and most of our t-shirts are drawn from a real place in the Emirates: the Al Quaa night sky, the Hajar peaks, the Liwa dunes and, in Sahel, the coast. They are cotton, sizes S to XL: the Founding Edition in Regular and Oversized fits, Sahel in Relaxed, Oversized and Super Oversized, from AED 139, with next-working-day delivery across the UAE when you order by 2 pm, free on orders over AED 100.'],
      ['Where do you ship?', 'We ship worldwide from the UAE. In the UAE: next-working-day delivery to all seven emirates, free on orders over AED 100 and AED 15 below that — order by 2 pm and it arrives the next working day. GCC (Saudi Arabia, Qatar, Oman, Bahrain, Kuwait): 3–5 working days, AED 50, free over AED 229. Everywhere else: 7–14 working days, AED 80. Any import duties on international orders are payable on arrival. Exact cost always appears at checkout before you pay.'],
      ['What size should I order?', 'The tees come in S to XL, in Regular, Relaxed, Oversized or Super Oversized, depending on the design; the polos come in one fit. Each piece has its own size chart and a size finder on its page, and the size guide has every chart. Returns and size exchanges within the UAE are free within 30 days.'],   /* r170 (29 Nov 2026): no line-difference note on listings */
      ['What is the cotton, exactly?', '100% combed ring-spun cotton, with no polyester. Combing strips out the short fibres and ring-spinning twists what remains into a smoother, stronger yarn — that is where the weight and the hand come from. We describe the yarn we actually buy and make no certification claims we cannot show you.']
    ]
  },
  {
    /* SEO plan (1 Oct 2026): live by 10 Oct for "uae national day t shirt" and "national day gifts uae".
       Facts: Eid Al Etihad, 2 December; the union of 2 Dec 1971 (six emirates; Ras Al Khaimah joined
       10 Feb 1972); the 53rd was in 2024 (Khaleej Times, 12 Nov 2024), so 2026 is the 55th. No holiday
       dates are stated: they are announced by the government each year. */
    slug: 'national-day', emoji: '✦', cat: 'Dunes',
    /* 24 Nov 2026 (Faheem, search): Search Console had this page at #9 to #11 for "uae national day t-shirt" and "uae national day
       shirt"; the title and H1 now lead with those words. */
    h1: 'UAE National Day T-Shirts: Eid Al Etihad 2026',
    title: 'UAE National Day T-Shirts 2026 | Eid Al Etihad Shirts & Gifts',
    items: ['al-quaa-galaxy-regular', 'al-quaa-galaxy-oversized', 'hajar-mountains-regular', 'hajar-mountains-oversized', 'empty-quarter-regular', 'empty-quarter-oversized', 'sand-polo'],
    newList: () => require('./preorder-page.js').pickNew(p => p.line === 'sahel' || p.handle === 'sahra-trail-kit', true), newFits: true, newHeading: 'From Sahel and Sahra Trail: in stock, shipping next working day',
    desc: 'UAE National Day t-shirts for Eid Al Etihad on 2 December, drawn from real UAE places. Order by 2 pm for next-working-day delivery in Dubai and across the UAE.',
    lede: 'For Eid Al Etihad on 2 December: shirts drawn from the land itself',
    foldsTitle: 'Choosing, timing and gifting',
    intro: "A t-shirt drawn from a real place in the Emirates, to give or wear for Eid Al Etihad, UAE National Day, on Wednesday 2 December 2026.\n\nOn 2 December the UAE marks Eid Al Etihad, its National Day: the anniversary of the union of 1971, when six emirates came together as one country, with Ras Al Khaimah joining in February 1972. This year is the 55th.\n\nMost National Day t-shirts carry a slogan. Most of ours carry a place, somewhere real in the Emirates: the Milky Way rising over the desert at Al Quaa in Abu Dhabi, the Hajar peaks above Wadi Naqab in Ras Al Khaimah, and the dune ridges of Liwa at the edge of the Empty Quarter. They are shirts to wear on the day, and every weekend after it.",
    sections: [
      { h2: 'Which design for which person', body: "Al Quaa Galaxy is the Milky Way over Al Quaa, one of the darkest accessible skies in the Emirates, printed across the back of a black tee. It suits the person who drives out of the city to look at the stars.\n\nHajar Mountains is a topographic line drawing of the Hajar peaks, printed on grey. It is the one for hikers and anyone who heads for Ras Al Khaimah when the weather turns.\n\nEmpty Quarter is a tonal sun setting over the dunes of Liwa, embroidered on beige with no print at all. It suits desert drivers and anyone who prefers a quieter shirt.\n\nThe Sahra Polo is piqué with an embroidered mark, for someone who would rather wear a collar.\n\nEvery tee is combed cotton, in Regular or Oversized, sizes S to XL: AED 199, or AED 139 for the Shams Tee. Any two AED 199 tees are AED 359." },
      { h2: 'Getting it in time for 2 December', body: "In the UAE, orders placed by 2 pm on a working day are dispatched the same day and delivered the next working day, free on orders over AED 100 and AED 15 below that. Public holidays are not working days, so order a few days before the National Day holiday rather than on the eve.\n\nGCC orders (Saudi Arabia, Qatar, Oman, Bahrain, Kuwait) take 3 to 5 working days, at AED 50 or free over AED 229. The rest of the world takes 7 to 14 working days, at AED 80." },
      { h2: 'Giving it as a gift', body: "Tick 'This is a gift' in your bag and add a message: we include it with the order. Every order comes with the Sahra Tote free, or the Trailhead Bag if it includes Sahra Trail. If the size is wrong, returns and size exchanges within the UAE are free within 30 days of delivery, as long as the shirt is unworn with its tags on." },
      { h2: 'Wear the place, then go there', body: "The National Day weekend falls in the cool season, the best time of year to see the places behind the designs. Each one has its own guide: how to get there, when to go, the real risks and what to pack." }
    ],
    related: [
      ['/locations/al-quaa-desert/', 'Al Quaa Desert', 'The night sky behind Al Quaa Galaxy'],
      ['/locations/wadi-naqab/', 'Wadi Naqab', 'The peaks behind Hajar Mountains'],
      ['/locations/liwa/', 'Liwa', 'The dunes behind Empty Quarter'],
      ['/gifts/', 'Gifts from the UAE', 'More ideas for someone leaving, visiting or missing the desert'],
      ['/t-shirts/oversized/', 'Oversized fit', 'All three designs, true drop shoulder'],
      ['/polos/', 'The Sahra Polo', 'piqué, embroidered']
    ],
    faqs: [
      ['Do you sell UAE National Day t-shirts?', "Yes, though not flag prints. Most of our tees are drawn from real places in the Emirates: the Al Quaa night sky, the Hajar peaks at Wadi Naqab and the Liwa dunes. The Founding Edition tees are AED 199 in Regular or Oversized, sizes S to XL; the Sahel tees are AED 199 and the Shams Tee AED 139."],
      ['Will my order arrive before 2 December?', "In the UAE, orders placed by 2 pm on a working day are delivered the next working day. Public holidays are not working days, so order a few days ahead of the National Day holiday. GCC orders take 3 to 5 working days."],
      ['Can I send it as a gift?', "Yes. Tick 'This is a gift' in your bag and add a message, and we include it with the order. Every order also comes with the Sahra Tote free, or the Trailhead Bag if it includes Sahra Trail."],
      ['How much do they cost?', "The Founding Edition and Sahel tees are AED 199, and any two of them are AED 359. The Shams Tee is AED 139, the polos and hoodies AED 229 and the Sahra Trail Kit AED 279. UAE delivery is free on orders over AED 100."],
      ['Are the National Day t-shirts for men or women?', "Both. The Founding Edition and Sahel tees are cut unisex, in sizes S to XL. The Sahra Polo, the Sahel Polo and the Sahra Trail pieces are cut for men."],
      ['What is Eid Al Etihad?', "It is the name used for the UAE's National Day celebrations on 2 December, which mark the union of the emirates in 1971. Eid Al Etihad means the celebration of the union."]
    ]
  },
  {
    slug: 'gifts', emoji: '✦', cat: 'Camping',
    items: ["al-quaa-galaxy-regular", "al-quaa-galaxy-oversized", "hajar-mountains-regular", "hajar-mountains-oversized", "empty-quarter-regular", "empty-quarter-oversized", "sand-polo"],
    newList: () => require('./preorder-page.js').pickNew(p => p.line === 'sahel' || p.handle === 'sahra-trail-kit', true), newFits: true, newHeading: 'New for gifting: Sahel and the Sahra Trail Kit',
    h1: 'UAE Gifts and Souvenirs from Real Places',
    foldsTitle: 'Choosing and giving',
    /* 28 Dec 2026 (Faheem): souvenirs and gifts for him lead the title and the sections; Christmas is off the page */
    title: "Dubai & UAE Souvenirs and Gifts That Aren't Touristy",
    desc: 'Dubai and UAE souvenirs that are not fridge magnets: tees, polos and hoodies drawn from real Emirati places. Gifts for him, for her and for someone leaving.',
    intro: "Buying a gift from the UAE usually means choosing between a fridge magnet, a camel keyring, or a t-shirt with the Dubai skyline printed across the front. All of them say the same thing: I went to a shop at the airport.\n\nA Sahra & Beyond t-shirt says something more specific. Most are tied to a real place in the Emirates, somewhere the person you are buying for has probably actually been. That is a very different gift from a souvenir.",
    sections: [
      { h2: 'For a visitor who wants something real', body: "Visitors often want something from the UAE that is not obviously made for visitors. A t-shirt from a small UAE brand, tied to a place beyond the city, is a better answer than anything in the departures hall, and it packs flat." },
      { h2: 'Gifts for him', body: "For a man who spends his weekends outdoors, a tee drawn from a place he knows: the Hajar Mountains for a hiker, the Al Quaa night sky for someone who camps, Khor Fakkan Bay for the beach. The polos are a men's cut, the Sahra Polo in sand piqu\u00e9 and the Sahel Polo in black, AED 229 each. The Sahra Trail Kit, a running tee and 2-in-1 shorts, is AED 279." },
      { h2: 'Gifts for her', body: "Every tee and hoodie is cut unisex, so the Oversized and Super Oversized fits give a relaxed shape. The Ras Al Khor Flamingo Hoodie and the Al Qudra Lakes Tee carry flamingos from Dubai, and the Al Aqah Reef Tee a turtle from the Fujairah coast. Our women's page has every piece with its fit notes." },
      { h2: 'A farewell gift for someone moving away', body: "This is the one we hear about most. Someone has spent five, ten, twenty years here, and they are going home. What do you give them?\n\nA skyline t-shirt is a joke gift. But a shirt carrying the night sky over Al Quaa, or the dune ridges of Liwa, is a specific memory of a specific place, the kind of thing that gets kept and worn rather than put in a drawer. If they camped in the desert, drove out to see the stars, or hiked the wadis, they will recognise it immediately.\n\nIt works as a farewell gift for a colleague too. Mark the order as a gift and we add a card with your message." },
      { h2: 'For someone who loves the outdoors here', body: "If the person you are buying for spends their weekends camping, dune driving, stargazing or hiking, the design will land. Most of our t-shirts come from a place they can drive to, and their product pages tell the story of that place, including the coordinates.\n\nHeavyweight combed cotton means it is a shirt they will actually keep wearing, not a novelty they wear once." },
      { h2: 'Practical things', body: "By budget: the Sahra Tote is AED 50, the Shams Tee and the Sahra Trail Tee AED 139, the other tees AED 199 (any two AED 199 tees for AED 359), the polos and hoodies AED 229, and the Sahra Trail Kit AED 279. Every order comes with the Sahra Tote free, or the Trailhead Bag if it includes Sahra Trail. The tees come in Regular, Relaxed, Oversized and Super Oversized fits, depending on the design, cut unisex; the polos are a men's cut; everything is S to XL. In the UAE, delivery is next working day to all seven emirates for orders placed by 2 pm, and free on orders over AED 100 (AED 15 below that), and we now ship worldwide too. Exact delivery cost is always shown at checkout before you pay.\n\nIf you are unsure about size, returns and size exchanges within the UAE are free within 30 days of delivery, as long as the piece is unworn with tags attached. If you are buying as a gift and want to be certain, email us and we will help you choose." },
      { h2: 'For UAE National Day', body: "For Eid Al Etihad, UAE National Day on 2 December each year, a shirt drawn from a real place in the Emirates says more than a flag print: the Al Quaa night sky, the Hajar peaks or the Liwa dunes. UAE delivery runs on working days, so order a few days before the holiday. Our National Day page has the designs side by side." }
    ],
    related: [['/christmas-gifts/', 'New Year gifts', 'For him, for her, for the office'], ['/dubai/', 'Dubai', 'Al Qudra, Ras Al Khor, the Creek'], ['/abu-dhabi/', 'Abu Dhabi', 'Liwa, Al Quaa, the Empty Quarter'], ['/sharjah/', 'Sharjah', 'Khor Fakkan Bay'], ['/gcc-delivery/', 'GCC delivery', 'Saudi Arabia, Qatar, Oman, Kuwait, Bahrain'], ['/national-day/', 'UAE National Day t-shirts', 'Eid Al Etihad, 2 December']],
    birthday: true,   /* r208: the section with links to pieces in stock (birthdayBlock) */
    faqs: [
      ['Is there a souvenir shop in Dubai that isn\'t touristy?', 'We are online only. Most of our designs are drawn from a real UAE place, and orders placed by 2 pm arrive the next working day.'],
      ['What is a good pasalubong from Dubai?', `A tee from a place you visited packs flat and gets worn. Tees start at AED ${RANGE.prices(RANGE.tees())[0]}.`],
      ['What is a good leaving gift for an expat in the UAE?', 'Something tied to a specific place they know rather than a generic city souvenir. Most of our T-shirts are based on a real location in the Emirates (the dark sky at Al Quaa, the dunes at Liwa, the Hajar mountains), so the gift is a memory of somewhere they have actually been.'],
      ['Can you add a card?', "Yes, for orders marked as a gift. Tick 'This is a gift' in your bag and write your message, and we write it on a card and pack it with their piece."],
      ['Can I exchange it if the size is wrong?', 'Yes. Returns and size exchanges within the UAE are free within 30 days of delivery, subject to stock, as long as the item is unworn, unwashed and still has its tags.'],
      ['How much do they cost?', 'The tees are AED 199, apart from the Shams Tee and the Sahra Trail Tee at AED 139, and any two AED 199 tees are AED 359. The polos and hoodies are AED 229 and the Sahra Trail Kit is AED 279. UAE delivery is free on orders over AED 100 and every order includes a free Sahra Tote, or the Trailhead Bag when it includes Sahra Trail.'],
      ['Do you ship outside the UAE?', 'Yes, worldwide, from the UAE. GCC orders (Saudi Arabia, Qatar, Oman, Bahrain, Kuwait) arrive in 3–5 working days at AED 50, free over AED 229. The rest of the world is 7–14 working days at AED 80. Any import duties are payable on arrival.']
    ]
  },
  {
    /* 7 Dec 2026: the Christmas gifts page. 28 Dec 2026 (Faheem): New Year gifts at the same address until 1 January, then a
       301 to /gifts/ until next November. The dates and the redirect are in gift-season.js; an entry with `until` leaves the
       page at that instant (in the browser and in the next build). */
    slug: 'christmas-gifts', emoji: '✦', cat: 'Dunes',
    h1: 'New Year Gifts in the UAE',
    title: 'New Year Gifts in the UAE: For Him, For Her, For the Office',
    desc: 'New Year gifts from a UAE brand: tees, polos and hoodies drawn from real UAE places. Gift message and free tote.' + (GS.past(GS.ORDER_BY) ? '' : ' Order by 2 pm on 30 December.'),
    ogImage: 'journey/plates/alquaa-night.jpg',
    lede: 'Gifts drawn from real places in the Emirates',
    items: ["al-quaa-galaxy-regular", "al-quaa-galaxy-oversized", "hajar-mountains-regular", "hajar-mountains-oversized", "empty-quarter-regular", "empty-quarter-oversized", "sand-polo"],
    newList: () => require('./preorder-page.js').pickNew(p => p.line === 'sahel' || p.handle === 'sahra-trail-kit', true), newFits: true, newHeading: 'For New Year: Sahel and the Sahra Trail Kit',
    foldsTitle: 'Timing, choosing and giving',
    intro: "New Year gifts from a small UAE brand, for the people you buy for here: a tee, polo or hoodie drawn from a real place in the Emirates, from the Al Quaa night sky to the reef at Al Aqah.\n\nTick 'This is a gift' in your bag and write your message: we add a card with it and leave the prices off. Every order comes with the Sahra Tote free.",
    sections: [
      { until: GS.ORDER_BY, h2: "Order by 2 pm on Wednesday 30 December for New Year's Eve", body: "For New Year's Eve in the UAE, order by 2 pm on Wednesday 30 December. Orders placed by 2 pm on a working day are delivered the next working day, to all seven emirates." },
      { h2: 'Delivery', body: "In the UAE, orders placed by 2 pm on a working day are delivered the next working day, to all seven emirates. Delivery is free on orders over AED 100.\n\nTo Saudi Arabia, Qatar, Oman, Bahrain and Kuwait, delivery takes 3 to 5 working days. It is free over AED 229. Outside the GCC, delivery takes 7 to 14 working days." },
      { h2: 'New Year gifts for him', body: "For a partner or a brother: an Oversized or Super Oversized tee, cut with a dropped shoulder, such as the Khor Fakkan Bay Tee or the Al Hamra Pearl Diver Tee.\n\nFor a dad: the Sahel Polo, in mercerised cotton, or the Sahra Polo in piqué. Both are a men's cut.\n\nFor winter evenings in the desert: the Ras Al Khor or Khor Fakkan hoodie, at AED 229.\n\nFor a runner: the Sahra Trail Kit, a tee and a 2-in-1 short for AED 279, AED 29 less than buying them apart." },
      { h2: 'New Year gifts for her', body: "Every tee and hoodie is cut unisex, so the Oversized and Super Oversized fits give a relaxed shape. The Ras Al Khor Flamingo Hoodie and the Al Qudra Lakes Tee carry flamingos from Dubai, and the Al Aqah Reef Tee a turtle from the Fujairah coast. Our women's page has every piece with its fit notes." },
      { h2: 'New Year gifts for the office', body: "The Shams Tee and the Sahra Trail Tee are AED 139. The rest of the tees are AED 199, and any two AED 199 tees are AED 359, which works for an office exchange with two names on your list.\n\nEvery tee is cut unisex, in sizes S to XL. If you are unsure of the size, choose the one you would pick for yourself: exchanges in the UAE are free." },
      { h2: 'Giving it as a gift', body: "Tick 'This is a gift' in your bag and write your message. We write it on a card, pack it with their piece and leave the prices off the order. Only orders marked as a gift get a card. Every order comes with the Sahra Tote free, or the Trailhead Bag if it includes Sahra Trail." },
      { h2: 'If the size is wrong', body: "Returns and size exchanges within the UAE are free within 30 days of delivery, as long as the piece is unworn with its tags on." },
      { h2: 'For New Year in the desert', body: "If they are seeing in the New Year at a desert camp or under the stars, a design drawn from the place suits the night: Al Quaa Galaxy for the dark skies south of Al Ain, Empty Quarter for the dunes of Liwa. Each product page tells the story of its place." }
    ],
    related: [
      ['/gifts/', 'Gifts from the UAE', 'Leaving gifts and gifts for visitors'],
      ['/hoodies/', 'Hoodies', 'For winter evenings'],
      ['/polos/', 'Polos', 'A men’s cut, for a dad'],
      ['/under-150/', 'Under AED 150', 'For the office'],
      ['/trail/', 'Sahra Trail', 'For a runner']
    ],
    faqs: [
      ["When should I order to get it before New Year's Eve?", "In the UAE, order by 2 pm on Wednesday 30 December. Orders placed by 2 pm on a working day are delivered the next working day.", GS.ORDER_BY],
      ['Can you add a card?', "Yes, for orders marked as a gift. Tick 'This is a gift' in your bag and write your message, and we write it on a card and pack it with their piece."],
      ['Can you leave the prices off?', "Yes. Tick 'This is a gift' in your bag and we leave the prices off the order."],
      ['What is a good office gift under AED 200?', "The Shams Tee and the Sahra Trail Tee are AED 139, and the other tees are AED 199. Every order comes with the Sahra Tote free, or the Trailhead Bag with Sahra Trail."],
      ['What can I get him for New Year?', "An Oversized tee for a partner or brother, the Sahel Polo for a dad, a hoodie for desert evenings, or the Sahra Trail Kit for a runner. The tees are AED 199, the polos and hoodies AED 229 and the Kit AED 279."],
      ['Can they exchange the size after New Year?', "Yes. Returns and size exchanges within the UAE are free within 30 days of delivery, as long as the piece is unworn with its tags on."],
      ['Do you deliver New Year gifts to Saudi Arabia and the GCC?', "Yes. GCC delivery takes 3 to 5 working days and is free over AED 229."]
    ]
  },
  {
    slug: 'fabric', emoji: '▦', cat: 'Mountains',
    related: [['/products/al-quaa-galaxy-regular/', 'Al Quaa Galaxy — Regular', 'tee, DTG print'], ['/products/al-quaa-galaxy-oversized/', 'Al Quaa Galaxy — Oversized', 'tee, DTG print'],
      ['/products/hajar-mountains-regular/', 'Hajar Mountains — Regular', 'tee, DTG print'], ['/products/hajar-mountains-oversized/', 'Hajar Mountains — Oversized', 'tee, DTG print'],
      ['/products/empty-quarter-regular/', 'Empty Quarter — Regular', 'tee, embroidered'], ['/products/empty-quarter-oversized/', 'Empty Quarter — Oversized', 'tee, embroidered'],
      ['/products/sand-polo/', 'The polo', 'piqué, embroidered']],
    h1: 'Our fabric and construction',
    title: 'T-Shirt GSM Explained: What Fabric Weight Means in UAE Heat',
    desc: 'GSM explained properly: the full 150–280gsm scale, what a heavyweight tee feels like next to the 180gsm you already own, and which weight actually suits a Gulf summer.',
    gsmTable: true,
    intro: "Most t-shirt brands describe fabric in adjectives. Premium. Buttery. Luxe. None of those words mean anything you can check.\n\nThere is one number that does, and it is usually buried in a bullet list with no explanation: GSM. This page explains what it measures, what each point on the scale actually feels like to wear, which weight makes sense in this climate, and how the cotton we use is made. If you only read one section, read the one on UAE summers.",
    sections: [
      { h2: 'What the number actually changes', body: "GSM is grams per square metre — literally, what a square metre of the cloth weighs. It is not a quality score. A 280gsm shirt is not better than a 180gsm one; it is a different garment for a different purpose, and the number tells you which.\n\nWhat it changes is structure. A lightweight cloth drapes onto the body, follows every line underneath it and shows what you are wearing beneath. A heavyweight one holds its own shape and hangs away from you. That is the whole difference, and it is why weight determines how a shirt looks far more than the cut does.\n\nIt also predicts lifespan. There is simply more cotton in a heavier shirt, so there is more to lose before it goes thin, and the collar has more to hold on to before it stretches out — which is how most t-shirts visibly die, long before they wear through.\n\nOurs are heavyweight cotton, chosen to hang rather than cling." },
      { h2: 'Which weight for a UAE summer', body: "The honest answer is that no cotton t-shirt is a hot-weather technical garment, and any brand telling you their heavyweight tee is cooling is selling you something.\n\nWhat actually governs how a cotton shirt wears in 45°C is not the weight on the label but how much of it is touching you. Cotton moves heat away from skin by absorbing moisture; it does that whatever it weighs. What changes is airflow. Cloth held slightly off the skin lets air move underneath it. Cloth pulled taut against the skin does not.\n\nSo the useful guidance is the opposite of what people assume. If you are choosing for peak summer, the looser cut matters more than the lighter cloth. Our Oversized fit is the same cotton as the Regular, cut 3.5″ wider through the chest at M with the shoulder seam dropped below the natural shoulder point — which means the fabric sits away from you rather than against you. That gap is doing more work than fifty grams either way would.\n\nThe rest is ordinary sense: light colours reflect more than dark ones, and a shirt you wear in the evening at Al Quaa is a different problem from one you wear at noon in August. We would rather say that plainly than claim a fabric property we cannot demonstrate." },
      { h2: 'Standard versus heavyweight: what the extra weight buys', body: "This is the comparison worth understanding, because 180gsm is what you are almost certainly wearing now and a heavyweight cloth is what most people mean when they say a shirt feels expensive.\n\nAt 180gsm the cloth is thin enough to follow the body. In strong light you can often see the outline of what is underneath, and the shoulder seams show through. It is comfortable immediately and it stays that way, but it has little structure — the shape you get is your shape, not the garment's.\n\nAt the heavyweight end the cloth has enough body to stand slightly away from you. The hem hangs straight instead of clinging, the sleeve holds a line rather than collapsing, and nothing reads through it. It is a more substantial thing to put on, which some people love and some people do not, and that is a preference rather than a fact.\n\nThe durability difference is not a preference. A heavyweight cloth carries a good deal more cotton per square metre, and it shows up in how long the shirt keeps its shape rather than in how it feels on day one. That is the trade you are making, and it is the reason we made it." },
      { h2: 'Weight is only half the story', body: "Two shirts at the same GSM can feel completely different, which is why weight alone is not enough to judge a garment by.\n\nHow the yarn is made matters. Ours is combed, ring-spun cotton. Combing strips the shorter fibres out before spinning and ring-spinning twists what remains into a finer, smoother yarn — so the same weight of cloth comes out denser and smoother rather than fuzzy. It is the difference between a heavyweight shirt that feels considered and one that just feels thick.\n\nHow it is knitted matters too. The tees are a jersey knit. The Sahra Polo is piqué, a different structure entirely: a fine waffle formed by how the yarn interlocks, which is what gives a polo its particular hand and lets a collar hold its shape instead of curling.\n\nAnd whether the cotton was pre-shrunk before cutting matters, because otherwise the number on the label describes a shirt you will not own after the first wash. Ours is." },
      { h2: 'Why 100% cotton, combed and ring-spun', body: "We use 100% cotton with no polyester in the blend. A poly-cotton shirt is cheaper to make and holds a print slightly longer, but it traps heat — which is the wrong trade in the Gulf. Cotton is fully breathable, which is not optional in this climate, and it takes direct-to-garment ink better than a blend, giving a sharper print.\n\nThe cotton is combed and ring-spun, and we describe it as exactly that. Combing removes the short fibres before spinning; ring-spinning twists the long ones that remain into a finer, smoother, stronger yarn. That is what makes a heavyweight cloth feel dense and considered rather than merely thick — and it is a description of the yarn we actually buy, not a label we cannot substantiate." },
      { h2: 'Ribbed collar, taped seams', body: "The collar is a ribbed crew neck. Ribbing is knitted with more elasticity than the body fabric, so the neckline returns to shape instead of stretching out and going wavy — which is how most t-shirts visibly die.\n\nThe collar and shoulder seams are taped: a strip of fabric bound over the seam on the inside. It stops the shoulders from twisting over time and takes the strain off the stitching. It is a small manufacturing cost that shows up years later." },
      { h2: 'DTG printing versus embroidery', body: "Two of our designs carry a printed graphic. DTG sprays ink into the fibres rather than laying a film on top, so the graphic stays soft, the fabric keeps breathing, and there is no plastic panel across your back. It flexes with the cotton and is far less prone to cracking than a thick plastisol print. On both of those designs the logo itself is embroidered — so a single shirt carries two techniques, ink and thread.\n\nThe Empty Quarter design goes further and is embroidered throughout, with no print at all — thread stitched into the cloth, tonal against the fabric. Embroidery has a raised texture you can feel, catches light differently through the day, and tends to hold its colour better than a print over time. The polo is embroidered too." },
      { h2: 'How to make it last', body: "Wash cold and inside out. Heat is what fades a print fastest, and washing inside out protects both print and embroidery from abrasion.\n\nHang to dry rather than tumble drying — tumble drying is the main cause of both shrinkage and cracking. Skip fabric softener; it coats the fibres and dulls the finish. Do not iron directly onto a print." },
      { h2: 'Where it is made', body: "Our fabric is sourced from Pakistan, one of the world's major cotton-producing countries. The designs are created here in the UAE. We say designed in the UAE rather than made in the UAE, because that is the accurate description." }
    ],
    faqs: [
      ['What is GSM on a t-shirt?', 'GSM is grams per square metre — what a square metre of the fabric weighs. It is a measure of weight, not of quality. Roughly: 150gsm is promotional and fast-fashion weight, 180gsm is the high-street standard, 220–240gsm is heavyweight, and 280gsm is approaching sweatshirt territory. The number tells you how much structure a shirt has and how long it will hold its shape. Our t-shirts are heavyweight cotton jersey and the Sahra Polo is cotton piqué.'],
      ['Is a heavyweight tee too hot for the UAE?', 'It is a heavyweight tee, so it is more substantial than a thin fast-fashion shirt. But weight is not what governs how a cotton shirt wears in the heat — airflow is. Cloth held slightly off the skin lets air move underneath it; cloth pulled taut against the skin does not. So for peak summer the looser cut matters more than the lighter cloth, and our Oversized fit sits further off the body than the Regular. It is 100% cotton with no polyester in it, because a poly blend traps heat. No cotton t-shirt is a technical hot-weather garment, and we would rather say that than claim otherwise.'],
      ['What is the difference between 180gsm and 240gsm?', 'About a third more cotton, and it shows up in structure and lifespan rather than on day one. At 180gsm — the high-street default — the cloth follows the body, and in strong light you can often see what is underneath. At the heavyweight end it stands slightly away from you, the hem hangs straight instead of clinging, and the collar has enough material to keep its shape rather than going wavy. Neither is better in the abstract; 180gsm is lighter to wear and 240gsm lasts considerably longer.'],
      ['Does a higher GSM shrink more?', 'Not by itself. Shrinkage is determined by whether the cotton was pre-shrunk before cutting and by how you wash it, not by how much the fabric weighs. Our cotton is pre-shrunk before cutting, so you should see very little movement. What does cause shrinkage, at any weight, is a hot wash and a tumble dryer — heat is what makes untreated cotton fibres contract. Wash cold and hang dry and weight becomes irrelevant to the question.'],
      ['Will the print crack?', 'DTG ink bonds into the cotton rather than sitting on top as a thick layer, so it flexes with the fabric and is far less prone to cracking than a thick plastisol print. Washing cold and hanging to dry rather than tumble drying is what makes the difference long term.'],
      ['Will it shrink?', 'The fabric is pre-washed to minimise shrinkage. Wash cold, hang dry, and you should see very little movement. Hot washes and tumble dryers cause shrinkage.'],
      ['Is the cotton certified?', 'It is 100% combed ring-spun cotton, with no polyester. We do not hold a fibre certification such as GOTS and we will not imply one — if that changes, it will be stated here with the certificate number.']
    ]
  },
  {
    slug: 'size-guide', emoji: '▱', cat: 'Coast',
    /* 27 Oct 2026 (Faheem): Sahel has its own charts; the page says plainly that the two lines size differently */
    h1: 'Size guide: Founding Edition, Sahel and Sahra Trail',   /* r167 (audit round 2): the page has the Trail charts too */
    title: 'Size Guide: T-Shirts, Hoodies & Sahra Trail | Sahra & Beyond',
    desc: 'Flat-lay measurements for Sahra & Beyond tees and hoodies. The Founding Edition and Sahel are cut differently, so each has its own chart, in inches and centimetres.',
    /* r170 (29 Nov 2026, text panel; Faheem: the line difference only here, not on product pages): two short paragraphs */
    intro: "Every figure is the garment measured flat, in inches and centimetres. Use the size finder, or lay a tee you already like flat and match it to the chart for your piece. Exchanges are free in the UAE.\n\nSahel runs larger than the Founding Edition: a Sahel Relaxed S is 22″ across the chest, a Founding Edition Regular S is 19″. Go by the measurement rather than the letter.",
    sizeTable: true,
    sections: [
      { h2: 'Regular or oversized?', body: "Regular is a classic straight cut with the shoulder seam at your natural shoulder, and it layers cleanly under a shacket or jacket. Check your size in the chart before you order: measure a shirt you like flat, pit to pit, and match the number.\n\nOversized is a deliberately wider cut with a dropped shoulder and more room through the body. It is designed to be worn on its own rather than layered. The oversized cut already adds width, so compare the chart rather than going by the letter." },
      { h2: 'How to find your size without guessing', body: "The most reliable method is to measure a t-shirt you already own and like the fit of.\n\nLay it flat on a table and smooth out the wrinkles. Measure the chest straight across, from one armpit seam to the other — that is the flat chest measurement, and it is the number to compare against the tables above. Then measure the length from the highest point of the shoulder straight down to the hem.\n\nMatch those two numbers to the closest size in the table. If you fall between two sizes, go up for the Regular fit and down for the Oversized." },
      { h2: 'If you order the wrong size', body: "Returns and size exchanges within the UAE are free within 30 days of delivery, subject to stock, as long as the piece is unworn, unwashed and still has its tags. Email hello@sahraandbeyond.ae with your order number and we will arrange it.\n\nIf you would rather get it right first time, email us before you order and we will talk you through it." }
    ],
    faqs: [
      ['Are these unisex?', 'The t-shirts are: every tee is cut unisex, S to XL, with no separate men\'s or women\'s version. The polo is a men\'s cut. Because the tables above give the garment measured flat rather than a body size, measure a t-shirt you already like the fit of and match the numbers. Both fits are the same garment for everyone; the chart decides the letter.'],
      ['How do I measure my t-shirt size?', 'Lay a t-shirt you already own flat, measure straight across from armpit seam to armpit seam for the flat chest measurement, then from the top of the shoulder down to the hem for length. Compare both to the tables above.'],
      ['How do I pick my size?', 'Use the chart for the line you are buying, Founding Edition or Sahel. Measure a t-shirt you already like flat, armpit to armpit, and pick the size with the closest number. The oversized cut already adds width and a dropped shoulder, so compare the numbers rather than the letter.'],
      ['Are exchanges free?', 'Yes, within the UAE, within 30 days of delivery and subject to stock, as long as the item is unworn, unwashed and still has tags.']
    ]
  },
  {
    /* r199 (21 Dec 2026, SEO plan; Faheem: "Add it in r199"). Saudi Arabia gave 3,112 search impressions and 4 clicks in three
       months to 8 Dec and nothing on the site spoke to GCC buyers. Terms exactly as policies.html and delivery-block.js. */
    slug: 'gcc-delivery', ogImage: 'uploads/og/home.jpg', emoji: '\u2708', cat: 'Dunes',
    lede: 'Saudi Arabia, Qatar, Oman, Kuwait and Bahrain \u00b7 3 to 5 working days \u00b7 free over AED 229',
    h1: 'Delivery Across the GCC',
    title: 'T-Shirt & Hoodie Delivery to Saudi Arabia, Qatar & the GCC',
    desc: 'We deliver t-shirts, polos and hoodies from the UAE to Saudi Arabia, Qatar, Oman, Kuwait and Bahrain in 3 to 5 working days. AED 50, free over AED 229.',
    intro: "Every Sahra & Beyond piece ships to the GCC: Saudi Arabia, Qatar, Oman, Kuwait and Bahrain.\n\nDelivery takes 3 to 5 working days and costs AED 50. It is free on orders over AED 229, which is any polo or hoodie on its own, or two tees.\n\nDuties, if any, are payable on arrival. You can pay by Apple Pay, Google Pay or card. Tabby is for UAE orders only, and there is no cash on delivery.\n\nReturns are accepted within 30 days, unworn and with tags. Outside the UAE you cover the return postage, and refunds are issued within 5 to 7 working days of the return arriving.",
    sections: [
      { h2: 'What we send', body: "Tees, polos and hoodies, most drawn from real places in the UAE, from the Liwa dunes to the reef at Al Aqah, and Sahra Trail running wear. Every piece is designed in the UAE and made in Pakistan, and every order comes with the Sahra Tote free, or the Trailhead Bag when it includes Sahra Trail." },
      { h2: 'Sizes', body: "Each piece has its own size chart and a size finder on its page. The tees are cut unisex in S to XL, in Regular and Oversized fits." },
      { h2: 'Sending a gift', body: "Tick \u201cThis is a gift\u201d in your bag to write a message and leave the prices off the order. Allow 3 to 5 working days for the GCC." }
    ],
    foldsTitle: 'More about GCC orders',
    related: [['/shop/', 'The whole shop', 'Tees, polos, hoodies and Sahra Trail'], ['/gifts/', 'Gifts from the UAE', 'Leaving gifts and visitors'], ['/size-guide/', 'Size guide', 'Every chart and the size finder']],
    faqs: [
      ['Do you deliver t-shirts to Saudi Arabia?', 'Yes. Delivery to Saudi Arabia takes 3 to 5 working days and costs AED 50, free on orders over AED 229. Duties, if any, are payable on arrival.'],
      ['How long does delivery to Qatar, Oman, Kuwait or Bahrain take?', 'From 3 to 5 working days, at AED 50, free on orders over AED 229.'],
      ['Can I pay with Tabby or cash on delivery?', 'Tabby is for UAE orders only, and we do not offer cash on delivery. GCC orders are paid by Apple Pay, Google Pay or card.'],
      ['Can I return an order from the GCC?', 'Yes, within 30 days, unworn and with tags. Outside the UAE you cover the return postage. Refunds are issued within 5 to 7 working days of the return arriving.']
    ]
  },
];


const CATEGORIES = [
  /* Themed collections (Faheem, 23 Sep). Search Console showed 5 clothing
     queries out of 361 in three months: people search by what is ON the shirt
     ("mountain t-shirt", "desert tee", "galaxy shirt"), and a collection page
     is what Google ranks for a generic search like that, ahead of any single
     product. pick() filters by design rather than by the single-valued
     category, so the same tee can sit in its fit page AND its theme page. */
  { slug:'mountain-t-shirts', cat:'theme-mountain', emoji:'▲', catBg:'Mountains',
    places: ['hajar-mountains', 'wadi-naqab', 'jebel-jais', 'jabal-yanas', 'wadi-showka', 'hatta'],
    pick: p => /^hajar-mountains-/.test(p.id),
    h1:'Mountain T-Shirts',
    title:'Mountain T-Shirts & Graphic Tees — Hajar Mountains, UAE',
    desc:'Mountain t-shirts drawn from the Hajar range in the UAE: the peaks in contour lines on the front, red rock printed across the back. Cotton, two fits.',
    intro:"Most mountain t-shirts carry a peak that could be anywhere — a stock silhouette with a slogan underneath. Ours has one range on it, and it is this country's: the Hajar Mountains, which run through the northern Emirates and on into Oman.\n\nThe design takes the language of a topographic map literally. The peaks on the front are reduced to contour lines; the red rock itself is printed across the back, with the coordinates beneath it. It is inspired by Wadi Naqab, a seasonal wadi high in the Hajar below Jebel Yanas, in Ras Al Khaimah.\n\nOne design, two cuts: a straight Regular and a true drop-shoulder Oversized.",
    sections: [
      { h2: 'Printed, and where', body: "The mountain graphic is printed direct to garment: the ink goes into the cotton rather than sitting on top of it as a film, so it stays soft and the fabric keeps breathing. The small mark above it is embroidered." },
      { h2: 'The cloth and the fit', body: "combed ring-spun cotton, in Grey (Flint Gray), cut unisex in S to XL.\n\nRegular is a straight cut with a set shoulder. Oversized has a true dropped shoulder, the seam sitting 2–3″ below your natural shoulder, so the width reads as a shape rather than a bigger shirt. Check your size in the chart before you order." }
    ],
    faqs: [
      { q:'Is this a hiking shirt?', a:'No, and we would rather say so. It is a heavyweight cotton t-shirt, not a technical garment — it will not wick sweat the way a synthetic hiking shirt does. It is made for the drive out, the evening at camp and everywhere after. For the climb itself, the Sahra Trail Tee is our tee for running and the trail.' },
      { q:'Which mountains are on it?', a:'The Hajar Mountains, the range that runs through the northern Emirates and into Oman. The design is inspired by Wadi Naqab, below Jebel Yanas in Ras Al Khaimah.' },
      { q:'How much is it, and how fast is delivery?', a:'AED 199, in Regular or Oversized. In the UAE, delivery is free on orders over AED 100 and arrives the next working day when you order by 2 pm.' }
    ] },
  { slug:'desert-t-shirts', cat:'theme-desert', emoji:'◠', catBg:'Dunes',
    places: ['al-quaa-desert', 'liwa', 'moreeb-dune', 'empty-quarter', 'big-red', 'mleiha-desert'],
    pick: p => /^(empty-quarter|al-quaa-galaxy)-/.test(p.id),
    h1:'Desert T-Shirts',
    title:'Desert T-Shirts & Graphic Tees — Liwa and Al Quaa, UAE',
    desc:'Desert t-shirts from the UAE: an embroidered sun over the dunes of Liwa, and the Milky Way over Al Quaa. Cotton, in Regular and Oversized fits.',
    intro:"Two of our designs come from the desert, and they come from opposite ends of the same day.\n\nThe Empty Quarter tee is the evening: a tonal sun setting over the dune ridges of Liwa, on the northern edge of the Rub' al Khali. It is embroidered rather than printed — thread laid into the cloth, sand on sand.\n\nThe Al Quaa Galaxy tee is the night that follows: the Milky Way as it rises over Al Quaa, one of the darkest accessible skies in the Emirates, printed across the back with a small embroidered mark on the chest.\n\nBoth come in a straight Regular and a true drop-shoulder Oversized.",
    sections: [
      { h2: 'Embroidered or printed', body: "The two desert designs are made differently, on purpose. The Empty Quarter is embroidered throughout, with no print anywhere on it. The Al Quaa Galaxy is printed direct to garment across the back — the ink goes into the cotton rather than sitting on top — with the mark on the chest embroidered." },
      { h2: 'The cloth and the fit', body: "combed ring-spun cotton, cut unisex in S to XL.\n\nRegular is a straight cut with a set shoulder. Oversized has a true dropped shoulder, the seam sitting 2–3″ below your natural shoulder. Check your size in the chart before you order." }
    ],
    faqs: [
      { q:'Are these made for the desert heat?', a:'They are cotton — heavier than a standard t-shirt, and not a technical garment. In the heat, fit matters more than weight: cloth held slightly off the skin moves more air, which is where the Oversized cut helps. Most people wear them for the drive out and the evening, once it cools.' },
      { q:'Where are Liwa and Al Quaa?', a:"Both are in Abu Dhabi. Liwa sits on the northern edge of the Empty Quarter, the largest continuous sand desert in the world; Al Quaa is inland in the south-east, far from city light." },
      { q:'How much are they, and how fast is delivery?', a:'AED 199 each, in Regular or Oversized. In the UAE, delivery is free on orders over AED 100 and arrives the next working day when you order by 2 pm.' }
    ] },
  { slug:'t-shirts/regular', cat:'regular-tees', emoji:'▭', catBg:'Dunes',
    h1:'Regular Fit T-Shirts',
    title:'Regular Fit T-Shirts — UAE Designs | Sahra & Beyond',
    newList: () => require('./preorder-page.js').pickNew(p => p.line === 'sahel' && p.fit === 'Regular'),
    desc:'Regular fit t-shirts: a straight cut with a set shoulder, in cotton with original UAE designs, sizes S to XL. Free UAE delivery over AED 100.',
    intro:"Regular is the fit to take if you layer. It sits on the shoulder and falls straight rather than hanging off it, with a 2″ chest step per size above M. Check the Founding Edition size chart before you order (Sahel tees have their own).\n\nEvery design in the collection comes in this fit, cut unisex, in sizes S to XL. Same combed ring-spun cotton, same ribbed collar and taped seams as the oversized cut; the difference is entirely in the silhouette.",
    sections: [{"h2": "A straight cut, measured rather than felt", "body": "Letters mean different things at different brands, so go by the numbers. The Regular fit follows classic US/international grading: the shoulder seam sits at your natural shoulder point rather than dropped below it, and the body skims rather than hanging.\n\nMeasured flat, pit to pit: S is 19″, M is 20″, L is 22″ and XL is 24″ — a 2″ step per size above M. Those are garment measurements taken flat, not body measurements, and they come straight from the graded specification our manufacturer produced against. Every measurement holds a tolerance of ±0.5″; anything outside it is rejected at QC before it ships.\n\nThat precision is the point. If you know the flat chest measurement of a shirt you already like, you know your size here without guessing what a given brand means by Regular."}, {"h2": "How to use the measurements", "body": "Take a t-shirt you already own and wear happily. Lay it flat, smooth out the creases, and measure straight across from armhole seam to armhole seam, about an inch below the armhole. That single number is directly comparable to ours — do not double it. Our chart is flat garment measurements throughout, so 20″ on your shirt means our M.\n\nThe step is fixed and known: 2″ per size above M. If your measurement lands between two sizes, the ±0.5″ tolerance gives some room either way. Take the smaller size for a closer fit through the chest and shoulders, the larger for more ease.\n\nThe cut is unisex, S to XL. There is no separate men's or women's grade, and we do not produce an XXL — so the chart above is the whole range, not a subset of it."}, {"h2": "What the construction is doing", "body": "Every Regular tee is combed, ring-spun cotton. Combing removes the shorter fibres before spinning, which is what gives the cloth its smooth, dense hand instead of a looser, hairier surface.\n\nFrom there the details are about longevity rather than decoration. The shoulders carry woven shoulder taping — not cotton tape — which stops the seam stretching out under the weight of the garment over time. Seams are double-stitched. The body is side-seamed, built from front and back panels joined at the sides rather than a single tube, which holds its shape far better through repeated washing.\n\nThe cotton is pre-shrunk before cutting, so the fit you measure is close to the fit you keep. And the collar label is printed rather than woven, because a woven label against the back of the neck is a common source of irritation and we would rather you forget it is there."}, {"h2": "Layering", "body": "A true-to-size cut is a layering cut. Because the Regular fit follows the measurements rather than adding hidden room, it sits cleanly under an overshirt or light knit without bulking the silhouette — a base layer that disappears rather than competing with what is over it.\n\nIt works alone too. The heavyweight cotton has enough substance to stand on its own through the warmer months without clinging or showing every seam beneath an open shirt.\n\nAnd because the grading is fixed and published, building a wardrobe from a few pieces stays simple. Your size in one Sahra & Beyond Regular tee is your size in all of them, and in the polo, which is graded to the same specification."}],
    faqs: [{"q": "How do I choose my Regular size?", "a": "Use the chart. Measured flat, pit to pit, M is 20″, L is 22″ and XL is 24″, with the shoulder seam at your natural shoulder point. Measure a shirt you like and match the number. Tolerance is ±0.5″."}, {"q": "How do I measure myself for the right size?", "a": "Do not measure yourself — measure a shirt. Lay a t-shirt you already like flat and measure straight across from armhole seam to armhole seam, an inch below the armhole. Compare that number directly to our chart. Our figures are flat garment measurements, so there is no doubling involved."}, {"q": "My measurement falls between two sizes.", "a": "There is a ±0.5″ tolerance on every measurement, so you have some latitude. Take the smaller size to sit closer to the body, the larger for more ease through the chest. The shoulder seam position does not change between sizes."}, {"q": "What does the fabric feel like?", "a": "Dense and smooth rather than thin. It is combed, ring-spun cotton — combing strips out the shorter fibres before spinning, which is what produces that hand. Enough weight to hold its shape through a day without feeling heavy."}, {"q": "Will it shrink?", "a": "The cotton is pre-shrunk before cutting, so you should not see meaningful shrinkage. A cool wash and air drying will keep both the fabric and the shape at their best."}, {"q": "What are delivery and returns?", "a": "UAE: next-working-day delivery to all seven emirates for orders placed by 2 pm, free on orders over AED 100 and AED 15 below that. GCC: 3–5 working days, free over AED 229. Worldwide: 7–14 working days. Returns and size exchanges are accepted for 30 days, unworn with tags attached — free within the UAE; international customers cover return shipping."}] },
  { slug:'t-shirts/oversized', related: [["/christmas-gifts/", "New Year gifts", "For him, for her, for the office"], ["/gifts/", "Gifts from the UAE", "For leaving gifts and visitors"], ["/matching-t-shirts/", "Matching t-shirts", "Any two for AED 359"]], cat:'oversized-tees', emoji:'▯', catBg:'Camping',
    h1:'Oversized T-Shirts in Dubai & the UAE',
    title:'Oversized & Baggy T-Shirts in the UAE: Drop-Shoulder Tees',   /* 24 Nov 2026 (Faheem, search): retitled for the searches Search Console shows us on page 2 or 3 for. r185 (8 Dec): + baggy, boxy ("baggy tshirt" at #38) */
    desc:'Oversized, baggy and boxy drop-shoulder tees in cotton, S–XL, from AED 139. Any two AED 199 tees for AED 359. Free UAE delivery over AED 100.',
    newList: () => require('./preorder-page.js').pickNew(p => require('./preorder-page.js').isTee(p) && (p.fit === 'Super Oversized' || p.fit === 'Oversized'), true), newFits: ['Oversized', 'Super Oversized'],   /* r221 fixes: one card per design, with these two fits. 31 Oct 2026: Sahel's Super Oversized tees are listed here; 14 Nov 2026: and its Oversized tees, back on the original Oversized chart */
    intro:"Oversized, baggy, boxy: whatever you call it, this is a true oversized cut, not a size up. The shoulder seam is deliberately dropped 2–3″ below your natural shoulder point and the body is cut wider, so the shape reads as a silhouette rather than a big t-shirt.\n\nCut unisex, S to XL. Take your normal size for the intended fit; size down only if you want it slightly loose. Designed to be worn on its own — a fitted jacket fights the drop shoulder. Sizes S to XL.\n\nIt wears the way streetwear does, with straight or wide trousers and clean trainers, and the cotton is heavy enough that the drop shoulder holds its line instead of collapsing.",
    sections: [{"h2": "What a real drop shoulder is", "body": "There is a meaningful difference between an oversized cut and simply buying your usual size up, and it comes down to where the shoulder seam sits.\n\nIn the Regular fit that seam stays at your natural shoulder point at every size. Going up a size adds width through the chest, but the shoulder does not move — you get a roomier version of the same silhouette. A true drop shoulder is a different pattern, not a larger copy of the same one. On the Oversized fit the seam is set 2–3″ below the natural shoulder point, out over the arm.\n\nThat is what creates the shape. Not extra fabric hanging off a standard cut, but a garment drafted from the start to sit differently on the body. It is why sizing up in a Regular and taking the Oversized in your usual size produce genuinely different results, even at a similar chest measurement."}, {"h2": "Width, not length", "body": "At M the Oversized measures 23.5″ across the chest against 20″ for the Regular — 3.5″ more at the same letter, measured flat, pit to pit. That difference is doing the work people often credit to length. The Oversized tee is not dramatically longer; it is wider, and width combined with the dropped seam is what builds the silhouette.\n\nThe full range, flat: S is 22.5″, M is 23.5″, L is 25″ and XL is 26.5″. Note that the step differs from the Regular fit — 1.5″ per size above M here, against 2″ there — so the two charts are not interchangeable and the gap between the fits narrows slightly as the sizes go up. Tolerance is ±0.5″ on every measurement.\n\nThe effect is a garment that sits away from the chest and shoulders rather than skimming them, with the sleeve opening set further along the arm."}, {"h2": "Why a looser cut wears cooler", "body": "In UAE heat, how cloth sits against skin matters as much as the cloth itself. The extra width through the chest and shoulders means the cotton is not pulled taut against the body — there is room for air to move between fabric and skin instead of the shirt sitting flush.\n\nThis is a function of the cut, not of anything special about the fabric. It is the same combed, ring-spun cotton used across the Regular fit and the polo, simply draped more loosely because of the drop shoulder and the wider chest. A looser garment also moves more independently of the body as you do, which is part of why an oversized silhouette tends to feel less close over a long day outdoors.\n\nA practical reason to choose the cut, alongside the look of it."}, {"h2": "Choosing your size", "body": "Because this fit is built on width rather than length, sizing comes down to how much room you want through the chest and shoulders rather than how tall you are.\n\nMeasure an oversized piece you already like the fit of: lay it flat and measure straight across from armhole seam to armhole seam, an inch below the armhole. Compare that number directly to ours — S 22.5″, M 23.5″, L 25″, XL 26.5″. These are flat garment measurements, so there is no doubling involved.\n\nDo not assume your Regular fit letter carries across. The Oversized is a different pattern with a different grading step, so it is worth checking the number rather than defaulting to habit. Between two sizes, the smaller gives a defined drop shoulder and the larger pushes the silhouette looser still. The range is S to XL, unisex; we do not produce an XXL."}],
    faqs: [{"q": "Are these baggy t-shirts?", "a": "Roomy rather than sloppy. The Oversized has a dropped shoulder and a wider body, and the Super Oversized is our roomiest cut, for the baggier look. Each piece has its own size chart and a size finder that works from your height and weight."}, {"q": "How do I choose a size in the Oversized fit?", "a": "Compare flat chest measurements rather than assuming your usual letter carries across — this is a different pattern from the Regular, not the same shirt made larger. Measured flat, pit to pit: S 22.5″, M 23.5″, L 25″, XL 26.5″."}, {"q": "What is the difference between this and sizing up in the Regular fit?", "a": "Sizing up in the Regular adds chest width but keeps the shoulder seam at your natural shoulder point — a roomier version of the same silhouette. The Oversized sets that seam 2–3″ below it, on a pattern drafted for a drop shoulder. At M it is also 3.5″ wider in the chest. The two are not interchangeable."}, {"q": "Do the two fits use the same size steps?", "a": "No. Above M the Regular fit steps 2″ per size and the Oversized steps 1.5″, so the difference between the fits narrows slightly at the larger end. Read whichever chart applies to the fit you are buying."}, {"q": "Is the fabric different from the Regular tee?", "a": "No. Both are combed, ring-spun cotton with the same double-stitched seams and woven shoulder taping. The difference is entirely in the pattern — a wider chest and a dropped shoulder seam."}, {"q": "Does it need different care?", "a": "No. The cotton is pre-shrunk before cutting, so shrinkage should be minimal. A cool wash and air drying keeps the shape and the fabric at their best."}, {"q": "What are delivery and returns?", "a": "Next-working-day delivery UAE-wide for orders placed by 2 pm, free on orders over AED 100 and AED 15 below that. GCC in 3–5 working days, free over AED 229; worldwide in 7–14. Returns and size exchanges accepted for 30 days, unworn with tags on — free within the UAE, return postage on international orders is on the customer."}] },
  { slug:'polos', related: [["/christmas-gifts/", "New Year gifts", "For him, for her, for the office"], ["/gifts/", "Gifts from the UAE", "For leaving gifts and visitors"], ["/embroidered-t-shirts/", "Embroidered t-shirts", "Tees and polos, stitched"]], cat:'polos', emoji:'✦', catBg:'Dunes',
    h1:'Polo Shirts in Dubai & the UAE',
    title:'UAE Polo Shirts in Dubai: Embroidered Piqué Polos',   /* 24 Nov 2026 (Faheem, search): retitled for the searches Search Console shows us on page 2 or 3 for */
    desc:'Two embroidered polos designed in the UAE: the Sahra Polo in sand piqué and the Sahel Polo in black mercerised piqué. AED 229, free UAE delivery over AED 100.',
    shopText: 'Shop the Sahra Polo',
    newList: () => require('./preorder-page.js').pickNew(p => p.handle === 'the-sahel-polo'), newHeading: 'The Sahel Polo',
    intro:"Two polos, both embroidered rather than printed, both in sizes S to XL, both AED 229.\n\nThe Sahra Polo, from the Founding Edition, is sand-coloured cotton piqué, a different knit from the tees, and it shows in how the collar stands after a season rather than curling. It is sized to the same specification as the Regular fit tees.\n\nThe Sahel Polo, from Sahel, the Coast Edition, is black mercerised piqué with antique-gold tipping on the collar and cuffs and our mark in antique-gold thread on the left chest. It is in stock and ships the next working day. It has the same sizes as the Sahel Relaxed tee, S to XL.",
    sections: [{"h2": "What piqué actually does", "body": "The Sahra Polo is piqué, not the jersey we use for the tees. Piqué is a knit structure rather than a heavier version of the same cloth — the fine waffle texture comes from the way the yarn interlocks, not from anything applied afterwards. That structure is what gives a polo its particular hand: more body than a jersey tee, a little give across the chest, and a surface that sits away from the skin rather than clinging to it.\n\nThe knit holds a collar shape rather than curling after a season. Underneath the knit the construction is the same as the tees — woven shoulder taping rather than cotton tape, double-stitched seams, side seams rather than a single tube of fabric, and cotton pre-shrunk before it reaches the cutting table."}, {"h2": "Embroidered, not printed", "body": "The logo on the chest is embroidered. Thread built into the cloth has texture you can feel and won't crack or peel the way a print can. On a garment worn as often as a polo, that is the whole argument: the mark is meant to keep reading cleanly long after the fabric has softened.\n\nThe back is left plain. Not every piece in the range is decorated the same way — two of the tees carry a DTG graphic across the back and an embroidered logo at the front, while the Empty Quarter tee and this polo are embroidered at the front and plain behind. The technique follows the design rather than a house rule.\n\nThe collar label is a separate decision. Labels across the whole range are printed, never woven, because a woven label sitting against the back of the neck irritates skin over a full day. On a collared piece that sits higher and closer, it matters more than anywhere else."}, {"h2": "How the Sahra Polo fits", "body": "The Sahra Polo is graded to the same specification as the Regular fit tees, so if you know your size in one you know it in the other. The shoulder seam sits at the natural shoulder point, and the polo has a set-in sleeve with no drop shoulder — the oversized chart does not apply to it.\n\nMeasured flat, pit to pit: S is 19″, M is 20″, L is 22″ and XL is 24″. Every measurement carries a tolerance of ±0.5″, and anything outside that is rejected at QC rather than shipped.\n\nIt is a men's cut, and the range runs S to XL only — we do not produce an XXL. Choose by the chest measurement rather than by the letter you usually reach for."}, {"h2": "Looking after it", "body": "A piqué knit rewards a little care, mostly for the embroidery rather than the cloth. Turn it inside out before washing: that protects the stitching at the chest and stops the piqué texture flattening against everything else in the drum. Beyond that, treat it as any combed cotton piece — a cool, gentle wash is kinder to both the colour and the knit than a hot one.\n\nBecause the cotton is pre-shrunk before cutting, it should not pull in on itself after the first wash the way untreated cotton does. The double-stitched seams and woven shoulder taping are there to hold shape over repeated washing, and a printed collar label is soft and has no tag to scratch.\n\nAir drying keeps it looking right for longest. The construction is built for ordinary use, though — this is a polo meant to be worn, not preserved."}],
    faqs: [{"q": "How is the Sahra Polo different from the t-shirts?", "a": "It is piqué rather than jersey. The difference is structure as much as weight: piqué has a textured surface and holds its shape, jersey is smoother and softer against the skin. Both start from the same combed, ring-spun cotton."}, {"q": "What size Sahra Polo should I order?", "a": "The Sahra Polo is graded to the same specification as the Regular fit tees, S to XL. Measured flat, pit to pit, M is 20″ and L is 22″. If you already own a Sahra & Beyond Regular tee, take the same size."}, {"q": "How do I measure to find my size?", "a": "Take a polo or t-shirt you already own and like the fit of, lay it flat, and measure straight across from armhole seam to armhole seam, an inch below the armhole. Compare that number directly to ours — do not double it. Our figures are flat garment measurements, not body measurements."}, {"q": "I am between two sizes. Which should I take?", "a": "Every measurement carries a ±0.5″ tolerance, so there is a little room either way. Take the smaller size for a closer fit through the chest, the larger one if you prefer more ease. The shoulder seam sits at the natural shoulder point in both."}, {"q": "Is the logo embroidered or printed?", "a": "Embroidered. The collar label is the deliberate exception — that is printed, because a woven label against the back of the neck irritates skin."}, {"q": "How should I wash it?", "a": "Inside out, cool and gentle, to protect the embroidery and the piqué texture. The cotton is pre-shrunk before cutting, so you should not see meaningful shrinkage. Air drying keeps it at its best."}, {"q": "What about The Sahel Polo?", "a": "The Sahel Polo is black mercerised piqué with antique-gold tipping on the collar and cuffs and our mark in antique-gold thread on the left chest, AED 229. It is in stock and ships the next working day. There is no size chart for it yet: message us before you order and we will help you choose."}] },
  /* r185 (8 Dec 2026, SEO audit; Faheem chose "Pages for apparel searches" and, on the keyword gaps, "Embroidered t-shirts" and
     "Matching tees, any 2 for AED 359"). Search Console had "hiking t-shirt uae" at #18 and "trek t-shirt uae" at #21.6 with no
     page aimed at them, and no page for embroidered or matching tees. Facts only from the product pages. */
  { slug:'hiking-t-shirts', cat:'regular-tees', emoji:'▲', catBg:'Mountains',
    pick: p => /^hajar-mountains/.test(p.id),
    newList: () => require('./preorder-page.js').pickNew(p => p.handle === 'sahra-trail-tee'), newHeading: 'Sahra Trail: for the climb',   /* r185 review: tees only on a t-shirt page; the short and the Kit are named in the copy */
    h1:'Hiking T-Shirts in the UAE',
    title:'Hiking T-Shirts in the UAE: Trail Tees for Hajar Hikes',
    desc:'Hiking t-shirts for UAE trails: the Sahra Trail Tee, a light stretch knit with mesh panels, and the cotton Hajar Mountains tee. From AED 139.',
    intro:"What to wear on a hike in the UAE depends on the route and the month. Most hiking here happens between October and April, and even then a climb in the sun gets warm.\n\nWe make two kinds of tee for it. The Sahra Trail Tee is our tee for running and the trail: 95% polyester and 5% elastane, a light, stretchy knit with raglan sleeves, mesh side panels, covered seams and a reflective mark under the collar. It is AED 139, in a men's cut, S to XL.\n\nThe Hajar Mountains tee is heavyweight cotton, with the peaks above Wadi Naqab in contour lines on the front and the red rock printed across the back, AED 199, cut unisex. It is the tee for a cool winter walk to a viewpoint, and for the drive home after the hike.",
    sections: [
      {"h2": "Synthetic or cotton on the trail", "body": "On a long or steep route a light synthetic knit is the better choice: it stays lighter as you sweat and stretches as you climb. That is what the Sahra Trail Tee is for.\n\nCotton is comfortable on a short walk in the cool months and feels better against the skin off the trail. That is the Hajar Mountains tee: drawn from the range you are walking in, and made to be worn for years."},
      {"h2": "For the hike, not just the photo", "body": "The Sahra Trail 2-in-1 Short has a hidden inner liner, a phone pocket bonded to the liner so your phone does not bounce, a zip pocket for keys and an internal drawcord. The Sahra Trail Kit is the tee and the short together for AED 279, AED 29 less than buying them apart, with a size chosen for each."},
      {"h2": "Where to hike", "body": "Our hiking guide covers trails in Ras Al Khaimah, Fujairah, Sharjah and Hatta, the season and the flash-flood rules. UAE hikes, by grade, gives the distance, climb, time and trailhead for eleven routes."}
    ],
    related: [["/hiking/", "Hiking in the UAE", "Trails, season and safety"], ["/trail/hikes/", "UAE hikes, by grade", "Eleven routes with distance and climb"], ["/activewear/", "Running clothes", "Running tops and shorts"], ["/mountain-t-shirts/", "Mountain t-shirts", "The Hajar range, drawn"]],
    faqs: [
      {"q": "What is the best t-shirt for hiking in the UAE?", "a": "For long or steep routes, a light synthetic knit. The Sahra Trail Tee is 95% polyester and 5% elastane with mesh side panels, AED 139. For a short walk in the cool months, cotton is comfortable too; the Hajar Mountains tee is AED 199."},
      {"q": "When is hiking season in the UAE?", "a": "October to April, early in the day. Summer is too hot for hiking in the mountains."},
      {"q": "What sizes are the hiking tees?", "a": "The Sahra Trail Tee is a men's cut in S to XL, with its own size chart. The Hajar Mountains tee is cut unisex in S to XL, in Regular and Oversized fits."},
      {"q": "Do you deliver across the UAE?", "a": "Yes. Orders placed by 2 pm on a working day arrive the next working day, free on orders over AED 100. Returns and size exchanges are free within 30 days in the UAE."}
    ]
  },
  { slug:'embroidered-t-shirts', cat:'regular-tees', emoji:'✦', catBg:'Dunes',
    pick: p => /^empty-quarter/.test(p.id) || p.id === 'sand-polo',
    newList: () => require('./preorder-page.js').pickNew(p => /^shams-tee/.test(p.handle) || p.handle === 'the-sahel-polo', true), newHeading: 'Embroidered, from Sahel',
    h1:'Embroidered T-Shirts in the UAE',
    title:'Embroidered T-Shirts in the UAE: Tees and Polos',
    desc:'Embroidered t-shirts and polos designed in the UAE: the Empty Quarter tee, the Shams Tee and two embroidered polos. From AED 139, free UAE delivery over AED 100.',
    intro:"Embroidery is stitched into the cloth rather than printed onto it, so it has texture, catches the light and lasts as long as the shirt.\n\nThese pieces are embroidered with no print at all. The Empty Quarter tee carries a tonal sun setting over the dunes of Liwa, stitched tone on tone on beige cotton, AED 199. The Shams Tee has our mark embroidered in sand thread on the left chest of a black cotton tee, AED 139. The Sahra Polo and the Sahel Polo are piqué polos with an embroidered mark, AED 229.",
    sections: [
      {"h2": "Embroidered, not printed", "body": "A print sits on the surface of the fabric. Embroidery is thread sewn through it, so the design has depth and will not crack or fade the way a print can.\n\nSome of our other designs combine the two: a print for the artwork and stitching for detail. The pieces on this page are embroidered only."},
      {"h2": "Caring for embroidery", "body": "Wash cold, inside out, on a gentle cycle, and hang to dry. Iron inside out if you need to, never directly on the stitching."}
    ],
    related: [["/polos/", "Polo shirts", "Two embroidered polos"], ["/desert-t-shirts/", "Desert t-shirts", "Liwa and Al Quaa"], ["/t-shirts/", "All t-shirts", "Every design and fit"]],
    places: ['liwa', 'empty-quarter'],
    faqs: [
      {"q": "Which of your t-shirts are embroidered?", "a": "The Empty Quarter tee and the Shams Tee are embroidered, with no print. The Sahra Polo and the Sahel Polo carry an embroidered mark."},
      {"q": "Will the embroidery last?", "a": "Yes. It is stitched through the cloth, so it does not crack or peel. Wash cold, inside out, and hang to dry."},
      {"q": "How much are they?", "a": "The Shams Tee is AED 139, the Empty Quarter tee AED 199 and the polos AED 229. Any two AED 199 tees are AED 359."},
      {"q": "What sizes?", "a": "The tees are cut unisex in S to XL. The polos are a men's cut, S to XL."}
    ]
  },
  { slug:'matching-t-shirts', cat:'regular-tees', emoji:'◇', catBg:'Coast',
    pick: p => p.garment === 'tee',
    newList: () => require('./preorder-page.js').pickNew(p => require('./preorder-page.js').isTee(p) && +p.price === 199, true), newHeading: 'Sahel tees, also in the offer',
    h1:'Matching T-Shirts: Any Two for AED 359',
    title:'Matching T-Shirts in the UAE: Any Two Tees for AED 359',
    desc:'Matching t-shirts for couples, friends and family: any two AED 199 tees for AED 359, mixed designs and sizes. Cut unisex, S to XL, designed in the UAE.',
    intro:"Any two of our AED 199 tees are AED 359 together. The price comes off in the bag on its own, with no code, and you can mix designs, fits and sizes.\n\nSo a matching pair can be the same design in two sizes, or two places that mean something to the two of you: the desert where you camped and the coast where you swam. Every tee is cut unisex, in sizes S to XL.",
    sections: [
      {"h2": "How the pair price works", "body": "Add any two AED 199 tees to your bag and the bag shows AED 359 for the pair. It works on the Founding Edition and the Sahel tees. The Shams Tee and the Sahra Trail Tee are AED 139 and are not part of it."},
      {"h2": "Pairs that go together", "body": "Same place, two fits: Regular for one, Oversized for the other.\n\nDesert and coast: Empty Quarter with the Al Aqah Reef Tee.\n\nMountain and sky: Hajar Mountains with Al Quaa Galaxy.\n\nTwo emirates: the Khor Fakkan Bay Tee from Sharjah with the Al Hamra Pearl Diver Tee from Ras Al Khaimah."},
      {"h2": "Sizes for two", "body": "The tees are cut unisex, so one size chart serves both of you. Each tee has its own chart and a size finder that works from height and weight. Returns and size exchanges are free within 30 days in the UAE."}
    ],
    related: [["/gifts/", "Gifts from the UAE", "For someone leaving or visiting"], ["/t-shirts/oversized/", "Oversized t-shirts", "Drop-shoulder tees"], ["/t-shirts/", "All t-shirts", "Every design and fit"]],
    faqs: [
      {"q": "Do you have matching t-shirts for couples?", "a": "Yes. Any two AED 199 tees are AED 359 together, and you can choose the same design in two sizes or two different places. The tees are cut unisex, S to XL."},
      {"q": "Do I need a code for the pair price?", "a": "No. Add any two AED 199 tees to your bag and the price comes off on its own."},
      {"q": "Which tees are in the offer?", "a": "Every AED 199 tee: the Founding Edition tees and the Sahel tees. The Shams Tee and the Sahra Trail Tee are AED 139 and are not part of it."},
      {"q": "Can I send them as a gift?", "a": "Yes. Tick 'This is a gift' in your bag to add a message and leave the prices off. Your order comes with a free Sahra Tote, or the Trailhead Bag if it includes Sahra Trail."}
    ]
  },
  /* r199 (21 Dec 2026, SEO plan "SEO plan: be found for every UAE place we wear"; Faheem: "when I search Dubai shirts or shirts
     inspired by Dubai or Sharjah or Abu Dhabi ... we're nowhere to be seen"). One page per emirate we have a piece from, so
     "Dubai t-shirt", "Abu Dhabi hoodie" and "Sharjah t-shirt" have a page to rank. Ajman and Umm Al Quwain get none until a
     piece comes from there. Facts only from the product stories (content/sahel-pieces.json, preorder-page.js). We serve Dubai;
     we never say we are based there. */
  { slug:'dubai', ogImage:'uploads/og/love-lake.jpg', lede:'Dubai-inspired designs from Al Qudra Lakes, Ras Al Khor and Dubai Creek at night, designed in the UAE', foldsTitle:'Gifts and delivery', emirate:'Dubai', cat:'theme-dubai', emoji:'◎', catBg:'Coast', crumb:true,
    places: ['love-lake', 'ras-al-khor', 'hatta', 'crescent-moon-lake', 'half-desert', 'desert-camping-lake-view'],
    placesH: 'Places in Dubai we have written about',
    pick: () => false,
    newList: () => require('./preorder-page.js').pickNew(p => /^(al-qudra-lakes-tee|ras-al-khor-hoodie|the-sahel-polo)/.test(p.handle), true), newHeading: 'Drawn from Dubai',
    h1:'Dubai T-Shirts & Hoodies', h1Whole:'T-Shirts',   /* r211 (30 Dec 2026, Faheem): at 360 px it broke as "DUBAI T-" / "SHIRTS" */
    title:'Dubai T-Shirts, Hoodies & Polos: Designs from Real Places',
    desc:'Dubai t-shirts, hoodies and a polo drawn from real places: the Al Qudra flamingos, Ras Al Khor and Dubai Creek at night. Next-day UAE delivery.',
    intro:"Most Dubai t-shirts show the same skyline. Ours come from the places people who live here actually go: the lakes in the desert south of the city, the wetland where the creek ends, and the creek itself after dark.\n\nThe Al Qudra Lakes Tee carries the far shore of the lakes at the end of the day, ghaf trees and the low sun, with the flamingos wading out into the light. AED 199, Oversized fit.\n\nThe Ras Al Khor Flamingo Hoodie has greater flamingos at dusk in the Ras Al Khor Wildlife Sanctuary, with the mangroves behind them, and one line of sand thread tracing the whole UAE coast above. AED 229, in Oversized and Super Oversized.\n\nThe Sahel Polo is cut from Dubai Creek at night, when the lights of the abras and dhows spill gold onto black water: black mercerised piqu\u00e9 with our mark in antique-gold thread. AED 229.",
    sections: [
      { h2: 'A Dubai gift that is not a souvenir', body: "A skyline t-shirt says you passed through. A shirt drawn from Al Qudra or Ras Al Khor says you knew where to go. That is why people buy these as leaving gifts and for visitors: the place is real, and the story of it is printed on the tag inside.\n\nTick \u201cThis is a gift\u201d in your bag to write a message and leave the prices off the order." },
      { h2: 'Designed in the UAE, delivered across it', body: "Every piece is designed in the UAE and made in Pakistan. Orders placed by 2 pm on a working day arrive the next working day anywhere in the UAE, Dubai included, and delivery is free over AED 100. We also deliver across the GCC." }
    ],
    related: [["/abu-dhabi/", "Abu Dhabi", "Liwa, Al Quaa and the Empty Quarter"], ["/sharjah/", "Sharjah", "Khor Fakkan Bay"], ["/ras-al-khaimah/", "Ras Al Khaimah", "Al Hamra and the Hajar"], ["/fujairah/", "Fujairah", "Al Aqah Reef"], ["/gifts/", "Gifts from the UAE", "Leaving gifts and visitors"]],
    faqs: [
      { q:'Where can I buy a Dubai t-shirt that is not a souvenir?', a:'Here. Our Dubai-themed pieces are drawn from Al Qudra Lakes, the Ras Al Khor Wildlife Sanctuary and Dubai Creek at night rather than the skyline: the Al Qudra Lakes Tee at AED 199, the Ras Al Khor Flamingo Hoodie at AED 229 and the Sahel Polo at AED 229.' },
      { q:'Are these made in Dubai?', a:'They are designed in the UAE and made in Pakistan.' },
      { q:'How fast is delivery in Dubai?', a:'Orders placed by 2 pm on a working day arrive the next working day. Delivery is free on orders over AED 100, and returns and size exchanges are free within 30 days in the UAE.' },
      { q:'Do you have a Dubai hoodie?', a:`Yes. The Ras Al Khor Flamingo Hoodie has flamingos at dusk in the Ras Al Khor Wildlife Sanctuary. It is AED ${require('./preorder-page.js').products().find(p => p.handle === 'ras-al-khor-hoodie').price}, in Oversized and Super Oversized.` }   /* r216: the price is the product's own */
    ] },
  { slug:'abu-dhabi', ogImage:'uploads/og/liwa.jpg', lede:'Liwa, the Empty Quarter and the Al Quaa night sky, designed in the UAE', foldsTitle:'Gifts and delivery', emirate:'Abu Dhabi', cat:'theme-abu-dhabi', emoji:'◠', catBg:'Dunes', crumb:true,
    places: ['liwa', 'empty-quarter', 'al-quaa-desert', 'moreeb-dune', 'jebel-hafeet', 'sir-bani-yas-island', 'shuweihat-island', 'zakher-lake'],
    placesH: 'Places in Abu Dhabi we have written about',
    pick: p => /^(empty-quarter|al-quaa-galaxy)-/.test(p.id),
    newList: () => require('./preorder-page.js').pickNew(p => /^liwa-falcon-hoodie/.test(p.handle), true, false, true), newHeading: 'The Liwa Falcon Hoodie',
    h1:'Abu Dhabi T-Shirts & Hoodies',
    title:'Abu Dhabi T-Shirts & Hoodies: Liwa, Al Quaa, Empty Quarter',
    desc:'Abu Dhabi t-shirts and a hoodie from Liwa, the Empty Quarter and the Al Quaa night sky near Al Ain. Embroidered and printed. Next-day UAE delivery.',
    intro:"Three of our designs come from the emirate of Abu Dhabi, and all three come from its sand.\n\nThe Liwa Falcon Hoodie carries a saker falcon over the dunes of Liwa across the back, in Black (Jet Set). AED 229, Oversized fit.\n\nThe Empty Quarter tee is the evening: a tonal sun setting over the dune ridges of Liwa, on the edge of the Rub' al Khali, embroidered rather than printed. AED 199, in Regular and Oversized.\n\nThe Al Quaa Galaxy tee is the night: the Milky Way as it rises over Al Quaa, inland near Al Ain and far from city light. AED 199, in Regular and Oversized.",
    sections: [
      { h2: 'An Abu Dhabi gift that is not a souvenir', body: "These are the places people drive out to: Liwa for the dunes, Al Quaa for the stars. A shirt drawn from one of them is a gift for someone who has been, or a reason to go. Tick \u201cThis is a gift\u201d in your bag to write a message and leave the prices off the order." },
      { h2: 'Designed in the UAE, delivered across it', body: "Every piece is designed in the UAE and made in Pakistan. Orders placed by 2 pm on a working day arrive the next working day anywhere in the UAE, Abu Dhabi and Al Ain included, and delivery is free over AED 100. We also deliver across the GCC." }
    ],
    related: [["/desert-t-shirts/", "Desert t-shirts", "Liwa dunes and the Al Quaa sky"], ["/dubai/", "Dubai", "Al Qudra, Ras Al Khor, the Creek"], ["/sharjah/", "Sharjah", "Khor Fakkan Bay"], ["/ras-al-khaimah/", "Ras Al Khaimah", "Al Hamra and the Hajar"], ["/fujairah/", "Fujairah", "Al Aqah Reef"]],
    faqs: [
      { q:'Where can I buy an Abu Dhabi t-shirt that is not a souvenir?', a:'Here. Our Abu Dhabi pieces come from Liwa, the Empty Quarter and Al Quaa near Al Ain: the Empty Quarter and Al Quaa Galaxy tees at AED 199 and the Liwa Falcon Hoodie at AED 229.' },
      { q:'Do you deliver to Abu Dhabi and Al Ain?', a:'Yes. Orders placed by 2 pm on a working day arrive the next working day, free on orders over AED 100. Returns and size exchanges are free within 30 days in the UAE.' },
      { q:'Which designs are embroidered?', a:'The Empty Quarter tee is embroidered with no print at all. The Al Quaa Galaxy is printed direct to garment, and the Liwa Falcon Hoodie is printed across the back.' }
    ] },
  { slug:'sharjah', ogImage:'uploads/og/khor-fakkan-beach.jpg', lede:'Khor Fakkan Bay on the east coast, designed in the UAE', foldsTitle:'Gifts and delivery', emirate:'Sharjah', cat:'theme-sharjah', emoji:'\u2248', catBg:'Coast', crumb:true,
    places: ['khor-fakkan-beach', 'mleiha-desert', 'al-rafisah-dam', 'big-red'],
    placesH: 'Places in Sharjah we have written about',
    pick: () => false,
    newList: () => require('./preorder-page.js').pickNew(p => /^khor-fakkan-(bay-tee|hoodie)/.test(p.handle), true), newHeading: 'Drawn from Khor Fakkan',
    h1:'Sharjah T-Shirts & Hoodies',
    title:'Sharjah T-Shirts & Hoodies: Khor Fakkan Bay Designs',
    desc:'Sharjah t-shirts and a hoodie drawn from Khor Fakkan Bay, where the Hajar meets the Gulf of Oman. Designed in the UAE. Next-day UAE delivery.',
    intro:"On Sharjah's east coast the Hajar Mountains come straight down to the Gulf of Oman. Khor Fakkan sits in the curve between two headlands, and its name is usually read as \u2018the creek of the two jaws\u2019.\n\nThe Khor Fakkan Bay Tee draws the bay the way it holds you: bare ridges, one sweep of pale sand and a dhow on still water. AED 199, in Black (Jet Set), in Relaxed, Oversized and Super Oversized fits.\n\nThe Khor Fakkan Hoodie carries the same bay low on the back, with one line of sand thread tracing the whole UAE coast above it and Sahel written beneath in Arabic and English. AED 229, Oversized fit.",
    sections: [
      { h2: 'A Sharjah gift that is not a souvenir', body: "Khor Fakkan is the beach people from all over the country drive to. A shirt drawn from it is a gift for someone who knows it. Tick \u201cThis is a gift\u201d in your bag to write a message and leave the prices off the order." },
      { h2: 'Designed in the UAE, delivered across it', body: "Every piece is designed in the UAE and made in Pakistan. Orders placed by 2 pm on a working day arrive the next working day anywhere in the UAE, Sharjah included, and delivery is free over AED 100. We also deliver across the GCC." }
    ],
    related: [["/sahel/", "Beach and coast t-shirts", "Sahel, the Coast Edition"], ["/dubai/", "Dubai", "Al Qudra, Ras Al Khor, the Creek"], ["/abu-dhabi/", "Abu Dhabi", "Liwa, Al Quaa, the Empty Quarter"], ["/ras-al-khaimah/", "Ras Al Khaimah", "Al Hamra and the Hajar"], ["/fujairah/", "Fujairah", "Al Aqah Reef"]],
    faqs: [
      { q:'Where can I buy a Sharjah or Khor Fakkan t-shirt?', a:'Here. The Khor Fakkan Bay Tee is AED 199 in Relaxed, Oversized and Super Oversized fits, and the Khor Fakkan Hoodie is AED 229, both drawn from the bay on Sharjah\u2019s east coast.' },
      { q:'Do you deliver in Sharjah?', a:'Yes. Orders placed by 2 pm on a working day arrive the next working day, free on orders over AED 100. Returns and size exchanges are free within 30 days in the UAE.' },
      { q:'Is the design printed or embroidered?', a:'The bay is printed. The hoodie adds a line of sand thread embroidery tracing the UAE coast.' }
    ] },
  { slug:'ras-al-khaimah', ogImage:'uploads/og/jebel-jais.jpg', lede:'Al Jazirah Al Hamra and the Hajar Mountains, designed in the UAE', foldsTitle:'Gifts and delivery', emirate:'Ras Al Khaimah', cat:'theme-rak', emoji:'\u25B2', catBg:'Mountains', crumb:true,
    places: ['jebel-jais', 'al-jazirah-al-hamra', 'al-rams-beach', 'wadi-naqab', 'wadi-showka', 'jabal-yanas'],
    placesH: 'Places in Ras Al Khaimah we have written about',
    pick: p => /^hajar-mountains-/.test(p.id),
    newList: () => require('./preorder-page.js').pickNew(p => /^al-hamra-pearl-diver-(tee|hoodie)/.test(p.handle), true, false, true), newHeading: 'The Al Hamra Pearl Diver Tee and Hoodie',
    h1:'Ras Al Khaimah T-Shirts & Hoodies',
    title:'Ras Al Khaimah T-Shirts & Hoodies: Pearl Diver & Hajar',
    desc:'Ras Al Khaimah t-shirts and a hoodie: a pearl diver from Al Jazirah Al Hamra and the Hajar above Wadi Naqab. Designed in the UAE. Next-day UAE delivery.',
    intro:"Ras Al Khaimah, often shortened to RAK, gave us three designs: two from its coast and one from its mountains.\n\nThe Al Hamra Pearl Diver Tee comes from Al Jazirah Al Hamra, the Red Island, a coral-stone pearling town on the RAK coast left empty around 1970. Every summer the boats of this coast sailed for the big dive. AED 199, in Navy (Estate Blue), in Relaxed, Oversized and Super Oversized fits.\n\nThe Al Hamra Pearl Diver Hoodie comes from the same town: a dhow waits on the surface while the diver follows the rope down to the oyster beds, printed across the back. AED 229, in Navy (Estate Blue), Oversized fit.\n\nThe Hajar Mountains tee is drawn from the range above Wadi Naqab, below Jebel Yanas: the peaks in contour lines on the front, red rock across the back. AED 199, in Regular and Oversized.",
    sections: [
      { h2: 'A Ras Al Khaimah gift that is not a souvenir', body: "Jebel Jais, Wadi Naqab and Al Hamra are where people go for the cooler air, the hikes and the old town. A shirt drawn from one of them is a gift for someone who has been there. Tick \u201cThis is a gift\u201d in your bag to write a message and leave the prices off the order." },
      { h2: 'Designed in the UAE, delivered across it', body: "Every piece is designed in the UAE and made in Pakistan. Orders placed by 2 pm on a working day arrive the next working day anywhere in the UAE, Ras Al Khaimah included, and delivery is free over AED 100. We also deliver across the GCC." }
    ],
    related: [["/mountain-t-shirts/", "Mountain t-shirts", "The Hajar range"], ["/hiking-t-shirts/", "Hiking t-shirts", "For the Hajar trails"], ["/dubai/", "Dubai", "Al Qudra, Ras Al Khor, the Creek"], ["/abu-dhabi/", "Abu Dhabi", "Liwa, Al Quaa, the Empty Quarter"], ["/sharjah/", "Sharjah", "Khor Fakkan Bay"], ["/fujairah/", "Fujairah", "Al Aqah Reef"]],
    faqs: [
      { q:'Where can I buy a Ras Al Khaimah t-shirt or hoodie?', a:'Here. The Al Hamra Pearl Diver Tee and the Hajar Mountains tee are AED 199 each. The Pearl Diver Tee comes in Relaxed, Oversized and Super Oversized fits, the Hajar in Regular and Oversized. The Al Hamra Pearl Diver Hoodie is AED 229, in the Oversized fit.' },
      { q:'Do you deliver in Ras Al Khaimah?', a:'Yes. Orders placed by 2 pm on a working day arrive the next working day, free on orders over AED 100. Returns and size exchanges are free within 30 days in the UAE.' },
      { q:'Is the Hajar Mountains tee a hiking shirt?', a:'No. It is a cotton t-shirt for the drive out and the evening after. For the climb itself, see our hiking t-shirts, including the Sahra Trail Tee.' }
    ] },
  { slug:'fujairah', ogImage:'uploads/og/snoopy-island.jpg', lede:'The reef at Snoopy Island, Al Aqah, designed in the UAE', foldsTitle:'Gifts and delivery', emirate:'Fujairah', cat:'theme-fujairah', emoji:'\u2248', catBg:'Coast', crumb:true,
    places: ['snoopy-island', 'dibba', 'wadi-wurayah', 'wadi-kub'],
    placesH: 'Places in Fujairah we have written about',
    pick: () => false,
    newList: () => require('./preorder-page.js').pickNew(p => /^al-aqah-reef-tee/.test(p.handle), true), newHeading: 'The Al Aqah Reef Tee',
    h1:'Fujairah T-Shirts',
    title:'Fujairah T-Shirts: Al Aqah Reef & Snoopy Island Tee',
    desc:'A Fujairah t-shirt drawn from the reef around Snoopy Island at Al Aqah, on the east coast. Designed in the UAE. Next-day UAE delivery.',
    intro:"A small rock island sits a few hundred metres off Al Aqah beach, on Fujairah's northern coast. Most people know it as Snoopy Island. You don't need a boat: people swim, wade or paddle out to snorkel the reef around it.\n\nThe Al Aqah Reef Tee is drawn from that reef. AED 199, in Turquoise (Lagoon), in Relaxed and Super Oversized fits.",
    sections: [
      { h2: 'A Fujairah gift that is not a souvenir', body: "Al Aqah is where people learn to snorkel on the east coast. A shirt drawn from its reef is a gift for someone who has swum out to the island. Tick \u201cThis is a gift\u201d in your bag to write a message and leave the prices off the order." },
      { h2: 'Designed in the UAE, delivered across it', body: "Every piece is designed in the UAE and made in Pakistan. Orders placed by 2 pm on a working day arrive the next working day anywhere in the UAE, Fujairah included, and delivery is free over AED 100. We also deliver across the GCC." }
    ],
    related: [["/sahel/", "Beach and coast t-shirts", "Sahel, the Coast Edition"], ["/fujairah-beaches/", "Fujairah beaches", "The east coast, compared"], ["/dubai/", "Dubai", "Al Qudra, Ras Al Khor, the Creek"], ["/abu-dhabi/", "Abu Dhabi", "Liwa, Al Quaa, the Empty Quarter"], ["/sharjah/", "Sharjah", "Khor Fakkan Bay"], ["/ras-al-khaimah/", "Ras Al Khaimah", "Al Hamra and the Hajar"]],
    faqs: [
      { q:'Where can I buy a Fujairah t-shirt?', a:'Here. The Al Aqah Reef Tee, drawn from the reef around Snoopy Island, is AED 199 in Relaxed and Super Oversized fits.' },
      { q:'Do you deliver in Fujairah?', a:'Yes. Orders placed by 2 pm on a working day arrive the next working day, free on orders over AED 100. Returns and size exchanges are free within 30 days in the UAE.' }
    ] },
];


/* r221 (31 Dec 2026): a Founding Edition design as ONE card (one-card.js): its fits, Regular first, with the fit the card opens.
   `have`: product objects the page changed itself (/women/ puts a woman's photo first and marks it herFirst). */
function foundingFits(p, have = []) {
  const k = x => String(x.id).replace(/-(regular|oversized)$/, '');
  return p.garment === 'polo' ? [] : PRODUCTS_ALL.filter(x => k(x) === k(p)).map(x => have.find(h => h.id === x.id) || x)
    .sort((a, b) => (a.fit === 'oversized') - (b.fit === 'oversized')).map(x => { const F = x.fit === 'oversized' ? 'Oversized' : 'Regular', b = path.basename(String(cardShots(x)[0][0])).replace(/\.(jpe?g|png)$/i, '.webp');
      return { handle: x.id, fit: F, worn: (x.modelShots || []).length > 0, first: !!x.herFirst, chest: (require('./specimen.js').CHEST_M.founding || {})[F], img: '/shirts/card/' + b, p: x }; });
}
function designCard(p, have) {
  const fits = foundingFits(p, have);
  return fits.length < 2 ? productCard(p) : productCard(ONE.pick(fits).p, fits);
}
// One product card, with the information a buyer actually needs: fit, colour,
// decoration, weight and price — not just a photograph.
function productCard(p, design) {
  if (!Array.isArray(design)) design = null;   /* list.map(productCard) passes an index */
  const chips = [];
  if (p.garment === 'polo') chips.push('Cotton piqu&eacute;'); else chips.push('Cotton');
  if (p.fit && !design) chips.push(esc(p.fit === 'oversized' ? 'Oversized' : 'Regular') + ' fit');
  // Decoration is per placement: two designs carry both techniques on one shirt.
  if (p.decoration) {
    const d = String(p.decoration);
    chips.push(/DTG/i.test(d) && /embroider/i.test(d) ? 'DTG + embroidery' : (/embroider/i.test(d) ? 'Embroidered' : 'DTG print'));
  }
  chips.push(p.garment === 'polo' ? 'Men&rsquo;s S&ndash;XL' : 'Unisex S&ndash;XL');
  const colour = p.colourHex ? `<span class="pcard-col"><span class="pcard-sw" style="background:${esc(p.colourHex)}"></span>${esc(p.colourName || '')}</span>` : ''; /* 15 Sep audit: the Pantone code stays on the product page's spec panel, not the card */
  return `
    <article class="pcard" data-handle="${esc(p.id)}"${design ? ONE.data(design) : ''}>
      <span class="pcard-img" style="background:${p.theme || '#E9ECE6'}">
        <a class="pcard-imglink" href="/products/${p.id}/" tabindex="-1" data-cycle>
          ${cycleImgs(p)}
        </a>
        ${design ? '' : `<em class="cut-b">${p.garment === 'polo' ? 'Men&rsquo;s cut' : 'Unisex'}</em>`}
        <button type="button" class="pcard-zoom" data-zoom="${esc(p.imgMain)}" aria-label="Zoom ${esc(p.name)}"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15.2 15.2 20 20M10.5 7.8v5.4M7.8 10.5h5.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
      </span>
      <span class="pcard-b">
        <a class="pcard-t" href="/products/${p.id}/">${esc(design ? p.name.replace(/ — (Regular|Oversized)$/, '') : p.name)}</a>${design ? ONE.line(design.map(f => f.fit)) : ''}
        ${design ? RV.cardRatingDesign(design.map(f => f.handle), p.id) : RV.cardRating(p.id)}
        ${p.placeName ? `<span class="pcard-place">Inspired by ${esc(p.placeName)}</span>` : '<span class="pcard-place">Sahra &amp; Beyond</span>'}
        <span class="pcard-spec">${chips.map(c => `<span${/^(Cotton|Unisex S&ndash;XL)$/.test(c) ? ' class="pc-same"' : ''}>${c}</span>`).join('')}</span>
        ${colour}
        ${p.garment !== 'polo' ? '<span class="pcard-bundle sb-aed-only">Any 2 tees &middot; AED 359</span>' : ''}
        <span class="pcard-foot"><span class="pcard-p"><span class="sb-price" data-handle="${esc(p.id)}" data-aed="${esc(String(p.price))}">AED ${esc(String(p.price))}</span></span><a class="pcard-cta" href="/products/${p.id}/">Full details &rarr;</a></span>
      </span>
    </article>`;
}
/* ----------------------------------------------------------------------------
   Stage 3 (10 Nov 2026; Faheem: "Execute stage 3"): ONE GRID per listing page. Until now a category page stacked a
   Founding Edition block, a Sahel block and sometimes a Trail and a bags block, each with its own kicker, heading
   and paragraph, and listed a design's Regular and Oversized as two cards. Now the opener carries the title and the
   products follow at once in one grid: one card per design (both fits behind the switch on the card where the page
   sells both), with one quiet line about sizes underneath.
   founding: Founding Edition products (products.json);  news: Sahel and Trail products (preorder-page.js);
   pre / post: ready-made cards (the tote);  fits: Sahel designs show their fits on a switch.
   ---------------------------------------------------------------------------- */
/* 18 Nov 2026 (ad-visitor persona audit; Faheem chose "Gift-ready pages"): a gift buyer on /national-day/ and /gifts/
   saw thirteen near-identical cards. Four picks narrow the one grid in place (no new page, nothing hidden for good):
   for him, for a hiker, for a teen, under AED 200. A pick shows the designs whose handles match; "All" shows them all. */
const GIFT_CHIPS = `<div class="gift-chips" role="group" aria-label="Gift ideas"><button type="button" data-g="all" aria-pressed="true">All</button><button type="button" data-g="him" aria-pressed="false">For him</button><button type="button" data-g="hiker" aria-pressed="false">For a hiker</button><button type="button" data-g="teen" aria-pressed="false">For a teen</button><button type="button" data-g="u200" aria-pressed="false">Under AED 200</button></div>
<style>.gift-chips{display:flex;gap:8px;overflow-x:auto;padding:4px 16px 12px;margin:0 auto;max-width:1240px;scrollbar-width:none}.gift-chips::-webkit-scrollbar{display:none}.gift-chips button{flex:0 0 auto;min-height:40px;padding:0 16px;border:1px solid rgba(17,26,31,.25);border-radius:0;background:#fff;color:#111A1F;font:500 14px/1 Archivo,SB Fallback,system-ui,sans-serif;cursor:pointer}.gift-chips button[aria-pressed="true"]{background:#111A1F;color:#E9ECE6;border-color:#111A1F}.gift-chips button:focus-visible{outline:2px solid #3B2F5C;outline-offset:2px}.nb-pc>.gift-off{display:none!important}</style>
<script>(function(){var G={him:/^(sand-polo|the-sahel-polo|.*hoodie|hajar-mountains|al-quaa-galaxy|khor-fakkan-bay-tee|sahra-trail-kit)/,hiker:/^(hajar-mountains|empty-quarter|al-quaa-galaxy|al-qudra-lakes-tee|sahra-trail)/,teen:/(-oversized$|-super-oversized$|hoodie|^shams-tee)/,u200:/(-tee-|^(al-quaa-galaxy|hajar-mountains|empty-quarter)-|^shams-tee|^sahra-trail-tee)/};
var bar=document.currentScript&&document.currentScript.previousElementSibling&&document.currentScript.previousElementSibling.previousElementSibling;if(!bar||!bar.classList.contains('gift-chips'))bar=document.querySelector('.gift-chips');if(!bar)return;
bar.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('button[data-g]');if(!b)return;var g=b.getAttribute('data-g'),re=G[g];
[].forEach.call(bar.querySelectorAll('button'),function(x){x.setAttribute('aria-pressed',x===b?'true':'false');});
var grid=document.querySelector('.nb-pc');if(!grid)return;[].forEach.call(grid.children,function(c){var hs=[].map.call(c.querySelectorAll('[data-handle]'),function(x){return x.getAttribute('data-handle');});if(c.getAttribute('data-handle'))hs.push(c.getAttribute('data-handle'));
/* r221: a card stands for a design: its other fits count too, and "For a teen" shows and opens the oversized fit */
var F=window.SBFit;if(F&&c.getAttribute('data-fits')){F.fits(c).forEach(function(f){hs.push(f[0]);});F.show(c,g==='teen'?['Oversized','Super Oversized']:'');}
var ok=!re||hs.some(function(h){return re.test(h);});c.classList.toggle('gift-off',!ok);});
try{if(window.track)track('gift_filter',{filter:g});}catch(x){}});})();</script>`;
function houseGrid({ founding = [], news = [], pre = '', post = '', note = '', label = 'Products', fits = true, newFits = fits, order = x => x }) {
  const PO = require('./preorder-page.js'), SALE = require('./sale.js');
  /* r221 (31 Dec 2026): one card per design (replaces 22 Nov: one card per fit); fits: false is a page about one fit */
  const one = founding.filter((p, i, a) => !fits || a.findIndex(x => (x.siblingOf || x.id) === (p.siblingOf || p.id)) === i);
  const fHtml = one.map(p => fits ? designCard(p, founding) : productCard(p)).join('');
  const nHtml = news.map(p => PO.designCards(p, newFits)).join('');
  if (!fHtml && !nHtml && !pre && !post) return '';
  /* hg-sale: at least one piece here is in the 11.11 sale, so the Discount row will arrive; its place is held (house.js) */
  const cut = h => SALE.PRICES[h] && SALE.PRICES[h][1] < SALE.PRICES[h][0];
  const sale = SALE.on() && (founding.some(p => cut(p.id)) || news.some(p => cut(p.handle) || (p.fitsList || []).some(f => cut(f.handle))));
  return `${PO.stageHead()}${PO.NB_CSS()}${PO.BIG_CSS()}<section class="nb hg${sale ? ' hg-sale' : ''}" aria-label="${esc(label)}"><div class="pcards nb-pc">${order(pre + fHtml + nHtml + post)}</div>${note ? `<p class="hg-note">${note}</p>` : ''}</section>`;
}
const HOUSE_SIZE_NOTE = 'Not sure of your size? <a href="/size-guide/">See the size guide</a>.';
function catCards(list) {
  if (!list.length) return '<p>Nothing in this category yet.</p>';
  return `<div class="pcards">${list.map(productCard).join('')}</div>`;
}

/* 11 Nov 2026 (Stage 3 on the homepage): the homepage's Sahel and Sahra Trail blocks now draw the site's product card.
   index.html is hand-kept and has no product-card rules of its own, so they are filled in here, where the site
   stylesheet exists (the HOMELINES splice near the top of this file runs before it does). */
/* 3 Nov 2026: the tote as the same product card as every other piece (PO.bigCard / productCard) */
const toteCard = `<article class="pcard"><span class="pcard-img" style="background:#CFDAD5"><a class="pcard-imglink" href="/tote/" tabindex="-1"><img src="/shirts/card/tote-model.webp" width="720" height="900" alt="The Sahra Tote in natural canvas, carried over the shoulder" loading="lazy" decoding="async"></a><em class="cut-b">One size</em><button type="button" class="pcard-zoom" data-zoom="/shirts/card/tote-model.webp" aria-label="Zoom The Sahra Tote"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15.2 15.2 20 20M10.5 7.8v5.4M7.8 10.5h5.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></span><span class="pcard-b"><a class="pcard-t" href="/tote/">The Sahra Tote</a><span class="pcard-place">Sahra &amp; Beyond</span><span class="pcard-spec"><span>Natural canvas</span><span>One size</span></span><span class="pcard-st">Free with orders without Sahra Trail</span><span class="pcard-foot"><span class="pcard-p"><span class="sb-price" data-handle="sahra-tote" data-aed="50">AED 50</span></span><a class="pcard-cta" href="/tote/">Full details &rarr;</a></span></span></article>`;
/* r195 (16 Dec 2026), r200 (22 Dec 2026): the two homepage grids (preorder-page.js homeShop and homeMore), with the Founding
   Edition cards and the tote drawn here */
(function homeShopGrid() {
  const fp = path.join(ROOT, 'index.html'); if (!fs.existsSync(fp)) return;
  const h = fs.readFileSync(fp, 'utf8'); if (h.indexOf('<!--HOMESHOP:START-->') < 0) return;
  const PO = require('./preorder-page.js');
  const extra = {}; ['hajar-mountains-regular', 'empty-quarter-regular', 'al-quaa-galaxy-regular', 'sand-polo'].forEach(id => { const p = PRODUCTS_ALL.find(x => x.id === id); if (p) extra[id] = productCard(p); });
  extra['sahra-tote'] = toteCard;
  const put = (html, mark, out) => html.replace(new RegExp(`<!--${mark}:START-->[\\s\\S]*?<!--${mark}:END-->`), () => `<!--${mark}:START-->${out}<!--${mark}:END-->`);
  const n = put(put(h, 'HOMESHOP', PO.homeShop(extra)), 'HOMEMORE', PO.homeMore(extra));
  if (n !== h) fs.writeFileSync(fp, n);
})();
(function homeCardCss() {
  const fp = path.join(ROOT, 'index.html'); if (!fs.existsSync(fp)) return;
  const h = fs.readFileSync(fp, 'utf8');
  if (h.indexOf('<!--HOMECARD:START-->') < 0) return;
  const base = CSS.slice(CSS.indexOf('/* ---- Product cards'), CSS.indexOf('@media(max-width:760px){.teecta-inner')) + FITPAIR_CSS.slice(FITPAIR_CSS.indexOf('@media(max-width:560px)'));
  const n = h.replace(/<!--HOMECARD:START-->[\s\S]*?<!--HOMECARD:END-->/, () => '<!--HOMECARD:START--><style>' + base + '</style><!--HOMECARD:END-->');
  if (n !== h) fs.writeFileSync(fp, n);
})();

/* 28 Dec 2026: an entry with an `until` in the past leaves the build; the New Year page and every link to it leave once it redirects */
if (!GS.pageLive()) COMMERCE.splice(COMMERCE.findIndex(P => '/' + P.slug + '/' === GS.URL), 1);
COMMERCE.concat(CATEGORIES).forEach(P => {
  if (Array.isArray(P.related)) P.related = GS.links(P.related);
  if (Array.isArray(P.sections)) P.sections = P.sections.filter(x => !x.until || !GS.past(x.until));
  if (Array.isArray(P.faqs)) P.faqs = P.faqs.filter(q => !q[2] || !GS.past(q[2]));
});
CATEGORIES.forEach(C => {
  const items = C.pick
    ? PRODUCTS_ALL.filter(C.pick).sort((a,b)=>(a.order||0)-(b.order||0))
    : BY_CATEGORY(C.cat);
  // Deep-link into the shop with this category preselected. The shop reads these
  // params on load, so /shop/?fit=oversized opens already filtered.
  const SHOP = (LAUNCHED || REVEALED) ? '/shop/' : '/shop-preview.html';
  const CAT_FILTER = { 'regular-tees':'regular', 'oversized-tees':'oversized', 'polos':'polo' }[C.cat] || '';
  const shopHref = CAT_FILTER ? `${SHOP}?fit=${CAT_FILTER}` : SHOP;
  const canonical = `${SITE}/${C.slug}/`;
  const jsonld = [
    { "@context":"https://schema.org","@type":"CollectionPage","name":C.h1,"description":C.desc,"url":canonical },
    { "@context":"https://schema.org","@type":"ItemList","itemListElement": items.map((p,i)=>({ "@type":"ListItem","position":i+1,"name":p.name,"url":`${SITE}/products/${p.id}/` }))
      .concat(C.newList ? C.newList().map((p, i) => ({ "@type": "ListItem", "position": items.length + i + 1, "name": p.plain, "url": `${SITE}/products/${p.handle}/` })) : []) },
    { "@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[
      { "@type":"ListItem","position":1,"name":"Home","item":SITE+"/" },
      C.crumb ? { "@type":"ListItem","position":2,"name":"Shop","item":SITE+"/shop/" } : { "@type":"ListItem","position":2,"name":"T-Shirts","item":SITE+"/t-shirts/" },
      { "@type":"ListItem","position":3,"name":C.h1,"item":canonical } ] }
  ];
  const body = `
  ${C.emirate ? HEROES.EM_HEAD : ''}<section class="loc-hero${C.emirate ? ' lh-em' : ''}" style="--hero-grad:${CAT_BG[C.catBg]}">
    <div class="glow"></div><svg class="dune-far" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true"><path fill="#111A1F" d="M0,220 C300,150 560,250 820,200 C1080,150 1300,220 1440,190 L1440,320 L0,320 Z"/></svg><svg class="dune-near" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true"><path fill="#111A1F" d="M0,270 C320,210 620,290 940,250 C1180,220 1330,270 1440,255 L1440,320 L0,320 Z"/></svg><div class="grain"></div><div class="loc-hero-inner">
      <nav class="crumbs"><a href="/">Home</a> &rsaquo; ${C.crumb ? '<a href="/shop/">Shop</a>' : '<a href="/t-shirts/">T-Shirts</a>'} &rsaquo; <span>${esc(C.h1)}</span></nav>
      <div class="loc-emoji">${C.emoji}</div>
      <h1${C.h1.split(/\s+/).some(w => w.length > 10) ? ' class="h1-long"' : ''}>${C.h1Whole ? esc(C.h1).replace(C.h1Whole, '<span style="white-space:nowrap">$&</span>') : C.emirate ? esc(C.h1).replace(/T-Shirts(?= )/, '<span class="nw">$&</span>') : esc(C.h1)}</h1>${C.h1.split(/\s+/).some(w => w.length > 10) ? '<style>@media (max-width:440px){html body .loc-hero.lh-ph.lh-ph h1.h1-long,html body .loc-hero h1.h1-long{font-size:9.2vw !important}}</style>' : ''}${''/* r185: a word as long as Embroidered broke mid-word at phone width */}
      <p class="lede">${C.lede ? esc(C.lede) : DESCRIPTOR.replace(/\.$/, '') + ', inspired by the landscapes of the UAE'}</p>
    </div>
  </section>
  <main>
    ${houseGrid({ founding: items, news: C.newList ? C.newList() : [], fits: !/^t-shirts\/(regular|oversized)$/.test(C.slug), newFits: C.newFits, label: C.h1, note: C.newList ? require('./preorder-page.js').newLede() : HOUSE_SIZE_NOTE })}
    <div class="content">${paras(C.intro)}</div>
    ${RV.homepageBand({ compact: true })}
    ${foldsBlock(C.sections, C.foldsTitle || 'Fabric, cut and make')}
    ${Array.isArray(C.related) ? `<nav class="catnav" aria-label="Related">${C.related.map(r => `<a href="${r[0]}"><b>${esc(r[1])}</b><span>${esc(r[2] || '')}</span></a>`).join('')}</nav>` : ''}
    ${C.slug === 'polos' ? CORP.both : ''}
    ${C.places ? `<h2 class="places-h">${esc(C.placesH || 'The places behind these tees')}</h2><nav class="catnav" aria-label="${esc(C.placesH || 'The places behind these tees')}">${C.places.map(id => locations.find(l => l.id === id)).filter(Boolean).map(l => `<a href="/locations/${l.id}/"><b>${esc(l.name)}</b><span>${esc(l.emirate)} &middot; ${esc(l.category)}</span></a>`).join('')}</nav>` : ''}
    ${Array.isArray(C.faqs) && C.faqs.length ? `<section class="faq"><h2>Frequently asked questions</h2>${C.faqs.map(q => `<details><summary>${esc(q.q)}</summary><p>${esc(q.a)}</p></details>`).join('')}</section>` : ''}
    ${newsletterBlock()}
    <p class="back">${C.crumb ? '<a href="/shop/">The whole shop &rarr;</a>' : '<a href="/t-shirts/">All t-shirts &rarr;</a>'}</p>
  </main>`;
  /* Commercial pages carried Product schema but no FAQPage, while 37 editorial
     pages had one. These are the pages that actually need to answer a buying
     question. */
  const catLd = Array.isArray(C.faqs) && C.faqs.length
    ? jsonld.concat([{ "@context": "https://schema.org", "@type": "FAQPage",
        "mainEntity": C.faqs.map(q => ({ "@type": "Question", "name": q.q,
          "acceptedAnswer": { "@type": "Answer", "text": q.a } })) }])
    : jsonld;
  write(`${C.slug}/index.html`, shell({ title: C.title, desc: C.desc, canonical, jsonld: catLd, bodyHtml: body, image: C.ogImage ? `${SITE}/${C.ogImage}` : undefined, activeNav: navKeyFor(C.slug), bodyClass: 'buy-page ls-page' /* the buying-page type scale, legibility.js (10 Sep); ls-page: the house look (house.js) */ }));
});

/* r198 (18 Dec 2026, claude/HANDOFF-Website-gift-card-18-Dec-2026.md; Faheem: "we need to highlight the same offer on the site"):
   near the top of /christmas-gifts/ and /gifts/, the card for orders marked as a gift. 28 Dec 2026 (Faheem): "a card with
   your message"; the New Year's Eve order-by line leaves at 2 pm on 30 Dec (gift-season.js; data-sb-until, assets/sahra-cart.js). */
const GIFT_CARD = `<section class="gcard" aria-labelledby="gcardH"><h2 id="gcardH">A card with every gift</h2><p>Tick \u201cThis is a gift\u201d in your bag and we add a card with your message. Only orders marked as a gift get a card.</p><p>${GS.past(GS.ORDER_BY) ? '' : `<span data-sb-until="${GS.ORDER_BY}">For New Year\u2019s Eve in the UAE, order by 2 pm on Wednesday 30 December. </span>`}Orders placed by 2 pm on a working day arrive the next working day.</p></section>
<style>.gcard{max-width:1100px;margin:18px auto 6px;padding:16px 18px;background:#fff;border:1px solid rgba(17,26,31,.14);box-sizing:border-box}.gcard h2{margin:0 0 6px;font:600 22px/1.15 SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;color:#111A1F}.gcard p{margin:0 0 6px;font-size:15.5px;line-height:1.55;color:#111A1F}.gcard p:last-child{margin:0;color:#444F52}@media(max-width:700px){main>.gcard{margin:14px 0 4px}}</style>`;
/* r206 (28 Dec 2026, Faheem): company and team orders, corporate-page.js */
write(`${CORP.SLUG}/index.html`, shell(CORP.page({ SITE, esc, HEROES, WA: WA_URL, founding: PRODUCTS_ALL, news: require('./preorder-page.js').products().filter(require('./preorder-page.js').onSale) })));
/* r208 (29 Dec 2026, Faheem): /custom-t-shirts/ (corporate-page.js) and /what-to-wear-desert-safari/ (safari-wear.js) */
write(`${CORP.C.SLUG}/index.html`, shell(CORP.customPage({ SITE, esc, HEROES, WA: WA_URL })));
write(`${SAFARI.SLUG}/index.html`, shell(SAFARI.page({ SITE, esc, HEROES, houseGrid, founding: PRODUCTS_ALL, hoodie: require('./preorder-page.js').products().find(p => p.handle === SAFARI.HOODIE && require('./preorder-page.js').onSale(p)), inStock: h => sizesIn(h) > 0, notOperator, newsletterBlock })));
/* r208: "Birthday gifts for him and her" on /gifts/. One line per piece, each its own line for the Arabic mirror; a piece with no
   size in stock (content/stock.json) leaves the list, and every name and price comes from the product. */
const BIRTHDAY = [['For him', ['the-sahel-polo', 'liwa-falcon-hoodie-oversized', 'sahra-trail-kit']], ['For her', ['al-qudra-lakes-tee-oversized', 'al-aqah-reef-tee-super-oversized', 'ras-al-khor-hoodie-oversized']]];
function birthdayBlock() {
  const PO = require('./preorder-page.js'), all = PO.products().filter(PO.onSale);
  const cols = BIRTHDAY.map(([h, l]) => [h, l.map(x => all.find(p => p.handle === x)).filter(p => p && sizesIn(p.handle) > 0)]).filter(c => c[1].length);
  return cols.length ? `<section class="bday" aria-labelledby="bdayH"><h2 id="bdayH">Birthday gifts for him and her</h2><p>Choose a piece drawn from a place they know. Mark the order as a gift and we add a card with your message.</p><div class="bday-c">${cols.map(([h, l]) => `<div><h3>${h}</h3><ul>${l.map(p => `<li><a href="/products/${p.handle}/">${esc(String(p.plain || p.name).replace(/&amp;/g, '&').replace(/ \u2014 /, ', '))}</a> <span class="sb-price" data-handle="${p.handle}" data-aed="${p.price}">AED ${p.price}</span></li>`).join('')}</ul></div>`).join('')}</div></section>
<style>.bday{margin:26px auto 8px}html body.ls-page .bday h2{margin:0 0 8px;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:500;font-size:var(--h-h2)!important;line-height:1.2!important;color:var(--h-ink)}html body.ls-page .bday h3{margin:14px 0 4px;font:600 var(--h-lead)/1.3 Archivo,SB Fallback,system-ui,sans-serif;color:var(--h-ink)}html body.ls-page .bday :is(p,li){font:400 var(--h-body)/1.6 Archivo,SB Fallback,system-ui,sans-serif;color:var(--h-ink)}html body.ls-page .bday p{margin:0}.bday ul{margin:0;padding:0;list-style:none}.bday li{padding:8px 0;border-top:1px solid rgba(17,26,31,.14)}.bday li a{color:#3B2F5C;text-underline-offset:3px}.bday li .sb-price{white-space:nowrap}@media(min-width:700px){.bday-c{display:grid;grid-template-columns:1fr 1fr;gap:28px}}</style>` : '';
}
COMMERCE.forEach(P => {
  const canonical = `${SITE}/${P.slug}/`;
  const jsonld = [
    { "@context": "https://schema.org", "@type": Array.isArray(P.items) ? "CollectionPage" : "WebPage", "name": P.h1, "description": P.desc, "url": canonical },   /* r185 (8 Dec 2026, SEO audit): a page of products is a CollectionPage */
    ...(Array.isArray(P.items) ? [{ "@context": "https://schema.org", "@type": "ItemList", "name": P.h1, "itemListElement": P.items.map((id, i) => { const pr = PRODUCTS_ALL.find(x => x.id === id); return pr ? { "@type": "ListItem", "position": i + 1, "name": pr.name, "url": `${SITE}/products/${id}/` } : null; }).filter(Boolean)
      .concat(P.newList ? P.newList().map((p, i) => ({ "@type": "ListItem", "position": P.items.length + i + 1, "name": p.plain, "url": `${SITE}/products/${p.handle}/` })) : []) }] : []),
    { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
      { "@type": "ListItem", "position": 2, "name": P.h1, "item": canonical }
    ] }
  ];
  if (P.faqs && P.faqs.length) {
    jsonld.push({ "@context": "https://schema.org", "@type": "FAQPage",
      "mainEntity": P.faqs.map(q => ({ "@type": "Question", "name": q[0], "acceptedAnswer": { "@type": "Answer", "text": q[1] } })) });
  }
  /* the size guide keeps its essay open (people come to read it); the buying
     pages fold theirs under the products */
  /* r170 (29 Nov 2026, text panel): the size guide's essays fold closed too; they stay in the page for search */
  const sectionsHtml = foldsBlock(P.sections, P.slug === 'size-guide' ? 'More on fit' : (P.foldsTitle || 'Fabric, cut and make'));
  const faqHtml = (P.faqs && P.faqs.length)
    ? `<section class="faq"><h2>Frequently asked questions</h2>${P.faqs.map(q => `<details${q[2] ? ` data-sb-until="${q[2]}"` : ''}><summary>${esc(q[0])}</summary><p>${esc(q[1])}</p></details>`).join('')}</section>` : '';
  const body = `
  <section class="loc-hero${P.slug === 't-shirts' ? ' lh-tight' : ''}" style="--hero-grad:${CAT_BG[P.cat]}">
    <div class="glow"></div><svg class="dune-far" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true"><path fill="#111A1F" d="M0,220 C300,150 560,250 820,200 C1080,150 1300,220 1440,190 L1440,320 L0,320 Z"/></svg><svg class="dune-near" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true"><path fill="#111A1F" d="M0,270 C320,210 620,290 940,250 C1180,220 1330,270 1440,255 L1440,320 L0,320 Z"/></svg><div class="grain"></div><div class="loc-hero-inner">
      <nav class="crumbs"><a href="/">Home</a> &rsaquo; <span>${esc(P.h1)}</span></nav>
      <div class="loc-emoji">${P.emoji}</div>
      <h1>${esc(P.h1).replace(/(\S+-\S+)/g, '<span style="white-space:nowrap">$1</span>')}</h1>
      <p class="lede">${P.lede ? esc(P.lede) : DESCRIPTOR.replace(/\.$/, '') + ', inspired by the landscapes of the UAE'}</p>
    </div>
  </section>
  ${P.under ? `<!--under--><p class="ho-u">${esc(P.under())}</p><style>html body.ls-page .ho-u{max-width:820px;margin:0 auto;padding:18px 16px;font:500 17px/1.6 Archivo,SB Fallback,system-ui,sans-serif;color:#111A1F}</style><!--/under-->` : ''}
  <main>
    ${''/* 10 Nov 2026 (Stage 3): the 'Pick your place' strip on /t-shirts/ showed the three Founding tees a second time, above the grid; the grid is now the first thing under the opener */}
    ${P.catNav || Array.isArray(P.items) ? '' : `<div class="content">${paras(P.intro)}</div>`}
    ${/* 12 Oct 2026 (SEO and UX pass): on /t-shirts/ the five fit and theme tiles sat above the grid, so the first price was at 1,240 px on a phone. The grid now comes first. */''}${/^(gifts|christmas-gifts)$/.test(P.slug) ? GIFT_CARD : ''}${/^(national-day|gifts|christmas-gifts)$/.test(P.slug) ? GIFT_CHIPS : ''}${P.sizeTable ? '' : HEROES.OPEN[P.slug] ? houseGrid({ founding: PRODUCTS_ALL.filter(p => p.garment !== 'polo').sort((a, b) => (a.order || 0) - (b.order || 0)), news: P.newList ? P.newList() : [], fits: true, label: P.h1, note: require('./preorder-page.js').newLede() }) : `${collectionBlock(null, P.slug === 't-shirts')}
    ${P.newList ? require('./preorder-page.js').newBlock({ list: P.newList(), heading: P.newHeading || 'Sahel, the Coast Edition: four new tees', lede: require('./preorder-page.js').newLede(), fitsLabel: !!P.newFits }) : ''}`}
    ${P.catNav ? `<nav class="catnav" aria-label="Shop by category">
      <a href="/t-shirts/regular/"><b>Regular fit</b><span>Straight cut, set shoulder</span></a>
      <a href="/t-shirts/oversized/"><b>Oversized fit</b><span>True drop shoulder</span></a>
      <a href="/polos/"><b>Polos</b><span>The Sahra Polo &middot; The Sahel Polo</span></a>
      <a href="/hoodies/"><b>Hoodies</b><span>Falcon, flamingo and coast designs</span></a>
      <a href="/activewear/"><b>Activewear</b><span>Sahra Trail</span></a>
      <a href="/mountain-t-shirts/"><b>Mountain t-shirts</b><span>The Hajar range, printed</span></a>
      <a href="/desert-t-shirts/"><b>Desert t-shirts</b><span>Liwa dunes &middot; Al Quaa night sky</span></a>
    </nav><h2 class="places-h">Shop by emirate</h2><nav class="catnav" aria-label="Shop by emirate">
      <a href="/dubai/"><b>Dubai</b><span>Al Qudra, Ras Al Khor, the Creek</span></a>
      <a href="/abu-dhabi/"><b>Abu Dhabi</b><span>Liwa, Al Quaa, the Empty Quarter</span></a>
      <a href="/sharjah/"><b>Sharjah</b><span>Khor Fakkan Bay</span></a>
      <a href="/ras-al-khaimah/"><b>Ras Al Khaimah</b><span>Al Hamra and the Hajar</span></a>
      <a href="/fujairah/"><b>Fujairah</b><span>Al Aqah Reef</span></a>
    </nav>` : ''}
    ${P.birthday ? birthdayBlock() : ''}
    ${P.catNav || Array.isArray(P.items) ? `<div class="content">${paras(P.intro)}</div>` : ''}
    ${P.slug === 't-shirts' ? RV.homepageBand({ compact: true }) : ''}
    ${P.sizeTable ? sizeFinderTop() : ''}
    ${P.sizeTable ? `${/* r170 (29 Nov 2026, text panel): the three charts as tabs, one at a time; every chart stays in the page for search.
       The tab opens from the address (#founding, #sahel, #trail) or from the product page the shopper came from. */''}<nav class="sg-jump sg-tabs" role="tablist" aria-label="Size charts"><a role="tab" href="#founding" data-tab="founding">Founding Edition</a><a role="tab" href="#sahel" data-tab="sahel">Sahel</a><a role="tab" href="#trail" data-tab="trail">Sahra Trail</a></nav>
    <section class="guide-sec sg-tp" id="founding" role="tabpanel"><h2>Founding Edition</h2><p class="sgintent">Al Quaa Galaxy, Hajar Mountains, Empty Quarter and the Sahra Polo.</p>${sizeTableHtml()}</section>
    <section class="guide-sec sg-tp" id="sahel" role="tabpanel"><h2>Sahel, the Coast Edition</h2><p class="sgintent">The Khor Fakkan Bay, Al Hamra Pearl Diver, Al Aqah Reef, Al Qudra Lakes and Shams tees, the Barr &amp; Bahr, Ras Al Khor and Khor Fakkan hoodies, and the Sahel Polo, which has the Relaxed tee sizes.</p>${SAHEL_SZ.block('teeRegular', { heading: true, guide: true })}${SAHEL_SZ.block('teeOversized', { heading: true, guide: true })}${SAHEL_SZ.block('teeSuperOversized', { heading: true, guide: true })}${SAHEL_SZ.block('hoodieOversized', { heading: true, guide: true })}${SAHEL_SZ.block('hoodie', { heading: true, guide: true })}<style>${SAHEL_SZ.CSS}.sg-jump{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 6px}.sg-jump a{display:inline-flex;align-items:center;min-height:40px;padding:0 18px;border:1px solid #111A1F;border-radius:0;color:#111A1F;text-decoration:none;font:500 14px Archivo,SB Fallback,system-ui,sans-serif}#founding,#sahel,#trail{scroll-margin-top:96px}${TRAIL_SZ.CSS}</style></section>
    <section class="guide-sec sg-tp" id="trail" role="tabpanel"><h2>Sahra Trail</h2><p class="sgintent">The Sahra Trail Tee and 2-in-1 Short, and the Kit, where you choose a size for each. The Trailhead Bag is one size.</p>${TRAIL_SZ.block('all', { guide: true })}</section>
    ${measureHtml()}${SG_TABS}` : ''}
    ${P.gsmTable ? `<section class="guide-sec" id="gsm-table"><h2>Every <span style="white-space:nowrap">t-shirt</span> weight, compared</h2><p class="sgintent">GSM is grams per square metre &mdash; how much a square metre of the cloth weighs. It is the single most useful number on a t-shirt spec, and almost nobody selling t-shirts in the UAE explains it. Here is the whole scale.</p>${gsmTableHtml()}</section>` : ''}
    ${sectionsHtml}
    ${/* r222: five links on /gifts/ fill their rows at every width: the last one takes the free space */''}${P.slug === 'gifts' ? '<style>html body .catnav.cn5 a{align-items:flex-start!important;text-align:start}@media(max-width:999px){.cn5 a:last-child:nth-child(odd){grid-column:span 2}}@media(min-width:1000px){.catnav.cn5{grid-template-columns:repeat(5,1fr)}}</style>' : ''}${P.related ? `<nav class="catnav${P.slug === 'gifts' ? ' cn5' : ''}" aria-label="Related">${P.related.map(r => `<a href="${r[0]}"><b>${esc(r[1])}</b><span>${esc(r[2])}</span></a>`).join('')}</nav>` : ''}
    ${P.slug === 'gifts' ? CORP.gifts : P.slug === 't-shirts' ? CORP.both : ''}
    ${faqHtml}
    ${newsletterBlock()}
    <p class="back"><a href="/">Back to Sahra &amp; Beyond &rarr;</a></p>
  </main>`;
  write(`${P.slug}/index.html`, shell({ title: P.title, desc: P.desc, canonical, jsonld, bodyHtml: body, image: P.ogImage ? `${SITE}/${P.ogImage}` : undefined /* 7 Dec 2026: the Christmas page's share image */, activeNav: navKeyFor(P.slug), bodyClass: HEROES.OPEN[P.slug] ? 'buy-page ls-page' : 'buy-page' }));
});

/* ---------- /feed/ and /q/<slug>/ (4 Oct 2026) -------------------------------
   /feed/: every Instagram post from content/instagram.json, newest first, each with
   the page on the site it belongs to. One URL for the Instagram bio, crawlable and
   fast, instead of a link-in-bio service. Indexable, low priority in the sitemap.
   /q/<slug>/: a single post as a full step-through with a shop button, for pasting
   into WhatsApp replies instead of retyping the answer. noindex (a tool, not a page). */
(function instagramPages() {
  const posts = IG.all();
  if (posts.length) {
    const canonical = `${SITE}/feed/`;
    const title = 'From our Instagram: every post, and where it lives | Sahra & Beyond';
    const desc = 'Every Sahra & Beyond Instagram post in one place: the fit guide, the places behind the tees, Sahra Trail and Sahel, each linked to its page on the site.';
    const jsonld = [
      { "@context": "https://schema.org", "@type": "CollectionPage", "name": "From our Instagram", "description": desc, "url": canonical, "isPartOf": { "@id": SITE + '/#website' } },
      { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
        { "@type": "ListItem", "position": 2, "name": "From our Instagram", "item": canonical } ] }
    ];
    const body = `
  <main class="feed-main" style="max-width:1180px;margin:0 auto;padding:28px clamp(16px,4vw,40px) 60px">
    <nav class="crumbs" style="margin-bottom:14px"><a href="/">Home</a> &rsaquo; <span>From our Instagram</span></nav>
    ${IG.feedPageHtml()}
    ${newsletterBlock()}
  </main>`;
    write('feed/index.html', shell({ title, desc, canonical, jsonld, bodyHtml: body, activeNav: 'none', bodyClass: 'buy-page feed-page' }));
  }
  for (const Q of (IG.DATA.pages || [])) {
    const post = IG.byId(Q.post);
    if (!post || !post.slides.length || !fs.existsSync(path.join(ROOT, 'uploads', 'ig', post.id + '.webp'))) { console.log('  – /q/' + Q.slug + '/ skipped (no slides yet)'); continue; }
    const canonical = `${SITE}/q/${Q.slug}/`;
    const body = `
  <main class="q-main" style="max-width:640px;margin:0 auto;padding:28px 16px 60px;text-align:center">
    <p class="ig-eyebrow" style="margin-bottom:8px">Sahra &amp; Beyond &middot; quick answer</p>
    <h1 style="font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:600;font-size:clamp(30px,5vw,44px);line-height:1.05;margin:0 0 10px;text-wrap:balance">${esc(Q.h1)}</h1>
    <p class="lede" style="color:#5A6568;margin:0 auto 18px;max-width:46ch">${esc(Q.intro)}</p>
    ${IG.card(post, { big: true, eager: true, wear: false, sizes: '(max-width:760px) 92vw, 420px' })}
    <p style="font-size:13px;color:#5A6568;margin:10px 0 18px">Tap the right or left side of the card to step through. ${post.slides.length} slides.</p>
    <p style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><a class="book-btn" href="${esc(Q.shop[0])}">${esc(Q.shop[1])}</a><a class="book-btn alt" href="${esc(Q.second[0])}">${esc(Q.second[1])}</a></p>
    <p style="font-size:13.5px;color:#5A6568;margin-top:22px">Still unsure? <a href="https://wa.me/971585449946?text=${encodeURIComponent('Hi, a question about ' + Q.h1.toLowerCase())}" target="_blank" rel="noopener">WhatsApp us</a> your height and a shirt you like.</p>
  </main>`;
    write(`q/${Q.slug}/index.html`, shell({ title: Q.title + ' | Sahra & Beyond', desc: Q.intro, canonical, jsonld: [], bodyHtml: body, activeNav: 'none', bodyClass: 'buy-page q-page', noindex: true }));
  }
  console.log('  ✓ Instagram: ' + posts.length + ' post(s) with covers; strip ' + IG.strip().length + ', footer ' + IG.footerRow().length + (posts.length ? ', /feed/' : ''));
})();

/* ---------- /hoodies/ (live 23 Oct 2026; SEO handover item 19) --------------
   Faheem, 23 Oct 2026 (site review): "Publish, no GSM". The page states no fabric weight.
   Facts from MASTER_BRIEF (17 Sep 2026 hoodie spec and Decision Log): relaxed oversized
   drop-shoulder pullover, hip length, no drawcord, the mark embroidered centre chest, the
   UAE coastline embroidered across the back in sand thread, a printed lower-back scene,
   printed neck label. Size chart: the Sahel hoodie chart (sahel-sizing.js, 27 Oct 2026). The grid
   and the pre-order wording come from preorder-page.js, so they follow the same stages. */
(function buildHoodies() {
  const PO = require('./preorder-page.js');
  /* 31 Oct 2026: the two Super Oversized hoodies, on sale again; the Oversized hoodie fit is being re-cut (specimen.js PAUSED) */
  const list = PO.pickNew(p => /hoodie/.test(p.handle), true, false, true).sort((a, b) => (b.own ? 1 : 0) - (a.own ? 1 : 0));   /* 16 Dec 2026: the Liwa Falcon Hoodie first */
  const HPAUSED = !list.length;
  const canonical = `${SITE}/hoodies/`;
  const H = { h1: 'Hoodies in Dubai & the UAE',
    title: 'Hoodies in Dubai & UAE: Embroidered Coastline | Sahra & Beyond',
    desc: 'The new Al Hamra Pearl Diver and Liwa Falcon hoodies, with Barr & Bahr, Ras Al Khor and Khor Fakkan, in cotton fleece. AED 229, designed in the UAE.' };
  const faqs = [
    ['How much are the hoodies?', 'Each is AED 229, in sizes S to XL. Delivery is free across the UAE.'],
    HPAUSED ? ['Can I order one now?', 'Not just now. We are adjusting the fit of both hoodies, and they will be back soon. Message us on WhatsApp if you would like to hear when they return.'] : ['When do they ship?', 'The hoodies are in stock and ship the next working day, with free delivery across the UAE.'],
    ['What size should I take?', 'There are two fits. Super Oversized has a dropped shoulder, and most people take one size down from their usual size: 24.5 inches across the chest at S, 25.5 at M, 26.5 at L and 28 at XL, laid flat. Oversized, our original hoodie cut, is closer: take your usual size, from 23 inches at S to 26.5 at XL. Measure a hoodie you like and match the number. Returns and size exchanges within the UAE are free within 30 days of delivery, subject to stock.']
  ];
  const jsonld = [
    { "@context": "https://schema.org", "@type": "CollectionPage", "name": H.h1, "description": H.desc, "url": canonical },
    { "@context": "https://schema.org", "@type": "ItemList", "itemListElement": list.map((p, i) => ({ "@type": "ListItem", "position": i + 1, "name": p.plain, "url": `${SITE}/products/${p.handle}/` })) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
      { "@type": "ListItem", "position": 2, "name": H.h1, "item": canonical } ] },
    { "@context": "https://schema.org", "@type": "FAQPage", "mainEntity": faqs.map(q => ({ "@type": "Question", "name": q[0], "acceptedAnswer": { "@type": "Answer", "text": q[1] } })) }
  ];
  const body = `
  <section class="loc-hero" style="--hero-grad:${CAT_BG.Coast}">
    <div class="loc-hero-inner">
      <nav class="crumbs"><a href="/">Home</a> &rsaquo; <span>${esc(H.h1)}</span></nav>
      <h1>${esc(H.h1)}</h1>
      <p class="lede">New: the Liwa Falcon and Al Hamra Pearl Diver hoodies. And the Barr &amp; Bahr, Ras Al Khor and Khor Fakkan hoodies, with the UAE coastline embroidered</p>
    </div>
  </section>
  <main>
    ${houseGrid({ news: list, label: H.h1, note: HPAUSED ? 'We are adjusting the fit of both hoodies, so they are not on sale just now. They will be back soon.' : PO.newLede() })}
    <div class="content"><p><strong>New: the <a href="/products/liwa-falcon-hoodie-oversized/">Liwa Falcon Hoodie</a>.</strong> A saker falcon carries Liwa across the back, with Moreeb Dune, the palms and Suhail over the dunes, and the Sahra mark is embroidered on the chest. Black (Jet Set), AED 229, Oversized in sizes S to XL.</p><p><strong>New: the <a href="/products/al-hamra-pearl-diver-hoodie-oversized/">Al Hamra Pearl Diver Hoodie</a>.</strong> Across the back, a dhow waits on the surface while a pearl diver follows the rope down to the oyster beds, and the Sahra mark is embroidered on the chest. Navy (Estate Blue), AED 229, Oversized in sizes S to XL.</p></div>
    <div class="content"><p>The first hoodies from Sahra &amp; Beyond are part of Sahel, the Coast Edition, designed in the UAE. There are three: the Barr &amp; Bahr Hoodie and the Khor Fakkan Hoodie in Black (Salute), and the Ras Al Khor Hoodie in Navy (Estate Blue), each AED 229 in sizes S to XL. All three carry the UAE coastline embroidered across the back in sand thread, and each has its own scene printed on the lower back.</p></div>
    <section class="guide-sec"><h2>The cut</h2><div class="content"><p>Two fits. Super Oversized: a roomy pullover with a dropped shoulder and a long, loose body; most people take one size down from their usual size. Oversized: our original hoodie cut, relaxed but closer; take your usual size. The Ras Al Khor Hoodie comes in both, the Barr &amp; Bahr in Super Oversized, and the Khor Fakkan, Liwa Falcon and Al Hamra Pearl Diver in Oversized. There is no drawcord and no hardware anywhere on it, so nothing crosses the mark embroidered at the centre of the chest. The neck label is printed rather than sewn in, so there is no tag to scratch.</p><p>Super Oversized runs from 24.5&Prime; across the chest (S) to 28&Prime; (XL), measured flat, and Oversized from 23&Prime; to 26.5&Prime;. <a href="/size-guide/#sahel">See the Sahel size chart</a>. If you are still unsure of your size, <a href="https://wa.me/971585449946?text=${encodeURIComponent('Hi, a size question about the Sahel hoodies before I order.')}" target="_blank" rel="noopener">message us before you order</a>.</p></div></section>
    <section class="guide-sec"><h2>The coastline on the back</h2><div class="content"><p>Across the upper back runs the whole UAE coastline in a single line of sand thread, with Sahel written beneath it in Arabic and English. On the lower back, each hoodie carries its own printed scene. The <a href="/products/barr-and-bahr-hoodie/">Barr &amp; Bahr Hoodie</a> carries the crossing between land and sea: contour-line dunes running down into a stream and a wave (in the Gulf, barr is the open land and bahr is the sea). The <a href="/products/ras-al-khor-hoodie/">Ras Al Khor Hoodie</a> has greater flamingos at dusk at <a href="/locations/ras-al-khor/">Ras Al Khor</a>, the wetland where Dubai Creek ends. The <a href="/products/khor-fakkan-hoodie-oversized/">Khor Fakkan Hoodie</a> carries <a href="/locations/khor-fakkan-beach/">Khor Fakkan</a> Bay, the mountains coming down to one sweep of sand, as on our Khor Fakkan Bay Tee.</p></div></section>
    <section class="guide-sec"><h2>For cool desert and mountain nights</h2><div class="content"><p>Winter nights in the desert and up in the mountains get properly cold: Jebel Jais has recorded temperatures below freezing. If you are camping this season, our <a href="/camping/">camping guide</a> covers the rules by emirate, and the <a href="/stargazing/">stargazing guide</a> the darkest nights; the <a href="/locations/jebel-jais/">Jebel Jais guide</a> has the month-by-month temperatures.</p></div></section>
    ${SAFARI.link}
    <section class="faq"><h2>Frequently asked questions</h2>${faqs.map(q => `<details><summary>${esc(q[0])}</summary><p>${esc(q[1])}</p></details>`).join('')}</section>
    ${CORP.quiet}
    ${newsletterBlock()}
    <p class="back"><a href="/new/">Everything new: Sahel and Sahra Trail &rarr;</a></p>
  </main>`;
  write('hoodies/index.html', shell({ title: H.title, desc: H.desc, canonical, jsonld, bodyHtml: body, activeNav: 'none', bodyClass: 'buy-page ls-page', image: `${SITE}/assets/preorder/og/ph-barr-01-back-og.jpg` }));
})();

/* ---------- /accessories/ and /activewear/ (23 Oct 2026) -------------------
   Faheem: "The trailhead bag should also be listed on accessories page. Also all products sub menu should
   also have active wear category leading to trail products." Two small category pages, the cards drawn by
   preorder-page.js so prices and the 28 Oct stages match everywhere else. */
(function buildAccessoriesActivewear() {
  const PO = require('./preorder-page.js');
  const page = ({ slug, h1, title, desc, lede, grad, block, body, items, faqs, extraLd }) => {
    const canonical = `${SITE}/${slug}/`;
    const jsonld = [
      { "@context": "https://schema.org", "@type": "CollectionPage", "name": h1, "description": desc, "url": canonical },
      { "@context": "https://schema.org", "@type": "ItemList", "itemListElement": items.map((x, i) => ({ "@type": "ListItem", "position": i + 1, "name": x[0], "url": SITE + x[1] })) },
      { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
        { "@type": "ListItem", "position": 2, "name": h1, "item": canonical } ] } ];
    /* 20 Nov 2026: a landing page may carry questions, shown on the page and marked up for Google */
    if (extraLd) jsonld.push(...extraLd);   /* 23 Nov 2026: the activewear page names the Sahra Trail brand for Google */
    if (faqs && faqs.length) jsonld.push({ "@context": "https://schema.org", "@type": "FAQPage", "mainEntity": faqs.map(q => ({ "@type": "Question", "name": q[0], "acceptedAnswer": { "@type": "Answer", "text": q[1] } })) });
    const faqHtml = faqs && faqs.length ? `<section class="faq content"><h2>Frequently asked questions</h2>${faqs.map(q => `<details><summary>${esc(q[0])}</summary><p>${esc(q[1])}</p></details>`).join('')}</section>` : '';
    const html = `
  <section class="loc-hero" style="--hero-grad:${CAT_BG[grad]}">
    <div class="loc-hero-inner">
      <nav class="crumbs"><a href="/">Home</a> &rsaquo; <span>${esc(h1)}</span></nav>
      <h1>${esc(h1)}</h1>
      <p class="lede">${lede}</p>
    </div>
  </section>
  <main>
    ${block}
    ${body}
    ${faqHtml}
    ${newsletterBlock()}
    <p class="back"><a href="/shop/">All products &rarr;</a></p>
  </main>`;
    write(`${slug}/index.html`, shell({ title, desc, canonical, jsonld, bodyHtml: html, activeNav: 'none', bodyClass: 'buy-page ls-page' }));
  };
  /* Accessories: the Sahra Tote (its own page, /tote/) and the Trailhead Bag */
  const bag = PO.pickNew(p => p.handle === 'trailhead-bag');
  page({ slug: 'accessories', h1: 'Accessories', grad: 'Dunes',
    title: 'Accessories: Canvas Tote and Drawstring Bag | Sahra & Beyond',
    desc: 'The Sahra Tote and the Trailhead Bag from Sahra Trail: natural canvas bags designed in the UAE, AED 50 each. Free delivery across the UAE on orders over AED 100.',
    lede: 'Two canvas bags: the Sahra Tote and the Trailhead Bag',
    block: houseGrid({ pre: toteCard, news: bag, fits: false, label: 'Canvas bags' }),
    body: `<div class="content"><p>The Sahra Tote is natural canvas with our mark and wordmark printed in terracotta, flat-bottomed with long shoulder handles. It comes free with every order without a Sahra Trail piece, and you can buy a second one here. The Trailhead Bag is the Sahra Trail drawstring bag: natural canvas with the Two Ridges mark printed in sand, and rope drawstrings that carry it on your back. It comes free with any Sahra Trail tee, short or Kit, one per order and in place of the tote, and you can buy one on its own here.</p></div>`,
    items: [['The Sahra Tote', '/tote/'], ['The Trailhead Bag', '/products/trailhead-bag/']] });
  /* Activewear: every Sahra Trail piece */
  const trail = PO.pickNew(p => p.line === 'trail');
  /* 20 Nov 2026 (SEO check, Faheem: "Go ahead"): the thinnest product page grew a buying guide and questions, in plain words and
     only with facts from the product data; Sahra Trail's fabric is left out until the supplier spec arrives (18 Nov). */
  /* 23 Nov 2026 (Faheem: "Why aren't we showing up in search when we search 'UAE based activewear brand'"; chose the
     activewear pages rework): /activewear/ is the page for "UAE activewear brand" searches and says plainly what Sahra Trail
     is and where it is from; /trail/ takes "trail running clothing UAE". Facts only, no performance claims (Trail rule). */
  const TRAIL_FAQ = [
    ['Is Sahra Trail a UAE brand?', 'Yes. Sahra Trail is the activewear line of Sahra & Beyond, a clothing brand based in the UAE, and every piece is designed in the UAE. Orders ship from the UAE, next working day across the Emirates.'],
    ['What activewear does Sahra Trail make?', 'Running and trail wear: the Sahra Trail Tee, a running T-shirt; the Sahra Trail 2-in-1 Short, running shorts with an inner liner and a phone pocket; and the Kit, which pairs them. The Trailhead Bag, a canvas drawstring bag, comes free with any Sahra Trail order.'],
    ['Who is Sahra Trail for?', 'Runners and hikers in the UAE, on roads, trails and wadis. The tee and the short are cut for men, in sizes S to XL.'],
    ['What is in the Sahra Trail range?', 'The Sahra Trail Tee (AED 139), the Sahra Trail 2-in-1 Short (AED 169) and the Kit with both (AED 279). Every Sahra Trail order comes with the Trailhead Bag free, in place of the Sahra Tote.'],
    ['What sizes are the tee and the short?', 'Both come in S, M, L and XL, in a men’s cut. Sahra Trail has its own size chart, separate from our cotton tees, and the size finder on each page works from your height and weight.'],
    ['How much do I save with the Kit?', 'Bought apart, the tee and the short are AED 308. The Kit is AED 279, so it saves AED 29, and you choose a size for each piece.'],
    ['What is in the 2-in-1 Short?', 'An outer short with a hidden inner liner, a phone pocket bonded to the liner, a zip pocket for keys and cards, and an internal drawcord.'],
    ['What are they made of?', 'The tee is 95% polyester and 5% elastane. The short has a woven outer in 95% polyester and 5% elastane, with four-way stretch, and a knit liner in 87% polyester and 13% elastane.'],
    ['Where can I buy running shorts in the UAE?', 'Here: the Sahra Trail 2-in-1 Short is AED 169, with a hidden inner liner, a phone pocket bonded to the liner, a zip pocket for keys and an internal drawcord. It ships next working day across the UAE.'],
    ['Do you make a t-shirt for hiking in the UAE?', 'The Sahra Trail Tee is our tee for running and the trail, in a men’s cut, S to XL. Our cotton graphic tees, like the Hajar Mountains tee, are for the drive out and the evening after rather than the climb.'],
    ['How fast is delivery?', 'Delivery is free across the UAE on orders over AED 100, and orders placed before 2 pm arrive the next working day. Returns and size exchanges are free within 30 days in the UAE.']
  ];
  page({ slug: 'activewear', h1: 'Activewear, designed in the UAE', grad: 'Mountains',
    title: 'UAE Activewear Brand: Running Tops & Shorts | Sahra Trail',   /* r185 (8 Dec 2026, SEO): + running tops and shorts ("trail running tops/shorts uae" had no page); keeps the r157 brand words */
    desc: 'Running clothes designed in the UAE: the Sahra Trail running top, 2-in-1 running shorts with a phone pocket, and the Kit. Free UAE delivery over AED 100.',
    lede: 'Sahra Trail: running and trail wear from Sahra &amp; Beyond, a homegrown UAE brand',
    extraLd: [BE.trailBrand(), BE.org()],   /* 24 Nov 2026: the shared brand description (brand-entity.js) */
    block: houseGrid({ news: trail, fits: false, label: 'Sahra Trail', note: PO.trailLede() + ' <a href="/trail/">About Sahra Trail</a>.' }),
    faqs: TRAIL_FAQ,
    body: `<div class="content">
      <h2>A homegrown UAE activewear brand</h2>
      <p>Sahra Trail is the activewear and sportswear line of Sahra &amp; Beyond, a clothing brand based in the UAE. It makes running and trail wear for the trails, wadis and ridges of the Emirates, and for the early run before work: a running tee, 2-in-1 running shorts and the Kit that pairs them. Every piece is designed in the UAE, carries the reflective Two Ridges symbol and ships from the UAE, next working day across the Emirates.</p>
      <h2>Where to run</h2>
      <p>Our <a href="/trail/running-in-the-uae/">guide to trail running in the UAE</a> covers the season, the mountain safety rules and eleven hiking routes, and <a href="/trail/hikes/">UAE hikes, by grade</a> gives the distance, climb, time and trailhead for eleven routes in Sharjah, Fujairah and Ras Al Khaimah. For the drive out and the evening after, see our <a href="/hiking-t-shirts/">hiking t-shirts</a>.</p>
      <h2>Running top: the Sahra Trail Tee</h2>
      <p>A running T-shirt in powder blue with an ocean-inspired print, in 95% polyester and 5% elastane. Raglan sleeves let your arms swing freely, mesh panels run down the sides, the seams are covered so they sit flat against the skin, and the Two Ridges symbol under the collar is reflective. <a href="/products/sahra-trail-tee/">The Sahra Trail Tee, AED 139 &rarr;</a></p>
      <h2>Running shorts: the Sahra Trail 2-in-1 Short</h2>
      <p>Running shorts in charcoal with a wave-inspired graphic. The outer is woven, 95% polyester and 5% elastane, with four-way stretch; inside is a hidden knit liner, 87% polyester and 13% elastane, with a phone pocket bonded to it, so your phone does not bounce; there is a zip pocket for keys and cards, and an internal drawcord. <a href="/products/sahra-trail-2-in-1-short/">The 2-in-1 Short, AED 169 &rarr;</a></p>
      <h2>The Kit and the Trailhead Bag</h2>
      <p>The Kit is the tee and the short together for AED 279, AED 29 less than buying them apart, with a size chosen for each. The Trailhead Bag, a natural canvas drawstring bag with rope straps for kit, water and keys, comes free with any Sahra Trail order, one per order, and is AED 50 on its own. <a href="/products/sahra-trail-kit/">The Kit &rarr;</a> &middot; <a href="/products/trailhead-bag/">The Trailhead Bag &rarr;</a></p>
      <h2>Sizing</h2>
      <p>The tee and the short come in S to XL, in a men’s cut, on <a href="/size-guide/#trail">their own size chart</a>. <a href="https://wa.me/971585449946?text=${encodeURIComponent('Hi, a size question about Sahra Trail before I order.')}" target="_blank" rel="noopener">Message us</a> if you are unsure of your size.</p>
    </div>`,
    items: trail.map(p => [p.plain, `/products/${p.handle}/`]) });

  /* r185 (8 Dec 2026, SEO audit: Faheem chose "Press page + pitch drafts"). The audit found no site links to us at all; a page a
     journalist can quote from (facts, prices, the place behind each design, one contact) is what the pitches point to.
     No founder name (not agreed). "Designed in the UAE. Made in Pakistan." as on the product pages (27 Nov). Prices come from the
     catalogue, so they cannot go stale. */
  {
    const canonical = `${SITE}/press/`;
    const fe = PRODUCTS_ALL.filter(p => p.garment === 'tee');
    const feFrom = Math.min(...fe.map(p => Number(p.price) || 999));
    const all = PO.pickNew(() => true, true);
    const minTee = Math.min(feFrom, ...all.filter(p => / Tee/.test(p.plain) && p.line !== 'trail').map(p => Number(p.price)));
    const hoodie = all.find(p => /Hoodie/.test(p.plain));
    const PLACES = [
      ['Al Quaa, Al Ain', 'Al Quaa Galaxy Tee', 'One of the darkest skies you can drive to; printed direct to garment', '/locations/al-quaa-desert/'],
      ['Wadi Naqab, Ras Al Khaimah', 'Hajar Mountains Tee', 'The peaks above the wadi; printed direct to garment', '/locations/wadi-naqab/'],
      ['Liwa', 'Empty Quarter Tee and Liwa Falcon Hoodie', 'The edge of the Rub al Khali; the tee embroidered, the hoodie a saker falcon printed across the back', '/locations/liwa/'],
      ['Khor Fakkan', 'Khor Fakkan Bay Tee and Hoodie', 'The east-coast bay and its corniche', '/locations/khor-fakkan-beach/'],
      ['Al Jazirah Al Hamra, Ras Al Khaimah', 'Al Hamra Pearl Diver Tee and Hoodie', 'The old pearling village', '/locations/al-jazirah-al-hamra/'],
      ['Al Aqah, Fujairah', 'Al Aqah Reef Tee', 'The reef off the Fujairah shore', '/fujairah-beaches/'],
      ['Al Qudra, Dubai', 'Al Qudra Lakes Tee', 'The desert lakes south of the city', '/locations/love-lake/'],
      ['Ras Al Khor, Dubai', 'Ras Al Khor Hoodie', 'The flamingo reserve at the head of the creek', '/locations/ras-al-khor/']
    ];
    /* r197 (17 Dec 2026, 18 Dec handoff; Faheem chose "Press page and brand names"): the lockup, the one-line boilerplate, the
       name as people spell it, best sellers (the homepage eight) and the Passport */
    const PRESS_BEST = ['liwa-falcon-hoodie-oversized', 'ras-al-khor-hoodie', 'sahra-trail-kit', 'khor-fakkan-bay-tee-regular', 'barr-and-bahr-hoodie', 'hajar-mountains-regular', 'empty-quarter-regular', 'al-aqah-reef-tee-regular'];
    const h1 = 'Press', title = 'Press and Media | Sahra & Beyond, a Clothing Brand from the UAE';
    const desc = 'Press information for Sahra & Beyond, a clothing brand designed in the UAE: the brand in brief, the places behind the designs, prices, photographs and the press contact.';
    const facts = [
      ['Brand', 'Sahra &amp; Beyond (<span lang="ar">صحراء وما بعدها</span>), also written Sahra and Beyond, with Sahra Trail, its activewear line'],
      ['Website', '<a href="/" dir="ltr">sahraandbeyond.ae</a>'],
      ['What it makes', 'T-shirts, polos and hoodies, most drawn from real places in the UAE, and running and hiking wear'],
      ['Ranges', 'The Founding Edition (three tees and the Sahra Polo); Sahel, the Coast Edition (nine pieces); Sahra Trail'],
      ['Prices', `Tees from AED ${minTee}; any two AED 199 tees for AED 359; hoodies AED ${hoodie ? hoodie.price : 229}`],
      ['Where it is made', 'Designed in the UAE. Made in Pakistan.'],
      ['Based', 'Sharjah Publishing City Free Zone, Sharjah, UAE'],
      ['Where to buy', 'Online at <a href="/">sahraandbeyond.ae</a>, with next-working-day delivery across the UAE and shipping to the GCC and worldwide'],
      ['Instagram', '<a href="https://instagram.com/sahraandbeyond.ae" rel="noopener" dir="ltr">@sahraandbeyond.ae</a>']
    ];
    const jsonld = [
      { "@context": "https://schema.org", "@type": "AboutPage", "name": "Press and media", "description": desc, "url": canonical, "about": { "@id": SITE + "/#organization" } },
      { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
        { "@type": "ListItem", "position": 2, "name": h1, "item": canonical } ] } ];
    const html = `
  <section class="loc-hero" style="--hero-grad:${CAT_BG.Dunes}">
    <div class="loc-hero-inner">
      <nav class="crumbs"><a href="/">Home</a> &rsaquo; <span>${h1}</span></nav>
      <h1>${h1}</h1>
      <p class="lede">The brand in brief, the places behind the designs, and who to contact</p>
    </div>
  </section>
  <main>
    <div class="content press">
      <p class="press-lock"><img src="/logo/mark-full-dark.png" alt="Sahra &amp; Beyond" width="375" height="160"></p>
      <p>Sahra &amp; Beyond is a clothing brand from the UAE. Most designs start at a real place in the Emirates, the kind people drive out to on a weekend, and each of those places has a free guide on this site to getting there. This page is for journalists, editors and creators. Everything on it may be quoted.</p>
      <h2>In one line</h2>
      <p class="press-bp">Sahra &amp; Beyond: Wear a place, not a logo. Designed in the UAE for everyone who loves it.</p>
      <h2>In brief</h2>
      <dl class="press-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <h2>The places behind the designs</h2>
      <div class="press-tw"><table class="press-t"><thead><tr><th scope="col">Place</th><th scope="col">Piece</th><th scope="col">What it shows</th></tr></thead><tbody>${PLACES.map(([pl, pc, w, u]) => `<tr><td><a href="${u}">${pl}</a></td><td>${pc}</td><td>${w}</td></tr>`).join('')}</tbody></table></div>
      <h2>Story ideas</h2>
      <p><b>Gifts that are not souvenirs.</b> ${GS.pageLive() ? 'For New Year, a leaving gift or a visitor' : 'For a leaving gift or a visitor'}: a tee drawn from a place they have been, rather than a skyline and a camel. See our ${GS.pageLive() ? '<a href="/christmas-gifts/">New Year gifts</a> and ' : ''}<a href="/gifts/">gifts from the UAE</a>.</p>
      <p><b>A t-shirt you can visit.</b> Each place we have drawn has its own guide: how to get there, when to go and what to pack. <a href="/places/">All places</a>.</p>
      <p><b>Running and hiking in the UAE.</b> Sahra Trail makes a running tee and 2-in-1 shorts for the Hajar trails, with <a href="/trail/hikes/">eleven UAE hikes, graded</a>.</p>
      <p><b>A passport for the places.</b> The <a href="/passport/">Sahra Passport</a> gives a stamp, and store credit, for each place a customer visits.</p>
      <h2>Best sellers</h2>
      <ul class="press-best">${PRESS_BEST.map(h => pieceInfo(h)).filter(Boolean).map(t => `<li><a href="/products/${t.h}/">${esc(t.name)}</a>, AED ${esc(String(t.price))}</li>`).join('')}</ul>
      <h2>Photographs, logo and samples</h2>
      <p>We can send high-resolution product and lifestyle photographs, the logo, and samples for review, on request.</p>
      <h2>Press contact</h2>
      <p>Email <a href="mailto:hello@sahraandbeyond.ae">hello@sahraandbeyond.ae</a> with "Press" in the subject line.</p>
    </div>
    <p class="back"><a href="/shop/">All products &rarr;</a></p>
  </main>
  <style>.press-lock img{width:180px;height:auto;display:block;margin:0 0 6px}.press-bp{font-size:1.15em;font-weight:600}.press-best{padding-left:1.1em}.press-best li{margin:4px 0}.press-facts{display:grid;gap:0;margin:0 0 8px;border-top:1px solid currentColor;border-color:rgba(0,0,0,.12)}.press-facts>div{display:grid;grid-template-columns:minmax(110px,30%) 1fr;gap:12px;padding:10px 0;border-bottom:1px solid rgba(0,0,0,.12)}.press-facts dt{font-weight:600}.press-facts dd{margin:0}.press-tw{overflow-x:auto;margin:0 0 8px}.press-t{border-collapse:collapse;width:100%;font-size:.95em}.press-t th,.press-t td{text-align:start;vertical-align:top;padding:9px 10px 9px 0;border-bottom:1px solid rgba(0,0,0,.12)}.press-t th{font-weight:600}@media (max-width:520px){.press-facts>div{grid-template-columns:1fr;gap:2px}}</style>`;
    write('press/index.html', shell({ title, desc, canonical, jsonld, bodyHtml: html, activeNav: 'none', bodyClass: 'buy-page ls-page' }));
  }

  /* 24 Oct 2026 (Faheem, after the navigation panel): shop by Men and Women, and Under AED 150.
     No women's cuts exist, so the Women page is honest about it: the unisex tees, the Sahel hoodies
     (unisex) and the bags, with a size note. The Sahra Polo, the Sahel Polo and Sahra Trail are men's
     and appear on the Men page only (Faheem, 24 Oct; the polo rule of 23 Sep). PO.cut() is the source. */
  const founding = PRODUCTS_ALL.slice().sort((a, b) => (a.order || 99) - (b.order || 99));
  const foundingBlock = (list, h) => `<section class="nb" aria-label="The Founding Edition"><p class="nb-k">Founding Edition &middot; in stock</p><h2>${h}</h2><p class="nb-l">tees in Regular and Oversized fits${list.some(p => p.garment === 'polo') ? ', and the Sahra Polo' : ''}. Ships next working day across the UAE.</p>${catCards(list)}</section>`;
  const sizeNote = '<div class="content"><p><strong>About the fit.</strong> Our tees and hoodies are cut unisex, one cut worn by everyone, in sizes S to XL. Go by the chest measurement rather than the letter: lay a tee you already like flat and compare it with ours. <a href="/size-guide/">Find your size &rarr;</a></p></div>';
  const fItems = list => list.map(p => [p.name, `/products/${p.id}/`]);
  const nItems = list => list.map(p => [p.plain || p.name, `/products/${p.handle}/`]);
  const sahelAll = PO.pickNew(p => p.line === 'sahel', true);
  const ownAll = PO.pickNew(p => !!p.own, true, false, true);   /* 16 Dec 2026: the Liwa Falcon Hoodie (unisex) on /men/ and /women/ too */
  const trailWear = PO.pickNew(p => p.line === 'trail' && !p.oneSize);
  const accBlock = PO.newBlock({ list: bag, pre: toteCard, heading: 'Canvas bags', kicker: 'Accessories &middot; one size', more: '/accessories/', moreText: 'Accessories' });
  page({ slug: 'men', h1: 'Men\u2019s T-Shirts, Polos, Hoodies & Activewear', grad: 'Dunes',
    title: 'Men\u2019s T-Shirts, Polos & Activewear in the UAE | Sahra & Beyond',
    desc: 'Every Sahra & Beyond piece for men: unisex tees, the Sahra Polo and the Sahel Polo, five hoodies and Sahra Trail running wear. Designed in the UAE, free delivery across the UAE on orders over AED 100.',
    lede: 'Every piece we make: the tees and hoodies, the polos and Sahra Trail',
    block: houseGrid({ founding, news: ownAll.concat(sahelAll, trailWear), post: toteCard + bag.map(p => PO.designCards(p, false)).join(''), label: 'Men', note: PO.newLede() }),
    body: '<div class="content"><p><strong>About the fit.</strong> Our tees and hoodies are cut unisex, worn by everyone. The polos and Sahra Trail are cut for men. Everything comes in sizes S to XL, so go by the chest measurement rather than the letter. <a href="/size-guide/">Find your size &rarr;</a></p></div>',
    items: fItems(founding).concat(nItems(ownAll), nItems(sahelAll), nItems(trailWear), [['The Sahra Tote', '/tote/']], nItems(bag)) });
  /* the Women page leads each card with a photo of a woman wearing the tee where the shoot has one */
  const herFirst = p => { const ms = p.modelShots || [], h = ms.find(m => /front-her/.test(m.src)) || ms.find(m => /-her\./.test(m.src));
    return h ? Object.assign({}, p, { herFirst: true, imgMain: h.src, altMain: h.alt || p.altMain }) : p; };
  const wFounding = founding.filter(p => p.garment !== 'polo').map(herFirst);
  const wSahel = PO.pickNew(p => p.line === 'sahel' && PO.forWomen(p), true);
  page({ slug: 'women', h1: 'Women\u2019s T-Shirts & Hoodies', grad: 'Dunes',
    title: 'Women\u2019s T-Shirts & Hoodies in the UAE | Sahra & Beyond',
    desc: 'Sahra & Beyond tees and hoodies for women: cotton tees drawn from real UAE places, cut unisex in Regular and Oversized fits, five hoodies and canvas bags. Designed in the UAE.',
    lede: 'Our tees and hoodies are cut unisex. Go by the chest measurement in the size guide.',
    block: houseGrid({ founding: wFounding, news: ownAll.concat(wSahel), post: toteCard + bag.map(p => PO.designCards(p, false)).join(''), label: 'Women', note: PO.newLede(), order: ONE.womenFirst }),   /* r221 fixes: women in the photo first, then flat photos, then men */
    body: sizeNote,
    items: fItems(wFounding).concat(nItems(ownAll), nItems(wSahel), [['The Sahra Tote', '/tote/']], nItems(bag)) });
  const under = PO.pickNew(p => p.price < 150, true);
  /* 20 Nov 2026 (Faheem: "In main menu, there needs to be the 3 fit options which lead users to products with regular oversized
     or super oversized fits"; chose "Every piece in that fit" and a "Shop by fit" menu group): one page per fit, every
     garment cut that way (tees, polos, hoodies), one card per fit page, no fit switch. The polos are Regular (each is graded
     to its line's Regular tee chart). Sahra Trail and the bags have no fit and are left out. A piece sold out in every
     size is left out (content/stock.json). The words match the fit line on the product pages. */
  const STOCKF = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'stock.json'), 'utf8')).stock || {}; } catch (e) { return {}; } })();
  const soldOutAll = h => { const st = STOCKF[h]; return !!st && Object.keys(st).length > 0 && Object.keys(st).every(k => !st[k]); };
  const fitF = p => p.garment === 'polo' ? 'Regular' : /-oversized$/.test(p.id) ? 'Oversized' : 'Regular';
  const fitN = p => p.fit || (/polo/i.test(p.kind || '') ? 'Regular' : '');
  const FITS = [
    { slug: 'fit/regular', fit: 'Regular', h1: 'Regular and Relaxed fit', lede: 'Straight cut tees: Founding Edition in Regular, Sahel in Relaxed (cut roomier), and both polos',   /* 22 Nov 2026: the Sahel Regular is shown as Relaxed */
      title: 'Regular and Relaxed Fit T-Shirts and Polos in the UAE',
      desc: 'Straight cut tees from Sahra & Beyond: the Founding Edition in Regular, Sahel in Relaxed, and both polos. Designed in the UAE, S to XL. Free UAE delivery over AED 100.' },
    { slug: 'fit/oversized', fit: 'Oversized', h1: 'Oversized fit', lede: 'Dropped shoulder, relaxed through the body: our tees and hoodies in Oversized',
      title: 'Oversized Fit: Tees and Hoodies | Sahra & Beyond',   /* 24 Nov 2026: "oversized t-shirts" is /t-shirts/oversized/'s search; this page no longer competes with it */
      desc: 'Our tees and hoodies in the Oversized fit: a dropped shoulder, relaxed through the body. Designed in the UAE, S to XL. Free UAE delivery over AED 100.' },
    { slug: 'fit/super-oversized', fit: 'Super Oversized', h1: 'Super Oversized fit', lede: 'Dropped shoulder, our roomiest cut: our tees and hoodies in Super Oversized',
      title: 'Super Oversized T-Shirts and Hoodies in the UAE | Sahra & Beyond',
      desc: 'Our tees and hoodies in the Super Oversized fit, our roomiest cut, with a dropped shoulder. Designed in the UAE, S to XL. Free UAE delivery over AED 100.' }
  ];
  FITS.forEach(F => {
    const fl = founding.filter(p => fitF(p) === F.fit && F.fit !== 'Super Oversized' && !soldOutAll(p.id));
    const nl = PO.pickNew(p => p.line === 'sahel' && fitN(p) === F.fit && !soldOutAll(p.handle));
    const other = FITS.filter(x => x !== F).map(x => `<a href="/${x.slug}/">${x.h1}</a>`).join(' &middot; ');
    page({ slug: F.slug, h1: F.h1, grad: 'Dunes', title: F.title, desc: F.desc, lede: F.lede,
      block: houseGrid({ founding: fl, news: nl, fits: false, label: F.h1 }),
      body: `<div class="content">${F.fit === 'Oversized' ? '<p><a href="/t-shirts/oversized/">All oversized t-shirts, with the fit explained &rarr;</a></p>' : ''}<p><strong>About the sizes.</strong> Each piece has its own size chart and a size finder on its page. Everything comes in S to XL, cut unisex except the polos, which are men's. <a href="/size-guide/">Find your size &rarr;</a></p><p>Other fits: ${other}.</p></div>`,
      items: fItems(fl).concat(nItems(nl)) });
  });
  page({ slug: 'under-150', h1: 'Under AED 150', grad: 'Dunes',
    title: 'Gifts and Tees Under AED 150 | Sahra & Beyond',
    desc: 'Sahra & Beyond pieces under AED 150: the Shams Tee, the Sahra Trail Tee, the Sahra Tote and the Trailhead Bag. Designed in the UAE, free delivery across the UAE on orders over AED 100.',
    lede: 'The Shams Tee, the Sahra Trail Tee and two canvas bags',
    block: houseGrid({ news: under, post: toteCard, label: 'Under AED 150', note: PO.newLede() }),
    body: '<div class="content"><p>The Sahra Tote comes free with every order, so you only buy it here for a second one. Orders with Sahra Trail get the Trailhead Bag instead. The Trailhead Bag is in stock and ships next working day. <a href="/gifts/">More gift ideas &rarr;</a></p></div>',
    items: [['The Sahra Tote', '/tote/']].concat(nItems(under)) });

  /* ======================================================================
     /shop/ as one grid (r120, 10 Nov 2026)
     The scorecard's lowest page: 21 phone screens, an opener with no product in it, the same pieces shown as cards, as a
     spin widget and as embedded viewers, in three card styles. Now: a short opener with a model photo, one row of sticky
     chips, ONE two-across grid with every piece once (the site's product card, the fit switch on the card), and the
     places map as the last block. Chips filter the grid in place: All, Sahel, Founding Edition, Sahra Trail, Polos and
     hoodies. #sahel, #founding, #trail and #polos-hoodies open the page filtered (so do the old #shop-sahel and
     #shop-trail). The free tote is never listed: the grid is built from the product files, not from Shopify's list.
     ====================================================================== */
  if (LAUNCHED || REVEALED) (function shopOneGrid() {
    const canonical = `${SITE}/shop/`;
    const title = 'Shop UAE T-Shirts, Polos & Hoodies | Sahra & Beyond';
    const desc = shopDesc();
    const kindOf = p => /hoodie/i.test(p.kind || '') ? 'hoodie' : /polo/i.test(p.kind || '') ? 'polo' : p.oneSize ? 'bag' : p.kit ? 'kit' : /short/i.test(p.kind || '') ? 'short' : 'tee';
    /* r166 (27 Nov 2026, site audit #12): each cell carries its price, for the price chip and the sort */
    /* r167 (audit round 2): a search word in either language finds the piece (data-q carries the English and Arabic names) */
    const ARD = (() => { const d = {}; try { for (const f of fs.readdirSync(path.join(ROOT, 'content', 'ar-mirror'))) if (/^t\d+\.json$/.test(f)) Object.assign(d, JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'ar-mirror', f), 'utf8'))); } catch (e) {} return d; })();
    const KIND_W = { tee: 't-shirt tee تيشيرت', hoodie: 'hoodie هودي', polo: 'polo بولو', short: 'shorts short شورت', kit: 'kit طقم', bag: 'bag حقيبة' };
    const qOf = (kind, html) => { const t = ((html.match(/class="pcard-t"[^>]*>([^<]*)</) || [])[1] || '').split(/\s*&mdash;\s*|\s+—\s+/)[0].trim();
      const ar = ARD[t] || ARD[t.replace(/^The /, '')] || ARD['The ' + t] || ''; /* r221: the fits a design comes in are search words too ("oversized" finds every design that has it) */
      const FIT_W = { Regular: 'regular fit ريجولر', Relaxed: 'relaxed fit ريلاكسد', Oversized: 'oversized fit أوفرسايز', 'Super Oversized': 'super oversized fit سوبر أوفرسايز' };
      const oneFit = (h => /-super-oversized$|^barr-and-bahr-hoodie$/.test(h) ? 'Super Oversized' : /-oversized$/.test(h) ? 'Oversized' : '')((html.match(/<article[^>]*data-handle="([^"]+)"/) || [])[1] || '');
      const fw = ((html.match(/data-ar-rule="fits\|([^"]+)"/) || [])[1] || oneFit).split('|').map(f => FIT_W[f] || '').join(' ');
      return `${t} ${ar} ${KIND_W[kind] || ''} ${fw}`.replace(/&amp;/g, '&').replace(/"/g, '').replace(/\s+/g, ' ').trim(); };
    const LINE_W = { sahel: 'sahel ساحل', founding: 'founding edition الإصدار التأسيسي', trail: 'sahra trail activewear صحراء تريل ملابس رياضية', own: 'new جديد', extra: '' };
    const wrap = (line, kind, html) => { const m = html.match(/class="[^"]*\bsb-price" data-handle="[^"]+" data-aed="([\d.]+)"/); return `<div class="sg-i" data-line="${line}" data-kind="${kind}"${m ? ` data-aed="${m[1]}"` : ''} data-q="${qOf(kind, html)} ${LINE_W[line] || ''}">${html}</div>`; };
    /* r221 (31 Dec 2026, Faheem: "One design shows as two or three cards"): every design once (replaces 22 Nov: one card per fit) */
    const foundingCards = founding.filter((p, i, a) => a.findIndex(x => (x.siblingOf || x.id) === (p.siblingOf || p.id)) === i).map(p => wrap('founding', p.garment === 'polo' ? 'polo' : 'tee', designCard(p))).join('');
    const sahelCards = sahelAll.map(p => wrap('sahel', kindOf(p), PO.designCards(p, true))).join('');
    const trailAll = PO.pickNew(p => p.line === 'trail');
    const trailCards = trailAll.map(p => wrap('trail', kindOf(p), PO.designCards(p, false))).join('');
    /* 16 Dec 2026 (Faheem: the Liwa Falcon Hoodie "to the hoodies row on /shop/ with a New tag"): pieces with their own label lead the grid, under All and Hoodies */
    const ownCards = PO.pickNew(p => !!p.own, true, false, true).map(p => wrap('own', kindOf(p), PO.designCards(p, true))).join('');
    /* the paid Sahra Tote closes the grid (16 pieces: no empty slot at two or four across); it shows under All only.
       The free gift tote is a different Shopify product and is never listed. */
    const extraCards = wrap('extra', 'bag', toteCard);
    const total = ((ownCards + sahelCards + foundingCards + trailCards + extraCards).match(/<div class="sg-i" /g) || []).length;
    /* r166 (site audit #12): what a piece is first (T-shirts, Hoodies, Polos, Activewear, Under AED 150), then the two ranges */
    const CHIPS = [['all', 'All'], ['tee', 'T-shirts'], ['hoodie', 'Hoodies'], ['polo', 'Polos'], ['trail', 'Activewear'], ['under-150', 'Under AED 150'], ['sahel', 'Sahel'], ['founding', 'Founding Edition']];
    const prod = p => ({ '@type': 'Product', name: p.name, image: SITE + (p.imgMain || p.imgFront || '/shirts/alquaa-dune-back.jpg'), description: p.shareDesc || p.ldDesc || p.seoDesc || '', sku: p.sku || undefined,
      brand: { '@type': 'Brand', name: 'Sahra & Beyond' }, url: `${SITE}/products/${p.id}/`,
      offers: { '@type': 'Offer', priceCurrency: 'AED', price: String(p.price), availability: 'https://schema.org/InStock', url: `${SITE}/products/${p.id}/` } });
    const list = founding.map((p, i) => ({ '@type': 'ListItem', position: i + 1, item: prod(p) }))
      .concat(PO.products().filter(PO.onSale).map((p, i) => ({ '@type': 'ListItem', position: founding.length + i + 1, url: `${SITE}/products/${p.handle}/`, name: p.plain })));
    const jsonld = [
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description: desc, url: canonical },
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Shop', item: canonical }] },
      { '@context': 'https://schema.org', '@type': 'ItemList', numberOfItems: list.length, itemListElement: list }
    ];
    const css = `<style>
.sx-bar{position:sticky;top:var(--sx-top,57px);z-index:40;background:rgba(233,236,230,.96);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border-bottom:1px solid rgba(17,26,31,.1)}
/* the header tucks away on the way down (.sb-hide): the chips move up into its place, and come back down with it */
.sx-bar{transition:top .22s ease}
header.hdr.sb-hide~main .sx-bar{top:0}
@media(prefers-reduced-motion:reduce){.sx-bar{transition:none}}
/* the count sits outside the scrolling row; the row fades out at its far end, where more chips wait */
.sx-in{display:flex;align-items:center;max-width:1240px;margin:0 auto}
.sx-chips{position:relative;flex:1 1 auto;min-width:0;display:flex;gap:8px;align-items:center;padding:10px 16px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 22px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 22px),transparent)}
[dir="rtl"] .sx-chips{-webkit-mask-image:linear-gradient(to left,#000 calc(100% - 22px),transparent);mask-image:linear-gradient(to left,#000 calc(100% - 22px),transparent)}
.sx-chips::-webkit-scrollbar{display:none}
html body .sx-chips button{flex:none;min-height:40px;padding:0 15px;border:1px solid rgba(17,26,31,.3);border-radius:0;background:#E9ECE6;color:#111A1F;font:500 14.5px/1 Archivo,SB Fallback,system-ui,sans-serif!important;letter-spacing:0!important;text-transform:none!important;cursor:pointer;white-space:nowrap}
html body .sx-chips button[aria-pressed="true"]{background:#111A1F;border-color:#111A1F;color:#E9ECE6}
.sx-chips button:focus-visible{outline:2px solid #3B2F5C;outline-offset:2px}
.sx-n{flex:none;padding-inline:6px 16px;font:400 13px/1 Archivo,SB Fallback,system-ui,sans-serif;color:#5A6568;white-space:nowrap}
/* on a phone the chips need the width more than the count does: it stays for screen readers (aria-live) and is shown from 600px */
@media(max-width:599px){.sx-n{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%)}}
/* a plain cream ground: no living sky behind the grid, so the photos carry the colour */
body.shop-page{background:#E9ECE6}
body.shop-page::before,body.shop-page::after,body.shop-page #sb-sky{display:none!important}
html body.shop-page main.sx-wrap{display:block;max-width:none;margin:0;padding:0;background:none;border-radius:0;box-shadow:none}
.sx-main{max-width:1240px;margin:0 auto;padding:14px 16px 8px}
.sx-after{padding-top:0}
.sx-none{margin:8px 0 0;padding:28px 0;text-align:center;font:400 15px/1.5 Archivo,SB Fallback,system-ui,sans-serif;color:#5A6568}
/* the 11.11 discount row (sale.js draws it; gone with the sale): one quiet scrolling line under the chips, its count folded into the chips' count */
.shop-page .sbf{flex-wrap:nowrap;justify-content:flex-start;gap:6px;max-width:none;margin:0 -16px 8px;padding:0 16px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}
/* its place is held from the first paint (the head script has set data-sale by then), so the cards do not jump when it arrives */
html[data-sale="1"] .shop-page .sx-main .nb:not(:has(>.sbf))::before{content:"";display:block;height:48px}
/* a chip tap hides cards above and below the fold: the browser must not re-anchor the scroll while that happens */
body.shop-page,.sx-wrap,.sx-main{overflow-anchor:none}
.shop-page .sbf::-webkit-scrollbar{display:none}
.shop-page .sbf-l{flex:none}
.shop-page .sbf-c{flex:none;min-height:40px;padding:0 13px;font-size:13.5px;background:none}
.shop-page .sbf-c[aria-pressed="true"]{background:#111A1F}
.shop-page .sbf-n{display:none}
/* r166 (site audit #12): search and sort, above the grid */
.sx-vh{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.sx-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 12px}
.sx-q{position:relative;flex:1 1 220px;min-width:0}
.sx-q svg{position:absolute;inset-inline-start:13px;top:50%;width:17px;height:17px;transform:translateY(-50%);pointer-events:none;color:#5A6568}
html body .sx-q input{box-sizing:border-box;width:100%;min-height:44px;margin:0;padding:0 14px 0 40px;border:1px solid rgba(17,26,31,.3);border-radius:0;background:#fff;color:#111A1F;font:400 16px/1.2 Archivo,SB Fallback,system-ui,sans-serif;-webkit-appearance:none;appearance:none}
html[dir="rtl"] body .sx-q input{padding:0 40px 0 14px}
.sx-sf{flex:0 0 auto;display:inline-flex;align-items:center;gap:7px;min-height:44px;padding:0 14px;border-radius:0;background:#CFDAD5;color:#111A1F;font:600 14.5px/1 Archivo,SB Fallback,system-ui,sans-serif;text-decoration:none}
.sx-sf svg{color:#3B2F5C}.sx-sf:focus-visible{outline:2px solid #3B2F5C;outline-offset:2px}
.sx-q input::placeholder{color:#5A6568}
.sx-q input:focus-visible,.sx-sort select:focus-visible{outline:2px solid #3B2F5C;outline-offset:2px}
.sx-sort{flex:0 1 auto;display:flex;align-items:center;gap:6px;font:400 14px/1 Archivo,SB Fallback,system-ui,sans-serif;color:#444F52}
html body .sx-sort select{min-height:44px;margin:0;padding:0 30px 0 12px;border:1px solid rgba(17,26,31,.3);border-radius:0;background:#E9ECE6 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%232A2016' stroke-width='1.5'/%3E%3C/svg%3E") no-repeat right 12px center;color:#111A1F;font:500 14.5px/1 Archivo,SB Fallback,system-ui,sans-serif;-webkit-appearance:none;appearance:none}
html[dir="rtl"] body .sx-sort select{padding:0 12px 0 30px;background-position:left 12px center}
/* r218 (30 Dec 2026, Faheem): on a phone search, sort and "Find your size" share one row. Search is an icon that opens wide when
   tapped (the size link steps aside, so the products never jump) and stays open while it holds words. Where the row does not fit
   (under 350px), search has its own row. */
@media(max-width:599px){
  .sx-main{padding-top:10px}
  .sx-chips{padding-block:8px}
  .sx-tools{margin-bottom:10px}
  html body .sx-sf{justify-content:center;min-width:0;padding:0 10px;font-size:14px!important;letter-spacing:0!important;text-transform:none!important;white-space:nowrap}
  .sx-sort{flex:1 1 0;min-width:0}
  html body .sx-sort select{width:100%;min-width:0;padding-inline:10px 26px;font-size:14px;text-overflow:ellipsis}
}
@media(max-width:349px){.sx-q{flex:1 0 100%}}
@media(min-width:350px) and (max-width:599px){
  .sx-tools{flex-wrap:nowrap}
  .sx-q{flex:0 0 44px;cursor:pointer}
  html body .sx-q:not(:focus-within):not(.on) input{padding:0;color:transparent;cursor:pointer}
  .sx-q:not(:focus-within):not(.on) input::placeholder{color:transparent}
  .sx-q:not(:focus-within):not(.on) svg{inset-inline-start:13.5px}
  .sx-q:is(:focus-within,.on){flex:1 1 200px}
  .sx-q:is(:focus-within,.on)~.sx-sf{display:none}
  .sx-q:is(:focus-within,.on)~.sx-sort{flex:0 0 104px}
}
.sx-main .nb{margin:0;padding:0;max-width:none}
.sx-main .pcards.nb-pc{margin:0}
.sg-i{display:contents}
.sg-i.sg-off{display:none}
/* r221 fixes: the code band comes after full rows only: six cards at two and three across, eight at four across (the cards after the
   eighth step behind it). It is the same rule before and after the script moves the band in the page (placeTile). */
@media(min-width:1000px){#shopGrid>.sbc-tile{order:1}#shopGrid>:nth-child(n+10)>.pcard{order:2}}
.sx-note{max-width:70ch;margin:22px 0 0;font:400 14.5px/1.6 Archivo,SB Fallback,system-ui,sans-serif;color:#444F52}
.sx-note a{color:#3B2F5C;text-underline-offset:3px}
.sx-map{background:#111A1F;color:#E9ECE6;padding:clamp(44px,7vh,84px) 16px clamp(40px,6vh,72px);margin-top:36px}
.sx-map>.sx-mw{max-width:1180px;margin:0 auto}
.sx-map .sx-mk{margin:0 0 10px;font:400 11px/1.4 SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.2em;text-transform:uppercase;color:#CFDAD5}
html body .sx-map h2{margin:0 0 20px;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:500;font-size:clamp(28px,3.1vw,44px);line-height:1.1;color:#FFFFFF;max-width:20ch}
.sx-map .j-eyebrow{font:400 11px/1.4 SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.18em;text-transform:uppercase;color:#CFDAD5}
.sx-map .pm{display:grid;gap:22px;align-items:start}
@media(min-width:900px){.sx-map .pm{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:40px}}
</style>`;
    const js = `<script>(function(){var bar=document.getElementById('shopBar'),grid=document.getElementById('shopGrid');if(!bar||!grid)return;
var hdr=document.querySelector('header.hdr'),main=grid.closest('.sx-main'),row=bar.querySelector('.sx-chips');
function hh(){return hdr?Math.round(hdr.getBoundingClientRect().height):0;}
function setTop(){bar.style.setProperty('--sx-top',hh()+'px');}setTop();addEventListener('resize',setTop);addEventListener('load',setTop);
var chips=[].slice.call(bar.querySelectorAll('button[data-f]')),items=[].slice.call(grid.querySelectorAll('.sg-i')),n=bar.querySelector('.sx-n'),none=document.getElementById('shopNone');
var AR=/^ar/i.test(document.documentElement.lang||'');
function count(){var s=0;items.forEach(function(e){if(e.classList.contains('sg-off'))return;var c=e.querySelectorAll('.pcard');for(var i=0;i<c.length;i++){if(!c[i].classList.contains('sbf-off')&&(!c[i].closest('.sfp')||c[i].classList.contains('on'))){s++;break;}}});
var t=AR?('عدد القطع: '+s):(s+(s===1?' piece':' pieces'));if(n&&n.textContent!==t)n.textContent=t;if(none)none.hidden=s>0;}
var KINDS={tee:1,hoodie:1,polo:1};
function ok(e,f){var k=e.getAttribute('data-kind');if(f==='all')return true;if(f==='polos-hoodies')return /^(polo|hoodie)$/.test(k);if(KINDS[f])return k===f;if(f==='under-150')return +(e.getAttribute('data-aed')||0)<150;return e.getAttribute('data-line')===f;}
/* r166 (site audit #12): a search box and a price sort, on top of the chips */
var qIn=document.getElementById('shopQ'),sortSel=document.getElementById('shopSort'),tile=grid.querySelector('.sbc-tile'),cur='all';
function norm(t){return String(t||'').toLowerCase().replace(/[\u064B-\u065F\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/\\s+/g,' ').trim();}
items.forEach(function(e,i){e.__o=i;e.__t=null;});var noneBase=none?none.textContent:'';
function txt(e){if(e.__t===null){var c=e.querySelector('.pcard');e.__t=norm((c?c.textContent:e.textContent)+' '+(e.getAttribute('data-q')||'')+' '+(e.getAttribute('data-kind')||'')+' '+(e.getAttribute('data-line')||''));}return e.__t;}
function qOk(e){var q=norm(qIn&&qIn.value);if(!q)return true;var t=txt(e);return q.split(' ').every(function(w){return t.indexOf(w)>-1;});}
/* r221: words for a fit in the search act as the fit filter: each card shows and opens that fit; clear them and the card goes back.
   An old /shop/?fit=oversized link fills the search box, so what is on is visible and can be cleared. */
function fitWant(){var q=norm(qIn&&qIn.value);if(/super|سوبر/.test(q))return ['Super Oversized'];if(/oversi|اوفرسا/.test(q))return ['Oversized','Super Oversized'];if(/relax|ريلاكس/.test(q))return ['Relaxed'];if(/regular|ريجولر/.test(q))return ['Regular'];return '';}
function fits(){if(!window.SBFit)return;var w=fitWant();items.forEach(function(e){var c=e.querySelector('.pcard[data-fits]');if(c)window.SBFit.show(c,w);});}
function apply(){items.forEach(function(e){e.classList.toggle('sg-off',!(ok(e,cur)&&qOk(e)));});
/* r167 (audit round 2): the welcome card steps aside while a chip or a search is on, so the results come first */
if(tile)tile.style.display=(cur!=='all'||(qIn&&qIn.value.trim()))?'none':'';if(none){var q=qIn&&qIn.value.trim();none.textContent=q?(AR?'لا توجد قطعة تطابق هذا البحث.':'Nothing matches that search. Try a place, a colour or a piece.'):noneBase;}fits();count();}
function resort(){var v=sortSel?sortSel.value:'';var arr=items.slice().sort(function(a,b){if(!v)return a.__o-b.__o;var d=(+(a.getAttribute('data-aed')||0))-(+(b.getAttribute('data-aed')||0));return (v==='price-desc'?-d:d)||a.__o-b.__o;});
arr.forEach(function(e){grid.appendChild(e);});placeTile();}
/* r221 fixes: the band's place in the page follows its place on the screen (reading and Tab order): after eight cards at four across, else six */
var wide=matchMedia('(min-width:1000px)');
function placeTile(){if(!tile)return;var c=[].slice.call(grid.querySelectorAll('.sg-i')),at=c[wide.matches?8:6]||null;if(tile.nextElementSibling!==at||!at)grid.insertBefore(tile,at);}
placeTile();if(wide.addEventListener)wide.addEventListener('change',placeTile);else if(wide.addListener)wide.addListener(placeTile);
if(qIn)qIn.addEventListener('input',function(){qIn.parentNode.classList.toggle('on',!!qIn.value);apply();});
if(sortSel)sortSel.addEventListener('change',function(){resort();});
/* the top of the list (the discount row included) under the header and the chips */
function goGrid(){requestAnimationFrame(function(){scrollTo(0,Math.max(0,Math.round(main.getBoundingClientRect().top+scrollY-bar.offsetHeight-hh())));});}
/* bring the pressed chip into the middle of its row (the row scrolls sideways on a phone); never moves the page */
function showChip(c){if(!row||!c||row.scrollWidth<=row.clientWidth)return;var x=c.offsetLeft-(row.clientWidth-c.offsetWidth)/2;try{row.scrollTo({left:x,behavior:'smooth'});}catch(e){row.scrollLeft=x;}}
function set(f,user){if(f!=='polos-hoodies'&&!chips.some(function(c){return c.getAttribute('data-f')===f;}))f='all';
var stuck=bar.getBoundingClientRect().top<=hh()+2;
cur=f;apply();
chips.forEach(function(c){var on=c.getAttribute('data-f')===f;c.setAttribute('aria-pressed',on?'true':'false');if(on)showChip(c);});
if(user){try{history.replaceState(null,'',f==='all'?location.pathname+location.search:'#'+f);}catch(e){}if(stuck)goGrid();}}
chips.forEach(function(c){c.addEventListener('click',function(){set(c.getAttribute('data-f'),1);});});
/* #sahel, #founding, #trail and #polos-hoodies open the page filtered; so do the old #shop-sahel and #shop-trail */
var MAP={'shop-sahel':'sahel','shop-trail':'trail','polos-hoodies':'polos-hoodies','activewear':'trail','hoodies':'hoodie','polos':'polo','t-shirts':'tee','gifts':'under-150'};chips.forEach(function(c){var k=c.getAttribute('data-f');if(k!=='all')MAP[k]=k;});
function fromHash(){var h=(location.hash||'').replace('#','');if(h==='search'&&qIn){goGrid();setTimeout(function(){try{qIn.focus({preventScroll:true});}catch(e){qIn.focus();}},250);return;}if(MAP[h]){set(MAP[h],0);goGrid();}}
fromHash();addEventListener('hashchange',fromHash);
var fq=/[?&]fit=(super-oversized|oversized|relaxed|regular)(?=&|$)/.exec(location.search);if(fq&&qIn){var fill=function(){qIn.value=fq[1].replace('-',' ');qIn.parentNode.classList.add('on');apply();};if(document.readyState==='complete')fill();else addEventListener('load',fill);}
/* the discount row (sale.js) hides cards with .sbf-off: recount after it has run, and when the sale ends */
document.addEventListener('click',function(e){if(e.target.closest&&e.target.closest('.sbf-c'))setTimeout(count,0);});document.addEventListener('sb:sale',function(){setTimeout(count,0);});document.addEventListener('DOMContentLoaded',function(){setTimeout(count,0);});addEventListener('load',function(){setTimeout(count,60);});})();</script>`;
    const body = `${css}
  ${HEROES.house('shop', { h1: 'UAE graphic <span class="nw">t-shirts,</span> drawn from real places', line: 'UAE-inspired clothes: T-shirts, polos, hoodies and running wear. Most designs carry a place.', id: 'sxH' })}
  <main class="sx-wrap" id="products">
  <div class="sx-bar" id="shopBar"><div class="sx-in"><div class="sx-chips" role="group" aria-label="Show">${CHIPS.map(([k, t], i) => `<button type="button" data-f="${k}" aria-pressed="${i ? 'false' : 'true'}" data-track="shop_chip_${k.replace(/-/g, '_')}">${t}</button>`).join('')}</div><span class="sx-n" aria-live="polite">${total} pieces</span></div></div>
  <div class="sx-main">
    ${PO.stageHead()}${PO.NB_CSS()}${PO.BIG_CSS()}
    <div class="sx-tools" role="search"><label class="sx-q"><span class="sx-vh">Search the shop</span><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input type="search" id="shopQ" placeholder="Search tees, hoodies, places" autocomplete="off" enterkeyhint="search" data-track="shop_search"></label><label class="sx-sort"><span class="sx-vh">Sort</span><select id="shopSort" data-track="shop_sort"><option value="">Featured</option><option value="price-asc">Price, low to high</option><option value="price-desc">Price, high to low</option></select></label><a class="sx-sf" href="/size-guide/#finder" data-track="shop_size_finder"><svg viewBox="0 0 16 22" width="12" height="17" aria-hidden="true" focusable="false"><circle cx="8" cy="3.2" r="2.6" fill="currentColor"/><path d="M4.2 7.4h7.6l1.3 6.3-1.6.4-1.1-4.3v11.6H8.9l-.9-6.6-.9 6.6H5.6V9.8l-1.1 4.3-1.6-.4z" fill="currentColor"/></svg>Find your size</a></div>
    <div class="nb"><div class="pcards nb-pc" id="shopGrid">${(all => { /* 13 Nov 2026 (Faheem: "Move homepage/shop forms up"): the welcome code row after the first six pieces */
      const at = all.split('<div class="sg-i"', 7).slice(0, 7).join('<div class="sg-i"').length; return at < all.length ? all.slice(0, at) + require('./capture.js').tile() + all.slice(at) : all + require('./capture.js').tile(); })(ownCards + sahelCards + foundingCards + trailCards + extraCards)}</div><p class="sx-none" id="shopNone" hidden>Nothing in this range at that discount.</p></div>
    <p class="sx-note">${PO.newLede()} The <a href="/tote/">Sahra Tote</a> comes free with every order, or the Trailhead Bag when it includes Sahra Trail.</p>
 </div>
  </main>
  ${/* 13 Nov 2026: the sign-up moved up, into the grid (capture.js tile) */''}
  <section class="sx-map" id="s-places" aria-labelledby="sxMapH"><div class="sx-mw"><p class="sx-mk">The places</p><h2 id="sxMapH">Find our designs on the map</h2>${require('./place-map.js').homeBlock(ROOT)}</div></section>
  ${js}`;
    write('shop/index.html', shell({ title, desc, canonical, jsonld, bodyHtml: body, activeNav: navKeyFor('shop'), bodyClass: 'buy-page ls-page shop-page', image: `${SITE}/assets/open/open-1080.webp` }));
  })();
})();

const PRODUCT_URLS = buildProducts({ ROOT, SITE, write, arCorePublic: AR_CORE_PUBLIC, launched: LAUNCHED, shopUrl: (LAUNCHED || REVEALED) ? '/shop/' : '/shop-preview.html' });
console.log('  \u2713 ' + PRODUCT_URLS.length + ' product pages');

/* ==========================================================================
   THE JOURNAL  —  /journal/  and  /journal/<slug>/
   ==========================================================================
   Built before any article is written, deliberately. The SEO work order is
   explicit that the hub has to exist first or every article published into it
   orphans itself, and an orphaned page on a domain this size is close to
   invisible.

   TWO RULES ENCODED HERE, both load-bearing:

   1. The author is ALWAYS the Organization, never a Person. The brand is
      faceless and stays that way, so there is no `author.name` to leak. If a
      future article needs a byline, it is "Sahra & Beyond", full stop.

   2. The hub is never allowed to be thin. With no articles it would be an
      empty grid, which is precisely the kind of page the work order warns
      about — so it also carries the guides the site already has. Articles
      slot in above them as they publish; the page is never empty.
   ========================================================================== */
const journalDir = path.join(ROOT, 'content', 'journal');
const JOURNAL = (fs.existsSync(journalDir)
  ? fs.readdirSync(journalDir).filter(f => f.endsWith('.json'))
      .map(f => { try { return JSON.parse(fs.readFileSync(path.join(journalDir, f), 'utf8')); }
                  catch (e) { console.log('  ! skipped content/journal/' + f + ' — ' + e.message); return null; } })
      .filter(Boolean)
      .filter(a => a.slug && a.title && a.draft !== true)
      // The CMS writes FAQs as {q,a} objects; hand-written JSON elsewhere in
      // this repo uses [q,a] pairs. Normalise once here so the renderer only
      // ever sees pairs — otherwise a Faheem-authored article silently loses
      // its FAQ schema, which is the whole reason for asking the questions.
      .map(a => Object.assign({}, a, {
        faqs: (Array.isArray(a.faqs) ? a.faqs : [])
          .map(q => Array.isArray(q) ? q : [q && q.q, q && q.a])
          .filter(q => q[0] && q[1])
      }))
  : []
).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

// The hub's back catalogue: real editorial that already exists on the site.
const JOURNAL_GUIDES = [
  { href: '/fabric/',     kicker: 'Fabric',    name: 'T-shirt fabric weight explained',
    blurb: 'The full 150–280gsm scale, what a heavyweight tee feels like next to the 180gsm you already own, and which weight actually suits a Gulf summer.' },
  { href: '/size-guide/', kicker: 'Fit',       name: 'Size and fit guide',
    blurb: 'Flat garment measurements for both t-shirt fits, and how to find your size by measuring a shirt you already like rather than yourself.' },
  { href: '/stargazing/', kicker: 'Places',    name: 'Stargazing in the UAE',
    blurb: 'When the Milky Way core is actually visible, where to go for it, and what you can see without a telescope.' },
  { href: '/camping/',    kicker: 'Places',    name: 'Best camping spots in the UAE',
    blurb: 'Desert lakes, mountain wadis and quiet coast, with GPS, season and difficulty for each.' },
  { href: '/wadis/',      kicker: 'Places',    name: 'The best wadis in the Emirates',
    blurb: 'Where the water actually is, when it runs, and which ones are worth the drive.' },
  { href: '/places/',     kicker: 'Places',    name: 'Every place we have mapped',
    blurb: 'The full index — ' + locations.length + ' places, each with coordinates and an honest note on what it is like.' }
];

function journalCardHtml(a) {
  const d = a.date ? `<time datetime="${esc(a.date)}">${esc(fmtDate(a.date))}</time>` : '';
  return `<a class="jcard" href="/journal/${esc(a.slug)}/">
    <span class="jkick">${esc(a.tag || 'Journal')}</span>
    <b>${esc(a.h1 || a.title)}</b>
    <span class="jblurb">${esc(a.dek || a.desc || '')}</span>
    <span class="jmeta">${d}${a.readMins ? `<span class="jdot">&middot;</span>${a.readMins} min read` : ''}</span>
  </a>`;
}
function fmtDate(s) {
  const d = new Date(s + 'T00:00:00Z');
  if (isNaN(d)) return s;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// ---- the hub ----
{
  const canonical = `${SITE}/journal/`;
  const h1 = 'The Journal';
  const title = 'The Journal — Fabric, Fit and Places | Sahra & Beyond';
  const desc = 'How we make what we make, and the places it comes from. Fabric weight, fit, construction and the corners of the Emirates behind the designs.';
  const jsonld = [
    { "@context": "https://schema.org", "@type": "CollectionPage", "name": h1, "description": desc, "url": canonical },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
      { "@type": "ListItem", "position": 2, "name": h1, "item": canonical }
    ] }
  ];
  if (JOURNAL.length) {
    jsonld.push({ "@context": "https://schema.org", "@type": "ItemList",
      "itemListElement": JOURNAL.map((a, i) => ({ "@type": "ListItem", "position": i + 1,
        "name": a.h1 || a.title, "url": `${SITE}/journal/${a.slug}/` })) });
  }
  const latest = JOURNAL.length
    ? `<section class="guide-sec"><h2>Latest</h2><div class="jgrid">${JOURNAL.map(journalCardHtml).join('')}</div></section>`
    : '';
  const guides = `<section class="guide-sec"><h2>${JOURNAL.length ? 'Guides' : 'Start here'}</h2>
    <p class="sgintent">The longer reference pieces, kept up to date rather than dated.</p>
    <div class="jgrid">${JOURNAL_GUIDES.map(g => `<a class="jcard" href="${g.href}">
      <span class="jkick">${esc(g.kicker)}</span><b>${esc(g.name)}</b>
      <span class="jblurb">${esc(g.blurb)}</span></a>`).join('')}</div></section>`;
  const body = `
  <section class="loc-hero" style="--hero-grad:${CAT_BG.Mountains}">
    <div class="glow"></div><svg class="dune-far" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true"><path fill="#111A1F" d="M0,220 C300,150 560,250 820,200 C1080,150 1300,220 1440,190 L1440,320 L0,320 Z"/></svg><svg class="dune-near" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true"><path fill="#111A1F" d="M0,270 C320,210 620,290 940,250 C1180,220 1330,270 1440,255 L1440,320 L0,320 Z"/></svg><div class="grain"></div><div class="loc-hero-inner">
      <nav class="crumbs"><a href="/">Home</a> &rsaquo; <span>${esc(h1)}</span></nav>
      <div class="loc-emoji">✍</div>
      <h1>${esc(h1)}</h1>
      <p class="lede">How we make what we make, and the places it comes from</p>
    </div>
  </section>
  <main>
    <div class="content">${paras("We would rather explain something properly once than repeat an adjective. Most of what gets written about t-shirts in this region is either a spec sheet with no explanation or a page of words like premium and buttery that you cannot check.\n\nSo this is the other thing: what the numbers on a label actually mean, how a garment is put together and why those choices were made, and the places in the Emirates our designs come from. Written to be useful whether or not you buy anything.")}</div>
    ${latest}
    ${guides}
    ${newsletterBlock()}
    <p class="back"><a href="/">Back to Sahra &amp; Beyond &rarr;</a></p>
  </main>`;
  write('journal/index.html', shell({ title, desc, canonical, jsonld, bodyHtml: body, activeNav: 'none' }));
}

// ---- the articles ----
JOURNAL.forEach(a => {
  const canonical = `${SITE}/journal/${a.slug}/`;
  const h1 = a.h1 || a.title;
  const img = a.cover ? (a.cover.startsWith('http') ? a.cover : SITE + (a.cover.startsWith('/') ? '' : '/') + a.cover) : undefined;
  const jsonld = [
    { "@context": "https://schema.org", "@type": "BlogPosting",
      "headline": h1,
      "description": a.desc || a.dek || '',
      "mainEntityOfPage": { "@type": "WebPage", "@id": canonical },
      "url": canonical,
      "datePublished": a.date || undefined,
      "dateModified": a.updated || a.date || undefined,
      // Organization, never Person — the brand does not carry a face or a name.
      "author":    { "@type": "Organization", "name": "Sahra & Beyond", "url": SITE + '/' },
      "publisher": { "@type": "Organization", "name": "Sahra & Beyond", "url": SITE + '/',
                     "logo": { "@type": "ImageObject", "url": SITE + '/icon-512.png' } },
      "image": img || (SITE + '/icon-512.png'),
      "inLanguage": "en"
    },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/" },
      { "@type": "ListItem", "position": 2, "name": "The Journal", "item": SITE + "/journal/" },
      { "@type": "ListItem", "position": 3, "name": h1, "item": canonical }
    ] }
  ];
  if (Array.isArray(a.faqs) && a.faqs.length) {
    jsonld.push({ "@context": "https://schema.org", "@type": "FAQPage",
      "mainEntity": a.faqs.map(q => ({ "@type": "Question", "name": q[0],
        "acceptedAnswer": { "@type": "Answer", "text": q[1] } })) });
  }
  const sectionsHtml = (a.sections || []).map(s =>
    `<section class="guide-sec"><h2>${esc(s.h2)}</h2><div class="content">${paras(s.body)}</div></section>`).join('');
  const faqHtml = (Array.isArray(a.faqs) && a.faqs.length)
    ? `<section class="faq"><h2>Frequently asked questions</h2>${a.faqs.map(q =>
        `<details><summary>${esc(q[0])}</summary><p>${esc(q[1])}</p></details>`).join('')}</section>` : '';
  const others = JOURNAL.filter(x => x.slug !== a.slug).slice(0, 3);
  const moreHtml = others.length
    ? `<section class="guide-sec"><h2>More from the journal</h2><div class="jgrid">${others.map(journalCardHtml).join('')}</div></section>`
    : `<section class="guide-sec"><h2>More from the journal</h2><div class="jgrid">${JOURNAL_GUIDES.slice(0, 3).map(g =>
        `<a class="jcard" href="${g.href}"><span class="jkick">${esc(g.kicker)}</span><b>${esc(g.name)}</b><span class="jblurb">${esc(g.blurb)}</span></a>`).join('')}</div></section>`;
  const body = `
  <section class="loc-hero" style="--hero-grad:${CAT_BG[a.cat] || CAT_BG.Mountains}">
    <div class="glow"></div><svg class="dune-far" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true"><path fill="#111A1F" d="M0,220 C300,150 560,250 820,200 C1080,150 1300,220 1440,190 L1440,320 L0,320 Z"/></svg><svg class="dune-near" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true"><path fill="#111A1F" d="M0,270 C320,210 620,290 940,250 C1180,220 1330,270 1440,255 L1440,320 L0,320 Z"/></svg><div class="grain"></div><div class="loc-hero-inner">
      <nav class="crumbs"><a href="/">Home</a> &rsaquo; <a href="/journal/">Journal</a> &rsaquo; <span>${esc(h1)}</span></nav>
      <div class="loc-emoji">${esc(a.emoji || '✍')}</div>
      <h1>${esc(h1)}</h1>
      ${a.dek ? `<p class="lede">${esc(a.dek)}</p>` : ''}
    </div>
  </section>
  <main>
    <p class="jbyline">${a.date ? `<time datetime="${esc(a.date)}">${esc(fmtDate(a.date))}</time>` : ''}${a.updated && a.updated !== a.date ? ` <span class="jdot">&middot;</span> updated ${esc(fmtDate(a.updated))}` : ''}${a.readMins ? ` <span class="jdot">&middot;</span> ${a.readMins} min read` : ''}</p>
    <div class="content">${paras(a.intro || '')}</div>
    ${sectionsHtml}
    ${a.productLink ? `<div class="note-box">${esc(a.productLink.before || '')} <a href="${esc(a.productLink.href)}">${esc(a.productLink.label)}</a>${esc(a.productLink.after || '')}</div>` : ''}
    ${faqHtml}
    ${moreHtml}
    ${newsletterBlock()}
    <p class="back"><a href="/journal/">Back to the Journal &rarr;</a></p>
  </main>`;
  write(`journal/${a.slug}/index.html`, shell({ title: a.title, desc: a.desc || a.dek || '', canonical, jsonld, bodyHtml: body, image: img, activeNav: 'none' }));
});
console.log('  ✓ journal hub + ' + JOURNAL.length + ' article(s)');

// ---- sitemap ----
const buildDate = new Date().toISOString().slice(0, 10);
function locMtime(id) { try { return fs.statSync(path.join(locDir, id + '.json')).mtime.toISOString().slice(0, 10); } catch (e) { return buildDate; } }
const entries = [{ u: `${SITE}/`, m: buildDate, p: '1.0' }]
  .concat((LAUNCHED || REVEALED) ? [{ u: `${SITE}/shop/`, m: buildDate, p: '0.9' }] : [])
  .concat([{ u: `${SITE}/places/`, m: buildDate, p: '0.8' }, { u: `${SITE}/about/`, m: buildDate, p: '0.6' }, { u: `${SITE}/contact/`, m: buildDate, p: '0.6' }])
  // policies.html is noindex until launch — listing it earlier would put a
  // noindexed URL in the sitemap, which is the contradiction Ahrefs flags
  .concat(LAUNCHED ? [{ u: `${SITE}/policies.html`, m: buildDate, p: '0.4' }] : [])
  .concat(LANDINGS.map(L => ({ u: `${SITE}/${L.slug}/`, m: buildDate, p: '0.8' })))
  .concat(COMMERCE.map(P => ({ u: `${SITE}/${P.slug}/`, m: buildDate, p: '0.9' })))
  .concat(CATEGORIES.map(C => ({ u: `${SITE}/${C.slug}/`, m: buildDate, p: '0.9' })))
  .concat(locations.map(l => ({ u: `${SITE}/locations/${l.id}/`, m: locMtime(l.id), p: '0.8' })))
  .concat([{ u: `${SITE}/journal/`, m: buildDate, p: '0.7' }])
  .concat([{ u: `${SITE}/trail/`, m: buildDate, p: '0.8' }])
  .concat(['', ...require('./trail-hikes.js').ORDER.concat(require('./trail-hikes.js').EXTRA).map(x => x + '/')].map(x => ({ u: `${SITE}/trail/hikes/${x}`, m: buildDate, p: '0.7' })))   /* Sahra Trail hikes for the QR cards (6 Oct 2026) */
  .concat([{ u: `${SITE}/trail/running-in-the-uae/`, m: buildDate, p: '0.7' }])   /* 23 Nov 2026: the trail running guide */
  .concat([{ u: `${SITE}/passport/`, m: buildDate, p: '0.7' }])   /* The Sahra Passport (29 Nov 2026) */
  .concat([{ u: `${SITE}/sahel/`, m: buildDate, p: '0.8' }])   /* Sahel teaser page (6 Oct 2026) */
  .concat(['corporate-gifts', 'custom-t-shirts', 'what-to-wear-desert-safari'].map(x => ({ u: `${SITE}/${x}/`, m: buildDate, p: '0.8' })))   /* r206, r208 */
  .concat([{ u: `${SITE}/hoodies/`, m: buildDate, p: '0.9' }])   /* /hoodies/ live from 23 Oct 2026 */
    .concat(['men', 'women', 'under-150', 'fit/regular', 'fit/oversized', 'fit/super-oversized'].map(x => ({ u: `${SITE}/${x}/`, m: buildDate, p: '0.8' })))   /* fit pages: 20 Nov 2026 */   /* 24 Oct 2026 */
  .concat(['accessories', 'activewear'].map(x => ({ u: `${SITE}/${x}/`, m: buildDate, p: '0.8' })))   /* 23 Oct 2026 */
  .concat([{ u: `${SITE}/press/`, m: buildDate, p: '0.5' }])   /* r185 (8 Dec 2026): the press page */
  .concat([`${SITE}/new/`].concat(require('./preorder-page.js').urls(SITE)).map(u => ({ u, m: buildDate, p: '0.9' })))   /* Sahel and Sahra Trail pages: in the sitemap from 23 Oct (Faheem: live before pre-order opens) */
  .concat(fs.existsSync(path.join(ROOT, 'feed', 'index.html')) ? [{ u: `${SITE}/feed/`, m: buildDate, p: '0.5' }] : [])   /* every Instagram post with where it lives on the site (4 Oct 2026); /q/ pages are noindex */
  /* SEO handover item 11: the three live Arabic pages join the sitemap only once Faheem confirms
     they count as reviewed (he asked on 2 Oct that Arabic stays noindex until he has reviewed it). */
  .concat(AR_CORE_PUBLIC ? ['/ar/', '/ar/about/', '/ar/contact/'].map(u => ({ u: SITE + u, m: buildDate, p: '0.6' })) : [])   /* Sahra Trail coming-soon page (24 Sep 2026); /ar/trail/ is noindex */
  .concat(fs.existsSync(path.join(ROOT, 'tote', 'index.html')) ? [{ u: `${SITE}/tote/`, m: buildDate, p: '0.7' }] : [])   /* the tote's own page is live and indexable (SEO plan, 1 Oct 2026) */
  // Articles carry their own lastmod: an article's updated date is real
  // information, unlike the build date, and re-stamping every URL on every
  // build teaches Google to ignore the field.
  .concat(JOURNAL.map(a => ({ u: `${SITE}/journal/${a.slug}/`, m: a.updated || a.date || buildDate, p: '0.7' })))
  .concat(PRODUCT_URLS.map(x => ({ u: x.url, m: buildDate, p: '0.9' })));
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`
  + entries.map(e => `  <url><loc>${e.u}</loc><lastmod>${e.m}</lastmod><priority>${e.p}</priority></url>`).join('\n')
  + `\n</urlset>\n`;
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemap);
console.log('  \u2713 sitemap.xml (' + entries.length + ' urls)');

// ---- content feed for the native Android app (one request \u2192 all content) ----
const feed = {
  updated: new Date().toISOString(),
  site: SITE,
  weatherKey: WEATHER_KEY,
  social: settings.social || {},
  locations: locations.map(l => (({ _doubts, ...rest }) => Object.assign(rest, { url: SITE + '/locations/' + l.id + '/' }))(l)),
  packing: PACKING
};
/* Keep the previous `updated` stamp when nothing else in the feed changed.
   Otherwise every single build produces a one-field diff and feed.json shows
   up as modified forever, which is pure noise in the commit list and trains
   you to ignore it. The app only cares that the stamp moves when the CONTENT
   moves. */
{
  const feedPath = path.join(ROOT, 'feed.json');
  const withoutStamp = o => { const c = Object.assign({}, o); delete c.updated; return JSON.stringify(c); };
  try {
    const prev = JSON.parse(fs.readFileSync(feedPath, 'utf8'));
    if (withoutStamp(prev) === withoutStamp(feed) && prev.updated) feed.updated = prev.updated;
  } catch (e) { /* no previous feed, or unreadable - write a fresh stamp */ }
  fs.writeFileSync(feedPath, JSON.stringify(feed));
}
console.log('  \u2713 feed.json (' + locations.length + ' locations)');

console.log('Build complete: ' + locations.length + ' locations, ' + LANDINGS.length + ' landing pages.');
// end of build — brand-consistency pass v2

/* ---------- homepage review band ----------------------------------------
   index.html is hand-maintained rather than generated, so the band is injected
   between markers instead of the whole page being rewritten. Renders to an
   empty string until there are enough real reviews, which leaves the markers
   sitting harmlessly next to each other. */
(function () {
  const MARK = /<!--REVIEWS:START-->[\s\S]*?<!--REVIEWS:END-->/;
  /* classic/index.html: the previous homepage, kept reachable (noindex), carries
     the same band, so the Judge.me sync keeps it current too */
  for (const f of ['index.html', 'homepage-preview.html', 'classic/index.html']) {
    const file = path.join(ROOT, f);
    if (!fs.existsSync(file)) continue;
    let html = fs.readFileSync(file, 'utf8');
    if (!MARK.test(html)) continue;
    const raw = RV.homepageBand({ compact: true });   /* 3 cards, the rest behind Show more (24 Sep 2026: ~4 phone screens of reviews) */
    const band = raw ? '<style>' + RV.CSS + '</style>' + raw : '';
    const next = html.replace(MARK, () => '<!--REVIEWS:START-->' + band + '<!--REVIEWS:END-->');   /* a function: a "$" in a review is text, not a replacement pattern */
    if (next !== html) {
      fs.writeFileSync(file, next);
      console.log(band ? `  \u2713 homepage review band (${f})` : `  \u00b7 homepage review band empty - not enough reviews yet (${f})`);
    }
  }
})();

/* ---------- homepage collection carousel photos (1 Oct 2026) -------------
   Faheem: the carousel must show the same photos as the product pages. index.html
   is hand-maintained, so on every build each .hring-card's photo stack is
   rewritten from its product's content/products/<handle>.json: the main photo
   first, then the other side, exactly the pair the product page opens with.
   A product photo changed in its JSON now reaches the homepage on the next build. */
(function () {
  const file = path.join(ROOT, 'index.html');
  if (!fs.existsSync(file)) return;
  const html = fs.readFileSync(file, 'utf8');
  const webp = src => { const w = String(src).replace(/\.(jpe?g|png)$/i, '.webp'); return fs.existsSync(path.join(ROOT, w.replace(/^\//, ''))) ? w : src; };
  const card = src => { const b = path.basename(webp(src)); const c = '/shirts/card/' + b; return fs.existsSync(path.join(ROOT, c.replace(/^\//, ''))) ? c : null; };
  let n = 0;
  const next = html.replace(/(<a class="hring-card"[^>]*data-handle="([^"]+)"[^>]*><span class="hring-img" data-cycle>)([\s\S]*?)(<\/span>)/g, (all, open, handle, inner, close) => {
    const pf = path.join(ROOT, 'content', 'products', handle + '.json');
    if (!fs.existsSync(pf)) return all;
    const p = JSON.parse(fs.readFileSync(pf, 'utf8'));
    const main = p.imgMain || p.imgFront;
    const other = main === p.imgBack ? p.imgFront : p.imgBack;
    const shots = [[main, main === p.imgBack ? p.altBack : (p.altFront || p.altMain)], [other, other === p.imgBack ? p.altBack : p.altFront]]
      .filter(x => x[0]).filter((x, i, a) => a.findIndex(y => y[0] === x[0]) === i);
    if (!shots.length) return all;
    const imgs = shots.map(([src, alt], i) => {
      const full = webp(src), sm = card(src);
      const set = sm ? ` srcset="${sm} 800w, ${full} 1536w" sizes="(max-width:760px) 46vw, 240px"` : '';
      return `<img loading="${i ? 'lazy' : 'eager'}"${i ? '' : ' class="on"'} src="${full}"${set} decoding="async" alt="${String(alt || p.name).replace(/"/g, '&quot;')}">`;
    }).join('');
    n++;
    return open + imgs + close;
  });
  if (next !== html) { fs.writeFileSync(file, next); }
  console.log(`  ✓ homepage carousel photos from product data (${n} cards)`);
})();

/* ---------- shop page star ratings --------------------------------------
   The shop builds its product blocks client-side from a template string, so
   rather than edit that template (it has broken the whole page before) the
   ratings are attached after render: each block carries id="prod-<handle>",
   which is enough to find it. Emits nothing at all when no product has
   reviews, so the shop is byte-identical to today until reviews exist. */
(function () {
  const MARK = /<!--RV_SHOP:START-->[\s\S]*?<!--RV_SHOP:END-->/;
  const data = {};
  for (const d of RV.loadAll()) data[d.handle] = { a: d.average, n: d.count };

  const payload = Object.keys(data).length ? `<script>
(function(){var RV=${JSON.stringify(data)};
function stars(v){var n=Math.max(0,Math.min(5,Math.floor(+(v||0).toFixed(1))));
 return '<span class="rv-stars" aria-hidden="true">'+'★'.repeat(n)+'☆'.repeat(5-n)+'</span>';}
function paint(){var done=0;
 Object.keys(RV).forEach(function(h){
  var el=document.getElementById('prod-'+h); if(!el||el.querySelector('.pcard-rv'))return;
  var t=el.querySelector('h2'); if(!t)return;
  var d=RV[h],s=document.createElement('span'); s.className='pcard-rv';
  s.innerHTML=stars(d.a)+'<span class="pcard-rv-n">'+d.a.toFixed(1)+' · '+d.n+' review'+(d.n===1?'':'s')+'</span>';
  t.insertAdjacentElement('afterend',s); done++;});
 return done;}
if(!paint()){var n=0,iv=setInterval(function(){if(paint()||++n>40)clearInterval(iv);},250);}
})();
<\/script>` : '';

  const BANDMARK = /<!--RV_BAND:START-->[\s\S]*?<!--RV_BAND:END-->/;
  const bandHtml = RV.homepageBand({ compact: true });
  for (const f of ['shop-preview.html', 'shop/index.html']) {
    const file = path.join(ROOT, f);
    if (!fs.existsSync(file)) continue;
    let html = fs.readFileSync(file, 'utf8');
    if (!MARK.test(html)) continue;
    let next = html.replace(MARK, () => '<!--RV_SHOP:START-->' + payload + '<!--RV_SHOP:END-->');
    if (BANDMARK.test(next)) next = next.replace(BANDMARK, () => '<!--RV_BAND:START-->' + (bandHtml ? '<style>' + RV.CSS + '</style>' + bandHtml : '') + '<!--RV_BAND:END-->');
    if (next !== html) {
      fs.writeFileSync(file, next);
      console.log(payload ? `  ✓ shop star ratings (${f})` : `  · shop star ratings: no reviews yet (${f})`);
    }
  }
})();

/* ---------- homepage brand video band -----------------------------------
   Injected between markers because index.html is hand-maintained. Renders to
   an empty string until video/brand.mp4 exists, so the homepage is untouched
   until a cut has actually been prepared. */
(function () {
  const MARK = /<!--VIDEO:START-->[\s\S]*?<!--VIDEO:END-->/;
  /* The CSS lives in its own marked block so it can be REPLACED every build.
     The first version appended it once and skipped thereafter, so restyling
     the band from portrait to widescreen left the original CSS live in
     index.html and the change silently never shipped. */
  const CSSMARK = /\/\*VBAND-CSS-START\*\/[\s\S]*?\/\*VBAND-CSS-END\*\//;
  const payload = VB.exists() ? (VB.band() + VB.JS) : '';

  for (const f of ['index.html', 'homepage-preview.html', 'classic/index.html']) {
    const file = path.join(ROOT, f);
    if (!fs.existsSync(file)) continue;
    const before = fs.readFileSync(file, 'utf8');
    let html = before;
    if (!MARK.test(html)) continue;

    if (payload) {
      if (CSSMARK.test(html)) html = html.replace(CSSMARK, VB.CSS.trim());
      else html = html.replace('</style>', VB.CSS.trim() + '\n</style>');
    } else if (CSSMARK.test(html)) {
      html = html.replace(CSSMARK, '');
    }
    html = html.replace(MARK, '<!--VIDEO:START-->' + payload + '<!--VIDEO:END-->');

    /* compare against the ORIGINAL file, not against the post-CSS string -
       comparing the wrong pair is what threw the restyle away */
    if (html !== before) {
      fs.writeFileSync(file, html);
      console.log(payload ? `  \u2713 brand video band (${f})` : `  \u00b7 no brand video yet (${f})`);
    }
  }
})();

/* ---------- shop page star ratings --------------------------------------
   The shop builds its product blocks client-side from a template string, so
   rather than edit that template (it has broken the whole page before) the
   ratings are attached after render: each block carries id="prod-<handle>",
   which is enough to find it. Emits nothing at all when no product has
   reviews, so the shop is byte-identical to today until reviews exist. */
(function () {
  const MARK = /<!--RV_SHOP:START-->[\s\S]*?<!--RV_SHOP:END-->/;
  const data = {};
  for (const d of RV.loadAll()) data[d.handle] = { a: d.average, n: d.count };

  const payload = Object.keys(data).length ? `<script>
(function(){var RV=${JSON.stringify(data)};
function stars(v){var n=Math.max(0,Math.min(5,Math.floor(+(v||0).toFixed(1))));
 return '<span class="rv-stars" aria-hidden="true">'+'★'.repeat(n)+'☆'.repeat(5-n)+'</span>';}
function paint(){var done=0;
 Object.keys(RV).forEach(function(h){
  var el=document.getElementById('prod-'+h); if(!el||el.querySelector('.pcard-rv'))return;
  var t=el.querySelector('h2'); if(!t)return;
  var d=RV[h],s=document.createElement('span'); s.className='pcard-rv';
  s.innerHTML=stars(d.a)+'<span class="pcard-rv-n">'+d.a.toFixed(1)+' · '+d.n+' review'+(d.n===1?'':'s')+'</span>';
  t.insertAdjacentElement('afterend',s); done++;});
 return done;}
if(!paint()){var n=0,iv=setInterval(function(){if(paint()||++n>40)clearInterval(iv);},250);}
})();
<\/script>` : '';

  for (const f of ['shop-preview.html', 'shop/index.html']) {
    const file = path.join(ROOT, f);
    if (!fs.existsSync(file)) continue;
    let html = fs.readFileSync(file, 'utf8');
    if (!MARK.test(html)) continue;
    const next = html.replace(MARK, () => '<!--RV_SHOP:START-->' + payload + '<!--RV_SHOP:END-->');
    if (next !== html) {
      fs.writeFileSync(file, next);
      console.log(payload ? `  ✓ shop star ratings (${f})` : `  · shop star ratings: no reviews yet (${f})`);
    }
  }
})();

/* ---------- homepage brand video band -----------------------------------
   Injected between markers because index.html is hand-maintained. Renders to
   an empty string until video/brand.mp4 exists, so the homepage is untouched
   until a cut has actually been prepared. */
(function () {
  const MARK = /<!--VIDEO:START-->[\s\S]*?<!--VIDEO:END-->/;
  const payload = VB.exists() ? (VB.band() + VB.JS) : '';
  for (const f of ['index.html', 'homepage-preview.html', 'classic/index.html']) {
    const file = path.join(ROOT, f);
    if (!fs.existsSync(file)) continue;
    let html = fs.readFileSync(file, 'utf8');
    if (!MARK.test(html)) continue;
    /* Replace the marked CSS block rather than only adding it when absent.
       The first version appended once and skipped thereafter, so restyling the
       band left the ORIGINAL portrait CSS live in index.html and the change
       silently never shipped. */
    const CSSMARK = /\/\*VBAND-CSS-START\*\/[\s\S]*?\/\*VBAND-CSS-END\*\//;
    if (payload) {
      if (CSSMARK.test(html)) html = html.replace(CSSMARK, VB.CSS.trim());
      else html = html.replace('</style>', VB.CSS + '\n</style>');
    } else {
      html = html.replace(CSSMARK, '');
    }
    const next = html.replace(MARK, '<!--VIDEO:START-->' + payload + '<!--VIDEO:END-->');
    if (next !== html) {
      fs.writeFileSync(file, next);
      console.log(payload ? `  \u2713 brand video band (${f})` : `  \u00b7 no brand video yet (${f})`);
    }
  }
})();

/* ==========================================================================
   TikTok pixel — one script tag, every page (12 Sep 2026)
   ==========================================================================
   /assets/tiktok-pixel.js (Pixel ID DAIGE43C77U9J87RH2BG) is inserted right
   after the Meta pixel tag on every built and hand-maintained page, so the
   two pixels always load in that order (tiktok-pixel.js wraps window.sbMeta
   to mirror AddToCart / InitiateCheckout). Idempotent: a page that already
   carries the tag is left alone. Runs BEFORE stampAssets so the tag gets its
   ?v= hash like every other asset. */
function applyTikTokPixel() {
  const TAG = '<script src="/assets/tiktok-pixel.js" data-ttq defer></script>';
  const META = /<script src="\/assets\/meta-pixel\.js(?:\?v=[0-9a-f]*)?"[^>]*><\/script>/i;
  const pages = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html')) pages.push(p);
    }
  })(__dirname);
  let touched = 0, missing = [];
  for (const f of pages) {
    let src = fs.readFileSync(f, 'utf8');
    /* both pixels wait for the parser: neither is called synchronously anywhere */
    const deferred = src
      .replace(/<script src="\/assets\/(meta|tiktok)-pixel\.js(\?v=[0-9a-f]*)?"((?:(?!defer)[^>])*)>/gi,
               (m, w, v, rest) => `<script src="/assets/${w}-pixel.js${v || ''}"${rest} defer>`);
    if (deferred !== src) { fs.writeFileSync(f, deferred); src = deferred; }
    if (src.indexOf('/assets/tiktok-pixel.js') !== -1) continue;
    if (!/<\/head>/i.test(src)) { missing.push(path.relative(__dirname, f)); continue; }
    const out = META.test(src)
      ? src.replace(META, (m) => m + '\n' + TAG)
      : src.replace(/<\/head>/i, TAG + '\n</head>');
    if (out !== src) { fs.writeFileSync(f, out); touched++; }
  }
  console.log(`  ✓ TikTok pixel on ${pages.length - missing.length} page(s)` + (touched ? ` (${touched} added)` : '') + (missing.length ? ` - no <head> in: ${missing.join(', ')}` : ''));
}
applyTikTokPixel();

/* ==========================================================================
   OpenAI Ads pixel — one script tag, every page (3 Dec 2026)
   ==========================================================================
   /assets/openai-pixel.js (Pixel ID SoEjAiswpqJM2RTbVAJHTs; handoff
   claude/HANDOFF-Website-openai-ads-pixel-3-Dec-2026.md) goes right after the
   TikTok tag (else the Meta tag, else before </head>) on every built and
   hand-maintained page, EN and AR. It wraps window.sbMeta after the TikTok
   pixel does, so it must load after both. Idempotent and deferred; called
   right after each applyTikTokPixel() pass, before stampAssets gives the tag
   its ?v= hash. */
function applyOpenAIPixel() {
  const TAG = '<script src="/assets/openai-pixel.js" data-oaiq defer></script>';
  const AFTER = [/<script src="\/assets\/tiktok-pixel\.js(?:\?v=[0-9a-f]*)?"[^>]*><\/script>/i, /<script src="\/assets\/meta-pixel\.js(?:\?v=[0-9a-f]*)?"[^>]*><\/script>/i];
  const pages = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html')) pages.push(p);
    }
  })(__dirname);
  let touched = 0, missing = [];
  for (const f of pages) {
    const src = fs.readFileSync(f, 'utf8');
    if (src.indexOf('/assets/openai-pixel.js') !== -1) continue;
    if (!/<\/head>/i.test(src)) { missing.push(path.relative(__dirname, f)); continue; }
    const re = AFTER.find(r => r.test(src));
    const out = re ? src.replace(re, (m) => m + '\n' + TAG) : src.replace(/<\/head>/i, TAG + '\n</head>');
    if (out !== src) { fs.writeFileSync(f, out); touched++; }
  }
  console.log(`  ✓ OpenAI Ads pixel on ${pages.length - missing.length} page(s)` + (touched ? ` (${touched} added)` : '') + (missing.length ? ` - no <head> in: ${missing.join(', ')}` : ''));
}
applyOpenAIPixel();


/* ==========================================================================
   Shop mega-menu — one script + sheet on every page (18 Sep 2026)
   ==========================================================================
   assets/sahra-nav.{css,js}. Same pattern as the welcome offer: the header
   markup lives in seven hand-maintained pages and two generators, so the
   menu is built at runtime from the existing "Shop" link rather than written
   into each of them. Nav decision of 18 Sep (MASTER_BRIEF Decision Log):
   Shop dropdown holds type / fit / place / edition; Collection, T-Shirts and
   Polo leave the desktop bar. Idempotent. Runs BEFORE stampAssets.
   ========================================================================== */
/* ==========================================================================
   Arabic commercial core — /ar/, /ar/about/, /ar/contact/
   ==========================================================================
   21 Sep 2026 - 31 Oct 2026 these three pages were hand-transcreated here from
   ar-content.js (reviewed by five Arabic readers). RETIRED 31 Oct 2026 (Faheem,
   hard rule: every site update must reach the Arabic pages in the same push):
   they did not follow the English pages, so they are now mirrors of /, /about/
   and /contact/ written by ar-mirror.js like every other Arabic page. Their
   reviewed phrasing lives on as the terminology source of the mirror's
   dictionaries; ar-content.js is kept for reference and nothing builds from it.

   AR_NOINDEX still gates the English-side hreflang pairs below. */
const AR_NOINDEX = false;

/* ==========================================================================
   Arabic product pages and shop — /ar/products/<id>/, /ar/shop/  (23 Sep 2026)
   ==========================================================================
   CRO review item 13. Faheem, 23 Sep: "Switch now, I translate, native check
   later". Copy lives in content/products-ar/*.json (+ _strings.json); prices,
   photos, handles and stock come from the English product data and Shopify,
   so the two languages can never disagree on a fact.

   NOT YET READ BY A NATIVE SPEAKER. Held out of the index (noindex) and left
   out of the English pages' hreflang until Faheem has had them checked - the
   same gate /ar/ passed through on 21 Sep. Flip AR_PDP_NOINDEX to false after
   the native check; then add the product pairs to applyArabicHreflang. */
const AR_PDP_NOINDEX = true;
(function buildArabicProducts() {
  const ARDIR = path.join(__dirname, 'content', 'products-ar');
  if (!fs.existsSync(ARDIR)) return;
  const S = JSON.parse(fs.readFileSync(path.join(ARDIR, '_strings.json'), 'utf8'));
  const tpl = (t, o) => String(t).replace(/\{(\w+)\}/g, (m, k) => (o[k] != null ? o[k] : m));
  /* 31 Oct 2026: the Arabic mirror (ar-mirror.js, runs later) writes /ar/<page> for every indexable English
     page and so replaced every page this builder wrote; writing them here first only for the mirror to
     overwrite them was wasted work and two sources for one URL. This builder now writes only the pages
     the mirror does not (an English product page that is noindex or missing). */
  const MIRRORED = new Set(require('./ar-mirror.js').englishPages().map(x => x.url));
  let mirrored = 0;
  const T = PRODUCTS_ALL.map(p => {
    const f = path.join(ARDIR, p.id + '.json');
    return fs.existsSync(f) ? { p, a: JSON.parse(fs.readFileSync(f, 'utf8')) } : null;
  }).filter(Boolean).sort((x, y) => (x.p.order || 0) - (y.p.order || 0));
  /* Arabic price badge: '199 درهم', right-to-left; sahra-market.js keeps the Arabic form when it converts currency */
  const priceHtml = p => `<span class="sb-price" dir="rtl" data-handle="${esc(p.id)}" data-aed="${esc(String(p.price))}">${esc(String(p.price))} درهم</span>`;
  const designHandles = p => p.siblingOf ? [p.siblingOf + '-regular', p.siblingOf + '-oversized'] : [p.id];
  const shipLine = `<span class="sb-ship-uae">${esc(S.shipUae)}</span><span class="sb-ship-gcc">${esc(S.shipGcc)}</span><span class="sb-ship-intl">${esc(S.shipIntl)}</span>`;

  function ratingAr(p) {
    const pr = RV.pooled(designHandles(p)); if (!pr) return '';
    const d = pr.d, avg = d.average.toFixed(1);
    const label = pr.scope === 'design'
      ? (d.count === 1 ? tpl(S.reviewsDesignOne, { avg }) : tpl(S.reviewsDesign, { avg, n: d.count }))
      : tpl(S.reviewsCollection, { avg, n: d.count });
    return `<a class="arp-rating" href="/products/${p.id}/#reviews" hreflang="en"><span class="arp-stars" aria-hidden="true">&#9733;&#9733;&#9733;&#9733;&#9733;</span> <span>${esc(label)}</span></a>`;
  }

  /* ---- product pages ---- */
  T.forEach(({ p, a }) => {
    const shots = buildProducts.galShots(p);
    const fitWarn = p.garment === 'polo' ? S.fitPolo : (p.fit === 'oversized' ? S.fitOversized : S.fitRegular);
    const other = p.siblingOf ? (p.fit === 'oversized'
      ? `<a href="/ar/products/${p.siblingOf}-regular/">${esc(S.seeRegular)} &larr;</a>`
      : `<a href="/ar/products/${p.siblingOf}-oversized/">${esc(S.seeOversized)} &larr;</a>`) : '';
    const cards = (arr, tk, bk) => (arr || []).map(c => `<div class="arp-card"><h3>${esc(c[tk])}</h3><p>${esc(c[bk])}</p></div>`).join('');
    const body = `
<main class="ar-main arp">
  <nav class="arp-crumb" aria-label="مسار الصفحة"><a href="/ar/">${esc(S.home)}</a> &lsaquo; <a href="/ar/shop/">${esc(S.shop)}</a> &lsaquo; <span>${esc(a.name)}</span></nav>
  <section class="arp-top">
    <div class="arp-media">
      <div class="arp-main">${shots.map((x, i) => `<img${i === 0 ? ' class="on" fetchpriority="high"' : ' loading="lazy" decoding="async"'} src="${esc(x[0])}" alt="${esc(i === 0 ? (a.altMain || a.name) : a.name)}">`).join('')}</div>
      <div class="arp-thumbs">${shots.map((x, i) => `<button type="button"${i === 0 ? ' class="on"' : ''} data-i="${i}" aria-label="${i + 1}"><img src="${esc(x[0])}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div>
      ${a.modelInfo ? `<p class="arp-model">${esc(a.modelInfo)}</p>` : ''}
    </div>
    <div class="arp-buy">
      ${a.placeName ? `<p class="ar-eyebrow">${esc(tpl(S.inspiredBy, { place: a.placeName, emirate: a.placeEmirate || '' }))}</p>` : ''}
      <h1>${esc(a.name)}</h1>
      <p class="arp-fabric">${esc(p.garment === 'polo' ? S.fabricPolo : S.fabricTee)}</p>
      ${ratingAr(p)}
      <p class="arp-price">${priceHtml(p)}</p>
      ${p.garment !== 'polo' ? `<p class="arp-bundle"><b>${esc(S.bundle)}</b> &middot; ${esc(S.bundleSub)}</p>` : ''}
      <p class="arp-ship">${shipLine}</p>
      <div class="arp-box" id="arpBox" data-handle="${esc(p.id)}">
        <div class="arp-sizes-l">${esc(S.size)} <a href="/size-guide/" hreflang="en">${esc(S.sizeGuide)}</a></div>
        <div class="arp-sizes" id="arpSizes" role="group" aria-label="${esc(S.selectSize)}">${['S', 'M', 'L', 'XL'].map(z => `<button type="button" class="arp-size" aria-pressed="false" dir="ltr">${z}</button>`).join('')}</div>
        <p class="arp-stock" id="arpStock" role="status" hidden></p>
        <p class="arp-fit">${esc(fitWarn)}${other ? ' ' + other : ''}</p>
        <button type="button" class="arp-add" id="arpAdd" disabled>${esc(S.selectSize)}</button>
        <button type="button" class="arp-now" id="arpNow">${esc(S.buyNow)}</button>
        <p class="arp-msg" id="arpMsg" role="status" aria-live="polite"></p>
        <p class="arp-reassure">${esc(S.reassure)} <a href="/policies.html#returns" hreflang="en">${esc(S.fullPolicy)}</a></p>
        <p class="arp-trust"><span>${esc(S.trustReturns)}</span><span>${esc(S.trustDesigned)}</span></p>
      </div>
    </div>
  </section>

  <section class="ar-sec"><p class="ar-eyebrow">${esc(S.secStory)}</p><h2>${a.placeHeading || esc(a.name)}</h2>${a.placeBlurb ? `<p>${esc(a.placeBlurb)}</p>` : ''}<p>${esc(a.lede)}</p>${a.occasion ? `<p class="ar-fine">&#10022; ${esc(a.occasion)}</p>` : ''}</section>
  ${a.designHeading ? `<section class="ar-sec"><p class="ar-eyebrow">${esc(S.secDesign)}</p><h2>${a.designHeading}</h2><p>${esc(a.designIntro || '')}</p><div class="arp-cards">${cards(a.designCards, 'title', 'body')}${a.printCardTitle ? `<div class="arp-card"><h3>${esc(a.printCardTitle)}</h3><p>${esc(a.printCardBody || '')}</p></div>` : ''}${cards(a.constructionCards, 't', 'b')}</div></section>` : ''}
  <section class="ar-sec"><p class="ar-eyebrow">${esc(S.secDetails)}</p><ul class="arp-spec">${(a.specChips || []).map(c => `<li>${esc(c)}</li>`).join('')}${a.decoration ? `<li>${esc(a.decoration)}</li>` : ''}</ul>${a.colourName ? `<p class="arp-colour">${p.colourHex ? `<span class="arp-sw" style="background:${esc(p.colourHex)}"></span>` : ''}${esc(S.colour)}: <b>${esc(a.colourName)}</b>${p.colourPantone ? ` <span dir="ltr">(Pantone ${esc(p.colourPantone)})</span>` : ''}</p>` : ''}${a.edition ? `<p class="ar-fine">${esc(a.edition)}</p>` : ''}</section>
  <section class="ar-sec" id="fit"><p class="ar-eyebrow">${esc(S.secFit)}</p><h2>${a.fitHeading || esc(S.secFit)}</h2><p>${esc(a.fitWho || '')}</p>${a.fitExtra ? `<p>${esc(a.fitExtra)}</p>` : ''}<p><a href="/size-guide/" hreflang="en">${esc(S.sizeGuide)} &larr;</a></p></section>
  ${(a.care || []).length ? `<section class="ar-sec"><p class="ar-eyebrow">${esc(S.secCare)}</p><h2>${a.careHeading || esc(S.secCare)}</h2>${a.careIntro ? `<p>${esc(a.careIntro)}</p>` : ''}<ul class="arp-list">${a.care.map(c => `<li>${esc(c)}</li>`).join('')}</ul></section>` : ''}
  ${(a.faq || []).length ? `<section class="ar-sec"><p class="ar-eyebrow">${esc(S.secFaq)}</p>${a.faq.map(q => `<details class="arp-faq"><summary>${esc(q.q)}</summary><p>${esc(q.a)}</p></details>`).join('')}</section>` : ''}
  <section class="ar-sec"><p class="ar-eyebrow">${esc(S.secDelivery)}</p><p>${shipLine}</p><p>${esc(S.reassure)}</p></section>
  <section class="ar-sec"><p class="ar-eyebrow">${esc(S.secReviews)}</p>${ratingAr(p)}<p class="ar-fine">${esc(S.reviewNote)}</p></section>
  <p class="arp-en"><a href="/products/${p.id}/" hreflang="en" lang="en">${esc(S.readInEnglish)} &larr;</a> &middot; <a href="https://wa.me/971585449946" target="_blank" rel="noopener">${esc(S.whatsapp)}</a></p>
</main>
<script>
(function(){
  var imgs=[].slice.call(document.querySelectorAll('.arp-main img')),th=[].slice.call(document.querySelectorAll('.arp-thumbs button'));
  th.forEach(function(b){b.addEventListener('click',function(){var i=+b.dataset.i;imgs.forEach(function(x,k){x.classList.toggle('on',k===i);});th.forEach(function(x,k){x.classList.toggle('on',k===i);});});});
  var box=document.getElementById('arpBox'); if(!box) return;
  var handle=box.dataset.handle,sizes=document.getElementById('arpSizes'),add=document.getElementById('arpAdd'),now=document.getElementById('arpNow'),msg=document.getElementById('arpMsg');
  var S=${JSON.stringify({ add: S.addToCart, adding: S.adding, added: S.added, sold: S.soldOut, pick: S.selectSize, left1: 'بقيت قطعة واحدة فقط', left2: 'بقيت قطعتان فقط', left3: 'بقيت {n} قطع فقط', leftShort: 'بقي {n}', inSize: 'بمقاس' })};
  var vs=null,sel=null,pendingSize=null,live=false;
  function say(t){msg.textContent=t||'';}
  /* 7 Oct 2026: live remaining count at 3 or fewer. The size is read from the chip's first text node,
     because the chip can now carry a count under the letter. */
  function sz(b){return (b.firstChild&&b.firstChild.nodeValue||'').trim();}
  function left(q){return q===1?S.left1:q===2?S.left2:S.left3.replace('{n}',q);}
  function stock(v){var st=document.getElementById('arpStock'); if(!st) return; var q=v&&v.quantityAvailable;
    if(typeof q==='number'&&q>0&&q<=3){ st.innerHTML=left(q)+' '+S.inSize+' <span dir="ltr">'+v.title+'</span>'; st.hidden=false; } else st.hidden=true; }
  function pick(b){[].forEach.call(sizes.querySelectorAll('.arp-size'),function(x){x.classList.remove('sel');x.setAttribute('aria-pressed','false');});b.classList.add('sel');b.setAttribute('aria-pressed','true');}
  [].forEach.call(sizes.querySelectorAll('.arp-size'),function(b){b.addEventListener('click',function(){
    if(b.disabled) return; pick(b); say('');
    var t=sz(b);
    if(!live){ pendingSize=t; return; }
    sel=(vs||[]).filter(function(v){return v.title===t;})[0]||null;
    stock(sel);
    add.disabled=!sel; add.textContent=sel?S.add:S.pick;
  });});
  function apply(list){
    vs=list; live=true;
    [].forEach.call(sizes.querySelectorAll('.arp-size'),function(b){
      var v=vs.filter(function(x){return x.title===sz(b);})[0];
      if(!v||!v.availableForSale){ b.disabled=true; b.classList.add('out'); b.setAttribute('aria-label',sz(b)+' — '+S.sold); }
      else { var q=v.quantityAvailable;
        if(typeof q==='number'&&q>0&&q<=3){ b.setAttribute('aria-label',sz(b)+' — '+left(q)); b.innerHTML=sz(b)+'<span class="arp-left" dir="rtl">'+S.leftShort.replace('{n}',q)+'</span>'; } }
    });
    if(pendingSize){ var hit=[].filter.call(sizes.querySelectorAll('.arp-size'),function(b){return sz(b)===pendingSize&&!b.disabled;})[0]; pendingSize=null; if(hit) hit.click(); }
  }
  function load(){ if(window.SahraCart&&SahraCart.variants){ SahraCart.variants(handle).then(apply).catch(function(){}); } else setTimeout(load,200); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',load); else load();
  function go(toCheckout){
    if(!sel){ say(S.pick); var f=sizes.querySelector('.arp-size:not([disabled])'); if(f) f.focus(); return; }
    add.disabled=true; add.textContent=S.adding;
    var o=toCheckout?{open:false}:{}; if(/^sahra-trail-(tee|2-in-1-short|kit)$/.test(handle)) o.gift=false;   /* 21 Nov 2026: Trail pieces earn the Trailhead Bag, not the tote */
    SahraCart.add(sel.id,1,o).then(function(){
      if(window.track) try{track(toCheckout?'buy_now':'add_to_cart',{item_id:handle,size:sel.title,lang:'ar'});}catch(e){}
      if(toCheckout){ var st=SahraCart.state&&SahraCart.state(); if(st&&st.checkoutUrl){ if(SahraCart.goCheckout) SahraCart.goCheckout(st.checkoutUrl); else location.href=st.checkoutUrl; return; } }
      add.disabled=false; add.textContent=S.add; say(S.added);
    }).catch(function(){ add.disabled=false; add.textContent=S.add; });
  }
  add.addEventListener('click',function(){go(false);});
  now.addEventListener('click',function(){go(true);});
})();
</script>`;
    const canonical = `${SITE}/ar/products/${p.id}/`;
    if (MIRRORED.has(`/products/${p.id}/`)) { mirrored++; return; }
    write(`ar/products/${p.id}/index.html`, shell({
      lang: 'ar', noindex: AR_PDP_NOINDEX, altHref: `${SITE}/products/${p.id}/`,
      title: a.seoTitle || a.name, desc: a.seoDesc || a.lede, canonical,
      image: `${SITE}${p.imgMain}`,
      jsonld: { '@context': 'https://schema.org', '@type': 'WebPage', name: a.name, inLanguage: 'ar', url: canonical },
      bodyHtml: body, activeNav: 'shop'
    }));
  });

  /* ---- shop ---- */
  const grid = T.map(({ p, a }) => {
    const img = (buildProducts.galShots(p)[0] || [])[0] || p.imgMain;
    return `<a class="arp-tile" href="/ar/products/${p.id}/"><span class="arp-tile-img"><img src="${esc(img)}" alt="${esc(a.altMain || a.name)}" loading="lazy" decoding="async"></span><span class="arp-tile-t">${esc(a.name)}</span><span class="arp-tile-p">${priceHtml(p)}</span>${p.garment !== 'polo' ? `<span class="arp-tile-b">${esc(S.bundle)}</span>` : ''}</a>`;
  }).join('');
  if (MIRRORED.has('/shop/')) mirrored++; else write('ar/shop/index.html', shell({
    lang: 'ar', noindex: AR_PDP_NOINDEX, altHref: `${SITE}/shop/`,
    title: 'المتجر | صحراء وما بعدها', desc: S.fabricTee, canonical: `${SITE}/ar/shop/`,
    jsonld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'المتجر', inLanguage: 'ar', url: `${SITE}/ar/shop/` },
    bodyHtml: `
<main class="ar-main arp">
  <nav class="arp-crumb" aria-label="مسار الصفحة"><a href="/ar/">${esc(S.home)}</a> &lsaquo; <span>${esc(S.shop)}</span></nav>
  <h1>${esc(S.shop)}</h1>
  <p class="ar-lede">${esc(S.shipUae)}</p>
  <div class="arp-grid">${grid}</div>
  <p class="arp-en"><a href="/shop/" hreflang="en" lang="en">English &larr;</a></p>
</main>`, activeNav: 'shop'
  }));
  console.log(`  ✓ Arabic product pages: ${T.length} + /ar/shop/; ${mirrored} left to the Arabic mirror` + (AR_PDP_NOINDEX ? '  (any written here are noindex — awaiting native review)' : ''));
})();

/* ==========================================================================
   Sahra Trail — /trail/ and /ar/trail/  (24 Sep 2026, Faheem)
   ==========================================================================
   The activewear line's coming-soon page. Faheem's brief: its own page, its
   own top-bar link and Shop-menu column, exciting animated visuals of
   mountain hiking and trail running, the Two Ridges logo animated, "coming
   soon", built to create anticipation.
   Approved choices (24 Sep): night-to-dawn fly-up; the logo
   draws itself then flashes like the reflective print; "this season", no date
   (the brief bars 29 Oct until the factory confirms); the two products as
   silhouettes with a reflective glint only; headline "The trail starts
   here."; sign-up on the house list tagged 'trail'; Arabic built alongside,
   noindex until a native read.
   Claims: none about fabric, UPF, cooling or recycling. The reflective mark
   is real (Decision Log 24 Sep); "designed in the UAE" is the house claim.
   Revision (24 Sep, Faheem: "these still look very fake"): the procedural
   three.js terrain is gone. The scene is now a photographic Hajar plate (a
   wadi-floor view of a limestone face with switchbacks, generated in Magnific
   in night and first-light versions, plus a depth map) moved in 2.5D by one
   raw-WebGL shader: parallax, the climb, first light arriving from the back,
   headlamps drawn on the traced path. Plates in assets/trail/hajar-*.
   The scene lives in assets/sahra-trail.js. The lockup below is the locked
   master's own outlines (print-files/sahra-trail/lockup), never retyped. */
(function buildTrail() {
  const PO = require('./preorder-page.js');
  const L = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'sahra-trail-lockup.json'), 'utf8'));
  const T = {
    en: {
      /* 23 Nov 2026 (SEO, Faheem): /trail/ takes "trail running clothing UAE"; /activewear/ takes "UAE activewear brand" */
      /* 25 Nov 2026 (Faheem: "We should be the first result for Sahra trail"): the brand name leads, so the page answers the brand search */
      title: 'Sahra Trail | Trail Running Clothing Designed in the UAE',
      desc: 'Sahra Trail: trail running clothing designed in the UAE. The running tee (AED 139), 2-in-1 shorts (AED 169) and the Kit (AED 279), with UAE hikes by grade.',
      eyebrow: 'A new line from Sahra &amp; Beyond',
      kicker: 'Running &amp; trail kit &middot; designed in the UAE',
      h1: 'Choose the climb.',   /* the Sahra Trail tagline (Faheem, 6 Oct 2026): exactly this, with the full stop */
      cta: 'Join the list',
      scroll: 'Scroll to climb',
      elev: 'Elev', time: 'Time',
      ch: [
        ['01', 'Night', 'Headlamps on', 'On UAE trails the day starts in the dark, ahead of the heat. The Two Ridges mark on the back is reflective, so it catches the light behind you.'],
        ['02', 'Climb', 'Wadi floor to ridge', 'Switchbacks, loose rock and the long pull out of the valley. Sahra Trail is for the <a href="/hiking/">trails</a>, <a href="/wadis/">wadis</a> and ridges of the UAE, from <a href="/locations/wadi-naqab/">Wadi Naqab</a> to <a href="/locations/jebel-jais/">Jebel Jais</a>.'],
        ['03', 'Run', 'Then you run it', 'Trail and run wear from Sahra &amp; Beyond, designed in the UAE.'],
        ['04', 'Dawn', 'First light on the ridge', 'Two pieces to start, and the Kit that pairs them.']
      ],
      firstH: 'The pieces', firstSub: 'Two pieces and the Kit.',
      /* 24 Oct 2026 (buy-intent SEO follow-up): say what the pieces are in the words people search,
         with no performance claims (MASTER_BRIEF Trail rule). English only: no new Arabic. */
      about: { h: 'A running tee and <span style="white-space:nowrap">2-in-1</span> running shorts for UAE trails', p: [
        'Sahra Trail is trail running and hiking wear designed in the UAE: the <a href="/products/sahra-trail-tee/">Sahra Trail Tee</a>, the <a href="/products/sahra-trail-2-in-1-short/">2-in-1 running shorts</a> and <a href="/products/sahra-trail-kit/">the Kit</a> that pairs them. It is made for the Hajar Mountains, the wadis of Ras Al Khaimah and Fujairah, and early runs in Dubai and Abu Dhabi before the heat.',
        'The 2-in-1 running shorts have a hidden inner liner with a bonded phone pocket, a zip pocket for keys and cards, and an internal drawcord. The running tee has raglan sleeves, mesh side panels and covered seams. Both carry the reflective Two Ridges symbol, and both are cut for men, in sizes S to XL. Add <a href="/products/trailhead-bag/">the Trailhead Bag</a>, a canvas drawstring bag, to carry the rest. Delivery is free across the UAE on orders over AED 100. <a href="/activewear/">All activewear &rarr;</a>'
      ] },
      /* 8 Oct 2026 (Faheem): the reveal is public with prices, so the page shows them. Held on the site until confirmed:
         the fabric line and "Lines from the seabed off Khor Fakkan" (both in the Reel). The site loop is cut without them. */
      rv: {
        tee: { name: 'Sahra Trail Tee', price: 'AED 139', line: 'Ocean-inspired print.', feats: ['95% polyester, 5% elastane', 'Raglan sleeves', 'Mesh side panels', 'Covered seams', 'Reflective Two Ridges symbol under the collar'], alt: 'Sahra Trail Tee in powder blue with the ocean-inspired print, front and back' },
        short: { name: 'Sahra Trail 2-in-1 Short', price: 'AED 169', line: 'Wave-inspired graphic.', feats: ['Woven 95% polyester, 5% elastane outer; knit 87% polyester, 13% elastane liner', 'Two shorts in one, with a hidden inner liner', 'Bonded phone pocket in the liner', 'Zip pocket for keys and cards', 'Internal drawcord', 'Reflective Two Ridges symbol'], alt: 'Sahra Trail 2-in-1 Shorts in charcoal with the wave-inspired graphic, front and back' },
        kit: { name: 'The Kit', price: 'AED 279', line: 'The Tee and the 2-in-1 Shorts together.', save: 'Save AED 29', alt: 'The Sahra Trail Kit: the Tee and the 2-in-1 Shorts' },
        renders: '', mock: '',   /* 8 Nov 2026 (Faheem): no Mock-up / renders labels on the Trail images */
        film: 'The reveal', filmAlt: 'Sahra Trail reveal film, muted: the Tee and the 2-in-1 Shorts and their details', pause: 'Pause film', play: 'Play film',
        cta: 'Join the list', ctaSub: 'We tell you about each release the evening before it opens.'
      },
      tee: 'Sahra Trail Tee', short: 'Sahra Trail 2-in-1 Short', reveal: 'Revealed at launch', teeNote: 'Reflective Two Ridges mark under the collar', shortNote: 'Reflective Two Ridges mark on the left leg', flashHint: 'Tap to flash',
      /* 22 Oct 2026 (Faheem): the 24-hour head start is withdrawn. The list is told the evening before each release opens, nothing more. */
      joinH: 'Join the list.', joinP: 'We tell you about each release the evening before it opens. Add your sizes if you know them.',
      ph: 'you@email.com', btn: 'Join the list', fine: 'Sizes help us plan the run. You will also hear about new places and drops now and then. Unsubscribe any time.',
      sizeTee: 'Tee size', sizeShort: 'Short size', sizeAny: 'Not sure yet',
      ok: 'You are on the list. We will tell you the evening before it opens.',
      err: 'Please enter a valid email address.',
      back: 'Meanwhile, the Founding Edition is in the shop &rarr;', backHref: '/shop/',
      hikes: 'Six UAE hikes, by grade &rarr;'
    },
    ar: {
      title: 'صحراء تريل: ملابس رياضية قريبًا | صحراء وما بعدها',
      desc: 'صحراء تريل خط جديد لملابس الجري والمشي الجبلي من صحراء وما بعدها، صُمّم في الإمارات لدروبها ووديانها وقممها. الدفعة الأولى تصل هذا الموسم.',
      eyebrow: 'خط جديد من صحراء وما بعدها',
      kicker: 'ملابس رياضية · الدفعة الأولى هذا الموسم',
      h1: 'الدرب يبدأ من هنا',
      tag: 'Choose the climb.',   /* shown in English under the lockup: no Arabic version is approved (Faheem, 6 Oct 2026) */
      cta: 'كن أول من يعرف',
      scroll: 'مرّر لتصعد',
      elev: 'الارتفاع', time: 'الوقت',
      ch: [
        ['01', 'الليل', 'مصابيح الرأس مضاءة', 'على دروب الإمارات يبدأ اليوم في الظلام، قبل الحرّ. شعار القمّتين على الظهر عاكس، فيلتقط الضوء خلفك.'],
        ['02', 'الصعود', 'من قاع الوادي إلى القمّة', 'منعطفات متعرّجة، وصخور متناثرة، وصعود طويل من الوادي. صحراء تريل لدروب الإمارات ووديانها وقممها.'],
        ['03', 'الجري', 'ثم تجري عليه', 'ملابس للجري والمشي الجبلي من صحراء وما بعدها، صُمّمت في الإمارات.'],
        ['04', 'الفجر', 'أول الضوء على القمّة', 'الدفعة الأولى تصل هذا الموسم: قطعتان للبداية.']
      ],
      firstH: 'الدفعة الأولى', firstSub: 'قطعتان والطقم.',
      rv: {
        tee: { name: 'تيشيرت صحراء تريل', price: '139 درهمًا', line: 'نقشة مستوحاة من البحر.', feats: ['95% بوليستر، 5% إيلاستين', 'أكمام راجلان', 'ألواح شبكية على الجانبين', 'درزات مغطّاة', 'شعار القمّتين العاكس أسفل الياقة'], alt: 'تيشيرت صحراء تريل باللون الأزرق الفاتح بنقشة مستوحاة من البحر، من الأمام والخلف' },
        short: { name: 'شورت صحراء تريل 2 في 1', price: '169 درهمًا', line: 'رسمة مستوحاة من الأمواج.', feats: ['طبقة خارجية منسوجة 95% بوليستر و5% إيلاستين، وبطانة محبوكة 87% بوليستر و13% إيلاستين', 'شورتان في واحد، مع بطانة داخلية مخفية', 'جيب للهاتف ملتصق بالبطانة', 'جيب بسحّاب للمفاتيح والبطاقات', 'رباط داخلي', 'شعار القمّتين العاكس'], alt: 'شورت صحراء تريل 2 في 1 باللون الفحمي برسمة مستوحاة من الأمواج، من الأمام والخلف' },
        kit: { name: 'الطقم', price: '279 درهمًا', line: 'التيشيرت والشورت 2 في 1 معًا.', save: 'وفّر 29 درهمًا', alt: 'طقم صحراء تريل: التيشيرت والشورت 2 في 1' },
        renders: '', mock: '', film: 'فيلم الكشف', filmAlt: 'فيلم الكشف عن صحراء تريل بلا صوت: التيشيرت والشورت 2 في 1 وتفاصيلهما', pause: 'إيقاف الفيلم', play: 'تشغيل الفيلم',
        cta: 'انضم إلى القائمة', ctaSub: ''   /* 22 Oct 2026: 24-hour promise removed; no replacement until an Emirati reader approves one */
      },
      tee: 'تيشيرت صحراء تريل', short: 'شورت صحراء تريل 2 في 1', reveal: 'يُكشف عنه عند الإطلاق', teeNote: 'شعار القمّتين العاكس أسفل الياقة', shortNote: 'شعار القمّتين العاكس على الساق اليسرى', flashHint: 'انقر للوميض',
      /* 22 Oct 2026: the 24-hour promise is cut, not rewritten: these are phrases already on this page. New Arabic waits for an Emirati reader. */
      joinH: 'انضم إلى القائمة', joinP: 'اترك بريدك الإلكتروني ومقاساتك.',
      sizeTee: 'مقاس التيشيرت', sizeShort: 'مقاس الشورت', sizeAny: 'لست متأكدًا بعد',
      ph: 'you@email.com', btn: 'انضم إلى القائمة', fine: 'وستصلك أيضًا أخبار الأماكن والإصدارات الجديدة من حين لآخر. يمكنك إلغاء الاشتراك في أي وقت.',
      ok: 'تمّت إضافتك.',
      err: 'يرجى إدخال بريد إلكتروني صحيح.',
      back: 'حتى ذلك الحين، الإصدار التأسيسي متوفر في المتجر ←', backHref: '/ar/shop/'
    }
  };
  /* centre lines of the two ridges, in the symbol's own units: the reveal masks follow them */
  const NEAR_C = 'M12.6,82.6 Q24.5,63 37.6,49.4 Q58,60.5 77.8,76.6';
  const FAR_C = 'M54.4,32.8 Q61.5,22.2 69.6,17.2 Q80.2,23.3 88.3,31.6';
  const logo = (id) => `
<svg class="tr-logo" id="trLogo" viewBox="${L.vb}" role="img" aria-label="Sahra Trail" tabindex="0">
  <defs>
    <mask id="${id}mN" maskUnits="userSpaceOnUse" x="-50" y="-50" width="200" height="200"><path class="tr-mk tr-mk-n" d="${NEAR_C}" pathLength="1"/></mask>
    <mask id="${id}mF" maskUnits="userSpaceOnUse" x="-50" y="-50" width="200" height="200"><path class="tr-mk tr-mk-f" d="${FAR_C}" pathLength="1"/></mask>
    <clipPath id="${id}clip"><path transform="${L.tr}" d="${L.far} ${L.near}"/></clipPath>
    <linearGradient id="${id}sh" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".45" stop-color="#fff" stop-opacity=".95"/>
      <stop offset=".55" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <g class="tr-sym">
    <path class="tr-near" mask="url(#${id}mN)" transform="${L.tr}" fill="#CFDAD5" fill-rule="evenodd" d="${L.near}"/>
    <g class="tr-far"><path mask="url(#${id}mF)" transform="${L.tr}" fill="#CFDAD5" fill-rule="evenodd" d="${L.far}"/></g>
    <g clip-path="url(#${id}clip)"><rect class="tr-shine" x="-120" y="0" width="120" height="244.5" fill="url(#${id}sh)"/></g>
  </g>
  <path class="tr-word" fill="#CFDAD5" d="${L.word}"/>
</svg>`;
  /* The first run: low-key studio shots of the real garments (Magnific, from the v4 placement renders),
     the locked symbol composited at spec size and position, and a reflective flash layered on top.
     Tee: 50 mm, centred on CB, top edge 3 cm below the CB neck seam. Short: 42 mm, front of the
     wearer's LEFT leg, outer edge 3 cm in from the side seam, just above the hem (Decision Log, v4). */
  const shot = (k, alt) => `<div class="tr-shot"><img class="tr-shot-img" src="/assets/trail/trail-${k}-teaser.webp" width="800" height="993" alt="${alt}" loading="lazy" decoding="async"><img class="tr-flash" src="/assets/trail/trail-${k}-flash.png" alt="" aria-hidden="true" style="${k === 'tee' ? 'left:42.73%;top:14.63%;width:13.47%' : 'left:71.71%;top:64.93%;width:13.15%'}"><i class="tr-sweep" aria-hidden="true"></i></div>`;

  function page(lang) {
    const t = T[lang], AR = lang === 'ar', id = AR ? 'tra' : 'tre';
    const chapters = t.ch.map((c, k) => `
  <section class="tr-ch tr-ch-${k + 1}" aria-labelledby="${id}c${k}">
    <div class="tr-rv">
      <p class="tr-num"><span>${c[0]}</span>&mdash; ${c[1]}</p>
      <h2 id="${id}c${k}">${c[2]}</h2>
      <p class="tr-lede">${c[3]}</p>
    </div>
  </section>`).join('');
    return `
<style>
body.trail-page{background:#111A1F;color:#CFDAD5}
body.trail-page .hdr{background:rgba(17,26,31,.55);border-bottom-color:rgba(207,218,213,.14);color:#CFDAD5}
body.trail-page .hdr a,body.trail-page .hdr button,body.trail-page .brand-sahra,body.trail-page .brand-beyond{color:#CFDAD5}
body.trail-page .brand img{filter:brightness(0) invert(.88) sepia(.25)}
body.trail-page .ftr{position:relative;z-index:2}
#trGL{position:fixed;inset:0;width:100vw;height:100vh;height:100lvh;display:block;z-index:0;background:#111A1F url(data:image/webp;base64,UklGRkQBAABXRUJQVlA4IDgBAAAQCgCdASpAACQAPslSoEunpKMhtVQMAPAZCWUAy2qrUDsgnCOQ3gp9sI2OLK/S4O5m5iJ3bzNc7Lbdh1MSjk0n2GNvJ9764pDWeZjBfANQKAlPCe8cAT5oAAD+7Nfdmo+lgbqxTnxID4B4qGBbL2abEXOfbKBPW+F2jLAh2kphzGvlnxlGD1rHAgvXsN2P07ilXJ8MPfQDVQOXX5AiPBLn1/6PxIiL7C6Q93UaVp8lPdoZeNYmg2l6go4PZF1zZBdYWDSO2RcKjOhGMMqJrYz0NrxslihXPGopfxmpqLxcfu4E7w7Ts7gWPbxL769qKhyX7XY9KfdGqk0kgj1gnMXpuYNL2sKqiitbcmm3L3zIliZLdXgLSNGIdhCsDAUw4jhIskH0RNY9ef5Y/0X8l69B6ZsswYUCAAA=) 50% 66%/cover no-repeat}
.tr-nogl #trGL{background:#111A1F url(/assets/trail/hajar-night-m.webp) 50% 62%/cover no-repeat}
main.tr{position:relative;z-index:1;--tr-dawn:0;max-width:none!important;margin:0!important;padding:0!important;background:transparent!important;box-shadow:none!important;border:0!important}
.tr-veil{position:fixed;inset:0;z-index:0;pointer-events:none;background:radial-gradient(120% 80% at 50% 110%,rgba(17,26,31,0) 40%,rgba(17,26,31,.55) 100%);opacity:calc(1 - var(--tr-dawn,0)*.8)}
.tr section{position:relative;z-index:1}
.tr-hero{min-height:100vh;min-height:100svh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:90px 20px 110px}
.tr-eyebrow{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12px;letter-spacing:.24em;text-transform:uppercase;color:#CFDAD5;opacity:0;animation:trUp .9s 2.9s forwards}
.tr-logo{width:min(760px,88vw);height:auto;margin:22px 0 10px;overflow:visible;cursor:pointer;outline:none}
.tr-mk{fill:none;stroke:#fff;stroke-width:19;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1 2;stroke-dashoffset:1.1}
.tr-logo.go .tr-mk-n{animation:trDraw 1.5s .35s cubic-bezier(.65,0,.35,1) forwards}
.tr-logo.go .tr-mk-f{animation:trDraw 1.1s 1.35s cubic-bezier(.65,0,.35,1) forwards}
.tr-far{transform-box:fill-box;transform-origin:50% 100%}
.tr-logo.go .tr-far{animation:trLift 1.4s 1.3s cubic-bezier(.2,.8,.2,1) both}
.tr-word{opacity:0;transform:translateX(18px)}
.tr-logo.go .tr-word{animation:trWord 1s 2.25s cubic-bezier(.2,.8,.2,1) forwards}
.tr-shine{transform:translateX(0)}
.tr-logo.flash .tr-shine{animation:trShine .8s cubic-bezier(.4,0,.2,1)}
.tr-logo.flash .tr-sym{animation:trBloom 1.2s ease-out}
.tr-logo.flash .tr-word{animation:trWordGlow 1.2s ease-out;opacity:1;transform:none}
@keyframes trDraw{to{stroke-dashoffset:0}}
@keyframes trLift{0%{transform:translateY(14px)}100%{transform:none}}
@keyframes trWord{to{opacity:1;transform:none}}
@keyframes trShine{0%{transform:translateX(0)}100%{transform:translateX(420px)}}
@keyframes trBloom{0%{filter:none}22%{filter:drop-shadow(0 0 14px rgba(255,255,255,1)) drop-shadow(0 0 44px rgba(233,236,230,.75)) brightness(2.1)}100%{filter:none}}
@keyframes trWordGlow{0%{filter:none}30%{filter:drop-shadow(0 0 12px rgba(255,255,255,.55)) brightness(1.35)}100%{filter:none}}
@keyframes trUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
/* The tagline as the lockup's sign-off (Faheem, 6 Oct 2026, option A): Archivo Medium capitals, tracked like TRAIL,
   starting under the S of SAHRA and ending under the L of TRAIL. Every size is a fraction of the lockup's own
   width (min(760px,88vw)): wordmark starts at 29.68% and is 67.14% wide; at .36em tracking the line fills that
   width at a font-size of 4.316% of the lockup. The source stays sentence case with its full stop. */
html body main.tr .tr-hero .tr-tagline{font-family:SB Label,SB Fallback,system-ui,sans-serif!important;text-transform:uppercase;letter-spacing:.16em;font-weight:500!important;font-style:normal!important;font-size-adjust:none!important;
  font-size:min(32.8px,3.798vw)!important;letter-spacing:.36em!important;text-transform:uppercase!important;line-height:1!important;white-space:nowrap;
  color:#CFDAD5!important;text-shadow:0 2px 18px rgba(0,0,0,.6)!important;direction:ltr;unicode-bidi:isolate;text-align:left!important;
  box-sizing:border-box;width:min(760px,88vw);max-width:none!important;padding:0 0 0 min(225.6px,26.12vw)!important;
  margin:calc(min(760px,88vw)*-.052 - 10px) 0 calc(min(760px,88vw)*.05) !important;opacity:0;animation:trUp .9s 2.9s forwards}
.tr-kicker{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12.5px;letter-spacing:.2em;text-transform:uppercase;color:#CFDAD5;opacity:0;animation:trUp .9s 3.1s forwards;margin:4px 0 26px}
.tr-hero h1{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:500;font-size:clamp(40px,7vw,86px);line-height:1.02;margin:0 0 26px;color:#E9ECE6;text-shadow:0 2px 30px rgba(0,0,0,.6);opacity:0;animation:trUp 1.1s 3.35s forwards}
.tr-btn{display:inline-flex;align-items:center;gap:10px;min-height:52px;padding:0 26px;border-radius:0;background:#CFDAD5;color:#111A1F;font-weight:600;font-size:15px;letter-spacing:.06em;text-transform:uppercase;text-decoration:none;opacity:0;animation:trUp .9s 3.7s forwards;box-shadow:0 10px 40px rgba(207,218,213,.25)}
.tr-btn:hover{background:#CFDAD5}
.tr-cue{position:absolute;bottom:92px;left:50%;transform:translateX(-50%);font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:rgba(207,218,213,.7);opacity:0;animation:trUp .9s 4.2s forwards}
.tr-cue i{display:block;width:1px;height:38px;margin:10px auto 0;background:linear-gradient(#CFDAD5,transparent);animation:trCue 1.8s 4.2s infinite}
@keyframes trCue{0%{transform:scaleY(0);transform-origin:top}50%{transform:scaleY(1);transform-origin:top}51%{transform-origin:bottom}100%{transform:scaleY(0);transform-origin:bottom}}
.tr-ch{min-height:120vh;display:flex;align-items:center;padding:0 max(22px,8vw)}
.tr-ch:nth-of-type(odd){justify-content:flex-end}
.tr-ch>div{max-width:520px;padding:26px 28px;border-left:1px solid rgba(207,218,213,.35);background:linear-gradient(90deg,rgba(17,26,31,.55),rgba(17,26,31,0))}
[dir=rtl] .tr-ch>div{border-left:0;border-right:1px solid rgba(207,218,213,.35);background:linear-gradient(270deg,rgba(17,26,31,.55),rgba(17,26,31,0))}
.tr-num{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12px;letter-spacing:.22em;text-transform:uppercase;color:#CFDAD5;margin:0 0 12px}
.tr-num span{color:#CFDAD5;margin-inline-end:10px}
.tr-ch h2{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:500;font-size:clamp(38px,5.6vw,72px);line-height:1.02;margin:0 0 14px;color:#E9ECE6;text-shadow:0 2px 24px rgba(0,0,0,.55)}
.tr-lede{font-size:18px;line-height:1.6;color:#BFC6C0;margin:0;text-shadow:0 1px 12px rgba(0,0,0,.6)}
.tr-rv{opacity:0;transform:translateY(34px);transition:opacity 1s ease,transform 1.1s cubic-bezier(.2,.8,.2,1)}
.tr-rv.in{opacity:1;transform:none}
.tr-first{padding:18vh 20px 10vh;text-align:center}
.tr-about{padding:6vh 20px 4vh}
.tr-about>div{max-width:720px;margin:0 auto;padding:clamp(22px,3vw,34px);border-radius:0;background:rgba(17,26,31,.8);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border:1px solid rgba(207,218,213,.18)}
.tr-about h2{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:600;font-size:clamp(28px,3.4vw,40px);line-height:1.1;color:#E9ECE6;margin:0 0 16px;text-wrap:balance}
.tr-about p{font-size:17px;line-height:1.65;color:#BFC6C0;margin:0 0 14px}
.tr-about a{color:#CFDAD5;text-underline-offset:3px}
.tr-first h2,.tr-join h2{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:500;font-size:clamp(36px,5vw,64px);margin:0 0 8px;color:#111A1F}
.tr-first>div>p,.tr-join p{color:#111A1F;font-size:17px}
.tr-pieces{display:grid;grid-template-columns:repeat(2,minmax(0,340px));gap:28px;justify-content:center;margin-top:36px}
.tr-piece{position:relative;padding:22px 18px 20px;border-radius:0;background:rgba(17,26,31,.78);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border:1px solid rgba(207,218,213,.18);color:#CFDAD5}
.tr-piece{font:inherit;text-align:center;cursor:pointer;display:block;width:100%}
.tr-piece:focus-visible{outline:2px solid #CFDAD5;outline-offset:3px}
.tr-shot{position:relative;aspect-ratio:800/993;border-radius:0;overflow:hidden;background:#111A1F;box-shadow:0 20px 50px rgba(0,0,0,.45)}
.tr-shot-img{display:block;width:100%;height:100%;object-fit:cover}
.tr-flash{position:absolute;height:auto;opacity:0;pointer-events:none;mix-blend-mode:screen;animation:trFlash 5s infinite}
.tr-piece:nth-child(1) .tr-flash{animation-delay:1.2s}.tr-piece:nth-child(2) .tr-flash{animation-delay:3.7s}
.tr-sweep{position:absolute;inset:-10% -60%;pointer-events:none;background:linear-gradient(105deg,transparent 42%,rgba(233,236,230,.10) 49%,rgba(233,236,230,.16) 50%,rgba(233,236,230,.10) 51%,transparent 58%);transform:translateX(-60%);animation:trSweep 5s infinite}
.tr-piece:nth-child(1) .tr-sweep{animation-delay:.95s}.tr-piece:nth-child(2) .tr-sweep{animation-delay:3.45s}
.tr-piece.fl .tr-flash{animation:trFlashTap 1s 1}.tr-piece.fl .tr-sweep{animation:trSweepTap 1s 1}
@keyframes trFlash{0%,100%{opacity:0}3%{opacity:1}9%{opacity:.85}18%{opacity:0}}
@keyframes trSweep{0%{transform:translateX(-60%)}20%,100%{transform:translateX(60%)}}
@keyframes trFlashTap{0%,100%{opacity:0}14%{opacity:1}40%{opacity:.8}}
@keyframes trSweepTap{0%{transform:translateX(-60%)}100%{transform:translateX(60%)}}
.tr-piece b{display:block;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-size:26px;font-weight:600;color:#E9ECE6;margin-top:8px}
.tr-piece small{display:block;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11.5px;letter-spacing:.14em;text-transform:uppercase;color:#CFDAD5;margin-top:6px}
.tr-piece em{display:block;font-style:normal;font-size:13.5px;color:#BFC6C0;margin-top:4px}
.tr-rvl{display:grid;grid-template-columns:minmax(0,340px) minmax(0,460px);gap:40px;justify-content:center;align-items:start;margin-top:40px;text-align:start}
.tr-film{position:sticky;top:96px;margin:0}
/* 13 Oct 2026 (Faheem): the garments are not photographed yet, so every render says so on the image */
.mock-tag{position:absolute;top:12px;inset-inline-start:12px;z-index:2;padding:4px 9px;border-radius:0;background:rgba(17,26,31,.78);color:#E9ECE6;font:600 11px/1.2 SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.08em;text-transform:uppercase;pointer-events:none}
.tr-film video{display:block;width:100%;height:auto;aspect-ratio:9/16;border-radius:0;background:#111A1F;box-shadow:0 30px 70px rgba(0,0,0,.5);border:1px solid rgba(207,218,213,.22)}
.tr-film-btn{position:absolute;bottom:42px;inset-inline-end:12px;min-height:36px;padding:0 14px;border-radius:0;border:0;background:rgba(17,26,31,.72);color:#E9ECE6;font:600 12.5px/1 Archivo,SB Fallback,system-ui,sans-serif;letter-spacing:.06em;cursor:pointer}
.tr-film-btn:focus-visible{outline:2px solid #CFDAD5;outline-offset:2px}
.tr-film figcaption{margin-top:10px;text-align:center;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#BFC6C0}
.tr-cards{display:flex;flex-direction:column;gap:22px}
.tr-card{position:relative;border-radius:0;overflow:hidden;background:rgba(17,26,31,.82);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border:1px solid rgba(207,218,213,.18);color:#CFDAD5;padding:0 0 18px}
.tr-card img{display:block;width:100%;height:auto;aspect-ratio:1080/820}
.tr-card-t{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:16px 20px 0}
html body main.tr .tr-card h3{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:600;font-size:26px;line-height:1.15;margin:0;color:#E9ECE6}
.tr-price{margin:0;font-family:Archivo,SB Fallback,system-ui,sans-serif;font-weight:600;font-size:19px;color:#E9ECE6;white-space:nowrap}
.tr-line{margin:6px 20px 0;font-size:15.5px;color:#CFDAD5}.tr-line b{color:#CFDAD5;font-weight:600}
.tr-card ul{margin:10px 20px 0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:8px}
.tr-card li{font-size:13px;line-height:1.3;padding:6px 10px;border-radius:0;border:1px solid rgba(207,218,213,.28);color:#CFDAD5}
.tr-kit .tr-btn-sm{margin:14px 20px 0;opacity:1;animation:none}
/* 24 Oct 2026 (aesthetic panel): the piece cards use the shared cream card, ink type, the ink pill and the
   shared badge, with Trail teal as the accent; the page around them stays dark */
html body main.tr .tr-card{background:var(--sb-cream,#E9ECE6);color:var(--sb-ink-2,#444F52);border:0;-webkit-backdrop-filter:none;backdrop-filter:none;border-radius:0}
html body main.tr .tr-card h3,html body main.tr .tr-card .tr-price{color:var(--sb-ink,#111A1F)}
html body main.tr .tr-card .tr-line{color:#111A1F}html body main.tr .tr-card .tr-line b{color:var(--sb-copper,#3B2F5C)}
html body main.tr .tr-card .tr-btn-sm{margin:14px 20px 0;opacity:1;animation:none;background:var(--sb-ink,#111A1F);color:var(--sb-cream,#E9ECE6);box-shadow:none}
html body main.tr .tr-card .tr-btn-sm:hover{background:#111A1F}
html body main.tr .tr-card .tr-cta-sub{color:var(--sb-ink-3,#5A6568)}
html body main.tr .tr-form button{border-radius:0;text-transform:none;letter-spacing:.02em;background:var(--sb-ink,#111A1F);color:var(--sb-cream,#E9ECE6)}
html body main.tr .tr-form button:hover{background:#111A1F}
/* 25 Oct 2026 (Faheem): a short intro, then every piece on cream cards beside the reveal film, over the mountain */
.tr-intro{min-height:72vh;display:flex;align-items:center;justify-content:center;padding:10vh 20px}
.tr-intro>div{max-width:680px;padding:30px 32px;border-radius:0;background:rgba(17,26,31,.72);border:1px solid rgba(207,218,213,.2);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.tr-intro h2{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:500;font-size:clamp(32px,4.2vw,52px);line-height:1.06;margin:0 0 14px;color:#E9ECE6;text-wrap:balance}
.tr-intro p{font-size:17px;line-height:1.65;color:#BFC6C0;margin:0}.tr-intro a{color:#CFDAD5;text-underline-offset:3px}
.tr-intro .tr-num{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#CFDAD5;margin:0 0 12px}
.tr-shop{padding:4vh 20px 14vh}
.tr-shop-h{max-width:720px;margin:0 auto 28px;padding:22px 26px;border-radius:0;background:rgba(17,26,31,.72);border:1px solid rgba(207,218,213,.2);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);text-align:center}
.tr-shop-h h2{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size-adjust:.44;font-weight:500;font-size:clamp(30px,3.8vw,48px);line-height:1.06;margin:0 0 10px;color:#E9ECE6;text-wrap:balance}
.tr-shop-h p{font-size:15.5px;line-height:1.55;color:#BFC6C0;margin:0}.tr-shop-h a{color:#E9ECE6;text-underline-offset:3px}
.tr-shop-g{display:grid;grid-template-columns:minmax(0,300px) minmax(0,560px);gap:28px;justify-content:center;align-items:start}
.tr-shop .tr-film{top:110px}
.tr-grid2{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.tr-shop .nb-c{background:var(--sb-cream,#E9ECE6);border-radius:0;padding:10px 10px 14px;box-shadow:0 18px 40px rgba(0,0,0,.4);transition:transform .35s cubic-bezier(.2,.8,.2,1)}
.tr-shop .nb-c:hover{transform:translateY(-4px)}.tr-shop .nb-c b,.tr-shop .nb-c small{padding:0 4px}
.tr-shop .nb-c:focus-visible{outline:3px solid #CFDAD5;outline-offset:3px}
.tr-more{max-width:888px;margin:28px auto 0;padding:22px 26px;border-radius:0;background:rgba(17,26,31,.72);border:1px solid rgba(207,218,213,.2)}
.tr-more p{font-size:15.5px;line-height:1.65;color:#BFC6C0;margin:0}.tr-more a{color:#CFDAD5;text-underline-offset:3px}
.tr-more .tr-more-a{display:flex;flex-wrap:wrap;gap:8px 24px;margin-top:14px;font-weight:600}
@media(max-width:820px){.tr-shop-g{grid-template-columns:1fr;max-width:560px;margin:0 auto}.tr-shop .tr-film{position:relative;top:auto;max-width:260px;margin:0 auto}}
@media(max-width:700px){main.tr .tr-hud{display:none}.tr-intro{min-height:64vh;padding:8vh 16px}.tr-intro>div{padding:22px 20px}.tr-shop{padding:4vh 12px 10vh}.tr-grid2{gap:10px}.tr-shop .nb-c{padding:7px 7px 11px;border-radius:0}.tr-more{padding:18px}}
.tr-cta-sub{margin:8px 20px 0;font-size:13.5px;color:#BFC6C0}
.tr-renders{margin:0;text-align:center;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#BFC6C0}
@media(max-width:820px){.tr-rvl{grid-template-columns:1fr;max-width:460px;margin-left:auto;margin-right:auto;gap:28px}.tr-film{position:relative;top:auto;max-width:300px;margin:0 auto}}
[dir=rtl] .tr-card h3{font-family:inherit!important;font-weight:700!important;font-size:22px!important}
[dir=rtl] .tr-film figcaption,[dir=rtl] .tr-renders{font-family:inherit;letter-spacing:0;text-transform:none;font-size:13px}
.tr-join{padding:8vh 20px 16vh;text-align:center}
.tr-join>div{max-width:560px;margin:0 auto;padding:34px 26px;border-radius:0;background:rgba(233,236,230,.92);color:#111A1F;box-shadow:0 30px 80px rgba(0,0,0,.35)}
.tr-form{display:flex;gap:10px;margin:22px 0 10px}
.tr-form-sizes{flex-direction:column}.tr-row{display:flex;gap:10px}.tr-sizes{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.tr-sizes label{display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:#5A6568}.tr-sizes span{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10.5px;letter-spacing:1.6px;text-transform:uppercase}
.tr-sizes select{min-height:46px;padding:0 12px;border-radius:0;border:1px solid rgba(17,26,31,.3);font:inherit;font-size:15px;background:#fff;color:#111A1F}
@media(max-width:600px){.tr-row{flex-direction:column}}
.tr-form input{flex:1;min-width:0;min-height:52px;padding:0 16px;border-radius:0;border:1px solid rgba(17,26,31,.3);font-size:16px;background:#fff;color:#111A1F}
.tr-form button{min-height:52px;padding:0 22px;border-radius:0;border:0;background:#111A1F;color:#CFDAD5;font-weight:600;font-size:15px;cursor:pointer}
.tr-form button:hover{background:#111A1F}
.tr-join .tr-fine{font-size:13px;color:#5A6568;margin:0}
.tr-join .tr-ok,.tr-join .tr-err{display:none;font-size:15px;margin:12px 0 0}
[data-waitlist-wrap].done .tr-form,[data-waitlist-wrap].done .tr-fine{display:none}
[data-waitlist-wrap].done .tr-ok{display:block;color:#111A1F;font-weight:600}
[data-waitlist-wrap].err .tr-err{display:block;color:#3B2F5C}
[data-waitlist-wrap].loading button{opacity:.6}
.tr-back{display:inline-block;margin-top:22px;color:#111A1F;font-weight:600}
.tr-first,.tr-join{background:linear-gradient(180deg,rgba(0,0,0,0),rgba(0,0,0,0))}
.tr-first h2,.tr-first>div>p{color:#E9ECE6;text-shadow:0 2px 20px rgba(0,0,0,.45)}
.tr-hud{position:fixed;left:18px;bottom:18px;z-index:3;display:flex;gap:18px;align-items:flex-end;padding:10px 14px;border-radius:0;background:rgba(17,26,31,.45);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border:1px solid rgba(207,218,213,.16);font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;color:#CFDAD5;pointer-events:none}
.tr-hud small{display:block;font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:#CFDAD5}
.tr-hud b{display:block;font-size:17px;font-weight:700;letter-spacing:.02em;font-variant-numeric:tabular-nums;direction:ltr}
.tr-hud i{position:absolute;left:14px;right:14px;bottom:6px;height:2px;background:rgba(207,218,213,.18)}
.tr-hud i b{position:absolute;inset:0;background:#CFDAD5;transform-origin:left;transform:scaleX(0)}
/* Arabic: no letter-spacing or capitals (spacing breaks the joins), the page's Arabic face, a size up */
[dir=rtl] .tr-eyebrow,[dir=rtl] .tr-kicker,[dir=rtl] .tr-num,[dir=rtl] .tr-cue,[dir=rtl] .tr-hud small,[dir=rtl] .tr-piece small,[dir=rtl] .tr-btn{
  font-family:inherit;letter-spacing:0;text-transform:none}
[dir=rtl] .tr-eyebrow,[dir=rtl] .tr-kicker{font-size:16px}
[dir=rtl] .tr-num{font-size:15px}[dir=rtl] .tr-cue{font-size:13px}[dir=rtl] .tr-hud small{font-size:11.5px}
[dir=rtl] .tr-btn{font-size:17px}[dir=rtl] .tr-piece small{font-size:13px}
[dir=rtl] .tr-hero h1,[dir=rtl] .tr-ch h2,[dir=rtl] .tr-first h2,[dir=rtl] .tr-join h2,[dir=rtl] .tr-piece b{font-family:inherit;font-weight:700;line-height:1.3}
[dir=rtl] .tr-hud{direction:ltr}
@media(max-width:700px){
  .tr-hero{padding:80px 18px 120px}
  .tr-ch{min-height:105vh;padding:0 18px;justify-content:flex-start!important}
  .tr-ch>div{padding:20px 18px}
  .tr-lede{font-size:17px}
  .tr-pieces{grid-template-columns:1fr;max-width:340px;margin-left:auto;margin-right:auto}
  .tr-form{flex-direction:column}
  .tr-hud{left:12px;bottom:12px;gap:14px;padding:8px 12px}
  .tr-cue{bottom:96px}
}
@media(prefers-reduced-motion:reduce){
  .tr-eyebrow,.tr-kicker,.tr-tagline,.tr-hero h1,.tr-btn,.tr-cue,.tr-word{animation:none!important;opacity:1!important;transform:none!important}
  .tr-mk{stroke-dashoffset:0!important;animation:none!important}.tr-far{animation:none!important}
  .tr-rv{opacity:1;transform:none;transition:none}
  .tr-flash,.tr-sweep,.tr-cue i{animation:none}
}
</style>
${require('./preorder-page.js').stageHead()}${lang === 'ar' ? '' : PO.NB_CSS()}
<canvas id="trGL" aria-hidden="true"></canvas>
<div class="tr-veil" aria-hidden="true"></div>
<main class="tr" id="trail">
  <section class="tr-hero">
    <p class="tr-eyebrow">${t.eyebrow}</p>
    ${logo(id)}
    ${t.tag ? `<p class="tr-tagline" lang="en" dir="ltr">${t.tag}</p>` : `<h1 class="tr-tagline">${t.h1}</h1>`}
    <p class="tr-kicker">${t.kicker}</p>
    ${t.tag ? `<h1>${t.h1}</h1>` : ''}
    ${lang === 'ar' ? `<a class="tr-btn" href="#first-access">${t.cta} <span aria-hidden="true">&darr;</span></a>` : /* 25 Oct 2026 (Faheem): every button goes to the pieces; the waiting list is gone */PO.inc('st0', `<a class="tr-btn st0" href="#pieces">See the pieces <span aria-hidden="true">&darr;</span></a>`) + PO.inc('st1', `<a class="tr-btn st1" href="#pieces">Pre-order Sahra Trail <span aria-hidden="true">&darr;</span></a>`) + `<a class="tr-btn st2" href="#pieces">Shop Sahra Trail <span aria-hidden="true">&darr;</span></a>` + PO.inc('st1', `<p class="tr-cta-sub st1">Pre-order is open. 20% off until Thu 29 Oct, 23:59. Ships from Fri 30 Oct.</p>`)}
    <div class="tr-cue" aria-hidden="true">${t.scroll}<i></i></div>
  </section>
${lang === 'ar' ? `  ${chapters}
  <section class="tr-first" aria-labelledby="${id}first">
    <div class="tr-rv">
      <h2 id="${id}first">${t.firstH}</h2>
      <p>${t.firstSub}</p>
      ${/* 8 Oct 2026: the reveal on the site. Film (muted loop cut from the Reel) beside three cards with prices. */''}
      <div class="tr-rvl">
        <figure class="tr-film"><video id="${id}film" muted loop playsinline preload="none" poster="/assets/trail/reveal/trail-reveal-poster.jpg" width="720" height="1280" aria-label="${t.rv.filmAlt}"><source src="/assets/trail/reveal/trail-reveal-loop.mp4" type="video/mp4"></video>${t.rv.mock ? `<span class="mock-tag">${t.rv.mock}</span>` : ''}
          <button type="button" class="tr-film-btn" data-play="${t.rv.play}" data-pause="${t.rv.pause}" aria-controls="${id}film">${t.rv.play}</button>
          <figcaption>${t.rv.film}${t.rv.renders ? ` &middot; ${t.rv.renders}` : ''}</figcaption></figure>
        <div class="tr-cards">
          ${['tee', 'short'].map(k => { const r = t.rv[k]; return `<article class="tr-card"><img src="/assets/trail/reveal/trail-${k}-720.webp" srcset="/assets/trail/reveal/trail-${k}-720.webp 720w, /assets/trail/reveal/trail-${k}.webp 1080w" sizes="(max-width:700px) 92vw, 420px" width="1080" height="820" alt="${r.alt}" loading="lazy" decoding="async">${t.rv.mock ? `<span class="mock-tag">${t.rv.mock}</span>` : ''}<div class="tr-card-t"><h3>${r.name}</h3><p class="tr-price">${lang === 'ar' ? r.price : PO.cardPrice(+String(r.price).replace(/[^0-9]/g, ''), 'span')}</p></div><p class="tr-line">${r.line}</p>${/* 24 Oct 2026 (aesthetic panel): the feature-pill clusters are gone; the features live on each product page */''}${lang === 'ar' ? '' : `<a class="tr-btn tr-btn-sm" href="/products/sahra-trail-${k === 'tee' ? 'tee' : '2-in-1-short'}/">` + PO.inc('st0', '<span class="st0">See the piece</span>') + PO.inc('st1', '<span class="st1">Pre-order</span>') + `<span class="st2">Shop</span> <span aria-hidden="true">&rarr;</span></a>`}</article>`; }).join('')}
          <article class="tr-card tr-kit"><img src="/assets/trail/reveal/trail-kit-720.webp" srcset="/assets/trail/reveal/trail-kit-720.webp 720w, /assets/trail/reveal/trail-kit.webp 1080w" sizes="(max-width:700px) 92vw, 420px" width="1080" height="820" alt="${t.rv.kit.alt}" loading="lazy" decoding="async">${t.rv.mock ? `<span class="mock-tag">${t.rv.mock}</span>` : ''}<div class="tr-card-t"><h3>${t.rv.kit.name}</h3><p class="tr-price">${lang === 'ar' ? t.rv.kit.price : PO.cardPrice(+String(t.rv.kit.price).replace(/[^0-9]/g, ''), 'span')}</p></div><p class="tr-line">${t.rv.kit.line}${t.rv.kit.save ? ` <b>${t.rv.kit.save}</b>` : ''}</p>
            ${lang === 'ar' ? `<a class="tr-btn tr-btn-sm" href="#first-access">${t.rv.cta} <span aria-hidden="true">&darr;</span></a>${t.rv.ctaSub ? `<p class="tr-cta-sub">${t.rv.ctaSub}</p>` : ''}` : PO.inc('st0', `<span class="st0"><a class="tr-btn tr-btn-sm" href="#first-access">${t.rv.cta} <span aria-hidden="true">&darr;</span></a>${t.rv.ctaSub ? `<p class="tr-cta-sub">${t.rv.ctaSub}</p>` : ''}</span>`) + `<span class="st12"><a class="tr-btn tr-btn-sm" href="/products/sahra-trail-kit/">` + PO.inc('st1', '<span class="st1">Pre-order the kit</span>') + `<span class="st2">Shop the kit</span> <span aria-hidden="true">&rarr;</span></a></span>` + PO.inc('st0', '<p class="st0" style="margin-top:10px"><a class="tr-btn tr-btn-sm" href="/products/sahra-trail-kit/">See the kit <span aria-hidden="true">&rarr;</span></a></p>')}</article>
          ${t.rv.renders ? `<p class="tr-renders">${t.rv.renders}</p>` : ''}
        </div>
      </div>
    </div>
  </section>
  ${t.about ? `<section class="tr-about" aria-labelledby="${id}about"><div class="tr-rv"><h2 id="${id}about">${t.about.h}</h2>${t.about.p.map(x => `<p>${x}</p>`).join('')}</div></section>` : ''}
  <section class="tr-join" id="first-access" aria-labelledby="${id}join">
    <div class="tr-rv" data-waitlist-wrap>
      <h2 id="${id}join">${t.joinH}</h2>
      <p>${t.joinP}</p>
      <form class="tr-form tr-form-sizes" data-waitlist data-source="trail" novalidate>
        ${/* 4 Oct 2026 (CRO panel, idea 17): sizes travel with the address as customer tags; 7 Oct 2026: 22 Oct 2026: the 24-hour head start is withdrawn (Faheem); the list is told the evening before */''}
        <div class="tr-sizes"><label><span>${t.sizeTee}</span><select name="tee_size"><option value="">${t.sizeAny}</option><option>S</option><option>M</option><option>L</option><option>XL</option></select></label><label><span>${t.sizeShort}</span><select name="short_size"><option value="">${t.sizeAny}</option><option>S</option><option>M</option><option>L</option><option>XL</option></select></label></div>
        <div class="tr-row"><input type="email" name="email" placeholder="${t.ph}" aria-label="Email address" autocomplete="email" required dir="ltr">
        <button type="submit">${t.btn}</button></div>
      </form>
      <p class="tr-fine">${t.fine}</p>
      <p class="tr-ok" role="status">${t.ok}</p>
      <p class="tr-err" role="alert">${t.err}</p>
      <a class="tr-back" href="${t.backHref}">${t.back}</a>${t.hikes ? `<br><a class="tr-back" href="/trail/hikes/" style="margin-top:10px">${t.hikes}</a>` : ''}
    </div>
  </section>
` : `  <section class="tr-intro" aria-labelledby="${id}about"><div class="tr-rv"><p class="tr-num">Sahra Trail</p><h2 id="${id}about">${t.about.h}</h2><p>${t.about.p[0]}</p></div></section>
  <section class="tr-shop" id="pieces" aria-labelledby="${id}first">
    <div class="tr-shop-h"><h2 id="${id}first">${PO.inc('st0', '<span class="st0">All the pieces, on <span style="white-space:nowrap">pre-order</span> from Wed 28 Oct</span>')}${PO.inc('st1', '<span class="st1">All the pieces, on <span style="white-space:nowrap">pre-order</span> now</span>')}<span class="st2">All the pieces</span></h2><p>${PO.trailLede()}</p></div>
    <div class="tr-shop-g">
      <figure class="tr-film"><video id="${id}film" muted loop playsinline preload="none" poster="/assets/trail/reveal/trail-reveal-poster.jpg" width="720" height="1280" aria-label="${t.rv.filmAlt}"><source src="/assets/trail/reveal/trail-reveal-loop.mp4" type="video/mp4"></video>${t.rv.mock ? `<span class="mock-tag">${t.rv.mock}</span>` : ''}
        <button type="button" class="tr-film-btn" data-play="${t.rv.play}" data-pause="${t.rv.pause}" aria-controls="${id}film">${t.rv.play}</button>
        <figcaption>${t.rv.film}${t.rv.renders ? ` &middot; ${t.rv.renders}` : ''}</figcaption></figure>
      <div class="nb-g tr-grid2">${PO.products().filter(p => p.line === 'trail').map(p => PO.newCard(p)).join('')}</div>
    </div>
    <div class="tr-more"><p>${t.about.p[1]}</p><p class="tr-more-a"><a href="/trail/hikes/">${t.hikes}</a><a href="/shop/">The Founding Edition &rarr;</a></p></div>
  </section>
`}
  <div class="tr-hud" aria-hidden="true"><div><small>${t.elev}</small><b id="trElev">190 m</b></div><i><b id="trBar"></b></i></div>
</main>
<script src="/assets/sahra-trail.js" defer></script>`;
  }

  /* ======================================================================
     11 Nov 2026: SAHRA TRAIL JOINS THE HOUSE BRAND on the site (Faheem, 10 Nov: "The trail merge will be done";
     11 Nov: "Proceed with trail merge"; look rules in claude/HANDOFF-Trail-merge-into-house-brand-10-Nov-2026.md).
     Sahra Trail is a range inside Sahra & Beyond, not a second brand, so /trail/ is now a range page in the house
     look, like every listing page: the house header, the house opener on a real daylight photo, one grid of the
     site's product card, and the range copy as reading text. What went:
       - the Sahra Trail lockup as a brand logo, and "A new line from Sahra & Beyond";
       - the night-sky scene and its rendered plates (assets/sahra-trail.js is no longer loaded here);
       - the reveal film, the dark glass panels and the small tiles on a photo.
     What stays: the range name, the Two Ridges as a small range mark beside the name, "Choose the climb." as the
     range line, the prices, the hikes. /ar/trail/ is the automatic mirror of this page (ar-mirror.js), like every
     other Arabic page; the range line stays in English there (his decision of 6 Oct).
     The scene page above (page(), T) is kept in the file, switched off.
     ====================================================================== */
  const TRAIL_FROM_SCENE = false;
  if (!TRAIL_FROM_SCENE) {
    const canonical = `${SITE}/trail/`;
    const trail = PO.pickNew(p => p.line === 'trail');
    const mark = `<svg class="ho-mk" viewBox="31 31 205 183" aria-hidden="true" focusable="false"><path transform="${L.tr}" fill-rule="evenodd" d="${L.far}"/><path transform="${L.tr}" fill-rule="evenodd" d="${L.near}"/></svg>`;
    const jsonld = [
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Sahra Trail', description: T.en.desc, url: canonical, isPartOf: { '@type': 'WebSite', name: 'Sahra & Beyond', url: SITE + '/' }, about: { '@id': SITE + '/trail/#brand' } },
      BE.trailBrand(), BE.org(),   /* 25 Nov 2026: /trail/ is the Sahra Trail brand's home page (brand-entity.js) */
      { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Sahra Trail', itemListElement: trail.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.plain, url: `${SITE}/products/${p.handle}/` })) },
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Sahra Trail', item: canonical }] }
    ];
    const body = `${HEROES.house('trail', { h1: T.en.h1, line: 'Running and trail wear from Sahra &amp; Beyond, designed in the UAE.', crumbs: '<a href="/">Home</a> &rsaquo; <span>Sahra Trail</span>', kickerHtml: mark + 'Sahra Trail' })}
  <main>
    ${houseGrid({ news: trail, fits: false, label: 'Sahra Trail', note: PO.trailLede() }).replace('<section class="nb hg', '<section id="pieces" class="nb hg')}
    <div class="content"><h2>${T.en.about.h}</h2><p>${T.en.about.p[0]}</p><p>${T.en.about.p[1]}</p></div>
    <nav class="catnav" aria-label="More from Sahra Trail">
      <a href="/trail/hikes/"><b>UAE hikes, by grade</b><span>Distance, climb, time and trailhead for each route</span></a>
      <a href="/trail/running-in-the-uae/"><b>Trail running in the UAE</b><span>The season, the mountain rules and where to start</span></a>
      <a href="/shop/"><b>The whole collection</b><span>Tees, polos and hoodies from Sahra &amp; Beyond</span></a>
    </nav>
    ${newsletterBlock()}
    <p class="back"><a href="/shop/">All products &rarr;</a></p>
  </main>`;
    write('trail/index.html', shell({ title: T.en.title, desc: T.en.desc, canonical, jsonld, bodyHtml: body, activeNav: 'trail', bodyClass: 'buy-page ls-page',
      image: `${SITE}/assets/preorder/og/pm2-sahra-trail-kit-01-lunge-og.jpg` }));
    console.log('  ✓ Sahra Trail: /trail/ as a range page in the house look (/ar/trail/ is mirrored)');
    return;
  }
  const canonEn = `${SITE}/trail/`, canonAr = `${SITE}/ar/trail/`;
  write('trail/index.html', shell({
    title: T.en.title, desc: T.en.desc, canonical: canonEn, bodyClass: 'trail-page', activeNav: 'trail',
    image: `${SITE}/assets/trail/sahra-trail-og.png`,
    jsonld: { '@context': 'https://schema.org', '@type': 'WebPage', name: 'Sahra Trail', description: T.en.desc, url: canonEn,
      isPartOf: { '@type': 'WebSite', name: 'Sahra & Beyond', url: SITE + '/' } },
    bodyHtml: page('en')
  }));
  write('ar/trail/index.html', shell({
    lang: 'ar', noindex: true, altHref: canonEn,
    title: T.ar.title, desc: T.ar.desc, canonical: canonAr, bodyClass: 'trail-page', activeNav: 'trail',
    image: `${SITE}/assets/trail/sahra-trail-og.png`,
    jsonld: { '@context': 'https://schema.org', '@type': 'WebPage', name: 'Sahra Trail', inLanguage: 'ar', url: canonAr },
    bodyHtml: page('ar')
  }));
  console.log('  ✓ Sahra Trail: /trail/ + /ar/trail/ (Arabic noindex, awaiting native review)');
})();

/* Sahel · The Coast Edition (6 Oct 2026): the page lives in sahel-page.js */
require('./sahel-page.js')({ shell, write, SITE });
/* Sahel + Sahra Trail pre-order and launch (22 Oct 2026): 14 product pages and /new/, staged by time (see preorder-page.js) */
require('./preorder-page.js')({ shell, write, SITE });

/* Sahra Trail hikes for the QR cards (6 Oct 2026): six routes, an index and the /h/<n>/ short addresses. PERMANENT URLS. */
require('./trail-hikes.js')({ shell, write, SITE, esc, root: __dirname, notOperator });

/* hreflang from the ENGLISH side. Google needs the pairing declared BOTH ways or
   it ignores it, and the Arabic pages cannot declare it alone. Injected rather
   than threaded through every page builder because two of the three counterparts
   (the homepage, and anything hand-maintained) never pass through shell().
   Runs only while /ar/ is indexable - pointing English pages at a noindexed page
   would be worse than declaring nothing. */
(function applyArabicHreflang() {
  if (AR_NOINDEX) { console.log('  – hreflang from EN skipped (/ar/ is noindex)'); return; }
  const PAIRS = [
    ['index.html',        '/',         '/ar/'],
    ['about/index.html',  '/about/',   '/ar/about/'],
    ['contact/index.html','/contact/', '/ar/contact/']
  ];
  let n = 0;
  for (const [rel, en, ar] of PAIRS) {
    const fp = path.join(__dirname, rel);
    if (!fs.existsSync(fp)) continue;
    let src = fs.readFileSync(fp, 'utf8');
    if (src.indexOf('rel="alternate" hreflang="ar"') !== -1) continue;   /* the footer's العربية link also carries hreflang="ar" (1 Oct 2026) */
    const tags = `<link rel="alternate" hreflang="en" href="${SITE}${en}">\n`
               + `<link rel="alternate" hreflang="ar" href="${SITE}${ar}">\n`
               + `<link rel="alternate" hreflang="x-default" href="${SITE}${en}">\n`;
    if (!/<\/head>/i.test(src)) continue;
    fs.writeFileSync(fp, src.replace(/<\/head>/i, tags + '</head>'));
    n++;
  }
  console.log(`  ✓ hreflang pairs declared from ${n} English page(s)`);
})();

/* Paused Oversized fits (specimen.js PAUSED). 30 Oct 2026: the Sahel Oversized tees and the hoodies were withdrawn.
   31 Oct 2026 (Faheem: "Keep oversized as coming back soon and make super oversized drop shoulder fits live with our
   current inventory"): the current stock is sold as Super Oversized (tees <design>-super-oversized, hoodies their
   original handle); the six -oversized handles have no Shopify product until the re-cut Oversized fit returns, and
   their own pages say "Back soon". Generated lists already leave them out (preorder-page.js onSale/primary); this
   step is the safety net for any card left in a page (index.html is a hand-edited source that this step rewrites
   in place): a card linking a paused handle is pointed at the design's Super Oversized (tee) or the hoodie's own
   handle, or removed when that card is already on the page; ItemList structured data drops paused handles; a
   Sahel grid left empty says why. The fit switches on the product pages are not cards and keep their link.
   Runs before the Arabic mirror so /ar/ follows. To undo: empty specimen.js PAUSED. */
(function pauseOversizedCards() {
  const PO = require('./preorder-page.js');
  const PAUSED = Object.keys(require('./specimen.js').PAUSED);
  if (!PAUSED.length) return;
  const all = PO.products();
  const target = h => { const p = all.find(x => x.handle === h); if (!p || !p.fitsList) return null;
    const f = p.fitsList.find(x => x.fit === 'Super Oversized' && x.onSale); return f ? f.handle : PO.primaryHandle(p); };
  const files = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules' || (d === '.' && e.name === 'ar')) continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f); else if (e.name === 'index.html') files.push(f);   /* paused pages too: their rails must not list other paused pieces */
    }
  })('.');
  const rx = new RegExp('<a (?:role="listitem" )?class="(po-card|nb-c|lb-c|sh-sc|hring-card hring-new|pl-tee)" href="/products/(' + PAUSED.join('|') + ')/"[^>]*>[\\s\\S]*?</a>', 'g');
  const rxA = new RegExp('<article class="pcard(?: on)?" data-handle="(' + PAUSED.join('|') + ')"[^>]*>[\\s\\S]*?</article>', 'g');
  let removed = 0, moved = 0, lists = 0, pages = 0;
  for (const f of files) {
    let html = fs.readFileSync(f, 'utf8');
    if (!PAUSED.some(h => html.includes('/products/' + h + '/'))) continue;
    const before = html;
    html = html.replace(rx, (card, cls, h) => {
      const to = target(h);
      if (!to || html.includes('class="' + cls + '" href="/products/' + to + '/"')) { removed++; return ''; }
      moved++;
      return card.split('/products/' + h + '/').join('/products/' + to + '/').split('data-handle="' + h + '"').join('data-handle="' + to + '"')
        .replace(/(?<!Super )Oversized fit/g, 'Super Oversized fit').replace(/&mdash; Oversized/g, '&mdash; Super Oversized');
    });
    /* 3 Nov 2026: list blocks now draw .pcard articles (PO.bigCard); same rule: move to the fit on sale, or drop if it is already listed */
    html = html.replace(rxA, (card, h) => {
      const to = target(h);
      if (!to || html.includes('data-handle="' + to + '"')) { removed++; return ''; }
      moved++;
      return card.split('/products/' + h + '/').join('/products/' + to + '/').split('data-handle="' + h + '"').join('data-handle="' + to + '"')
        .replace(/(?<!Super )Oversized fit/g, 'Super Oversized fit');
    });
    /* a Sahel block left with no cards: say why instead */
    html = html.replace(/<div class="(?:nb-g|pcards nb-pc)"><\/div>/g, '<p class="nb-l nb-paused">Our Sahel Oversized fit is being re-cut to our original Oversized size and will be back soon. <a href="/sahel/">See what is available from Sahel</a>.</p>');
    html = html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (tag, body) => {
      if (!PAUSED.some(h => body.includes('/products/' + h + '/'))) return tag;
      let j; try { j = JSON.parse(body); } catch (e) { return tag; }
      let hit = false;
      (function fix(o) {
        if (!o || typeof o !== 'object') return;
        if (Array.isArray(o)) return o.forEach(fix);
        if (o['@type'] === 'ItemList' && Array.isArray(o.itemListElement)) {
          const keep = o.itemListElement.filter(it => !PAUSED.some(h => JSON.stringify(it).includes('/products/' + h + '/')));
          if (keep.length !== o.itemListElement.length) { hit = true; keep.forEach((it, i) => { if (it.position != null) it.position = i + 1; }); o.itemListElement = keep; if (o.numberOfItems != null) o.numberOfItems = keep.length; }
        }
        Object.values(o).forEach(fix);
      })(j);
      if (!hit) return tag;
      lists++;
      return '<script type="application/ld+json">' + JSON.stringify(j) + '</script>';
    });
    if (html !== before) { fs.writeFileSync(f, html); pages++; }
  }
  console.log(`  ✓ paused Oversized fits (Sahel tees and hoodies, being re-cut): ${removed} card(s) removed, ${moved} pointed at Super Oversized, ${lists} ItemList(s) trimmed, on ${pages} page(s)`);
})();
/* r221 (31 Dec 2026): on a page with product cards, the ItemList in its structured data names exactly the cards it shows, in the
   same order (one entry per design where the grid has one card per design). Entries already written for a product keep their
   details. Only a list made of products is touched. The homepage keeps its own list. Runs before the Arabic mirror. */
(function itemListsMatchCards() {
  let n = 0;
  const dec = t => t.replace(/&mdash;/g, '\u2014').replace(/&amp;/g, '&').replace(/&rsquo;/g, '\u2019').replace(/\s+/g, ' ').trim();
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (/^(\.|node_modules$|_backup$|_drafts$|admin$|assets$|products$)/.test(e.name) || (d === ROOT && e.name === 'ar')) continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) { walk(f); continue; }
      if (e.name !== 'index.html' || d === ROOT) continue;
      const h = fs.readFileSync(f, 'utf8'); if (h.indexOf('<article') < 0 || h.indexOf('ItemList') < 0) continue;
      const seen = new Set(), cards = [...h.matchAll(/<article[^>]*class="pcard\b[\s\S]*?<\/article>/g)].map(m => /class="pcard-t"[^>]*href="([^"]+)"[^>]*>([^<]*)</.exec(m[0])).filter(m => m && !seen.has(m[1]) && seen.add(m[1])).map(m => [SITE + m[1], dec(m[2])]);
      if (!cards.length) continue;
      const out = h.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (tag, body) => {
        if (body.indexOf('ItemList') < 0) return tag;
        let j; try { j = JSON.parse(body); } catch (x) { return tag; }
        let hit = false; const url = it => it.url || (it.item && it.item.url) || '';
        (Array.isArray(j) ? j : j['@graph'] || [j]).forEach(o => {
          const L = o && o['@type'] === 'ItemList' && o.itemListElement; if (!Array.isArray(L) || !L.length || !L.every(it => /\/(products\/[a-z0-9-]+|tote)\/$/.test(url(it)))) return;
          const had = {}; L.forEach(it => { had[url(it)] = it; });
          o.itemListElement = cards.map(([u, name], i) => had[u] ? Object.assign({}, had[u], { position: i + 1 }, had[u].item ? {} : { name }) : { '@type': 'ListItem', position: i + 1, name, url: u });
          if (o.numberOfItems != null) o.numberOfItems = cards.length;
          hit = true;
        });
        if (!hit) return tag; n++;
        return '<script type="application/ld+json">' + JSON.stringify(j) + '</script>';
      });
      if (out !== h) fs.writeFileSync(f, out);
    }
  })(ROOT);
  console.log(`  \u2713 ItemList matches the cards on ${n} page(s)`);
})();

/* Arabic mirror of every other indexable page (30 Oct 2026, Faheem: "create Arabic pages for all
   our site ... make them live"). See ar-mirror.js. Runs before the site-wide walkers below so the
   Arabic pages get the same bar, nav, pixels, asset hashes, WebP and legibility layer. */
/* 29 Nov 2026: the Sahra Passport's Stamp here line on product and place pages, before the mirror so /ar/ gets it */
{ const n = require('./passport-page.js').inject(ROOT); console.log('  \u2713 passport: Stamp here line on ' + n + ' page(s)'); }
(function applyPlaceLabels() {
  /* 29 Nov 2026 (brand standard "Passport", section 6): the place label on product cards names the piece's place and
     emirate, "KHOR FAKKAN · SHARJAH" (capitals come from the CSS). It replaces the old "Inspired by Khor Fakkan" line, on
     the English pages; it runs before the Arabic mirror, so /ar/ gets the label through the mirror's dictionary like
     every other string (content/ar-mirror/t15.json). The card's product link says which piece it is. The polo has no place and keeps
     its line. Idempotent: a label already written carries data-pl. */
  const EM = { 'RAK': 'Ras Al Khaimah', 'UAQ': 'Umm Al Quwain' };
  const EM_AR = { 'Abu Dhabi': 'أبوظبي', 'Dubai': 'دبي', 'Sharjah': 'الشارقة', 'Ajman': 'عجمان', 'Umm Al Quwain': 'أم القيوين', 'Ras Al Khaimah': 'رأس الخيمة', 'Fujairah': 'الفجيرة' };
  const map = {};
  try { for (const f of fs.readdirSync(path.join(ROOT, 'content', 'products')).filter(f => f.endsWith('.json'))) {
    const j = readJSON(path.join(ROOT, 'content', 'products', f)); if (j && j.placeName && j.placeEmirate) map[j.id || f.replace('.json', '')] = { n: j.placeName, e: EM[j.placeEmirate] || j.placeEmirate }; } } catch (e) {}
  try { for (const p of require('./preorder-page.js').products()) { if (!p.place) continue;
    const loc = readJSON(path.join(ROOT, 'content', 'locations', p.place[1] + '.json'));
    if (loc && loc.emirate) map[p.handle] = { n: p.place[0], e: EM[loc.emirate] || loc.emirate }; } } catch (e) {}
  const pages = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin', 'uploads', 'content'].includes(e.name) || (d === __dirname && e.name === 'ar')) continue;
    const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) pages.push(p); } })(__dirname);
  let n = 0, touched = 0;
  for (const f of pages) {
    const src = fs.readFileSync(f, 'utf8'); if (src.indexOf('card-place') < 0) continue;
    const ar = /<html[^>]*lang="ar"/i.test(src.slice(0, 400));
    const out = src.replace(/<(div|span) class="(card-place|pcard-place)">([\s\S]*?)<\/\1>/g, (m, tag, cls, txt, at, all) => {
      let back = all.slice(Math.max(0, at - 16000), at);
      const starts = [...back.matchAll(/<(?:article|a|div)\s+class="(?:pcard|card)[\s"]/g)]; const st = starts.length ? starts[starts.length - 1].index : -1;
      if (st > -1) back = back.slice(st);   /* only this card's own link: a card with no product (the tote) keeps its line */
      const hs = [...back.matchAll(/(?:\/products\/|data-handle=")([a-z0-9-]+)/g)]; const h = hs.length ? hs[hs.length - 1][1] : '';
      const pl = map[h]; if (!pl) return m;
      let label;
      if (ar) { const name = txt.replace(/<[^>]+>/g, '').split(' · ')[0].replace(/^\s*مستوحى من\s+/, '').trim(); if (!name || !EM_AR[pl.e]) return m; label = name + ' · ' + EM_AR[pl.e]; }
      else label = pl.n + ' · ' + pl.e;
      n++; return `<${tag} class="${cls}" data-pl="1">${label.replace(/&(?!amp;)/g, '&amp;')}</${tag}>`;
    });
    if (out !== src) { fs.writeFileSync(f, out); touched++; }
  }
  console.log(`  ✓ Place labels: ${n} card label(s) on ${touched} page(s)`);
})();
require('./ar-mirror.js').build();

/* 11.11 sale (r99, 3 Nov 2026, Faheem): until Sun 15 Nov 23:59 UAE every price of a sale product, EN and /ar/,
   shows the sale price with the full price struck through, JSON-LD offers and Tabby follow the sale price, and
   the "Any 2 tees for AED 359" wording is hidden. Runs after the mirror, so the Arabic dictionaries never see
   sale wording; the Arabic comes from sale.js. After END this adds nothing. See sale.js. */
{ const n = SALE.decorateAll(ROOT);
  console.log(SALE.on() ? `  \u2713 11.11 sale on until ${new Date(SALE.END).toISOString()}: ${n} page(s) carry sale prices` : '  \u2713 11.11 sale over: full prices, no sale markup'); }

/* ==========================================================================
   AED 50 first-order offer — bar + email-capture modal on every page.
   ==========================================================================
   assets/sahra-welcome.{css,js}. Injected here rather than hand-written into
   ~60 pages, for the same reason as the TikTok pixel above: a hand-maintained
   tag drifts. Idempotent — a page already carrying the tag is left alone.

   Runs AFTER the Arabic and Trail builds (30 Sep 2026: they were written after this step and never got the bar) and BEFORE stampAssets so both files get their ?v= content hash.

   The script inserts its bar ABOVE .sb-topbar and then owns --topbar-h,
   setting it to the SUM of both bars; body.has-topbar nav{top:var(--topbar-h)}
   positions the fixed nav, so a stale value puts the nav over the page.
   ========================================================================== */
(function applyWelcomeOffer() {
  const CSS = '<link rel="stylesheet" href="/assets/sahra-welcome.css">';
  const JS = '<script src="/assets/sahra-welcome.js" data-sbw defer></script>';
  const SKIP = new Set(['coming-soon.html']);
  const pages = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html') && !SKIP.has(e.name)) pages.push(p);
    }
  })(__dirname);
  let touched = 0, missing = [];
  for (const f of pages) {
    const src = fs.readFileSync(f, 'utf8');
    if (src.indexOf('/assets/sahra-welcome.js') !== -1) continue;
    if (!/<\/head>/i.test(src)) { missing.push(path.relative(__dirname, f)); continue; }
    const out = src.replace(/<\/head>/i, CSS + '\n' + JS + '\n</head>');
    if (out !== src) { fs.writeFileSync(f, out); touched++; }
  }
  console.log(`  ✓ Welcome offer on ${pages.length - missing.length} page(s)` + (touched ? ` (${touched} added)` : '') + (missing.length ? ` - no <head> in: ${missing.join(', ')}` : ''));
})();

(function applyShopMenu() {
  const CSS = '<link rel="stylesheet" href="/assets/sahra-nav.css">';
  const JS = '<script src="/assets/sahra-nav.js" data-sbn defer></script>';
  const SKIP = new Set(['coming-soon.html']);
  const pages = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html') && !SKIP.has(e.name)) pages.push(p);
    }
  })(__dirname);
  let touched = 0, missing = [];
  for (const f of pages) {
    const src = fs.readFileSync(f, 'utf8');
    if (src.indexOf('/assets/sahra-nav.js') !== -1) continue;
    if (!/<\/head>/i.test(src)) { missing.push(path.relative(__dirname, f)); continue; }
    const out = src.replace(/<\/head>/i, CSS + '\n' + JS + '\n</head>');
    if (out !== src) { fs.writeFileSync(f, out); touched++; }
  }
  console.log(`  ✓ Shop menu on ${pages.length - missing.length} page(s)` + (touched ? ` (${touched} added)` : '') + (missing.length ? ` - no <head> in: ${missing.join(', ')}` : ''));
})();

(function applySystem() {
  /* 24 Oct 2026 (aesthetic-coherence panel): the shared design system, last in <head> on every page */
  const CSS = '<link rel="stylesheet" href="/assets/sahra-system.css">';
  const FONT = '<link rel="preload" href="/assets/fonts/archivo-var-latin.woff2" as="font" type="font/woff2" crossorigin>';
  const SKIP = new Set(['coming-soon.html']);
  const pages = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin', 'uploads'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html') && !SKIP.has(e.name)) pages.push(p);
    }
  })(__dirname);
  let touched = 0;
  for (const f of pages) {
    const src = fs.readFileSync(f, 'utf8');
    if (!/<\/head>/i.test(src)) continue;
    /* 29 Nov 2026 (brand standard "Passport"): the fonts are self-hosted (assets/fonts, faces in sahra-system.css).
       The Google Fonts links go; Archivo, the one Latin file behind every Latin face, is preloaded. Arabic files load
       only where Arabic text is on the page (unicode-range). */
    const stripped = src.replace(/<link rel="stylesheet" href="\/assets\/sahra-system\.css[^"]*">\n?/g, '')
      .replace(/<link rel="preload" href="\/assets\/fonts\/[^"]*"[^>]*>\n?/g, '')
      .replace(/<link rel="preconnect" href="https:\/\/fonts\.(googleapis|gstatic)\.com"[^>]*>\n?/g, '')
      .replace(/<link href="https:\/\/fonts\.googleapis\.com\/css2[^"]*" rel="stylesheet">\n?/g, '')
      .replace(/<meta name="theme-color" content="[^"]*">/i, '<meta name="theme-color" content="#111A1F">');
    const out = stripped.replace(/<\/head>/i, FONT + '\n' + CSS + '\n</head>');
    if (out !== src) { fs.writeFileSync(f, out); touched++; }
  }
  console.log(`  \u2713 Design system stylesheet on ${pages.length} page(s)` + (touched ? ` (${touched} updated)` : ''));
})();
(function applyMeasure() {
  /* 25 Oct 2026 (retention audit): attribution into the cart, view_item_list, and view_item where a
     product page has none (assets/sahra-measure.js). Deferred, before </head>, on every page. */
  const TAG = '<script src="/assets/sahra-measure.js" defer></script>';
  const SKIP = new Set(['coming-soon.html']);
  const pages = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin', 'uploads'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html') && !SKIP.has(e.name)) pages.push(p);
    }
  })(__dirname);
  let touched = 0;
  for (const f of pages) {
    const src = fs.readFileSync(f, 'utf8');
    if (!/<\/head>/i.test(src)) continue;
    const stripped = src.replace(/<script src="\/assets\/sahra-measure\.js[^"]*" defer><\/script>\n?/g, '');
    const out = stripped.replace(/<\/head>/i, TAG + '\n</head>');
    if (out !== src) { fs.writeFileSync(f, out); touched++; }
  }
  console.log(`  \u2713 Measurement script on ${pages.length} page(s)` + (touched ? ` (${touched} updated)` : ''));
})();
(function applyZoom() {
  /* 28 Oct 2026 (Faheem: "every photo needs to be clickable and zoomable"): the shared photo viewer
     (assets/sahra-zoom.js), deferred, on every page. It wires [data-zoom-gallery] blocks and serves the
     product pages' and /shop/'s own "open the photo" calls. */
  const TAG = '<script src="/assets/sahra-zoom.js" defer></script>';
  const pages = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin', 'uploads'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html') && e.name !== 'coming-soon.html') pages.push(p);
    }
  })(__dirname);
  let touched = 0;
  for (const f of pages) {
    const src = fs.readFileSync(f, 'utf8');
    if (!/<\/head>/i.test(src)) continue;
    /* 28 Oct 2026 (conversion fixes): warm the connection to Shopify's checkout, so the tap on Checkout waits less */
    const PRE = '<link rel="preconnect" href="https://checkout.sahraandbeyond.ae">';
    const out = src.replace(/<script src="\/assets\/sahra-zoom\.js[^"]*" defer><\/script>\n?/g, '').replace(/<link rel="preconnect" href="https:\/\/checkout\.sahraandbeyond\.ae">\n?/g, '').replace(/<\/head>/i, PRE + '\n' + TAG + '\n</head>');
    if (out !== src) { fs.writeFileSync(f, out); touched++; }
  }
  console.log(`  \u2713 Photo viewer script on ${pages.length} page(s)` + (touched ? ` (${touched} updated)` : ''));
})();
(function deferCycleFrames() {
  /* 29 Oct 2026 (site speed handover: homepage 5.2 MB, /sahel/ 4.3 MB on a phone, about 3.3 MB of it card
     photos). A card's slideshow is a stack of <img> in one spot, so every frame of every card near the screen
     sat inside the browser's lazy-load distance and was fetched at once. Every frame after the cover now
     carries data-src/data-srcset instead of src/srcset; assets/sahra-market.js (warm) fetches it when the
     slideshow is about to need it. The timing of the slideshow itself is unchanged. Idempotent; inline
     scripts are left alone (frames a script builds keep their src and still work). Also swaps any older
     pasted copy of the GA4 block for the shared one (ga4.js), on every page. */
  const G = require('./ga4.js');
  const GA_RE = /<!-- Google Analytics 4 -->\s*(?:<script async src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=[^"]+"><\/script>\s*)?<script>[\s\S]*?<\/script>(?:\s*<script defer src="\/_vercel\/insights\/script\.js"><\/script>)?(?:\s*<script defer src="\/_vercel\/speed-insights\/script\.js"><\/script>)?/;
  const pages = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin', 'uploads'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html')) pages.push(p);
    }
  })(__dirname);
  function stacks(seg) {
    const open = /<(a|span|div|figure)\b[^>]*\sdata-cycle\b[^>]*>/gi; let out = '', last = 0, m;
    while ((m = open.exec(seg))) {
      const tag = m[1].toLowerCase(), start = m.index + m[0].length;
      const tre = new RegExp('<(/?)' + tag + '\\b[^>]*>', 'gi'); tre.lastIndex = start; let depth = 1, end = -1, t;
      while ((t = tre.exec(seg))) { depth += t[1] ? -1 : 1; if (depth === 0) { end = t.index; break; } }
      if (end < 0) continue;
      let n = 0;
      const inner = seg.slice(start, end).replace(/<img\b[^>]*>/gi, img => {
        n++;
        if (n === 1 || /\sdata-src(set)?=/.test(img) || /\sclass="[^"]*\bon\b/.test(img)) return img;
        return img.replace(/\ssrcset="/, ' data-srcset="').replace(/\ssrc="/, ' data-src="').replace(/\sloading="lazy"/, '');
      });
      out += seg.slice(last, start) + inner; last = end; open.lastIndex = end;
    }
    return out + seg.slice(last);
  }
  let touched = 0, frames = 0;
  for (const f of pages) {
    const src = fs.readFileSync(f, 'utf8');
    let out = src;
    if (out.indexOf('data-cycle') >= 0) out = out.split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>)/i).map((seg, i) => i % 2 ? seg : stacks(seg)).join('');
    if (/<script async src="https:\/\/www\.googletagmanager\.com\/gtag\/js/.test(out)) out = out.replace(GA_RE, () => G.GA4_HEAD);
    if (out !== src) { frames += (out.match(/\sdata-src="/g) || []).length; fs.writeFileSync(f, out); touched++; }
  }
  console.log(`  ✓ Card slideshow frames deferred on ${touched} page(s)`);
})();
/* 25 Oct 2026 (retention audit): /sahel/, /trail/, /new/ and the pre-order product pages are written
   after the first pass above, so they had no TikTok pixel. A second pass catches every page. */
applyTikTokPixel();
applyOpenAIPixel();   /* 3 Dec 2026: the same second pass for the OpenAI Ads pixel */


/* ==========================================================================
   Asset cache-busting — computed, never hand-written.
   ==========================================================================
   The ?v= hashes used to be hardcoded literals in this file and in the
   hand-maintained pages. Change assets/sahra-cart.js and every page kept
   pointing at the old hash, so browsers served the previous file for a day and
   the fix reached nobody. The cart rewrite would have shipped exactly that way.

   This runs LAST and rewrites every /assets/<file>?v=... reference across all
   built HTML to the current content hash. Nothing to remember, nothing to
   forget. prepush.js independently verifies the result.
   ========================================================================== */
(function stampAssets() {
  const crypto = require('crypto');
  const ver = {};
  const adir = path.join(__dirname, 'assets');
  if (!fs.existsSync(adir)) return;
  for (const a of fs.readdirSync(adir)) {
    if (!/\.(css|js)$/.test(a)) continue;
    ver[a] = crypto.createHash('sha1').update(fs.readFileSync(path.join(adir, a))).digest('hex').slice(0, 8);
  }
  const pages = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '_backup', '.vercel', 'assets'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html')) pages.push(p);
    }
  })(__dirname);

  let touched = 0;
  for (const f of pages) {
    const src = fs.readFileSync(f, 'utf8');
    const out = src.replace(/\/assets\/([A-Za-z0-9._-]+\.(?:css|js))(\?v=[0-9a-f]*)?/g,
      (m, name) => ver[name] ? `/assets/${name}?v=${ver[name]}` : m);
    if (out !== src) { fs.writeFileSync(f, out); touched++; }
  }
  console.log(`  ✓ asset hashes stamped on ${touched} page(s)`);
})();

/* ==========================================================================
   WebP delivery (23 Sep 2026, CRO review)
   ==========================================================================
   Every photo under shirts/, journey/, assets/places, uploads/ and video/ has a
   .webp sibling at about half the bytes (24.3 MB -> 12.2 MB across 204 files).
   This pass points <img>/<source> src and srcset, image preloads, video
   posters and CSS url() at the sibling when it exists on disk. Share images
   (og:image, JSON-LD, feeds) are untouched: some crawlers still want JPEG.
   Runs on every build, so a new JPEG with no .webp simply stays a JPEG. */
(function applyWebp() {
  const pages = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html')) pages.push(p);
    }
  })(__dirname);
  const seen = new Map();
  function swap(ref, file) {
    const m = /^([^?#]+\.)(jpe?g|png)([?#].*)?$/i.exec(ref);
    if (!m || /^(https?:|data:|\/\/)/i.test(ref)) return ref;
    let abs;
    try { abs = ref[0] === '/' ? path.join(__dirname, decodeURI(m[1])) : path.join(path.dirname(file), decodeURI(m[1])); } catch (e) { return ref; }
    const w = abs + 'webp';
    if (!seen.has(w)) seen.set(w, fs.existsSync(w));
    return seen.get(w) ? m[1] + 'webp' + (m[3] || '') : ref;
  }
  const swapSet = (v, f) => v.split(',').map(part => part.replace(/^(\s*)(\S+)/, (x, sp, u) => sp + swap(u, f))).join(',');
  let touched = 0, refs = 0;
  for (const f of pages) {
    const src = fs.readFileSync(f, 'utf8');
    let out = src.replace(/<(img|source|video|link)\b[^>]*>/gi, (tag, name) => {
      if (/^link$/i.test(name) && !(/rel=["']?preload/i.test(tag) && /as=["']?image/i.test(tag))) return tag;
      return tag.replace(/\b(src|srcset|href|imagesrcset|poster|data-src|data-zoom)=(["'])([^"']*)\2/gi, (a, attr, q, v) => {
        const nv = /srcset/i.test(attr) ? swapSet(v, f) : swap(v, f);
        if (nv !== v) refs++;
        return attr + '=' + q + nv + q;
      });
    });
    /* site-root paths quoted inside inline scripts (the homepage journey's
       WebGL plates) - otherwise the page preloads the .webp and the script
       then fetches the .jpg as well. JSON-LD blocks are left alone. */
    out = out.replace(/<script\b(?![^>]*ld\+json)[^>]*>[\s\S]*?<\/script>/gi, blk =>
      blk.replace(/(['"])(\/[^'"\s<>]+\.(?:jpe?g|png))\1/gi, (a, q, v) => {
        const nv = swap(v, f); if (nv !== v) refs++;
        return q + nv + q;
      }));
    out = out.replace(/url\((["']?)([^"')]+\.(?:jpe?g|png))\1\)/gi, (a, q, v) => {
      const nv = swap(v, f); if (nv !== v) refs++;
      return 'url(' + q + nv + q + ')';
    });
    if (out !== src) { fs.writeFileSync(f, out); touched++; }
  }
  console.log(`  ✓ WebP: ${refs} image reference(s) on ${touched} page(s)`);
})();

/* 17 Dec 2026 (r197; 18 Dec website handoff; Faheem chose "Add the search icon"): the header search reads one small index,
   written here on every build: the pieces on sale (sold-out pieces left out, content/stock.json), every place guide, and
   the collections. Arabic names come from the Emirati-reviewed mirror dictionaries and the place files. The icon and the
   panel live in assets/sahra-nav.js; the index loads only when someone taps the icon. */
(function searchIndex() {
  const dict = {};
  try { for (const f of fs.readdirSync(path.join(ROOT, 'content', 'ar-mirror'))) if (/^t\d+\.json$/.test(f)) Object.assign(dict, JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'ar-mirror', f), 'utf8'))); } catch (e) {}
  const arOf = t => dict[t] || dict[String(t).replace(/&/g, '&amp;')] || '';
  const arUrl = u => fs.existsSync(path.join(ROOT, 'ar', u.replace(/^\//, ''), 'index.html')) ? '/ar' + u : '';
  const out = [], seen = new Set();
  /* the Arabic name: the dictionary entry, else the h1 of the page's Arabic twin (built by the mirror) */
  const arH1 = u => { try { const m = fs.readFileSync(path.join(ROOT, 'ar', u.replace(/^\//, ''), 'index.html'), 'utf8').match(/<h1[^>]*>([\s\S]*?)<\/h1>/); return m ? m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : ''; } catch (e) { return ''; } };
  const plain = x => String(x || '').replace(/&mdash;/g, '\u2014').replace(/&ndash;/g, '\u2013').replace(/&rsquo;/g, '\u2019').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  const add = (k, t, u, kw) => { if (seen.has(u)) return; seen.add(u); out.push({ k, t: plain(t), a: plain(arOf(t) || (/[\u0600-\u06ff]/.test(arH1(u)) ? arH1(u) : '')), u, ua: arUrl(u), w: plain(kw) }); };
  const soldOut = h => { const st = STOCK_NOW[h]; return !!st && Object.keys(st).length > 0 && Object.keys(st).every(x => !st[x]); };
  PRODUCTS_ALL.filter(p => !soldOut(p.id)).forEach(p => add('p', p.name, `/products/${p.id}/`, [p.placeName, p.garment, p.fit, 'tee t-shirt', p.colour].filter(Boolean).join(' ')));
  const PO = require('./preorder-page.js');
  PO.products().filter(PO.onSale).filter(p => !soldOut(p.handle)).forEach(p => add('p', p.plain || p.name, `/products/${p.handle}/`, [(p.place || [])[0], p.kind, p.fitLabel, p.colour, p.line === 'trail' ? 'sahra trail running activewear' : ''].filter(Boolean).join(' ')));
  locations.forEach(l => { add('l', l.name, `/locations/${l.id}/`, [l.emirate, l.category, l.area].filter(Boolean).join(' ')); if (l.nameAr) out[out.length - 1].a = l.nameAr; });
  [['T-shirts', '/t-shirts/'], ['Hoodies', '/hoodies/'], ['Polos', '/polos/'], ['Activewear', '/activewear/', 'sahra trail running'], ['All products', '/shop/'], ['Sahel, the Coast Edition', '/sahel/'], ['Gifts', '/gifts/'], ['Corporate gifts', '/corporate-gifts/', 'company team office business bulk orders quote شركات فرق طلبات عرض سعر'], ['Custom T-shirts', '/custom-t-shirts/', 'own design logo print embroidery team club event polo hoodie طباعة تطريز تصميم شعار'], ['What to wear on a desert safari', '/what-to-wear-desert-safari/', 'clothes shoes men women children winter ملابس سفاري الصحراء'], ...(GS.pageLive() ? [['New Year gifts', '/christmas-gifts/']] : []), ['All places', '/places/'], ['The Sahra Passport', '/passport/'], ['Size guide', '/size-guide/', 'sizes fit chart']]
    .forEach(([t, u, kw]) => add('c', t, u, kw));
  fs.writeFileSync(path.join(ROOT, 'search-index.json'), JSON.stringify(out));
  console.log(`  ✓ search index: ${out.length} entries`);
})();

/* ==========================================================================
   Legibility layer — one stylesheet, every page (5 Sep 2026)
   ==========================================================================
   legibility.js holds the site-wide floors for type size, weight and contrast
   (a customer: "too light and small"). It is injected as the LAST <style> in
   every page's <head>, replaced on every build, so there is exactly one place
   to change it. Hand-maintained pages get it too. */
(function applyLegibility() {
  const LEGIB = require('./legibility');
  const block = '<style data-legib>' + LEGIB.CSS + '</style>';
  const RE = /<style data-legib>[\s\S]*?<\/style>/;
  const pages = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '_backup', '.vercel', 'assets', 'admin'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html')) pages.push(p);
    }
  })(__dirname);
  let touched = 0, missing = [];
  for (const f of pages) {
    const src = fs.readFileSync(f, 'utf8');
    if (!/<\/head>/i.test(src)) { missing.push(path.relative(__dirname, f)); continue; }
    const out = RE.test(src) ? src.replace(RE, block) : src.replace(/<\/head>/i, block + '\n</head>');
    if (out !== src) { fs.writeFileSync(f, out); touched++; }
  }
  console.log(`  ✓ legibility layer on ${pages.length - missing.length} page(s)` + (touched ? ` (${touched} updated)` : '') + (missing.length ? ` - no <head> in: ${missing.join(', ')}` : ''));
})();

/* ---------- one badge per card (14 Nov 2026) ------------------------------
   Faheem, after the r139 site scorecard (listing pages 6.9 of 10: "badges layered on photos"): "Move it under the name".
   The Unisex / Men's cut / One size tag leaves the photo, which keeps only the fit pills, and shows as a small line under
   the product name. The tag's markup stays where it was (hidden by sahra-system.css), so the text the Arabic mirror keys
   on does not change; its words are copied into data-cut on the name link and drawn under the name by CSS. Runs on every
   built page, EN and /ar/, after the Arabic mirror (so the Arabic pages copy the Arabic words). Idempotent. */
(function () {
  let pages = 0, cards = 0;
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
    const f = path.join(d, e.name);
    if (e.isDirectory()) { if (!/^(node_modules|\.git|_backup|_drafts|admin|docs|pp)$/.test(e.name)) walk(f); return; }
    if (!/\.html$/.test(e.name)) return;
    const src = fs.readFileSync(f, 'utf8');
    if (src.indexOf('<em class="cut-b">') < 0) return;
    const out = src.replace(/<article\b[^>]*\bclass="pcard\b[\s\S]*?<\/article>/g, card => {
      const m = /<em class="cut-b">([^<]*)<\/em>/.exec(card);
      if (!m) return card;
      cards++;
      return card.replace(/<a class="pcard-t"( data-cut="[^"]*")?/, () => `<a class="pcard-t" data-cut="${m[1].replace(/"/g, '&quot;')}"`);
    });
    if (out !== src) { fs.writeFileSync(f, out); pages++; }
  });
  walk(ROOT);
  console.log(`  ✓ one badge per card: the cut tag shows under the name on ${cards} card(s)` + (pages ? ` (${pages} page(s) updated)` : ''));
})();
/* ---------- the place on one line (r200, 22 Dec 2026) ----------------------
   Faheem, on a 360 px phone: "Al Aqah · Fujairah" wrapped to two lines and pushed the Quick add button down. On the
   homepage and /shop/ the label is split into the place and what follows it; sahra-system.css shows one line, so where
   both do not fit the emirate steps aside whole and the place's name is never cut. After the mirror, so the Arabic
   dictionary keys do not change. Idempotent. */
(function () {
  ['index.html', 'shop/index.html', 'ar/index.html', 'ar/shop/index.html'].forEach(f => {
    const fp = path.join(ROOT, f); if (!fs.existsSync(fp)) return;
    const src = fs.readFileSync(fp, 'utf8');
    const out = src.replace(/(<span class="pcard-place"[^>]*>)([^<]*?)( (?:·|&middot;) [^<]*)<\/span>/g, '$1<span class="pl-n">$2</span><span class="pl-e">$3</span></span>');
    if (out !== src) fs.writeFileSync(fp, out);
  });
})();

/* ---------- fit tabs under the name (14 Nov 2026) ------------------------
   Faheem (phone screenshot of /sahel/: "For pill looks weird. Either fix it or find an alternate solution for the 3 fits";
   chose "Fit tabs under the name"). With three Sahel fits the pill over the photo could not fit a phone card. The fit
   switch of every one-card-per-design block (.sfp) now sits under the product name as a row of text tabs, in each fit's
   card, and the photo carries no control. The tabs keep the switch's buttons (data-i), so the existing .sfp script works
   unchanged. Runs on every built page, EN and /ar/, after the Arabic mirror, so the Arabic tabs keep their Arabic words.
   Idempotent: it only acts on a switch still above the cards. */
(function () {
  let pages = 0, blocks = 0;
  const rx = /<div class="sfp"><div class="sfp-sw"([^>]*)>((?:(?!<\/div>)[\s\S])*)<\/div>((?:\s*<article\b[\s\S]*?<\/article>)+)\s*<\/div>/g;   /* the Founding generators pretty-print, so whitespace may sit between the cards */
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
    const f = path.join(d, e.name);
    if (e.isDirectory()) { if (!/^(node_modules|\.git|_backup|_drafts|admin|docs|pp)$/.test(e.name)) walk(f); return; }
    if (!/\.html$/.test(e.name)) return;
    const src = fs.readFileSync(f, 'utf8');
    if (src.indexOf('<div class="sfp"><div class="sfp-sw"') < 0) return;
    const out = src.replace(rx, (all, attrs, buttons, cards) => {
      blocks++;
      const tabs = `<div class="sfp-sw sfp-tabs"${attrs}>${buttons}</div>`;
      return `<div class="sfp">${cards.replace(/(<a class="pcard-t"[^>]*>[\s\S]*?<\/a>)/g, (m) => m + tabs)}</div>`;
    });
    if (out !== src) { fs.writeFileSync(f, out); pages++; }
  });
  walk(ROOT);
  console.log(`  ✓ fit tabs under the name: ${blocks} card switch(es) on ${pages} page(s)`);
})();

/* ---------- skip link (27 Nov 2026, audit round 2, keyboard shopper) ---------------------------------------------------
   Every page starts with a "Skip to content" link, shown only on keyboard focus, that jumps past the header (11 Tab stops)
   to the page's <main> (or its h1). Replaced on every build, so it is the same everywhere, Arabic pages included. */
(function skipLinks() {
  const CSS = '<style data-skip>.sb-skip{position:fixed;top:8px;inset-inline-start:8px;z-index:100000;padding:10px 16px;border-radius:0;background:#111A1F;color:#E9ECE6!important;font:600 15px/1.2 Archivo,SB Fallback,system-ui,sans-serif;text-decoration:none;transform:translateY(-200%)}.sb-skip:focus{transform:none;outline:2px solid #CFDAD5;outline-offset:2px}</style>';
  let n = 0;
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '_backup', '_drafts', '.vercel', 'assets', 'admin', 'docs'].includes(e.name)) continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) { walk(f); continue; }
      if (!e.name.endsWith('.html')) continue;
      let h = fs.readFileSync(f, 'utf8'); const src = h;
      if (!/<body[^>]*>/i.test(h) || !/<\/head>/i.test(h)) continue;
      h = h.replace(/<style data-skip>[\s\S]*?<\/style>/, '').replace(/<a class="sb-skip"[^>]*>[^<]*<\/a>/g, '');
      /* the <body> tag and the target are looked for after </head> only (a head comment can say "<body>") */
      const cut = h.search(/<\/head>/i); let head = h.slice(0, cut), tail = h.slice(cut);
      if (/class="skip-link"/.test(tail)) { if (h !== src) { fs.writeFileSync(f, h); n++; } continue; }   /* the page has its own (home, shop) */
      let id = null;
      const bm = /<body[^>]*>/i.exec(tail); if (!bm) continue;
      const mm = /<main\b[^>]*>/i.exec(tail);
      if (mm) { const im = /\sid="([^"]+)"/.exec(mm[0]); if (im) id = im[1]; else { id = 'sb-main'; tail = tail.slice(0, mm.index) + mm[0].replace(/^<main/i, '<main id="sb-main"') + tail.slice(mm.index + mm[0].length); } }
      else { const hm = /<h1\b[^>]*>/i.exec(tail); if (!hm) continue; const im = /\sid="([^"]+)"/.exec(hm[0]); if (im) id = im[1]; else { id = 'sb-main'; tail = tail.slice(0, hm.index) + hm[0].replace(/^<h1/i, '<h1 id="sb-main" tabindex="-1"') + tail.slice(hm.index + hm[0].length); } }
      const ar = /<html[^>]*\slang="ar"/i.test(head);
      head = /<style data-legib>/.test(head) ? head.replace('<style data-legib>', CSS + '<style data-legib>') : head + CSS + '\n';
      tail = tail.replace(/<body[^>]*>/i, m => `${m}<a class="sb-skip" href="#${id}">${ar ? 'انتقل إلى المحتوى' : 'Skip to content'}</a>`);
      h = head + tail;
      if (h !== src) { fs.writeFileSync(f, h); n++; }
    }
  })(__dirname);
  console.log(`  ✓ skip link on ${n} page(s) updated`);
})();

/* ---------- head-tag guard (1 Oct 2026, SEO handover item 4) -------------
   Fails the build if any page ships more than one meta description, og:title,
   twitter:title or robots meta - the /shop/ bug that sat live for a week. */
(function () {
  const bad = []; let moved = 0;
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
    const f = path.join(d, e.name);
    if (e.isDirectory()) { if (!/^(node_modules|\.git|_backup|_drafts|admin|docs)$/.test(e.name)) walk(f); return; }
    if (!/\.html$/.test(e.name)) return;
    let h = fs.readFileSync(f, 'utf8');
    /* 10 Nov 2026 (r119): the character-set tag is the first thing in <head> on every page. On /shop/ it sat 18 KB in,
       behind the analytics and sale blocks; a browser only looks for it in the first 1,024 bytes. It did no harm while
       the host sends the character set in its header, but the page should not depend on that. */
    const cs = /<meta charset="[^"]*">\n?/i.exec(h);
    if (cs && cs.index > 600 && cs.index < h.search(/<\/head>/i)) {
      h = h.slice(0, cs.index) + h.slice(cs.index + cs[0].length);
      h = h.replace(/<head(\s[^>]*)?>/i, m => m + cs[0].trim());
      fs.writeFileSync(f, h); moved++;
    }
    const head = h.split(/<\/head>/i)[0];
    const n = re => (head.match(re) || []).length;
    const c = { description: n(/<meta\s+name="description"/gi), 'og:title': n(/<meta\s+property="og:title"/gi), 'twitter:title': n(/<meta\s+name="twitter:title"/gi), robots: n(/<meta\s+name="robots"/gi) };
    Object.keys(c).forEach(k => { if (c[k] > 1) bad.push(path.relative(ROOT, f) + ': ' + c[k] + ' x ' + k); });
  });
  walk(ROOT);
  if (bad.length) { console.error('\n✗ duplicate head tags:\n  ' + bad.join('\n  ')); process.exit(1); }
  console.log('  ✓ head-tag guard: no duplicate description / og:title / twitter:title / robots' + (moved ? `; character-set tag moved to the top of ${moved} page(s)` : ''));
})();

/* r199 (21 Dec 2026, SEO plan "technical gaps"): the sitemap names each page's share image (its hero or product photo), so
   Google Images and Shopping find the photos with the page. Runs last, after the Arabic mirror has added its URLs. */
(function sitemapImages() {
  const f = path.join(ROOT, 'sitemap.xml'); if (!fs.existsSync(f)) return;
  let x = fs.readFileSync(f, 'utf8'); let n = 0;
  x = x.replace(/<url><loc>([^<]+)<\/loc>([\s\S]*?)<\/url>/g, (all, loc, rest) => {
    if (/<image:image>/.test(rest)) return all;
    const rel = loc.replace(SITE, '').replace(/^\//, '');
    const file = path.join(ROOT, /\.html$/.test(rel) ? rel : rel + 'index.html');
    let img = '';
    try { const m = fs.readFileSync(file, 'utf8').match(/<meta property="og:image" content="([^"]+)"/); if (m) img = m[1]; } catch (e) {}
    if (!img || /icon-|\/icon\.|logo/i.test(img)) return all;
    n++;
    return `<url><loc>${loc}</loc>${rest}<image:image><image:loc>${img.replace(/&(?!amp;)/g, '&amp;')}</image:loc></image:image></url>`;
  });
  x = x.replace('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">');
  fs.writeFileSync(f, x);
  console.log('  \u2713 sitemap images: ' + n + ' page(s)');
})();

/* r207 (29 Dec 2026, Faheem): each sitemap date is the page's own last real change, lastmod.js. Runs last: it reads the
   finished pages, English and Arabic. */
require('./lastmod.js').run(ROOT);
