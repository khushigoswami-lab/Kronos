"""Regression coverage for measured R&T text fitting in selected masters."""

import os
import sys

from pptx import Presentation
from pptx.util import Inches

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from slide_templates import build_full_presentation
from templates_weekly import _TEXT_LINE_HEIGHT, _member_width_in, _wrapped_line_count


def _slot(name, kind, bbox, **extra):
    return {"name": name, "kind": kind, "bbox": dict(zip(("x", "y", "w", "h"), bbox)), **extra}


def _rt_master(category_box=(5, 2.6, 4, .9)):
    """Complete R&T selected-master document, using its saved 4in category slot."""
    text_frame = {"unit": "in", "wordWrap": True,
                  "marginLeft": .1, "marginRight": .1,
                  "marginTop": .03, "marginBottom": .03}
    slots = [
        _slot("title", "title", (3, .27, 7, .94)),
        _slot("photo", "photo_grid", (.55, 1.5, 3.8, 4.5)),
        _slot("name", "names", (5, 1.55, 4, .95)),
        _slot("business_type", "body", category_box,
              defaultFont={"family": "Calibri", "size": 40, "weight": 700, "color": "#222222"},
              textFrame=text_frame, verticalAlign="top"),
        _slot("company", "body", (5, 3.55, 4, 1.1)),
        _slot("next_presenter", "body", (5, 4.7, 4, .7)),
        _slot("timer", "body", (10.2, 6.2, 1.3, 1.3)),
        _slot("referrals", "body", (9.3, 1.5, 3, 1.15)),
        _slot("one_to_ones", "body", (9.3, 2.8, 3, 1.15)),
        _slot("ceus", "body", (9.3, 4.1, 3, 1.15)),
    ]
    return {
        "templateKey": "referrals_testimonials",
        "meta": {"sourceStaticMode": "replace"},
        "background": {"type": "color", "value": "#FFFFFF"},
        "slots": slots,
        "elements": [],
    }


def _render_rt_category(category, master):
    deck = Presentation(build_full_presentation(
        [{"template": "referrals_testimonials", "_origin_id": "rt", "data": {
            "name": "Fit Member", "photo": "", "business_type": category,
            "company": "Fit Co", "next_presenter": "", "referrals": "1",
            "one_to_ones": "1", "ceus": "1", "show_timer": False,
        }}],
        chapter_id="other-chapter", kronos_chapter_id="kronos",
        resolved_layouts={"rt": master}, linked_layout_keys=["rt"],
    ))
    return next(shape for shape in deck.slides[0].shapes if shape.has_text_frame and shape.text == category)


def _usable_box(shape):
    frame = shape.text_frame
    return (
        (shape.width - frame.margin_left - frame.margin_right) / Inches(1),
        (shape.height - frame.margin_top - frame.margin_bottom) / Inches(1),
    )


def _line_height_in(point_size):
    return point_size * _TEXT_LINE_HEIGHT / 72


def test_rt_categories_fit_the_rendered_selected_master_slot_without_wrapping():
    """Each staged category fits inside the rendered master box after margins."""
    categories = (
        "Mobile Phone Dealer",
        "Stock Market Advisor",
        "Lighting Manufacture",
        "Electrical Equipment",
        "Alternative Wellness",
        "Employment Agency",
    )
    for category in categories:
        shape = _render_rt_category(category, _rt_master())
        run = shape.text_frame.paragraphs[0].runs[0]
        usable_width, usable_height = _usable_box(shape)
        point_size = run.font.size.pt
        assert _member_width_in(run.text, point_size, run.font.name, run.font.bold) <= usable_width
        assert _wrapped_line_count(run.text, point_size, usable_width, run.font.name, run.font.bold) == 1
        assert _line_height_in(point_size) <= usable_height


def test_rt_floor_size_category_wraps_inside_the_rendered_selected_master_slot():
    """Floor-size text wraps in a usable two-line slot instead of truncating."""
    category = "Alternative Wellness"
    shape = _render_rt_category(category, _rt_master((5, 2.6, .75, .35)))
    run = shape.text_frame.paragraphs[0].runs[0]
    usable_width, usable_height = _usable_box(shape)
    point_size = run.font.size.pt
    lines = _wrapped_line_count(run.text, point_size, usable_width, run.font.name, run.font.bold)
    assert shape.text == category
    assert shape.text_frame.word_wrap is True
    assert point_size == 8
    assert lines > 1
    assert lines * _line_height_in(point_size) <= usable_height


def test_rt_category_shrinks_below_the_documented_floor_when_its_wrapped_lines_exceed_slot_height():
    """An undersized selected-master slot preserves all text without vertical overflow."""
    category = "Alternative Wellness"
    shape = _render_rt_category(category, _rt_master((5, 2.6, .75, .25)))
    run = shape.text_frame.paragraphs[0].runs[0]
    usable_width, usable_height = _usable_box(shape)
    point_size = run.font.size.pt
    floor_lines = _wrapped_line_count(category, 8, usable_width, run.font.name, run.font.bold)
    lines = _wrapped_line_count(run.text, point_size, usable_width, run.font.name, run.font.bold)

    assert floor_lines * _line_height_in(8) > usable_height
    assert shape.text == category
    assert shape.text_frame.word_wrap is True
    assert point_size < 8
    assert lines * _line_height_in(point_size) <= usable_height
