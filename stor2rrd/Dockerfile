
FROM ghcr.io/jauderho/alpine:3.25.1@sha256:dabbe3891c4204d8cb0d215ef59651eef0d856688d3b860f83d5f18a2c15d519

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/stor2rrd"
LABEL org.opencontainers.image.description="stor2rrd is a storage, SAN, LAN performance and capacity monitoring tool"

ARG BUILD_VERSION

ENV HOSTNAME=XoruX
ENV VI_IMAGE=1

RUN touch /firstrun

RUN apk upgrade --no-cache -a \
    && apk add --no-cache \
    bash \
    wget \
    runit \
    busybox-suid \
    apache2 \
    bc \
    net-snmp \
    net-snmp-tools \
    rrdtool \
    perl-rrd \
    perl-xml-simple \
    perl-xml-libxml \
    perl-net-ssleay \
    perl-crypt-ssleay \
    perl-net-snmp \
    net-snmp-perl \
    perl-lwp-protocol-https \
    perl-timedate \
    perl-cgi \
    perl-json-xs \
    perl-dbd-pg \
    perl-io-tty \
    perl-want \
    net-tools \
    bind-tools \
    libxml2-utils \
    openssh-client \
    ttf-dejavu \
    graphviz \
    rsyslog \
    tzdata \
    sudo \
    less \
    ed \
    sharutils \
    tar \
    sqlite \
    perl-dbd-sqlite \
    iproute2 \
    lsblk \
    procps \
    diffutils \
    freetype \
    && apk add --no-cache -X https://dl-cdn.alpinelinux.org/alpine/edge/community perl-font-ttf perl-pdf-api2 \
    && apk add --no-cache -X https://dl-cdn.alpinelinux.org/alpine/edge/testing sblim-wbemcli

# From edge: perl-font-ttf and perl-pdf-api2 (PDF reports), sblim-wbemcli (SMI-S/CIM).

RUN addgroup -S stor2rrd 
RUN adduser -S stor2rrd -G stor2rrd -s /bin/bash

COPY configs/apache2/stor2rrd.conf /etc/apache2/sites-available/
COPY configs/apache2/htpasswd /etc/apache2/conf/
COPY configs/apache2/hardening.conf /etc/apache2/conf.d

RUN sed -i 's/^User apache/User stor2rrd/g' /etc/apache2/httpd.conf

RUN sed -i '/mod_status.so/ s/^#*/#/' /etc/apache2/httpd.conf

ENV STOR_VER="${BUILD_VERSION}"

EXPOSE 80

COPY configs/crontab /var/spool/cron/crontabs/stor2rrd
RUN chmod 640 /var/spool/cron/crontabs/stor2rrd && chown stor2rrd:cron /var/spool/cron/crontabs/stor2rrd

# Piped into tar so the archive never lands in a layer (ADD would keep it).
WORKDIR /tmp
RUN wget -qO- "https://stor2rrd.com/download-static/stor2rrd/stor2rrd-$STOR_VER.tar" | tar x

# runit (runsvdir) runs rsyslog, apache2 and cron, restarts them if they exit
# and sends their output to syslog.
COPY --chmod=755 service /etc/service
COPY startup.sh /startup.sh
RUN chmod +x /startup.sh \
	&& sed -n "s/^P://p" /lib/apk/db/installed | grep -vxE "apk-tools|libapk" > /etc/apk/world && apk --no-network --purge del -q apk-tools && rm -rf /var/cache/apk

VOLUME [ "/home/stor2rrd" ]

ENTRYPOINT [ "/startup.sh" ]
