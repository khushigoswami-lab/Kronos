"""
Tests for build_power_slot_slide (C18 Power Slot template).

Tests that:
- The template is registered in TEMPLATE_MAP
- Each media_type (video/image/pptx) produces a slide with the correct shapes
- The 'next_presenter' text appears in the slide shapes when provided
- The __unit dispatch in build_weekly_presentation_slide works correctly
"""
import os
import sys

from pptx import Presentation
from pptx.util import Inches

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_power_slot import build_power_slot_slide  # noqa: E402
from templates_weekly import build_weekly_presentation_slide  # noqa: E402
from slide_templates import TEMPLATE_MAP  # noqa: E402

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def _all_text(slide) -> str:
    """Collect all visible text from a slide's shapes."""
    parts = []
    for shape in slide.shapes:
        if shape.has_text_frame:
            parts.append(shape.text_frame.text)
    return "\n".join(parts)


# ── Template registration ──────────────────────────────────────────────────
def test_power_slot_registered_in_template_map():
    """'power_slot' must be in TEMPLATE_MAP so the slide catalog can dispatch it."""
    assert "power_slot" in TEMPLATE_MAP, "'power_slot' missing from TEMPLATE_MAP"


# ── Image slide ────────────────────────────────────────────────────────────
def test_power_slot_image_adds_slide():
    """Image power slot: one slide is added to the presentation."""
    prs = _new_prs()
    initial_count = len(prs.slides)
    build_power_slot_slide(prs, {
        "__unit": "power_slot",
        "title": "Product Demo",
        "media_path": "/nonexistent/image.jpg",  # file missing → placeholder rendered
        "media_type": "image",
        "next_presenter": "John Doe",
    })
    assert len(prs.slides) == initial_count + 1


def test_power_slot_image_shows_next_presenter():
    """Image slide: next_presenter text appears in the slide."""
    prs = _new_prs()
    build_power_slot_slide(prs, {
        "__unit": "power_slot",
        "title": "Image Demo",
        "media_path": "",
        "media_type": "image",
        "next_presenter": "Jane Smith",
    })
    slide = prs.slides[-1]
    text = _all_text(slide)
    assert "Jane Smith" in text, f"Expected 'Jane Smith' in slide text; got: {text!r}"


# ── Video slide ────────────────────────────────────────────────────────────
def test_power_slot_video_adds_slide():
    """Video power slot: one slide is added to the presentation."""
    prs = _new_prs()
    initial_count = len(prs.slides)
    build_power_slot_slide(prs, {
        "__unit": "power_slot",
        "title": "Company Video",
        "media_path": "/nonexistent/video.mp4",
        "media_type": "video",
        "next_presenter": "",
    })
    assert len(prs.slides) == initial_count + 1


def test_power_slot_video_has_title_shape():
    """Video slide: title appears as a text shape."""
    prs = _new_prs()
    build_power_slot_slide(prs, {
        "__unit": "power_slot",
        "title": "Our Story Video",
        "media_path": "",
        "media_type": "video",
        "next_presenter": "",
    })
    slide = prs.slides[-1]
    text = _all_text(slide)
    assert "Our Story Video" in text, f"Expected title in text; got: {text!r}"


# ── PPTX slide ─────────────────────────────────────────────────────────────
def test_power_slot_pptx_adds_slide():
    """PPTX power slot: one slide is added."""
    prs = _new_prs()
    initial_count = len(prs.slides)
    build_power_slot_slide(prs, {
        "__unit": "power_slot",
        "title": "Presentation",
        "media_path": "/nonexistent/deck.pptx",
        "media_type": "pptx",
        "next_presenter": "Bob",
    })
    assert len(prs.slides) == initial_count + 1


def test_power_slot_pptx_shows_next_presenter():
    """PPTX slide: next_presenter text appears."""
    prs = _new_prs()
    build_power_slot_slide(prs, {
        "__unit": "power_slot",
        "title": "Demo Deck",
        "media_path": "",
        "media_type": "pptx",
        "next_presenter": "Alice Wonder",
    })
    slide = prs.slides[-1]
    text = _all_text(slide)
    assert "Alice Wonder" in text, f"Expected 'Alice Wonder'; got: {text!r}"


# ── Weekly dispatch ────────────────────────────────────────────────────────
def test_weekly_slide_dispatches_power_slot():
    """build_weekly_presentation_slide dispatches __unit=='power_slot' to the power_slot template."""
    prs = _new_prs()
    initial_count = len(prs.slides)
    build_weekly_presentation_slide(prs, {
        "__unit": "power_slot",
        "title": "Power Slot via Weekly",
        "media_path": "",
        "media_type": "image",
        "next_presenter": "Next Guy",
    })
    assert len(prs.slides) == initial_count + 1
    slide = prs.slides[-1]
    text = _all_text(slide)
    assert "Power Slot Via Weekly" in text or "Power Slot via Weekly" in text, (
        f"Expected title in slide text; got: {text!r}"
    )
