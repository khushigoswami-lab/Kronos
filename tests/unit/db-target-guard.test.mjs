import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as identityGuard from '../../scripts/ppt/db-target-guard.mjs';
import { guardDbTarget, parseDbTargetFlags } from '../../scripts/ppt/db-target-guard.mjs';

const password = 'fixture-password-never-print';
const connection = `postgresql://fixture:${password}@staging-db.invalid:5432/rehearsal?schema=public`;

for (const mode of ['apply', 'undo', 'rollback']) {
  test(`${mode} refuses a missing expected host`, () => {
    const result = guardDbTarget(connection, { mode });
    assert.equal(result.allow, false);
    assert.match(result.reason, /expect-host|EXPECT_DB_HOST/);
  });
  test(`${mode} refuses a mismatched expected host`, () => {
    const result = guardDbTarget(connection, { mode, expectHost: 'other.invalid' });
    assert.equal(result.allow, false);
    assert.match(result.reason, /match/i);
  });
  test(`${mode} permits a matching nonproduction expected host`, () => {
    const result = guardDbTarget(connection, { mode, expectHost: 'staging-db.invalid' });
    assert.equal(result.allow, true);
    assert.equal(result.host, 'staging-db.invalid');
    assert.equal(result.database, 'rehearsal');
  });
}

test('mutation modes deny repository production host markers despite an exact flag', () => {
  for (const host of ['bni.letsdoitsmartly.com', 'KRONOS.letsdoitsmartly.com', '192.168.10.61']) {
    for (const mode of ['apply', 'undo', 'rollback']) {
      const result = guardDbTarget(`postgresql://fixture:${password}@${host}/rehearsal`, { mode, expectHost: host });
      assert.equal(result.allow, false, `${mode} ${host}`);
      assert.match(result.reason, /production/i);
    }
  }
});

test('production database markers are decoded and denied, including a local tunnel', () => {
  for (const database of ['bni_tlr', 'BNI_TLR', '%62ni_tlr', 'backup_bni_tlr_copy']) {
    const result = guardDbTarget(`postgresql://fixture:${password}@localhost/${database}`, { mode: 'apply', expectHost: 'localhost' });
    assert.equal(result.allow, false, database);
    assert.match(result.reason, /production/i);
  }
});

test('dry run exposes only target identity and does not require an expected host', () => {
  for (const mode of ['dry-run', 'report']) {
    assert.deepEqual(guardDbTarget(connection, { mode }), {
      allow: true, reason: 'Read-only target identified.', host: 'staging-db.invalid', database: 'rehearsal',
    });
  }
});

test('invalid targets fail closed without echoing credentials or malformed input', () => {
  for (const url of [password, `postgresql://fixture:${password}@localhost/`, `mysql://fixture:${password}@localhost/rehearsal`,
    `postgresql://fixture:${password}@localhost/%zz`, `postgresql://fixture:${password}@localhost/rehearsal?host=other.invalid`]) {
    const result = guardDbTarget(url, { mode: 'apply', expectHost: 'localhost' });
    assert.equal(result.allow, false);
    assert.equal(JSON.stringify(result).includes(password), false);
  }
  assert.equal(guardDbTarget(connection, { mode: 'typo' }).allow, false);
});

test('host comparison uses DNS case and final-dot normalization', () => {
  assert.equal(guardDbTarget(connection, { mode: 'apply', expectHost: 'STAGING-DB.INVALID.' }).allow, true);
});

test('flag extraction preserves other CLI arguments and supports explicit or environment host', () => {
  const argv = ['--chapter', 'fixture', '--expect-host', 'staging-db.invalid', '--apply'];
  const before = [...argv];
  assert.deepEqual(parseDbTargetFlags(argv, 'other.invalid'), { argv: ['--chapter', 'fixture', '--apply'], expectHost: 'staging-db.invalid', expectDbIdentity: undefined, identityOnly: false });
  assert.deepEqual(argv, before);
  assert.deepEqual(parseDbTargetFlags(['--dry-run'], 'staging-db.invalid'), { argv: ['--dry-run'], expectHost: 'staging-db.invalid', expectDbIdentity: undefined, identityOnly: false });
  for (const flags of [['--expect-host'], ['--expect-host', '--apply'], ['--expect-host', 'a', '--expect-host', 'b']]) {
    assert.throws(() => parseDbTargetFlags(flags), /expect-host/);
  }
});

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
for (const tool of ['convert-clones-to-linked', 'tidy-saved-decks']) {
  test(`${tool} enforces APPLY/UNDO guards before any backup or database operation`, () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'd3-guard-'));
    const backup = path.join(directory, 'must-not-exist.json');
    const script = path.join(root, `scripts/ppt/${tool}.ts`);
    const env = { ...process.env, DATABASE_URL: connection, EXPECT_DB_HOST: '' };
    const run = (flags, overrides = {}) => spawnSync(process.execPath,
      ['--experimental-strip-types', script, '--chapter', 'fixture', ...flags],
      { cwd: directory, env: { ...env, ...overrides }, encoding: 'utf8', timeout: 20_000 });
    try {
      for (const mode of ['apply', 'undo']) {
        const flags = mode === 'apply' ? ['--apply', '--backup', backup, ...(tool === 'convert-clones-to-linked' ? ['--report-file', backup] : [])] : ['--undo', backup];
        for (const extra of [[], ['--expect-host', 'other.invalid']]) {
          const result = run([...flags, ...extra]);
          assert.equal(result.status, 1, result.stderr);
          assert.match(result.stderr, /expect-host|EXPECT_DB_HOST|expected host.*match/i);
          assert.equal(result.stderr.includes(password), false);
          assert.equal(result.stdout, '');
        }
        const production = run([...flags, '--expect-host', 'bni.letsdoitsmartly.com'], {
          DATABASE_URL: `postgresql://fixture:${password}@bni.letsdoitsmartly.com/rehearsal`,
        });
        assert.equal(production.status, 1);
        assert.match(production.stderr, /production/i);
      }
      // A matching env host still cannot authorize an operation without a recorded identity.
      const accepted = run(['--undo', backup], { EXPECT_DB_HOST: 'staging-db.invalid' });
      assert.equal(accepted.status, 1);
      assert.match(accepted.stderr, /expect-db-identity/);
      assert.equal(existsSync(backup), false);
      assert.deepEqual(readdirSync(directory), []);
    } finally { rmSync(directory, { recursive: true, force: true }); }
  });
  test(`${tool} does not attest a configured URL when the database cannot be reached`, () => {
    const result = spawnSync(process.execPath, ['--experimental-strip-types', path.join(root, `scripts/ppt/${tool}.ts`), '--identity'], {
      cwd: root, env: { ...process.env, DATABASE_URL: `postgresql://fixture:${password}@127.0.0.1:1/rehearsal?connect_timeout=1` }, encoding: 'utf8', timeout: 20_000,
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr.includes(password), false);
    assert.equal(result.stderr.includes('127.0.0.1'), false);
  });
}

test('IPv4-mapped IPv6 production addresses are blocked in dotted and hexadecimal forms', () => {
  for (const host of ['[::ffff:192.168.10.61]', '[::ffff:c0a8:a3d]']) {
    const result = guardDbTarget(`postgresql://fixture:${password}@${host}/rehearsal`, { mode: 'apply', expectHost: host });
    assert.equal(result.allow, false);
    assert.match(result.reason, /production/i);
  }
});

test('database identity matching is mandatory and rejects mismatch for both read plans and mutations', () => {
  for (const mode of ['apply', 'undo', 'rollback', 'dry-run', 'report']) {
    const actual = { dbIdentity: 'a'.repeat(64), database: 'fixture', productionTarget: false };
    assert.throws(() => identityGuard.assertDbIdentity(actual, undefined, mode), /expect-db-identity/);
    assert.throws(() => identityGuard.assertDbIdentity(actual, 'b'.repeat(64), mode), /identity.*match/i);
    assert.doesNotThrow(() => identityGuard.assertDbIdentity(actual, actual.dbIdentity, mode));
  }
});

test('identity flag parsing removes shared flags and refuses duplicates or malformed identities', () => {
  assert.deepEqual(parseDbTargetFlags(['--identity']), { argv: [], expectHost: undefined, identityOnly: true, expectDbIdentity: undefined });
  const hash = 'a'.repeat(64);
  assert.equal(parseDbTargetFlags(['--expect-db-identity', hash, '--dry-run']).expectDbIdentity, hash);
  for (const args of [['--expect-db-identity'], ['--expect-db-identity', 'bad'], ['--expect-db-identity', hash, '--expect-db-identity', hash]]) {
    assert.throws(() => parseDbTargetFlags(args), /expect-db-identity/);
  }
});
