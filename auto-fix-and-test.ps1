# Automated Fix and Test Script
# Run this once - it will prompt for SSH password once, then do everything

Write-Host "=== Database Authentication Fix & Login Test ===" -ForegroundColor Cyan
Write-Host ""

# SSH Commands to fix database
$sshCommands = @"
cd /opt/bni-tlr && \
echo '=== Step 1: Resetting PostgreSQL password ===' && \
docker-compose exec -T db psql -U postgres -d bni_tlr -c "ALTER USER bni_user WITH PASSWORD 'c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a';" && \
echo '=== Step 2: Testing connection ===' && \
docker-compose exec -T app sh -c "PGPASSWORD='c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a' psql -h db -U bni_user -d bni_tlr -c 'SELECT current_user, current_database();'" && \
echo '=== Step 3: Restarting app ===' && \
docker-compose restart app && \
sleep 5 && \
echo '=== Step 4: Checking logs ===' && \
docker-compose logs app --tail=20
"@

Write-Host "Connecting to server..." -ForegroundColor Yellow
ssh administrator@192.168.2.25 $sshCommands

if ($LASTEXITCODE -eq 0) {
    Write-Host "`n=== Database fix completed ===" -ForegroundColor Green
    Write-Host "`nWaiting 10 seconds for app to stabilize..." -ForegroundColor Yellow
    Start-Sleep -Seconds 10

    Write-Host "`n=== Running Playwright login tests ===" -ForegroundColor Cyan

    # Test admin login
    Write-Host "`nTest 1: Admin Login (admin@bni-tlr.com)" -ForegroundColor Yellow
    npx playwright test tests/test-prod-login.spec.ts --headed

    if ($LASTEXITCODE -eq 0) {
        Write-Host "`n✓ Admin login test PASSED" -ForegroundColor Green
        Write-Host "`nAdmin Credentials:" -ForegroundColor Cyan
        Write-Host "  Email: admin@bni-tlr.com" -ForegroundColor White
        Write-Host "  Password: Admin@123" -ForegroundColor White
    } else {
        Write-Host "`n✗ Admin login test FAILED" -ForegroundColor Red
    }

    # TODO: Add chapter admin test when we identify the chapter admin account
    Write-Host "`n=== Chapter Admin Test ===" -ForegroundColor Cyan
    Write-Host "Need to identify chapter admin email from database..." -ForegroundColor Yellow

    $getChapterAdmin = @"
cd /opt/bni-tlr && \
docker-compose exec -T db psql -U bni_user -d bni_tlr -c "SELECT email, role, \"firstName\", \"lastName\" FROM \"User\" WHERE role != 'SUPER_ADMIN' LIMIT 5;"
"@

    Write-Host "`nQuerying for chapter admin accounts..." -ForegroundColor Yellow
    ssh administrator@192.168.2.25 $getChapterAdmin

} else {
    Write-Host "`n✗ Database fix failed" -ForegroundColor Red
    Write-Host "Check the error messages above" -ForegroundColor Yellow
}

Write-Host "`n=== Script Complete ===" -ForegroundColor Cyan
