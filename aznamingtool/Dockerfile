

FROM mcr.microsoft.com/dotnet/sdk:11.0-alpine3.25@sha256:a8f4d13b922b19717549c78adfc6f20e26a1b9d434daa278b4901bc034139eff AS build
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
	&& dotnet restore "AzureNamingTool.csproj" -r linux-musl-x64 /p:SelfContained=false /p:PublishReadyToRun=true \
	&& dotnet build "AzureNamingTool.csproj" -r linux-musl-x64 -c Release -o /app/build --self-contained false --no-restore /p:PublishReadyToRun=true \
	&& dotnet publish "AzureNamingTool.csproj" -r linux-musl-x64 -c Release -o /app/publish --self-contained false --no-restore /p:PublishReadyToRun=true \
	&& apk del bash git \
	&& rm -rf /var/cache/apk/*

FROM mcr.microsoft.com/dotnet/aspnet:11.0-alpine3.25@sha256:4310fc7b31fa334a0e17891afe977c2f5f6931eb43a81d87d36d7c8a32c6235a
WORKDIR /app

LABEL org.opencontainers.image.authors="Jauder Ho <jauderho@users.noreply.github.com>"
LABEL org.opencontainers.image.url="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.documentation="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.source="https://github.com/jauderho/dockerfiles"
LABEL org.opencontainers.image.title="jauderho/aznamingtool"
LABEL org.opencontainers.image.description="AzNamingTool assists with the configuration and generation of Azure Resource names"

RUN apk update && apk upgrade -a

EXPOSE 80
EXPOSE 443

COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "AzureNamingTool.dll"]
