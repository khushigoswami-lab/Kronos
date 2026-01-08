#!/bin/bash
# One-Time Setup and Test Script
# This will prompt for your SSH password ONCE, then do everything automatically

echo "=== BNI Server - One-Time Setup and Login Test ==="
echo ""
echo "This script will:"
echo "  1. Copy your SSH public key to the server (password required ONCE)"
echo "  2. Fix the database authentication issue"
echo "  3. Test both admin and chapter admin logins"
echo ""

read -p "Press Enter to continue..."

# Step 1: Copy SSH key to server
echo ""
echo "Step 1: Setting up passwordless SSH access..."
echo "(You'll be prompted for your SSH password)"
echo ""

ssh-copy-id -i ~/.ssh/id_rsa.pub administrator@192.168.2.25

if [ $? -ne 0 ]; then
    echo "Failed to copy SSH key. Please check your password and try again."
    exit 1
fi

echo "✓ SSH key configured successfully"
echo ""

# Step 2: Fix database password
echo "Step 2: Fixing PostgreSQL authentication..."
ssh administrator@192.168.2.25 "cd /opt/bni-tlr && docker-compose exec -T db psql -U postgres -d bni_tlr -c \"ALTER USER bni_user WITH PASSWORD 'c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a';\""

if [ $? -eq 0 ]; then
    echo "✓ Database password reset successful"
else
    echo "✗ Database password reset failed"
    exit 1
fi

# Step 3: Verify database connection
echo ""
echo "Step 3: Verifying database connection..."
ssh administrator@192.168.2.25 "cd /opt/bni-tlr && docker-compose exec -T app sh -c \"PGPASSWORD='c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a' psql -h db -U bni_user -d bni_tlr -c 'SELECT current_user, current_database();'\""

if [ $? -eq 0 ]; then
    echo "✓ Database connection verified"
else
    echo "✗ Database connection failed"
    exit 1
fi

# Step 4: Restart app
echo ""
echo "Step 4: Restarting application..."
ssh administrator@192.168.2.25 "cd /opt/bni-tlr && docker-compose restart app"
echo "✓ App restarted, waiting for startup..."
sleep 10

# Step 5: Get user accounts from database
echo ""
echo "Step 5: Retrieving user accounts..."
ssh administrator@192.168.2.25 "cd /opt/bni-tlr && docker-compose exec -T db psql -U bni_user -d bni_tlr -c \"SELECT email, role, \\\"firstName\\\", \\\"lastName\\\" FROM \\\"User\\\" ORDER BY role;\""

# Step 6: Test admin login with Playwright
echo ""
echo "Step 6: Testing admin login with Playwright..."
cd "$(dirname "$0")"
npx playwright test tests/test-prod-login.spec.ts --reporter=line

if [ $? -eq 0 ]; then
    echo ""
    echo "=== ✓ ADMIN LOGIN TEST PASSED ==="
    echo ""
    echo "Admin Credentials:"
    echo "  Email: admin@bni-tlr.com"
    echo "  Password: Admin@123"
else
    echo ""
    echo "=== ✗ ADMIN LOGIN TEST FAILED ==="
    echo "Check the test output above for details"
fi

echo ""
echo "=== Setup and Testing Complete ==="
echo ""
echo "Future SSH connections to 192.168.2.25 will not require a password."
echo ""
