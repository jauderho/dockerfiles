
# bun: the only JavaScript engine in both stages (1.5+ for compile --aot).
FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8 AS bun

# GOBUILD: rebuild the Go binaries from the source tarball (the prebuilt ones
# embed an old Go stdlib and x/* modules).
FROM golang:1.27.5@sha256:3e9fdd830830e9c6005d172aefd8a14aa1fd193c9975c6cb244b7810173f6d1a AS GOBUILD

ARG BUILD_VERSION
ARG DEBIAN_FRONTEND=noninteractive
# protoc-gen-go matches google.golang.org/protobuf in upstream's go.mod.
ARG PROTOC_GEN_GO_VERSION=v1.36.12
ARG PROTOC_GEN_GO_GRPC_VERSION=v1.6.2

RUN apt-get update \
    && apt-get install -y --no-install-recommends protobuf-compiler libprotobuf-dev \
    && rm -rf /var/lib/apt/lists/* \
    && go install "google.golang.org/protobuf/cmd/protoc-gen-go@${PROTOC_GEN_GO_VERSION}" \
    && go install "google.golang.org/grpc/cmd/protoc-gen-go-grpc@${PROTOC_GEN_GO_GRPC_VERSION}"

ADD https://xormon.com/download-static/xormon-ng/xormon-ng-${BUILD_VERSION}-source.tar.gz /tmp/xormon-ng-source.tar.gz
RUN mkdir /src /out \
    && tar xzf /tmp/xormon-ng-source.tar.gz -C /src \
       server-nest/microservices/linux-go server-nest/src/otel-exporter \
    && rm /tmp/xormon-ng-source.tar.gz

# Output names are the ones the app runs (agent -> xormon-agent): verify.js skips
# upstream's rename when DOCKER is set.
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

FROM ubuntu:27.04@sha256:b64697216c22662a1a233b17efe743e2776cc7f2f01dfa708741ecff17e263a1 AS build

ARG BUILD_VERSION
ARG DEBIAN_FRONTEND=noninteractive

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

# DBD::ODBC is gone from Ubuntu since 26.10: build it into /usr/local, which the
# runtime stage copies wholesale.
ARG DBD_ODBC_URL=https://cpan.metacpan.org/authors/id/M/MJ/MJEVANS/DBD-ODBC-1.61.tar.gz
ARG DBD_ODBC_SHA256=96def438c9610d72d0e24d007ea0eacd0059b5203c17eadb623bdea22fa9f40a
RUN curl -fsSL --proto "=https" --proto-redir "=https" "${DBD_ODBC_URL}" -o /tmp/dbd-odbc.tar.gz \
    && echo "${DBD_ODBC_SHA256}  /tmp/dbd-odbc.tar.gz" | sha256sum -c - \
    && cpanm --notest /tmp/dbd-odbc.tar.gz \
    && rm -rf /tmp/dbd-odbc.tar.gz /root/.cpanm /usr/local/man /usr/local/lib/*/perl/*/perllocal.pod

# Not /usr/local: that is copied wholesale into the runtime stage.
COPY --from=bun /usr/local/bin/bun /opt/bun/bin/bun
COPY --chmod=644 nm.js major-swap-check.js /opt/bun/lib/
ENV PATH=/opt/bun/bin:$PATH

ADD https://xormon.com/download-static/xormon-ng/xormon-ng-${BUILD_VERSION}.tar.gz /tmp/xormon-ng.tar.gz
RUN mkdir -p /opt/xormon-ng \
    && tar xzf /tmp/xormon-ng.tar.gz -C /opt/xormon-ng \
    && rm /tmp/xormon-ng.tar.gz

WORKDIR /opt/xormon-ng
RUN set -eux; \
    find . -name '*.map' -delete; \
    # Prebuilt Go binaries of every arch go; GOBUILD's replace the amd64 ones.
    cd server-nest/microservices/linux-go/bin; \
    rm -f -- *-amd64 *-arm64 *-ppc64le *-s390x *-arm; \
    find . -maxdepth 1 -type f -exec chmod +x {} +; \
    cd /opt/xormon-ng; \
    rm -f -- server-nest/microservices/otel-exporter/bin/*-amd64 \
             server-nest/microservices/otel-exporter/bin/*-arm64 \
             server-nest/microservices/otel-exporter/bin/*-ppc64le \
             server-nest/microservices/otel-exporter/bin/*-s390x; \
    rm -rf server-nest/microservices/linux-go/simulator \
           server-nest/microservices/linux-go/go.mod \
           server-nest/microservices/linux-go/go.sum; \
    find . -type f \( -name '*.ts' -o -name '*.tsbuildinfo' -o -name '*.spec.js' -o -name '*.test.js' \) -delete; \
    rm -rf server-nest/microservices/node/src; \
    rm -rf server-nest/microservices/analyzer/tests; \
    find server-nest/microservices/analyzer -name '*.ipynb' -delete; \
    # The shipped keypair is public; startup.sh generates a unique one.
    rm -f server-nest/ssl/xormon.key server-nest/ssl/xormon.crt

COPY --from=GOBUILD --chmod=755 /out/linux-router /out/linux-service /out/xormon-agent /opt/xormon-ng/server-nest/microservices/linux-go/bin/
COPY --from=GOBUILD --chmod=755 /out/otel-exporter /opt/xormon-ng/server-nest/microservices/otel-exporter/bin/
# Fail if upstream changes the paths the process manager runs.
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

# node_modules with nm.js: major swaps, then bun audit's in-major fixes, then prune.
# - glob 10/13 -> 14 (typeorm, rimraf) and 7 -> 14 (archiver-utils): GHSA-3g3m-2fjr-6pw4,
#   CVE-2026-144291. Callers use glob.sync() only.
# - tar 7 -> 8: only confporter.js calls it (tar.create, tar.x).
# - fstream's rimraf 2 gets only literal paths: globbing off, its glob 7 removed.
# major-swap-check.js output must not change. See README for what stays unfixed.
RUN set -eux; \
    cd /opt/xormon-ng/server-nest; \
    nm="bun /opt/bun/lib/nm.js"; \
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
    find node_modules -type f \( -iname '*.md' -o -iname '*.markdown' -o -iname 'CHANGELOG*' \) -delete; \
    find node_modules -type d \( -name test -o -name tests -o -name __tests__ \
       -o -name example -o -name examples -o -name .github -o -name coverage \) \
       -prune -exec rm -rf {} +; \
    rm -rf /root/.bun /tmp/swap-before.txt /tmp/swap-after.txt

# pip stays: the analyzer runs `pip freeze`.
RUN python3 -m venv /opt/xormon-ng/server-nest/venv \
    && /opt/xormon-ng/server-nest/venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/xormon-ng/server-nest/venv/bin/pip install --no-cache-dir \
       -r /opt/xormon-ng/server-nest/microservices/analyzer/requirements/requirements.txt \
    && find /opt/xormon-ng/server-nest/venv -type d -name tests -prune -exec rm -rf {} + \
    && find /opt/xormon-ng/server-nest/venv -depth -type d -name '__pycache__' -exec rm -rf {} +

FROM ubuntu:27.04@sha256:b64697216c22662a1a233b17efe743e2776cc7f2f01dfa708741ecff17e263a1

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

# startup.sh does first-run setup while /firstrun exists.
RUN touch /firstrun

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
       /usr/bin/pebble

COPY --from=build /usr/local /usr/local

# The app calls "node" and "npm run": the shims hand them to bun. bun-preload.js
# makes cluster workers come online as in Node and routes workers to the AOT
# program. Use --preload=<path>: with a space, "bun run" stops parsing args.
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY --chmod=755 bun-node /usr/local/bin/node
COPY --chmod=755 bun-npm /usr/local/bin/npm
COPY --chmod=644 bun-preload.js /usr/local/lib/bun-preload.js
ENV BUN_OPTIONS="--preload=/usr/local/lib/bun-preload.js"

# Fails if a bun upgrade breaks the shims or cluster "online".
RUN set -eux; \
    bun --version; \
    node -v | grep -qE '^v[0-9]+\.'; \
    # ("! cmd" never trips set -e)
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

RUN groupadd xormon \
    && useradd -m -g xormon -s /bin/bash xormon

EXPOSE 8443 8162

COPY --from=build --chown=xormon:xormon /opt/xormon-ng /home/xormon/xormon-ng

# AOT program for the workers (see aot-entry.js and AGENTS.md), run by bun
# --aot-program-file; the process manager and CLI scripts stay on plain bun.
# --no-compile-runtime leaves bun's runtime out (68 MB). --compile-in-place ties
# it to this path; TypeORM loads entities from disk by glob.
# --no-compile-function-source saves 43 MB (fn.toString() is "[native code]").
# The check fails unless cluster and child_process forks run it, come online
# and use IPC.
COPY --chmod=644 aot-entry.js /home/xormon/xormon-ng/server-nest/aot-entry.js
RUN set -eux; \
    cd /home/xormon/xormon-ng/server-nest; \
    BUN_OPTIONS= bun build --compile --aot --no-compile-runtime --compile-in-place \
        --aot-allow-code-from-disk --no-compile-function-source aot-entry.js --outfile /usr/local/lib/xormon-aot; \
    cd "$(mktemp -d)"; \
    printf '%s\n' \
        'const c = require("cluster"), cp = require("child_process");' \
        'const d = "/home/xormon/xormon-ng/server-nest/dist/";' \
        'const env = { ...process.env, XORMON_AOT_SELFTEST: "1" }, execArgv = ["--require", d + "process-manager/workerPreload.js"];' \
        'const fail = (m) => { console.error(m); process.exit(1); };' \
        'const check = (m, s) => { if (m.script !== d + s) fail("not routed: " + JSON.stringify(m)); };' \
        'c.setupPrimary({ exec: d + "main.js", execArgv, silent: true });' \
        'const w = c.fork(env); let online = false;' \
        'w.once("online", () => { online = true; });' \
        'w.once("message", (m) => {' \
        '  if (!online) fail("aot cluster worker not online"); check(m, "main.js");' \
        '  cp.fork(d + "tasks-server/main.js", [], { env, execArgv }).once("message", (m) => { check(m, "tasks-server/main.js"); console.log("aot ok"); process.exit(0); });' \
        '});' \
        'setTimeout(() => fail("aot workers never answered"), 30000);' \
        > p.js; \
    node p.js | grep -qx 'aot ok'; \
    cd /; rm -rf /tmp/tmp.* /root/.bun

COPY startup.sh /startup.sh
RUN chmod +x /startup.sh \
	&& dpkg --purge apt $(dpkg-query -Wf '${Package} ' 'libapt-*') && rm -rf /etc/apt /var/lib/apt /var/cache/apt /var/log/apt

VOLUME [ "/home/xormon/xormon-ng/server-nest/files" ]

ENTRYPOINT [ "/startup.sh" ]
