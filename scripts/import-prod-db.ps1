# Simple Production Database Import Script
Write-Host "Importing production database..." -ForegroundColor Cyan
Write-Host ""

$PROD_SERVER = "bni@192.168.2.25"
$PROD_CONTAINER = "bni-tlr-db-1"
$PROD_DB_USER = "bni_user"
$PROD_DB_NAME = "bni_tlr"
$LOCAL_CONTAINER = "gogreen-db-1"
$LOCAL_DB_USER = "postgres"
$LOCAL_DB_NAME = "bni_tlr"
$BACKUP_FILE = Join-Path $env:TEMP "prod_backup_$(Get-Date -Format 'yyyyMMdd_HHmmss').sql"

Write-Host "[1/5] Testing SSH connection..." -ForegroundColor Yellow
ssh -o ConnectTimeout=5 $PROD_SERVER "echo 'Connected'" 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Cannot connect to production server" -ForegroundColor Red
    Write-Host "Test with: ssh $PROD_SERVER" -ForegroundColor Yellow
    exit 1
}
Write-Host "Connected to production server" -ForegroundColor Green

Write-Host "[2/5] Creating database backup..." -ForegroundColor Yellow
ssh $PROD_SERVER "docker exec $PROD_CONTAINER pg_dump -U $PROD_DB_USER $PROD_DB_NAME" | Out-File -FilePath $BACKUP_FILE -Encoding UTF8
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Failed to create backup" -ForegroundColor Red
    exit 1
}
$size = (Get-Item $BACKUP_FILE).Length / 1KB
Write-Host "Backup created: $([math]::Round($size, 2)) KB" -ForegroundColor Green

Write-Host "[3/5] Verifying local database container..." -ForegroundColor Yellow
docker ps --filter "name=$LOCAL_CONTAINER" | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Local database container not running" -ForegroundColor Red
    Write-Host "Run: npm run docker:db" -ForegroundColor Yellow
    exit 1
}
Write-Host "Local container is running" -ForegroundColor Green

Write-Host "[4/5] Clearing local database..." -ForegroundColor Yellow
Write-Host "WARNING: This will delete all local data!" -ForegroundColor Red
$confirm = Read-Host "Continue? (yes/no)"
if ($confirm -ne "yes") {
    Write-Host "Import cancelled" -ForegroundColor Yellow
    Remove-Item $BACKUP_FILE
    exit 0
}
docker exec -i $LOCAL_CONTAINER psql -U $LOCAL_DB_USER -d $LOCAL_DB_NAME -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;" | Out-Null
Write-Host "Local database cleared" -ForegroundColor Green

Write-Host "[5/5] Importing data..." -ForegroundColor Yellow
Get-Content $BACKUP_FILE | docker exec -i $LOCAL_CONTAINER psql -U $LOCAL_DB_USER -d $LOCAL_DB_NAME | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Import failed" -ForegroundColor Red
    Write-Host "Backup saved at: $BACKUP_FILE" -ForegroundColor Yellow
    exit 1
}
Write-Host "Import completed successfully!" -ForegroundColor Green

Write-Host ""
Write-Host "Verifying..." -ForegroundColor Cyan
$chapters = docker exec $LOCAL_CONTAINER psql -U $LOCAL_DB_USER -d $LOCAL_DB_NAME -t -c 'SELECT COUNT(*) FROM "Chapter";'
$members = docker exec $LOCAL_CONTAINER psql -U $LOCAL_DB_USER -d $LOCAL_DB_NAME -t -c 'SELECT COUNT(*) FROM "Member";'
Write-Host "Chapters: $($chapters.Trim())" -ForegroundColor Yellow
Write-Host "Members: $($members.Trim())" -ForegroundColor Yellow

Remove-Item $BACKUP_FILE
Write-Host ""
Write-Host "SUCCESS! Production data imported." -ForegroundColor Green
Write-Host "Next: npm start" -ForegroundColor Cyan
