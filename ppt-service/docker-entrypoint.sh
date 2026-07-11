#!/bin/sh
# Entrypoint for the Flask ppt-service container.
#
# Self-heals ownership on shared upload volumes so writes from this service
# (transcode-video, generated decks) stay group-writable by the app user.
#
# Joins the shared 'uploads' group (gid 2000) and sets umask so new files
# inherit group-write permissions. Combined with the setgid bit on parent
# dirs, this means:
#   - files created by ppt-service inside /app/public/uploads/* are
#     {current-uid}:uploads with mode 0664 (writable by the app's nextjs
#     user, which is also in gid 2000)
#   - files created by the app are nextjs:uploads with mode 0664 (readable
#     and writable by ppt-service if it also runs as a uploads-group member
#     or as root)
#
# This image still runs as root by default — the gid=2000 group membership
# applies via setgid on the directories, so root's writes pick up uploads
# group ownership automatically.

set -e

UPLOAD_DIRS="
/app/public/uploads/slide-content
/app/public/uploads/members
/app/public/uploads/profile
/app/public/uploads/layouts
"

for d in $UPLOAD_DIRS; do
  if [ -d "$d" ]; then
    chgrp -R uploads "$d" 2>/dev/null || true
    chmod -R g+rwX "$d" 2>/dev/null || true
    find "$d" -type d -exec chmod g+s {} + 2>/dev/null || true
  fi
done

# New files default to mode 0664 / dirs 0775
umask 0002

exec "$@"
