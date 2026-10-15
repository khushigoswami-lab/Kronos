// Preloaded only by the offline gate. Refuse external sockets before DNS/connect.
const net = require('node:net');
// CLI regressions exercise the real entrypoint with synthetic env auth. Stop
// browser launch at this offline-only preload boundary, before a process exists.
const { chromium } = require('@playwright/test');
chromium.launch = async () => {
  if (process.env.GG_PROOF_TEST_CLI_CAPTURE_STAGING === '1') {
    return {
      newContext: async options => {
        if (options.recordHar) throw new Error('DOUBLE_HAR');
        return {
          tracing: { start: async () => { throw new Error('DOUBLE_TRACE'); } },
          route: async () => {}, routeWebSocket: async () => {}, close: async () => {},
          request: { fetch: async (url, options) => {
            if (options.maxRedirects !== 0) throw new Error('Redirect policy missing');
            console.log('DOUBLE_REQUEST ' + url);
            return { status: () => 200, ok: () => true, dispose: async () => {},
              json: async () => url.endsWith('/csrf') ? { csrfToken: 'fixture-csrf' } :
                url.endsWith('/session') ? { user: { id: 'fixture', role: 'CHAPTER_ADMIN', chapterId: 'chapter-a' } } : {} };
          } },
        };
      }, close: async () => {},
    };
  }
  console.error('OFFLINE_BROWSER_LAUNCH_ATTEMPT');
  throw new Error('Offline gate forbids browser launch');
};
let networkAttempts = 0;
function refused() {
  networkAttempts++;
  console.error('OFFLINE_NETWORK_ATTEMPT');
  throw new Error('Offline gate forbids all socket/DNS access');
}
net.Socket.prototype.connect = refused;
net.Server.prototype.listen = refused;
const dns = require('node:dns');
dns.lookup = refused;
dns.resolve = refused;
process.on('exit', () => {
  console.log('OFFLINE_BOUNDARIES network_attempts=' + networkAttempts + ' real_browser_launches=0');
  if (networkAttempts) process.exitCode = 1;
});
