# Number of imapsync images pulled so far (2021_11_29): 608326
# Command used:
# curl -s https://hub.docker.com/v2/repositories/jauderho/imapsync/ | jq '.pull_count'

FROM ubuntu:27.04@sha256:158da66495647cbf4d8b6d341dcb76e7d85f97baa4e3e86712817d50692d392c

ARG BUILD_VERSION

RUN set -xe \
  && apt-get update \
  && apt-get dist-upgrade -y \
  && apt-get install -y --no-install-recommends \
  libauthen-ntlm-perl \
  libcgi-pm-perl \
  libcrypt-openssl-rsa-perl \
  libdata-uniqid-perl \
  libdigest-hmac-perl \
  libdist-checkconflicts-perl \
  libencode-imaputf7-perl \
  libfile-copy-recursive-perl \
  libfile-tail-perl \
  libio-compress-perl \
  libio-socket-ssl-perl \
  libio-socket-inet6-perl \
  libio-tee-perl \
  libhtml-parser-perl \
  libjson-perl \
  libmail-imapclient-perl \
  libmodule-build-perl \
  libmodule-runtime-perl \
  libparse-recdescent-perl \
  libmodule-scandeps-perl \
  libpar-packer-perl \
  libreadonly-perl \
  libregexp-common-perl \
  libsys-meminfo-perl \
  libterm-readkey-perl \
  libunicode-string-perl \
  liburi-perl  \
  libwww-perl \
  wget \
  make \
  time \
  cpanminus \
  openssl \
  ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  # Ubuntu 27.04 dropped libjson-webtoken-perl; install the same 0.10 release
  # from CPAN, pinned by hash. Its deps come from apt above, so cpanm fetches
  # nothing else.
  && wget -O /tmp/JSON-WebToken-0.10.tar.gz https://cpan.metacpan.org/authors/id/X/XA/XAICRON/JSON-WebToken-0.10.tar.gz \
  && echo "77c182a98528f1714d82afc548d5b3b4dc93e67069128bb9b9413f24cf07248b  /tmp/JSON-WebToken-0.10.tar.gz" | sha256sum -c - \
  && cpanm --notest --no-man-pages /tmp/JSON-WebToken-0.10.tar.gz \
  && rm -rf /tmp/JSON-WebToken-0.10.tar.gz /root/.cpanm \
  && perl -MJSON::WebToken -e 'print "JSON::WebToken $JSON::WebToken::VERSION\n"' \
  && cd /usr/bin/ \
  && pwd \
  && wget -N https://imapsync.lamiral.info/imapsync \
        https://imapsync.lamiral.info/prerequisites_imapsync \
        https://raw.githubusercontent.com/google/gmail-oauth2-tools/master/python/oauth2.py \
  && chmod +x imapsync oauth2.py \
  && rm -rf /var/lib/apt/lists/* \
  && rm -rf /usr/bin/pebble \
  && apt-get clean

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/imapsync"
LABEL org.opencontainers.image.description="Email IMAP tool for syncing, copying, migrating and archiving email mailboxes between servers"

WORKDIR /var/tmp/

# EXPOSE
ENV HOME=/var/tmp/
STOPSIGNAL SIGINT
HEALTHCHECK NONE
USER nobody:nogroup

ENTRYPOINT ["/usr/bin/imapsync"]
CMD ["--help"]
