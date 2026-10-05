"""R6 item 4: person-stat numbers and labels have a measured clear gap."""
import os
import sys

import pytest
from pptx import Presentation

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_runtime  # noqa: E402
from linked_bindings import bound_shapes  # noqa: E402
from templates_content import build_person_stats_slide  # noqa: E402
from templates_weekly import _member_width_in  # noqa: E402
from theme import THEME_PATH  # noqa: E402

EMU = 914400.0
LT20 = {"id": "lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT", "fontFamily": "Arial"}


def _in(value):
    return value / EMU


def _stats(theme):
    prs = Presentation(THEME_PATH)
    with theme_runtime.theme_build_context(theme):
        slide = build_person_stats_slide(prs, {"stats": [{"value": "1,234,567,890", "label": "Members"}]})
    return list(bound_shapes(slide, "stats"))


@pytest.mark.parametrize("theme", [None, LT20], ids=["legacy", "base-layout"])
def test_person_stat_value_and_label_have_010_in_gap_and_measured_value_fit(theme):
    _frame, value, label = _stats(theme)
    assert _in(label.top) - _in(value.top + value.height) >= 0.10 - 1e-6
    paragraph = value.text_frame.paragraphs[0]
    size = (paragraph.runs[0].font.size or paragraph.font.size).pt
    usable = _in(value.width) - _in(value.text_frame.margin_left + value.text_frame.margin_right)
    assert _member_width_in(value.text, size, "Arial", True) <= usable
