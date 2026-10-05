"""
Unit tests for ppt-service/master_layout.py.

Covers:
 - arrange_photos_in_bbox byte-equivalence with the legacy _MULTI_PERSON_LAYOUT
   table when bbox matches the reference body zone (counts 2..10).
 - Linear scaling for non-reference bboxes.
 - Slot helpers (slots_of_kind, get_slot).
 - Server-side render harness: given a layout document + sample data, produce
   one slide and assert it has the expected chrome + slot regions.
   This catches the integration risk before any UI is built (Phase A1 goal).

Run:
    python -m pytest ppt-service/tests/test_master_layout.py -v
"""
import logging
import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import pytest
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Emu

from master_layout import (
    REF_BODY_X,
    REF_BODY_Y,
    REF_BODY_W,
    REF_BODY_H,
    arrange_photos_in_bbox,
    get_slot,
    slots_of_kind,
    render_chrome,
)
from templates_person import _MULTI_PERSON_LAYOUT


REF_BBOX = {"x": REF_BODY_X, "y": REF_BODY_Y, "w": REF_BODY_W, "h": REF_BODY_H}


# ── arrange_photos_in_bbox: byte-equivalence with _MULTI_PERSON_LAYOUT ───

@pytest.mark.parametrize("count", [2, 3, 4, 5, 6, 7, 8, 9, 10])
def test_arrange_photos_matches_legacy_layout(count):
    """When bbox = REF_BODY, output equals the slide-absolute coords from
    _MULTI_PERSON_LAYOUT exactly (within 0.001" tolerance)."""
    placed = arrange_photos_in_bbox(REF_BBOX, count)
    assert len(placed) == count

    legacy = _MULTI_PERSON_LAYOUT[count]
    expected = []
    for row_idx, n_in_row in enumerate(legacy["rows"]):
        row_x = legacy["row_xs"][row_idx]
        row_y = legacy["row_ys"][row_idx]
        for i in range(n_in_row):
            expected.append({
                "x": row_x + i * (legacy["pw"] + legacy["gap_x"]),
                "y": row_y,
                "w": legacy["pw"],
                "h": legacy["ph"],
            })

    for got, want in zip(placed, expected):
        assert abs(got["x"] - want["x"]) < 0.001, f"x mismatch: {got} vs {want}"
        assert abs(got["y"] - want["y"]) < 0.001, f"y mismatch: {got} vs {want}"
        assert abs(got["w"] - want["w"]) < 0.001, f"w mismatch: {got} vs {want}"
        assert abs(got["h"] - want["h"]) < 0.001, f"h mismatch: {got} vs {want}"


def test_arrange_photos_count_one_centers_in_bbox():
    bbox = {"x": 1.0, "y": 1.0, "w": 10.0, "h": 5.0}
    placed = arrange_photos_in_bbox(bbox, 1)
    assert len(placed) == 1
    p = placed[0]
    # Centered horizontally
    cx = p["x"] + p["w"] / 2
    cy = p["y"] + p["h"] / 2
    assert abs(cx - (bbox["x"] + bbox["w"] / 2)) < 0.01
    assert abs(cy - (bbox["y"] + bbox["h"] / 2)) < 0.01


def test_arrange_photos_rejects_count_above_ten():
    with pytest.raises(ValueError, match="exceeds 10"):
        arrange_photos_in_bbox(REF_BBOX, 11)


def test_arrange_photos_rejects_count_below_one():
    with pytest.raises(ValueError, match=">= 1"):
        arrange_photos_in_bbox(REF_BBOX, 0)


def test_arrange_photos_scales_with_smaller_bbox():
    """Bbox half the reference size → photo dimensions halve, positions shift."""
    half_bbox = {
        "x": REF_BODY_X,
        "y": REF_BODY_Y,
        "w": REF_BODY_W / 2,
        "h": REF_BODY_H / 2,
    }
    placed = arrange_photos_in_bbox(half_bbox, 4)
    legacy = _MULTI_PERSON_LAYOUT[4]
    # Dimensions halved
    assert abs(placed[0]["w"] - legacy["pw"] / 2) < 0.001
    assert abs(placed[0]["h"] - legacy["ph"] / 2) < 0.001


def test_arrange_photos_circle_clamps_to_square():
    placed = arrange_photos_in_bbox(REF_BBOX, 4, photo_shape="circle")
    for p in placed:
        assert abs(p["w"] - p["h"]) < 0.001, "circle photos should be square"


def test_arrange_photos_custom_gap_overrides_default():
    """Passing gap=0.5 overrides the per-count default."""
    placed = arrange_photos_in_bbox(REF_BBOX, 4, gap=0.5)
    # With count=4, photos at row_x=1.90, pw=1.70. Spacing should be pw+gap = 2.20
    assert abs((placed[1]["x"] - placed[0]["x"]) - 2.20) < 0.001


# ── Slot helpers ─────────────────────────────────────────────────────────

def _doc_with_slots(slots):
    return {"version": 1, "size": {"w": 13.333, "h": 7.5, "unit": "in"},
            "background": {"type": "color", "value": "#FFFFFF"},
            "elements": [], "slots": slots}


def test_slots_of_kind_returns_ordered_subset():
    doc = _doc_with_slots([
        {"id": "b1", "kind": "body", "bbox": {"x": 0, "y": 0, "w": 1, "h": 1}},
        {"id": "t1", "kind": "title", "bbox": {"x": 0, "y": 1, "w": 1, "h": 1}},
        {"id": "b2", "kind": "body", "bbox": {"x": 0, "y": 2, "w": 1, "h": 1}},
        {"id": "b3", "kind": "body", "bbox": {"x": 0, "y": 3, "w": 1, "h": 1}},
    ])
    bodies = slots_of_kind(doc, "body")
    assert [s["id"] for s in bodies] == ["b1", "b2", "b3"]


def test_get_slot_returns_nth_match():
    doc = _doc_with_slots([
        {"id": "b1", "kind": "body", "bbox": {"x": 0, "y": 0, "w": 1, "h": 1}},
        {"id": "b2", "kind": "body", "bbox": {"x": 0, "y": 1, "w": 1, "h": 1}},
    ])
    assert get_slot(doc, "body", 0)["id"] == "b1"
    assert get_slot(doc, "body", 1)["id"] == "b2"
    assert get_slot(doc, "body", 2) is None
    assert get_slot(doc, "title", 0) is None


# ── Server-side render harness ───────────────────────────────────────────
#
# Phase A1's contract verification: feed the chrome renderer a layout doc and
# confirm it produces a valid slide with the expected shapes. No reliance on
# the UI or any template; exercises master_layout.py end-to-end.


def _minimal_chrome_doc():
    return {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "color", "value": "#FFFFFF"},
        "elements": [
            {
                "id": "rect1",
                "type": "rect",
                "bbox": {"x": 0, "y": 0, "w": 13.333, "h": 1.21},
                "fill": {"type": "solid", "color": "#C8102E"},
            },
            {
                "id": "txt1",
                "type": "text",
                "bbox": {"x": 0.5, "y": 0.4, "w": 12.333, "h": 0.6},
                "text": "BNI KRONOS",
                "font": {"family": "Calibri", "size": 28, "weight": 700, "color": "#FFFFFF"},
                "align": "center",
                "verticalAlign": "middle",
            },
            {
                "id": "line1",
                "type": "line",
                "from": {"x": 0, "y": 1.21},
                "to": {"x": 13.333, "y": 1.21},
                "stroke": {"color": "#000000", "width": 1.5},
            },
            {
                "id": "ell1",
                "type": "ellipse",
                "bbox": {"x": 6, "y": 3, "w": 1, "h": 1},
                "fill": {"type": "solid", "color": "#22C55E"},
            },
        ],
        "slots": [],
    }


def test_render_chrome_produces_expected_shape_count():
    """Render harness: chrome doc → slide with bg + 4 chrome shapes."""
    prs = Presentation()
    prs.slide_width = Emu(int(13.333 * 914400))
    prs.slide_height = Emu(int(7.5 * 914400))
    blank_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(blank_layout)

    doc = _minimal_chrome_doc()
    render_chrome(slide, doc)

    # 1 background rect + 1 chrome rect + 1 text + 1 line connector + 1 ellipse = 5
    assert len(slide.shapes) == 5


def test_render_chrome_with_unknown_element_type_skips_silently():
    """Forward-compatibility: an unknown element type doesn't break rendering."""
    prs = Presentation()
    prs.slide_width = Emu(int(13.333 * 914400))
    prs.slide_height = Emu(int(7.5 * 914400))
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    doc = {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "color", "value": "#FFFFFF"},
        "elements": [
            {"id": "x", "type": "future_widget", "bbox": {"x": 0, "y": 0, "w": 1, "h": 1}},
            {
                "id": "rect1",
                "type": "rect",
                "bbox": {"x": 0, "y": 0, "w": 1, "h": 1},
                "fill": {"type": "solid", "color": "#000000"},
            },
        ],
        "slots": [],
    }
    render_chrome(slide, doc)

    # Background + 1 rendered rect (unknown type silently skipped)
    assert len(slide.shapes) == 2


def test_render_chrome_image_with_missing_asset_is_skipped_with_warning(caplog):
    """A stale optional layout image must not block the rest of the deck."""
    prs = Presentation()
    prs.slide_width = Emu(int(13.333 * 914400))
    prs.slide_height = Emu(int(7.5 * 914400))
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    doc = {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "color", "value": "#FFFFFF"},
        "elements": [
            {
                "id": "img1",
                "type": "image",
                "bbox": {"x": 0, "y": 0, "w": 1, "h": 1},
                "assetId": "missing-asset-id",
            },
        ],
        "slots": [],
    }
    with caplog.at_level(logging.WARNING):
        render_chrome(slide, doc, asset_lookup={})

    # The background remains; the unavailable optional image adds no placeholder.
    assert len(slide.shapes) == 1
    assert "skipping layout image" in caplog.text


def test_render_background_image_missing_asset_draws_placeholder():
    """A background image whose asset can't be resolved also gets a visible
    placeholder, not a silently blank slide background."""
    prs = Presentation()
    prs.slide_width = Emu(int(13.333 * 914400))
    prs.slide_height = Emu(int(7.5 * 914400))
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    doc = {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "image", "assetId": "missing-bg", "fit": "cover"},
        "elements": [],
        "slots": [],
    }
    render_chrome(slide, doc, asset_lookup={})

    # Placeholder rect + placeholder label textbox = 2 (no separate
    # background rect drawn, since the color-background path is skipped
    # entirely for the image branch)
    assert len(slide.shapes) == 2


def test_render_background_never_paints_seed_kronos_asset(tmp_path):
    """The seed Kronos JPEG is a bootstrap asset, not a user-selected
    background. If it reaches Python, preserve the presentation layout background
    without painting the seed image or covering it."""
    from PIL import Image

    img_path = tmp_path / "kronos-bg.jpeg"
    Image.new("RGB", (400, 225), color="red").save(img_path)

    prs = Presentation()
    prs.slide_width = Emu(int(13.333 * 914400))
    prs.slide_height = Emu(int(7.5 * 914400))
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    doc = {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "image", "assetId": "_seed/kronos-bg", "fit": "cover"},
        "elements": [],
        "slots": [],
    }
    render_chrome(slide, doc, asset_lookup={"_seed/kronos-bg": str(img_path)})

    # No picture shape is drawn -- preserving base master layout background
    assert not any(s.shape_type == 13 for s in slide.shapes)
    assert len(slide.shapes) == 0



def test_render_background_cover_crops_and_centers_wide_image(tmp_path):
    """Cover mode with a wider-than-slide image fills the slide height and
    crops width symmetrically, instead of stretching to the full bbox."""
    from PIL import Image

    img_path = tmp_path / "wide.png"
    Image.new("RGB", (400, 100), color="red").save(img_path)

    prs = Presentation()
    prs.slide_width = Emu(int(13.333 * 914400))
    prs.slide_height = Emu(int(7.5 * 914400))
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    doc = {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "image", "assetId": "bg1", "fit": "cover"},
        "elements": [],
        "slots": [],
    }
    render_chrome(slide, doc, asset_lookup={"bg1": str(img_path)})

    assert len(slide.shapes) == 1
    pic = slide.shapes[0]
    # Cover: height fills the slide exactly; width overflows (crops via slide bounds).
    assert abs(pic.height - Emu(int(7.5 * 914400))) < Emu(1000)
    assert pic.width > Emu(int(13.333 * 914400))
    # Horizontally centered: left offset is negative (image starts before slide edge).
    assert pic.left < 0


def test_render_chrome_skips_seed_header_when_theme_background(tmp_path):
    """Theme background means baked layout-11 chrome is already present.
    Seed header/footer/bg image elements must not paint on top (double chrome)."""
    from PIL import Image
    from master_layout import uses_baked_theme_chrome

    header_path = tmp_path / "kronos-header.png"
    Image.new("RGB", (200, 40), color="blue").save(header_path)

    prs = Presentation()
    prs.slide_width = Emu(int(13.333 * 914400))
    prs.slide_height = Emu(int(7.5 * 914400))
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    doc = {
        "version": 1,
        "templateKey": "title_only",
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "theme"},
        "elements": [
            {
                "id": "chapter-theme-header",
                "type": "image",
                "bbox": {"x": 0, "y": 0, "w": 13.333, "h": 0.6},
                "assetId": "_seed/kronos-header",
            },
            {
                "id": "custom-logo",
                "type": "image",
                "bbox": {"x": 0.5, "y": 6.0, "w": 1.5, "h": 0.8},
                "assetId": "custom-logo-1",
            },
        ],
        "slots": [],
    }
    assert uses_baked_theme_chrome(doc) is True

    custom_path = tmp_path / "custom.png"
    Image.new("RGB", (100, 50), color="green").save(custom_path)

    render_chrome(
        slide,
        doc,
        asset_lookup={
            "_seed/kronos-header": str(header_path),
            "custom-logo-1": str(custom_path),
        },
    )

    # Only the custom (non-seed) logo picture is painted; seed header skipped.
    pictures = [s for s in slide.shapes if s.shape_type == 13]
    assert len(pictures) == 1


def test_render_chrome_skips_seed_header_when_seed_bg_image(tmp_path):
    """Post-merge docs often replace theme with `_seed/kronos-bg` image.
    Same baked-chrome rule: do not paint seed header on top."""
    from PIL import Image

    header_path = tmp_path / "kronos-header.png"
    Image.new("RGB", (200, 40), color="blue").save(header_path)

    prs = Presentation()
    prs.slide_width = Emu(int(13.333 * 914400))
    prs.slide_height = Emu(int(7.5 * 914400))
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    doc = {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "image", "assetId": "_seed/kronos-bg", "fit": "cover"},
        "elements": [
            {
                "id": "chapter-theme-header",
                "type": "image",
                "bbox": {"x": 0, "y": 0, "w": 13.333, "h": 0.6},
                "assetId": "_seed/kronos-header",
            },
        ],
        "slots": [],
    }
    render_chrome(
        slide,
        doc,
        asset_lookup={"_seed/kronos-header": str(header_path)},
    )
    assert not any(s.shape_type == 13 for s in slide.shapes)
    assert len(slide.shapes) == 0
