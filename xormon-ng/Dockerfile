#!/usr/bin/docker build .
#
# VERSION               1.0

# ---------------------------------------------------------------------------
# bun - the runtime's only JavaScript engine (copied into the runtime stage),
# and "bun audit" at build time, which generates the npm upgrade list further
# down. The build stage only bind-mounts it, so it is not copied twice.
# ---------------------------------------------------------------------------
FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS bun

# ---------------------------------------------------------------------------
# GOBUILD - rebuild the Go binaries (linux-router, linux-service, agent,
# otel-exporter) from the upstream source tarball. The prebuilt ones in the
# application tarball embed an old Go standard library and old golang.org/x/*
# modules, so they are replaced with ones built by the current toolchain and
# with golang.org/x/net and golang.org/x/text at their latest release. Upstream
# does not ship the generated protobuf code, so it is generated here the same
# way xormon.sh does. The binaries are static (CGO off) and built for linux/amd64.
# ---------------------------------------------------------------------------
FROM golang:1.27.4@sha256:6c84d962396dfb090cedb41e7ec9e9f979888641bb159a317a2bcb11c4f99bd5 AS GOBUILD

ARG BUILD_VERSION
ARG DEBIAN_FRONTEND=noninteractive
# protobuf generators, matching the google.golang.org/protobuf version in the
# upstream go.mod files (protoc-gen-go) and the newest protoc-gen-go-grpc
ARG PROTOC_GEN_GO_VERSION=v1.36.12
ARG PROTOC_GEN_GO_GRPC_VERSION=v1.6.2

RUN apt-get update \
    && apt-get install -y --no-install-recommends protobuf-compiler libprotobuf-dev \
    && rm -rf /var/lib/apt/lists/* \
    && go install "google.golang.org/protobuf/cmd/protoc-gen-go@${PROTOC_GEN_GO_VERSION}" \
    && go install "google.golang.org/grpc/cmd/protoc-gen-go-grpc@${PROTOC_GEN_GO_GRPC_VERSION}"

# Source tarball: content sits at the archive root. Only the Go trees are used.
ADD https://xormon.com/download-static/xormon-ng/xormon-ng-${BUILD_VERSION}-source.tar.gz /tmp/xormon-ng-source.tar.gz
RUN mkdir /src /out \
    && tar xzf /tmp/xormon-ng-source.tar.gz -C /src \
       server-nest/microservices/linux-go server-nest/src/otel-exporter \
    && rm /tmp/xormon-ng-source.tar.gz

# linux-router, linux-service and agent (three modules; the last two replace
# linux-go with the root module, whose linux-grpc package is generated here).
# Output names are the ones the app runs (agent -> xormon-agent), as xormon.sh
# builds them: upstream's post-upgrade.js renames the prebuilt *-<arch> files,
# but verify.js skips it when DOCKER is set, so nothing renames them here.
# "go get" moves x/net and x/text to their latest release and updates go.sum;
# the build fails if the result does not compile.
WORKDIR /src/server-nest/microservices/linux-go
RUN set -eux; \
    protoc -I . --experimental_allow_proto3_optional \
        --go_out=. --go_opt=paths=source_relative \
        --go-grpc_out=. --go-grpc_opt=paths=source_relative \
        linux-grpc/linux.proto linux-grpc/metadata.proto; \
    for m in . linux-service agent; do \
        (cd "$m" && go get golang.org/x/net golang.org/x/text && go mod tidy); \
    done; \
    export CGO_ENABLED=0 GOOS=linux GOARCH=amd64; \
    go build -trimpath -ldflags "-s -w" -o /out/linux-router router.go; \
    (cd linux-service && go build -trimpath -ldflags "-s -w" -o /out/linux-service .); \
    (cd agent && go build -trimpath -ldflags "-s -w" -o /out/xormon-agent .)

# otel-exporter, under the name the app runs (see above)
WORKDIR /src/server-nest/src/otel-exporter
RUN set -eux; \
    pb=otel-exporter/internal/otlppb; \
    protoc -I otel-proto --experimental_allow_proto3_optional \
        --go_out=. --go_opt=module=otel-exporter \
        --go_opt=Mopentelemetry/proto/common/v1/common.proto="$pb/common/v1" \
        --go_opt=Mopentelemetry/proto/resource/v1/resource.proto="$pb/resource/v1" \
        --go_opt=Mopentelemetry/proto/metrics/v1/metrics.proto="$pb/metrics/v1" \
        --go_opt=Mopentelemetry/proto/collector/metrics/v1/metrics_service.proto="$pb/collector/metrics/v1" \
        otel-proto/opentelemetry/proto/common/v1/common.proto \
        otel-proto/opentelemetry/proto/resource/v1/resource.proto \
        otel-proto/opentelemetry/proto/metrics/v1/metrics.proto \
        otel-proto/opentelemetry/proto/collector/metrics/v1/metrics_service.proto; \
    go get golang.org/x/text && go mod tidy; \
    CGO_ENABLED=0 GOOS=linux GOARCH=amd64 \
        go build -trimpath -ldflags "-s -w" -o /out/otel-exporter .

# ---------------------------------------------------------------------------
# Stage 1: build - download Node.js + the XorMon NG tarball, prune, build venv
# ---------------------------------------------------------------------------
FROM ubuntu:27.04@sha256:158da66495647cbf4d8b6d341dcb76e7d85f97baa4e3e86712817d50692d392c AS build

ARG BUILD_VERSION
# Node.js and npm are build tools here only: they prune and patch node_modules
# below. The runtime image runs everything on bun and ships neither.
ARG NODE_VERSION=24.22.3
ARG DEBIAN_FRONTEND=noninteractive

# build-only tooling (never lands in the final image)
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    xz-utils \
    python3 \
    python3-venv \
    python3-dev \
    build-essential \
    libpq-dev \
    libdbi-perl \
    unixodbc-dev \
    libcrypt-dev \
    cpanminus \
    libtest-output-perl \
    libcapture-tiny-perl \
    && rm -rf /var/lib/apt/lists/*

# DBD::ODBC (SQL Server monitoring) was dropped from the Ubuntu 26.10 archive.
# Build it from the pinned CPAN tarball (sha256-checked, no index lookup) into
# /usr/local (default site perl dir), which the runtime stage copies wholesale. Links libodbc.so.2, provided by runtime unixodbc.
ARG DBD_ODBC_URL=https://cpan.metacpan.org/authors/id/M/MJ/MJEVANS/DBD-ODBC-1.61.tar.gz
ARG DBD_ODBC_SHA256=96def438c9610d72d0e24d007ea0eacd0059b5203c17eadb623bdea22fa9f40a
RUN curl -fsSL --proto "=https" --proto-redir "=https" "${DBD_ODBC_URL}" -o /tmp/dbd-odbc.tar.gz \
    && echo "${DBD_ODBC_SHA256}  /tmp/dbd-odbc.tar.gz" | sha256sum -c - \
    && cpanm --notest /tmp/dbd-odbc.tar.gz \
    && rm -rf /tmp/dbd-odbc.tar.gz /root/.cpanm /usr/local/man /usr/local/lib/*/perl/*/perllocal.pod

# Node.js 24 (glibc prebuilt) into /opt/node, a build-only location: the runtime
# stage copies /usr/local (DBD::ODBC above) but not /opt/node.
RUN mkdir /opt/node \
    && curl -fsSL --proto "=https" --proto-redir "=https" \
        "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" -o /tmp/node.tar.xz \
    && tar xf /tmp/node.tar.xz -C /opt/node --strip-components=1 \
    && rm /tmp/node.tar.xz
ENV PATH=/opt/node/bin:$PATH
RUN node -v && npm -v

# XorMon NG application tarball (content sits at archive root, no version dir)
ADD https://xormon.com/download-static/xormon-ng/xormon-ng-${BUILD_VERSION}.tar.gz /tmp/xormon-ng.tar.gz
RUN mkdir -p /opt/xormon-ng \
    && tar xzf /tmp/xormon-ng.tar.gz -C /opt/xormon-ng \
    && rm /tmp/xormon-ng.tar.gz

# Prune for a lean, amd64-only image
WORKDIR /opt/xormon-ng
RUN set -eux; \
    # source maps are not used at runtime (~257MB)
    find . -name '*.map' -delete; \
    # drop the prebuilt Go binaries of every architecture (~78MB saved): the
    # amd64 ones are replaced by the GOBUILD rebuilds copied in below. Discover
    # binaries dynamically so upstream adding/removing a binary or arch doesn't
    # break the build, then mark whatever remains (agent-aix-ppc64) executable.
    cd server-nest/microservices/linux-go/bin; \
    rm -f -- *-amd64 *-arm64 *-ppc64le *-s390x *-arm; \
    find . -maxdepth 1 -type f -exec chmod +x {} +; \
    cd /opt/xormon-ng; \
    # the prebuilt otel-exporter-<arch> files are replaced by the GOBUILD one.
    rm -f -- server-nest/microservices/otel-exporter/bin/*-amd64 \
             server-nest/microservices/otel-exporter/bin/*-arm64 \
             server-nest/microservices/otel-exporter/bin/*-ppc64le \
             server-nest/microservices/otel-exporter/bin/*-s390x; \
    rm -rf server-nest/microservices/linux-go/simulator \
           server-nest/microservices/linux-go/go.mod \
           server-nest/microservices/linux-go/go.sum; \
    # TypeScript sources + type declarations + compiled tests (runtime uses dist/)
    find . -type f \( -name '*.ts' -o -name '*.tsbuildinfo' -o -name '*.spec.js' -o -name '*.test.js' \) -delete; \
    rm -rf server-nest/microservices/node/src; \
    # analyzer dev artifacts (notebooks, tests) - runtime keeps the .py services
    rm -rf server-nest/microservices/analyzer/tests; \
    find server-nest/microservices/analyzer -name '*.ipynb' -delete; \
    # drop the shipped static TLS keypair (a shared, publicly-known private
    # key). A unique self-signed cert is generated at startup instead, so no
    # private key is baked into the image.
    rm -f server-nest/ssl/xormon.key server-nest/ssl/xormon.crt

# Go binaries rebuilt in GOBUILD (see above)
COPY --from=GOBUILD --chmod=755 /out/linux-router /out/linux-service /out/xormon-agent /opt/xormon-ng/server-nest/microservices/linux-go/bin/
COPY --from=GOBUILD --chmod=755 /out/otel-exporter /opt/xormon-ng/server-nest/microservices/otel-exporter/bin/
# The process manager starts these by path; fail the build if upstream changes
# the paths it runs, rather than ship services that cannot start.
RUN set -eux; \
    cd /opt/xormon-ng/server-nest; \
    f=dist/service/microservices/microservices.service.js; \
    grep -q 'linux-go/bin/xormon-agent' "$f"; \
    grep -q "otelLabel = 'otel-exporter'" "$f"; \
    grep -qF 'microservices/${otelLabel}/bin/${otelLabel}' "$f"; \
    for b in linux-go/bin/linux-router linux-go/bin/linux-service linux-go/bin/xormon-agent \
             otel-exporter/bin/otel-exporter; do \
        test -x "microservices/$b"; \
    done

# Drop bundled devDependencies (typescript, jest, eslint, @nestjs/cli, ...);
# pm2 and all 61 runtime deps are kept. Needs registry access: npm 11 fetches
# packuments for entries it flags invalid (debug, ws, ...) even when they are
# already installed, so a --network=none prune fails with EAI_AGAIN. The tree is
# not modified by the fetches; --prefer-offline keeps them to the minimum.
RUN set -eux; \
    cd /opt/xormon-ng/server-nest; \
    npm prune --omit=dev --prefer-offline --no-audit --no-fund; \
    # package-lock.json is kept for now: the patch step below feeds it to
    # "bun audit" and removes it afterwards.
    # drop docs/changelogs from the remaining runtime packages (keep LICENSE)
    find node_modules -type f \( -iname '*.md' -o -iname '*.markdown' -o -iname 'CHANGELOG*' \) -delete; \
    # drop test/example/CI dirs shipped inside packages (never imported at runtime)
    find node_modules -type d \( -name test -o -name tests -o -name __tests__ \
       -o -name example -o -name examples -o -name .github -o -name coverage \) \
       -prune -exec rm -rf {} +

# glob 10/13 -> 14 (GHSA-3g3m-2fjr-6pw4, fixed only in 14), a major upgrade
# the in-major policy below does not make. typeorm calls glob.sync() only, which
# 14 keeps; rimraf moves to 14 itself from 6.1.4. typeorm's is done with an npm
# override, not a hand swap: npm re-resolves only that glob against
# package-lock.json and drops what it no longer needs, and --ignore-scripts
# keeps it from rebuilding the prebuilt native modules. The override applies
# only while typeorm still declares an older glob.
# vega/vega-functions stay on 5: vega 6 uses top-level await, so the app's
# require("vega") throws ERR_REQUIRE_ASYNC_MODULE (see README).
RUN set -eux; \
    cd /opt/xormon-ng/server-nest; \
    node -e ' \
        const fs = require("fs"); \
        const j = JSON.parse(fs.readFileSync("package.json", "utf8")); \
        const t = JSON.parse(fs.readFileSync("node_modules/typeorm/package.json", "utf8")); \
        const g = (t.dependencies || {}).glob; \
        if (g && Number(g.replace(/^[^0-9]*/, "").split(".")[0]) < 14) { \
            j.overrides = { ...j.overrides, typeorm: { ...(j.overrides || {}).typeorm, glob: "^14.0.6" } }; \
            fs.writeFileSync("package.json", JSON.stringify(j, null, 2) + "\n"); }'; \
    # The app's dataSource entity/subscriber/migration globs must find the same
    # files and classes with the new glob as with the old one.
    chk=' \
        const { importClassesFromDirectories: load } = require("./node_modules/typeorm/util/DirectoryExportedClassesLoader"); \
        const { glob } = require("./node_modules/typeorm/node_modules/glob"); \
        const d = process.cwd() + "/dist"; \
        (async () => { for (const p of [d + "/**/**.entity{.ts,.js}", d + "/**/*.subscriber{.ts,.js}", \
                                        d + "/**/*.migration{.ts,.js}", "dist/entity/**/*.entity.js"]) { \
            const f = glob.sync(p).sort(), c = await load({ log() {} }, [p]); \
            if (!f.length) throw new Error("no files for " + p); \
            console.log(p, f.length, c.length, f.join(",")); } })() \
            .catch(e => { console.error(e); process.exit(1); });'; \
    node -e "$chk" > /tmp/glob-before.txt; \
    npm install --omit=dev --ignore-scripts --prefer-offline --no-audit --no-fund; \
    # rimraf 6.1.4+ depends on glob 14, so an in-range update moves the
    # top-level glob 13 (rimraf's) to 14 the same way.
    npm update rimraf --omit=dev --ignore-scripts --prefer-offline --no-audit --no-fund; \
    echo "npm-major: rimraf $(node -p 'require("./node_modules/rimraf/package.json").version')"; \
    echo "npm-major: typeorm glob $(node -p 'require("./node_modules/typeorm/node_modules/glob/package.json").version')"; \
    node -e "$chk" > /tmp/glob-after.txt; \
    cmp /tmp/glob-before.txt /tmp/glob-after.txt; \
    rm -f /tmp/glob-before.txt /tmp/glob-after.txt; \
    rm -rf /root/.npm

# tar 7 -> 8 and glob 7 -> 14, majors the in-major policy below does not make.
# - tar is the app's own dependency; most tar advisories against 7.5.22 are
#   fixed only in 8. The app calls it in one file (confporter.js, config
#   export/import of a user-supplied archive): tar.create({gzip, file, cwd})
#   and tar.x({file, sync, cwd}). tar 8 dropped "sync"; it is ignored and the
#   app awaits the call, so the import behaves the same. tar 8 has no
#   dependencies. Archives move between instances, so 7 and 8 were checked to
#   read each other's output.
# - glob 7.2.3 (CVE-2026-144291, fixed in 14.0.6) sits under archiver-utils 2
#   and 3 (exceljs -> archiver, zip-stream), which call only glob.sync(), kept
#   by 14; it is installed with its dependencies nested under it. The third
#   copy belongs to the rimraf 2 under fstream (exceljs -> unzipper), which
#   needs glob 7's callback API; fstream only passes rimraf literal paths it
#   created, so that rimraf gets globbing off by default and its glob 7 tree
#   is removed.
# major-swap-check.js runs every caller the way the app reaches it, before and
# after; the outputs must match.
COPY --chmod=644 major-swap-check.js /tmp/major-swap-check.js
RUN set -eux; \
    cd /opt/xormon-ng/server-nest; \
    # the app must still call tar only in confporter.js, and only as above
    test "$(grep -rl 'require("tar")' dist | tr '\n' ' ')" = "dist/service/confporter/confporter.js "; \
    test "$(grep -oE 'tar\.[a-zA-Z]+\(' dist/service/confporter/confporter.js | sort -u | tr '\n' ' ')" = "tar.create( tar.x( "; \
    node /tmp/major-swap-check.js > /tmp/swap-before.txt; \
    work="$(mktemp -d)"; \
    npm install --prefix "$work" "tar@^8.1.5" "glob@^14.0.8" --ignore-scripts --no-audit --no-fund --silent; \
    nmw="$work/node_modules"; \
    deps="$(ls "$nmw" | grep -vxE 'tar|glob|\.bin|\.package-lock\.json')"; \
    echo "npm-major: tar $(node -p 'require("./node_modules/tar/package.json").version') -> $(node -p "require('$nmw/tar/package.json').version")"; \
    rm -rf node_modules/tar; \
    cp -a "$nmw/tar" node_modules/tar; \
    for d in node_modules/archiver-utils/node_modules node_modules/zip-stream/node_modules; do \
        echo "npm-major: $d/glob $(node -p "require('./$d/glob/package.json').version") -> $(node -p "require('$nmw/glob/package.json').version")"; \
        rm -rf "$d/glob"; \
        cp -a "$nmw/glob" "$d/glob"; \
        mkdir "$d/glob/node_modules"; \
        for dep in $deps; do cp -a "$nmw/$dep" "$d/glob/node_modules/"; done; \
    done; \
    r=node_modules/fstream/node_modules/rimraf/rimraf.js; \
    test "$(node -p "require('./node_modules/fstream/node_modules/rimraf/package.json').version")" = 2.7.1; \
    sed -i 's/^  if (options.glob === false) {$/  if (options.disableGlob === undefined) options.disableGlob = true\n  if (options.glob === false) {/' "$r"; \
    test "$(grep -c 'options.disableGlob === undefined' "$r")" -eq 1; \
    rm -rf node_modules/fstream/node_modules/glob node_modules/fstream/node_modules/minimatch \
           node_modules/fstream/node_modules/brace-expansion; \
    echo "npm-major: fstream rimraf without glob"; \
    node /tmp/major-swap-check.js > /tmp/swap-after.txt; \
    cmp /tmp/swap-before.txt /tmp/swap-after.txt; \
    rm -rf "$work" /root/.npm /tmp/swap-before.txt /tmp/swap-after.txt /tmp/major-swap-check.js

# Patch vulnerable runtime npm packages. The upgrade list is generated at build
# time by "bun audit" instead of being maintained by hand, so new advisories are
# picked up on rebuild without editing this file.
#
# "bun audit fix --dry-run --json" reads package.json + package-lock.json only:
# it is read-only, writes no files and needs no node_modules, so the vendored
# tree is never re-resolved. That matters - a real "bun audit fix" (or npm audit
# fix) would reinstall, and this tarball ships prebuilt native modules (canvas,
# cpu-features, ssh2) that cannot be rebuilt in this stage; canvas fails node-gyp
# outright. Hence generate-then-patch rather than letting a package manager
# rewrite the tree.
#
# Policy is unchanged from the hand-maintained list this replaces: apply fixes
# that stay inside the same major (same major.minor for 0.x), as a caret range so
# npm still resolves the newest SemVer-compatible release. bun also reports fixes
# it declines because some dependent pins a tighter range ("blocked", e.g.
# engine.io wanting ws@~8.20.1); those are applied too when they stay within the
# major, which is what the manual list already did. Fixes needing a major bump are
# skipped and tracked in README: nodemailer, pm2, uuid 8, vega/vega-functions.
# The glob majors are made in the step above.
#
# Every copy of a package compatible with the resolved version (same major, or
# same major.minor for 0.x) is replaced in place anywhere in node_modules, with
# its bundled node_modules/ preserved; the rest of the tree is untouched. Runs
# after the prune above so npm sees the pristine vendored tree.
RUN --mount=type=bind,from=bun,source=/usr/local/bin/bun,target=/usr/bin/bun \
    set -eux; \
    cd /opt/xormon-ng/server-nest; \
    work=/tmp/npmpatch; \
    ckey() { case "$1" in 0.*) echo "$1" | cut -d. -f1-2;; *) echo "${1%%.*}";; esac; }; \
    # bun exits 1 whenever any advisory is left unfixed, which is the normal
    # state here (the major-bump exclusions above), so the status is ignored.
    # The parse below is the real guard: a network failure or a changed output
    # format yields unusable JSON and fails the build instead of silently
    # skipping every patch. The "migrated lockfile" notice goes to stderr, so
    # stdout is clean JSON.
    bun audit fix --dry-run --json 2>/dev/null > /tmp/audit.json || :; \
    node -e 'const a=JSON.parse(require("fs").readFileSync("/tmp/audit.json","utf8"));if(!Array.isArray(a.fixes)||!Array.isArray(a.blocked))throw new Error("unexpected bun audit output");const k=v=>v.startsWith("0.")?v.split(".").slice(0,2).join("."):v.split(".")[0];const s=new Set();for(const f of a.fixes)s.add(f.name+"@^"+f.to);for(const b of a.blocked)if(k(b.from)===k(b.to))s.add(b.name+"@^"+b.to);console.log([...s].sort().join("\n"))' > /tmp/specs.txt; \
    echo "npm-patch: bun audit proposes $(grep -c . /tmp/specs.txt || true) in-major upgrades"; \
    for spec in $(cat /tmp/specs.txt); do \
        name="${spec%@*}"; \
        # skip advisories against devDependencies the prune above already removed
        find node_modules -type d -path "*node_modules/$name" | grep -q . || continue; \
        rm -rf "$work"; mkdir -p "$work/x"; \
        npm pack "$spec" --pack-destination "$work" >/dev/null; \
        tar xzf "$work"/*.tgz -C "$work/x" --strip-components=1; \
        ver="$(node -pe "require('$work/x/package.json').version")"; \
        find node_modules -type d -path "*node_modules/$name" | while read -r d; do \
            inst="$(node -pe "require('./$d/package.json').version" 2>/dev/null)" || continue; \
            [ "$(ckey "$inst")" = "$(ckey "$ver")" ] || continue; \
            [ "$inst" = "$ver" ] && continue; \
            [ "$(printf '%s\n%s\n' "$inst" "$ver" | sort -V | head -n1)" = "$ver" ] && continue; \
            rm -rf "$work/nm"; \
            [ -d "$d/node_modules" ] && mv "$d/node_modules" "$work/nm"; \
            rm -rf "$d"; mkdir -p "$d"; cp -a "$work/x/." "$d/"; \
            [ -d "$work/nm" ] && mv "$work/nm" "$d/node_modules"; \
            echo "npm-patch: $d $inst -> $ver"; \
        done; \
    done; \
    rm -rf "$work" /tmp/audit.json /tmp/specs.txt; \
    rm -f package-lock.json; \
    # re-strip docs/tests that the freshly fetched packages re-introduce
    find node_modules -type f \( -iname '*.md' -o -iname '*.markdown' -o -iname 'CHANGELOG*' \) -delete; \
    find node_modules -type d \( -name test -o -name tests -o -name __tests__ \
       -o -name example -o -name examples -o -name .github -o -name coverage \) \
       -prune -exec rm -rf {} +

# Python venv for the analyzer microservice (prediction / anomaly detection).
# pip is kept - the analyzer runs `pip freeze` to self-check at runtime.
RUN python3 -m venv /opt/xormon-ng/server-nest/venv \
    && /opt/xormon-ng/server-nest/venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/xormon-ng/server-nest/venv/bin/pip install --no-cache-dir \
       -r /opt/xormon-ng/server-nest/microservices/analyzer/requirements/requirements.txt \
    && find /opt/xormon-ng/server-nest/venv -type d -name tests -prune -exec rm -rf {} + \
    && find /opt/xormon-ng/server-nest/venv -depth -type d -name '__pycache__' -exec rm -rf {} +

# ---------------------------------------------------------------------------
# Stage 2: runtime
# ---------------------------------------------------------------------------
FROM ubuntu:27.04@sha256:158da66495647cbf4d8b6d341dcb76e7d85f97baa4e3e86712817d50692d392c

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/xormon-ng"
LABEL org.opencontainers.image.description="XorMon NG is a unified full-stack infrastructure performance and capacity monitoring tool"

ARG DEBIAN_FRONTEND=noninteractive

ENV NODE_ENV=production
ENV DOCKER=1
ENV PYTHONUNBUFFERED=1

# create file to see if this is the firstrun when started
RUN touch /firstrun

# runtime-only dependencies. dist-upgrade patches all base-image packages
# (libc6, libxml2, libgcrypt20, util-linux, ...) to the latest security
# releases - robust across rebuilds, no version pinning to go stale.
RUN apt-get update \
    && apt-get dist-upgrade -y \
    && apt-get install -y --no-install-recommends \
    bash \
    ca-certificates \
    curl \
    tzdata \
    procps \
    iproute2 \
    iputils-ping \
    openssh-client \
    gnupg \
    python3 \
    libgomp1 \
    libatomic1 \
    snmp \
    libsnmp-perl \
    sblim-wbemcli \
    libaio1t64 \
    perl \
    libtimedate-perl \
    libxml-simple-perl \
    libxml-sax-perl \
    libxml-libxml-perl \
    libxml-parser-perl \
    liblwp-protocol-https-perl \
    libwww-perl \
    libjson-perl \
    libjson-xs-perl \
    libdbi-perl \
    libdbd-pg-perl \
    libarchive-zip-perl \
    libtext-template-perl \
    libterm-readkey-perl \
    libuuid-perl \
    unixodbc \
    openssl \
    && rm -rf /var/lib/apt/lists/* \
       /usr/share/doc/* /usr/share/man/* /usr/share/locale/* \
       /var/cache/debconf/*-old /var/log/* \
    # pebble (Canonical's service manager) ships in the ubuntu base rootfs but
    # is unused here and unnecessary attack surface - remove it
       /usr/bin/pebble

# DBD::ODBC (site perl) from the build stage. Node.js and npm stay behind in the
# build stage's /opt/node.
COPY --from=build /usr/local /usr/local

# bun is the only JavaScript runtime. The app, startup.sh and xormon.sh call
# "node" and "npm run" by name, so small shims hand those to bun (see bun-node
# and bun-npm). bun-cluster-online.js is preloaded into every bun process to
# make cluster workers report "online" the way Node does; without it the
# process manager never starts the microservices. The "--preload=<path>" form is
# required: with a space, "bun run <script>" stops parsing its arguments.
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY --chmod=755 bun-node /usr/local/bin/node
COPY --chmod=755 bun-npm /usr/local/bin/npm
COPY --chmod=644 bun-cluster-online.js /usr/local/lib/bun-cluster-online.js
ENV BUN_OPTIONS="--preload=/usr/local/lib/bun-cluster-online.js"

# Self-check of the shims and of the cluster behaviour the process manager
# relies on: a forked worker that never loads node:cluster must still come
# online, and its messages must reach the primary. Fails the build if a bun
# upgrade changes any of this.
RUN set -eux; \
    bun --version; \
    node -v | grep -qE '^v[0-9]+\.'; \
    ! npm install 2>/dev/null; \
    cd "$(mktemp -d)"; \
    printf '%s\n' '{"name":"t","version":"1.0.0","scripts":{"t":"node -e \"console.log(40+2)\""}}' > package.json; \
    npm run t | grep -qx 42; \
    echo 'setInterval(() => process.send({ ping: 1 }), 200);' > w.js; \
    printf '%s\n' \
        'const c = require("cluster");' \
        'c.setupPrimary({ exec: __dirname + "/w.js", silent: true });' \
        'const w = c.fork(); let online = false;' \
        'w.once("online", () => { online = true; });' \
        'w.on("message", () => { if (online) { console.log("cluster ok"); process.exit(0); } });' \
        'setTimeout(() => { console.error("cluster worker never came online"); process.exit(1); }, 10000);' \
        > p.js; \
    node p.js; \
    cd /; rm -rf /tmp/tmp.*

# setup default user
RUN groupadd xormon \
    && useradd -m -g xormon -s /bin/bash xormon

# expose ports for the web UI (HTTPS) and the agent/data receiver
EXPOSE 8443 8162

# pruned application (incl. node_modules, dist, perl-modules, mibs, venv)
COPY --from=build --chown=xormon:xormon /opt/xormon-ng /home/xormon/xormon-ng

COPY startup.sh /startup.sh
RUN chmod +x /startup.sh

# persist only the data dir (upstream-accurate; avoids shadowing the app)
VOLUME [ "/home/xormon/xormon-ng/server-nest/files" ]

ENTRYPOINT [ "/startup.sh" ]
