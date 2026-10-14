"""Safety regressions: transport spies ensure rejected hosts never reach HTTP."""
import importlib
import io
import os
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import deck_client
import proof_common
import staging_deck
import staging_lease
import pptx_facts
import render_slides

DENIED = (
    'https://bni.letsdoitsmartly.com',
    'https://staging.letsdoitsmartly.com.evil.invalid',
    'https://staging.letsdoitsmartly.com@bni.letsdoitsmartly.com',
    'https://fixture-user:fixture-password@staging.letsdoitsmartly.com',
    'https://STAGING.letsdoitsmartly.com.',
    'https://localhost.evil.invalid',
    'http://staging.letsdoitsmartly.com',
    'https://staging.letsdoitsmartly.com:8443',
    'https://staging.letsdoitsmartly.com\\@bni.letsdoitsmartly.com',
    'https://%73taging.letsdoitsmartly.com',
    'https://staging.letsdoitsmartly.com\n',
    'file:///etc/passwd',
)


class Safety(unittest.TestCase):
    def test_client_rejects_forbidden_origin_before_transport_or_lease(self):
        for origin in DENIED:
            with self.subTest(origin=origin):
                session, lease = Mock(), Mock()
                with self.assertRaises(proof_common.ProofError):
                    client = deck_client.DeckClient(origin, 'chapter-a', lease, session=session)
                    client.request('GET', '/api/health')
                session.request.assert_not_called()
                lease.assert_not_called()

    def test_guard_accepts_only_exact_staging_and_localhost(self):
        for url in ('https://staging.letsdoitsmartly.com/api/health', 'http://localhost:43173/api/health', 'https://localhost/'):
            self.assertEqual(proof_common.guard_url(url), url)
        for url in DENIED:
            with self.subTest(url=url), self.assertRaises(proof_common.ProofError):
                proof_common.guard_url(url)

    def test_mutated_policy_base_is_guarded_again_before_each_request(self):
        session = Mock()
        client = deck_client.DeckClient('http://localhost:43173', 'chapter-a', lambda: None, session=session)
        client.policy.base = 'https://bni.letsdoitsmartly.com'
        with self.assertRaises(proof_common.ProofError):
            client.request('GET', '/api/health')
        session.request.assert_not_called()

    def test_health_rejects_forbidden_host_before_http(self):
        with patch.object(staging_lease, 'STAGING', 'https://bni.letsdoitsmartly.com'), patch('requests.Session.get') as get:
            with self.assertRaises(proof_common.ProofError):
                staging_lease.staging_health()
            get.assert_not_called()

    def test_deck_rejects_forbidden_host_before_lease_health(self):
        with patch.object(staging_deck, 'STAGING', 'https://bni.letsdoitsmartly.com'), patch.object(staging_deck, 'LeaseManager') as manager:
            with self.assertRaises(proof_common.ProofError):
                staging_deck.run(SimpleNamespace())
            manager.assert_not_called()

    def test_credentials_use_environment_without_reading_any_file(self):
        with patch.dict(os.environ, {'STAGING_CA_EMAIL': 'fixture@example.invalid', 'STAGING_CA_PASSWORD': 'fixture-only'}, clear=True), patch.object(Path, 'read_text', side_effect=AssertionError('No file auth')):
            self.assertEqual(deck_client.credentials('staging'), ('fixture@example.invalid', 'fixture-only'))

    def test_missing_credentials_and_production_environment_fail_closed(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(Path, 'read_text', side_effect=AssertionError('No fallback')):
            for environment in ('staging', 'production'):
                with self.assertRaises(proof_common.ProofError):
                    deck_client.credentials(environment)

    def test_health_redirect_is_not_followed_or_parsed_as_health(self):
        response = Mock(status_code=302, headers={'Location': 'https://bni.letsdoitsmartly.com'})
        response.json.return_value = {'status': 'ok', 'db': 'connected', 'version': '12345678'}
        with patch('requests.Session.get', return_value=response) as get:
            with self.assertRaises(proof_common.ProofError):
                staging_lease.staging_health()
            self.assertFalse(get.call_args.kwargs['allow_redirects'])
            response.json.assert_not_called()
            response.close.assert_called_once()

    def test_gate_default_dispatches_only_owned_offline_tests(self):
        gate = importlib.import_module('run_gate')
        with patch.object(sys, 'argv', ['run_gate.py']), patch.object(gate, 'run_offline_tests', return_value=0) as run:
            self.assertEqual(gate.main(), 0)
            run.assert_called_once()

    def test_gate_has_no_arbitrary_command_mode(self):
        gate = importlib.import_module('run_gate')
        with patch.object(sys, 'argv', ['run_gate.py', '--', 'python', 'staging_deck.py']), patch('subprocess.Popen') as popen:
            with self.assertRaises(SystemExit) as error:
                gate.main()
            self.assertNotEqual(error.exception.code, 0)
            popen.assert_not_called()

    def test_gate_prints_unicode_node_output_on_windows_legacy_console(self):
        gate = importlib.import_module('run_gate')
        buffer = io.BytesIO()
        console = io.TextIOWrapper(buffer, encoding='cp1252')
        with patch.object(sys, 'stdout', console):
            gate.print_output('✔ PASS token=fixture-private\n'.encode('utf-8'))
            console.flush()
        output = buffer.getvalue().decode('cp1252')
        self.assertIn('PASS', output)
        self.assertNotIn('fixture-private', output)

    def test_file_tools_reject_urls_and_unc_before_file_or_com_access(self):
        for path in ('https://bni.letsdoitsmartly.com/main.pptx', r'\\bni.letsdoitsmartly.com\share\main.pptx', '//bni.letsdoitsmartly.com/share/main.pptx', '/\\bni.letsdoitsmartly.com/share/main.pptx'):
            with self.subTest(path=path), patch('pptx.Presentation', side_effect=AssertionError('Deck access reached')) as presentation, patch.object(Path, 'resolve', side_effect=AssertionError('Path resolution reached')) as resolve, patch.object(Path, 'is_file') as is_file:
                with self.assertRaises(proof_common.ProofError):
                    pptx_facts.read_facts(path)
                with self.assertRaises(proof_common.ProofError):
                    render_slides.select_slides(path, [1], None)
                with self.assertRaises(proof_common.ProofError):
                    render_slides.render(path, 'unused-local-output', [1], dispatch=Mock())
                presentation.assert_not_called()
                resolve.assert_not_called()
                is_file.assert_not_called()

    def test_shared_file_helpers_refuse_network_paths_before_io(self):
        path = r'\\bni.letsdoitsmartly.com\share\evidence.json'
        with patch.object(Path, 'mkdir', side_effect=AssertionError('Directory access reached')) as mkdir, patch.object(Path, 'read_text', side_effect=AssertionError('File read reached')) as read, patch.object(Path, 'open', side_effect=AssertionError('File open reached')) as opened, patch.object(Path, 'unlink') as unlink, patch.object(Path, 'exists', return_value=False):
            for operation in (
                lambda: proof_common.atomic_json(path, {}),
                lambda: proof_common.read_json(path),
                lambda: proof_common.sha256(path),
            ):
                with self.assertRaises(proof_common.ProofError):
                    operation()
            with self.assertRaises(proof_common.ProofError), proof_common.exclusive_lock(path):
                pass
            mkdir.assert_not_called()
            read.assert_not_called()
            opened.assert_not_called()
            unlink.assert_not_called()


if __name__ == '__main__':
    unittest.main(verbosity=2)
