FROM ghcr.io/jauderho/alpine:3.25.1@sha256:dabbe3891c4204d8cb0d215ef59651eef0d856688d3b860f83d5f18a2c15d519 AS build

ARG BUILD_VERSION

ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
	UV_NO_CACHE=1 \
	UV_LINK_MODE=copy \
	UV_PYTHON_DOWNLOADS=never

COPY pyproject.toml uv.lock ./

RUN \
	apk update && \
	apk upgrade -a && \
	build_pkgs="uv cargo build-base libffi-dev openssl-dev python3-dev" && \
	apk --no-cache add python3 ${build_pkgs} && \
	uv sync --frozen --no-install-project --no-dev --python /usr/bin/python3 && \
	find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf
# Strip debug symbols from the compiled extensions.
RUN apk add --no-cache binutils \
	&& find /opt/venv -type f \( -name '*.so' -o -name '*.so.[0-9]*' \) -exec strip --strip-unneeded {} +

# Same digest as the build stage: the venv hardcodes the Python minor version.
FROM ghcr.io/jauderho/alpine:3.25.1@sha256:dabbe3891c4204d8cb0d215ef59651eef0d856688d3b860f83d5f18a2c15d519

COPY --from=build /opt/venv /opt/venv

ENV PATH="/opt/venv/bin:${PATH}"

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/dkimpy"
LABEL org.opencontainers.image.description="dkimpy is a library that implements DKIM (DomainKeys Identified Mail) email signing and verification"

# One layer: a later strip would reclaim nothing, and the smoke test would rewrite __pycache__.
RUN \
	apk update && \
	apk upgrade -a && \
	runtime_pkgs="ca-certificates openssl python3" && \
	apk --no-cache add ${runtime_pkgs} && \
	python3 -c 'import dkim; import nacl; print(dkim.__name__)' && \
	command -v dkimverify > /dev/null && \
	rm -rf /var/cache/apk/* && \
	find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf && \
	find /usr/lib/ -name '__pycache__' -print0 | xargs -0 -n1 rm -rf && \
	find /usr/lib/ -name '*.pyc' -print0 | xargs -0 -n1 rm -rf \
	&& sed -n "s/^P://p" /lib/apk/db/installed | grep -vxE "apk-tools|libapk" > /etc/apk/world && apk --no-network --purge del -q apk-tools && rm -rf /var/cache/apk

CMD ["dkimverify"]
