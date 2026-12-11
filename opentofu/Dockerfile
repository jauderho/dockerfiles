# Pinned to Go 1.26.5: 1.26.6 hits a compiler error on linux/arm64 (evaluate.go).
# Revisit with Go 1.26.7.
FROM --platform=$BUILDPLATFORM ghcr.io/jauderho/golang:1.27.5-alpine3.25@sha256:70b7fd5f2db2c299dae4cf70aacf83a0cd512d83d036d5a4a116a4fc8c62ec55 AS build

WORKDIR /go/src/github.com/opentofu/opentofu

ARG BUILD_VERSION
ARG ARCHIVE_URL=https://github.com/opentofu/opentofu/archive/
ARG GIT_URL=https://github.com/opentofu/opentofu.git

ENV GO111MODULE=on
ENV CGO_ENABLED=0

ARG TARGETOS
ARG TARGETARCH

RUN test -n "${BUILD_VERSION}" \
	&& apk update \
	&& apk upgrade -a \
	&& apk add --no-cache ca-certificates curl git \
	&& update-ca-certificates \
	&& git clone --depth 1 ${GIT_URL} --branch ${BUILD_VERSION} . \
	&& go install golang.org/x/tools/cmd/stringer@latest \
	&& go get -u golang.org/x/crypto golang.org/x/net golang.org/x/tools golang.org/x/mod google.golang.org/grpc go.opentelemetry.io/otel/sdk go.opentelemetry.io/otel/log go.opentelemetry.io/otel/exporters/otlp/otlplog/otlploggrpc go.opentelemetry.io/otel/exporters/stdout/stdoutlog go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp go.opentelemetry.io/otel/exporters/otlp/otlpmetric/otlpmetrichttp go.opentelemetry.io/otel/exporters/otlp/otlplog/otlploghttp github.com/aws/aws-sdk-go-v2/service/s3 github.com/Azure/go-ntlmssp \
	&& go mod tidy \
	&& go generate ./... \
	&& go run ./tools/protobuf-compile . \
	&& GOOS=${TARGETOS} GOARCH=${TARGETARCH} go build -v -trimpath -ldflags="-s -w -X github.com/opentofu/opentofu/version.dev=no -X main.experimentsAllowed=yes" ./cmd/tofu \
	&& cp tofu /go/bin/tofu \
	&& go clean && go clean -cache && go clean -modcache 

FROM build AS rootfs
RUN set -e; \
	mkdir -p -m 1777 /rootfs/tmp

FROM scratch

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/opentofu"
LABEL org.opencontainers.image.description="opentofu is a tool for building, changing, and versioning infrastructure safely and efficiently"

COPY --from=rootfs /rootfs/ /

COPY --from=build /etc/ssl/certs /etc/ssl/certs
COPY --from=build /go/bin/tofu /usr/local/bin/tofu

ENTRYPOINT [ "/usr/local/bin/tofu" ]
