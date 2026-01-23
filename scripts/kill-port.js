#!/usr/bin/env node

/**
 * Kill Port Script
 * Finds and kills the process using a specific port (default: 3000)
 * Usage: node scripts/kill-port.js [port]
 * Exit codes: 0 = success, 1 = error
 */

const { execSync } = require('child_process');

const port = process.argv[2] || '3000';

function killProcessOnPort(port) {
  try {
    console.log(`Checking for processes on port ${port}...`);

    // Find process using the port on Windows
    const output = execSync(`netstat -ano | findstr :${port}`, { encoding: 'utf8' });

    // Parse the PID from netstat output
    // Format: TCP    0.0.0.0:3000    0.0.0.0:0    LISTENING    12345
    const lines = output.split('\n').filter(line => line.includes('LISTENING'));

    if (lines.length === 0) {
      console.log(`✓ No process found on port ${port}`);
      process.exit(0);
    }

    const pids = new Set();
    lines.forEach(line => {
      const parts = line.trim().split(/\s+/);
      const pid = parts[parts.length - 1];
      if (pid && !isNaN(pid)) {
        pids.add(pid);
      }
    });

    if (pids.size === 0) {
      console.log(`✓ No process found on port ${port}`);
      process.exit(0);
    }

    // Kill each process
    let killed = false;
    pids.forEach(pid => {
      try {
        console.log(`Killing process ${pid} on port ${port}...`);
        execSync(`taskkill /F /PID ${pid}`, { encoding: 'utf8', stdio: 'pipe' });
        console.log(`✓ Successfully killed process ${pid}`);
        killed = true;
      } catch (err) {
        console.error(`✗ Failed to kill process ${pid}:`, err.message);
      }
    });

    process.exit(killed ? 0 : 1);

  } catch (err) {
    // If netstat returns no results, it throws an error
    if (err.message.includes('Command failed')) {
      console.log(`✓ No process found on port ${port}`);
      process.exit(0);
    } else {
      console.error('✗ Error:', err.message);
      process.exit(1);
    }
  }
}

killProcessOnPort(port);
