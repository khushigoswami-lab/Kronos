"""Regression guards for the Python CI job's verified native-TS runtime."""
import importlib.util
import io
from pathlib import Path
import platform
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError


ROOT = Path(__file__).resolve().parents[3]
HELPER = ROOT / 'scripts/ci/install-ppt-test-node.py'


def python_job():
    # Read and expose only this job; never parse or print credential fallbacks.
    lines = []
    active = False
    with (ROOT / '.gitlab-ci.yml').open(encoding='utf-8') as source:
        for line in source:
            if line.rstrip() == 'ppt-service-pytest:':
                active = True
            elif active and line and not line[0].isspace() and line.strip():
                break
            if active:
                lines.append(line)
    return ''.join(lines)


class PptNodeRuntime(unittest.TestCase):
    def helper(self):
        self.assertTrue(HELPER.is_file(), 'Python CI needs the verified Node installer')
        spec = importlib.util.spec_from_file_location('ppt_test_node', HELPER)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    def test_python_job_installs_runtime_before_running_pytest(self):
        job = python_job()
        before, commands = job.split('  script:', 1)
        self.assertIn('image: python:3.12-slim', before)
        self.assertIn('interruptible: true', before)
        self.assertIn('- python scripts/ci/install-ppt-test-node.py', before)
        self.assertIn('- python scripts/ci/tests/test_ppt_node_runtime.py', before)
        self.assertIn('python -m pytest tests/ -q', commands)

    def test_merge_request_changes_admit_runtime_helper_and_contract_tests(self):
        rules = python_job().split('  rules:', 1)[1].split('  before_script:', 1)[0]
        mr_rule = rules.split('    - if:', 2)[1]
        self.assertIn('$CI_PIPELINE_SOURCE == "merge_request_event"', mr_rule)
        changes = mr_rule.split('      changes:', 1)[1]
        paths = {line.strip()[2:].strip('"') for line in changes.splitlines()
                 if line.startswith('        - ')}
        for dependency in ('scripts/ci/install-ppt-test-node.py',
                           'scripts/ci/tests/test_ppt_node_runtime.py'):
            with self.subTest(dependency=dependency):
                self.assertIn(dependency, paths,
                              'Runtime dependency-only MRs must run ppt-service-pytest')

    def test_python_job_installs_root_dev_dependencies_before_actual_vitest_fixtures(self):
        job = python_job()
        before, commands = job.split('  script:', 1)
        self.assertRegex(before, r'apt-get install[^\n]*\bnpm\b')
        self.assertIn('npm ci --include=dev --ignore-scripts --cache .npm --prefer-offline --no-audit --no-fund', before)
        self.assertIn('node node_modules/vitest/vitest.mjs --version', before)
        self.assertLess(before.index('python scripts/ci/install-ppt-test-node.py'), before.index('npm ci'))
        self.assertLess(before.index('npm ci'), before.index('node node_modules/vitest/vitest.mjs --version'))
        self.assertIn('python -m pytest tests/ -q', commands)
        rules = job.split('  rules:', 1)[1].split('  before_script:', 1)[0]
        for dependency in ('package.json', 'package-lock.json', 'vitest.config.ts', 'vitest.shared.ts',
                           'vitest.setup.node.ts', 'src/lib/ppt/**/*'):
            self.assertIn(f'"{dependency}"', rules)

    def test_real_vitest_probe_fails_in_empty_checkout_and_loads_installed_dependencies(self):
        node = shutil.which('node')
        self.assertIsNotNone(node, 'Verified Node must be installed before this check')
        command = [node, 'node_modules/vitest/vitest.mjs', '--version']
        with tempfile.TemporaryDirectory() as fresh:
            missing = subprocess.run(command, cwd=fresh, capture_output=True, text=True, timeout=30)
        self.assertNotEqual(missing.returncode, 0)
        self.assertIn('MODULE_NOT_FOUND', missing.stderr)
        installed = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, timeout=30)
        self.assertEqual(installed.returncode, 0, installed.stdout + installed.stderr)
        self.assertIn('vitest/', installed.stdout)
        # Load the same Vite plugin and setup dependencies as the real TS fixture.
        plugins = subprocess.run([node, '--input-type=module', '-e',
            'await import("vitest/config"); await import("@vitejs/plugin-react"); '
            'await import("nodemailer");'], cwd=ROOT, capture_output=True, text=True, timeout=30)
        self.assertEqual(plugins.returncode, 0, plugins.stdout + plugins.stderr)

    def test_unsupported_platform_or_architecture_never_downloads(self):
        helper = self.helper()
        for system, machine in [('Windows', 'AMD64'), ('Linux', 'i686'), ('Linux', 'riscv64')]:
            with self.subTest(system=system, machine=machine), \
                 patch.object(platform, 'system', return_value=system), \
                 patch.object(platform, 'machine', return_value=machine), \
                 patch.object(helper, 'download') as download:
                with self.assertRaisesRegex(RuntimeError, 'Unsupported'):
                    helper.install(Path('must-not-be-written'))
                download.assert_not_called()

    def test_checksum_mismatch_never_installs_or_executes(self):
        helper = self.helper()
        with tempfile.TemporaryDirectory() as work, \
             patch.object(platform, 'system', return_value='Linux'), \
             patch.object(platform, 'machine', return_value='x86_64'), \
             patch.object(helper, 'download', return_value=io.BytesIO(b'corrupt archive')), \
             patch.object(helper, 'validate_runtime') as validate:
            target = Path(work) / 'node'
            with self.assertRaisesRegex(RuntimeError, 'SHA-256 mismatch'):
                helper.install(target)
            self.assertFalse(target.exists())
            validate.assert_not_called()
            self.assertEqual(list(Path(work).iterdir()), [])

    def test_network_failure_never_installs(self):
        helper = self.helper()
        with tempfile.TemporaryDirectory() as work, \
             patch.object(platform, 'system', return_value='Linux'), \
             patch.object(platform, 'machine', return_value='x86_64'), \
             patch.object(helper, 'download', side_effect=URLError('offline')):
            target = Path(work) / 'node'
            with self.assertRaises(URLError):
                helper.install(target)
            self.assertFalse(target.exists())

    def test_redirects_cannot_reach_another_download_origin(self):
        helper = self.helper()
        with self.assertRaises(HTTPError) as caught:
            helper.NoRedirect().redirect_request(
                None, None, 302, 'redirect', {}, 'https://untrusted.invalid/node.tar.xz')
        caught.exception.close()


if __name__ == '__main__':
    unittest.main(verbosity=2)
