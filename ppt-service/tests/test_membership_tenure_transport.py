"""Real occupied renderer -> generation result -> durable public advisory."""
import json
import sys
from pathlib import Path
from zipfile import ZipFile
import io

import pytest
from flask import Flask
from pptx import Presentation
from pptx.util import Emu

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from full_generation import (GenerationResult, build_slides_config, generate_full_deck,
                             generation_warnings)
from membership_tenure import TENURE_SHAPE_NAME
from ppt_jobs.manager import PptJobManager
from ppt_jobs.models import JobRequest, JobStatus
from ppt_jobs.routes import create_jobs_blueprint
from ppt_jobs.store import JobStore

REASON = 'The membership tenure could not be shown because its area is occupied.'
MISMATCH = 'The existing membership tenure does not match the current member tenure.'

WEEKLY = 'slide_46_weekly_presentation'
RT = 'slide_66_referrals_testimonials'
CARD_CASES = [(WEEKLY, 'two_warnings'), (RT, 'two_warnings'),
              (WEEKLY, 'clean_last'), (RT, 'clean_last'),
              (WEEKLY, 'nameless_power_slot'), (RT, 'fff_last')]


def _cards_payload(root, tail='two_warnings', copied=False):
    """Use the rules-based generator's _cards envelope and real catalog ids."""
    common = {'company': 'Fixture Company', 'business_type': 'Fixture Category',
              'photo': '', 'photo_crop_x': None, 'photo_crop_y': None,
              'photo_crop_zoom': None, 'company_logo': '', 'video_path': '',
              'productServiceVideo': '', 'productPhotos': [],
              'timer': '30' if root == WEEKLY else '15', 'show_timer': False,
              'next_presenter': '', 'photo_ring_color': None,
              'membership_tenure_text': '5 Years In BNI'}
    if root == RT:
        common.update(referrals='0', one_to_ones='1', ceus='0')
    else:
        common['audio_file'] = None
    cards = [{**common, 'member_id': 'member-a', 'name': 'Ada Fixture'},
             {**common, 'member_id': 'member-b', 'name': 'Grace Fixture'}]
    if tail == 'nameless_power_slot':
        cards.append({'__unit': 'power_slot', 'title': 'Power Slot',
                      'media_path': '', 'media_type': 'image', 'next_presenter': ''})
    elif tail == 'fff_last':
        cards.append({'__unit': 'fff', 'name': 'Final Fff Presenter', 'photo': '',
                      'title': 'Fastest Finger First', 'next_presenter': ''})
    origin = 'slide_copy_tenure' if copied else root
    payload = {'slides': {root: {'_cards': cards}},
               'enabled': {'__strict__': True, root: not copied}, 'slide_order': [origin]}
    if copied:
        payload['enabled'][origin] = True
        payload['slide_copies'] = [{'id': origin, 'copy_of': root, 'label': 'Repeat Members'}]
    label = 'Repeat Members' if copied else (
        'Weekly Presentation Member Slides' if root == WEEKLY else 'Referrals & Testimonials')
    return payload, origin, label


@pytest.fixture
def member_obstructions(monkeypatch):
    """Add real occupied/mismatched shapes after the actual member builder."""
    import slide_templates

    def install(template, kind, member_ids):
        original = slide_templates.TEMPLATE_MAP[template]

        def builder(prs, data):
            slide = original(prs, data)
            if data.get('member_id') in member_ids:
                box = slide.shapes.add_textbox(Emu(4249383), Emu(5869075),
                                               Emu(1791375), Emu(731520))
                box.name = TENURE_SHAPE_NAME if kind == 'mismatch' else '/private/occupied.png'
                box.text = 'Private shape text'
            return slide

        monkeypatch.setitem(slide_templates.TEMPLATE_MAP, template, builder)

    return install


@pytest.mark.parametrize('root,tail', CARD_CASES)
@pytest.mark.parametrize('copied', [False, True])
@pytest.mark.parametrize('kind', ['blocked', 'mismatch'])
def test_cards_diagnostics_bind_each_physical_member_and_keep_real_deduplication(
        tmp_path, member_obstructions, root, tail, copied, kind):
    payload, origin, label = _cards_payload(root, tail, copied)
    template = 'weekly_presentation' if root == WEEKLY else 'referrals_testimonials'
    affected = ['member-a', 'member-b'] if tail == 'two_warnings' else ['member-a']
    member_obstructions(template, kind, affected)
    configs = build_slides_config(payload)
    # This shared origin is the production shape that the old fixture missed.
    assert [config['_origin_id'] for config in configs] == [origin] * len(configs)
    assert [config['data'].get('member_id') for config in configs[:2]] == ['member-a', 'member-b']
    output = tmp_path / 'cards.pptx'
    result = generate_full_deck(payload, str(output))
    names = ['Ada Fixture', 'Grace Fixture'] if tail == 'two_warnings' else ['Ada Fixture']
    assert [(item['origin_id'], item['slide_index'], item['member_name'])
            for item in result.diagnostics] == [(origin, i, name) for i, name in enumerate(names)]
    assert result.omitted == []
    assert result.slide_keys == [origin] * len(configs)
    assert result.slides_count == len(configs)
    expected = [{'code': 'MEMBERSHIP_TENURE_BLOCKED', 'slideKey': origin,
                 'label': f'{label}: {name}', 'reason': REASON if kind == 'blocked' else MISMATCH}
                for name in names]
    assert generation_warnings(result) == expected
    repeated = GenerationResult(result.slides_count, result.slide_keys, result.omitted,
                                result.diagnostics + result.diagnostics)
    assert generation_warnings(repeated) == expected
    deck = Presentation(output)
    assert len(deck.slides) == len(configs)
    if tail != 'two_warnings':
        assert [s.text for s in deck.slides[1].shapes if s.name == TENURE_SHAPE_NAME] == ['5 Years In BNI']
    if tail in ('nameless_power_slot', 'fff_last'):
        assert not any(s.name == TENURE_SHAPE_NAME for s in deck.slides[2].shapes)


@pytest.mark.parametrize('root,tail', CARD_CASES)
@pytest.mark.parametrize('copied', [False, True])
@pytest.mark.parametrize('channel', ['sync', 'async'])
def test_cards_member_warnings_survive_sync_and_durable_job_collection(
        tmp_path, monkeypatch, member_obstructions, root, tail, copied, channel):
    payload, origin, label = _cards_payload(root, tail, copied)
    template = 'weekly_presentation' if root == WEEKLY else 'referrals_testimonials'
    affected = ['member-a', 'member-b'] if tail == 'two_warnings' else ['member-a']
    member_obstructions(template, 'blocked', affected)
    names = ['Ada Fixture', 'Grace Fixture'] if tail == 'two_warnings' else ['Ada Fixture']
    expected = [{'code': 'MEMBERSHIP_TENURE_BLOCKED', 'slideKey': origin,
                 'label': f'{label}: {name}', 'reason': REASON} for name in names]
    count = 3 if tail in ('nameless_power_slot', 'fff_last') else 2
    if channel == 'sync':
        import app as app_module
        monkeypatch.setattr(app_module, 'cleanup_old_downloads', lambda: None)
        monkeypatch.setattr(app_module, 'DOWNLOADS_DIR', str(tmp_path))
        response = app_module.app.test_client().post('/generate-full', json=payload)
        assert response.status_code == 200
        public = response.json
        assert public['slides_count'] == count
        assert public['slide_keys'] == [origin] * count
    else:
        store = JobStore(tmp_path / 'jobs')
        record, _ = store.create_or_get(JobRequest('e' * 64, 'chapter', 'cards.zip', payload, []))
        manager = PptJobManager(store, tmp_path / 'downloads', allowed_attachment_roots=[], min_free_bytes=0)
        manager._run_job(record.job_id)
        ready = store.load(record.job_id)
        assert ready.status is JobStatus.READY
        assert [warning.to_public_dict() for warning in ready.warnings] == expected
        reloaded = PptJobManager(JobStore(tmp_path / 'jobs'), tmp_path / 'downloads',
                                 allowed_attachment_roots=[], min_free_bytes=0)
        application = Flask(__name__)
        application.register_blueprint(create_jobs_blueprint(reloaded))
        with application.test_client() as client:
            response = client.get(f'/jobs/{record.job_id}')
            assert response.status_code == 200
            public = response.json
            assert public['slidesCount'] == count
            download = client.get(f'/jobs/{record.job_id}/download')
            assert download.status_code == 200
            with ZipFile(io.BytesIO(download.data)) as archive:
                assert len(Presentation(io.BytesIO(archive.read('main.pptx'))).slides) == count
            download.close()
    assert public['warnings'] == expected
    assert all(private not in json.dumps(public) for private in
               ('/private/', 'Private shape text', 'target_bounds', 'collisions'))


@pytest.mark.parametrize('root', [WEEKLY, RT])
@pytest.mark.parametrize('copied', [False, True])
def test_cards_foreign_master_collision_uses_each_member_without_builder_hooks(tmp_path, root, copied):
    payload, origin, label = _cards_payload(root, copied=copied)
    template = 'weekly_presentation' if root == WEEKLY else 'referrals_testimonials'
    payload['resolved_layouts'] = {origin: {
        'version': 1, 'templateKey': template, 'slots': [],
        'meta': {'sourceStaticMode': 'overlay'},
        'background': {'type': 'color', 'value': '#FFFFFF'},
        'elements': [{'id': 'foreign-box', 'type': 'rect',
                      'bbox': {'x': 4.65, 'y': 6.42, 'w': 1.95, 'h': 0.79},
                      'fill': {'type': 'solid', 'color': '#C8102E'}}],
    }}
    output = tmp_path / 'master-cards.pptx'
    result = generate_full_deck(payload, str(output))
    assert result.slides_count == 2 and result.omitted == []
    assert generation_warnings(result) == [
        {'code': 'MEMBERSHIP_TENURE_BLOCKED', 'slideKey': origin,
         'label': f'{label}: Ada Fixture', 'reason': REASON},
        {'code': 'MEMBERSHIP_TENURE_BLOCKED', 'slideKey': origin,
         'label': f'{label}: Grace Fixture', 'reason': REASON},
    ]


@pytest.mark.parametrize('name,public_name', [(None, ''), ('', ''), ('/private/member.png', ''),
                                            ('Traceback private', ''), ('Ada Fixture\x01', 'Ada Fixture')])
def test_cards_unsafe_member_name_never_falls_back_to_final_member(
        tmp_path, member_obstructions, name, public_name):
    payload, origin, label = _cards_payload(WEEKLY, 'clean_last')
    payload['slides'][WEEKLY]['_cards'][0]['name'] = name
    member_obstructions('weekly_presentation', 'blocked', ['member-a'])
    result = generate_full_deck(payload, str(tmp_path / 'unsafe-name.pptx'))
    assert generation_warnings(result) == [{'code': 'MEMBERSHIP_TENURE_BLOCKED', 'slideKey': origin,
                                           'label': label + (f': {public_name}' if public_name else ''),
                                           'reason': REASON}]


@pytest.mark.parametrize('root', [WEEKLY, RT])
def test_cards_bind_member_name_at_physical_renderer_emission(tmp_path, member_obstructions, root):
    from slide_templates import build_full_presentation
    payload, origin, _ = _cards_payload(root)
    template = 'weekly_presentation' if root == WEEKLY else 'referrals_testimonials'
    member_obstructions(template, 'blocked', ['member-a', 'member-b'])
    presentation = build_full_presentation(build_slides_config(payload), str(tmp_path / 'raw-cards.pptx'))
    assert [(item['origin_id'], item['slide_index'], item.get('member_name'))
            for item in presentation._generation_diagnostics] == [
        (origin, 0, 'Ada Fixture'), (origin, 1, 'Grace Fixture')]


@pytest.mark.parametrize('root', [WEEKLY, RT])
def test_cards_with_same_public_name_keep_distinct_physical_warnings(tmp_path, member_obstructions, root):
    payload, origin, label = _cards_payload(root)
    payload['slides'][root]['_cards'][1]['name'] = 'Ada Fixture'
    template = 'weekly_presentation' if root == WEEKLY else 'referrals_testimonials'
    member_obstructions(template, 'blocked', ['member-a', 'member-b'])
    result = generate_full_deck(payload, str(tmp_path / 'same-name-cards.pptx'))
    expected = [{'code': 'MEMBERSHIP_TENURE_BLOCKED', 'slideKey': origin,
                 'label': f'{label}: Ada Fixture', 'reason': REASON}] * 2
    assert generation_warnings(result) == expected
    repeated = GenerationResult(result.slides_count, result.slide_keys, result.omitted,
                                result.diagnostics + result.diagnostics)
    assert generation_warnings(repeated) == expected


def test_tenure_warnings_keep_distinct_member_cards_but_deduplicate_one_card():
    from full_generation import generation_warnings
    first = {'code': 'membership_tenure_collision', 'status': 'blocked', 'severity': 'warning',
             'origin_id': 'weekly__2', 'slide_index': 1, 'label': 'Weekly', 'member_name': 'Ada Fixture'}
    second = {**first, 'origin_id': 'weekly__3', 'slide_index': 2, 'member_name': 'Grace Fixture'}
    warnings = generation_warnings(GenerationResult(2, ['weekly', 'weekly'], [], [first, first, second]))
    assert warnings == [
        {'code': 'MEMBERSHIP_TENURE_BLOCKED', 'slideKey': 'weekly', 'label': 'Weekly: Ada Fixture', 'reason': REASON},
        {'code': 'MEMBERSHIP_TENURE_BLOCKED', 'slideKey': 'weekly', 'label': 'Weekly: Grace Fixture', 'reason': REASON},
    ]


def _payload(kind, template='weekly_presentation'):
    tenure = '' if kind == 'absent' else '5 Years In BNI'
    return {'custom_slide_defs': [{'id': 'fixture__2', 'template': template, 'label': 'Test Member'}],
            'slides': {'fixture__2': {'name': 'Fixture Member', 'photo': '', 'timer': '30',
                                    'membership_tenure_text': tenure}},
            'enabled': {'__strict__': True, 'fixture__2': True}, 'slide_order': ['fixture__2']}


@pytest.fixture
def obstruct(monkeypatch):
    import slide_templates
    def install(kind, template='weekly_presentation'):
        original = slide_templates.TEMPLATE_MAP[template]
        def builder(prs, data):
            slide = original(prs, data)
            box = slide.shapes.add_textbox(Emu(4249383), Emu(5869075), Emu(1791375), Emu(731520))
            box.name = TENURE_SHAPE_NAME if kind in ('matching', 'mismatch') else '/private/foreign-shape.png'
            box.text = '5 Years In BNI' if kind == 'matching' else 'Private shape text'
            return slide
        monkeypatch.setitem(slide_templates.TEMPLATE_MAP, template, builder)
    return install


@pytest.mark.parametrize('template', ['weekly_presentation', 'referrals_testimonials'])
@pytest.mark.parametrize('kind,status,severity', [('blocked', 'blocked', 'warning'),
                                               ('matching', 'already_present', 'info'),
                                               ('mismatch', 'existing_text_mismatch', 'warning')])
def test_real_full_generation_retains_private_diagnostics_and_present_slide(
        tmp_path, obstruct, template, kind, status, severity):
    obstruct(kind, template)
    path = tmp_path / 'deck.pptx'
    result = generate_full_deck(_payload(kind, template), str(path))
    assert result.slides_count == 1 and result.slide_keys == ['fixture'] and result.omitted == []
    assert result.diagnostics[0]['status'] == status
    assert result.diagnostics[0]['severity'] == severity
    assert result.diagnostics[0]['target_bounds'] == [4249383, 5869075, 1791375, 731520]
    deck = Presentation(path)
    assert len(deck.slides) == 1
    blocker = next(s for s in deck.slides[0].shapes if s.name in (TENURE_SHAPE_NAME, '/private/foreign-shape.png'))
    assert [blocker.left, blocker.top, blocker.width, blocker.height] == result.diagnostics[0]['target_bounds']


@pytest.mark.parametrize('kind,reason', [('blocked', REASON), ('matching', None), ('mismatch', MISMATCH), ('absent', None)])
def test_real_renderer_advisory_survives_job_reload_public_status_and_download(tmp_path, obstruct, kind, reason):
    obstruct(kind)
    store = JobStore(tmp_path / 'jobs')
    record, _ = store.create_or_get(JobRequest('d' * 64, 'chapter', 'deck.zip', _payload(kind), []))
    manager = PptJobManager(store, tmp_path / 'downloads', allowed_attachment_roots=[], min_free_bytes=0)
    manager._run_job(record.job_id)
    ready = store.load(record.job_id)
    assert ready.status is JobStatus.READY
    expected = [] if reason is None else [{'code': 'MEMBERSHIP_TENURE_BLOCKED', 'slideKey': 'fixture',
                                         'label': 'Test Member: Fixture Member', 'reason': reason}]
    assert [w.to_public_dict() for w in ready.warnings] == expected
    reloaded = PptJobManager(JobStore(tmp_path / 'jobs'), tmp_path / 'downloads',
                             allowed_attachment_roots=[], min_free_bytes=0)
    application = Flask(__name__)
    application.register_blueprint(create_jobs_blueprint(reloaded))
    with application.test_client() as client:
        response = client.get(f'/jobs/{record.job_id}')
        assert response.json['warnings'] == expected
        assert response.json['slidesCount'] == 1
        public = json.dumps(response.json)
        assert '/private/' not in public and 'Private shape text' not in public
        assert 'collisions' not in public and 'target_bounds' not in public
        download = client.get(f'/jobs/{record.job_id}/download')
        assert download.status_code == 200
        with ZipFile(io.BytesIO(download.data)) as archive:
            assert len(Presentation(io.BytesIO(archive.read('main.pptx'))).slides) == 1
        download.close()


@pytest.mark.parametrize('kind,reason', [('blocked', REASON), ('matching', None), ('mismatch', MISMATCH), ('absent', None)])
def test_sync_response_uses_same_sanitized_advisory(tmp_path, monkeypatch, obstruct, kind, reason):
    import app as app_module
    obstruct(kind)
    monkeypatch.setattr(app_module, 'cleanup_old_downloads', lambda: None)
    monkeypatch.setattr(app_module, 'DOWNLOADS_DIR', str(tmp_path))
    response = app_module.app.test_client().post('/generate-full', json=_payload(kind))
    assert response.status_code == 200
    expected = [] if reason is None else [{'code': 'MEMBERSHIP_TENURE_BLOCKED', 'slideKey': 'fixture',
                                         'label': 'Test Member: Fixture Member', 'reason': reason}]
    assert response.json['warnings'] == expected
    assert response.json['slides_count'] == 1
    assert '/private/' not in json.dumps(response.json) and 'Private shape text' not in json.dumps(response.json)


def test_generation_result_preserves_existing_positional_callers():
    result = GenerationResult(1, ['fixture'], [])
    assert result.diagnostics == []


@pytest.mark.parametrize('label,origin,wanted_key', [('/private/definition.png', 'safe__2', 'safe'),
                                                  ('Traceback private', '/private/source', 'unknown_slide')])
def test_public_warning_never_uses_private_shape_data_or_unsafe_definition(label, origin, wanted_key):
    from full_generation import generation_warnings
    diagnostic = {'code': 'membership_tenure_collision', 'status': 'blocked', 'severity': 'warning',
                  'origin_id': origin, 'label': label, 'reason': 'Private shape text',
                  'member_name': '/private/member.png',
                  'collisions': [{'name': '/private/shape.png', 'text': 'Private shape text'}]}
    result = GenerationResult(1, [origin], [], [diagnostic, diagnostic])
    assert generation_warnings(result) == [{'code': 'MEMBERSHIP_TENURE_BLOCKED',
                                           'slideKey': wanted_key, 'label': wanted_key, 'reason': REASON}]


@pytest.mark.parametrize('template', ['weekly_presentation', 'referrals_testimonials'])
def test_data_backed_foreign_master_collision_reaches_generation_without_builder_hooks(tmp_path, template):
    from full_generation import generation_warnings
    payload = _payload('blocked', template)
    payload['resolved_layouts'] = {'fixture__2': {
        'version': 1, 'templateKey': template, 'slots': [],
        'meta': {'sourceStaticMode': 'overlay'},
        'background': {'type': 'color', 'value': '#FFFFFF'},
        'elements': [{'id': 'foreign-box', 'type': 'rect',
                      'bbox': {'x': 4.65, 'y': 6.42, 'w': 1.95, 'h': 0.79},
                      'fill': {'type': 'solid', 'color': '#C8102E'}}],
    }}
    output = tmp_path / 'actual-master.pptx'
    result = generate_full_deck(payload, str(output))
    assert result.slides_count == 1 and result.omitted == []
    assert result.diagnostics[0]['code'] == 'membership_tenure_collision'
    assert generation_warnings(result) == [{'code': 'MEMBERSHIP_TENURE_BLOCKED', 'slideKey': 'fixture',
                                           'label': 'Test Member: Fixture Member', 'reason': REASON}]
    slide = Presentation(output).slides[0]
    assert not any(shape.name == TENURE_SHAPE_NAME for shape in slide.shapes)
    assert any([round(v / 914400, 2) for v in (shape.left, shape.top, shape.width, shape.height)]
               == [4.65, 6.42, 1.95, 0.79] for shape in slide.shapes)
