# Deployment Guide

## Production Environment

| Item | Value |
|------|-------|
| **Server IP** | 192.168.2.25 |
| **SSH User** | bni |
| **App Location** | ~/bni-tlr |
| **Domain** | https://kronos.letsdoitsmartly.com |
| **Deployment** | Docker Compose |

## Credentials Reference

> **Note**: Actual credentials are stored on the production server in `~/bni-tlr/.env`. Never commit credentials to the repository.

| Credential | Location |
|------------|----------|
| Database URL | Server `.env` file |
| NEXTAUTH_SECRET | Server `.env` file |
| Admin Login | `admin@bni-tlr.com` / (see server) |
| SSH Access | See server documentation |

## Git Workflow

```
                    ┌─────────────┐
                    │   develop   │  ← Active development
                    └──────┬──────┘
                           │
                           ▼ (Pull Request)
                    ┌─────────────┐
                    │    main     │  ← Production-ready
                    └──────┬──────┘
                           │
                           ▼ (Manual Deploy)
                    ┌─────────────┐
                    │ Production  │
                    └─────────────┘
```

### Development Workflow

1. **Work on develop branch**
   ```bash
   git checkout develop
   # Make changes
   git add .
   git commit -m "feat: description of changes"
   git push origin develop
   ```

2. **Create Pull Request**
   - Go to GitHub
   - Create PR: develop → main
   - CI runs automatically (tests, build)
   - Merge when checks pass

3. **Deploy to Production**
   - GitHub Actions workflow triggers
   - Click "Approve" to deploy

## Manual Deployment

### Quick Deploy (from local)

```bash
# SSH to server
ssh bni@192.168.2.25

# Navigate to app
cd ~/bni-tlr

# Pull latest changes
git pull origin main

# Rebuild and restart
docker compose down
docker compose up -d --build
```

### Using Deploy Script

```bash
ssh bni@192.168.2.25 "cd ~/bni-tlr && ./deploy.sh deploy"
```

## Container Management

### View Status

```bash
docker ps
docker logs bni-tlr-app-1 --tail 50
docker logs bni-tlr-db-1 --tail 50
```

### Restart Services

```bash
docker compose restart
```

### Full Rebuild

```bash
docker compose down
docker compose up -d --build
```

## Database Operations

### Create Backup

```bash
docker exec bni-tlr-db-1 pg_dump -U bni_user bni_tlr > backup_$(date +%Y%m%d).sql
```

### Restore Backup

```bash
cat backup.sql | docker exec -i bni-tlr-db-1 psql -U bni_user bni_tlr
```

### Run Migrations

```bash
# From host (with node_modules)
cd ~/bni-tlr
node_modules/.bin/prisma migrate deploy
```

## Rollback Procedure

### Quick Rollback

```bash
ssh bni@192.168.2.25
cd ~/bni-tlr

# Checkout previous commit
git log --oneline -5  # Find commit to rollback to
git checkout <commit-hash>

# Rebuild
docker compose down
docker compose up -d --build
```

### Using Deploy Script

```bash
./deploy.sh rollback
```

## Health Checks

### Test App Response

```bash
curl -s -o /dev/null -w '%{http_code}' https://kronos.letsdoitsmartly.com/login
# Should return 200
```

### Check Container Health

```bash
docker ps --format 'table {{.Names}}\t{{.Status}}'
```

## Cloudflare Tunnel

The application is exposed via Cloudflare Tunnel to `kronos.letsdoitsmartly.com`.

### Check Tunnel Status

```bash
sudo systemctl status cloudflared
```

### Restart Tunnel

```bash
sudo systemctl restart cloudflared
```

## Environment Variables (Production)

Create `~/bni-tlr/.env` with:

```env
DATABASE_URL="postgresql://bni_user:PASSWORD@db:5432/bni_tlr?schema=public"
NEXTAUTH_URL="https://kronos.letsdoitsmartly.com"
NEXTAUTH_SECRET="YOUR_SECRET_HERE"
NODE_ENV="production"
```

Generate NEXTAUTH_SECRET:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

---

*Last updated: January 8, 2026*
