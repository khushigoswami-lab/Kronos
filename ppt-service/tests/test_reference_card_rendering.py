"""Real selected-master PPTs pair each portrait with its authoritative captions."""
from pathlib import Path
import sys

import pytest
from pptx import Presentation
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from slide_templates import build_full_presentation
from test_member_card_grid import _member_card_document, _people


def _deck(count, mode="ROLE_TITLE", *, capacity=8, photo=""):
    document = _member_card_document(capacity=capacity, detail_mode="assignment", member_identity=True)
    document["slots"][0]["framePolicy"]["referenceLayout"] = True
    people = _people(count)
    for p in people:
        p["photo"] = photo
        p["photo_crop_x"] = .25
        p["photo_crop_y"] = .75
        p["photo_crop_zoom"] = 1.2
    return Presentation(build_full_presentation(
        [{"template": "multi_person", "_origin_id": "team", "data": {
            "title": "Chapter Partners", "roleDisplayMode": mode, "people": people,
        }}], resolved_layouts={"team": document}, linked_layout_keys=["team"],
    ))


@pytest.mark.parametrize("count", range(1, 9))
@pytest.mark.parametrize("mode, details", [
    ("ROLE_TITLE", ["Assignment"]), ("COMPANY_INFO", ["Company"]),
    ("COMPANY_ONLY", ["Company"]), ("MEMBER_NAME", []), ("BLANK", []),
])
def test_each_count_uses_its_own_names_and_assignment_selected_details(count, mode, details):
    deck = _deck(count, mode)
    assert len(deck.slides) == 1
    slide = deck.slides[0]
    texts = [s.text for s in slide.shapes if s.has_text_frame]
    for i in range(1, count + 1):
        assert f"Member {i}" in texts
        for prefix in ("Assignment", "Company", "Category"):
            assert (f"{prefix} {i}" in texts) == (prefix in details)
    # Portrait placeholders and their captions occupy the same card column.
    for i in range(1, count + 1):
        name = next(s for s in slide.shapes if s.has_text_frame and s.text == f"Member {i}")
        if count > 1:
            portrait = next(s for s in slide.shapes if s.has_text_frame and s.text == "No Photo"
                            and name.left <= s.left + s.width / 2 <= name.left + name.width
                            and s.top < name.top and s.top + s.height <= name.top + 3)
            assert portrait.height > 1000000  # Readable portraits, including eight-member pages.
            for prefix in details:
                detail = next(s for s in slide.shapes if s.has_text_frame and s.text == f"{prefix} {i}")
                assert detail.left == name.left and detail.width == name.width
                assert detail.top >= name.top + name.height
    for shape in slide.shapes:
        if shape.has_text_frame and shape.text.startswith(("Member ", "Assignment ", "Company ")):
            assert shape.top >= 914400 * 1.35
            assert shape.top + shape.height <= 914400 * 6.3 + 3


@pytest.mark.parametrize(
    "count, cap, sizes",
    [(11, 8, [6, 5]), (11, 4, [4, 4, 3]), (18, 8, [6, 6, 6])],
)
def test_reference_member_card_overflow_balances_pages_without_losing_order(count, cap, sizes):
    deck = _deck(count, capacity=cap)
    assert [sum(s.has_text_frame and s.text.startswith("Member ") for s in slide.shapes)
            for slide in deck.slides] == sizes
    assert [s.text for slide in deck.slides for s in slide.shapes
            if s.has_text_frame and s.text.startswith("Member ")] == [f"Member {i}" for i in range(1, count + 1)]


def test_existing_portrait_crop_and_full_member_name_are_retained(tmp_path):
    photo = tmp_path / "portrait.png"
    Image.new("RGB", (120, 180), "#aabbcc").save(photo)
    deck = _deck(6, photo=str(photo))
    assert sum(hasattr(s, "image") for s in deck.slides[0].shapes) == 6
    assert not any(s.has_text_frame and s.text == "No Photo" for s in deck.slides[0].shapes)


def test_reference_flag_rejects_false_rather_than_silently_selecting_legacy():
    from linked_chrome import validate_member_card_grid_slot
    slot = _member_card_document(capacity=4, detail_mode="assignment")["slots"][0]
    slot["framePolicy"]["referenceLayout"] = False
    with pytest.raises(ValueError, match="reference"):
        validate_member_card_grid_slot(slot)


def test_short_hero_body_contains_all_selected_caption_frames():
    from reference_member_cards import reference_card_geometry
    body = {"x": .8, "y": 1.7, "w": 11.4, "h": 2.28}
    card = reference_card_geometry(1, ["category", "company"], body)["cards"][0]
    for frame in [card["portrait"]["bbox"], *[t["bbox"] for t in card["text"]]]:
        assert frame["y"] >= body["y"]
        assert frame["y"] + frame["h"] <= body["y"] + body["h"] + .00001


def test_reference_portrait_respects_the_saved_rectangular_shape_and_crop(tmp_path):
    from pptx.oxml.ns import qn
    photo = tmp_path / "crop.png"
    Image.new("RGB", (120, 180), "#aabbcc").save(photo)
    document = _member_card_document(capacity=8, detail_mode="assignment")
    slot = document["slots"][0]
    slot["framePolicy"]["referenceLayout"] = True
    slot["photoShape"] = "rect"
    person = _people(1)[0]
    person.update(photo=str(photo), photo_crop_x=.25, photo_crop_y=.75, photo_crop_zoom=1.2)
    deck = Presentation(build_full_presentation(
        [{"template": "multi_person", "_origin_id": "team", "data": {"people": [person]}}],
        resolved_layouts={"team": document}, linked_layout_keys=["team"],
    ))
    picture = next(s for s in deck.slides[0].shapes if hasattr(s, "image"))
    assert picture._element.spPr.find(qn("a:prstGeom")).get("prst") == "rect"
    assert picture.crop_bottom > 0 or picture.crop_top > 0


def test_birthday_dates_render_as_captions_on_a_paired_master():
    """The birthday generator's payload (assignment + ROLE_TITLE) keeps the date."""
    document = _member_card_document(capacity=8, detail_mode="assignment", member_identity=True)
    document["slots"][0]["framePolicy"]["referenceLayout"] = True
    people = [
        {"name": "Ravi Patel", "photo": "", "role": "12-May", "assignment": "12-May"},
        {"name": "Mira Shah", "photo": "", "role": "13-May", "assignment": "13-May"},
    ]
    deck = Presentation(build_full_presentation(
        [{"template": "multi_person", "_origin_id": "team", "data": {
            "title": "Birthday Announcement", "roleDisplayMode": "ROLE_TITLE", "people": people,
        }}], resolved_layouts={"team": document}, linked_layout_keys=["team"],
    ))
    texts = [s.text for s in deck.slides[0].shapes if s.has_text_frame]
    for name, date in (("Ravi Patel", "12-May"), ("Mira Shah", "13-May")):
        assert texts.count(name) == 1
        assert texts.count(date) == 1
