# deno (YouTube JS challenges) from Deno's image: Alpine's 2.7.4 carries most alerts.
# Its glibc binary uses a private glibc in /usr/local/lib/glibc.
FROM denoland/deno:alpine-2.9.10@sha256:680ec22f2d0d183a2eb33bec35370a3177e05eceb71f22795e6b7b881d67ba38 AS deno

FROM ghcr.io/jauderho/alpine:3.25.1@sha256:dabbe3891c4204d8cb0d215ef59651eef0d856688d3b860f83d5f18a2c15d519 AS build

ARG BUILD_VERSION
ARG RELEASE_URL=https://github.com/yt-dlp/yt-dlp/releases/download/

ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
	UV_NO_CACHE=1 \
	UV_LINK_MODE=copy \
	UV_PYTHON_DOWNLOADS=never

COPY pyproject.toml uv.lock ./

RUN set -x \
 && apk update \
 && apk upgrade -a \
 && apk add --no-cache \
        ca-certificates \
        curl \
        python3 \
        uv \
        build-base \
        gcc \
        make \
        python3-dev \
        zstd-dev \
        nghttp2-dev \
        libffi-dev \
 # uv.lock holds mutagen and pycryptodomex; curl_cffi comes from the release below.
 && uv sync --frozen --no-install-project --no-dev --python /usr/bin/python3 \
 && cd /usr/local/bin \
 && curl -Lo yt-dlp --proto "=https" --proto-redir "=https" \
        "${RELEASE_URL}${BUILD_VERSION}/yt-dlp" \
 && curl -Lo SHA2-256SUMS --proto "=https" --proto-redir "=https" \
        "${RELEASE_URL}${BUILD_VERSION}/SHA2-256SUMS" \
 && cat SHA2-256SUMS | grep "yt-dlp$" | sha256sum -csw - \
 && chmod 0555 /usr/local/bin/yt-dlp \
 # curl_cffi must be in the range this release's curl-cffi extra declares (read from
 # the checksummed sdist), or yt-dlp silently drops impersonation (#7774).
 && case "$(uname -m)" in \
       x86_64|aarch64) \
            curl -Lo yt-dlp.tar.gz --proto "=https" --proto-redir "=https" \
                 "${RELEASE_URL}${BUILD_VERSION}/yt-dlp.tar.gz" \
         && cat SHA2-256SUMS | grep "yt-dlp.tar.gz$" | sha256sum -csw - \
         && CURL_CFFI_REQ="$(/usr/bin/python3 -c 'import tarfile, tomllib; \
                t = tarfile.open("yt-dlp.tar.gz"); \
                n = [i for i in t.getnames() if i.count("/") == 1 \
                     and i.endswith("/pyproject.toml")][0]; \
                d = tomllib.load(t.extractfile(n)); \
                e = d["project"]["optional-dependencies"]["curl-cffi"]; \
                r = [x for x in e if x.lower().startswith("curl")][0]; \
                print(r.split(";")[0].strip())')" \
         && echo "yt-dlp ${BUILD_VERSION} requires ${CURL_CFFI_REQ}" \
         && uv pip install --python /opt/venv/bin/python "${CURL_CFFI_REQ}" \
         && rm yt-dlp.tar.gz ;; \
       *) echo "Skipping curl_cffi: unsupported arch $(uname -m)" ;; \
    esac \
 && rm SHA2-256SUMS \
 && find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf
# Strip debug symbols from the compiled extensions.
RUN apk add --no-cache binutils \
	&& find /opt/venv -type f \( -name '*.so' -o -name '*.so.[0-9]*' \) -exec strip --strip-unneeded {} +

# Same digest as the build stage: the venv hardcodes the Python minor version.
FROM ghcr.io/jauderho/alpine:3.25.1@sha256:dabbe3891c4204d8cb0d215ef59651eef0d856688d3b860f83d5f18a2c15d519

ARG DUMB_INIT_VERSION=1.2.5

COPY --from=build /opt/venv /opt/venv
COPY --from=build /usr/local/bin/yt-dlp /usr/local/bin/yt-dlp
COPY --from=deno /bin/deno /usr/local/bin/deno
COPY --from=deno /usr/local/lib/glibc /usr/local/lib/glibc
COPY --from=deno /lib/ld-linux-* /lib/
COPY --from=deno /lib64 /lib64

# The zipapp runs "env python3", which must be the venv's.
ENV PATH="/opt/venv/bin:${PATH}"

RUN set -x \
 && apk upgrade --no-cache -a \
 && apk add --no-cache \
        ca-certificates \
        dumb-init \
        ffmpeg \
        python3 \
        zstd \
        nghttp2 \
 && mkdir /downloads \
    # Not world-writable: --user runs need a bind mount, whose permissions apply.
 && chmod 0750 /downloads \
 && mkdir /.cache \
    # Used only under --user (HOME=/); root-owned is fine, a missed cache is recomputed.
 && chmod 0750 /.cache \
 && rm -rf /var/cache/apk/*

ENV SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt

WORKDIR /downloads

VOLUME ["/downloads"]

RUN dumb-init yt-dlp --version \
 && deno --version \
 && deno eval 'console.log("deno OK")' \
 && rm -rf /root/.cache/deno \
 && python3 -c 'import mutagen, Cryptodome, curl_cffi; print("deps OK")' \
 && case "$(uname -m)" in \
       x86_64|aarch64) \
            dumb-init yt-dlp --list-impersonate-targets > /tmp/impersonate-targets \
         && cat /tmp/impersonate-targets \
         && grep curl_cffi /tmp/impersonate-targets | grep -qv "(unavailable)" \
         && rm /tmp/impersonate-targets ;; \
       *) echo "Skipping impersonate check: unsupported arch $(uname -m)" ;; \
    esac \
 && find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf \
 && find /usr/lib/ -name '__pycache__' -print0 | xargs -0 -n1 rm -rf \
 && find /usr/lib/ -name '*.pyc' -print0 | xargs -0 -n1 rm -rf \
	&& sed -n "s/^P://p" /lib/apk/db/installed | grep -vxE "apk-tools|libapk" > /etc/apk/world && apk --no-network --purge del -q apk-tools && rm -rf /var/cache/apk

ENTRYPOINT ["dumb-init", "yt-dlp"]
CMD ["--help"]
