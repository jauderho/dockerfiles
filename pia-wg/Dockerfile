# uv publishes linux/amd64 and linux/arm64 only.
FROM ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f AS uv

FROM ubuntu:27.04@sha256:b64697216c22662a1a233b17efe743e2776cc7f2f01dfa708741ecff17e263a1 AS build

ARG BUILD_VERSION
ARG ARCHIVE_URL=https://github.com/jauderho/pia-wg/archive/
ARG GIT_URL=https://github.com/jauderho/pia-wg.git
ARG DEBIAN_FRONTEND=noninteractive

ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
	UV_NO_CACHE=1 \
	UV_LINK_MODE=copy \
	UV_PYTHON_DOWNLOADS=never

COPY --from=uv /uv /usr/local/bin/uv

RUN apt-get update && \
	apt-get dist-upgrade -y && \
	# ca-certificates: --no-install-recommends leaves out the trust store git needs.
	DEBIAN_FRONTEND=${DEBIAN_FRONTEND} apt-get install -y --no-install-recommends \
		python3 ca-certificates git && \
	git clone --depth 1 ${GIT_URL} /pia-wg && \
	cd /pia-wg && \
	uv sync --frozen --no-dev --python /usr/bin/python3 && \
	cp /pia-wg/ca.rsa.4096.crt / && \
	rm -rf /pia-wg/.git && \
	find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf
# Strip debug symbols from the compiled extensions.
RUN apt-get update && apt-get install -y --no-install-recommends binutils \
	&& find /opt/venv -type f \( -name '*.so' -o -name '*.so.[0-9]*' \) -exec strip --strip-unneeded {} +

# Same digest as the build stage: the venv hardcodes the Python minor version.
FROM ubuntu:27.04@sha256:b64697216c22662a1a233b17efe743e2776cc7f2f01dfa708741ecff17e263a1

ARG DEBIAN_FRONTEND=noninteractive

COPY entrypoint.sh .
COPY --from=build /opt/venv /opt/venv
COPY --from=build /pia-wg /pia-wg
COPY --from=build /ca.rsa.4096.crt /ca.rsa.4096.crt

# entrypoint.sh runs "python3", which must be the venv's.
ENV PATH="/opt/venv/bin:${PATH}"

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/pia-wg"
LABEL org.opencontainers.image.description="A WireGuard configuration utility for Private Internet Access"

# One layer: a later strip would reclaim nothing, and the smoke test would rewrite __pycache__.
RUN apt-get update && \
	apt-get dist-upgrade -y && \
	DEBIAN_FRONTEND=${DEBIAN_FRONTEND} apt-get install -y --no-install-recommends \
		python3 ca-certificates qrencode wireguard-tools && \
	python3 -c 'import requests, requests_toolbelt, pick; print(requests.__version__)' && \
	python3 -c 'import sys; sys.path.insert(0, "/pia-wg"); import piawg; print("piawg OK")' && \
	rm -rf /usr/bin/pebble && \
	apt-get autoremove -y --purge && \
	rm -rf /var/lib/apt/lists/* && \
	apt-get clean && \
	find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf \
	&& dpkg --purge apt $(dpkg-query -Wf '${Package} ' 'libapt-*') && rm -rf /etc/apt /var/lib/apt /var/cache/apt /var/log/apt

HEALTHCHECK NONE

ENTRYPOINT ["/entrypoint.sh"]
