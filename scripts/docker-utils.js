#!/usr/bin/env node

/**
 * Docker Utility Functions
 * Helper functions for checking and managing Docker containers
 */

const { execSync } = require('child_process');
const path = require('path');

/**
 * Sleep utility for async waiting
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Check if Docker Desktop/daemon is running
 */
async function isDockerRunning() {
  try {
    execSync('docker info', { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Check if a container exists (regardless of state)
 */
async function containerExists(name) {
  try {
    const output = execSync(
      `docker ps -a --filter name=^/${name}$ --format "{{.Names}}"`,
      { encoding: 'utf8', stdio: 'pipe' }
    );
    return output.trim() === name;
  } catch {
    return false;
  }
}

/**
 * Check if container is running and healthy
 */
async function isContainerHealthy(name) {
  try {
    const output = execSync(
      `docker inspect ${name} --format "{{.State.Status}}|{{.State.Health.Status}}"`,
      { encoding: 'utf8', stdio: 'pipe' }
    );
    const [status, health] = output.trim().split('|');

    // If no health check defined, just check if running
    if (health === '<no value>') {
      return status === 'running';
    }

    // If health check exists, it must be healthy
    return status === 'running' && health === 'healthy';
  } catch {
    return false;
  }
}

/**
 * Start container with docker-compose and wait for it to be healthy
 */
async function startContainer(serviceName, maxWaitSeconds = 30) {
  try {
    execSync(`docker-compose up -d ${serviceName}`, { stdio: 'inherit' });

    // Get the actual container name after starting
    const containerName = await getDbContainerName();

    // Wait for health check
    for (let i = 0; i < maxWaitSeconds; i++) {
      if (await isContainerHealthy(containerName)) {
        return true;
      }
      await sleep(1000);
    }

    return false;
  } catch (error) {
    console.error('Error starting container:', error.message);
    return false;
  }
}

/**
 * Wait for container to be healthy with progress indicator
 */
async function waitForHealthy(containerName, maxSeconds = 30) {
  process.stdout.write('   Waiting for database');

  for (let i = 0; i < maxSeconds; i++) {
    if (await isContainerHealthy(containerName)) {
      process.stdout.write(' ✓\n');
      return true;
    }

    process.stdout.write('.');
    await sleep(1000);
  }

  process.stdout.write(' ✗\n');
  return false;
}

/**
 * Get container logs (for debugging)
 */
function getContainerLogs(name, lines = 50) {
  try {
    return execSync(`docker logs --tail ${lines} ${name}`, { encoding: 'utf8' });
  } catch (error) {
    return `Error getting logs: ${error.message}`;
  }
}

/**
 * Get Docker Compose project name (defaults to directory name)
 */
function getProjectName() {
  const projectRoot = path.resolve(__dirname, '..');
  return path.basename(projectRoot).toLowerCase();
}

/**
 * Detect database container name dynamically
 */
async function getDbContainerName() {
  const projectName = getProjectName();

  // Docker Compose naming patterns: <project>-<service>-<replica>
  const patterns = [
    `${projectName}-db-1`,
    `${projectName}_db_1`,
    `${projectName}-postgres-1`,
    `${projectName}_postgres_1`,
    'bni-tlr-tracker-db-1',
    'gogreen-db-1',
  ];

  // Try each pattern
  for (const name of patterns) {
    if (await containerExists(name)) {
      return name;
    }
  }

  // Fallback: search for any postgres container
  try {
    const output = execSync(
      'docker ps -a --filter "ancestor=postgres" --format "{{.Names}}"',
      { encoding: 'utf8', stdio: 'pipe' }
    );
    const containers = output.trim().split('\n').filter(Boolean);
    if (containers.length > 0) {
      return containers[0];
    }
  } catch {
    // Ignore error
  }

  // Default to project name pattern
  return `${projectName}-db-1`;
}

/**
 * Check if container is running (without health check)
 */
async function isContainerRunning(name) {
  try {
    const output = execSync(
      `docker inspect ${name} --format "{{.State.Status}}"`,
      { encoding: 'utf8', stdio: 'pipe' }
    );
    return output.trim() === 'running';
  } catch {
    return false;
  }
}

module.exports = {
  sleep,
  isDockerRunning,
  containerExists,
  isContainerHealthy,
  isContainerRunning,
  startContainer,
  waitForHealthy,
  getContainerLogs,
  getProjectName,
  getDbContainerName,
};
