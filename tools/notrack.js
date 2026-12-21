/* 18 Dec 2026: OpenAI Ads pixel (bzrcdn.openai.com) added to the block list. */
/* Test browsers never send analytics: every context blocks the tracking hosts. Require first in every Playwright script. */
const pw = require('playwright');
const BLOCK = /(google-analytics\.com|googletagmanager\.com|analytics\.google\.com|doubleclick\.net|connect\.facebook\.net|facebook\.com\/tr|analytics\.tiktok\.com|tiktok\.com\/i18n\/pixel|clarity\.ms|bzrcdn\.openai\.com|openai\.com\/(ads|v1\/events|pixel)|bat\.bing\.com|\/api\/meta-capi|hotjar|vercel-insights|\/_vercel\/insights|va\.vercel-scripts)/i;
const origLaunch = pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch = async (...a) => {
  const b = await origLaunch(...a);
  const origNew = b.newContext.bind(b);
  b.newContext = async (...c) => { const ctx = await origNew(...c); await ctx.route(BLOCK, r => r.abort()); return ctx; };
  const origPage = b.newPage.bind(b);
  b.newPage = async (...c) => { const ctx = await b.newContext(...c); return ctx.newPage(); };
  return b;
};
module.exports = {};
