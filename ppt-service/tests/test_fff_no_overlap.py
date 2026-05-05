"""C37: Verify FFF slide has no Y-overlap between member name text frame
and the Next-Presenter overlay.

Bug: member name text frame from build_single_person_slide (legacy
bottom-weighted, top=4.62" h=0.60") overlapped the Next-Presenter
overlay added by _build_fff_slide (top=4.30" h=0.70"), creating a
0.38" vertical collision in y-range 4.62-5.00.

Fix: pass name_top=4.05 to build_single_person_slide from _build_fff_slide
so the name sits above the Next-Presenter overlay.
"""
import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from pptx import Presentation

from templates_weekly import _build_fff_slide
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


def test_fff_name_does_not_overlap_next_presenter():
    """Member name frame's bottom edge must sit at or above the
    Next-Presenter overlay's top edge (no Y-overlap)."""
    prs = _new_prs()
    _build_fff_slide(prs, {
        "title": "Fastest Finger First",
        "name": "Ravi Patel",
        "photo": None,
        "__unit": "fff",
        "next_presenter": "Gaurang Shah",
    })
    slide = prs.slides[-1]

    name_shape = _find_textbox_containing(slide, "Ravi Patel")
    next_shape = _find_textbox_containing(slide, "Next Presenter")
    assert name_shape is not None, "name textbox not found on FFF slide"
    assert next_shape is not None, "Next-Presenter textbox not found on FFF slide"

    name_top = name_shape.top
    name_height = name_shape.height
    next_top = next_shape.top

    name_bottom = name_top + name_height
    assert name_bottom <= next_top, (
        f"name frame bottom ({name_bottom}) must be <= next-presenter top "
        f"({next_top}) to avoid Y-overlap. "
        f"name top={name_top}, height={name_height}; next top={next_top}"
    )
