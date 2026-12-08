// Remove every package under node_modules that the app's production
// dependencies cannot reach, using Node's resolution rules (a dependency of
// node_modules/a/node_modules/b is looked up in b's, then a's, then the root
// node_modules). Run from the project dir with bun. It stands in for
// "npm prune --omit=dev" (devDependencies are never followed) and for the
// orphan cleanup npm does after an install, so packages a swapped-out version
// needed do not ship. Prints what it removes and every declared dependency it
// cannot resolve as "missing <from> -> <name>"; the Dockerfile checks that list.
'use strict';
const fs = require('fs');
const path = require('path');
const read = (d) => JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8'));

function resolve(from, name) {
  // from: '' for the root, else a package dir like node_modules/a/node_modules/b
  let dir = from;
  for (;;) {
    const c = path.join(dir, 'node_modules', name);
    if (fs.existsSync(path.join(c, 'package.json'))) return c;
    if (!dir) return null;
    const i = dir.lastIndexOf('node_modules/');
    dir = dir.slice(0, Math.max(0, i - 1));
  }
}

const reach = new Set();
const missing = [];
const queue = [['', read('.'), true]];
while (queue.length) {
  const [dir, pj, root] = queue.shift();
  const opt = new Set(Object.keys(pj.optionalDependencies || {}));
  const peerOpt = new Set(Object.entries(pj.peerDependenciesMeta || {}).filter(([, m]) => m.optional).map(([n]) => n));
  const deps = [
    ...Object.keys(pj.dependencies || {}),
    ...opt,
    ...(root ? [] : Object.keys(pj.peerDependencies || {})),
  ];
  for (const n of new Set(deps)) {
    const r = resolve(dir, n);
    if (!r) {
      if (!opt.has(n) && !peerOpt.has(n)) missing.push((dir || '.') + ' -> ' + n);
      continue;
    }
    if (reach.has(r)) continue;
    reach.add(r);
    queue.push([r, read(r), false]);
  }
}

let removed = 0;
function walk(nm) {
  if (!fs.existsSync(nm)) return;
  for (const e of fs.readdirSync(nm)) {
    if (e.startsWith('.')) continue;
    const p = nm + '/' + e;
    if (e.startsWith('@')) {
      for (const s of fs.readdirSync(p)) visit(p + '/' + s);
      if (!fs.readdirSync(p).length) fs.rmdirSync(p);
    } else visit(p);
  }
}
function visit(p) {
  if (!fs.existsSync(path.join(p, 'package.json'))) return; // not a package (data dir)
  if (!reach.has(p)) {
    console.log('prune: ' + p + ' ' + read(p).version);
    fs.rmSync(p, { recursive: true, force: true });
    removed++;
    return;
  }
  walk(p + '/node_modules');
}
walk('node_modules');
// drop .bin links left pointing at removed packages
(function bins(nm) {
  if (!fs.existsSync(nm)) return;
  for (const e of fs.readdirSync(nm)) {
    const p = nm + '/' + e;
    if (e === '.bin') {
      for (const b of fs.readdirSync(p)) if (!fs.existsSync(path.join(p, b))) fs.rmSync(path.join(p, b), { force: true });
    } else if (fs.statSync(p).isDirectory() && !e.startsWith('.')) {
      bins(p + '/node_modules');
      if (e.startsWith('@')) for (const s of fs.readdirSync(p)) bins(p + '/' + s + '/node_modules');
    }
  }
})('node_modules');
for (const m of missing.sort()) console.log('missing ' + m);
console.log('prune: removed ' + removed + ', kept ' + reach.size + ', missing ' + missing.length);
