#!/usr/bin/env node

/**
 * Dev Safe Script
 * Enforces single dev server session and ensures proper cleanup
 * Usage: node scripts/dev-safe.js
 */

const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const dockerUtils = require('./docker-utils');

const LOCK_FILE = path.join(__dirname, '..', '.dev-lock');
const PORT = 3000;
const STALE_LOCK_TIMEOUT = 60 * 60 * 1000; // 1 hour

// Configuration from environment
const AUTO_DOCKER = process.env.DEV_AUTO_DOCKER !== 'false';
const SKIP_DOCKER = process.env.DEV_SKIP_DOCKER === 'true';
const DOCKER_WAIT_TIMEOUT = parseInt(process.env.DEV_DOCKER_WAIT_TIMEOUT || '30', 10);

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

    // Another dev server is running - kill it and take over
    console.log(`⚠️  Dev server already running (PID: ${lockData.pid})`);
    console.log(`   Stopping previous session...`);

    try {
      execSync(`taskkill /F /PID ${lockData.pid}`, { stdio: 'pipe' });
      console.log(`✓ Stopped previous dev server\n`);
      fs.unlinkSync(LOCK_FILE);

      // Give the process a moment to fully terminate
      const startTime = Date.now();
      while (isProcessRunning(lockData.pid) && (Date.now() - startTime) < 3000) {
        // Wait up to 3 seconds for process to die
      }
    } catch (error) {
      // Process might have already died
      console.log(`✓ Previous session terminated\n`);
      fs.unlinkSync(LOCK_FILE);
    }
  }
  return false;
}

function createLockFile() {
  const lockData = {
    pid: process.pid,
    timestamp: Date.now(),
    port: PORT,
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
    // Run kill-port as a child process, not as a require (which would exit this process)
    execSync(`node "${path.join(__dirname, 'kill-port.js')}" ${PORT}`, {
      encoding: 'utf8',
      stdio: 'inherit'
    });
  } catch (error) {
    // Port is free or already handled
  }
}

async function checkDockerDependencies() {
  console.log('Checking Docker dependencies...\n');

  // 1. Check if Docker is running
  if (!await dockerUtils.isDockerRunning()) {
    console.error('✗ Docker Desktop is not running');
    console.error('\nPlease start Docker Desktop and try again.');
    console.error('\nAlternatively, you can:');
    console.error('  1. Start Docker Desktop manually');
    console.error('  2. Run: docker-compose up -d db');
    console.error('  3. Or skip Docker checks: npm run dev:unsafe\n');
    process.exit(1);
  }
  console.log('✓ Docker is running');

  // 2. Try to find existing database container
  let dbContainer = await dockerUtils.getDbContainerName();
  let containerFound = await dockerUtils.containerExists(dbContainer);

  // 3. If container doesn't exist, create it
  if (!containerFound) {
    console.log('⚠️  Database container does not exist, creating it...');
    console.log('   Running: docker-compose up -d db\n');

    try {
      execSync('docker-compose up -d db', { stdio: 'inherit' });
      // Get the container name after creation
      await dockerUtils.sleep(2000); // Wait a bit for container to be created
      dbContainer = await dockerUtils.getDbContainerName();
      containerFound = await dockerUtils.containerExists(dbContainer);

      if (!containerFound) {
        console.error('✗ Failed to find database container after creation');
        process.exit(1);
      }
    } catch (error) {
      console.error('✗ Failed to create database container');
      console.error('   Error:', error.message);
      console.error('\nTroubleshooting:');
      console.error('  1. Make sure docker-compose.yml exists');
      console.error('  2. Check Docker Desktop is running properly');
      console.error('  3. Try: docker-compose down && docker-compose up -d db\n');
      process.exit(1);
    }
  }

  // 4. Check if database is healthy
  if (!await dockerUtils.isContainerHealthy(dbContainer)) {
    // Check if container is running but not healthy (vs stopped)
    const isRunning = await dockerUtils.isContainerRunning(dbContainer);

    if (isRunning) {
      // Container is starting up, wait for it
      console.log('⚠️  Database is starting up...');
      console.log('   Waiting for health check to pass (up to 30 seconds)...\n');

      const healthy = await dockerUtils.waitForHealthy(dbContainer, DOCKER_WAIT_TIMEOUT);
      if (!healthy) {
        console.error(`✗ Database health check failed after ${DOCKER_WAIT_TIMEOUT} seconds`);
        console.error('\nTroubleshooting:');
        console.error(`  1. Check logs: docker logs ${dbContainer}`);
        console.error('  2. Restart container: docker-compose restart db');
        console.error('  3. Check PostgreSQL configuration\n');
        process.exit(1);
      }
    } else {
      // Container is stopped, start it
      console.log('⚠️  Database is stopped, starting it...');
      console.log('   This may take 10-30 seconds...\n');

      try {
        const started = await dockerUtils.startContainer('db', DOCKER_WAIT_TIMEOUT);

        if (!started) {
          console.error(`✗ Database failed to start within ${DOCKER_WAIT_TIMEOUT} seconds`);
          console.error('\nTroubleshooting:');
          console.error(`  1. Check logs: docker logs ${dbContainer}`);
          console.error('  2. Restart Docker Desktop');
          console.error('  3. Run: docker-compose down && docker-compose up -d db');
          console.error('  4. Check if port 5432 is already in use\n');
          process.exit(1);
        }
      } catch (error) {
        console.error('✗ Failed to start database');
        console.error('   Error:', error.message);
        console.error('\nTry running manually: docker-compose up -d db\n');
        process.exit(1);
      }
    }

    console.log('✓ Database started successfully\n');
  } else {
    console.log('✓ Database is healthy\n');
  }
}

async function main() {
  console.log('🚀 Starting dev server with safety checks...\n');

  // 1. Check if another session is already running
  checkLockFile();

  // 2. Check Docker dependencies (unless disabled)
  if (!SKIP_DOCKER && AUTO_DOCKER) {
    await checkDockerDependencies();
  } else if (SKIP_DOCKER) {
    console.log('⚠️  Skipping Docker checks (DEV_SKIP_DOCKER=true)\n');
  }

  // 3. Kill any process on port 3000
  killPortIfOccupied();

  // 4. Create lock file
  createLockFile();

  // 5. Setup cleanup handlers
  const cleanup = () => {
    console.log('\n🛑 Shutting down dev server...');
    removeLockFile();
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  process.on('exit', removeLockFile);

  // 6. Ensure we're in the project root
  const projectRoot = path.join(__dirname, '..');
  process.chdir(projectRoot);
  console.log(`✓ Working directory: ${projectRoot}\n`);

  // 7. Start Next.js dev server
  // On Windows, use next.cmd; on Unix, use next
  const isWindows = process.platform === 'win32';
  const nextCmd = isWindows ? 'next.cmd' : 'next';
  const nextBin = path.join(projectRoot, 'node_modules', '.bin', nextCmd);

  const devProcess = spawn(nextBin, ['dev', '--port', String(PORT), '--hostname', 'localhost'], {
    stdio: 'inherit',
    cwd: projectRoot,
    shell: isWindows,
    env: {
      ...process.env,
      FORCE_COLOR: '1',
    },
  });

  devProcess.on('error', (error) => {
    console.error('✗ Failed to start dev server:', error);
    removeLockFile();
    process.exit(1);
  });

  devProcess.on('exit', (code) => {
    console.log(`\n Dev server exited with code ${code}`);
    removeLockFile();
    process.exit(code || 0);
  });
}

main().catch((error) => {
  console.error('✗ Error:', error);
  removeLockFile();
  process.exit(1);
});
