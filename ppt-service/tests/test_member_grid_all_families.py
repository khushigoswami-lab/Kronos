"""L01.2/L01.3: saved PPTX geometry, not hypothetical family fixes.

Only the measured person_stats portrait is a production outlier. Input counts
1..8 for singular templates mean 1..8 separate hero pages, not invented grids.
Caption gaps inside a card follow B.2 (0.06 in); distinct text blocks use 0.10.
"""
import json
import sys
from itertools import combinations
from pathlib import Path

import pytest
from pptx import Presentation
from pptx.oxml.ns import qn

sys.path.insert(0, str(Path(__file__).parent))
from l4_photo_fixtures import (EMU, EXPECTED_PHOTO_SIZES, FAMILIES, FIXTURE,
                               GRID_FAMILIES, RECT, THEME_A, family_configs,
                               render, snapshot, stats_config, synthetic_photo)
from linked_bindings import bound_shapes
from templates_content import build_person_stats_slide
from theme import THEME_PATH
from theme_keepout import (_alignment, _collect_lines, _inherited_sources,
                           _insets_in, measure_ink)
from theme_runtime import theme_build_context
from typography_contract import assert_fit

TOLERANCE = 0.002
# Clear areas outside the body, plus the measured footer edge (x,y vertices
# used by the existing count-3/count-8 grid). These are reviewed LT20 limits,
# not a newly invented global safe rectangle that would reject valid cards.
KEEPOUTS = ((0, 0, 3.5, 1.2), (9.7, 0, 3.633, 1.2), (0, 7.0, 13.333, .5))
FOOTER_EDGE = ((6.0, 8.66), (9.0, 7.31), (11.567, 6.18), (13.333, 5.43))


@pytest.fixture(scope="module")
def photo(tmp_path_factory):
    return synthetic_photo(tmp_path_factory.mktemp("l4-photo") / "fictional-474.png")


@pytest.fixture(scope="module")
def saved_builder():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def box(shape):
    return tuple(value / EMU for value in (shape.left, shape.top, shape.width, shape.height))


def separation(a, b):
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return max(bx - ax - aw, ax - bx - bw, by - ay - ah, ay - by - bh)


def footer_top(right):
    for (x1, y1), (x2, y2) in zip(FOOTER_EDGE, FOOTER_EDGE[1:]):
        if right <= x2:
            return y1 + (y2 - y1) * (right - x1) / (x2 - x1)
    return FOOTER_EDGE[-1][1]


def ink_boxes(shape):
    body = shape._element.find(qn("p:txBody"))
    body_pr = body.find(qn("a:bodyPr"))
    sources = _inherited_sources(shape)
    lines, runs = _collect_lines(body, sources, "Arial")
    largest = max(r.size for r in runs if r.text.strip())
    return [(x0, y0, x1 - x0, y1 - y0) for x0, x1, y0, y1 in measure_ink(
        lines, largest, box(shape), _insets_in(body_pr), shape.text_frame.word_wrap,
        _alignment(body, sources), body_pr.get("anchor", "t"))]


def assert_clear_content(slide, prs, *, card_captions):
    shapes = [s for s in slide.shapes if s.shape_type == 13 or (s.has_text_frame and s.text)]
    captions = [s for s in shapes if s.has_text_frame and s.text != "Synthetic Team"]
    for shape in shapes:
        x, y, w, h = box(shape)
        assert x >= -TOLERANCE and y >= -TOLERANCE
        assert x + w <= prs.slide_width / EMU + TOLERANCE
        assert y + h <= prs.slide_height / EMU + TOLERANCE
        # Keepouts constrain text ink, not its wider reserved frame. This is
        # the existing theme_keepout contract, including full-width titles.
        visible = ink_boxes(shape) if shape.has_text_frame else [box(shape)]
        for visible_box in visible:
            assert all(separation(visible_box, zone) >= .10 - TOLERANCE for zone in KEEPOUTS)
            vx, vy, vw, vh = visible_box
            if shape.shape_type == 13:
                assert vy + vh <= footer_top(vx + vw) - .10 + TOLERANCE
    for a, b in combinations(captions, 2):
        if a.text == "Ahmedabad Stats " or b.text == "Ahmedabad Stats ":
            continue
        # Same-card rows share their x origin. Their B.2 exception is 0.06;
        # separate cards and independent stats/title blocks retain 0.10.
        same_card = card_captions and abs(a.left - b.left) <= 1
        assert separation(box(a), box(b)) >= (.06 if same_card else .10) - TOLERANCE


@pytest.mark.parametrize("family", FAMILIES)
@pytest.mark.parametrize("count", range(1, 9))
def test_all_family_counts_use_fixed_sizes_alignment_and_clear_content(family, count, photo):
    prs = Presentation(render(family_configs(family, count, photo)))
    per_slide = count if family in GRID_FAMILIES else 1
    assert len(prs.slides) == (1 if family in GRID_FAMILIES else count)
    for slide in prs.slides:
        pictures = [s for s in slide.shapes if s.shape_type == 13]
        assert len(pictures) == per_slide
        for picture in pictures:
            x, _, w, h = box(picture)
            assert (w, h) == pytest.approx(EXPECTED_PHOTO_SIZES[per_slide], abs=TOLERANCE)
            assert picture._element.spPr.find(qn("a:prstGeom")).get("prst") == "rect"
            if per_slide == 1:
                assert x == pytest.approx(1.099, abs=TOLERANCE)
        rows = {}
        for picture in pictures:
            rows.setdefault(round(picture.top / EMU, 3), []).append(box(picture))
        expected_rows = [per_slide] if per_slide <= 4 else ([3, per_slide - 3] if per_slide <= 6 else [4, per_slide - 4])
        assert [len(row) for _, row in sorted(rows.items())] == expected_rows
        for row in rows.values():
            row.sort()
            if per_slide > 1:
                assert (row[0][0] + row[-1][0] + row[-1][2]) / 2 == pytest.approx(6.117, abs=TOLERANCE)
                gaps = [b[0] - a[0] - a[2] for a, b in zip(row, row[1:])]
                assert all(gap >= .10 - TOLERANCE for gap in gaps)
                assert all(gap == pytest.approx(gaps[0], abs=TOLERANCE) for gap in gaps)
        assert_clear_content(slide, prs, card_captions=True)


def test_person_stats_measured_portrait_uses_hero_size_without_moving_stats(photo, saved_builder):
    before = saved_builder["cases"]["rect"][0]
    saved_photo = next(s for s in before if s["type"] == 13)
    assert saved_photo["shape_id"] == 3
    assert [v / EMU for v in saved_photo["box_emu"]] == pytest.approx([.95, 1.35, 3.6, 4.0], abs=2e-6)
    raw = render([stats_config(photo)])
    actual = snapshot(raw)[0]
    picture = next(s for s in actual if s["type"] == 13)
    assert picture["shape_id"] == 3
    assert [v / EMU for v in picture["box_emu"]] == pytest.approx([1.099, 1.35, 3.25084, 3.979], abs=TOLERANCE)
    assert [s for s in actual if s["type"] != 13] == [s for s in before if s["type"] != 13]
    assert [s["text"] for s in actual if s["text"]] == ["Ahmedabad Stats ", "58", "Chapters", "3080", "Members", "200+", "International Awards"]
    raw.seek(0)
    prs = Presentation(raw)
    for shape in prs.slides[0].shapes:
        if shape.has_text_frame and shape.text:
            assert_fit(shape)
    assert_clear_content(prs.slides[0], prs, card_captions=False)


@pytest.mark.parametrize("theme,key", [(THEME_A, "theme_a"), (None, "legacy")])
def test_person_stats_nonrect_saved_builder_is_unchanged(theme, key, photo, saved_builder):
    raw = render([stats_config(photo)], theme)
    assert snapshot(raw) == saved_builder["cases"][key]
    raw.seek(0)
    for slide in Presentation(raw).slides:
        for shape in slide.shapes:
            if shape.has_text_frame and shape.text:
                assert_fit(shape)


@pytest.mark.parametrize("crop", [None, {"photo_crop_x": .62, "photo_crop_y": .43, "photo_crop_zoom": 1.2}])
def test_person_stats_crop_fits_final_frame_and_keeps_photo_binding(crop, photo):
    prs = Presentation(THEME_PATH)
    with theme_build_context(RECT):
        slide = build_person_stats_slide(prs, stats_config(photo, crop=crop)["data"])
    picture = next(s for s in slide.shapes if s.shape_type == 13)
    visible_aspect = (1 - picture.crop_left - picture.crop_right) / (1 - picture.crop_top - picture.crop_bottom)
    assert picture.width / picture.height == pytest.approx(visible_aspect, abs=0.0001)
    assert bound_shapes(slide, "photo") == (picture,)
