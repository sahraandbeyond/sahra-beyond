/* r218 (30 Dec 2026, Faheem): internal files answer 404 on the public site. The LAST step of the Vercel build (vercel.json
   buildCommand): the build needs these files, so they cannot go in .vercelignore; Vercel publishes the folder as it stands
   when the build command ends, so what is removed here is never served. Nothing leaves the repository.
     node tools/hide-internal.js            lists what would go, removes nothing
     node tools/hide-internal.js --deploy   removes it (Vercel only)
   Kept on purpose: sw.js; api/ (the functions are built from it); package.json and vercel.json (Vercel needs them and never
   serves them); admin/; content/settings.json and content/locations/ (sw.js stores them for offline use). */
'use strict';
const fs = require('fs'), path = require('path');
const DIRS = /^(tools|netlify|_backup|\.github)\//;
const KEEP = /^(sw\.js|content\/settings\.json|content\/locations\/.*)$/;
const hidden = f => !KEEP.test(f) && (DIRS.test(f) || /^content\//.test(f) || /^[^/]+\.(js|csv|toml)$/.test(f) || /\.(md|py)$/i.test(f));
const SKIP = /^(\.git|node_modules|\.vercel)$/;
const walk = (root, d = '') => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap(e => SKIP.test(e.name) ? [] : e.isDirectory() ? walk(root, d + e.name + '/') : [d + e.name]);
const list = root => walk(root).filter(hidden);
function remove(root) { const l = list(root); l.forEach(f => fs.rmSync(path.join(root, f), { force: true })); return l; }
module.exports = { hidden, list, walk, remove };
if (require.main === module) {
  const root = path.join(__dirname, '..'), go = process.argv.includes('--deploy'), l = go ? remove(root) : list(root);
  console.log(`${go ? 'removed from the public site' : 'would be removed (nothing touched)'}: ${l.length} internal files`); if (!go) console.log(l.join('\n'));
}
