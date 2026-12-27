# movo in one small image, for amd64 and arm64. From the project's folder:
#   docker build -f install/docker/Dockerfile -t movo .
FROM --platform=$BUILDPLATFORM node:24-alpine AS web
WORKDIR /movo/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web ./
RUN npm run build

FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:10.0 AS server
ARG TARGETARCH VERSION=0.1.0 SLICES=all
WORKDIR /movo
COPY Directory.Build.props Directory.Packages.props global.json ./
COPY install/release install/release
COPY server server
COPY --from=web /movo/server/Movo.Server/wwwroot server/Movo.Server/wwwroot
RUN dotnet publish server/Movo.Server -c Release -r linux-musl-$TARGETARCH --self-contained false -p:Version=$VERSION -p:Slices=$SLICES -p:DebugType=none -o /out/app \
 && mkdir -p /out/config /out/bin && chown 1000:1000 /out/config && chmod 700 /out/config && ln -s /app/Movo.Server /out/bin/movo

FROM mcr.microsoft.com/dotnet/aspnet:10.0-alpine
# ICU for names with accents, and the time zones for TZ. This image has neither, and movo doesn't start without the first
RUN apk add --no-cache icu-libs tzdata
ENV DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=false
COPY --from=server /out/bin /usr/local/bin
COPY --from=server --chown=1000:1000 /out/config /config
COPY --from=server /out/app /app
# The words movo knows as --data, --port and --listen. "movo new-password owner" finds them here too
ENV DATA=/config PORT=6686 LISTEN=any ASPNETCORE_HTTP_PORTS= DOTNET_EnableDiagnostics=0
USER 1000:1000
WORKDIR /config
VOLUME /config
EXPOSE 6686
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s CMD wget -qO /dev/null http://127.0.0.1:$PORT/live/ready || exit 1
STOPSIGNAL SIGTERM
ENTRYPOINT ["movo"]
