"""2026-06-23: Regression test for the short-but-wide overflow bug.

Pre-fix, the R&T category fit-ladder kept 13-16 char strings at 40pt and the
company ladder kept 11-13 char strings at 48pt. At those sizes with bold
Calibri, real-world strings like "Home Automation" (15 chars) and "Dream
Motors" (12 chars) rendered wider than the 4.0" column, wrapping to 2 lines
that then overflowed the box height and bled into the adjacent row.

Post-fix the top tier of each ladder drops one step so 12-16 char categories
land at 34pt and 11-13 char companies at 40pt — both single-line at 4.0".

If this test fails, either the ladder was retuned without considering the
short-but-wide case, or the column width / box height changed and the
ladders need re-tuning to match.
"""
import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from pptx import Presentation
from theme import THEME_PATH
from templates_weekly import build_referrals_testimonials_slide


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def _find_textbox_containing(slide, needle):
    for shape in slide.shapes:
        if shape.has_text_frame and needle in (shape.text_frame.text or ""):
            return shape
    return None


def _font_pt(slide, needle):
    tb = _find_textbox_containing(slide, needle)
    assert tb is not None, f"textbox containing {needle!r} not found"
    return tb.text_frame.paragraphs[0].font.size.pt


def _base_data(*, category, company):
    return {
        "title": "Referrals & Testimonials",
        "name": "Test Presenter",
        "business_type": category,
        "company": company,
        "next_presenter": "Next Up",
        "photo": "",
        "referrals": "0",
        "one_to_ones": "0",
        "ceus": "0",
        "timer": 15,
    }


def test_rnt_category_home_automation_no_overflow():
    """'Home Automation' (15 chars) must NOT render at 40pt — wraps to 2 lines and
    overflows the 0.90" box into the company row below.
    """
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, _base_data(category="Home Automation", company="Acme"))
    pt = _font_pt(prs.slides[-1], "Home Automation")
    assert pt <= 34, f"Category 'Home Automation' (15 chars) should render at <=34pt, got {pt}pt"


def test_rnt_company_dream_motors_no_overflow():
    """'Dream Motors' (12 chars) must NOT render at 48pt — bold Calibri at 48pt
    wraps to 2 lines and overflows the 1.10" box into the next-presenter row below.
    """
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, _base_data(category="Software", company="Dream Motors"))
    pt = _font_pt(prs.slides[-1], "Dream Motors")
    assert pt <= 40, f"Company 'Dream Motors' (12 chars) should render at <=40pt, got {pt}pt"


def test_rnt_short_category_still_max_40():
    """Very-short categories (<=12 chars) should still hit the max 40pt — the fix
    only tightens the second tier, not the top."""
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, _base_data(category="Software", company="Acme"))
    pt = _font_pt(prs.slides[-1], "Software")
    assert pt == 40, f"Short category 'Software' should still render at 40pt, got {pt}pt"


def test_rnt_short_company_still_max_48():
    """Very-short companies (<=10 chars) should still hit the max 48pt."""
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, _base_data(category="Software", company="Acme"))
    pt = _font_pt(prs.slides[-1], "Acme")
    assert pt == 48, f"Short company 'Acme' should still render at 48pt, got {pt}pt"
