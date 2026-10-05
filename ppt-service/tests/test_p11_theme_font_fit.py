"""P1.1 P7: the measured member-text fit uses the theme font in BASE_LAYOUT.

Fonts are replaced after the deck is built, so with a BASE_LAYOUT theme
``fontFamily`` the text renders in the theme font and must be measured in it.
LEGACY (and a theme without ``fontFamily``) keep measuring the slot's family.
"""
import os
import sys

import pytest
from pptx import Presentation
from pptx.util import Inches

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from slide_templates import build_full_presentation
from templates_weekly import _fit_member_size, _member_width_in
from theme_runtime import theme_build_context
from tests.test_member_text_measured_fit import _rt_master

CATEGORY = "Alternative Wellness"          # Calibri Bold 40 fits a 4 in slot at a larger size than Arial Bold does


def _theme(**kw):
    base = {"id": "t", "name": "t", "chromeMode": "BASE_LAYOUT"}
    base.update(kw)
    return base


def _largest_fit(text, family, bold, width, ceiling):
    for size in range(ceiling, 7, -1):
        if _member_width_in(text, size, family, bold) <= width:
            return size
    return 8


def test_fixture_font_choice_matters():
    """Guard: Calibri and Arial really give different sizes for this text."""
    assert _largest_fit(CATEGORY, "Calibri", True, 3.8, 40) != _largest_fit(CATEGORY, "Arial", True, 3.8, 40)


def test_fit_member_size_measures_with_the_theme_font_in_base_layout():
    kwargs = dict(font_family="Calibri", bold=True)
    legacy = _fit_member_size(CATEGORY, 40, 4.0, "business_type", **kwargs)
    with theme_build_context(_theme(fontFamily="Arial")):
        themed = _fit_member_size(CATEGORY, 40, 4.0, "business_type", **kwargs)
    assert legacy == _largest_fit(CATEGORY, "Calibri", True, 4.0, 40)
    assert themed == _largest_fit(CATEGORY, "Arial", True, 4.0, 40)
    assert themed < legacy


@pytest.mark.parametrize("theme", [
    None,
    {"id": "t", "name": "t", "chromeMode": "LEGACY", "fontFamily": "Arial"},
    _theme(),                       # BASE_LAYOUT without a font
    _theme(fontFamily="  "),
    _theme(fontFamily=None),
])
def test_legacy_and_fontless_themes_keep_the_slot_family(theme):
    with theme_build_context(theme):
        assert _fit_member_size(CATEGORY, 40, 4.0, "business_type", font_family="Calibri", bold=True) == \
            _largest_fit(CATEGORY, "Calibri", True, 4.0, 40)


def _render(category, theme):
    deck = Presentation(build_full_presentation(
        [{"template": "referrals_testimonials", "_origin_id": "rt", "data": {
            "name": "Fit Member", "photo": "", "business_type": category,
            "company": "Fit Co", "next_presenter": "", "referrals": "1",
            "one_to_ones": "1", "ceus": "1", "show_timer": False}}],
        chapter_id="other-chapter", kronos_chapter_id="kronos",
        resolved_layouts={"rt": _rt_master()}, linked_layout_keys=["rt"], chapter_theme=theme))
    return next(s for s in deck.slides[0].shapes if s.has_text_frame and s.text == category)


def test_rendered_category_in_a_themed_deck_fits_in_the_theme_font():
    shape = _render(CATEGORY, _theme(fontFamily="Arial"))
    run = shape.text_frame.paragraphs[0].runs[0]
    usable = (shape.width - shape.text_frame.margin_left - shape.text_frame.margin_right) / Inches(1)
    assert run.font.name == "Arial"
    assert _member_width_in(run.text, run.font.size.pt, "Arial", run.font.bold) <= usable
    assert run.font.size.pt == _largest_fit(CATEGORY, "Arial", True, usable, 40)


def test_rendered_category_in_a_legacy_deck_is_measured_as_before():
    shape = _render(CATEGORY, None)
    run = shape.text_frame.paragraphs[0].runs[0]
    usable = (shape.width - shape.text_frame.margin_left - shape.text_frame.margin_right) / Inches(1)
    assert run.font.name == "Calibri"
    assert run.font.size.pt == _largest_fit(CATEGORY, "Calibri", True, usable, 40)
