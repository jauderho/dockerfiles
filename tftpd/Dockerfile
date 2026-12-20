# Copyright (c) 2018 kalaksi@users.noreply.github.com.
# This work is licensed under the terms of the MIT license. For a copy, see <https://opensource.org/licenses/MIT>.

FROM ghcr.io/jauderho/alpine:3.25.1@sha256:cbd081903fb00dde86de6395060a2a7b42e5afe2a70bc2e5fc9cf4ab8c442ddc

ENV TFTPD_EXTRA_ARGS=""

ARG BUILD_VERSION
# Downloaded manually: armhf has no syslinux package.
ARG SYSLINUX_PACKAGE="https://dl-cdn.alpinelinux.org/alpine/v3.20/main/x86_64/syslinux-6.04_pre1-r15.apk"

RUN apk upgrade --no-cache -a \
    && apk add --no-cache tftp-hpa

RUN mkdir /tmp/syslinux && \
    wget "$SYSLINUX_PACKAGE" -O /tmp/syslinux/syslinux.apk && \
    tar -C /tmp/syslinux -xvf /tmp/syslinux/syslinux.apk && \
    mkdir -p -m 0755 /tftpboot && \
    cp -r /tmp/syslinux/usr/share/syslinux /tftpboot && \
    rm -rf /tmp/syslinux && \
    find /tftpboot -type f -exec chmod 444 {} \;  && \
    find /tftpboot -mindepth 1 -type d -exec chmod 555 {} \;  && \
    # Directories live in the TFTP root (not all PXE clients use pxelinux); syslinux gets symlinks.
    ln -s ../boot /tftpboot/syslinux/boot && \
    ln -s ../pxelinux.cfg /tftpboot/syslinux/pxelinux.cfg && \
    ln -s ../boot /tftpboot/syslinux/efi64/boot && \
    ln -s ../pxelinux.cfg /tftpboot/syslinux/efi64/pxelinux.cfg \
	&& sed -n "s/^P://p" /lib/apk/db/installed | grep -vxE "apk-tools|libapk" > /etc/apk/world && apk --no-network --purge del -q apk-tools && rm -rf /var/cache/apk

COPY pxelinux.cfg /tftpboot/pxelinux.cfg

EXPOSE 1069/udp
VOLUME /tftpboot/boot

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/tftpd"
LABEL org.opencontainers.image.description="A simple tftp docker container"

# Runs as root (the daemon fails otherwise) but serves files as non-root via -u.
CMD set -eu ;\
    # A boot item named "root" is copied to the TFTP root (e.g. Raspberry Pi 4; see README).
    [ -d /tftpboot/boot/root ] && cp -af /tftpboot/boot/root/* /tftpboot ;\
    exec in.tftpd -L -vvv -u ftp --secure --address 0.0.0.0:1069 $TFTPD_EXTRA_ARGS /tftpboot
