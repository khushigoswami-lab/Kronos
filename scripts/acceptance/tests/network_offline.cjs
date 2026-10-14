// Preloaded only by the offline gate. Refuse external sockets before DNS/connect.
const net = require('node:net');
// CLI regressions exercise the real entrypoint with synthetic env auth. Stop
// browser launch at this offline-only preload boundary, before a process exists.
const { chromium } = require('@playwright/test');
chromium.launch = async () => {
  console.error('OFFLINE_BROWSER_LAUNCH_ATTEMPT');
  throw new Error('Offline gate forbids browser launch');
};
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  if (process.env.GG_PROOF_TEST_CLI_NO_NETWORK === '1') {
    console.error('OFFLINE_NETWORK_ATTEMPT');
    throw new Error('CLI regression forbids all socket access');
  }
  const first = args[0];
  const options = Array.isArray(first) ? first[0] : first;
  const host = typeof options === 'object' && options !== null ? options.host : args[1];
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error('Offline gate forbids external network access');
  }
  return connect.apply(this, args);
};
