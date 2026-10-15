"""Offline contract tests. No campaign host or secrets are contacted."""
import importlib
import io
import json
import os
import sys
import tempfile
from offline_doubles import fixture_tempfile as tempfile
import threading
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch
from finalization_assertions import prepared_lease, rejected_release

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))


def module(name):
    try:
        return importlib.import_module(name)
    except ModuleNotFoundError as error:
        raise AssertionError(f"Required tool {name} is not implemented") from error


class Contracts(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        from offline_doubles import close_clock_witnesses
        self.addCleanup(close_clock_witnesses, self.root)
        env = patch.dict(os.environ, {'GG_PROOF_LOCK_ROOT': str(self.root / 'central')})
        env.start()
        self.addCleanup(env.stop)

    def test_staging_and_local_entrypoints_exist(self):
        for name in ('staging_lease', 'staging_deck', 'render_slides', 'pptx_facts'):
            with self.subTest(name=name):
                self.assertTrue((TOOLS / (name + '.py')).is_file(), f'Missing {name}')

    def test_exclusive_lock_rejects_other_copies_and_preserves_owner(self):
        m = module('proof_common')
        path = self.root / 'render.lock'
        with m.exclusive_lock(path):
            with self.assertRaises(m.ProofError):
                with m.exclusive_lock(path):
                    pass
            self.assertTrue(path.exists())
        self.assertFalse(path.exists())

    def test_abandoned_lock_is_never_reclaimed(self):
        m = module('proof_common')
        path = self.root / 'render.lock'
        path.write_text('old owner')
        with self.assertRaises(m.ProofError):
            with m.exclusive_lock(path):
                pass
        self.assertEqual(path.read_text(), 'old owner')

    def lease(self):
        m = module('staging_lease')
        clock = [1000.0]
        health = ['ec3e9d07']
        manager = m.LeaseManager(self.root / 'central', health=lambda: health[0], now=lambda: clock[0])
        return m, manager, clock, health

    def test_lease_mutual_exclusion_expiry_lane_and_limit(self):
        m, manager, clock, health = self.lease()
        for minutes in (0, -1, 31):
            with self.assertRaises(m.ProofError):
                manager.acquire('J', 'deck proof', minutes)
        lease = manager.acquire('J', 'deck proof', 30)
        with self.assertRaises(m.ProofError):
            manager.acquire('K', 'another proof', 1)
        manager.assert_held('J', lease['lease_id'])
        with self.assertRaises(m.ProofError):
            manager.assert_held('K', lease['lease_id'])
        clock[0] = 2800
        with self.assertRaises(m.ProofError):
            manager.assert_held('J', lease['lease_id'])
        with self.assertRaises(m.ProofError):
            manager.acquire('J', 'cannot steal expired', 1)
        with self.assertRaises(m.ProofError):
            manager.cancel_expired('J', lease['lease_id'])
        receipt = prepared_lease(self, lambda: manager.cancel_expired('ORC', lease['lease_id']), manager, lease, cancelled=True)
        self.assertFalse(receipt['evidence_valid'])
        self.assertIsNone(manager.status())

    def test_drift_voids_release_receipt(self):
        m, manager, clock, health = self.lease()
        lease = manager.acquire('J', 'deck proof', 1)
        health[0] = '12345678'
        with self.assertRaises(m.ProofError):
            manager.assert_held('J', lease['lease_id'])
        receipt = rejected_release(self, manager, lease)
        self.assertEqual(receipt['version_before'], 'ec3e9d07')
        self.assertEqual(receipt['version_after'], '12345678')
        self.assertFalse(receipt['evidence_valid'])
        self.assertEqual(manager.status(), lease)

    def test_release_wrong_id_cannot_remove_another_lease(self):
        m, manager, clock, health = self.lease()
        lease = manager.acquire('J', 'proof', 1)
        with self.assertRaises(m.ProofError):
            manager.release('J', 'wrong')
        self.assertEqual(manager.status()['lease_id'], lease['lease_id'])

    def test_atomic_lease_acquire_threads_only_one_wins(self):
        m, manager, clock, health = self.lease()
        barrier = threading.Barrier(4)
        winners = []
        def acquire():
            barrier.wait()
            try:
                winners.append(manager.acquire('J', 'race', 1))
            except m.ProofError:
                pass
        threads = [threading.Thread(target=acquire) for _ in range(4)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(len(winners), 1)

    def make_zip(self, entries):
        path = self.root / 'deck.zip'
        with zipfile.ZipFile(path, 'w') as archive:
            for name, value in entries:
                archive.writestr(name, value)
        return path

    def test_safe_extract_keeps_main_and_presentations_and_hashes(self):
        m = module('proof_common')
        path = self.make_zip([('main.pptx', b'main'), ('presentations/linked.pptx', b'linked')])
        out = self.root / 'out'
        facts = m.extract_deck(path, out)
        self.assertEqual((out / 'presentations/linked.pptx').read_bytes(), b'linked')
        self.assertEqual(facts['main.pptx'], '0d6e4079e36703ebd37c00722f5891d28b0e2811dc114b129215123adcce3605')

    def test_extract_rejects_traversal_absolute_duplicate_and_missing_main(self):
        m = module('proof_common')
        for entries in ([('../escaped', b'x'), ('main.pptx', b'm')],
                        [('C:/escaped', b'x'), ('main.pptx', b'm')],
                        [('MAIN.pptx', b'x'), ('main.pptx', b'm')],
                        [('presentations/a.pptx', b'x')],
                        [('main.pptx', b'm'), ('/absolute', b'x')],
                        [('main.pptx', b'm'), ('presentations\\..\\escape', b'x')]):
            with self.subTest(entries=entries):
                out = self.root / 'out'
                with self.assertRaises(m.ProofError):
                    m.extract_deck(self.make_zip(entries), out)
                self.assertFalse(out.exists())

    def test_extract_budget_and_existing_output(self):
        m = module('proof_common')
        path = self.make_zip([('main.pptx', b'12345')])
        with self.assertRaises(m.ProofError):
            m.extract_deck(path, self.root / 'out', max_bytes=4)
        out = self.root / 'existing'
        out.mkdir()
        (out / 'keep').write_text('keep')
        with self.assertRaises(m.ProofError):
            m.extract_deck(path, out)
        self.assertEqual((out / 'keep').read_text(), 'keep')

    def test_request_policy_rejects_external_redirect_query_and_other_writes(self):
        m = module('deck_client')
        policy = m.RequestPolicy('https://staging.letsdoitsmartly.com', 'chapter-a')
        accepted = [('GET', '/api/auth/csrf'), ('POST', '/api/auth/callback/credentials'),
                    ('GET', '/api/auth/session'), ('GET', '/api/health'),
                    ('POST', '/api/ppt/auto-generate'),
                    ('GET', '/api/ppt/jobs/job-123?chapterId=chapter-a'),
                    ('GET', '/api/ppt/jobs/job-123/download?chapterId=chapter-a')]
        for method, path in accepted:
            self.assertEqual(policy.url(method, path), policy.base + path)
        for method, path in [('GET', 'https://evil.invalid/api/auth/csrf'),
                             ('GET', '//evil.invalid/api/auth/csrf'),
                             ('GET', '/api/ppt/jobs/job-123?chapterId=chapter-b'),
                             ('GET', '/api/ppt/jobs/job-123?chapterId=chapter-a&x=1'),
                             ('DELETE', '/api/ppt/jobs/job-123'),
                             ('POST', '/api/settings'), ('GET', '/api/ppt/jobs/a%2fb')]:
            with self.subTest(path=path), self.assertRaises(m.ProofError):
                policy.url(method, path)

    def test_redaction_hides_credentials_and_personal_contact_fields(self):
        m = module('proof_common')
        result = m.redact('person@example.invalid +91 98765 43210 password=opaque-value token: opaque-token')
        for private in ('person@', '98765', 'opaque-value', 'opaque-token'):
            self.assertNotIn(private, result)

    def test_redaction_handles_quoted_cookie_fields_and_credential_urls(self):
        m = module('proof_common')
        result = m.redact('{"cookie": "opaque-cookie", "password": "opaque-pass", "authorization": "Bearer opaque-auth"} https://login:opaque-url@registry.invalid')
        for private in ('opaque-cookie', 'opaque-pass', 'opaque-auth', 'opaque-url'):
            self.assertNotIn(private, result)

    def test_http_generation_roundtrip_no_redirects_guard_every_request(self):
        m = module('deck_client')
        from http.server import BaseHTTPRequestHandler
        from offline_doubles import HandlerSession
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, 'w') as z:
            z.writestr('main.pptx', b'main')
            z.writestr('presentations/card.pptx', b'card')
        received = []
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass
            def do_GET(self):
                received.append(('GET', self.path))
                self.send_response(200)
                self.end_headers()
                if self.path == '/api/auth/csrf':
                    value = {'csrfToken': 'fixture-csrf'}
                elif self.path == '/api/auth/session':
                    value = {'user': {'id': 'fixture', 'role': 'CHAPTER_ADMIN', 'chapterId': 'chapter-a'}}
                elif self.path.endswith('/download?chapterId=chapter-a'):
                    self.wfile.write(archive.getvalue())
                    return
                elif self.path.startswith('/api/ppt/jobs/job-123'):
                    value = {'jobId': 'job-123', 'status': 'READY', 'slidesCount': 1}
                else:
                    value = {'status': 'ok', 'db': 'connected', 'version': 'ec3e9d07'}
                self.wfile.write(json.dumps(value).encode())
            def do_POST(self):
                received.append(('POST', self.path))
                body = self.rfile.read(int(self.headers.get('Content-Length', '0')))
                if self.path == '/api/auth/callback/credentials' and self.headers.get('X-Auth-Return-Redirect') != '1':
                    # Installed Auth.js v5 returns 302 unless this header is set.
                    self.send_response(302)
                    self.send_header('Location', '/')
                    self.end_headers()
                    return
                self.send_response(200)
                self.end_headers()
                if self.path == '/api/ppt/auto-generate':
                    payload = json.loads(body)
                    if payload != {'chapterId': 'chapter-a', 'meetingDate': '14 October 2026', 'weeklyMembers': [], 'sequenceId': None}:
                        self.wfile.write(b'{}')
                        return
                    value = {'jobId': 'job-123', 'status': 'QUEUED',
                             'statusUrl': '/api/ppt/jobs/job-123?chapterId=chapter-a',
                             'downloadUrl': '/api/ppt/jobs/job-123/download?chapterId=chapter-a'}
                else:
                    value = {'ok': True}
                self.wfile.write(json.dumps(value).encode())
        session = HandlerSession(Handler)
        origin = 'https://staging.letsdoitsmartly.com'
        guards = []
        client = m.DeckClient(origin, 'chapter-a', guard=lambda: guards.append(True), session=session)
        self.addCleanup(client.close)
        client.login(('fixture-login', 'fixture-password'))
        receipt = client.generate(self.root / 'deck', '14 October 2026', sequence=None, poll_seconds=0)
        self.assertTrue(receipt['evidence_valid'])
        self.assertEqual(receipt['request_origin'], origin)
        self.assertEqual(receipt['version_before'], 'ec3e9d07')
        self.assertEqual(receipt['version_after'], 'ec3e9d07')
        self.assertEqual((self.root / 'deck' / 'presentations/card.pptx').read_bytes(), b'card')
        self.assertEqual(sum(1 for verb, path in received if verb == 'POST' and path == '/api/ppt/auto-generate'), 1)
        self.assertEqual(sum(1 for verb, path in received if path.startswith('/api/ppt/jobs/job-123?')), 2)
        self.assertGreaterEqual(len(guards), len(received))
        self.assertFalse(list(self.root.glob('*.zip')))
        self.assertNotIn('fixture-password', json.dumps(receipt))
        # Exercise the repo staging entrypoint with the real lease and local HTTP.
        staging = module('staging_deck')
        lease_module = module('staging_lease')
        manager = lease_module.LeaseManager(self.root / 'central', health=lambda: 'ec3e9d07')
        lease = manager.acquire('J', 'offline staging-mode contract', 1)
        def fixture_credentials(environment):
            if environment != 'staging':
                raise AssertionError('Production credentials must never be consumed')
            return ('fixture-login', 'fixture-password')
        args = ['staging_deck.py', '--lane', 'J', '--lease-id', lease['lease_id'],
                '--chapter-id', 'chapter-a', '--meeting', '14 October 2026',
                '--sequence', 'current', '--output', str(self.root / 'staging-entrypoint')]
        with patch.object(sys, 'argv', args), patch.object(staging, 'STAGING', origin), \
                patch('requests.Session', return_value=session), \
                patch.object(staging, 'LeaseManager', lambda: manager), \
                patch.object(staging, 'credentials', fixture_credentials):
            with self.assertRaises(module('proof_common').ReconciliationRequired): staging.main()
        self.assertEqual((self.root / 'staging-entrypoint/main.pptx').read_bytes(), b'main')
        receipt = module('proof_common').read_json(self.root / 'staging-entrypoint/deck-receipt.json')
        self.assertFalse(receipt['evidence_valid'])
        self.assertEqual(receipt['acceptance_status'], 'UNKNOWN')
        with self.assertRaises(module('proof_common').ProofError): manager.release('J', lease['lease_id'])

    def test_http_guard_prevents_network_and_redirect_fails_closed(self):
        m = module('deck_client')
        calls = []
        class Response:
            status_code = 302
            headers = {'Location': 'https://evil.invalid'}
            def close(self):
                pass
        class Session:
            def request(self, *args, **kwargs):
                calls.append(kwargs)
                return Response()
            def close(self):
                pass
        def denied():
            raise m.ProofError('No lease')
        client = m.DeckClient('https://staging.letsdoitsmartly.com', 'chapter-a', guard=denied, session=Session())
        with self.assertRaises(m.ProofError):
            client.request('GET', '/api/auth/csrf')
        self.assertEqual(calls, [])
        client.guard = lambda: None
        with self.assertRaises(m.ProofError):
            client.request('GET', '/api/auth/csrf')
        self.assertFalse(calls[0]['allow_redirects'])



    def test_render_blocker_prevents_com_from_starting(self):
        m = module('render_slides')
        common = module('proof_common')
        lock = self.root / 'render.lock'
        common.atomic_json(lock.with_suffix('.blocked.json'), {'evidence_valid': False})
        deck = self.root / 'main.pptx'
        deck.write_bytes(b'test')
        calls = []
        with self.assertRaises(m.ProofError):
            m.render(deck, self.root / 'png', [1], lock_path=lock, dispatch=lambda name: calls.append(name))
        self.assertEqual(calls, [])

    def test_render_success_hashes_pngs_and_cleanup_failure_blocks_future_drivers(self):
        m = module('render_slides')
        lock = self.root / 'render.lock'
        deck = self.root / 'main.pptx'
        deck.write_bytes(b'fixture')
        class FakeSlide:
            def Export(self, path, format, width, height):
                if (format, width, height) != ('PNG', 1600, 900):
                    raise ValueError()
                Path(path).write_bytes(b'fixture-png')
        class Collection:
            Count = 2
            def __call__(self, index):
                return FakeSlide()
        class Presentation:
            Slides = Collection()
            def Close(self):
                pass
        class Presentations:
            Count = 0
            def Open(self, *args, **kwargs):
                return Presentation()
        presentations = Presentations()
        class App:
            Presentations = presentations
            def Quit(self):
                pass
        result = m.render(deck, self.root / 'success', [2], lock_path=lock, dispatch=lambda name: App(), get_active=lambda: None)
        self.assertEqual(list(result['png_sha256']), ['slide-002.png'])
        self.assertTrue(result['evidence_valid'])
        class BrokenApp(App):
            def Quit(self):
                raise RuntimeError('private COM details')
        with self.assertRaises(m.ProofError):
            m.render(deck, self.root / 'failed', [1], lock_path=lock, dispatch=lambda name: BrokenApp(), get_active=lambda: None)
        self.assertTrue(lock.with_suffix('.blocked.json').exists())
        self.assertTrue((self.root / 'failed/INVALID.json').exists())

    def test_health_expectation_cannot_accept_a_new_sha(self):
        m = module('deck_client')
        class Response:
            status_code = 200
            def json(self):
                return {'status': 'ok', 'db': 'connected', 'version': '12345678'}
            def close(self):
                pass
        class Session:
            def request(self, *args, **kwargs):
                return Response()
        client = m.DeckClient('https://staging.letsdoitsmartly.com', 'chapter-a', lambda: None, session=Session(), expected_version='ec3e9d07')
        with self.assertRaises(m.ProofError):
            client.health()

    def test_facts_group_transform_manifest_order_and_title_selection(self):
        m = module('pptx_facts')
        renderer = module('render_slides')
        from pptx import Presentation
        from pptx.util import Inches
        deck = Presentation()
        slide = deck.slides.add_slide(deck.slide_layouts[5])
        slide.shapes.title.text = 'Weekly Chapter'
        group = slide.shapes.add_group_shape()
        first = group.shapes.add_textbox(Inches(1), Inches(2), Inches(2), Inches(1))
        first.text = 'First'
        second = group.shapes.add_textbox(Inches(3), Inches(2), Inches(2), Inches(1))
        second.text = 'Second'
        group.width = Inches(8)
        group.left = Inches(2)
        path = self.root / 'main.pptx'
        deck.save(path)
        cards = {'Weekly': [{'slide': 1, 'shape_id': second.shape_id, 'member_ref': 'second'},
                            {'slide': 1, 'shape_id': first.shape_id, 'member_ref': 'first'}]}
        result = m.read_facts(path, cards)
        row = next(row for row in result['slides'][0]['shapes'] if row['id'] == first.shape_id)
        self.assertEqual(row['absolute_box_emu'], [1828800, 1828800, 3657600, 914400])
        self.assertEqual([row['member_ref'] for row in result['card_sequence']['Weekly']], ['first', 'second'])
        self.assertEqual(renderer.select_slides(path, [], 'weekly'), [1])
        with self.assertRaises(renderer.ProofError):
            renderer.select_slides(path, [], 'missing')
        with self.assertRaises(m.ProofError):
            m.read_facts(path, {'Weekly': [{'slide': 2, 'shape_id': 999, 'member_ref': 'missing'}]})

    def test_title_search_handles_template_textbox_without_title_placeholder(self):
        m = module('render_slides')
        from pptx import Presentation
        from pptx.util import Inches
        deck = Presentation()
        slide = deck.slides.add_slide(deck.slide_layouts[6])
        slide.shapes.add_textbox(0, 0, Inches(5), Inches(1)).text = 'For Adding Value To The Chapter'
        path = self.root / 'main.pptx'
        deck.save(path)
        self.assertEqual(m.select_slides(path, [], 'For Adding Value'), [1])

    def test_renderer_closes_and_quits_on_export_failure_and_keeps_lock_during_com(self):
        m = module('render_slides')
        events = []
        lock = self.root / 'render.lock'
        class Slide:
            def Export(self, *args):
                events.append(('export', args[1:]))
                raise RuntimeError('COM private failure')
        class SlideCollection:
            Count = 1
            def __call__(self, index):
                return Slide()
        class Presentation:
            Slides = SlideCollection()
            def Close(self):
                events.append('close')
        class PresentationCollection:
            Count = 0
            def Open(self, path, **kwargs):
                self_outer.assertTrue(lock.exists())
                self_outer.assertEqual(kwargs, {'ReadOnly': True, 'WithWindow': False})
                return Presentation()
        class App:
            Presentations = PresentationCollection()
            def Quit(self):
                events.append('quit')
        self_outer = self
        deck = self.root / 'main.pptx'
        deck.write_bytes(b'test')
        with self.assertRaises(m.ProofError):
            m.render(deck, self.root / 'png', [1], lock_path=lock, dispatch=lambda name: App(), get_active=lambda: None)
        self.assertEqual(events, [('export', ('PNG', 1600, 900)), 'close', 'quit'])
        self.assertFalse(lock.exists())

    def test_facts_real_pptx_text_geometry_picture_line_and_card_manifest(self):
        m = module('pptx_facts')
        from pptx import Presentation
        from pptx.util import Inches
        from pptx.enum.shapes import MSO_AUTO_SHAPE_TYPE
        from pptx.oxml.xmlchemy import OxmlElement
        deck = Presentation()
        slide = deck.slides.add_slide(deck.slide_layouts[5])
        slide.shapes.title.text = 'Weekly'
        shape = slide.shapes.add_shape(MSO_AUTO_SHAPE_TYPE.RECTANGLE, Inches(1), Inches(2), Inches(3), Inches(1))
        shape.text = 'No Photo'
        line = OxmlElement('a:ln')
        line.set('w', '76200')
        shape._element.spPr.append(line)
        slide.shapes.add_textbox(0, 0, Inches(1), Inches(1)).text = 'person@example.invalid'
        path = self.root / 'main.pptx'
        deck.save(path)
        facts = m.read_facts(path, {'Weekly': [{'slide': 1, 'shape_id': shape.shape_id, 'member_ref': 'fixture-member'}]})
        self.assertEqual(facts['slides'][0]['title'], 'Weekly')
        card = next(row for row in facts['slides'][0]['shapes'] if row['id'] == shape.shape_id)
        self.assertEqual(card['line_width_emu'], 76200)
        self.assertEqual(card['box_emu'], [914400, 1828800, 2743200, 914400])
        self.assertEqual(card['kind'], 'no_photo')
        self.assertEqual(facts['card_sequence']['Weekly'][0]['member_ref'], 'fixture-member')
        self.assertNotIn('person@', json.dumps(facts))


if __name__ == '__main__':
    unittest.main(verbosity=2)
