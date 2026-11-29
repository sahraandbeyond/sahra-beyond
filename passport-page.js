/* ==========================================================================
   passport-page.js — The Sahra Passport page and its "Stamp here" lines (29 Nov 2026)
   ==========================================================================
   Faheem, 29 Nov 2026: build The Sahra Passport (handoff: claude/HANDOFF-Website-sahra-passport-29-Nov-2026.md).
   - body(): the /passport/ page. Everything a reader needs is static HTML, so the Arabic mirror
     (ar-mirror.js) translates it like any page and /ar/passport/ follows in the same push. The live
     part (sign-in, "I'm here", your stamps) is assets/sahra-passport.js, which carries its own
     English and Arabic strings.
   - inject(ROOT): one "Stamp here" line on each product page and each matching place page.
     Copy rule (handoff section 3): an assigned checkpoint never says the piece was drawn from it;
     it says "Hunt this piece at ...". Only true places say "drawn from".
   Checkpoints and credit amounts come from api/_passport-data.js, the same file the server reads.
   ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const D = require('./api/_passport-data.js');

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const GEO = JSON.parse(fs.readFileSync(path.join(__dirname, 'content/geo/gulf-map.json'), 'utf8'));
const xy = (lat, lng) => [(lng - GEO.lon0) * GEO.kx * GEO.s, (GEO.lat1 - lat) * GEO.s];
const C = D.CREDIT;
const the = p => 'the ' + String(p).replace(/^The /, '');   /* "the Trailhead Bag", never "the The Trailhead Bag" */
const PRODUCT = D.CHECKPOINTS.filter(c => c.kind === 'true' || c.kind === 'assigned');
const CITY = D.CHECKPOINTS.filter(c => c.kind === 'city');
const STALL = D.CHECKPOINTS.find(c => c.kind === 'stall');

function mapSvg() {
  /* the UAE only, cropped to the checkpoints with a margin */
  const pts = D.CHECKPOINTS.filter(c => c.lat != null).map(c => xy(c.lat, c.lng));
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const pad = 60, vx = Math.min(...xs) - pad, vy = Math.min(...ys) - pad, vw = Math.max(...xs) - vx + pad, vh = Math.max(...ys) - vy + pad;
  const dots = D.CHECKPOINTS.filter(c => c.lat != null).map(c => {
    const [x, y] = xy(c.lat, c.lng);
    return `<g class="pp-dot" data-id="${c.id}" data-kind="${c.kind}"><circle class="pp-fog" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="20"/><circle class="pp-pin" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${c.kind === 'city' ? 6 : 8}"/><title>${esc(c.name)}</title></g>`;
  }).join('');
  return `<svg viewBox="${vx.toFixed(0)} ${vy.toFixed(0)} ${vw.toFixed(0)} ${vh.toFixed(0)}" role="img" aria-label="Map of the UAE with every checkpoint of The Sahra Passport">
    <defs><filter id="ppBlur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7"/></filter></defs>
    <path class="pp-land" d="${GEO.AE}"/>${dots}</svg>`;
}

function card(c) {
  const sub = c.kind === 'city' ? 'Starter stamp' : c.kind === 'stall' ? 'Pop-up stamp' : esc(c.piece);
  const worth = c.kind === 'city' ? `AED ${C.city}` : c.kind === 'stall' ? `AED ${C.stall}` : `AED ${C.stamp}, golden AED ${C.golden}`;
  const line = c.kind === 'true' ? `${esc(c.piece)} is drawn from here.` : c.kind === 'assigned' ? `Hunt ${esc(the(c.piece))} here.` : c.kind === 'city' ? 'A starter stamp, close to home.' : 'Only while our stall is open.';
  const shop = (c.handles || []).find(h => fs.existsSync(path.join(__dirname, 'products', h, 'index.html')));
  /* the carousel stamp as it is; not yet collected = the same file greyed by CSS; golden = the -gold file (swapped in by the script) */
  return `<li class="pp-card" data-id="${c.id}" data-kind="${c.kind}">
      <div class="pp-art"><img src="${esc(c.art)}"${c.gold ? ` data-gold="${esc(c.gold)}"` : ''} alt="${esc(c.name)} stamp, ${esc(c.emirate)}" loading="lazy" decoding="async" width="440" height="540"><span class="pp-lock">Not found yet</span></div>
      <div class="pp-txt"><h3>${esc(c.name)}</h3><p class="pp-sub">${sub}</p><p class="pp-line">${line}</p>
      <p class="pp-worth">${worth}</p>${c.hours ? `<p class="pp-hours">${esc(c.hours.en)}</p>` : ''}${shop ? `<a class="pp-shop" href="/products/${shop}/">See the piece</a>` : ''}
      <p class="pp-state" aria-live="polite"></p></div></li>`;
}

function body() {
  return `
  <section class="loc-hero pp-hero" style="--hero-grad:linear-gradient(160deg,#111A1F 0%,#111A1F 100%)">
    <div class="grain"></div><div class="loc-hero-inner">
      <nav class="crumbs"><a href="/">Home</a> &rsaquo; <span>The Sahra Passport</span></nav>
      <h1>The Sahra Passport</h1>
      <p class="lede">Go to the real places behind our pieces and collect a stamp at each one. Every stamp adds store credit to your Sahra &amp; Beyond account.</p>
    </div>
  </section>
  <main class="pp-main">
    <div id="pp-app" class="pp-app" data-launch="${esc(D.LAUNCH_AT)}">
      <div class="pp-panel pp-boot"><p>The passport needs JavaScript and your phone's location. If this message stays, open this page in your phone's own browser.</p></div>
    </div>

    <section class="pp-mapsec" aria-labelledby="pp-map-h">
      <h2 id="pp-map-h">Your map</h2>
      <p class="pp-note">Checkpoints you have not stamped stay in the haze. Each one clears when you collect its stamp.</p>
      <figure class="pp-map">${mapSvg()}</figure>
    </section>

    <section class="pp-grid-sec" aria-labelledby="pp-st-h">
      <h2 id="pp-st-h">The stamps</h2>
      <p class="pp-note">${PRODUCT.length} places, one for each piece, and ${CITY.length} starter stamps in the cities.</p>
      <ul class="pp-grid">${PRODUCT.map(card).join('')}</ul>
      <h3 class="pp-gh">Starter stamps</h3>
      <ul class="pp-grid pp-grid-s">${CITY.map(card).join('')}${STALL ? card(STALL) : ''}</ul>
    </section>

    <section class="guide-sec" id="how"><h2>How it works</h2><div class="content">
      <ol class="pp-steps">
        <li>Sign in with your email. Shopify sends you a one-time code, and the same email holds your store credit.</li>
        <li>Tap Open the map. It shows every stamp and where you are; tap a stamp to see what it is worth and how to get there. Park first, step inside the stamp&rsquo;s circle and tap Collect stamp; our server checks that you are there.</li>
        <li>Your stamp appears straight away. The store credit is added to your account 24 hours later, and we email you when it lands.</li>
        <li>At checkout, sign in with the same email and the credit comes off your order.</li>
      </ol>
    </div></section>

    <section class="guide-sec" id="credit"><h2>What each stamp is worth</h2><div class="content">
      <ul>
        <li>AED ${C.stamp} store credit for each place stamp.</li>
        <li>AED ${C.golden} for a golden stamp, collected within 30 minutes of that place&rsquo;s sunrise or sunset.</li>
        <li>AED ${C.city} for each city starter stamp.</li>
        <li>AED ${C.set7} once you hold a stamp in all seven emirates.</li>
        <li>AED ${C.night} extra for collecting the Al Quaa stamp after dark, once.</li>
        <li>Up to AED ${C.cap} of passport credit each calendar month. Stamps still count after that, without credit.</li>
        <li>Store credit lasts 60 days from the day it is added. It is not cash and cannot be exchanged for cash.</li>
      </ul>
    </div></section>

    <section class="guide-sec" id="safety"><h2>Stay safe</h2><div class="content">
      <ul>
        <li>Never use the passport while driving. The stamp will not work while the phone is moving at driving speed.</li>
        <li>Stay on public ground. Respect fences, signs, private land and protected areas, and never enter a closed area for a stamp.</li>
        <li>Carry water, tell someone where you are going, and check the weather. Desert and mountain heat is serious from April to October.</li>
        <li>At Al Quaa after dark, go with someone, stay near the road and never drive on dunes alone at night.</li>
        <li>Please do not fly drones or photograph other people for the passport.</li>
        <li>The Sahra Passport is for adults 18 and over.</li>
      </ul>
    </div></section>

    <section class="guide-sec" id="privacy"><h2>Your privacy</h2><div class="content">
      <p>Your location is sent to our server only when you tap Collect stamp, to check that you are at the checkpoint, and then it is discarded. We never store it, and it is never written to our logs.</p>
      <p>While the live map is open, your phone follows its location so you can see where the checkpoint is. The map is drawn from OpenFreeMap, which receives the map pieces for the area on screen, never your name or email.</p>
      <p>We keep which stamps you have collected and when, on your Sahra &amp; Beyond customer account, so that we can add your credit. Signing in does not subscribe you to our emails; that is a separate box you can tick.</p>
      <p>You can delete your passport at any time from this page. Your stamp record is removed, and we keep only a short note of which places have already earned credit, so that credit is never paid twice. Credit already added to your account stays there. Questions: <a href="/contact/">contact us</a>, and see our <a href="/policies.html#privacy">privacy policy</a>.</p>
    </div></section>

    <section class="guide-sec" id="rules"><h2>The small print</h2><div class="content">
      <ul>
        <li>One account per email, and one stamp per checkpoint per player.</li>
        <li>Location inside the Instagram, TikTok and Facebook apps does not work. Open this page in your phone&rsquo;s own browser.</li>
        <li>We may remove a stamp that was not collected at the place, together with its credit.</li>
        <li>Opening hours apply at Ras Al Khor and at our stall.</li>
        <li>We may change or end the passport. Credit already added stays valid until it expires.</li>
      </ul>
    </div></section>
  </main>
  <script type="application/json" id="pp-data">${JSON.stringify({ launch: D.LAUNCH_AT, cap: C.cap, credit: C, cp: D.CHECKPOINTS.map(c => ({ id: c.id, n: c.name, a: c.ar, e: c.emirate, k: c.kind, lat: c.lat, lng: c.lng, r: c.r, i: c.art, g: c.gold || '', nt: !!c.night,
    u: c.place || ((c.handles || []).find(h => fs.existsSync(path.join(__dirname, 'products', h, 'index.html'))) ? '/products/' + (c.handles || []).find(h => fs.existsSync(path.join(__dirname, 'products', h, 'index.html'))) + '/' : ''),
    he: c.hours ? c.hours.en : '', ha: c.hours ? c.hours.ar : '' })) }).replace(/</g, '\\u003c')}</script>
  <script src="/assets/sahra-passport.js" defer></script>`;
}

const CSS = `
.pp-main{max-width:1080px;margin:0 auto;padding:0 16px 40px}
.pp-app{margin:-38px auto 34px;position:relative;z-index:2;max-width:720px}
.pp-panel{background:#E9ECE6;border:1px solid rgba(17,26,31,.14);border-radius:0;padding:20px;box-shadow:0 18px 40px rgba(17,26,31,.14);color:#111A1F}
.pp-panel h2{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:600;font-size:30px;line-height:1.1;margin:0 0 8px}
.pp-panel p{margin:0 0 12px;font-size:16px;line-height:1.55}
.pp-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:50px;padding:0 24px;border-radius:0;border:0;background:#111A1F;color:#E9ECE6;font:600 16px Archivo,SB Fallback,system-ui,sans-serif;cursor:pointer;text-decoration:none}
.pp-btn:disabled,.pp-btn.pp-big:disabled{background:transparent;color:#5A6568;border:1px solid #BFC6C0;cursor:default}
.pp-btn.pp-big{width:100%;min-height:58px;font-size:14px;background:#C6D34A;color:#111A1F}.pp-btn.pp-big:not(:disabled):hover{background:#B6C244}.pp-btn:not(.pp-big):not(.pp-ghost):not(:disabled):hover{background:#3B2F5C}
.pp-btn.pp-ghost{background:transparent;color:#111A1F;border:1.5px solid #111A1F}.pp-btn.pp-ghost:hover{background:#111A1F;color:#E9ECE6}
.pp-btn:focus-visible{outline:2px solid #3B2F5C;outline-offset:2px}
.pp-check{display:flex;gap:10px;align-items:flex-start;margin:14px 0;font-size:15px;line-height:1.45}
.pp-check input{width:22px;height:22px;flex:0 0 auto;margin-top:1px;accent-color:#3B2F5C}
.pp-small{font-size:14px!important;color:#5A6568}
.pp-warn{background:#CFDAD5;border-radius:0;padding:12px 14px;font-size:15px;line-height:1.5;margin:0 0 14px}.pp-warn p{margin:0 0 8px}.pp-warn .pp-btn{min-height:42px;padding:0 16px;font-size:14.5px}
.pp-bar{height:10px;border-radius:0;background:rgba(17,26,31,.12);overflow:hidden;margin:6px 0 4px}
.pp-bar i{display:block;height:100%;background:#3B2F5C;border-radius:0}
.pp-stats{display:flex;flex-wrap:wrap;gap:8px 18px;font:500 14px Archivo,SB Fallback,system-ui,sans-serif;color:#444F52;margin:0 0 14px}
.pp-stats b{font-family:Archivo,SB Fallback,system-ui,sans-serif;font-weight:600;font-variant-numeric:lining-nums tabular-nums;letter-spacing:0;color:#111A1F}
.pp-row{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}
.pp-msg{margin-top:14px;border-radius:0;padding:14px 16px;font-size:16px;line-height:1.5}
.pp-msg.ok{background:#CFDAD5;color:#111A1F;border:1px solid #3F6B3A}.pp-msg.no{background:#CFDAD5;color:#111A1F;border:1px solid #3B2F5C}
.pp-msg h3{margin:0 0 4px;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size:26px;font-weight:600}
.pp-links{font-size:14px;color:#5A6568;margin-top:16px}.pp-links button{background:none;border:0;padding:6px 0;color:#3B2F5C;font:inherit;text-decoration:underline;cursor:pointer;min-height:36px}
.pp-mapsec,.pp-grid-sec{margin:34px 0}
.pp-mapsec h2,.pp-grid-sec h2{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:600;font-size:34px;margin:0 0 6px;color:#111A1F}
.pp-note{margin:0 0 14px;color:#444F52;font-size:16px;line-height:1.55}
.pp-map{margin:0;border-radius:0;overflow:hidden;background:#111A1F;padding:8px}
.pp-map svg{display:block;width:100%;height:auto}
.pp-land{fill:rgba(207,218,213,.16);stroke:rgba(207,218,213,.55);stroke-width:2}
.pp-fog{fill:rgba(233,236,230,.5);filter:url(#ppBlur)}
.pp-pin{fill:rgba(207,218,213,.35);stroke:none}
.pp-dot.on .pp-fog{display:none}.pp-dot.on .pp-pin{fill:#CFDAD5;stroke:#3B2F5C;stroke-width:3;r:11px}
.pp-dot.gold .pp-pin{fill:#E9ECE6;stroke:#3B2F5C}
.pp-grid{list-style:none;margin:0;padding:0;display:grid;gap:16px 12px;grid-template-columns:repeat(auto-fill,minmax(158px,1fr))}
.pp-gh{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:600;font-size:26px;margin:28px 0 10px;color:#111A1F}
.pp-card{display:flex;flex-direction:column;gap:8px}
.pp-art{position:relative;aspect-ratio:440/540;max-width:100%}
.pp-art img{display:block;width:100%;height:100%;object-fit:contain;filter:grayscale(1) contrast(.8) opacity(.45);transition:filter .5s,transform .5s}
.pp-lock{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);padding:5px 10px;border-radius:0;background:rgba(17,26,31,.78);color:#E9ECE6;font:700 10.5px SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap}
.pp-card.on .pp-art img{filter:none}.pp-card.on .pp-lock{display:none}
.pp-txt h3{margin:0;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:400;font-size:16px;line-height:1.15;color:#111A1F}
.pp-sub{margin:2px 0 0;font-size:13.5px;color:#444F52}
.pp-line{margin:4px 0 0;font-size:13.5px;line-height:1.4;color:#111A1F}
.pp-worth{margin:4px 0 0;font:500 11px/1.5 SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.12em;color:#5A6568;font-variant-numeric:lining-nums tabular-nums}
.pp-hours{margin:4px 0 0;font-size:12.5px;line-height:1.4;color:#5A6568}
.pp-shop{display:inline-block;margin-top:6px;font-size:13.5px;font-weight:600;color:#3B2F5C}
.pp-state{margin:4px 0 0;font:700 11px SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.06em;text-transform:uppercase;color:#3F6B3A}
.pp-state:empty{display:none}
.pp-steps{padding-inline-start:22px}.pp-steps li{margin:0 0 8px}
.pp-here{margin:18px 0;padding:14px 16px;border-radius:0;background:#CFDAD5;border:1px solid rgba(59,47,92,.2);font-size:15.5px;line-height:1.5;color:#111A1F}
.pp-here a{color:inherit;text-decoration:none}.pp-here b{display:block;font:700 11px SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.12em;text-transform:uppercase;color:#3B2F5C;margin-bottom:4px}
.pp-here span{text-decoration:underline;text-underline-offset:3px;color:#3B2F5C;font-weight:600}
.pp-live{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:#111A1F;color:#E9ECE6;overscroll-behavior:contain}
html.pp-live-on,html.pp-live-on body{overflow:hidden}
.pp-lv-top{touch-action:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:calc(10px + env(safe-area-inset-top,0px)) 16px 10px;background:#111A1F}
.pp-lv-h{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:600;font-size:24px}
.pp-lv-x{width:44px;height:44px;border-radius:50%;border:1px solid rgba(233,236,230,.35);background:transparent;color:#E9ECE6;font-size:28px;line-height:1;cursor:pointer}
.pp-lv-wrap{position:relative;flex:1 1 auto;min-height:180px;display:flex}
.pp-lv-map{position:relative;flex:1 1 auto;background:#444F52}
.pp-lv-all{position:absolute;top:10px;inset-inline-end:10px;z-index:4;min-height:40px;padding:0 14px;border-radius:0;border:1px solid rgba(17,26,31,.25);background:#E9ECE6;color:#111A1F;font:600 13.5px Archivo,SB Fallback,system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.2);cursor:pointer}
.pp-pop{position:absolute;left:10px;right:10px;bottom:10px;z-index:5;max-height:calc(100% - 64px);overflow-y:auto;background:#E9ECE6;color:#111A1F;border-radius:0;padding:14px 14px 10px;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.pp-pop-x{position:absolute;top:6px;inset-inline-end:6px;width:40px;height:40px;border:0;background:transparent;font-size:24px;color:#111A1F;cursor:pointer}
.pp-pop-row{display:flex;gap:12px;align-items:center;padding-inline-end:36px}
.pp-pop-row img{width:64px;height:auto;flex:0 0 auto}
.pp-pop-n{display:block;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:600;font-size:22px;line-height:1.1}
.pp-pop-e{display:block;font:700 10.5px SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.1em;text-transform:uppercase;color:#3B2F5C;margin:2px 0 6px}
.pp-chip{display:inline-block;padding:3px 10px;border-radius:0;background:#BFC6C0;font:600 12px Archivo,SB Fallback,system-ui,sans-serif;color:#444F52}.pp-chip.on{background:#3F6B3A;color:#FFFFFF}
.pp-pop-c{margin:10px 0 0;font-weight:600;font-size:16px}
.pp-pop-g,.pp-pop-h{margin:4px 0 0;font-size:13.5px;line-height:1.4;color:#444F52}
.pp-pop-d{margin:6px 0 0;font:600 14px Archivo,SB Fallback,system-ui,sans-serif;color:#111A1F}
.pp-pop-b{display:flex;gap:8px;margin:10px 0 6px}.pp-pop-b .pp-btn{min-height:44px;padding:0 18px;font-size:15px}
.pp-pop .pp-small{margin:0}
.pp-lv-wait{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;margin:0;padding:24px;text-align:center;font-size:16px;color:#CFDAD5}
.pp-lv-sheet{background:#E9ECE6;color:#111A1F;border-radius:0;margin-top:0;position:relative;z-index:2;padding:18px 16px calc(16px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 30px rgba(0,0,0,.25);max-height:72%;overflow-y:auto;-webkit-overflow-scrolling:touch}
.pp-lv-cp{margin:0;font:700 11px SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.1em;text-transform:uppercase;color:#3B2F5C}
.pp-lv-d{margin:4px 0 2px;font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:600;font-size:30px;line-height:1.1}
.pp-lv-d.in{color:#3F6B3A}
.pp-lv-a{margin:0 0 12px;font-size:14.5px;color:#444F52;min-height:1.4em}.pp-lv-a.warn{color:#111A1F;font-weight:500;border-left:3px solid #3B2F5C;padding-left:10px}
.pp-lv-prog{margin:6px 0 2px;font:700 12px SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;letter-spacing:.08em;text-transform:uppercase;color:#3F6B3A}
.pp-lv-res{margin-top:12px}.pp-lv-res:empty{display:none}
.pp-lv-res.no{background:#CFDAD5;border:1px solid #3B2F5C;border-radius:0;padding:10px 14px;font-size:15px}.pp-lv-res.no p{margin:0}
.pp-lv-res.ok{text-align:center}.pp-lv-res.ok h3{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size:28px;font-weight:600;margin:10px 0 6px}.pp-lv-res.ok p{margin:0 0 8px;font-size:15.5px;line-height:1.5}
.pp-lv-stamp{width:132px;margin:0 auto;animation:ppStamp .7s cubic-bezier(.2,1.4,.4,1) both;transform:rotate(var(--rot,-3deg))}
.pp-lv-stamp img{display:block;width:100%;height:auto;filter:drop-shadow(0 6px 14px rgba(17,26,31,.3))}
@keyframes ppStamp{0%{transform:scale(2.2) rotate(-20deg);opacity:0}100%{transform:scale(1) rotate(var(--rot,-3deg));opacity:1}}
.maplibregl-marker.pp-me{z-index:3}.maplibregl-marker.pp-pinm{z-index:1}.maplibregl-marker.pp-pinm.near,.maplibregl-marker.pp-pinm.sel{z-index:2}.pp-me{width:22px;height:22px}
.pp-me i{position:absolute;inset:0;border-radius:50%;background:#3F6B3A;border:3px solid #FFFFFF;box-shadow:0 1px 6px rgba(0,0,0,.35)}
.pp-me::before{content:"";position:absolute;inset:-12px;border-radius:50%;background:#3F6B3A;opacity:.35;animation:ppPulse 1.8s ease-out infinite}
@keyframes ppPulse{0%{transform:scale(.4);opacity:.5}100%{transform:scale(1.6);opacity:0}}
.pp-pinm{width:30px;height:37px;padding:0;border:0;background:transparent;cursor:pointer;filter:drop-shadow(0 2px 4px rgba(0,0,0,.35));transition:width .2s,height .2s}
.pp-pinm.near,.pp-pinm.sel{width:42px;height:52px}.pp-pinm.sel{outline:3px solid #3B2F5C;outline-offset:2px}
.pp-pinm.on::after{content:"\\2713";position:absolute;top:-6px;inset-inline-end:-6px;width:18px;height:18px;border-radius:50%;background:#3F6B3A;color:#FFFFFF;font:700 11px/18px Archivo,SB Fallback,system-ui,sans-serif;text-align:center}
.pp-pinm img{display:block;width:100%;height:100%;object-fit:contain;filter:grayscale(1) contrast(.8)}.pp-pinm.on img{filter:none}
@media(prefers-reduced-motion:reduce){.pp-me::before,.pp-lv-stamp{animation:none}}
@media(min-width:900px){.pp-live{inset:24px;border-radius:0;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.45)}}
@media(max-width:600px){.pp-app{margin-top:-28px}.pp-panel{padding:16px}.pp-panel h2{font-size:26px}}
@media(prefers-reduced-motion:reduce){.pp-art img{transition:none}}
`;

/* ---------- "Stamp here" lines ---------- */
function productLine(c) {
  const lead = c.kind === 'true' ? `This piece is drawn from ${esc(c.name)}.` : `Hunt this piece at ${esc(c.name)}.`;
  return `<p class="pp-here"><a href="/passport/"><b>The Sahra Passport</b>${lead} Collect its stamp there for AED ${C.stamp} store credit. <span>How it works</span></a></p>`;
}
function placeLine(c) {
  const lead = c.kind === 'true' ? `${esc(c.name)} is a checkpoint in The Sahra Passport, and ${esc(the(c.piece))} is drawn from here.` : `${esc(c.name)} is a checkpoint in The Sahra Passport, where you hunt ${esc(the(c.piece))}.`;
  return `<p class="pp-here"><a href="/passport/"><b>Stamp here</b>${lead} Collect the stamp for AED ${C.stamp} store credit. <span>How it works</span></a></p>`;
}
function inject(ROOT) {
  let n = 0;
  const put = (rel, html) => {
    const f = path.join(ROOT, rel);
    if (!fs.existsSync(f)) return;
    let s = fs.readFileSync(f, 'utf8');
    if (s.includes('class="pp-here"')) return;
    const style = `<style>${CSS.split('\n').filter(l => /^\.pp-here/.test(l)).join('')}</style>`;
    const at = s.indexOf('<div class="ss-next">') > -1 ? s.indexOf('<div class="ss-next">') : s.lastIndexOf('</main>');
    if (at < 0) return;
    s = s.slice(0, at) + style + html + '\n' + s.slice(at);
    fs.writeFileSync(f, s); n++;
  };
  PRODUCT.forEach(c => {
    (c.handles || []).forEach(h => put(`products/${h}/index.html`, productLine(c)));
    if (c.place) put(c.place.replace(/^\//, '') + 'index.html', placeLine(c));
  });
  return n;
}

module.exports = { body, CSS, inject };
