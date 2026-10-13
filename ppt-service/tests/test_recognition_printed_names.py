"""D whitespace contract: expected printed strings shared with the real JS generator."""
import json
import sys
from pathlib import Path

import pytest
from pptx import Presentation

SERVICE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE))
from theme import title_case
from slide_templates import build_full_presentation

FIXTURE = json.loads((SERVICE / 'tests/fixtures/recognition_printed_names.json').read_text(encoding='utf-8'))


@pytest.mark.parametrize('case', FIXTURE['normalization'], ids=lambda case: case['id'])
def test_python_prints_shared_control_and_prefix_contract(case):
    assert title_case(case['raw']) == case['printed']


@pytest.mark.parametrize('group', FIXTURE['groups'], ids=lambda group: group['id'])
def test_literal_page_names_equal_renderer_names_including_display_ties(group, tmp_path):
    members = {member['id']: member for member in group['members']}
    configs = [{'template': 'multi_person', '_origin_id': f'recognition__{index + 1}', 'data': {
        'title': 'Recognition Fixture',
        'people': [{'name': members[member_id]['name'] + ' Fixture', 'photo': ''} for member_id in page],
    }} for index, page in enumerate(group['expectedPages'])]
    output = tmp_path / 'recognition.pptx'
    build_full_presentation(configs, str(output), chapter_theme={'chromeMode': 'BASE_LAYOUT'})
    presentation = Presentation(output)
    assert len(presentation.slides) == len(group['expectedPages'])
    for slide, page in zip(presentation.slides, group['expectedPages']):
        printed = [shape.text for shape in slide.shapes if shape.has_text_frame and 'Fixture' in shape.text
                   and shape.text != 'Recognition Fixture']
        assert printed == [members[member_id]['printed'] for member_id in page]
