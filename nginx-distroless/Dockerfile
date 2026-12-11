FROM nginx:1.31.11@sha256:cacb487b866d9ff19a3c0080eff3cd5279eb9fdf7cb87a8d7b2a48670c558d05 AS base
RUN apt-get update \
	&& DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates \
	&& update-ca-certificates \
	&& rm -rf /var/lib/apt/lists/*

ARG TIME_ZONE

RUN mkdir -p /opt/var/cache/nginx && \
    cp -a --parents /usr/lib/nginx /opt && \
    cp -a --parents /usr/share/nginx /opt && \
    cp -a --parents /var/log/nginx /opt && \
    cp -aL --parents /var/run /opt && \
    cp -a --parents /etc/nginx /opt && \
    cp -a --parents /etc/passwd /opt && \
    cp -a --parents /etc/group /opt && \
    cp -a --parents /usr/sbin/nginx /opt && \
    cp -a --parents /usr/sbin/nginx-debug /opt && \
    cp -a --parents /usr/lib/$(uname -m)-linux-gnu/ld-* /opt && \
    cp -a --parents /usr/lib/$(uname -m)-linux-gnu/libpcre* /opt && \
    cp -a --parents /usr/lib/$(uname -m)-linux-gnu/libz.so.* /opt && \
    cp -a --parents /usr/lib/$(uname -m)-linux-gnu/libzstd.so.* /opt && \
    cp -a --parents /usr/lib/$(uname -m)-linux-gnu/libc* /opt && \
    cp -a --parents /usr/lib/$(uname -m)-linux-gnu/libdl* /opt && \
    cp -a --parents /usr/lib/$(uname -m)-linux-gnu/libpthread* /opt && \
    cp -a --parents /usr/lib/$(uname -m)-linux-gnu/libcrypt* /opt && \
    cp -a --parents /usr/lib/$(uname -m)-linux-gnu/libssl.so.* /opt && \
    cp -a --parents /usr/lib/$(uname -m)-linux-gnu/libcrypto.so.* /opt && \
    cp /usr/share/zoneinfo/${TIME_ZONE:-UTC} /opt/etc/localtime && \
    mkdir -p /opt/etc/ssl/certs && \
    cp /etc/ssl/certs/ca-certificates.crt /opt/etc/ssl/certs/ca-certificates.crt

FROM gcr.io/distroless/base-debian13@sha256:923cd61432dc06a56a66d41059814c462411d341c2e5aec92f3f281667a6dd69

COPY --from=base /opt /

EXPOSE 80 443

ENTRYPOINT ["nginx", "-g", "daemon off;"]
