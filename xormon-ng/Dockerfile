#!/usr/bin/docker build .
#
# VERSION               1.0

# ---------------------------------------------------------------------------
# bun - the only JavaScript engine and package tool in either stage. The
# build stage uses it to prune and patch node_modules (including "bun audit",
# which generates the npm upgrade list); the runtime stage runs the app on it.
# Neither stage has Node.js or npm.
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
# Stage 1: build - download the XorMon NG tarball, prune and patch
# node_modules with bun, build the venv
# ---------------------------------------------------------------------------
FROM ubuntu:27.04@sha256:158da66495647cbf4d8b6d341dcb76e7d85f97baa4e3e86712817d50692d392c AS build

ARG BUILD_VERSION
ARG DEBIAN_FRONTEND=noninteractive

# build-only tooling (never lands in the final image)
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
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

# bun does all the node_modules work below; neither stage has Node.js or npm.
# It sits in /opt/bun, not /usr/local: the runtime stage copies /usr/local
# (DBD::ODBC above) wholesale and takes its own copy of bun.
COPY --from=bun /usr/local/bin/bun /opt/bun/bin/bun
COPY --chmod=644 nm.js major-swap-check.js /opt/bun/lib/
ENV PATH=/opt/bun/bin:$PATH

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

# node_modules: majors, bun audit patches, prune, all with nm.js (see its header).
# Majors the in-major audit policy does not make:
# - glob 10 (typeorm) and 13 (rimraf) -> 14 (GHSA-3g3m-2fjr-6pw4, fixed only in
#   14). typeorm calls glob.sync() only, which 14 keeps; rimraf uses glob 14
#   itself from 6.1.4, so it moves to the newest release in its package.json range.
# - tar 7 -> 8: most tar advisories against 7.5.22 are fixed only in 8. The app
#   calls it only in confporter.js (config export/import): tar.create({gzip,
#   file, cwd}) and tar.x({file, sync, cwd}). tar 8 ignores "sync" and the app
#   awaits the call. 7 and 8 read each other's archives.
# - glob 7.2.3 (CVE-2026-144291, fixed in 14.0.6) under archiver-utils 2 and 3
#   (exceljs -> archiver, zip-stream), which call only glob.sync(). The third
#   copy is under fstream's rimraf 2 (exceljs -> unzipper), which needs glob 7's
#   callback API; fstream only passes it literal paths, so that rimraf gets
#   globbing off by default and its glob is removed, dependency included.
# major-swap-check.js runs every caller of these the way the app reaches it;
# its output must not change. vega/vega-functions stay on 5: vega 6 uses
# top-level await, so the app's require("vega") fails (see README).
# Then bun audit's in-major fixes (policy unchanged from the hand-maintained
# list it replaced; majors it skips are tracked in README). Finally every
# declared dependency must resolve, and anything unreachable (devDependencies,
# what replaced versions needed) goes.
RUN set -eux; \
    cd /opt/xormon-ng/server-nest; \
    nm="bun /opt/bun/lib/nm.js"; \
    # the app must still call tar only in confporter.js, and only as above
    test "$(grep -rl 'require("tar")' dist | tr '\n' ' ')" = "dist/service/confporter/confporter.js "; \
    test "$(grep -oE 'tar\.[a-zA-Z]+\(' dist/service/confporter/confporter.js | sort -u | tr '\n' ' ')" = "tar.create( tar.x( "; \
    bun /opt/bun/lib/major-swap-check.js > /tmp/swap-before.txt; \
    $nm place "glob@^14.0.6" node_modules/typeorm/node_modules/glob; \
    $nm place "rimraf@$(bun -p 'require("./package.json").dependencies.rimraf')" node_modules/rimraf; \
    $nm place "tar@^8.1.5" node_modules/tar; \
    $nm place "glob@^14.0.8" node_modules/archiver-utils/node_modules/glob node_modules/zip-stream/node_modules/glob; \
    r=node_modules/fstream/node_modules/rimraf; \
    test "$(bun -p "require('./$r/package.json').version")" = 2.7.1; \
    sed -i 's/^  if (options.glob === false) {$/  if (options.disableGlob === undefined) options.disableGlob = true\n  if (options.glob === false) {/' "$r/rimraf.js"; \
    test "$(grep -c 'options.disableGlob === undefined' "$r/rimraf.js")" -eq 1; \
    rm -rf node_modules/fstream/node_modules/glob; \
    bun -e "const f = '$r/package.json', j = require('./' + f); delete j.dependencies.glob; require('fs').writeFileSync(f, JSON.stringify(j, null, 2) + '\\n')"; \
    $nm prune; \
    bun /opt/bun/lib/major-swap-check.js > /tmp/swap-after.txt; \
    cmp /tmp/swap-before.txt /tmp/swap-after.txt; \
    $nm audit; \
    rm -f package-lock.json; \
    $nm prune; \
    # docs, changelogs and test/example/CI dirs are never used at runtime (LICENSE stays)
    find node_modules -type f \( -iname '*.md' -o -iname '*.markdown' -o -iname 'CHANGELOG*' \) -delete; \
    find node_modules -type d \( -name test -o -name tests -o -name __tests__ \
       -o -name example -o -name examples -o -name .github -o -name coverage \) \
       -prune -exec rm -rf {} +; \
    rm -rf /root/.bun /tmp/swap-before.txt /tmp/swap-after.txt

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

# DBD::ODBC (site perl) from the build stage. The build stage's bun and helper
# scripts in /opt/bun stay behind.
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
# JavaScriptCore without its optimizing JITs (DFG, FTL) and with a later
# baseline JIT: startup code runs often enough to get compiled and kept, and
# that cost ~0.7 GiB over Node at idle. This puts idle memory just under Node's
# with the same API latency (see AGENTS.md "Known bun differences").
ENV BUN_JSC_useDFGJIT=false BUN_JSC_useFTLJIT=false \
    BUN_JSC_thresholdForJITAfterWarmUp=20000 BUN_JSC_thresholdForJITSoon=4000

# Self-check of the shims and of the cluster behaviour the process manager
# relies on: a forked worker that never loads node:cluster must still come
# online, and its messages must reach the primary. Fails the build if a bun
# upgrade changes any of this.
RUN set -eux; \
    bun --version; \
    node -v | grep -qE '^v[0-9]+\.'; \
    # (a "! cmd" never trips set -e, hence the explicit exit)
    if npm install 2>/dev/null; then exit 1; fi; \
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
