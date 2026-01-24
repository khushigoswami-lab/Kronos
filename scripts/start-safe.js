#!/usr/bin/env node

/**
 * Start Safe Script
 * Enforces single production server session and ensures proper cleanup
 * Usage: node scripts/start-safe.js
 */

const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const dockerUtils = require('./docker-utils');

const LOCK_FILE = path.join(__dirname, '..', '.start-lock');
const PORT = 3000;
const STALE_LOCK_TIMEOUT = 60 * 60 * 1000; // 1 hour

// Configuration from environment
const SKIP_DOCKER = process.env.START_SKIP_DOCKER === 'true';

function isProcessRunning(pid) {
  try {
    // On Windows, check if process exists
    execSync(`tasklist /FI "PID eq ${pid}" | findstr ${pid}`, { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

function checkLockFile() {
  if (fs.existsSync(LOCK_FILE)) {
    const lockData = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
    const lockAge = Date.now() - lockData.timestamp;

    // Check if lock is stale
    if (lockAge > STALE_LOCK_TIMEOUT) {
      console.log(`⚠️  Removing stale lock file (${Math.floor(lockAge / 1000 / 60)} minutes old)`);
      fs.unlinkSync(LOCK_FILE);
      return false;
    }

    // Check if the process is still running
    if (!isProcessRunning(lockData.pid)) {
      console.log(`⚠️  Removing orphaned lock file (process ${lockData.pid} not running)`);
      fs.unlinkSync(LOCK_FILE);
      return false;
    }

    // Another production server is running - kill it and take over
    console.log(`⚠️  Production server already running (PID: ${lockData.pid})`);
    console.log(`   Stopping previous session...`);

    try {
      execSync(`taskkill /F /PID ${lockData.pid}`, { stdio: 'pipe' });
      console.log(`✓ Stopped previous production server\n`);
      fs.unlinkSync(LOCK_FILE);
    } catch (err) {
      console.error(`✗ Failed to stop previous server: ${err.message}`);
      process.exit(1);
    }
  }

  return true;
}

function createLockFile() {
  const lockData = {
    pid: process.pid,
    timestamp: Date.now(),
    cwd: process.cwd()
  };
  fs.writeFileSync(LOCK_FILE, JSON.stringify(lockData, null, 2));
  console.log(`✓ Created lock file (PID: ${process.pid})`);
}

function removeLockFile() {
  if (fs.existsSync(LOCK_FILE)) {
    fs.unlinkSync(LOCK_FILE);
    console.log('\n✓ Removed lock file');
  }
}

function killPortIfOccupied() {
  console.log(`Checking port ${PORT}...`);
  try {
    // Run kill-port as a child process
    execSync(`node "${path.join(__dirname, 'kill-port.js')}" ${PORT}`, {
      encoding: 'utf8',
      stdio: 'inherit'
    });
  } catch (error) {
    // Port is free or already handled
  }
}

async function checkDockerDependencies() {
  if (SKIP_DOCKER) {
    console.log('⚠️  Skipping Docker checks (START_SKIP_DOCKER=true)\n');
    return;
  }

  console.log('Checking Docker dependencies...\n');

  // 1. Check if Docker is running
  if (!await dockerUtils.isDockerRunning()) {
    console.error('✗ Docker Desktop is not running');
    console.error('\nPlease start Docker Desktop and try again.');
    console.error('\nAlternatively, you can:');
    console.error('  1. Start Docker Desktop manually');
    console.error('  2. Run: docker-compose up -d db');
    console.error('  3. Or skip Docker checks: START_SKIP_DOCKER=true npm start\n');
    process.exit(1);
  }
  console.log('✓ Docker is running');

  // 2. Check database health
  const dbContainer = await dockerUtils.getDbContainerName();
  const containerFound = await dockerUtils.containerExists(dbContainer);

  if (!containerFound) {
    console.error(`✗ Database container '${dbContainer}' not found`);
    console.error('\nPlease run: docker-compose up -d db\n');
    process.exit(1);
  }

  const isHealthy = await dockerUtils.isContainerHealthy(dbContainer);
  if (!isHealthy) {
    console.error(`✗ Database container is not healthy`);
    console.error('\nPlease check: docker-compose logs db\n');
    process.exit(1);
  }

  console.log('✓ Database is healthy\n');
}

async function main() {
  console.log('🚀 Starting production server with safety checks...\n');

  // 1. Check for existing lock file and kill if needed
  checkLockFile();

  // 2. Check Docker dependencies
  await checkDockerDependencies();

  // 3. Kill any processes on port 3000
  killPortIfOccupied();

  // 4. Create lock file
  createLockFile();
  console.log(`✓ Working directory: ${process.cwd()}\n`);

  // 5. Start Next.js production server
  const child = spawn('next', ['start'], {
    stdio: 'inherit',
    shell: true,
    env: process.env
  });

  // 6. Handle process exit
  const cleanup = () => {
    console.log('\n\nShutting down production server...');
    child.kill('SIGTERM');
    removeLockFile();
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  process.on('exit', removeLockFile);

  child.on('exit', (code) => {
    console.log(`\n Production server exited with code ${code}\n`);
    removeLockFile();
    process.exit(code);
  });

  child.on('error', (err) => {
    console.error(`Failed to start production server: ${err.message}`);
    removeLockFile();
    process.exit(1);
  });
}

// Run main function
main().catch((err) => {
  console.error('Fatal error:', err);
  removeLockFile();
  process.exit(1);
});
