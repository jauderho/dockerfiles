

FROM mcr.microsoft.com/dotnet/sdk:11.0-alpine3.25@sha256:ba7d6452ab5d25ece26febea838d550a0f673f6212c0840f55c6a6c0ba7e23b4 AS build
WORKDIR /src

ARG BUILD_VERSION
ARG ARCHIVE_URL=https://github.com/mspnp/AzureNamingTool/archive/
ARG GIT_URL=https://github.com/jauderho/AzureNamingTool.git

RUN test -n "${BUILD_VERSION}" \
	&& apk update \
	&& apk upgrade -a \
	&& apk add --no-cache bash git \
	&& git clone --depth 1 ${GIT_URL} /src \
	&& cd /src/src \
	# Framework-dependent: the aspnet base already has the runtime, and the
	# ENTRYPOINT needs AzureNamingTool.dll (not a single-file executable).
	&& dotnet restore "AzureNamingTool.csproj" -r linux-musl-x64 /p:SelfContained=false /p:PublishReadyToRun=true /p:TargetFramework=net11.0 \
	&& dotnet build "AzureNamingTool.csproj" -r linux-musl-x64 -c Release -o /app/build --self-contained false --no-restore /p:PublishReadyToRun=true /p:TargetFramework=net11.0 \
	&& dotnet publish "AzureNamingTool.csproj" -r linux-musl-x64 -c Release -o /app/publish --self-contained false --no-restore /p:PublishReadyToRun=true /p:TargetFramework=net11.0 \
	&& apk del bash git \
	&& rm -rf /var/cache/apk/*

FROM mcr.microsoft.com/dotnet/aspnet:11.0-alpine3.25@sha256:1d496528a0bfc4ac4c0d088f41b67d88897a57376fcf34ba019cfe93251792c5
WORKDIR /app

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/aznamingtool"
LABEL org.opencontainers.image.description="AzNamingTool assists with the configuration and generation of Azure Resource names"

RUN apk upgrade --no-cache -a \
	&& sed -n "s/^P://p" /lib/apk/db/installed | grep -vxE "apk-tools|libapk" > /etc/apk/world && apk --no-network --purge del -q apk-tools && rm -rf /var/cache/apk

EXPOSE 8080

COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "AzureNamingTool.dll"]
