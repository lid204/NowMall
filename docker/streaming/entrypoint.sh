#!/bin/sh
# Phase 13 — streaming entrypoint.
#
# Renders the nginx.conf template with publish auth if one is wanted.
# Without RTMP_PUBLISH_AUTH_URL, no on_publish guard is present; the container
# still listens on RTMP+HTTP, which is dev-usable but NOT production-ready.
# Phase 13 does not pretend anonymous publish is production-ready (see status
# endpoint + docs).

set -eu

TEMPLATE=/etc/nginx/nginx.conf.template
TARGET=/etc/nginx/nginx.conf

mkdir -p /var/lib/nginx/hls /var/log/nginx

# A container restart terminates every RTMP publisher, so no active playlist
# can survive it. Clear stale manifests/segments before nginx starts while
# preserving a bind-mounted .gitkeep placeholder.
for entry in /var/lib/nginx/hls/* /var/lib/nginx/hls/.[!.]*; do
  [ -e "$entry" ] || continue
  [ "$(basename "$entry")" = ".gitkeep" ] && continue
  rm -rf "$entry"
done

AUTH_URL="${RTMP_PUBLISH_AUTH_URL:-}"

if [ -n "$AUTH_URL" ]; then
  AUTH_LINE="            on_publish ${AUTH_URL};"
else
  AUTH_LINE="            # No on_publish guard — dev only. NOT production-ready."
fi

# Replace the marker line with the auth line (or the dev comment).
awk -v line="$AUTH_LINE" '{ sub(/#__PUBLISH_AUTH__/, line); print }' "$TEMPLATE" > "$TARGET"
nginx -t -c "$TARGET"

exec nginx -g "daemon off;"
