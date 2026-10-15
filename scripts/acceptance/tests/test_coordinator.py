"""Coordinator must-fix regressions. Every COM/HTTP boundary is a double."""
import os
import inspect
import sys
import tempfile
from offline_doubles import fixture_tempfile as tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace, ModuleType
from unittest.mock import Mock, patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import proof_common as common
import staging_lease
import staging_deck
import render_slides
import deck_client

def render(*args, get_active, **kwargs):
    # Before the fix, exercise the original dispatch path to demonstrate unsafe Quit.
    if 'get_active' in inspect.signature(render_slides.render).parameters:
        kwargs['get_active'] = get_active
    kwargs.setdefault('lock_path', Path(os.environ.get('GG_PROOF_LOCK_ROOT', '.')) / 'powerpoint-render.lock')
    return render_slides.render(*args, **kwargs)

class Coordinator(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        from offline_doubles import close_clock_witnesses
        self.addCleanup(close_clock_witnesses, self.root)
        self.deck = self.root / 'main.pptx'
        self.deck.write_bytes(b'fixture')
        env = patch.dict(os.environ, {'GG_PROOF_LOCK_ROOT': str(self.root / 'shared')})
        env.start()
        self.addCleanup(env.stop)

    def test_missing_blank_or_unsafe_lock_root_precedes_all_work(self):
        invalid = [None, '', '   ', 'relative/locks', 'C:session-relative',
                   r'\\server\locks', '//server/locks', 'https://staging.letsdoitsmartly.com/locks',
                   str(self.root / 'bad') + '\n', str(self.root / '..' / 'locks'),
                   str(self.root / 'bad|locks'), str(self.root / 'bad:locks')]
        for value in invalid:
            with self.subTest(value=value), patch.dict(os.environ, {}, clear=True):
                if value is not None:
                    os.environ['GG_PROOF_LOCK_ROOT'] = value
                for action in ('acquire', 'status', 'release', 'cancel-expired'):
                    with patch.object(sys, 'argv', ['staging_lease.py', action]), patch.object(staging_lease, 'staging_health') as health:
                        with self.assertRaises(common.ProofError):
                            staging_lease.main()
                        health.assert_not_called()
                with patch.object(staging_deck, 'LeaseManager') as manager, patch.object(staging_deck, 'credentials') as credentials, patch.object(staging_deck, 'DeckClient') as client:
                    with self.assertRaises(common.ProofError):
                        staging_deck.run(SimpleNamespace())
                    manager.assert_not_called()
                    credentials.assert_not_called()
                    client.assert_not_called()
                dispatch, active = Mock(), Mock(return_value=None)
                with self.assertRaises(common.ProofError):
                    render(self.deck, self.root/'png', [1], dispatch=dispatch, get_active=active)
                dispatch.assert_not_called()
                active.assert_not_called()

    def test_two_sessions_use_the_same_configured_root_and_mutex(self):
        shared = str(self.root / 'shared')
        managers = []
        for session in ('rdp-A', 'agent-B'):
            with patch.dict(os.environ, {'TEMP': str(self.root/session), 'TMP': str(self.root/session), 'GG_PROOF_LOCK_ROOT': shared}):
                managers.append(staging_lease.LeaseManager())
        self.assertEqual(managers[0].root, self.root / 'shared')
        self.assertEqual(managers[0].guard, managers[1].guard)
        with common.exclusive_lock(managers[0].guard):
            with self.assertRaises(common.ProofError), common.exclusive_lock(managers[1].guard):
                pass

    def app(self, count=0):
        presentation = Mock()
        presentation.Slides.Count = 1
        def export(path, *args):
            Path(path).write_bytes(b'png')
        presentation.Slides.return_value.Export.side_effect = export
        app = Mock()
        counts = [count]
        type(app.Presentations).Count = property(lambda _: counts[0])
        def opened(*args, **kwargs):
            counts[0] += 1
            return presentation
        app.Presentations.Open.side_effect = opened
        presentation.Close.side_effect = lambda: counts.__setitem__(0, counts[0]-1)
        return app, presentation, counts

    def test_active_user_powerpoint_refused_without_dispatch_open_or_quit(self):
        app, presentation, _ = self.app(1)
        dispatch = Mock(return_value=app)
        with self.assertRaises(common.ProofError):
            render(self.deck, self.root/'png', [1], dispatch=dispatch, get_active=Mock(return_value=app))
        dispatch.assert_not_called()
        app.Presentations.Open.assert_not_called()
        app.Quit.assert_not_called()
        presentation.Close.assert_not_called()

    def test_attach_race_nonzero_presentations_never_open_or_quit(self):
        app, presentation, _ = self.app(1)
        with self.assertRaises(common.ProofError):
            render(self.deck, self.root/'png', [1], dispatch=Mock(return_value=app), get_active=Mock(return_value=None))
        app.Presentations.Open.assert_not_called()
        app.Quit.assert_not_called()
        presentation.Close.assert_not_called()

    def test_probe_and_startup_failures_never_quit_uncertain_instance(self):
        app, presentation, _ = self.app()
        for stage in ('probe', 'dispatch', 'count', 'open'):
            with self.subTest(stage=stage):
                active = Mock(return_value=None)
                dispatch = Mock(return_value=app)
                if stage == 'probe': active.side_effect = RuntimeError('probe unavailable')
                if stage == 'dispatch': dispatch.side_effect = RuntimeError('startup failed')
                if stage == 'count': type(app.Presentations).Count = property(lambda _: (_ for _ in ()).throw(RuntimeError('count failed')))
                if stage == 'open':
                    type(app.Presentations).Count = property(lambda _: 0)
                    app.Presentations.Open.side_effect = RuntimeError('open failed')
                with self.assertRaises(common.ProofError):
                    render(self.deck, self.root/'png', [1], dispatch=dispatch, get_active=active)
                app.Quit.assert_not_called()
                presentation.Close.assert_not_called()

    def test_racing_user_deck_during_export_prevents_quit_but_closes_own_deck(self):
        app, presentation, counts = self.app()
        presentation.Slides.return_value.Export.side_effect = lambda *args: counts.__setitem__(0, 2)
        with self.assertRaises(common.ProofError):
            render(self.deck, self.root/'png', [1], dispatch=Mock(return_value=app), get_active=Mock(return_value=None))
        presentation.Close.assert_called_once()
        app.Quit.assert_not_called()

    def test_owned_cleanup_closes_only_our_deck_and_quits_with_lock_held(self):
        app, presentation, counts = self.app()
        lock = self.root/'shared/powerpoint-render.lock'
        app.Quit.side_effect = lambda: self.assertTrue(lock.exists())
        receipt = render(self.deck, self.root/'png', [1], dispatch=Mock(return_value=app), get_active=Mock(return_value=None))
        self.assertTrue(receipt['evidence_valid'])
        presentation.Close.assert_called_once()
        app.Quit.assert_called_once()
        self.assertEqual(counts, [0])
        self.assertFalse(lock.exists())

    def test_live_defaults_refuse_localhost_and_host_lookalikes_before_transport(self):
        for url in ('http://localhost:22', 'https://localhost', 'https://kronos.letsdoitsmartly.com',
                    'https://127.0.0.1', 'https://[::1]', 'https://2130706433',
                    'https://bni.letsdoitsmartly.com?@staging.letsdoitsmartly.com',
                    'https://user@staging.letsdoitsmartly.com?@localhost'):
            with self.subTest(url=url):
                with self.assertRaises(common.ProofError): common.guard_url(url)
                with patch('requests.Session') as session:
                    with self.assertRaises(common.ProofError): deck_client.DeckClient(url, 'chapter-a', Mock())
                    session.assert_not_called()
        self.assertEqual(common.guard_url('http://localhost:43173', test_only_localhost=True), 'http://localhost:43173')
        with self.assertRaises(common.ProofError):
            deck_client.DeckClient('http://localhost:43173', 'chapter-a', Mock(), test_only_localhost=True)



class NativeProbe(unittest.TestCase):
    def test_get_active_object_refuses_every_error_except_not_running(self):
        client = ModuleType('win32com.client')
        parent = ModuleType('win32com')
        parent.client = client
        errors = ModuleType('pywintypes')
        class ComError(Exception):
            def __init__(self, hresult): self.hresult = hresult
        errors.com_error = ComError
        client.GetActiveObject = Mock(return_value=object())
        with patch.dict(sys.modules, {'win32com': parent, 'win32com.client': client, 'pywintypes': errors}):
            self.assertIsNotNone(render_slides.inactive_powerpoint())
            client.GetActiveObject.assert_called_once_with('PowerPoint.Application')
            client.GetActiveObject.side_effect = ComError(-2147221021)
            self.assertIsNone(render_slides.inactive_powerpoint())
            client.GetActiveObject.side_effect = ComError(-2147024891)
            with self.assertRaises(common.ProofError): render_slides.inactive_powerpoint()

if __name__ == '__main__': unittest.main(verbosity=2)
