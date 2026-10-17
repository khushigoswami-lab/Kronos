"""FIX5 actual child death and release cleanup adversaries; synthetic roots only."""
from contextlib import contextmanager
import json
from pathlib import Path
import socket
import subprocess
import sys
import threading
import unittest
from unittest.mock import patch

sys.path[:0] = [str(Path(__file__).resolve().parents[1]), str(Path(__file__).resolve().parent)]
import proof_common as common
import staging_deck
import staging_lease as lease
import test_observation_publication as fixtures
A = fixtures.A


def child_entrypoint(root, boundary):
    """Run the actual entrypoint; only transport/credentials/clock are synthetic."""
    def offline(*a, **k): raise AssertionError('child offline boundary')
    socket.socket.connect = socket.socket.connect_ex = socket.getaddrinfo = offline
    def no_bind(*a, **k): raise OSError('child binding disabled')
    socket.socket.bind = no_bind
    case = fixtures.ObservationPublication()
    case.root, case.clock = Path(root), [100]
    case.health_reads, case.calls, case.client_versions = [], [], []
    case.manager = case.fresh()
    case.state = case.manager.status()
    case.original = case.manager.state.read_bytes()
    def stop(label):
        if label == boundary:
            print('BOUNDARY ' + label, flush=True)
            # The parent terminates this owned child and verifies actual exit.
            sys.stdin.readline()
            raise AssertionError('kill boundary resumed unexpectedly')
    real_write, real_operation, real_unlink = lease.atomic_json, staging_deck.operation_lock, Path.unlink
    def publish(path, value):
        if Path(path).name == 'operation.json' and value.get('status') in ('COMPLETE', 'FINALIZING'):
            stop('before-operation-publication')
        result = real_write(path, value)
        if Path(path).name == 'operation.json' and value.get('status') in ('COMPLETE', 'FINALIZING'):
            stop('after-operation-publication')
        return result
    def unlink(path, *a, **k):
        record = case.manager._operation_path(case.state) / 'operation.json'
        finalizing = record.exists() and common.read_json(record).get('status') in ('COMPLETE', 'FINALIZING')
        if path == case.manager.guard and finalizing:
            stop('before-control-cleanup')
        result = real_unlink(path, *a, **k)
        if path == case.manager.guard and finalizing:
            stop('after-control-cleanup')
        return result
    @contextmanager
    def operation(path, **kwargs):
        guard = kwargs['completion_guard']
        def finish():
            stop('before-final-guard')
            guard()
            stop('after-final-guard')
        kwargs['completion_guard'] = finish
        with real_operation(path, **kwargs): yield
        stop('after-operation-unlock')
    with patch.object(lease, 'atomic_json', publish), patch.object(Path, 'unlink', unlink), \
            patch.object(staging_deck, 'operation_lock', operation):
        # Fixture redirects stdout, so send handshake through original stdout.
        with patch.object(fixtures, 'redirect_stdout', lambda stream: __import__('contextlib').nullcontext()):
            case.entrypoint([A, A], cli=True)
        stop('after-entrypoint-return')
    raise AssertionError('requested finalization boundary was not reached')


class TerminalFinalization(unittest.TestCase):
    setUp = fixtures.ObservationPublication.setUp
    fresh = fixtures.ObservationPublication.fresh
    release = fixtures.ObservationPublication.release
    entrypoint = fixtures.ObservationPublication.entrypoint

    def assert_no_handoff(self):
        self.clock[0] = 200
        manager = self.fresh()
        try: result = manager.release('S', self.state['lease_id'])
        except common.ProofError: pass
        else: self.assertIsNot(result.get('evidence_valid'), True, 'fresh manager accepted interrupted finalization')
        with self.assertRaises(common.ProofError): manager.acquire('K', 'offline competing owner', 1)
        with self.assertRaises(common.ProofError): manager.cancel_expired('ORC', self.state['lease_id'])
        with self.assertRaises(common.ProofError): manager.reserve_operation('S', self.state['lease_id'])

    def kill_at(self, boundary):
        command = [sys.executable, '-I', '-B', str(Path(__file__)), '--child', str(self.root), boundary]
        child = subprocess.Popen(command, env={'SystemRoot': 'C:/Windows', 'TEMP': str(self.root), 'TMP': str(self.root)},
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        lines, error = [], []
        ready = threading.Event()
        def read():
            for line in child.stdout:
                lines.append(line.strip())
                if line.strip() == 'BOUNDARY ' + boundary:
                    ready.set()
                    return
        reader = threading.Thread(target=read, daemon=True)
        reader.start()
        try:
            self.assertTrue(ready.wait(15), 'actual child did not reach boundary: ' + repr(lines))
            self.assertIsNone(child.poll(), 'child must be alive at requested kill boundary')
            child.kill()
            output, stderr = child.communicate(timeout=15)
            self.assertIsNotNone(child.returncode)
            self.assertNotEqual(child.returncode, 0, 'process death must be real, not a mocked exception')
            self.assertEqual(stderr, '')
            print('FIX5_KILLED ' + json.dumps({'boundary': boundary, 'returncode': child.returncode}))
        finally:
            if child.poll() is None:
                child.kill()
                child.communicate(timeout=15)
            reader.join(2)
        self.clock[0] = 100
        try: result = self.release()
        except common.ProofError: result = None
        self.assertFalse(result and result.get('evidence_valid'), 'dead entrypoint became accepted COMPLETE')
        receipt = self.root / 'deck/deck-receipt.json'
        self.assertFalse(receipt.exists() and common.read_json(receipt).get('evidence_valid'), 'dead entrypoint left valid deck evidence')
        self.assert_no_handoff()

    def test_actual_entrypoint_death_before_final_guard_never_accepts_complete(self):
        self.kill_at('before-final-guard')

    def test_actual_entrypoint_death_at_every_operation_finalization_boundary(self):
        for boundary in ('before-operation-publication', 'after-operation-publication',
                         'before-control-cleanup', 'after-control-cleanup',
                         'after-final-guard', 'after-operation-unlock'):
            with self.subTest(boundary=boundary):
                case = TerminalFinalization(methodName='runTest')
                case.setUp()
                try: case.kill_at(boundary)
                finally: case.doCleanups()

    def test_release_state_unlink_expiry_never_leaves_pass_or_handoff(self):
        self.release_failure('state-unlink', 'expiry')

    def test_release_control_unlink_expiry_never_leaves_pass_or_handoff(self):
        self.release_failure('control-unlink', 'expiry')

    def test_release_receipt_replace_oserror_never_leaves_pass_or_handoff(self):
        self.release_failure('receipt-replace', 'oserror')

    def test_release_control_unlink_oserror_never_leaves_pass_or_handoff(self):
        self.release_failure('control-unlink', 'oserror')

    def test_release_receipt_and_both_unlinks_all_faults(self):
        for boundary in ('state-unlink', 'control-unlink', 'receipt-replace'):
            for failure in ('expiry', 'rollback', 'oserror'):
                with self.subTest(boundary=boundary, failure=failure):
                    case = TerminalFinalization(methodName='runTest')
                    case.setUp()
                    try: case.release_failure(boundary, failure)
                    finally: case.doCleanups()

    def test_release_publication_and_cleanup_faults_before_and_after_real_io(self):
        for boundary in ('state-unlink', 'control-unlink', 'receipt-replace', 'receipt-fsync', 'receipt-temp-unlink'):
            for failure in ('expiry', 'rollback', 'oserror'):
                for when in ('before', 'after'):
                    with self.subTest(boundary=boundary, failure=failure, when=when):
                        case = TerminalFinalization(methodName='runTest')
                        case.setUp()
                        try: case.release_failure(boundary, failure, when)
                        finally: case.doCleanups()

    def test_clean_entrypoint_signals_unknown_and_cannot_be_replayed(self):
        with self.assertRaises(common.ReconciliationRequired): self.entrypoint([A, A])
        operation = common.read_json(self.manager._operation_path(self.state) / 'operation.json')
        self.assertEqual(operation['status'], 'FINALIZING')
        self.assertFalse((self.manager._operation_path(self.state) / 'FAILED').exists(),
                         'clean UNKNOWN is distinct from an observed operation failure')
        receipt = common.read_json(self.root / 'deck/deck-receipt.json')
        self.assertIs(receipt['evidence_valid'], False)
        self.assertEqual(receipt['acceptance_status'], 'UNKNOWN')
        self.assertEqual(self.manager.state.read_bytes(), self.original)
        with self.assertRaises(common.ProofError): self.fresh().assert_held('S', self.state['lease_id'])
        self.assert_no_handoff()
        with self.assertRaises(common.ProofError): self.entrypoint([A, A], output='never-replay')
        self.assertEqual(sum(url.endswith('/auto-generate') for _, url in self.calls), 1)

    def test_clean_release_signals_unknown_and_retains_durable_handoff(self):
        with self.assertRaises(common.ReconciliationRequired): self.release()
        self.assertTrue(self.manager.handoff.is_dir())
        self.assertIsNone(self.manager.status())  # Unlink happened; handoff did not.
        receipt = common.read_json(self.receipt)
        self.assertIs(receipt['evidence_valid'], False)
        self.assertEqual(receipt['acceptance_status'], 'UNKNOWN')
        self.assertEqual(common.read_json(self.manager.handoff / 'intent.json')['lease'], self.state)
        self.assertFalse((self.manager.handoff / 'failure.json').exists())
        original = {p.name: p.read_bytes() for p in self.manager.handoff.iterdir()}
        self.assert_no_handoff()
        self.assertEqual({p.name: p.read_bytes() for p in self.manager.handoff.iterdir()}, original)

    def test_partial_handoff_publication_remains_exclusive_even_without_a_lease(self):
        real = lease.atomic_json
        def fail(path, value):
            if Path(path) == self.manager.handoff / 'intent.json': raise OSError('synthetic incomplete intent')
            return real(path, value)
        with patch.object(lease, 'atomic_json', fail):
            with self.assertRaises(OSError): self.release()
        self.assertTrue(self.manager.handoff.is_dir())
        self.assertFalse((self.manager.handoff / 'intent.json').exists())
        self.manager.state.unlink()  # Synthetic demonstration of independent exclusion.
        self.assert_no_handoff()

    def test_legacy_complete_is_never_a_return_witness(self):
        operation = self.manager.reserve_operation('S', self.state['lease_id'])
        common.atomic_json(self.manager._operation_path(self.state) / 'operation.json', operation | {'status': 'COMPLETE'})
        self.assert_no_handoff()

    def test_failed_invalidation_keeps_inspection_history_and_durable_exclusion(self):
        real = lease.atomic_json
        fired = []
        def fail(path, value):
            if Path(path) == self.receipt and value.get('invalidation_reason'):
                raise OSError('synthetic persistent invalidation refusal')
            real(path, value)
            if Path(path) == self.receipt:
                fired.append(True)
                raise OSError('synthetic after non-accepting receipt publication')
        with patch.object(lease, 'atomic_json', fail):
            with self.assertRaises(OSError): self.release()
        self.assertEqual(fired, [True])
        self.assertTrue(self.receipt.exists())
        self.assertFalse(common.read_json(self.receipt)['evidence_valid'])
        self.assertTrue((self.manager.handoff / 'prepared-receipt.json').exists())
        self.assertTrue((self.manager.handoff / 'failure.json').exists())
        self.assert_no_handoff()

    def release_failure(self, boundary, failure, when='after'):
        real_unlink, real_replace = Path.unlink, common.os.replace
        real_write, real_sync = lease.atomic_json, common.os.fsync
        fired, active = [], []
        def inject():
            if fired: return
            fired.append(True)
            if failure == 'oserror': raise OSError('synthetic finalization failure')
            self.clock[0] = 99 if failure == 'rollback' else 161
        def unlink(path, *a, **k):
            matches = ((boundary == 'state-unlink' and path == self.manager.state) or
                       (boundary == 'control-unlink' and path == self.manager.guard) or
                       (boundary == 'receipt-temp-unlink' and active and active[-1] and
                        path.parent == self.receipt.parent and path.suffix == '.tmp'))
            if matches and when == 'before': inject()
            result = real_unlink(path, *a, **k)
            if matches and when == 'after': inject()
            return result
        def replace(source, destination):
            matches = boundary == 'receipt-replace' and Path(destination) == self.receipt
            if matches and when == 'before': inject()
            result = real_replace(source, destination)
            if matches and when == 'after': inject()
            return result
        def write(path, value):
            active.append(Path(path) == self.receipt)
            try: return real_write(path, value)
            finally: active.pop()
        def sync(fd):
            matches = boundary == 'receipt-fsync' and active and active[-1]
            if matches and when == 'before': inject()
            result = real_sync(fd)
            if matches and when == 'after': inject()
            return result
        with patch.object(Path, 'unlink', unlink), patch.object(common.os, 'replace', replace), \
                patch.object(lease, 'atomic_json', write), patch.object(common.os, 'fsync', sync):
            try: result = self.release()
            except (common.ProofError, OSError) as error:
                result = None
                caught = error
            else:
                caught = None
        self.assertTrue(fired, 'must exercise actual I/O boundary')
        self.assertIsNotNone(caught, 'a failed finalization must raise')
        self.assertNotIsInstance(caught, common.ReconciliationRequired,
                                 'expiry/rollback/I/O failure cannot be reported as clean preparation')
        if failure == 'oserror': self.assertIsInstance(caught, OSError)
        else: self.assertIn('backwards' if failure == 'rollback' else 'expired', str(caught))
        self.assertFalse(result and result.get('evidence_valid'), 'release returned PASS after finalization failure')
        self.assertFalse(self.receipt.exists() and common.read_json(self.receipt).get('evidence_valid'), 'release persisted PASS after failure')
        self.assertTrue((self.manager.handoff / 'failure.json').exists())
        self.assert_no_handoff()
        print('FIX5_RELEASE_FAULT ' + json.dumps({'boundary': boundary, 'failure': failure,
              'when': when, 'raised': type(caught).__name__, 'evidence_valid': False}))


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--child': child_entrypoint(sys.argv[2], sys.argv[3])
    else: unittest.main(verbosity=2)
