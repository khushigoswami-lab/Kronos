"""R5 item 3: champions use the standard 1-8 member arrangement (hero, 2, 3, 4, 3+2, 3+3, 4+3, 4+4).

LT20 (BASE_LAYOUT + photoShape 'rect') takes its geometry from the P1.1 grid engine
(``reference_card_geometry(style="lt20")``). LT19 / LEGACY keeps the circle style with the same arrangement.
"""
import sys
from pathlib import Path

import pytest
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.oxml.ns import qn

PPT_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))

import theme_runtime  # noqa: E402
from linked_bindings import bound_shapes  # noqa: E402
from reference_member_cards import LT20_GRID_BOTTOM, LT20_GRID_TOP, lt20_grid_shape, reference_card_geometry  # noqa: E402
from templates_champions import CHAMPIONS_MAX_PER_PAGE, _RECT_BODY, build_champions_auto_slide  # noqa: E402
from theme import SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_TOP, THEME_PATH  # noqa: E402

EMU = 914400.0
RECT_THEME = {"id": "t", "name": "t", "chromeMode": "BASE_LAYOUT", "photoShape": "rect", "keepOutZones": []}
RECT_GRID_BODY = {"x": _RECT_BODY["x"], "y": LT20_GRID_TOP, "w": _RECT_BODY["w"],
                  "h": LT20_GRID_BOTTOM - LT20_GRID_TOP}
PATTERNS = {1: [1], 2: [2], 3: [3], 4: [4], 5: [3, 2], 6: [3, 3], 7: [4, 3], 8: [4, 4]}


def _members(count, **extra):
    return [{"name": f"Member {i}", "company": f"Company {i}", "category": f"Category {i}", "photo": "", **extra}
            for i in range(1, count + 1)]


def _build(count, theme=None, members=None):
    prs = Presentation(THEME_PATH)
    with theme_runtime.theme_build_context(theme):
        slide = build_champions_auto_slide(prs, {"title": "Most Referrals - September 2026",
                                                 "members": members or _members(count)})
    return slide


def _in(emu):
    return float(emu) / EMU


def _rows(shapes):
    """Photo shapes grouped into rows (by top), each row sorted left to right."""
    by_top = {}
    for shape in shapes:
        by_top.setdefault(round(_in(shape.top), 2), []).append(shape)
    return [sorted(row, key=lambda s: s.left) for _, row in sorted(by_top.items())]


@pytest.mark.parametrize("theme", [None, RECT_THEME], ids=["circle", "rect"])
@pytest.mark.parametrize("count", range(2, 9))
def test_row_pattern_and_centred_partial_row(count, theme):
    slide = _build(count, theme)
    photos = list(bound_shapes(slide, "photos"))
    assert len(photos) == count
    rows = _rows(photos)
    assert [len(row) for row in rows] == PATTERNS[count]
    # every row (including a short last row) is centred on the same axis
    centres = {round(_in((row[0].left + row[-1].left + row[-1].width)) / 2, 2) for row in rows}
    assert len(centres) == 1
    # one photo size across the page, no overlaps
    assert len({(s.width, s.height) for s in photos}) == 1
    for i, a in enumerate(photos):
        for b in photos[i + 1:]:
            assert a.left + a.width <= b.left or b.left + b.width <= a.left or \
                a.top + a.height <= b.top or b.top + b.height <= a.top


@pytest.mark.parametrize("count", range(2, 9))
def test_rect_mode_uses_the_p11_grid_engine_sizes(count):
    slide = _build(count, RECT_THEME)
    photos = list(bound_shapes(slide, "photos"))
    fields = ["company", "category"]
    expected = reference_card_geometry(count, fields, _RECT_BODY, style="lt20",
                                       caption_lines=[1, 1, 1])
    want = expected["cards"][0]["portrait"]["bbox"]
    # photo is a plain portrait rectangle at the engine's aspect (0.90) ...
    for shape in photos:
        assert shape.width / shape.height == pytest.approx(0.90, abs=0.01)
        assert shape._element.spPr.find(qn("a:prstGeom")).get("prst") == "rect"
    # ... and as large as the engine makes it for this card count
    assert _in(photos[0].height) == pytest.approx(want["h"], abs=0.02)
    # inside the verified clear LT20 grid body, extended only vertically.
    for shape in photos:
        assert _in(shape.left) >= _RECT_BODY["x"] - 0.01
        assert _in(shape.left + shape.width) <= _RECT_BODY["x"] + _RECT_BODY["w"] + 0.01
        assert _in(shape.top) >= RECT_GRID_BODY["y"] - 0.01
        assert _in(shape.top + shape.height) <= RECT_GRID_BODY["y"] + RECT_GRID_BODY["h"] + 0.01


def test_rect_hero_is_the_lt20_hero_layout():
    slide = _build(1, RECT_THEME)
    (photo,) = bound_shapes(slide, "photos")
    hero = reference_card_geometry(1, ["company", "category"], _RECT_BODY, style="lt20")["cards"][0]
    box = hero["portrait"]["bbox"]
    assert _in(photo.left) == pytest.approx(box["x"], abs=0.01)
    assert _in(photo.top) == pytest.approx(box["y"], abs=0.01)
    assert _in(photo.height) == pytest.approx(box["h"], abs=0.01)
    (name,) = bound_shapes(slide, "names")
    assert name.text_frame.text == "Member 1"
    assert [s.text_frame.text for s in bound_shapes(slide, "subtitles")] == ["Company 1", "Category 1"]


@pytest.mark.parametrize("count", range(2, 9))
def test_circle_style_is_kept_in_lt19_and_stays_in_the_safe_zone(count):
    slide = _build(count, None)
    photos = list(bound_shapes(slide, "photos"))
    for shape in photos:
        assert shape.width == shape.height  # circle (pill) frame
        assert shape._element.spPr.find(qn("a:prstGeom")).get("prst") == "roundRect"
        assert shape.left >= SAFE_LEFT and shape.left + shape.width <= SAFE_RIGHT
        assert shape.top >= SAFE_TOP
    for shape in list(bound_shapes(slide, "names")) + list(bound_shapes(slide, "subtitles")):
        assert shape.top + shape.height <= SAFE_BOTTOM


def test_nine_way_tie_is_split_by_the_planner_not_the_renderer():
    # A page holds 1-8; the planner (champion-pages.mjs) makes the 9th winner a second page.
    assert CHAMPIONS_MAX_PER_PAGE == 8
    with pytest.raises(ValueError, match="at most 8 members"):
        _build(9)


@pytest.mark.parametrize("count", [2, 5, 8])
def test_long_text_is_never_truncated_in_rect_cards(count):
    long_company = "Shree Ganesh Industrial Engineering And Allied Services Private Limited"
    long_category = "Industrial Automation, Process Control And Instrumentation Contractors"
    members = [{"name": "Venkatasubramanian Ramakrishnan Iyer", "company": long_company,
                "category": long_category, "photo": ""} for _ in range(count)]
    slide = _build(count, RECT_THEME, members)
    texts = [s.text_frame.text for s in list(bound_shapes(slide, "names")) + list(bound_shapes(slide, "subtitles"))]
    assert texts.count("Venkatasubramanian Ramakrishnan Iyer") == count
    assert texts.count(long_company) == count
    assert texts.count(long_category) == count
    for shape in list(bound_shapes(slide, "names")) + list(bound_shapes(slide, "subtitles")):
        assert shape.top + shape.height <= (RECT_GRID_BODY["y"] + RECT_GRID_BODY["h"]) * EMU + 1


def test_photos_names_and_details_stay_bound_per_member():
    slide = _build(5, RECT_THEME)
    assert len(bound_shapes(slide, "names")) == 5
    assert len(bound_shapes(slide, "subtitles")) == 10
    pictures = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE]
    assert pictures == [] or len(pictures) == 5  # '' photos make placeholders, real ones pictures


def test_grid_shape_matches_the_member_card_engine():
    for count, rows in PATTERNS.items():
        if count > 1:
            assert lt20_grid_shape(count)[1] == rows
