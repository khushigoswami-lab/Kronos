# Quick Fix for Login Issue

## The Problem
PostgreSQL user password doesn't match the DATABASE_URL after backup restoration.

## The Solution (Copy-Paste Commands)

### Option 1: Upload and Run Fix Script (Recommended)

```bash
# Upload the fix script to server
scp scripts/fix-db-password.sh administrator@192.168.2.25:/opt/bni-tlr/

# SSH to server and run it
ssh administrator@192.168.2.25 "cd /opt/bni-tlr && chmod +x fix-db-password.sh && ./fix-db-password.sh"
```

### Option 2: Direct Command (If Option 1 Fails)

```bash
# Connect to server
ssh administrator@192.168.2.25

# Run this single command to fix password
cd /opt/bni-tlr && docker-compose exec db psql -U postgres -d bni_tlr -c "ALTER USER bni_user WITH PASSWORD 'c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a';" && docker-compose restart app

# Test connection
docker-compose exec app sh -c "PGPASSWORD='c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a' psql -h db -U bni_user -d bni_tlr -c 'SELECT current_user;'"
```

## After Running the Fix

Test login with Playwright:
```bash
cd d:\Projects\GoGreen
npx playwright test tests/test-prod-login.spec.ts --headed
```

Expected: Login succeeds with admin@bni-tlr.com / Admin@123

## If Still Failing

See [fix-db-auth.md](fix-db-auth.md) for detailed troubleshooting steps.
