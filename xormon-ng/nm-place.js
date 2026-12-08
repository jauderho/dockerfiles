// Put one registry package into the vendored node_modules tree without
// re-resolving the tree, in place of "npm install"/"npm pack".
//
//   bun nm-place.js [--upgrade] <spec> <dest>...
//
// <spec> (e.g. "tar@^8.1.5") is installed with "bun add --ignore-scripts" into
// a scratch project. Its package is copied to each <dest> (a package dir such
// as node_modules/tar or node_modules/typeorm/node_modules/glob), replacing
// what is there; a major swap starts clean and nm-prune.js later drops what the
// old version needed.
// --upgrade is the in-major patch mode: a <dest> is only replaced when it holds
// an older release of the same major (same major.minor for 0.x), and its own
// node_modules is kept. It prints "npm-patch: <dest> <old> -> <new>".
// Then every dependency of the placed package that does
// not resolve from <dest> to a version in its declared range is copied from
// the scratch install into <dest>/node_modules, recursively. Nothing outside
// <dest> is changed; existing packages are never overwritten, so the rest of
// the tree resolves exactly as before. Prints "nm-place: <path> <version>" for
// each package it writes.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const upgrade = args[0] === '--upgrade';
if (upgrade) args.shift();
const [spec, ...dests] = args;
if (!spec || !dests.length) throw new Error('usage: nm-place.js [--upgrade] <spec> <dest>...');

const read = (d) => JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8'));
const has = (d) => fs.existsSync(path.join(d, 'package.json'));

// Node's lookup: <dir>/node_modules/<name>, then each enclosing node_modules
function resolve(dir, name, top) {
  for (;;) {
    const c = path.join(dir, 'node_modules', name);
    if (has(c)) return c;
    if (dir === top || !dir || dir === '.') return has(path.join(top, 'node_modules', name)) ? path.join(top, 'node_modules', name) : null;
    const i = dir.lastIndexOf('node_modules' + path.sep);
    if (i < 0) return null;
    dir = dir.slice(0, Math.max(0, i - 1)) || '.';
  }
}

function inRange(version, range) {
  // non-semver ranges (npm: aliases, URLs, git, tags) cannot be checked; accept them
  if (/[:/#]/.test(range) || /^[a-z]/i.test(range.trim())) return true;
  return Bun.semver.satisfies(version, range);
}

// copy a package dir without its own node_modules
function copyPkg(src, dst) {
  fs.rmSync(dst, { recursive: true, force: true });
  fs.cpSync(src, dst, { recursive: true, verbatimSymlinks: true, filter: (s) => path.relative(src, s).split(path.sep)[0] !== 'node_modules' });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nm-place-'));
fs.writeFileSync(path.join(tmp, 'package.json'), '{}');
const r = Bun.spawnSync([process.execPath, 'add', '--ignore-scripts', '--no-summary', spec], { cwd: tmp, stdout: 'inherit', stderr: 'inherit' });
if (r.exitCode !== 0) throw new Error('bun add ' + spec + ' failed');
const name = Object.keys(read(tmp).dependencies)[0];
const srcTop = path.join(tmp, 'node_modules', name);

function fill(dst, src) {
  const pj = read(dst);
  const opt = pj.optionalDependencies || {};
  const deps = { ...pj.dependencies, ...opt };
  for (const [dep, range] of Object.entries(deps)) {
    const have = resolve(dst, dep, '.');
    if (have && inRange(read(have).version, range)) continue;
    const from = resolve(src, dep, tmp);
    if (!from) {
      if (dep in opt) continue; // optional and not installed for this platform
      throw new Error(`${dst}: ${dep}@${range} not in the scratch install`);
    }
    const to = path.join(dst, 'node_modules', dep);
    if (has(to)) throw new Error(`${to} exists at ${read(to).version}, outside ${dep}@${range}`);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    copyPkg(from, to);
    console.log('nm-place: ' + to + ' ' + read(to).version);
    fill(to, from);
  }
}

const ver = read(srcTop).version;
const key = (v) => (v.startsWith('0.') ? v.split('.').slice(0, 2).join('.') : v.split('.')[0]);
for (const dest of dests) {
  let old = null;
  if (upgrade) {
    if (!has(dest)) continue;
    old = read(dest).version;
    if (read(dest).name !== name || key(old) !== key(ver) || Bun.semver.order(old, ver) >= 0) continue;
  }
  if (upgrade) {
    // keep <dest>/node_modules where it is: Docker's overlay storage refuses
    // to rename a directory from a lower layer (EXDEV), so clear the rest
    // around it and copy the new files in
    for (const e of fs.readdirSync(dest)) if (e !== 'node_modules') fs.rmSync(path.join(dest, e), { recursive: true, force: true });
    fs.cpSync(srcTop, dest, { recursive: true, verbatimSymlinks: true, filter: (s) => path.relative(srcTop, s).split(path.sep)[0] !== 'node_modules' });
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    copyPkg(srcTop, dest);
  }
  console.log(upgrade ? `npm-patch: ${dest} ${old} -> ${ver}` : `nm-place: ${dest} ${ver}`);
  fill(dest, srcTop);
}
fs.rmSync(tmp, { recursive: true, force: true });
