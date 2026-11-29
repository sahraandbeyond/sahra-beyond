// The Sahra Passport: sign-in check, stamp check, stamp ledger and credit tags (29 Nov 2026)
// -----------------------------------------------------------------------------------------
// Faheem, 29 Nov 2026: build The Sahra Passport (claude/HANDOFF-Website-sahra-passport-29-Nov-2026.md).
//
// HOW IT WORKS
// 1. Sign-in is Shopify's own email-code login (Customer Account API, Headless channel, public
//    client with PKCE). The browser does the login and sends the short-lived Customer Account
//    access token here once. We ask Shopify who it belongs to, then hand back our own signed
//    session (HMAC, 30 days). The Shopify token is not kept.
// 2. "I'm here": the browser sends one or two location readings. Everything is checked here, on
//    the server: launch time, the checkpoint's radius, reported accuracy under 100 m, not moving at
//    driving speed, the checkpoint's opening hours, one stamp per checkpoint, no impossible
//    journeys, golden (30 min either side of the place's sunrise or sunset), the Al Quaa night
//    bonus, the Seven Emirates set and the AED 150 monthly cap.
// 3. The ledger lives on the Shopify customer as a JSON metafield (passport.ledger). No database.
// 4. Credit: a valid stamp adds a customer tag passport-cr<amount>-<checkpoint>-<yyyymmdd>. The
//    Shopify Flow "Passport: credit on tag" waits a day, checks the tag is still there (so a stamp
//    found fake can be cancelled by removing the tag), issues the store credit (60 days, notify)
//    and removes the tag. If a tag write fails, the ledger keeps it in `o` (owed) and the next call
//    retries it, so a stamp is never recorded without its credit.
//
// PRIVACY: the location readings are used for the check and dropped. They are never stored and never
// logged. The ledger holds which checkpoints were stamped and when, nothing else.
//
// ENV (Vercel, all already set for api/subscribe.js): SHOPIFY_STORE_DOMAIN, SHOPIFY_CLIENT_ID,
// SHOPIFY_CLIENT_SECRET (production only, so previews answer 'not_configured').
// Tests: PASSPORT_MOCK=1 swaps Shopify for an in-memory fake (see tools/passport-test.js).
'use strict';
const crypto = require('crypto');
const D = require('./_passport-data.js');
const SUN = require('./_sun.js');

const API_VERSION = '2026-07';
const SHOP_ID = process.env.SHOPIFY_SHOP_ID || '78456422588';
const CA_API = `https://shopify.com/${SHOP_ID}/account/customer/api/${API_VERSION}/graphql`;
const MOCK = process.env.PASSPORT_MOCK === '1' && !process.env.VERCEL;   /* never on Vercel, whatever the env says */
const SESSION_DAYS = 14;
const OWED_MAX_MS = 20 * 3600e3;   /* an owed tag older than this is never re-added: the Flow may already have paid and removed it */
const NS = 'passport', KEY = 'ledger';

/* ---------- small helpers ---------- */
const now = () => (MOCK && process.env.PASSPORT_NOW ? new Date(process.env.PASSPORT_NOW) : new Date());
const uae = d => new Date(d.getTime() + D.TZ_OFFSET_MIN * 60000);          /* shift, then read UTC fields */
const ymd = d => uae(d).toISOString().slice(0, 10);
const monthKey = d => uae(d).toISOString().slice(0, 7);
const hhmm = d => uae(d).toISOString().slice(11, 16);
function km(aLat, aLng, bLat, bLng) {
  const R = 6371, r = Math.PI / 180, dLa = (bLat - aLat) * r, dLo = (bLng - aLng) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const byId = Object.fromEntries(D.CHECKPOINTS.map(c => [c.id, c]));

function inWindow(cp, t) {
  if (!cp.windows) return true;
  const u = uae(t), m = u.getUTCMonth() + 1, wd = u.getUTCDay(), day = u.toISOString().slice(0, 10), hm = hhmm(t);
  return cp.windows.some(w => (!w.months || w.months.includes(m)) && (!w.days || w.days.includes(wd)) &&
    (!w.dates || w.dates.includes(day)) && hm >= w.from && hm < w.to);
}
function sunFor(cp, t) {
  const noon = new Date(ymd(t) + 'T08:00:00Z');   /* 12:00 UAE that day */
  return SUN.times(noon, cp.lat, cp.lng);
}
function isGolden(cp, t) {
  const s = sunFor(cp, t), w = D.RULES.goldenMin * 60000;
  return [s.sunrise, s.sunset].some(x => x && Math.abs(t - x) <= w);
}
function isNight(cp, t) {
  const s = sunFor(cp, t);
  return !!(s.astroDusk && s.astroDawn) && (t >= s.astroDusk || t <= s.astroDawn);
}

/* ---------- session ---------- */
function secret() {
  const base = process.env.PASSPORT_SECRET || process.env.SHOPIFY_CLIENT_SECRET || (MOCK ? 'mock-secret' : '');
  return base ? crypto.createHmac('sha256', base).update('sahra-passport-v1').digest() : null;
}
const b64u = b => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
function signSession(cust) {
  const k = secret(); if (!k) return null;
  const body = b64u(JSON.stringify({ c: cust.id, e: cust.email, x: Date.now() + SESSION_DAYS * 864e5 }));
  return body + '.' + b64u(crypto.createHmac('sha256', k).update(body).digest());
}
function readSession(req) {
  const k = secret(); if (!k) return null;
  const m = /^Bearer\s+([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(req.headers.authorization || '');
  if (!m) return null;
  const want = b64u(crypto.createHmac('sha256', k).update(m[1]).digest());
  if (want.length !== m[2].length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(m[2]))) return null;
  let s; try { s = JSON.parse(Buffer.from(m[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString()); } catch (e) { return null; }
  if (!s || !s.c || !(s.x > Date.now())) return null;
  return { id: s.c, email: s.e };
}

/* ---------- Shopify: Admin API (same app and token exchange as api/subscribe.js) ---------- */
let cachedToken = null;
async function adminToken(domain) {
  if (process.env.SHOPIFY_ADMIN_TOKEN) return process.env.SHOPIFY_ADMIN_TOKEN;
  const id = process.env.SHOPIFY_CLIENT_ID, sec = process.env.SHOPIFY_CLIENT_SECRET;
  if (!id || !sec) return null;
  if (cachedToken && cachedToken.expiresAt - 300000 > Date.now()) return cachedToken.value;
  const r = await fetch(`https://${domain}/admin/oauth/access_token`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: id, client_secret: sec, grant_type: 'client_credentials' })
  });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || !b.access_token) throw new Error('token_http_' + r.status + (b && b.error ? ':' + b.error : ''));
  cachedToken = { value: b.access_token, expiresAt: Date.now() + (Number(b.expires_in) || 86399) * 1000 };
  return cachedToken.value;
}
async function admin(query, variables) {
  if (MOCK) return MOCKSHOP.admin(query, variables);
  const domain = process.env.SHOPIFY_STORE_DOMAIN;
  const token = domain && await adminToken(domain);
  if (!token) { const e = new Error('not_configured'); e.code = 'not_configured'; throw e; }
  const r = await fetch(`https://${domain}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
    body: JSON.stringify({ query, variables })
  });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('shopify_http_' + r.status);
  if (b.errors) throw new Error('shopify_graphql: ' + JSON.stringify(b.errors).slice(0, 300));
  return b.data;
}
const Q_LEDGER = `query L($id: ID!) { customer(id: $id) { id tags metafield(namespace: "${NS}", key: "${KEY}") { value compareDigest } } }`;
const M_SET = `mutation S($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { metafields { compareDigest } userErrors { field message code } } }`;
const M_DEL = `mutation D($m: [MetafieldIdentifierInput!]!) { metafieldsDelete(metafields: $m) { userErrors { field message } } }`;
const M_TAGS = `mutation T($id: ID!, $tags: [String!]!) { tagsAdd(id: $id, tags: $tags) { userErrors { field message } } }`;
const M_UNTAG = `mutation U($id: ID!, $tags: [String!]!) { tagsRemove(id: $id, tags: $tags) { userErrors { field message } } }`;
const M_CONSENT = `mutation C($input: CustomerEmailMarketingConsentUpdateInput!) { customerEmailMarketingConsentUpdate(input: $input) { userErrors { field message } } }`;

function emptyLedger() { return { v: 1, s: {}, n: null, set7: null, m: {}, last: null, o: [], paid: null }; }
/* The ledger is read and written with Shopify's compareDigest, so two calls at once (a double tap, two tabs) can never
   overwrite each other: the second write fails as 'busy' and the player simply taps again. */
async function loadLedger(cid) {
  const d = await admin(Q_LEDGER, { id: cid });
  if (!d || !d.customer) { const e = new Error('no_customer'); e.code = 'no_customer'; throw e; }
  const mf = d.customer.metafield;
  let l = null; try { l = mf ? JSON.parse(mf.value) : null; } catch (e) { l = null; }
  l = Object.assign(emptyLedger(), l || {});
  Object.defineProperty(l, '_digest', { value: mf ? mf.compareDigest : null, writable: true, enumerable: false });
  Object.defineProperty(l, '_tags', { value: d.customer.tags || [], writable: true, enumerable: false });
  return l;
}
async function saveLedger(cid, l) {
  const d = await admin(M_SET, { m: [{ ownerId: cid, namespace: NS, key: KEY, type: 'json', value: JSON.stringify(l), compareDigest: l._digest == null ? null : l._digest }] });
  const r = d && d.metafieldsSet, ue = r && r.userErrors;
  if (ue && ue.length) {
    if (ue.some(x => /STALE|digest/i.test((x.code || '') + ' ' + (x.message || '')))) { const e = new Error('busy'); e.code = 'busy'; throw e; }
    throw new Error('metafield: ' + JSON.stringify(ue).slice(0, 200));
  }
  const m = r && r.metafields && r.metafields[0]; if (m && m.compareDigest) l._digest = m.compareDigest;
}
/* Owed tags: written to the ledger together with the stamp, then added to the customer. Re-added only while they are
   not on the customer already and are under 20 hours old, so a tag the Flow has paid and removed is never added again. */
async function payOwed(cid, l, t) {
  const o = (l.o || []).map(x => typeof x === 'string' ? { tag: x, t: t.toISOString() } : x);
  if (!o.length) return true;
  const have = new Set(l._tags || []);
  const fresh = o.filter(x => (t - new Date(x.t)) < OWED_MAX_MS);
  if (fresh.length < o.length) console.error('[passport] dropped ' + (o.length - fresh.length) + ' owed tag(s) older than 20 h');
  const add = fresh.filter(x => !have.has(x.tag)).map(x => x.tag);
  try {
    if (add.length) {
      const d = await admin(M_TAGS, { id: cid, tags: add.concat(['passport-player']) });
      const ue = d && d.tagsAdd && d.tagsAdd.userErrors;
      if (ue && ue.length) throw new Error('tags: ' + JSON.stringify(ue).slice(0, 200));
      add.forEach(x => have.add(x)); l._tags = [...have];
    }
    l.o = []; await saveLedger(cid, l); return true;
  } catch (e) { console.error('[passport] owed tags kept for a retry:', String(e.message || e).slice(0, 200)); return false; }
}

/* ---------- Shopify: Customer Account API (who is signing in) ---------- */
async function whoIs(token) {
  if (MOCK) return MOCKSHOP.whoIs(token);
  const r = await fetch(CA_API, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify({ query: '{ customer { id emailAddress { emailAddress } } }' })
  });
  const b = await r.json().catch(() => ({}));
  const c = b && b.data && b.data.customer;
  if (!r.ok || !c || !c.id) return null;
  return { id: c.id, email: (c.emailAddress && c.emailAddress.emailAddress || '').toLowerCase() };
}

/* ---------- the public view of a ledger ---------- */
function view(l, t) {
  const mk = monthKey(t), used = l.m[mk] || 0;
  const stamps = {};
  Object.keys(l.s).forEach(id => { const x = l.s[id]; stamps[id] = { d: ymd(new Date(x.t)), g: !!x.g, cr: x.cr || 0 }; });
  return { stamps, night: !!l.n, set7: !!l.set7, month: mk, credit: used, cap: D.CREDIT.cap, open: t >= new Date(D.LAUNCH_AT), launch: D.LAUNCH_AT };
}

/* ---------- the stamp check ---------- */
function num(v) { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; }
function decide(l, cp, fix, fix2, t) {
  if (t < new Date(D.LAUNCH_AT)) return { ok: false, reason: 'not_open' };
  if (!cp || cp.lat == null) return { ok: false, reason: 'not_live' };
  const lat = num(fix && fix.lat), lng = num(fix && fix.lng), acc = num(fix && fix.acc);
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { ok: false, reason: 'no_fix' };
  if (acc == null || acc <= 0 || acc > D.RULES.maxAccuracyM) return { ok: false, reason: 'accuracy', acc: acc == null ? null : Math.round(acc) };
  const sp = num(fix.speed);
  if (sp != null && sp > D.RULES.maxSpeedMs) return { ok: false, reason: 'moving' };
  /* two readings a few seconds apart are required: the second one is how driving speed shows up */
  const la2 = num(fix2 && fix2.lat), lo2 = num(fix2 && fix2.lng), dt = num(fix2 && fix2.dt);
  if (la2 == null || lo2 == null || dt == null || dt < 2 || dt > 60) return { ok: false, reason: 'no_fix' };
  if (km(lat, lng, la2, lo2) * 1000 / dt > D.RULES.maxSpeedMs) return { ok: false, reason: 'moving' };
  const sp2 = num(fix2.speed); if (sp2 != null && sp2 > D.RULES.maxSpeedMs) return { ok: false, reason: 'moving' };
  const dist = km(lat, lng, cp.lat, cp.lng) * 1000;
  if (dist > cp.r) return { ok: false, reason: 'far', away: dist >= 1000 ? Math.round(dist / 100) / 10 + ' km' : Math.round(dist / 10) * 10 + ' m' };
  if (!inWindow(cp, t)) return { ok: false, reason: 'closed' };

  const have = !!l.s[cp.id];
  const nightBonus = !!cp.night && !l.n && isNight(cp, t);
  if (have && !nightBonus) return { ok: false, reason: 'have' };
  if (!have && l.last && l.last.id !== cp.id) {
    const prev = byId[l.last.id];
    if (prev && prev.lat != null && (t - new Date(l.last.t)) < D.RULES.journeyMin * 60000 && km(prev.lat, prev.lng, cp.lat, cp.lng) > D.RULES.journeyKm)
      return { ok: false, reason: 'journey' };
  }

  const mk = monthKey(t), date = ymd(t).replace(/-/g, '');
  let left = Math.max(0, D.CREDIT.cap - (l.m[mk] || 0));
  const pay = want => { const p = Math.min(want, left); left -= p; return p; };
  const tags = [], out = { ok: true, id: cp.id, golden: false, night: false, set7: false, credit: 0, capped: false };
  /* after 'delete my passport' a short record of what has already earned credit stays, so nothing is paid twice */
  const paid = l.paid || { ids: [], n: false, set7: false };
  if (!have) {
    const golden = (cp.kind === 'true' || cp.kind === 'assigned') && isGolden(cp, t);
    const want = cp.kind === 'city' ? D.CREDIT.city : cp.kind === 'stall' ? D.CREDIT.stall : golden ? D.CREDIT.golden : D.CREDIT.stamp;
    const p = paid.ids.includes(cp.id) ? 0 : pay(want); if (p < want && !paid.ids.includes(cp.id)) out.capped = true;
    l.s[cp.id] = { t: t.toISOString(), g: golden, cr: p };
    if (p) tags.push(`passport-cr${p}-${cp.id}-${date}`);
    out.golden = golden; out.credit += p;
    l.last = { id: cp.id, t: t.toISOString() };
  }
  if (nightBonus) {
    const p = paid.n ? 0 : pay(D.CREDIT.night); if (p < D.CREDIT.night && !paid.n) out.capped = true;
    l.n = { t: t.toISOString(), cr: p };
    if (p) tags.push(`passport-cr${p}-${cp.id}night-${date}`);
    out.night = true; out.credit += p;
  }
  if (!l.set7) {
    const em = new Set(Object.keys(l.s).map(id => byId[id] && byId[id].emirate).filter(Boolean));
    /* the set bonus waits until the whole AED 50 fits in the month, rather than being lost to the cap */
    if (D.EMIRATES.every(x => em.has(x)) && (paid.set7 || left >= D.CREDIT.set7)) {
      const p = paid.set7 ? 0 : pay(D.CREDIT.set7);
      l.set7 = { t: t.toISOString(), cr: p };
      if (p) tags.push(`passport-cr${p}-set7-${date}`);
      out.set7 = true; out.credit += p;
    }
  }
  l.m[mk] = (l.m[mk] || 0) + out.credit;
  l.o = (l.o || []).concat(tags.map(tag => ({ tag, t: t.toISOString() })));
  return out;
}

/* ---------- rate limit (per warm instance; a cheap brake, not a wall) ---------- */
const hits = new Map();
function limited(key, max, ms) {
  const t = Date.now(), a = (hits.get(key) || []).filter(x => t - x < ms); a.push(t); hits.set(key, a);
  if (hits.size > 5000) hits.clear();
  return a.length > max;
}

/* ---------- handler ---------- */
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.setHeader('Allow', 'POST'); return res.status(204).end(); }
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, reason: 'method' }); }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  const action = String(body.action || '');
  if (!secret()) return res.status(200).json({ ok: false, reason: 'not_configured' });
  const t = now();

  try {
    if (action === 'signin') {
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'ip';
      if (limited('in:' + ip, 20, 600000)) return res.status(429).json({ ok: false, reason: 'slow_down' });
      const token = String(body.token || '');
      if (!token || token.length > 4000) return res.status(400).json({ ok: false, reason: 'token' });
      const cust = await whoIs(token);
      if (!cust) return res.status(401).json({ ok: false, reason: 'signin_failed' });
      if (body.marketing === true && cust.email) {
        /* the separate, unticked box: playing never subscribes anyone on its own */
        try {
          await admin(M_CONSENT, { input: { customerId: cust.id, emailMarketingConsent: { marketingState: 'SUBSCRIBED', marketingOptInLevel: 'SINGLE_OPT_IN', consentUpdatedAt: t.toISOString() } } });
          await admin(M_TAGS, { id: cust.id, tags: ['site-signup', 'src-passport'] });
        } catch (e) { console.error('[passport] consent write failed:', String(e.message || e).slice(0, 200)); }
      }
      const l = await loadLedger(cust.id);
      await payOwed(cust.id, l, t);
      return res.status(200).json({ ok: true, session: signSession(cust), email: cust.email, state: view(l, t) });
    }

    const s = readSession(req);
    if (!s) return res.status(401).json({ ok: false, reason: 'signed_out' });

    if (action === 'state') {
      const l = await loadLedger(s.id);
      await payOwed(s.id, l, t);
      return res.status(200).json({ ok: true, email: s.email, state: view(l, t) });
    }

    if (action === 'stamp') {
      if (limited('st:' + s.id, 30, 600000)) return res.status(429).json({ ok: false, reason: 'slow_down' });
      const cp = byId[String(body.id || '')];
      const l = await loadLedger(s.id);
      const r = decide(l, cp, body.fix, body.fix2, t);
      if (!r.ok) return res.status(200).json(Object.assign({ state: view(l, t) }, r));
      await saveLedger(s.id, l);          /* ledger first: the stamp and its owed tags together */
      const paidOk = await payOwed(s.id, l, t);
      return res.status(200).json(Object.assign({ state: view(l, t), creditQueued: paidOk }, r));
    }

    if (action === 'delete') {
      /* The stamp record goes. What stays is the shortest record that stops credit being paid twice: which checkpoints
         have already been stamped, whether the night and set bonuses were used, this month's credit total, and any
         credit tag still waiting to be added. No dates of visits and nothing else. */
      const l = await loadLedger(s.id);
      const prev = l.paid || { ids: [], n: false, set7: false };
      const keep = Object.assign(emptyLedger(), {
        m: l.m, o: l.o || [],
        paid: { ids: [...new Set(prev.ids.concat(Object.keys(l.s)))], n: prev.n || !!l.n, set7: prev.set7 || !!l.set7 }
      });
      Object.defineProperty(keep, '_digest', { value: l._digest, writable: true, enumerable: false });
      await saveLedger(s.id, keep);
      try { await admin(M_UNTAG, { id: s.id, tags: ['passport-player'] }); } catch (e) { /* the tag is only a segment marker */ }
      return res.status(200).json({ ok: true, deleted: true });
    }

    return res.status(400).json({ ok: false, reason: 'action' });
  } catch (e) {
    const code = e && e.code;
    console.error('[passport] ' + action + ' failed:', String(e && e.message || e).slice(0, 200));
    return res.status(code === 'not_configured' || code === 'busy' ? 200 : 502).json({ ok: false, reason: code || 'server' });
  }
};

/* ---------- in-memory Shopify for tests (PASSPORT_MOCK=1 only) ---------- */
const MOCKSHOP = {
  db: new Map(),
  whoIs(token) { const m = /^test-token-(\w+)$/.exec(token); return m ? { id: 'gid://shopify/Customer/' + m[1], email: m[1].toLowerCase() + '@example.com' } : null; },
  rec(id) { if (!this.db.has(id)) this.db.set(id, { tags: [], mf: null, consent: null }); return this.db.get(id); },
  admin(q, v) {
    const dg = x => require('crypto').createHash('sha1').update(String(x)).digest('hex');
    if (/query L/.test(q)) { const r = this.rec(v.id); return { customer: { id: v.id, tags: r.tags, metafield: r.mf ? { value: r.mf, compareDigest: dg(r.mf) } : null } }; }
    if (/metafieldsSet/.test(q)) { const r = this.rec(v.m[0].ownerId), want = v.m[0].compareDigest; if (want !== undefined && (want === null ? r.mf != null : (r.mf == null || dg(r.mf) !== want))) return { metafieldsSet: { metafields: [], userErrors: [{ field: ['compareDigest'], message: 'stale', code: 'STALE_OBJECT' }] } }; r.mf = v.m[0].value; return { metafieldsSet: { metafields: [{ compareDigest: dg(r.mf) }], userErrors: [] } }; }
    if (/metafieldsDelete/.test(q)) { this.rec(v.m[0].ownerId).mf = null; return { metafieldsDelete: { userErrors: [] } }; }
    if (/tagsAdd/.test(q)) { if (process.env.PASSPORT_MOCK_TAGFAIL === '1') throw new Error('mock_tag_fail'); const r = this.rec(v.id); v.tags.forEach(x => { if (!r.tags.includes(x)) r.tags.push(x); }); return { tagsAdd: { userErrors: [] } }; }
    if (/tagsRemove/.test(q)) { const r = this.rec(v.id); r.tags = r.tags.filter(x => !v.tags.includes(x)); return { tagsRemove: { userErrors: [] } }; }
    if (/ConsentUpdate/.test(q)) { this.rec(v.input.customerId).consent = v.input.emailMarketingConsent.marketingState; return { customerEmailMarketingConsentUpdate: { userErrors: [] } }; }
    throw new Error('mock: unknown query');
  }
};
module.exports._test = { decide, emptyLedger, inWindow, isGolden, isNight, sunFor, MOCKSHOP, byId, ymd, view };
