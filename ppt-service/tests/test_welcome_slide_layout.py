"""Tests for build_welcome_slide layout — logo size + centering, no overlap with date.

Regression target: the BNI logo on slide_01_welcome was too small (4.5"x2.4")
and not making good use of the vertical space between the layout-11 chrome
(ending at ~1.21") and the date textbox (top=4.4"). Per user feedback we
want the logo to fill that band and remain centered. The fix bumps the
logo to 6.0"x3.2" while keeping its 1.875 source aspect ratio (1920x1024)
and pushes the date down so it doesn't overlap.
"""
import os
import sys

import pytest
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.util import Inches

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_content import build_welcome_slide  # noqa: E402
from theme import SLIDE_W, SLIDE_H, BNI_LOGO  # noqa: E402

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def _logo_picture(slide):
    """Return the BNI logo Picture shape on the slide (the largest picture)."""
    pictures = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE]
    assert pictures, "Welcome slide should contain at least one picture (BNI logo)"
    pictures.sort(key=lambda s: s.width * s.height, reverse=True)
    return pictures[0]


def _date_textbox(slide):
    """Return the textbox containing the date (one with 4-digit year)."""
    import re
    year_re = re.compile(r"\b(20\d{2})\b")
    for sh in slide.shapes:
        if not sh.has_text_frame:
            continue
        if year_re.search(sh.text_frame.text or ""):
            return sh
    raise AssertionError("Could not find a textbox with a date on the slide")


@pytest.mark.skipif(not os.path.exists(BNI_LOGO), reason="BNI logo asset missing")
def test_welcome_logo_is_at_least_6_inches_wide():
    """Logo width should be 6.0" (was 4.5") to fill the vertical band better."""
    prs = _new_prs()
    before = len(prs.slides)
    build_welcome_slide(prs, {"date": "25 - March - 2026"})
    slide = prs.slides[before]
    logo = _logo_picture(slide)
    assert logo.width >= Inches(6.0) - 100, (
        f"Logo width {logo.width} should be >= 6.0in (was 4.5in)"
    )


@pytest.mark.skipif(not os.path.exists(BNI_LOGO), reason="BNI logo asset missing")
def test_welcome_logo_preserves_source_aspect_ratio():
    """Source asset is 1920x1024 (~1.875). Width/height ratio must match within tolerance."""
    prs = _new_prs()
    before = len(prs.slides)
    build_welcome_slide(prs, {"date": "25 - March - 2026"})
    slide = prs.slides[before]
    logo = _logo_picture(slide)
    ratio = logo.width / logo.height
    expected = 1920 / 1024  # 1.875
    assert abs(ratio - expected) < 0.05, (
        f"Logo aspect ratio {ratio:.3f} should match source {expected:.3f}"
    )


@pytest.mark.skipif(not os.path.exists(BNI_LOGO), reason="BNI logo asset missing")
def test_welcome_logo_is_horizontally_centered():
    """Logo must be horizontally centered on the slide."""
    prs = _new_prs()
    before = len(prs.slides)
    build_welcome_slide(prs, {"date": "25 - March - 2026"})
    slide = prs.slides[before]
    logo = _logo_picture(slide)
    expected_left = (SLIDE_W - logo.width) / 2
    tol = Inches(0.05)
    assert abs(logo.left - expected_left) <= tol, (
        f"Logo not centered: left={logo.left} expected~{expected_left}"
    )


@pytest.mark.skipif(not os.path.exists(BNI_LOGO), reason="BNI logo asset missing")
def test_welcome_logo_does_not_overlap_date():
    """Logo bottom must sit above the date textbox top."""
    prs = _new_prs()
    before = len(prs.slides)
    build_welcome_slide(prs, {"date": "25 - March - 2026"})
    slide = prs.slides[before]
    logo = _logo_picture(slide)
    date_box = _date_textbox(slide)
    logo_bottom = logo.top + logo.height
    assert logo_bottom <= date_box.top, (
        f"Logo bottom {logo_bottom} overlaps date top {date_box.top}"
    )


@pytest.mark.skipif(not os.path.exists(BNI_LOGO), reason="BNI logo asset missing")
def test_welcome_logo_fills_band_between_header_and_date():
    """Logo should make use of the available band (header ends ~1.21", date below)."""
    prs = _new_prs()
    before = len(prs.slides)
    build_welcome_slide(prs, {"date": "25 - March - 2026"})
    slide = prs.slides[before]
    logo = _logo_picture(slide)
    # The "WELCOME TO" textbox bottom is at ~1.6" (top 0.80 + height 0.8). The
    # logo top should sit close to or above 1.55" so the logo actually uses
    # the available space rather than floating low.
    assert logo.top <= Inches(1.55), (
        f"Logo top {logo.top} too low — should sit near top of available band"
    )
    # And the logo should be tall — at least 3.0" — to make it visually impactful.
    assert logo.height >= Inches(3.0) - 100, (
        f"Logo height {logo.height} should be >= 3.0in (was 2.4in)"
    )
