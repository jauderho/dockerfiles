FROM --platform=$BUILDPLATFORM ghcr.io/jauderho/golang:1.27.4-alpine3.24@sha256:85d8a2f69cbe03888be804a14a9bd8bf1a41be6f56edd7ae7d1c2bf43880cbfd AS build

WORKDIR /go/src/github.com/adguardteam/adguardhome/

ARG BUILD_VERSION
ARG ARCHIVE_URL=https://github.com/adguardteam/adguardhome/archive/
ARG GIT_URL=https://github.com/adguardteam/adguardhome.git

ARG TARGETOS
ARG TARGETARCH
ARG TARGETVARIANT

ENV CGO_ENABLED=0
ENV GOOS=${TARGETOS}
ENV GOARCH=${TARGETARCH}

RUN test -n "${BUILD_VERSION}" \
	&& apk update \
	&& apk upgrade -a \
	&& apk add --no-cache ca-certificates curl git gcc musl-dev \
	&& update-ca-certificates \
	&& git clone --depth 1 ${GIT_URL} --branch ${BUILD_VERSION} /go/src/github.com/adguardteam/adguardhome \
	&& cd /go/src/github.com/adguardteam/adguardhome \
	# The web UI is embedded into the binary at compile time via //go:embed build.
	# A fresh clone ships an empty build/ dir, so fetch the prebuilt frontend and
	# extract it into build/ before "go build" or the UI renders a blank screen.
	&& curl -fsSL --proto "=https" --proto-redir "=https" \
		"https://github.com/AdguardTeam/AdGuardHome/releases/download/${BUILD_VERSION}/AdGuardHome_frontend.tar.gz" \
		| tar xzf - -C /go/src/github.com/adguardteam/adguardhome \
	&& test -f /go/src/github.com/adguardteam/adguardhome/build/static/index.html \
	# TLS hardening: TLS 1.3 only, and no plain P-256 key exchange. The web UI,
	# DoH/DoH3, DoT and DoQ all clone the server tls.Config built in
	# internal/aghtls/defaultmanager.go (two literals), so patching those covers
	# every listener. A config-only route (override_tls_ciphers) cannot do this:
	# with MinVersion below 1.3, http2 panics on TLS 1.3-only cipher lists.
	# Fails the build if upstream moves the target.
	&& f=internal/aghtls/defaultmanager.go \
	&& test "$(grep -c 'MinVersion: *tls\.VersionTLS12,' "$f")" -eq 2 \
	&& sed -i 's/MinVersion: *tls\.VersionTLS12,/MinVersion: tls.VersionTLS13, CurvePreferences: []tls.CurveID{tls.X25519MLKEM768, tls.SecP384r1MLKEM1024, tls.SecP256r1MLKEM768, tls.X25519, tls.CurveP384, tls.CurveP521},/' "$f" \
	&& test "$(grep -c 'MinVersion: tls\.VersionTLS13, CurvePreferences:' "$f")" -eq 2 \
	&& ! grep -q 'VersionTLS1[012]' "$f" \
	&& go get -u golang.org/x/crypto golang.org/x/net \
	&& go mod tidy \
	&& GOARM="${TARGETVARIANT#v}" go build -v -trimpath -ldflags="-s -w -X github.com/AdguardTeam/AdGuardHome/internal/version.version=${BUILD_VERSION}" . \
	&& cp AdGuardHome /go/bin/AdGuardHome \
	&& go clean && go clean -cache && go clean -modcache 


# ----------------------------------------------------------------------------

# Files the alpine base used to provide (and that scratch lacks)
FROM build AS rootfs
RUN set -e; \
	apk add --no-cache tzdata; \
	mkdir -p -m 1777 /rootfs/tmp; \
	mkdir -p /rootfs/opt/adguardhome/conf /rootfs/opt/adguardhome/work && chown -R 65534:65534 /rootfs/opt/adguardhome; \
	mkdir -p /rootfs/usr/share && cp -a /usr/share/zoneinfo /rootfs/usr/share/zoneinfo


# ----------------------------------------------------------------------------

FROM scratch

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/adguardhome"
LABEL org.opencontainers.image.description="Network-wide ads & trackers blocking DNS server"

COPY --from=rootfs /rootfs/ /
COPY --from=build /etc/ssl/certs /etc/ssl/certs

ARG BUILD_VERSION


#COPY --chown=65534:65534 --from=build /go/src/github.com/adguardteam/adguardhome/AdGuardHome /opt/adguardhome/AdGuardHome
COPY --chown=65534:65534 --from=build /go/bin/AdGuardHome /opt/adguardhome/AdGuardHome


# 53     : TCP, UDP : DNS
# 67     :      UDP : DHCP (server)
# 68     :      UDP : DHCP (client)
# 80     : TCP      : HTTP (main)
# 443    : TCP, UDP : HTTPS, DNS-over-HTTPS (incl. HTTP/3), DNSCrypt (main)
# 853    : TCP, UDP : DNS-over-TLS, DNS-over-QUIC
# 3000   : TCP, UDP : HTTP(S) (alt, incl. HTTP/3)
# 5443   : TCP, UDP : DNSCrypt (alt)
# 6060   : TCP      : HTTP (pprof)
EXPOSE 53/tcp 53/udp 67/udp 68/udp 80/tcp 443/tcp 443/udp 853/tcp\
	853/udp 3000/tcp 3000/udp 5443/tcp 5443/udp 6060/tcp

WORKDIR /opt/adguardhome/work

ENTRYPOINT ["/opt/adguardhome/AdGuardHome"]

CMD [ \
	"--no-check-update", \
	"-c", "/opt/adguardhome/conf/AdGuardHome.yaml", \
	"-w", "/opt/adguardhome/work" \
]
