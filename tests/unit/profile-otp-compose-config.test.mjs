import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import test from 'node:test';

test('deployment and example configuration preserve chapter OTP policy', () => {
  const compose = readFileSync(new URL('../../docker-compose.yml', import.meta.url), 'utf8');
  const example = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
  assert.equal(/^\s*-\s*(?:NEXT_PUBLIC_)?BYPASS_PROFILE_OTP=/m.test(compose), false, 'Compose must use chapter OTP policy');
  assert.equal(/^(?:NEXT_PUBLIC_)?BYPASS_PROFILE_OTP=/m.test(example), false, 'Example must use chapter OTP policy');
  assert.equal(/env_file:\s*\r?\n\s*-\s*\.env\.docker/.test(compose), true, 'Keep protected runtime env file');
  assert.equal(/^PROFILE_ACCESS_SIGNING_KEY=/m.test(example), true, 'Document the profile grant signing key');
});
