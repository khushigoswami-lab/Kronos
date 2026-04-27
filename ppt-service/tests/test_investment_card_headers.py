"""Regression tests for build_investment_card_slide header layout (C11).

Pre-fix bug: headers on slide_72_total_annual_investment used a fixed 20pt
font in a 4.9" content-width textbox. Custom long header strings such as
"For Existing Renewing Senior Members" overflowed / truncated the textbox.

Fix: widen the cards (5.5" → 6.0"), grow the header textbox content
height (0.6" → 0.8") and switch the header to a `fit_font_size()` ladder
so it shrinks dynamically (28pt → 16pt) instead of clipping. Title font
also bumped to 44pt and item rows to 24pt max.
"""
import os
import sys

import pytest
from pptx import Presentation
from pptx.util import Pt, Inches

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_misc import build_investment_card_slide
from theme import (
    SAFE_TOP,
    SAFE_BOTTOM,
    SAFE_LEFT,
    SAFE_RIGHT,
    SLIDE_W,
)

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def _find_header_textboxes(slide):
    """Return the two header textbox shapes (white text on red pill).

    Identified by being a textbox whose first paragraph text matches one of
    the supplied header strings — caller filters externally if needed.
    Returns shapes ordered by `left` (so left card first, right card second).
    """
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    boxes = []
    for sh in slide.shapes:
        if sh.has_text_frame and sh.shape_type == MSO_SHAPE_TYPE.TEXT_BOX:
            tf = sh.text_frame
            if tf.paragraphs and tf.paragraphs[0].runs:
                first = tf.paragraphs[0].runs[0]
                # The header runs are bold + sized; we'll grab all non-empty
                # textboxes and let the caller assert text equality.
                boxes.append(sh)
    boxes.sort(key=lambda s: s.left)
    return boxes


def _header_box_for(slide, header_text):
    """Return the header textbox whose first-paragraph text equals header_text."""
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    for sh in slide.shapes:
        if sh.has_text_frame and sh.shape_type == MSO_SHAPE_TYPE.TEXT_BOX:
            p0 = sh.text_frame.paragraphs[0]
            if p0.runs and p0.runs[0].text == header_text:
                return sh
    return None


def test_card_widened_to_use_more_horizontal_space():
    """Card row should span at least 12.0" (vs old 11.6" with card_w=5.5)."""
    prs = _new_prs()
    before = len(prs.slides)
    build_investment_card_slide(prs, {
        "left_header": "For New Members",
        "left_items": "A\nB\nC",
        "right_header": "For Renewing Members",
        "right_items": "A\nB\nC",
    })
    slide = prs.slides[before]
    left_hdr = _header_box_for(slide, "For New Members")
    right_hdr = _header_box_for(slide, "For Renewing Members")
    assert left_hdr is not None and right_hdr is not None

    # Each header textbox content width should be >= 5.2" (i.e. card_w - 0.6"
    # gutter where 0.6" = 2 * 0.3" inset). Old layout: card_w=5.5 →
    # header_w = 4.9". New layout: card_w=6.0 → header_w = 5.4".
    min_header_w = Inches(5.2)
    assert left_hdr.width >= min_header_w, \
        f"left header width {left_hdr.width} < {min_header_w} (card not widened)"
    assert right_hdr.width >= min_header_w, \
        f"right header width {right_hdr.width} < {min_header_w} (card not widened)"


def test_header_font_shrinks_dynamically_for_long_text():
    """Long header text should render at a SMALLER font than short header text.

    Old layout: fixed 20pt regardless of length → overflow.
    New layout: fit_font_size() ladder → shrinks gracefully.
    """
    short_header = "For New Members"
    long_header = "For Existing Renewing Senior Members"

    prs_short = _new_prs()
    before = len(prs_short.slides)
    build_investment_card_slide(prs_short, {
        "left_header": short_header,
        "left_items": "A",
        "right_header": "For Renewing Members",
        "right_items": "A",
    })
    short_slide = prs_short.slides[before]
    short_box = _header_box_for(short_slide, short_header)
    assert short_box is not None
    short_pt = short_box.text_frame.paragraphs[0].font.size

    prs_long = _new_prs()
    before = len(prs_long.slides)
    build_investment_card_slide(prs_long, {
        "left_header": long_header,
        "left_items": "A",
        "right_header": "For Renewing Members",
        "right_items": "A",
    })
    long_slide = prs_long.slides[before]
    long_box = _header_box_for(long_slide, long_header)
    assert long_box is not None
    long_pt = long_box.text_frame.paragraphs[0].font.size

    assert short_pt is not None and long_pt is not None, \
        "fit_font_size() must explicitly set font size (no None / inherit)"
    assert long_pt < short_pt, \
        f"long header pt {long_pt} should be < short header pt {short_pt} (dynamic shrink missing)"


def test_header_font_at_least_16pt_floor_for_very_long_text():
    """Header font must not collapse below 16pt — readable even at floor."""
    very_long = "For Existing Renewing Senior Members of Long Tenure"
    prs = _new_prs()
    before = len(prs.slides)
    build_investment_card_slide(prs, {
        "left_header": very_long,
        "left_items": "A",
        "right_header": "For Renewing Members",
        "right_items": "A",
    })
    slide = prs.slides[before]
    box = _header_box_for(slide, very_long)
    assert box is not None
    pt = box.text_frame.paragraphs[0].font.size
    assert pt is not None
    assert pt >= Pt(16), f"header pt {pt} fell below 16pt floor for very-long text"


def test_short_header_uses_max_28pt_for_better_visibility():
    """Short headers should grow to max 28pt (was fixed 20pt)."""
    prs = _new_prs()
    before = len(prs.slides)
    build_investment_card_slide(prs, {
        "left_header": "For New",
        "left_items": "A",
        "right_header": "For Old",
        "right_items": "A",
    })
    slide = prs.slides[before]
    box = _header_box_for(slide, "For New")
    assert box is not None
    pt = box.text_frame.paragraphs[0].font.size
    # New ladder caps at 28pt — short text should hit the cap.
    assert pt == Pt(28), f"short header pt {pt} != 28pt (max ladder cap not used)"


def test_card_row_stays_within_slide_bounds():
    """Card row must fit horizontally inside slide bounds."""
    prs = _new_prs()
    before = len(prs.slides)
    build_investment_card_slide(prs, {
        "left_header": "For New Members",
        "left_items": "A",
        "right_header": "For Renewing Members",
        "right_items": "A",
    })
    slide = prs.slides[before]

    from pptx.enum.shapes import MSO_SHAPE_TYPE
    # Find the two card-background ROUNDED_RECTANGLE shapes (the largest red-bordered ones).
    rect_shapes = [
        sh for sh in slide.shapes
        if sh.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE
    ]
    # Cards are the tallest rounded rects on the slide.
    cards = sorted(rect_shapes, key=lambda s: s.height, reverse=True)[:2]
    cards.sort(key=lambda s: s.left)
    assert len(cards) == 2

    leftmost = cards[0].left
    rightmost = cards[1].left + cards[1].width
    assert leftmost >= 0, f"left card crosses slide left edge: {leftmost}"
    assert rightmost <= SLIDE_W, f"right card crosses slide right edge: {rightmost} > {SLIDE_W}"

    # Cards should be vertically inside SAFE bounds (cards span 1.6"-6.1" by default).
    assert cards[0].top >= SAFE_TOP - 100, f"card top {cards[0].top} above SAFE_TOP {SAFE_TOP}"
    bottom = cards[0].top + cards[0].height
    assert bottom <= SAFE_BOTTOM + 100, f"card bottom {bottom} below SAFE_BOTTOM {SAFE_BOTTOM}"


def test_title_font_bumped_to_44pt():
    """Title should render at 44pt (was 38pt)."""
    prs = _new_prs()
    before = len(prs.slides)
    build_investment_card_slide(prs, {
        "title": "TOTAL ANNUAL INVESTMENT",
        "left_header": "A",
        "left_items": "A",
        "right_header": "B",
        "right_items": "B",
    })
    slide = prs.slides[before]
    # Title is the textbox with text 'TOTAL ANNUAL INVESTMENT'.
    title_box = None
    for sh in slide.shapes:
        if sh.has_text_frame and sh.text_frame.paragraphs:
            p = sh.text_frame.paragraphs[0]
            if p.runs and p.runs[0].text == "TOTAL ANNUAL INVESTMENT":
                title_box = sh
                break
    assert title_box is not None
    pt = title_box.text_frame.paragraphs[0].font.size
    assert pt == Pt(44), f"title pt {pt} != 44pt"
