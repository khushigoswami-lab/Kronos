# Temporary off-host backup (PPT-rebuild window)

> **Status:** TEMPORARY. Stand up before week-of-PPT-rebuild starts; tear down once the new PPT pipeline is verified end-to-end on a clean restore. See "Decommissioning" at the bottom.
>
> **Why:** during the PPT rebuild we're collecting fresh member-profile data (photos, addresses, family details, maps links, …) that is irreplaceable if the prod VM disk fails. The app-layer backup story (`ProfileSubmission.submittedData` + `ProfileSnapshot`) only protects against bad code overwriting `MemberProfile`; it does not survive hardware loss because every row sits on the same disk.

## What gets backed up

Streamed nightly from prod (`192.168.2.25`) to GitLab VM (`192.168.0.25`). No local intermediate files.

| Source | Destination | Format |
|---|---|---|
| `bni_tlr` Postgres database (`pg_dump` from `bni-tlr-db-1` container) | `/srv/backups/kronos/<YYYY-MM-DD>/db.sql.gz` | gzipped SQL |
| Docker volume `bni-tlr_uploads_data` (MediaPreviewCard uploads — member photos, logos, videos, products) | `/srv/backups/kronos/<YYYY-MM-DD>/bni-tlr_uploads_data.tgz` | gzipped tar |
| Docker volume `bni-tlr_member_photos` (BNI scraper photos) | `/srv/backups/kronos/<YYYY-MM-DD>/bni-tlr_member_photos.tgz` | gzipped tar |
| Docker volume `bni-tlr_profile_uploads` (legacy profile asset path) | `/srv/backups/kronos/<YYYY-MM-DD>/bni-tlr_profile_uploads.tgz` | gzipped tar |

Retention: rolling **7 days** on the destination. The pruner is part of the script, runs at the end of each successful backup.

PPT-service-internal volumes (`slide_content`, `ppt_uploads`, `ppt_downloads`, `ppt_data`) are **not** backed up — they're rebuilt from code/config on every deploy.

## Script

[`scripts/deploy/temp-backup.sh`](../../scripts/deploy/temp-backup.sh) — one-file bash. Streams `pg_dump` and `docker run --rm tar czf -` straight to SSH stdin on the destination, no local intermediate files. Skips a volume gracefully if it doesn't exist on the host.

Env-overridable for ad-hoc testing:

| Variable | Default |
|---|---|
| `BACKUP_DEST_HOST` | `bni@192.168.0.25` |
| `BACKUP_DEST_DIR` | `/srv/backups/kronos` |
| `BACKUP_RETENTION_DAYS` | `7` |
| `BACKUP_DB_CONTAINER` | `bni-tlr-db-1` |
| `BACKUP_DB_USER` | `bni_user` |
| `BACKUP_DB_NAME` | `bni_tlr` |
| `BACKUP_VOLUMES` | space-separated list (defaults to the three above) |

## One-time setup

Run these once, on the prod VM. Each step is idempotent — re-running is fine.

### 1. Verify SSH key trust prod → GitLab VM

```bash
ssh bni@192.168.2.25
ssh -o BatchMode=yes -o ConnectTimeout=5 bni@192.168.0.25 'echo ok'
```

If that returns `ok`: trust is in place, skip to step 2.

If it prompts for password or fails with `Permission denied`:

```bash
# On prod VM, generate a key if you don't have one and copy it to GitLab VM.
[[ -f ~/.ssh/id_ed25519 ]] || ssh-keygen -t ed25519 -N '' -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519.pub bni@192.168.0.25
# Re-test
ssh -o BatchMode=yes bni@192.168.0.25 'echo ok'
```

### 2. Create destination dir on GitLab VM

```bash
ssh bni@192.168.0.25 'sudo install -d -o bni -g bni -m 0750 /srv/backups/kronos && df -h /srv/backups'
```

If `/srv/backups` doesn't exist as a separate mount, `/srv/backups/kronos/` is fine on `/`. The footprint is small (DB ~2 MB compressed; uploads under a few hundred MB total at this stage).

### 3. Drop the script onto the prod VM

The repo at `/home/bni/kronos/` already has a checked-out copy. Pull latest:

```bash
ssh bni@192.168.2.25
cd ~/kronos && git fetch && git checkout main && git pull
chmod +x scripts/deploy/temp-backup.sh
```

If your prod copy of the repo lives somewhere else, adjust the path in the cron entry below.

### 4. Trial run

```bash
~/kronos/scripts/deploy/temp-backup.sh
```

Expected output: a series of `[timestamp] …` lines ending with `temp-backup done`. Verify on the receiver:

```bash
ssh bni@192.168.0.25 'ls -la /srv/backups/kronos/'
```

You should see today's `<YYYY-MM-DD>/` directory containing `db.sql.gz` plus three `.tgz` files.

### 5. Install the cron entry

```bash
( crontab -l 2>/dev/null ; \
  echo "0 2 * * * /home/bni/kronos/scripts/deploy/temp-backup.sh >> /home/bni/kronos/logs/temp-backup.log 2>&1" \
) | crontab -

mkdir -p ~/kronos/logs
```

Verify:

```bash
crontab -l | grep temp-backup
```

The first scheduled run is the next 02:00 IST.

## Sanity checks (run weekly during the rebuild window)

```bash
# Are nightly snapshots actually arriving?
ssh bni@192.168.0.25 'ls -la /srv/backups/kronos/ | tail -10'

# Last run logs from prod
ssh bni@192.168.2.25 'tail -50 ~/kronos/logs/temp-backup.log'

# Restore drill (do this at least once before relying on it):
ssh bni@192.168.0.25 'gunzip -c /srv/backups/kronos/<YYYY-MM-DD>/db.sql.gz | head -50'
```

## Restore (worst-case)

If the prod VM is lost and you need to bring up a fresh prod from a snapshot:

```bash
# 1. Get yesterday's bundle off the GitLab VM.
ssh bni@192.168.0.25 'cd /srv/backups/kronos && tar czf /tmp/kronos-restore.tgz <YYYY-MM-DD>/'
scp bni@192.168.0.25:/tmp/kronos-restore.tgz ~

# 2. On the new prod VM, after `docker compose up -d db` (empty DB):
gunzip -c db.sql.gz | docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr

# 3. Restore each volume:
for v in bni-tlr_uploads_data bni-tlr_member_photos bni-tlr_profile_uploads ; do
  docker volume create "$v"
  docker run --rm -v "$v:/data" -v "$PWD:/restore" alpine:3 \
    tar xzf "/restore/$v.tgz" -C /data
done

# 4. Bring the rest of the stack up.
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

## Decommissioning

When the new PPT pipeline is verified working end-to-end against a clean restore:

```bash
# 1. Stop the cron
ssh bni@192.168.2.25
crontab -l | grep -v temp-backup | crontab -

# 2. Remove the script + log dir
rm ~/kronos/scripts/deploy/temp-backup.sh   # only if you've also removed it from the repo
rm -rf ~/kronos/logs/temp-backup.log

# 3. Optional: clean the destination
ssh bni@192.168.0.25 'rm -rf /srv/backups/kronos'
```

Then delete `scripts/deploy/temp-backup.sh` and this runbook from the repo in a follow-up MR. The whole story is a one-week rental.

## Open ops note

The first restore drill is the test that matters. Schedule it for day 2 of the backup window — restoring a snapshot to a throwaway VM and confirming a full app boot. If that drill passes, the backup story is real; if it doesn't, the script needs fixing before we trust it for the rest of the week.
