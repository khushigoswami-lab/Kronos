# Docker Deployment Guide

## Quick Start

1. **Ensure Docker Desktop is running** (Windows)

2. **Start all services**:
   ```bash
   npm run docker:up
   ```

3. **Access the application**:
   - App: http://localhost:3000
   - Health check: http://localhost:3000/api/health
   - Database: localhost:5432 (for external tools like pgAdmin)

4. **View logs**:
   ```bash
   npm run docker:logs
   ```

## Architecture

The application runs with 3 Docker services:

- **app**: Next.js 16 frontend/backend (port 3000)
- **db**: PostgreSQL 15 database (port 5432)
- **bni-worker**: Playwright automation worker (no external port)

## Environment Files

- `.env` - Local development (uses localhost)
- `.env.docker` - Docker deployment (uses Docker service names)

**Key differences**:
- Local: `DATABASE_URL=postgresql://...@localhost:5432/...`
- Docker: `DATABASE_URL=postgresql://...@db:5432/...`

## Automated Port Cleanup

**Important**: `npm run docker:up` and `npm run docker:rebuild` now **automatically clean up port 3000** before starting!

This prevents port conflicts from:
- Local Node.js dev servers (`npm run dev`)
- Other applications using port 3000
- Stale processes from previous runs

**What happens automatically:**
1. ✅ Scans for processes using port 3000
2. ✅ Identifies and kills non-Docker processes
3. ✅ Preserves Docker processes (managed via docker-compose)
4. ✅ Ensures port 3000 is exclusively for Docker

**Manual cleanup** (if needed):
```bash
npm run docker:cleanup-port
```

## Common Commands

```bash
# Start services (with automatic port cleanup)
npm run docker:up

# Start without cleanup (not recommended)
npm run docker:up:unsafe

# Stop services
npm run docker:down

# View logs
npm run docker:logs

# Check health
npm run docker:health

# Clean rebuild with port cleanup (recommended)
npm run docker:rebuild

# Manual port cleanup
npm run docker:cleanup-port
```

## Troubleshooting

### Cannot access localhost:3000

**Symptoms**: Browser shows "This site can't be reached"

**Solutions**:

1. Check containers are running:
   ```bash
   npm run docker:status
   ```

2. Check health status:
   ```bash
   npm run docker:health
   ```

   Should show: `App: healthy` and `DB: healthy`

3. View logs for errors:
   ```bash
   npm run docker:logs
   ```

4. If unhealthy, rebuild:
   ```bash
   npm run docker:rebuild
   ```

### Database connection errors

**Symptoms**: Logs show "Can't reach database server at `localhost:5432`"

**Solution**:

Verify `.env.docker` uses `@db:5432` not `@localhost:5432`:
```env
DATABASE_URL=postgresql://postgres:postgres@db:5432/bni_tlr?schema=public
```

### Worker not connecting to app

**Symptoms**: Worker logs show "ECONNREFUSED app:3000"

**Solution**:

1. Verify app is healthy first:
   ```bash
   docker-compose ps app
   ```

2. Check MAIN_APP_URL in worker:
   ```bash
   docker exec gogreen-bni-worker-1 printenv MAIN_APP_URL
   ```

   Should be: `http://app:3000` (not localhost)

### Port 3000 already in use

**Symptoms**: Error "port is already allocated" or "bind: address already in use"

**Solution (Automatic)**:

Port 3000 is **automatically cleaned up** when you run:
```bash
npm run docker:up        # Cleans port before starting
npm run docker:rebuild   # Cleans port before rebuilding
```

**Manual Solution**:

If you need to clean port 3000 manually:
```bash
# Option 1: Use the cleanup script (recommended)
npm run docker:cleanup-port

# Option 2: Find and kill the process manually
netstat -ano | findstr :3000
taskkill /F /PID <PID>

# Option 3: Use different port in docker-compose.yml
# Change ports: "3001:3000"  # Maps host 3001 to container 3000
```

**Common causes:**
- Local Node.js dev server (`npm run dev`) still running
- Previous Docker container didn't shut down properly
- Another application using port 3000

### Clean slate reset

If all else fails, complete reset:

```bash
# Stop everything
docker-compose down -v

# Remove images
docker rmi gogreen-app gogreen-bni-worker postgres:15-alpine

# Remove volumes (WARNING: deletes database data)
docker volume rm gogreen_postgres_data

# Rebuild from scratch
docker-compose build --no-cache
docker-compose up -d
```

## Windows-Specific Notes

- Requires Docker Desktop for Windows with WSL2 backend
- Use PowerShell or Command Prompt (CMD)
- File paths use backslashes: `d:\Projects\GoGreen`
- localhost and 127.0.0.1 both work correctly

## Production Deployment

For production deployment:

1. Create `.env.docker` from `.env.production.template`
2. Change `NEXTAUTH_URL` to your domain: `https://your-domain.com`
3. Generate strong secrets:
   ```bash
   # NEXTAUTH_SECRET
   openssl rand -base64 32

   # BNI_ENCRYPTION_KEY
   openssl rand -hex 32

   # WORKER_API_KEY
   openssl rand -hex 32
   ```
4. Update database credentials in `.env.docker`
5. Deploy: `docker-compose up -d`

## Health Monitoring

The app includes built-in health checks:

- App health endpoint: http://localhost:3000/api/health
- Docker health check runs every 10 seconds
- Containers auto-restart if health check fails 5 times

Check health status:
```bash
docker inspect gogreen-app-1 --format='{{json .State.Health}}' | jq
```

## Service Communication

### Internal Docker Network

Services communicate using Docker DNS:

- **App → Database**: `postgresql://...@db:5432/...`
- **Worker → App**: `http://app:3000/api/internal/...`
- **Worker → Database**: `postgresql://...@db:5432/...`

### External Access

From host machine to containers:

- **Browser → App**: `http://localhost:3000`
- **Database tools → DB**: `localhost:5432`

## Common Issues

### App container keeps restarting

Check logs for errors:
```bash
docker-compose logs app --tail=100
```

Common causes:
- Missing environment variables (check `.env.docker`)
- Database connection failures
- Build errors during startup

### Worker not processing jobs

1. Check worker is running:
   ```bash
   docker-compose ps bni-worker
   ```

2. Check worker logs:
   ```bash
   docker-compose logs bni-worker --tail=50
   ```

3. Verify worker can reach app:
   ```bash
   docker exec gogreen-bni-worker-1 node -e "require('http').get('http://app:3000/api/health', r => console.log('OK')).on('error', e => console.error('Error:', e.message))"
   ```

### Slow build times

1. Use build cache:
   ```bash
   docker-compose build  # Without --no-cache
   ```

2. Clean old images periodically:
   ```bash
   docker image prune -a
   ```

3. Increase Docker Desktop resources (Settings → Resources)

## Development Workflow

### Local Development (without Docker)

```bash
# Start only the database
npm run docker:db

# Run app locally
npm run dev

# Access at http://localhost:3000
```

### Full Docker Development

```bash
# Start all services
npm run docker:up

# Make code changes (hot reload works)

# Rebuild after dependency changes
npm run docker:rebuild

# View logs
npm run docker:logs
```

### Testing

```bash
# Start services
npm run docker:up

# Run tests against Docker services
npm run test

# Stop services
npm run docker:down
```

## Performance Tuning

### Resource Limits

Worker resource limits (configured in docker-compose.yml):

```yaml
deploy:
  resources:
    limits:
      cpus: '2.0'      # Max 2 CPU cores
      memory: 2G       # Max 2GB RAM
    reservations:
      cpus: '0.5'      # Min 0.5 CPU cores
      memory: 512M     # Min 512MB RAM
```

Adjust based on your needs and system resources.

### Database Performance

For better database performance:

1. Increase shared buffers in PostgreSQL config
2. Add connection pooling
3. Use persistent volumes for data

## Security Best Practices

1. **Never commit `.env.docker` with production secrets**
2. **Rotate keys regularly** (use `openssl rand -hex 32`)
3. **Use strong passwords** for database in production
4. **Limit port exposure** in production (only expose necessary ports)
5. **Run containers as non-root** (already configured)
6. **Keep images updated** regularly

## Backup and Restore

### Backup Database

```bash
# Create backup
docker exec gogreen-db-1 pg_dump -U postgres bni_tlr > backup_$(date +%Y%m%d).sql

# Or use the backup script
npm run db:backup
```

### Restore Database

```bash
# Restore from backup
docker exec -i gogreen-db-1 psql -U postgres bni_tlr < backup_20260129.sql

# Or use the restore script
npm run db:restore backup_20260129.sql
```

## Updating Docker Images

### Update Application Code

```bash
# Pull latest code
git pull

# Rebuild and restart
npm run docker:rebuild
```

### Update Base Images

```bash
# Pull latest base images
docker-compose pull

# Rebuild with new base images
npm run docker:rebuild
```

## Logs and Debugging

### View Logs

```bash
# All services
npm run docker:logs

# Specific service
docker-compose logs app -f
docker-compose logs db -f
docker-compose logs bni-worker -f

# Last 100 lines
docker-compose logs --tail=100
```

### Exec into Container

```bash
# App container
docker exec -it gogreen-app-1 sh

# Database container
docker exec -it gogreen-db-1 psql -U postgres bni_tlr

# Worker container
docker exec -it gogreen-bni-worker-1 sh
```

### Debug Environment Variables

```bash
# View all env vars
docker exec gogreen-app-1 env

# Check specific var
docker exec gogreen-app-1 printenv DATABASE_URL
```

## Additional Resources

- [Docker Compose Documentation](https://docs.docker.com/compose/)
- [Next.js Docker Deployment](https://nextjs.org/docs/deployment#docker-image)
- [PostgreSQL Docker Hub](https://hub.docker.com/_/postgres)
- [Playwright Docker](https://playwright.dev/docs/docker)
