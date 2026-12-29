/* Works out each sitemap page's last real change from the git history and writes content/lastmod.json (r207).
   Run once, on a full clone:  node tools/lastmod-history.js [--why out.json]
   It walks back through main and stops at the first version of the page whose own content differs (see lastmod.js). */
'use strict';
const cp = require('child_process'), fs = require('fs'), path = require('path'), L = require('../lastmod.js');
const ROOT = path.join(__dirname, '..'), git = (a, o) => cp.execFileSync('git', a, Object.assign({ cwd: ROOT, maxBuffer: 1 << 30 }, o));
const urls = [...fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8').matchAll(/<url><loc>([^<]+)/g)].map(m => m[1].slice(L.SITE.length));
const log = git(['log', '--first-parent', '--format=%H %cd', '--date=format-local:%Y-%m-%d', 'HEAD'], { encoding: 'utf8', env: Object.assign({}, process.env, { TZ: 'UTC' }) }).trim().split('\n').map(x => x.split(' '));
const last = urls.map(() => null), done = {}, why = {}; let left = urls.map((u, i) => i);
for (let k = 0; k < log.length && left.length; k++) {
  const ids = git(['cat-file', '--batch-check'], { encoding: 'utf8', input: left.map(i => log[k][0] + ':' + L.fileOf(urls[i])).join('\n') + '\n' }).trim().split('\n').map(x => / blob /.test(x) ? x.split(' ')[0] : '');
  const need = left.filter((i, n) => ids[n] && (!last[i] || last[i].id !== ids[n])), at = {}; left.forEach((i, n) => { at[i] = ids[n]; });
  const text = {}; if (need.length) { const b = git(['cat-file', '--batch'], { input: need.map(i => at[i]).join('\n') + '\n' }); let p = 0; need.forEach(i => { const e = b.indexOf(10, p), n = +b.slice(p, e).toString().split(' ')[2]; text[i] = b.slice(e + 1, e + 1 + n).toString('utf8'); p = e + n + 2; }); }
  left = left.filter(i => {
    const u = urls[i], c = text[i] && L.content(text[i], /\/products\//.test(u), false, L.isPlace(u));
    if (at[i] && !c) { last[i].date = log[k][1]; last[i].sha = log[k][0]; return true; }
    if (!c || (last[i] && L.sign(c) !== last[i].h)) {
      if (!last[i]) throw new Error('not in HEAD: ' + u);
      done[u] = { d: last[i].date, h: last[i].h };
      why[u] = { date: last[i].date, sha: last[i].sha.slice(0, 8), plus: c ? last[i].c.filter(x => !c.includes(x)) : ['new page'], minus: c ? c.filter(x => !last[i].c.includes(x)) : [] };
      return false;
    }
    last[i] = { id: at[i], h: L.sign(c), c, date: log[k][1], sha: log[k][0] }; return true;
  });
}
left.forEach(i => { done[urls[i]] = { d: last[i].date, h: last[i].h }; });
Object.keys(done).forEach(u => { done[u].h = L.signPage(ROOT, u); });   /* the code of the page as built now */
fs.writeFileSync(path.join(ROOT, L.STORE), '{\n' + Object.keys(done).sort().map(u => JSON.stringify(u) + ': ' + JSON.stringify(done[u])).join(',\n') + '\n}\n');
const w = process.argv.indexOf('--why'); if (w > 0) fs.writeFileSync(process.argv[w + 1], JSON.stringify(why, null, 1));
const by = {}; Object.values(done).forEach(x => { by[x.d] = (by[x.d] || 0) + 1; }); console.log(Object.keys(done).length, 'pages', JSON.stringify(by, Object.keys(by).sort()));
