# Zero-Downtime Deploy Runbook — BNI TLR Tracker

**Prod URL:** https://kronos.letsdoitsmartly.com
**Deploy dir:** `/home/bni/bni-tlr`
**Compose stack:** `docker-compose.yml` + `docker-compose.prod.yml` + `docker-compose.traefik.yml`
**Compose command:** Docker Compose v2 (`docker compose`, not `docker-compose`)

---

## 1. How to Deploy

1. Push to `main`.
2. GitLab CI `build` stage runs automatically — builds and pushes `app`, `ppt-service`, and `worker` images tagged with the commit SHA.
3. In GitLab UI, click the **play** button on the `deploy` job (manual trigger).
4. The pipeline SSHes to the VM and runs `./scripts/deploy-zero-downtime.sh <SHA>`, which:
   - Backs up the database
   - Pulls new images
   - Runs Prisma migrations
   - Rolling-updates `app` then `ppt-service` then `bni-worker`
   - Smoke-tests `/api/health`; auto-rolls back on failure

### Manual deploy from the VM

```bash
cd ~/bni-tlr && git pull origin main
IMAGE_TAG=<sha> ./scripts/deploy-zero-downtime.sh <sha>
```

---

## 2. How to Rollback

### Option A: GitLab UI

1. Go to CI/CD > Pipelines, click **play** on the `rollback` job.
2. To target a specific tag: set the `ROLLBACK_TAG` CI/CD variable first.
3. If `ROLLBACK_TAG` is unset, the script reads `.last-deploy-tag.prev` automatically.

### Option B: SSH

```bash
ssh bni@<DEPLOY_HOST>
cd ~/bni-tlr
./scripts/rollback.sh              # rolls back to previous tag
./scripts/rollback.sh abc1234      # rolls back to a specific tag
```

The rollback script pulls the old images, restarts containers, and smoke-tests. It does **not** reverse database migrations — see section 3 for migration safety.

---

## 3. Safe Database Migrations

All migrations run via `npx prisma migrate deploy` inside the deploy script, before the app container is updated. Follow the expand-contract pattern:

### Rules

| Never do this in one deploy | Do this instead |
|---|---|
| Rename a column | Deploy 1: add new column + backfill. Deploy 2: switch reads. Deploy 3: drop old column. |
| Add `NOT NULL` without a default | Add the column as nullable or with a `DEFAULT`, backfill, then add the constraint. |
| Drop a column that running code reads | Remove all code references first, deploy, then drop the column. |
| Run a migration without a backup | The deploy script auto-creates `backups/pre-migrate-*.sql` — verify it exists. |

### CREATE INDEX CONCURRENTLY (Gap M3)

Prisma wraps each migration in a transaction. `CREATE INDEX CONCURRENTLY` cannot run inside a transaction. To work around this:

1. Create the migration file with `npx prisma migrate dev --create-only`.
2. Edit the generated SQL: remove the `BEGIN`/`COMMIT` wrapper or add `-- CreateIndex` outside the transaction block.
3. Run the index creation manually on the VM:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml \
  exec db psql -U bni_user -d bni_tlr \
  -c "CREATE INDEX CONCURRENTLY idx_name ON table_name (column);"
```

4. Mark the migration as applied: `npx prisma migrate resolve --applied <migration_name>`.

### Restoring from backup

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml \
  exec -T db psql -U bni_user -d bni_tlr < backups/pre-migrate-YYYYMMDD-HHMMSS.sql
```

---

## 4. First-Time Traefik Setup (COMPLETED — reference only)

This was performed during the initial cutover. Kept here for documentation.

1. Extract the Cloudflare Tunnel token from the systemd unit:
   ```bash
   sudo systemctl cat cloudflared | grep -- '--token'
   ```
   Add the token to `.env.production` as `CLOUDFLARE_TUNNEL_TOKEN`.

2. Stop and disable the systemd cloudflared service:
   ```bash
   sudo systemctl stop cloudflared
   sudo systemctl disable cloudflared
   ```

3. Bring down the old Docker stack:
   ```bash
   docker compose down
   ```

4. Start the full stack with all three overlay files:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml up -d
   ```

5. In the Cloudflare Zero Trust dashboard: **Networks > Tunnels > Public Hostname** — retarget the tunnel to `http://localhost:80`.

6. Verify:
   ```bash
   curl http://localhost/api/health
   curl https://kronos.letsdoitsmartly.com/api/health
   ```

7. Stop and disable the GitHub Actions runner (no longer needed with GitLab CI):
   ```bash
   sudo systemctl stop actions.runner.*
   sudo systemctl disable actions.runner.*
   ```

---

## 5. Monitoring During Deploys

Run these from the VM (`ssh bni@<DEPLOY_HOST>`, then `cd ~/bni-tlr`):

| What | Command |
|---|---|
| Container states | `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml ps` |
| App logs (follow) | `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml logs -f app` |
| External health check | `curl -sf https://kronos.letsdoitsmartly.com/api/health` |
| Traefik routing logs | `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml logs traefik` |
| Worker logs | `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml logs -f bni-worker` |

**Tip:** Set an alias in your shell profile:

```bash
alias dc='docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml'
```

Then: `dc ps`, `dc logs -f app`, etc.

---

## 6. Troubleshooting

### 502 during deploy

Traefik's retry middleware (4 attempts, 500ms initial interval) handles brief 502s during container restart. If 502s persist:

```bash
dc logs --tail=50 app        # check app startup errors
dc ps                         # verify app container is running and healthy
dc logs traefik               # check Traefik routing
```

### Migration fails

- A backup was auto-created in `backups/` before the migration ran.
- Read the error output from the deploy script.
- Fix the migration SQL, commit, push, and redeploy.
- If you need to restore the DB, see section 3.

### Worker stuck on shutdown

The worker has an 1800-second (30-minute) graceful shutdown period for long-running Playwright jobs.

```bash
dc logs --tail=100 bni-worker    # check what it's doing
```

If it is truly stuck (past the grace period or unresponsive):

```bash
dc kill bni-worker               # force kill
dc up -d --no-deps bni-worker    # restart
```

### Smoke test fails (auto-rollback)

The deploy script auto-rolls back to the previous tag if the smoke test fails 5 times. Check:

```bash
dc logs --tail=50 app       # app crash or startup failure
dc logs traefik              # routing misconfiguration
curl -v http://localhost/api/health   # bypass tunnel, test locally
```

### Registry pull fails

```bash
echo "$CI_REGISTRY_PASSWORD" | docker login "$CI_REGISTRY" -u "$CI_REGISTRY_USER" --password-stdin
```

Verify `CI_REGISTRY`, `CI_REGISTRY_USER`, and `CI_REGISTRY_PASSWORD` are set correctly in GitLab > Settings > CI/CD > Variables.

### Traefik not routing to app

1. Verify labels are applied:
   ```bash
   dc config | grep -A 10 traefik
   ```
2. Confirm the app is on the `bni-network`:
   ```bash
   docker network inspect bni-network | grep -A 2 app
   ```
3. Check Traefik's provider list:
   ```bash
   dc logs traefik | grep -i provider
   ```

---

## 7. Adding or Removing Services

To add a new service to the zero-downtime stack:

1. **Traefik routing** (if it needs external access): Add labels to the service in `docker-compose.yml`:
   ```yaml
   labels:
     - "traefik.enable=true"
     - "traefik.http.routers.myservice.rule=PathPrefix(`/my-path`)"
     - "traefik.http.routers.myservice.entrypoints=web"
     - "traefik.http.services.myservice.loadbalancer.server.port=8080"
   ```

2. **Deploy/rollback scripts**: Add the service name to the `docker compose pull` and `docker compose up` lines in both `scripts/deploy-zero-downtime.sh` and `scripts/rollback.sh`.

3. **CI build stage**: Add a build block to `.gitlab-ci.yml`:
   ```yaml
   - docker build -t $CI_REGISTRY_IMAGE/myservice:$CI_COMMIT_SHORT_SHA -t $CI_REGISTRY_IMAGE/myservice:latest ./myservice
   - docker push $CI_REGISTRY_IMAGE/myservice:$CI_COMMIT_SHORT_SHA
   - docker push $CI_REGISTRY_IMAGE/myservice:latest
   ```

4. **Compose overlay**: If the service needs prod-specific config (resource limits, env files), add it to `docker-compose.prod.yml`.

5. **Network**: Ensure the service is on `bni-network` so Traefik and other services can reach it.

To remove a service: reverse the above steps. Remove the service from the deploy/rollback scripts first, then remove the compose definition.

---

## CI/CD Variables Reference

| Variable | Source | Purpose |
|---|---|---|
| `DEPLOY_SSH_KEY` | GitLab CI/CD settings | SSH private key for VM access |
| `DEPLOY_HOST` | GitLab CI/CD settings | VM IP address (Tailscale) |
| `DEPLOY_USER` | GitLab CI/CD settings | SSH user (`bni`) |
| `ROLLBACK_TAG` | GitLab CI/CD settings (optional) | Specific tag to rollback to |
| `CI_REGISTRY` | Auto (GitLab) | Container registry URL |
| `CI_REGISTRY_USER` | Auto (GitLab) | Registry auth user |
| `CI_REGISTRY_PASSWORD` | Auto (GitLab) | Registry auth token |
