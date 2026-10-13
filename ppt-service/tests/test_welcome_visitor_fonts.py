"""04D: readable four-column table and text fitting in every column."""
import os
import sys
import io
import json
import re
import pytest
from pptx import Presentation
from pptx.util import Pt
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from templates_misc import build_visitor_welcome_slide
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
        # Closed-form bounds, independent of the production wrap calculator.
        if text == 'W' * 110:
            assert 110 * (1933 / 2048) * pt / 72 <= width
        elif '\n' in text:
            assert 9 * pt * 1.2 / 72 <= height
        assert pt < 20

def test_alternating_rows_keep_established_fill():
    prs = Presentation(THEME_PATH)
    before = len(prs.slides)
    build_visitor_welcome_slide(prs, {'visitors':[{'visitor_name':'Test Name'}]*4})
    table = next(sh.table for sh in prs.slides[before].shapes if sh.has_table)
    assert str(table.cell(2,0).fill.fore_color.rgb) == 'F5F5F5'


IDS = ('slide_51_welcome_visitors', 'slide_69_welcome_visitors_2')


def serialized_tables(text, editor, count, tmp_path):
    """Exercise actual generation routing for both keys, then reopen the PPTX."""
    from full_generation import generate_full_deck
    records = [dict.fromkeys(KEYS, text) for _ in range(count)]
    data = {'visitors': records} if editor == 'array' else {
        '_cards': [{'visitors': json.dumps(records, ensure_ascii=False)}]}
    payload = {'slides': dict.fromkeys(IDS, data),
               'enabled': dict.fromkeys(IDS, True), 'slide_order': list(IDS)}
    deck = tmp_path / 'break-variants.pptx'
    result = generate_full_deck(payload, str(deck))
    chunks = [min(4, count - start) for start in range(0, count, 4)]
    assert result.omitted == []
    assert result.slide_keys == [key for key in IDS for _ in chunks]
    tables = [next(sh.table for sh in slide.shapes if sh.has_table)
              for slide in Presentation(deck).slides]
    assert [len(t.rows) - 1 for t in tables] == chunks * 2
    return tables


def decoded_cell_text(cell):
    # python-pptx preserves XML-ineligible controls as OOXML escape tokens.
    # Decode for equality only; the renderer must never remove these controls.
    return re.sub(r'_x([0-9A-Fa-f]{4})_', lambda m: chr(int(m[1], 16)), cell.text)


@pytest.mark.parametrize('editor', ['array', 'builder_json'])
@pytest.mark.parametrize('count', [1, 4, 5, 10])
@pytest.mark.parametrize('text,kind', [
    (('W\u00a0' * 30) + 'W', 'nbsp'),
    ('Test' + '\vline' * 7, 'vt'),
])
def test_review_repros_fit_serialized_both_keys_all_columns(text, kind, count, editor, tmp_path):
    for table in serialized_tables(text, editor, count, tmp_path):
        for row in list(table.rows)[1:]:
            for col, cell in enumerate(row.cells):
                assert cell.text == text
                width = (table.columns[col].width - cell.margin_left - cell.margin_right) / 914400
                height = (row.height - cell.margin_top - cell.margin_bottom) / 914400
                sizes = [p.font.size.pt for p in cell.text_frame.paragraphs]
                assert len(set(sizes)) == 1
                pt = sizes[0]
                assert 0 < pt < 20
                if kind == 'nbsp':
                    # Independent Arial hmtx advances: W=1933, NBSP=569 / 2048 em.
                    # This is ONE unbreakable span, 10.443 inches at 20pt.
                    assert (31 * 1933 + 30 * 569) / 2048 * pt / 72 <= width
                else:
                    paragraphs = cell._tc.xpath('./a:txBody/a:p')
                    breaks = cell._tc.xpath('./a:txBody/a:p/a:br')
                    assert len(paragraphs) == 1
                    assert len(breaks) == 7
                    assert (len(paragraphs) + len(breaks)) * pt * 1.2 / 72 <= height


@pytest.mark.parametrize('editor', ['array', 'builder_json'])
@pytest.mark.parametrize('separator', ['\n', '\v', '\n\v', '\v\n', '\v\v'])
def test_explicit_breaks_include_empty_and_trailing_lines(separator, editor, tmp_path):
    text = separator + 'Test' + separator * 7
    for table in serialized_tables(text, editor, 1, tmp_path):
        for cell in table.rows[1].cells:
            assert cell.text == text
            line_count = len(cell._tc.xpath('./a:txBody/a:p')) + len(cell._tc.xpath('./a:txBody/a:p/a:br'))
            assert line_count == 1 + 8 * len(separator)
            pt = cell.text_frame.paragraphs[0].font.size.pt
            height = (table.rows[1].height - cell.margin_top - cell.margin_bottom) / 914400
            assert line_count * pt * 1.2 / 72 <= height


@pytest.mark.parametrize('editor', ['array', 'builder_json'])
@pytest.mark.parametrize('separator', [
    '\u00a0', '\u202f', '\u2007', '\u2060', '\ufeff',
    '\u00ad', '\r', '\f', '\x1c', '\x1d', '\x1e',
])
def test_other_unicode_separators_are_preserved_and_never_disappear_from_width(separator, editor, tmp_path):
    # A conservative width bound remains valid whether a discretionary break
    # variant is supported by the installed PowerPoint version or not.
    text = ('W' + separator) * 30 + 'W'
    for table in serialized_tables(text, editor, 1, tmp_path):
        for col, cell in enumerate(table.rows[1].cells):
            assert decoded_cell_text(cell) == text
            pt = cell.text_frame.paragraphs[0].font.size.pt
            width = (table.columns[col].width - cell.margin_left - cell.margin_right) / 914400
            assert 31 * 1933 / 2048 * pt / 72 <= width


@pytest.mark.parametrize('editor', ['array', 'builder_json'])
@pytest.mark.parametrize('separator', ['\u0085', '\u2028', '\u2029'])
def test_unicode_mandatory_breaks_bound_height_and_width(separator, editor, tmp_path):
    text = 'Test' + (separator + 'line') * 7
    for table in serialized_tables(text, editor, 1, tmp_path):
        for cell in table.rows[1].cells:
            assert cell.text == text
            pt = cell.text_frame.paragraphs[0].font.size.pt
            height = (table.rows[1].height - cell.margin_top - cell.margin_bottom) / 914400
            assert 8 * pt * 1.2 / 72 <= height


@pytest.mark.parametrize('separator', [
    ' ', '\u1680', '\u2000', '\u2001', '\u2002', '\u2003', '\u2004',
    '\u2005', '\u2006', '\u2008', '\u2009', '\u200a', '\u205f', '\u3000', '\u200b',
])
def test_breakable_unicode_spaces_keep_20_pt_when_two_lines_fit(separator):
    # Seven W glyphs fit in two lines even with full-em separators in every
    # column at 20pt. Nonbreaking equivalents require shrinking at this length.
    text = separator.join(['W'] * 7)
    _, shape = build([text] * 4)
    for cell in shape.table.rows[1].cells:
        assert cell.text == text
        assert cell.text_frame.paragraphs[0].font.size == Pt(20)


@pytest.mark.parametrize('joiner', ['\u2060', '\ufeff'])
def test_joiner_prevents_break_at_adjacent_ordinary_space(joiner):
    text = ('W ' + joiner) * 30 + 'W'
    _, shape = build([text] * 4)
    for col, cell in enumerate(shape.table.rows[1].cells):
        assert cell.text == text
        pt = cell.text_frame.paragraphs[0].font.size.pt
        width = (shape.table.columns[col].width - cell.margin_left - cell.margin_right) / 914400
        assert (31 * 1933 + 30 * 569) / 2048 * pt / 72 <= width


@pytest.mark.parametrize('text', ['Test', 'W W W W W W W W W W', 'Test\vline', 'Test\nline'])
def test_fitting_short_and_ordinary_space_values_still_start_at_exactly_20_pt(text):
    _, shape = build([text] * 4)
    for cell in shape.table.rows[1].cells:
        assert cell.text == text
        assert all(p.font.size == Pt(20) for p in cell.text_frame.paragraphs)


@pytest.mark.parametrize('text', ['Test\tline', 'W\t' * 30 + 'W', ' Test  Name ', ' ' * 40 + 'W'])
def test_tabs_and_repeated_spaces_preserve_exact_characters(text):
    _, shape = build([text] * 4)
    stream = io.BytesIO()
    shape.part.package.presentation_part.presentation.save(stream)
    reopened = Presentation(stream)
    table = next(sh.table for sh in reopened.slides[-1].shapes if sh.has_table)
    for cell in table.rows[1].cells:
        assert cell.text == text
        assert 0 < cell.text_frame.paragraphs[0].font.size.pt <= 20
