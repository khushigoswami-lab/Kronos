"""Overflow regression tests for build_weekly_presentation_slide() PHOTO MODE.

Post-deploy fix #3: long category / company / next-presenter strings caused
the dynamic font to wrap onto a second line, and because the text frame had
`vertical_anchor=MSO_ANCHOR.TOP` and a fixed height too small for two lines,
the second line spilled into the next field's box. Fix increases box heights,
switches the anchor to MIDDLE, and lowers the dynamic font caps so wraps are
less likely in the first place.

Run:
    python -m pytest ppt-service/tests/test_weekly_presentation_overflow.py -v
"""
import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from pptx import Presentation
from pptx.enum.text import MSO_ANCHOR

from templates_weekly import build_weekly_presentation_slide
from theme import THEME_PATH


def _new_prs():
    return Presentation(THEME_PATH)


def _find_textbox_containing(slide, needle):
    for shape in slide.shapes:
        if not shape.has_text_frame:
            continue
        if needle in (shape.text_frame.text or ""):
            return shape
    return None


def _bounds(shape):
    return shape.top, shape.top + shape.height


# Long, plausible Kronos-style strings (these are the ones that overflowed).
LONG_CATEGORY = "IT Consultants Software Development"  # 36 chars
LONG_COMPANY = "TechnoDoc Solutions Pvt Ltd"  # 27 chars
LONG_NEXT_PRES = "Dr. Hemangi Lakshmi Patel"  # 25 chars (becomes 'Next Presenter – ...')


def _build_long():
    prs = _new_prs()
    build_weekly_presentation_slide(prs, {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': LONG_CATEGORY,
        'company': LONG_COMPANY,
        'next_presenter': LONG_NEXT_PRES,
        'photo': '',
        'timer': 30,
    })
    return prs.slides[0]


def test_weekly_presentation_long_strings_no_box_overlap():
    """Long category/company/next-presenter boxes must not overlap each other."""
    slide = _build_long()
    cat = _find_textbox_containing(slide, LONG_CATEGORY)
    co = _find_textbox_containing(slide, LONG_COMPANY)
    nxt = _find_textbox_containing(slide, LONG_NEXT_PRES)
    assert cat is not None
    assert co is not None
    assert nxt is not None

    cat_top, cat_bot = _bounds(cat)
    co_top, co_bot = _bounds(co)
    nxt_top, nxt_bot = _bounds(nxt)

    # Boxes must be in vertical order without overlap.
    assert cat_bot <= co_top, (
        f"category box bottom ({cat_bot}) overlaps company top ({co_top})"
    )
    assert co_bot <= nxt_top, (
        f"company box bottom ({co_bot}) overlaps next-presenter top ({nxt_top})"
    )


def test_weekly_presentation_dynamic_boxes_use_middle_anchor():
    """Category, company and next-presenter boxes must use MSO_ANCHOR.MIDDLE.

    With MIDDLE anchoring, when the dynamic font happens to wrap to two
    lines (or stay on one), the text stays vertically centred within its
    box rather than top-anchoring and risking spill.
    """
    slide = _build_long()
    for needle in (LONG_CATEGORY, LONG_COMPANY, LONG_NEXT_PRES):
        tb = _find_textbox_containing(slide, needle)
        assert tb is not None, f"missing textbox containing {needle!r}"
        assert tb.text_frame.vertical_anchor == MSO_ANCHOR.MIDDLE, (
            f"{needle!r} textbox vertical_anchor expected MIDDLE, "
            f"got {tb.text_frame.vertical_anchor}"
        )


def test_weekly_presentation_category_max_30pt():
    """Lowered cap: short category renders at 30pt (was 36pt)."""
    prs = _new_prs()
    build_weekly_presentation_slide(prs, {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'Acme',
        'next_presenter': 'Vipul P',
        'photo': '',
        'timer': 30,
    })
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Software')
    assert tb is not None
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 30, f"short category should render at 30pt, got {pt}pt"


def test_weekly_presentation_company_max_26pt():
    """Lowered cap: short company renders at 26pt (was 30pt)."""
    prs = _new_prs()
    build_weekly_presentation_slide(prs, {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'Acme Inc',
        'next_presenter': 'Vipul P',
        'photo': '',
        'timer': 30,
    })
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Acme Inc')
    assert tb is not None
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 26, f"short company should render at 26pt, got {pt}pt"


def test_weekly_presentation_next_presenter_max_20pt():
    """Lowered cap: short next-presenter line renders at 20pt (was 24pt)."""
    prs = _new_prs()
    build_weekly_presentation_slide(prs, {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'Acme',
        'next_presenter': 'Vipul P',
        'photo': '',
        'timer': 30,
    })
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Vipul P')
    assert tb is not None
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 20, f"short next-presenter should render at 20pt, got {pt}pt"


def test_weekly_presentation_long_strings_stay_above_floor():
    """Even with very long values, fonts must remain readable (>= 14pt)."""
    slide = _build_long()
    for needle in (LONG_CATEGORY, LONG_COMPANY, LONG_NEXT_PRES):
        tb = _find_textbox_containing(slide, needle)
        assert tb is not None
        pt = tb.text_frame.paragraphs[0].font.size.pt
        assert pt >= 14, (
            f"{needle!r} font shrunk below floor: {pt}pt"
        )
