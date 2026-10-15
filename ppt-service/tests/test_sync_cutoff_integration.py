"""Real synchronous rendering retains only the supplied valid report cutoff."""
import json
import sys
from pathlib import Path

import pytest
from pptx import Presentation

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app as app_module


@pytest.fixture
def sync_payload(tmp_path, monkeypatch):
    monkeypatch.setattr(app_module, 'cleanup_old_downloads', lambda: None)
    monkeypatch.setattr(app_module, 'DOWNLOADS_DIR', str(tmp_path))
    fixture = Path(__file__).parent / 'fixtures' / 'renderer_exception_fixture.json'
    return json.loads(fixture.read_text(encoding='utf-8'))


@pytest.mark.parametrize('cutoff', [None, '2026-12-31T16:00:00.000Z', '2026-12-31T16:11:00.000Z'],
                         ids=['legacy', 'computed', 'rt-lock'])
def test_sync_omission_retains_effective_cutoff(tmp_path, sync_payload, cutoff):
    """Dropping payload cutoff forwarding loses computed and RT_LOCK context."""
    if cutoff is not None:
        sync_payload['report_cutoff'] = cutoff
    response = app_module.app.test_client().post('/generate-full', json=sync_payload)
    assert response.status_code == 200
    assert response.json['slide_keys'] == ['fixture_before', 'fixture_after']
    assert response.json['warnings'] == [{
        'code': 'SLIDE_OMITTED', 'slideKey': 'fixture_exception',
        'label': 'Broken Slide With Exception', 'reason': 'The slide could not be built.',
        **({'cutoffDate': cutoff} if cutoff is not None else {}),
    }]
    assert response.json['slides_count'] == 2
    deck = Presentation(tmp_path / response.json['filename'])
    assert len(deck.slides) == 2
    texts = ['\n'.join(shape.text for shape in slide.shapes if shape.has_text_frame)
             for slide in deck.slides]
    assert 'Before Slide' in texts[0] and 'After Slide' in texts[1]


@pytest.mark.parametrize('cutoff', [None, '', '2026-08-25', '2026-02-30T16:00:00Z',
                                  '2026-08-25T16:00:00', '2026-08-25 16:00:00Z',
                                  '2026-08-25T24:00:00Z', '2026-08-25T16:60:00Z',
                                  '2026-08-25T16:00:00+24:00', '2026-08-25T16:00:00+05:60',
                                  '2026-08-25T16:00:00Z /private/member.jpg',
                                  'Traceback C:\\private\\member.jpg', 42, {}, [], False])
def test_sync_omission_ignores_invalid_cutoff_and_never_uses_meeting_date(sync_payload, cutoff):
    """Arbitrary payload context must never enter a public warning or replace cutoff."""
    sync_payload.update(report_cutoff=cutoff, meetingDate='2026-12-31', meeting_date='2026-12-31')
    response = app_module.app.test_client().post('/generate-full', json=sync_payload)
    assert response.status_code == 200
    assert response.json['slide_keys'] == ['fixture_before', 'fixture_after']
    assert response.json['warnings'] == [{
        'code': 'SLIDE_OMITTED', 'slideKey': 'fixture_exception',
        'label': 'Broken Slide With Exception', 'reason': 'The slide could not be built.',
    }]


@pytest.mark.parametrize('cutoff', ['2026-08-25T21:30:00+05:30', '2028-02-29T16:00Z',
                                  '2026-08-25T16:00:00.123456789-04:00'])
def test_sync_omission_preserves_valid_iso_cutoff_verbatim(sync_payload, cutoff):
    sync_payload['report_cutoff'] = cutoff
    response = app_module.app.test_client().post('/generate-full', json=sync_payload)
    assert response.status_code == 200
    assert response.json['warnings'][0]['cutoffDate'] == cutoff


def test_sync_omission_without_cutoff_never_uses_meeting_date(sync_payload):
    sync_payload.update(meetingDate='2026-12-31', meeting_date='2026-12-31')
    response = app_module.app.test_client().post('/generate-full', json=sync_payload)
    assert response.status_code == 200
    assert 'cutoffDate' not in response.json['warnings'][0]


def test_sync_warning_redacts_private_labels_and_renderer_exceptions(sync_payload, monkeypatch):
    import slide_templates
    original = slide_templates.TEMPLATE_MAP['title_only']

    def renderer(prs, data):
        if isinstance(data.get('title'), dict):
            raise RuntimeError('Traceback C:\\private\\member.jpg /private/layout.json')
        return original(prs, data)

    monkeypatch.setitem(slide_templates.TEMPLATE_MAP, 'title_only', renderer)
    sync_payload['custom_slide_defs'][1]['label'] = '/private/member.jpg'
    sync_payload['report_cutoff'] = '2026-12-31T16:11:00.000Z'
    response = app_module.app.test_client().post('/generate-full', json=sync_payload)
    assert response.status_code == 200
    assert response.json['slide_keys'] == ['fixture_before', 'fixture_after']
    assert response.json['warnings'] == [{
        'code': 'SLIDE_OMITTED', 'slideKey': 'fixture_exception', 'label': 'fixture_exception',
        'reason': 'The slide could not be built.', 'cutoffDate': '2026-12-31T16:11:00.000Z',
    }]
    public = json.dumps(response.json)
    assert '/private/' not in public and 'Traceback' not in public and 'C:\\private' not in public
