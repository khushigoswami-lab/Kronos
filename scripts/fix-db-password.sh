#!/bin/bash
# Fix PostgreSQL authentication issue
# This script resets the PostgreSQL user password to match DATABASE_URL

set -e

echo "=== PostgreSQL Authentication Fix ==="
echo ""

# Load environment variables
if [ -f .env.production ]; then
    source .env.production
    echo "✓ Loaded .env.production"
elif [ -f .env ]; then
    source .env
    echo "✓ Loaded .env"
else
    echo "✗ No .env file found"
    exit 1
fi

# Extract password from DATABASE_URL if DB_PASSWORD not set
if [ -z "$DB_PASSWORD" ]; then
    DB_PASSWORD=$(echo $DATABASE_URL | sed -n 's/.*:\/\/[^:]*:\([^@]*\)@.*/\1/p')
fi

if [ -z "$DB_USER" ]; then
    DB_USER=$(echo $DATABASE_URL | sed -n 's/.*:\/\/\([^:]*\):.*/\1/p')
fi

echo "Database User: $DB_USER"
echo "Password length: ${#DB_PASSWORD} characters"
echo ""

# Step 1: Test current connection
echo "Step 1: Testing current connection..."
if docker-compose exec app sh -c "PGPASSWORD='$DB_PASSWORD' psql -h db -U $DB_USER -d bni_tlr -c 'SELECT 1;'" > /dev/null 2>&1; then
    echo "✓ Connection already works! No fix needed."
    exit 0
else
    echo "✗ Connection failed. Proceeding with password reset..."
fi
echo ""

# Step 2: Reset password using postgres superuser
echo "Step 2: Resetting PostgreSQL user password..."
docker-compose exec db psql -U postgres -d bni_tlr -c "ALTER USER $DB_USER WITH PASSWORD '$DB_PASSWORD';"

if [ $? -eq 0 ]; then
    echo "✓ Password reset successful"
else
    echo "✗ Password reset failed"
    echo ""
    echo "This might happen if:"
    echo "  - postgres user doesn't exist"
    echo "  - postgres user doesn't have superuser privileges"
    echo ""
    echo "Alternative: Recreate database with correct password"
    echo "Run: docker-compose down && docker volume rm bni-tlr_postgres_data && docker-compose up -d"
    exit 1
fi
echo ""

# Step 3: Verify the fix
echo "Step 3: Verifying connection..."
if docker-compose exec app sh -c "PGPASSWORD='$DB_PASSWORD' psql -h db -U $DB_USER -d bni_tlr -c 'SELECT current_user, current_database();'"; then
    echo "✓ Connection verified!"
else
    echo "✗ Connection still failing"
    exit 1
fi
echo ""

# Step 4: Restart app
echo "Step 4: Restarting app container..."
docker-compose restart app
echo "✓ App restarted"
echo ""

# Step 5: Check logs
echo "Step 5: Checking app logs..."
sleep 3
docker-compose logs app | tail -15
echo ""

echo "=== Fix Complete ==="
echo ""
echo "Next steps:"
echo "1. Test login at https://kronos.letsdoitsmartly.com/login"
echo "2. Credentials: admin@bni-tlr.com / Admin@123"
echo ""
