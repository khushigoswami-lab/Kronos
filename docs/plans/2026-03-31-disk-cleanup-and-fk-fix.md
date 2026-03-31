# Disk Cleanup & ImportBatch FK Fix — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Reclaim ~20GB disk on BNI-TLR-SERVER VM and fix the ImportBatch foreign key error that has silently prevented all report imports since January 26, 2026.

**Architecture:** The FK issue is a one-line root cause: scheduled jobs set `triggeredBy: "SYSTEM"`, and the submit endpoint passes that as `importedBy` to `ImportBatch.create()` — but no User with `id = "SYSTEM"` exists. Fix by making the submit endpoint resolve `"SYSTEM"` to the existing `BNI_WORKER` user ID. Disk cleanup targets Docker build cache (17.1 GB), journal logs (2 GB), snap cache, and stale backups — all non-critical data.

**Tech Stack:** Next.js (App Router), Prisma 5, PostgreSQL 15, Docker Compose, Ubuntu 22.04

---

## Verified Facts (collected 2026-03-31)

### Disk Usage Breakdown (48 GB disk, 87% full, 6.3 GB free)

| Location | Size | What | Critical? |
|----------|------|------|-----------|
| Docker build cache | **17.14 GB** | Old layer caches from builds | NO — rebuilt on next deploy |
| `/snap` | **8.3 GB** | Snap packages (gnome, firefox, etc.) | Partially — gnome/firefox unused on a server |
| `/var/log/journal` | **2.0 GB** | Systemd journal logs | NO — can vacuum to retain recent |
| Actions runner old versions | **~1.3 GB** | `bin.2.333.0` + `externals.2.333.0` | Verify active version first |
| `~/.npm/_cacache` | **200 MB** | npm download cache | NO |
| `~/.cache` | **126 MB** | Misc user cache | NO |
| `~/backups` | **7.9 MB** | Old DB backups (28 files, many 0-byte) | Keep latest, clean rest |
| `bni-tlr-tracker` Docker image | **513 MB** | Old image, 0 containers using it | NO |
| `node:20-slim` Docker image | **291 MB** | Unused base image, 0 containers | NO |
| Postgres data volume | **68 MB** | Live database | YES — DO NOT TOUCH |
| App/Worker/DB containers | Running | Live services | YES — DO NOT TOUCH |

**Estimated reclaimable: ~21 GB**

### FK Issue Root Cause

**The flow for SCHEDULED jobs:**
1. Scheduler creates `BniFetchJob` with `triggeredBy: "SYSTEM"` (worker/src/queue/scheduler.ts:109,200)
2. Worker scrapes report, calls `POST /api/internal/bni-fetch/submit`
3. Submit endpoint reads `job.triggeredBy` = `"SYSTEM"` and passes it as `userId`
4. `processPalmsHtml()` does: `importedBy: userId || "BNI_WORKER"` (submit/route.ts:237)
5. Since `"SYSTEM"` is truthy, it does NOT fall back to `"BNI_WORKER"`
6. `ImportBatch.create({ importedBy: "SYSTEM" })` fails — no User with id `"SYSTEM"`
7. The app returns HTTP 500, worker logs a warn but marks job COMPLETED anyway (processor.ts:281)

**Users in database:**
| id | email | role |
|----|-------|------|
| `87f10dde-...` | admin@bni-tlr.com | SUPER_ADMIN |
| `e1d93c08-...` | kronos@bni-tlr.com | CHAPTER_ADMIN |
| `BNI_WORKER` | worker@system.local | SUPER_ADMIN |

**Data loss scope:**
- Last successful import: **January 26, 2026**
- Months with zero import data: **February 2026, March 2026**
- Worker successfully scraped 792 reports since then (all thrown away by HTTP 500)
- 170 SYSTEM-triggered jobs marked COMPLETED despite import failure
- The HTML content is NOT stored — it was scraped, submitted, failed, and discarded

**Impact:** No PALMS/Sponsor data for Feb or March exists in the DB. After the fix, the next scheduled scrape will import current month data. Past months' data can only be recovered by re-triggering scrapes for those specific months.

---

## Task 1: Pre-Cleanup Backup (on VM)

**Purpose:** Safety net before any cleanup. Even though we're only removing non-critical data, take a DB backup first.

**Step 1: SSH to VM and take a fresh DB backup**

```bash
ssh bni@192.168.2.25
docker exec bni-tlr-db-1 pg_dump -U bni_user -d bni_tlr > ~/backups/pre_cleanup_20260331.sql
ls -lh ~/backups/pre_cleanup_20260331.sql
```

Expected: File exists, ~500KB-1MB in size.

**Step 2: Verify backup is valid**

```bash
head -5 ~/backups/pre_cleanup_20260331.sql
grep -c "CREATE TABLE" ~/backups/pre_cleanup_20260331.sql
```

Expected: SQL header visible, multiple CREATE TABLE statements.

---

## Task 2: Docker Build Cache Cleanup (saves ~17 GB)

**Purpose:** Remove old Docker build layer caches. These are NOT running containers or images — they are intermediate build layers cached from previous `docker compose build` runs.

**Step 1: Verify current containers are healthy BEFORE cleanup**

```bash
ssh bni@192.168.2.25
docker ps --format 'table {{.Names}}\t{{.Status}}'
```

Expected: All 3 containers Up and healthy.

**Step 2: Remove only build cache (NOT images, NOT volumes, NOT containers)**

```bash
docker builder prune -f
```

This command ONLY removes build cache. It does NOT touch:
- Running containers
- Images in use (bni-tlr-app, bni-tlr-bni-worker, postgres)
- Volumes (postgres_data)

Expected: ~17 GB reclaimed.

**Step 3: Verify containers still running after prune**

```bash
docker ps --format 'table {{.Names}}\t{{.Status}}'
curl -s http://localhost:3000/api/health
```

Expected: All containers still Up, health returns `{"status":"ok"}`.

---

## Task 3: Remove Unused Docker Images (saves ~800 MB)

**Purpose:** Remove images that have zero containers using them.

**Step 1: Identify dangling/unused images**

```bash
docker images --format 'table {{.Repository}}\t{{.Tag}}\t{{.Size}}' | grep -E "tracker|20-slim"
```

Expected: `bni-tlr-tracker` (513 MB) and `node:20-slim` (291 MB) shown.

**Step 2: Remove specific unused images only (NOT the ones in use)**

```bash
docker rmi bni-tlr-tracker:latest node:20-slim
```

DO NOT run `docker image prune -a` — that would remove all images not currently in a container, including base images that might be needed for quick restarts.

Expected: ~800 MB reclaimed.

**Step 3: Verify remaining images are intact**

```bash
docker images --format 'table {{.Repository}}\t{{.Tag}}\t{{.Size}}'
```

Expected: `bni-tlr-app`, `bni-tlr-bni-worker`, `postgres:15-alpine`, `node:20-alpine` still present.

---

## Task 4: Journal Log Vacuum (saves ~1.8 GB, requires sudo)

**Purpose:** Reduce systemd journal from 2 GB to ~200 MB by keeping only last 7 days.

**Step 1: Check current journal size**

```bash
ssh bni@192.168.2.25
sudo journalctl --disk-usage
```

Note: This requires sudo. If the `bni` user doesn't have passwordless sudo, skip this task and flag it for the server admin.

**Step 2: Vacuum journals older than 7 days**

```bash
sudo journalctl --vacuum-time=7d
```

**Step 3: Set permanent size limit to prevent re-growth**

```bash
sudo mkdir -p /etc/systemd/journald.conf.d/
echo -e "[Journal]\nSystemMaxUse=200M" | sudo tee /etc/systemd/journald.conf.d/size-limit.conf
sudo systemctl restart systemd-journald
```

**Step 4: Verify**

```bash
sudo journalctl --disk-usage
```

Expected: ~100-200 MB.

---

## Task 5: Snap Cleanup (saves ~2-4 GB, requires sudo evaluation)

**Purpose:** Firefox and GNOME desktop packages are unnecessary on a headless server VM.

**Step 1: Check if the VM has a desktop environment in active use**

```bash
ssh bni@192.168.2.25
echo $DISPLAY
systemctl is-active gdm3 2>/dev/null || echo "no display manager"
```

If the VM is headless (no display, no GDM), proceed. If it has an active desktop, skip this task.

**Step 2: Remove disabled snap revisions (safe — these are old versions kept for rollback)**

```bash
snap list --all | awk '/disabled/{print $1, $3}' | while read name rev; do sudo snap remove "$name" --revision="$rev"; done
```

These are the 8 disabled revisions identified:
- core22 rev 2339, core24 rev 1499, firefox rev 7901, firmware-updater rev 212
- gnome-42-2204 rev 226, snap-store rev 1270, snapd rev 25935, snapd-desktop-integration rev 315

Expected: ~2 GB reclaimed from old revisions alone.

**Step 3 (optional, evaluate first): Remove unused snaps entirely**

If the VM is confirmed headless, these are safe to remove:
```bash
sudo snap remove firefox
sudo snap remove gnome-42-2204
sudo snap remove gnome-46-2404
sudo snap remove gtk-common-themes
sudo snap remove mesa-2404
sudo snap remove snap-store
sudo snap remove firmware-updater
sudo snap remove snapd-desktop-integration
```

**WARNING:** Only do this if confirmed the VM has no desktop use. These packages are large (~6 GB total) but harmless if left.

---

## Task 6: Actions Runner Old Version Cleanup (saves ~1.3 GB)

**Purpose:** GitHub Actions runner keeps old binary versions after self-update.

**Step 1: Check which version is active**

```bash
ssh bni@192.168.2.25
cat ~/actions-runner/.runner | grep -o '"agentVersion":"[^"]*"'
# Or check the symlinks
ls -la ~/actions-runner/bin ~/actions-runner/externals
```

**Step 2: Identify the inactive version**

Two versions exist: `2.333.0` and `2.333.1`. The active one is whichever `bin` and `externals` symlink/point to.

**Step 3: Remove ONLY the inactive version**

```bash
# If 2.333.1 is active:
rm -rf ~/actions-runner/bin.2.333.0 ~/actions-runner/externals.2.333.0
# If 2.333.0 is active:
rm -rf ~/actions-runner/bin.2.333.1 ~/actions-runner/externals.2.333.1
```

Expected: ~670 MB reclaimed.

**Step 4: Verify runner still works**

```bash
sudo systemctl status actions.runner.Kronos-BNI-TLR.service
```

Expected: Active (running).

---

## Task 7: Miscellaneous Cache Cleanup (saves ~330 MB)

**Step 1: Clear npm cache**

```bash
ssh bni@192.168.2.25
npm cache clean --force
```

Expected: ~200 MB reclaimed.

**Step 2: Clear user cache**

```bash
rm -rf ~/.cache/*
```

Expected: ~126 MB reclaimed.

**Step 3: Clean up old backups (keep only the 3 most recent non-zero ones)**

```bash
cd ~/backups
# List non-zero backups sorted by date
ls -lhS *.sql | grep -v "  0 "
# Keep the 3 latest, remove the rest (manual review recommended)
```

DO NOT delete all backups. Keep at least the latest valid one + the fresh one from Task 1.

---

## Task 8: Verify Disk After Cleanup

**Step 1: Check final disk usage**

```bash
ssh bni@192.168.2.25
df -h /
docker system df
```

Expected: Disk usage drops from 87% (~40 GB) to approximately 50-60% (~24-28 GB).

**Step 2: Verify all services still healthy**

```bash
docker ps --format 'table {{.Names}}\t{{.Status}}'
curl -s http://localhost:3000/api/health
```

Expected: All 3 containers Up and healthy, health returns OK.

---

## Task 9: Fix ImportBatch FK Error (Code Change)

**Purpose:** Fix the root cause — `"SYSTEM"` triggeredBy is passed as `importedBy` but no such User exists.

**Files:**
- Modify: `src/app/api/internal/bni-fetch/submit/route.ts:237,299,315`

**Step 1: Write the failing test**

Create a test that simulates a SYSTEM-triggered job submitting a report and verifies ImportBatch is created with a valid user.

**Step 2: Fix the submit endpoint**

In `src/app/api/internal/bni-fetch/submit/route.ts`, the `processPalmsHtml` function receives `job.triggeredBy` as `userId`. For scheduled jobs this is `"SYSTEM"`, which is truthy but not a valid User ID.

Change line 237 from:
```typescript
importedBy: userId || "BNI_WORKER",
```
to logic that resolves non-UUID triggeredBy values to `"BNI_WORKER"`:
```typescript
importedBy: isValidUserId(userId) ? userId : "BNI_WORKER",
```

Where `isValidUserId` checks if the string is a valid UUID (real user) or the known `"BNI_WORKER"` system user ID. Apply the same fix at lines 299 and 315.

A simple implementation:
```typescript
function resolveImportUser(triggeredBy: string | null): string {
  // UUID pattern for real user IDs
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (triggeredBy && (UUID_RE.test(triggeredBy) || triggeredBy === "BNI_WORKER")) {
    return triggeredBy;
  }
  return "BNI_WORKER";
}
```

Then replace all three occurrences:
- Line 237: `importedBy: resolveImportUser(userId),`
- Line 299: `importedBy: resolveImportUser(userId),`
- Line 315: `importedBy: resolveImportUser(userId),`

**Step 3: Run tests to verify the fix passes**

**Step 4: Commit**

```bash
git add src/app/api/internal/bni-fetch/submit/route.ts
git commit -m "fix: resolve non-UUID triggeredBy to BNI_WORKER for ImportBatch creation"
```

---

## Task 10: Deploy the Fix

**Step 1: Deploy to production**

Use the existing deployment workflow or direct deploy:

```bash
ssh bni@192.168.2.25
cd ~/bni-tlr
git fetch origin main
git reset --hard origin/main
docker compose -f docker-compose.yml -f docker-compose.prod.yml build app
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d app
```

**Step 2: Verify the fix is live**

```bash
docker logs bni-tlr-app-1 --tail 10
curl -s http://localhost:3000/api/health
```

**Step 3: Wait for the next scheduled job and verify it imports successfully**

```bash
# Watch worker logs for next job
docker logs bni-tlr-bni-worker-1 --tail 50 -f
# After a job completes, check app logs for success (no FK error)
docker logs bni-tlr-app-1 --tail 20
```

Expected: No more `ImportBatch_importedBy_fkey` errors. Import batches created successfully.

---

## Task 11: Recover Missing Month Data (Post-Fix)

**Purpose:** February and March 2026 have zero import data. After the fix is deployed, manually trigger scrapes for the missing months.

**Step 1: Trigger a manual fetch for February 2026**

Via the app's API (as an authenticated admin) or by creating a manual BniFetchJob:

```bash
# From the app UI: Go to chapter settings > BNI Fetch > trigger manual fetch for 2026-02
# Or via API if available
```

**Step 2: Trigger a manual fetch for March 2026**

Same as above for `2026-03`.

**Step 3: Verify the data was imported**

```bash
docker exec bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "SELECT \"reportMonth\", COUNT(*) FROM \"RawActivityData\" GROUP BY \"reportMonth\" ORDER BY \"reportMonth\" DESC;"
```

Expected: Rows for `2026-02` and `2026-03` now present.

---

## Summary of Savings

| Task | Estimated Savings | Risk Level | Requires Sudo |
|------|------------------|------------|---------------|
| Docker build cache | ~17 GB | None | No |
| Unused Docker images | ~800 MB | None | No |
| Journal vacuum | ~1.8 GB | None | Yes |
| Snap old revisions | ~2 GB | None | Yes |
| Actions runner old ver | ~670 MB | Low (verify active) | No |
| npm + user cache | ~330 MB | None | No |
| Old backups cleanup | ~5 MB | Low (keep latest) | No |
| **Total** | **~22 GB** | | |

## Critical "DO NOT TOUCH" List

- Docker volume `bni-tlr_postgres_data` (68 MB) — live database
- Running containers (bni-tlr-app-1, bni-tlr-db-1, bni-tlr-bni-worker-1)
- Active Docker images (bni-tlr-app, bni-tlr-bni-worker, postgres:15-alpine, node:20-alpine)
- `~/bni-tlr/` directory — application source
- `~/actions-runner/` active version binaries
- `.env.production` or any `.env` files
- Cloudflared credentials (`/etc/cloudflared/`)
