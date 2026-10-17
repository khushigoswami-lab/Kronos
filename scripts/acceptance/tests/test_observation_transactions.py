"""FIX3: real entrypoint/clients/managers, durable contention, delayed fsyncs."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import deck_client
import proof_common as common
import staging_lease
import test_observation_publication as fixtures
from finalization_assertions import prepared_lease, prepared_entrypoint

A, B = fixtures.A, fixtures.B


class ObservationTransactions(unittest.TestCase):
    setUp = fixtures.ObservationPublication.setUp
    fresh = fixtures.ObservationPublication.fresh
    release = fixtures.ObservationPublication.release
    entrypoint = fixtures.ObservationPublication.entrypoint
    assert_terminal = fixtures.ObservationPublication.assert_terminal

    def delay_observation(self, number, time):
        real = staging_lease.atomic_json
        seen = []
        def delayed(path, value):
            real(path, value)  # Includes real flush/fsync/replace.
            if Path(path).parent.name == 'lease-observations':
                seen.append(path)
                if len(seen) == number:
                    self.clock[0] = time
        return patch.object(staging_lease, 'atomic_json', delayed)

    def test_review_release_final_observation_fsync_crosses_expiry(self):
        self.clock[0] = 150
        with self.delay_observation(3, 161):
            with self.assertRaises(common.ProofError): self.release()
        self.assertIn('expired', self.assert_terminal()['invalidation_reason'])

    def test_review_release_final_observation_fsync_rolls_back(self):
        self.clock[0] = 150
        with self.delay_observation(3, 149):
            with self.assertRaises(common.ProofError): self.release()
        self.assertIn('backwards', self.assert_terminal()['invalidation_reason'])

    def test_review_actual_post_final_observation_fsync_crosses_expiry(self):
        real = deck_client.DeckClient.request
        def request(client, method, path, **kwargs):
            if path == '/api/ppt/auto-generate':
                self.clock[0] = 150
                with self.delay_observation(2, 161):
                    return real(client, method, path, **kwargs)
            return real(client, method, path, **kwargs)
        with patch.object(deck_client.DeckClient, 'request', request):
            with self.assertRaises(common.ProofError): self.entrypoint([A, A])
        self.assertFalse(any(url.endswith('/auto-generate') for _, url in self.calls))
        self.assert_terminal()

    def test_review_cancel_final_observation_fsync_rolls_back_to_active(self):
        self.clock[0] = 200
        # cancellation has an additional check after its separate receipt.
        with self.delay_observation(4, 159):
            with self.assertRaises(common.ProofError):
                self.fresh().cancel_expired('ORC', self.state['lease_id'])
        self.assertEqual(self.manager.state.read_bytes(), self.original)
        self.assertFalse(common.read_json(self.receipt)['evidence_valid'])

    def contended_entrypoint(self, versions):
        real = staging_lease.LeaseManager.observe_health
        observed = []
        def observe(manager, lane, lease_id, version, **kwargs):
            observed.append(version)
            if version != B:
                return real(manager, lane, lease_id, version, **kwargs)
            ready, done = threading.Event(), threading.Event()
            errors = []
            def holder():
                try:
                    with common.exclusive_lock(manager.guard):
                        ready.set()
                        if not done.wait(5): raise AssertionError('holder timeout')
                except BaseException as error:
                    errors.append(error)
                    ready.set()
            thread = threading.Thread(target=holder)
            thread.start()
            try:
                self.assertTrue(ready.wait(5))
                self.assertFalse(errors)
                return real(manager, lane, lease_id, version, **kwargs)
            finally:
                done.set()
                thread.join(5)
                self.assertFalse(thread.is_alive())
                self.assertFalse(errors)
        with patch.object(staging_lease.LeaseManager, 'observe_health', observe):
            with self.assertRaises(common.ProofError): self.entrypoint(versions)
        self.assertIn(B, observed)
        # No manual resubmission of B. Only fresh A guards may consume the inbox.
        with self.assertRaises(common.ProofError):
            self.fresh().assert_held('S', self.state['lease_id'])
        first = self.assert_terminal()
        self.assertEqual(first['version_after'], B)
        posts = sum(url.endswith('/auto-generate') for _, url in self.calls)
        with self.assertRaises(common.ProofError): self.entrypoint([A, A], 'later-A')
        self.assertEqual(sum(url.endswith('/auto-generate') for _, url in self.calls), posts)
        return posts

    def test_review_contended_observed_b_before_post_is_permanent(self):
        self.assertEqual(self.contended_entrypoint([B, A]), 0)

    def test_review_contended_observed_b_after_download_is_permanent(self):
        self.assertEqual(self.contended_entrypoint([A, B]), 1)

    def test_pending_transaction_blocks_concurrent_release_then_commits_b(self):
        with self.manager.health_observation('S', self.state['lease_id']) as observe:
            results = []
            def release():
                try: results.append(self.release())
                except common.ProofError: results.append('rejected')
            thread = threading.Thread(target=release)
            thread.start()
            thread.join(5)
            self.assertFalse(thread.is_alive())
            self.assertEqual(results, ['rejected'])
            self.assertEqual(self.manager.state.read_bytes(), self.original)
            with self.assertRaises(common.ProofError): observe(B)
        self.assertEqual(self.assert_terminal()['version_after'], B)

    def test_pending_crashed_observer_blocks_fresh_process_and_cancellation(self):
        with self.manager.health_observation('S', self.state['lease_id']):
            pass  # Models cancellation/death with no response committed.
        self.clock[0] = 200
        with self.assertRaises(common.ProofError): self.fresh().cancel_expired('ORC', self.state['lease_id'])
        program = '''
import socket, sys
def blocked(*a, **k): raise AssertionError('offline boundary')
socket.socket.connect = socket.socket.connect_ex = socket.socket.bind = socket.getaddrinfo = blocked
sys.path.insert(0, sys.argv[1])
from staging_lease import LeaseManager
from proof_common import ProofError
m = LeaseManager(sys.argv[2], health=lambda: 'ec3e9d07', now=lambda: 120)
try: m.release('S', sys.argv[3]); print('UNSAFE')
except ProofError: print('REJECTED')
'''
        child = subprocess.run([sys.executable, '-I', '-B', '-c', program,
            str(Path(staging_lease.__file__).parent), str(self.manager.root), self.state['lease_id']],
            env={}, capture_output=True, text=True, timeout=20)
        self.assertEqual((child.returncode, child.stdout.strip(), child.stderr), (0, 'REJECTED', ''))
        self.assertEqual(self.manager.state.read_bytes(), self.original)

    def test_partial_reservation_fsync_crash_cannot_be_accepted(self):
        real = staging_lease.atomic_json
        def crash(path, value):
            if Path(path).name == 'observation.json':
                with patch.object(common.os, 'fsync', side_effect=OSError('offline crash')):
                    real(path, value)
            else: real(path, value)
        with patch.object(staging_lease, 'atomic_json', crash):
            with self.assertRaises(OSError):
                with self.manager.health_observation('S', self.state['lease_id']):
                    self.fail('transport must not start after failed reservation')
        for operation in (lambda: self.fresh().assert_held('S', self.state['lease_id']), self.release):
            with self.assertRaises(common.ProofError): operation()
        self.assertEqual(self.manager.state.read_bytes(), self.original)

    def test_partial_resolved_observation_keeps_pending_marker(self):
        with self.manager.health_observation('S', self.state['lease_id']) as observe:
            with patch.object(common.os, 'replace', side_effect=OSError('offline replace failure')):
                with self.assertRaises(OSError): observe(B)
        with self.assertRaises(common.ProofError): self.release()
        self.assertEqual(self.manager.state.read_bytes(), self.original)

    def test_response_close_cannot_drop_parsed_b_before_or_after_download(self):
        real_close = fixtures.Response.close
        for versions in ([B, A], [A, B]):
            with self.new_case() as case:
                def close(response):
                    if response.data and response.data.get('version') == B:
                        raise RuntimeError('offline close failure')
                    return real_close(response)
                with patch.object(fixtures.Response, 'close', close):
                    with self.assertRaises(RuntimeError): case.entrypoint(list(versions))
                self.assertEqual(case.assert_terminal()['version_after'], B)

    def test_release_during_client_response_cannot_overtake_late_b(self):
        real_json = fixtures.Response.json
        for versions in ([B, A], [A, B]):
            with self.new_case() as case:
                def read(response):
                    data = real_json(response)
                    if data and data.get('version') == B:
                        with self.assertRaises(common.ProofError): case.release()
                        self.assertEqual(case.manager.state.read_bytes(), case.original)
                    return data
                with patch.object(fixtures.Response, 'json', read):
                    with self.assertRaises(common.ProofError): case.entrypoint(list(versions))
                self.assertEqual(case.assert_terminal()['version_after'], B)

    def test_first_queued_failure_survives_competing_sha_and_owner_mismatch(self):
        with common.exclusive_lock(self.manager.guard):
            for version in (B, '87654321'):
                with self.assertRaises(common.ProofError):
                    self.fresh().observe_health('S', self.state['lease_id'], version)
            with self.assertRaises(common.ProofError):
                self.fresh().observe_health('K', self.state['lease_id'], B)
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])
        self.assertEqual(self.assert_terminal()['version_after'], B)

    def test_late_observation_cannot_poison_replacement_lease(self):
        with self.manager.health_observation('S', self.state['lease_id']) as observe:
            replacement = self.state | {'lane': 'K', 'lease_id': 'replacement-fixture'}
            common.atomic_json(self.manager.state, replacement)
            exact = self.manager.state.read_bytes()
            with self.assertRaises(common.ProofError): observe(B)
        self.assertEqual(self.fresh().assert_held('K', replacement['lease_id']), replacement)
        self.assertEqual(self.manager.state.read_bytes(), exact)
        self.assertFalse((self.manager.root / 'lease-receipts/replacement-fixture.json').exists())

    def test_callback_reentry_is_bounded_and_does_not_drop_b(self):
        calls = []
        def callback():
            calls.append('health')
            self.manager.observe_health('S', self.state['lease_id'], B)
            return A
        self.manager.health = callback
        with self.assertRaises(common.ProofError): self.manager.assert_held('S', self.state['lease_id'])
        self.assertEqual(calls, ['health'])
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])
        self.assertEqual(self.assert_terminal()['version_after'], B)

    def test_manager_probe_close_failure_cannot_drop_parsed_b(self):
        owner = self
        class Session:
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def get(self, url, **kwargs):
                response = fixtures.Response({'status': 'ok', 'db': 'connected', 'version': B})
                def close(): raise RuntimeError('offline close failure')
                response.close = close
                return response
        self.manager.health = None
        with patch.object(staging_lease, 'lock_root', return_value=self.manager.root), patch('requests.Session', Session):
            with self.assertRaises(RuntimeError): self.manager.assert_held('S', self.state['lease_id'])
        self.assertEqual(owner.assert_terminal()['version_after'], B)

    def test_malformed_client_health_leaves_pending_and_blocks_later_a(self):
        real = fixtures.Response.json
        def json_response(response):
            data = real(response)
            if data and data.get('version') == B:
                return data | {'version': None}
            return data
        with patch.object(fixtures.Response, 'json', json_response):
            with self.assertRaises(common.ProofError): self.entrypoint([B, A])
        with self.assertRaises(common.ProofError): self.entrypoint([A, A], 'later-A')
        with self.assertRaises(common.ProofError): self.release()
        self.assertEqual(self.manager.state.read_bytes(), self.original)
        self.assertFalse(any(url.endswith('/auto-generate') for _, url in self.calls))

    def test_unhealthy_client_response_still_permanently_records_b(self):
        real = fixtures.Response.json
        def unhealthy(response):
            data = real(response)
            return data | {'db': 'disconnected'} if data and data.get('version') == B else data
        with patch.object(fixtures.Response, 'json', unhealthy):
            with self.assertRaises(common.ProofError): self.entrypoint([B, A])
        self.assertEqual(self.assert_terminal()['version_after'], B)

    def test_completed_observer_cannot_be_replayed_to_erase_b(self):
        with self.manager.health_observation('S', self.state['lease_id']) as observe:
            with self.assertRaises(common.ProofError): observe(B)
            first = self.receipt.read_bytes()
            with self.assertRaises(common.ProofError): observe(A)
        self.assertEqual(self.assert_terminal()['version_after'], B)
        self.assertEqual(self.receipt.read_bytes(), first)

    def test_pending_earlier_slot_preserves_first_failure_order(self):
        with self.manager.health_observation('S', self.state['lease_id']) as observe:
            with common.exclusive_lock(self.manager.guard):
                for version in (B, '87654321'):
                    with self.assertRaises(common.ProofError):
                        self.fresh().observe_health('S', self.state['lease_id'], version)
            with self.assertRaises(common.ProofError): self.release()
            self.assertFalse(self.receipt.exists(), 'do not order a later failure ahead of a pending slot')
            with self.assertRaises(common.ProofError): observe(A)
        self.assertEqual(self.assert_terminal()['version_after'], B)

    def test_separate_process_b_survives_control_contention_without_resubmission(self):
        program = '''
import socket, sys
def blocked(*a, **k): raise AssertionError('offline boundary')
socket.socket.connect = socket.socket.connect_ex = socket.socket.bind = socket.getaddrinfo = blocked
sys.path.insert(0, sys.argv[1])
from staging_lease import LeaseManager
from proof_common import ProofError
m = LeaseManager(sys.argv[2], health=lambda: 'ec3e9d07', now=lambda: 120)
try: m.observe_health('S', sys.argv[3], '12345678'); print('UNSAFE')
except ProofError: print('QUEUED')
'''
        with common.exclusive_lock(self.manager.guard):
            child = subprocess.run([sys.executable, '-I', '-B', '-c', program,
                str(Path(staging_lease.__file__).parent), str(self.manager.root), self.state['lease_id']],
                env={}, capture_output=True, text=True, timeout=20)
            self.assertEqual((child.returncode, child.stdout.strip(), child.stderr), (0, 'QUEUED', ''))
        self.clock[0] = 120
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])
        self.assertEqual(self.assert_terminal()['version_after'], B)

    def test_capacity_bound_cannot_discard_b_then_permit_release(self):
        with patch.object(staging_lease, 'MAX_HEALTH_OBSERVATIONS', 2):
            self.manager.observe_health('S', self.state['lease_id'], A)
            with common.exclusive_lock(self.manager.guard):
                with self.assertRaises(common.ProofError):
                    self.fresh().observe_health('S', self.state['lease_id'], B)
            # Reaching the bound is itself permanently fail-closed; there is no
            # full-queue path that drops B and later permits A/valid release.
            with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])
            with self.assertRaises(common.ProofError): self.release()
            self.clock[0] = 200
            with self.assertRaises(common.ProofError): self.fresh().cancel_expired('ORC', self.state['lease_id'])
        self.assertEqual(self.manager.state.read_bytes(), self.original)

    def test_expired_cancel_consumes_b_and_keeps_first_failure(self):
        with self.manager.health_observation('S', self.state['lease_id']) as observe:
            with common.exclusive_lock(self.manager.guard):
                with self.assertRaises(common.ProofError): observe(B)
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])
        first = self.receipt.read_bytes()
        self.clock[0] = 200
        result = prepared_lease(self, lambda: self.fresh().cancel_expired('ORC', self.state['lease_id']),
                                self.manager, self.state, cancelled=True)
        self.assertTrue(result['cancelled'])
        self.assertFalse(result['evidence_valid'])
        self.assertEqual(self.receipt.read_bytes(), first)
        self.assertIsNone(self.manager.status())

    def test_lock_cleanup_expiry_and_rollback_cannot_authorize(self):
        real_unlink = Path.unlink
        for time in (161, 149):
            with self.new_case() as case:
                case.clock[0] = 150
                def unlink(path, *args, **kwargs):
                    result = real_unlink(path, *args, **kwargs)
                    if path == case.manager.guard: case.clock[0] = time
                    return result
                with patch.object(Path, 'unlink', unlink):
                    with self.assertRaises(common.ProofError): case.fresh().assert_held('S', case.state['lease_id'])
                case.assert_terminal()

    @contextlib.contextmanager
    def new_case(self):
        case = fixtures.ObservationPublication(methodName='runTest')
        case.setUp()
        try: yield case
        finally: case.doCleanups()

    def scenario(self, case, action):
        lane, lease = 'S', case.state['lease_id']
        if action == 'acquire':
            manager = staging_lease.LeaseManager(case.root / 'new-locks', health=lambda: A, now=lambda: case.clock[0])
            case.manager = manager
            return manager.acquire('S', 'offline matrix', 1)
        if action == 'assert': return case.fresh().assert_held(lane, lease)
        if action == 'observe': return case.fresh().observe_health(lane, lease, A)
        if action == 'release': return case.release()
        if action == 'cancel': return case.fresh().cancel_expired('ORC', lease)
        if action == 'entrypoint': return case.entrypoint([A, A])
        raise AssertionError(action)

    def test_all_atomic_destinations_and_fsyncs_reject_expiry_or_rollback(self):
        # Discover ALL writes on successful real paths, then delay each occurrence
        # independently. New observation or receipt writes automatically join the
        # matrix; no hand-maintained allowlist can exclude a destination.
        inventory = {}
        real_writer, real_fsync = common.atomic_json, common.os.fsync
        for action in ('acquire', 'assert', 'observe', 'release', 'cancel', 'entrypoint'):
            with self.new_case() as case:
                case.clock[0] = 200 if action == 'cancel' else 150
                writes = []
                def trace(path, value):
                    writes.append((Path(path).relative_to(case.root).as_posix(), value.get('pending')))
                    return real_writer(path, value)
                with patch.object(staging_lease, 'atomic_json', trace), patch.object(deck_client, 'atomic_json', trace):
                    if action in ('release', 'cancel', 'entrypoint'):
                        with self.assertRaises(common.ReconciliationRequired): self.scenario(case, action)
                    else:
                        self.scenario(case, action)
                self.assertTrue(writes)
                inventory[action] = writes
            for number, destination in enumerate(writes):
                changes = (149,) if action == 'cancel' else (149, 211)
                for clock in changes:
                    for boundary in ('fsync', 'atomic-return'):
                        with self.subTest(action=action, write=number, destination=destination, clock=clock, boundary=boundary), self.new_case() as case:
                            case.clock[0] = 200 if action == 'cancel' else 150
                            counter = [-1]
                            fired, posts = [], []
                            def inject():
                                if counter[0] == number and not fired:
                                    posts.append(sum(url.endswith('/auto-generate') for _, url in case.calls))
                                    case.clock[0] = clock
                                    fired.append(True)
                            def fsync(fd):
                                real_fsync(fd)
                                if boundary == 'fsync': inject()
                            def delayed(path, value):
                                counter[0] += 1
                                real_writer(path, value)
                                if boundary == 'atomic-return': inject()
                            with patch.object(staging_lease, 'atomic_json', delayed), \
                                    patch.object(deck_client, 'atomic_json', delayed), patch.object(common.os, 'fsync', fsync):
                                rejected = False
                                try:
                                    result = self.scenario(case, action)
                                    rejected = isinstance(result, dict) and result.get('evidence_valid') is False
                                except common.ProofError:
                                    rejected = True
                            self.assertTrue(fired, 'every discovered destination must be reached')
                            self.assertTrue(rejected, 'delayed publication must not authorize or remove')
                            if action != 'acquire':
                                self.assertEqual(case.manager.state.read_bytes(), case.original)
                            elif not case.manager.state.exists():
                                # Rejection before a new lease is published leaves
                                # the originally vacant state vacant; never invent
                                # a lease just to satisfy a retention assertion.
                                failures = list((case.manager.root / 'lease-receipts').glob('*.json'))
                                self.assertTrue(failures)
                                self.assertFalse(common.read_json(failures[0])['evidence_valid'])
                            self.assertEqual(sum(url.endswith('/auto-generate') for _, url in case.calls), posts[0])
                            receipt = case.root / 'deck/deck-receipt.json'
                            if receipt.exists(): self.assertFalse(common.read_json(receipt)['evidence_valid'])
        print('FIX3_BLOCKING_INVENTORY ' + json.dumps(inventory, sort_keys=True))


if __name__ == '__main__':
    unittest.main(verbosity=2)
