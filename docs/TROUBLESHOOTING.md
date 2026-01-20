# Troubleshooting Guide - Kronos BNI-TLR

**Purpose:** Quick reference for common issues and solutions
**Target Audience:** All users (developers, operators)
**Last Updated:** January 12, 2026

---

## Quick Diagnosis

**Before you start:**
- Check container status: `docker ps`
- View recent logs: `docker logs bni-tlr-app-1 --tail 50`
- Verify environment variables: `cat ~/bni-tlr/.env`

---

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

**D. Restart database:**
```bash
docker restart bni-tlr-db-1
# Wait 10 seconds
docker restart bni-tlr-app-1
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

**D. Verify NEXTAUTH_SECRET is set:**
```bash
cat ~/bni-tlr/.env | grep NEXTAUTH_SECRET
# Should be a long random string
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

**Verify callbacks exist:**
```typescript
// src/lib/auth.config.ts should include:
callbacks: {
  jwt({ token, user }) {
    if (user) {
      token.role = user.role;
      token.chapterId = user.chapterId;
    }
    return token;
  },
  session({ session, token }) {
    if (session.user) {
      session.user.role = token.role;
      session.user.chapterId = token.chapterId;
    }
    return session;
  },
}
```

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

**D. Verify app is accessible locally:**
```bash
curl http://localhost:3000/login
# Should return 200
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
# Ensure at least 5GB free
```

**C. Check node_modules permissions:**
```bash
rm -rf node_modules
npm install
```

**D. Remove dangling volumes:**
```bash
docker volume prune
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

**D. Check if port 3000 is available:**
```bash
netstat -tuln | grep 3000
```

---

### 9. Deployment Script Failures

**Symptoms:**
- Automated deployment scripts (`deploy-auto.sh`, `deploy-full-auto.sh`) failing
- GitHub CLI errors
- CI/CD workflow not triggering

**Solutions:**

#### A. "gh: command not found"

**Cause:** GitHub CLI not installed or terminal not restarted

**Solution:**
1. Install GitHub CLI from https://github.com/cli/cli/releases/latest
2. Restart terminal/IDE
3. Verify: `gh --version`

#### B. "gh auth status" shows not logged in

**Cause:** Not authenticated with GitHub

**Solution:**
```bash
gh auth login
# Follow prompts to authenticate via browser
# Verify: gh auth status
```

#### C. CI checks failing

**Cause:** Type errors, lint errors, or build failures

**Solution:**
1. View CI errors in script output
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

#### D. PR already exists error

**Cause:** Previous PR not merged/closed

**Solution:**
- Script automatically detects and uses existing PR
- No action needed - just continue

#### E. Deployment hanging/stuck

**Cause:** Self-hosted runner offline or deployment hanging

**Solution:**
1. Check runner status:
   ```bash
   ssh bni@192.168.2.25
   sudo systemctl status actions.runner.Kronos-BNI-TLR.service
   ```
2. Restart runner:
   ```bash
   sudo systemctl restart actions.runner.Kronos-BNI-TLR.service
   ```
3. Re-trigger deployment from GitHub UI

#### F. Permission denied errors

**Cause:** Insufficient GitHub permissions

**Solution:**
- Ensure you have write access to the repository
- Check: `gh repo view --json permissions`

**For more details, see:** [DEPLOYMENT.md - Troubleshooting Automation Scripts](DEPLOYMENT.md#troubleshooting-automation-scripts)

---

### 10. BNI Automation Issues

**Symptoms:**
- Automated report download fails
- Playwright automation errors
- Empty or corrupted HTML files

**Solutions:**

#### A. Login fails

**Cause:** Invalid BNI credentials or BNI Connect login flow changed

**Solution:**
1. Verify credentials in `worker/.env`:
   ```bash
   cat worker/.env | grep BNI_
   ```
2. Test login manually at https://www.bniconnectglobal.com/login/
3. If BNI Connect changed login flow, update selectors:
   ```bash
   cd worker
   npx playwright codegen https://www.bniconnectglobal.com/login/
   ```

#### B. Report not found

**Cause:** Navigation path changed or report not available

**Solution:**
1. Verify date format (DD/MM/YYYY for PALMS, YYYY-MM-DD for Slips)
2. Check if report exists for that date in BNI Connect
3. Take screenshot on error (saved to `test-error-*.png`):
   ```typescript
   await page.screenshot({ path: 'test-error-palms.png' });
   ```

#### C. Parser errors

**Cause:** HTML structure changed

**Solution:**
1. Check downloaded HTML file structure:
   ```bash
   cat worker/reports/palms-YYYY-MM.html | grep "Member Name"
   ```
2. Verify header row detection (needs 3+ matching patterns)
3. Check column name mappings in `buildColumnMap()` function
4. Update parser logic in `src/lib/import/html-parser.ts`

#### D. No data for date

**Cause:** Slips Audit only available for actual meeting dates

**Solution:**
1. Check if meeting occurred on that date
2. Verify meeting day configuration in Chapter settings
3. Ensure status is "Draft" or "Complete" (no link = no meeting data)
4. Calculate correct meeting day:
   ```typescript
   function getMostRecentMeetingDay(meetingDayOfWeek: number): Date {
     const today = new Date();
     const currentDayOfWeek = today.getDay();
     let daysSince = currentDayOfWeek - meetingDayOfWeek;
     if (daysSince < 0) daysSince += 7;
     const meetingDay = new Date(today);
     meetingDay.setDate(today.getDate() - daysSince);
     return meetingDay;
   }
   ```

#### E. Import preview shows unmatched members

**Cause:** Member names in report don't match database names

**Solution:**
1. Fuzzy matching handles most variations automatically
2. For persistent mismatches, update member names in database to match BNI Connect:
   ```sql
   UPDATE "Member" SET "firstName" = 'Correct', "lastName" = 'Name'
   WHERE email = 'member@example.com';
   ```
3. Or update BNI Connect to match database names

#### F. Automation hanging or timeout

**Cause:** Slow network, page load delays, or anti-bot detection

**Solution:**
1. Increase delays in `worker/src/utils/delays.ts`
2. Run in non-headless mode to observe: `BROWSER_HEADLESS=false`
3. Add longer waits for page loads:
   ```typescript
   await page.waitForLoadState('networkidle');
   await page.waitForTimeout(5000);
   ```

**For more details, see:** [ARCHITECTURE.md - BNI Report Automation System](ARCHITECTURE.md#bni-report-automation-system)

---

## Verification Checklist

After applying fixes:

- [ ] `docker ps` shows both containers "healthy" (or "Up")
- [ ] `curl http://localhost:3000/login` returns 200
- [ ] Public URL works: https://kronos.letsdoitsmartly.com
- [ ] Login succeeds with admin credentials
- [ ] Admin dashboard accessible (/admin)
- [ ] Traffic Lights page loads with data
- [ ] Database migrations applied successfully
- [ ] GitHub CLI authenticated (`gh auth status`)
- [ ] Self-hosted runner online (if using automated deployment)
- [ ] Cloudflare tunnel running (`sudo systemctl status cloudflared`)

---

## Getting Help

### Debug Steps

1. **Check container logs first**
   ```bash
   docker logs bni-tlr-app-1 --tail 100
   docker logs bni-tlr-db-1 --tail 50
   ```

2. **Verify environment variables**
   ```bash
   cat ~/bni-tlr/.env
   ```

3. **Check database connectivity**
   ```bash
   docker exec bni-tlr-app-1 npx prisma db pull
   ```

4. **Review recent changes in git**
   ```bash
   git log --oneline -10
   ```

### Related Documentation

- **[DEPLOYMENT.md](DEPLOYMENT.md)** - For deployment procedures and automation scripts
- **[ARCHITECTURE.md](ARCHITECTURE.md)** - For system design details and automation architecture
- **[PRODUCT.md](PRODUCT.md)** - For feature requirements and specifications

### Support Channels

- **GitHub Issues**: Report bugs or request features at https://github.com/developer02-byte/Kronos-BNI-TLR/issues
- **Production Logs**: SSH to server and check logs
- **Database GUI**: Use `npx prisma studio` to inspect data

---

*Last updated: January 12, 2026*
