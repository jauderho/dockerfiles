FROM ghcr.io/jauderho/alpine:3.25.1@sha256:cbd081903fb00dde86de6395060a2a7b42e5afe2a70bc2e5fc9cf4ab8c442ddc

ARG DUMB_INIT_VERSION=1.2.5

ARG BUILD_VERSION
ARG ARCHIVE_URL=https://github.com/ytdl-org/youtube-dl/archive/

RUN set -x \
 && apk update  \
 && apk upgrade -a \
 && apk add --no-cache \
        ca-certificates \
        curl \
        dumb-init \
        ffmpeg \
        gnupg \
        python3 \
 && curl -Lo /usr/local/bin/youtube-dl --proto "=https" --proto-redir "=https" \
        https://github.com/ytdl-org/youtube-dl/releases/download/2021.12.17/youtube-dl \
 && chmod 0555 /usr/local/bin/youtube-dl \
 && apk del curl gnupg \
 && mkdir /downloads \
    # Not world-writable: --user runs need a bind mount, whose permissions apply.
 && chmod 0750 /downloads \
 && mkdir /.cache \
    # Used only under --user (HOME=/); root-owned is fine, a missed cache is recomputed.
 && chmod 0750 /.cache

ENV SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt

WORKDIR /downloads

VOLUME ["/downloads"]

RUN dumb-init youtube-dl --version

ENTRYPOINT ["dumb-init", "youtube-dl"]
CMD ["--help"]
