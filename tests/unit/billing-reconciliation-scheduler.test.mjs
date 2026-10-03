import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdtempSync, writeFileSync, realpathSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
const root = process.cwd();
const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';
const script = resolve(root, 'scripts/billing/reconcile-checkouts.sh');
const installer = resolve(root, 'scripts/billing/install-reconciliation.sh');
const nativePath = value => process.platform === 'win32' ? value.replaceAll('\\', '/').replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`) : value;
const cleanEnv = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP };
function createOwnedTestDirectory(t, prefix) {
  const parent = realpathSync(root);
  const directory = realpathSync(mkdtempSync(join(parent, prefix)));
  t.after(() => {
    const target = realpathSync(directory);
    assert.equal(target, directory, 'fixture path changed after creation');
    assert.equal(dirname(target), parent, 'fixture is outside its original temporary root');
    assert.ok(basename(target).startsWith(prefix), 'unexpected fixture basename');
    rmSync(target, { recursive: true });
  });
  return directory;
}

function run(file, args = [], env = {}) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(bash, [nativePath(file), ...args], { cwd: root, env: { ...cleanEnv, ...env }, windowsHide: true });
    let stdout = ''; let stderr = ''; child.stdout.on('data', value => stdout += value); child.stderr.on('data', value => stderr += value);
    child.on('error', reject); child.on('close', code => resolveRun({ code, stdout, stderr }));
  });
}
test('installable timer/service use a bounded five-minute oneshot without embedded credentials', () => {
  const service = readFileSync(resolve(root, 'ops/systemd/bni-payments-reconcile.service'), 'utf8');
  const timer = readFileSync(resolve(root, 'ops/systemd/bni-payments-reconcile.timer'), 'utf8');
  assert.match(service, /^Type=oneshot$/m); assert.match(service, /^EnvironmentFile=@ENVIRONMENT_FILE@$/m);
  assert.match(service, /^TimeoutStartSec=250$/m); assert.match(service, /^NoNewPrivileges=true$/m);
  assert.match(timer, /^OnUnitActiveSec=5min$/m); assert.match(timer, /^OnBootSec=1min$/m);
  assert.match(timer, /^Unit=bni-payments-reconcile.service$/m);
  assert.doesNotMatch(service + timer, /Bearer|PAYMENTS_RECONCILE_SECRET=/);
});
test('installer dry-run renders exact pinned paths and does not read/print the protected secret', async t => {
  const temp = createOwnedTestDirectory(t, 'bni-scheduler-source-test-');
  const envFile = join(temp, 'reconcile.env'); const marker = 'synthetic-secret-not-for-output';
  writeFileSync(envFile, `PAYMENTS_RECONCILE_SECRET=${marker}\n`, { mode: 0o600 });
  const result = await run(installer, ['--dry-run', '--release-dir', nativePath(root), '--environment-file', nativePath(envFile), '--user', 'nobody']);
  assert.equal(result.code, 0, result.stderr); assert.match(result.stdout, /OnUnitActiveSec=5min/);
  assert.ok(result.stdout.includes(`EnvironmentFile=${nativePath(envFile)}`));
  assert.ok(result.stdout.includes(`ExecStart=/usr/bin/bash ${nativePath(root)}/scripts/billing/reconcile-checkouts.sh`));
  assert.ok(!(result.stdout + result.stderr).includes(marker));
});
test('native scheduler sends one authenticated POST to real loopback and fails closed on an HTTP error', async t => {
  assert.ok(existsSync(bash), 'Native Bash is required to exercise the scheduler script');
  const requests = []; let responseCode = 200;
  const server = createServer((req, res) => { requests.push({ method: req.method, url: req.url, auth: req.headers.authorization }); res.writeHead(responseCode); res.end('{"fixture":true}'); });
  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen)); t.after(() => new Promise(resolveClose => server.close(resolveClose)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const secret = 'synthetic-loopback-secret';
  const curlHome = createOwnedTestDirectory(t, 'bni-scheduler-curl-home-');
  writeFileSync(join(curlHome, '.curlrc'), 'proxy = "http://127.0.0.1:1"\nnoproxy = ""\n');
  const result = await run(script, [], { PAYMENTS_INTERNAL_ORIGIN: origin, PAYMENTS_RECONCILE_SECRET: secret, CURL_HOME: nativePath(curlHome) });
  assert.equal(result.code, 0, result.stderr); assert.deepEqual(requests, [{ method: 'POST', url: '/api/internal/payments/reconcile', auth: `Bearer ${secret}` }]);
  assert.ok(!(result.stdout + result.stderr).includes(secret));
  responseCode = 503;
  assert.notEqual((await run(script, [], { PAYMENTS_INTERNAL_ORIGIN: origin, PAYMENTS_RECONCILE_SECRET: secret })).code, 0);
});
test('unsafe origins or header newlines reject before networking', async () => {
  for (const origin of ['http://example.com', 'http://127.0.0.1:1234@evil.invalid', 'https://user:password@internal.invalid', 'https://internal.invalid?leak=1']) {
    const result = await run(script, [], { PAYMENTS_INTERNAL_ORIGIN: origin, PAYMENTS_RECONCILE_SECRET: 'synthetic' });
    assert.equal(result.code, 2, result.stderr);
  }
  assert.equal((await run(script, [], { PAYMENTS_INTERNAL_ORIGIN: 'http://127.0.0.1:1', PAYMENTS_RECONCILE_SECRET: 'bad\nheader' })).code, 2);
});


test('owned scheduler fixtures register teardown immediately and remove only the created directory', () => {
  let teardown;
  const directory = createOwnedTestDirectory({ after(callback) { teardown = callback; } }, 'bni-scheduler-cleanup-test-');
  try {
    writeFileSync(join(directory, 'fixture.txt'), 'synthetic');
    assert.equal(typeof teardown, 'function');
    assert.ok(existsSync(directory));
  } finally {
    teardown();
  }
  assert.equal(existsSync(directory), false);
});
