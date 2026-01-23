# Backup production database and download to local machine (Windows PowerShell)
# Run this script from your local development machine

$PROD_SERVER = "bni@192.168.2.25"
$BACKUP_DIR = Join-Path (Get-Location) "backups"
$TIMESTAMP = Get-Date -Format "yyyyMMdd_HHmmss"
$BACKUP_FILE = "prod_backup_$TIMESTAMP.sql"

Write-Host "🔄 Backing up production database..." -ForegroundColor Cyan
Write-Host ""

# Create backups directory
New-Item -ItemType Directory -Force -Path $BACKUP_DIR | Out-Null

# Create backup on production server and download
Write-Host "Creating backup on production server..."
ssh $PROD_SERVER "cd ~/bni-tlr && docker exec bni-tlr-db-1 pg_dump -U bni_user bni_tlr" | Out-File -FilePath "$BACKUP_DIR\$BACKUP_FILE" -Encoding UTF8

# Verify backup
if (Test-Path "$BACKUP_DIR\$BACKUP_FILE") {
    $size = (Get-Item "$BACKUP_DIR\$BACKUP_FILE").Length / 1KB
    Write-Host ""
    Write-Host "✓ Backup created: $BACKUP_DIR\$BACKUP_FILE" -ForegroundColor Green
    Write-Host "  Size: $([math]::Round($size, 2)) KB"
    Write-Host ""
    Write-Host "To restore this backup, run:" -ForegroundColor Yellow
    Write-Host "  .\scripts\restore-backup.ps1 $BACKUP_DIR\$BACKUP_FILE"
} else {
    Write-Host "✗ Backup failed!" -ForegroundColor Red
    exit 1
}
