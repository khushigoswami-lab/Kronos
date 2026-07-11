#!/bin/sh
# Entrypoint for the Next.js app container.
#
# Self-heals ownership on upload directories before the app starts. The
# slide_content named volume has historically drifted to other UIDs (e.g.
# when populated from host bind mounts or from an older image that ran as
# root), which left the runtime user (nextjs, uid 1001) unable to mkdir
# inside existing chapter folders — manifesting as EACCES during uploads.
#
# Drops to the nextjs user via su-exec after the chown/chmod sweep so the
# app itself never runs as root.

set -e

UPLOAD_DIRS="
/app/public/uploads/slide-content
/app/public/uploads/members
/app/public/uploads/profile
/app/public/uploads/layouts
/app/uploads
"

for d in $UPLOAD_DIRS; do
  if [ -d "$d" ]; then
    # chown/chmod failures are non-fatal — a volume might have immutable
    # entries, and we'd rather start the app than crash on perm edge cases.
    chown -R nextjs:uploads "$d" 2>/dev/null || true
    # g+rwX: readable + writable for uploads group; X preserves x-bit on dirs only
    chmod -R g+rwX "$d" 2>/dev/null || true
    # setgid on directories so new files inherit the uploads group,
    # keeping app + ppt-service writes mutually accessible.
    find "$d" -type d -exec chmod g+s {} + 2>/dev/null || true
  fi
done

exec su-exec nextjs "$@"
