# xormon-ng: notes for agents

These notes add to the repository root `AGENTS.md`. Read `Dockerfile` and `README.md` before you change anything. The comments in `Dockerfile` explain each step.

## Facts

- Upstream ships a closed tarball: `https://xormon.com/download-static/xormon-ng/xormon-ng-<ver>.tar.gz`. It has no GitHub releases and no source for the Node `dist/` code. The Go source is in a second tarball, `xormon-ng-<ver>-source.tar.gz` (same directory; the download page links it through a registration form, but the static URL works). The `GOBUILD` stage rebuilds the Go binaries from it.
- `GOBUILD` writes the binaries under the names the app runs: `xormon-agent` (not `agent`) and `otel-exporter` (not `otel-exporter-amd64`). Upstream's `post-upgrade.js` renames the prebuilt `*-<arch>` files, but `verify.js` skips it when `DOCKER` is set. A build check fails if the app's paths change.
- The source tarball has no generated protobuf code and its `go.sum` files are incomplete. `GOBUILD` runs `protoc` (as `xormon.sh` does) and `go mod tidy`. If upstream adds a Go module or changes how `xormon.sh` builds, change `GOBUILD` to match.
- `BUILD_VERSION` is set in `.github/workflows/xormon-ng.yml`. `scripts/updateDockerImages.sh` (`resolve_xormon`) updates it by reading `xormon.com/download.php`.
- The image is amd64 only. It uses Ubuntu (glibc), not Alpine. The prebuilt native modules (`canvas`, `cpu-features`, `ssh2`) need glibc and cannot be rebuilt.
- The runtime is bun. Neither stage has Node.js or npm. The build stage uses bun from `/opt/bun` (never copied to the runtime stage) to prune and patch `node_modules`:
  - `nm-prune.js` removes every package the production dependencies do not reach, by Node's resolution rules. It replaces `npm prune --omit=dev` and npm's orphan cleanup, needs no network, and prints each declared dependency it cannot resolve as `missing …`. The build fails on any missing dependency except fstream's rimraf → glob (removed on purpose).
  - `nm-place.js <spec> <dest>…` installs a registry package into one or more package dirs. It runs `bun add --ignore-scripts` in a scratch dir, copies the package, then nests any dependency the tree does not already satisfy under the new package. It never overwrites an existing package elsewhere in the tree. `--upgrade` is the in-major patch mode: it replaces only older releases of the same major and keeps their nested `node_modules`.
- The app, `startup.sh` and `xormon.sh` call `node` and `npm run` by name. Shims hand them to bun:
  - `bun-node` becomes `/usr/local/bin/node`. It runs `exec -a node bun`, and answers `-v` itself because bun's node mode has no `-v`. `xormon.sh` checks `node -v`.
  - `bun-npm` becomes `/usr/local/bin/npm`. It supports only `npm run <script>`, and refuses `npm ci` and `npm install`.
- `startup.sh` runs `npm run start:runtime`, which runs `node dist/verify.js` (TypeORM migrations) and then `node dist/process-manager/index.js`. The process manager starts `backend` with `cluster.fork()` and the rest with `child_process`.
- `bun-cluster-online.js` is preloaded into every bun process through `BUN_OPTIONS`. bun 1.4.5 reports a cluster worker "online" only once the worker loads `node:cluster`. The backend does not load it before it waits on the manager, and the manager ignores workers that are not online, so without the preload the backend's IPC times out, it restarts every 30 s, and the microservices never start.
  - Use `--preload=<path>`. With a space, `bun run <script>` stops parsing its arguments.
  - The runtime stage's self-check fails the build if a bun upgrade breaks the shims or this behaviour.
- The app needs an external TimescaleDB, set with the `DB_*` variables. The image does not include a database.

## Rules

- **Never re-resolve or rebuild `node_modules`.** Do not use `npm audit fix`, `bun audit fix`, a plain `npm install`, or `npm ci`. A full install rebuilds `canvas` with node-gyp, and that fails. Use only the patterns in the Dockerfile:
  - A bun audit dry run gives the in-major list; `nm-place.js --upgrade` swaps each one in place.
  - A major swap is `nm-place.js` to the exact package dir, then `nm-prune.js`.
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
- Memory is about 30% higher: about 3.0 GiB against 2.3 GiB for the whole container at idle. Measured on 2026-12-04, the GC heap is 25–40% *smaller* than V8's, and all of the extra is outside the heap. JavaScriptCore keeps bytecode, JIT code and its allocator's pages in native memory, while V8 keeps bytecode on its GC heap. `--smol` only tunes the GC heap, so it does not help (2,513 against 2,505 MB anonymous). The `npm run` wrapper process drops from 71 MB to 6 MB.
- `node -v` reports bun's Node compatibility version (v26.x), and the UI shows that as the Node version.
- JavaScriptCore words errors differently from V8. For example, "null is not an object (evaluating …)" replaces "Cannot read properties of null".
- A missing microservice binary shows up as exit code 127, not as an `ENOENT` error event. The restart behaviour is the same.

## Build and test

Build on a native amd64 Docker host, not under emulation:

```bash
docker build --build-arg BUILD_VERSION=<ver> -t xormon-ng:test xormon-ng
```

The build checks itself and fails on a bad change. It looks for:
- `npm-patch:` and `npm-major:` lines, which show each version change.
- The `nm-prune.js` missing-dependency check.
- The glob `cmp` check, and the tar/glob major-swap `cmp` check (`major-swap-check.js`, run before and after the swap).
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
