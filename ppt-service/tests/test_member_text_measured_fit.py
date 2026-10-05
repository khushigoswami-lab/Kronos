"""Regression coverage for measured R&T text fitting in selected masters."""

import json
import os
import sys

import pytest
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


# --- Cited deck names, rendered through the real Kronos master documents -------------------
#
# ``fixtures/kronos_*_master.json`` are the live "Weekly presenter" and "Referrals &
# testimonials" masters exactly as the deck export receives them (fetched 2026-10-05, the
# documents behind the staged deck whose slides 68, 134 and 181 were cited). They carry
# no ``textFrame``, so every text slot has zero insets and word wrap on, as the deck's
# own ``<a:bodyPr lIns="0" rIns="0" tIns="0" bIns="0" wrap="square">`` shows.

FIXTURES_DIR = os.path.join(THIS_DIR, "fixtures")

# Largest whole-point Calibri Bold size at which native PowerPoint (16.0, build 14334)
# keeps the text on ONE line in a zero-inset box of the slot's width (COM
# ``TextRange.Lines().Count == 1``), measured 2026-10-05 for the 4.0 in R&T slots. The
# measured-advance model must never choose a larger size (it would wrap and overflow the
# box) and should lose at most one point to PowerPoint's pair kerning, which it ignores.
POWERPOINT_RNT_NAME_ONE_LINE_PT = {
    "Dr. Kathan Talsania": 36,     # deck slide 181 (R&T), 28 pt before this fix
    "Abhishek Mandhania": 32,
    "Dr. Nitinkumar Rathod": 30,
}
POWERPOINT_RNT_CATEGORY_ONE_LINE_PT = {
    "Mobile Phone Dealer": 32,     # R&T cards 157, 186, 188, 193, 200 and 227
    "Stock Market Advisor": 32,
    "Lighting Manufacture": 32,
    "Electrical Equipment": 33,
    "Alternative Wellness": 33,
    "Employment Agency": 33,
}


def _live_master(filename):
    """A Kronos master document exactly as the deck export receives it."""
    with open(os.path.join(FIXTURES_DIR, filename), encoding="utf-8") as handle:
        return json.load(handle)["layout"]["document"]


def _live_slot(master, name):
    return next(slot for slot in master["slots"] if slot["name"] == name)


def _render_live(template_key, master, **fields):
    data = {"name": "Fit Member", "photo": "", "business_type": "Software", "company": "Fit Co",
            "next_presenter": "", "referrals": "0", "one_to_ones": "0", "ceus": "0",
            "show_timer": False, **fields}
    deck = Presentation(build_full_presentation(
        [{"template": template_key, "_origin_id": "live", "data": data}],
        chapter_id="kronos", kronos_chapter_id="kronos",
        resolved_layouts={"live": master}, linked_layout_keys=["live"],
    ))
    return deck.slides[0]


def _rendered_size(slide, text):
    shape = next(s for s in slide.shapes if s.has_text_frame and s.text == text)
    run = shape.text_frame.paragraphs[0].runs[0]
    return shape, run, run.font.size.pt


@pytest.mark.parametrize("name", ["Dr. Nitinkumar Rathod", "Abhishek Mandhania"])
def test_cited_weekly_names_keep_the_live_name_slot_maximum(name):
    """Deck slide 134 (32 pt) and slide 68 (38 pt) were shrunk although 44 pt fits 8.3 in.

    Native PowerPoint keeps both names on one line even at 45 pt in this slot, so the
    slot maximum (44) is the size, not a width limit.
    """
    master = _live_master("kronos_weekly_presenter_master.json")
    slot = _live_slot(master, "name")
    assert (slot["bbox"]["w"], slot["bbox"]["h"]) == (8.3, .95)
    assert (slot["defaultFont"]["family"], slot["defaultFont"]["size"], slot["defaultFont"]["weight"]) == (
        "Calibri", 44, 700)
    assert "textFrame" not in slot

    shape, run, point_size = _rendered_size(_render_live("weekly_presentation", master, name=name), name)

    assert (shape.width, shape.height) == (Inches(8.3), Inches(.95))
    assert (shape.text_frame.margin_left, shape.text_frame.margin_right) == (0, 0)
    assert point_size == slot["defaultFont"]["size"] == 44
    assert _member_width_in(name, point_size, run.font.name, run.font.bold) <= 8.3


def test_cited_rnt_name_takes_the_largest_size_whose_measured_advance_fits_the_live_slot():
    """Deck slide 181 ("Dr. Kathan Talsania") was 28 pt; the packet says about 36 pt fits.

    The live R&T name slot is 4.0 x 0.95 in, zero insets, Calibri Bold, 44 pt maximum. The
    name advances 4.031 in at 36 pt, so the largest size whose measured advance fits on one
    line is 35 pt (3.92 in). Native PowerPoint keeps 36 pt on one line only because Calibri
    Bold's pair kerning ("r.", "Ka", "at", "Ta": -380/2048 em) narrows the name to 3.94 in;
    it wraps at 37 pt (4.05 in kerned). Kerning is not modelled, since not every renderer
    applies it, so 35 is the safe size and the packet's "~36" is its PowerPoint figure.
    The slot maximum (44) is not the limit.
    """
    name = "Dr. Kathan Talsania"
    master = _live_master("kronos_referrals_testimonials_master.json")
    slot = _live_slot(master, "name")
    assert (slot["bbox"]["w"], slot["bbox"]["h"], slot["defaultFont"]["size"]) == (4.0, .95, 44)
    assert "textFrame" not in slot

    shape, run, point_size = _rendered_size(_render_live("referrals_testimonials", master, name=name), name)

    assert (shape.width, shape.height) == (Inches(4.0), Inches(.95))
    assert (shape.text_frame.margin_left, shape.text_frame.margin_right) == (0, 0)
    assert point_size == 35
    assert _member_width_in(name, 35, run.font.name, run.font.bold) <= 4.0
    assert _member_width_in(name, 36, run.font.name, run.font.bold) > 4.0
    assert _line_height_in(point_size) <= shape.height / Inches(1)


@pytest.mark.parametrize("name, one_line_pt", sorted(POWERPOINT_RNT_NAME_ONE_LINE_PT.items()))
def test_rnt_names_never_exceed_what_powerpoint_keeps_on_one_line(name, one_line_pt):
    """The measured fit may not pick a size PowerPoint wraps, nor lose more than one point."""
    master = _live_master("kronos_referrals_testimonials_master.json")
    _, _, point_size = _rendered_size(_render_live("referrals_testimonials", master, name=name), name)
    assert one_line_pt - 1 <= point_size <= one_line_pt


@pytest.mark.parametrize("category, one_line_pt", sorted(POWERPOINT_RNT_CATEGORY_ONE_LINE_PT.items()))
def test_cited_rnt_categories_fill_the_live_category_slot_on_one_line(category, one_line_pt):
    """The six R&T categories of the staged deck sit on one line in the 4.0 x 0.9 in slot."""
    master = _live_master("kronos_referrals_testimonials_master.json")
    slot = _live_slot(master, "business_type")
    assert (slot["bbox"]["w"], slot["bbox"]["h"], slot["defaultFont"]["size"]) == (4.0, .9, 40)
    shape, run, point_size = _rendered_size(
        _render_live("referrals_testimonials", master, business_type=category), category)

    assert one_line_pt - 1 <= point_size <= one_line_pt
    assert _wrapped_line_count(category, point_size, shape.width / Inches(1), run.font.name, run.font.bold) == 1
    assert _line_height_in(point_size) <= shape.height / Inches(1)


@pytest.mark.parametrize("family, bold, text, em", [
    ("Calibri", True, "Dr. Kathan Talsania", 8.0620),
    ("Calibri", True, "Abhishek Mandhania", 8.8169),
    ("Calibri", True, "Dr. Nitinkumar Rathod", 9.4316),
    ("Calibri", True, "Mobile Phone Dealer", 8.7734),
    ("Calibri", False, "Next Presenter – ", 7.0454),
    ("Arial", False, "x", 0.5),
    ("Arial", True, "x", 0.5562),
    ("Arial", False, "W", 0.9438),
])
def test_glyph_advances_are_the_real_font_advances(family, bold, text, em):
    """Advance sums read from the fonts' hmtx tables (2048 units per em).

    One em at 72 pt is exactly one inch, so the inch width at 72 pt is the em sum.
    """
    assert _member_width_in(text, 72, family, bold) == pytest.approx(em, abs=5e-4)


def test_glyph_table_covers_printable_ascii_with_one_advance_per_face():
    from templates_weekly import _GLYPH_ADVANCES, _GLYPH_ADVANCE_FACES
    assert len(_GLYPH_ADVANCE_FACES) == 4
    assert all(chr(code) in _GLYPH_ADVANCES for code in range(0x20, 0x7F))
    assert all(len(row) == 4 and all(isinstance(advance, int) and advance > 0 for advance in row)
               for row in _GLYPH_ADVANCES.values())


def test_unknown_family_falls_back_to_arial_and_accents_reuse_their_base_letter():
    assert _member_width_in("Dr. Rathod", 40, "Comic Sans MS", True) == _member_width_in("Dr. Rathod", 40, "Arial", True)
    assert _member_width_in("José", 40, "Calibri", False) == _member_width_in("Jose", 40, "Calibri", False)
