"""04D: four visitors per page, ordered four-column JSON and legacy rows."""
import io
import json
import os
import sys
import pytest
from pptx import Presentation
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from meeting_config import MEETING_SLIDES
from templates_misc import build_visitor_welcome_slide
from theme import SAFE_BOTTOM, SLIDE_W, SLIDE_H, THEME_PATH

KEYS = ('visitor_name', 'company_name', 'category', 'invited_by')
IDS = ('slide_51_welcome_visitors', 'slide_69_welcome_visitors_2')

def build(visitors):
    prs = Presentation(THEME_PATH)
    prs.slide_width, prs.slide_height = SLIDE_W, SLIDE_H
    before = len(prs.slides)
    build_visitor_welcome_slide(prs, {'title': 'Welcome Visitors', 'visitors': visitors})
    output = io.BytesIO()
    prs.save(output)
    output.seek(0)
    return list(Presentation(output).slides)[before:]

@pytest.mark.parametrize('slide_id', IDS)
@pytest.mark.parametrize('count,chunks', [(1,[1]), (4,[4]), (5,[4,1]), (10,[4,4,2]),
                                        (6,[4,2]), (7,[4,3]), (12,[4,4,4]), (13,[4,4,4,1])])
def test_ordered_four_column_pages_survive_deck_serialization(slide_id, count, chunks):
    definition = next(s for s in MEETING_SLIDES if s['id'] == slide_id)
    field = next(f for f in definition['fields'] if f['key'] == 'visitors')
    assert field['visitor_fields'] == list(KEYS)
    visitors = [{key: f'Test {key} {i}' for key in KEYS} for i in range(count)]
    slides = build(json.loads(json.dumps(visitors)))
    assert len(slides) == len(chunks)
    readback = []
    for slide, expected_count in zip(slides, chunks):
        shape = next(sh for sh in slide.shapes if sh.has_table)
        table = shape.table
        assert len(table.columns) == 4
        assert [cell.text for cell in table.rows[0].cells] == ['Name','Company Name','Category','Invited By']
        assert len(table.rows) - 1 == expected_count
        assert shape.top + sum(row.height for row in table.rows) <= SAFE_BOTTOM
        assert any(sh.has_text_frame and sh.text == 'Welcome Visitors' for sh in slide.shapes)
        readback.extend(dict(zip(KEYS, [cell.text for cell in row.cells])) for row in list(table.rows)[1:])
    assert readback == visitors

@pytest.mark.parametrize('optional', [{}, {'company_name':''}, {'category':''},
                                    {'company_name':None, 'category':None}])
def test_legacy_and_blank_optional_fields_render_empty_cells(optional):
    slide = build([{'visitor_name':'Test Legacy', 'invited_by':'Test Host', **optional}])[0]
    table = next(sh.table for sh in slide.shapes if sh.has_table)
    assert [cell.text for cell in table.rows[1].cells] == ['Test Legacy','','','Test Host']

def test_empty_rows_filtered_before_four_row_pagination():
    rows = [{'visitor_name':f'Test {i}', 'invited_by':'Test Host'} for i in range(4)]
    rows.insert(2, {'visitor_name':'', 'company_name':'Ignored'})
    assert len(build(rows)) == 1

def test_empty_list_still_emits_title_slide():
    slides = build([])
    assert len(slides) == 1
    assert not any(sh.has_table for sh in slides[0].shapes)

@pytest.mark.parametrize('editor_shape', ['slide_manager','ppt_builder'])
@pytest.mark.parametrize('count,chunks', [(1,[1]),(4,[4]),(5,[4,1]),(10,[4,4,2])])
def test_both_editor_payloads_generate_both_slides_with_all_fields(editor_shape, count, chunks, tmp_path):
    from full_generation import generate_full_deck
    rows = [{key: f'Test {key} {i}' for key in KEYS} for i in range(count)]
    if count > 1:
        rows[-1] = {'visitor_name':'Test Legacy', 'invited_by':'Test Host'}
    if count == 10:
        rows[0] = {key: ('Test exceptionally long ' + key + ' value ') * 6 for key in KEYS}
    slide_data = {'visitors':rows} if editor_shape == 'slide_manager' else {'_cards':[{'visitors':json.dumps(rows)}]}
    payload = json.loads(json.dumps({'slides':{slide_id:slide_data for slide_id in IDS},
               'enabled':{slide_id:True for slide_id in IDS}, 'slide_order':list(IDS)}))
    deck = tmp_path / 'both-visitors.pptx'
    result = generate_full_deck(payload, str(deck))
    assert result.omitted == []
    assert result.slide_keys == [slide_id for slide_id in IDS for _ in chunks]
    for index in range(2):
        pages = list(Presentation(deck).slides)[index*len(chunks):(index+1)*len(chunks)]
        readback = []
        for page, expected in zip(pages,chunks):
            table = next(sh.table for sh in page.shapes if sh.has_table)
            assert len(table.rows)-1 == expected
            readback.extend([cell.text for cell in row.cells] for row in list(table.rows)[1:])
        assert readback == [[str(row.get(key) or '') for key in KEYS] for row in rows]
