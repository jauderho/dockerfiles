# uv publishes linux/amd64 and linux/arm64 only.
FROM ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f AS uv

FROM ubuntu:27.04@sha256:b64697216c22662a1a233b17efe743e2776cc7f2f01dfa708741ecff17e263a1 AS build

ARG BUILD_VERSION
ARG DEBIAN_FRONTEND=noninteractive

ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
	UV_NO_CACHE=1 \
	UV_LINK_MODE=copy \
	UV_PYTHON_DOWNLOADS=never

COPY --from=uv /uv /usr/local/bin/uv
COPY pyproject.toml uv.lock ./

RUN \
	apt-get update && \
	apt-get dist-upgrade -y && \
	# ca-certificates: --no-install-recommends leaves out the trust store git and curl need.
	build_pkgs="python3-dev ca-certificates git libblas-dev liblapack-dev curl" && \
	DEBIAN_FRONTEND=${DEBIAN_FRONTEND} apt-get install -y --no-install-recommends python3 ${build_pkgs} && \
	uv sync --frozen --no-install-project --no-dev --python /usr/bin/python3 && \
	curl -o /usr/local/bin/print.py --proto "=https" --proto-redir "=https" \
		https://raw.githubusercontent.com/jauderho/catprinter/main/print.py && \
	find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf
# Strip debug symbols from the compiled extensions.
RUN apt-get update && apt-get install -y --no-install-recommends binutils \
	&& find /opt/venv -type f \( -name '*.so' -o -name '*.so.[0-9]*' \) -exec strip --strip-unneeded {} +

# Same digest as the build stage: the venv hardcodes the Python minor version.
FROM ubuntu:27.04@sha256:b64697216c22662a1a233b17efe743e2776cc7f2f01dfa708741ecff17e263a1

ARG DEBIAN_FRONTEND=noninteractive

COPY --from=build /opt/venv /opt/venv
COPY --from=build /usr/local/bin/print.py /usr/local/bin/print.py

ENV PATH="/opt/venv/bin:${PATH}"

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/catprinter"
LABEL org.opencontainers.image.description="catprinter prints to a portable thermal printer sold on AliExpress for around \$20"

# One layer: a later strip would reclaim nothing, and the smoke test would rewrite __pycache__.
RUN \
	apt-get update && \
	apt-get dist-upgrade -y && \
	# libxcb1 is the only X library headless OpenCV needs. No bluez: bleak talks
	# D-Bus to the host's bluetoothd (the image has no D-Bus daemon to run its own).
	runtime_pkgs="python3 libxcb1 ca-certificates" && \
	DEBIAN_FRONTEND=${DEBIAN_FRONTEND} apt-get install -y --no-install-recommends ${runtime_pkgs} && \
	python3 -c 'import cv2, numpy, bleak, catprinter; print(cv2.__version__)' && \
	python3 /usr/local/bin/print.py -h > /dev/null && \
	rm -rf /usr/bin/pebble && \
	apt-get autoremove -y --purge && \
	apt-get autoclean && \
	rm -rf /var/lib/apt/lists/* && \
	apt-get clean && \
	find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf \
	&& dpkg --purge apt $(dpkg-query -Wf '${Package} ' 'libapt-*') && rm -rf /etc/apt /var/lib/apt /var/cache/apt /var/log/apt

WORKDIR /work

ENTRYPOINT ["python3", "/usr/local/bin/print.py"]
CMD ["-h"]
