#!/bin/bash
# =============================================================================
# BNI TLR Tracker - Production Deployment Script
# =============================================================================
# This script handles safe deployment with automatic backups and rollback

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
DEPLOY_DIR="/opt/bni-tlr"
BACKUP_DIR="${DEPLOY_DIR}/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/db_backup_${TIMESTAMP}.sql"
COMPOSE_FILES="-f docker-compose.yml -f docker-compose.prod.yml"

echo -e "${GREEN}=== BNI TLR Tracker Deployment ===${NC}"
echo "Timestamp: ${TIMESTAMP}"

# Function: Create database backup
create_backup() {
    echo -e "${YELLOW}Creating database backup...${NC}"
    mkdir -p "${BACKUP_DIR}"

    # Check if database container is running
    if docker-compose ${COMPOSE_FILES} ps db | grep -q "Up"; then
        docker-compose ${COMPOSE_FILES} exec -T db pg_dump -U ${DB_USER:-bni_user} ${DB_NAME:-bni_tlr} > "${BACKUP_FILE}"
        echo -e "${GREEN}Backup created: ${BACKUP_FILE}${NC}"
    else
        echo -e "${YELLOW}Database not running, skipping backup${NC}"
    fi
}

# Function: Pull latest code
pull_code() {
    echo -e "${YELLOW}Pulling latest code...${NC}"

    if [ -d .git ]; then
        git pull origin main
    else
        echo -e "${YELLOW}Not a git repository, skipping pull${NC}"
    fi
}

# Function: Build Docker images
build_images() {
    echo -e "${YELLOW}Building Docker images...${NC}"
    docker-compose ${COMPOSE_FILES} build --no-cache app ppt-service
    echo -e "${GREEN}Build complete${NC}"
}

# Function: Run database migrations
run_migrations() {
    echo -e "${YELLOW}Running database migrations...${NC}"

    # Ensure database is running
    docker-compose ${COMPOSE_FILES} up -d db
    sleep 5

    # Run migrations in a temporary container
    docker-compose ${COMPOSE_FILES} run --rm app npx prisma migrate deploy
    echo -e "${GREEN}Migrations complete${NC}"
}

# Function: Start services
start_services() {
    echo -e "${YELLOW}Starting services...${NC}"
    docker-compose ${COMPOSE_FILES} up -d

    # Wait for services to be healthy
    echo -e "${YELLOW}Waiting for services to be healthy...${NC}"
    sleep 10

    # Check health
    docker-compose ${COMPOSE_FILES} ps
}

# Function: Verify deployment
verify_deployment() {
    echo -e "${YELLOW}Verifying deployment...${NC}"

    # Check if app is responding
    HEALTH_CHECK=$(docker-compose ${COMPOSE_FILES} exec -T app wget --no-verbose --tries=1 --spider http://localhost:3000/api/auth/session 2>&1 || echo "FAILED")

    if echo "$HEALTH_CHECK" | grep -q "FAILED"; then
        echo -e "${RED}Health check failed!${NC}"
        return 1
    else
        echo -e "${GREEN}Health check passed${NC}"
        return 0
    fi
}

# Function: Rollback
rollback() {
    echo -e "${RED}Deployment failed! Rolling back...${NC}"

    # Restore from backup if exists
    if [ -f "${BACKUP_FILE}" ]; then
        echo -e "${YELLOW}Restoring database from backup...${NC}"
        docker-compose ${COMPOSE_FILES} exec -T db psql -U ${DB_USER:-bni_user} ${DB_NAME:-bni_tlr} < "${BACKUP_FILE}"
    fi

    # Restart services
    docker-compose ${COMPOSE_FILES} restart

    echo -e "${RED}Rollback complete. Please investigate the issue.${NC}"
    exit 1
}

# Function: Cleanup old backups (keep last 10)
cleanup_backups() {
    echo -e "${YELLOW}Cleaning up old backups...${NC}"
    ls -t "${BACKUP_DIR}"/db_backup_*.sql | tail -n +11 | xargs -r rm
    echo -e "${GREEN}Cleanup complete${NC}"
}

# Main deployment flow
main() {
    cd "${DEPLOY_DIR}"

    # Load environment variables
    if [ -f .env.production ]; then
        source .env.production
    else
        echo -e "${RED}Error: .env.production not found${NC}"
        exit 1
    fi

    # Create backup
    create_backup

    # Pull latest code (if git repo)
    pull_code

    # Build images
    build_images || { echo -e "${RED}Build failed${NC}"; exit 1; }

    # Stop app service (keep db running)
    echo -e "${YELLOW}Stopping app service...${NC}"
    docker-compose ${COMPOSE_FILES} stop app

    # Run migrations
    run_migrations || rollback

    # Start all services
    start_services

    # Verify deployment
    if verify_deployment; then
        echo -e "${GREEN}=== Deployment successful! ===${NC}"
        cleanup_backups
    else
        rollback
    fi

    # Show logs
    echo -e "${YELLOW}Recent logs:${NC}"
    docker-compose ${COMPOSE_FILES} logs --tail=50 app
}

# Handle script arguments
case "${1:-deploy}" in
    deploy)
        main
        ;;
    backup)
        cd "${DEPLOY_DIR}"
        source .env.production
        create_backup
        ;;
    rollback)
        cd "${DEPLOY_DIR}"
        source .env.production
        rollback
        ;;
    logs)
        cd "${DEPLOY_DIR}"
        docker-compose ${COMPOSE_FILES} logs -f "${2:-app}"
        ;;
    restart)
        cd "${DEPLOY_DIR}"
        docker-compose ${COMPOSE_FILES} restart
        ;;
    *)
        echo "Usage: $0 {deploy|backup|rollback|logs|restart}"
        exit 1
        ;;
esac
