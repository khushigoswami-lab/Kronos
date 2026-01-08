# Fix PostgreSQL Authentication Issue

## Problem
The application cannot authenticate to the PostgreSQL database despite correct credentials in DATABASE_URL. This occurs because:
1. PostgreSQL user password is set when container first starts (from POSTGRES_PASSWORD env var)
2. Database backup restoration imports schema/data but NOT PostgreSQL system user passwords
3. The PostgreSQL user password may not match the password in DATABASE_URL

## Root Cause
When the database was restored from backup, the PostgreSQL user `bni_user` retained its original password (or default password), but the DATABASE_URL expects password: `c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a`

## Solution
Reset the PostgreSQL user password to match the DATABASE_URL.

## Fix Commands (Run on Production Server)

### Step 1: Connect to the server
```bash
ssh administrator@192.168.2.25
cd /opt/bni-tlr
```

### Step 2: Reset PostgreSQL user password
```bash
# Connect to PostgreSQL as superuser (postgres) and reset bni_user password
docker-compose exec db psql -U postgres -d bni_tlr -c "ALTER USER bni_user WITH PASSWORD 'c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a';"
```

### Step 3: Verify the fix
```bash
# Test connection from app container
docker-compose exec app sh -c "PGPASSWORD='c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a' psql -h db -U bni_user -d bni_tlr -c 'SELECT current_user, current_database();'"
```

Expected output:
```
 current_user | current_database
--------------+------------------
 bni_user     | bni_tlr
(1 row)
```

### Step 4: Restart app container
```bash
docker-compose restart app
```

### Step 5: Verify login works
```bash
# Check app logs
docker-compose logs app | tail -20

# The authentication error should be gone
```

## Alternative: If postgres user doesn't have access

If the above fails because postgres user doesn't exist or doesn't have superuser privileges, try:

```bash
# Stop containers
docker-compose down

# Remove the database volume (THIS WILL DELETE ALL DATA - backup first!)
docker volume rm bni-tlr_postgres_data

# Recreate with correct password from .env.production
docker-compose up -d db

# Wait for database to be ready
sleep 10

# Restore backup again
cat ~/backups/pm2_backup_20260107_124204.sql | docker-compose exec -T db psql -U bni_user bni_tlr

# Start app
docker-compose up -d app
```

## Verification Checklist

After applying the fix:
- [ ] Database connection test succeeds from app container
- [ ] App container logs show no authentication errors
- [ ] Login at https://kronos.letsdoitsmartly.com/login works with admin@bni-tlr.com / Admin@123
- [ ] Playwright test passes

## Test Login (From Local Machine)

Run the Playwright test:
```bash
cd d:\Projects\GoGreen
npx playwright test tests/test-prod-login.spec.ts --headed
```

Expected result: Test passes, user is redirected away from login page.
