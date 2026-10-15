"""Actual JS role payloads retain old physical photos through both renderers."""
import copy
import itertools
from collections import Counter
import sys
from pathlib import Path

import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_champions_category_geometry import (
    RECT_THEME, _photo_boxes, _photo_rows, _real_designation_configs,
    _row_centre, _saved_deck,
)

COUNTS = [(1, [1]), (2, [2]), (3, [3]), (4, [4]), (5, [5]),
          (6, [6]), (7, [4, 3]), (8, [4, 4])]
CAPTIONS = [dict(zip(('role', 'company', 'category'), values))
            for values in itertools.product((False, True), repeat=3)
            if not values[0] or not (values[1] or values[2])]


@pytest.mark.parametrize('theme', [None, RECT_THEME], ids=['circle', 'rectangle'])
@pytest.mark.parametrize('count,wanted', [(10, [5, 5]), (19, [7, 6, 6])])
def test_capacity_ten_keeps_every_holder_on_physically_safe_pages(tmp_path, theme, count, wanted):
    photo = tmp_path / 'capacity.png'
    Image.new('RGB', (90, 100), '#317A80').save(photo)
    configs = _real_designation_configs(count, photo, 'multi_person', capacity=10)
    # Render before checking page counts: oversized layout contracts must fail
    # here on the original rectangle renderer, not be hidden by a count check.
    deck = _saved_deck(configs, tmp_path, theme)
    assert [len(_photo_boxes(slide)) for slide in deck.slides] == wanted
    names = [shape.text.splitlines()[0] for slide in deck.slides for shape in slide.shapes
             if shape.has_text_frame and shape.text.startswith('Champion ')]
    assert names == [f'Champion {index:02d}' for index in range(1, count + 1)]
    assert [len(page['data']['people']) for page in configs] == wanted
    for slide in deck.slides:
        for left, top, width, height in _photo_boxes(slide):
            assert 0 <= left < left + width <= deck.slide_width
            assert 0 <= top < top + height <= deck.slide_height


@pytest.mark.parametrize('theme', [None, RECT_THEME], ids=['circle', 'rectangle'])
@pytest.mark.parametrize('count', [10, 19])
def test_legacy_capacity_ten_contract_is_clamped_after_physical_pagination(tmp_path, theme, count):
    photo = tmp_path / 'legacy-capacity.png'
    Image.new('RGB', (90, 100), '#317A80').save(photo)
    configs = _real_designation_configs(count, photo, 'multi_person', capacity=10)
    data = copy.deepcopy(configs[0]['data'])
    data['people'] = [person for page in configs for person in page['data']['people']]
    data['_designation_layout_count'] = 10
    deck = _saved_deck([{'template': 'multi_person', '_origin_id': 'legacy_role', 'data': data}], tmp_path, theme)
    assert sum(len(_photo_boxes(slide)) for slide in deck.slides) == count
    names = [shape.text.splitlines()[0] for slide in deck.slides for shape in slide.shapes
             if shape.has_text_frame and shape.text.startswith('Champion ')]
    assert names == [f'Champion {index:02d}' for index in range(1, count + 1)]
    assert all(len(_photo_boxes(slide)) <= (8 if theme else 10) for slide in deck.slides)
    for slide in deck.slides:
        for left, top, width, height in _photo_boxes(slide):
            assert 0 <= left < left + width <= deck.slide_width
            assert 0 <= top < top + height <= deck.slide_height


@pytest.fixture(scope='module')
def generated(tmp_path_factory):
    work = tmp_path_factory.mktemp('real-role-payloads')
    photo = work / 'fictional.png'
    Image.new('RGB', (90, 100), '#317A80').save(photo)
    return {(count, tuple(fields.values())): _real_designation_configs(
        count, photo, 'multi_person', fields=fields, crops=True)
        for count, _ in COUNTS for fields in CAPTIONS}


def _reference(configs, reference_count):
    data = copy.deepcopy(configs[0]['data'])
    data.pop('_designation_layout_count', None)
    data['people'] = [p for page in configs for p in page['data']['people']][:reference_count]
    if 'memberCardFacts' in data:
        data['memberCardFacts'] = [p for page in configs for p in page['data']['memberCardFacts']][:reference_count]
    return [{'template': 'multi_person', '_origin_id': 'fixture_role', 'data': data}]


def _assert_contract(configs, reference, after, wanted, fields):
    reference_boxes = _photo_boxes(reference.slides[0])
    sizes = {b[2:] for b in reference_boxes}
    pages = [_photo_boxes(slide) for slide in after.slides]
    assert [len(page) for page in pages] == wanted
    assert all({b[2:] for b in page} == sizes for page in pages)
    reference_rows = _photo_rows(reference_boxes)
    for page in pages:
        for index, row in enumerate(_photo_rows(page)):
            assert row[0][1] == reference_rows[index][0][1]
            assert abs(_row_centre(row) - _row_centre(reference_rows[index])) <= 4
    texts = [s.text for slide in after.slides for s in slide.shapes if s.has_text_frame]
    people = [p for config in configs for p in config['data']['people']]
    for person in people:
        assert sum(text == person['name'] for text in texts) == 1
    # Exact semantic field presence; category is the fallback when role is off.
    expected = Counter()
    values = {p.get(field, '') for p in people for field in ('role', 'company', 'category')} - {''}
    for person in people:
        for field in ('role', 'company', 'category'):
            shown = fields[field] and (field != 'category' or not fields['role'])
            if shown and person.get(field):
                expected[person[field]] += 1
    assert Counter(text for text in texts if text in values) == expected


@pytest.mark.parametrize('theme', [None, RECT_THEME], ids=['circle', 'rectangle'])
@pytest.mark.parametrize('count,wanted', COUNTS)
@pytest.mark.parametrize('fields', CAPTIONS)
def test_js_multi_person_1_to_8_preserves_physical_photos_and_all_captions(
        tmp_path, generated, theme, count, wanted, fields):
    configs = copy.deepcopy(generated[(count, tuple(fields.values()))])
    before = copy.deepcopy(configs)
    reference_count = 4 if count == 4 else max(wanted)
    reference = _saved_deck(_reference(configs, reference_count), tmp_path, theme)
    after = _saved_deck(configs, tmp_path, theme)
    _assert_contract(configs, reference, after, wanted, fields)
    for actual, original in zip(configs, before):
        for key in ('people', 'memberFields', 'memberCardFacts'):
            assert actual['data'][key] == original['data'][key]
    reference_photos = [shape for shape in reference.slides[0].shapes if shape.shape_type == 13]
    crops = {(p.crop_left, p.crop_top, p.crop_right, p.crop_bottom) for p in reference_photos}
    assert all((shape.crop_left, shape.crop_top, shape.crop_right, shape.crop_bottom) in crops
               for slide in after.slides for shape in slide.shapes if shape.shape_type == 13)


@pytest.mark.parametrize('theme', [None, RECT_THEME], ids=['circle', 'rectangle'])
@pytest.mark.parametrize('count,wanted', [(4, [4]), (7, [4, 3]), (8, [4, 4])])
@pytest.mark.parametrize('mode', ['overlay', 'replace'])
@pytest.mark.parametrize('fields', CAPTIONS)
def test_js_multi_person_reference_envelope_survives_bound_master(
        tmp_path, generated, theme, count, wanted, mode, fields):
    configs = copy.deepcopy(generated[(count, tuple(fields.values()))])
    document = {'templateKey': 'multi_person', 'meta': {'sourceStaticMode': mode},
                'background': {'type': 'color', 'value': '#EEEEEE'}, 'elements': [],
                'slots': [{'name': 'photos', 'kind': 'photo_grid',
                           'bbox': {'x': 1., 'y': 1.5, 'w': 9., 'h': 3.8}},
                          {'name': 'names', 'kind': 'names',
                           'bbox': {'x': 1., 'y': 5.4, 'w': 9., 'h': 0.3}}]}
    reference_configs = _reference(configs, 4)
    reference = _saved_deck(reference_configs, tmp_path, theme,
                            resolved_layouts={'fixture_role': document}, linked_layout_keys=['fixture_role'])
    keys = [config['_origin_id'] for config in configs]
    after = _saved_deck(configs, tmp_path, theme,
                       resolved_layouts={key: document for key in keys}, linked_layout_keys=keys)
    _assert_contract(configs, reference, after, wanted, fields)


@pytest.mark.parametrize('theme', [None, RECT_THEME], ids=['circle', 'rectangle'])
def test_capacity_two_keeps_original_two_card_dimensions(tmp_path, theme):
    photo = tmp_path / 'fictional.png'
    Image.new('RGB', (90, 100), '#317A80').save(photo)
    configs = _real_designation_configs(4, photo, 'multi_person', capacity=2)
    reference = _saved_deck(_reference(configs, 2), tmp_path, theme)
    after = _saved_deck(configs, tmp_path, theme)
    assert [_photo_boxes(s) for s in after.slides] == [_photo_boxes(reference.slides[0])] * 2


@pytest.mark.parametrize('contract', [True, '4', 0, -1, 1, 11])
def test_invalid_contract_is_rejected_before_adding_a_slide(generated, contract):
    from pptx import Presentation
    from templates_person import build_multi_person_slide
    from theme import THEME_PATH
    data = copy.deepcopy(generated[(4, (False, False, False))][0]['data'])
    data['_designation_layout_count'] = contract
    prs = Presentation(THEME_PATH)
    with pytest.raises(ValueError, match='layout_count'):
        build_multi_person_slide(prs, data)
    assert len(prs.slides) == 0
