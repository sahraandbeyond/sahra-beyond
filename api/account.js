// My account: the signed-in customer's orders, store credit and details (1 Dec 2026)
// -----------------------------------------------------------------------------------
// Faheem, 1 Dec 2026: "The site needs to have a customer login area where they can see their orders, their
// stamps, their info. They can sign in using Shopify info." He chose: orders and tracking, stamps, store credit
// balance, name and addresses; an account icon in the menu.
//
// HOW IT WORKS
// The browser signs in with Shopify's own email-code login (Customer Account API, the same public client and
// PKCE flow as The Sahra Passport) and sends its Customer Account access token here. We ask Shopify for that
// customer's own data with that token, so Shopify itself decides what can be read: one customer can never see
// another's orders. Nothing is stored and nothing is logged except a short error line without personal data.
// The stamps come from api/passport.js ('state'), not from here.
//
// The query names a few fields that may not exist in every API version (statusPageUrl, variantTitle, ...). If
// Shopify answers "Field 'x' doesn't exist", that field is dropped and the query is sent again, so one renamed
// field never blanks the whole page.
'use strict';

const API_VERSION = '2026-07';
const SHOP_ID = process.env.SHOPIFY_SHOP_ID || '78456422588';
const CA_API = `https://shopify.com/${SHOP_ID}/account/customer/api/${API_VERSION}/graphql`;
const MOCK = process.env.PASSPORT_MOCK === '1' && !process.env.VERCEL;

const QUERY = `query Account {
  customer {
    firstName lastName displayName
    emailAddress { emailAddress }
    phoneNumber { phoneNumber }
    defaultAddress { id city countryCode formatted(withName: true) }
    addresses(first: 6) { nodes { id formatted(withName: true) } }
    orders(first: 25, reverse: true) {
      nodes {
        id name processedAt cancelledAt financialStatus fulfillmentStatus statusPageUrl
        totalPrice { amount currencyCode }
        lineItems(first: 12) { nodes { title variantTitle quantity image { url altText } } }
        fulfillments(first: 6) { nodes { status latestShipmentStatus trackingInformation { number url company } } }
      }
    }
    storeCreditAccounts(first: 3) {
      nodes {
        balance { amount currencyCode }
        transactions(first: 60) { nodes { __typename createdAt amount { amount currencyCode }
          ... on StoreCreditAccountCreditTransaction { expiresAt remainingAmount { amount currencyCode } } } }
      }
    }
  }
}`;

/* remove one field (with its arguments and sub-selection) from a query, wherever it appears */
function dropField(q, name) {
  const re = new RegExp('\\b' + name + '\\b', 'g');
  let out = '', i = 0, m;
  while ((m = re.exec(q))) {
    const start = m.index;
    if (start < i) continue;
    let j = start + name.length;
    const skipWs = () => { while (j < q.length && /\s/.test(q[j])) j++; };
    skipWs();
    if (q[j] === '(') { let d = 0; for (; j < q.length; j++) { if (q[j] === '(') d++; else if (q[j] === ')' && --d === 0) { j++; break; } } skipWs(); }
    if (q[j] === '{') { let d = 0; for (; j < q.length; j++) { if (q[j] === '{') d++; else if (q[j] === '}' && --d === 0) { j++; break; } } }
    out += q.slice(i, start); i = j; re.lastIndex = j;
  }
  out += q.slice(i);
  /* a selection left empty by the drop is invalid GraphQL: drop it too, until none are left */
  let prev;
  do { prev = out; out = out.replace(/(\.\.\.\s*on\s+\w+|\b\w+(\([^)]*\))?)\s*\{\s*\}/g, ''); } while (out !== prev);
  return out;
}
/* "Field 'formatted' doesn't accept argument 'withName'": drop that argument */
function dropArg(q, field, arg) {
  return q.replace(new RegExp('\\b' + field + '\\s*\\(([^)]*)\\)', 'g'), (m, args) => {
    const rest = args.split(',').filter(x => !new RegExp('^\\s*' + arg + '\\s*:').test(x)).join(',').trim();
    return rest ? field + '(' + rest + ')' : field;
  });
}

async function ask(token, query) {
  const r = await fetch(CA_API, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: token }, body: JSON.stringify({ query }) });
  const b = await r.json().catch(() => ({}));
  return { status: r.status, body: b };
}

async function fetchAccount(token) {
  if (MOCK) return MOCK_DATA(token);
  let q = QUERY;
  for (let tries = 0; tries < 6; tries++) {
    const { status, body } = await ask(token, q);
    if (status === 401) return { auth: false };   /* 403 (a missing permission) is not a sign-out: it shows the error panel */
    const errs = (body && body.errors) || [];
    const missing = errs.map(e => /Field '(\w+)' doesn't exist/.exec(e.message || '')).filter(Boolean).map(m => m[1]);
    const badArg = errs.map(e => /Field '(\w+)' doesn't accept argument '(\w+)'/.exec(e.message || '')).filter(Boolean);
    if ((missing.length || badArg.length) && !(body.data && body.data.customer)) {
      missing.forEach(f => { q = dropField(q, f); }); badArg.forEach(m => { q = dropArg(q, m[1], m[2]); }); continue;
    }
    if (body && body.data && body.data.customer) {
      if (errs.length) console.error('[account] partial answer:', errs.map(e => String(e.message || '').slice(0, 120)).join(' | '));
      return { auth: true, c: body.data.customer, partial: errs.length > 0 };
    }
    if (errs.some(e => /unauthenticated|invalid.*token|token.*(expired|invalid)/i.test(e.message || ''))) return { auth: false };
    throw new Error('customer_api_' + status + (errs[0] ? ': ' + String(errs[0].message).slice(0, 160) : ''));
  }
  throw new Error('customer_api_fields');
}

/* ---------- the public view: only what the page shows ---------- */
const money = m => (m && m.amount != null ? { a: Number(m.amount), c: m.currencyCode || 'AED' } : null);
const nodes = x => (x && Array.isArray(x.nodes) ? x.nodes : []);
function view(c) {
  const def = c.defaultAddress && c.defaultAddress.id;
  const addresses = nodes(c.addresses).map(a => ({ lines: (a.formatted || []).filter(Boolean), def: a.id === def }));
  if (!addresses.length && c.defaultAddress) addresses.push({ lines: (c.defaultAddress.formatted || []).filter(Boolean), def: true });
  addresses.sort((x, y) => (y.def ? 1 : 0) - (x.def ? 1 : 0));
  const orders = nodes(c.orders).map(o => {
    const fl = nodes(o.fulfillments);
    const track = [];
    fl.forEach(f => (f.trackingInformation || []).forEach(t => { if (t && (t.url || t.number)) track.push({ url: t.url || '', number: t.number || '', company: t.company || '' }); }));
    const ship = fl.map(f => f.latestShipmentStatus).filter(Boolean);
    return {
      name: o.name, date: o.processedAt, cancelled: !!o.cancelledAt, pay: o.financialStatus || '', ful: o.fulfillmentStatus || '',
      ship: ship.includes('DELIVERED') && ship.every(s => s === 'DELIVERED') ? 'DELIVERED' : ship.includes('OUT_FOR_DELIVERY') ? 'OUT_FOR_DELIVERY' : ship.includes('IN_TRANSIT') ? 'IN_TRANSIT' : ship[0] || '',
      total: money(o.totalPrice), url: /^https:\/\//.test(o.statusPageUrl || '') ? o.statusPageUrl : '',
      items: nodes(o.lineItems).map(li => ({ t: li.title || '', v: li.variantTitle && li.variantTitle !== 'Default Title' ? li.variantTitle : '', q: li.quantity || 1,
        img: li.image && /^https:\/\//.test(li.image.url || '') ? li.image.url : '' })),
      track: track.filter(t => !t.url || /^https:\/\//.test(t.url))
    };
  });
  let credit = null;
  if (c.storeCreditAccounts) {
    const acc = nodes(c.storeCreditAccounts);
    const now = Date.now();
    const items = [];
    acc.forEach(a => nodes(a.transactions).forEach(t => {
      if (t.__typename !== 'StoreCreditAccountCreditTransaction') return;
      const rem = money(t.remainingAmount);
      if (!rem || rem.a <= 0) return;
      if (t.expiresAt && new Date(t.expiresAt).getTime() <= now) return;
      items.push({ rem: rem.a, c: rem.c, exp: t.expiresAt || null, added: t.createdAt });
    }));
    items.sort((x, y) => (x.exp ? new Date(x.exp) : Infinity) - (y.exp ? new Date(y.exp) : Infinity));
    const bal = acc.map(a => money(a.balance)).filter(Boolean);
    credit = { balance: bal.reduce((s, b) => s + b.a, 0), c: (bal[0] && bal[0].c) || 'AED', items };
  }
  return {
    name: [c.firstName, c.lastName].filter(Boolean).join(' ') || '', first: c.firstName || '', last: c.lastName || '',
    /* 7 Dec 2026: city and country of the default address, for Meta advanced matching (hashed in the browser, meta-pixel.js) */
    city: (c.defaultAddress && c.defaultAddress.city) || '', cc: (c.defaultAddress && c.defaultAddress.countryCode) || '',
    email: (c.emailAddress && c.emailAddress.emailAddress) || '', phone: (c.phoneNumber && c.phoneNumber.phoneNumber) || '',
    addresses, orders, credit
  };
}

/* ---------- rate limit (per warm instance) ---------- */
const hits = new Map();
function limited(key, max, ms) {
  const t = Date.now(), a = (hits.get(key) || []).filter(x => t - x < ms); a.push(t); hits.set(key, a);
  if (hits.size > 5000) hits.clear();
  return a.length > max;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.setHeader('Allow', 'POST'); return res.status(204).end(); }
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, reason: 'method' }); }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'ip';
  if (limited('ac:' + ip, 40, 600000)) return res.status(429).json({ ok: false, reason: 'slow_down' });
  const token = String(body.token || '');
  if (!token || token.length > 4000) return res.status(400).json({ ok: false, reason: 'token' });
  try {
    const r = await fetchAccount(token);
    if (!r.auth) return res.status(401).json({ ok: false, reason: 'signed_out' });
    return res.status(200).json({ ok: true, partial: !!r.partial, account: view(r.c) });
  } catch (e) {
    console.error('[account] failed:', String(e && e.message || e).slice(0, 200));
    return res.status(502).json({ ok: false, reason: 'server' });
  }
};

/* ---------- tests (PASSPORT_MOCK=1, never on Vercel) ---------- */
function MOCK_DATA(token) {
  const m = /^test-token-(\w+)$/.exec(token); if (!m) return { auth: false };
  const day = 864e5, now = Date.now(), iso = x => new Date(x).toISOString();
  const empty = m[1] === 'empty';
  return { auth: true, c: {
    firstName: empty ? null : 'Mariam', lastName: empty ? null : 'Al Hammadi', emailAddress: { emailAddress: m[1].toLowerCase() + '@example.com' },
    phoneNumber: empty ? null : { phoneNumber: '+971501234567' },
    defaultAddress: empty ? null : { id: 'a1', city: 'Dubai', countryCode: 'AE', formatted: ['Mariam Al Hammadi', 'Villa 12, Street 4', 'Al Barsha 2', 'Dubai', 'United Arab Emirates'] },
    addresses: { nodes: empty ? [] : [{ id: 'a1', formatted: ['Mariam Al Hammadi', 'Villa 12, Street 4', 'Al Barsha 2', 'Dubai', 'United Arab Emirates'] }, { id: 'a2', formatted: ['Mariam Al Hammadi', 'Office 1804, Tower B', 'Business Bay', 'Dubai', 'United Arab Emirates'] }] },
    orders: { nodes: empty ? [] : [
      { id: 'o3', name: '#1042', processedAt: iso(now - 2 * day), cancelledAt: null, financialStatus: 'PAID', fulfillmentStatus: 'UNFULFILLED', statusPageUrl: 'https://checkout.sahraandbeyond.ae/account/orders/3', totalPrice: { amount: '388.0', currencyCode: 'AED' },
        lineItems: { nodes: [{ title: 'Khor Fakkan Bay Tee', variantTitle: 'Relaxed / M', quantity: 1, image: null }, { title: 'Al Quaa Galaxy Tee', variantTitle: 'Oversized / L', quantity: 1, image: null }] }, fulfillments: { nodes: [] } },
      { id: 'o2', name: '#1031', processedAt: iso(now - 9 * day), cancelledAt: null, financialStatus: 'PAID', fulfillmentStatus: 'FULFILLED', statusPageUrl: 'https://checkout.sahraandbeyond.ae/account/orders/2', totalPrice: { amount: '199.0', currencyCode: 'AED' },
        lineItems: { nodes: [{ title: 'Empty Quarter Tee', variantTitle: 'Regular / M', quantity: 1, image: null }] },
        fulfillments: { nodes: [{ status: 'SUCCESS', latestShipmentStatus: 'IN_TRANSIT', trackingInformation: [{ number: 'JB123456789AE', url: 'https://example.com/track/JB123456789AE', company: 'Jeebly' }] }] } },
      { id: 'o1', name: '#1007', processedAt: iso(now - 40 * day), cancelledAt: null, financialStatus: 'PARTIALLY_REFUNDED', fulfillmentStatus: 'FULFILLED', statusPageUrl: '', totalPrice: { amount: '229.0', currencyCode: 'AED' },
        lineItems: { nodes: [{ title: 'Wadi Naqab Polo', variantTitle: 'L', quantity: 1, image: null }] },
        fulfillments: { nodes: [{ status: 'SUCCESS', latestShipmentStatus: 'DELIVERED', trackingInformation: [] }] } }
    ] },
    storeCreditAccounts: { nodes: empty ? [] : [{ balance: { amount: '45.0', currencyCode: 'AED' }, transactions: { nodes: [
      { __typename: 'StoreCreditAccountCreditTransaction', createdAt: iso(now - 3 * day), amount: { amount: '15.0', currencyCode: 'AED' }, expiresAt: iso(now + 57 * day), remainingAmount: { amount: '15.0', currencyCode: 'AED' } },
      { __typename: 'StoreCreditAccountCreditTransaction', createdAt: iso(now - 1 * day), amount: { amount: '30.0', currencyCode: 'AED' }, expiresAt: iso(now + 59 * day), remainingAmount: { amount: '30.0', currencyCode: 'AED' } },
      { __typename: 'StoreCreditAccountDebitTransaction', createdAt: iso(now - 20 * day), amount: { amount: '-10.0', currencyCode: 'AED' } }
    ] } }] }
  } };
}
module.exports._test = { dropField, dropArg, view, QUERY };
