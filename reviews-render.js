/**
 * reviews-render.js — one place that turns content/reviews/*.json into markup.
 *
 * Used by build.js (category cards, homepage band) and build-products.js (the
 * product page section) so the three surfaces cannot drift apart.
 *
 * The rule that governs all of it: **when there are no reviews, render nothing.**
 * No "0 reviews", no empty stars, no placeholder cards. A review section with
 * nothing in it reads worse than no review section, and an empty star row on a
 * product card actively looks like a bad rating. Every function here returns an
 * empty string when it has no real data.
 *
 * Nothing in here fabricates a rating. aggregateRating markup is emitted by
 * build-products.js (ldRating, 1 Oct 2026) only when at least 3 reviews are
 * about that design; store-wide reviews never produce stars in search.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'content', 'reviews');

/* 12 Nov 2026 (Faheem, on the failing Judge.me sync: "As written, automatic"). Everything a review
   brings to a page (its text, the buyer's name, a count, a date) is marked data-ar-rule="kind|args".
   ar-mirror.js lifts those elements out before it builds the Arabic page, so a new review never needs
   a new dictionary entry, and ar-reviews.js writes the Arabic by rule. Keep the marker on every new
   review-driven element, or the twice-daily sync will stop at the Arabic parity check again. */
const ym = iso => (/^\d{4}-\d{2}/.exec(String(iso || '')) || [''])[0];
/* a name inside a marker: escaped, and "|" (the argument separator) written as an entity */
const arg = s => esc(s).replace(/\|/g, '&#124;');

/* Judge.me bodies arrive with Windows line endings (\r\n). Left in, every
   build on a different OS re-flips the built pages and they show up as
   modified for nothing. Normalise once, here. */
const esc = s => String(s == null ? '' : s)
  .replace(/\r\n?/g, '\n')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/* Product display names for the band's per-review links. */
const PRODUCT_DIR = path.join(__dirname, 'content', 'products');
const _names = {};
function productName(handle) {
  if (handle in _names) return _names[handle];
  try {
    const d = JSON.parse(fs.readFileSync(path.join(PRODUCT_DIR, handle + '.json'), 'utf8'));
    return (_names[handle] = d.name || null);
  } catch (e) { /* not a Founding Edition piece */ }
  /* 12 Nov 2026: Sahel and Sahra Trail pieces carry reviews too; their names live in preorder-page.js */
  try {
    const p = require('./preorder-page.js').products().find(x => x.handle === handle);
    return (_names[handle] = p ? String(p.plain || p.name).replace(/&amp;/g, '&') : null);
  } catch (e) { return (_names[handle] = null); }
}

/* ---- photo viewing ------------------------------------------------------
   A 72px thumbnail nobody can open is decoration; the photo is the single
   most persuasive thing a review carries (Faheem: "this would massively
   impact UX"). Every thumbnail is therefore an <a> to the full-size image —
   which ALSO works with JavaScript disabled and for crawlers — and a tiny
   delegated script upgrades the click into an in-page lightbox: dark scrim,
   Escape or any click closes, focus moves to the dialog and returns to the
   thumbnail on close. Judge.me's CDN resizes by query param, so full size is
   the same URL at width=1024 (the widest their own widget requests). */
function fullSize(u) {
  return /width=\d+/.test(u) ? u.replace(/width=\d+/, 'width=1024') : u;
}
/* 1 Oct 2026 (Faheem, SEO handover item 23): customer photos hidden on the site. The
   2.1 MB PNG (Judge.me picture 1788003745, Al Quaa review of 29 Aug) slowed four
   product pages. Matched by Judge.me picture id, so a re-sync cannot bring it back;
   the review text and stars stay. Add an id here to hide another photo. */
const HIDDEN_PHOTO_IDS = ['1788003745'];
function shownPhotos(list) {
  return (list || []).filter(u => !HIDDEN_PHOTO_IDS.some(id => String(u).includes('/' + id + '__')));
}
function photoLink(u, alt, piece) {
  return `<a class="rv-photo-a" href="${esc(fullSize(u))}" target="_blank" rel="noopener"` +
         ` aria-label="Open customer photo full size"><img class="rv-photo" src="${esc(u)}" alt="${esc(alt)}" width="84" height="84" loading="lazy" data-ar-rule="rv-alt|${arg(piece || '')}"></a>`;
}
/* One per page is enough; the guard makes any duplicate a no-op. Kept
   dependency-free and delegated so photos injected after load still work. */
/* Filter/sort behaviour for the band. Pure DOM reordering and hiding — the
   counts and every date are baked at build time, so with JS off the full
   newest-first list simply shows, which is the correct fallback. */
const FILTERS = `<script>(function(){if(window.__sbRvF)return;window.__sbRvF=1;
document.querySelectorAll('[data-rv-filters]').forEach(function(bar){
  var list=bar.parentNode.querySelector('.rv-list');if(!list)return;
  var cards=[].slice.call(list.querySelectorAll('.rv-card'));
  function apply(){
    list.classList.remove('rv-compact');var sa=list.parentNode.querySelector('.rv-showall');if(sa)sa.hidden=true;
    var chip=bar.querySelector('.rv-chip.on');var star=chip?chip.dataset.star:'all';
    var sel=bar.querySelector('[data-rv-sort]');var mode=sel?sel.value:'new';
    var vis=cards.filter(function(c){return star==='all'||c.dataset.rating===star;});
    cards.forEach(function(c){c.style.display=vis.indexOf(c)>-1?'':'none';});
    vis.sort(function(a,b){
      if(mode==='new')return (b.dataset.date||'').localeCompare(a.dataset.date||'');
      if(mode==='old')return (a.dataset.date||'').localeCompare(b.dataset.date||'');
      if(mode==='high')return (+b.dataset.rating||0)-(+a.dataset.rating||0)||(b.dataset.date||'').localeCompare(a.dataset.date||'');
      return (+a.dataset.rating||0)-(+b.dataset.rating||0)||(b.dataset.date||'').localeCompare(a.dataset.date||'');
    });
    vis.forEach(function(c){list.appendChild(c);});
  }
  bar.addEventListener('click',function(e){
    var c=e.target.closest('.rv-chip');if(!c)return;
    bar.querySelectorAll('.rv-chip').forEach(function(x){x.classList.remove('on');});
    c.classList.add('on');apply();
  });
  var sel=bar.querySelector('[data-rv-sort]');
  if(sel)sel.addEventListener('change',apply);
});
})();<\/script>`;

const LIGHTBOX = `<script>(function(){if(window.__sbRvLB)return;window.__sbRvLB=1;
var last=null;
function close(){var d=document.getElementById('sbRvLB');if(d)d.remove();document.documentElement.style.overflow='';if(last&&last.focus)last.focus();last=null;}
document.addEventListener('click',function(e){
  var a=e.target&&e.target.closest&&e.target.closest('.rv-photo-a');
  if(a){e.preventDefault();last=a;
    var d=document.createElement('div');d.id='sbRvLB';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-label','Customer photo');
    d.innerHTML='<img src="'+a.href+'" alt="Customer photo, full size"><button type="button" aria-label="Close photo">&times;</button>';
    d.addEventListener('click',close);
    document.body.appendChild(d);document.documentElement.style.overflow='hidden';
    d.querySelector('button').focus();return;}
  if(e.target&&e.target.id==='sbRvLB')close();});
document.addEventListener('keydown',function(e){if(e.key==='Escape')close();});
})();<\/script>`;

/** Reviews for one product handle, or null. */
function load(handle) {
  const f = path.join(DIR, `${handle}.json`);
  if (!fs.existsSync(f)) return null;
  try {
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!d || !Array.isArray(d.reviews) || !d.reviews.length) return null;
    return d;
  } catch (e) {
    console.log(`  ! reviews for ${handle} could not be parsed: ${e.message}`);
    return null;
  }
}

/** Every product that has reviews. */
function loadAll() {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR)
    .filter(f => f.endsWith('.json'))
    .map(f => load(f.replace(/\.json$/, '')))
    .filter(Boolean);
}

/* Stars are decorative — the rating is always stated in text beside them, so
   screen readers get the number rather than five identical star characters. */
function stars(rating) {
  /* floor, not round: Math.round(4.5) is 5, which would paint five filled stars
     beside the text "4.5 / 5". Understating by half a star is a safe error;
     overstating a rating is not, and the precise figure is always shown next
     to the stars anyway. */
  /* 12 Nov 2026: floor the figure as it is SHOWN (one decimal), so 4.96 reads "5.0 / 5" beside five
     stars and not beside four. 4.5 still paints four. */
  const n = starCount(rating);
  return `<span class="rv-stars" aria-hidden="true">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`;
}

function starCount(rating) { return Math.max(0, Math.min(5, Math.floor(Number((Number(rating) || 0).toFixed(1))))); }

function fmtDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '';
  const [y, m] = String(iso).split('-');
  const months = ['January','February','March','April','May','June','July',
                  'August','September','October','November','December'];
  return `${months[Number(m) - 1] || ''} ${y}`.trim();
}

/** Compact rating for a product card. Empty string when there are no reviews. */
function cardRating(handle) {
  const d = load(handle);
  if (!d) return '';
  return `<span class="pcard-rv" data-ar-rule="rv-card|${d.average.toFixed(1)}|${d.count}">${stars(d.average)}` +
         `<span class="pcard-rv-n">${d.average.toFixed(1)} · ${d.count} review${d.count === 1 ? '' : 's'}</span></span>`;
}

/* r221 (31 Dec 2026): a card that stands for a design counts the design's own reviews, across its fits (the 23 Sep rule: a pooled
   number is always labelled as pooled). When every review belongs to the fit the card opens, it is that piece's own count. */
function cardRatingDesign(handles, own) {
  const d = merge(handles); if (!d) return '';
  const o = load(own); if (o && o.count === d.count) return cardRating(own);
  return `<span class="pcard-rv pcard-rv-d" data-ar-rule="rv-cardd|${d.average.toFixed(1)}|${d.count}">${stars(d.average)}` +
         `<span class="pcard-rv-n">${d.average.toFixed(1)} · ${d.count} review${d.count === 1 ? '' : 's'} of this design</span></span>`;
}

/** Full reviews section for a product page. Empty string when there are none. */
/* ---- design- and store-level pooling (23 Sep 2026) ------------------------
   The 15 Sep rule was "this product's own count, never a pooled number", which
   left Hajar Regular and Empty Quarter Oversized with no social proof at all
   beside the price. The independent CRO review (23 Sep) and Faheem reversed it,
   on one condition that keeps it honest: a pooled figure is always LABELLED as
   pooled. Order of preference:
     1. this design, both fits  -> "reviews of this design"
     2. the whole store          -> "reviews across Sahra & Beyond"
   A product's own reviews are always a subset of 1, so nothing is hidden. */
function merge(handles) {
  const all = [];
  handles.forEach(h => { const d = load(h); if (d) d.reviews.forEach(r => all.push(r)); });
  if (!all.length) return null;
  const seen = new Set();
  const reviews = all.filter(r => { const k = String(r.id || (r.name + r.date + r.body)); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const average = reviews.reduce((t, r) => t + (Number(r.rating) || 0), 0) / reviews.length;
  return { reviews, count: reviews.length, average, verified: reviews.filter(r => r.verified).length };
}
function allHandles() {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, ''));
}
/* {scope:'design'|'store', d} or null */
function pooled(designHandles) {
  const dd = merge(designHandles || []);
  if (dd) return { scope: 'design', d: dd };
  const sd = merge(allHandles());
  return sd ? { scope: 'store', d: sd } : null;
}
/* 18 Nov 2026 (ad-visitor persona audit): how much a review helps a stranger decide. Longer, specific, verified, with a photo
   scores higher; very short ones (under 60 characters, e.g. "Good information which represent by graphics deaign .")
   sink. Used to order the reviews and to pick the one quote under the title. Never changes what a review says. */
function quality(r) {
  const body = String(r.body || '').replace(/\s+/g, ' ').trim();
  let q = Math.min(body.length, 240) + (Number(r.rating) || 0) * 10 + (r.verified ? 25 : 0) + ((r.photos || []).length ? 40 : 0);
  if (body.length < 60) q -= 300;
  if (/\b(fabric|quality|fit|soft|print|stitch|detail|size)/i.test(body)) q += 30;
  if (/^anonymous$/i.test(String(r.name || '').trim())) q -= 20;
  return q;
}
/* one short sentence for under the title: from this design when it has a strong review, else from the rest of the store,
   labelled with the piece it is about, so a review of another piece never reads as a review of this one */
function proofQuote(designHandles, opts) {
  opts = opts || {};
  /* this page's own piece first (a review of the Regular fit can describe another colour), then the rest of the design */
  /* 22 Nov 2026 (Faheem, fit panel): the quoted sentence never carries an exclamation mark (house style); the next best review is used */
  const firstOf = r => { const body = String(r.body || '').replace(/\s+/g, ' ').trim(); let f = (body.match(/^.{40,170}?[.!?](\s|$)/) || [body])[0].trim(); if (f.length > 150) f = f.slice(0, 147).replace(/\s+\S*$/, '') + '…'; return f; };
  const pick = rs => rs.filter(r => Number(r.rating) >= 5 && String(r.body || '').trim().length >= 60 && !/!/.test(firstOf(r))).sort((a, b) => ((a.handle === opts.handle ? 0 : 1) - (b.handle === opts.handle ? 0 : 1)) || (quality(b) - quality(a)))[0];
  const dd = merge(designHandles || []);
  let r = dd && pick(dd.reviews), scope = 'design';
  /* 27 Nov 2026 (Faheem, audit round 2: "Own reviews only"): no quote from another piece; a page with no review of its own design shows none */
  if (!r && opts.store === true) { const sd = merge(allHandles()); r = sd && pick(sd.reviews); scope = 'store'; }
  if (!r) return '';
  const first = firstOf(r);
  const name = /^anonymous$/i.test(String(r.name || '').trim()) ? '' : String(r.name || '').trim().split(' ')[0];
  const on = scope === 'store' && r.handle !== '_shop' && productName(r.handle) ? productName(r.handle) : '';
  return `<p class="ss-proof"><q data-ar-rule="ugc">${esc(first)}</q> <span class="ss-proof-by" data-ar-rule="rv-by|${r.verified ? 1 : 0}">${esc(name || 'Verified buyer')}${r.verified && name ? ' · verified buyer' : ''}</span>${on ? ` <span class="ss-proof-on" data-ar-rule="rv-on|${arg(on)}">On ${esc(on)}</span>` : scope === 'store' ? ` <span class="ss-proof-on" data-ar-rule="rv-store">A review of our store</span>` : ''}</p>`;
}
/** The line beside the price. */
function ratingLine(designHandles) {
  const pr = pooled(designHandles); if (!pr) return '';
  const d = pr.d, n = d.count;
  const label = pr.scope === 'design'
    ? `${d.average.toFixed(1)} &middot; ${n} review${n === 1 ? '' : 's'} of this design`
    : `${d.average.toFixed(1)} &middot; ${n} reviews across Sahra &amp; Beyond`;
  /* 25 Sep (persona review): on phones the full label was cut to "14 reviews ac…" beside
     the price. A short label that keeps the scope honest ("store reviews") swaps in there. */
  /* 18 Oct 2026 (conversion panel): a pooled figure beside the price read as the product's own rating. The scope is now visible, not only in the aria-label. */
  const short = pr.scope === 'design' ? `${d.average.toFixed(1)} (${n})` : `${d.average.toFixed(1)} · ${n} across the range`;
  return `<a class="pdp-rating" href="#reviews">${stars(d.average)}<span class="pdp-rating-n" data-ar-rule="rv-line|${pr.scope}|${d.average.toFixed(1)}|${n}"><span class="rl-f">${label} &rarr;</span><span class="rl-s" aria-label="${d.average.toFixed(1)} out of 5, ${n} review${n === 1 ? '' : 's'}${pr.scope === 'design' ? '' : ' across the store'}">${short}</span></span></a>`;
}
/* r193 (13 Dec 2026, outside audit; Faheem chose "Store-wide review count"): under every product title, the store's whole
   count of verified reviews, worded as the store's ("across Sahra & Beyond"), never as this piece's own rating. The count
   is read from content/reviews at build time, so the twice-daily Judge.me sync keeps it current. This piece's own reviews
   stay in its reviews section below. Returns { avg, n } too, for the homepage hero. */
function storeStats() {
  const d = merge(allHandles()); if (!d) return null;
  const v = d.reviews.filter(r => r.verified); if (!v.length) return null;
  const avg = v.reduce((t, r) => t + (Number(r.rating) || 0), 0) / v.length;   /* the score of the same verified reviews the count names */
  return { avg: (Math.floor(avg * 10 + 1e-9) / 10).toFixed(1), n: v.length, d: Object.assign({}, d, { average: avg }) };
}
function storeLine(href, cls) {
  const st = storeStats(); if (!st || !st.n) return '';
  const tag = href ? 'a' : 'span';
  return `<${tag} class="${cls || 'pdp-rating'} sb-store-rv"${href ? ` href="${href}"` : ''}>${stars(st.d.average)}<span class="pdp-rating-n" data-ar-rule="rv-line|verified|${st.avg}|${st.n}"><span class="rl-f">${st.avg} &middot; ${st.n} verified review${st.n === 1 ? '' : 's'} across Sahra &amp; Beyond${href ? ' &rarr;' : ''}</span><span class="rl-s" aria-label="${st.avg} out of 5, ${st.n} verified review${st.n === 1 ? '' : 's'} across the store">${st.avg} &middot; ${st.n} verified store reviews</span></span></${tag}>`;
}
/** Up to n short quotes for the buy box: first sentence, 25-140 characters. */
function quotes(designHandles, n) {
  /* this design's own words only: a store-wide quote under another product's
     Buy button would read as a review of THIS shirt */
  const pr = pooled(designHandles); if (!pr || pr.scope !== 'design') return '';
  const picks = [];
  pr.d.reviews.forEach(r => {
    if (picks.length >= (n || 2) || Number(r.rating) < 4) return;
    const body = String(r.body || '').replace(/\s+/g, ' ').trim();
    let first = (body.match(/^.{20,160}?[.!?](\s|$)/) || [body])[0].trim();
    if (first.length > 140) first = first.slice(0, 137).replace(/\s+\S*$/, '') + '…';
    if (first.length < 20) return;
    picks.push(`<li><q data-ar-rule="ugc">${esc(first)}</q><span data-ar-rule="rv-by|${r.verified ? 1 : 0}">${esc(String(r.name || '').split(' ')[0])}${r.verified ? ' · verified buyer' : ''}</span></li>`);
  });
  return picks.length ? `<ul class="pdp-quotes" aria-label="What buyers say">${picks.join('')}</ul>` : '';
}

/** Buyer-reported fit, from the review form's fit question (sync-reviews.js
    fitAnswer). Renders NOTHING until at least FIT_MIN reviews of this design
    carry an answer - a verdict from two people is noise dressed as data. The
    wording is the buyers' distribution, never our own claim about the cut. */
const FIT_MIN = 5;
function fitVerdict(designHandles) {
  const d = merge(designHandles || []); if (!d) return '';
  const f = d.reviews.map(r => r.fit).filter(x => x === 'small' || x === 'true' || x === 'large');
  if (f.length < FIT_MIN) return '';
  const pct = k => Math.round(100 * f.filter(x => x === k).length / f.length);
  const rows = [['small', 'Runs small'], ['true', 'As expected'], ['large', 'Runs large']]
    .map(([k, l]) => `<li><span data-ar-rule="fit-l|${k}">${l}</span><i style="--w:${pct(k)}%"></i><b>${pct(k)}%</b></li>`).join('');
  return `<div class="fitv"><p class="fitv-h" data-ar-rule="fit-h|${f.length}">How it fits &mdash; ${f.length} buyers of this design</p><ul>${rows}</ul></div>`;
}

/* opts.bare (12 Nov 2026): the same section for the Sahel and Sahra Trail pages, which have their own
   page frame (no numbered sections, no .wrap) and never borrow the rest of the store's reviews. */
function productSection(handle, productName, designHandles, opts) {
  opts = opts || {};
  const pr = designHandles ? pooled(designHandles) : null;
  const d = pr ? pr.d : load(handle);
  if (!d) return '';
  const storeWide = pr && pr.scope === 'store';
  if (opts.bare && storeWide) return '';
  const verifiedN = d.reviews.filter(r => r.verified).length;
  /* 18 Nov 2026 (ad-visitor persona audit; Faheem chose "Proof under the title"): this piece's own reviews first, then the
     rest of the design, each group strongest first (score below), so a two-line review with a typo no longer leads */
  const ordered = d.reviews.slice().sort((a, b) => ((a.handle === handle ? 0 : 1) - (b.handle === handle ? 0 : 1)) || (quality(b) - quality(a)) || String(b.date || '').localeCompare(String(a.date || '')));

  const cards = ordered.map(r => {
    const photos = shownPhotos(r.photos).slice(0, 2).map(u =>
      photoLink(u, `Customer photo of ${storeWide ? (r.productTitle || 'a Sahra & Beyond piece') : productName}`, storeWide ? (r.productTitle || '') : productName)).join('');
    const about = (storeWide || (designHandles && r.handle && r.handle !== handle)) && r.productTitle
      ? `<span class="rv-about" data-ar-rule="rv-on|${arg(r.productTitle)}">On ${esc(r.productTitle)}</span>` : '';
    const when = fmtDate(r.date);
    return `
        <li class="rv-card">
          ${stars(r.rating)}
          ${about}
          ${r.title ? `<strong class="rv-title" data-ar-rule="ugc">${esc(r.title)}</strong>` : ''}
          <p class="rv-text${LONG(r.body)}" data-ar-rule="ugc"${/[\u0600-\u06FF]/.test(r.body || '') ? ' lang="ar"' : ' lang="en"'}>${esc(r.body)}</p>${MORE(r.body)}
          ${photos ? `<span class="rv-photos">${photos}</span>` : ''}
          <span class="rv-meta" data-ar-rule="rv-meta|${r.verified ? 1 : 0}|${ym(r.date)}">${esc(r.name)}${r.verified ? ' · Verified buyer' : ''}${when ? ' · ' + when : ''}</span>
          ${r.reply ? `<p class="rv-reply" data-ar-rule="rv-reply"><strong>Sahra &amp; Beyond:</strong> ${esc(r.reply)}</p>` : ''}
        </li>`;
  }).join('');

  return `
    <section class="${opts.bare ? 'po-rv po-rv-own reviews' : 'sec reveal reviews'}" id="reviews" aria-labelledby="rv-h">
      <div${opts.bare ? '' : ' class="wrap"'}>
        ${opts.bare ? '' : '<span class="snum">08 &mdash; What buyers say</span>'}
        <h2 id="rv-h">${storeWide ? 'Reviews across Sahra &amp; Beyond' : 'Reviews'}</h2>
        ${storeWide ? `<p class="rv-scope">This design has no reviews yet, so these are from buyers of our other pieces.</p>` : ''}
        <div class="rv-aggregate">
          ${stars(d.average)}
          <span class="rv-score">${d.average.toFixed(1)} / 5</span>
          <span class="rv-count" data-ar-rule="rv-from|${d.count}|${verifiedN}">from ${d.count} review${d.count === 1 ? '' : 's'}${verifiedN ? ` &middot; ${verifiedN} verified buyer${verifiedN === 1 ? '' : 's'}` : ''}</span>
        </div>
        <ul class="rv-list">${cards}
        </ul>
        ${LIGHTBOX}
        <p class="rv-src">Collected and moderated independently via <a href="https://judge.me/authenticity" target="_blank" rel="noopener">Judge.me</a> &middot; <a href="https://checkout.sahraandbeyond.ae/products/${esc(handle)}" target="_blank" rel="noopener nofollow">Write a review &#8599;</a></p>
      </div>
    </section>`;
}

/**
 * Homepage band of selected quotes. Deliberately silent until there are at
 * least MIN reviews across the whole range: two quotes on a homepage reads as
 * thin rather than reassuring.
 */
const HOMEPAGE_MIN = 3;
/* opts.compact: three cards visible, the rest behind "Show more reviews".
   Category and guide pages ran six reviews back to back above the fabric
   essay; two cold readers gave up before the products (5 Sep 2026). The
   homepage and the shop keep the full band. */
function homepageBand(opts) {
  opts = opts || {};
  const all = loadAll();
  const flat = [];
  for (const d of all) for (const r of d.reviews) flat.push({ ...r, product: d.handle });
  if (flat.length < HOMEPAGE_MIN) return '';

  /* ALL reviews, newest first, capped at 6. The band used to show the top 3
     while counting 4 — Faheem read that as a bug, and he was right: "from 4
     reviews" next to 3 cards looks like something is being hidden, which is
     the opposite of what a review band is for. Show everything until the
     count outgrows the cap. */
  const picked = flat
    .filter(r => r.body)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.rating - a.rating))
    .slice(0, 6);
  if (picked.length < HOMEPAGE_MIN) return '';

  const count = flat.length;
  const avg = flat.reduce((n, r) => n + r.rating, 0) / count;

  return `
  <section class="reviews rv-band" aria-labelledby="rvb-h">
    <div class="wrap">
      <span class="eyebrow" id="rvb-h">Worn and reviewed</span>
      <div class="rv-aggregate">
        ${stars(avg)}
        <span class="rv-score">${avg.toFixed(1)} / 5</span>
        <span class="rv-count" data-ar-rule="rv-from|${count}|0">from ${count} review${count === 1 ? '' : 's'}</span>
      </div>
      <div class="rv-filters" data-rv-filters>
        <!-- no counts on the chips: the band shows the newest 6 while the aggregate counts every
             review, so "All (6)" next to "from 8 reviews" read as a stale number (Faheem, 4 Sep 2026) -->
        <div class="rv-chips" role="group" aria-label="Filter reviews by rating">
          <button type="button" class="rv-chip on" data-star="all">All</button>
          ${[5,4,3,2,1].map(st => {
            const n = picked.filter(r => Math.round(r.rating) === st).length;
            return n ? `<button type="button" class="rv-chip" data-star="${st}">${st}★</button>` : '';
          }).join('')}
        </div>
        <label class="rv-sort"><span>Sort</span>
          <select data-rv-sort aria-label="Sort reviews">
            <option value="new">Newest first</option>
            <option value="old">Oldest first</option>
            <option value="high">Highest rated</option>
            <option value="low">Lowest rated</option>
          </select>
        </label>
      </div>
      <ul class="rv-list${opts.compact && picked.length > 3 ? ' rv-compact' : ''}">
        ${picked.map(r => {
          /* Truncation rule, rewritten after Faheem's screenshot: the 190-char
             cut chopped every review mid-sentence with no way to read the rest —
             a dead end dressed as a teaser. Full text now shows up to 420 chars
             (every current review fits whole); only a genuinely long review is
             shortened, and ONLY when it has a fuller home to link to. The shop
             review has no product page, so it is never cut. */
          const isProduct = r.product && r.product !== '_shop';
          const cut = isProduct && r.body.length > 420;
          const body = cut ? r.body.slice(0, 417).trim() + '…' : r.body;
          const pname = isProduct ? productName(r.product) : null;
          const link = isProduct
            ? `<a class="rv-more" href="/products/${esc(r.product)}/#reviews"><span data-ar-rule="${cut ? 'rv-read' : 'rv-see|' + arg(pname || '')}">${cut ? 'Read the full review' : ('See it on ' + esc(pname || 'the product page'))} &rarr;</span></a>`
            : '';
          return `
        <li class="rv-card" data-rating="${Number(r.rating) || 0}" data-date="${esc(r.date || '')}">
          ${stars(r.rating)}
          <p class="rv-text" data-ar-rule="ugc"${/[\u0600-\u06FF]/.test(body || '') ? ' lang="ar"' : ' lang="en"'}>${esc(body)}</p>
          ${shownPhotos(r.photos).length ? `<span class="rv-photos">${shownPhotos(r.photos).slice(0, 2).map(u => photoLink(u, 'Customer photo')).join('')}</span>` : ''}
          <span class="rv-meta" data-ar-rule="rv-meta|${r.verified ? 1 : 0}|${ym(r.date)}">${esc(r.name)}${r.verified ? ' · Verified buyer' : ''}${fmtDate(r.date) ? ' · ' + fmtDate(r.date) : ''}</span>
          ${link}
        </li>`; }).join('')}
      </ul>
      ${/* NOT "Show all N": the band is capped at 6 while the aggregate above counts every
           review (9 on 13 Sep), so "Show all 6 reviews" under "from 9 reviews" claimed to be
           the complete set while three real reviews stayed hidden. The button reveals the rest
           of THIS band, which is what it actually does. */''}
      ${opts.compact && picked.length > 3 ? `<button type="button" class="rv-showall" onclick="this.previousElementSibling.classList.remove('rv-compact');this.hidden=true">Show more reviews</button>` : ''}
      ${LIGHTBOX}
      ${FILTERS}
      <p class="rv-src">Reviews are collected and moderated independently via <a href="https://judge.me/authenticity" target="_blank" rel="noopener">Judge.me</a>; verified buyers are marked.</p>
    </div>
  </section>`;
}

/**
 * The shared stylesheet for review surfaces. Colours come from the theme
 * tokens, so this follows body.dark-bg on the product pages instead of
 * hardcoding an ink that would go invisible when the page turns dark.
 * No opacity on any text — muted tones use --mist / --txt-soft.
 */
/* --txt-soft, NOT --mist. body.dark-bg redefines --txt-soft but leaves --mist
   alone, so muted review text keyed to --mist would render as dark ink on the
   dark stretch of a product page - the exact failure that made the size chart
   unreadable. On the category pages --txt-soft is undefined and the fallback
   applies, which is correct because those pages are always light. */
/* The .rv-band block exists because Faheem sent a screenshot: the homepage
   injected the band over the animated desert-sky canvas, and transparent
   cards left ink text floating on mid-orange — meta lines were unreadable.
   The band therefore carries its OWN sand surface, white cards and explicit
   ink/mist colours, so it is legible over any background it lands on. Same
   lesson as the filter chips: never style against a background you do not
   control. Measured: ink 13.0:1 on the sand band, mist 5.99:1 on white,
   stars 3.68:1 (decorative, figure always beside them). */
/* Star colour is set here rather than from var(--gold): --gold is tuned per
   page for other uses and is not defined at all on the category pages, and the
   brand gold measures 1.67:1 on cream - a star rating nobody can see. Stars are
   decorative (aria-hidden, figure shown in text beside them), so the bar is the
   3:1 non-text guidance, met in both themes: 3.68 on cream, 10.4 on dark.
   NOTE: keep comments OUT of the template below - it ships to every page. */
/* r170 (29 Nov 2026, text panel): a long review shows four lines and a "Read more"; the full text stays in the page */
const LONG = b => String(b || '').length > 260 ? ' rv-long' : '';
const MORE = b => LONG(b) ? '<button type="button" class="rv-open" onclick="this.previousElementSibling.classList.remove(\'rv-long\');this.hidden=true">Read more</button>' : '';
const CSS = `
.rv-text.rv-long{display:-webkit-box;-webkit-line-clamp:4;line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.rv-open{display:inline-block;margin:-4px 0 10px;padding:8px 0;min-height:40px;border:0;background:none;color:#111A1F;font:500 14px Archivo,SB Fallback,system-ui,sans-serif;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.reviews{border-top:1px solid var(--line,rgba(17,26,31,.12))}
.rv-aggregate{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:24px}
.rv-stars{color:#3B2F5C;letter-spacing:2px;font-size:17px}
body.dark-bg .rv-stars{color:#CFDAD5}
.rv-score{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:18px;font-weight:700}
.rv-count{font-size:13px;color:var(--txt-soft,#5A6568)}
.rv-list{display:grid;grid-template-columns:1fr 1fr;gap:16px;list-style:none;padding:0;margin:0}
.rv-card{border:1px solid var(--line,rgba(17,26,31,.12));border-radius:0;padding:20px}
.rv-card .rv-stars{font-size:14px;margin-bottom:8px;display:block}
.rv-title{display:block;font-size:15px;margin-bottom:6px}
.rv-text{font-size:14.5px;font-style:italic;line-height:1.65;margin:0 0 10px}
html[lang=ar] .rv-text[lang=en]{direction:ltr;text-align:left}
.rv-photos{display:flex;gap:8px;margin-bottom:10px}
.rv-photo{width:72px;height:72px;object-fit:cover;border-radius:0}
.rv-meta{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;letter-spacing:.5px;color:var(--txt-soft,#5A6568)}
.rv-reply{font-size:13.5px;line-height:1.6;margin:12px 0 0;padding-left:12px;
  border-left:2px solid var(--line,rgba(17,26,31,.12))}
.pcard-rv{display:flex;align-items:center;gap:7px;margin:2px 0 8px}
.pcard-rv .rv-stars{font-size:13px;letter-spacing:1px}
.pcard-rv-n{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;color:var(--txt-soft,#5A6568)}
.rv-band{background:#E9ECE6;color:#111A1F;padding:60px 24px;border-top:1px solid rgba(17,26,31,.10)}
.rv-band .wrap{max-width:1100px;margin:0 auto}
.rv-band .eyebrow{display:block;margin-bottom:14px;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#3B2F5C}
.rv-band .rv-card{background:#fff;border:1px solid rgba(17,26,31,.14)}
.rv-band .rv-stars{color:#3B2F5C}
.rv-band .rv-score{color:#111A1F}
.rv-band .rv-count,.rv-band .rv-meta{color:#5A6568}
.rv-compact .rv-card:nth-child(n+4){display:none}
.rv-showall{display:block;margin:6px auto 0;padding:12px 22px;border:1px solid #111A1F;border-radius:0;background:#fff;color:#111A1F;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12px;letter-spacing:.09em;text-transform:uppercase;cursor:pointer}
.rv-showall:hover{background:#111A1F;color:#fff}
.rv-band .rv-text{color:#111A1F;font-style:italic}
.rv-src{margin:18px 0 0;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11.5px;letter-spacing:.3px;color:var(--txt-soft,#5A6568)}
.rv-src a{color:inherit;text-decoration:underline;text-underline-offset:3px}
.rv-band .rv-src{color:#5A6568}
.rv-filters{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px;margin:0 0 16px}
.rv-chips{display:flex;flex-wrap:wrap;gap:8px}
.rv-chip{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11.5px;letter-spacing:.3px;padding:9px 14px;min-height:40px;border:1px solid rgba(17,26,31,.58);border-radius:0;background:#fff;color:#111A1F;cursor:pointer}
.rv-chip.on{background:#111A1F;color:#fff;border-color:#111A1F}
.rv-chip:focus-visible{outline:2px solid #3B2F5C;outline-offset:2px}
.rv-sort{display:inline-flex;align-items:center;gap:8px;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10.5px;letter-spacing:1.5px;text-transform:uppercase;color:#5A6568}
.rv-sort select{font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:12px;padding:8px 12px;min-height:40px;border:1px solid rgba(17,26,31,.58);border-radius:0;background:#fff;color:#111A1F;cursor:pointer}
.rv-more{display:inline-block;margin-top:10px;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:11.5px;letter-spacing:.3px;color:#3B2F5C;text-decoration:underline;text-underline-offset:3px}
.rv-more:hover{color:#111A1F}
.rv-photo-a{display:inline-block;line-height:0;border-radius:0;cursor:zoom-in;transition:transform .2s}
.rv-photo-a:hover{transform:scale(1.04)}
.rv-photo-a:focus-visible{outline:2px solid #3B2F5C;outline-offset:2px}
.rv-photo{width:84px;height:84px;object-fit:cover;border-radius:0;border:1px solid rgba(17,26,31,.18)}
#sbRvLB{position:fixed;inset:0;z-index:9999;background:rgba(17,26,31,.92);display:flex;align-items:center;justify-content:center;cursor:zoom-out}
#sbRvLB img{max-width:92vw;max-height:86vh;border-radius:0;box-shadow:0 20px 60px rgba(0,0,0,.5)}
#sbRvLB button{position:absolute;top:16px;right:16px;width:48px;height:48px;border:0;border-radius:50%;background:rgba(255,255,255,.14);color:#fff;font-size:30px;line-height:1;cursor:pointer}
#sbRvLB button:hover{background:rgba(255,255,255,.28)}
#sbRvLB button:focus-visible{outline:2px solid #CFDAD5;outline-offset:2px}
@media(max-width:760px){.rv-list{grid-template-columns:1fr}}
.rv-about{display:block;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10.5px;letter-spacing:.8px;text-transform:uppercase;color:#5A6568;margin:4px 0 2px}
.rv-scope{font-size:14px;color:#444F52;margin:-6px 0 14px}
.pdp-quotes{list-style:none;margin:14px 0 4px;padding:0;display:grid;gap:8px}
.pdp-quotes li{font-size:14px;line-height:1.5;padding:10px 12px;border-left:2px solid var(--accent,#3B2F5C);background:rgba(255,255,255,.35);border-radius:0}
.pdp-quotes q{font-style:italic}
.pdp-quotes span{display:block;font-family:SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;font-size:10.5px;letter-spacing:.6px;color:#5A6568;margin-top:4px;text-transform:uppercase}
`;

module.exports = { quality, proofQuote, productName, load, loadAll, stars, starCount, arg, cardRating, cardRatingDesign, productSection, homepageBand, CSS, HOMEPAGE_MIN, merge, pooled, ratingLine, storeStats, storeLine, quotes, fitVerdict, FIT_MIN };
