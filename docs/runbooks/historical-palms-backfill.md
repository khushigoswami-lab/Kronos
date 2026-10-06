# Historical PALMS backfill backup and rollback

Use only after the reviewed endpoint is deployed and the operator scripts have produced an immutable baseline. The database dump is streamed to this PC; nothing is written on the staging server.

```powershell
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'; $out = "G:\BackupStaging\bni-staging-prebackfill-$stamp.dump"; $tmp = "$out.tmp-$PID";
if (Test-Path -LiteralPath $out) { throw "Refusing to overwrite existing dump: $out" }; New-Item -ItemType Directory -Force 'G:\BackupStaging' | Out-Null
ssh -o BatchMode=yes sasha@192.168.10.61 'docker exec bni-tlr-db-1 sh -lc ''exec env PGPASSWORD="$POSTGRES_PASSWORD" pg_dump --format=custom --no-owner --no-acl --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"''' > $tmp
if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue; throw 'pg_dump failed' }
pg_restore --list $tmp | Out-Null; if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $tmp; throw 'pg_restore validation failed' }; Move-Item -LiteralPath $tmp -Destination $out
```

Rollback is a staging-wide destructive maintenance operation requiring owner approval. Validate against a disposable local database first: `createdb kronos_backfill_restore_test; pg_restore --clean --if-exists --no-owner --dbname=kronos_backfill_restore_test G:\BackupStaging\<dump>.dump; psql -d kronos_backfill_restore_test -c 'SELECT count(*) FROM "RawActivityData"'; dropdb kronos_backfill_restore_test`. In the approved maintenance window, restore the same dump through the database container with `pg_restore --clean --if-exists --no-owner --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" /restore/<dump>.dump`; it restores `Member`, `RawActivityData`, `MonthlyScore` (including projected rows), `ImportBatch`, `BniFetchJob`, and `BniFetchHistory` together.
