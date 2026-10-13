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

# Independent of production code. Line pitch is what native PowerPoint really
# lays out, measured with COM TextRange.BoundHeight on Arial at 120% line
# spacing, 5.64 to 20 pt (T1/native/measurements.json, 2026-10-13): the first
# line takes 1.308 x pt and each further line 1.44 x pt. The Arial font file's
# own hhea metrics (C:/Windows/Fonts/arial.ttf via fontTools: ascent 1854,
# descent -434, lineGap 67 over 2048 units/em = 1.1499 em) are only a floor:
# PowerPoint's real pitch is larger, so a fit made from hhea would overflow.
ARIAL_UNITS_PER_EM = 2048
ARIAL_HHEA_LINE_EM = (1854 + 434 + 67) / ARIAL_UNITS_PER_EM
PPT_SPACING_MEASURED = 1.2
PPT_FIRST_LINE_EM = 1.308
PPT_NEXT_LINE_EM = 1.44
assert PPT_NEXT_LINE_EM > PPT_SPACING_MEASURED * ARIAL_HHEA_LINE_EM
# hmtx advances for printable ASCII, same source file.
ARIAL_ADVANCE_UNITS = {
    ' ': 569, '!': 569, '"': 727, '#': 1139, '$': 1139, '%': 1821, '&': 1366, "'": 391,
    '(': 682, ')': 682, '*': 797, '+': 1196, ',': 569, '-': 682, '.': 569, '/': 569,
    '0': 1139, '1': 1139, '2': 1139, '3': 1139, '4': 1139, '5': 1139, '6': 1139,
    '7': 1139, '8': 1139, '9': 1139, ':': 569, ';': 569, '<': 1196, '=': 1196,
    '>': 1196, '?': 1139, '@': 2079, 'A': 1366, 'B': 1366, 'C': 1479, 'D': 1479,
    'E': 1366, 'F': 1251, 'G': 1593, 'H': 1479, 'I': 569, 'J': 1024, 'K': 1366,
    'L': 1139, 'M': 1706, 'N': 1479, 'O': 1593, 'P': 1366, 'Q': 1593, 'R': 1479,
    'S': 1366, 'T': 1251, 'U': 1479, 'V': 1366, 'W': 1933, 'X': 1366, 'Y': 1366,
    'Z': 1251, '[': 569, '\\': 569, ']': 569, '^': 961, '_': 1139, '`': 682, 'a': 1139,
    'b': 1139, 'c': 1024, 'd': 1139, 'e': 1139, 'f': 569, 'g': 1139, 'h': 1139,
    'i': 455, 'j': 455, 'k': 1024, 'l': 455, 'm': 1706, 'n': 1139, 'o': 1139,
    'p': 1139, 'q': 1139, 'r': 682, 's': 1024, 't': 569, 'u': 1139, 'v': 1024,
    'w': 1479, 'x': 1024, 'y': 1024, 'z': 1024, '{': 684, '|': 532, '}': 684,
    '~': 1196,
}


def real_height_in(cell, lines, pt):
    spacing = cell.text_frame.paragraphs[0].line_spacing
    # The native calibration above is for exactly this spacing; a change must
    # be re-measured, not silently reuse these constants.
    assert spacing == PPT_SPACING_MEASURED
    return (PPT_FIRST_LINE_EM + PPT_NEXT_LINE_EM * (lines - 1)) * pt / 72

def advance_in(text, pt):
    return sum(ARIAL_ADVANCE_UNITS[c] for c in text) / ARIAL_UNITS_PER_EM * pt / 72

def independent_lines(cell, pt, width_in):
    """Greedy wrap of the stored ASCII text; LF paragraphs and VT breaks count."""
    total = 0
    for para in cell.text_frame.paragraphs:
        for segment in para.text.split('\v'):
            lines, current = 1, ''
            for word in segment.split(' '):
                assert advance_in(word, pt) <= width_in + 1e-9
                candidate = word if not current else current + ' ' + word
                if current and advance_in(candidate, pt) > width_in:
                    lines, current = lines + 1, word
                else:
                    current = candidate
            total += lines
    return total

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
            assert real_height_in(cell, 9, pt) <= height
        assert pt < 20

def test_alternating_rows_keep_established_fill():
    prs = Presentation(THEME_PATH)
    before = len(prs.slides)
    build_visitor_welcome_slide(prs, {'visitors':[{'visitor_name':'Test Name'}]*4})
    table = next(sh.table for sh in prs.slides[before].shapes if sh.has_table)
    assert str(table.cell(2,0).fill.fore_color.rgb) == 'F5F5F5'


IDS = ('slide_51_welcome_visitors', 'slide_69_welcome_visitors_2')


def serialized_shapes(records, editor, tmp_path):
    """Exercise actual generation routing for both keys, then reopen the PPTX."""
    from full_generation import generate_full_deck
    data = {'visitors': records} if editor == 'array' else {
        '_cards': [{'visitors': json.dumps(records, ensure_ascii=False)}]}
    payload = {'slides': dict.fromkeys(IDS, data),
               'enabled': dict.fromkeys(IDS, True), 'slide_order': list(IDS)}
    deck = tmp_path / 'break-variants.pptx'
    result = generate_full_deck(payload, str(deck))
    count = len(records)
    chunks = [min(4, count - start) for start in range(0, count, 4)]
    assert result.omitted == []
    assert result.slide_keys == [key for key in IDS for _ in chunks]
    shapes = [next(sh for sh in slide.shapes if sh.has_table)
              for slide in Presentation(deck).slides]
    assert [len(sh.table.rows) - 1 for sh in shapes] == chunks * 2
    return shapes


def serialized_tables(text, editor, count, tmp_path):
    records = [dict.fromkeys(KEYS, text) for _ in range(count)]
    return [sh.table for sh in serialized_shapes(records, editor, tmp_path)]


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
                    assert real_height_in(cell, len(paragraphs) + len(breaks), pt) <= height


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
            assert real_height_in(cell, line_count, pt) <= height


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
            assert real_height_in(cell, 8, pt) <= height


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


REPRO_A = 'Test' + '\vline' * 7
REPRO_B = {
    'visitor_name': 'Dr. Bhupendrasinh Jayantibhai Chudasama-Vaghela',
    'company_name': 'Shree Ganesh Precision Engineering and Industrial Automation Private Limited',
    'category': 'Industrial Automation and Precision Engineering Equipment Manufacturing',
    'invited_by': 'Venkataraghavan Subramaniam Iyer Krishnamurthy',
}


@pytest.mark.parametrize('editor', ['array', 'builder_json'])
@pytest.mark.parametrize('count', [1, 4, 5, 10])
@pytest.mark.parametrize('repro', ['A', 'B'])
def test_real_line_pitch_keeps_every_row_fixed_and_table_above_safe_bottom(repro, count, editor, tmp_path):
    records = ([dict.fromkeys(KEYS, REPRO_A) for _ in range(count)] if repro == 'A'
               else [dict(REPRO_B) for _ in range(count)])
    for shape in serialized_shapes(records, editor, tmp_path):
        table = shape.table
        real_bottom = shape.top
        for row_index, row in enumerate(table.rows):
            needed = 0
            for col, cell in enumerate(row.cells):
                if row_index == 0:
                    continue  # one 20 pt header line; checked by the bound below
                pt = cell.text_frame.paragraphs[0].font.size.pt
                assert 1 <= pt <= 20
                width = (table.columns[col].width - cell.margin_left - cell.margin_right) / 914400
                lines = independent_lines(cell, pt, width)
                text_height = real_height_in(cell, lines, pt)
                assert text_height <= (row.height - cell.margin_top - cell.margin_bottom) / 914400
                needed = max(needed, int(text_height * 914400) + cell.margin_top + cell.margin_bottom)
            real_bottom += max(row.height, needed)
        # Header: one bold 20 pt line at the real native pitch.
        header = table.cell(0, 0)
        assert real_height_in(header, 1, 20) <= (table.rows[0].height - header.margin_top - header.margin_bottom) / 914400
        assert real_bottom <= SAFE_BOTTOM
        assert real_bottom == shape.top + sum(r.height for r in table.rows)


@pytest.mark.parametrize('lines,expect_fit', [(41, True), (60, False)])
def test_font_floor_is_one_point_and_unfittable_text_is_not_truncated(lines, expect_fit):
    text = 'Test' + '\vx' * (lines - 1)
    prs = Presentation(THEME_PATH)
    if expect_fit:
        build_visitor_welcome_slide(prs, {'visitors': [dict.fromkeys(KEYS, text)]})
        table = next(sh.table for sh in prs.slides[-1].shapes if sh.has_table)
        for cell in table.rows[1].cells:
            assert cell.text == text
            assert 1 <= cell.text_frame.paragraphs[0].font.size.pt < 1.2
    else:
        with pytest.raises(ValueError, match='cannot fit'):
            build_visitor_welcome_slide(prs, {'visitors': [dict.fromkeys(KEYS, text)]})


def test_unfittable_visitor_slide_is_omitted_with_a_logged_warning_and_never_below_one_point(tmp_path, caplog):
    import logging
    from full_generation import generate_full_deck
    bad = {'visitors': [dict.fromkeys(KEYS, 'W' * 5000)]}
    good = {'visitors': [dict.fromkeys(KEYS, 'Test Value')]}
    payload = {'slides': {IDS[0]: bad, IDS[1]: good},
               'enabled': dict.fromkeys(IDS, True), 'slide_order': list(IDS)}
    with caplog.at_level(logging.WARNING):
        result = generate_full_deck(payload, str(tmp_path / 'omit.pptx'))
    assert [entry['slide_key'] for entry in result.omitted] == [IDS[0]]
    assert result.slide_keys == [IDS[1]]
    assert any('visitor_text_cannot_fit' in record.getMessage() for record in caplog.records)
    assert any('slide_omitted' in record.getMessage() for record in caplog.records)
    xml = b''.join(part.blob for part in Presentation(tmp_path / 'omit.pptx').part.package.iter_parts()
                   if str(part.partname).startswith('/ppt/slides/slide'))
    assert not [int(size) for size in re.findall(rb'\bsz="(\d+)"', xml) if int(size) < 100]


@pytest.mark.parametrize('visitors', [
    '', '   ', 'null', None, '[]', '{}', 'not json', '"text"', '5', 5, [None, 'x', 3],
])
def test_empty_or_malformed_visitors_fall_back_to_a_title_only_slide(visitors):
    prs = Presentation(THEME_PATH)
    before = len(prs.slides)
    build_visitor_welcome_slide(prs, {'visitors': visitors})
    assert len(prs.slides) == before + 1
    assert not [sh for sh in prs.slides[before].shapes if sh.has_table]


def test_visitors_json_string_with_a_valid_record_still_renders_a_table():
    prs = Presentation(THEME_PATH)
    before = len(prs.slides)
    build_visitor_welcome_slide(prs, {'visitors': json.dumps([dict(zip(KEYS, ['Test Name', '', '', '']))])})
    table = next(sh.table for sh in prs.slides[before].shapes if sh.has_table)
    assert table.cell(1, 0).text == 'Test Name'
