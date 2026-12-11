FROM --platform=$BUILDPLATFORM ghcr.io/jauderho/golang:1.27.5-alpine3.25@sha256:70b7fd5f2db2c299dae4cf70aacf83a0cd512d83d036d5a4a116a4fc8c62ec55 AS build

WORKDIR /go/src/github.com/snyk/driftctl/

ARG BUILD_VERSION
ARG GIT_URL=https://github.com/jauderho/driftctl.git

ARG TARGETOS
ARG TARGETARCH
ARG TARGETVARIANT

ENV CGO_ENABLED=0
ENV GOOS=${TARGETOS}
ENV GOARCH=${TARGETARCH}

RUN test -n "${BUILD_VERSION}" \
	&& apk update \
	&& apk upgrade -a \
	&& apk add --no-cache ca-certificates git gcc musl-dev \
	&& update-ca-certificates \
	&& git clone --depth 1 ${GIT_URL} /go/src/github.com/snyk/driftctl \
	&& cd /go/src/github.com/snyk/driftctl \
	&& go get -u golang.org/x/crypto golang.org/x/net golang.org/x/mod \
	&& go get -u github.com/go-git/go-git/v5 github.com/hashicorp/go-slug github.com/golang-jwt/jwt/v4 \
	&& go get -u github.com/hashicorp/go-getter@v1.7.9 \
	# Last genproto with asset/v1 and accesscontextmanager/type, which the pinned
	# cloud.google.com/go/asset still imports from it.
	&& go get google.golang.org/genproto@v0.0.0-20260803160001-6ac0973c030d \
	&& go mod tidy \
	&& GOARM="${TARGETVARIANT#v}" go build -v -trimpath -ldflags="-s -w -X github.com/snyk/driftctl/pkg/version.version=${BUILD_VERSION}" . 

WORKDIR /config

FROM scratch

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/driftctl"
LABEL org.opencontainers.image.description="driftctl measures infrastructure as code coverage, and tracks infrastructure drift"

COPY --from=build /etc/ssl/certs /etc/ssl/certs

COPY --from=build /go/src/github.com/snyk/driftctl/driftctl /usr/local/bin/driftctl
COPY --from=build /config /config

ENTRYPOINT ["/usr/local/bin/driftctl"]
CMD ["--help"]
