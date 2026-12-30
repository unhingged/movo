# The stage's own container: the .NET runtime, one small library that says how much is free on the made-up disks, and one clip that stands in for every film.
# movo, the web app and the prototype's data are not in it. They are mounted when it starts.
FROM alpine:3.22 AS native
RUN apk add --no-cache gcc
COPY native/free.c .
RUN gcc -O2 -Wall -fPIC -ffreestanding -fno-builtin -shared -nostdlib -o /free.so free.c

FROM alpine:3.22 AS film
RUN apk add --no-cache ffmpeg
RUN ffmpeg -v error -f lavfi -i color=c=0x1b2230:s=320x180:r=2 -t 14400 -c:v libx264 -preset veryfast -pix_fmt yuv420p -g 20 -movflags +faststart /film.mp4
# The small pictures of every film: a test picture that counts the seconds, one every ten seconds
RUN mkdir /strip && ffmpeg -v error -f lavfi -i testsrc=s=320x180:r=1/10:d=14400 -vf tile=5x5 -q:v 5 -start_number 0 /strip/%d.jpg

FROM mcr.microsoft.com/dotnet/aspnet:10.0
COPY --from=native /free.so /var/stage/free.so
COPY --from=film /film.mp4 /var/stage/film.mp4
COPY --from=film /strip /var/stage/strip
RUN mkdir -p /media /ssd /archive /data /run/stage
ENV ASPNETCORE_HTTP_PORTS=
COPY native/start.sh /start.sh
ENTRYPOINT ["sh", "/start.sh"]
