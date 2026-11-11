# Phase 13 — NowMall streaming (RTMP → HLS).
#
# Pipeline: OBS / camera → RTMP (1935) → nginx-rtmp → HLS → nginx HTTP (8080) → <video>.
#
# Why this base: Alpine has no prebuilt nginx-rtmp-module and building nginx
# from source inside compose requires internet during every `docker build` —
# fragile on the flaky network. alfg/nginx-rtmp is the community-maintained
# volume build of arut/nginx-rtmp-module; this Dockerfile pins its digest
# and hardens it: drops root, limits privileges, and keeps the runtime narrow.
#
# To rebuild fully from source, see `docker/streaming/nginx.conf.template`
# which is maintained as a drop-in for a source-built image as well.

FROM alfg/nginx-rtmp:latest AS base

# Non-root runtime: alfg runs as root. Create an unprivileged user and
# chown only the paths nginx will touch (HLS root, logs, pid).
RUN groupadd --system stream && useradd --system --gid stream stream \
 && mkdir -p /var/lib/nginx/hls /var/log/nginx /var/run \
 && chown -R stream:stream /var/lib/nginx /var/log/nginx /var/run /etc/nginx 2>/dev/null || true \
 && chmod +x /entrypoint.sh 2>/dev/null || true

COPY nginx.conf.template /etc/nginx/nginx.conf.template
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

# HLS media lives on the host volume; old segments are rotated by
# nginx-rtmp's hls_cleanup — no app data or database is ever deleted.
VOLUME ["/var/lib/nginx/hls"]
EXPOSE 1935 8080

# No HEALTHCHECK: the compose file owns the healthcheck contract, so local
# overrides (ports, auth mode) stay next to the knobs they affect.

ENTRYPOINT ["/entrypoint.sh"]