"""P1.1 P6: BASE_LAYOUT keep-out zones keep text clear of the theme's header art.

The LT20 zones (measured from the background artwork, 120 px per inch, plus a
0.08 in margin): the top-left orange corner + tagline cluster and the top-right
LT20 + BNI KRONOS logo cluster.
"""
import copy
import logging
import os
import sys

import pytest
from lxml import etree
from pptx import Presentation
from pptx.enum.text import PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Inches, Pt

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_keepout
import json
import theme_runtime
from slide_templates import build_full_presentation
from templates_weekly import _member_width_in
from theme import THEME_PATH, SLIDE_W, SLIDE_H, _add_title, RED

EMU = 914400
FIXTURE_PATH = os.path.join(THIS_DIR, "fixtures", "lt20_keepout.json")
with open(FIXTURE_PATH, "r", encoding="utf-8") as _f:
    LT20_ZONES = json.load(_f)


def test_lt20_keepout_fixture_contract():
    """SC3: The keep-out fixture exists, matches contract, and is used."""
    assert os.path.isfile(FIXTURE_PATH), "lt20_keepout.json fixture must exist"
    with open(FIXTURE_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    assert isinstance(data, list) and len(data) >= 2
    assert data[0]["widthIn"] == pytest.approx(2.588)
    assert data[1]["xIn"] == pytest.approx(9.895)
    assert LT20_ZONES == data


def _theme(**kw):
    base = {"id": "p-lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT", "fontFamily": "Arial",
            "keepOutZones": copy.deepcopy(LT20_ZONES)}
    base.update(kw)
    return base


def _prs():
    prs = Presentation(THEME_PATH)
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    return prs


def _slide(prs):
    return prs.slides.add_slide(prs.slide_layouts[11])


def _title_box(slide, text, size=40, bold=True, top=0.15, left=0.5, width=12.333, height=0.9,
               align=PP_ALIGN.CENTER, font="Arial"):
    box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = box.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = text
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.name = font
    return box


def _run(box):
    return box.text_frame.paragraphs[0].runs[0]


def _in(emu):
    return emu / EMU


def _text_extent_in(box):
    """Horizontal extent in inches of the single centred / left line as rendered."""
    run = _run(box)
    width = _member_width_in(run.text, run.font.size.pt, run.font.name, run.font.bold)
    left, box_w = _in(box.left), _in(box.width)
    align = box.text_frame.paragraphs[0].alignment
    if align == PP_ALIGN.CENTER:
        start = left + (box_w - width) / 2
    elif align == PP_ALIGN.RIGHT:
        start = left + box_w - 0.1 - width
    else:
        start = left + 0.1
    return start, start + width


def _hits_zone(box, zones=LT20_ZONES):
    start, end = _text_extent_in(box)
    top, bottom = _in(box.top), _in(box.top + box.height)
    for z in zones:
        if (z["yIn"] < bottom and z["yIn"] + z["heightIn"] > top
                and z["xIn"] < end and z["xIn"] + z["widthIn"] > start):
            return True
    return False


# -- geometry helpers ---------------------------------------------------------

def test_parse_zones_ignores_invalid_entries():
    theme = {"chromeMode": "BASE_LAYOUT", "keepOutZones": [
        {"xIn": 1, "yIn": 1, "widthIn": 2, "heightIn": 1}, {"xIn": 1}, "x", None,
        {"xIn": 1, "yIn": 1, "widthIn": 0, "heightIn": 1}, {"xIn": True, "yIn": 0, "widthIn": 1, "heightIn": 1}]}
    assert theme_keepout.parse_zones(theme) == [(EMU, EMU, 3 * EMU, 2 * EMU)]
    assert theme_keepout.parse_zones({"chromeMode": "BASE_LAYOUT"}) == []
    assert theme_keepout.parse_zones(None) == []


def test_widest_free_span_picks_the_widest_gap():
    zones = theme_keepout.parse_zones(_theme())
    # full-width title box 0.5..12.833 in, y 0.15..1.05: free span between the two zones
    span = theme_keepout.widest_free_span(int(0.5 * EMU), int(12.833 * EMU), int(0.15 * EMU), int(1.05 * EMU), zones)
    assert span == (round(2.588 * EMU), round(9.895 * EMU))
    # a box below the art is not touched
    assert theme_keepout.widest_free_span(0, 12 * EMU, int(2 * EMU), int(3 * EMU), zones) is None
    # a box beside the zones, not overlapping horizontally
    assert theme_keepout.widest_free_span(3 * EMU, 9 * EMU, 0, EMU, zones) is None


# -- the real collisions ------------------------------------------------------

@pytest.mark.parametrize("title", ["Networking Education Slides", "Launch Pad Presentation"])
def test_centred_arial_bold_title_no_longer_overprints_the_lt20_art(title):
    prs = _prs()
    slide = _slide(prs)
    box = _title_box(slide, title)
    assert _hits_zone(box), "fixture must reproduce the real collision"
    theme_runtime.apply_theme_palette(prs, _theme())
    assert not _hits_zone(box)
    # box clipped to the free span, y and height kept, centring kept, text never changed
    assert round(_in(box.left), 3) >= 2.588 and round(_in(box.left + box.width), 3) <= 9.895
    assert _in(box.top) == pytest.approx(0.15) and _in(box.height) == pytest.approx(0.9)
    assert box.text_frame.paragraphs[0].alignment == PP_ALIGN.CENTER
    assert box.text_frame.text == title
    run = _run(box)
    # largest size <= 40 that still fits the free span on one line
    usable = _in(box.width) - 0.2
    assert _member_width_in(title, run.font.size.pt, "Arial", True) <= usable
    if title.startswith("Networking"):
        assert run.font.size.pt < 40
    if run.font.size.pt < 40:
        assert _member_width_in(title, run.font.size.pt + 1, "Arial", True) > usable


def test_real_title_builder_output_is_fixed():
    prs = _prs()
    slide = _slide(prs)
    box = _add_title(slide, "Networking Education Slides", font_size=40, color=RED, top=0.15)
    box.text_frame.paragraphs[0].runs[0].font.name = "Arial"
    theme_runtime.apply_theme_palette(prs, _theme())
    assert not _hits_zone(box)


def test_text_that_already_fits_the_free_span_keeps_its_size():
    prs = _prs()
    slide = _slide(prs)
    box = _title_box(slide, "Visitors", size=36)
    theme_runtime.apply_theme_palette(prs, _theme())
    assert _run(box).font.size.pt == 36
    # R5 item 12: its ink never came near a zone, so the full-width box is left as built
    # (P1.1 clipped it to the free span, which put it 0.43 in left of the slide centre)
    assert round(_in(box.left), 3) == 0.5 and round(_in(box.left + box.width), 3) == 12.833
    assert not _hits_zone(box)


def test_left_aligned_text_keeps_alignment_and_clears_the_left_zone():
    prs = _prs()
    slide = _slide(prs)
    box = _title_box(slide, "Chapter Heading Text", size=32, left=0.3, width=8.0, align=PP_ALIGN.LEFT)
    theme_runtime.apply_theme_palette(prs, _theme())
    assert box.text_frame.paragraphs[0].alignment == PP_ALIGN.LEFT
    assert _in(box.left) >= 2.588 - 1e-3
    assert not _hits_zone(box)


def test_wrapped_text_stays_wrapped_inside_the_box_height_and_is_never_truncated():
    prs = _prs()
    slide = _slide(prs)
    text = ("Referral partners who introduced a visitor this month are thanked here "
            "and every name stays on the slide")
    box = _title_box(slide, text, size=28, bold=False, top=0.3, left=0.5, width=12.0, height=1.8,
                     align=PP_ALIGN.LEFT)
    theme_runtime.apply_theme_palette(prs, _theme())
    run = _run(box)
    assert box.text_frame.text == text
    usable_w, usable_h = _in(box.width) - 0.2, _in(box.height) - 0.1
    lines = theme_keepout._wrapped_lines(
        [(w, run.font.size.pt, False, "Arial") for w in text.split()], usable_w, True)
    assert lines * run.font.size.pt * 1.10 / 72 <= usable_h + 1e-6
    assert _in(box.top) == pytest.approx(0.3) and _in(box.height) == pytest.approx(1.8)


def test_one_line_that_cannot_fit_at_the_floor_wraps_instead_of_truncating():
    prs = _prs()
    slide = _slide(prs)
    text = "Extraordinarily Long Heading That Cannot Possibly Fit In Two Inches Of Width At Eight Points"
    box = _title_box(slide, text, size=40, top=0.2, left=0.3, width=4.0, height=0.8, align=PP_ALIGN.LEFT)
    theme_runtime.apply_theme_palette(prs, _theme(keepOutZones=[
        {"xIn": 0.0, "yIn": 0.0, "widthIn": 1.5, "heightIn": 1.0}]))
    assert box.text_frame.text == text
    assert box.text_frame.word_wrap is True
    assert 8 <= _run(box).font.size.pt < 40         # wrapped at the largest size that fits the box height
    lines = theme_keepout._wrapped_lines(
        [(w, _run(box).font.size.pt, True, "Arial") for w in text.split()], _in(box.width) - 0.2, True)
    assert lines > 1 and lines * _run(box).font.size.pt * 1.10 / 72 <= _in(box.height) - 0.1


def test_text_that_cannot_fit_the_height_even_at_the_floor_shrinks_below_it_without_truncating():
    prs = _prs()
    slide = _slide(prs)
    text = "Extraordinarily Long Heading That Cannot Possibly Fit In Two Inches Of Width At Eight Points"
    box = _title_box(slide, text, size=40, top=0.2, left=0.3, width=4.0, height=0.35, align=PP_ALIGN.LEFT)
    theme_runtime.apply_theme_palette(prs, _theme(keepOutZones=[
        {"xIn": 0.0, "yIn": 0.0, "widthIn": 1.5, "heightIn": 1.0}]))
    assert box.text_frame.text == text
    assert 1 <= _run(box).font.size.pt < 8


def test_inherited_placeholder_size_is_resolved_and_geometry_made_explicit():
    prs = _prs()
    slide = prs.slides.add_slide(prs.slide_layouts[5])      # "Title Only": a real title placeholder
    title = slide.shapes.title
    title.left, title.top, title.width, title.height = Inches(0.5), Inches(0.15), Inches(12.3), Inches(0.9)
    title.text_frame.text = "Networking Education Slides And Resources For Everybody Present"
    theme_runtime.apply_theme_palette(prs, _theme())
    assert _in(title.left) >= 2.588 - 1e-3 and _in(title.left + title.width) <= 9.895 + 1e-3
    run = title.text_frame.paragraphs[0].runs[0]
    size = int(run._r.find(qn("a:rPr")).get("sz")) / 100          # explicit and reduced from the inherited size
    assert size < 44
    lines = theme_keepout._wrapped_lines(
        [(w, size, False, "Arial") for w in title.text_frame.text.split()], _in(title.width) - 0.2, True)
    assert lines * size * 1.10 / 72 <= _in(title.height) - 0.1 + 1e-6      # wrapped text fits the height


# -- what is left alone -------------------------------------------------------

def _xml(prs):
    return etree.tostring(prs.slides[0]._element)


def test_shapes_pictures_and_tables_that_do_not_qualify_are_untouched(tmp_path):
    from PIL import Image
    prs = _prs()
    slide = _slide(prs)
    png = tmp_path / "p.png"
    Image.new("RGB", (4, 4), "white").save(png)
    pic = slide.shapes.add_picture(str(png), Inches(0.2), Inches(0.2), Inches(1.0), Inches(0.8))
    table = slide.shapes.add_table(2, 2, Inches(0.2), Inches(0.2), Inches(3), Inches(0.8))
    below = _title_box(slide, "Below the art", size=30, top=3.0)
    empty = slide.shapes.add_textbox(Inches(0.2), Inches(0.2), Inches(5), Inches(0.5))
    before = _xml(prs)
    changed = theme_keepout.apply_keepout_zones(prs, _theme())
    assert changed == 0
    assert _xml(prs) == before
    assert (pic.left, table.left, below.left, empty.left) == (Inches(0.2), Inches(0.2), Inches(0.5), Inches(0.2))


def test_no_free_span_of_one_inch_leaves_the_shape_and_warns(caplog):
    prs = _prs()
    slide = _slide(prs)
    box = _title_box(slide, "Squeezed", size=24, left=0.5, width=3.0)
    before = _xml(prs)
    theme = _theme(keepOutZones=[{"xIn": 0.0, "yIn": 0.0, "widthIn": 3.0, "heightIn": 2.0}])
    with caplog.at_level(logging.WARNING):
        theme_runtime.apply_theme_palette(prs, theme)
    assert _xml(prs) == before
    assert any("free span" in r.getMessage() for r in caplog.records)
    assert box.left == Inches(0.5)


@pytest.mark.parametrize("theme", [
    {"id": "x", "name": "x", "chromeMode": "LEGACY", "keepOutZones": LT20_ZONES},
    {"id": "x", "name": "x", "chromeMode": "BASE_LAYOUT", "fontFamily": "Arial"},
    {"id": "x", "name": "x", "chromeMode": "BASE_LAYOUT", "fontFamily": "Arial", "keepOutZones": []},
    None,
])
def test_legacy_and_zone_less_themes_are_byte_identical(theme):
    prs = _prs()
    slide = _slide(prs)
    _title_box(slide, "Networking Education Slides")
    before = _xml(prs)
    theme_runtime.apply_theme_palette(prs, theme)
    assert _xml(prs) == before


def test_zones_only_theme_without_palette_or_font_still_applies():
    prs = _prs()
    slide = _slide(prs)
    box = _title_box(slide, "Networking Education Slides")
    theme_runtime.apply_theme_palette(prs, {"id": "x", "name": "x", "chromeMode": "BASE_LAYOUT",
                                            "keepOutZones": LT20_ZONES})
    assert not _hits_zone(box)


# -- every entry point --------------------------------------------------------

def test_full_deck_build_path_applies_the_zones():
    stream = build_full_presentation(
        [{"template": "title_only", "data": {"title": "Networking Education Slides Launch Pad Presentation"},
          "_origin_id": "t"}],
        chapter_theme=_theme(), chapter_id="k", kronos_chapter_id="k")
    prs = Presentation(stream)
    checked = 0
    for shape in prs.slides[0].shapes:
        if shape.has_text_frame and shape.text_frame.text.strip():
            checked += 1
            left, right = _in(shape.left), _in(shape.left + shape.width)
            top, bottom = _in(shape.top), _in(shape.top + shape.height)
            for z in LT20_ZONES:
                overlaps = (z["yIn"] < bottom and z["yIn"] + z["heightIn"] > top
                            and z["xIn"] < right - 1e-3 and z["xIn"] + z["widthIn"] > left + 1e-3)
                assert not overlaps, (shape.name, z)
    assert checked


def test_generate_presentation_route_applies_the_zones(tmp_path, monkeypatch):
    import app as app_module
    app_module.app.config["TESTING"] = True
    monkeypatch.setattr(app_module, "DOWNLOADS_DIR", str(tmp_path))
    element = {"type": "text", "bbox": {"x": 0.5, "y": 0.15, "w": 12.3, "h": 0.9},
               "text": "Networking Education Slides",
               "font": {"family": "Arial", "size": 40, "weight": 700, "color": "#222222"},
               "align": "center"}
    resp = app_module.app.test_client().post("/generate-presentation", json={
        "slides": [{"elements": [element]}], "asset_lookup": {}, "chapter_theme": _theme()})
    assert resp.status_code == 200, resp.get_data(as_text=True)
    prs = Presentation(os.path.join(str(tmp_path), resp.get_json()["filename"]))
    texts = [s for s in prs.slides[0].shapes if s.has_text_frame and "Networking" in s.text_frame.text]
    assert texts and all(_in(s.left) >= 2.588 - 1e-3 and _in(s.left + s.width) <= 9.895 + 1e-3 for s in texts)
