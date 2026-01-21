# Deployment & Operations Guide - Kronos BNI-TLR

**Purpose:** Complete deployment and operations manual
**Target Audience:** DevOps, system admins, deployers
**Last Updated:** January 12, 2026

---

## Production Environment

| Item | Value |
|------|-------|
| **Server IP** | 192.168.2.25 |
| **SSH User** | bni |
| **SSH Authentication** | SSH key-based (passwordless) |
| **App Location** | ~/bni-tlr |
| **Domain** | https://kronos.letsdoitsmartly.com |
| **Deployment** | Docker Compose |
| **Database** | PostgreSQL 15 |
| **Reverse Proxy** | Cloudflare Tunnel |

---

## Credentials Reference

> **Note**: Actual credentials are stored on the production server in `~/bni-tlr/.env`. Never commit credentials to the repository.

| Credential | Location |
|------------|----------|
| Database URL | Server `.env` file |
| NEXTAUTH_SECRET | Server `.env` file |
| Admin Login | `admin@bni-tlr.com` / (see server) |
| SSH Access | SSH key authentication configured (passwordless) |
| BNI Credentials | Encrypted in database (per chapter) |

---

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

**Success Criteria:** All steps must pass before PR can be merged.

### Deploy Workflow (`.github/workflows/deploy.yml`)

**Triggers:** Manual only (workflow_dispatch)

**Requirements:**
- Must be on `main` branch
- Must type "deploy" to confirm

**Steps:**
1. SSH to production server (via self-hosted runner)
2. Create database backup
3. Pull latest code from main
4. Run Prisma migrations
5. Rebuild Docker containers
6. Wait for health check (30s)
7. Verify container status

### Required GitHub Setup

**Self-Hosted Runner:**

This project uses a self-hosted GitHub Actions runner installed on the production server (192.168.2.25). The deployment workflow runs directly on the server using `runs-on: self-hosted`, so no SSH credentials are needed in GitHub Secrets.

**Verifying Runner Status:**
- Go to: **Settings → Actions → Runners**
- You should see an active self-hosted runner for this repository
- Runner should be online and idle when not deploying

**If Runner is Offline:**
```bash
ssh bni@192.168.2.25
sudo systemctl status actions.runner.Kronos-BNI-TLR.service
sudo systemctl start actions.runner.Kronos-BNI-TLR.service
```

**No GitHub Secrets Required** for basic deployment. The workflow runs on the server with local access to all resources.

> **Note**: The deploy workflow (`.github/workflows/deploy.yml`) uses `runs-on: self-hosted` and executes deployment commands directly on the production server. This is more secure than SSH-based deployment as it doesn't require storing credentials in GitHub.

### How to Deploy (Manual via GitHub UI)

1. **Merge PR to main** (CI must pass)
2. Go to **Actions → Deploy to Production**
3. Click **Run workflow**
4. Select branch: `main`
5. Type `deploy` in confirmation field
6. Click **Run workflow**

---

## Automated Deployment Scripts (Recommended)

Automated deployment scripts reduce deployment time from 15-20 minutes to 2-5 minutes by automating PR creation, CI checks, merging, and deployment triggering.

### Prerequisites

#### 1. Install GitHub CLI

**Windows:**
- Download from: https://github.com/cli/cli/releases/latest
- Get: `gh_X.XX.X_windows_amd64.msi`
- Install and **restart your terminal**

**macOS:**
```bash
brew install gh
```

**Linux:**
```bash
# Debian/Ubuntu
sudo apt install gh

# Fedora/RHEL
sudo dnf install gh
```

#### 2. Authenticate GitHub CLI

```bash
gh auth login
```

- Choose: **GitHub.com** → **HTTPS** → **Yes** → **Web browser**
- Copy code → Paste in browser → Authorize
- Verify:
  ```bash
  gh auth status
  ```

#### 3. Verify Setup

```bash
gh --version    # Should show version number
gh auth status  # Should show "Logged in"
gh repo view    # Should show repo details
```

---

### Available Deployment Scripts

#### Option 1: Interactive Deployment (Recommended)

**Bash** (Git Bash on Windows, macOS, Linux):
```bash
./deploy-auto.sh
```

**PowerShell** (Windows):
```powershell
.\deploy-auto.ps1
```

**What it does:**
- ✅ Checks you're on develop branch
- ✅ Syncs with remote
- ✅ Waits for CI to pass
- ✅ Creates PR (or finds existing)
- ✅ Waits for PR checks to pass
- ⚠️ **Prompts to merge PR**
- ⚠️ **Prompts to deploy to production**
- ✅ Watches deployment progress
- ✅ Shows success/failure status

**Time:** ~3-5 minutes total (including prompts)

**User Interaction:**
- Confirm push to remote (if not pushed)
- Confirm PR merge (safety check)
- Confirm deployment (safety check)

#### Option 2: Fully Automated (Zero Interaction)

```bash
./deploy-full-auto.sh
```

**What it does:**
- Everything from Option 1
- **NO prompts** - fully automated
- Auto-merges PR when CI passes
- Auto-deploys to production
- Continues watching until complete

**Time:** ~2-3 minutes total

⚠️ **Use with caution** - only after testing Option 1 several times first!

---

### Usage Examples

#### Example 1: Deploy Current Changes

```bash
# Ensure you're on develop with committed changes
git checkout develop
git status  # Verify all changes are committed

# Run automated deployment
./deploy-auto.sh

# Answer prompts:
# - Push to remote? → y
# - Merge PR? → y
# - Deploy to production? → y
```

#### Example 2: Full Workflow from Scratch

```bash
# 1. Create feature changes
git checkout develop
git pull origin develop  # Sync first

# ... make your changes ...

git add .
git commit -m "feat: add new traffic lights filter"

# 2. Deploy automatically
./deploy-auto.sh

# Script handles:
# ✓ Pushing to remote
# ✓ Creating PR (develop → main)
# ✓ Waiting for CI to pass
# ✓ Merging PR (after your confirmation)
# ✓ Triggering deployment (after your confirmation)
# ✓ Monitoring deployment status
```

#### Example 3: Deploy Multiple Changes

```bash
# Make several commits on develop
git checkout develop
git commit -m "feat: add export button"
git commit -m "fix: correct date formatting"
git commit -m "docs: update README"

# Deploy all changes at once
./deploy-auto.sh
```

---

### Deployment Flow Diagram

```
┌─────────────┐
│   develop   │ ← You are here (with committed changes)
└─────┬───────┘
      │ 1. Script pushes to remote
      ▼
┌─────────────┐
│ Remote Dev  │ ← CI runs automatically
└─────┬───────┘
      │ 2. Script creates PR
      ▼
┌─────────────┐
│     PR      │ ← Waits for CI checks (type, lint, build)
└─────┬───────┘
      │ 3. Script merges (after confirmation)
      ▼
┌─────────────┐
│    main     │ ← Production-ready code
└─────┬───────┘
      │ 4. Script triggers deployment
      ▼
┌─────────────┐
│ Deployment  │ ← Self-hosted runner executes on server
└─────┬───────┘
      │ 5. Docker rebuild, migrations, health checks
      ▼
┌─────────────┐
│ Production  │ ← Live at kronos.letsdoitsmartly.com
└─────────────┘
```

---

### Time Comparison

| Method | Total Time | Your Active Time | Complexity |
|--------|-----------|------------------|------------|
| **Manual (GitHub UI)** | ~15-20 min | ~10 min | High |
| **Semi-Auto** (`deploy-auto.sh`) | ~3-5 min | ~1 min | Low |
| **Fully-Auto** (`deploy-full-auto.sh`) | ~2-3 min | 10 sec | Very Low |

**Breakdown:**
- Manual: Create PR, wait for CI, merge PR, go to Actions, trigger deploy, monitor
- Semi-Auto: Run script, answer 3 prompts, script handles everything else
- Fully-Auto: Run script, walk away, check back when done

---

### Safety Features

- ✅ **Branch verification** - Ensures you're on develop
- ✅ **CI check validation** - Won't proceed if tests fail
- ✅ **Merge conflict detection** - Alerts if main diverged
- ✅ **Deployment confirmation** - Interactive script requires approval
- ✅ **Real-time progress monitoring** - Shows each step's status
- ✅ **Error handling** - Clear error messages with solutions
- ✅ **Rollback instructions** - Provided if deployment fails

---

### Troubleshooting Automation Scripts

#### "gh: command not found"

**Cause:** GitHub CLI not installed or terminal not restarted

**Solution:**
1. Install GitHub CLI from https://github.com/cli/cli/releases/latest
2. Restart terminal/IDE
3. Verify: `gh --version`

#### "gh auth status" shows not logged in

**Cause:** Not authenticated

**Solution:**
```bash
gh auth login
# Follow prompts to authenticate via browser
```

#### CI failing

**Cause:** Type errors, lint errors, or build failures

**Solution:**
1. Script will show CI errors
2. Fix errors locally:
   ```bash
   npm run lint
   npm run build
   ```
3. Commit fixes:
   ```bash
   git add .
   git commit -m "fix: resolve CI errors"
   ```
4. Run script again: `./deploy-auto.sh`

#### PR already exists

**Cause:** Previous PR not merged/closed

**Solution:**
- Script automatically detects and uses existing PR
- No action needed - just continue with merge confirmation

#### Deployment stuck/hanging

**Cause:** Self-hosted runner offline or deployment hanging

**Solution:**
1. Check runner status:
   ```bash
   ssh bni@192.168.2.25
   sudo systemctl status actions.runner.Kronos-BNI-TLR.service
   ```
2. Restart runner if needed:
   ```bash
   sudo systemctl restart actions.runner.Kronos-BNI-TLR.service
   ```
3. Re-trigger deployment from GitHub UI

---

### Manual Commands Reference

If scripts fail, use these manual GitHub CLI commands:

```bash
# Create PR manually
gh pr create --base main --head develop --title "Deploy: $(date +%Y-%m-%d)"

# Check PR status
gh pr status

# Merge PR manually
gh pr merge 123 --squash --delete-branch=false

# Trigger deployment manually
gh workflow run deploy.yml --ref main --field confirm=deploy

# Watch deployment progress
gh run watch

# List recent workflow runs
gh run list --workflow=deploy.yml --limit=5
```

---

### Rollback Procedure (Automated Scripts)

If deployment fails using automation scripts:

```bash
# 1. Find commit to rollback to
git log --oneline -5

# 2. Revert on main
git checkout main
git revert <commit-hash>
git push origin main

# 3. Redeploy using script
gh workflow run deploy.yml --ref main --field confirm=deploy

# 4. Watch deployment
gh run watch
```

---

## Git Workflow

### Branch Strategy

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
                    │ Production  │  ← Live server
                    └─────────────┘
```

### Development Workflow

1. **Work on develop branch**
   ```bash
   git checkout develop
   git pull origin develop  # Always sync first

   # Make changes
   git add .
   git commit -m "feat: description of changes"
   git push origin develop
   ```

2. **Create Pull Request**
   - **Option A (Automated)**: Use `./deploy-auto.sh`
   - **Option B (Manual)**:
     - Go to GitHub: https://github.com/developer02-byte/Kronos-BNI-TLR
     - Create PR: develop → main
     - CI runs automatically (type check, lint, build)
     - Merge when checks pass

3. **Deploy to Production**
   - **Option A (Automated)**: Script handles this after PR merge
   - **Option B (Manual)**:
     - Go to Actions tab on GitHub
     - Select "Deploy to Production" workflow
     - Click "Run workflow" and type "deploy" to confirm

---

## SSH Key Authentication Setup

SSH key-based authentication is already configured for passwordless access to the production server.

### Verify SSH Access

```bash
# Test SSH connection (should not prompt for password)
ssh bni@192.168.2.25 "echo 'SSH connection successful'"
```

### Setup SSH Keys (if needed on new machine)

If you're setting up a new development machine and need SSH access:

```bash
# 1. Generate SSH key (if you don't have one)
ssh-keygen -t rsa -b 4096 -C "your-email@example.com"

# 2. Copy your public key
cat ~/.ssh/id_rsa.pub

# 3. Add the public key to the server's authorized_keys
# Method A: Using ssh-copy-id (recommended)
ssh-copy-id bni@192.168.2.25

# Method B: Manual (if ssh-copy-id not available)
ssh bni@192.168.2.25 "mkdir -p ~/.ssh && chmod 700 ~/.ssh && echo 'YOUR_PUBLIC_KEY_HERE' >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"

# 4. Test passwordless login
ssh bni@192.168.2.25 "echo 'SSH key authentication working!'"
```

**Note**: Once SSH key authentication is set up, you no longer need to enter a password for SSH/SCP operations.

---

## Manual Deployment

### Quick Deploy (from local machine)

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

### Using Deploy Script (on server)

```bash
ssh bni@192.168.2.25 "cd ~/bni-tlr && ./deploy.sh deploy"
```

---

## Container Management

### View Status

```bash
# List running containers
docker ps

# View app logs
docker logs bni-tlr-app-1 --tail 50

# View database logs
docker logs bni-tlr-db-1 --tail 50

# Follow logs in real-time
docker logs bni-tlr-app-1 -f
```

### Restart Services

```bash
# Restart all services
docker compose restart

# Restart specific service
docker compose restart app
```

### Full Rebuild

```bash
# Stop all containers
docker compose down

# Rebuild and start (pulls new images, rebuilds app)
docker compose up -d --build

# Verify containers are healthy
docker ps --format 'table {{.Names}}\t{{.Status}}'
```

### Clean Build (if issues persist)

```bash
# Stop and remove everything
docker compose down -v

# Remove old images
docker image prune -a

# Rebuild from scratch
docker compose up -d --build
```

---

## Database Operations

### Create Backup

```bash
# Backup to file with timestamp
docker exec bni-tlr-db-1 pg_dump -U bni_user bni_tlr > backup_$(date +%Y%m%d_%H%M%S).sql

# Verify backup
ls -lh backup_*.sql
```

### Restore Backup

```bash
# Restore from backup file
cat backup.sql | docker exec -i bni-tlr-db-1 psql -U bni_user bni_tlr

# Or use file redirection
docker exec -i bni-tlr-db-1 psql -U bni_user bni_tlr < backup.sql
```

### Run Migrations

```bash
# From host (with node_modules)
cd ~/bni-tlr
node_modules/.bin/prisma migrate deploy

# Or use npm script
npm run prisma:migrate:deploy
```

### Database Access (for debugging)

```bash
# Access PostgreSQL CLI
docker exec -it bni-tlr-db-1 psql -U bni_user -d bni_tlr

# Example queries
SELECT COUNT(*) FROM "Member";
SELECT COUNT(*) FROM "MonthlyScore";
\dt  # List tables
\q   # Exit
```

---

## Rollback Procedures

### Method 1: Quick Rollback (Git Revert)

```bash
ssh bni@192.168.2.25
cd ~/bni-tlr

# Find commit to rollback to
git log --oneline -5

# Revert to specific commit (creates new commit)
git revert <commit-hash>
git push origin main

# Redeploy
docker compose down
docker compose up -d --build
```

### Method 2: Using Deploy Script

```bash
ssh bni@192.168.2.25
cd ~/bni-tlr
./deploy.sh rollback
```

### Method 3: Checkout Previous Commit (Quick but dirty)

```bash
ssh bni@192.168.2.25
cd ~/bni-tlr

# Checkout previous commit (detached HEAD)
git log --oneline -5
git checkout <commit-hash>

# Rebuild
docker compose down
docker compose up -d --build
```

**Warning:** Method 3 creates detached HEAD state. Use Method 1 for proper rollback.

### Method 4: Automated Rollback (via GitHub CLI)

```bash
# From your local machine
git checkout main
git revert <commit-hash>
git push origin main

# Trigger deployment
gh workflow run deploy.yml --ref main --field confirm=deploy

# Watch progress
gh run watch
```

---

## Health Checks & Monitoring

### Test App Response

```bash
# Test login page (should return 200)
curl -s -o /dev/null -w '%{http_code}' https://kronos.letsdoitsmartly.com/login

# Test API health endpoint
curl -s https://kronos.letsdoitsmartly.com/api/health | jq
```

### Check Container Health

```bash
# View container status
docker ps --format 'table {{.Names}}\t{{.Status}}'

# Check health of app container
docker inspect bni-tlr-app-1 --format='{{.State.Health.Status}}'

# View container resource usage
docker stats --no-stream
```

### Monitor Logs

```bash
# Watch app logs in real-time
docker logs bni-tlr-app-1 -f

# Watch database logs
docker logs bni-tlr-db-1 -f

# Search logs for errors
docker logs bni-tlr-app-1 --tail 200 | grep -i error
```

---

## Cloudflare Tunnel

The application is exposed via Cloudflare Tunnel to `kronos.letsdoitsmartly.com`.

### Check Tunnel Status

```bash
# Check if tunnel is running
sudo systemctl status cloudflared

# View tunnel logs
sudo journalctl -u cloudflared -f
```

### Restart Tunnel

```bash
# Restart tunnel service
sudo systemctl restart cloudflared

# Verify it's running
sudo systemctl status cloudflared
```

### Tunnel Configuration

Tunnel configuration is located at `/etc/cloudflared/config.yml` on the production server.

**Typical configuration:**
```yaml
tunnel: <tunnel-id>
credentials-file: /etc/cloudflared/<tunnel-id>.json

ingress:
  - hostname: kronos.letsdoitsmartly.com
    service: http://localhost:3000
  - service: http_status:404
```

---

## Environment Variables (Production)

### Production .env File

Create `~/bni-tlr/.env` with:

```env
# Database
DATABASE_URL="postgresql://bni_user:PASSWORD@db:5432/bni_tlr?schema=public"

# NextAuth
NEXTAUTH_URL="https://kronos.letsdoitsmartly.com"
NEXTAUTH_SECRET="YOUR_SECRET_HERE"

# App
NODE_ENV="production"
NEXT_PUBLIC_APP_NAME="BNI TLR Tracker"
NEXT_PUBLIC_APP_URL="https://kronos.letsdoitsmartly.com"

# Optional: BNI Connect Automation
BNI_ENCRYPTION_KEY="your-encryption-key-here"
```

### Generate Secrets

**NEXTAUTH_SECRET:**
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

**BNI_ENCRYPTION_KEY:**
```bash
openssl rand -base64 32
```

---

## Related Documentation

- **[README.md](../README.md)** - Setup and overview
- **[ARCHITECTURE.md](ARCHITECTURE.md)** - Technical design
- **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)** - Common issues and solutions

---

*Last updated: January 12, 2026*
