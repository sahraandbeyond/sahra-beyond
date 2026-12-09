/* Exercise api/subscribe.js against a stubbed Shopify: no network, no store writes.
   Run with `node subscribe-test.js`. Covers the client-credentials exchange, the
   legacy static-token path, shop_not_permitted, a mid-flight 401 retry, and that a
   warm container reuses one 24h token instead of exchanging per request. */
const path = require('path');
function freshHandler() { delete require.cache[require.resolve('./api/subscribe.js')]; return require('./api/subscribe.js'); }
function mkRes() {
  const r = { _s: 0, _j: null, headers: {} };
  r.setHeader = (k,v)=>{r.headers[k]=v;};
  r.status = (c)=>{r._s=c; return r;};
  r.json = (o)=>{r._j=o; return r;};
  r.end = ()=>r;
  return r;
}
const calls = [], vars = [];
function stub(plan) {
  global.fetch = async (url, opt) => {
    const body = opt && opt.body ? JSON.parse(opt.body) : {};
    if (String(url).includes('/admin/oauth/access_token')) {
      calls.push('TOKEN');
      const t = plan.token.shift();
      return { ok: t.ok, status: t.status, json: async () => t.body };
    }
    calls.push('GQL:' + (body.query||'').trim().split(/[\s(]/)[1]);
    vars.push(body.variables || {});
    const g = plan.gql.shift();
    return { ok: g.ok, status: g.status, json: async () => g.body };
  };
}
const OK_TOKEN = { ok:true, status:200, body:{ access_token:'shpat_TEST', scope:'write_customers', expires_in:86399 } };
const NO_CUST  = { ok:true, status:200, body:{ data:{ customers:{ edges:[] } } } };
const CREATED  = { ok:true, status:200, body:{ data:{ customerCreate:{ customer:{id:'gid://x/1'}, userErrors:[] } } } };
const UNAUTH   = { ok:false, status:401, body:{ errors:'Unauthorized' } };

async function run(name, env, plan, expect, email) {
  calls.length = 0;
  for (const k of ['SHOPIFY_STORE_DOMAIN','SHOPIFY_CLIENT_ID','SHOPIFY_CLIENT_SECRET','SHOPIFY_ADMIN_TOKEN']) delete process.env[k];
  Object.assign(process.env, env);
  stub(plan);
  const h = freshHandler();
  const res = mkRes();
  await h({ method:'POST', body:{ email: email || 'x@example.com', source:'welcome-bar' } }, res);
  const got = { stored: res._j.stored, reason: res._j.reason, code: res._j.code, calls: calls.join(' ') };
  const pass = Object.entries(expect).every(([k,v]) => String(got[k]) === String(v));
  console.log((pass?'PASS':'FAIL').padEnd(5), name.padEnd(34), JSON.stringify(got));
  if (!pass) { console.log('      expected', JSON.stringify(expect)); process.exitCode = 1; }
}

(async () => {
  await run('nothing configured', {}, {token:[],gql:[]},
    { stored:false, reason:'not_configured', code:'undefined', calls:'' });

  await run('domain only, no creds', {SHOPIFY_STORE_DOMAIN:'s.myshopify.com'}, {token:[],gql:[]},
    { stored:false, reason:'not_configured', calls:'' });

  await run('client credentials, new customer',
    {SHOPIFY_STORE_DOMAIN:'s.myshopify.com', SHOPIFY_CLIENT_ID:'id', SHOPIFY_CLIENT_SECRET:'sec'},
    {token:[OK_TOKEN], gql:[NO_CUST, CREATED]},
    { stored:true, calls:'TOKEN GQL:Find GQL:Create' });

  await run('legacy static token skips exchange',
    {SHOPIFY_STORE_DOMAIN:'s.myshopify.com', SHOPIFY_ADMIN_TOKEN:'shpat_legacy'},
    {token:[], gql:[NO_CUST, CREATED]},
    { stored:true, calls:'GQL:Find GQL:Create' });

  await run('shop_not_permitted -> auth_failed',
    {SHOPIFY_STORE_DOMAIN:'s.myshopify.com', SHOPIFY_CLIENT_ID:'id', SHOPIFY_CLIENT_SECRET:'sec'},
    {token:[{ok:false,status:401,body:{error:'shop_not_permitted'}}], gql:[]},
    { stored:false, reason:'auth_failed', code:'undefined', calls:'TOKEN' });

  await run('401 mid-flight retries once with fresh token',
    {SHOPIFY_STORE_DOMAIN:'s.myshopify.com', SHOPIFY_CLIENT_ID:'id', SHOPIFY_CLIENT_SECRET:'sec'},
    {token:[OK_TOKEN, OK_TOKEN], gql:[UNAUTH, NO_CUST, CREATED]},
    { stored:true, calls:'TOKEN GQL:Find TOKEN GQL:Find GQL:Create' });

  await run('bad email rejected before any call',
    {SHOPIFY_STORE_DOMAIN:'s.myshopify.com', SHOPIFY_CLIENT_ID:'id', SHOPIFY_CLIENT_SECRET:'sec'},
    {token:[], gql:[]}, { calls:'' }, 'not-an-email');

  /* the 24h token is cached in module scope - a warm container must not
     re-exchange on every request */
  calls.length = 0;
  for (const k of ['SHOPIFY_ADMIN_TOKEN']) delete process.env[k];
  Object.assign(process.env, {SHOPIFY_STORE_DOMAIN:'s.myshopify.com', SHOPIFY_CLIENT_ID:'id', SHOPIFY_CLIENT_SECRET:'sec'});
  stub({ token:[OK_TOKEN], gql:[NO_CUST, CREATED, NO_CUST, CREATED] });
  const warm = freshHandler();
  const r1 = mkRes(), r2 = mkRes();
  await warm({ method:'POST', body:{ email:'a@example.com' } }, r1);
  await warm({ method:'POST', body:{ email:'b@example.com' } }, r2);
  const tokenCalls = calls.filter(c => c === 'TOKEN').length;
  const ok = tokenCalls === 1 && r1._j.stored && r2._j.stored;
  console.log((ok?'PASS':'FAIL').padEnd(5), 'warm container reuses one token'.padEnd(34),
              JSON.stringify({ tokenExchanges: tokenCalls, both: !!(r1._j.stored && r2._j.stored) }));
  if (!ok) process.exitCode = 1;
  /* 13 Nov 2026: the welcome code. A first-time sign-up earns welcome-code and welcome-code-sent; a buyer, or someone who
     already had the code, earns neither; a sold-out size sign-up carries bis-<handle>-<size>. */
  async function tagsFor(name, found, body, expect) {
    calls.length = 0; vars.length = 0;
    for (const k of ['SHOPIFY_ADMIN_TOKEN','SHOPIFY_CLIENT_ID','SHOPIFY_CLIENT_SECRET']) delete process.env[k];
    Object.assign(process.env, {SHOPIFY_STORE_DOMAIN:'s.myshopify.com', SHOPIFY_ADMIN_TOKEN:'shpat_legacy'});
    const FOUND = found ? { ok:true, status:200, body:{ data:{ customers:{ edges:[{ node: found }] } } } } : NO_CUST;
    const CONSENTED = { ok:true, status:200, body:{ data:{ customerEmailMarketingConsentUpdate:{ customer:{id:'gid://x/2'}, userErrors:[] } } } };
    const TAGGED = { ok:true, status:200, body:{ data:{ tagsAdd:{ userErrors:[] } } } };
    stub({ token:[], gql: found ? [FOUND, CONSENTED, TAGGED] : [FOUND, CREATED] });
    const res = mkRes();
    await freshHandler()({ method:'POST', body }, res);
    const v = vars[vars.length - 1] || {};
    const tags = (v.tags || (v.input && v.input.tags) || []).join(',');
    const got = { welcome: res._j.welcome, tags };
    const pass = String(got.welcome) === String(expect.welcome) && expect.has.every(t => tags.split(',').includes(t)) && (expect.not || []).every(t => !tags.split(',').includes(t));
    console.log((pass?'PASS':'FAIL').padEnd(5), name.padEnd(34), JSON.stringify(got));
    if (!pass) { console.log('      expected', JSON.stringify(expect)); process.exitCode = 1; }
  }
  await tagsFor('welcome: new customer', null, { email:'n@example.com', source:'sheet' },
    { welcome:true, has:['site-signup','src-sheet','welcome-code','welcome-code-sent'] });
  await tagsFor('welcome: no orders yet (abandoned)', { id:'gid://x/2', tags:[], numberOfOrders:'0' }, { email:'a@example.com', source:'pdp' },
    { welcome:true, has:['welcome-code','welcome-code-sent'] });
  await tagsFor('welcome: a buyer gets none', { id:'gid://x/2', tags:[], numberOfOrders:'2' }, { email:'b@example.com', source:'pdp' },
    { welcome:false, has:['site-signup'], not:['welcome-code','welcome-code-sent'] });
  await tagsFor('welcome: never twice (told: sent)', { id:'gid://x/2', tags:['welcome-code-sent'], numberOfOrders:'0' }, { email:'c@example.com', source:'sheet' },
    { welcome:'sent', has:['site-signup'], not:['welcome-code'] });
  await tagsFor('back in stock: piece and size', null, { email:'d@example.com', source:'bis', fields:{ piece:'al-quaa-galaxy-oversized', size:'M' } },
    { welcome:true, has:['src-bis','bis-al-quaa-galaxy-oversized-m','f-piece-al-quaa-galaxy-oversized','f-size-m'] });
  await tagsFor('back in stock: fit back soon', null, { email:'e@example.com', source:'bis', fields:{ piece:'ras-al-khor-hoodie-oversized' } },
    { welcome:true, has:['bis-ras-al-khor-hoodie-oversized'] });
  await tagsFor('back in stock: unknown piece ignored', null, { email:'f@example.com', source:'bis', fields:{ piece:'not-a-piece', size:'m' } },
    { welcome:true, has:['src-bis'], not:['bis-not-a-piece-m'] });
  /* a welcome tag that fails to write is a failed sign-up (no code email would go out), so the visitor is asked to retry */
  {
    calls.length = 0; vars.length = 0;
    Object.assign(process.env, {SHOPIFY_STORE_DOMAIN:'s.myshopify.com', SHOPIFY_ADMIN_TOKEN:'shpat_legacy'});
    const FOUND = { ok:true, status:200, body:{ data:{ customers:{ edges:[{ node:{ id:'gid://x/9', tags:[], numberOfOrders:'0' } }] } } } };
    const CONSENTED = { ok:true, status:200, body:{ data:{ customerEmailMarketingConsentUpdate:{ customer:{id:'gid://x/9'}, userErrors:[] } } } };
    const TAGFAIL = { ok:true, status:200, body:{ data:{ tagsAdd:{ userErrors:[{ field:'tags', message:'nope' }] } } } };
    stub({ token:[], gql:[FOUND, CONSENTED, TAGFAIL] });
    const res = mkRes(); await freshHandler()({ method:'POST', body:{ email:'g@example.com', source:'sheet' } }, res);
    const ok = res._j.stored === false;
    console.log((ok?'PASS':'FAIL').padEnd(5), 'welcome tag not written: not stored'.padEnd(34), JSON.stringify({ stored: res._j.stored }));
    if (!ok) process.exitCode = 1;
  }
  /* Shopify refusing numberOfOrders falls back to the plain search */
  {
    calls.length = 0; vars.length = 0;
    const GQLERR = { ok:true, status:200, body:{ errors:[{ message:"Field 'numberOfOrders' doesn't exist" }] } };
    stub({ token:[], gql:[GQLERR, NO_CUST, CREATED] });
    const res = mkRes(); await freshHandler()({ method:'POST', body:{ email:'h@example.com', source:'sheet' } }, res);
    const ok = res._j.stored === true && res._j.welcome === true;
    console.log((ok?'PASS':'FAIL').padEnd(5), 'numberOfOrders refused: fallback'.padEnd(34), JSON.stringify({ stored: res._j.stored, welcome: res._j.welcome, calls: calls.join(' ') }));
    if (!ok) process.exitCode = 1;
  }
  /* r187: WhatsApp opt-in */
  {
    const WAPHONE = { ok:true, status:200, body:{ data:{ customerUpdate:{ customer:{id:'gid://x/1'}, userErrors:[] } } } };
    const WACONS = { ok:true, status:200, body:{ data:{ customerWhatsAppMarketingConsentUpdate:{ customerPhoneNumber:{ phoneNumber:'+971501234567' }, userErrors:[] } } } };
    const WACONSBAD = { ok:true, status:200, body:{ data:{ customerWhatsAppMarketingConsentUpdate:{ customerPhoneNumber:null, userErrors:[{ field:['whatsAppMarketingConsent'], message:'nope' }] } } } };
    const WABAD = { ok:true, status:200, body:{ data:{ customerUpdate:{ customer:null, userErrors:[{ field:['phone'], message:'Phone has already been taken' }] } } } };
    const TAGOK = { ok:true, status:200, body:{ data:{ tagsAdd:{ userErrors:[] } } } };
    const found = (ph) => ({ ok:true, status:200, body:{ data:{ customers:{ edges:[{ node:{ id:'gid://x/7', tags:[], numberOfOrders:'2', defaultPhoneNumber: ph } }] } } } });
    const FOUNDB = found(null);
    const wa = async (name, body, gql, check) => {
      calls.length = 0; vars.length = 0;
      Object.assign(process.env, {SHOPIFY_STORE_DOMAIN:'s.myshopify.com', SHOPIFY_ADMIN_TOKEN:'shpat_legacy'});
      stub({ token:[], gql });
      const res = mkRes(); await freshHandler()(({ method:'POST', body }), res);
      /* r189: the calls looked up by name, so a new step does not shift every index */
      const at = (op, last) => { const ix = calls.map((x, i) => x === 'GQL:' + op ? i : -1).filter(i => i >= 0); const i = last ? ix[ix.length - 1] : ix[0]; return i === undefined ? {} : vars[i]; };
      const V = { create: at('Create'), tags1: at('AddTags'), phone: at('WaUpdate'), cons: at('WaConsent'), tagsLast: at('AddTags', true) };
      const r = check(res, calls.join(' '), V);
      console.log((r ? 'PASS' : 'FAIL').padEnd(5), name.padEnd(34), JSON.stringify({ code: res._s, j: res._j, calls: calls.join(' ') }).slice(0, 300));
      if (!r) process.exitCode = 1;
    };
    await wa('wa: sheet + phone, new customer', { email:'w1@example.com', source:'sheet', fields:{ wa_phone:'050 123 4567' } }, [NO_CUST, CREATED, WAPHONE, WACONS, TAGOK],
      (res, c, v) => res._j.stored === true && res._j.wa === true && /GQL:Create GQL:WaUpdate GQL:WaConsent GQL:AddTags/.test(c) && v.phone.input.phone === '+971501234567' && !v.phone.input.whatsAppMarketingConsent &&
        v.cons.input.whatsAppMarketingConsent.state === 'SUBSCRIBED' && v.cons.input.whatsAppMarketingConsent.optInLevel === 'SINGLE_OPT_IN' && !v.phone.input.tags && !v.create.input.tags.includes('whatsapp-optin') && v.tagsLast.tags.includes('whatsapp-optin') && v.tagsLast.tags.includes('wa-src-sheet') && v.create.input.emailMarketingConsent);
    await wa('wa: phone refused keeps email, no wa tag', { email:'w2@example.com', source:'sheet', fields:{ wa_phone:'+971501234567' } }, [NO_CUST, CREATED, WABAD],
      (res, c) => res._j.stored === true && res._j.wa === false && !/WaUpdate GQL:AddTags/.test(c));
    await wa('wa page: no email consent, no code', { email:'w3@example.com', source:'whatsapp', fields:{ wa_phone:'+447818795211', from:'order', lang:'ar' } }, [FOUNDB, TAGOK, WAPHONE, WACONS, TAGOK],
      (res, c, v) => res._j.stored === true && res._j.wa === true && res._j.welcome === false && !/GQL:Consent\b/.test(c) &&
        v.tags1.tags.includes('wa-signup') && !v.tags1.tags.includes('site-signup') && !v.tags1.tags.includes('lang-ar') && !v.tags1.tags.includes('welcome-code') &&
        v.tagsLast.tags.includes('wa-src-order') && v.tagsLast.tags.includes('wa-lang-ar'));
    await wa('wa page: new person, no email consent', { email:'w4@example.com', source:'whatsapp', fields:{ wa_phone:'0501234567' } }, [NO_CUST, CREATED, WAPHONE, WACONS, TAGOK],
      (res, c, v) => res._j.stored === true && !v.create.input.emailMarketingConsent && !v.create.input.tags.includes('welcome-code') && !v.create.input.tags.includes('site-signup'));
    await wa('wa page: bad phone is a 400', { email:'w5@example.com', source:'whatsapp', fields:{ wa_phone:'12345' } }, [],
      (res) => res._s === 400 && res._j.reason === 'phone');
    await wa('wa page: refused phone not stored', { email:'w6@example.com', source:'whatsapp', fields:{ wa_phone:'+971501234567' } }, [FOUNDB, TAGOK, WABAD],
      (res) => res._j.stored === false && res._j.reason === 'whatsapp');
    await wa('wa: never overwrites a different phone', { email:'w7@example.com', source:'whatsapp', fields:{ wa_phone:'+971501234567' } },
      [found({ phoneNumber:'+971509999999', whatsAppMarketingConsent:{ state:'NOT_SUBSCRIBED' } }), TAGOK],
      (res, c) => res._j.stored === false && !/WaUpdate/.test(c));
    await wa('wa: never re-subscribes a STOP', { email:'w8@example.com', source:'whatsapp', fields:{ wa_phone:'+971501234567' } },
      [found({ phoneNumber:'+971501234567', whatsAppMarketingConsent:{ state:'UNSUBSCRIBED' } }), TAGOK],
      (res, c) => res._j.stored === false && !/WaUpdate/.test(c));
    await wa('wa: same phone, consent written', { email:'w9@example.com', source:'sheet', fields:{ wa_phone:'+971 (0)50 123 4567' } },
      [found({ phoneNumber:'+971501234567', whatsAppMarketingConsent:{ state:'NOT_SUBSCRIBED' } }), { ok:true, status:200, body:{ data:{ customerEmailMarketingConsentUpdate:{ customer:{id:'gid://x/7'}, userErrors:[] } } } }, TAGOK, WACONS, TAGOK],
      (res, c, v) => res._j.wa === true && !/WaUpdate/.test(c) && v.cons.input.customerId === 'gid://x/7');   /* the phone is already on the record: consent only */
    await wa('wa: consent refused, no tag', { email:'c@example.com', source:'whatsapp', fields:{ wa_phone:'0501234567' } }, [NO_CUST, CREATED, WAPHONE, WACONSBAD],
      (res, c) => res._j.stored === false && res._j.reason === 'whatsapp' && !/WaConsent GQL:AddTags/.test(c));
    /* r188: the sources the /whatsapp/ page accepts */
    for (const [from, tag] of [['stall','wa-src-stall'],['email','wa-src-email'],['credit','wa-src-credit'],['order','wa-src-order'],['STALL','wa-src-stall'],['qr-hack','wa-src-page'],[undefined,'wa-src-page']]) {
      await wa('wa page: from=' + from, { email:'s@example.com', source:'whatsapp', fields: Object.assign({ wa_phone:'0501234567' }, from === undefined ? {} : { from }) }, [NO_CUST, CREATED, WAPHONE, WACONS, TAGOK],
        (res, c, v) => res._j.stored === true && res._j.wa === true && v.tagsLast.tags.includes(tag) && v.tagsLast.tags.filter(x => /^wa-src-/.test(x)).length === 1 && !v.create.input.tags.some(x => /^wa-src-/.test(x)));
    }
    /* a refused consent writes no source tag, stall included */
    await wa('wa page: stall, refused, no tag', { email:'s2@example.com', source:'whatsapp', fields:{ wa_phone:'0501234567', from:'stall' } }, [NO_CUST, CREATED, WABAD],
      (res, c) => res._j.stored === false && !/WaUpdate GQL:AddTags/.test(c));
    /* phone forms */
    const src = require('fs').readFileSync(require('path').join(__dirname, 'api/subscribe.js'), 'utf8');
    const cp = new Function(src.match(/function cleanPhone[\s\S]*?\n}\n/)[0] + ';return cleanPhone')();
    const cases = [['050 123 4567','+971501234567'],['501234567','+971501234567'],['+971 (0)50 123 4567','+971501234567'],['00971501234567','+971501234567'],['+00971501234567','+971501234567'],['٠٥٠١٢٣٤٥٦٧','+971501234567'],['+44 7818 795211','+447818795211'],['12345',null],['0412345678',null]];
    const bad = cases.filter(([i, o]) => cp(i) !== o);
    console.log((bad.length ? 'FAIL' : 'PASS').padEnd(5), 'wa: phone forms'.padEnd(34), JSON.stringify(bad));
    if (bad.length) process.exitCode = 1;
  }
})();
