"""R5 item 13: width safety margin in the measured text fit."""
import pytest
from pptx.util import Inches

import templates_weekly
from templates_weekly import _WIDTH_SAFETY_FRACTION, _fit_member_size, _member_width_in
from tests.r5_text_common import (
    MIN_GAP_IN, NEXT_PRESENTER, _blocks, _deck, _min_vertical_gap, _right_edge, _rnt_master, _shape, _theme,
    _weekly_master,
)


# --- item 13: width safety margin --------------------------------------------------------------------------

def test_width_margin_is_a_small_fraction():
    assert 0.005 <= _WIDTH_SAFETY_FRACTION <= 0.03


def test_dream_buildcon_is_fitted_with_margin_not_to_the_last_hair():
    """Slide 114: 46 pt measured 4.545 in in a 4.55 in box; PowerPoint wrapped it. A margin must step it down."""
    size = _fit_member_size("Dream Buildcon", 50, 4.55, "company", font_family="Arial", bold=False)
    assert _member_width_in("Dream Buildcon", 46, "Arial", False) > 4.55 * (1 - _WIDTH_SAFETY_FRACTION)
    assert size < 46
    assert _member_width_in("Dream Buildcon", size, "Arial", False) <= 4.55 * (1 - _WIDTH_SAFETY_FRACTION)


@pytest.mark.parametrize("text", ["Real Estate Development", "Shah & Associates", "Dr. Binny Chauhan's Holistic Hub"])
def test_fitted_text_keeps_the_margin_clear_of_the_box(text):
    size = _fit_member_size(text, 50, 4.55, "company", font_family="Arial", bold=False)
    assert _member_width_in(text, size, "Arial", False) <= 4.55 * (1 - _WIDTH_SAFETY_FRACTION) or size == 8


def test_margin_applies_after_insets():
    frame = {"unit": "in", "marginLeft": .2, "marginRight": .2, "marginTop": 0, "marginBottom": 0}
    size = _fit_member_size("Dream Buildcon", 50, 4.95, "company", font_family="Arial", bold=False, text_frame=frame)
    assert _member_width_in("Dream Buildcon", size, "Arial", False) <= 4.55 * (1 - _WIDTH_SAFETY_FRACTION)


def test_rendered_dream_buildcon_leaves_the_margin_in_the_side_window_layout(monkeypatch, tmp_path):
    clip = tmp_path / "clip.mp4"
    clip.write_bytes(b"\x00" * 32)
    monkeypatch.setattr(templates_weekly, "_resolve_intro", lambda *a, **k: str(clip))
    monkeypatch.setattr(templates_weekly, "_add_slot_movie", lambda *a, **k: None)
    monkeypatch.setattr(templates_weekly, "prepare_intro_poster", lambda *a, **k: None)
    deck = _deck("weekly_presentation", _weekly_master(), {"productServiceVideo": "x.mp4"}, _theme())
    shape = _shape(deck.slides[0], "Dream Buildcon")
    size = shape.text_frame.paragraphs[0].runs[0].font.size.pt
    assert _member_width_in("Dream Buildcon", size, "Arial", False) <= shape.width / Inches(1) * (1 - _WIDTH_SAFETY_FRACTION)


