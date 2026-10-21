"""Tests for the score-color ring around the main photo on weekly_presentation
and referrals_testimonials slides.

Verifies:
  - _add_rounded_photo accepts ring_color_hex + ring_pt and applies them.
  - When no ring_color_hex is provided, falls back to #BFBFBF 2pt (legacy).
  - build_weekly_presentation_slide PHOTO MODE forwards data['photo_ring_color']
    to the main photo ring.
  - build_referrals_testimonials_slide PHOTO MODE does the same.
"""
import io
import os
import sys
from pathlib import Path

import pytest
from lxml import etree
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Pt, Inches

# Make ppt-service importable when pytest is invoked from the repo root.
PPT_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))

from theme import _add_rounded_photo  # noqa: E402
from templates_weekly import (  # noqa: E402
    build_weekly_presentation_slide,
    build_referrals_testimonials_slide,
)


ASSETS_DIR = PPT_SERVICE_DIR / "static" / "assets"
SAMPLE_PHOTO = str(ASSETS_DIR / "bni_logo.png")


# ── XML helpers ────────────────────────────────────────────────────────────
NSMAP = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}


def _find_ln(shape):
    """Return the <a:ln> subelement of the shape's spPr, or None."""
    spPr = shape._element.spPr
    return spPr.find("a:ln", NSMAP)


def _ln_hex(ln):
    srgb = ln.find("a:solidFill/a:srgbClr", NSMAP)
    return srgb.get("val") if srgb is not None else None


def _ln_width_emu(ln):
    w = ln.get("w")
    return int(w) if w is not None else None


def _main_photo_shape(slide):
    """The member photo is the first picture shape with prstGeom=roundRect."""
    for shape in slide.shapes:
        if shape.shape_type is None:
            continue
        spPr = getattr(shape._element, "spPr", None)
        if spPr is None:
            continue
        prstGeom = spPr.find("a:prstGeom", NSMAP)
        if prstGeom is not None and prstGeom.get("prst") == "roundRect":
            # Only pictures (have blipFill) qualify as the photo
            if spPr.getparent().find("p:pic", {"p": "http://schemas.openxmlformats.org/presentationml/2006/main"}) is not None or shape.has_text_frame is False:
                return shape
    # Fallback: any shape with prstGeom=roundRect
    for shape in slide.shapes:
        spPr = getattr(shape._element, "spPr", None)
        if spPr is None:
            continue
        prstGeom = spPr.find("a:prstGeom", NSMAP)
        if prstGeom is not None and prstGeom.get("prst") == "roundRect":
            return shape
    return None


# ── Unit tests on _add_rounded_photo ───────────────────────────────────────
def test_add_rounded_photo_default_is_grey_2pt():
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[5])
    _add_rounded_photo(slide, SAMPLE_PHOTO, Inches(1), Inches(1), Inches(2), Inches(2))

    shape = _main_photo_shape(slide)
    assert shape is not None, "Expected a roundRect shape to be added"
    ln = _find_ln(shape)
    assert ln is not None, "Expected <a:ln> element"
    assert _ln_hex(ln) == "BFBFBF", "Default border should be #BFBFBF grey"
    # 2pt = 25400 EMU
    assert _ln_width_emu(ln) == 25400, f"Default width should be 2pt (25400 EMU), got {_ln_width_emu(ln)}"


def test_add_rounded_photo_with_ring_color_green_3pt():
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[5])
    _add_rounded_photo(
        slide, SAMPLE_PHOTO, Inches(1), Inches(1), Inches(2), Inches(2),
        ring_color_hex="#4caf50", ring_pt=3,
    )

    shape = _main_photo_shape(slide)
    assert shape is not None
    ln = _find_ln(shape)
    assert ln is not None
    assert _ln_hex(ln).upper() == "4CAF50", f"Ring should be 4caf50, got {_ln_hex(ln)}"
    # 3pt = 38100 EMU
    assert _ln_width_emu(ln) == 38100, f"Ring width should be 3pt (38100 EMU), got {_ln_width_emu(ln)}"


def test_add_rounded_photo_explicit_none_ring_is_grey_2pt():
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[5])
    _add_rounded_photo(
        slide, SAMPLE_PHOTO, Inches(1), Inches(1), Inches(2), Inches(2),
        ring_color_hex=None,
    )

    shape = _main_photo_shape(slide)
    ln = _find_ln(shape)
    assert _ln_hex(ln) == "BFBFBF"
    assert _ln_width_emu(ln) == 25400


@pytest.mark.parametrize("bad_hex", ["#notahex", "#12345", "#1234567", "zzzzzz", "#", ""])
def test_add_rounded_photo_malformed_hex_falls_back_to_grey(bad_hex):
    """Malformed hex must not break slide rendering; fall back to the
    documented grey "no ring" contract (2pt #BFBFBF)."""
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[5])
    _add_rounded_photo(
        slide, SAMPLE_PHOTO, Inches(1), Inches(1), Inches(2), Inches(2),
        ring_color_hex=bad_hex, ring_pt=3,
    )

    shape = _main_photo_shape(slide)
    assert shape is not None
    ln = _find_ln(shape)
    assert ln is not None
    assert _ln_hex(ln) == "BFBFBF", f"Malformed hex {bad_hex!r} should fall back to grey"
    assert _ln_width_emu(ln) == 25400


# ── Integration tests via build_weekly_presentation_slide ──────────────────
def _load_kronos_prs():
    """Load the branded template used by real slide generation."""
    template = ASSETS_DIR / "kronos_theme.pptx"
    if template.exists():
        return Presentation(str(template))
    # Fallback: blank deck (tests still work, main photo is still roundRect).
    return Presentation()


def test_weekly_presentation_passes_ring_color_to_main_photo():
    prs = _load_kronos_prs()
    initial_slide_count = len(prs.slides)
    build_weekly_presentation_slide(prs, {
        "title": "Weekly Presentation",
        "name": "Test Member",
        "photo": SAMPLE_PHOTO,
        "company": "Acme",
        "business_type": "Retail",
        "timer": 30,
        "next_presenter": "Next Member",
        "photo_ring_color": "#4caf50",
    })
    slide = prs.slides[initial_slide_count]

    shape = _main_photo_shape(slide)
    assert shape is not None
    ln = _find_ln(shape)
    assert ln is not None
    assert _ln_hex(ln).upper() == "4CAF50"
    # 6pt = 76200 EMU — templates_weekly bumped from 3pt → 6pt for projector
    # readability at ~15 ft.
    assert _ln_width_emu(ln) == 76200, f"ring width should be 6pt (76200 EMU), got {_ln_width_emu(ln)}"


def test_weekly_presentation_without_ring_color_falls_back_to_grey():
    prs = _load_kronos_prs()
    initial_slide_count = len(prs.slides)
    build_weekly_presentation_slide(prs, {
        "title": "Weekly Presentation",
        "name": "Test Member",
        "photo": SAMPLE_PHOTO,
        "company": "Acme",
        "business_type": "Retail",
        "timer": 30,
        "next_presenter": "Next Member",
        # photo_ring_color intentionally omitted
    })
    slide = prs.slides[initial_slide_count]

    shape = _main_photo_shape(slide)
    assert shape is not None
    ln = _find_ln(shape)
    assert ln is not None
    assert _ln_hex(ln) == "BFBFBF"
    assert _ln_width_emu(ln) == 25400  # 2pt


def test_weekly_presentation_null_ring_color_falls_back_to_grey():
    prs = _load_kronos_prs()
    initial_slide_count = len(prs.slides)
    build_weekly_presentation_slide(prs, {
        "title": "Weekly Presentation",
        "name": "Test Member",
        "photo": SAMPLE_PHOTO,
        "company": "Acme",
        "business_type": "Retail",
        "timer": 30,
        "next_presenter": "Next Member",
        "photo_ring_color": None,
    })
    slide = prs.slides[initial_slide_count]

    shape = _main_photo_shape(slide)
    ln = _find_ln(shape)
    assert _ln_hex(ln) == "BFBFBF"
    assert _ln_width_emu(ln) == 25400


def test_referrals_testimonials_passes_ring_color_to_main_photo():
    prs = _load_kronos_prs()
    initial_slide_count = len(prs.slides)
    build_referrals_testimonials_slide(prs, {
        "title": "Referrals & Testimonials",
        "name": "Test Member",
        "photo": SAMPLE_PHOTO,
        "company": "Acme",
        "business_type": "Retail",
        "timer": 15,
        "next_presenter": "Next Member",
        "referrals": "3",
        "one_to_ones": "2",
        "ceus": "1",
        "photo_ring_color": "#f44336",
    })
    slide = prs.slides[initial_slide_count]

    shape = _main_photo_shape(slide)
    assert shape is not None
    ln = _find_ln(shape)
    assert ln is not None
    assert _ln_hex(ln).upper() == "F44336"
    assert _ln_width_emu(ln) == 76200  # 6pt


def test_referrals_testimonials_without_ring_color_falls_back_to_grey():
    prs = _load_kronos_prs()
    initial_slide_count = len(prs.slides)
    build_referrals_testimonials_slide(prs, {
        "title": "Referrals & Testimonials",
        "name": "Test Member",
        "photo": SAMPLE_PHOTO,
        "company": "Acme",
        "business_type": "Retail",
        "timer": 15,
        "next_presenter": "Next Member",
        "referrals": "3",
        "one_to_ones": "2",
        "ceus": "1",
    })
    slide = prs.slides[initial_slide_count]

    shape = _main_photo_shape(slide)
    ln = _find_ln(shape)
    assert _ln_hex(ln) == "BFBFBF"
    assert _ln_width_emu(ln) == 25400  # 2pt
