# uv publishes linux/amd64 and linux/arm64 only.
FROM ghcr.io/astral-sh/uv:0.13.14@sha256:c27ad011934a5ce853963fef628d402706dac38f6621bf9ccdae416e8fb225e8 AS uv

FROM ubuntu:27.04@sha256:158da66495647cbf4d8b6d341dcb76e7d85f97baa4e3e86712817d50692d392c AS build

WORKDIR /ansible

ARG BUILD_VERSION
ARG DEBIAN_FRONTEND=noninteractive
# Caps from-source wheel build parallelism to avoid OOM under QEMU.
ARG CARGO_BUILD_JOBS=2
ARG MAKEFLAGS=-j2

ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
	UV_NO_CACHE=1 \
	UV_LINK_MODE=copy \
	UV_PYTHON_DOWNLOADS=never

COPY --from=uv /uv /usr/local/bin/uv
COPY pyproject.toml uv.lock ./

RUN apt-get update && \
	apt-get dist-upgrade -y && \
	# ca-certificates: --no-install-recommends leaves out the trust store git needs.
	build_pkgs="cargo gcc libssl-dev libkrb5-dev python3-dev ca-certificates git" && \
	DEBIAN_FRONTEND=${DEBIAN_FRONTEND} apt-get install -y --no-install-recommends python3 ${build_pkgs} && \
	uv sync --frozen --no-install-project --no-dev --python /usr/bin/python3 && \
	collections=$(/opt/venv/bin/python3 -c 'import ansible_collections;print(ansible_collections.__path__[0])') && \
	# Collections' tests/, changelogs/ and __pycache__/ (~165MB) are never read at runtime
	# (AnsiballZ ships modules to targets). The depth keeps plugins/test/ (Jinja tests).
	find "${collections}" -mindepth 3 -maxdepth 3 -type d \( -name tests -o -name changelogs \) -prune -exec rm -rf {} + && \
	find "${collections}" -depth -type d -name __pycache__ -exec rm -rf {} + && \
	find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf

# Same digest as the build stage: the venv hardcodes the Python minor version.
FROM ubuntu:27.04@sha256:158da66495647cbf4d8b6d341dcb76e7d85f97baa4e3e86712817d50692d392c

WORKDIR /ansible

ARG DEBIAN_FRONTEND=noninteractive

COPY --from=build /opt/venv /opt/venv

ENV PATH="/opt/venv/bin:${PATH}"

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/ansible"
LABEL org.opencontainers.image.description="Ansible is a radically simple IT automation platform"

# One layer: a later strip would reclaim nothing, and the smoke test would rewrite __pycache__.
# libkrb5-3/libgssapi-krb5-2: runtime libs for the kerberos extensions built above.
RUN apt-get update && \
	apt-get dist-upgrade -y && \
	runtime_pkgs="python3 ca-certificates openssh-client libkrb5-3 libgssapi-krb5-2" && \
	DEBIAN_FRONTEND=${DEBIAN_FRONTEND} apt-get install -y --no-install-recommends ${runtime_pkgs} && \
	mkdir -p /etc/ansible && \
	echo 'localhost' > /etc/ansible/hosts && \
	ansible-playbook --version && \
	ansible-lint --version && \
	python3 -c 'import ansible, jmespath, winrm, mitogen; print(ansible.__version__)' && \
	rm -rf /usr/bin/pebble && \
	apt-get autoremove -y --purge && \
	rm -rf /var/lib/apt/lists/* && \
	apt-get clean && \
	find /opt/venv -name '__pycache__' -print0 | xargs -0 -n1 rm -rf

CMD [ "ansible-playbook", "--version" ]
