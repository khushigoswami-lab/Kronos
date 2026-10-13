"""04D: readable four-column table and text fitting in every column."""
import os
import sys
import pytest
from pptx import Presentation
from pptx.util import Pt
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from templates_misc import build_visitor_welcome_slide
from templates_weekly import _member_width_in, _wrapped_line_count
from theme import RED, WHITE, BLACK, SAFE_BOTTOM, THEME_PATH

KEYS = ('visitor_name', 'company_name', 'category', 'invited_by')

def build(values):
    prs = Presentation(THEME_PATH)
    before = len(prs.slides)
    build_visitor_welcome_slide(prs, {'visitors':[dict(zip(KEYS,values))]})
    slide = prs.slides[before]
    shape = next(sh for sh in slide.shapes if sh.has_table)
    return slide, shape

def test_title_and_header_keep_established_style():
    slide, shape = build(['Test Name','Test Company','Test Category','Test Host'])
    title = next(sh for sh in slide.shapes if sh.has_text_frame and sh.text == 'Welcome Visitors')
    para = title.text_frame.paragraphs[0]
    run = para.runs[0]
    assert (run.font.size or para.font.size) == Pt(48)
    assert (run.font.bold if run.font.bold is not None else para.font.bold) is True
    for cell in shape.table.rows[0].cells:
        assert cell.text_frame.paragraphs[0].font.size == Pt(20)
        assert cell.text_frame.paragraphs[0].font.bold
        assert cell.text_frame.paragraphs[0].font.color.rgb == WHITE
        assert cell.fill.fore_color.rgb == RED

def test_short_values_use_18_to_20_pt_black_in_all_four_columns():
    _, shape = build(['Test Name','Test Company','Consulting','Test Host'])
    assert len(shape.table.columns) == 4
    for cell in shape.table.rows[1].cells:
        para = cell.text_frame.paragraphs[0]
        assert Pt(18) <= para.font.size <= Pt(20)
        assert para.font.color.rgb == BLACK


def test_wrappable_values_keep_readable_base_size_when_they_fit():
    # Character count alone must not shrink a two-line value below 18pt.
    _, shape = build(['Test Visitor With A Long Name'] * 4)
    for cell in shape.table.rows[1].cells:
        assert Pt(18) <= cell.text_frame.paragraphs[0].font.size <= Pt(20)

@pytest.mark.parametrize('text', [
    'Test exceptionally long visitor company category or host value repeated for fitting ' * 3,
    'W' * 110,
    'Test multi-line value\n' * 8,
])
def test_all_four_long_values_preserved_and_fit_fixed_row(text):
    _, shape = build([text] * 4)
    assert len(shape.table.columns) == 4
    assert shape.top + shape.height <= SAFE_BOTTOM
    row = shape.table.rows[1]
    for col, cell in enumerate(row.cells):
        assert cell.text == text
        assert cell.text_frame.word_wrap
        para = cell.text_frame.paragraphs[0]
        pt = para.font.size.pt
        assert 0 < pt <= 20
        width = (shape.table.columns[col].width - cell.margin_left - cell.margin_right) / 914400
        height = (row.height - cell.margin_top - cell.margin_bottom) / 914400
        assert all(_member_width_in(word, pt, 'Arial', False) <= width for word in text.split())
        lines = sum(_wrapped_line_count(line,pt,width,'Arial',False) for line in text.split('\n'))
        assert lines * pt * 1.2 / 72 <= height

def test_alternating_rows_keep_established_fill():
    prs = Presentation(THEME_PATH)
    before = len(prs.slides)
    build_visitor_welcome_slide(prs, {'visitors':[{'visitor_name':'Test Name'}]*4})
    table = next(sh.table for sh in prs.slides[before].shapes if sh.has_table)
    assert str(table.cell(2,0).fill.fore_color.rgb) == 'F5F5F5'
