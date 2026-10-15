"""Lease regressions use real managers/files; health and clocks stay offline."""
import json
import subprocess
import sys
import tempfile
from offline_doubles import fixture_tempfile as tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import proof_common as common
import staging_lease
from finalization_assertions import prepared_lease


VERSION = 'ec3e9d07'


class Response:
    status_code = 200
    headers = {}

    def json(self):
        return {'status': 'ok', 'db': 'connected', 'version': VERSION}

    def close(self):
        pass


class LeaseDurability(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        from offline_doubles import close_clock_witnesses
        self.addCleanup(close_clock_witnesses, self.root)
        self.clock = [100]
        self.version = [VERSION]
        self.manager = self.fresh()
        self.state = self.manager.acquire('S', 'offline regression', 100 / 60)
        self.original = self.manager.state.read_bytes()
        self.receipt = self.root / 'lease-receipts' / (self.state['lease_id'] + '.json')

    def fresh(self):
        return staging_lease.LeaseManager(self.root, now=lambda: self.clock[0],
                                          health=lambda: self.version[0])

    def held(self, manager=None):
        return (manager or self.manager).assert_held('S', self.state['lease_id'])

    def release(self, manager=None):
        return (manager or self.manager).release('S', self.state['lease_id'])

    def not_valid_release(self, manager):
        try:
            self.assertFalse(self.release(manager)['evidence_valid'])
        except common.ProofError:
            pass
        self.assertEqual(manager.state.read_bytes(), self.original)

    def child(self, action, now, *, pause=False):
        # Explicit empty environment, isolated interpreter, no sockets/DNS/COM.
        program = '''
import socket, sys
sys.dont_write_bytecode = True
def blocked(*args, **kwargs): raise AssertionError('offline boundary')
socket.socket.connect = socket.socket.connect_ex = socket.socket.bind = blocked
socket.getaddrinfo = blocked
sys.path.insert(0, sys.argv[1])
from staging_lease import LeaseManager
from proof_common import ProofError
def health():
    if sys.argv[6] == 'pause':
        print('PROBING', flush=True)
        assert sys.stdin.readline().strip() == 'continue'
    return 'ec3e9d07'
m = LeaseManager(sys.argv[2], health=health, now=lambda: float(sys.argv[4]))
try:
    result = m.assert_held('S', sys.argv[3]) if sys.argv[5] == 'assert' else m.release('S', sys.argv[3])
    print('INVALID' if result.get('evidence_valid') is False else 'VALID', flush=True)
except ProofError:
    print('REJECTED', flush=True)
'''
        return subprocess.Popen([sys.executable, '-I', '-B', '-c', program,
            str(Path(staging_lease.__file__).parent), str(self.root), self.state['lease_id'],
            str(now), action, 'pause' if pause else 'run'], env={},
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

    def test_fresh_manager_authorization_rejects_rollback(self):
        self.clock[0] = 150
        self.held()
        self.clock[0] = 149
        with self.assertRaises(common.ProofError): self.held(self.fresh())
        self.assertFalse(common.read_json(self.receipt)['evidence_valid'])
        self.assertEqual(self.manager.state.read_bytes(), self.original)

    def test_fresh_manager_release_cannot_accept_rollback(self):
        self.clock[0] = 150
        self.held()
        self.clock[0] = 149
        self.not_valid_release(self.fresh())
        self.assertFalse(common.read_json(self.receipt)['evidence_valid'])

    def test_separate_process_observation_blocks_parent_rollback(self):
        child = self.child('assert', 150)
        output, error = child.communicate(timeout=20)
        self.assertEqual((child.returncode, output.strip(), error), (0, 'VALID', ''))
        self.clock[0] = 149
        with self.assertRaises(common.ProofError): self.held(self.fresh())

    def test_parent_observation_blocks_separate_process_release(self):
        self.clock[0] = 150
        self.held()
        child = self.child('release', 149)
        output, error = child.communicate(timeout=20)
        self.assertEqual((child.returncode, error), (0, ''))
        self.assertIn(output.strip(), ('REJECTED', 'INVALID'))
        self.assertEqual(self.manager.state.read_bytes(), self.original)

    def test_process_probe_serializes_observation_and_first_invalidation(self):
        child = self.child('assert', 150, pause=True)
        try:
            self.assertEqual(child.stdout.readline().strip(), 'PROBING')
            self.clock[0] = 149
            with self.assertRaises(common.ProofError): self.held(self.fresh())
            output, error = child.communicate('continue\n', timeout=20)
            self.assertEqual((child.returncode, output.strip(), error), (0, 'VALID', ''))
            with self.assertRaises(common.ProofError): self.held(self.fresh())
            first = self.receipt.read_bytes()
            self.clock[0] = 160
            with self.assertRaises(common.ProofError): self.held(self.fresh())
            self.assertEqual(self.receipt.read_bytes(), first)
        finally:
            if child.poll() is None:
                child.kill()
                child.communicate()

    def test_authorization_drift_is_terminal_despite_repeated_healthy_recovery(self):
        self.version[0] = '12345678'
        with self.assertRaises(common.ProofError): self.held()
        self.assertTrue(self.receipt.exists(), 'drift must immediately persist invalidation')
        first = self.receipt.read_bytes()
        self.assertEqual(common.read_json(self.receipt)['version_after'], '12345678')
        for version in (VERSION, '87654321', VERSION):
            self.version[0] = version
            self.clock[0] += 1
            with self.assertRaises(common.ProofError): self.held(self.fresh())
            self.not_valid_release(self.fresh())
            self.assertEqual(self.receipt.read_bytes(), first)

    def test_interrupted_release_receipt_cannot_mask_first_observed_invalidation(self):
        # A process can stop between publishing a valid receipt and unlinking
        # the lease. Only a prior INVALID receipt may freeze the first cause.
        common.atomic_json(self.receipt, self.state | {'evidence_valid': True})
        self.version[0] = '12345678'
        with self.assertRaises(common.ProofError): self.held()
        self.assertFalse(common.read_json(self.receipt)['evidence_valid'])
        first = self.receipt.read_bytes()
        self.version[0] = VERSION
        self.not_valid_release(self.fresh())
        self.assertEqual(self.receipt.read_bytes(), first)

    def test_failed_release_does_not_return_interrupted_valid_receipt(self):
        common.atomic_json(self.receipt, self.state | {'evidence_valid': True})
        def failed_health():
            raise common.ProofError('Offline unhealthy response')
        self.manager.health = failed_health
        with self.assertRaises(common.ProofError): self.release()
        self.assertEqual(self.manager.state.read_bytes(), self.original)

    def test_expiry_and_rollback_invalidate_before_any_health(self):
        for failure in ('expiry', 'rollback'):
            with self.subTest(failure=failure), tempfile.TemporaryDirectory() as root:
                clock = [100]
                manager = staging_lease.LeaseManager(root, now=lambda: clock[0], health=lambda: VERSION)
                state = manager.acquire('S', 'offline', 100 / 60)
                clock[0] = 150
                manager.assert_held('S', state['lease_id'], check_health=False)
                clock[0] = 200 if failure == 'expiry' else 149
                def no_health(): self.fail('terminal guard must run before health')
                manager.health = no_health
                with self.assertRaises(common.ProofError): manager.assert_held('S', state['lease_id'])
                receipt = Path(root) / 'lease-receipts' / (state['lease_id'] + '.json')
                self.assertTrue(receipt.exists())
                first = receipt.read_bytes()
                clock[0] = 160
                with self.assertRaises(common.ProofError): manager.assert_held('S', state['lease_id'])
                self.assertEqual(receipt.read_bytes(), first)

    def test_slow_authorization_expiry_or_rollback_persists_first_failure(self):
        for observed in (200, 99):
            with self.subTest(observed=observed), tempfile.TemporaryDirectory() as root:
                clock = [100]
                manager = staging_lease.LeaseManager(root, now=lambda: clock[0], health=lambda: VERSION)
                state = manager.acquire('S', 'offline', 100 / 60)
                def slow():
                    clock[0] = observed
                    return VERSION
                manager.health = slow
                original = manager.state.read_bytes()
                with self.assertRaises(common.ProofError): manager.assert_held('S', state['lease_id'])
                receipt = Path(root) / 'lease-receipts' / (state['lease_id'] + '.json')
                self.assertTrue(receipt.exists())
                self.assertFalse(common.read_json(receipt)['evidence_valid'])
                self.assertEqual(manager.state.read_bytes(), original)

    def test_observation_is_bound_to_lease_and_does_not_poison_next_owner(self):
        self.clock[0] = 150
        self.held()
        prepared_lease(self, self.release, self.manager, self.state)
        # Explicit synthetic controller disposition: archive the exact blocker,
        # retain its history, then test that old clock observations do not bind
        # a newly authorized owner. This is not production recovery automation.
        archive = self.root / 'controller-archive'
        archive.mkdir()
        common.atomic_json(archive / 'disposition.json', {'lease': self.state,
            'action': 'archive fixture handoff after inspected clean UNKNOWN', 'evidence_valid': False})
        self.manager.handoff.rename(archive / 'staging-finalization')
        self.clock[0] = 100
        replacement = self.fresh().acquire('K', 'new offline lease', 1)
        self.assertEqual(self.fresh().assert_held('K', replacement['lease_id']), replacement)

    def transport(self, outcomes):
        calls = []
        class Session:
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def get(self, url, **kwargs):
                calls.append(url)
                outcome = outcomes.pop(0)
                if callable(outcome): outcome = outcome()
                if isinstance(outcome, Exception): raise outcome
                return outcome
        self.calls = calls
        self.manager.health = None
        return patch('requests.Session', Session)

    def cancel(self):
        return self.manager.cancel_expired('ORC', self.state['lease_id'])

    def test_expired_cancel_retries_transport_and_removes_only_matching_lease(self):
        self.clock[0] = 200
        with self.transport([requests.ReadTimeout('offline'), Response()]), \
                patch.object(staging_lease, 'lock_root', return_value=self.root), \
                patch.object(staging_lease.time, 'sleep'):
            result = prepared_lease(self, self.cancel, self.manager, self.state, cancelled=True)
        self.assertEqual(len(self.calls), 2)
        self.assertTrue(result['cancelled'])
        self.assertFalse(result['evidence_valid'])
        self.assertIsNone(self.manager.status())

    def test_invalid_cancel_retries_without_overwriting_first_invalid_receipt(self):
        self.version[0] = '12345678'
        with self.assertRaises(common.ProofError): self.held()
        self.assertTrue(self.receipt.exists())
        first = self.receipt.read_bytes()
        self.clock[0] = 200
        with self.transport([requests.ReadTimeout('offline'), Response()]), \
                patch.object(staging_lease, 'lock_root', return_value=self.root), \
                patch.object(staging_lease.time, 'sleep'):
            self.assertTrue(prepared_lease(self, self.cancel, self.manager, self.state, cancelled=True)['cancelled'])
        self.assertEqual(len(self.calls), 2)
        self.assertEqual(self.receipt.read_bytes(), first)
        self.assertIsNone(self.manager.status())

    def test_cancel_retry_and_slow_success_recheck_owner_renewal_expiry_and_clock(self):
        for phase in ('retry', 'success'):
            for change in ('owner', 'lane', 'renewal', 'unexpired', 'rollback-expired'):
                with self.subTest(phase=phase, change=change), tempfile.TemporaryDirectory() as root:
                    self.root = Path(root)
                    self.clock[0] = 100
                    self.manager = self.fresh()
                    self.state = self.manager.acquire('S', 'offline', 100 / 60)
                    original = self.manager.state.read_bytes()
                    self.clock[0] = 250
                    expected = [original]
                    def changed_probe():
                        if change in ('owner', 'lane', 'renewal'):
                            update = {'owner': {'lease_id': 'replacement'}, 'lane': {'lane': 'K'},
                                      'renewal': {'expires_at': 500}}[change]
                            common.atomic_json(self.manager.state, self.state | update)
                            expected[0] = self.manager.state.read_bytes()
                        else:
                            self.clock[0] = 199 if change == 'unexpired' else 249
                        return requests.ReadTimeout('offline') if phase == 'retry' else Response()
                    with self.transport([changed_probe, Response()]), \
                            patch.object(staging_lease, 'lock_root', return_value=self.root), \
                            patch.object(staging_lease.time, 'sleep'):
                        with self.assertRaises(common.ProofError): self.cancel()
                    self.assertEqual(len(self.calls), 1)
                    self.assertEqual(self.manager.state.read_bytes(), expected[0])

    def test_fresh_manager_cannot_cancel_after_observed_expiry_rolls_back(self):
        self.clock[0] = 250
        with self.assertRaises(common.ProofError): self.held()
        self.clock[0] = 201
        self.manager = self.fresh()
        with self.assertRaises(common.ProofError): self.cancel()
        self.assertEqual(self.manager.state.read_bytes(), self.original)

    def test_cancellation_does_not_retry_unexpected_or_nontransport_failures(self):
        errors = (RuntimeError('offline'), ValueError('offline'),
                  requests.exceptions.SSLError('offline'), common.ProofError('offline'))
        self.clock[0] = 200
        for error in errors:
            with self.subTest(error=type(error).__name__):
                with self.transport([error, Response()]), \
                        patch.object(staging_lease, 'lock_root', return_value=self.root), \
                        patch.object(staging_lease.time, 'sleep'):
                    with self.assertRaises(common.ProofError): self.cancel()
                self.assertEqual(len(self.calls), 1)
                self.assertEqual(self.manager.state.read_bytes(), self.original)


if __name__ == '__main__':
    unittest.main(verbosity=2)
