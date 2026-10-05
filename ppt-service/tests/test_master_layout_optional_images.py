"""Optional layout image records must never abort deck rendering."""
import logging

import pytest
from pptx import Presentation

from master_layout import render_chrome


def _doc(image):
    return {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "theme"},
        "elements": [image],
        "slots": [],
    }


def _slide():
    presentation = Presentation()
    return presentation.slides.add_slide(presentation.slide_layouts[6])


@pytest.mark.parametrize("asset_id", [None, "", "gone"], ids=["null", "empty", "missing-file"])
def test_chrome_skips_optional_image_without_a_resolvable_asset(asset_id, caplog, tmp_path):
    """Removing the skip must reintroduce a placeholder or an LT20 generation failure."""
    slide = _slide()
    image = {"type": "image", "bbox": {"x": 1, "y": 1, "w": 2, "h": 1}, "assetId": asset_id}
    lookup = {"gone": str(tmp_path / "gone.png")}

    with caplog.at_level(logging.WARNING):
        render_chrome(slide, _doc(image), lookup)

    assert len(slide.shapes) == 0
    assert "skipping layout image" in caplog.text


def test_chrome_skips_image_record_with_no_asset_id_key(caplog):
    slide = _slide()
    image = {"type": "image", "bbox": {"x": 1, "y": 1, "w": 2, "h": 1}}

    with caplog.at_level(logging.WARNING):
        render_chrome(slide, _doc(image), {})

    assert len(slide.shapes) == 0
    assert "skipping layout image" in caplog.text


def test_chrome_skips_malformed_image_geometry_with_a_warning(caplog):
    slide = _slide()
    image = {"type": "image", "assetId": "arrow"}

    with caplog.at_level(logging.WARNING):
        render_chrome(slide, _doc(image), {"arrow": "/missing/arrow.png"})

    assert len(slide.shapes) == 0
    assert "skipping layout image" in caplog.text
