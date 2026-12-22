FROM ghcr.io/jauderho/alpine:3.25.1@sha256:dabbe3891c4204d8cb0d215ef59651eef0d856688d3b860f83d5f18a2c15d519 AS build

ARG BUILD_VERSION
ARG ARCHIVE_URL=https://github.com/psf/black/archive/

ENV UV_NO_CACHE=1 \
	UV_LINK_MODE=copy \
	UV_PYTHON_DOWNLOADS=never

# build-base/python3-dev: ppc64le and s390x have no black wheels and build from source.
RUN test -n "${BUILD_VERSION}" && \
	apk update && \
	apk upgrade -a && \
	build_pkgs="uv build-base python3-dev" && \
	apk --no-cache add python3 ${build_pkgs} && \
	uv venv /opt/venv --python /usr/bin/python3 && \
	uv pip install --python /opt/venv/bin/python "black==${BUILD_VERSION}" && \
	find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf

# Same digest as the build stage: the venv hardcodes the Python minor version.
FROM ghcr.io/jauderho/alpine:3.25.1@sha256:dabbe3891c4204d8cb0d215ef59651eef0d856688d3b860f83d5f18a2c15d519

ARG BUILD_VERSION

COPY --from=build /opt/venv /opt/venv

ENV PATH="/opt/venv/bin:${PATH}"

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/black"
LABEL org.opencontainers.image.description="Black is the uncompromising Python code formatter"

WORKDIR /data

# One layer: a later strip would reclaim nothing, and the smoke test would rewrite __pycache__.
RUN \
	apk update && \
	apk upgrade -a && \
	runtime_pkgs="ca-certificates python3" && \
	apk --no-cache add ${runtime_pkgs} && \
	black --version && \
	black --version | grep -q "${BUILD_VERSION}" && \
	printf 'x = {  "a":1 }\n' > /tmp/t.py && black -q /tmp/t.py && rm -f /tmp/t.py && \
	rm -rf /var/cache/apk/* && \
	find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf && \
	find /usr/lib/ -name '__pycache__' -print0 | xargs -0 -n1 rm -rf && \
	find /usr/lib/ -name '*.pyc' -print0 | xargs -0 -n1 rm -rf \
	&& sed -n "s/^P://p" /lib/apk/db/installed | grep -vxE "apk-tools|libapk" > /etc/apk/world && apk --no-network --purge del -q apk-tools && rm -rf /var/cache/apk

ENTRYPOINT ["black"]
