// Sahra & Beyond — Meta Conversions API relay
// -----------------------------------------------------------------------
// Receives events from /assets/meta-pixel.js and forwards them to Meta
// server-side. Browser events alone are lost to ad blockers, ITP and iOS —
// typically 20-40% of them. The server copy closes that gap.
//
// REQUIRED env vars in Vercel (Settings > Environment Variables):
//   META_PIXEL_ID    your pixel id, e.g. 1234567890123456
//   META_CAPI_TOKEN  Events Manager > Settings > Conversions API >
//                    Generate access token.  KEEP THIS SECRET. Never commit it.
// OPTIONAL:
//   META_TEST_EVENT_CODE  set while testing so events appear in the
//                         Events Manager "Test events" tab. REMOVE when live.
//
// Deduplication: event_id arrives from the browser and is passed through
// unchanged, so Meta collapses the browser and server copy into one event.
//
// Advanced matching (7 Dec 2026): user_data may carry em, ph, fn, ln, ct, country
// as SHA-256 hashes made in the browser; they are passed on beside fbp and fbc.
//
// 11 Dec 2026: every event also carries client_ip_address, client_user_agent, fbp, fbc (when there is a click id)
// and external_id (hashed visitor ID), with the browser's event_id. ?fbtest=TESTxxxx on a page sends that tab's
// events as Test events.

const crypto = require('crypto');

const API_VERSION = 'v21.0';

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

// Meta requires lowercase, trimmed, whitespace-stripped values before hashing.
function hashEmail(v) {
  if (!v) return null;
  return sha256(String(v).trim().toLowerCase());
}

// Phone numbers: digits only, country code included, no leading +.
function hashPhone(v) {
  if (!v) return null;
  const digits = String(v).replace(/[^0-9]/g, '');
  return digits ? sha256(digits) : null;
}

function readCookies(header) {
  const out = {};
  if (!header) return out;
  header.split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i < 0) return;
    const raw = part.slice(i + 1).trim();
    // a stray % in any cookie on .sahraandbeyond.ae must not lose the event (r191 review)
    try { out[part.slice(0, i).trim()] = decodeURIComponent(raw); } catch (e) { out[part.slice(0, i).trim()] = raw; }
  });
  return out;
}

function readBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  if (typeof req.body === 'string') {
    try { return Promise.resolve(JSON.parse(req.body)); } catch (e) { return Promise.resolve({}); }
  }
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); } catch (e) { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    return res.end(JSON.stringify({ error: 'Method not allowed' }));
  }

  const PIXEL_ID = process.env.META_PIXEL_ID;
  const TOKEN = process.env.META_CAPI_TOKEN;

  if (!PIXEL_ID || !TOKEN) {
    // Fail quietly with 204 so a missing env var never breaks the page.
    console.warn('[meta-capi] META_PIXEL_ID or META_CAPI_TOKEN not set — event dropped');
    res.statusCode = 204;
    return res.end();
  }

  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: 'Bad body' }));
  }

  const eventName = body.event_name;
  if (!eventName) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: 'Missing event_name' }));
  }

  const cookies = readCookies(req.headers.cookie);
  const sourceUrl = body.event_source_url || '';

  // _fbc is the click id. If the cookie is missing but fbclid is on the URL,
  // rebuild it — this is the single biggest source of lost ad attribution.
  let fbc = (typeof cookies._fbc === 'string' && /^fb\.\d\.\d{10,13}\.[A-Za-z0-9_-]+$/.test(cookies._fbc)) ? cookies._fbc : null;
  if (!fbc && typeof body.fbc === 'string' && /^fb\.\d\.\d{10,13}\.[A-Za-z0-9_-]+$/.test(body.fbc)) fbc = body.fbc;   // the page's copy of the cookie
  if (!fbc && sourceUrl.indexOf('fbclid=') > -1) {
    try {
      const fbclid = new URL(sourceUrl).searchParams.get('fbclid');
      if (fbclid) fbc = `fb.1.${Date.now()}.${fbclid}`;
    } catch (e) { /* malformed url, skip */ }
  }

  // 11 Dec 2026 (Faheem: "send IP, user agent, fbp/fbc, external_id and the matching event_id on every server event").
  // The shopper's IP: Vercel's own header first (it cannot be set by the caller), then the usual proxy headers.
  const hdr = (k) => String(req.headers[k] || '').split(',')[0].trim();
  const clientIp = hdr('x-vercel-forwarded-for') || hdr('x-real-ip') || hdr('x-forwarded-for') || undefined;   // never the socket address: that is Vercel's, not the shopper's

  // fbp/fbc: the cookies this request carries, else the copies the page read (meta-pixel.js now writes both before
  // the first event, on .sahraandbeyond.ae). Only Meta's own format passes.
  const FB_RE = /^fb\.\d\.\d{10,13}\.[A-Za-z0-9_-]+$/;
  const fbp = [cookies._fbp, body.fbp].find((v) => typeof v === 'string' && FB_RE.test(v)) || null;

  // external_id: the SHA-256 of the random visitor ID (cookie sb_vid) that the page also gave the browser pixel,
  // so the two copies carry the same value. Made here from the cookie if the page could not hash it.
  // The cookie wins (it is what the pixel hashed); the page's hash only when the cookie did not come with the request.
  let externalId = null;
  if (cookies.sb_vid && /^[a-f0-9-]{16,40}$/.test(cookies.sb_vid)) externalId = sha256(cookies.sb_vid);
  else if (typeof body.external_id === 'string' && /^[a-f0-9]{64}$/.test(body.external_id)) externalId = body.external_id;

  const incomingUser = body.user_data || {};
  const userData = {
    client_user_agent: req.headers['user-agent'],
    client_ip_address: clientIp
  };
  if (fbp) userData.fbp = fbp;
  if (fbc) userData.fbc = fbc;
  if (externalId) userData.external_id = [externalId];

  // 7 Dec 2026, manual advanced matching: /assets/meta-pixel.js (sbMatch) sends SHA-256 hashes it made in the
  // shopper's browser, in Meta's field names. Only 64-character lowercase hex passes, so nothing plain can slip
  // through here; anything else is dropped.
  ['em', 'ph', 'fn', 'ln', 'ct', 'country'].forEach((k) => {
    const v = incomingUser[k];
    if (typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)) userData[k] = [v];
  });

  // Plain email/phone, if a caller passes them, are hashed here (they win over a stored hash).
  const em = hashEmail(incomingUser.email);
  if (em) userData.em = [em];
  const ph = hashPhone(incomingUser.phone);
  if (ph) userData.ph = [ph];

  const event = {
    event_name: eventName,
    event_time: Math.floor(Date.now() / 1000),
    event_id: body.event_id,
    event_source_url: sourceUrl || undefined,
    action_source: 'website',
    user_data: userData,
    custom_data: body.custom_data || {}
  };

  const payload = { data: [event] };
  // A test code from the page (?fbtest=TEST12345 in meta-pixel.js) marks only that tab's events as test events;
  // the env var, if ever set, still marks every event.
  const pageTest = typeof body.test_event_code === 'string' && /^TEST[A-Z0-9]{2,16}$/.test(body.test_event_code) ? body.test_event_code : '';
  if (process.env.META_TEST_EVENT_CODE || pageTest) {
    payload.test_event_code = process.env.META_TEST_EVENT_CODE || pageTest;
  }
  // which matching keys went with this event (never the values); returned only to a test tab, for checking
  const sent = {
    event_id: !!event.event_id, client_ip_address: !!userData.client_ip_address, client_user_agent: !!userData.client_user_agent,
    fbp: !!userData.fbp, fbc: !!userData.fbc, external_id: !!userData.external_id, em: !!userData.em
  };

  try {
    const url = `https://graph.facebook.com/${API_VERSION}/${PIXEL_ID}/events?access_token=${encodeURIComponent(TOKEN)}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await r.json().catch(() => ({}));

    if (!r.ok) {
      // Log but return 204 — an ad-platform failure must never surface to a shopper.
      console.error('[meta-capi] Meta rejected event:', JSON.stringify(json));
      res.statusCode = 204;
      return res.end();
    }

    res.statusCode = 200;
    return res.end(JSON.stringify(Object.assign({ ok: true, events_received: json.events_received }, pageTest ? { sent } : {})));
  } catch (err) {
    console.error('[meta-capi] request failed:', err && err.message);
    res.statusCode = 204;
    return res.end();
  }
};
