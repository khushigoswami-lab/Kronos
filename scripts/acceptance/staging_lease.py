"""One central staging lease, max 30 minutes; drift or expiry voids evidence."""
import argparse
import re
import sys
import time
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from proof_common import lock_root, STAGING, ProofError, atomic_json, cli_entry, exclusive_lock, guard_url, local_path, read_json, redact


def staging_health(*, retry_guard=None):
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
        self._last_held_time = None

    def _health(self, retry_guard=None):
        if self.health is None:
            return staging_health(retry_guard=retry_guard)
        return self.health()

    def status(self):
        return read_json(self.state) if self.state.exists() else None

    def _owned(self, lane, lease_id):
        state = self.status()
        if not state or state['lane'] != lane or state['lease_id'] != lease_id:
            raise ProofError('Explicit matching central lease and lane required')
        return state

    def _assert_usable(self, state):
        receipt = self.root / 'lease-receipts' / (state['lease_id'] + '.json')
        if receipt.exists() and read_json(receipt).get('evidence_valid') is not True:
            raise ProofError('Staging lease evidence already invalid; controller reconciliation required')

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
            atomic_json(self.state, state)
            return state

    def assert_held(self, lane, lease_id, check_health=True):
        state = self._owned(lane, lease_id)
        self._assert_usable(state)
        started = self.now()
        if started < state.get('acquired_at', started) or (self._last_held_time is not None and started < self._last_held_time):
            raise ProofError('Staging lease clock moved backwards; evidence void')
        self._last_held_time = started
        if started >= state['expires_at']:
            raise ProofError('Staging lease expired; evidence void')
        if check_health and self._health(retry_guard=lambda: self.assert_held(lane, lease_id, check_health=False)) != state['version_before']:
            raise ProofError('Staging version drift; evidence void')
        # Re-read after network delay, so cancellation/replacement is detected.
        current = self._owned(lane, lease_id)
        self._assert_usable(current)
        end = self.now()
        if end < self._last_held_time or end < current.get('acquired_at', end):
            raise ProofError('Staging lease clock moved backwards during health read')
        if end >= current['expires_at']:
            raise ProofError('Staging lease expired during health read')
        self._last_held_time = end
        return current

    def _finish(self, state, cancelled):
        observed_before = self._last_held_time
        started = self.now()
        version = self._health(retry_guard=lambda: self.assert_held(state['lane'], state['lease_id'], check_health=False))
        # Failure preserves the lease for controller inspection.
        self._owned(state['lane'], state['lease_id'])
        end = self.now()
        clock_valid = (state.get('acquired_at', started) <= started <= end
                       and (observed_before is None or started >= observed_before)
                       and (self._last_held_time is None or end >= self._last_held_time))
        if cancelled and (not clock_valid or end < state['expires_at']):
            raise ProofError('Staging lease clock changed during cancellation; lease retained')
        receipt = state | {'released_at': end, 'version_after': version,
                           'cancelled': cancelled, 'evidence_valid':
                           not cancelled and clock_valid and end < state['expires_at']
                           and version == state['version_before']}
        atomic_json(self.root / 'lease-receipts' / (state['lease_id'] + '.json'), receipt)
        if cancelled or receipt['evidence_valid']:
            self.state.unlink()
        return receipt

    def release(self, lane, lease_id):
        with exclusive_lock(self.guard):
            state = self._owned(lane, lease_id)
            self._assert_usable(state)
            return self._finish(state, False)

    def cancel_expired(self, actor, lease_id):
        with exclusive_lock(self.guard):
            state = self.status()
            if actor != 'ORC' or not state or state['lease_id'] != lease_id or self.now() < state['expires_at']:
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
