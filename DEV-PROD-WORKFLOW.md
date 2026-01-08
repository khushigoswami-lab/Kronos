# Dev/Prod Parity & Direct Deployment Workflow

## Overview
This document describes the workflow for maintaining identical dev and production environments using Docker, enabling direct feature deployment from development to production.

---

## 🎯 Goals
1. **Environment Parity**: Dev and Prod use identical Docker configurations
2. **Simple Deployment**: Push features directly from dev to prod
3. **Safety**: Automated backups and rollback capabilities
4. **Consistency**: Same stack, dependencies, and configurations everywhere

---

## 📦 Architecture: Identical Environments

### Local Development (Windows)
```
Windows Host
├── Docker Desktop
├── VS Code / IDE
└── Git Repository (d:\Projects\GoGreen)
    ├── Dockerfile (same for dev & prod)
    ├── docker-compose.yml (base config)
    ├── docker-compose.dev.yml (dev overrides)
    ├── docker-compose.prod.yml (prod overrides)
    ├── .env.local (local secrets)
    └── Source code
```

### Production (Hyper-V Ubuntu VM)
```
Ubuntu VM (192.168.2.25)
├── Docker Engine
├── Docker Compose
└── /opt/bni-tlr (deployment directory)
    ├── Dockerfile (same as dev)
    ├── docker-compose.yml (same as dev)
    ├── docker-compose.prod.yml (same as dev)
    ├── .env.production (prod secrets)
    └── Source code
```

**Key Principle**: Same Dockerfile, same base compose file = identical environments

---

## 🔄 Development Workflow

### 1. Develop Locally with Docker

**Start development environment:**
```powershell
cd D:\Projects\GoGreen

# Start dev environment (hot reload enabled)
docker-compose -f docker-compose.yml -f docker-compose.dev.yml up
```

**Development stack:**
- App container with hot reload
- PostgreSQL container
- Shared volumes for live code updates
- Dev-specific environment variables (.env.local)

### 2. Test Locally

```powershell
# Run tests
docker-compose exec app npm run test

# Check types
docker-compose exec app npm run type-check

# Lint code
docker-compose exec app npm run lint

# E2E tests
docker-compose exec app npm run test:e2e
```

### 3. Commit Feature

```powershell
# When feature is complete
git add .
git commit -m "feat: add new feature description"
git tag v1.x.x  # Semantic versioning
```

---

## 🚀 Direct Deployment Workflow

### Method 1: Git Push Deployment (Recommended)

**Setup (one-time):**

1. **Initialize Git on server:**
```bash
# On production server
cd /opt/bni-tlr
git init
git remote add origin https://github.com/yourusername/bni-tlr.git
```

2. **Create deployment script** (`/opt/bni-tlr/update-from-dev.sh`):
```bash
#!/bin/bash
set -e

echo "🔄 Pulling latest changes from dev..."
git fetch origin
git checkout main
git pull origin main

echo "📦 Rebuilding Docker images..."
./deploy.sh deploy

echo "✅ Deployment complete!"
```

**Deploy from Windows:**
```powershell
# 1. Push changes from dev
cd D:\Projects\GoGreen
git push origin main

# 2. SSH to server and update
ssh bni@192.168.2.25 "cd /opt/bni-tlr && ./update-from-dev.sh"
```

**One-line deployment:**
```powershell
# Combine push and deploy
git push origin main && ssh bni@192.168.2.25 "cd /opt/bni-tlr && ./update-from-dev.sh"
```

---

### Method 2: Direct rsync Deployment (No Git Required)

**Create sync script** (`sync-to-prod.ps1`):
```powershell
# D:\Projects\GoGreen\sync-to-prod.ps1
$SOURCE = "D:\Projects\GoGreen"
$SERVER = "bni@192.168.2.25"
$TARGET = "/opt/bni-tlr"

Write-Host "🚀 Syncing code to production..." -ForegroundColor Green

# Sync code (excluding node_modules, .next, etc.)
ssh $SERVER "mkdir -p $TARGET"
scp -r `
  -exclude node_modules `
  -exclude .next `
  -exclude .git `
  $SOURCE/* ${SERVER}:${TARGET}/

Write-Host "📦 Deploying on server..." -ForegroundColor Green
ssh $SERVER "cd $TARGET && ./deploy.sh deploy"

Write-Host "✅ Deployment complete!" -ForegroundColor Green
```

**Deploy:**
```powershell
.\sync-to-prod.ps1
```

---

### Method 3: Docker Image Registry (Most Professional)

**Setup Docker Hub/Registry:**

1. **Build and push from dev:**
```powershell
cd D:\Projects\GoGreen

# Build and tag
docker build -t yourusername/bni-tlr:v1.0.0 .
docker build -t yourusername/bni-tlr:latest .

# Push to Docker Hub
docker push yourusername/bni-tlr:v1.0.0
docker push yourusername/bni-tlr:latest
```

2. **Update docker-compose.prod.yml:**
```yaml
services:
  app:
    image: yourusername/bni-tlr:latest
    # Remove 'build' section - use pre-built image
```

3. **Deploy on server:**
```bash
cd /opt/bni-tlr

# Pull latest image
docker-compose -f docker-compose.yml -f docker-compose.prod.yml pull

# Restart with new image
./deploy.sh deploy
```

**Automated version:**
```powershell
# Build, push, and deploy script (deploy-prod.ps1)
$VERSION = git describe --tags --abbrev=0

docker build -t yourusername/bni-tlr:$VERSION .
docker build -t yourusername/bni-tlr:latest .
docker push yourusername/bni-tlr:$VERSION
docker push yourusername/bni-tlr:latest

ssh bni@192.168.2.25 "cd /opt/bni-tlr && docker-compose -f docker-compose.yml -f docker-compose.prod.yml pull && ./deploy.sh deploy"
```

---

## 📁 File Structure for Parity

### Shared Files (Identical in Dev & Prod)
```
d:\Projects\GoGreen\
├── Dockerfile                    # ✅ SAME
├── docker-compose.yml            # ✅ SAME (base config)
├── docker-compose.dev.yml        # Dev-only overrides
├── docker-compose.prod.yml       # ✅ SAME (prod overrides)
├── package.json                  # ✅ SAME
├── next.config.ts                # ✅ SAME
├── prisma/schema.prisma          # ✅ SAME
├── deploy.sh                     # ✅ SAME
├── backup.sh                     # ✅ SAME
└── src/                          # ✅ SAME (all source code)
```

### Environment-Specific Files
```
Development:
├── .env.local                    # Local dev secrets
├── docker-compose.dev.yml        # Hot reload, port mappings

Production:
├── .env.production               # Prod secrets
├── systemd/bni-tlr.service       # Auto-start config
```

---

## 🔐 Environment Variables Strategy

### .env.local (Development)
```bash
DATABASE_URL="postgresql://postgres:postgres@db:5432/bni_tlr?schema=public"
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="dev-secret-not-secure"
NODE_ENV=development
```

### .env.production (Production)
```bash
DATABASE_URL="postgresql://bni_user:SECURE_PASSWORD@db:5432/bni_tlr?schema=public"
NEXTAUTH_URL="https://tlr.yourdomain.com"
NEXTAUTH_SECRET="wWmVpxudbzW2WLwB0x1QwD7VukxGWB91rTTShgqpdao="
NODE_ENV=production
```

**Important**: These files are git-ignored. Never commit secrets!

---

## 🔧 Docker Compose Configurations

### docker-compose.yml (Base - Shared)
```yaml
version: "3.8"

services:
  app:
    build:
      context: .
      dockerfile: Dockerfile
    environment:
      - DATABASE_URL=${DATABASE_URL}
      - NEXTAUTH_URL=${NEXTAUTH_URL}
      - NEXTAUTH_SECRET=${NEXTAUTH_SECRET}
      - NODE_ENV=${NODE_ENV}
    depends_on:
      db:
        condition: service_healthy

  db:
    image: postgres:15-alpine
    environment:
      POSTGRES_USER: ${DB_USER}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      POSTGRES_DB: ${DB_NAME}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${DB_USER}"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  postgres_data:
```

### docker-compose.dev.yml (Dev Overrides)
```yaml
version: "3.8"

services:
  app:
    command: npm run dev  # Hot reload
    ports:
      - "3000:3000"
    volumes:
      - ./src:/app/src:cached  # Live code sync
      - ./prisma:/app/prisma:cached
    env_file:
      - .env.local

  db:
    ports:
      - "5432:5432"  # Expose for pgAdmin
    env_file:
      - .env.local
```

### docker-compose.prod.yml (Production Overrides)
```yaml
version: "3.8"

services:
  app:
    image: bni-tlr-tracker:latest
    restart: always
    env_file:
      - .env.production
    deploy:
      resources:
        limits:
          cpus: '2.0'
          memory: 2G
    logging:
      driver: "json-file"
      options:
        max-size: "10m"
        max-file: "3"

  db:
    restart: always
    ports:
      - "127.0.0.1:5432:5432"  # Localhost only
    env_file:
      - .env.production
    deploy:
      resources:
        limits:
          cpus: '1.0'
          memory: 1G
```

---

## 🧪 Testing Before Production

### Pre-Deployment Checklist

```powershell
# 1. Test locally with PRODUCTION Docker config
cd D:\Projects\GoGreen

# Create temporary .env.production.test
cp .env.production.template .env.production.test
# Fill with test values

# Test with prod config
docker-compose -f docker-compose.yml -f docker-compose.prod.yml --env-file .env.production.test up

# 2. Run full test suite
docker-compose exec app npm run test
docker-compose exec app npm run test:e2e

# 3. Build production image locally
docker build -t bni-tlr-test .

# 4. If all pass, proceed with deployment
```

---

## 📊 Deployment Scenarios

### Scenario 1: Small Feature/Bug Fix
```powershell
# 1. Develop and test locally
npm run dev

# 2. Commit
git commit -m "fix: correct calculation logic"

# 3. Deploy (Method 1 - Git)
git push origin main
ssh bni@192.168.2.25 "cd /opt/bni-tlr && ./update-from-dev.sh"
```

**Time: 2-3 minutes**

---

### Scenario 2: Database Migration Required
```powershell
# 1. Create migration locally
npx prisma migrate dev --name add_new_field

# 2. Test migration locally
npm run dev  # Verify app works

# 3. Commit schema and migration
git add prisma/
git commit -m "feat: add new field to User model"

# 4. Push and deploy
git push origin main
ssh bni@192.168.2.25 "cd /opt/bni-tlr && ./update-from-dev.sh"
```

**Note**: `deploy.sh` automatically runs `prisma migrate deploy`

**Time: 3-5 minutes**

---

### Scenario 3: Major Version Update
```powershell
# 1. Develop and test locally
# ... (extensive testing)

# 2. Tag version
git tag v2.0.0
git push origin v2.0.0

# 3. Create backup point on server
ssh bni@192.168.2.25 "cd /opt/bni-tlr && ./deploy.sh backup"

# 4. Deploy
ssh bni@192.168.2.25 "cd /opt/bni-tlr && git pull origin main && ./deploy.sh deploy"

# 5. If issues, rollback
ssh bni@192.168.2.25 "cd /opt/bni-tlr && ./deploy.sh rollback"
```

**Time: 5-10 minutes (including backup)**

---

## 🔄 Continuous Integration (Future Enhancement)

### GitHub Actions Workflow

Create `.github/workflows/deploy-prod.yml`:

```yaml
name: Deploy to Production

on:
  push:
    branches: [main]
    tags: ['v*']

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout code
        uses: actions/checkout@v3

      - name: Build Docker image
        run: docker build -t bni-tlr:${{ github.sha }} .

      - name: Push to Docker Hub
        run: |
          echo ${{ secrets.DOCKER_PASSWORD }} | docker login -u ${{ secrets.DOCKER_USERNAME }} --password-stdin
          docker push yourusername/bni-tlr:${{ github.sha }}

      - name: Deploy to server
        uses: appleboy/ssh-action@master
        with:
          host: ${{ secrets.SSH_HOST }}
          username: ${{ secrets.SSH_USER }}
          password: ${{ secrets.SSH_PASSWORD }}
          script: |
            cd /opt/bni-tlr
            ./update-from-dev.sh
```

**Result**: Automatic deployment on every push to main!

---

## 🛡️ Safety Measures

### 1. Automated Backups
```bash
# Cron job (already configured)
0 2 * * * /opt/bni-tlr/backup.sh
```

### 2. Pre-Deployment Backup
```bash
# deploy.sh automatically backs up before deploying
./deploy.sh deploy  # Creates backup first
```

### 3. Rollback Capability
```bash
# If deployment fails
./deploy.sh rollback  # Restores last backup

# Or manual rollback
cd /opt/bni-tlr
git checkout <previous-commit>
./deploy.sh deploy
```

### 4. Health Checks
```bash
# Automatic health check in docker-compose
healthcheck:
  test: ["CMD", "wget", "--spider", "http://localhost:3000/api/auth/session"]
  interval: 30s
  timeout: 10s
  retries: 3
```

---

## 📝 Quick Reference Commands

### Development
```powershell
# Start dev environment
docker-compose -f docker-compose.yml -f docker-compose.dev.yml up

# Run tests
docker-compose exec app npm run test

# Database migrations
docker-compose exec app npx prisma migrate dev

# View logs
docker-compose logs -f app
```

### Deployment (Method 1 - Git)
```powershell
# Quick deploy
git push origin main && ssh bni@192.168.2.25 "cd /opt/bni-tlr && ./update-from-dev.sh"

# Deploy with version tag
git tag v1.2.3
git push origin v1.2.3
ssh bni@192.168.2.25 "cd /opt/bni-tlr && git pull && ./deploy.sh deploy"
```

### Deployment (Method 2 - Rsync)
```powershell
.\sync-to-prod.ps1
```

### Production Management
```bash
# SSH to server
ssh bni@192.168.2.25

# View logs
cd /opt/bni-tlr
./deploy.sh logs app

# Restart services
./deploy.sh restart

# Manual backup
./backup.sh

# Check status
docker-compose -f docker-compose.yml -f docker-compose.prod.yml ps
```

---

## 🎯 Best Practices

### 1. Version Control
- **Tag releases**: Use semantic versioning (v1.0.0, v1.1.0, v2.0.0)
- **Meaningful commits**: Use conventional commits (feat:, fix:, chore:)
- **Branch strategy**: main = production-ready code

### 2. Testing
- **Test locally first**: Always test with docker-compose before deploying
- **Run migrations locally**: Test database migrations in development
- **E2E tests**: Run before major deployments

### 3. Deployment
- **Small, frequent deployments**: Deploy small changes often
- **Backup before major changes**: Use `./deploy.sh backup`
- **Monitor after deployment**: Check logs and health endpoints

### 4. Environment Parity
- **Same Node version**: Enforced by Dockerfile
- **Same dependencies**: package-lock.json committed
- **Same configuration**: docker-compose files version-controlled

---

## 🚦 Deployment Decision Tree

```
Do you have uncommitted changes?
├─ Yes → Commit them first
└─ No → Continue

Have you tested locally?
├─ No → Test with: docker-compose up
└─ Yes → Continue

Is this a database migration?
├─ Yes → Test migration locally first
└─ No → Continue

Is this a major version?
├─ Yes → Tag version, create backup
└─ No → Continue

Deploy method preference?
├─ Git → git push && ssh ... update-from-dev.sh
├─ Rsync → .\sync-to-prod.ps1
└─ Registry → docker push && ssh ... deploy

Monitor deployment
└─ Check logs: ./deploy.sh logs app
```

---

## 📈 Success Metrics

Your workflow is working well when:

✅ **Fast deployments**: < 5 minutes from commit to production
✅ **High confidence**: No fear of deploying
✅ **Easy rollback**: Can restore previous version quickly
✅ **Environment parity**: Dev and prod behave identically
✅ **Automated safety**: Backups happen automatically

---

## 🔮 Future Enhancements

### Phase 1 (Current)
- ✅ Docker dev/prod parity
- ✅ Manual deployment scripts
- ✅ Automated backups

### Phase 2 (Next 3 months)
- [ ] GitHub Actions CI/CD
- [ ] Automated testing pipeline
- [ ] Docker registry usage
- [ ] Staging environment

### Phase 3 (Next 6 months)
- [ ] Blue-green deployments
- [ ] Monitoring and alerting
- [ ] Performance tracking
- [ ] Database replication

---

## 💡 Tips for Success

1. **Keep it simple**: Start with git-based deployment, evolve as needed
2. **Trust the process**: Automated backups and rollback mean less risk
3. **Monitor actively**: Check logs after every deployment
4. **Document changes**: Good commit messages = easy troubleshooting
5. **Test locally**: Catching bugs in dev saves time in production

---

**Summary**: With identical Docker configurations in dev and prod, you can confidently push features directly to production using simple git push + automated deployment scripts. The safety nets (backups, rollback, health checks) ensure reliability even with frequent deployments.
