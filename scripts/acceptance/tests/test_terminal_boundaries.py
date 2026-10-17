"""Actual owned child exits across FIX5 publication/cleanup; no live services."""
from contextlib import contextmanager
import json
import contextlib
from pathlib import Path
import socket
import subprocess
import sys
import threading
import unittest
from unittest.mock import patch

sys.path[:0] = [str(Path(__file__).resolve().parents[1]), str(Path(__file__).resolve().parent)]
import deck_client
import proof_common as common
import staging_deck
import staging_lease as lease
import test_observation_publication as fixtures

PUBLICATION_STEPS = ('before-write', 'before-fsync', 'after-fsync', 'before-replace',
                     'after-replace', 'before-temp-unlink', 'after-temp-unlink', 'after-write')


def child(root, action, boundary):
    def offline(*a, **k): raise AssertionError('offline child boundary')
    socket.socket.connect = socket.socket.connect_ex = socket.getaddrinfo = offline
    def no_bind(*a, **k): raise OSError('offline child binding disabled')
    socket.socket.bind = no_bind
    case = fixtures.ObservationPublication()
    case.root, case.clock = Path(root), [200 if action == 'cancel' else 100]
    case.health_reads, case.calls, case.client_versions = [], [], []
    case.manager = case.fresh()
    case.state = case.manager.status()
    case.original = case.manager.state.read_bytes()
    active = []
    def stop(label):
        if label == boundary:
            print('BOUNDARY ' + label, flush=True)
            sys.stdin.readline()
            raise AssertionError('owned kill checkpoint unexpectedly resumed')
    def tag(path, value):
        path = Path(path)
        if path.name == 'deck-receipt.json': return 'deck'
        if path.name == 'operation.json' and value.get('status') == 'FINALIZING': return 'operation'
        if path.parent == case.manager.handoff: return path.stem
        if path == case.manager._receipt_path(case.state): return 'receipt'
        if path.parent.name == 'lease-cancellations': return 'cancellation'
    write, fsync, replace = common.atomic_json, common.os.fsync, common.os.replace
    unlink, mkdir = Path.unlink, Path.mkdir
    release_lock, close = common.OperationLock.release, deck_client.DeckClient.close
    final_clock = lease.LeaseManager._final_clock
    def publish(path, value):
        label = tag(path, value)
        if not label: return write(path, value)
        stop(label + ':before-write')
        active.append((label, Path(path)))
        try: result = write(path, value)
        finally: active.pop()
        stop(label + ':after-write')
        return result
    def sync(fd):
        if active: stop(active[-1][0] + ':before-fsync')
        result = fsync(fd)
        if active: stop(active[-1][0] + ':after-fsync')
        return result
    def move(source, destination):
        if active: stop(active[-1][0] + ':before-replace')
        result = replace(source, destination)
        if active: stop(active[-1][0] + ':after-replace')
        return result
    def remove(path, *a, **k):
        label = None
        if active and path.parent == active[-1][1].parent and path.suffix == '.tmp':
            label = active[-1][0] + ':temp-unlink'
        elif path == case.manager.state: label = 'state-unlink'
        elif path.name.startswith('.download-') and path.suffix == '.zip': label = 'archive-unlink'
        elif path.name == 'staging-generation.lock': label = 'generation-unlink'
        elif path == case.manager.guard:
            operation = case.manager._operation_path(case.state) / 'operation.json'
            if case.manager.handoff.exists() or (operation.exists() and common.read_json(operation).get('status') == 'FINALIZING'):
                label = 'control-unlink'
        if label:
            before = label.replace(':temp-unlink', ':before-temp-unlink') if ':temp-unlink' in label else label + ':before'
            stop(before)
        result = unlink(path, *a, **k)
        if label:
            after = label.replace(':temp-unlink', ':after-temp-unlink') if ':temp-unlink' in label else label + ':after'
            stop(after)
        return result
    def directory(path, *a, **k):
        if path == case.manager.handoff: stop('handoff-mkdir:before')
        result = mkdir(path, *a, **k)
        if path == case.manager.handoff: stop('handoff-mkdir:after')
        return result
    def unlock(lock):
        stop('semaphore-release:before')
        result = release_lock(lock)
        stop('semaphore-release:after')
        return result
    def shutdown(client):
        stop('session-close:before')
        result = close(client)
        stop('session-close:after')
        return result
    def last_clock(manager, *a, **k):
        terminal = manager.handoff.exists() and not manager.guard.exists()
        if terminal: stop('release-final-guard:before')
        result = final_clock(manager, *a, **k)
        if terminal: stop('release-final-guard:after')
        return result
    with patch.object(lease, 'atomic_json', publish), patch.object(deck_client, 'atomic_json', publish), \
            patch.object(common.os, 'fsync', sync), patch.object(common.os, 'replace', move), \
            patch.object(Path, 'unlink', remove), patch.object(Path, 'mkdir', directory), \
            patch.object(common.OperationLock, 'release', unlock), patch.object(deck_client.DeckClient, 'close', shutdown), \
            patch.object(lease.LeaseManager, '_final_clock', last_clock), \
            patch.object(fixtures, 'redirect_stdout', lambda stream: contextlib.nullcontext()):
        def entry():
          try:
            if action == 'generation':
                case.entrypoint([fixtures.A, fixtures.A], cli=True)
            else:
                args = ['staging_lease.py', 'release', '--lane', 'S', '--lease-id', case.state['lease_id']]
                if action == 'cancel': args = ['staging_lease.py', 'cancel-expired', '--actor', 'ORC', '--lease-id', case.state['lease_id']]
                # fresh() constructs lease.LeaseManager itself. Bind the actual
                # fixture manager here rather than recursively replacing that
                # constructor with its factory.
                with patch.object(sys, 'argv', args), patch.object(lease, 'LeaseManager', lambda: case.manager):
                    lease.main()
          except common.ReconciliationRequired:
            # The real entrypoint has exited by exception before this checkpoint.
            stop('entrypoint-exited')
            raise
        code = common.cli_entry(entry)
        stop('before-process-exit')
        if boundary == 'clean':
            sys.exit(code)
    raise AssertionError('boundary was not reached: ' + boundary)


class TerminalBoundaries(unittest.TestCase):
    setUp = fixtures.ObservationPublication.setUp
    fresh = fixtures.ObservationPublication.fresh
    release = fixtures.ObservationPublication.release
    entrypoint = fixtures.ObservationPublication.entrypoint

    def blocked(self, process=False):
        if process:
            program = '''
import sys,socket
def blocked(*a,**k): raise AssertionError('offline')
socket.socket.connect=socket.socket.connect_ex=socket.socket.bind=socket.getaddrinfo=blocked
sys.path.insert(0,sys.argv[1])
from staging_lease import LeaseManager
from proof_common import ProofError,read_json
clock=[100]
m=LeaseManager(sys.argv[2],health=lambda:'ec3e9d07',now=lambda:clock[0])
def cancel():
 clock[0]=200
 return m.cancel_expired('ORC',sys.argv[3])
# Check ordinary actions BEFORE expiry so a timing rejection cannot hide an
# accepted interrupted completion. Cancellation then tests the expiry escape.
actions=[lambda:m.release('S',sys.argv[3]),lambda:m.acquire('K','offline competitor',1),
 lambda:m.reserve_operation('S',sys.argv[3]),cancel]
try:
 authorized=m.assert_held('S',sys.argv[3])
except ProofError: pass
else:
 # RESERVED still supports the active client's ordinary request guards. This
 # lease snapshot is not a terminal receipt or permission to reserve/replay.
 assert authorized==m.status() and authorized.get('evidence_valid') is not True
 assert read_json(m._operation_path(authorized)/'operation.json')['status']=='RESERVED'
print('NO_TERMINAL_ACCEPTANCE')
for action in actions:
 try: action(); print('UNSAFE')
 except ProofError: print('BLOCKED')
'''
            result = subprocess.run([sys.executable, '-I', '-B', '-c', program,
                str(Path(lease.__file__).parent), str(self.manager.root), self.state['lease_id']],
                env={}, text=True, capture_output=True, timeout=20)
            self.assertEqual((result.returncode, result.stdout, result.stderr),
                             (0, 'NO_TERMINAL_ACCEPTANCE\n' + 'BLOCKED\n' * 4, ''))
        else:
            manager = self.fresh()
            for action in (lambda: manager.release('S', self.state['lease_id']),
                           lambda: manager.cancel_expired('ORC', self.state['lease_id']),
                           lambda: manager.acquire('K', 'offline competitor', 1)):
                with self.assertRaises(common.ProofError): action()

    def kill(self, action, boundary):
        command = [sys.executable, '-I', '-B', str(Path(__file__)), '--child', str(self.root), action, boundary]
        process = subprocess.Popen(command, env={'SystemRoot': 'C:/Windows', 'TEMP': str(self.root), 'TMP': str(self.root)},
            text=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        ready, lines = threading.Event(), []
        def read():
            for line in process.stdout:
                lines.append(line.strip())
                if line.strip() == 'BOUNDARY ' + boundary:
                    ready.set()
                    break
        reader = threading.Thread(target=read, daemon=True)
        reader.start()
        try:
            self.assertTrue(ready.wait(15), repr(lines))
            reader.join(2)
            self.assertFalse(reader.is_alive())
            self.assertIsNone(process.poll())
            process.kill()  # Only the exact Popen child created above.
            output, error = process.communicate(timeout=15)
            self.assertIsNotNone(process.returncode)
            self.assertNotEqual(process.returncode, 0)
            self.assertEqual(error, '')
            print('FIX5_PROCESS_EXIT ' + json.dumps({'action': action, 'boundary': boundary, 'returncode': process.returncode}))
        finally:
            if process.poll() is None:
                process.kill()
                process.communicate(timeout=15)
            reader.join(2)
        self.blocked(process=True)  # New interpreter, no inherited semaphore.
        for path in (self.root / 'deck/deck-receipt.json', self.manager._receipt_path(self.state)):
            if path.exists(): self.assertIs(common.read_json(path)['evidence_valid'], False)

    def run_boundaries(self, action, boundaries):
        for boundary in boundaries:
            with self.subTest(action=action, boundary=boundary):
                case = TerminalBoundaries(methodName='runTest')
                case.setUp()
                try: case.kill(action, boundary)
                finally: case.doCleanups()

    def test_actual_generation_death_publication_cleanup_and_exit(self):
        boundaries = [tag + ':' + step for tag in ('deck', 'operation') for step in PUBLICATION_STEPS]
        boundaries += [tag + ':' + step for tag in ('archive-unlink', 'generation-unlink', 'session-close',
                       'control-unlink', 'semaphore-release') for step in ('before', 'after')]
        self.run_boundaries('generation', boundaries + ['entrypoint-exited', 'before-process-exit'])

    def test_actual_release_death_publication_cleanup_and_exit(self):
        boundaries = [tag + ':' + step for tag in ('intent', 'prepared-receipt', 'receipt') for step in PUBLICATION_STEPS]
        boundaries += [tag + ':' + step for tag in ('handoff-mkdir', 'state-unlink', 'control-unlink',
                       'release-final-guard') for step in ('before', 'after')]
        self.run_boundaries('release', boundaries + ['entrypoint-exited', 'before-process-exit'])

    def test_actual_cancellation_death_at_separate_publication_and_exit(self):
        self.run_boundaries('cancel', ['cancellation:' + step for step in PUBLICATION_STEPS] + ['entrypoint-exited', 'before-process-exit'])

    def test_actual_clean_cli_exit_is_pending_then_explicit_controller_can_handoff(self):
        # This observer waits on an actual child. Code 4 means prepared UNKNOWN,
        # never proof success. Removing the ReconciliationRequired CLI branch
        # makes this fail; accepting a marker without wait() is insufficient.
        for action in ('generation', 'release', 'cancel'):
            with self.subTest(action=action):
                case = TerminalBoundaries(methodName='runTest')
                case.setUp()
                try:
                    command = [sys.executable, '-I', '-B', str(Path(__file__)), '--child', str(case.root), action, 'clean']
                    result = subprocess.run(command, env={'SystemRoot': 'C:/Windows', 'TEMP': str(case.root), 'TMP': str(case.root)},
                                            text=True, capture_output=True, timeout=30)
                    self.assertEqual((result.returncode, result.stderr), (4, ''))
                    self.assertIn('RECONCILE:', result.stdout)
                    case.blocked(process=True)
                    if action == 'generation':
                        receipt = common.read_json(case.root / 'deck/deck-receipt.json')
                        self.assertIs(receipt['evidence_valid'], False)
                        self.assertEqual(receipt['version_before'], receipt['version_after'])
                        for name, digest in receipt['files_sha256'].items():
                            self.assertEqual(common.sha256(case.root / 'deck' / name), digest)
                        operation = case.manager._operation_path(case.state)
                        self.assertEqual(common.read_json(operation / 'operation.json')['status'], 'FINALIZING')
                        self.assertFalse((operation / 'FAILED').exists())
                        self.assertEqual(case.manager.state.read_bytes(), case.original)
                        owned = [operation, case.manager.state]
                    else:
                        self.assertIsNone(case.manager.status())
                        intent = common.read_json(case.manager.handoff / 'intent.json')
                        self.assertEqual(intent['lease'], case.state)
                        self.assertEqual(intent['action'], action)
                        self.assertFalse((case.manager.handoff / 'failure.json').exists())
                        receipt = common.read_json(case.manager.handoff / 'prepared-receipt.json')
                        self.assertIs(receipt['evidence_valid'], False)
                        owned = [case.manager.handoff]
                    # Synthetic controller action, deliberately NOT an API or
                    # timer. The controller has observed exit, inspected exact
                    # facts and now decides handoff independently of the tools.
                    archive = case.root / 'controller-archive' / case.state['lease_id']
                    archive.mkdir(parents=True)
                    history = {p: p.read_bytes() for top in owned for p in (top.rglob('*') if top.is_dir() else [top]) if p.is_file()}
                    common.atomic_json(archive / 'disposition.json', {
                        'authority': 'SYNTHETIC TEST CONTROLLER', 'lease': case.state,
                        'observed_exit_code': result.returncode, 'decision': 'HANDOFF_ONLY',
                        'evidence_valid': False, 'live_proof': 'NOT RUN',
                        'archived_sha256': {str(p.relative_to(case.root)): common.sha256(p) for p in history}})
                    moved = {}
                    for top in owned:
                        self.assertTrue(top.resolve().is_relative_to(case.root.resolve()))
                        target = archive / top.name
                        top.rename(target)
                        moved[top] = target
                    for path, data in history.items():
                        top = next(top for top in owned if top == path or top in path.parents)
                        archived = moved[top] if top == path else moved[top] / path.relative_to(top)
                        self.assertEqual(archived.read_bytes(), data)
                    case.clock[0] = 210 if action == 'cancel' else 110
                    replacement = case.fresh().acquire('K', 'controller-authorized synthetic handoff', 1)
                    self.assertNotEqual(replacement['lease_id'], case.state['lease_id'])
                    self.assertEqual(case.fresh().assert_held('K', replacement['lease_id']), replacement)
                    print('FIX5_OBSERVED_EXIT ' + json.dumps({'action': action, 'returncode': result.returncode,
                                                           'controller_decision': 'HANDOFF_ONLY', 'live_proof': 'NOT RUN'}))
                finally:
                    case.doCleanups()

    def test_thread_and_process_cannot_reacquire_during_or_after_release_unlink(self):
        real = Path.unlink
        fired = []
        def unlink(path, *a, **k):
            result = real(path, *a, **k)
            if path == self.manager.state:
                fired.append(True)
                errors = []
                def attempt():
                    try: self.blocked()
                    except BaseException as error: errors.append(error)
                thread = threading.Thread(target=attempt)
                thread.start()
                thread.join(10)
                self.assertFalse(thread.is_alive())
                if errors: raise errors[0]
                self.blocked(process=True)
            return result
        with patch.object(Path, 'unlink', unlink):
            with self.assertRaises(common.ReconciliationRequired): self.release()
        self.assertEqual(fired, [True])
        self.blocked(process=True)

    def test_actual_generation_observer_then_release_observer_preserve_normal_handoff(self):
        # Exercise the ordinary two-step controller contract, rather than
        # bypassing release by archiving the central lease with the operation.
        # Every disposition here is synthetic and cannot accept live evidence.
        archive = self.root / 'controller-archive' / self.state['lease_id']
        archive.mkdir(parents=True)
        history = {}
        for action in ('generation', 'release'):
            command = [sys.executable, '-I', '-B', str(Path(__file__)), '--child', str(self.root), action, 'clean']
            child_result = subprocess.run(command, env={'SystemRoot': 'C:/Windows', 'TEMP': str(self.root), 'TMP': str(self.root)},
                                          text=True, capture_output=True, timeout=30)
            self.assertEqual((child_result.returncode, child_result.stderr), (4, ''))
            self.assertIn('RECONCILE:', child_result.stdout)
            self.blocked(process=True)
            if action == 'generation':
                operation = self.manager._operation_path(self.state)
                record = common.read_json(operation / 'operation.json')
                self.assertEqual(record['lease'], self.state)
                self.assertEqual(record['status'], 'FINALIZING')
                self.assertFalse((operation / 'FAILED').exists())
                self.assertEqual(self.manager.state.read_bytes(), self.original)
                checkpoint = common.read_json(self.root / 'deck.job-status.json')
                receipt_path = self.root / 'deck/deck-receipt.json'
                receipt = common.read_json(receipt_path)
                self.assertEqual(checkpoint['job_id'], receipt['job_id'])
                self.assertEqual(checkpoint['status'], 'READY')
                self.assertEqual(receipt['version_before'], fixtures.A)
                self.assertEqual(receipt['version_after'], fixtures.A)
                self.assertFalse((self.root / 'deck/INVALID.json').exists())
                for name, digest in receipt['files_sha256'].items():
                    self.assertEqual(common.sha256(self.root / 'deck' / name), digest)
                for event in (self.manager.root / 'lease-health' / self.state['lease_id']).glob('*/observation.json'):
                    observation = common.read_json(event)
                    self.assertIs(observation['pending'], False)
                    self.assertEqual(observation['lease'], self.state)
                    self.assertEqual(observation['version'], fixtures.A)
                owned, decision = operation, 'SYNTHETIC_GENERATION_FACTS_INSPECTED'
            else:
                self.assertIsNone(self.manager.status())
                self.assertFalse((self.manager.handoff / 'failure.json').exists())
                intent = common.read_json(self.manager.handoff / 'intent.json')
                self.assertEqual(intent['lease'], self.state)
                self.assertEqual(intent['action'], 'release')
                self.assertTrue(intent['attempt_id'])
                receipt_path = self.manager._receipt_path(self.state)
                receipt = common.read_json(receipt_path)
                self.assertEqual(receipt, common.read_json(self.manager.handoff / 'prepared-receipt.json'))
                owned, decision = self.manager.handoff, 'HANDOFF_ONLY'
            self.assertIs(receipt['evidence_valid'], False)
            self.assertEqual(receipt['acceptance_status'], 'UNKNOWN')
            self.assertFalse(self.manager.guard.exists())
            self.assertFalse((self.manager.root / 'staging-generation.lock').exists())
            self.assertFalse(list(self.root.glob('.download-*')))
            history[receipt_path] = receipt_path.read_bytes()
            raw = {p.relative_to(owned): p.read_bytes() for p in owned.rglob('*') if p.is_file()}
            common.atomic_json(archive / (action + '-disposition.json'), {
                'authority': 'SYNTHETIC TEST CONTROLLER', 'decision': decision,
                'lease': self.state, 'observed_exit_code': child_result.returncode,
                'raw_receipt_sha256': common.sha256(receipt_path), 'evidence_valid': False,
                'live_proof': 'NOT RUN'})
            self.assertTrue(owned.resolve().is_relative_to(self.root.resolve()))
            target = (self.manager.root / 'lease-operation-history' / self.state['lease_id']
                      if action == 'generation' else archive / owned.name)
            target.parent.mkdir(parents=True, exist_ok=True)
            # Explicit controller acknowledgement of the exact identity under
            # the existing mutex. Fixed history remains a permanent replay fence.
            with common.exclusive_lock(self.manager.guard): owned.rename(target)
            for name, data in raw.items(): self.assertEqual((target / name).read_bytes(), data)
            for path, data in history.items(): self.assertEqual(path.read_bytes(), data)
            if action == 'generation':
                # Acknowledging generation has not released/replaced its lease.
                self.assertEqual(self.fresh().assert_held('S', self.state['lease_id']), self.state)
                with self.assertRaises(common.ProofError):
                    self.fresh().reserve_operation('S', self.state['lease_id'])
                with self.assertRaises(common.ProofError):
                    self.entrypoint([fixtures.A, fixtures.A], output='forbidden-after-ack')
                self.assertFalse(self.calls, 'acknowledgement must not reopen transport or generation')
                self.assertFalse(owned.exists(), 'same-lease replay cannot recreate the active reservation')
                with self.assertRaises(common.ProofError): self.fresh().acquire('K', 'still owned', 1)
            print('FIX5_OBSERVED_EXIT ' + json.dumps({'action': 'normal-' + action,
                'returncode': child_result.returncode, 'controller_decision': decision, 'live_proof': 'NOT RUN'}))
        replacement = self.fresh().acquire('K', 'after both explicit controller dispositions', 1)
        self.assertNotEqual(replacement['lease_id'], self.state['lease_id'])
        self.assertEqual(self.fresh().assert_held('K', replacement['lease_id']), replacement)

    def test_partial_controller_history_permanently_blocks_same_lease_reservation(self):
        history = self.manager.root / 'lease-operation-history' / self.state['lease_id']
        history.mkdir(parents=True)  # No binding JSON can mean only less proof.
        with self.assertRaises(common.ProofError):
            self.fresh().reserve_operation('S', self.state['lease_id'])
        with self.assertRaises(common.ProofError):
            self.entrypoint([fixtures.A, fixtures.A], output='forbidden-partial-history')
        self.assertFalse(self.calls)
        self.assertFalse(self.manager._operation_path(self.state).exists())
        self.assertEqual(self.manager.state.read_bytes(), self.original)


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--child': child(*sys.argv[2:])
    else: unittest.main(verbosity=2)
