#!/usr/bin/env node

/**
 * Cleanup Port 3000 - Kill any processes using port 3000
 * This ensures Docker has exclusive access to port 3000
 *
 * Usage: node scripts/cleanup-port-3000.js
 */

const { exec } = require('child_process');
const util = require('util');
const execPromise = util.promisify(exec);

const isWindows = process.platform === 'win32';

console.log('🧹 Cleaning up port 3000...\n');

async function getProcessesOnPort3000() {
  try {
    if (isWindows) {
      // Windows: Use netstat to find processes on port 3000
      const { stdout } = await execPromise('netstat -ano | findstr :3000 | findstr LISTENING');
      const lines = stdout.trim().split('\n');

      const pids = new Set();
      lines.forEach(line => {
        const match = line.trim().match(/\s+(\d+)$/);
        if (match) {
          pids.add(match[1]);
        }
      });

      return Array.from(pids);
    } else {
      // Linux/Mac: Use lsof
      const { stdout } = await execPromise('lsof -ti:3000');
      return stdout.trim().split('\n').filter(pid => pid);
    }
  } catch (error) {
    // No processes found or command failed
    return [];
  }
}

async function getProcessInfo(pid) {
  try {
    if (isWindows) {
      const { stdout } = await execPromise(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`);
      const match = stdout.match(/"([^"]+)"/);
      return match ? match[1] : 'Unknown';
    } else {
      const { stdout } = await execPromise(`ps -p ${pid} -o comm=`);
      return stdout.trim();
    }
  } catch (error) {
    return 'Unknown';
  }
}

async function killProcess(pid) {
  try {
    if (isWindows) {
      await execPromise(`taskkill /F /PID ${pid}`);
    } else {
      await execPromise(`kill -9 ${pid}`);
    }
    return true;
  } catch (error) {
    return false;
  }
}

async function isDockerProcess(processName, pid) {
  // Don't kill Docker processes - we want to manage them via docker-compose
  const dockerProcesses = [
    'com.docker.backend',
    'com.docker.proxy',
    'docker',
    'dockerd',
    'Docker Desktop'
  ];

  return dockerProcesses.some(name => processName.toLowerCase().includes(name.toLowerCase()));
}

async function main() {
  const pids = await getProcessesOnPort3000();

  if (pids.length === 0) {
    console.log('✅ Port 3000 is free - no cleanup needed\n');
    process.exit(0);
  }

  console.log(`📌 Found ${pids.length} process(es) using port 3000:\n`);

  const processesToKill = [];

  for (const pid of pids) {
    const processName = await getProcessInfo(pid);
    const isDocker = await isDockerProcess(processName, pid);

    console.log(`   PID ${pid}: ${processName}${isDocker ? ' (Docker - will manage via docker-compose)' : ''}`);

    if (!isDocker) {
      processesToKill.push({ pid, processName });
    }
  }

  console.log('');

  if (processesToKill.length === 0) {
    console.log('ℹ️  All processes are Docker-related - will manage via docker-compose\n');
    process.exit(0);
  }

  console.log(`🔪 Killing ${processesToKill.length} non-Docker process(es)...\n`);

  let killedCount = 0;
  let failedCount = 0;

  for (const { pid, processName } of processesToKill) {
    process.stdout.write(`   Killing PID ${pid} (${processName})... `);

    const success = await killProcess(pid);

    if (success) {
      console.log('✅ Killed');
      killedCount++;
    } else {
      console.log('❌ Failed');
      failedCount++;
    }
  }

  console.log('');
  console.log('═'.repeat(50));
  console.log('📊 Summary:');
  console.log(`   ✅ Killed: ${killedCount}`);
  console.log(`   ❌ Failed: ${failedCount}`);
  console.log('═'.repeat(50));
  console.log('');

  if (failedCount > 0) {
    console.log('⚠️  Some processes could not be killed.');
    console.log('   You may need to run this script as Administrator\n');
    process.exit(1);
  } else {
    console.log('✅ Port 3000 is now free for Docker!\n');
    process.exit(0);
  }
}

main().catch(error => {
  console.error('❌ Error during cleanup:', error.message);
  process.exit(1);
});
