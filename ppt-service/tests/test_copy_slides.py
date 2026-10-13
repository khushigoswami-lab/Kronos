"""Synthetic exact-copy contracts; no member data or external assets."""
import copy
import math
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import full_generation as fg


@pytest.mark.parametrize('root,key', [
    ('slide_04_president_announcement_1', 'slide_10_president_announcement_2'),
    ('slide_06_gold_sponsor', 'slide_39_gold_sponsor_2'),
    ('slide_06_gold_sponsor', 'slide_copy_abcdef123456'),
])
def test_builtin_and_new_copies_keep_exact_template_fields_and_media(root, key):
    data = {'title': 'Exact Fixture', '_cards': [{'title': 'Exact Fixture', 'name': 'Synthetic Person', 'people': [{'name': 'Synthetic Person', 'photo': ''}], 'photo': '', 'video_path': 'fixture.mp4', 'attachments': ['fixture.pptx']}], 'extra': {'x': [1]}}
    payload = {'slides': {root: data, key: {'title': 'Stale'}},
               'enabled': {root: True, key: True}, 'slide_order': [key, root],
               'slide_copies': [{'id': key, 'copy_of': root, 'label': 'Repeat', 'section': 'Closing', 'order': 17}]}
    before = copy.deepcopy(payload)
    configs = fg.build_slides_config(payload)
    original = [s for s in configs if s['_origin_id'] == root]
    repeated = [s for s in configs if s['_origin_id'] == key]
    assert original and len(original) == len(repeated)
    assert [(s['template'], s['data']) for s in repeated] == [(s['template'], s['data']) for s in original]
    repeated[0]['data']['title'] = 'Changed'
    assert original[0]['data']['title'] == 'Exact Fixture'
    assert payload == before
    assert configs[0]['_origin_id'] == key


def test_disabled_root_copy_chain_stale_overflow_and_cycles():
    root = 'slide_04_president_announcement_1'
    payload = {'slides': {root: {'title': 'Exact'}, root + '__2': {'title': 'Page 2'}, 'copy__9': {'title': 'Stale'}},
               'enabled': {root: False, 'copy': True, 'copy2': True, 'broken': True},
               'slide_copies': [{'id': 'copy2', 'copy_of': 'copy'}, {'id': 'copy', 'copy_of': root}, {'id': 'broken', 'copy_of': 'broken'}]}
    configs = fg.build_slides_config(payload)
    assert [s['_origin_id'] for s in configs] == ['copy2', 'copy2__2', 'copy', 'copy__2']
    assert [s['data']['title'] for s in configs] == ['Exact', 'Page 2', 'Exact', 'Page 2']


def test_numbering_strips_only_trailing_numeric_overflow(monkeypatch, tmp_path):
    class Presentation:
        slides = [None] * 4
        _origin_keys = ['slide_x__clone_17', 'slide_x__clone_17__2', 'slide_copy_ab__2', None]
    monkeypatch.setattr(fg, 'build_full_presentation', lambda *a, **kw: Presentation())
    result = fg.generate_full_deck({'slides': {}, 'enabled': {'slide_01_welcome': True}}, str(tmp_path / 'deck.pptx'))
    assert result.slide_keys == ['slide_x__clone_17', 'slide_x__clone_17', 'slide_copy_ab', None]


def test_stale_builtin_copy_cannot_seed_recurring_original():
    root, repeated = 'slide_04_president_announcement_1', 'slide_10_president_announcement_2'
    configs = fg.build_slides_config({'slides': {root: {}, repeated: {'name': 'Stale Person'}},
        'enabled': {root: False, repeated: True}, 'slide_copies': [{'id': repeated, 'copy_of': root}]})
    assert len(configs) == 1
    assert configs[0]['data'].get('name') is None


def test_unavailable_builtin_copy_does_not_seed_an_enabled_recurring_original():
    root, repeated = 'slide_04_president_announcement_1', 'slide_10_president_announcement_2'
    configs = fg.build_slides_config({'slides': {root: {}, repeated: {'name': 'Invalid Stale Person'}},
        'enabled': {root: True, repeated: False}, 'slide_copies': [{'id': repeated, 'copy_of': ''}]})
    assert len(configs) == 1
    assert configs[0]['_origin_id'] == root
    assert configs[0]['data'].get('name') is None


def _geometry_signature(presentation):
    import hashlib
    def shapes_signature(shapes):
        result = []
        for shape in shapes:
            item = {'type': int(shape.shape_type), 'box': [shape.left, shape.top, shape.width, shape.height], 'rotation': shape.rotation}
            if shape.has_text_frame:
                item['paragraphs'] = [[{'text': run.text, 'font': run.font.name, 'size': run.font.size,
                    'bold': run.font.bold, 'italic': run.font.italic} for run in paragraph.runs] for paragraph in shape.text_frame.paragraphs]
            if shape.has_table:
                item['table'] = [[cell.text for cell in row.cells] for row in shape.table.rows]
                item['columns'] = [column.width for column in shape.table.columns]
                item['rows'] = [row.height for row in shape.table.rows]
            if hasattr(shape, 'image'):
                item['image_sha256'] = hashlib.sha256(shape.image.blob).hexdigest()
                item['crop'] = [shape.crop_left, shape.crop_top, shape.crop_right, shape.crop_bottom]
            if hasattr(shape, 'shapes'):
                item['children'] = shapes_signature(shape.shapes)
            result.append(item)
        return result
    return [shapes_signature(slide.shapes) for slide in presentation.slides]


def test_synthetic_pre_post_decks_have_zero_content_font_geometry_or_photo_diff(tmp_path):
    """Local LT20 comparison includes an unchanged differing visitor copy."""
    import json
    import hashlib
    from PIL import Image
    from pptx import Presentation

    portrait = tmp_path / 'synthetic-portrait.png'
    Image.new('RGB', (90, 100), (27, 95, 153)).save(portrait)
    groups = [
        ('slide_04_president_announcement_1', 'slide_10_president_announcement_2', {'title': 'President Announcement', 'name': 'Synthetic President', 'photo': str(portrait)}),
        ('slide_06_gold_sponsor', 'slide_39_gold_sponsor_2', {'title': 'Gold Sponsor', 'people': [{'name': 'Synthetic Gold', 'photo': str(portrait)}]}),
        ('slide_05_title_sponsor', 'slide_25_title_sponsor_2', {'title': 'Title Sponsor', 'name': 'Synthetic Title', 'photo': str(portrait)}),
        ('slide_51_welcome_visitors', 'slide_69_welcome_visitors_2', {'title': 'Welcome Visitors', 'visitors': [{'visitor_name': f'Synthetic Visitor {i}', 'invited_by': 'Synthetic Host'} for i in range(7)]}),
        ('slide_custom_fixture', 'slide_custom_fixture__clone_17', {'title': 'Synthetic Custom Content'}),
    ]
    slides = {}; enabled = {}; order = []; copies = []
    for root, repeated, data in groups:
        slides[root] = copy.deepcopy(data); slides[repeated] = copy.deepcopy(data)
        enabled[root] = enabled[repeated] = True; order.extend([repeated, root])
        copies.append({'id': repeated, 'copy_of': root, 'label': 'Repeat', 'section': 'Close'})
    differing = 'slide_custom_differing_visitors'
    slides[differing] = {'title': 'Keep Separate', 'visitors': [{'visitor_name': 'Different Synthetic Visitor', 'invited_by': 'Other Host'}]}
    enabled[differing] = True; order.insert(2, differing)
    custom_defs = [{'id': key, 'template': template, 'fields': []} for key, template in [
        ('slide_custom_fixture', 'title_only'), ('slide_custom_fixture__clone_17', 'title_only'), (differing, 'visitor_welcome')]]
    before = {'slides': slides, 'enabled': enabled, 'slide_order': order, 'custom_slide_defs': custom_defs}
    after = copy.deepcopy(before); after['slide_copies'] = copies
    for entry in copies: after['slides'][entry['id']] = {}
    pre_path, post_path = tmp_path / 'synthetic-pre.pptx', tmp_path / 'synthetic-post.pptx'
    pre_result = fg.generate_full_deck(before, str(pre_path)); post_result = fg.generate_full_deck(after, str(post_path))
    pre_geometry, post_geometry = _geometry_signature(Presentation(pre_path)), _geometry_signature(Presentation(post_path))
    assert pre_result.slide_keys == post_result.slide_keys
    assert pre_result.slides_count == post_result.slides_count
    assert pre_geometry == post_geometry
    digest = lambda value: hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()
    receipt = {'synthetic_only': True, 'pre_deck': str(pre_path), 'post_deck': str(post_path),
        'content_geometry_diff_count': 0, 'ignored_slide_number_text': False,
        'pre_signature_sha256': digest(pre_geometry), 'post_signature_sha256': digest(post_geometry),
        'slideKeys': post_result.slide_keys, 'slidesCount': post_result.slides_count, 'unchanged_nonconverted_key': differing}
    (tmp_path / 'deck-equivalence-receipt.json').write_text(json.dumps(receipt, indent=2), encoding='utf-8')


@pytest.mark.parametrize('n', [0, 1, 4, 5, 6, 7, 10, 13])
def test_visitor_physical_pages_and_positions(n, tmp_path):
    root, second, third = 'slide_51_welcome_visitors', 'slide_69_welcome_visitors_2', 'slide_copy_abcdef123456'
    visitors = [{'visitor_name': f'Fixture Visitor {i}', 'invited_by': 'Synthetic Host'} for i in range(n)]
    payload = {'slides': {root: {'visitors': visitors}}, 'enabled': {root: True, second: True, third: True},
               'slide_order': [second, root, third], 'slide_copies': [{'id': second, 'copy_of': root}, {'id': third, 'copy_of': root}]}
    result = fg.generate_full_deck(payload, str(tmp_path / f'visitors-{n}.pptx'))
    count = max(1, math.ceil(n / 4))
    assert result.slides_count == 3 * count
    assert result.slide_keys == [second] * count + [root] * count + [third] * count


def test_failed_copied_slides_keep_labels_warnings_and_surrounding_order(tmp_path):
    """L3 copies must participate in L5 isolation with their own public labels."""
    root, repeated, nested = 'fixture_root', 'slide_copy_bad', 'slide_copy_nested'
    payload = {
        'slides': {root: {'title': {'invalid': 'Synthetic Bad Title'}}, 'before': {'title': 'Before'}, 'after': {'title': 'After'}},
        'enabled': {root: False, repeated: True, nested: True, 'before': True, 'after': True},
        'custom_slide_defs': [{'id': key, 'template': 'title_only', 'fields': []} for key in [root, 'before', 'after']],
        'slide_copies': [{'id': repeated, 'copy_of': root, 'label': 'Failed Repeat'}, {'id': nested, 'copy_of': repeated, 'label': 'Failed Nested Repeat'}],
        'slide_order': ['before', repeated, nested, 'after'],
    }
    result = fg.generate_full_deck(payload, str(tmp_path / 'isolated-copies.pptx'))
    assert result.slide_keys == ['before', 'after']
    assert result.slides_count == 2
    assert [(item['slide_key'], item['label']) for item in result.omitted] == [(repeated, 'Failed Repeat'), (nested, 'Failed Nested Repeat')]
    assert all(item['reason'] == 'The slide could not be built.' for item in result.omitted)


@pytest.mark.parametrize('linked', [False, True])
def test_copies_dispatch_member_fields_and_keep_exact_root_geometry(linked, tmp_path):
    """L3 must keep the L4 memberFields dispatch on both baked and linked cards."""
    from PIL import Image
    from pptx import Presentation
    from fields_fixtures import RECT, reference_document

    root, repeated = 'slide_06_gold_sponsor', 'slide_copy_fields'
    portrait = tmp_path / 'synthetic-fields.png'
    Image.new('RGB', (90, 100), (27, 95, 153)).save(portrait)
    data = {'title': 'Synthetic Team', 'memberFields': {'role': False, 'category': True, 'company': True},
            'people': [{'name': 'Synthetic Person', 'photo': str(portrait), 'role': 'Hidden Role', 'category': 'Fixture Category', 'company': 'Fixture Company'}]}
    payload = {'slides': {root: data}, 'enabled': {root: True, repeated: True}, 'slide_order': [root, repeated], 'chapter_theme': RECT,
               'slide_copies': [{'id': repeated, 'copy_of': root}]}
    if linked:
        document = reference_document()
        payload.update(chapter_id='fixture-chapter', resolved_layouts={root: document, repeated: copy.deepcopy(document)}, linked_layout_keys=[root, repeated])
    path = tmp_path / f'fields-copies-{linked}.pptx'
    result = fg.generate_full_deck(payload, str(path))
    assert result.slide_keys == [root, repeated]
    presentation = Presentation(path)
    assert _geometry_signature(presentation)[0] == _geometry_signature(presentation)[1]
    for slide in presentation.slides:
        text = [shape.text for shape in slide.shapes if shape.has_text_frame and shape.text]
        assert 'Synthetic Person' in text
        assert 'Fixture Category' in text
        assert 'Fixture Company' in text
        assert 'Hidden Role' not in text
