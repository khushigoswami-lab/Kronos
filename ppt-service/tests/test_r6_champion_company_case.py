"""R6 item 2: champions title-case company captions in every renderer path."""
import os
import sys

import pytest
from pptx import Presentation

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_runtime  # noqa: E402
from linked_bindings import bound_shapes  # noqa: E402
from templates_champions import build_champions_auto_slide  # noqa: E402
from theme import THEME_PATH  # noqa: E402

RECT_THEME = {"id": "lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT", "photoShape": "rect"}


def _captions(count, theme):
    members = [{"name": f"Member {number}", "company": "Trending in Ahmedabad media opc pvt ltd",
                "category": "Marketing", "photo": ""} for number in range(count)]
    prs = Presentation(THEME_PATH)
    with theme_runtime.theme_build_context(theme):
        slide = build_champions_auto_slide(prs, {"members": members})
    return [shape.text for shape in bound_shapes(slide, "subtitles")]


@pytest.mark.parametrize("count,theme", [(1, None), (2, None), (1, RECT_THEME), (2, RECT_THEME)])
def test_champion_company_caption_uses_shared_title_case_helper(count, theme):
    captions = _captions(count, theme)
    assert any("Trending In Ahmedabad Media Opc Pvt Ltd" in caption for caption in captions)
    assert not any("Trending in Ahmedabad media opc pvt ltd" in caption for caption in captions)
