FROM ubuntu:27.04@sha256:b64697216c22662a1a233b17efe743e2776cc7f2f01dfa708741ecff17e263a1

ARG BUILD_VERSION
ARG TARBALL_URL=https://snowball-client.s3.us-west-2.amazonaws.com/latest/snowball-client-linux.tar.gz

# Patched replacements for jars in jarfarm/ (loaded by wildcard classpath, so in-place
# swaps work; Netty keeps Amazon's filenames). Versions: .github/workflows/snowball.yml.
ARG NETTY_VERSION
ARG BC_VERSION
# jackson core/databind/annotations move together; annotations uses only major.minor.
ARG JACKSON_VERSION

# Corretto replaces the bundled, unpatched jre/. It lacks Amazon's ACCP provider;
# nothing requires it by name (netty-handler probes and falls back).
ARG JRE_VERSION

RUN test -n "${BUILD_VERSION}" && test -n "${NETTY_VERSION}" && test -n "${BC_VERSION}" \
	&& test -n "${JRE_VERSION}" && test -n "${JACKSON_VERSION}" \
	&& apt-get update \
	&& apt-get dist-upgrade -y \
	&& DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates curl \
	&& curl --proto "=https" --proto-redir "=https" -L "${TARBALL_URL}" -o /tmp/snowball.tar.gz \
	&& tar xzf /tmp/snowball.tar.gz --strip 1 -C /usr/local \
	&& rm -rf /tmp/snowball.tar.gz \
	&& cd /usr/local/jarfarm \
	&& for f in netty-*-4.1.jar netty-*-4.1-*.jar; do \
		[ -e "$f" ] || continue; \
		rest=${f%.jar}; artifact=${rest%%-4.1*}; suffix=${rest#*-4.1}; classifier=${suffix#-}; \
		jar="${artifact}-${NETTY_VERSION}${classifier:+-$classifier}.jar"; \
		curl -fsSL --proto "=https" --proto-redir "=https" \
			"https://repo1.maven.org/maven2/io/netty/${artifact}/${NETTY_VERSION}/${jar}" -o "$f"; \
	done \
	&& for a in bcprov bcpg bcpkix bcutil bcmail bctls; do \
		rm -f "${a}-jdk18on-"*.jar; \
		curl -fsSL --proto "=https" --proto-redir "=https" \
			"https://repo1.maven.org/maven2/org/bouncycastle/${a}-jdk18on/${BC_VERSION}/${a}-jdk18on-${BC_VERSION}.jar" \
			-o "${a}-jdk18on-${BC_VERSION}.jar"; \
	done \
	&& for a in core databind annotations; do \
		v="${JACKSON_VERSION}"; [ "$a" = annotations ] && v="${JACKSON_VERSION%.*}"; \
		rm -f "jackson-${a}-"*.jar; \
		curl -fsSL --proto "=https" --proto-redir "=https" \
			"https://repo1.maven.org/maven2/com/fasterxml/jackson/core/jackson-${a}/${v}/jackson-${a}-${v}.jar" \
			-o "jackson-${a}-${v}.jar"; \
	done \
	&& cd / \
	&& curl -fsSL --proto "=https" --proto-redir "=https" \
		"https://corretto.aws/downloads/resources/${JRE_VERSION}/amazon-corretto-${JRE_VERSION}-linux-x64.tar.gz" \
		-o /tmp/corretto.tar.gz \
	&& rm -rf /usr/local/jre \
	&& mkdir -p /usr/local/jre \
	&& tar xzf /tmp/corretto.tar.gz --strip 1 -C /usr/local/jre \
	&& rm -f /tmp/corretto.tar.gz \
	# JDK parts only used to compile or debug (~147MB); classes.jsa (CDS) stays.
	&& rm -rf /usr/local/jre/jmods /usr/local/jre/lib/src.zip /usr/local/jre/lib/ct.sym \
		/usr/local/jre/lib/server/classes_nocoops.jsa \
		/usr/local/jre/include /usr/local/jre/man \
	&& /usr/local/jre/bin/java -version \
	&& apt-get purge -y curl \
	&& rm -rf /usr/bin/pebble \
	&& apt-get autoremove -y --purge \
	&& rm -rf /var/lib/apt/lists/* \
	&& apt-get clean \
	&& dpkg --purge apt $(dpkg-query -Wf '${Package} ' 'libapt-*') && rm -rf /etc/apt /var/lib/apt /var/cache/apt /var/log/apt

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/snowball"
LABEL org.opencontainers.image.description="The Snowball Edge Client is used to manage a Snowball device"

HEALTHCHECK NONE

CMD ["/usr/local/bin/snowballEdge"]
