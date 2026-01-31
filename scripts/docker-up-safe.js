#!/usr/bin/env node

/**
 * Safe Docker Up - Ensures port 3000 is free before starting Docker
 *
 * This script:
 * 1. Cleans up any non-Docker processes on port 3000
 * 2. Stops existing Docker containers
 * 3. Starts Docker containers fresh
 *
 * Usage: node scripts/docker-up-safe.js
 */

const { execSync } = require('child_process');
const path = require('path');

console.log('');
console.log('═'.repeat(60));
console.log('🐳 Docker Safe Startup');
console.log('═'.repeat(60));
console.log('');

function runCommand(command, description) {
  console.log(`📌 ${description}...`);
  try {
    execSync(command, { stdio: 'inherit', cwd: path.join(__dirname, '..') });
    console.log('   ✅ Done\n');
    return true;
  } catch (error) {
    console.log('   ⚠️  Warning: Command failed\n');
    return false;
  }
}

function main() {
  // Step 1: Clean up port 3000
  console.log('Step 1: Cleaning up port 3000');
  runCommand('node scripts/cleanup-port-3000.js', 'Killing non-Docker processes on port 3000');

  // Step 2: Stop existing Docker containers (if any)
  console.log('Step 2: Stopping existing Docker containers');
  runCommand('docker-compose down', 'Stopping containers');

  // Step 3: Start Docker containers
  console.log('Step 3: Starting Docker containers');
  runCommand('docker-compose up -d', 'Starting fresh containers');

  // Step 4: Show status
  console.log('Step 4: Container status');
  runCommand('docker-compose ps', 'Checking container status');

  console.log('═'.repeat(60));
  console.log('✅ Docker startup complete!');
  console.log('═'.repeat(60));
  console.log('');
  console.log('🌐 Access your application at:');
  console.log('   • http://localhost:3000');
  console.log('   • http://127.0.0.1:3000');
  console.log('   • http://192.168.2.100:3000 (from network)');
  console.log('');
  console.log('📋 Useful commands:');
  console.log('   • npm run docker:logs    - View logs');
  console.log('   • npm run docker:down    - Stop containers');
  console.log('   • npm run docker:health  - Check health');
  console.log('');
}

try {
  main();
  process.exit(0);
} catch (error) {
  console.error('❌ Error during Docker startup:', error.message);
  process.exit(1);
}
