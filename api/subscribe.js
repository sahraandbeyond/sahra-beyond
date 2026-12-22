// Sahra & Beyond — email capture -> Shopify customer with marketing consent
// -----------------------------------------------------------------------
// Replaces the Kit (ConvertKit) capture. Everything that takes an email on the
// site now posts here: every [data-waitlist] form and the place-guide packing list.
// 22 Oct 2026 (Faheem): the old first-order code is retired (expired in Shopify). This
// endpoint no longer hands out any code, and the 'welcome-50' tag is no longer written.
//
// Why server-side: the Storefront API has no way to subscribe someone to
// marketing without creating a password-backed account, so consent has to be
// written with the Admin API, and an admin token can never sit in the browser.
//
// REQUIRED env vars in Vercel (Settings > Environment Variables):
//   SHOPIFY_STORE_DOMAIN    tqcc1v-w4.myshopify.com     (no https://, no slash)
//                           NOT sahra-beyond.myshopify.com. 'sahra-beyond' is only the
//                           ADMIN URL handle (admin.shopify.com/store/sahra-beyond);
//                           shop { myshopifyDomain } returns tqcc1v-w4.myshopify.com,
//                           and the OAuth token endpoint matches on that exact subdomain
//                           - a mismatch returns shop_not_permitted.
//   SHOPIFY_CLIENT_ID       Client ID of the Dev Dashboard app
//   SHOPIFY_CLIENT_SECRET   Client secret of that app. KEEP SECRET, never commit.
// OPTIONAL:
//   SHOPIFY_ADMIN_TOKEN     Legacy path. A static Admin API token from an
//                           admin-created custom app. If set it is used as-is and
//                           no token exchange happens. Shopify no longer lets you
//                           CREATE these, so this only covers an existing one.
//
// Why a client id/secret and not a token (20 Sep 2026): Shopify has retired
// admin-created custom apps - Settings > Apps > App development now only offers
// the Dev Dashboard, and a Dev Dashboard app is not issued a permanent Admin API
// token at all. It gets a client id and secret, and the app exchanges those for
// an access token that expires after 24 hours (expires_in is always 86399).
// Pasting a token into an env var would therefore have worked for one day and
// then failed silently for good. getAccessToken() does the exchange and caches
// the result in module scope, so a warm function reuses one token for a day.
//
// NOTE: the client credentials grant only works when the app and the store are in
// the SAME Shopify organization. If the logs show `shop_not_permitted`, the store
// is not in the org the app was created under - see the Dev Dashboard's Stores
// list. That is a Shopify-side fix, not a code one.
//
// Consent recorded as SINGLE_OPT_IN with a server timestamp: the visitor typed
// their address and submitted it to join the list, which is the explicit,
// specific act UAE PDPL asks for. If you ever want a confirmation step, switch
// marketingState to PENDING and send a confirm email — CONFIRMED_OPT_IN here
// without that email would be a false record.
//
// Fails soft on purpose: if the env vars are missing or Shopify errors, the
// response is still 200. `stored:false` in the payload is the signal that consent
// was NOT written (the site then says so and asks the visitor to try again) —
// watch it in the Vercel logs.

/* 2026-07 is the latest SUPPORTED version. 2026-10 exists but publicApiVersions
   reports it as the release candidate with supported:false - callable today, but
   unstable by definition and free to change under us. In an endpoint that fails
   soft, a version that breaks does not raise anything a customer or we would see:
   it just returns stored:false and the address is gone. Pin to stable. */
const API_VERSION = '2026-07';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;

/* Tokens live 24h. Cache in module scope: Vercel reuses a warm container across
   invocations, so most requests spend no round trip getting one. Refreshed a
   little early so a token cannot expire mid-request. */
let cachedToken = null;   /* { value, expiresAt } */
const TOKEN_SKEW_MS = 5 * 60 * 1000;

async function getAccessToken(domain) {
  /* Legacy static token wins if present - nothing to exchange. */
  if (process.env.SHOPIFY_ADMIN_TOKEN) return process.env.SHOPIFY_ADMIN_TOKEN;

  const id = process.env.SHOPIFY_CLIENT_ID;
  const secret = process.env.SHOPIFY_CLIENT_SECRET;
  if (!id || !secret) return null;

  const now = Date.now();
  if (cachedToken && cachedToken.expiresAt - TOKEN_SKEW_MS > now) return cachedToken.value;

  const r = await fetch(`https://${domain}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: id, client_secret: secret, grant_type: 'client_credentials' })
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || !body.access_token) {
    /* body.error carries Shopify's reason, e.g. shop_not_permitted. Never log
       the secret, and there is no address in scope here to leak. */
    throw new Error('token_http_' + r.status + (body && body.error ? ':' + body.error : ''));
  }
  const ttlMs = (Number(body.expires_in) || 86399) * 1000;
  cachedToken = { value: body.access_token, expiresAt: now + ttlMs };
  return cachedToken.value;
}

function shopify(domain, token, query, variables) {
  return fetch(`https://${domain}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
    body: JSON.stringify({ query, variables })
  }).then(async (r) => {
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('shopify_http_' + r.status);
    if (body.errors) throw new Error('shopify_graphql: ' + JSON.stringify(body.errors).slice(0, 300));
    return body.data;
  });
}

const FIND = `query Find($q: String!) {
  customers(first: 1, query: $q) { edges { node { id tags numberOfOrders emailMarketingConsent { marketingState }
    defaultPhoneNumber { phoneNumber whatsAppMarketingConsent { state } } } } }
}`;

/* 13 Nov 2026: the same search without numberOfOrders, if Shopify ever refuses that field. The welcome code then
   goes by the welcome-code-sent tag alone, and the discount itself still only works for customers with no orders. */
const FIND_BASIC = `query Find($q: String!) {
  customers(first: 1, query: $q) { edges { node { id tags emailMarketingConsent { marketingState } } } }
}`;
const find = (domain, token, q) => shopify(domain, token, FIND, { q }).catch(err => {
  if (!/shopify_graphql/.test(err && err.message || '')) throw err;
  return shopify(domain, token, FIND_BASIC, { q });
});

const CREATE = `mutation Create($input: CustomerInput!) {
  customerCreate(input: $input) { customer { id } userErrors { field message } }
}`;

const CONSENT = `mutation Consent($input: CustomerEmailMarketingConsentUpdateInput!) {
  customerEmailMarketingConsentUpdate(input: $input) {
    customer { id } userErrors { field message }
  }
}`;

/* r187 (8 Dec 2026, Faheem: "Do all 4" ways to get more WhatsApp opt-ins): the phone and the WhatsApp consent go on the
   customer in one customerUpdate. No tags in this input: customerUpdate's tags REPLACE. */
const WA_UPDATE = `mutation WaUpdate($input: CustomerInput!) {
  customerUpdate(input: $input) { customer { id } userErrors { field message } }
}`;
/* r189 (9 Dec 2026, live test): Shopify refuses whatsAppMarketingConsent inside customerUpdate ("please use the
   customerWhatsAppMarketingConsentUpdate Mutation instead"), so the phone goes on with customerUpdate and the consent with
   its own mutation. */
const WA_CONSENT = `mutation WaConsent($input: CustomerWhatsAppMarketingConsentUpdateInput!) {
  customerWhatsAppMarketingConsentUpdate(input: $input) { customerPhoneNumber { phoneNumber } userErrors { field message } }
}`;
/* E.164 from what a visitor types: "+971 50 123 4567", "00971501234567", "0501234567" and "501234567" (a UAE mobile)
   all become +971501234567. Anything else must already carry its country code. */
function cleanPhone(v) {
  /* Arabic-Indic digits (Arabic keyboards) count as digits; "(0)" after a country code is dropped */
  let raw = String(v || '').trim().replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6F0)).replace(/\(0\)/g, '');
  const intl = /^(\+|00)/.test(raw);
  let d = raw.replace(/[^0-9]/g, '');
  if (intl) { d = d.replace(/^00/, ''); if (/^9710\d{9}$/.test(d)) d = '971' + d.slice(4); }
  else if (/^05\d{8}$/.test(d)) d = '971' + d.slice(1);
  else if (/^5\d{8}$/.test(d)) d = '971' + d;
  else return null;
  return /^[1-9]\d{7,14}$/.test(d) ? '+' + d : null;
}

const ADD_TAGS = `mutation AddTags($id: ID!, $tags: [String!]!) {
  tagsAdd(id: $id, tags: $tags) { userErrors { field message } }
}`;

/* Shopify's search syntax treats these as operators; an address containing one
   would otherwise silently match the wrong customer or nothing at all. */
function escapeQuery(v) { return String(v).replace(/(["\\:()])/g, '\\$1'); }

function cleanSource(v) {
  return String(v || 'site').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'site';
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') { res.setHeader('Allow', 'POST'); return res.status(204).end(); }
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, reason: 'method' }); }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};

  const email = String(body.email || '').trim().toLowerCase();
  const source = cleanSource(body.source);
  /* r187: WhatsApp opt-in. The welcome sheet sends it as an extra box (fields.wa_phone); the /whatsapp/ page (source
     'whatsapp') is a WhatsApp sign-up only: it names the customer by email but records NO email consent and earns no
     welcome code, because the visitor agreed to WhatsApp messages and nothing else. */
  const waOnly = source === 'whatsapp';
  const rawFields = body.fields && typeof body.fields === 'object' ? body.fields : {};
  const waPhone = rawFields.wa_phone ? cleanPhone(rawFields.wa_phone) : null;
  if (waOnly && !waPhone) return res.status(400).json({ ok: false, reason: 'phone' });

  if (!EMAIL_RE.test(email) || email.length > 254) {
    return res.status(400).json({ ok: false, reason: 'email' });
  }

  const domain = process.env.SHOPIFY_STORE_DOMAIN;
  const hasCreds = !!process.env.SHOPIFY_ADMIN_TOKEN ||
                   (!!process.env.SHOPIFY_CLIENT_ID && !!process.env.SHOPIFY_CLIENT_SECRET);
  if (!domain || !hasCreds) {
    console.error('[subscribe] not configured - need SHOPIFY_STORE_DOMAIN plus either ' +
                  'SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET or a legacy SHOPIFY_ADMIN_TOKEN. ' +
                  'Consent NOT stored.');
    return res.status(200).json({ ok: true, stored: false, reason: 'not_configured' });
  }

  /* Each list gets its own tag so a send aimed at one list never reaches the other. 22 Oct 2026: the
     'welcome-50' tag (the retired first-order offer) is no longer written. The early-access-* tag names
     stay, because Shopify segments already use them; those lists are now told the evening before a
     release opens, with no head start. */
  /* r187: a WhatsApp-only sign-up is not an email sign-up: it gets its own tags, never site-signup or lang-ar, so nothing
     keyed on those (welcome emails) reaches someone who gave no email consent. The whatsapp-optin tags are written only
     once Shopify has accepted the consent (addWhatsApp). */
  const tags = waOnly ? ['wa-signup', 'src-whatsapp'] : ['site-signup', 'src-' + source];
  /* r188 (9 Dec 2026, handoff "WhatsApp stall and email sources"): where a /whatsapp/ sign-up came from is a fixed list,
     so segments can rely on the tag names: the order and store-credit emails, the Marjan stall QR, the invite email.
     Anything else is counted as 'page'. */
  const WA_FROM = ['order', 'credit', 'stall', 'email'];
  const waFrom = String(rawFields.from || '').toLowerCase().trim();
  const waTags = ['whatsapp-optin', 'wa-src-' + (waOnly ? (WA_FROM.includes(waFrom) ? waFrom : 'page') : source)];
  if (source === 'trail') tags.push('early-access-trail');
  if (source === 'sahel') tags.push('early-access-sahel');
  /* 4 Oct 2026: optional fields (e.g. tee_size, short_size from /trail/) become tags such as
     f-tee_size-m. Keys and values are whitelisted and capped so nothing odd reaches Shopify. */
  const fields = rawFields;
  /* 23 Oct 2026: "Tell me when it opens" on the Sahel and Sahra Trail product pages sends the piece's handle, so the
     evening-before email can name the piece each person asked about (tag f-piece-<handle>). */
  const PIECES = ['khor-fakkan-bay-tee-regular', 'khor-fakkan-bay-tee-oversized', 'al-hamra-pearl-diver-tee-regular', 'al-hamra-pearl-diver-tee-oversized',
    'al-aqah-reef-tee-regular', 'al-aqah-reef-tee-oversized', 'shams-tee-regular', 'shams-tee-oversized', 'the-sahel-polo', 'barr-and-bahr-hoodie',
    'ras-al-khor-hoodie', 'sahra-trail-tee', 'sahra-trail-2-in-1-short', 'sahra-trail-kit',
    /* 31 Oct 2026: the Super Oversized tees and the Oversized hoodies (paused, back soon) */
    'khor-fakkan-bay-tee-super-oversized', 'al-hamra-pearl-diver-tee-super-oversized', 'al-aqah-reef-tee-super-oversized', 'shams-tee-super-oversized',
    'barr-and-bahr-hoodie-oversized', 'ras-al-khor-hoodie-oversized',
    /* 14 Nov 2026: the two new Oversized-only pieces */
    'al-qudra-lakes-tee-oversized', 'khor-fakkan-hoodie-oversized',
    /* 16 Dec 2026: the Liwa Falcon Hoodie */
    'liwa-falcon-hoodie-oversized',
    /* r201 (22 Dec 2026): the Al Hamra Pearl Diver Hoodie */
    'al-hamra-pearl-diver-hoodie-oversized',
    /* 13 Nov 2026: the Founding Edition pieces, for "Tell me when it's back" on a sold-out size */
    'al-quaa-galaxy-regular', 'al-quaa-galaxy-oversized', 'empty-quarter-regular', 'empty-quarter-oversized',
    'hajar-mountains-regular', 'hajar-mountains-oversized', 'sand-polo'];
  const SIZES = ['s', 'm', 'l', 'xl'];
  const ALLOWED = { tee_size: SIZES, short_size: SIZES, piece: PIECES, size: SIZES };
  Object.keys(ALLOWED).forEach(key => {
    const val = String(fields[key] || '').trim().toLowerCase();
    if (ALLOWED[key].includes(val)) tags.push('f-' + key + '-' + val);
  });
  /* 13 Nov 2026 (Faheem: "Tell me when it's back"): a sign-up on a sold-out size or a fit that is back soon carries one tag
     naming the piece and the size, bis-<handle>-<size>, so the back-in-stock email reaches exactly the people waiting for it.
     A fit that is back soon may come without a size: bis-<handle>. */
  const bisPiece = String(fields.piece || '').trim().toLowerCase(), bisSize = String(fields.size || '').trim().toLowerCase();
  if (source === 'bis' && PIECES.includes(bisPiece)) tags.push('bis-' + bisPiece + (SIZES.includes(bisSize) ? '-' + bisSize : ''));
  /* 8 Oct 2026: sign-ups from Arabic pages are tagged so a confirmation email can be sent in Arabic */
  if (String(fields.lang || '').toLowerCase() === 'ar') (waOnly ? waTags : tags).push(waOnly ? 'wa-lang-ar' : 'lang-ar');
  const consent = {
    marketingState: 'SUBSCRIBED',
    marketingOptInLevel: 'SINGLE_OPT_IN',
    consentUpdatedAt: new Date().toISOString()
  };

  /* 13 Nov 2026 (Faheem chose a welcome code: AED 50 off a first order over AED 199, valid 14 days). The code is one
     Shopify discount that only customers in the segment "tag welcome-code, no orders" can use, once each. Here the sign-up
     earns the two tags: welcome-code (Shopify Flow emails the code, sends a reminder on day 10 and removes this tag on
     day 14, which ends it) and welcome-code-sent (kept for good, so signing up again never starts a second 14 days).
     Someone who has ordered before gets neither: the code is for a first order. */
  const WELCOME = ['welcome-code', 'welcome-code-sent'];
  const earns = node => !node || (Number(node.numberOfOrders || 0) === 0 && !(node.tags || []).includes('welcome-code-sent'));
  /* what the visitor is told: true (the code is on its way), 'sent' (it went to this address before: a second sign-up,
     or a retry after a lost response), false (this address has ordered before) */
  const state = node => earns(node) ? true : (node && Number(node.numberOfOrders || 0) === 0 ? 'sent' : false);
  /* tags that carry the welcome code must be written, or no email goes out: a failure here is a failure to store */
  async function addTags(token, id, list, must) {
    const r = await shopify(domain, token, ADD_TAGS, { id, tags: list }).catch(e => { if (must) throw e; return null; });
    const errs = r && r.tagsAdd && r.tagsAdd.userErrors;
    if (must && errs && errs.length) throw new Error('tags: ' + errs[0].message);
  }

  /* One pass over Shopify with a given token. Pulled out of the handler so a 401
     - a token revoked or rotated before its 24h was up - can be retried once with
     a fresh one instead of silently dropping the address. */
  /* r187: the WhatsApp step. Never throws: the email sign-up has already been saved, so a phone Shopify refuses (taken by
     another customer, not a real number) only means wa:false in the reply, and the page says so. */
  async function addWhatsApp(token, id, node) {
    if (!waPhone || !id) return undefined;
    /* An existing customer: never overwrite a different phone already on the record, and never re-subscribe a number that
       replied STOP. The phone is not verified, so a form must not be able to change someone else's contact details or
       consent. (No phone data from the search, e.g. the fallback query: leave it alone too.) */
    if (node) {
      const ph = node.defaultPhoneNumber;
      if (ph === undefined) return false;
      if (ph && ph.phoneNumber && ph.phoneNumber !== waPhone) return false;
      if (ph && ph.whatsAppMarketingConsent && ph.whatsAppMarketingConsent.state === 'UNSUBSCRIBED') return false;
    }
    try {
      const has = node && node.defaultPhoneNumber && node.defaultPhoneNumber.phoneNumber === waPhone;
      if (!has) {
        const r = await shopify(domain, token, WA_UPDATE, { input: { id, phone: waPhone } });
        const errs = r && r.customerUpdate && r.customerUpdate.userErrors;
        if (errs && errs.length) { console.error('[subscribe] whatsapp phone not stored:', errs[0].field, errs[0].message); return false; }
      }
      const c = await shopify(domain, token, WA_CONSENT, { input: { customerId: id, whatsAppMarketingConsent: {
        state: 'SUBSCRIBED', optInLevel: 'SINGLE_OPT_IN', updatedAt: new Date().toISOString() } } });
      const cErrs = c && c.customerWhatsAppMarketingConsentUpdate && c.customerWhatsAppMarketingConsentUpdate.userErrors;
      if (cErrs && cErrs.length) { console.error('[subscribe] whatsapp consent not stored:', cErrs[0].field, cErrs[0].message); return false; }
      await addTags(token, id, waTags, false);
      return true;
    } catch (e) { console.error('[subscribe] whatsapp failed:', e && e.message); return false; }
  }

  async function store(token) {
    const found = await find(domain, token, `email:"${escapeQuery(email)}"`);
    const node = found && found.customers && found.customers.edges[0] && found.customers.edges[0].node;

    if (node) {
      /* Already a customer — most likely someone who has bought before. Update
         consent rather than creating a duplicate, and keep their existing tags
         (customerUpdate's `tags` REPLACES, tagsAdd appends). */
      if (!waOnly) {
        const up = await shopify(domain, token, CONSENT, {
          input: { customerId: node.id, emailMarketingConsent: consent }
        });
        const errs = up.customerEmailMarketingConsentUpdate.userErrors;
        if (errs && errs.length) throw new Error('consent: ' + errs[0].message);
      }
      const welcome = waOnly ? false : state(node);
      await addTags(token, node.id, welcome === true ? tags.concat(WELCOME) : tags, welcome === true);
      const wa = await addWhatsApp(token, node.id, node);
      if (waOnly && !wa) return res.status(200).json({ ok: true, stored: false, reason: 'whatsapp', wa });
      return res.status(200).json({ ok: true, stored: true, created: false, welcome, wa });
    }

    const made = await shopify(domain, token, CREATE, {
      input: waOnly ? { email: email, tags: tags } : { email: email, tags: tags.concat(WELCOME), emailMarketingConsent: consent }
    });
    const cErrs = made.customerCreate.userErrors;
    if (cErrs && cErrs.length) {
      /* A race, or an address Shopify holds in a state the search missed.
         Taken already is not a failure from the visitor's point of view. */
      const msg = cErrs[0].message || '';
      if (/taken|already/i.test(msg)) {
        /* 8 Oct 2026: the address exists but search missed it; still record which list they joined */
        const again = await find(domain, token, `email:"${escapeQuery(email)}"`).catch(() => null);
        const n = again && again.customers && again.customers.edges[0] && again.customers.edges[0].node;
        const w = n && !waOnly ? state(n) : false;
        if (n) await addTags(token, n.id, w === true ? tags.concat(WELCOME) : tags, w === true);
        const wa = n ? await addWhatsApp(token, n.id, n) : undefined;
        if (waOnly && !wa) return res.status(200).json({ ok: true, stored: false, reason: 'whatsapp', wa });
        return res.status(200).json({ ok: true, stored: !!n, created: false, welcome: w, wa });
      }
      throw new Error('create: ' + msg);
    }
    const wa = await addWhatsApp(token, made.customerCreate.customer && made.customerCreate.customer.id);
    if (waOnly && !wa) return res.status(200).json({ ok: true, stored: false, reason: 'whatsapp', wa });
    return res.status(200).json({ ok: true, stored: true, created: true, welcome: !waOnly, wa });
  }

  try {
    let token = await getAccessToken(domain);
    if (!token) throw new Error('no_token');
    try {
      return await store(token);
    } catch (err) {
      if (!/shopify_http_401/.test(err && err.message ? err.message : '')) throw err;
      cachedToken = null;                       /* force a fresh exchange */
      token = await getAccessToken(domain);
      if (!token) throw err;
      return await store(token);
    }
  } catch (err) {
    /* Never echo the address back into logs. */
    const msg = err && err.message ? err.message : String(err);
    console.error('[subscribe] failed:', msg, '- consent NOT stored');
    const reason = /^token_http_/.test(msg) ? 'auth_failed' : 'shopify_error';
    return res.status(200).json({ ok: true, stored: false, reason: reason });
  }
};
