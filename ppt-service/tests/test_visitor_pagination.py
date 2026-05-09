"""Tests for build_visitor_welcome_slide pagination at 6 visitors/slide (R13 MR-E).

Locked decisions (docs/plans/2026-05-08-ppt-round13-lifecycle-consolidation.md §MR-E):
- VISITORS_PER_SLIDE = 6
- Row height: keep current 0.65" baseline (NO compression below threshold)
- Pagination: straight chunks ("first 6 on slide 1, next 6 on slide 2"),
  NOT distributeEvenly([7], 6) → [4,3]

Coverage:
- 1 visitor → 1 slide (current behavior preserved)
- 6 visitors → 1 slide (boundary; byte-identical to pre-MR-E baseline)
- 7 visitors → 2 slides (6 + 1)
- 12 visitors → 2 slides (6 + 6 boundary)
- 13 visitors → 3 slides (6 + 6 + 1)

Each test asserts:
- Correct number of slides emitted
- Each slide has the right visitor count (rows = chunk + 1 header)
- NO row crosses SAFE_BOTTOM = 6.31" (audience-visible safe-zone bottom)
"""
import os
import sys

import pytest
from pptx import Presentation
from pptx.util import Inches

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_misc import (  # noqa: E402
    VISITORS_PER_SLIDE,
    build_visitor_welcome_slide,
)
from theme import SAFE_BOTTOM, SLIDE_W, SLIDE_H, THEME_PATH  # noqa: E402


def _new_prs():
    prs = Presentation(THEME_PATH) if os.path.exists(THEME_PATH) else Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    return prs


def _build(visitor_count, prs=None):
    """Build N visitors and return (prs, list of new slides emitted)."""
    if prs is None:
        prs = _new_prs()
    visitors = [
        {"visitor_name": f"Visitor {i}", "invited_by": f"Host {i}"}
        for i in range(1, visitor_count + 1)
    ]
    before = len(prs.slides)
    build_visitor_welcome_slide(prs, {"title": "Welcome Visitors", "visitors": visitors})
    after = len(prs.slides)
    return prs, list(prs.slides)[before:after]


def _table(slide):
    for sh in slide.shapes:
        if sh.has_table:
            return sh.shapes_or_self_top_bottom() if hasattr(sh, "shapes_or_self_top_bottom") else sh
    return None


def _table_shape(slide):
    """Return the table-bearing shape so we can read top/height in EMU."""
    for sh in slide.shapes:
        if sh.has_table:
            return sh
    raise AssertionError("Table not found on slide")


def _data_row_count(slide):
    """Return the number of data rows (excluding header) on a visitor slide."""
    sh = _table_shape(slide)
    return len(sh.table.rows) - 1  # subtract header


def _last_row_bottom_emu(slide):
    """Approximate bottom edge of the last table row in EMU.

    python-pptx doesn't expose per-row heights reliably across versions, so we
    assert the table's overall bottom (top + height) doesn't cross SAFE_BOTTOM.
    For a 6-row body (1 header + 6 data) at 0.65" each, bottom = 1.5" + 4.55"
    = 6.05" → ≤ 6.31" SAFE_BOTTOM.
    """
    sh = _table_shape(slide)
    return sh.top + sh.height


# ────────────────────────────────────────────────────────────────────
# 1. Constant locked at 6 (catches accidental retuning).
# ────────────────────────────────────────────────────────────────────
def test_visitors_per_slide_constant_locked_at_6():
    assert VISITORS_PER_SLIDE == 6, (
        "VISITORS_PER_SLIDE is locked at 6 per R13 MR-E (plan §Decisions Locked). "
        "Changing it requires a new plan revision and SAFE_BOTTOM math review."
    )


# ────────────────────────────────────────────────────────────────────
# 2. 1 visitor → 1 slide (current behavior preserved).
# ────────────────────────────────────────────────────────────────────
def test_1_visitor_emits_1_slide():
    _, slides = _build(1)
    assert len(slides) == 1, f"1 visitor → 1 slide expected, got {len(slides)}"
    assert _data_row_count(slides[0]) == 1


def test_1_visitor_within_safe_bottom():
    _, slides = _build(1)
    bottom = _last_row_bottom_emu(slides[0])
    assert bottom <= SAFE_BOTTOM, (
        f"1-visitor table bottom {bottom / 914400:.3f}in exceeds "
        f"SAFE_BOTTOM {SAFE_BOTTOM / 914400:.3f}in"
    )


# ────────────────────────────────────────────────────────────────────
# 3. 6 visitors → 1 slide (boundary — byte-equivalent to pre-MR-E).
# ────────────────────────────────────────────────────────────────────
def test_6_visitors_emits_1_slide():
    _, slides = _build(6)
    assert len(slides) == 1, f"6 visitors → 1 slide expected, got {len(slides)}"
    assert _data_row_count(slides[0]) == 6


def test_6_visitors_within_safe_bottom():
    """SAFE_BOTTOM=6.31"; table_top 1.5" + 7 rows × 0.65" = 6.05". Margin 0.26"."""
    _, slides = _build(6)
    bottom = _last_row_bottom_emu(slides[0])
    assert bottom <= SAFE_BOTTOM, (
        f"6-visitor table bottom {bottom / 914400:.3f}in exceeds "
        f"SAFE_BOTTOM {SAFE_BOTTOM / 914400:.3f}in"
    )


# ────────────────────────────────────────────────────────────────────
# 4. 7 visitors → 2 slides (6 + 1).
# ────────────────────────────────────────────────────────────────────
def test_7_visitors_emits_2_slides_split_6_1():
    _, slides = _build(7)
    assert len(slides) == 2, f"7 visitors → 2 slides expected, got {len(slides)}"
    assert _data_row_count(slides[0]) == 6, (
        f"Slide 1 should have 6 visitors (first chunk), got {_data_row_count(slides[0])}"
    )
    assert _data_row_count(slides[1]) == 1, (
        f"Slide 2 should have 1 visitor (overflow), got {_data_row_count(slides[1])}"
    )


def test_7_visitors_all_slides_within_safe_bottom():
    _, slides = _build(7)
    for idx, slide in enumerate(slides, start=1):
        bottom = _last_row_bottom_emu(slide)
        assert bottom <= SAFE_BOTTOM, (
            f"7-visitor slide {idx} table bottom {bottom / 914400:.3f}in exceeds "
            f"SAFE_BOTTOM {SAFE_BOTTOM / 914400:.3f}in"
        )


def test_7_visitors_global_row_numbering_continues_across_slides():
    """Slide 1 should number rows 1-6; slide 2 should number row 7."""
    _, slides = _build(7)
    # Slide 1, row 1 (after header) → "#1"; slide 1, row 6 → "#6"
    s1 = _table_shape(slides[0]).table
    assert s1.cell(1, 0).text == "1", "Slide 1 first data row should be #1"
    assert s1.cell(6, 0).text == "6", "Slide 1 last data row should be #6"
    # Slide 2, row 1 → "#7" (continuation)
    s2 = _table_shape(slides[1]).table
    assert s2.cell(1, 0).text == "7", (
        "Slide 2 first data row should be #7 (continuous global numbering)"
    )


# ────────────────────────────────────────────────────────────────────
# 5. 12 visitors → 2 slides (6 + 6 boundary).
# ────────────────────────────────────────────────────────────────────
def test_12_visitors_emits_2_slides_split_6_6():
    _, slides = _build(12)
    assert len(slides) == 2, f"12 visitors → 2 slides expected, got {len(slides)}"
    assert _data_row_count(slides[0]) == 6
    assert _data_row_count(slides[1]) == 6


def test_12_visitors_all_slides_within_safe_bottom():
    _, slides = _build(12)
    for idx, slide in enumerate(slides, start=1):
        bottom = _last_row_bottom_emu(slide)
        assert bottom <= SAFE_BOTTOM, (
            f"12-visitor slide {idx} table bottom {bottom / 914400:.3f}in exceeds "
            f"SAFE_BOTTOM {SAFE_BOTTOM / 914400:.3f}in"
        )


def test_12_visitors_continuation_numbering():
    _, slides = _build(12)
    s2 = _table_shape(slides[1]).table
    assert s2.cell(1, 0).text == "7", "Slide 2 row 1 should be #7"
    assert s2.cell(6, 0).text == "12", "Slide 2 row 6 should be #12"


# ────────────────────────────────────────────────────────────────────
# 6. 13 visitors → 3 slides (6 + 6 + 1).
# ────────────────────────────────────────────────────────────────────
def test_13_visitors_emits_3_slides_split_6_6_1():
    _, slides = _build(13)
    assert len(slides) == 3, f"13 visitors → 3 slides expected, got {len(slides)}"
    assert _data_row_count(slides[0]) == 6
    assert _data_row_count(slides[1]) == 6
    assert _data_row_count(slides[2]) == 1


def test_13_visitors_all_slides_within_safe_bottom():
    _, slides = _build(13)
    for idx, slide in enumerate(slides, start=1):
        bottom = _last_row_bottom_emu(slide)
        assert bottom <= SAFE_BOTTOM, (
            f"13-visitor slide {idx} table bottom {bottom / 914400:.3f}in exceeds "
            f"SAFE_BOTTOM {SAFE_BOTTOM / 914400:.3f}in"
        )


def test_13_visitors_continuation_numbering():
    _, slides = _build(13)
    s3 = _table_shape(slides[2]).table
    assert s3.cell(1, 0).text == "13", "Slide 3 row 1 should be #13"


# ────────────────────────────────────────────────────────────────────
# 7. Title + visitor names propagate to every paginated slide.
# ────────────────────────────────────────────────────────────────────
def test_title_repeats_on_every_paginated_slide():
    """Each chunk slide must have its own 'Welcome Visitors' title — no
    "(continued)" suffix per locked decision; row numbering supplies context."""
    _, slides = _build(13)  # 3 slides
    for idx, slide in enumerate(slides, start=1):
        titles = [
            sh for sh in slide.shapes
            if sh.has_text_frame and "Welcome" in sh.text_frame.text
        ]
        assert titles, f"Slide {idx} missing 'Welcome Visitors' title"


def test_per_slide_visitor_names_match_chunk():
    """Slide 1 has visitors 1-6; slide 2 has visitors 7-12; etc."""
    _, slides = _build(13)
    expected_chunks = [
        list(range(1, 7)),    # slide 1: 1..6
        list(range(7, 13)),   # slide 2: 7..12
        [13],                 # slide 3: 13
    ]
    for slide, expected in zip(slides, expected_chunks):
        table = _table_shape(slide).table
        for row_idx, vid in enumerate(expected, start=1):
            assert table.cell(row_idx, 1).text == f"Visitor {vid}", (
                f"Expected 'Visitor {vid}' at row {row_idx}, got "
                f"{table.cell(row_idx, 1).text!r}"
            )


# ────────────────────────────────────────────────────────────────────
# 8. Empty-list edge case: still emits one (empty) slide.
# ────────────────────────────────────────────────────────────────────
def test_empty_list_emits_one_empty_slide():
    """Slide-numbering cache assumes 1 emitted slide per SlideDefinition for
    visitor_welcome rows when count is 0/empty — preserve that contract."""
    prs = _new_prs()
    before = len(prs.slides)
    build_visitor_welcome_slide(prs, {"title": "Welcome Visitors", "visitors": []})
    after = len(prs.slides)
    assert after - before == 1, "Empty list should still emit 1 (empty) title slide"


# ────────────────────────────────────────────────────────────────────
# 9. Visitors with empty visitor_name are filtered before chunking.
# ────────────────────────────────────────────────────────────────────
def test_empty_visitor_name_rows_filtered_before_pagination():
    """Existing behavior: rows with empty visitor_name are dropped. Pagination
    runs on the FILTERED list, not the raw input — 7 raw entries with one
    empty visitor_name → 6 effective → 1 slide."""
    prs = _new_prs()
    visitors = [
        {"visitor_name": "Real 1", "invited_by": "Host 1"},
        {"visitor_name": "Real 2", "invited_by": "Host 2"},
        {"visitor_name": "Real 3", "invited_by": "Host 3"},
        {"visitor_name": "Real 4", "invited_by": "Host 4"},
        {"visitor_name": "", "invited_by": "Phantom"},  # filtered out
        {"visitor_name": "Real 5", "invited_by": "Host 5"},
        {"visitor_name": "Real 6", "invited_by": "Host 6"},
    ]
    before = len(prs.slides)
    build_visitor_welcome_slide(prs, {"title": "Welcome Visitors", "visitors": visitors})
    after = len(prs.slides)
    assert after - before == 1, "7 raw inputs with 1 blank → 6 effective → 1 slide"


# ────────────────────────────────────────────────────────────────────
# 10. Sanity: pagination does NOT use distributeEvenly (locked decision).
# ────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize(
    "n,expected_chunks",
    [
        (7, [6, 1]),     # NOT [4, 3]
        (8, [6, 2]),     # NOT [4, 4]
        (11, [6, 5]),    # NOT [6, 5] — coincidence; included for clarity
        (14, [6, 6, 2]),
    ],
)
def test_pagination_uses_straight_chunks_not_distribute_evenly(n, expected_chunks):
    _, slides = _build(n)
    actual_chunks = [_data_row_count(s) for s in slides]
    assert actual_chunks == expected_chunks, (
        f"{n} visitors expected chunks {expected_chunks} (straight slicing), "
        f"got {actual_chunks}"
    )
