"""Traffic-lights board template."""
import os
import sys

from pptx import Presentation

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_content import build_traffic_lights_slide  # noqa: E402
from slide_templates import TEMPLATE_MAP  # noqa: E402

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def test_traffic_lights_template_is_registered():
    assert TEMPLATE_MAP["traffic_lights"] is build_traffic_lights_slide


def test_traffic_lights_renders_counts_and_full_names():
    prs = _new_prs()
    before = len(prs.slides)
    build_traffic_lights_slide(prs, {
        "title": "Traffic Lights",
        "green": 2,
        "yellow": 1,
        "red": 1,
        "members": [
            {"name": "Ada Lovelace", "color": "GREEN"},
            {"name": "Grace Hopper", "color": "RED"},
        ],
    })
    slide = prs.slides[before]
    text = " ".join(sh.text_frame.text for sh in slide.shapes if sh.has_text_frame)
    assert "Green" in text
    assert "2" in text
    assert "Ada Lovelace" in text
    assert "Grace Hopper" in text
