# The stage's own container: the .NET runtime, and one small library that says how much is free on the made-up disks.
# movo, the web app and the prototype's data are not in it. They are mounted when it starts.
FROM alpine:3.22 AS native
RUN apk add --no-cache gcc
COPY native/free.c .
RUN gcc -O2 -Wall -fPIC -ffreestanding -fno-builtin -shared -nostdlib -o /free.so free.c

FROM mcr.microsoft.com/dotnet/aspnet:10.0
COPY --from=native /free.so /var/stage/free.so
RUN mkdir -p /media /ssd /archive /data /run/stage
ENV ASPNETCORE_HTTP_PORTS=
COPY native/start.sh /start.sh
ENTRYPOINT ["sh", "/start.sh"]
