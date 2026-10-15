"""Astra regressions: real composition/files, offline health and publication delays."""
import io
import os
import sys
import tempfile
from offline_doubles import fixture_tempfile as tempfile
import unittest
import zipfile
from contextlib import redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import deck_client
import proof_common as common
import staging_deck
import staging_lease
from finalization_assertions import prepared_entrypoint
from test_health_admission import Response

A, B = 'ec3e9d07', '12345678'


class ObservationPublication(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        from offline_doubles import close_clock_witnesses
        self.addCleanup(close_clock_witnesses, self.root)
        self.clock = [100]
        self.health_reads = []
        self.manager = self.fresh()
        self.state = self.manager.acquire('S', 'offline Astra regression', 1)
        self.original = self.manager.state.read_bytes()
        self.receipt = self.manager.root / 'lease-receipts' / (self.state['lease_id'] + '.json')
        self.cancellation = self.manager.root / 'lease-cancellations' / (self.state['lease_id'] + '.json')
        self.calls = []
        self.client_versions = []

    def fresh(self):
        def health():
            self.health_reads.append(A)
            return A
        return staging_lease.LeaseManager(self.root / 'locks', health=health, now=lambda: self.clock[0])

    def release(self):
        return self.fresh().release('S', self.state['lease_id'])

    def assert_terminal(self):
        self.assertTrue(self.receipt.exists(), 'observed failure must be durable')
        invalid = common.read_json(self.receipt)
        self.assertFalse(invalid['evidence_valid'])
        first = self.receipt.read_bytes()
        self.assertEqual(self.manager.state.read_bytes(), self.original)
        self.clock[0] = 120
        with self.assertRaises(common.ProofError):
            self.fresh().assert_held('S', self.state['lease_id'])
        try:
            self.assertFalse(self.release()['evidence_valid'])
        except common.ProofError:
            pass
        self.assertEqual(self.receipt.read_bytes(), first)
        self.assertEqual(self.manager.state.read_bytes(), self.original)
        return invalid

    def entrypoint(self, versions, output='deck', *, cli=False):
        owner = self
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, 'w') as zipped:
            zipped.writestr('main.pptx', b'offline fixture')

        class Session:
            def close(self): pass
            def request(self, method, url, **kwargs):
                owner.calls.append((method, url))
                if url.endswith('/api/health'):
                    version = versions.pop(0)
                    owner.client_versions.append(version)
                    return Response({'status': 'ok', 'db': 'connected', 'version': version})
                if url.endswith('/csrf'): return Response({'csrfToken': 'fixture-csrf'})
                if url.endswith('/session'):
                    return Response({'user': {'id': 'fixture', 'role': 'CHAPTER_ADMIN', 'chapterId': 'chapter-a'}})
                if url.endswith('/credentials'): return Response({'ok': True})
                if url.endswith('/auto-generate'): return Response({'jobId': 'job-fixture'})
                if '/download?' in url: return Response(chunks=[archive.getvalue()])
                if '/jobs/job-fixture?' in url: return Response({'jobId': 'job-fixture', 'status': 'READY'})
                raise AssertionError('unexpected offline request')

        args = SimpleNamespace(lane='S', lease_id=self.state['lease_id'], chapter_id='chapter-a',
                               meeting='fixture-meeting', output=self.root / output, sequence='default', timeout=60)
        with patch.dict(os.environ, {'GG_PROOF_LOCK_ROOT': str(self.manager.root),
                                    'STAGING_CA_EMAIL': 'fixture@example.invalid',
                                    'STAGING_CA_PASSWORD': 'fixture-only'}), \
                patch.object(staging_deck, 'LeaseManager', self.fresh), \
                patch('requests.Session', Session), redirect_stdout(io.StringIO()):
            if cli:
                argv = [str(staging_deck.__file__), '--lane', args.lane, '--lease-id', args.lease_id,
                        '--chapter-id', args.chapter_id, '--meeting', args.meeting,
                        '--output', str(args.output), '--sequence', args.sequence, '--timeout', str(args.timeout)]
                with patch.object(sys, 'argv', argv): staging_deck.main()
            else:
                staging_deck.run(args)

    def test_entrypoint_client_drift_blocks_post_and_recovery_release(self):
        # Removing the observation binding permits a POST and valid B/B deck.
        with self.assertRaises(common.ProofError): self.entrypoint([B, B])
        self.assertEqual(self.client_versions, [B])
        self.assertFalse(any(url.endswith('/auto-generate') for _, url in self.calls))
        invalid = self.assert_terminal()
        self.assertEqual(invalid['version_after'], B)
        self.assertFalse((self.root / 'deck/deck-receipt.json').exists())

    def test_entrypoint_transient_a_b_a_with_second_guard_at_a_stays_invalid(self):
        # A guard sees A, the client sees B, a fresh manager still sees A.
        with self.assertRaises(common.ProofError): self.entrypoint([B, A])
        self.assertTrue(self.health_reads and all(v == A for v in self.health_reads))
        first = self.assert_terminal()
        self.assertEqual(first['version_after'], B)
        with self.assertRaises(common.ProofError): self.entrypoint([A, A], 'recovered')
        self.assertFalse(any(url.endswith('/auto-generate') for _, url in self.calls))

    def test_entrypoint_final_client_observation_invalidates_lease(self):
        with self.assertRaises(common.ProofError): self.entrypoint([A, B])
        self.assertEqual(sum(url.endswith('/auto-generate') for _, url in self.calls), 1)
        self.assertEqual(self.assert_terminal()['version_after'], B)
        self.assertFalse((self.root / 'deck/deck-receipt.json').exists())
        self.assertFalse(common.read_json(self.root / 'deck/INVALID.json')['evidence_valid'])

    def test_entrypoint_same_sha_still_completes_and_releases(self):
        # Same-SHA generation facts complete; acceptance/handoff now require an
        # independent controller. Keep the positive generation/hash assertions.
        receipt = prepared_entrypoint(self, [A, A])
        self.assertEqual(receipt['version_before'], A)
        self.assertEqual(sum(url.endswith('/auto-generate') for _, url in self.calls), 1)
        self.assertEqual(self.manager.state.read_bytes(), self.original)
        with self.assertRaises(common.ProofError): self.release()

    def test_observation_api_uses_supplied_sha_without_fetching_again(self):
        before = len(self.health_reads)
        self.manager.observe_health('S', self.state['lease_id'], A)
        with self.assertRaises(common.ProofError): self.manager.observe_health('S', self.state['lease_id'], B)
        self.assertEqual(len(self.health_reads), before)
        self.assertEqual(self.assert_terminal()['version_after'], B)

    def test_observation_requires_matching_owner_and_central_mutex(self):
        with self.assertRaises(common.ProofError): self.manager.observe_health('K', self.state['lease_id'], B)
        self.assertFalse(self.receipt.exists())
        with common.exclusive_lock(self.manager.guard):
            with self.assertRaises(common.ProofError): self.fresh().observe_health('S', self.state['lease_id'], B)
        self.assertFalse(self.receipt.exists())
        with self.assertRaises(common.ProofError): self.manager.observe_health('S', self.state['lease_id'], B)
        self.assertEqual(self.assert_terminal()['version_after'], B)

    def publication(self, target, observed):
        real_writer = staging_lease.atomic_json
        def delayed(path, value):
            real_writer(path, value)
            if path == target:
                # Delay AFTER real write/fsync/replace: validation before writing
                # cannot catch this boundary. Never intercept the observation file.
                self.clock[0] = observed
        return patch.object(staging_lease, 'atomic_json', delayed)

    def test_release_publication_crossing_expiry_invalidates_provisional_pass(self):
        with self.publication(self.receipt, 161):
            with self.assertRaises(common.ProofError): self.release()
        invalid = self.assert_terminal()
        self.assertIn('expired', invalid['invalidation_reason'])
        self.assertEqual(invalid['released_at'], 161)

    def test_release_publication_rollback_invalidates_provisional_pass(self):
        self.clock[0] = 150
        with self.publication(self.receipt, 149):
            with self.assertRaises(common.ProofError): self.release()
        self.assertIn('backwards', self.assert_terminal()['invalidation_reason'])

    def cancel_after_publication(self, target, observed, prior=False):
        if prior:
            self.clock[0] = 160
            with self.assertRaises(common.ProofError): self.manager.assert_held('S', self.state['lease_id'])
            first = self.receipt.read_bytes()
        self.clock[0] = 200
        with self.publication(target, observed):
            with self.assertRaises(common.ProofError): self.fresh().cancel_expired('ORC', self.state['lease_id'])
        self.assertEqual(self.manager.state.read_bytes(), self.original)
        invalid = common.read_json(self.receipt)
        self.assertFalse(invalid['evidence_valid'])
        if prior:
            self.assertEqual(self.receipt.read_bytes(), first)
        else:
            self.assertIn('backwards', invalid['invalidation_reason'])
        first = self.receipt.read_bytes()
        self.clock[0] = 210
        with self.assertRaises(common.ProofError): self.fresh().cancel_expired('ORC', self.state['lease_id'])
        self.assertEqual(self.receipt.read_bytes(), first)
        self.assertEqual(self.manager.state.read_bytes(), self.original)
        self.assertTrue(self.manager.handoff.exists())

    def test_cancellation_receipt_publication_rollback_retains_expired_lease(self):
        self.cancel_after_publication(self.cancellation, 199)

    def test_cancellation_receipt_publication_rollback_to_active_retains_lease(self):
        self.cancel_after_publication(self.cancellation, 159)

    def test_cancellation_primary_receipt_publication_revalidates_clock(self):
        self.cancel_after_publication(self.receipt, 199)

    def test_cancellation_delayed_publication_preserves_existing_first_failure(self):
        self.cancel_after_publication(self.cancellation, 199, prior=True)


if __name__ == '__main__':
    unittest.main(verbosity=2)
