"""C38: Verify R&T PHOTO MODE name fit-ladder shrinks long names enough
to fit within the 4.0"-wide name text frame.

Bug: prior fit-ladder kept 14-18 char names at 38pt; "Abhishek Mandhania"
(18 chars) overflowed the narrowed 4.0" frame. New ladder caps 14-18 char
names at 32pt.
"""
import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import pytest
from pptx import Presentation

from templates_weekly import build_referrals_testimonials_slide
from theme import THEME_PATH


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def _find_textbox_containing(slide, needle):
    for shape in slide.shapes:
        if not shape.has_text_frame:
            continue
        if needle in (shape.text_frame.text or ""):
            return shape
    return None


def _name_pt(slide, name):
    tb = _find_textbox_containing(slide, name)
    assert tb is not None, f"name textbox containing {name!r} not found"
    p = tb.text_frame.paragraphs[0]
    size = p.font.size
    assert size is not None, f"font size on {name!r} run is None"
    # python-pptx Pt -> EMU; 1 pt == 12700 EMU
    return size.pt


@pytest.mark.parametrize("name", [
    "Abhishek Mandhania",  # 18 chars — worst case
    "Vipul Prajapati",     # 15 chars
    "Mehul Dhameliya",     # 15 chars
])
def test_rnt_long_name_fits_in_4inch_frame(name):
    """14-18 char names must render at <= 32pt in the 4.0"-wide name frame."""
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, {
        "title": "Member Referrals & Testimonials",
        "name": name,
        "business_type": "Software",
        "company": "Acme Corp",
        "next_presenter": "Ravi Patel",
        "photo": "",
        "timer": 15,
        "referrals": "0",
        "one_to_ones": "0",
        "ceus": "0",
    })
    slide = prs.slides[-1]
    pt = _name_pt(slide, name)
    assert pt <= 32, (
        f"name {name!r} ({len(name)} chars) should render at <=32pt for the "
        f"4.0\"-wide R&T frame, got {pt}pt"
    )
