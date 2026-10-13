"""Membership tenure ("N Years In BNI") line on Weekly and R&T member cards."""
import os
import sys

from pptx import Presentation
from pptx.util import Emu

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from membership_tenure import (  # noqa: E402
    TENURE_SHAPE_NAME, add_membership_tenure, membership_tenure_parts,
)
from slide_templates import build_full_presentation  # noqa: E402


def _card(**extra):
    card = {"name": "Synthetic Person", "business_type": "Fixture Category",
            "company": "Fixture Company", "photo": "", "next_presenter": "Next Person"}
    card.update(extra)
    return card


def _tenure_shapes(slide):
    return [shape for shape in slide.shapes if shape.name == TENURE_SHAPE_NAME]


def _render(template, card, tmp_path):
    out = tmp_path / "deck.pptx"
    build_full_presentation([{"template": template, "data": card, "_origin_id": "fixture"}], str(out))
    return Presentation(str(out))


def test_weekly_card_shows_text_with_preview_geometry_and_style(tmp_path):
    prs = _render("weekly_presentation", _card(membership_tenure_text="8 Years In BNI"), tmp_path)
    shapes = _tenure_shapes(prs.slides[0])
    assert len(shapes) == 1
    shape = shapes[0]
    assert (shape.left, shape.top, shape.width, shape.height) == (
        Emu(4249383), Emu(5869075), Emu(1791375), Emu(731520))
    runs = shape.text_frame.paragraphs[0].runs
    assert [run.text for run in runs] == ["8", " Years In BNI"]
    assert runs[0].font.bold and runs[0].font.size.pt == 48
    assert str(runs[0].font.color.rgb) == "C8102E"
    assert runs[1].font.size.pt == 20 and str(runs[1].font.color.rgb) == "5D6268"


def test_referrals_card_uses_singular_label_for_one_year(tmp_path):
    prs = _render("referrals_testimonials", _card(membership_tenure_text="1 Year In BNI",
                                                 referrals="0", one_to_ones="1", ceus="0"), tmp_path)
    shapes = _tenure_shapes(prs.slides[0])
    assert len(shapes) == 1
    assert shapes[0].text_frame.text == "1 Year In BNI"


def test_cards_without_text_render_exactly_as_before(tmp_path):
    for card in (_card(), _card(membership_tenure_text=""), _card(membership_tenure_text="   ")):
        prs = _render("weekly_presentation", card, tmp_path)
        assert _tenure_shapes(prs.slides[0]) == []


def test_power_slot_and_fff_units_never_get_the_line():
    assert membership_tenure_parts({"__unit": "power_slot", "membership_tenure_text": "5 Years In BNI"}) is None
    assert membership_tenure_parts({"__unit": "fff", "membership_tenure_text": "5 Years In BNI"}) is None


def test_non_standard_text_is_drawn_whole_in_label_style():
    assert membership_tenure_parts({"membership_tenure_text": "10  Years   In BNI"}) == ("10", " Years In BNI")
    assert membership_tenure_parts({"membership_tenure_text": "Founding Member"}) == ("", "Founding Member")
    assert membership_tenure_parts({"membership_tenure_text": 7}) is None


def test_never_duplicates_an_existing_tenure_shape(tmp_path):
    prs = _render("weekly_presentation", _card(membership_tenure_text="3 Years In BNI"), tmp_path)
    slide = prs.slides[0]
    assert len(_tenure_shapes(slide)) == 1
    assert add_membership_tenure(slide, {"membership_tenure_text": "3 Years In BNI"},
                                 prs.slide_width, prs.slide_height) is None
    assert len(_tenure_shapes(slide)) == 1
