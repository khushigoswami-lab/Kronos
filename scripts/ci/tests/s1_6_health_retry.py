#!/usr/bin/env python3
"""Execute only the health receipt with readonly, traced shell function doubles.

No CI deploy script is executed. The shell envelope and Python validator are
allowlisted before launch; PATH cannot select curl, sleep, or python3.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = ROOT / 'artifacts/pathway-S/S1-CI-BATCH/health-retry-owner'
SHA = '12345678' + 'abcdef01' * 4
GOOD = {'status': 'ok', 'db': 'connected', 'version': SHA}
ORIGINAL_SHA256 = '7cc289784f6c1d3f259327805ea51c32ea86f6c652ea6ebad7296f58ab9b65c8'
BASH = ('C:/Program Files/Git/bin/bash.exe'
        if Path('C:/Program Files/Git/bin/bash.exe').exists() else '/bin/bash')

# Only these shell envelopes may reach a runtime. Everything between the
# single quotes is Python source, independently checked against the old receipt.
SINGLE_ENVELOPE = """health_response=$(curl --fail --silent --show-error --max-time 30 --write-out '\\n%{http_code}' https://staging.letsdoitsmartly.com/api/health) || exit 1
printf '%s' "$health_response" | python3 -c 'VALIDATOR' || exit 1
"""
RETRY_ENVELOPE = """health_receipt_ok=0
for health_attempt in 1 2 3 4 5; do
  if health_response=$(curl --fail --silent --show-error --max-time 30 --write-out '\\n%{http_code}' https://staging.letsdoitsmartly.com/api/health) &&
     health_receipt=$(printf '%s' "$health_response" | python3 -c 'VALIDATOR'); then
    printf '%s\\n' "$health_receipt"
    health_receipt_ok=1
    break
  fi
  if [ "$health_attempt" -lt 5 ]; then
    sleep 10
  fi
done
[ "$health_receipt_ok" -eq 1 ] || exit 1
"""


def split_validator(receipt):
    match = re.search(r"python3 -c '(\n.*?\n)'", receipt, re.S)
    if match is None:
        raise RuntimeError('Missing isolated receipt validator; refusing shell execution')
    return receipt[:match.start(1)] + 'VALIDATOR' + receipt[match.end(1):], match[1]


def original_receipt():
    """Reconstruct the frozen single attempt for the unchanged baseline contract."""
    receipt = health_receipt()
    _, validator = split_validator(receipt)
    original = SINGLE_ENVELOPE.replace('VALIDATOR', validator)
    if hashlib.sha256(original.encode()).hexdigest() != ORIGINAL_SHA256:
        raise RuntimeError('Health checks changed; refusing baseline normalization')
    return original


def health_receipt():
    # Parse locally; never resolve includes or print other job bodies.
    try:
        ci = yaml.safe_load((ROOT / '.gitlab-ci.yml').read_text(encoding='utf-8'))
        candidates = [command for command in ci['deploy-next']['script']
                      if 'STAGING_SHA=' in command]
    except (yaml.YAMLError, KeyError, TypeError):
        raise RuntimeError('Cannot extract scoped receipt; refusing shell execution') from None
    if len(candidates) != 1:
        raise RuntimeError('Receipt boundary is ambiguous; refusing shell execution')
    receipt = candidates[0]
    envelope, validator = split_validator(receipt)
    if envelope not in (SINGLE_ENVELOPE, RETRY_ENVELOPE):
        raise RuntimeError('Unapproved receipt envelope; refusing shell execution')
    original = SINGLE_ENVELOPE.replace('VALIDATOR', validator)
    if hashlib.sha256(original.encode()).hexdigest() != ORIGINAL_SHA256:
        raise RuntimeError('Validator differs from frozen exact/full/short SHA checks')
    return receipt


class HealthRetry(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.receipt = health_receipt()
        EVIDENCE.mkdir(parents=True, exist_ok=True)
        cls.evidence_run = Path(tempfile.mkdtemp(prefix='focused-', dir=EVIDENCE))
        print('Offline health evidence: ' + cls.evidence_run.relative_to(ROOT).as_posix(), flush=True)

    def execute(self, name, responses, *, expected_sha=SHA, pipefail=True,
                validator_failures=0, producer_failures=0):
        case = self.evidence_run / (name + ('-pipefail' if pipefail else '-errexit'))
        case.mkdir()
        (case / 'count').write_text('0\n', encoding='utf-8', newline='\n')
        (case / 'validator-count').write_text('0\n', encoding='utf-8', newline='\n')
        (case / 'producer-count').write_text('0\n', encoding='utf-8', newline='\n')
        branches = []
        for attempt, (body, status, code) in enumerate(responses, 1):
            body = body if isinstance(body, str) else json.dumps(body)
            branches.append(f"{attempt}) builtin printf '%s\\n%s' {shlex.quote(body)} "
                            f"{shlex.quote(status)}; return {code} ;;")
        doubles = r'''
curl() {
  local count arg
  builtin read -r count < "$OFFLINE_CASE/count"
  count=$((count + 1))
  builtin printf '%s\n' "$count" > "$OFFLINE_CASE/count"
  builtin printf 'curl:%s\n' "$count" >> "$OFFLINE_CASE/trace"
  for arg in "$@"; do builtin printf '%s\n' "$arg"; done > "$OFFLINE_CASE/args-$count"
  case "$count" in
RESPONSES
    *) builtin printf '%s\n' unexpected-request >> "$OFFLINE_CASE/trace"; return 97 ;;
  esac
}
sleep() {
  builtin printf 'sleep:%s\n' "$*" >> "$OFFLINE_CASE/trace"
  [ "$#" -eq 1 ] && [ "$1" = 10 ]
}
printf() {
  local count
  if [[ "$*" == *STAGING_SHA=* ]]; then
    builtin printf '%s\n' publish >> "$OFFLINE_CASE/trace"
  fi
  builtin printf "$@"
  if [ "$1" = '%s' ]; then
    builtin read -r count < "$OFFLINE_CASE/producer-count"
    count=$((count + 1))
    builtin printf '%s\n' "$count" > "$OFFLINE_CASE/producer-count"
    if [ "$count" -le "$OFFLINE_PRODUCER_FAILURES" ]; then
      return 74
    fi
  fi
  return 0
}
python3() {
  local count
  builtin read -r count < "$OFFLINE_CASE/validator-count"
  count=$((count + 1))
  builtin printf '%s\n' "$count" > "$OFFLINE_CASE/validator-count"
  if [ "$count" -le "$OFFLINE_VALIDATOR_FAILURES" ]; then
    return 74
  fi
  "$OFFLINE_PYTHON" "$@"
}
readonly -f curl sleep printf python3
[ "$(type -t curl)" = function ] && [ "$(type -t sleep)" = function ] && [ "$(type -t python3)" = function ]
builtin printf '%s\n' functions:verified > "$OFFLINE_CASE/trace"
'''.replace('RESPONSES', '\n'.join(branches))
        script = 'set -eu\n' + ('set -o pipefail\n' if pipefail else '') + doubles + self.receipt
        # Environment carries only runtime paths and synthetic test values.
        env = {key: os.environ[key] for key in ('SYSTEMROOT', 'TEMP', 'TMP') if key in os.environ}
        env.update({'PATH': '', 'CI_COMMIT_SHA': expected_sha,
                    'OFFLINE_CASE': case.as_posix(),
                    'OFFLINE_PYTHON': Path(sys.executable).as_posix(),
                    'OFFLINE_VALIDATOR_FAILURES': str(validator_failures),
                    'OFFLINE_PRODUCER_FAILURES': str(producer_failures)})
        result = subprocess.run([BASH, '--noprofile', '--norc', '-e', '-s'],
                                input=script, cwd=ROOT, env=env,
                                capture_output=True, text=True, timeout=15)
        trace = (case / 'trace').read_text().splitlines() if (case / 'trace').exists() else []
        (case / 'execution.json').write_text(json.dumps({
            'exit': result.returncode, 'stdout': result.stdout,
            'stderr': result.stderr, 'trace': trace,
            'receipt_sha256': hashlib.sha256(self.receipt.encode()).hexdigest(),
        }, indent=2) + '\n', encoding='utf-8')
        self.assertTrue(trace and trace[0] == 'functions:verified', 'Offline doubles were not verified')
        self.assertNotIn('unexpected-request', trace, 'A sixth request was attempted')
        for args_file in sorted(case.glob('args-*')):
            self.assertEqual(args_file.read_text().splitlines(), [
                '--fail', '--silent', '--show-error', '--max-time', '30',
                '--write-out', r'\n%{http_code}',
                'https://staging.letsdoitsmartly.com/api/health'])
        return result, trace[1:]

    def assert_success(self, result, trace, attempts, body=GOOD):
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.splitlines(), [
            'STAGING_SHA=' + body['version'], json.dumps(body, separators=(',', ':'))])
        events = []
        for attempt in range(1, attempts + 1):
            events.append(f'curl:{attempt}')
            if attempt < attempts:
                events.append('sleep:10')
        # When shell publication is present, it must follow the accepted request.
        # The single-attempt baseline prints directly from its Python validator.
        if trace and trace[-1] == 'publish':
            events.append('publish')
        self.assertEqual(trace, events)

    def assert_exhausted(self, result, trace):
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, '', 'Failed receipt or stale SHA was printed')
        self.assertEqual(trace, ['curl:1', 'sleep:10', 'curl:2', 'sleep:10',
                                 'curl:3', 'sleep:10', 'curl:4', 'sleep:10', 'curl:5'])

    def test_transient_network_wrong_sha_and_malformed_retry_to_good(self):
        failures = {
            'network': ('', '000', 7),
            'wrong-sha': ({**GOOD, 'version': '0' * 40, 'failed_marker': 'failed-receipt'}, '200', 0),
            'malformed': ('{failed-receipt', '200', 0),
            'timeout': ('', '000', 28),
            'network-with-body': (GOOD, '200', 7),
            'timeout-with-body': (GOOD, '200', 28),
        }
        for name, response in failures.items():
            for pipefail in (False, True):
                with self.subTest(case=name, pipefail=pipefail):
                    result, trace = self.execute(name, [response, (GOOD, '200', 0)], pipefail=pipefail)
                    self.assert_success(result, trace, 2)
                    self.assertNotIn('failed-receipt', result.stdout + result.stderr)

    def test_first_attempt_accepts_only_exact_full_or_eight_character_sha(self):
        for name, version in (('full-sha', SHA), ('short-sha', SHA[:8])):
            for pipefail in (False, True):
                with self.subTest(case=name, pipefail=pipefail):
                    body = {**GOOD, 'version': version}
                    result, trace = self.execute(name, [(body, '200', 0)], pipefail=pipefail)
                    self.assert_success(result, trace, 1, body)

    def test_success_on_fifth_has_four_sleeps_and_no_sixth_request(self):
        result, trace = self.execute('fifth-good', [('', '000', 28)] * 4 + [(GOOD, '200', 0)])
        self.assert_success(result, trace, 5)

    def test_exhaustion_retries_every_rejection_and_prints_no_receipt(self):
        failures = {
            'wrong-sha-all': ({**GOOD, 'version': '0' * 40}, '200', 0),
            'wrong-short-all': ({**GOOD, 'version': '00000000'}, '200', 0),
            'unhealthy-all': ({**GOOD, 'status': 'error'}, '200', 0),
            'db-all': ({**GOOD, 'db': 'error'}, '200', 0),
            'http503-all': (GOOD, '503', 0),
            'http404-all': (GOOD, '404', 22),
            'redirect301-all': (GOOD, '301', 0),
            'redirect302-all': (GOOD, '302', 0),
            'timeout-all': ('', '000', 28),
            'network-all': ('', '000', 7),
            'malformed-all': ('{', '200', 0),
            'array-all': ([], '200', 0),
            'scalar-all': ('null', '200', 0),
            'null-version-all': ({**GOOD, 'version': None}, '200', 0),
            'seven-char-all': ({**GOOD, 'version': SHA[:7]}, '200', 0),
            'nine-char-all': ({**GOOD, 'version': SHA[:9]}, '200', 0),
            'uppercase-all': ({**GOOD, 'version': SHA.upper()}, '200', 0),
        }
        for name, response in failures.items():
            for pipefail in (False, True):
                with self.subTest(case=name, pipefail=pipefail):
                    result, trace = self.execute(name, [response] * 5, pipefail=pipefail)
                    self.assert_exhausted(result, trace)

    def test_missing_or_malformed_pipeline_sha_never_accepts(self):
        for name, expected in (('missing-sha', ''), ('bad-sha', 'bad'), ('short-pipeline-sha', SHA[:8])):
            with self.subTest(case=name):
                result, trace = self.execute(name, [(GOOD, '200', 0)] * 5, expected_sha=expected)
                self.assert_exhausted(result, trace)

    def test_validator_pipeline_failure_retries_under_errexit(self):
        for pipefail in (False, True):
            with self.subTest(pipefail=pipefail):
                result, trace = self.execute('validator-failure', [(GOOD, '200', 0)] * 2,
                                             pipefail=pipefail, validator_failures=1)
                self.assert_success(result, trace, 2)

    def test_pipefail_retries_producer_failure_without_publishing_validated_output(self):
        result, trace = self.execute('producer-transient', [(GOOD, '200', 0)] * 2,
                                     producer_failures=1)
        self.assert_success(result, trace, 2)
        result, trace = self.execute('producer-exhaustion', [(GOOD, '200', 0)] * 5,
                                     producer_failures=5)
        self.assert_exhausted(result, trace)


if __name__ == '__main__':
    unittest.main(verbosity=2)
