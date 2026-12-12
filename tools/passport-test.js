/* Server tests for the Sahra Passport (api/passport.js) against the in-memory Shopify (PASSPORT_MOCK=1).
   Run: node tools/passport-test.js   — no network, nothing leaves the machine. */
'use strict';
process.env.PASSPORT_MOCK = '1';
const path = require('path');
const H = require(path.join(__dirname, '..', 'api', 'passport.js'));
const D = require(path.join(__dirname, '..', 'api', '_passport-data.js'));
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } };

function call(body, session, at) {
  process.env.PASSPORT_NOW = at || '2026-11-30T08:00:00Z';
  if (body.fix && !body.fix2 && !body.noFix2) body.fix2 = { lat: body.fix.lat, lng: body.fix.lng, dt: 5 };
  return new Promise(resolve => {
    const req = { method: 'POST', body, headers: session ? { authorization: 'Bearer ' + session } : {} };
    const res = { code: 200, setHeader() {}, status(c) { this.code = c; return this; }, json(j) { resolve(Object.assign({ _code: this.code }, j)); }, end() { resolve({ _code: this.code }); } };
    H(req, res);
  });
}
const cp = id => D.CHECKPOINTS.find(c => c.id === id);
const at = (id, dLat = 0) => ({ lat: cp(id).lat + dLat, lng: cp(id).lng, acc: 20, speed: 0 });

(async () => {
  // sign-in
  let r = await call({ action: 'signin', token: 'bad' });
  ok(r._code === 401, 'bad token refused');
  r = await call({ action: 'signin', token: 'test-token-A', marketing: false });
  ok(r.ok && r.session && r.email === 'a@example.com', 'sign-in gives a session');
  const S = r.session;
  ok(H._test.MOCKSHOP.rec('gid://shopify/Customer/A').consent === null, 'no marketing consent unless ticked');
  r = await call({ action: 'signin', token: 'test-token-B', marketing: true });
  ok(H._test.MOCKSHOP.rec('gid://shopify/Customer/B').consent === 'SUBSCRIBED', 'ticked box subscribes');
  const SB = r.session;
  ok((await call({ action: 'state' }, S + 'x'))._code === 401, 'tampered session refused');

  // launch gate
  r = await call({ action: 'stamp', id: 'al-qudra', fix: at('al-qudra') }, S, '2026-11-28T19:59:00Z');
  ok(r.reason === 'not_open', 'closed before launch');

  // basic checks (09:00 UAE = 05:00Z on 30 Nov; use 10:00 UAE)
  const T = '2026-11-30T06:00:00Z';
  r = await call({ action: 'stamp', id: 'al-qudra', fix: Object.assign(at('al-qudra'), { acc: 150 }) }, S, T);
  ok(r.reason === 'accuracy', 'poor accuracy refused');
  r = await call({ action: 'stamp', id: 'al-qudra', fix: Object.assign(at('al-qudra'), { speed: 15 }) }, S, T);
  ok(r.reason === 'moving', 'driving speed refused');
  r = await call({ action: 'stamp', id: 'al-qudra', fix: at('al-qudra'), fix2: { lat: cp('al-qudra').lat + 0.001, lng: cp('al-qudra').lng, dt: 5 } }, S, T);
  ok(r.reason === 'moving', 'moving between two readings refused');
  r = await call({ action: 'stamp', id: 'al-qudra', fix: at('al-qudra', 0.01) }, S, T);
  ok(r.reason === 'far' && /km|m/.test(r.away), 'outside radius refused: ' + r.away);
  r = await call({ action: 'stamp', id: 'stall', fix: { lat: 25.67, lng: 55.74, acc: 10 } }, S, T);
  ok(r.reason === 'not_live', 'stall stamp removed (r193): an unknown stamp is refused');
  r = await call({ action: 'stamp', id: 'al-qudra', fix: at('al-qudra', 0.002) }, S, T);
  ok(r.ok && r.credit === 15 && !r.golden, 'valid stamp, AED 15');
  const tagsA = () => H._test.MOCKSHOP.rec('gid://shopify/Customer/A').tags;
  ok(tagsA().includes('passport-cr15-al-qudra-20261130') && tagsA().includes('passport-player'), 'credit tag written: ' + tagsA().join(','));
  r = await call({ action: 'stamp', id: 'al-qudra', fix: at('al-qudra') }, S, T);
  ok(r.reason === 'have', 'one stamp per checkpoint');

  // impossible journey: Liwa ~ 190 km from Al Qudra? use Khor Fakkan (≈ 150 km) vs Liwa (≈ 300 km)
  r = await call({ action: 'stamp', id: 'liwa', fix: at('liwa') }, S, '2026-11-30T06:20:00Z');
  ok(r.reason === 'journey', 'impossible journey refused');

  // opening hours: Ras Al Khor at 19:00 UAE in November
  r = await call({ action: 'stamp', id: 'ras-al-khor', fix: at('ras-al-khor') }, S, '2026-11-30T15:00:00Z');
  ok(r.reason === 'closed', 'Ras Al Khor closed after hours');

  // golden: Ras Al Khor at its sunset (~17:29 UAE = 13:29Z) is after 17:30? use sunrise instead
  const sun = H._test.sunFor(cp('ras-al-khor'), new Date('2026-12-05T08:00:00Z'));
  const sr = new Date(sun.sunrise.getTime() + 10 * 60000).toISOString();   /* 10 min after sunrise, inside 07:30? no: sunrise ~06:47 */
  r = await call({ action: 'stamp', id: 'ras-al-khor', fix: at('ras-al-khor') }, S, sr);
  ok(r.reason === 'closed', 'hours still apply at sunrise (opens 07:30): ' + r.reason + ' ' + sr);
  const ssKF = H._test.sunFor(cp('khor-fakkan'), new Date('2026-11-30T08:00:00Z')).sunset;
  r = await call({ action: 'stamp', id: 'khor-fakkan', fix: at('khor-fakkan') }, S, new Date(ssKF.getTime() + 20 * 60000).toISOString());
  ok(r.ok && r.golden && r.credit === 30, 'golden stamp at sunset, AED 30');

  // city starter
  r = await call({ action: 'stamp', id: 'city-sharjah', fix: at('city-sharjah') }, S, '2026-11-30T16:30:00Z');
  ok(r.ok && r.credit === 5, 'city starter AED 5');

  // night bonus at Al Quaa (B), then a second night visit pays nothing
  const nq = H._test.sunFor(cp('al-quaa'), new Date('2026-11-30T08:00:00Z')).astroDusk;
  r = await call({ action: 'stamp', id: 'al-quaa', fix: at('al-quaa') }, SB, new Date(nq.getTime() + 30 * 60000).toISOString());
  ok(r.ok && r.night && r.credit === 20, 'Al Quaa at night: 15 + 5 = ' + r.credit);
  r = await call({ action: 'stamp', id: 'al-quaa', fix: at('al-quaa') }, SB, new Date(nq.getTime() + 24 * 3600e3 + 30 * 60000).toISOString());
  ok(r.reason === 'have', 'night bonus once only');

  // cap and Seven Emirates with a fresh player C, spaced 2 h apart
  r = await call({ action: 'signin', token: 'test-token-C' }); const SC = r.session;
  const plan = ['city-abudhabi', 'city-dubai', 'city-sharjah', 'ajman', 'uaq', 'al-hamra', 'al-aqah', 'dibba', 'mleiha', 'hatta', 'al-rafisah', 'wadi-naqab', 'jebel-jais'];
  let t0 = new Date('2026-12-01T05:30:00Z').getTime(), total = 0, sawSet = false, sawCap = false;
  for (const id of plan) {
    r = await call({ action: 'stamp', id, fix: at(id) }, SC, new Date(t0).toISOString());
    t0 += 3 * 3600e3; if (new Date(t0).getUTCHours() > 12) t0 += 16 * 3600e3;
    ok(r.ok, 'stamp ' + id + ' ' + (r.reason || ''));
    total += r.credit || 0; if (r.set7) sawSet = true; if (r.capped) sawCap = true;
  }
  ok(sawSet, 'Seven Emirates set awarded');
  ok(total === 150 && sawCap, 'monthly cap holds at AED 150 (got ' + total + ')');
  r = await call({ action: 'state' }, SC, new Date(t0).toISOString());
  ok(r.state.credit === 150 && r.state.set7, 'state shows cap and set');
  // next month the cap resets
  r = await call({ action: 'stamp', id: 'liwa', fix: at('liwa') }, SC, '2027-01-02T06:00:00Z');
  ok(r.ok && r.credit === 15 && r.state.credit === 15, 'new month, new cap');

  // owed tags survive a tag failure and are paid on the next call
  r = await call({ action: 'signin', token: 'test-token-D' }); const SD = r.session;
  process.env.PASSPORT_MOCK_TAGFAIL = '1';
  r = await call({ action: 'stamp', id: 'city-dubai', fix: at('city-dubai') }, SD, T);
  ok(r.ok && r.creditQueued === false, 'stamp kept when the tag write fails');
  delete process.env.PASSPORT_MOCK_TAGFAIL;
  await call({ action: 'state' }, SD, T);
  ok(H._test.MOCKSHOP.rec('gid://shopify/Customer/D').tags.includes('passport-cr5-city-dubai-20261130'), 'owed tag paid on next call');

  // a second reading is required, and it must be a few seconds apart
  r = await call({ action: 'stamp', id: 'city-abudhabi', fix: at('city-abudhabi'), noFix2: true }, SD, T);
  ok(r.reason === 'no_fix', 'two readings required');
  r = await call({ action: 'stamp', id: 'city-abudhabi', fix: at('city-abudhabi'), fix2: { lat: cp('city-abudhabi').lat + 0.05, lng: cp('city-abudhabi').lng, dt: 3600 } }, SD, T);
  ok(r.reason === 'no_fix', 'a reading an hour apart is refused');

  // an owed tag the Flow has already paid and removed is never added again
  const recD = H._test.MOCKSHOP.rec('gid://shopify/Customer/D');
  recD.tags = recD.tags.filter(x => !/^passport-cr/.test(x));          /* the Flow paid and removed it */
  const led = JSON.parse(recD.mf); led.o = [{ tag: 'passport-cr5-city-dubai-20261130', t: '2026-11-30T08:00:00Z' }]; recD.mf = JSON.stringify(led);
  await call({ action: 'state' }, SD, '2026-12-01T09:00:00Z');
  ok(!recD.tags.some(x => /^passport-cr/.test(x)), 'stale owed tag (over 20 h) not re-added');

  // two writes at once: the second one is refused as busy, never silently lost
  const before = recD.mf; recD.mf = before.replace('"v":1', '"v":1,"x":1');   /* someone else wrote in between */
  const saved = recD.mf;
  // simulate: load, then change underneath, then save
  const L = await (async () => { const d = H._test.MOCKSHOP.admin('query L', { id: 'gid://shopify/Customer/D' }); return d.customer.metafield.compareDigest; })();
  recD.mf = saved.replace('"x":1', '"x":2');
  const res2 = H._test.MOCKSHOP.admin('mutation S metafieldsSet', { m: [{ ownerId: 'gid://shopify/Customer/D', value: '{}', compareDigest: L }] });
  ok(res2.metafieldsSet.userErrors.length && /STALE/.test(res2.metafieldsSet.userErrors[0].code), 'stale write refused');

  // delete keeps only the paid record: a re-stamp shows the stamp but pays nothing
  r = await call({ action: 'delete' }, SD, '2026-12-02T08:00:00Z');
  const after = JSON.parse(recD.mf);
  ok(r.ok && Object.keys(after.s).length === 0 && after.paid.ids.includes('city-dubai') && !/"t":"20/.test(JSON.stringify(after.s)), 'delete clears the stamp record and keeps a paid list');
  r = await call({ action: 'stamp', id: 'city-dubai', fix: at('city-dubai') }, SD, '2026-12-03T08:00:00Z');
  ok(r.ok && r.credit === 0, 'after delete, a re-stamp earns no second credit');

  // no coordinates of the player anywhere in the stored ledger
  const stored = JSON.stringify([...H._test.MOCKSHOP.db.values()].map(x => x.mf));
  ok(!/"lat"|"lng"|acc/.test(stored), 'no location stored');

  console.log((fails ? 'FAILED ' : 'ok ') + (n - fails) + '/' + n + ' passport server checks');
  process.exit(fails ? 1 : 0);
})();
