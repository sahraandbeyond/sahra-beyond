/* ------------------------------------------------------------------------
   Sitemap dates (r207, 29 Dec 2026, Faheem): a page's lastmod moves only when that page's own main content changes: its
   copy, prices, photos or product data. It does not move on every build, nor for the header, menus, footer, scripts,
   styles, reviews, stock or the blocks every page shares.
   How: content() reads the built page and keeps the words and photo names that belong to it; sign() makes a short code of
   them; content/lastmod.json keeps, for every address in the sitemap, that code and the date it last changed. The build
   gives a page today's date only when its code is new. Commit content/lastmod.json with the pages.
   On Vercel the saved dates are used as they are, because nothing written there comes back to the repository.
   ------------------------------------------------------------------------ */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const SITE = 'https://www.sahraandbeyond.ae', STORE = 'content/lastmod.json';
const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
const INLINE = /^(a|abbr|b|bdi|bdo|br|cite|code|data|em|font|i|ins|kbd|mark|q|s|small|span|strong|sub|sup|time|u|wbr)$/;
/* never a page's own content, wherever it stands */
const SKIP_TAG = /^(header|footer|nav|svg|noscript|template|iframe|canvas|button|dialog)$/;
const SKIP_CLASS = new RegExp('^(' + [
  'skip-link|sb-skip|note|sb-topbar|sb-top|sb-cats|ftr.*|progress',                               /* top bar, menus, footer */
  'news|sbc-link|sb-notop.*|ho-free|back|co-line|lg-cap|pp-here',                                 /* the same block on many pages */
  'pcard-rv.*|rv-.*|po-rv.*|po-rate|pdp-rating.*|reviews|j-reviews|hx-rv|rl-[fs]|ss-proof', /* reviews and ratings */
  'ss-next|po-more|po-cross',                                                                     /* other pieces, on a product page */
  'gbar|gsheet|minitee|lg-none|askcta|teecta|spb|pcta|lg-kin|lg-wear|lg-hero-tee|em-shop',             /* "shop the piece" blocks on guides and place pages */
  'ig-rail-sec|ig-ago|.*xmas.*',                                                                  /* Instagram strips and "posted 2 weeks ago"; seasonal order-by lines */
  'ss-pay|ss-gcard|ss-promise.*|ss-pl|ssb-.*|shipcards|gsheet-foot|po-tabby-.*|pcard-bundle',     /* the shared delivery, payment and offer lines */
  '.*sold-?out.*|pdp-stock|arp-stock|stock|stock-.*|wx'                                           /* stock and live weather */
].join('|') + ')$');
const SKIP_ID = /^(pzoom|reviews|more|delivery|delivery-g|first-reviews|s-reviews|rail)$/;
/* Faheem, 29 Dec 2026: a piece shown on a place page with its own text or photo is that page's content, so a new one moves
   the date. These are the blocks marked data-match (the tee or hoodie drawn from the place); its price line, the other fits
   and the short links to it at the top and foot of the page stay out. */
const PIECE = /^(exact|kin|near|sahel|own)$/, PIECE_SKIP = /^(teecta-meta|teecta-alt|lg-kin-m|spb-p)$/, isPlace = u => /\/locations\//.test(u);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', middot: '·', mdash: '—', ndash: '–', hellip: '…', rarr: '→', larr: '←', rsaquo: '›', lsaquo: '‹', times: '×', eacute: 'é', copy: '©', deg: '°' };
const plain = s => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(/x/i.test(e[1]) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] || m).replace(/[\s\u00a0\u200e\u200f]+/g, ' ').trim();
const attr = (a, n) => { const m = new RegExp('(?:^|\\s)' + n + '="([^"]*)"').exec(a); return m ? m[1] : ''; };
/* a photo by its name: not its folder, size, format or version */
const photo = u => { const f = u.split(/[?#]/)[0].split('/').pop().replace(/\.(webp|jpe?g|png|avif)$/i, '').replace(/-(m-)?\d{3,4}(x\d+)?$/, ''); return !f || /^data:/.test(u) || /logo|icon|mark-full/i.test(f) ? '' : f; };
function product(html, add) {
  for (const m of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let d; try { d = JSON.parse(m[1]); } catch (e) { continue; }
    const read = o => {
      if (Array.isArray(o)) return o.forEach(read);
      if (!o || typeof o !== 'object') return;
      if (/^Product(Group)?$/.test(o['@type'])) ['name', 'description', 'color', 'material', 'pattern', 'size'].forEach(k => { if (typeof o[k] === 'string') add('data ' + k + ': ' + plain(o[k])); });
      if (o.price && o.priceCurrency) add('data price: ' + o.priceCurrency + ' ' + Number(o.price));
      ['@graph', 'hasVariant', 'offers', 'mainEntity'].forEach(k => o[k] && read(o[k]));
    };
    read(d);
  }
}
/* every line of copy, photo and product fact that belongs to the page, once each and sorted, so that moving a card or
   changing the markup around the words is not a change of content */
function content(html, isProduct, noCards, place) {
  const out = new Set(), add = s => { if (s) out.add(s); };
  const head = html.split(/<\/head>/i)[0];
  add('title: ' + plain((/<title>([\s\S]*?)<\/title>/i.exec(head) || [])[1] || ''));
  add('description: ' + plain((/<meta\s+name="description"\s+content="([^"]*)"/i.exec(head) || [])[1] || ''));
  if (isProduct) product(html, add);
  const body = html.slice(html.toLowerCase().lastIndexOf('</head>') + 7).replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  const stack = []; let skip = 0, line = '';
  const flush = () => { const t = plain(line); line = ''; if (/[\p{L}\p{N}]/u.test(t)) add(t); };
  for (const m of body.matchAll(/<(\/?)([a-z][a-z0-9]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*))?)*)\s*\/?>|([^<]+)/gi)) {
    if (m[4] !== undefined) { if (!skip) line += m[4]; continue; }
    const tag = m[2].toLowerCase(), a = m[3] || '';
    if (!skip && !INLINE.test(tag)) flush(); else if (!skip) line += tag === 'br' ? ' ' : '';
    if (m[1]) {
      let i = stack.length - 1; while (i >= 0 && stack[i][0] !== tag) i--;
      if (i >= 0) for (const x of stack.splice(i)) if (x[1]) skip--;
      continue;
    }
    if (tag === 'img' && !skip) add((p => p && 'photo: ' + p)(photo(attr(a, 'data-src') || attr(a, 'src'))));
    if (VOID.test(tag)) continue;
    const own = place && PIECE.test(attr(a, 'data-match'));
    const no = SKIP_TAG.test(tag) || attr(a, 'class').split(/\s+/).some(c => (!own && SKIP_CLASS.test(c)) || (place && PIECE_SKIP.test(c))) || SKIP_ID.test(attr(a, 'id')) || (noCards && /(^| )pcard( |$)/.test(attr(a, 'class'))) ||
      (tag === 'section' && attr(a, 'class') === 'nb');   /* a short row of cards under a guide; a shop page's own grid is "nb hg" */
    if (no) skip++;
    stack.push([tag, no]);
  }
  flush();
  return [...out].sort();
}
const sign = lines => crypto.createHash('sha1').update(lines.join('\n')).digest('hex').slice(0, 12);
const fileOf = u => { const r = u.replace(/^\//, ''); return /\.html$/.test(r) ? r : r + 'index.html'; };
const linesOf = (root, u) => content(fs.readFileSync(path.join(root, fileOf(u)), 'utf8'), /\/products\//.test(u), /\/fit\//.test(u), isPlace(u));
/* a fit page leaves out sold-out pieces, so its cards come and go with stock. Its pieces are read from their own product
   pages instead: every piece in that fit, in stock or not, by name, colour, price and photos. */
function signPage(root, u) {
  const own = linesOf(root, u), fit = /^(\/ar)?\/fit\/([a-z-]+)\/$/.exec(u);
  if (!fit) return sign(own);
  const dir = path.join(root, (fit[1] || '').slice(1), 'products'), of = h => h.endsWith('-super-oversized') ? 'super-oversized' : (/-(regular|oversized)$/.exec(h) || [])[1];
  const pieces = fs.readdirSync(dir).filter(h => of(h) === fit[2] && fs.existsSync(path.join(dir, h, 'index.html'))).sort();
  return sign(own.concat(...pieces.map(h => linesOf(root, `${fit[1] || ''}/products/${h}/`).filter(x => /^(data (name|color|price)|photo): /.test(x)).map(x => h + ' ' + x))));
}
/* the date for one page: the saved one while its code is the same */
function dateFor(code, saved, committed, today, frozen) {
  if (committed && committed.h === code) return committed.d;   /* a change made and undone before the commit */
  if (saved && (frozen || saved.h === code)) return saved.d;
  return today;
}
function run(root) {
  const f = path.join(root, 'sitemap.xml'), s = path.join(root, STORE), today = new Date().toISOString().slice(0, 10), frozen = !!process.env.VERCEL;
  const read = t => { try { return JSON.parse(t); } catch (e) { return {}; } };
  let saved = {}; if (fs.existsSync(s)) try { saved = JSON.parse(fs.readFileSync(s, 'utf8')); } catch (e) { throw new Error(`${STORE} cannot be read (merge marks left in it?): ${e.message}. Restore it from origin/main and build again.`); }
  let old = {}; if (!frozen) try { old = read(require('child_process').execFileSync('git', ['show', 'HEAD:' + STORE], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'ignore'] })); } catch (e) {}
  const now = {}; let moved = 0;
  const x = fs.readFileSync(f, 'utf8').replace(/<url><loc>([^<]+)<\/loc><lastmod>[^<]*<\/lastmod>/g, (all, loc) => {
    const u = loc.slice(SITE.length), h = signPage(root, u), d = dateFor(h, saved[u], old[u], today, frozen);
    if (!saved[u] || saved[u].d !== d) moved++;
    now[u] = { d, h }; return `<url><loc>${loc}</loc><lastmod>${d}</lastmod>`;
  });
  fs.writeFileSync(f, x);
  if (!frozen) fs.writeFileSync(s, '{\n' + Object.keys(now).sort().map(u => `${JSON.stringify(u)}: ${JSON.stringify(now[u])}`).join(',\n') + '\n}\n');
  console.log(`  ✓ sitemap dates: ${Object.keys(now).length} page(s), ${moved} with a new date`);
}
module.exports = { isPlace, content, linesOf, sign, signPage, dateFor, run, fileOf, STORE, SITE };
