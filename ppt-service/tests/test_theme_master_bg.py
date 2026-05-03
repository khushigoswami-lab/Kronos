"""C15: kronos_theme.pptx layout 11 must have a blipFill background baked in."""
import os
from pptx import Presentation

PPTX_PATH = os.path.join(os.path.dirname(__file__), '..', 'static', 'assets', 'kronos_theme.pptx')


def test_layout_11_has_blip_fill_background():
    prs = Presentation(PPTX_PATH)
    layout = prs.slide_layouts[11]
    xml = layout._element.xml
    assert '<p:bg>' in xml, "Layout 11 has no <p:bg> element"
    assert 'blipFill' in xml, "Layout 11 background is not a blipFill (image fill)"
