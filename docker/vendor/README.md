# Vendored Alpine .apk files

These `.apk` files are pre-fetched from `dl-cdn.alpinelinux.org` and committed
to the repo so the Dockerfile can install them offline (`apk add --no-network
--no-cache /tmp/vendor/*.apk`) at build time.

## Why

The GitLab CE runner's external DNS is unreliable — fetching from
`dl-cdn.alpinelinux.org` during the build's `apk add` step has failed
intermittently (~3 of the last 5 pipelines as of 2026-05-13). Vendoring the
package files eliminates the network dependency at build time.

## What's here

Packages installed by the Dockerfile's three stages:

- `gcompat` (provides the `libc6-compat` virtual package — needed by Prisma /
  some Node native modules on Alpine/musl).
- `openssl` — required by Prisma's runtime.
- `su-exec` — used by `docker/entrypoint-app.sh` to drop privileges from root
  → `nextjs` after the upload-dir self-heal step.

Plus their transitive deps that aren't already in the `node:20-alpine` base
image (`libucontext`, `musl-obstack`, etc.). Keeping the full set defensively
guards against `node:20-alpine` ever shrinking the packages it ships with.

## How to refresh

When the base `node:20-alpine` image moves to a new Alpine minor version, the
vendored `.apk` versions might lag behind what the image expects. Refresh:

```bash
docker run --rm -v "$PWD/docker/vendor:/out" node:20-alpine sh -c "\
  apk update && \
  rm -f /out/*.apk && \
  apk fetch --recursive libc6-compat openssl su-exec --output /out"
```

Then verify the install still resolves cleanly:

```bash
docker run --rm -v "$PWD/docker/vendor:/vendor:ro" node:20-alpine sh -c "\
  apk add --simulate --no-network /vendor/*.apk"
```

Expect output ending in `OK: ...`. Commit the updated `.apk` files. ~3MB total.

## Why not just use the GitLab container registry?

Could pre-build a `kronos-base:node20-alpine` image with these packages baked
in, push to `192.168.2.30:5050/tds/kronos-base`, and use it as the Dockerfile
`FROM`. That's the more polished version. It was skipped here because:

1. Needs the registry to be up to push the base image — and the runner-DNS
   pain hits the registry's image pulls too.
2. Adds an ops step (rebuild base image quarterly) without removing the need
   to track `.apk` versions.
3. Vendoring is 3 lines in the Dockerfile and `git add`. Lower complexity for
   the same elimination of network dependency at build time.

If the base-image approach later becomes preferable, the migration is small.
