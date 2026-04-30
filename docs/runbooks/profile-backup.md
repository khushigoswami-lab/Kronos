# Profile uploads backup runbook

Operational notes for the nightly disk-to-disk backup of member-uploaded files
(member photos, company logos, product videos, product photos). This is the
**file** half of the profile-data backup story; the **structured-data** half
is `ProfileSubmission` (full payload per submission) + `ProfileSnapshot`
(MemberProfile state captured before each approval), both in Postgres and
covered by the regular DB backup.

## Why a separate backup at all

`MemberProfile` only stores URLs of uploaded files. The actual files live in
the upload directory mounted into the app container. If the upload volume is
lost or accidentally deleted, the URL strings in the database become dangling
references. Daily disk-to-disk copies onto a separate volume protect against
single-disk-failure and accidental-rm without the operational weight of an
offsite or cloud backup.

## Script

`scripts/backup-uploads.sh` (bash; needs git-bash or WSL on Windows).

```
scripts/backup-uploads.sh --source <upload-dir> --dest <backup-root>
                          [--retention-days N] [--dry-run]
```

What it does each run:

1. Creates `<backup-root>/<YYYY-MM-DD>/`.
2. `rsync -a --delete --link-dest=<previous-dated-dir>` from source. Files
   that haven't changed since the prior backup are stored as hardlinks, so
   the on-disk cost of each daily backup is roughly the size of the day's
   churn — not the full upload tree.
3. Prunes any dated directory older than `--retention-days` (default 30).
4. Appends a one-line summary to `<backup-root>/backup.log`.

## Dev host (Windows Server 2022)

- **Source:** the project's `public/uploads/` directory (or whichever
  upload root the running dev container mounts).
- **Destination:** `E:\backups\profile-uploads\` (on the second physical
  disk).
- **Schedule:** Windows Task Scheduler, daily at 02:00.

One-time setup:

```powershell
# Create destination
New-Item -ItemType Directory -Path "E:\backups\profile-uploads" -Force

# Register the task. Adjust the path to git-bash on this host if different.
$bash = "C:\Program Files\Git\bin\bash.exe"
$repoRoot = "D:\Projects\GoGreen"
$cmd = "$bash -c `"cd '$repoRoot' && scripts/backup-uploads.sh --source public/uploads --dest /e/backups/profile-uploads`""

schtasks /Create /TN "GoGreen Profile Uploads Backup" `
  /TR "$cmd" `
  /SC DAILY /ST 02:00 /RU SYSTEM /F
```

To verify:

```powershell
schtasks /Query /TN "GoGreen Profile Uploads Backup" /V /FO LIST
# Trigger an immediate run for testing
schtasks /Run /TN "GoGreen Profile Uploads Backup"
# Inspect the log
Get-Content E:\backups\profile-uploads\backup.log -Tail 5
```

## Prod VM (`192.168.2.25`, Linux)

- **Source:** the Docker volume mount used by the app container for uploads.
  Run `ssh bni@192.168.2.25 'docker compose config'` from the deploy
  directory and look for the `uploads` volume's `Source:` path. Typical
  shape: `/var/lib/gogreen/uploads/` or a named volume under
  `/var/lib/docker/volumes/<name>/_data/`.
- **Destination:** a path on a separate disk mount. **Open ops question** —
  if no second volume is currently mounted, that's a small ops task: add a
  disk, mount it at e.g. `/srv/backups/`, and use `/srv/backups/profile-uploads/`
  as the destination. As an interim, a directory on the existing volume
  (e.g. `/var/backups/profile-uploads/`) reduces the protection scope to
  "accidental rm only" but unblocks scheduling.
- **Schedule:** daily at 02:00 IST via crontab on the VM.

One-time setup (on the prod VM):

```bash
sudo install -d -o bni -g bni /srv/backups/profile-uploads   # adjust path

# Drop the script onto the VM (or pull the repo and reference it). If pulling
# the repo, the script must live on a path the bni user can read.
crontab -l 2>/dev/null | { cat; echo "0 2 * * * /home/bni/gogreen/scripts/backup-uploads.sh --source /var/lib/gogreen/uploads --dest /srv/backups/profile-uploads >> /srv/backups/profile-uploads/cron.log 2>&1"; } | crontab -

# Verify
crontab -l | grep backup-uploads
```

## Restore

These are file-level backups, not snapshots — restore is a plain copy:

```bash
# On the box where uploads need to be restored
rsync -a /srv/backups/profile-uploads/<YYYY-MM-DD>/ /var/lib/gogreen/uploads/
```

If the database also needs to roll back to match the file state at that date,
restore the DB from the regular Postgres backup of the same day.

## What is NOT backed up here

- The Postgres database (covered separately).
- Any uploads received between the last cron run and the failure.
- Files outside the configured `--source` directory.

For offsite / cloud backup of either layer, write a separate plan.
