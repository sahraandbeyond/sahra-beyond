/* ==========================================================================
   account-page.js — My account (1 Dec 2026)
   ==========================================================================
   Faheem, 1 Dec 2026: "The site needs to have a customer login area where they can see their orders, their
   stamps, their info. They can sign in using Shopify info." He chose orders and tracking, stamps, store credit
   balance, name and addresses, reached from an account icon in the menu.
   - body(): the static frame of /account/. The live part is assets/sahra-account.js (its own English and Arabic
     strings), which talks to api/account.js and api/passport.js.
   - The page is noindex (a private page) but still mirrored to /ar/account/: it carries
     <meta name="sb-mirror" content="1">, which ar-mirror.js reads as "mirror it, keep it out of the sitemap".
   Checkpoints (for the stamp pictures) come from api/_passport-data.js, the same file the passport reads.
   ========================================================================== */
'use strict';
const D = require('./api/_passport-data.js');
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function body() {
  const data = { cap: D.CREDIT.cap, cp: D.CHECKPOINTS.map(c => ({ id: c.id, n: c.name, a: c.ar || '', i: c.art, g: c.gold || '', live: c.lat != null })) };
  return `
  <section class="loc-hero ac-hero" style="--hero-grad:linear-gradient(160deg,#111A1F 0%,#111A1F 100%)">
    <div class="grain"></div><div class="loc-hero-inner">
      <nav class="crumbs"><a href="/">Home</a> &rsaquo; <span>My account</span></nav>
      <h1>My account</h1>
      <p class="lede">Your orders, your passport stamps and your store credit, in one place.</p>
    </div>
  </section>
  <main class="ac-main">
    <div id="ac-app" class="ac-app" aria-live="polite">
      <div class="ac-panel"><p>Your account needs JavaScript. If this message stays, open this page in your phone's own browser.</p></div>
    </div>
  </main>
  <script type="application/json" id="ac-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
  <script src="/assets/sahra-account.js" defer></script>`;
}

const CSS = `
.ac-main{max-width:960px;margin:0 auto;padding:0 16px 48px}
.ac-app{margin:-38px auto 0;position:relative;z-index:2;display:flex;flex-direction:column;gap:22px}
.ac-panel,.ac-card{background:#E9ECE6;border:1px solid #BFC6C0;border-radius:0;padding:20px;color:#111A1F}
.ac-panel{max-width:620px;width:100%;margin:0 auto;box-shadow:0 18px 40px rgba(17,26,31,.14)}
.ac-panel h2,.ac-card h2,.ac-orders h2{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-weight:600;font-size:26px;line-height:1.1;margin:0 0 10px;color:#111A1F}
.ac-panel p,.ac-card p{margin:0 0 12px;font-size:16px;line-height:1.55}
.ac-tiles h2{font:500 11px SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;color:#3B2F5C;margin:0 0 8px}
.ac-card h3{font:500 11px SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.16em;color:#444F52;margin:18px 0 8px}
.ac-load{color:#444F52}
.ac-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:0 20px;border-radius:0;border:0;background:#111A1F;color:#E9ECE6;font:600 15px Archivo,SB Fallback,system-ui,sans-serif;cursor:pointer;text-decoration:none}
.ac-btn:hover{background:#3B2F5C}.ac-btn:focus-visible,.ac-link:focus-visible{outline:2px solid #3B2F5C;outline-offset:2px}
.ac-btn.ac-big{width:100%;min-height:56px;background:#C6D34A;color:#111A1F}.ac-btn.ac-big:hover{background:#B6C244}
.ac-btn.ac-ghost{background:transparent;color:#111A1F;border:1.5px solid #111A1F;min-height:42px;padding:0 14px;font-size:14px}.ac-btn.ac-ghost:hover{background:#111A1F;color:#E9ECE6}
.ac-row{display:flex;flex-wrap:wrap;gap:10px}
.ac-msg{margin:14px 0 0!important;padding:12px 14px;background:#CFDAD5;border:1px solid #3B2F5C;font-size:15px}
.ac-small{font-size:14px!important;color:#5A6568}
.ac-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px;background:#E9ECE6;border:1px solid #BFC6C0;padding:12px 16px;box-shadow:0 18px 40px rgba(17,26,31,.14)}
.ac-top p{margin:0;font-size:15px;color:#444F52;overflow-wrap:anywhere}.ac-top b{color:#111A1F;font-weight:600}
.ac-link{background:none;border:0;padding:8px 0;min-height:40px;color:#3B2F5C;font:600 14.5px Archivo,SB Fallback,system-ui,sans-serif;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.ac-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:16px}
.ac-num{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.02em;font-weight:400;font-size:34px!important;line-height:1.1!important;margin:0 0 8px!important;font-variant-numeric:lining-nums tabular-nums}
.ac-exp{list-style:none;margin:0;padding:0;border-top:1px solid #BFC6C0}
.ac-exp li{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid #BFC6C0;font-size:14.5px;color:#444F52;font-variant-numeric:lining-nums tabular-nums}.ac-exp b{color:#111A1F;font-weight:600}
.ac-stamps{list-style:none;margin:0 0 12px;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.ac-stamps img{display:block;width:56px;height:auto}
.ac-pass .ac-btn,.ac-credit .ac-btn{margin-top:4px}
.ac-olist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:14px}
.ac-order{background:#E9ECE6;border:1px solid #BFC6C0;padding:16px}
.ac-oh{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin-bottom:12px}
.ac-on{font-family:SB Display,SB Display Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;font-size:20px;font-variant-numeric:lining-nums tabular-nums}
.ac-od{font-size:14px;color:#5A6568}
.ac-chip{margin-inline-start:auto;padding:4px 10px;font:500 11px SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.12em;background:#CFDAD5;color:#111A1F;border:1px solid #BFC6C0}
.ac-chip.ac-ok{background:#3F6B3A;color:#FFFFFF;border-color:#3F6B3A}.ac-chip.ac-go{background:#3B2F5C;color:#E9ECE6;border-color:#3B2F5C}.ac-chip.ac-x{background:transparent;color:#A8321F;border-color:#A8321F}
.ac-lis{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.ac-li{display:flex;gap:12px;align-items:center}
.ac-li img,.ac-li-ph{width:56px;height:70px;object-fit:cover;flex:0 0 auto;background:#CFDAD5}
.ac-li-t{display:flex;flex-direction:column;gap:2px;font-size:14.5px;color:#444F52}.ac-li-t b{color:#111A1F;font-weight:600;font-size:15.5px}
.ac-of{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-top:14px;padding-top:12px;border-top:1px solid #BFC6C0}
.ac-tot{font-size:14.5px;color:#444F52}.ac-tot b{color:#111A1F;font-weight:600;font-variant-numeric:lining-nums tabular-nums}
.ac-acts{display:flex;flex-wrap:wrap;gap:8px}
.ac-me dl{margin:0}.ac-kv{display:grid;grid-template-columns:110px 1fr;gap:8px;padding:8px 0;border-bottom:1px solid #BFC6C0;font-size:15px}
.ac-kv dt{color:#5A6568}.ac-kv dd{margin:0;color:#111A1F;overflow-wrap:anywhere}
.ac-addr{list-style:none;margin:0 0 14px;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:10px}
.ac-addr li{padding:12px;border:1px solid #BFC6C0;font-size:14.5px;line-height:1.5;color:#111A1F}.ac-addr li.def{border-color:#111A1F}
.ac-lab{display:block;font:500 10.5px SB Label,SB Fallback,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.14em;color:#3B2F5C;margin-bottom:4px}
.ac-me .ac-small{margin:8px 0 0}
.ac-help{margin:4px 0 0;font-size:15px;color:#444F52}.ac-help a{color:#3B2F5C;font-weight:600}
@media(max-width:600px){.ac-app{margin-top:-28px}.ac-panel,.ac-card{padding:16px}.ac-num{font-size:30px!important}.ac-kv{grid-template-columns:88px 1fr}.ac-chip{margin-inline-start:0}}
`;

module.exports = { body, CSS };
