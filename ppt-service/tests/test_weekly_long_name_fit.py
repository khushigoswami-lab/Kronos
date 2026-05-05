"""C38: Verify Weekly Presentation PHOTO MODE name fit-ladder caps long
names so they don't wrap to 2 lines and collide with the category field.

The weekly frame is wider than R&T but the category field starts at
top=2.60" — 18-char names at 44pt with word_wrap=True can wrap to 2 lines,
exceeding the 0.95" name-band height. The new ladder caps 18-char names
at 38pt for safety.
"""
import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from pptx import Presentation

from templates_weekly import build_weekly_presentation_slide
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


def test_weekly_long_name_capped_at_38pt():
    """'Abhishek Mandhania' (18 chars) must render at <=38pt in the
    weekly PHOTO MODE name frame."""
    prs = _new_prs()
    build_weekly_presentation_slide(prs, {
        "title": "Weekly Presentation",
        "name": "Abhishek Mandhania",
        "business_type": "Software",
        "company": "Acme Corp",
        "next_presenter": "Ravi Patel",
        "photo": "",
        "timer": 30,
    })
    slide = prs.slides[-1]
    tb = _find_textbox_containing(slide, "Abhishek Mandhania")
    assert tb is not None, "name textbox not found"
    p = tb.text_frame.paragraphs[0]
    assert p.font.size is not None, "font size missing"
    pt = p.font.size.pt
    assert pt <= 38, (
        f"weekly long name should render at <=38pt, got {pt}pt"
    )
