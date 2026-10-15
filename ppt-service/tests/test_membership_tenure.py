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


def test_occupied_tenure_box_reports_collision_without_moving_design(tmp_path):
    """Known tenure must not disappear without a structured diagnostic."""
    prs = _render("weekly_presentation", _card(), tmp_path)
    slide = prs.slides[0]
    occupied = slide.shapes.add_textbox(Emu(4249383), Emu(5869075), Emu(1791375), Emu(731520))
    occupied.name = "occupied_fixture"
    occupied.text_frame.text = "Existing content"
    before = [(shape.name, shape.left, shape.top, shape.width, shape.height) for shape in slide.shapes]
    result = add_membership_tenure(slide, {"membership_tenure_text": "5 Years In BNI"},
                                  prs.slide_width, prs.slide_height)
    assert result is None
    assert slide._membership_tenure_diagnostics == [{
        'code': 'membership_tenure_collision', 'status': 'blocked',
        'severity': 'warning', 'target_bounds': [4249383, 5869075, 1791375, 731520],
        'collisions': [{'shape_id': occupied.shape_id, 'name': 'occupied_fixture',
                        'bounds': [4249383, 5869075, 1791375, 731520]}],
    }]
    assert _tenure_shapes(slide) == []
    assert [(shape.name, shape.left, shape.top, shape.width, shape.height) for shape in slide.shapes] == before


def test_existing_tenure_is_distinguished_from_foreign_collision(tmp_path):
    prs = _render('weekly_presentation', _card(membership_tenure_text='3 Years In BNI'), tmp_path)
    slide = prs.slides[0]
    add_membership_tenure(slide, {'membership_tenure_text': '3 Years In BNI'},
                          prs.slide_width, prs.slide_height)
    diagnostic = slide._membership_tenure_diagnostics[-1]
    assert diagnostic['code'] == 'membership_tenure_existing'
    assert diagnostic['status'] == 'already_present'
    assert diagnostic['severity'] == 'info'
    assert len(_tenure_shapes(slide)) == 1
    add_membership_tenure(slide, {'membership_tenure_text': '5 Years In BNI'},
                          prs.slide_width, prs.slide_height)
    assert slide._membership_tenure_diagnostics[-1]['status'] == 'existing_text_mismatch'
    assert slide._membership_tenure_diagnostics[-1]['severity'] == 'warning'


def test_caller_retains_diagnostics_for_presentation_and_buffer(tmp_path, monkeypatch):
    import slide_templates
    original = slide_templates.TEMPLATE_MAP['weekly_presentation']

    def occupied_builder(prs, data):
        slide = original(prs, data)
        box = slide.shapes.add_textbox(Emu(4249383), Emu(5869075), Emu(1791375), Emu(731520))
        box.name = 'foreign_collision'
        return slide

    monkeypatch.setitem(slide_templates.TEMPLATE_MAP, 'weekly_presentation', occupied_builder)
    configs = [{'template': 'weekly_presentation', '_origin_id': 'fixture',
                'data': _card(membership_tenure_text='5 Years In BNI')}]
    for output in [str(tmp_path / 'diagnostics.pptx'), None]:
        result = build_full_presentation(configs, output)
        diagnostic = result._generation_diagnostics[0]
        assert diagnostic['code'] == 'membership_tenure_collision'
        assert diagnostic['origin_id'] == 'fixture'
        assert diagnostic['template'] == 'weekly_presentation'
        assert diagnostic['slide_index'] == 0
        assert diagnostic['collisions'][0]['name'] == 'foreign_collision'


def test_weekly_and_rt_tenure_years_matrix_and_no_timer_overlap(tmp_path):
    """SC1 & SC2: tenure on Weekly and R&T member slides (1, 5, 10 years, none for under 1 year).

    Also verifies that the tenure box never overlaps the timer badge or other shapes.
    """
    cases = [
        ("1 Year In BNI", "1", " Year In BNI"),
        ("5 Years In BNI", "5", " Years In BNI"),
        ("10 Years In BNI", "10", " Years In BNI"),
        ("", None, None),
    ]

    for template in ("weekly_presentation", "referrals_testimonials"):
        for tenure_text, expected_number, expected_label in cases:
            card = _card(
                membership_tenure_text=tenure_text,
                show_timer=True,
                timer="30" if template == "weekly_presentation" else "15",
                referrals="2",
                one_to_ones="3",
                ceus="1",
            )
            prs = _render(template, card, tmp_path)
            slide = prs.slides[0]
            tenure_list = _tenure_shapes(slide)

            if expected_number is None:
                assert len(tenure_list) == 0, f"Expected no tenure shape for empty tenure on {template}"
            else:
                assert len(tenure_list) == 1, f"Expected 1 tenure shape for {tenure_text} on {template}"
                tenure_box = tenure_list[0]
                runs = tenure_box.text_frame.paragraphs[0].runs
                assert [run.text for run in runs] == [expected_number, expected_label]

                # Geometry check: ensure no overlap with timer or other shapes
                t_left = int(tenure_box.left)
                t_top = int(tenure_box.top)
                t_right = t_left + int(tenure_box.width)
                t_bottom = t_top + int(tenure_box.height)

                slide_area = int(prs.slide_width) * int(prs.slide_height)

                for shape in slide.shapes:
                    if shape == tenure_box:
                        continue
                    if shape.left is None or shape.top is None or shape.width is None or shape.height is None:
                        continue
                    # Skip background shapes (covering >50% of slide)
                    if int(shape.width) * int(shape.height) >= slide_area * 0.5:
                        continue

                    s_left = int(shape.left)
                    s_top = int(shape.top)
                    s_right = s_left + int(shape.width)
                    s_bottom = s_top + int(shape.height)

                    # Intersecting rectangle check: overlap exists if both X and Y ranges overlap
                    overlaps = (t_left < s_right and t_right > s_left and t_top < s_bottom and t_bottom > s_top)
                    assert not overlaps, (
                        f"Tenure shape overlaps shape '{shape.name}' on {template}: "
                        f"tenure=({t_left}, {t_top}, {t_right}, {t_bottom}) vs "
                        f"shape=({s_left}, {s_top}, {s_right}, {s_bottom})"
                    )

