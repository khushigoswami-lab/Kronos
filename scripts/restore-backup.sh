#!/bin/bash
# Restore database backup to local development database
# Usage: ./scripts/restore-backup.sh <backup-file.sql>

set -e

if [ -z "$1" ]; then
    echo "Usage: ./scripts/restore-backup.sh <backup-file.sql>"
    exit 1
fi

BACKUP_FILE="$1"

if [ ! -f "${BACKUP_FILE}" ]; then
    echo "✗ Backup file not found: ${BACKUP_FILE}"
    exit 1
fi

echo "🔄 Restoring database from backup..."
echo "   File: ${BACKUP_FILE}"
echo ""

# Get database container name
DB_CONTAINER=$(docker ps --filter name=gogreen-db --format "{{.Names}}" | head -n 1)

if [ -z "${DB_CONTAINER}" ]; then
    echo "✗ Database container not found. Is Docker running?"
    echo "   Try: npm run docker:db"
    exit 1
fi

echo "✓ Found database container: ${DB_CONTAINER}"
echo ""

# Confirm restore
read -p "⚠️  This will REPLACE all data in your local database. Continue? (y/N) " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "Restore cancelled."
    exit 0
fi

# Drop and recreate database (clean slate)
echo "Dropping existing database..."
docker exec ${DB_CONTAINER} psql -U postgres -c "DROP DATABASE IF EXISTS bni_tlr;"
docker exec ${DB_CONTAINER} psql -U postgres -c "CREATE DATABASE bni_tlr;"

# Restore from backup
echo "Restoring from backup..."
cat "${BACKUP_FILE}" | docker exec -i ${DB_CONTAINER} psql -U postgres -d bni_tlr

echo ""
echo "✓ Database restored successfully!"
echo ""
echo "Next steps:"
echo "  1. Run Prisma migrations: npm run db:migrate"
echo "  2. Start dev server: npm run dev"
