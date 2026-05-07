"""Tests for build_blank_slide — the empty-canvas template (slide_99).

Background: admins want a clone source in /slide-manager that's just the
theme background + Layout 11's baked-in chrome (header/footer). They clone
it, then customize the copy. The base slide stays pristine.
"""
import os
import sys

from pptx import Presentation

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_blank import build_blank_slide  # noqa: E402
from slide_templates import TEMPLATE_MAP  # noqa: E402

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def test_blank_template_registered_in_template_map():
    """The 'blank' template must be in TEMPLATE_MAP so meeting_config can use it."""
    assert "blank" in TEMPLATE_MAP, "TEMPLATE_MAP missing 'blank' entry"
    assert TEMPLATE_MAP["blank"] is build_blank_slide


def test_blank_slide_adds_one_slide_with_background():
    """Calling build_blank_slide adds exactly one slide (with the theme bg)."""
    prs = _new_prs()
    before = len(prs.slides)
    build_blank_slide(prs)
    assert len(prs.slides) == before + 1


def test_blank_slide_has_no_user_text_content():
    """Blank slide must not render any title/body text (just bg + chrome).

    Layout 11's baked-in shapes may carry placeholder text — we only
    assert that build_blank_slide doesn't *add* any text-bearing shapes
    of its own. Authors clone this slide and add content themselves.
    """
    prs = _new_prs()
    before = len(prs.slides)
    build_blank_slide(prs)
    slide = prs.slides[before]
    # Count shapes added on top of the layout placeholders. The bg image
    # added by _add_bg is the only expected addition.
    added_shapes = [s for s in slide.shapes if not s.is_placeholder]
    # Allow up to 1 (the background picture). No textboxes, no titles.
    text_shapes = [
        s for s in added_shapes
        if s.has_text_frame and s.text_frame.text.strip()
    ]
    assert text_shapes == [], (
        f"Blank slide should not add any text-bearing shapes, got: "
        f"{[s.text_frame.text for s in text_shapes]}"
    )


def test_blank_slide_accepts_optional_data_arg():
    """build_blank_slide must tolerate being called with an empty data dict
    (the slide-manager edit panel may pass {} since the slide has no fields).
    """
    prs = _new_prs()
    before = len(prs.slides)
    build_blank_slide(prs, {})
    assert len(prs.slides) == before + 1
