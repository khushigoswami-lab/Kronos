#!/bin/bash
# Import Production Database Script
# Connects to production server (192.168.2.25) and imports database to local Docker container

set -e  # Exit on error

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
GRAY='\033[0;37m'
NC='\033[0m' # No Color

echo -e "${CYAN}========================================"
echo -e "   Import Production Database"
echo -e "========================================${NC}"
echo ""

# Configuration
PROD_SERVER="bni@192.168.2.25"
PROD_CONTAINER="bni-tlr-db-1"
PROD_DB_USER="bni_user"
PROD_DB_NAME="bni_tlr"
LOCAL_CONTAINER="gogreen-db-1"
LOCAL_DB_USER="postgres"
LOCAL_DB_NAME="bni_tlr"
BACKUP_FILE="production_backup_$(date +%Y%m%d_%H%M%S).sql"
TEMP_DIR="/tmp"

echo -e "${YELLOW}Production Server: $PROD_SERVER${NC}"
echo -e "${YELLOW}Local Container: $LOCAL_CONTAINER${NC}"
echo -e "${YELLOW}Backup File: $BACKUP_FILE${NC}"
echo ""

# Step 1: Test SSH connection
echo -e "${CYAN}[1/6] Testing SSH connection to production server...${NC}"
if ssh -o ConnectTimeout=5 "$PROD_SERVER" "echo 'SSH connection successful'" > /dev/null 2>&1; then
    echo -e "${GREEN}   ✓ SSH connection successful${NC}"
else
    echo -e "${RED}   ✗ SSH connection failed${NC}"
    echo ""
    echo -e "${RED}ERROR: Cannot connect to production server.${NC}"
    echo -e "${YELLOW}Please ensure:"
    echo "  1. You have SSH access configured"
    echo "  2. SSH key is set up (passwordless access)"
    echo "  3. Server is accessible on network${NC}"
    echo ""
    echo -e "${YELLOW}Test connection manually:${NC}"
    echo -e "  ssh $PROD_SERVER 'echo Connection successful'"
    exit 1
fi

# Step 2: Check local database container
echo -e "${CYAN}[2/6] Checking local database container...${NC}"
if ! docker ps --filter "name=$LOCAL_CONTAINER" --format "{{.Names}}" | grep -q "^$LOCAL_CONTAINER$"; then
    echo -e "${RED}   ✗ Local database container not running${NC}"
    echo ""
    echo -e "${RED}ERROR: Container '$LOCAL_CONTAINER' not found or not running.${NC}"
    echo -e "${YELLOW}Please start the database container first:${NC}"
    echo "  npm run docker:db"
    exit 1
fi
echo -e "${GREEN}   ✓ Local container is running${NC}"

# Step 3: Create backup on production server
echo -e "${CYAN}[3/6] Creating database backup on production server...${NC}"
echo -e "${GRAY}   (This may take 1-2 minutes depending on data size)${NC}"
if ssh "$PROD_SERVER" "docker exec $PROD_CONTAINER pg_dump -U $PROD_DB_USER $PROD_DB_NAME" > "$TEMP_DIR/$BACKUP_FILE"; then
    BACKUP_SIZE=$(du -h "$TEMP_DIR/$BACKUP_FILE" | cut -f1)
    echo -e "${GREEN}   ✓ Backup created: $BACKUP_SIZE${NC}"
else
    echo -e "${RED}   ✗ Database export failed${NC}"
    echo ""
    echo -e "${RED}ERROR: Failed to create database backup from production.${NC}"
    exit 1
fi

# Step 4: Validate backup file
echo -e "${CYAN}[4/6] Validating backup file...${NC}"
if [ ! -f "$TEMP_DIR/$BACKUP_FILE" ]; then
    echo -e "${RED}   ✗ Backup file not found${NC}"
    exit 1
fi
FILE_SIZE=$(stat -f%z "$TEMP_DIR/$BACKUP_FILE" 2>/dev/null || stat -c%s "$TEMP_DIR/$BACKUP_FILE" 2>/dev/null)
if [ "$FILE_SIZE" -lt 1024 ]; then
    echo -e "${RED}   ✗ Backup file is too small (possibly empty)${NC}"
    echo -e "${YELLOW}   File size: $FILE_SIZE bytes${NC}"
    exit 1
fi
echo -e "${GREEN}   ✓ Backup file is valid${NC}"

# Step 5: Drop existing local database and recreate
echo -e "${CYAN}[5/6] Preparing local database...${NC}"
echo -e "${YELLOW}   WARNING: This will DELETE all existing local data!${NC}"
read -p "   Continue? (yes/no): " confirmation
if [ "$confirmation" != "yes" ]; then
    echo -e "${YELLOW}   ✗ Import cancelled by user${NC}"
    rm -f "$TEMP_DIR/$BACKUP_FILE"
    exit 0
fi

echo -e "${GRAY}   Dropping existing tables...${NC}"
if docker exec -i "$LOCAL_CONTAINER" psql -U "$LOCAL_DB_USER" -d "$LOCAL_DB_NAME" -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;" > /dev/null 2>&1; then
    echo -e "${GREEN}   ✓ Local database cleared${NC}"
else
    echo -e "${RED}   ✗ Failed to clear local database${NC}"
    exit 1
fi

# Step 6: Import backup to local database
echo -e "${CYAN}[6/6] Importing backup to local database...${NC}"
echo -e "${GRAY}   (This may take 1-2 minutes depending on data size)${NC}"
if docker exec -i "$LOCAL_CONTAINER" psql -U "$LOCAL_DB_USER" -d "$LOCAL_DB_NAME" < "$TEMP_DIR/$BACKUP_FILE" > /dev/null 2>&1; then
    echo -e "${GREEN}   ✓ Import completed successfully${NC}"
else
    echo -e "${RED}   ✗ Database import failed${NC}"
    echo ""
    echo -e "${YELLOW}   Backup file saved at: $TEMP_DIR/$BACKUP_FILE${NC}"
    echo -e "${YELLOW}   You can try importing manually:${NC}"
    echo "   docker exec -i $LOCAL_CONTAINER psql -U $LOCAL_DB_USER -d $LOCAL_DB_NAME < $TEMP_DIR/$BACKUP_FILE"
    exit 1
fi

# Cleanup
echo ""
echo -e "${CYAN}Cleaning up...${NC}"
rm -f "$TEMP_DIR/$BACKUP_FILE"
echo -e "${GREEN}   ✓ Temporary files removed${NC}"

# Verify import
echo ""
echo -e "${CYAN}Verifying import...${NC}"
CHAPTER_COUNT=$(docker exec "$LOCAL_CONTAINER" psql -U "$LOCAL_DB_USER" -d "$LOCAL_DB_NAME" -t -c 'SELECT COUNT(*) FROM "Chapter";' | tr -d ' ')
MEMBER_COUNT=$(docker exec "$LOCAL_CONTAINER" psql -U "$LOCAL_DB_USER" -d "$LOCAL_DB_NAME" -t -c 'SELECT COUNT(*) FROM "Member";' | tr -d ' ')

echo -e "${YELLOW}   Chapters imported: $CHAPTER_COUNT${NC}"
echo -e "${YELLOW}   Members imported: $MEMBER_COUNT${NC}"

# Success
echo ""
echo -e "${GREEN}========================================"
echo "   Import Completed Successfully! "
echo "========================================${NC}"
echo ""
echo -e "${CYAN}Next steps:${NC}"
echo "  1. Start the application: npm start"
echo "  2. Login at: http://localhost:3000"
echo "  3. Verify Kronos chapter data is present"
echo ""
