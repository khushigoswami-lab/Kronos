// Node's runner keeps these owned tests independent of the app's Vitest globs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const http = require('node:http');
const { spawnSync } = require('node:child_process');

function helper() {
  const filename = path.resolve(__dirname, '../staging_login.ts');
  assert.ok(fs.existsSync(filename), 'staging login helper must exist');
  const ts = require('typescript');
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  mod._compile(compiled.outputText, filename);
  return mod.exports;
}

test('login validates host before creating a browser context or consuming auth', async () => {
  const m = helper();
  let contexts = 0;
  const browser = { newContext: async () => { contexts++; throw new Error('unexpected browser'); } };
  for (const baseURL of [
    'https://bni.letsdoitsmartly.com',
    'https://staging.letsdoitsmartly.com.evil.invalid',
    'https://fixture-user:fixture-password@staging.letsdoitsmartly.com',
    'https://staging.letsdoitsmartly.com@bni.letsdoitsmartly.com',
    'https://staging.letsdoitsmartly.com.',
    'http://staging.letsdoitsmartly.com',
    'https://%73taging.letsdoitsmartly.com',
    'https://staging.letsdoitsmartly.com:8443',
    'https://staging.letsdoitsmartly.com\n',
  ]) {
    await assert.rejects(m.stagingLogin(browser, { baseURL, chapterId: 'chapter-a' }), /host|URL|origin/i);
  }
  assert.equal(contexts, 0);
});

test('login requires environment auth with no fallback', async () => {
  const m = helper();
  const saved = [process.env.STAGING_CA_EMAIL, process.env.STAGING_CA_PASSWORD];
  delete process.env.STAGING_CA_EMAIL;
  delete process.env.STAGING_CA_PASSWORD;
  let contexts = 0;
  try {
    await assert.rejects(m.stagingLogin({ newContext: async () => { contexts++; } }, { chapterId: 'chapter-a' }), /STAGING_CA/);
    assert.equal(contexts, 0);
  } finally {
    ['STAGING_CA_EMAIL', 'STAGING_CA_PASSWORD'].forEach((key, i) => {
      if (saved[i] === undefined) delete process.env[key]; else process.env[key] = saved[i];
    });
  }
});

test('guard accepts exact staging and localhost, rejects userinfo and lookalikes', () => {
  const m = helper();
  for (const url of ['https://staging.letsdoitsmartly.com/api/health', 'http://localhost:43173/']) {
    assert.equal(m.guardUrl(url), url);
  }
  for (const url of ['https://localhost.evil.invalid', 'file:///tmp/x', 'https://localhost\\@bni.letsdoitsmartly.com']) {
    assert.throws(() => m.guardUrl(url));
  }
});

test('API login exchanges CSRF and env auth with local server, rejects redirect before next request', async () => {
  const m = helper();
  const { request } = require('@playwright/test');
  let redirect = false;
  const received = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      received.push(req.url);
      if (redirect) {
        res.writeHead(302, { Location: 'https://bni.letsdoitsmartly.com' });
        res.end();
        return;
      }
      let value;
      if (req.url === '/api/auth/csrf') value = { csrfToken: 'fixture-csrf' };
      else if (req.url === '/api/auth/callback/credentials') {
        const form = new URLSearchParams(body);
        if (form.get('email') !== 'fixture@example.invalid' || form.get('password') !== 'fixture-only' || form.get('csrfToken') !== 'fixture-csrf' || req.headers['x-auth-return-redirect'] !== '1') {
          res.writeHead(400); res.end(); return;
        }
        value = { url: '/members' };
      } else value = { user: { id: 'fixture', role: 'CHAPTER_ADMIN', chapterId: 'chapter-a' } };
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(value));
    });
  });
  await new Promise(resolve => server.listen(0, 'localhost', resolve));
  const api = await request.newContext();
  const baseURL = `http://localhost:${server.address().port}`;
  try {
    await m.authenticate(api, baseURL, 'chapter-a', ['fixture@example.invalid', 'fixture-only']);
    assert.deepEqual(received, ['/api/auth/csrf', '/api/auth/callback/credentials', '/api/auth/session']);
    redirect = true;
    await assert.rejects(m.authenticate(api, baseURL, 'chapter-a', ['fixture@example.invalid', 'fixture-only']), /redirect|host/i);
    assert.equal(received.length, 4);
  } finally {
    await api.dispose();
    await new Promise(resolve => server.close(resolve));
  }
});

test('browser interception refuses forbidden destinations and redirect targets', async () => {
  const m = helper();
  let fetched = 0, aborted = 0, fulfilled = 0;
  const route = {
    request: () => ({ url: () => 'https://bni.letsdoitsmartly.com/' }),
    fetch: async options => { fetched++; assert.equal(options.maxRedirects, 0); return {
      status: () => 302, headers: () => ({ location: 'https://bni.letsdoitsmartly.com' }), dispose: async () => {},
    }; },
    abort: async () => { aborted++; },
    fulfill: async () => { fulfilled++; },
  };
  await m.guardBrowserRoute(route);
  assert.equal(fetched, 0);
  route.request = () => ({ url: () => 'https://staging.letsdoitsmartly.com/' });
  await m.guardBrowserRoute(route);
  assert.equal(fetched, 1);
  assert.equal(aborted, 2);
  assert.equal(fulfilled, 0);
});

test('actual login CLI refuses unsupported args before browser launch or network', () => {
  for (const args of [
    ['https://bni.letsdoitsmartly.com'],
    ['--base-url', 'https://bni.letsdoitsmartly.com'],
    ['--unrecognized'], ['--help'],
  ]) {
    const child = loginCli(args);
    assert.equal(child.status, 2, child.stderr);
    assert.match(child.stderr, /STOP:/);
    assert.doesNotMatch(child.stderr, /OFFLINE_(BROWSER_LAUNCH|NETWORK)_ATTEMPT/, `Ignored CLI args: ${args.join(' ')}`);
  }
});

test('actual login CLI refuses forbidden environment host before browser launch or network', () => {
  const child = loginCli([], { STAGING_BASE_URL: 'https://bni.letsdoitsmartly.com' });
  assert.equal(child.status, 2, child.stderr);
  assert.match(child.stderr, /STOP:/);
  assert.doesNotMatch(child.stderr, /OFFLINE_(BROWSER_LAUNCH|NETWORK)_ATTEMPT/);
});

test('actual login CLI refuses missing env auth before browser launch or network', () => {
  const child = loginCli([], { STAGING_CA_EMAIL: '', STAGING_CA_PASSWORD: '' });
  assert.equal(child.status, 2, child.stderr);
  assert.match(child.stderr, /STOP:/);
  assert.doesNotMatch(child.stderr, /OFFLINE_(BROWSER_LAUNCH|NETWORK)_ATTEMPT/);
});

function loginCli(args, overrides = {}) {
  // Run the TS file as the main module, never an exported-only substitute.
  const env = { ...process.env, STAGING_CHAPTER_ID: 'chapter-a',
    STAGING_CA_EMAIL: 'fixture@example.invalid', STAGING_CA_PASSWORD: 'fixture-only',
    GG_PROOF_TEST_CLI_NO_NETWORK: '1',
    STAGING_BASE_URL: 'https://staging.letsdoitsmartly.com',
    TS_NODE_COMPILER_OPTIONS: '{"module":"CommonJS","moduleResolution":"node"}', ...overrides };
  delete env.NODE_OPTIONS;
  const child = spawnSync(process.execPath, [
    '--require', path.join(__dirname, 'network_offline.cjs'),
    '--require', require.resolve('ts-node/register'),
    path.resolve(__dirname, '../staging_login.ts'), ...args,
  ], { env, encoding: 'utf8', timeout: 30_000 });
  assert.ifError(child.error);
  return child;
}
