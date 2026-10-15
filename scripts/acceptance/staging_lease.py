"""One central staging lease, max 30 minutes; drift or expiry voids evidence."""
import argparse
from contextlib import contextmanager
import re
import sys
import time
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from proof_common import lock_root, STAGING, ProofError, atomic_json, cli_entry, exclusive_lock, guard_url, local_path, read_json, redact

MAX_HEALTH_OBSERVATIONS = 4096


def staging_health(*, retry_guard=None, observe_health=None):
    lock_root()
    url = guard_url(STAGING, origin_only=True).rstrip('/') + '/api/health'
    import requests
    for attempt in range(3):
        if attempt:
            time.sleep(0.25)
            if retry_guard is not None:
                retry_guard()  # Recheck ownership/expiry before another HTTP call.
        guard_url(url)
        response = None
        try:
            # Inspect status before consuming the body; never retry an unhealthy
            # response just because its body also has a transport failure.
            with requests.Session() as session:
                session.trust_env = False
                response = session.get(url, timeout=20, allow_redirects=False, stream=True)
                if 300 <= response.status_code < 400:
                    from urllib.parse import urljoin
                    guard_url(urljoin(url, response.headers.get('Location', '')))
                    raise ProofError('Staging health redirect refused')
                if response.status_code != 200:
                    raise ProofError('Staging health is not healthy')
                data = response.json()
                version = data.get('version') if isinstance(data, dict) else None
                if observe_health is not None and isinstance(version, str) and re.fullmatch('[0-9a-f]{8}', version):
                    observe_health(version)  # Before semantic rejection or response.close().
                if not isinstance(data, dict) or data.get('status') != 'ok' or data.get('db') != 'connected':
                    raise ProofError('Staging health is not healthy')
                version = data.get('version', '')
                if not isinstance(version, str) or not re.fullmatch('[0-9a-f]{8}', version):
                    raise ProofError('Staging health has no exact eight-character version')
                return version
        except ProofError:
            raise
        except requests.exceptions.SSLError:
            raise ProofError('Staging health read failed') from None
        except (requests.ConnectionError, requests.Timeout, requests.exceptions.ChunkedEncodingError):
            if attempt == 2:
                raise ProofError('Staging health read failed after bounded transport attempts') from None
        except Exception:
            raise ProofError('Staging health read failed') from None
        finally:
            if response is not None:
                response.close()


class LeaseManager:
    def __init__(self, root=None, health=None, now=time.time):
        self.root, self.health, self.now = (lock_root() if root is None else local_path(root)), health, now
        self.state = self.root / 'staging-lease.json'
        self.guard = self.root / 'staging-lease-control.lock'

    def _health(self, retry_guard=None, observe_health=None):
        if self.health is None:
            return staging_health(retry_guard=retry_guard, observe_health=observe_health)
        version = self.health()
        if observe_health is not None:
            observe_health(version)
        return version

    def _record_version(self, state, version, phase, *, cancellation=False):
        # Manager probes already hold the mutex. Record drift before transport
        # cleanup can throw; do not reenter the health callback or control lock.
        if isinstance(version, str) and re.fullmatch('[0-9a-f]{8}', version) and version != state['version_before']:
            self._matching(state)
            self._invalidate(state, 'Staging version drift; evidence void', self.now(), phase, version)
            if not cancellation:
                raise ProofError('Staging version drift; evidence void')

    def status(self):
        return read_json(self.state) if self.state.exists() else None

    def _owned(self, lane, lease_id):
        state = self.status()
        if not state or state['lane'] != lane or state['lease_id'] != lease_id:
            raise ProofError('Explicit matching central lease and lane required')
        return state

    def _assert_usable(self, state):
        receipt = self._receipt_path(state)
        if receipt.exists() and read_json(receipt).get('evidence_valid') is not True:
            raise ProofError('Staging lease evidence already invalid; controller reconciliation required')

    def _receipt_path(self, state):
        return self.root / 'lease-receipts' / (state['lease_id'] + '.json')

    def _invalidate(self, state, reason, observed, phase, version=None):
        """Caller holds the central mutex: the first failure receipt is immutable."""
        path = self._receipt_path(state)
        if path.exists():
            previous = read_json(path)
            # A cancellation receipt is not a failure observation. If its
            # publication fails the final guard, record that first failure.
            provisional_cancellation = previous.get('cancelled') is True and not previous.get('invalidation_reason')
            if previous.get('evidence_valid') is not True and not provisional_cancellation:
                return previous
        receipt = state | {'released_at': observed, 'version_after': version,
                           'cancelled': False, 'evidence_valid': False,
                           'invalidation_reason': reason, 'invalidation_phase': phase}
        atomic_json(path, receipt)
        return receipt

    def _health_slots(self, state):
        directory = self.root / 'lease-health' / state['lease_id']
        slots = sorted(directory.iterdir()) if directory.exists() else []
        if len(slots) >= MAX_HEALTH_OBSERVATIONS or any(not p.is_dir() or not re.fullmatch('[0-9]{4}', p.name) for p in slots):
            raise ProofError('Lease health journal requires controller inspection')
        return slots

    def _reserve_health(self, state):
        # A directory is the durable fail-closed intent, even if a process dies
        # before its initial JSON is published. Never reclaim an incomplete slot.
        directory = self.root / 'lease-health' / state['lease_id']
        directory.mkdir(parents=True, exist_ok=True)
        for number in range(MAX_HEALTH_OBSERVATIONS):
            slot = directory / f'{number:04d}'
            try:
                slot.mkdir()
            except FileExistsError:
                continue
            path = slot / 'observation.json'
            atomic_json(path, {'lease': state, 'pending': True, 'started_at': self.now()})
            return path
        raise ProofError('Lease health journal full; controller inspection required')

    def _consume_health(self, state, phase, *, cancellation=False):
        floor = state.get('acquired_at') or 0
        for slot in self._health_slots(state):
            path = slot / 'observation.json'
            if not path.exists():
                raise ProofError('Lease health observation pending; controller inspection may be required')
            event = read_json(path)
            if not isinstance(event, dict) or event.get('lease') != state:
                raise ProofError('Lease health observation binding changed; lease retained')
            if event.get('pending') is True:
                raise ProofError('Lease health observation pending; controller inspection may be required')
            floor = max(floor, event['started_at'], event['observed_at'])
            reason = event.get('failure_reason')
            if not reason and event['observed_at'] < event['started_at']:
                reason = 'Staging lease clock moved backwards; evidence void'
            if reason:
                self._invalidate(state, reason, event['observed_at'], phase)
                if not cancellation:
                    raise ProofError(reason)
                continue
            version = event.get('version')
            if not isinstance(version, str) or not re.fullmatch('[0-9a-f]{8}', version):
                raise ProofError('Lease health observation unreadable; lease retained')
            if version != state['version_before']:
                self._invalidate(state, 'Staging version drift; evidence void',
                                 event['observed_at'], phase, version)
                if not cancellation:
                    raise ProofError('Staging version drift; evidence void')
        return floor

    @contextmanager
    def health_observation(self, lane, lease_id):
        """Reserve before transport; publication of the response needs no mutex.

        A pending slot blocks release/admission across threads and processes.
        Failure, cancellation or a crash leaves that slot occupied, never replayed.
        """
        with exclusive_lock(self.guard):
            state = self._owned(lane, lease_id)
            end = self._check_held(state, 'authorization')
            path = self._reserve_health(state)
            self._matching(state)
        self._after_unlock(state, end)
        yield lambda version: self.observe_health(lane, lease_id, version, observation=(state, path))

    def _observe(self, state, phase):
        """Persist a lease-bound high-water clock under the same central mutex."""
        path = self.root / 'lease-observations' / (state['lease_id'] + '.json')
        binding = {key: state.get(key) for key in ('lease_id', 'lane', 'acquired_at')}
        previous = read_json(path) if path.exists() else binding | {'observed_at': state.get('acquired_at')}
        observed = self.now()
        if any(previous.get(key) != value for key, value in binding.items()):
            reason = 'Staging lease clock observation binding changed; evidence void'
        elif previous['observed_at'] is not None and observed < previous['observed_at']:
            reason = 'Staging lease clock moved backwards; evidence void'
        else:
            atomic_json(path, binding | {'observed_at': observed})
            fresh = self.now()
            if fresh >= observed:
                return fresh
            observed = fresh
            reason = 'Staging lease clock moved backwards; evidence void'
        self._invalidate(state, reason, observed, phase)
        raise ProofError(reason)

    def _matching(self, state):
        current = self._owned(state['lane'], state['lease_id'])
        if current != state:
            raise ProofError('Staging lease changed during operation; lease retained')
        return current

    def _check_held(self, state, phase, version=None):
        self._matching(state)
        health_floor = self._consume_health(state, phase)
        self._assert_usable(state)
        floor = max(health_floor, self._observe(state, phase))
        # No successful-path write follows this sample. Include observation fsync,
        # owner reread and journal reads in the blocking interval being checked.
        self._matching(state)
        floor = max(floor, self._consume_health(state, phase))
        observed = self.now()
        reason = None
        if observed < floor:
            reason = 'Staging lease clock moved backwards; evidence void'
        elif observed >= state['expires_at']:
            reason = 'Staging lease expired; evidence void'
        elif version is not None and version != state['version_before']:
            reason = 'Staging version drift; evidence void'
        if reason:
            self._invalidate(state, reason, observed, phase, version)
            raise ProofError(reason)
        return observed

    def _check_cancellation(self, state):
        # Cancellation permits invalid evidence, never active/renewed/replaced
        # ownership or a rollback. This guard must not admit generation.
        self._matching(state)
        health_floor = self._consume_health(state, 'cancellation', cancellation=True)
        floor = max(health_floor, self._observe(state, 'cancellation'))
        self._matching(state)
        floor = max(floor, self._consume_health(state, 'cancellation', cancellation=True))
        observed = self.now()
        if observed < floor:
            reason = 'Staging lease clock moved backwards; evidence void'
            self._invalidate(state, reason, observed, 'cancellation')
            raise ProofError(reason)
        if observed < state['expires_at']:
            raise ProofError('Only ORC can cancel an expired matching lease')
        return observed

    def acquire(self, lane, purpose, max_minutes):
        if not re.fullmatch('[A-Za-z][A-Za-z0-9_-]{0,31}', lane) or not purpose.strip():
            raise ProofError('Lane and non-empty purpose required')
        if not 0 < max_minutes <= 30:
            raise ProofError('Lease duration must be greater than zero and at most 30 minutes')
        with exclusive_lock(self.guard):
            if self.status() is not None:
                raise ProofError('Staging lease occupied; ORC must cancel expired leases')
            def vacant():
                if self.status() is not None:
                    raise ProofError('Staging lease occupied')
            version = self._health(retry_guard=vacant)
            start = self.now()
            state = {'lane': lane, 'purpose': redact(purpose), 'lease_id': uuid.uuid4().hex,
                     'acquired_at': start, 'expires_at': start + max_minutes * 60,
                     'version_before': version}
            self._observe(state, 'acquisition')
            atomic_json(self.state, state)
            end = self._check_held(state, 'authorization')
        self._after_unlock(state, end)
        return state

    def assert_held(self, lane, lease_id, check_health=True):
        with exclusive_lock(self.guard):
            state = self._owned(lane, lease_id)
            self._check_held(state, 'authorization')
            version = self._health(retry_guard=lambda: self._check_held(state, 'authorization'),
                                   observe_health=lambda v: self._record_version(state, v, 'authorization')) if check_health else None
            end = self._check_held(state, 'authorization', version)
        self._after_unlock(state, end)
        return state

    def _after_unlock(self, state, end):
        # Mutex cleanup reads/unlinks files. Never return its pre-cleanup time as
        # authorization. On failure reenter only to invalidate, never to admit.
        observed = self.now()
        if observed < end or observed >= state['expires_at']:
            reason = ('Staging lease clock moved backwards; evidence void' if observed < end
                      else 'Staging lease expired; evidence void')
            path = self._reserve_health(state)
            pending = read_json(path)
            atomic_json(path, pending | {'pending': False, 'observed_at': observed, 'failure_reason': reason})
            with exclusive_lock(self.guard):
                self._matching(state)
                self._invalidate(state, reason, observed, 'authorization')
            raise ProofError(reason)

    def observe_health(self, lane, lease_id, version, *, observation=None):
        """Bind the client's actual SHA to its owner; never replace it by a fetch."""
        if not isinstance(version, str) or not re.fullmatch('[0-9a-f]{8}', version):
            raise ProofError('Client health has no exact eight-character version')
        if observation is None:
            # Supplied observations also survive an already occupied control lock.
            state = self._owned(lane, lease_id)
            path = self._reserve_health(state)
        else:
            state, path = observation
            if state['lane'] != lane or state['lease_id'] != lease_id:
                raise ProofError('Explicit matching central lease and lane required')
        pending = read_json(path)
        if pending.get('lease') != state or pending.get('pending') is not True:
            raise ProofError('Lease health observation already completed; never replay it')
        atomic_json(path, pending | {'pending': False, 'version': version, 'observed_at': self.now()})
        with exclusive_lock(self.guard):
            self._matching(state)
            end = self._check_held(state, 'authorization', version)
        self._after_unlock(state, end)
        return state

    def _finish(self, state, cancelled):
        check = (lambda: self._check_cancellation(state)) if cancelled else (lambda: self._check_held(state, 'release'))
        check()
        version = self._health(retry_guard=check,
                               observe_health=lambda v: self._record_version(state, v, 'release', cancellation=cancelled))
        end = check() if cancelled else self._check_held(state, 'release', version)
        receipt = state | {'released_at': end, 'version_after': version,
                           'cancelled': cancelled, 'evidence_valid': not cancelled}
        path = self._receipt_path(state)
        if cancelled:
            # Keep the invalidation's first cause/bytes; reconciliation has its
            # own receipt, which can never be evidence acceptance.
            atomic_json(self.root / 'lease-cancellations' / (state['lease_id'] + '.json'), receipt)
            check()
        if not path.exists():
            atomic_json(path, receipt)
        # Publication includes potentially blocking fsync/replace. A provisional
        # PASS must be invalidated on expiry/rollback before the lease is removed.
        check()
        self.state.unlink()  # Every cooperating writer holds this same mutex.
        return receipt

    def release(self, lane, lease_id):
        with exclusive_lock(self.guard):
            state = self._owned(lane, lease_id)
            self._consume_health(state, 'authorization')
            path = self._receipt_path(state)
            if path.exists():
                prior = read_json(path)
                # Keep the established invalid authorization -> invalid release
                # receipt contract, without probing or rewriting that receipt.
                if prior.get('evidence_valid') is False and prior.get('invalidation_phase') == 'authorization':
                    return prior
            self._assert_usable(state)
            try:
                return self._finish(state, False)
            except ProofError:
                if path.exists():
                    invalid = read_json(path)
                    if invalid.get('evidence_valid') is False:
                        return invalid
                raise

    def cancel_expired(self, actor, lease_id):
        with exclusive_lock(self.guard):
            state = self.status()
            if actor != 'ORC' or not state or state['lease_id'] != lease_id:
                raise ProofError('Only ORC can cancel an expired matching lease')
            return self._finish(state, True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['acquire', 'assert', 'status', 'release', 'cancel-expired'])
    parser.add_argument('--lane')
    parser.add_argument('--lease-id')
    parser.add_argument('--purpose', default='')
    parser.add_argument('--max-minutes', type=float, default=30)
    parser.add_argument('--actor')
    args = parser.parse_args()
    manager = LeaseManager()
    if args.action == 'acquire':
        if not args.lane:
            raise ProofError('Lane required')
        receipt = manager.acquire(args.lane, args.purpose, args.max_minutes)
    elif args.action == 'status':
        receipt = manager.status()
    elif args.action == 'cancel-expired':
        receipt = manager.cancel_expired(args.actor, args.lease_id)
    else:
        receipt = manager.release(args.lane, args.lease_id) if args.action == 'release' else manager.assert_held(args.lane, args.lease_id)
    # Do not echo purpose, which may contain personal information.
    print({key: value for key, value in (receipt or {}).items() if key != 'purpose'})
    if receipt and receipt.get('evidence_valid') is False:
        return 2


if __name__ == '__main__':
    sys.exit(cli_entry(main))
