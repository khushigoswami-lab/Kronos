#!/bin/bash
# =============================================================================
# BNI TLR Tracker - Database Backup Script
# =============================================================================
# Can be run manually or via cron

set -e

DEPLOY_DIR="/opt/bni-tlr"
BACKUP_DIR="${DEPLOY_DIR}/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/db_backup_${TIMESTAMP}.sql"
COMPOSE_FILES="-f docker-compose.yml -f docker-compose.prod.yml"

cd "${DEPLOY_DIR}"

# Load environment
source .env.production

# Create backup directory
mkdir -p "${BACKUP_DIR}"

# Create backup
echo "Creating database backup..."
docker-compose ${COMPOSE_FILES} exec -T db pg_dump -U ${DB_USER} ${DB_NAME} | gzip > "${BACKUP_FILE}.gz"

# Verify backup
if [ -f "${BACKUP_FILE}.gz" ]; then
    SIZE=$(du -h "${BACKUP_FILE}.gz" | cut -f1)
    echo "Backup created: ${BACKUP_FILE}.gz (${SIZE})"
else
    echo "ERROR: Backup failed!"
    exit 1
fi

# Keep only last 30 days of backups
find "${BACKUP_DIR}" -name "db_backup_*.sql.gz" -mtime +30 -delete

echo "Backup complete!"
