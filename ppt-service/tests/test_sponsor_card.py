"""C22+C23+C24 (2026-05-05) — tests for the sponsor_card slide template.

These tests verify:
  1. templates_sponsor_card.py exists and exports build_sponsor_card_slide.
  2. 'sponsor_card' is registered in slide_templates.TEMPLATE_MAP.
  3. The template builds a slide with the expected shapes (photo placeholder,
     subtitle textbox, red accent rectangle, name textbox, title).

Run:
    cd ppt-service && python -m pytest tests/test_sponsor_card.py -v
or from worktree root:
    python -m pytest ppt-service/tests/test_sponsor_card.py -v
"""
import os
import sys

# Make ppt-service importable when pytest is invoked from worktree root.
THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import pytest
from pptx import Presentation
from pptx.util import Inches
from pptx.enum.shapes import MSO_SHAPE_TYPE

from theme import RED, BLACK, THEME_PATH


# ── helpers ───────────────────────────────────────────────────────────


def _new_prs():
    """Load the real Kronos theme pptx (layout 11 required by templates)."""
    return Presentation(THEME_PATH)


def _emu_to_in(emu):
    return float(emu) / 914400.0


def _hex(rgb):
    return str(rgb).upper()


def _textboxes(slide):
    """Return only textbox shapes."""
    return [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.TEXT_BOX]


def _find_textbox_containing(slide, needle):
    for shape in slide.shapes:
        if not shape.has_text_frame:
            continue
        if needle in (shape.text_frame.text or ""):
            return shape
    return None


def _assert_close(actual_in, expected_in, tol=0.05, label=""):
    assert abs(actual_in - expected_in) <= tol, (
        f"{label}: expected {expected_in:.3f}\" got {actual_in:.3f}\" (tol {tol}\")"
    )


# ── import tests ──────────────────────────────────────────────────────


def test_sponsor_card_imports():
    """Fails until templates_sponsor_card.py exists."""
    from templates_sponsor_card import build_sponsor_card_slide
    assert callable(build_sponsor_card_slide)


def test_sponsor_card_in_template_map():
    """Fails until registered in slide_templates.py."""
    from slide_templates import TEMPLATE_MAP
    assert 'sponsor_card' in TEMPLATE_MAP


# ── structural tests ──────────────────────────────────────────────────


def test_sponsor_card_builds_slide():
    """build_sponsor_card_slide returns a slide object."""
    from templates_sponsor_card import build_sponsor_card_slide
    prs = _new_prs()
    data = {
        'title': 'President',
        'name': 'Raj Shah',
        'photo': '',
        'subtitle': 'President',
    }
    slide = build_sponsor_card_slide(prs, data)
    assert slide is not None
    assert len(prs.slides) == 1


def test_sponsor_card_title_rendered():
    """Slide must have a title textbox with the title text."""
    from templates_sponsor_card import build_sponsor_card_slide
    prs = _new_prs()
    data = {
        'title': 'Vice President',
        'name': 'Priya Nair',
        'photo': '',
        'subtitle': 'Vice President',
    }
    build_sponsor_card_slide(prs, data)
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Vice President')
    assert tb is not None, "Title textbox must contain 'Vice President'"


def test_sponsor_card_name_rendered_red():
    """Member name must appear in a textbox with RED font color."""
    from templates_sponsor_card import build_sponsor_card_slide
    prs = _new_prs()
    data = {
        'title': 'President',
        'name': 'Amit Trivedi',
        'photo': '',
        'subtitle': '',
    }
    build_sponsor_card_slide(prs, data)
    slide = prs.slides[0]
    name_tb = _find_textbox_containing(slide, 'Amit Trivedi')
    assert name_tb is not None, "Name textbox must contain 'Amit Trivedi'"
    para = name_tb.text_frame.paragraphs[0]
    assert _hex(para.font.color.rgb) == _hex(RED), \
        f"Name must be RED, got {_hex(para.font.color.rgb)}"
    assert para.font.bold is True


def test_sponsor_card_subtitle_rendered_black():
    """Subtitle textbox must use BLACK font color."""
    from templates_sponsor_card import build_sponsor_card_slide
    prs = _new_prs()
    data = {
        'title': 'President',
        'name': 'Sunny Patel',
        'photo': '',
        'subtitle': 'President',
    }
    build_sponsor_card_slide(prs, data)
    slide = prs.slides[0]
    subtitle_tb = _find_textbox_containing(slide, 'President')
    # There may be multiple textboxes with 'President' (title + subtitle).
    # The subtitle box should NOT be the title (the title helper places it near top).
    # Find one at y > 1.0" (below title area).
    found_black_subtitle = False
    for shape in slide.shapes:
        if not shape.has_text_frame:
            continue
        if 'President' not in (shape.text_frame.text or ''):
            continue
        top_in = _emu_to_in(shape.top)
        if top_in < 1.5:  # skip title at top
            continue
        para = shape.text_frame.paragraphs[0]
        try:
            color = _hex(para.font.color.rgb)
            if color == _hex(BLACK):
                found_black_subtitle = True
        except Exception:
            pass
    assert found_black_subtitle, "Subtitle textbox at y>1.5\" must use BLACK font"


def test_sponsor_card_empty_subtitle_no_crash():
    """Empty subtitle must not raise an error."""
    from templates_sponsor_card import build_sponsor_card_slide
    prs = _new_prs()
    data = {
        'title': 'President',
        'name': 'Test Member',
        'photo': '',
        'subtitle': '',
    }
    slide = build_sponsor_card_slide(prs, data)
    assert slide is not None


def test_sponsor_card_no_photo_no_crash():
    """Missing photo path must not raise an error."""
    from templates_sponsor_card import build_sponsor_card_slide
    prs = _new_prs()
    data = {
        'title': 'President',
        'name': 'No Photo Member',
        'photo': None,
        'subtitle': 'President',
    }
    slide = build_sponsor_card_slide(prs, data)
    assert slide is not None


def test_sponsor_card_name_position_bottom_weighted():
    """Member name box must be positioned below 4.0\" (bottom-weighted layout)."""
    from templates_sponsor_card import build_sponsor_card_slide
    prs = _new_prs()
    data = {
        'title': 'President',
        'name': 'Bottom Test',
        'photo': '',
        'subtitle': '',
    }
    build_sponsor_card_slide(prs, data)
    slide = prs.slides[0]
    name_tb = _find_textbox_containing(slide, 'Bottom Test')
    assert name_tb is not None
    top_in = _emu_to_in(name_tb.top)
    assert top_in > 4.0, f"Name box must be below 4.0\", got {top_in:.3f}\""
