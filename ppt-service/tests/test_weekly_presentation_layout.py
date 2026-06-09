"""Layout tests for build_weekly_presentation_slide() PHOTO MODE (Task C6).

Verifies the right column has been widened and shifted left, and that
font max-sizes have been bumped while still shrinking dynamically for long
member names.

Run:
    python -m pytest ppt-service/tests/test_weekly_presentation_layout.py -v
"""
import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from pptx import Presentation
from pptx.util import Inches
from pptx.enum.text import MSO_ANCHOR

from templates_weekly import build_weekly_presentation_slide
from theme import THEME_PATH, RED


# ── helpers ──────────────────────────────────────────────────────────


def _new_prs():
    return Presentation(THEME_PATH)


def _emu_to_in(emu):
    return float(emu) / 914400.0


def _hex(rgb):
    return str(rgb).upper()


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


# ── tests ────────────────────────────────────────────────────────────


def test_weekly_presentation_right_column_widened():
    """C6: Right column width >= 8.0" (was 7.5"). Wider use of horizontal real estate."""
    prs = _new_prs()
    data = {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'TechnoDoc Solutions',
        'next_presenter': 'Vipul Prajapati',
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    name_tb = _find_textbox_containing(slide, 'Sasha Patel')
    assert name_tb is not None, 'name textbox not found'
    width_in = _emu_to_in(name_tb.width)
    assert width_in >= 8.0, (
        f"right column width should be >= 8.0\", got {width_in:.3f}\""
    )


def test_weekly_presentation_right_column_shifted_left():
    """C6: COL_LEFT moves from 5.0" -> ~4.7" so column starts further left."""
    prs = _new_prs()
    data = {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'TechnoDoc Solutions',
        'next_presenter': 'Vipul Prajapati',
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    name_tb = _find_textbox_containing(slide, 'Sasha Patel')
    assert name_tb is not None
    left_in = _emu_to_in(name_tb.left)
    assert left_in < 4.95, (
        f"right column left should shift left of 5.0\", got {left_in:.3f}\""
    )


def test_weekly_presentation_right_column_within_slide():
    """C6: Right edge of column must stay within slide bounds (0.28"+ margin)."""
    prs = _new_prs()
    data = {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'TechnoDoc Solutions',
        'next_presenter': 'Vipul Prajapati',
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    name_tb = _find_textbox_containing(slide, 'Sasha Patel')
    right_edge_in = _emu_to_in(name_tb.left) + _emu_to_in(name_tb.width)
    # Slide is 13.333" wide; we want at least 0.28" margin -> right edge <= 13.05
    assert right_edge_in <= 13.05, (
        f"right column edge {right_edge_in:.3f}\" exceeds 13.05\""
    )


def test_weekly_presentation_photo_unchanged():
    """C6: photo position must NOT move from (0.55", 1.50") 3.8 x 4.5."""
    prs = _new_prs()
    data = {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'Acme Inc',
        'next_presenter': 'Vipul P',
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    shapes = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE]
    hit = None
    for s in shapes:
        if (abs(_emu_to_in(s.width) - 3.8) < 0.05
                and abs(_emu_to_in(s.height) - 4.5) < 0.05):
            hit = s
            break
    assert hit is not None, 'photo placeholder at 3.8"x4.5" not found'
    _assert_close(_emu_to_in(hit.left), 0.55, label='photo left')
    _assert_close(_emu_to_in(hit.top), 1.50, label='photo top')


def test_weekly_presentation_short_name_uses_max_font_44():
    """M23: short name (<=16 chars) should use the new max font of 44pt.
    Previous C6 ladder peaked at 56pt; M23 retuned the ladder to 44pt
    so 18-char names stay one line within the 0.95" name band."""
    prs = _new_prs()
    data = {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',  # 11 chars - well under any threshold
        'business_type': 'Software',
        'company': 'Acme',
        'next_presenter': 'Vipul P',
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    name_tb = _find_textbox_containing(slide, 'Sasha Patel')
    assert name_tb is not None
    pt = name_tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 44, f"short name should render at 44pt, got {pt}pt"


def test_weekly_presentation_long_name_shrinks_and_fits():
    """M23: long Kronos-style name 25+ chars must shrink (not stay at 44) AND
    its font shouldn't drop below the smallest threshold (>= 20pt)."""
    prs = _new_prs()
    long_name = 'Dr. Vishwanath Krishnamurthy'  # 28 chars
    data = {
        'title': 'Weekly Presentation',
        'name': long_name,
        'business_type': 'Software',
        'company': 'Acme',
        'next_presenter': 'Vipul P',
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    name_tb = _find_textbox_containing(slide, long_name)
    assert name_tb is not None
    pt = name_tb.text_frame.paragraphs[0].font.size.pt
    # Must have shrunk from max (44pt)
    assert pt < 44, f"long name should shrink below 44pt, got {pt}pt"
    # Should still be readable (>= 20pt floor)
    assert pt >= 20, f"long name shrunk too far, got {pt}pt"


def test_weekly_presentation_category_max_font_40():
    """R16: short category renders at 40pt (was Fix#3=30pt). Increased per
    design direction to balance weight with larger Company Name."""
    prs = _new_prs()
    data = {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',  # 8 chars — well under 15-char threshold
        'company': 'Acme',
        'next_presenter': 'Vipul P',
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    cat_tb = _find_textbox_containing(slide, 'Software')
    assert cat_tb is not None
    pt = cat_tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 40, f"short category should render at 40pt, got {pt}pt"


def test_weekly_presentation_company_max_font_48():
    """R16: short company renders at 48pt (was Fix#3=26pt). Bold flag also set."""
    prs = _new_prs()
    data = {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'Acme',  # 4 chars — under 15-char threshold
        'next_presenter': 'Vipul P',
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    co_tb = _find_textbox_containing(slide, 'Acme')
    assert co_tb is not None
    pt = co_tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 48, f"short company should render at 48pt, got {pt}pt"
    bold = co_tb.text_frame.paragraphs[0].font.bold
    assert bold is True, f"company should be bold, got bold={bold}"


def test_weekly_presentation_title_font_30():
    """R16: title renders at 30pt (was 48pt)."""
    prs = _new_prs()
    data = {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'Acme',
        'next_presenter': 'Vipul P',
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    title_tb = _find_textbox_containing(slide, 'Weekly Presentation')
    assert title_tb is not None
    pt = title_tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 30, f"title should render at 30pt, got {pt}pt"


def test_weekly_presentation_next_presenter_max_font_20():
    """Fix #3: short next-presenter line renders at 20pt (was C6=24pt)."""
    prs = _new_prs()
    data = {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'Acme',
        'next_presenter': 'Vipul P',  # full string is short ('Next Presenter – Vipul P')
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    np_tb = _find_textbox_containing(slide, 'Vipul P')
    assert np_tb is not None
    pt = np_tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 20, f"short next-presenter should render at 20pt, got {pt}pt"


def test_weekly_title_box_spans_banner_band():
    """R16 fix: title box top=0.27", height=0.94", anchor=MIDDLE."""
    prs = _new_prs()
    build_weekly_presentation_slide(prs, {
        'title': 'Weekly Presentation', 'name': 'A B', 'business_type': 'IT',
        'company': 'Acme', 'next_presenter': 'X Y', 'photo': '', 'timer': 30,
    })
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Weekly Presentation')
    assert tb is not None
    assert abs(tb.top - int(Inches(0.27))) < 5000, f"top={tb.top}"
    assert abs(tb.height - int(Inches(0.94))) < 5000, f"height={tb.height}"
    assert tb.text_frame.vertical_anchor == MSO_ANCHOR.MIDDLE


def test_weekly_category_medium_length_stays_at_max_font():
    """R16 fix: 18-char category must stay at 40pt (was dropping to 34pt)."""
    prs = _new_prs()
    build_weekly_presentation_slide(prs, {
        'title': 'Weekly Presentation', 'name': 'A B',
        'business_type': 'Financial Planning',
        'company': 'Acme', 'next_presenter': 'X Y', 'photo': '', 'timer': 30,
    })
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Financial Planning')
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 40, f"18-char category should be 40pt, got {pt}pt"


def test_weekly_company_medium_length_stays_at_max_font():
    """R16 fix: 19-char company must stay at 48pt (was dropping to 40pt)."""
    prs = _new_prs()
    build_weekly_presentation_slide(prs, {
        'title': 'Weekly Presentation', 'name': 'A B', 'business_type': 'IT',
        'company': 'TechnoDoc Solutions',
        'next_presenter': 'X Y', 'photo': '', 'timer': 30,
    })
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'TechnoDoc Solutions')
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 48, f"19-char company should be 48pt, got {pt}pt"
