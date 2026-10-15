#!/usr/bin/env python3
"""Offline CI contract tests. Requires existing PyYAML; never contacts GitLab/Docker.

Rules are evaluated from parsed YAML, not source-string matches. External security
templates are NOT resolved here: the controller must run server CI lint. Script
tests execute parsed build scripts with traced Docker function doubles and fake values.
"""
from __future__ import annotations

import argparse
import copy
import fnmatch
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import tempfile
import unittest

import yaml

from s1_6_health_retry import original_receipt

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = ROOT / 'artifacts/pathway-S/S1-CI-BATCH'
PARSER = argparse.ArgumentParser()
PARSER.add_argument('--capture-baseline', action='store_true')
PARSER.add_argument('--baseline-only', action='store_true')
PARSER.add_argument('--evidence-dir', type=Path, default=EVIDENCE)
PARSER.add_argument('--ci', type=Path, default=ROOT / '.gitlab-ci.yml')
PARSER.add_argument('--baseline-contract', type=Path,
                    default=ROOT / 'scripts/ci/tests/s1-6-baseline-contract.json')
OPTIONS = PARSER.parse_args()
EVIDENCE = OPTIONS.evidence_dir
BASELINE = OPTIONS.baseline_contract


class UniqueKeySafeLoader(yaml.SafeLoader):
    """Reject explicit duplicates before flattening legitimate YAML merges."""

    def __init__(self, stream):
        super().__init__(stream)
        self.checked_mappings = set()

    def flatten_mapping(self, node):
        # Anchors can be revisited after flattening adds inherited keys. Check
        # each original mapping once so legal merge overrides remain valid.
        if node not in self.checked_mappings:
            self.checked_mappings.add(node)
            seen = set()
            for key_node, _ in node.value:
                key = ('<<' if key_node.tag == 'tag:yaml.org,2002:merge'
                       else self.construct_object(key_node))
                if key in seen:
                    mark = key_node.start_mark
                    # No source snippets, key names, or values in diagnostics.
                    raise yaml.YAMLError(
                        f'Duplicate YAML mapping key at line {mark.line + 1}, '
                        f'column {mark.column + 1}')
                seen.add(key)
        super().flatten_mapping(node)


def load_ci(document):
    return yaml.load(document, Loader=UniqueKeySafeLoader)


CI = load_ci(OPTIONS.ci.read_text(encoding='utf-8'))
CHECKS = ('unit-tests', 'lint-and-typecheck', 'deploy-helpers-test',
          'ppt-service-pytest', 'build-verify')
RESERVED = {'include', 'workflow', 'stages', 'variables', 'default'}
TOKEN = re.compile(r'\s*(\$[A-Z_][A-Z0-9_]*|"[^"]*"|\'(?:[^\']*)\'|/(?:\\.|[^/])*/i?|==|!=|=~|!~|&&|\|\||[()]|null)')


def predicate(expression, context):
    """Fail-closed parser for the GitLab rule operators used by this file."""
    tokens, pos = [], 0
    while pos < len(expression):
        match = TOKEN.match(expression, pos)
        if not match:
            raise ValueError('Unsupported CI predicate syntax')
        tokens.append(match[1])
        pos = match.end()
    cursor = 0

    def value():
        nonlocal cursor
        token = tokens[cursor]
        cursor += 1
        if token.startswith('$'):
            return context.get(token[1:])
        if token == 'null':
            return None
        if token[0] in ('"', "'"):
            return token[1:-1]
        if token.startswith('/'):
            end = token.rfind('/')
            return re.compile(token[1:end].replace(r'\/', '/'),
                              re.I if token[end + 1:] == 'i' else 0)
        raise ValueError('Unsupported CI predicate operand')

    def atom():
        nonlocal cursor
        if tokens[cursor] == '(':
            cursor += 1
            result = disjunction()
            if tokens[cursor] != ')':
                raise ValueError('Missing closing parenthesis')
            cursor += 1
            return result
        left = value()
        if cursor < len(tokens) and tokens[cursor] in ('==', '!=', '=~', '!~'):
            op = tokens[cursor]
            cursor += 1
            right = value()
            if op == '==':
                return left == right
            if op == '!=':
                return left != right
            match = right.search(left or '') is not None
            return match if op == '=~' else not match
        return bool(left)

    def conjunction():
        nonlocal cursor
        result = atom()
        while cursor < len(tokens) and tokens[cursor] == '&&':
            cursor += 1
            other = atom()
            result = result and other
        return result

    def disjunction():
        nonlocal cursor
        result = conjunction()
        while cursor < len(tokens) and tokens[cursor] == '||':
            cursor += 1
            other = conjunction()
            result = result or other
        return result

    result = disjunction()
    if cursor != len(tokens):
        raise ValueError('Unconsumed CI predicate tokens')
    return result


def merge(parent, child):
    result = copy.deepcopy(parent)
    for key, value in child.items():
        result[key] = merge(result[key], value) if isinstance(value, dict) and isinstance(result.get(key), dict) else copy.deepcopy(value)
    return result


def effective(name, config=CI):
    job = config[name]
    parents = job.get('extends', [])
    if isinstance(parents, str):
        parents = [parents]
    result = {}
    for parent in parents:
        result = merge(result, effective(parent, config))
    return merge(result, {k: v for k, v in job.items() if k != 'extends'})


def selection(rules, context, changed=()):
    for rule in rules:
        if 'if' in rule and not predicate(rule['if'], context):
            continue
        if 'changes' in rule and not any(fnmatch.fnmatchcase(path, pattern) for path in changed for pattern in rule['changes']):
            continue
        when = rule.get('when', 'on_success')
        return None if when == 'never' else when
    return None


def pipeline(context, changed=('docs/DEPLOYMENT.md',), config=CI):
    if not selection(config['workflow']['rules'], context, changed):
        return {'allowed': False, 'jobs': {}}
    jobs = {}
    for name, entry in config.items():
        if name in RESERVED or name.startswith('.') or not isinstance(entry, dict):
            continue
        job = effective(name, config)
        when = selection(job['rules'], context, changed) if 'rules' in job else (None if context.get('CI_PIPELINE_SOURCE') == 'merge_request_event' else job.get('when', 'on_success'))
        if when:
            jobs[name] = when
    return {'allowed': True, 'jobs': jobs}


def context(branch=None, source='push', mr=False, **extra):
    values = {'CI_PIPELINE_SOURCE': source, 'AI_REVIEW_ENABLED': 'false',
              'PRODUCTION_DEPLOY_ARMED': 'false'}
    if source == 'merge_request_event':
        values['CI_MERGE_REQUEST_SOURCE_BRANCH_NAME'] = branch
    elif branch:
        values['CI_COMMIT_BRANCH'] = branch
    if mr:
        values['CI_OPEN_MERGE_REQUESTS'] = 'offline-project!1'
    values.update(extra)
    return values


def preservation_cases():
    cases = {}
    for branch in ('main', 'next', 'feature/ordinary'):
        for source in ('push', 'web', 'api', 'schedule', 'merge_request_event'):
            for armed in ('false', 'true'):
                for changed in (('docs/DEPLOYMENT.md',), ('.gitlab-ci.yml',)):
                    name = f'{branch}:{source}:armed={armed}:{changed[0]}'
                    cases[name] = (context(branch, source, mr=True, PRODUCTION_DEPLOY_ARMED=armed), changed)
    for source in ('push', 'schedule', 'web'):
        cases[f'tag:{source}'] = (context(source=source, CI_COMMIT_TAG='offline-v1'), ())
    return cases


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def snapshot():
    hashes = {}
    for name, value in CI.items():
        if name == 'workflow':
            continue
        value = copy.deepcopy(value)
        if name in CHECKS:
            value.pop('rules', None)
        hashes[name] = digest(value)
    return {'ci_sha256': hashlib.sha256(OPTIONS.ci.read_bytes()).hexdigest(),
            'preserved_hashes': hashes,
            'workflow_rules': CI['workflow']['rules'],
            'workflow_settings_sha256': digest({key: value for key, value in CI['workflow'].items() if key != 'rules'}),
            'check_rules': {name: CI[name]['rules'] for name in CHECKS},
            'matrix': {name: digest(pipeline(ctx, changed)) for name, (ctx, changed) in preservation_cases().items()}}


def shell():
    candidate = Path('C:/Program Files/Git/bin/bash.exe')
    return str(candidate) if candidate.exists() else '/bin/bash'


def execute_script(name, missing=False, public_key=True, public_account=True):
    if name not in ('build', 'build-hotfix'):
        raise ValueError('Only offline build contract scripts may execute')
    # Preserve generated receipts; do not remove previous evidence.
    run = Path(tempfile.mkdtemp(prefix=f'script-{name}-', dir=EVIDENCE))
    # A readonly function wins over Git Bash's built-in executable paths.
    # Empty PATH also prevents fallback to external service/registry commands.
    doubles = '''docker() {
  printf '%s\\n' "$*" >> "$S1_6_TRACE"
  if [ "$1 ${2-} ${3-}" = "buildx imagetools inspect" ]; then
    [ "$S1_6_MISSING" = 1 ] && return 1
    printf '%s\\n' 'sha256:offline-test-digest'
  elif [ "$1 ${2-}" = "image inspect" ]; then
    printf '%s\\n' 1048576
  fi
  return 0
}
export -f docker
readonly -f docker
[ "$(type -t docker)" = function ]
'''
    # Only the new hotfix script is persisted. Protected main script stays in stdin.
    if name == 'build-hotfix':
        (run / 'job.sh').write_text('set -eu\n' + '\n'.join(effective(name)['script']) + '\n', encoding='utf-8', newline='\n')
    trace = run / 'docker.log'
    env = {key: os.environ[key] for key in ('SYSTEMROOT', 'TEMP', 'TMP') if key in os.environ}
    env.update({'PATH': '',
                'CI_REGISTRY': 'offline.invalid', 'CI_REGISTRY_IMAGE': 'offline.invalid/project',
                'CI_REGISTRY_USER': 'offline-user', 'CI_REGISTRY_PASSWORD': 'offline-placeholder',
                'CI_COMMIT_SHA': '1a5dd045' + '0' * 32, 'CI_COMMIT_SHORT_SHA': '1a5dd045',
                'S1_6_TRACE': trace.as_posix(), 'S1_6_MISSING': '1' if missing else '0'})
    if public_key:
        env['NEXT_PUBLIC_ZOHO_API_KEY'] = 'offline-public-build-placeholder'
    if public_account:
        env['NEXT_PUBLIC_ZOHO_ACCOUNT_ID'] = 'offline-account'
    result = subprocess.run([shell(), '--noprofile', '--norc', '-e', '-s'],
                            input='set -eu\n' + doubles + '\n'.join(effective(name)['script']) + '\n',
                            cwd=ROOT, env=env, capture_output=True, text=True, timeout=30)
    (run / 'stdout.log').write_text(result.stdout, encoding='utf-8')
    (run / 'stderr.log').write_text(result.stderr, encoding='utf-8')
    (run / 'exit.txt').write_text(str(result.returncode), encoding='utf-8')
    return result, [shlex.split(line) for line in trace.read_text().splitlines()] if trace.exists() else []


class YamlLoaderContract(unittest.TestCase):
    def test_conflicting_duplicate_job_key_is_rejected_without_source_disclosure(self):
        document = "build-verify:\n  interruptible: false\n  interruptible: true\n"
        with self.assertRaises(yaml.YAMLError) as caught:
            load_ci(document)
        self.assertNotIn(document, str(caught.exception))
        self.assertNotIn('interruptible: true', str(caught.exception))

    def test_identical_duplicates_and_duplicates_inside_merged_anchor_are_rejected(self):
        documents = (
            "job: {interruptible: true, interruptible: true}",
            ".cache: &cache {policy: pull, policy: push}\njob: {<<: *cache}",
            "a: &a {policy: pull}\nb: &b {policy: push}\njob: {<<: *a, <<: *b}",
        )
        for index, document in enumerate(documents):
            with self.subTest(case=index), self.assertRaises(yaml.YAMLError):
                load_ci(document)

    def test_alias_merge_overrides_and_sequence_precedence_remain_supported(self):
        document = """.cache: &cache
  key: owner444
  policy: pull
.base: &base
  cache: *cache
  interruptible: false
.writer: &writer
  <<: *base
  cache:
    <<: *cache
    policy: pull-push
job:
  <<: *writer
  interruptible: true
reader:
  <<: *base
combined:
  <<: [*writer, *base]
"""
        result = load_ci(document)
        self.assertEqual(result['job'], {'cache': {'key': 'owner444', 'policy': 'pull-push'},
                                         'interruptible': True})
        self.assertEqual(result['reader']['cache'], {'key': 'owner444', 'policy': 'pull'})
        self.assertEqual(result['combined']['cache'], {'key': 'owner444', 'policy': 'pull-push'})


class ExistingContract(unittest.TestCase):
    def test_yaml_has_valid_local_job_structure(self):
        self.assertTrue(isinstance(CI, dict), 'CI must parse as a mapping')
        for name, job in CI.items():
            if name in RESERVED or name.startswith('.'):
                continue
            with self.subTest(job=name):
                self.assertIsInstance(job, dict)
                resolved = effective(name)
                if 'stage' in resolved:
                    self.assertIn(resolved['stage'], CI['stages'])
                if 'script' in resolved:
                    self.assertTrue(all(isinstance(command, str) for command in resolved['script']))

    def test_main_next_and_other_existing_contexts_preserved(self):
        before = json.loads(BASELINE.read_text())
        for name, (ctx, changed) in preservation_cases().items():
            with self.subTest(context=name):
                self.assertEqual(digest(pipeline(ctx, changed)), before['matrix'][name])

    def test_existing_job_bodies_and_guard_unchanged(self):
        before = json.loads(BASELINE.read_text())
        after = snapshot()
        for name, expected in before['preserved_hashes'].items():
            with self.subTest(job=name):
                actual = after['preserved_hashes'][name]
                if name == 'deploy-next':
                    # Permit only the owner-authorized retry envelope. Restore
                    # the hash-verified original receipt for the frozen baseline
                    # comparison; all other job fields/scripts still must match.
                    preserved = copy.deepcopy(CI[name])
                    receipts = [i for i, command in enumerate(preserved['script'])
                                if 'STAGING_SHA=' in command]
                    self.assertEqual(len(receipts), 1)
                    preserved['script'][receipts[0]] = original_receipt()
                    actual = digest(preserved)
                self.assertEqual(actual, expected)
        strip_hotfix = lambda rules: [rule for rule in rules if 'hotfix' not in rule.get('if', '')]
        self.assertEqual(after['workflow_settings_sha256'], before['workflow_settings_sha256'])
        self.assertEqual(strip_hotfix(CI['workflow']['rules']), before['workflow_rules'])
        for name in CHECKS:
            self.assertEqual(strip_hotfix(CI[name]['rules']), before['check_rules'][name])

    def test_main_guard_refuses_missing_images(self):
        result, calls = execute_script('build', missing=True)
        self.assertEqual(result.returncode, 1)
        self.assertIn('Refusing to rebuild', result.stdout)
        self.assertFalse(any(call[:3] == ['buildx', 'imagetools', 'create'] for call in calls))

    def test_main_guard_promotes_matching_images(self):
        result, calls = execute_script('build')
        self.assertEqual(result.returncode, 0, result.stderr)
        promoted = [call for call in calls if call[:3] == ['buildx', 'imagetools', 'create']]
        self.assertEqual(len(promoted), 3)


class HotfixContract(unittest.TestCase):
    def test_hotfix_allow_precedes_open_mr_deduplication(self):
        combined = copy.deepcopy(CI)
        rules = combined['workflow']['rules']
        mr_index = next(i for i, rule in enumerate(rules)
                        if rule.get('if') == '$CI_PIPELINE_SOURCE == "merge_request_event"')
        rules.insert(mr_index, {'if': '$CI_COMMIT_BRANCH && $CI_OPEN_MERGE_REQUESTS && $CI_PIPELINE_SOURCE == "push"', 'when': 'never'})
        result = pipeline(context('hotfix/ci-route-test', mr=True), config=combined)
        self.assertTrue(result['allowed'], 'open-MR deduplication suppressed hotfix build')
        self.assertEqual(result['jobs'].get('build-hotfix'), 'on_success')

    def test_hotfix_inherits_controller_build_policy(self):
        self.assertTrue('build-hotfix' in CI, 'missing build-hotfix')
        combined = copy.deepcopy(CI)
        combined['build-next']['interruptible'] = False
        self.assertIs(effective('build-hotfix', combined)['interruptible'], False)

    def test_hotfix_push_with_and_without_open_mr_builds_after_checks(self):
        for branch in ('hotfix/ci-route-test', 'hotfix/524', 'hotfix/nested/fix'):
            for mr in (False, True):
                with self.subTest(branch=branch, open_mr=mr):
                    result = pipeline(context(branch, mr=mr))
                    self.assertTrue(result['allowed'], 'hotfix push workflow rejected')
                    self.assertTrue(set(CHECKS).issubset(result['jobs']), 'normal checks absent')
                    self.assertEqual(result['jobs'].get('build-hotfix'), 'on_success')

    def test_hotfix_mr_runs_checks_without_image_build(self):
        for changed, conditional in [(('docs/DEPLOYMENT.md',), False), (('.gitlab-ci.yml',), True)]:
            result = pipeline(context('hotfix/ci-route-test', 'merge_request_event'), changed)
            self.assertTrue(result['allowed'])
            self.assertTrue({'unit-tests', 'lint-and-typecheck', 'build-verify'}.issubset(result['jobs']))
            self.assertEqual('deploy-helpers-test' in result['jobs'], conditional)
            self.assertEqual('ppt-service-pytest' in result['jobs'], conditional)
            self.assertNotIn('build-hotfix', result['jobs'])

    def test_hotfix_never_selects_deploy_manual_or_maintenance_jobs(self):
        for source in ('push', 'merge_request_event', 'schedule', 'web', 'api', 'trigger', 'pipeline'):
            for mr in (False, True):
                for armed in ('false', 'true'):
                    ctx = context('hotfix/ci-route-test', source, mr, PRODUCTION_DEPLOY_ARMED=armed)
                    result = pipeline(ctx, ('.gitlab-ci.yml',))
                    with self.subTest(source=source, open_mr=mr, armed=armed):
                        for name, when in result['jobs'].items():
                            self.assertNotEqual(when, 'manual', name)
                            self.assertNotEqual(effective(name).get('stage'), 'deploy', name)
                            self.assertNotIn(name, ('deploy', 'deploy-next', 'rollback', 'cleanup-next-disk', 'seed-modules-next'))

    def test_hotfix_build_excludes_schedules_tags_and_other_branch_names(self):
        for source in ('schedule', 'web', 'api', 'trigger', 'pipeline'):
            result = pipeline(context('hotfix/ci-route-test', source))
            self.assertFalse(result['allowed'])
        for branch in ('hotfix', 'hotfix/', 'hotfixish/fix', 'feature/hotfix/fix'):
            self.assertFalse(pipeline(context(branch))['allowed'])
        for source in ('push', 'schedule', 'web'):
            result = pipeline(context(source=source, CI_COMMIT_TAG='hotfix/ci-route-test'))
            self.assertNotIn('build-hotfix', result['jobs'])

    def test_build_hotfix_needs_all_checks_and_available_security_scans(self):
        self.assertTrue('build-hotfix' in CI, 'missing build-hotfix')
        job = effective('build-hotfix')
        names = [need if isinstance(need, str) else need['job'] for need in job['needs']]
        self.assertTrue(set(CHECKS).issubset(names))
        self.assertTrue({'semgrep-sast', 'secret_detection'}.issubset(names))
        self.assertEqual(job['stage'], 'test')
        self.assertEqual(job['timeout'], effective('build-next')['timeout'])
        self.assertEqual(job['tags'], effective('build-next')['tags'])
        self.assertNotIn('resource_group', job)
        selected = pipeline(context('hotfix/ci-route-test'))['jobs']
        for need in job['needs']:
            if isinstance(need, str) or not need.get('optional', False):
                self.assertIn(need if isinstance(need, str) else need['job'], selected)
        for name in CHECKS:
            self.assertFalse(effective(name).get('allow_failure', False), name)

    def test_parsed_hotfix_script_builds_and_pushes_exact_sha_only(self):
        self.assertTrue('build-hotfix' in CI, 'missing build-hotfix')
        result, calls = execute_script('build-hotfix')
        self.assertEqual(result.returncode, 0, result.stderr)
        builds = [call for call in calls if call[0] == 'build']
        self.assertEqual(len(builds), 3)
        expected = ['offline.invalid/project/' + name + ':1a5dd045' for name in ('app', 'ppt-service', 'worker')]
        self.assertEqual([call[call.index('-t') + 1] for call in builds], expected)
        self.assertEqual([call[1] for call in calls if call[0] == 'push'], expected)
        self.assertEqual([call[-1] for call in builds], ['.', './ppt-service', '.'])
        self.assertEqual(builds[2][builds[2].index('-f') + 1], 'worker/Dockerfile')
        for call in builds:
            self.assertEqual(call.count('-t'), 1)
        for arg in ('IMAGE_TAG=1a5dd045', 'NEXT_PUBLIC_ZOHO_ACCOUNT_ID=offline-account', 'NEXT_PUBLIC_ZOHO_API_KEY=offline-public-build-placeholder'):
            self.assertIn(arg, builds[0])
        # Compare argument names only: never expose the legacy fallback values.
        next_app = next(command for command in effective('build-next')['script'] if command.startswith('docker build '))
        next_tokens = shlex.split(next_app)
        next_arg_names = [next_tokens[i + 1].split('=', 1)[0] for i, token in enumerate(next_tokens) if token == '--build-arg']
        hotfix_arg_names = [builds[0][i + 1].split('=', 1)[0] for i, token in enumerate(builds[0]) if token == '--build-arg']
        self.assertEqual(hotfix_arg_names, next_arg_names)
        self.assertEqual(len([call for call in calls if call[:2] == ['image', 'inspect']]), 3)
        self.assertFalse(any(call[0] in ('compose', 'run') or call[:3] == ['buildx', 'imagetools', 'create'] for call in calls))

    def test_hotfix_missing_config_fails_before_any_build(self):
        self.assertTrue('build-hotfix' in CI, 'missing build-hotfix')
        for variable, settings in [('NEXT_PUBLIC_ZOHO_API_KEY', {'public_key': False}),
                                   ('NEXT_PUBLIC_ZOHO_ACCOUNT_ID', {'public_account': False})]:
            with self.subTest(missing=variable):
                result, calls = execute_script('build-hotfix', **settings)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(variable, result.stderr)
                self.assertFalse(any(call[0] in ('build', 'push') for call in calls))


if __name__ == '__main__':
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    if OPTIONS.capture_baseline:
        if BASELINE.exists():
            raise SystemExit('Refusing to overwrite baseline evidence')
        BASELINE.write_text(json.dumps(snapshot(), indent=2) + '\n', encoding='utf-8')
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(YamlLoaderContract)
    suite.addTests(unittest.defaultTestLoader.loadTestsFromTestCase(ExistingContract))
    if not OPTIONS.baseline_only:
        suite.addTests(unittest.defaultTestLoader.loadTestsFromTestCase(HotfixContract))
    outcome = unittest.TextTestRunner(verbosity=2).run(suite)
    raise SystemExit(0 if outcome.wasSuccessful() else 1)
