"""R5 item 12: the keep-out pass acts on the measured text INK, and keeps titles slide-centred.

P1.1 clipped every text BOX that intersected a zone, so a full-width centred title box
always ended up centred in the asymmetric free span (0.43 in left of the slide centre)
even when the text never touched the art.  New rule:

* only text whose ink would come within 0.10 in of a zone is touched;
* then a centred shape keeps its centre and shrinks to the symmetric span around it,
  down to 85 % of its size (and not below 28 pt);
* only if that does not fit, the P1.1 fallback applies (centred in the free span).
"""
import copy
import os
import sys

import pytest
from lxml import etree
from pptx import Presentation
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_keepout
import theme_runtime
from templates_weekly import _member_width_in
from theme import THEME_PATH, SLIDE_W, SLIDE_H

EMU = 914400
SLIDE_CENTRE = SLIDE_W / 2 / EMU
LT20_ZONES = [
    {"xIn": 0.0, "yIn": 0.0, "widthIn": 2.588, "heightIn": 1.113},
    {"xIn": 9.895, "yIn": 0.17, "widthIn": 3.093, "heightIn": 1.11},
]
MARGIN = 0.10


def _theme(**kw):
    base = {"id": "p-lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT", "fontFamily": "Arial",
            "keepOutZones": copy.deepcopy(LT20_ZONES)}
    base.update(kw)
    return base


def _prs():
    prs = Presentation(THEME_PATH)
    prs.slide_width, prs.slide_height = SLIDE_W, SLIDE_H
    return prs


def _title_box(slide, text, size=38, bold=True, top=0.15, left=0.5, width=12.333, height=0.9,
               align=PP_ALIGN.CENTER):
    box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    box.text_frame.word_wrap = True
    p = box.text_frame.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = text
    run.font.size, run.font.bold, run.font.name = Pt(size), bold, "Arial"
    return box


def _run(box):
    return box.text_frame.paragraphs[0].runs[0]


def _width(box):
    run = _run(box)
    return _member_width_in(run.text, run.font.size.pt, "Arial", True)


def _ink_gap_to_zones(box):
    """Smallest horizontal distance from the centred single-line ink to a zone it faces."""
    width = _width(box)
    centre = (box.left + box.width / 2) / EMU
    x0, x1 = centre - width / 2, centre + width / 2
    gaps = []
    for z in LT20_ZONES:
        zx0, zx1 = z["xIn"], z["xIn"] + z["widthIn"]
        if x1 <= zx0:
            gaps.append(zx0 - x1)
        elif x0 >= zx1:
            gaps.append(x0 - zx1)
        else:
            gaps.append(-1.0)
    return min(gaps)


def _xml(prs):
    return etree.tostring(prs.slides[0]._element)


def _slide(prs):
    return prs.slides.add_slide(prs.slide_layouts[11])


# -- boxes that intersect a zone but whose text never comes near it ----------------------

@pytest.mark.parametrize("text", ["Visitors", "Seat Value", "Launch Pad"])
def test_short_centred_title_in_a_full_width_box_is_untouched(text):
    prs = _prs()
    box = _title_box(_slide(prs), text)
    assert _ink_gap_to_zones(box) > MARGIN + 1.0            # precondition: ink is nowhere near
    before = _xml(prs)
    assert theme_keepout.apply_keepout_zones(prs, _theme()) == 0
    assert _xml(prs) == before
    assert (box.left + box.width / 2) / EMU == pytest.approx(SLIDE_CENTRE, abs=0.002)


def test_title_whose_ink_stops_just_outside_the_ten_hundredths_margin_is_untouched():
    prs = _prs()
    # widen the text until the ink's right edge is 0.12 in from the top-right zone
    text, words = "Total", ["Number", "of", "Referrals", "This", "Week", "Seen", "Here"]
    size = 38
    for word in words:
        candidate = text + " " + word
        if (SLIDE_CENTRE + _member_width_in(candidate, size, "Arial", True) / 2) > 9.895 - 0.12:
            break
        text = candidate
    box = _title_box(_slide(prs), text, size=size)
    gap = _ink_gap_to_zones(box)
    assert MARGIN < gap < 1.6, gap
    before = _xml(prs)
    assert theme_keepout.apply_keepout_zones(prs, _theme()) == 0
    assert _xml(prs) == before


def test_ink_within_ten_hundredths_of_a_zone_is_acted_on():
    prs = _prs()
    # "Launch Pad Presentation" at 38 pt is 6.33 in: its right edge sits 0.065 in from the zone
    box = _title_box(_slide(prs), "Launch Pad Presentation")
    assert 0 < _ink_gap_to_zones(box) < MARGIN
    assert theme_keepout.apply_keepout_zones(prs, _theme()) == 1


# -- the symmetric rule -------------------------------------------------------------------

def test_title_that_nearly_touches_stays_slide_centred_and_shrinks_within_85_percent():
    prs = _prs()
    box = _title_box(_slide(prs), "Launch Pad Presentation", size=38)
    theme_runtime.apply_theme_palette(prs, _theme())
    run = _run(box)
    assert box.text_frame.text == "Launch Pad Presentation"
    assert (box.left + box.width / 2) / EMU == pytest.approx(SLIDE_CENTRE, abs=0.002)      # slide-centred
    assert 38 * 0.85 <= run.font.size.pt < 38
    assert _ink_gap_to_zones(box) >= MARGIN - 1e-6
    # largest integer size that fits: one point more would cross the margin
    bigger = _member_width_in(run.text, run.font.size.pt + 1, "Arial", True)
    assert SLIDE_CENTRE + bigger / 2 > 9.895 - MARGIN
    # box y / height kept, alignment kept, and inside the zone-free columns
    assert box.top == int(Inches(0.15)) and box.height == int(Inches(0.9))
    assert box.text_frame.paragraphs[0].alignment == PP_ALIGN.CENTER
    assert box.left >= round(2.588 * EMU) and box.left + box.width <= round(9.895 * EMU)


def test_shrink_beyond_85_percent_falls_back_to_centring_in_the_free_span():
    prs = _prs()
    box = _title_box(_slide(prs), "Networking Education Slides", size=38)       # needs ~84 %
    theme_runtime.apply_theme_palette(prs, _theme())
    assert box.left == pytest.approx(2.588 * EMU, abs=2) and (box.left + box.width) == pytest.approx(9.895 * EMU, abs=2)
    assert (box.left + box.width / 2) / EMU == pytest.approx((2.588 + 9.895) / 2, abs=0.002)
    assert _ink_gap_to_zones(box) >= MARGIN - 1e-6
    assert box.text_frame.text == "Networking Education Slides"


def test_the_28_point_floor_wins_over_85_percent_for_mid_size_titles():
    prs = _prs()
    # 30 pt: 85 % would be 25.5, but a symmetric shrink never goes below 28 pt
    text, size = "Total Referrals Passed This Month", 30
    need = 6.256 / _member_width_in(text, size, "Arial", True) * size       # size that would just fit
    assert 25.5 < need < 28, need        # fixture: 85 % would allow it, the 28 pt floor does not
    box = _title_box(_slide(prs), text, size=size)
    theme_runtime.apply_theme_palette(prs, _theme())
    assert (box.left + box.width / 2) / EMU == pytest.approx((2.588 + 9.895) / 2, abs=0.002)   # fallback


def test_symmetric_shrink_allows_28_pt_on_a_30_pt_title():
    prs = _prs()
    text, size = "Total Referrals Passed Last Week", 30
    assert _member_width_in(text, size, "Arial", True) > 6.256
    assert _member_width_in(text, 28, "Arial", True) <= 6.256
    box = _title_box(_slide(prs), text, size=size)
    theme_runtime.apply_theme_palette(prs, _theme())
    assert _run(box).font.size.pt == 28
    assert (box.left + box.width / 2) / EMU == pytest.approx(SLIDE_CENTRE, abs=0.002)
    assert _ink_gap_to_zones(box) >= MARGIN - 1e-6


# -- other alignments and shapes ------------------------------------------------------

def test_left_aligned_text_whose_ink_clears_the_zones_is_untouched():
    prs = _prs()
    box = _title_box(_slide(prs), "Visitors", align=PP_ALIGN.LEFT, left=3.5, width=5.0)
    before = _xml(prs)
    theme_runtime.apply_theme_palette(prs, _theme())
    assert _xml(prs) == before and box.left == int(Inches(3.5))


def test_left_aligned_text_that_reaches_a_zone_is_still_clipped():
    prs = _prs()
    box = _title_box(_slide(prs), "Chapter Heading Text Goes On For A While Longer", size=32, left=0.3,
                     width=8.0, align=PP_ALIGN.LEFT)
    theme_runtime.apply_theme_palette(prs, _theme())
    assert box.left >= round(2.588 * EMU) - 2
    assert box.text_frame.text == "Chapter Heading Text Goes On For A While Longer"


def test_box_inside_a_zone_with_text_ink_in_it_still_leaves_no_free_span_warning(caplog):
    import logging
    prs = _prs()
    _title_box(_slide(prs), "Squeezed", size=24, left=0.5, width=3.0, align=PP_ALIGN.LEFT)
    with caplog.at_level(logging.WARNING):
        theme_runtime.apply_theme_palette(prs, _theme(keepOutZones=[
            {"xIn": 0.0, "yIn": 0.0, "widthIn": 3.0, "heightIn": 2.0}]))
    assert any("free span" in r.getMessage() for r in caplog.records)


def test_zone_below_the_ink_but_inside_the_box_does_not_trigger():
    """A tall box whose zone overlaps only its empty lower part: the ink is 1 in above it."""
    prs = _prs()
    box = _title_box(_slide(prs), "Visitors", top=0.15, height=3.0)
    before = _xml(prs)
    theme_runtime.apply_theme_palette(prs, _theme(keepOutZones=[
        {"xIn": 5.0, "yIn": 2.5, "widthIn": 2.0, "heightIn": 0.5}]))
    assert _xml(prs) == before


def test_legacy_stays_byte_identical():
    prs = _prs()
    _title_box(_slide(prs), "Launch Pad Presentation")
    before = _xml(prs)
    theme_runtime.apply_theme_palette(prs, {"id": "x", "name": "x", "chromeMode": "LEGACY",
                                            "keepOutZones": LT20_ZONES})
    assert _xml(prs) == before
