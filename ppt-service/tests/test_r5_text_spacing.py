"""R5 item 1: stacked text blocks keep visible space (PowerPoint text bounds model)."""
import pytest
from pptx.util import Inches

import templates_weekly
from templates_weekly import _WIDTH_SAFETY_FRACTION, _fit_member_size, _member_width_in
from tests.r5_text_common import (
    MIN_GAP_IN, NEXT_PRESENTER, _blocks, _deck, _min_vertical_gap, _right_edge, _rnt_master, _shape, _theme,
    _weekly_master,
)


# --- item 1: spacing ---------------------------------------------------------------------------------------

@pytest.mark.parametrize("template,master", [("weekly_presentation", _weekly_master), ("referrals_testimonials", _rnt_master)])
@pytest.mark.parametrize("theme", [None, _theme()], ids=["legacy", "lt20"])
@pytest.mark.parametrize("data", [
    {},
    {"name": "Abhishek Mandhania", "company": "Moneymine Professional Services Pvt Ltd"},
    {"business_type": "Ophthalmologist / Eyes Specialist", "company": "Tbd"},
    {"next_presenter": ""},
])
def test_stacked_text_blocks_are_at_least_a_tenth_of_an_inch_apart(template, master, theme, data):
    deck = _deck(template, master(), data, theme)
    worst = _min_vertical_gap(deck.slides[0])
    assert worst is None or worst[0] >= MIN_GAP_IN - 1e-6, worst


def test_overlapping_lt20_slots_are_resolved_without_dropping_a_field():
    """Weekly name and category slots overlap by 0.215 in: the blocks move apart, every field stays."""
    deck = _deck("weekly_presentation", _weekly_master(), {}, _theme())
    texts = [b[0] for b in _blocks(deck.slides[0])]
    for expected in ("Chirag Parekh", "Real Estate Development", "Dream Buildcon", NEXT_PRESENTER):
        assert expected in texts


def test_text_that_cannot_stack_with_room_shrinks_instead_of_overlapping():
    """R&T LT20: the company slot abuts the stats; the stack must still keep its gaps and every character."""
    deck = _deck("referrals_testimonials", _rnt_master(), {"company": "Moneymine Professional Services Pvt Ltd"}, _theme())
    assert _shape(deck.slides[0], "Moneymine Professional Services Pvt Ltd")
    assert _min_vertical_gap(deck.slides[0])[0] >= MIN_GAP_IN - 1e-6


def test_well_separated_layouts_keep_their_boxes():
    """Spacing only acts where blocks are closer than the gap: separated slots keep their box and anchor."""
    master = _weekly_master(with_media=False)
    for slot in master["slots"]:
        if slot["name"] == "name":
            slot["bbox"].update(y=2.2, h=1.0)
        if slot["name"] == "business_type":
            slot["bbox"].update(y=3.4, h=0.9)
        if slot["name"] == "company":
            slot["bbox"].update(y=4.5, h=1.0)
        if slot["name"] == "next_presenter":
            slot["bbox"].update(y=5.7, h=0.8)
    deck = _deck("weekly_presentation", master, {"name": "Short Name", "company": "Short Co"}, None)
    shape = _shape(deck.slides[0], "Short Name")
    assert round(shape.top / Inches(1), 3) == 2.2 and round(shape.height / Inches(1), 3) == 1.0




def test_text_keeps_a_tenth_of_an_inch_clear_of_the_stat_beside_it():
    """A text slot that runs up to a neighbouring stat is narrowed to stop 0.10 in short of it (R&T)."""
    master = _rnt_master()
    for slot in master["slots"]:
        if slot["name"] == "company":
            slot["bbox"].update(x=1.0 + 4.104, y=4.62, w=4.0, h=0.9)       # right edge 9.104; the CEUs stat starts at 8.75
        if slot["name"] in ("referrals", "one_to_ones"):
            slot["bbox"].update(y=0.1, h=0.2)                               # move the other stats away
        if slot["name"] == "ceus":
            slot["bbox"].update(x=7.0, y=4.62, w=1.5, h=1.1)
    deck = _deck("referrals_testimonials", master, {"company": "Dream Buildcon Pvt Ltd Group"}, _theme())
    shape = _shape(deck.slides[0], "Dream Buildcon Pvt Ltd Group")
    assert shape.left / Inches(1) + shape.width / Inches(1) <= 7.0 - 0.10 + 1e-6
