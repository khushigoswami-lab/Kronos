"""FIX4 independent safety assertions, real entrypoint and real filesystem I/O."""
import json
from contextlib import contextmanager
import re
from pathlib import Path
import subprocess
import sys
import threading
import unittest
from unittest.mock import patch

import deck_client
import proof_common as common
import staging_lease as lease
import staging_deck
import test_observation_publication as fixtures
from finalization_assertions import prepared_lease, prepared_entrypoint

A, Response = fixtures.A, fixtures.Response


class OperationCompletion(unittest.TestCase):
    setUp = fixtures.ObservationPublication.setUp
    fresh = fixtures.ObservationPublication.fresh
    release = fixtures.ObservationPublication.release
    entrypoint = fixtures.ObservationPublication.entrypoint

    def jump_after_last_observation(self):
        real = lease.atomic_json
        seen = []
        def write(path, value):
            real(path, value)
            if Path(path).parent.name == 'lease-observations':
                seen.append(path)
                if len(seen) == 2: self.clock[0] = 150
        return patch.object(lease, 'atomic_json', write)

    def valid_deck(self):
        path = self.root / 'deck/deck-receipt.json'
        return path.exists() and common.read_json(path).get('evidence_valid') is True

    def test_final_150_then_fresh_process_120_cannot_release(self):
        # The original adversary's final 150 must either be durable or rejected.
        with self.jump_after_last_observation():
            try: self.fresh().assert_held('S', self.state['lease_id'])
            except common.ProofError: pass
        self.assertEqual(self.clock[0], 150)
        program = '''
import sys, socket
def blocked(*a, **k): raise AssertionError('offline')
socket.socket.connect = socket.socket.connect_ex = socket.socket.bind = socket.getaddrinfo = blocked
sys.path.insert(0, sys.argv[1])
from staging_lease import LeaseManager
from proof_common import ProofError
m = LeaseManager(sys.argv[2], health=lambda: 'ec3e9d07', now=lambda: 120)
try: print('VALID' if m.release('S', sys.argv[3]).get('evidence_valid') else 'INVALID')
except ProofError: print('REJECTED')
'''
        child = subprocess.run([sys.executable, '-I', '-B', '-c', program,
            str(Path(lease.__file__).parent), str(self.manager.root), self.state['lease_id']],
            env={}, capture_output=True, text=True, timeout=20)
        self.assertEqual((child.returncode, child.stderr), (0, ''))
        self.assertIn(child.stdout.strip(), ('INVALID', 'REJECTED'))
        self.assertTrue(self.manager.state.exists())

    def test_exact_final_floor_survives_all_writer_views_and_process_exit(self):
        from offline_doubles import close_clock_witnesses
        close_clock_witnesses(self.manager.root)
        program = '''
import sys,socket,json
def blocked(*a,**k): raise AssertionError('offline')
socket.socket.connect=socket.socket.connect_ex=socket.socket.bind=socket.getaddrinfo=blocked
sys.path.insert(0,sys.argv[1])
import staging_lease as lease
from proof_common import ProofError,read_json
from pathlib import Path
clock=[100]
m=lease.LeaseManager(sys.argv[2],health=lambda:'ec3e9d07',now=lambda:clock[0])
real=lease.atomic_json
count=[0]
def write(path,value):
 real(path,value)
 if Path(path).parent.name=='lease-observations':
  count[0]+=1
  if count[0]==2: clock[0]=150
lease.atomic_json=write
m.assert_held('S',sys.argv[3])
print(read_json(m.root/'lease-observations'/(sys.argv[3]+'.json'))['observed_at'])
'''
        writer = subprocess.run([sys.executable, '-I', '-B', '-c', program,
            str(Path(lease.__file__).parent), str(self.manager.root), self.state['lease_id']],
            env={}, capture_output=True, text=True, timeout=20)
        self.assertEqual((writer.returncode, writer.stdout.strip(), writer.stderr), (0, '100', ''))
        self.clock[0] = 149.999999999
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])
        self.assertFalse(common.read_json(self.manager._receipt_path(self.state))['evidence_valid'])

    def test_actual_entrypoint_final_150_then_120_invalidates(self):
        real = deck_client.DeckClient.request
        def request(client, method, path, **kwargs):
            if path == '/api/ppt/auto-generate':
                with self.jump_after_last_observation():
                    response = real(client, method, path, **kwargs)
                self.clock[0] = 120
                return response
            return real(client, method, path, **kwargs)
        stopped = False
        with patch.object(deck_client.DeckClient, 'request', request):
            try: self.entrypoint([A, A])
            except common.ProofError: stopped = True
        self.assertTrue(stopped)
        self.assertFalse(self.valid_deck())

    def cleanup(self, failure=False):
        real = Path.unlink
        fired = []
        def unlink(path, *args, **kwargs):
            result = real(path, *args, **kwargs)
            if path.name.startswith('.download-') and path.suffix == '.zip':
                fired.append(True)
                if failure: raise OSError('synthetic archive cleanup failure')
                self.clock[0] = 161
            return result
        stopped = False
        with patch.object(Path, 'unlink', unlink):
            try: self.entrypoint([A, A])
            except (common.ProofError, OSError): stopped = True
        self.assertTrue(fired)
        self.assertTrue(stopped)
        self.assertFalse(self.valid_deck())
        self.assertTrue((self.root / 'deck/INVALID.json').exists())

    def test_archive_unlink_after_expiry_invalidates(self):
        self.cleanup()

    def test_archive_unlink_oserror_invalidates(self):
        self.cleanup(failure=True)

    def competing_owner(self):
        released = None
        try: released = self.release()
        except common.ProofError: pass
        self.assertFalse(released and released.get('evidence_valid'))
        with self.assertRaises(common.ProofError):
            self.fresh().acquire('K', 'synthetic competing owner', 1)

    def test_release_and_reacquire_cannot_overtake_dispatch(self):
        real = deck_client.DeckClient.request
        fired = []
        def request(client, method, path, **kwargs):
            if path == '/api/ppt/auto-generate':
                guard = client.guard
                def race():
                    result = guard()
                    fired.append(True)
                    self.competing_owner()
                    return result
                with patch.object(client, 'guard', race):
                    return real(client, method, path, **kwargs)
            return real(client, method, path, **kwargs)
        with patch.object(deck_client.DeckClient, 'request', request):
            prepared_entrypoint(self, [A, A])
        self.assertTrue(fired)
        self.assertEqual(sum(url.endswith('/auto-generate') for _, url in self.calls), 1)
        self.assertEqual(self.manager.status()['lease_id'], self.state['lease_id'])

    def test_release_cannot_overtake_generation_response_processing(self):
        real = Response.json
        fired = []
        def body(response):
            if isinstance(response.data, dict) and response.data.get('jobId') == 'job-fixture' and 'status' not in response.data:
                fired.append(True)
                self.competing_owner()
            return real(response)
        with patch.object(Response, 'json', body): prepared_entrypoint(self, [A, A])
        self.assertEqual(fired, [True])
        self.assertFalse(self.valid_deck())

    def concurrent_attempt(self, process=False):
        if process:
            program = '''
import sys,socket
def blocked(*a,**k): raise AssertionError('offline')
socket.socket.connect=socket.socket.connect_ex=socket.socket.bind=socket.getaddrinfo=blocked
sys.path.insert(0,sys.argv[1])
from staging_lease import LeaseManager
from proof_common import ProofError
m=LeaseManager(sys.argv[2],health=lambda:'ec3e9d07',now=lambda:200)
for action in ('release','cancel','acquire'):
 try:
  r=m.release('S',sys.argv[3]) if action=='release' else m.cancel_expired('ORC',sys.argv[3]) if action=='cancel' else m.acquire('K','offline',1)
  print('UNSAFE')
 except ProofError: print('BLOCKED')
'''
            child = subprocess.run([sys.executable, '-I', '-B', '-c', program,
                str(Path(lease.__file__).parent), str(self.manager.root), self.state['lease_id']],
                env={}, capture_output=True, text=True, timeout=20)
            self.assertEqual((child.returncode, child.stdout.strip(), child.stderr),
                             (0, 'BLOCKED\nBLOCKED\nBLOCKED', ''))
        else:
            errors = []
            def attempt():
                try:
                    self.competing_owner()
                    with self.assertRaises(common.ProofError):
                        self.fresh().cancel_expired('ORC', self.state['lease_id'])
                except BaseException as error: errors.append(error)
            thread = threading.Thread(target=attempt)
            thread.start()
            thread.join(10)
            self.assertFalse(thread.is_alive(), 'callback must not deadlock on the control mutex')
            if errors: raise errors[0]

    def entrypoint_races(self, process):
        real_request, real_json = deck_client.DeckClient.request, Response.json
        boundaries = []
        def request(client, method, path, **kwargs):
            if path == '/api/ppt/auto-generate':
                guard = client.guard
                def after_guard():
                    result = guard()
                    boundaries.append('dispatch')
                    self.concurrent_attempt(process)
                    return result
                with patch.object(client, 'guard', after_guard):
                    return real_request(client, method, path, **kwargs)
            return real_request(client, method, path, **kwargs)
        def body(response):
            if response.data and response.data.get('jobId') == 'job-fixture' and 'status' not in response.data:
                boundaries.append('response')
                self.concurrent_attempt(process)
            return real_json(response)
        with patch.object(deck_client.DeckClient, 'request', request), patch.object(Response, 'json', body):
            prepared_entrypoint(self, [A, A])
        self.assertEqual(boundaries, ['dispatch', 'response'])
        self.assertFalse(self.valid_deck())

    def test_actual_entrypoint_thread_dispatch_and_response_races(self):
        self.entrypoint_races(False)

    def test_actual_entrypoint_process_dispatch_and_response_races(self):
        self.entrypoint_races(True)

    def test_abandoned_reservation_blocks_expired_cancel_reacquire_and_replay(self):
        operation = self.manager.reserve_operation('S', self.state['lease_id'])
        self.clock[0] = 200
        self.concurrent_attempt(True)
        with self.assertRaises(common.ProofError): self.entrypoint([A, A], 'replay')
        self.assertFalse(self.calls)
        self.assertEqual(common.read_json(self.manager._operation_path(self.state) / 'operation.json'), operation)

    def test_partial_reservation_publication_blocks_release_and_replay(self):
        real = lease.atomic_json
        def fail(path, value):
            if Path(path).name == 'operation.json':
                raise OSError('synthetic publication crash')
            return real(path, value)
        with patch.object(lease, 'atomic_json', fail):
            with self.assertRaises(OSError): self.entrypoint([A, A])
        self.concurrent_attempt(True)
        with self.assertRaises(common.ProofError): self.entrypoint([A, A], 'replay')
        self.assertFalse(self.calls)

    def test_complete_record_cannot_release_while_completion_still_processing(self):
        real = lease.atomic_json
        fired = []
        def publish(path, value):
            real(path, value)
            if Path(path).name == 'operation.json' and value.get('status') == 'FINALIZING':
                fired.append(True)
                self.concurrent_attempt(True)
        with patch.object(lease, 'atomic_json', publish): prepared_entrypoint(self, [A, A])
        self.assertEqual(fired, [True])
        with self.assertRaises(common.ProofError): self.release()

    def final_guard_race(self, mode):
        real = staging_deck.operation_lock
        fired, violations = [], []
        stopped = None
        @contextmanager
        def observed(path, **kwargs):
            final = kwargs['completion_guard']
            def complete():
                # The file mutex is gone; durable FINALIZING must block release
                # even if the kernel reservation is recreated after death.
                self.assertFalse(self.manager.guard.exists())
                record = common.read_json(self.manager._operation_path(self.state) / 'operation.json')
                self.assertEqual(record['status'], 'FINALIZING')
                fired.append(mode)
                try:
                    if mode == 'same-thread':
                        self.competing_owner()
                    else:
                        self.concurrent_attempt(mode == 'process')
                except AssertionError as error:
                    # Assert outside the entrypoint, whose failure cleanup can
                    # otherwise mask the unsafe release with an owner mismatch.
                    violations.append(str(error))
                final()
            kwargs['completion_guard'] = complete
            with real(path, **kwargs):
                yield
        with patch.object(staging_deck, 'operation_lock', observed):
            try:
                self.entrypoint([A, A])
            except common.ProofError as error:
                stopped = error
        self.assertEqual(fired, [mode])
        self.assertFalse(violations, 'release overtook the final completion guard: ' + repr(violations))
        self.assertIsInstance(stopped, common.ReconciliationRequired)
        self.assertFalse(self.valid_deck())
        self.assertEqual(common.read_json(self.root / 'deck/deck-receipt.json')['acceptance_status'], 'UNKNOWN')
        with self.assertRaises(common.ProofError): self.release()

    def test_final_guard_same_thread_release_cannot_overtake_complete_record(self):
        self.final_guard_race('same-thread')

    def test_final_guard_thread_release_cannot_overtake_complete_record(self):
        self.final_guard_race('thread')

    def test_final_guard_process_release_cannot_overtake_complete_record(self):
        self.final_guard_race('process')

    def test_operation_complete_cannot_replay_with_fresh_output(self):
        prepared_entrypoint(self, [A, A])
        before = len(self.calls)
        with self.assertRaises(common.ProofError): self.entrypoint([A, A], 'replay')
        self.assertEqual(len(self.calls), before)
        self.assertFalse(self.valid_deck())

    def assert_failed_evidence(self):
        self.assertFalse(self.valid_deck())
        self.assertTrue((self.root / 'deck/INVALID.json').exists())
        with self.assertRaises(common.ProofError): self.release()

    def test_receipt_publication_failure_after_replace_invalidates(self):
        real = deck_client.atomic_json
        def publish(path, value):
            real(path, value)
            if Path(path).name == 'deck-receipt.json': raise OSError('synthetic after replace')
        with patch.object(deck_client, 'atomic_json', publish):
            with self.assertRaises(OSError): self.entrypoint([A, A])
        self.assert_failed_evidence()

    def test_invalid_marker_publication_failure_still_removes_valid_receipt(self):
        real = common.atomic_json
        def publish(path, value):
            if Path(path).name == 'INVALID.json': raise OSError('synthetic invalid marker refusal')
            return real(path, value)
        real_close = deck_client.DeckClient.close
        def close(client):
            real_close(client)
            raise OSError('synthetic session close failure')
        with patch.object(common, 'atomic_json', publish), patch.object(deck_client.DeckClient, 'close', close):
            with self.assertRaises(common.ProofError): self.entrypoint([A, A])
        self.assertFalse(self.valid_deck())
        with self.assertRaises(common.ProofError): self.release()

    def test_session_close_after_expiry_invalidates(self):
        real = deck_client.DeckClient.close
        def close(client):
            real(client)
            self.clock[0] = 161
        with patch.object(deck_client.DeckClient, 'close', close):
            with self.assertRaises(common.ProofError): self.entrypoint([A, A])
        self.assert_failed_evidence()

    def test_generation_lock_cleanup_exception_invalidates(self):
        real = Path.unlink
        def unlink(path, *args, **kwargs):
            result = real(path, *args, **kwargs)
            if path.name == 'staging-generation.lock': raise OSError('synthetic lock cleanup failure')
            return result
        with patch.object(Path, 'unlink', unlink):
            with self.assertRaises(OSError): self.entrypoint([A, A])
        self.assert_failed_evidence()

    def test_generation_lock_cleanup_after_expiry_invalidates(self):
        real = Path.unlink
        def unlink(path, *args, **kwargs):
            result = real(path, *args, **kwargs)
            if path.name == 'staging-generation.lock': self.clock[0] = 161
            return result
        with patch.object(Path, 'unlink', unlink):
            with self.assertRaises(common.ProofError): self.entrypoint([A, A])
        self.assert_failed_evidence()

    def test_final_completion_cleanup_after_expiry_invalidates_before_release(self):
        real = staging_deck.operation_lock
        @contextmanager
        def delayed(path, **kwargs):
            with real(path, **kwargs):
                yield
                self.clock[0] = 161
        with patch.object(staging_deck, 'operation_lock', delayed):
            with self.assertRaises(common.ProofError): self.entrypoint([A, A])
        self.assert_failed_evidence()

    def test_completion_control_mutex_cleanup_exception_invalidates(self):
        real_write, real_unlink = lease.atomic_json, Path.unlink
        committed, fired = [], []
        def write(path, value):
            real_write(path, value)
            if Path(path).name == 'operation.json' and value.get('status') == 'FINALIZING': committed.append(True)
        def unlink(path, *args, **kwargs):
            result = real_unlink(path, *args, **kwargs)
            if committed and path == self.manager.guard and not fired:
                fired.append(True)
                raise OSError('synthetic final control mutex cleanup')
            return result
        with patch.object(lease, 'atomic_json', write), patch.object(Path, 'unlink', unlink):
            with self.assertRaises(OSError): self.entrypoint([A, A])
        self.assertEqual(fired, [True])
        self.assert_failed_evidence()

    def test_failed_status_publication_cannot_leave_complete_operation_releasable(self):
        real = lease.atomic_json
        def write(path, value):
            if Path(path).name == 'operation.json' and value.get('status') == 'FAILED':
                raise OSError('synthetic failure diagnostic refusal')
            real(path, value)
            if Path(path).name == 'operation.json' and value.get('status') == 'FINALIZING':
                raise OSError('synthetic completion finally exception')
        with patch.object(lease, 'atomic_json', write):
            with self.assertRaises(OSError): self.entrypoint([A, A])
        self.assert_failed_evidence()
        self.assertTrue((self.manager._operation_path(self.state) / 'FAILED').is_dir())


class DualClock(unittest.TestCase):
    def setUp(self):
        from offline_doubles import fixture_tempfile as tempfile
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        from offline_doubles import close_clock_witnesses
        self.addCleanup(close_clock_witnesses, self.root)
        self.wall, self.elapsed, self.boot = [100.0], [0], ['synthetic-boot']
        self.manager = self.fresh()
        self.state = self.manager.acquire('S', 'dual clock fixture', 1)

    def fresh(self):
        return lease.LeaseManager(self.root, health=lambda: A, now=lambda: self.wall[0],
            clock=lambda: {'boot_id': self.boot[0], 'ticks_ns': self.elapsed[0]})

    def test_elapsed_expiry_rejects_frozen_wall(self):
        self.elapsed[0] = 60_000_000_000
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])
        self.assertTrue(self.manager.state.exists())

    def test_elapsed_rollback_rejects_forward_wall(self):
        self.wall[0], self.elapsed[0] = 110, 10_000_000_000
        self.fresh().assert_held('S', self.state['lease_id'])
        self.wall[0], self.elapsed[0] = 111, 9_000_000_000
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])

    def test_boot_change_rejects_same_wall(self):
        self.boot[0] = 'replacement-boot'
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])

    def test_exact_subsecond_rollback_has_no_tolerance(self):
        self.wall[0] = 99.999999999
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])

    def test_forward_jump_at_committed_sample_remains_valid(self):
        self.wall[0] = 150
        self.fresh().assert_held('S', self.state['lease_id'])
        prepared_lease(self, lambda: self.fresh().release('S', self.state['lease_id']), self.manager, self.state)

    def test_final_150_is_bound_by_independent_elapsed_in_fresh_process(self):
        real = lease.atomic_json
        seen = []
        def delayed(path, value):
            real(path, value)
            if Path(path).parent.name == 'lease-observations':
                seen.append(True)
                if len(seen) == 2:
                    self.wall[0], self.elapsed[0] = 150, 50_000_000_000
        with patch.object(lease, 'atomic_json', delayed):
            self.fresh().assert_held('S', self.state['lease_id'])
        durable = common.read_json(self.root / 'lease-observations' / (self.state['lease_id'] + '.json'))
        self.assertEqual(durable['observed_at'], 100)
        program = '''
import sys,socket
def blocked(*a,**k): raise AssertionError('offline')
socket.socket.connect=socket.socket.connect_ex=socket.socket.bind=socket.getaddrinfo=blocked
sys.path.insert(0,sys.argv[1])
from staging_lease import LeaseManager
from proof_common import ProofError
m=LeaseManager(sys.argv[2],health=lambda:'ec3e9d07',now=lambda:120,clock=lambda:{'boot_id':'synthetic-boot','ticks_ns':50_000_000_000})
try: print('VALID' if m.release('S',sys.argv[3]).get('evidence_valid') else 'INVALID')
except ProofError: print('REJECTED')
'''
        child = subprocess.run([sys.executable, '-I', '-B', '-c', program,
            str(Path(lease.__file__).parent), str(self.root), self.state['lease_id']],
            env={}, capture_output=True, text=True, timeout=20)
        self.assertEqual((child.returncode, child.stderr), (0, ''))
        self.assertIn(child.stdout.strip(), ('REJECTED', 'INVALID'))
        self.assertTrue(self.manager.state.exists())

    def test_real_platform_birth_and_ticks_are_shared_by_processes(self):
        before = common.boot_clock()
        program = "import sys,json; sys.path.insert(0,sys.argv[1]); from proof_common import boot_clock; print(json.dumps(boot_clock()))"
        child = subprocess.run([sys.executable, '-I', '-B', '-c', program, str(Path(lease.__file__).parent)],
            env={}, capture_output=True, text=True, timeout=20)
        after = common.boot_clock()
        self.assertEqual((child.returncode, child.stderr), (0, ''))
        middle = json.loads(child.stdout)
        self.assertEqual(before['boot_id'], middle['boot_id'])
        self.assertEqual(after['boot_id'], middle['boot_id'])
        self.assertLessEqual(before['ticks_ns'], middle['ticks_ns'])
        self.assertLessEqual(middle['ticks_ns'], after['ticks_ns'])

    def test_real_platform_default_clock_acquire_assert_release(self):
        manager = lease.LeaseManager(self.root / 'platform', health=lambda: A)
        state = manager.acquire('S', 'real local clock offline health', 1)
        manager.assert_held('S', state['lease_id'])
        prepared_lease(self, lambda: manager.release('S', state['lease_id']), manager, state)

    def test_memory_publication_delay_is_checked_by_independent_clock(self):
        real = common.ClockWitness.remember
        def remember(witness, wall):
            real(witness, wall)
            self.elapsed[0] = 60_000_000_000
        with patch.object(common.ClockWitness, 'remember', remember):
            with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])
        self.assertTrue(self.manager.state.exists())
        self.assertFalse(common.read_json(self.manager._receipt_path(self.state))['evidence_valid'])

    def test_final_subsecond_rollback_is_exact_despite_wide_clock_bracket(self):
        # Removing the exact witness and retaining only an elapsed bracket loses
        # this observation, even though the raw rollback is representable.
        real = lease.atomic_json
        seen = []
        def delayed(path, value):
            real(path, value)
            if Path(path).parent.name == 'lease-observations':
                seen.append(True)
                if len(seen) == 2:
                    self.wall[0], self.elapsed[0] = 150.0, 50_000_000_000
        with patch.object(lease, 'atomic_json', delayed): self.fresh().assert_held('S', self.state['lease_id'])
        self.wall[0] = 149.999999999
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])

    def test_boot_change_during_sample_remains_invalid_after_clock_recovers(self):
        manager = self.fresh()
        calls = []
        def clock():
            calls.append(True)
            return {'boot_id': 'other' if len(calls) == 2 else self.boot[0], 'ticks_ns': 0}
        manager.clock = clock
        with self.assertRaises(common.ProofError): manager.assert_held('S', self.state['lease_id'])
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])

    def test_missing_shared_witness_is_not_recreated_for_existing_lease(self):
        from offline_doubles import close_clock_witnesses
        close_clock_witnesses(self.root)
        path = self.root / 'lease-clock-floor' / (self.state['lease_id'] + '.bin')
        path.unlink()
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])
        self.assertFalse(path.exists())
        self.assertTrue(self.manager.state.exists())

    def test_witness_initial_fsync_delays_are_inside_clock_authorization(self):
        real_init, real_fsync = common.ClockWitness.__init__, common.os.fsync
        for wall in (99, 161):
            with self.subTest(wall=wall):
                root = self.root / ('init-' + str(wall))
                self.wall[0] = 100
                def initialize(witness, *args, **kwargs):
                    def fsync(fd):
                        real_fsync(fd)
                        self.wall[0] = wall
                    with patch.object(common.os, 'fsync', fsync):
                        real_init(witness, *args, **kwargs)
                manager = lease.LeaseManager(root, health=lambda: A, now=lambda: self.wall[0],
                    clock=lambda: {'boot_id': 'synthetic-boot', 'ticks_ns': 0})
                with patch.object(common.ClockWitness, '__init__', initialize):
                    with self.assertRaises(common.ProofError): manager.acquire('S', 'init clock delay', 1)

    def test_witness_binding_and_pin_failure_prevent_authorization(self):
        from offline_doubles import close_clock_witnesses
        close_clock_witnesses(self.root)
        path = self.root / 'lease-clock-floor' / (self.state['lease_id'] + '.bin')
        with path.open('r+b') as stream:
            stream.seek(8)
            stream.write(b'corrupt!')
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])
        real = common.ctypes.WinDLL
        class Proxy:
            def __init__(self, dll):
                self.dll = dll
                from unittest.mock import Mock
                self.VirtualLock = Mock(return_value=0)
            def __getattr__(self, name): return getattr(self.dll, name)
        def dll(name, *args, **kwargs):
            value = real(name, *args, **kwargs)
            return Proxy(value) if name == 'kernel32' else value
        manager = lease.LeaseManager(self.root / 'pin-failure', health=lambda: A)
        with patch.object(common.ctypes, 'WinDLL', dll):
            with self.assertRaises(common.ProofError): manager.acquire('S', 'pin failure', 1)
        self.assertIsNone(manager.status())


class BlockingCompletionIO(unittest.TestCase):
    @contextmanager
    def case(self):
        case = OperationCompletion(methodName='runTest')
        case.setUp()
        case.clock[0] = 150
        try: yield case
        finally: case.doCleanups()

    @contextmanager
    def instrument(self, case, calls, target=None, change=None):
        unlink, rename, replace = Path.unlink, Path.rename, common.os.replace
        def label(kind, path):
            raw = str(Path(path).relative_to(case.root)).replace('\\', '/')
            return kind + ':' + re.sub(r'[0-9a-f]{32}', '<id>', raw)
        def after(kind, path):
            calls.append(label(kind, path))
            if len(calls) - 1 == target:
                case.clock[0] = change
        def delete(path, *args, **kwargs):
            value = unlink(path, *args, **kwargs)
            after('unlink', path)
            return value
        def move(path, destination):
            value = rename(path, destination)
            after('rename', destination)
            return value
        def publish(source, destination):
            value = replace(source, destination)
            after('replace', destination)
            return value
        with patch.object(Path, 'unlink', delete), patch.object(Path, 'rename', move), patch.object(common.os, 'replace', publish):
            yield

    def test_discovered_real_io_first_and_last_destination_expiry_and_rollback(self):
        # Deleting a final temporary file, closing a generation lock, or replacing
        # an operation record must not fall outside the entrypoint's completion.
        with self.case() as case:
            inventory = []
            with self.instrument(case, inventory):
                with self.assertRaises(common.ReconciliationRequired): case.entrypoint([A, A])
        destinations = {}
        for index, destination in enumerate(inventory):
            destinations.setdefault(destination, []).append(index)
        trials = 0
        for destination, occurrences in destinations.items():
            for target in sorted({occurrences[0], occurrences[-1]}):
                for change in (149, 211):
                    with self.subTest(destination=destination, occurrence=target, change=change), self.case() as case:
                        calls = []
                        with self.instrument(case, calls, target, change):
                            with self.assertRaises(common.ProofError): case.entrypoint([A, A])
                        self.assertGreater(len(calls), target)
                        self.assertFalse(case.valid_deck())
                        self.assertEqual(case.manager.state.read_bytes(), case.original)
                        trials += 1
        print('FIX4_BLOCKING_IO ' + json.dumps({'destinations': destinations, 'trials': trials}, sort_keys=True))


if __name__ == '__main__': unittest.main(verbosity=2)
