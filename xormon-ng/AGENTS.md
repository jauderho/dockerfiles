# xormon-ng: notes for agents

These notes add to the repository root `AGENTS.md`. Read `Dockerfile`, `README.md` and this file before you change anything.

## Facts

- Upstream ships a closed tarball: `https://xormon.com/download-static/xormon-ng/xormon-ng-<ver>.tar.gz`. It has no GitHub releases and no source for the Node `dist/` code. The Go source is in a second tarball, `xormon-ng-<ver>-source.tar.gz` (same directory; the download page links it through a registration form, but the static URL works). The `GOBUILD` stage rebuilds the Go binaries from it.
- `GOBUILD` writes the binaries under the names the app runs: `xormon-agent` (not `agent`) and `otel-exporter` (not `otel-exporter-amd64`). Upstream's `post-upgrade.js` renames the prebuilt `*-<arch>` files, but `verify.js` skips it when `DOCKER` is set. A build check fails if the app's paths change.
- The source tarball has no generated protobuf code and its `go.sum` files are incomplete. `GOBUILD` runs `protoc` (as `xormon.sh` does) and `go mod tidy`. If upstream adds a Go module or changes how `xormon.sh` builds, change `GOBUILD` to match.
- `BUILD_VERSION` is set in `.github/workflows/xormon-ng.yml`. `scripts/updateDockerImages.sh` (`resolve_xormon`) updates it by reading `xormon.com/download.php`.
- The image is amd64 only. It uses Ubuntu (glibc), not Alpine. The prebuilt native modules (`canvas`, `cpu-features`, `ssh2`) need glibc and cannot be rebuilt.
- The runtime is bun. Neither stage has Node.js or npm. The build stage uses bun from `/opt/bun` (never copied to the runtime stage) to prune and patch `node_modules`:
  - `nm.js place <spec> <dest>…` installs a registry package into one or more package dirs. It runs `bun add --ignore-scripts` in a scratch dir, copies the package, then nests any dependency the tree does not already satisfy under the new package. It never overwrites an existing package elsewhere in the tree.
  - `nm.js audit` applies bun audit's in-major fixes the same way, to every older copy of that major, keeping each copy's nested `node_modules`.
  - `nm.js prune` removes every package the production dependencies do not reach, by Node's resolution rules. It replaces `npm prune --omit=dev` and npm's orphan cleanup and needs no network. It fails if any declared dependency does not resolve. (fstream's rimraf has its `glob` dependency deleted along with the package, so a stray `glob` elsewhere cannot keep it alive.)
- The app, `startup.sh` and `xormon.sh` call `node` and `npm run` by name. Shims hand them to bun:
  - `bun-node` becomes `/usr/local/bin/node`. It runs `exec -a node bun`, and answers `-v` itself because bun's node mode has no `-v`. `xormon.sh` checks `node -v`.
  - `bun-npm` becomes `/usr/local/bin/npm`. It supports only `npm run <script>`, and refuses `npm ci` and `npm install`.
- `startup.sh` runs `npm run start:runtime`, which runs `node dist/verify.js` (TypeORM migrations) and then `node dist/process-manager/index.js`. The process manager starts `backend` with `cluster.fork()` and the rest with `child_process`.
- bun must be 1.5 or later: `bun compile --aot` and its flags are new in 1.5.
- `bun-preload.js` is preloaded into every bun process through `BUN_OPTIONS`. It does two things:
  - Cluster "online": bun reports a cluster worker "online" only once the worker loads `node:cluster`. The backend does not load it before it waits on the manager, and the manager ignores workers that are not online, so without the preload the backend's IPC times out, it restarts every 30 s, and the microservices never start.
  - AOT routing: the worker scripts (`dist/main.js`, `dist/metrics-server/main.js`, `dist/tasks-server/main.js`, `dist/health-monitor/main.js`, `dist/netflow-collector/main.js`) run from `/usr/local/lib/xormon-aot`, a program that `bun build --compile --aot --no-compile-runtime --compile-in-place` builds from `aot-entry.js` in the runtime stage. bun runs it with `--aot-program-file=<program>`, which must be its first argument, and it refuses `BUN_OPTIONS --preload`. The process manager stays on plain bun; for those scripts the preload puts `--aot-program-file` first in the fork's execArgv (`cluster.settings.execArgv`, or `child_process.fork`'s `execArgv` option) and empties `BUN_OPTIONS`. Re-exec'ing from a forked bun loses the IPC channel, so do not route with a wrapper script. A worker script added upstream runs on bun until it is added to both `aot-entry.js` and the preload's list.
  - Use `--preload=<path>`. With a space, `bun run <script>` stops parsing its arguments.
  - The runtime stage's self-checks fail the build if a bun upgrade breaks the shims, the cluster behaviour or the AOT routing (both fork kinds must run the AOT program, come online and use IPC).
- The app needs an external TimescaleDB, set with the `DB_*` variables. The image does not include a database.

## Rules

- **Never re-resolve or rebuild `node_modules`.** Do not use `npm audit fix`, `bun audit fix`, a plain `npm install`, or `npm ci`. A full install rebuilds `canvas` with node-gyp, and that fails. Use only the patterns in the Dockerfile:
  - `nm.js audit` for in-major fixes.
  - A major swap is `nm.js place` to the exact package dir, followed by `nm.js prune`.
- Same-major upgrades are automatic. A major upgrade needs:
  1. Proof that the app's calls still work: a build-time check such as the glob before/after `cmp`.
  2. A runtime test (below).
  3. An update to `README.md` ("Security hardening" / "Not fixed").
- Do not rename directories that an earlier build step created (in scripts too: `fs.renameSync`, `mv` of a directory). Docker's overlay storage returns `EXDEV` for them, even within one directory; a bind-mounted local test does not show it. Copy and delete instead.
- Do not add Node.js or npm back to the build stage. If one is ever needed, never put it under `/usr/local`: that is copied whole into the runtime image (for DBD::ODBC), so anything installed there ships.
- Do not bring Node.js back to the runtime to fix one feature. Check the bun differences below first.

## Known blockers (do not retry without new facts)

- **vega / vega-functions 6:**
  - vega 6 is ESM with top-level `await`, so `require("vega")` fails. Node 24 gives `ERR_REQUIRE_ASYNC_MODULE`, and Bun 1.4.5 fails too.
  - It needs an upstream change to `import()`.
- **`agent-aix-ppc64`:** the AIX binary keeps its old Go stdlib. It is not rebuilt here.
- **nodemailer, pm2, uuid 8:** these need a major upgrade and have not been tested.
- **pip's vendored urllib3/msgpack/setuptools:** pip must stay because the analyzer runs `pip freeze`.

## Known bun differences

These were measured against the Node image with the runtime test below.
- ssh2 cannot offer `chacha20-poly1305@openssh.com`. Every other cipher works, and default negotiation picks `aes128-gcm`. ssh2 is used only by the SSH connection test (`sshTestService`). Two things block chacha20:
  - ssh2's JS fallback needs `createCipheriv('chacha20')`. bun's crypto is BoringSSL, which has no raw ChaCha20 cipher.
  - The native `sshcrypto.node` is built for Node's ABI. Rebuilding it for bun was tried on 2026-12-04 (Node 26 headers, nan 2.30, system OpenSSL 4) and it compiles, but bun cannot load it. bun loads V8 C++ addons only if they self-register from a static constructor; it does not look up `node_register_module_v147`. bun also lacks the `node::Buffer` C++ API (`Data`, `Length`, `HasInstance`) that the module calls for every packet. Do not retry without a bun release that adds these.
- Memory and CPU (measured under Rosetta, 2026-12-08 to 12-10; absolute numbers may differ on native amd64). Idle memory after 4 min, memory after three passes over all 195 GET routes, CPU seconds for startup + idle and for the passes; every pass took 44–48 s (AOT about 1 s faster than JIT on 1.5.0):

  | Setup | Idle | After load | CPU idle | CPU load |
  | --- | --- | --- | --- | --- |
  | Node 24 | 2.41 GiB | 2.50 GiB | 107 s | |
  | bun 1.4.5, default JIT | 3.06 GiB | 3.14 GiB | 132 s | |
  | bun 1.4.5, DFG/FTL off, baseline JIT thresholds 20000/4000 | 2.37 GiB | 2.57 GiB | 125 s | 26 s |
  | bun 1.4.6 canary, same JIT settings | 2.26 GiB | 2.41 GiB | 117 s | 21 s |
  | bun 1.4.6 canary, workers AOT | 2.03 GiB | 2.16–2.18 GiB | 78–81 s | 13 s |
  | bun 1.5.0, default JIT (2026-12-19, fresh database, two runs each) | 2.89 GiB | 3.02–3.04 GiB | 126 s | 20 s |
  | bun 1.5.0, DFG/FTL off, baseline JIT thresholds 20000/4000 | 2.23–2.25 GiB | 2.38–2.39 GiB | 111–112 s | 19 s |
  | bun 1.5.0, workers AOT (this image) | 2.05–2.07 GiB | 2.19–2.22 GiB | 77–80 s | 12–14 s |

  On bun's JIT the extra memory over Node is native, not GC heap (bun's heap is 25–40% *smaller* than V8's): JavaScriptCore compiles startup code (Nest bootstrap, migrations) with its optimizing DFG and FTL JITs and keeps that code and its profiling data. AOT workers have no JIT for compiled code, so the `BUN_JSC_*` JIT settings make no difference with AOT (default, tuned and `useJIT=false` all measured within noise) and the image leaves them at bun's defaults. Without AOT, the tuned settings were the best trade-off; no JIT at all gave 2.07 GiB but about twice the CPU, and mimalloc purge settings and `--smol` changed nothing.
- Image size: the AOT program adds 96 MB, and bun 1.5 is 52 MB larger than 1.4.5 (its AOT compiler; it has no symbols to strip). `--no-compile-function-source` saves 43 MB (TypeErrors from compiled code lose the "(evaluating '…')" part; stack traces keep file and line; the route test is unchanged); `--trim` saves nothing (`--aot-allow-code-from-disk` keeps every API). `--obfuscate` and `--minify` would empty or change class names, which Nest and TypeORM use.
- `--no-compile-runtime` cut the AOT file from 163 MB to 96 MB with the same memory, CPU, latency and route results (2026-12-20). The first start of a newly built image under Rosetta costs 20–30 s more CPU while Rosetta caches its translations, so compare runs only after that first start.
- `--trim` isn't worth it (bun 1.5.0, 2026-12-20). bun refuses it with `--no-compile-runtime`. With the runtime embedded, it trims 0.0 MB: the app calls eval/new Function (reflect-metadata), uses dynamic require (tslib), loads a native addon (canvas) and loads modules from disk. So it would only add the runtime back (171 MB vs 96 MB).
- Under Rosetta, about 830 MB of the idle 2.05 GiB is Rosetta's translation cache: a 128 MB `rwxp` mapping at `effff7ff8000` in every process (about 75–110 MB in each bun worker, 22 MB in each Python one). Native amd64 has none of it.
- The backend adds workers by `os.cpus()`: with more than 4 cores, up to 4 more metrics-server workers (about 160 MB each) and a second tasks-server. `os.cpus()` counts the host's cores even under `--cpuset-cpus` or `--cpus`, so `aot-entry.js` trims it to the container's CPU limit (cpuset, then `cpu.max`). A container without a limit gets the same workers as before.
- The analyzer runs 2 uvicorn workers (`analyzer.ini`), at about 150 MB each, mostly from importing pandas, matplotlib and fastapi. The venv ships without `__pycache__` (28 MB): each fresh container compiles the bytecode once, which costs about 2 s of CPU and leaves 16 MB more memory in each analyzer process until it restarts.
- `node -v` reports bun's Node compatibility version (v26.x), and the UI shows that as the Node version.
- JavaScriptCore words errors differently from V8. For example, "null is not an object (evaluating …)" replaces "Cannot read properties of null".
- A missing microservice binary shows up as exit code 127, not as an `ENOENT` error event. The restart behaviour is the same.

## Build and test

Build on a native amd64 Docker host, not under emulation:

```bash
docker build --build-arg BUILD_VERSION=<ver> -t xormon-ng:test xormon-ng
```

The build checks itself and fails on a bad change. It looks for:
- `nm:` lines, which show each version change and each pruned package.
- The `nm.js prune` missing-dependency check.
- The major-swap `cmp` check (`major-swap-check.js`, run before and after the swaps).
- Unusable bun audit JSON.
- The runtime stage's bun self-check: the shims, `npm run`, and the cluster "online" behaviour.

For any change beyond a same-major upgrade, also run a runtime test. Run it against both the new image and the published `ghcr.io/jauderho/xormon-ng:latest`:

1. Start `timescale/timescaledb:latest-pg16` and xormon-ng with `DB_HOST`, `DB_PASSWORD` and `APP_SECRET` set.
2. After about 60 s, check that `https://localhost:8443` returns 200 and a bad login returns 401.
3. In the container, as `xormon` in `server-nest`, run `npm run typeorm:migration:run`. It must report "No migrations are pending".
4. Compare the error lines in `docker logs` for the two images. They must match, allowing for the bun differences above.
5. Check that `node dist/process-manager/cli.js status` lists the same services as running in both: 2 backend, 4 metrics-server, the Go `linux-router`, `linux-service`, `xormon-agent` and `otel-exporter`, the Perl `linux` service, and the Python analyzer.
6. Compare every parameterless GET route as the seeded `xormon` user (password `xormon`). The status codes and JSON shapes must match.
7. If the change touches `tar`, exceljs or anything confporter uses, round-trip a config export → import through the API (`POST /api/confporter/v1/export`, upload to `/api/confporter/v1/import`, then the `/confimport` socket.io namespace with the session's `wsToken`). confporter shells out to `gpg` for both, so `gnupg` must stay in the runtime packages.
8. Run Grype on both images (`docker run anchore/grype <image>`) to count the vulnerabilities fixed and added.

## Code scanning

The alert categories are `anchore-xormon-ng` (Grype) and `trivy-xormon-ng`. Scans run daily from `scan.yml`, so alert counts change only after a scan that runs after the image is pushed. Most Grype alerts are on Ubuntu packages (`/var/lib/dpkg/status`) that have no fixed release yet. `dist-upgrade` clears them once Ubuntu ships a fix. The rest are on npm `package.json` files (vega). The Go binary alerts (stdlib, `golang.org/x/net`, `golang.org/x/text`) clear once the `GOBUILD` rebuild is published and scanned.
