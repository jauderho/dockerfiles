FROM ghcr.io/jauderho/alpine:3.25.0@sha256:14466784e577e453e4cfc28999598a6c843745557d0c0557fa8aa8a336dcd832

# Generic host keys are removed; the entrypoint generates unique ones.
RUN apk update \
    && apk upgrade -a \
    && apk add --no-cache bash shadow openssh openssh-sftp-server \
    && mkdir -p /var/run/sshd \
    && rm -f /etc/ssh/ssh_host_*key*

COPY files/sshd_config /etc/ssh/sshd_config
COPY files/create-sftp-user /usr/local/bin/
COPY files/entrypoint /

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/sftpd"
LABEL org.opencontainers.image.description="A minimal sftpd docker container"

EXPOSE 2222

ENTRYPOINT ["/entrypoint"]
