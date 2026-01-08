# One-Time Setup and Fix Script
# Run this once - enter password when prompted, then it runs automatically

Write-Host "=== BNI Server - One-Time Setup and Fix ===" -ForegroundColor Cyan
Write-Host ""

$server = "bni@192.168.2.25"
$sshDir = "$env:USERPROFILE\.ssh"
$keyPath = "$sshDir\id_rsa"

# Step 1: Setup SSH key (will prompt for password)
Write-Host "Step 1: Setting up passwordless SSH access..." -ForegroundColor Yellow
Write-Host "(You will be prompted for your SSH password)" -ForegroundColor Cyan
Write-Host ""

# Copy public key to server
type "$keyPath.pub" | ssh $server "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys"

if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "Failed to setup SSH key. Please check your password and try again." -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "SSH key configured successfully!" -ForegroundColor Green
Write-Host ""

# Step 2: Fix database password
Write-Host "Step 2: Fixing PostgreSQL authentication..." -ForegroundColor Yellow
ssh $server "cd ~/bni-tlr && docker-compose exec -T db psql -U postgres -d bni_tlr -c `"ALTER USER bni_user WITH PASSWORD 'c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a';`""

if ($LASTEXITCODE -eq 0) {
    Write-Host "Database password reset successful" -ForegroundColor Green
} else {
    Write-Host "Database password reset failed" -ForegroundColor Red
    exit 1
}

# Step 3: Verify database connection
Write-Host ""
Write-Host "Step 3: Verifying database connection..." -ForegroundColor Yellow
ssh $server "cd ~/bni-tlr && docker-compose exec -T app sh -c `"PGPASSWORD='c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a' psql -h db -U bni_user -d bni_tlr -c 'SELECT current_user, current_database();'`""

if ($LASTEXITCODE -eq 0) {
    Write-Host "Database connection verified" -ForegroundColor Green
} else {
    Write-Host "Database connection failed" -ForegroundColor Red
    exit 1
}

# Step 4: Restart app
Write-Host ""
Write-Host "Step 4: Restarting application..." -ForegroundColor Yellow
ssh $server "cd ~/bni-tlr && docker-compose restart app"
Write-Host "App restarted, waiting for startup..." -ForegroundColor Green
Start-Sleep -Seconds 10

# Step 5: Get all user accounts
Write-Host ""
Write-Host "Step 5: Retrieving user accounts from database..." -ForegroundColor Yellow
Write-Host ""
ssh $server "cd ~/bni-tlr && docker-compose exec -T db psql -U bni_user -d bni_tlr -c `"SELECT email, role, \`"firstName\`", \`"lastName\`" FROM \`"User\`" ORDER BY role;`""

# Step 6: Test admin login
Write-Host ""
Write-Host "Step 6: Testing admin login with Playwright..." -ForegroundColor Yellow
Write-Host ""

cd d:\Projects\GoGreen
npx playwright test tests/test-prod-login.spec.ts --headed

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "=== LOGIN TEST PASSED ===" -ForegroundColor Green
    Write-Host ""
    Write-Host "ADMIN CREDENTIALS:" -ForegroundColor Cyan
    Write-Host "  Email: admin@bni-tlr.com" -ForegroundColor White
    Write-Host "  Password: Admin@123" -ForegroundColor White
    Write-Host ""
} else {
    Write-Host ""
    Write-Host "=== LOGIN TEST FAILED ===" -ForegroundColor Red
    Write-Host "Check the browser window for details" -ForegroundColor Yellow
    Write-Host ""
}

Write-Host "=== Setup Complete ===" -ForegroundColor Cyan
Write-Host ""
Write-Host "Future SSH connections will not require a password." -ForegroundColor White
Write-Host ""
