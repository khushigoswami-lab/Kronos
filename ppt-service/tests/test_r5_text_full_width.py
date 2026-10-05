"""R5 item 2: Weekly slots use the full sample width when the member has no media (BASE_LAYOUT only)."""
import pytest
from pptx.util import Inches

import templates_weekly
from templates_weekly import _WIDTH_SAFETY_FRACTION, _fit_member_size, _member_width_in
from tests.r5_text_common import (
    MIN_GAP_IN, NEXT_PRESENTER, _blocks, _deck, _min_vertical_gap, _right_edge, _rnt_master, _shape, _theme,
    _weekly_master,
)


# --- item 2: full width without media ---------------------------------------------------------------------

def test_lt20_weekly_without_media_uses_the_full_sample_width():
    deck = _deck("weekly_presentation", _weekly_master(), {}, _theme())
    for text in ("Chirag Parekh", "Real Estate Development", "Dream Buildcon", NEXT_PRESENTER):
        shape = _shape(deck.slides[0], text)
        assert round(shape.left / Inches(1), 3) == 5.104
        assert round(_right_edge(shape), 3) == 11.875, text


def test_lt20_weekly_without_media_fits_dream_buildcon_larger_than_the_side_window_would():
    wide = _deck("weekly_presentation", _weekly_master(), {}, _theme())
    size = _shape(wide.slides[0], "Dream Buildcon").text_frame.paragraphs[0].runs[0].font.size.pt
    assert size > _fit_member_size("Dream Buildcon", 50, 4.55, "company", font_family="Arial", bold=False)


def test_media_present_keeps_narrow_slots(monkeypatch, tmp_path):
    clip = tmp_path / "clip.mp4"
    clip.write_bytes(b"\x00" * 32)
    monkeypatch.setattr(templates_weekly, "_resolve_intro", lambda *a, **k: str(clip))
    monkeypatch.setattr(templates_weekly, "_add_slot_movie", lambda *a, **k: None)
    monkeypatch.setattr(templates_weekly, "prepare_intro_poster", lambda *a, **k: None)
    deck = _deck("weekly_presentation", _weekly_master(), {"productServiceVideo": "x.mp4"}, _theme())
    for text in ("Chirag Parekh", "Real Estate Development", "Dream Buildcon"):
        assert round(_right_edge(_shape(deck.slides[0], text)), 3) == 9.654, text


def test_legacy_weekly_without_media_is_not_widened():
    deck = _deck("weekly_presentation", _weekly_master(), {}, None)
    assert round(_right_edge(_shape(deck.slides[0], "Dream Buildcon")), 3) == 9.654


def test_rnt_keeps_its_own_width():
    deck = _deck("referrals_testimonials", _rnt_master(), {}, _theme())
    assert round(_right_edge(_shape(deck.slides[0], "Dream Buildcon")), 3) == 11.875
