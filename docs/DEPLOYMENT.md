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

## CI/CD Pipeline (GitHub Actions)

### Workflow Overview

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   develop   │ ──► │    main     │ ──► │ Production  │
│  (coding)   │ PR  │  (stable)   │     │  Server     │
└─────────────┘     └─────────────┘     └─────────────┘
       │                   │                   │
       ▼                   ▼                   ▼
   CI: auto            CI: auto          Deploy: manual
   (on push)           (on PR)           (workflow_dispatch)
```

### CI Workflow (`.github/workflows/ci.yml`)

**Triggers:** Push to `develop`, PR to `main`

**Steps:**
1. Checkout code
2. Setup Node.js 20
3. Install dependencies (`npm ci`)
4. Generate Prisma client
5. Run database migrations (test DB)
6. Type check (`tsc --noEmit`)
7. Lint (`eslint`)
8. Build (`next build`)

### Deploy Workflow (`.github/workflows/deploy.yml`)

**Triggers:** Manual only (workflow_dispatch)

**Requirements:**
- Must be on `main` branch
- Must type "deploy" to confirm

**Steps:**
1. SSH to production server
2. Create database backup
3. Pull latest code from main
4. Run Prisma migrations
5. Rebuild Docker containers
6. Wait for health check (30s)
7. Verify container status

### Required GitHub Setup

**Self-Hosted Runner**:

This project uses a self-hosted GitHub Actions runner installed on the production server (192.168.2.25). The deployment workflow runs directly on the server using `runs-on: self-hosted`, so no SSH credentials are needed in GitHub Secrets.

**Verifying Runner Status**:
- Go to: **Settings → Actions → Runners**
- You should see an active self-hosted runner for this repository
- Runner should be online and idle when not deploying

**If Runner is Offline**:
```bash
ssh bni@192.168.2.25
sudo systemctl status actions.runner.Kronos-BNI-TLR.service
sudo systemctl start actions.runner.Kronos-BNI-TLR.service
```

**No GitHub Secrets Required** for basic deployment. The workflow runs on the server with local access to all resources.

> **Note**: The deploy workflow (`.github/workflows/deploy.yml`) uses `runs-on: self-hosted` and executes deployment commands directly on the production server. This is more secure than SSH-based deployment as it doesn't require storing credentials in GitHub.

### How to Deploy

1. **Merge PR to main** (CI must pass)
2. Go to **Actions → Deploy to Production**
3. Click **Run workflow**
4. Select branch: `main`
5. Type `deploy` in confirmation field
6. Click **Run workflow**

---

## Automated Deployment (Recommended)

**For full automation documentation, see:** [`AUTOMATION-README.md`](../AUTOMATION-README.md)

### Quick Start

**Prerequisites:**
1. Install GitHub CLI: https://github.com/cli/cli/releases/latest
2. Authenticate: `gh auth login`
3. Verify: `gh auth status`

### Option 1: Interactive Deployment

**Bash** (Git Bash on Windows):
```bash
./deploy-auto.sh
```

**PowerShell**:
```powershell
.\deploy-auto.ps1
```

**What it does:**
- ✓ Checks you're on develop branch
- ✓ Syncs with remote
- ✓ Waits for CI to pass
- ✓ Creates/finds PR automatically
- ✓ Waits for PR checks
- ⚠️ Prompts to merge PR
- ⚠️ Prompts to deploy
- ✓ Watches deployment
- **Time:** ~3-5 minutes total

### Option 2: Fully Automated (Zero Interaction)

```bash
./deploy-full-auto.sh
```

**What it does:**
- Everything from Option 1
- **NO prompts** - fully automated
- Auto-merges and auto-deploys
- **Time:** ~2-3 minutes total

⚠️ **Use with caution** - only after testing Option 1 first!

### Usage Example

```bash
# Make changes on develop
git checkout develop
# ... make your changes ...
git add .
git commit -m "feat: your feature"

# Run automated deployment
./deploy-auto.sh

# Answer prompts:
# - Push to remote? → y
# - Merge PR? → y
# - Deploy to production? → y
```

### Time Comparison

| Method | Time | Your Effort |
|--------|------|-------------|
| **Manual** | ~15-20 min | High |
| **Semi-Auto** (deploy-auto.sh) | ~3-5 min | Low |
| **Fully-Auto** (deploy-full-auto.sh) | ~2-3 min | None |

### Troubleshooting

**"gh: command not found"**
- GitHub CLI not installed or terminal not restarted
- **Solution**: Install gh CLI and restart terminal

**"gh auth status" shows not logged in**
- Not authenticated
- **Solution**: Run `gh auth login`

**CI failing**
- Script will show CI errors
- **Solution**: Fix errors, commit, push, run script again

**PR already exists**
- Script automatically uses existing PR
- No action needed!

---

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
                           ▼ (Manual Deploy via GitHub Actions)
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
   - Go to GitHub: https://github.com/developer02-byte/Kronos-BNI-TLR
   - Create PR: develop → main
   - CI runs automatically (type check, lint, build)
   - Merge when checks pass

3. **Deploy to Production**
   - Go to Actions tab on GitHub
   - Select "Deploy to Production" workflow
   - Click "Run workflow" and type "deploy" to confirm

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

*Last updated: January 10, 2026*
