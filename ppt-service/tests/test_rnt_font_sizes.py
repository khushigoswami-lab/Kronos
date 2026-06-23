"""R16: Font size regression tests for R&T (Referrals & Testimonials) slide."""
import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from pptx import Presentation
from pptx.util import Inches
from pptx.enum.text import MSO_ANCHOR
from theme import THEME_PATH
from templates_weekly import build_referrals_testimonials_slide


def _new_prs():
    return Presentation(THEME_PATH)


def _find_textbox_containing(slide, text):
    for shape in slide.shapes:
        if shape.has_text_frame:
            for para in shape.text_frame.paragraphs:
                if para.text and text in para.text:
                    return shape
    return None


def _rnt_data():
    return {
        'title': 'Referrals & Testimonials',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'Acme',
        'next_presenter': 'Vipul P',
        'photo': '',
        'referrals': '5',
        'one_to_ones': '3',
        'ceus': '2',
        'timer': 15,
    }


def test_rnt_title_font_30():
    """R16: R&T title renders at 30pt (was 48pt)."""
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, _rnt_data())
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Referrals & Testimonials')
    assert tb is not None
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 30, f"R&T title should render at 30pt, got {pt}pt"


def test_rnt_category_max_font_40():
    """R16: short R&T category renders at 40pt (was 28pt)."""
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, _rnt_data())
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Software')
    assert tb is not None
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 40, f"R&T category should render at 40pt, got {pt}pt"


def test_rnt_company_max_font_48():
    """R16: short R&T company renders at 48pt (was 24pt). Bold."""
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, _rnt_data())
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Acme')
    assert tb is not None
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 48, f"R&T company should render at 48pt, got {pt}pt"
    bold = tb.text_frame.paragraphs[0].font.bold
    assert bold is True, f"R&T company should be bold, got bold={bold}"


def test_rnt_title_box_spans_banner_band():
    """R16 fix: R&T title box top=0.27", height=0.94", anchor=MIDDLE."""
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, _rnt_data())
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Referrals & Testimonials')
    assert tb is not None
    assert abs(tb.top - int(Inches(0.27))) < 5000, f"top={tb.top}"
    assert abs(tb.height - int(Inches(0.94))) < 5000, f"height={tb.height}"
    assert tb.text_frame.vertical_anchor == MSO_ANCHOR.MIDDLE


def test_rnt_category_medium_length_drops_one_tier():
    """2026-06-23 retune: 13-char R&T category drops from 40pt to 34pt to prevent
    bold-Calibri wrap overflow in the 4.0" column. See test_rnt_short_wide_overflow.py
    for the bug-class regression test (Home Automation overflowing into Company row).
    Prior R16 assertion (kept at 40pt) locked in the overflowing behavior."""
    prs = _new_prs()
    data = {**_rnt_data(), 'business_type': 'Web Developer'}
    build_referrals_testimonials_slide(prs, data)
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Web Developer')
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 34, f"13-char R&T category should be 34pt, got {pt}pt"


def test_rnt_company_medium_length_drops_one_tier():
    """2026-06-23 retune: 13-char R&T company drops from 48pt to 40pt to prevent
    bold-Calibri wrap overflow in the 4.0" column. See test_rnt_short_wide_overflow.py
    for the bug-class regression test (Dream Motors overflowing into Next Presenter row).
    Prior R16 assertion (kept at 48pt) locked in the overflowing behavior."""
    prs = _new_prs()
    data = {**_rnt_data(), 'company': 'TechnoDoc Ltd'}
    build_referrals_testimonials_slide(prs, data)
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'TechnoDoc Ltd')
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 40, f"13-char R&T company should be 40pt, got {pt}pt"
