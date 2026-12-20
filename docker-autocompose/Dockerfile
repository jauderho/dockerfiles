FROM ghcr.io/jauderho/alpine:3.25.1@sha256:cbd081903fb00dde86de6395060a2a7b42e5afe2a70bc2e5fc9cf4ab8c442ddc AS build

ARG BUILD_VERSION
ARG GIT_URL=https://github.com/jauderho/docker-autocompose.git

ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
	UV_NO_CACHE=1 \
	UV_LINK_MODE=copy \
	UV_PYTHON_DOWNLOADS=never

RUN \
	apk update && \
	apk upgrade -a && \
	build_pkgs="uv git python3-dev" && \
	apk --no-cache add python3 ${build_pkgs} && \
	git clone --depth 1 ${GIT_URL} /tmp/docker-autocompose && \
	# --no-editable: an editable install points back at this clone, which the final stage lacks.
	cd /tmp/docker-autocompose && \
	uv sync --frozen --no-dev --no-editable --python /usr/bin/python3 && \
	find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf
# Strip debug symbols from the compiled extensions.
RUN apk add --no-cache binutils \
	&& find /opt/venv -type f \( -name '*.so' -o -name '*.so.[0-9]*' \) -exec strip --strip-unneeded {} +

# Same digest as the build stage: the venv hardcodes the Python minor version.
FROM ghcr.io/jauderho/alpine:3.25.1@sha256:cbd081903fb00dde86de6395060a2a7b42e5afe2a70bc2e5fc9cf4ab8c442ddc

COPY --from=build /opt/venv /opt/venv

ENV PATH="/opt/venv/bin:${PATH}"

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/docker-autocompose"
LABEL org.opencontainers.image.description="docker-autocompose generates a docker-compose yaml definition from a docker container"

# One layer: a later strip would reclaim nothing, and the smoke test would rewrite __pycache__.
RUN \
	apk update && \
	apk upgrade -a && \
	runtime_pkgs="ca-certificates openssl python3" && \
	apk --no-cache add ${runtime_pkgs} && \
	autocompose --help > /dev/null && \
	python3 -c 'from docker_autocompose.autocompose import main; print("entrypoint importable")' && \
	rm -rf /var/cache/apk/* && \
	find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf && \
	find /usr/lib/ -name '__pycache__' -print0 | xargs -0 -n1 rm -rf && \
	find /usr/lib/ -name '*.pyc' -print0 | xargs -0 -n1 rm -rf \
	&& sed -n "s/^P://p" /lib/apk/db/installed | grep -vxE "apk-tools|libapk" > /etc/apk/world && apk --no-network --purge del -q apk-tools && rm -rf /var/cache/apk

ENTRYPOINT ["/opt/venv/bin/autocompose"]
