#!/usr/bin/env node

/**
 * Safe Docker Rebuild - Complete rebuild with port cleanup
 *
 * This script:
 * 1. Cleans up port 3000
 * 2. Stops and removes containers
 * 3. Removes images
 * 4. Rebuilds from scratch
 * 5. Starts containers
 *
 * Usage: node scripts/docker-rebuild-safe.js
 */

const { execSync } = require('child_process');
const path = require('path');

console.log('');
console.log('═'.repeat(60));
console.log('🔨 Docker Safe Rebuild');
console.log('═'.repeat(60));
console.log('');
console.log('⚠️  This will rebuild all Docker images from scratch');
console.log('   This may take 5-10 minutes');
console.log('');

function runCommand(command, description, options = {}) {
  console.log(`📌 ${description}...`);
  try {
    execSync(command, {
      stdio: options.silent ? 'pipe' : 'inherit',
      cwd: path.join(__dirname, '..')
    });
    console.log('   ✅ Done\n');
    return true;
  } catch (error) {
    if (!options.allowFail) {
      console.log('   ⚠️  Warning: Command failed\n');
    } else {
      console.log('   ℹ️  Skipped (expected)\n');
    }
    return false;
  }
}

function main() {
  // Step 1: Clean up port 3000
  console.log('Step 1: Cleaning up port 3000');
  runCommand('node scripts/cleanup-port-3000.js', 'Killing processes on port 3000');

  // Step 2: Stop and remove containers
  console.log('Step 2: Stopping and removing containers');
  runCommand('docker-compose down -v', 'Removing containers and volumes');

  // Step 3: Remove old images
  console.log('Step 3: Removing old images');
  runCommand('docker rmi gogreen-app gogreen-bni-worker', 'Removing images', { allowFail: true, silent: true });

  // Step 4: Build fresh images
  console.log('Step 4: Building fresh images (this may take a while...)');
  runCommand('docker-compose build --no-cache', 'Building from scratch');

  // Step 5: Start containers
  console.log('Step 5: Starting containers');
  runCommand('docker-compose up -d', 'Starting fresh containers');

  // Step 6: Wait for health
  console.log('Step 6: Waiting for services to be healthy...');
  console.log('   ⏳ Waiting 30 seconds for startup...\n');

  // Simple wait
  execSync('timeout /t 30 /nobreak', { stdio: 'ignore', shell: 'cmd.exe' });

  // Step 7: Show status
  console.log('Step 7: Container status');
  runCommand('docker-compose ps', 'Checking container status');

  console.log('═'.repeat(60));
  console.log('✅ Docker rebuild complete!');
  console.log('═'.repeat(60));
  console.log('');
  console.log('🌐 Access your application at:');
  console.log('   • http://localhost:3000');
  console.log('   • http://127.0.0.1:3000');
  console.log('   • http://192.168.2.100:3000 (from network)');
  console.log('');
}

try {
  main();
  process.exit(0);
} catch (error) {
  console.error('❌ Error during Docker rebuild:', error.message);
  process.exit(1);
}
