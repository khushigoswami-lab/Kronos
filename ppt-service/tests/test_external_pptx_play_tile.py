"""Verify external_pptx play tile is a compact pill, not a bulky rectangle."""
from pptx import Presentation
from pptx.util import Inches
from pptx.enum.shapes import MSO_SHAPE_TYPE

from theme import THEME_PATH
from templates_content import build_external_pptx_slide


def _build(data):
    prs = Presentation(THEME_PATH) if THEME_PATH else Presentation()
    return build_external_pptx_slide(prs, data)


def _find_button_shape(slide):
    """Find the rounded-rectangle button shape on the slide.

    The button is the largest AUTO_SHAPE on the slide (the title is a textbox,
    the subcaption is a textbox; only the pill is an auto_shape). If we ever
    add a small play-icon shape, filter by width >= 3" to skip it.
    """
    for shape in slide.shapes:
        if shape.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE:
            if shape.width >= Inches(3.0):
                return shape
    return None


def test_pill_dimensions_compact():
    """Button is <=6" wide and <=1.5" tall - NOT the old 8" x 3.5"."""
    slide = _build({'title': 'Test', 'pptx_rel_target': './test.pptx'})
    btn = _find_button_shape(slide)
    assert btn is not None, "button shape missing"
    assert btn.width <= Inches(6.0), f"button width {btn.width} > 6 inches"
    assert btn.height <= Inches(1.5), f"button height {btn.height} > 1.5 inches"


def test_pill_position_below_title():
    """Button vertical position > 3" Y - not filling the body."""
    slide = _build({'title': 'Test', 'pptx_rel_target': './test.pptx'})
    btn = _find_button_shape(slide)
    assert btn.top >= Inches(3.0), f"button top {btn.top} < 3 inches (still filling body)"


def test_hyperlink_preserved():
    """Click hyperlink target on pill matches input pptx_rel_target."""
    slide = _build({'title': 'Test', 'pptx_rel_target': './test.pptx'})
    btn = _find_button_shape(slide)
    addr = btn.click_action.hyperlink.address if hasattr(btn.click_action, 'hyperlink') else None
    assert addr == './test.pptx', f"hyperlink mismatch: {addr}"


def test_subcaption_present():
    """The 'Click to play in slideshow mode' label is still rendered."""
    slide = _build({'title': 'Test', 'pptx_rel_target': './test.pptx'})
    text_runs = [s.text_frame.text for s in slide.shapes if s.has_text_frame]
    assert any('Click to play in slideshow mode' in t for t in text_runs)


def test_label_text():
    """Pill text reads 'Start Presentation' (with optional play icon)."""
    slide = _build({'title': 'Test', 'pptx_rel_target': './test.pptx'})
    btn = _find_button_shape(slide)
    assert 'Start Presentation' in btn.text_frame.text


def test_empty_state_label():
    """No pptx uploaded -> 'No presentation uploaded' (GRAY)."""
    slide = _build({'title': 'Test'})  # no pptx_rel_target
    btn = _find_button_shape(slide)
    assert 'No presentation uploaded' in btn.text_frame.text
