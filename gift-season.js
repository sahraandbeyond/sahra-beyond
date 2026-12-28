/* gift-season.js: every dated switch for the gift pages, in one place (28 Dec 2026, Faheem: "Out-of-date wording and gift
   page refresh"). Read by build.js, footer-guides.js and homepage-test.js; the bag (assets/sahra-cart.js) and the top bar
   (assets/sahra-welcome.js) carry the same instants. All times are UTC; the UAE is UTC+4.

     ORDER_BY   Wed 30 Dec 2026, 2 pm UAE     the New Year's Eve order-by line leaves /christmas-gifts/ and /gifts/
     CARD_SWAP  Thu 31 Dec 2026, 00:00 UAE    "a Christmas or New Year card" becomes "a card with your message"
     PAGE_END   Sat  2 Jan 2027, 00:00 UAE    /christmas-gifts/ (EN and AR) redirects 301 to /gifts/

   The first two also happen in the visitor's browser, to the second (data-sb-until and data-sb-from, assets/sahra-cart.js).
   .github/workflows/stage-switch.yml rebuilds and publishes just after each instant, so the page source matches.

   The redirect lives in vercel.json, which Vercel reads from the commit, before the build. So retire() writes it when the
   build runs anywhere but Vercel; a Vercel build only drops the page once the commit it is building holds the redirect. No
   deployment can therefore lose the page without having the redirect.

   Next November: refresh the page's copy and dates in build.js, set the new instants here, and delete the four
   /christmas-gifts redirects from vercel.json. */
'use strict';
const fs = require('fs'), path = require('path');
const ORDER_BY = '2026-12-30T10:00:00Z', CARD_SWAP = '2026-12-30T20:00:00Z', PAGE_END = '2027-01-01T20:00:00Z';
const past = t => Date.now() >= Date.parse(t);
const SLUG = 'christmas-gifts', URL = '/' + SLUG + '/';
const RULES = ['', '/ar'].flatMap(l => ['', '/'].map(s => ({ source: `${l}/${SLUG}${s}`, destination: `${l}/gifts/`, statusCode: 301 })));
const VJ = path.join(__dirname, 'vercel.json');
const readVJ = () => JSON.parse(fs.readFileSync(VJ, 'utf8'));
const redirected = () => { const r = readVJ().redirects || []; return RULES.every(x => r.some(y => y.source === x.source && y.destination === x.destination)); };
const pageLive = () => !past(PAGE_END) || (!!process.env.VERCEL && !redirected());
/* after PAGE_END: the redirect goes into vercel.json, and the built pages go */
function retire() {
  if (pageLive()) return false;
  if (!redirected()) {
    const v = readVJ();
    v.redirects = RULES.concat((v.redirects || []).filter(y => !RULES.some(x => x.source === y.source)));
    fs.writeFileSync(VJ, JSON.stringify(v, null, 2) + '\n');
  }
  ['', 'ar'].forEach(l => fs.rmSync(path.join(__dirname, l, SLUG), { recursive: true, force: true }));
  return true;
}
/* a list of [url, label, ...] links without the page once it redirects */
const links = list => pageLive() ? list : list.filter(x => x[0] !== URL);
module.exports = { ORDER_BY, CARD_SWAP, PAGE_END, past, URL, RULES, redirected, pageLive, retire, links };
