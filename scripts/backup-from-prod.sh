#!/bin/bash
# Backup production database and download to local machine
# Run this script from your local development machine

set -e

PROD_SERVER="bni@192.168.2.25"
BACKUP_DIR="$(pwd)/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="prod_backup_${TIMESTAMP}.sql"

echo "🔄 Backing up production database..."
echo ""

# Create backups directory
mkdir -p "${BACKUP_DIR}"

# Create backup on production server and download
echo "Creating backup on production server..."
ssh ${PROD_SERVER} "cd ~/bni-tlr && docker exec bni-tlr-db-1 pg_dump -U bni_user bni_tlr" > "${BACKUP_DIR}/${BACKUP_FILE}"

# Verify backup
if [ -f "${BACKUP_DIR}/${BACKUP_FILE}" ]; then
    SIZE=$(du -h "${BACKUP_DIR}/${BACKUP_FILE}" | cut -f1)
    echo ""
    echo "✓ Backup created: ${BACKUP_DIR}/${BACKUP_FILE}"
    echo "  Size: ${SIZE}"
    echo ""
    echo "To restore this backup, run:"
    echo "  ./scripts/restore-backup.sh ${BACKUP_DIR}/${BACKUP_FILE}"
else
    echo "✗ Backup failed!"
    exit 1
fi
