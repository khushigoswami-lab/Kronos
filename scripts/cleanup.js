#!/usr/bin/env node

/**
 * Cleanup Script
 * Safely cleans up Node processes, lock files, and caches
 * Usage: node scripts/cleanup.js
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const LOCK_FILE = path.join(__dirname, '..', '.dev-lock');
const NEXT_DIR = path.join(__dirname, '..', '.next');
const NODE_MODULES_CACHE = path.join(__dirname, '..', 'node_modules', '.cache');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function question(query) {
  return new Promise(resolve => rl.question(query, resolve));
}

function getNodeProcesses() {
  try {
    const output = execSync('tasklist | findstr node.exe', { encoding: 'utf8' });
    const lines = output.split('\n').filter(line => line.includes('node.exe'));

    const processes = [];
    lines.forEach(line => {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 2) {
        processes.push({
          name: parts[0],
          pid: parts[1],
          memory: parts[4] || 'N/A'
        });
      }
    });

    return processes;
  } catch (error) {
    return [];
  }
}

function killPort3000() {
  console.log('\n1️⃣  Checking port 3000...');
  try {
    require('./kill-port.js');
  } catch (error) {
    console.log('   No action needed');
  }
}

function removeLockFile() {
  console.log('\n2️⃣  Checking for lock files...');
  if (fs.existsSync(LOCK_FILE)) {
    fs.unlinkSync(LOCK_FILE);
    console.log('   ✓ Removed .dev-lock file');
  } else {
    console.log('   No lock file found');
  }
}

function clearCaches() {
  console.log('\n3️⃣  Checking for caches...');
  let cleared = false;

  if (fs.existsSync(NEXT_DIR)) {
    try {
      execSync(`rmdir /s /q "${NEXT_DIR}"`, { stdio: 'pipe' });
      console.log('   ✓ Cleared .next directory');
      cleared = true;
    } catch (error) {
      console.log('   ⚠️  Failed to clear .next directory');
    }
  }

  if (fs.existsSync(NODE_MODULES_CACHE)) {
    try {
      execSync(`rmdir /s /q "${NODE_MODULES_CACHE}"`, { stdio: 'pipe' });
      console.log('   ✓ Cleared node_modules/.cache directory');
      cleared = true;
    } catch (error) {
      console.log('   ⚠️  Failed to clear node_modules/.cache directory');
    }
  }

  if (!cleared) {
    console.log('   No caches found');
  }
}

async function killAllNodeProcesses() {
  const processes = getNodeProcesses();

  if (processes.length === 0) {
    console.log('   No Node.js processes found');
    return;
  }

  console.log(`\n   Found ${processes.length} Node.js process(es):`);
  processes.forEach(p => {
    console.log(`   - PID ${p.pid} (${p.memory})`);
  });

  const answer = await question('\n⚠️  Kill ALL Node.js processes? (y/N): ');

  if (answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes') {
    try {
      execSync('taskkill //F //IM node.exe', { stdio: 'pipe' });
      console.log('   ✓ Killed all Node.js processes');
    } catch (error) {
      console.log('   ⚠️  Failed to kill some processes');
    }
  } else {
    console.log('   Skipped killing Node.js processes');
  }
}

async function main() {
  console.log('🧹 Cleanup Script\n');
  console.log('This will:');
  console.log('  - Kill process on port 3000 (if any)');
  console.log('  - Remove lock files');
  console.log('  - Clear Next.js cache');
  console.log('  - Optionally kill all Node.js processes\n');

  // Always do these
  killPort3000();
  removeLockFile();
  clearCaches();

  // Ask for confirmation before nuclear option
  console.log('\n4️⃣  Node.js processes:');
  await killAllNodeProcesses();

  console.log('\n✅ Cleanup complete!\n');
  rl.close();
}

main().catch((error) => {
  console.error('✗ Error:', error);
  rl.close();
  process.exit(1);
});
