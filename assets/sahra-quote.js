/* sahra-quote.js: the quote form on /corporate-gifts/ (r206, 28 Dec 2026) and /custom-t-shirts/ (r208).
   It writes the answers into a WhatsApp message or an email and opens the visitor's own app. Nothing is sent or stored here.
   Analytics gets one event, company_quote, with four fixed words (which page, how, what, a quantity band): never the company, the date
   or anything typed. The send controls are buttons and not links, because GA4 records the address of a clicked link, and
   that address holds the message. */
(function () {
  'use strict';
  var WA = 'https://wa.me/971585449946', MAIL = 'hello@sahraandbeyond.ae';
  var S = {
    en: { hi: 'Hello Sahra & Beyond, I would like a quote for a company order.', org: 'Company or team', need: 'What we need', qty: 'How many pieces', date: 'Needed by', why: 'What it is for', sub: 'Quote request',
      n: { stock: 'From stock', custom: 'Our own design', unsure: 'Not sure yet' }, m: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] },
    ar: { hi: 'مرحبًا صحراء وما بعدها، نرغب في الحصول على عرض سعر لطلب شركة.', org: 'الشركة أو الفريق', need: 'ما نحتاجه', qty: 'عدد القطع', date: 'مطلوب بحلول', why: 'المناسبة أو الغرض', sub: 'طلب عرض سعر',
      n: { stock: 'من المخزون', custom: 'تصميم خاص بنا', unsure: 'لم نقرر بعد' }, m: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'] }
  };
  function clean(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  /* Arabic-Indic and Persian digits become 0 to 9 */
  function digits(v) { return clean(v).replace(/[\u0660-\u0669]/g, function (c) { return c.charCodeAt(0) - 0x660; }).replace(/[\u06F0-\u06F9]/g, function (c) { return c.charCodeAt(0) - 0x6F0; }); }
  /* the number of pieces, or null when there is none */
  function count(v) { var m = /\d+/.exec(digits(v).replace(/(\d)[.,\u066C ](?=\d{3}(\D|$))/g, '$1')); return m ? parseInt(m[0], 10) : null; }
  function band(v) { var n = count(v); return n === null ? 'unknown' : n < 10 ? 'under 10' : n < 50 ? '10 to 49' : '50 or more'; }
  /* which single note shows under the number: '50', '10' or none */
  function note(need, v) { var n = count(v); return n === null ? '' : need === 'custom' ? (n < 50 ? '50' : '') : n < 10 ? '10' : ''; }
  function day(v, t) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(clean(v)); return m ? Number(m[3]) + ' ' + t.m[m[2] - 1] + ' ' + m[1] : ''; }
  function message(a, lang) {
    var t = S[lang === 'ar' ? 'ar' : 'en'], out = [t.hi, ''];
    [[t.org, clean(a.org)], [t.need, t.n[a.need] || t.n.unsure], [t.qty, digits(a.qty)], [t.date, day(a.date, t)], [t.why, clean(a.why)]].forEach(function (r) { if (r[1]) out.push(r[0] + ': ' + r[1]); });
    return out.join('\n');
  }
  function link(via, a, lang) {
    var t = S[lang === 'ar' ? 'ar' : 'en'], m = message(a, lang);
    return via === 'email' ? 'mailto:' + MAIL + '?subject=' + encodeURIComponent(t.sub + ': ' + clean(a.org)) + '&body=' + encodeURIComponent(m.replace(/\n/g, '\r\n')) : WA + '?text=' + encodeURIComponent(m);
  }
  /* which of the two pages: one of two fixed words, never the address itself */
  function pageOf(p) { return /\/custom-t-shirts(\/|$)/.test(String(p || '')) ? 'custom-t-shirts' : 'corporate-gifts'; }
  function event(via, a, p) { return { page: pageOf(p), via: via === 'email' ? 'email' : 'whatsapp', need: /^(stock|custom)$/.test(a.need) ? a.need : 'unsure', qty_band: band(a.qty), transport_type: 'beacon' }; }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { message: message, link: link, event: event, pageOf: pageOf, note: note, band: band }; return; }

  var form = document.getElementById('cgForm'); if (!form) return;
  var $ = function (id) { return document.getElementById(id); };
  var lang = /^ar/i.test(document.documentElement.lang || '') ? 'ar' : 'en', org = $('cgOrg'), err = $('cgErr');
  function answers() { var r = form.querySelector('input[name="cgNeed"]:checked'); return { org: org.value, need: r ? r.value : 'unsure', qty: $('cgQty').value, date: $('cgDate').value, why: $('cgFor').value }; }
  function notes() { var a = answers(), n = note(a.need, a.qty); $('cgN50').hidden = n !== '50'; $('cgN10').hidden = n !== '10'; }
  function bad(on) { err.hidden = !on; if (on) org.setAttribute('aria-invalid', 'true'); else org.removeAttribute('aria-invalid'); }
  form.addEventListener('input', function (e) { if (e.target === org && clean(org.value)) bad(false); notes(); });
  form.addEventListener('change', notes);
  form.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button[data-cg]'); if (!b) return;
    var a = answers(), via = b.getAttribute('data-cg');
    if (!clean(a.org)) { bad(true); org.focus(); return; }
    try { if (window.track) window.track('company_quote', event(via, a, location.pathname)); } catch (x) {}
    var url = link(via, a, lang);
    if (via === 'email') { location.href = url; return; }
    var w = window.open(url, '_blank'); if (w) { try { w.opener = null; } catch (x) {} } else location.href = url;   /* an app's own browser may refuse a new tab */
  });
  notes();
})();
