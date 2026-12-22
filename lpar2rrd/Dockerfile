
FROM ghcr.io/jauderho/alpine:3.25.1@sha256:dabbe3891c4204d8cb0d215ef59651eef0d856688d3b860f83d5f18a2c15d519

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/lpar2rrd"
LABEL org.opencontainers.image.description="lpar2rrd is a server performance monitoring tool"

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
    dpkg \
    freetype \
    && apk add --no-cache -X https://dl-cdn.alpinelinux.org/alpine/edge/community perl-font-ttf perl-pdf-api2

# From edge: perl-font-ttf and perl-pdf-api2 (PDF reports).

RUN addgroup -S lpar2rrd 
RUN adduser -S lpar2rrd -G lpar2rrd -s /bin/bash

COPY configs/apache2/lpar2rrd.conf /etc/apache2/sites-available/
COPY configs/apache2/htpasswd /etc/apache2/conf/
COPY configs/apache2/hardening.conf /etc/apache2/conf.d

RUN sed -i 's/^User apache/User lpar2rrd/g' /etc/apache2/httpd.conf

RUN sed -i '/mod_status.so/ s/^#*/#/' /etc/apache2/httpd.conf

ENV LPAR_VER="${BUILD_VERSION}"

EXPOSE 80 8162

COPY configs/crontab /var/spool/cron/crontabs/lpar2rrd
RUN chmod 640 /var/spool/cron/crontabs/lpar2rrd && chown lpar2rrd:cron /var/spool/cron/crontabs/lpar2rrd

RUN mkdir -p /opt/lpar2rrd-agent
ADD https://lpar2rrd.com/agent/lpar2rrd-agent-latest_all.deb /opt/lpar2rrd-agent/

# Piped into tar so the archive never lands in a layer (ADD would keep it).
WORKDIR /tmp
RUN wget -qO- "https://lpar2rrd.com/download-static/lpar2rrd/lpar2rrd-$LPAR_VER.tar" | tar x
RUN dpkg -i /opt/lpar2rrd-agent/lpar2rrd-agent-latest_all.deb && rm -rf /opt/lpar2rrd-agent/lpar2rrd-agent-latest_all.deb

# runit (runsvdir) runs rsyslog, apache2 and cron, restarts them if they exit
# and sends their output to syslog.
COPY --chmod=755 service /etc/service
COPY startup.sh /startup.sh
RUN chmod +x /startup.sh \
	&& sed -n "s/^P://p" /lib/apk/db/installed | grep -vxE "apk-tools|libapk" > /etc/apk/world && apk --no-network --purge del -q apk-tools && rm -rf /var/cache/apk

VOLUME [ "/home/lpar2rrd" ]

ENTRYPOINT [ "/startup.sh" ]
