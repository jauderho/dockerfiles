// Build-time check for the tar and glob major swaps (see Dockerfile).
// Run from server-nest/ before and after the swaps; the two outputs must be
// identical. It exercises each caller the way the app reaches it:
//   - confporter's two tar calls (export, then import of that export)
//   - exceljs write + read, which loads archiver, zip-stream and unzipper
//     (and through unzipper, fstream and its rimraf)
//   - archiver-utils file.expand, the only glob caller in both copies
//   - typeorm's entity/subscriber/migration globs and class loading
//   - fstream's rimraf on a literal path
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const nm = path.join(process.cwd(), 'node_modules');
const out = [];
const log = (k, v) => out.push(k + ' ' + JSON.stringify(v));

(async () => {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'swapchk-'));

  // tar: exactly the option objects confporter.js passes
  const tar = require(path.join(nm, 'tar'));
  fs.mkdirSync(path.join(T, 'confporter/sub'), { recursive: true });
  fs.writeFileSync(path.join(T, 'confporter/package.json'), '{"version":"x"}');
  fs.writeFileSync(path.join(T, 'confporter/sub/' + 'n'.repeat(120) + '.json'), 'z'.repeat(70000));
  await tar.create({ gzip: true, file: path.join(T, 'export_conf.tar.gz'), cwd: T }, ['confporter']);
  fs.renameSync(path.join(T, 'confporter'), path.join(T, 'orig'));
  await tar.x({ file: path.join(T, 'export_conf.tar.gz'), sync: true, cwd: T });
  log('tar roundtrip', fs.readFileSync(path.join(T, 'confporter/sub/' + 'n'.repeat(120) + '.json'), 'utf8').length);

  // exceljs: write and read back an xlsx (archiver/zip-stream write, unzipper read)
  const ExcelJS = require(path.join(nm, 'exceljs'));
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('S');
  ws.addRow(['a', 1, true]); ws.addRow(['b', 2.5, false]);
  const buf = await wb.xlsx.writeBuffer();
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(buf);
  log('exceljs', wb2.getWorksheet('S').getSheetValues().filter(Boolean));

  // archiver-utils file.expand, both copies
  const F = path.join(T, 'fx');
  for (const f of ['a.js', 'b.txt', 'sub/c.js', 'sub/d/e.js', '.hidden.js']) {
    fs.mkdirSync(path.dirname(path.join(F, f)), { recursive: true });
    fs.writeFileSync(path.join(F, f), f);
  }
  for (const au of ['archiver-utils', 'zip-stream/node_modules/archiver-utils']) {
    const { file } = require(path.join(nm, au));
    log(au + ' **/*.js', file.expand({ cwd: F }, '**/*.js').sort());
    log(au + ' neg', file.expand({ cwd: F }, ['*', '!b.txt']).sort());
    log(au + ' isFile', file.expand({ cwd: F, filter: 'isFile' }, ['**']).sort());
    log(au + ' dot', file.expand({ cwd: F, dot: true }, ['*.js']).sort());
  }

  // typeorm: the dataSource entity/subscriber/migration globs must find the
  // same files and classes
  const { importClassesFromDirectories: load } = require(path.join(nm, 'typeorm/util/DirectoryExportedClassesLoader'));
  const { glob } = require(path.join(nm, 'typeorm/node_modules/glob'));
  const d = process.cwd() + '/dist';
  for (const p of [d + '/**/**.entity{.ts,.js}', d + '/**/*.subscriber{.ts,.js}', d + '/**/*.migration{.ts,.js}', 'dist/entity/**/*.entity.js']) {
    const f = glob.sync(p).sort();
    if (!f.length) throw new Error('no files for ' + p);
    log('typeorm ' + p, [f.length, (await load({ log() {} }, [p])).length, f]);
  }

  // fstream's rimraf on a literal path it would have created
  const rimraf = require(path.join(nm, 'fstream/node_modules/rimraf'));
  const R = path.join(T, 'rm/plain');
  fs.mkdirSync(path.join(R, 'x'), { recursive: true });
  await new Promise((res, rej) => rimraf(R, (e) => (e ? rej(e) : res())));
  log('rimraf plain', fs.existsSync(R));

  fs.rmSync(T, { recursive: true, force: true });
  console.log(out.join('\n'));
})().catch((e) => { console.error(e); process.exit(1); });
