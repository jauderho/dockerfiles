// Edit the vendored node_modules tree in place with bun, never re-resolving it
// (a real install rebuilds canvas with node-gyp, which fails). Run from the
// project dir.
//
//   bun nm.js place <spec> <dest>...   put <spec> at each package dir <dest>
//   bun nm.js audit                    apply bun audit's in-major fixes
//   bun nm.js prune                    drop what production deps do not reach
//
// place: <spec> (e.g. "tar@^8.1.5") is installed with "bun add --ignore-scripts"
// in a scratch dir and copied to each <dest>, replacing what is there. Any
// dependency the tree does not already satisfy from <dest> is copied in under
// <dest>/node_modules, recursively. Nothing outside <dest> is touched.
//
// audit: "bun audit fix --dry-run --json" reads package.json and
// package-lock.json only. Fixes inside the same major (major.minor for 0.x),
// including ones bun declines because a dependent pins a tighter range, are
// applied as caret ranges to every older copy of that major in the tree; each
// copy keeps its own node_modules.
//
// prune: walks from package.json's dependencies by Node's resolution rules and
// removes every package it does not reach (devDependencies are never followed).
// Fails if a declared dependency does not resolve.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const read = (d) => JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8'));
const has = (d) => fs.existsSync(path.join(d, 'package.json'));
const major = (v) => (v.startsWith('0.') ? v.split('.').slice(0, 2).join('.') : v.split('.')[0]);

// Node's lookup from package dir <dir>: its node_modules, then each enclosing one up to <top>
function resolve(dir, name, top = '.') {
  for (;;) {
    const c = path.join(dir, 'node_modules', name);
    if (has(c)) return c;
    const i = dir.lastIndexOf('node_modules' + path.sep);
    if (dir === top || i < 0) return null;
    dir = dir.slice(0, Math.max(0, i - 1)) || '.';
  }
}

// every package dir in the tree, nested ones after their parent
function packages(nm = 'node_modules', out = []) {
  if (!fs.existsSync(nm)) return out;
  for (const e of fs.readdirSync(nm).sort()) {
    if (e.startsWith('.')) continue;
    const dirs = e.startsWith('@') ? fs.readdirSync(path.join(nm, e)).sort().map((s) => path.join(nm, e, s)) : [path.join(nm, e)];
    for (const d of dirs) if (has(d)) { out.push(d); packages(path.join(d, 'node_modules'), out); }
  }
  return out;
}

// copy a package's files (not its node_modules) over <dst>, keeping <dst>/node_modules
// in place: Docker's overlay storage cannot rename a directory from a lower layer (EXDEV)
function copyPkg(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(dst)) if (e !== 'node_modules') fs.rmSync(path.join(dst, e), { recursive: true, force: true });
  fs.cpSync(src, dst, { recursive: true, verbatimSymlinks: true, filter: (s) => path.relative(src, s).split(path.sep)[0] !== 'node_modules' });
}

function inRange(version, range) {
  // npm: aliases, URLs, git and tags cannot be checked; accept them
  if (/[:/#]/.test(range) || /^[a-z]/i.test(range.trim())) return true;
  return Bun.semver.satisfies(version, range);
}

function place(spec, dests, upgrade) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nm-'));
  fs.writeFileSync(path.join(tmp, 'package.json'), '{}');
  const r = Bun.spawnSync([process.execPath, 'add', '--ignore-scripts', '--no-summary', spec], { cwd: tmp, stdout: 'inherit', stderr: 'inherit' });
  if (r.exitCode !== 0) throw new Error('bun add ' + spec + ' failed');
  const name = Object.keys(read(tmp).dependencies)[0];
  const src = path.join(tmp, 'node_modules', name);
  const ver = read(src).version;

  const fill = (dst, from) => {
    const pj = read(dst);
    const opt = pj.optionalDependencies || {};
    for (const [dep, range] of Object.entries({ ...pj.dependencies, ...opt })) {
      const have = resolve(dst, dep);
      if (have && inRange(read(have).version, range)) continue;
      const s = resolve(from, dep, tmp);
      if (!s) { if (dep in opt) continue; throw new Error(`${dst}: ${dep}@${range} not in the scratch install`); }
      const to = path.join(dst, 'node_modules', dep);
      if (has(to)) throw new Error(`${to} exists at ${read(to).version}, outside ${dep}@${range}`);
      copyPkg(s, to);
      console.log(`nm: ${to} ${read(to).version}`);
      fill(to, s);
    }
  };

  for (const dest of dests) {
    const old = has(dest) ? read(dest).version : null;
    if (upgrade && (!old || read(dest).name !== name || major(old) !== major(ver) || Bun.semver.order(old, ver) >= 0)) continue;
    // a major swap starts clean; prune drops what the old version needed
    if (!upgrade) fs.rmSync(path.join(dest, 'node_modules'), { recursive: true, force: true });
    copyPkg(src, dest);
    console.log(`nm: ${dest} ${old ?? '-'} -> ${ver}`);
    fill(dest, src);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}

function audit() {
  // bun exits 1 while any advisory is left unfixed (the normal state here), so the
  // status is ignored; unusable JSON (network failure, new format) fails instead
  const r = Bun.spawnSync([process.execPath, 'audit', 'fix', '--dry-run', '--json'], { stdout: 'pipe', stderr: 'ignore' });
  const a = JSON.parse(r.stdout.toString());
  if (!Array.isArray(a.fixes) || !Array.isArray(a.blocked)) throw new Error('unexpected bun audit output');
  const specs = new Set(a.fixes.map((f) => `${f.name}@^${f.to}`));
  for (const b of a.blocked) if (major(b.from) === major(b.to)) specs.add(`${b.name}@^${b.to}`);
  console.log(`nm: bun audit proposes ${specs.size} in-major upgrades`);
  for (const spec of [...specs].sort()) {
    const name = spec.slice(0, spec.lastIndexOf('@'));
    const dests = packages().filter((d) => d.endsWith(path.sep + 'node_modules' + path.sep + name) || d === path.join('node_modules', name));
    if (dests.length) place(spec, dests, true); // skip packages the tree does not have
  }
}

function prune() {
  const reach = new Set();
  const missing = [];
  const queue = [['.', true]];
  while (queue.length) {
    const [dir, root] = queue.shift();
    const pj = read(dir);
    const opt = new Set(Object.keys(pj.optionalDependencies || {}));
    const peerOpt = new Set(Object.entries(pj.peerDependenciesMeta || {}).filter(([, m]) => m.optional).map(([n]) => n));
    const deps = new Set([...Object.keys(pj.dependencies || {}), ...opt, ...(root ? [] : Object.keys(pj.peerDependencies || {}))]);
    for (const n of deps) {
      const r = resolve(dir, n);
      if (!r) { if (!opt.has(n) && !peerOpt.has(n)) missing.push(`${dir} -> ${n}`); continue; }
      if (!reach.has(r)) { reach.add(r); queue.push([r, false]); }
    }
  }
  let removed = 0;
  for (const d of packages()) {
    if (reach.has(d) || !fs.existsSync(d)) continue; // gone with a removed parent
    console.log(`nm: prune ${d} ${read(d).version}`);
    fs.rmSync(d, { recursive: true, force: true });
    removed++;
  }
  // empty scope dirs and .bin links left pointing at removed packages
  for (const nm of ['node_modules', ...packages().map((d) => path.join(d, 'node_modules'))]) {
    if (!fs.existsSync(nm)) continue;
    for (const e of fs.readdirSync(nm)) {
      const p = path.join(nm, e);
      if (e.startsWith('@') && !fs.readdirSync(p).length) fs.rmdirSync(p);
      if (e === '.bin') for (const b of fs.readdirSync(p)) if (!fs.existsSync(path.join(p, b))) fs.rmSync(path.join(p, b), { force: true });
    }
  }
  console.log(`nm: prune removed ${removed}, kept ${reach.size}, missing [${missing.sort().join(', ')}]`);
  if (missing.length) throw new Error('unresolved dependencies');
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'place' && args.length > 1) place(args[0], args.slice(1), false);
else if (cmd === 'audit') audit();
else if (cmd === 'prune') prune();
else throw new Error('usage: nm.js place <spec> <dest>... | audit | prune');
