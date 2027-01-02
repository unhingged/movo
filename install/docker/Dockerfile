# movo in one image, for amd64 and arm64, with ffmpeg to play films. From the project's folder:
#   docker build -f install/docker/Dockerfile -t movo .
FROM --platform=$BUILDPLATFORM node:24-alpine AS web
WORKDIR /movo/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web ./
RUN npm run build

FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:10.0 AS server
ARG TARGETARCH VERSION=0.8.0 SLICES=all
WORKDIR /movo
COPY Directory.Build.props Directory.Packages.props global.json ./
COPY install/release install/release
COPY server server
COPY --from=web /movo/server/Movo.Server/wwwroot server/Movo.Server/wwwroot
RUN dotnet publish server/Movo.Server -c Release -r linux-$TARGETARCH --self-contained false -p:Version=$VERSION -p:Slices=$SLICES -p:DebugType=none -o /out/app \
 && mkdir -p /out/config /out/bin && chown 1000:1000 /out/config && chmod 700 /out/config && ln -s /app/Movo.Server /out/bin/movo

# Ubuntu, because what NVIDIA lends a container doesn't run on Alpine. ICU and the time zones are in it already
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble
ARG TARGETARCH
# ffmpeg as Ubuntu has it, and wget for the health check. On amd64 also what Intel's and AMD's graphics cards need. NVIDIA's part comes from the computer itself
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg wget mesa-va-drivers $([ "$TARGETARCH" != amd64 ] || echo intel-media-va-driver i965-va-driver libmfx1 libmfx-gen1.2) \
 && rm -rf /var/lib/apt/lists/* /var/log/apt /var/log/dpkg.log /var/cache/ldconfig/aux-cache
# Without this NVIDIA leaves out the part that makes films. It does nothing when there is no such card
ENV NVIDIA_DRIVER_CAPABILITIES=compute,video,utility
COPY --from=server /out/bin /usr/local/bin
COPY --from=server --chown=1000:1000 /out/config /config
COPY --from=server /out/app /app
# The words movo knows as --data, --port and --listen. "movo new-password owner" finds them here too
ENV DATA=/config PORT=6686 LISTEN=any ASPNETCORE_HTTP_PORTS= DOTNET_EnableDiagnostics=0
# Otherwise .NET counts what runs most and compiles it once more. That takes a small server about 20 MB and more work after the start, and saves it less than a millisecond a page
ENV DOTNET_TieredPGO=0
USER 1000:1000
WORKDIR /config
VOLUME /config
EXPOSE 6686
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s CMD wget -qO /dev/null http://127.0.0.1:$PORT/live/ready || exit 1
STOPSIGNAL SIGTERM
ENTRYPOINT ["movo"]
