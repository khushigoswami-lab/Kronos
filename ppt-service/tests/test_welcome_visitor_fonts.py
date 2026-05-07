"""Tests for build_visitor_welcome_slide font bumps + fit-ladder (R11 M37).

Locked sizes (from docs/plans/2026-05-07-ppt-round11-fixes.md §M37):
- Title: 48pt RED bold (was 40pt).
- Header row: 20pt WHITE bold on RED (was 16pt).
- Data rows: 22pt BLACK regular base size (was 14pt).
- Visitor-name column fit-ladder by character length:
    0-15  → 22pt
    16-22 → 18pt
    23-30 → 16pt
    30+   → 14pt
- Table column widths preserved at 1.0" / 5.0" / 4.333".
- Total table height + title fits within 7.5" slide height for 8 visitors.
"""
import os
import sys

import pytest
from pptx import Presentation
from pptx.util import Inches, Pt, Emu

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_misc import build_visitor_welcome_slide  # noqa: E402
from theme import RED, WHITE, BLACK, SLIDE_H  # noqa: E402

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def _title_textbox(slide):
    """Return the slide-title textbox (first non-table shape with bold red 48pt-ish text)."""
    for sh in slide.shapes:
        if sh.has_text_frame and sh.text_frame.text and 'Welcome' in sh.text_frame.text:
            return sh
    raise AssertionError("Welcome Visitors title textbox not found")


def _table(slide):
    for sh in slide.shapes:
        if sh.has_table:
            return sh.table
    raise AssertionError("Visitor table not found")


def _build_with_visitors(visitors):
    prs = _new_prs()
    before = len(prs.slides)
    build_visitor_welcome_slide(prs, {"title": "Welcome Visitors", "visitors": visitors})
    return prs.slides[before]


# ────────────────────────────────────────────────────────────────────
# Title font (40 → 48pt)
# ────────────────────────────────────────────────────────────────────
def test_title_is_48pt_red_bold():
    slide = _build_with_visitors([{"visitor_name": "Alice", "invited_by": "Bob"}])
    title = _title_textbox(slide)
    run = title.text_frame.paragraphs[0].runs[0] if title.text_frame.paragraphs[0].runs else None
    para = title.text_frame.paragraphs[0]
    # Either run-level or paragraph-level font (depends on how _add_title sets it).
    size = (run.font.size if run and run.font.size else para.font.size)
    assert size == Pt(48), f"Title font should be 48pt, got {size}"
    color = (run.font.color.rgb if run and run.font.color and run.font.color.type else para.font.color.rgb)
    assert color == RED, f"Title color should be RED ({RED}), got {color}"
    bold = (run.font.bold if run and run.font.bold is not None else para.font.bold)
    assert bold is True, f"Title should be bold, got bold={bold}"


# ────────────────────────────────────────────────────────────────────
# Header row (16 → 20pt)
# ────────────────────────────────────────────────────────────────────
def test_header_row_is_20pt_white_bold():
    slide = _build_with_visitors([{"visitor_name": "Alice", "invited_by": "Bob"}])
    table = _table(slide)
    # First header cell (#)
    cell = table.cell(0, 0)
    para = cell.text_frame.paragraphs[0]
    assert para.font.size == Pt(20), f"Header font should be 20pt, got {para.font.size}"
    assert para.font.bold is True, "Header should be bold"
    assert para.font.color.rgb == WHITE, f"Header color should be WHITE, got {para.font.color.rgb}"


# ────────────────────────────────────────────────────────────────────
# Data row baseline (14 → 22pt for short names)
# ────────────────────────────────────────────────────────────────────
def test_data_row_short_name_is_22pt_black():
    slide = _build_with_visitors([
        {"visitor_name": "Alice", "invited_by": "Bob"},  # 5 chars — base 22pt
    ])
    table = _table(slide)
    # Visitor-name column (col 1) on first data row (row 1)
    cell = table.cell(1, 1)
    para = cell.text_frame.paragraphs[0]
    assert para.font.size == Pt(22), f"Short visitor-name should be 22pt, got {para.font.size}"
    assert para.font.color.rgb == BLACK, f"Data color should be BLACK, got {para.font.color.rgb}"
    # The # column and the invited-by column also use 22pt base.
    num_cell = table.cell(1, 0)
    assert num_cell.text_frame.paragraphs[0].font.size == Pt(22)
    invited_cell = table.cell(1, 2)
    assert invited_cell.text_frame.paragraphs[0].font.size == Pt(22)


# ────────────────────────────────────────────────────────────────────
# Fit-ladder for visitor-name column
# ────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize(
    "name,expected_pt",
    [
        ("Alice", 22),                                          # 5 chars → 22pt
        ("A" * 15, 22),                                         # 15 chars (boundary) → 22pt
        ("A" * 16, 18),                                         # 16 chars → 18pt
        ("Vishwanath Krishnamurthy", 16),                       # 24 chars → 16pt (locked plan example)
        ("A" * 22, 18),                                         # 22 chars (boundary) → 18pt
        ("A" * 23, 16),                                         # 23 chars → 16pt
        ("A" * 30, 16),                                         # 30 chars (boundary) → 16pt
        ("A" * 31, 14),                                         # 31 chars → 14pt
        ("Dr. " + "X" * 50, 14),                                # very long → 14pt floor
    ],
)
def test_visitor_name_fit_ladder(name, expected_pt):
    slide = _build_with_visitors([{"visitor_name": name, "invited_by": "Host"}])
    table = _table(slide)
    cell = table.cell(1, 1)  # row 1 = first data row, col 1 = visitor name
    para = cell.text_frame.paragraphs[0]
    assert para.font.size == Pt(expected_pt), (
        f"Name {len(name)} chars should be {expected_pt}pt, got {para.font.size}"
    )


# ────────────────────────────────────────────────────────────────────
# 24-char visitor name shrinks to 16pt (explicit per plan checklist)
# ────────────────────────────────────────────────────────────────────
def test_24_char_visitor_name_shrinks_to_16pt():
    slide = _build_with_visitors([{"visitor_name": "A" * 24, "invited_by": "Host"}])
    table = _table(slide)
    cell = table.cell(1, 1)
    para = cell.text_frame.paragraphs[0]
    assert para.font.size == Pt(16), f"24-char name should be 16pt via fit-ladder, got {para.font.size}"


# ────────────────────────────────────────────────────────────────────
# Column widths preserved (1.0" / 5.0" / 4.333")
# ────────────────────────────────────────────────────────────────────
def test_column_widths_preserved():
    slide = _build_with_visitors([{"visitor_name": "Alice", "invited_by": "Bob"}])
    table = _table(slide)
    # python-pptx returns column widths in EMU. 1 inch = 914400 EMU.
    EMU_PER_INCH = 914400
    assert abs(table.columns[0].width - int(Inches(1.0))) < 100, (
        f"Col 0 should be 1.0in, got {table.columns[0].width / EMU_PER_INCH}in"
    )
    assert abs(table.columns[1].width - int(Inches(5.0))) < 100, (
        f"Col 1 should be 5.0in, got {table.columns[1].width / EMU_PER_INCH}in"
    )
    assert abs(table.columns[2].width - int(Inches(4.333))) < 100, (
        f"Col 2 should be 4.333in, got {table.columns[2].width / EMU_PER_INCH}in"
    )


# ────────────────────────────────────────────────────────────────────
# 8-visitor render fits within 7.5" slide height
# ────────────────────────────────────────────────────────────────────
def test_8_visitors_fits_slide_height():
    visitors = [
        {"visitor_name": f"Visitor {i}", "invited_by": f"Host {i}"}
        for i in range(1, 9)
    ]
    slide = _build_with_visitors(visitors)
    table_shape = next(sh for sh in slide.shapes if sh.has_table)
    # Table top + height must not exceed slide height.
    table_bottom = table_shape.top + table_shape.height
    assert table_bottom <= SLIDE_H, (
        f"Table bottom {table_bottom / 914400:.2f}in exceeds slide height "
        f"{SLIDE_H / 914400:.2f}in"
    )


# ────────────────────────────────────────────────────────────────────
# Alternating row background (#F5F5F5) preserved
# ────────────────────────────────────────────────────────────────────
def test_alternating_row_background_preserved():
    visitors = [
        {"visitor_name": f"V{i}", "invited_by": f"H{i}"} for i in range(1, 5)
    ]
    slide = _build_with_visitors(visitors)
    table = _table(slide)
    # Row 2 (index 2 = second data row, since row 0 is header) should have grey fill.
    # Existing logic: `if row % 2 == 0` where row is the 1-indexed table row →
    # row 2 (second data row) gets grey.
    cell = table.cell(2, 0)
    # python-pptx exposes fill via cell.fill; for solid grey it should equal #F5F5F5.
    from pptx.dml.color import RGBColor as _RGB
    assert cell.fill.fore_color.rgb == _RGB(0xF5, 0xF5, 0xF5), (
        f"Alternating row should be #F5F5F5, got {cell.fill.fore_color.rgb}"
    )
