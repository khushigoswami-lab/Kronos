"""Offline regressions for transient health reads and durable admission identity."""
import io
import json
import os
import sys
import tempfile
from offline_doubles import fixture_tempfile as tempfile
import unittest
import uuid
import zipfile
from pathlib import Path
from unittest.mock import patch

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import deck_client
import proof_common as common
import staging_lease
from finalization_assertions import prepared_lease, rejected_release


class Response:
    def __init__(self, data=None, code=200, headers=None, read_error=None, chunks=()):
        self.data, self.status_code = data, code
        self.headers, self.read_error, self.chunks = headers or {}, read_error, chunks
        self.closed = False

    def json(self):
        if self.read_error:
            raise self.read_error
        return self.data

    def close(self):
        self.closed = True

    def iter_content(self, size):
        for chunk in self.chunks:
            if isinstance(chunk, Exception):
                raise chunk
            yield chunk


HEALTH = {'status': 'ok', 'db': 'connected', 'version': 'ec3e9d07'}


class HealthAdmission(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        from offline_doubles import close_clock_witnesses
        self.addCleanup(close_clock_witnesses, self.root)
        env = patch.dict(os.environ, {'GG_PROOF_LOCK_ROOT': str(self.root / 'locks')})
        env.start()
        self.addCleanup(env.stop)
        self.calls = []

    def health_transport(self, outcomes):
        owner = self
        class Session:
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def get(self, url, **kwargs):
                owner.calls.append((url, kwargs, self.trust_env))
                outcome = outcomes.pop(0)
                if callable(outcome): outcome = outcome()
                if isinstance(outcome, Exception): raise outcome
                return outcome
        return patch('requests.Session', Session)

    def lease(self):
        clock = [100]
        manager = staging_lease.LeaseManager(self.root / 'locks', now=lambda: clock[0])
        state = {'lane': 'S', 'lease_id': uuid.uuid4().hex, 'expires_at': 200,
                 'version_before': HEALTH['version']}
        common.atomic_json(manager.state, state)
        return manager, state, clock

    def test_network_failure_then_healthy_read_keeps_exact_lease_and_sha(self):
        manager, state, _ = self.lease()
        failed = Response(read_error=requests.exceptions.ChunkedEncodingError('fixture-private'))
        healthy = Response(HEALTH)
        with self.health_transport([failed, healthy]), patch.object(staging_lease.time, 'sleep'):
            self.assertEqual(manager.assert_held('S', state['lease_id']), state)
        self.assertTrue(failed.closed and healthy.closed)
        self.assertEqual(len(self.calls), 2)
        for url, options, trust_env in self.calls:
            self.assertEqual(url, common.STAGING + '/api/health')
            self.assertFalse(options['allow_redirects'])
            self.assertTrue(options['stream'])
            self.assertFalse(trust_env)

    def test_all_transport_attempts_fail_bounded_and_private(self):
        with self.health_transport([requests.ReadTimeout('fixture-private') for _ in range(3)]), patch.object(staging_lease.time, 'sleep'):
            with self.assertRaises(common.ProofError) as error:
                staging_lease.staging_health()
        self.assertNotIn('fixture-private', str(error.exception))
        self.assertEqual(len(self.calls), 3)

    def test_forbidden_host_never_creates_transport(self):
        with patch.object(staging_lease, 'STAGING', 'https://bni.letsdoitsmartly.com'), patch('requests.Session') as session:
            with self.assertRaises(common.ProofError): staging_lease.staging_health()
            session.assert_not_called()

    def test_semantic_health_failures_never_retry_even_after_transport_failure(self):
        bad = [Response(HEALTH | {'version': '12345678'}),
               Response(HEALTH | {'status': 'error'}), Response(HEALTH | {'db': 'disconnected'}),
               Response(HEALTH, code=503), Response(HEALTH, code=302, headers={'Location': '/api/health'}),
               Response(HEALTH | {'version': 'not-a-sha'}), Response(read_error=ValueError('bad json')),
               Response(HEALTH, code=302, headers={'Location': 'https://bni.letsdoitsmartly.com'})]
        for response in bad:
            with self.subTest(code=response.status_code, data=response.data):
                manager, state, _ = self.lease()
                self.calls.clear()
                with self.health_transport([requests.ConnectionError('fixture-private'), response, Response(HEALTH)]), patch.object(staging_lease.time, 'sleep'):
                    with self.assertRaises(common.ProofError): manager.assert_held('S', state['lease_id'])
                self.assertEqual(len(self.calls), 2)
                self.assertTrue(response.closed)

    def test_expired_or_replaced_lease_stops_before_transport_retry(self):
        for changed in ('expired', 'replaced'):
            with self.subTest(changed=changed):
                manager, state, clock = self.lease()
                self.calls.clear()
                def fail():
                    if changed == 'expired': clock[0] = 201
                    else: common.atomic_json(manager.state, state | {'lease_id': 'replacement'})
                    return requests.ReadTimeout('fixture-private')
                with self.health_transport([fail, Response(HEALTH)]), patch.object(staging_lease.time, 'sleep'):
                    with self.assertRaises(common.ProofError): manager.assert_held('S', state['lease_id'])
                self.assertEqual(len(self.calls), 1)
                self.assertTrue(manager.state.exists())

    def test_tls_failure_is_not_retried(self):
        with self.health_transport([requests.exceptions.SSLError('fixture-private'), Response(HEALTH)]), patch.object(staging_lease.time, 'sleep'):
            with self.assertRaises(common.ProofError): staging_lease.staging_health()
        self.assertEqual(len(self.calls), 1)

    def test_invalid_release_retains_exact_lease_and_blocks_reacquisition(self):
        for failure in ('expiry', 'sha', 'clock'):
            with self.subTest(failure=failure):
                manager, state, clock = self.lease()
                state['acquired_at'] = 100
                state['lease_id'] = 'fixture-' + failure
                common.atomic_json(manager.state, state)
                original = manager.state.read_bytes()
                def slow_health():
                    clock[0] = {'expiry': 200, 'clock': 99}.get(failure, 150)
                    return '12345678' if failure == 'sha' else HEALTH['version']
                manager.health = slow_health
                receipt = rejected_release(self, manager, state)
                self.assertFalse(receipt['evidence_valid'])
                self.assertEqual(manager.state.read_bytes(), original)
                self.assertEqual(common.read_json(manager.root / 'lease-receipts' / (state['lease_id'] + '.json')), receipt)
                with self.assertRaises(common.ProofError): manager.acquire('S', 'must not reacquire', 1)
                # ORC may prepare cancellation; durable handoff still requires
                # independent reconciliation, including after clean unlink.
                clock[0] = 200
                manager.health = lambda: HEALTH['version']
                with self.assertRaises(common.ProofError): manager.cancel_expired('S', state['lease_id'])
                prepared_lease(self, lambda: manager.cancel_expired('ORC', state['lease_id']), manager, state, cancelled=True)
                self.assertIsNone(manager.status())
                # Preserve the prior fixture for inspection; use another root
                # for the next independent failure, never erase its blocker.
                self.root = self.root / failure

    def test_release_never_removes_replacement_after_slow_health(self):
        manager, state, _ = self.lease()
        replacement = state | {'lease_id': 'replacement'}
        def slow_health():
            common.atomic_json(manager.state, replacement)
            return HEALTH['version']
        manager.health = slow_health
        with self.assertRaises(common.ProofError): manager.release('S', state['lease_id'])
        self.assertEqual(manager.status(), replacement)

    def test_invalid_release_cannot_be_later_accepted_when_health_recovers(self):
        manager, state, _ = self.lease()
        manager.health = lambda: '12345678'
        receipt = rejected_release(self, manager, state)
        self.assertFalse(receipt['evidence_valid'])
        manager.health = lambda: HEALTH['version']
        with self.assertRaises(common.ProofError): manager.release('S', state['lease_id'])
        with self.assertRaises(common.ProofError): manager.assert_held('S', state['lease_id'], check_health=False)
        self.assertEqual(manager.status(), state)
        self.assertEqual(common.read_json(manager.root / 'lease-receipts' / (state['lease_id'] + '.json')), receipt)

    def test_release_rejects_clock_rollback_since_last_authorization(self):
        manager, state, clock = self.lease()
        manager.health = lambda: HEALTH['version']
        clock[0] = 150
        manager.assert_held('S', state['lease_id'], check_health=False)
        clock[0] = 149
        receipt = rejected_release(self, manager, state)
        self.assertFalse(receipt['evidence_valid'])
        self.assertEqual(manager.status(), state)

    def test_release_transport_retry_with_forward_clock_remains_valid(self):
        manager, state, clock = self.lease()
        def failed_read():
            clock[0] = 150
            return requests.ReadTimeout('fixture-private')
        def recovered_read():
            clock[0] = 151
            return Response(HEALTH)
        with self.health_transport([failed_read, recovered_read]), patch.object(staging_lease.time, 'sleep'):
            receipt = prepared_lease(self, lambda: manager.release('S', state['lease_id']), manager, state)
        self.assertFalse(receipt['evidence_valid'])
        self.assertIsNone(manager.status())
        self.assertEqual(len(self.calls), 2)

    def test_explicit_cancel_rechecks_expiry_after_slow_health(self):
        manager, state, clock = self.lease()
        clock[0] = 200
        def slow_health():
            clock[0] = 199
            return HEALTH['version']
        manager.health = slow_health
        with self.assertRaises(common.ProofError): manager.cancel_expired('ORC', state['lease_id'])
        self.assertEqual(manager.status(), state)

    def test_explicit_cancel_refuses_rollback_since_observed_expiry(self):
        manager, state, clock = self.lease()
        manager.health = lambda: HEALTH['version']
        clock[0] = 250
        with self.assertRaises(common.ProofError): manager.assert_held('S', state['lease_id'], check_health=False)
        clock[0] = 201
        with self.assertRaises(common.ProofError): manager.cancel_expired('ORC', state['lease_id'])
        self.assertEqual(manager.status(), state)

    def test_held_authorization_checks_clock_and_owner_after_slow_health(self):
        for failure in ('expiry', 'clock', 'owner'):
            with self.subTest(failure=failure):
                manager, state, clock = self.lease()
                state['acquired_at'] = 100
                common.atomic_json(manager.state, state)
                def slow_health():
                    if failure == 'owner': common.atomic_json(manager.state, state | {'lease_id': 'replacement'})
                    else: clock[0] = 200 if failure == 'expiry' else 99
                    return HEALTH['version']
                manager.health = slow_health
                with self.assertRaises(common.ProofError): manager.assert_held('S', state['lease_id'])
                self.assertTrue(manager.state.exists())

    def test_client_health_never_authorizes_after_probe_outlives_lease(self):
        for failure in ('expiry', 'owner', 'clock', 'clock-within-lease'):
            with self.subTest(failure=failure):
                manager, state, clock = self.lease()
                state['acquired_at'] = 100
                common.atomic_json(manager.state, state)
                if failure == 'clock-within-lease': clock[0] = 150
                calls = []
                class Session:
                    def request(self, method, url, **kwargs):
                        calls.append((method, url))
                        if failure == 'owner': common.atomic_json(manager.state, state | {'lease_id': 'replacement'})
                        else: clock[0] = {'expiry': 200, 'clock-within-lease': 149}.get(failure, 99)
                        return Response(HEALTH)
                client = deck_client.DeckClient(common.STAGING, 'chapter-a',
                    lambda: manager.assert_held('S', state['lease_id'], check_health=False),
                    session=Session(), expected_version=HEALTH['version'])
                with self.assertRaises(common.ProofError): client.generate(self.root / failure / 'late-deck', 'fixture-meeting')
                self.assertEqual(calls, [('GET', common.STAGING + '/api/health')])
                self.assertFalse((self.root / failure / 'late-deck.job-status.json').exists())

    def generation(self, failure):
        output = self.root / failure / 'deck'
        checkpoint = output.with_name(output.name + '.job-status.json')
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, 'w') as zipped: zipped.writestr('main.pptx', b'fixture-deck')
        owner = self
        received = []
        class Session:
            def request(self, method, url, **kwargs):
                path = url.split(common.STAGING)[1]
                received.append((method, path))
                if method == 'POST':
                    return Response({'jobId': 'job-fixture', 'status': 'QUEUED',
                                     'memberData': 'fixture-private', 'token': 'fixture-private'})
                if '/jobs/' in path:
                    # The durable identity must already exist before polling or download.
                    owner.assertEqual(json.loads(checkpoint.read_text())['job_id'], 'job-fixture')
                    if '/download?' in path:
                        return Response(chunks=[requests.ConnectionError('fixture-private')] if failure == 'download' else [archive.getvalue()])
                    return Response({'jobId': 'job-fixture', 'status': 'READY', 'memberData': 'fixture-private'})
                return Response(HEALTH)
        manager, state, clock = self.lease()
        def guard():
            manager.assert_held('S', state['lease_id'], check_health=False)
            if failure == 'health' and any(method == 'POST' for method, _ in received):
                raise common.ProofError('Later health failed')
        client = deck_client.DeckClient(common.STAGING, 'chapter-a', guard, session=Session(), expected_version=HEALTH['version'])
        return client, output, checkpoint, received

    def test_admission_checkpoint_survives_later_health_failure_without_extra_post(self):
        client, output, checkpoint, received = self.generation('health')
        with self.assertRaises(common.ProofError): client.generate(output, 'fixture-meeting')
        self.assertEqual(json.loads(checkpoint.read_text()), {'job_id': 'job-fixture', 'status': 'ADMITTED',
            'version_before': HEALTH['version'], 'evidence_valid': False})
        self.assertFalse(output.exists())
        self.assertEqual(sum(method == 'POST' for method, _ in received), 1)

    def test_ready_checkpoint_survives_download_failure_and_contains_only_safe_fields(self):
        client, output, checkpoint, received = self.generation('download')
        with self.assertRaises(requests.ConnectionError): client.generate(output, 'fixture-meeting')
        self.assertEqual(json.loads(checkpoint.read_text()), {'job_id': 'job-fixture', 'status': 'READY',
            'version_before': HEALTH['version'], 'evidence_valid': False})
        self.assertNotIn('fixture-private', checkpoint.read_text())
        self.assertFalse(output.exists())
        self.assertFalse(list(output.parent.glob('.download-*')))
        self.assertEqual(sum(method == 'POST' for method, _ in received), 1)

    def test_success_keeps_atomic_extraction_and_full_receipt_separate(self):
        client, output, checkpoint, received = self.generation('success')
        receipt = client.generate(output, 'fixture-meeting')
        self.assertEqual((output / 'main.pptx').read_bytes(), b'fixture-deck')
        self.assertTrue(receipt['evidence_valid'])
        self.assertFalse(json.loads(checkpoint.read_text())['evidence_valid'])
        self.assertEqual(sum(method == 'POST' for method, _ in received), 1)

    def test_stream_guard_recovers_health_read_without_resubmitting_generation(self):
        client, output, checkpoint, received = self.generation('stream-health')
        manager, state, _ = self.lease()
        client.guard = lambda: manager.assert_held('S', state['lease_id'])
        # Initial health (including its final guard), admission, two READY reads
        # and download headers succeed.
        # The chunk's lease health body then fails once and succeeds at the same SHA.
        reads = [Response(HEALTH) for _ in range(6)] + [
            Response(read_error=requests.exceptions.ChunkedEncodingError('fixture-private')),
            Response(HEALTH), Response(HEALTH), Response(HEALTH)]
        with self.health_transport(reads), patch.object(staging_lease.time, 'sleep'):
            receipt = client.generate(output, 'fixture-meeting')
        self.assertTrue(receipt['evidence_valid'])
        self.assertEqual(len(self.calls), 10)
        self.assertEqual(sum(method == 'POST' for method, _ in received), 1)
        self.assertEqual(json.loads(checkpoint.read_text())['status'], 'READY')

    def test_existing_checkpoint_is_preserved_before_any_new_post(self):
        client, output, checkpoint, received = self.generation('existing')
        common.atomic_json(checkpoint, {'job_id': 'prior-job'})
        with self.assertRaises(common.ProofError): client.generate(output, 'fixture-meeting')
        self.assertEqual(json.loads(checkpoint.read_text()), {'job_id': 'prior-job'})
        self.assertEqual(received, [])


if __name__ == '__main__': unittest.main(verbosity=2)
