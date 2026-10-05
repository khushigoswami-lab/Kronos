"""Structural tests for templates_person.py (multi_person overrides + single_person rewrite).

Tests open the generated Presentation in-memory (no disk round-trip needed — python-pptx
stores shapes on the slide object directly) and assert:
 - Shape counts
 - Position and dimensions (EMU -> inches, tolerance 0.05")
 - Font sizes, colors (hex), bold flags

Run:
    python -m pytest ppt-service/tests/ -v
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
from pptx.util import Inches, Emu

from templates_person import (
    build_multi_person_slide,
    build_single_person_slide,
    build_side_by_side_slide,
    build_presenter_card_slide,
)
from theme import RED, BLACK, DARK_GRAY, GRAY, THEME_PATH


# ── helpers ──────────────────────────────────────────────────────────


def _new_prs():
    """Load the real Kronos theme pptx (layout 11 required by templates)."""
    return Presentation(THEME_PATH)


def _emu_to_in(emu):
    return float(emu) / 914400.0


def _hex(rgb):
    """Render an RGBColor object as its 6-char hex string (no leading #)."""
    return str(rgb).upper()


def _textboxes(slide):
    """Return only textbox shapes (skips pictures, rectangles, etc.)."""
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    return [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.TEXT_BOX]


def _find_textbox_containing(slide, needle):
    for shape in slide.shapes:
        if not shape.has_text_frame:
            continue
        tf = shape.text_frame
        if needle in (tf.text or ""):
            return shape
    return None


def _assert_close(actual_in, expected_in, tol=0.05, label=""):
    assert abs(actual_in - expected_in) <= tol, (
        f"{label}: expected {expected_in:.3f}\" got {actual_in:.3f}\" (tol {tol})"
    )


# ── multi_person overrides (Task #2 + #3) ────────────────────────────


def _people(n):
    return [
        {'name': f'Person {i+1}', 'role': f'Role {i+1}', 'photo': ''}
        for i in range(n)
    ]


def test_multi_person_defaults_count5_role_is_small_gray():
    """Baseline: count=5 with NO overrides → role paragraph uses default
    11pt DARK_GRAY (not bold). Guards that existing callers are untouched."""
    prs = _new_prs()
    data = {'title': 'Test', 'people': _people(5)}
    build_multi_person_slide(prs, data)
    slide = prs.slides[0]
    role_tb = _find_textbox_containing(slide, 'Role 1')
    assert role_tb is not None
    # Second paragraph carries the role.
    role_para = role_tb.text_frame.paragraphs[1]
    assert role_para.font.size.pt == 11
    assert _hex(role_para.font.color.rgb) == _hex(DARK_GRAY)
    assert role_para.font.bold in (False, None)


def test_multi_person_override_role_14pt_black_bold():
    """Task #2 + #3: override role_pt=14, role_color=BLACK, role_bold=True.
    Matches slide_12 Membership Committee and slide_17 Extended LT spec."""
    prs = _new_prs()
    data = {
        'title': 'Membership Committee',
        'people': _people(5),
        'name_pt': 14,
        'role_pt': 14,
        'role_color': 'black',
        'role_bold': True,
        't_reserve': 0.55,
        'ph_override': 1.70,
    }
    build_multi_person_slide(prs, data)
    slide = prs.slides[0]
    role_tb = _find_textbox_containing(slide, 'Role 1')
    assert role_tb is not None
    paragraphs = role_tb.text_frame.paragraphs
    # Name paragraph (14pt, RED, bold)
    assert paragraphs[0].font.size.pt == 14
    assert _hex(paragraphs[0].font.color.rgb) == _hex(RED)
    assert paragraphs[0].font.bold is True
    # Role paragraph (14pt, BLACK, bold)
    assert paragraphs[1].font.size.pt == 14
    assert _hex(paragraphs[1].font.color.rgb) == _hex(BLACK)
    assert paragraphs[1].font.bold is True


def test_multi_person_override_hex_color_string():
    """role_color accepts a '#222222' or '222222' hex string."""
    prs = _new_prs()
    data = {
        'title': 'T',
        'people': _people(5),
        'role_color': '#222222',
        'role_bold': True,
    }
    build_multi_person_slide(prs, data)
    slide = prs.slides[0]
    role_tb = _find_textbox_containing(slide, 'Role 1')
    role_para = role_tb.text_frame.paragraphs[1]
    assert _hex(role_para.font.color.rgb) == '222222'


def test_multi_person_override_ph_and_t_reserve_respect_no_overlap_elt():
    """Extended LT: count=8, ph=1.45, t_reserve=0.55.
    Row2 y=3.90 + 1.45 + 0.10 + 0.55 = 6.00 ≤ 6.31 body bottom. Should not raise."""
    prs = _new_prs()
    data = {
        'title': 'Extended LT',
        'people': _people(8),
        'name_pt': 14,
        'role_pt': 14,
        'role_color': 'black',
        'role_bold': True,
        't_reserve': 0.55,
        'ph_override': 1.45,
    }
    # Should NOT raise.
    build_multi_person_slide(prs, data)
    # Smoke-check: photos rendered with ph=1.45"
    slide = prs.slides[0]
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    pictures_or_rects = [
        s for s in slide.shapes
        if s.shape_type in (MSO_SHAPE_TYPE.PICTURE, MSO_SHAPE_TYPE.AUTO_SHAPE)
    ]
    # Find a placeholder photo shape sized ~1.45" tall
    heights = [_emu_to_in(s.height) for s in pictures_or_rects]
    assert any(abs(h - 1.45) < 0.02 for h in heights), f"no photo with h=1.45 found in {heights}"


def test_multi_person_override_ph_and_t_reserve_mc_no_overlap():
    """Membership Committee: count=5, ph=1.70, t_reserve=0.55.
    Row2 y=3.90 + 1.70 + 0.10 + 0.55 = 6.25 ≤ 6.31 body bottom. Should not raise."""
    prs = _new_prs()
    data = {
        'title': 'Membership Committee',
        'people': _people(5),
        't_reserve': 0.55,
        'ph_override': 1.70,
    }
    build_multi_person_slide(prs, data)  # should NOT raise


# ── single_person right-column rewrite (Task #7) ─────────────────────


def test_single_person_legacy_layout_when_no_company_and_no_category():
    """Gating rule: both company AND category empty → keep existing layout."""
    prs = _new_prs()
    data = {
        'title': 'Old Style',
        'name': 'John Doe',
        'subtitle': 'President',
        'photo': '',
    }
    build_single_person_slide(prs, data)
    slide = prs.slides[0]
    # Name should exist at the legacy y=4.62" position.
    name_tb = _find_textbox_containing(slide, 'John Doe')
    assert name_tb is not None
    _assert_close(_emu_to_in(name_tb.top), 4.62, tol=0.05, label='legacy name top')


def test_single_person_top_weighted_company_info_mode():
    """Gating rule: company present → new top-weighted layout.
    Expected: Name y=1.55 h=0.95; Category y=2.60 h=0.70; Company y=3.40 h=0.80.
    No role row (no 'role' key)."""
    prs = _new_prs()
    data = {
        'title': 'Presenter',
        'name': 'Jane Smith',
        'company': 'Acme Inc',
        'category': 'Construction',
        'photo': '',
    }
    build_single_person_slide(prs, data)
    slide = prs.slides[0]

    name_tb = _find_textbox_containing(slide, 'Jane Smith')
    assert name_tb is not None, 'name not found'
    _assert_close(_emu_to_in(name_tb.top), 1.55, label='name top')
    _assert_close(_emu_to_in(name_tb.height), 0.95, label='name height')
    assert _hex(name_tb.text_frame.paragraphs[0].font.color.rgb) == _hex(RED)
    assert name_tb.text_frame.paragraphs[0].font.bold is True

    cat_tb = _find_textbox_containing(slide, 'Construction')
    assert cat_tb is not None, 'category not found'
    _assert_close(_emu_to_in(cat_tb.top), 2.60, label='category top')
    _assert_close(_emu_to_in(cat_tb.height), 0.70, label='category height')
    assert _hex(cat_tb.text_frame.paragraphs[0].font.color.rgb) == _hex(BLACK)
    assert cat_tb.text_frame.paragraphs[0].font.bold is True

    co_tb = _find_textbox_containing(slide, 'Acme Inc')
    assert co_tb is not None, 'company not found'
    _assert_close(_emu_to_in(co_tb.top), 3.40, label='company top')
    _assert_close(_emu_to_in(co_tb.height), 0.80, label='company height')
    assert _hex(co_tb.text_frame.paragraphs[0].font.color.rgb) == _hex(RED)


def test_single_person_top_weighted_role_title_mode():
    """Gating rule: role key present (ROLE_TITLE mode) → 4-row layout.
    Expected: Role y=1.55 h=0.75; Name y=2.40 h=0.95; Category y=3.45 h=0.70; Company y=4.25 h=0.80."""
    prs = _new_prs()
    data = {
        'title': 'Leadership',
        'name': 'Jane Smith',
        'role': 'President',
        'company': 'Acme Inc',
        'category': 'Construction',
        'photo': '',
    }
    build_single_person_slide(prs, data)
    slide = prs.slides[0]

    role_tb = _find_textbox_containing(slide, 'President')
    assert role_tb is not None, 'role not found'
    _assert_close(_emu_to_in(role_tb.top), 1.55, label='role top')
    _assert_close(_emu_to_in(role_tb.height), 0.75, label='role height')
    assert _hex(role_tb.text_frame.paragraphs[0].font.color.rgb) == _hex(BLACK)
    assert role_tb.text_frame.paragraphs[0].font.bold is True

    name_tb = _find_textbox_containing(slide, 'Jane Smith')
    _assert_close(_emu_to_in(name_tb.top), 2.40, label='name top (role mode)')
    _assert_close(_emu_to_in(name_tb.height), 0.95, label='name height (role mode)')
    assert _hex(name_tb.text_frame.paragraphs[0].font.color.rgb) == _hex(RED)

    cat_tb = _find_textbox_containing(slide, 'Construction')
    _assert_close(_emu_to_in(cat_tb.top), 3.45, label='category top')

    co_tb = _find_textbox_containing(slide, 'Acme Inc')
    _assert_close(_emu_to_in(co_tb.top), 4.25, label='company top')


def test_single_person_top_weighted_prefers_role_over_subtitle():
    """When both 'role' and 'subtitle' are present, 'role' wins."""
    prs = _new_prs()
    data = {
        'name': 'Jane Smith',
        'role': 'President',
        'subtitle': 'IGNORED',
        'company': 'Acme',
        'category': '',
        'photo': '',
    }
    build_single_person_slide(prs, data)
    slide = prs.slides[0]
    # Verify 'President' renders as the role row at y=1.55
    role_tb = _find_textbox_containing(slide, 'President')
    assert role_tb is not None
    _assert_close(_emu_to_in(role_tb.top), 1.55, label='role top')
    # 'IGNORED' must not appear
    assert _find_textbox_containing(slide, 'IGNORED') is None


def test_single_person_photo_left_dimensions():
    """New layout: photo at (0.55, 1.50) sized 3.8 x 4.5."""
    prs = _new_prs()
    data = {
        'name': 'Jane',
        'company': 'X',
        'photo': '',  # placeholder shape still rendered
    }
    build_single_person_slide(prs, data)
    slide = prs.slides[0]
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    shapes = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE]
    # Find a shape at ~3.8 x 4.5
    hit = None
    for s in shapes:
        if abs(_emu_to_in(s.width) - 3.8) < 0.05 and abs(_emu_to_in(s.height) - 4.5) < 0.05:
            hit = s
            break
    assert hit is not None, 'photo placeholder at 3.8"x4.5" not found'
    _assert_close(_emu_to_in(hit.left), 0.55, label='photo left')
    _assert_close(_emu_to_in(hit.top), 1.50, label='photo top')


def test_single_person_top_weighted_only_category_no_company():
    """Gating: category present (even if company blank) → top layout."""
    prs = _new_prs()
    data = {
        'name': 'Jane',
        'category': 'Construction',
        'photo': '',
    }
    build_single_person_slide(prs, data)
    slide = prs.slides[0]
    name_tb = _find_textbox_containing(slide, 'Jane')
    _assert_close(_emu_to_in(name_tb.top), 1.55, label='name in top-weighted layout')


# ── presenter_card still forwards to single_person ───────────────────


def test_presenter_card_uses_top_weighted_layout():
    """presenter_card is a wrapper that forwards to build_single_person_slide
    and always passes company/category — new top-weighted layout always fires."""
    prs = _new_prs()
    data = {
        'title': 'Feature Presentation',
        'name': 'Jane Smith',
        'company': 'Acme Inc',
        'category': 'Construction',
        'photo': '',
    }
    build_presenter_card_slide(prs, data)
    slide = prs.slides[0]
    name_tb = _find_textbox_containing(slide, 'Jane Smith')
    _assert_close(_emu_to_in(name_tb.top), 1.55, label='presenter name top')


# ── R13 / MR-F red accent line on single_person ──────────────────────
#
# The bottom-weighted (legacy) branch has always drawn a red accent
# rectangle just above the name. The top-weighted branch (added when
# company info became part of the right column) lost that accent. R13
# MR-F restores the accent in BOTH branches so the brand red line is
# consistent regardless of card content.
#
# Geometry contract (must hold across all sub-branches):
#   - shape: MSO_SHAPE.RECTANGLE, fill RED, no border
#   - width = 0.84", height = 0.05"
#   - left  = 5.0" (top-weighted) or 4.90" (legacy bottom-weighted)
#   - top   = 2.30" (top-weighted, role mode — between Role and Name)
#           = 1.45" (top-weighted, no-role mode — just above Name)
#           = 4.50" (legacy bottom-weighted — unchanged)


def _accent_rects(slide):
    """Return AUTO_SHAPE rectangles whose dimensions match the red accent
    line spec (0.84" x 0.05", fill RED). Photo-placeholder rectangles
    differ by both size and fill so they never collide."""
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    hits = []
    for s in slide.shapes:
        if s.shape_type != MSO_SHAPE_TYPE.AUTO_SHAPE:
            continue
        if not (
            abs(_emu_to_in(s.width) - 0.84) < 0.02
            and abs(_emu_to_in(s.height) - 0.05) < 0.02
        ):
            continue
        try:
            fc = s.fill.fore_color.rgb
        except (AttributeError, TypeError):
            continue
        if _hex(fc) != _hex(RED):
            continue
        hits.append(s)
    return hits


def test_red_line_top_weighted_with_role():
    """ROLE_TITLE mode (role + company set) renders the red accent rect
    just above the Name row at y=2.30"."""
    prs = _new_prs()
    data = {
        'title': 'Leadership',
        'name': 'Jane Smith',
        'role': 'President',
        'company': 'Acme Inc',
        'category': 'Construction',
        'photo': '',
    }
    build_single_person_slide(prs, data)
    slide = prs.slides[0]
    accents = _accent_rects(slide)
    assert len(accents) == 1, f"expected 1 red accent rect, got {len(accents)}"
    a = accents[0]
    _assert_close(_emu_to_in(a.left), 5.00, label='accent left (role mode)')
    _assert_close(_emu_to_in(a.top), 2.30, label='accent top (role mode)')


def test_red_line_top_weighted_without_role():
    """COMPANY_INFO / MEMBER_NAME mode (company set, role blank) renders
    the red accent rect just above the Name row at y=1.45"."""
    prs = _new_prs()
    data = {
        'name': 'Jane Smith',
        'company': 'Acme Inc',
        'category': 'Construction',
        'photo': '',
    }
    build_single_person_slide(prs, data)
    slide = prs.slides[0]
    accents = _accent_rects(slide)
    assert len(accents) == 1, f"expected 1 red accent rect, got {len(accents)}"
    a = accents[0]
    _assert_close(_emu_to_in(a.left), 5.00, label='accent left (no-role mode)')
    _assert_close(_emu_to_in(a.top), 1.45, label='accent top (no-role mode)')


def test_red_line_bottom_weighted():
    """Regression: legacy bottom-weighted layout (no company AND no
    category, subtitle present) still renders the red accent rect at the
    historical position (4.90", 4.50"). Behavior preserved verbatim."""
    prs = _new_prs()
    data = {
        'name': 'John Doe',
        'subtitle': 'President',
        'photo': '',
    }
    build_single_person_slide(prs, data)
    slide = prs.slides[0]
    accents = _accent_rects(slide)
    assert len(accents) == 1, f"expected 1 red accent rect, got {len(accents)}"
    a = accents[0]
    _assert_close(_emu_to_in(a.left), 4.90, label='accent left (legacy)')
    _assert_close(_emu_to_in(a.top), 4.50, label='accent top (legacy)')


def test_no_red_line_empty_card():
    """Defensive: empty card (no name, no role, no company, no category)
    must NOT draw an accent rect — same gating as the legacy branch's
    `if legacy_subtitle` guard."""
    prs = _new_prs()
    # Force the top-weighted branch by passing an empty company string
    # would not work (bool('') is False). Instead pass a category-like
    # truthy value via the only path that reaches top-weighted: company.
    # An empty card by definition has no company/category/role/name, so
    # we can only exercise the legacy branch's empty case here. The
    # top-weighted branch is unreachable when all four fields are blank
    # (gate falls through to legacy), which already has its own gate.
    data = {
        'name': '',
        'subtitle': '',
        'photo': '',
    }
    build_single_person_slide(prs, data)
    slide = prs.slides[0]
    accents = _accent_rects(slide)
    assert len(accents) == 0, (
        f"expected 0 accent rects on empty card, got {len(accents)}"
    )


# ── name-only roles never print the name twice (Packet 2 / Task 2.1) ──


def _slide_text(slide):
    return "\n".join(
        shape.text_frame.text for shape in slide.shapes if shape.has_text_frame
    )


@pytest.mark.parametrize("mode", ["MEMBER_NAME", "BLANK"])
@pytest.mark.parametrize("count", [1, 3])
def test_multi_person_name_only_modes_print_each_name_once(mode, count):
    # Legacy payloads carried the full name in `role` for MEMBER_NAME; the
    # builder must not render it as a second caption line.
    people = [
        {'name': f'Person {i+1}', 'role': f'Person {i+1}', 'photo': ''}
        for i in range(count)
    ]
    prs = _new_prs()
    slide = build_multi_person_slide(prs, {
        'title': 'Event Announcement',
        'roleDisplayMode': mode,
        'people': people,
    })
    text = _slide_text(slide)
    for i in range(count):
        assert text.count(f'Person {i+1}') == 1, text


def test_multi_person_company_mode_still_prints_role_line():
    prs = _new_prs()
    slide = build_multi_person_slide(prs, {
        'title': 'Team',
        'roleDisplayMode': 'COMPANY_INFO',
        'people': _people(3),
    })
    text = _slide_text(slide)
    for i in range(3):
        assert text.count(f'Role {i+1}') == 1
