# Troubleshooting Guide

## Common Issues

### 1. Database Connection Failed

**Symptoms:**
- App container shows "unhealthy"
- Error: `P1001: Can't reach database server`

**Solutions:**

**A. Check if database container is running:**
```bash
docker ps
# Should show bni-tlr-db-1 with status "healthy"
```

**B. Check database logs:**
```bash
docker logs bni-tlr-db-1 --tail 50
```

**C. Verify environment variables:**
```bash
docker exec bni-tlr-app-1 env | grep DATABASE
```

---

### 2. Authentication Errors (P2022)

**Symptoms:**
- Error: `The column 'Chapter.XYZ' does not exist in the current database`
- Prisma client version mismatch

**Solutions:**

**A. Run database migration:**
```bash
# On production server
cd ~/bni-tlr
node_modules/.bin/prisma migrate deploy
```

**B. Direct SQL fix (if migration fails):**
```bash
# Connect to database
docker exec bni-tlr-db-1 psql -U bni_user -d bni_tlr

# Add missing column (example for meetingDay)
CREATE TYPE "MeetingDay" AS ENUM ('SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY');
ALTER TABLE "Chapter" ADD COLUMN "meetingDay" "MeetingDay" NOT NULL DEFAULT 'WEDNESDAY'::"MeetingDay";
```

**C. Restart app container:**
```bash
docker restart bni-tlr-app-1
```

---

### 3. Login Fails

**Symptoms:**
- Login form shows error
- Redirect back to login page after entering credentials

**Solutions:**

**A. Verify user exists:**
```bash
docker exec bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "SELECT email, role, status FROM \"User\";"
```

**B. Reset password:**
```bash
# Generate new bcrypt hash
node -e "const bcrypt = require('bcrypt'); bcrypt.hash('NewPassword123!', 12).then(console.log);"

# Update in database
docker exec bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "UPDATE \"User\" SET \"passwordHash\" = 'HASH_HERE' WHERE email = 'admin@bni-tlr.com';"
```

**C. Check NEXTAUTH_URL matches actual domain:**
```bash
cat ~/bni-tlr/.env | grep NEXTAUTH_URL
# Should match: https://kronos.letsdoitsmartly.com
```

---

### 4. Admin Dashboard Access Denied

**Symptoms:**
- Logged in as Super Admin but redirected from /admin pages
- `userRole: undefined` in logs

**Root Cause:**
Missing JWT/session callbacks in `auth.config.ts` (edge-compatible config).

**Solution:**
Ensure `auth.config.ts` includes both `jwt` and `session` callbacks that pass the role from token to session. See [auth.config.ts](../src/lib/auth.config.ts).

---

### 5. PostgreSQL Password Mismatch

**Symptoms:**
- `FATAL: password authentication failed for user "bni_user"`

**Solution:**
Reset the PostgreSQL user password:

```bash
# Get password from .env
cat ~/bni-tlr/.env | grep DATABASE_URL

# Reset password (replace PASSWORD with actual from DATABASE_URL)
docker exec bni-tlr-db-1 psql -U postgres -d bni_tlr -c "ALTER USER bni_user WITH PASSWORD 'PASSWORD';"

# Restart app
docker restart bni-tlr-app-1
```

---

### 6. Cloudflare Tunnel Not Working

**Symptoms:**
- Site not accessible via public URL
- Error 522 or timeout

**Solutions:**

**A. Check tunnel status:**
```bash
sudo systemctl status cloudflared
```

**B. Restart tunnel:**
```bash
sudo systemctl restart cloudflared
```

**C. Check tunnel logs:**
```bash
journalctl -u cloudflared -f
```

---

### 7. Docker Build Fails

**Symptoms:**
- `docker compose up --build` fails
- npm install errors

**Solutions:**

**A. Clear Docker cache:**
```bash
docker system prune -a
docker compose build --no-cache
```

**B. Check disk space:**
```bash
df -h
```

**C. Check node_modules permissions:**
```bash
rm -rf node_modules
npm install
```

---

### 8. App Container Unhealthy

**Symptoms:**
- `docker ps` shows "unhealthy"
- Health check failing

**Solutions:**

**A. Check app logs:**
```bash
docker logs bni-tlr-app-1 --tail 100
```

**B. Test health endpoint:**
```bash
curl http://localhost:3000/api/auth/session
```

**C. Rebuild container:**
```bash
docker compose down
docker compose up -d --build
```

---

## Verification Checklist

After applying fixes:

- [ ] `docker ps` shows both containers "healthy" (or "Up")
- [ ] `curl http://localhost:3000/login` returns 200
- [ ] Public URL works: https://kronos.letsdoitsmartly.com
- [ ] Login succeeds with admin credentials
- [ ] Admin dashboard accessible (/admin)

---

## Getting Help

1. Check container logs first
2. Verify environment variables
3. Check database connectivity
4. Review recent changes in git

---

*Last updated: January 8, 2026*
