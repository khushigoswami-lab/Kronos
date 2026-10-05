"""R6: every non-Weekly/non-Champions people builder shares the LT20 person grid.

The regression this prevents is a builder silently retaining its own card
coordinates or caption scale after another family has moved to the common
LT20 layout.  It uses real PPTX shapes and the rect-mode build context rather
than mocking either the grid or the builders.
"""
from __future__ import annotations

import sys
from pathlib import Path

import pytest
from pptx import Presentation

PPT_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))

from reference_member_cards import reference_card_geometry  # noqa: E402
from templates_person import (  # noqa: E402
    build_multi_person_slide,
    build_presenter_card_slide,
    build_side_by_side_slide,
    build_single_person_slide,
)
from templates_sponsor_card import build_sponsor_card_slide  # noqa: E402
from templates_content import build_sponsor_slide  # noqa: E402
from theme import THEME_PATH  # noqa: E402
from theme_runtime import theme_build_context  # noqa: E402


EMU_PER_INCH = 914400
LT20_BBOX = {"x": 0.667, "y": 2.15, "w": 10.9, "h": 4.15}
RECT_THEME = {
    "id": "r6",
    "name": "R6",
    "chromeMode": "BASE_LAYOUT",
    "photoShape": "rect",
    "fontFamily": "Arial",
}


def _presentation():
    return Presentation(THEME_PATH)


def _boxes_in_inches(slide, text):
    return sorted(
        (
            round(shape.left / EMU_PER_INCH, 3),
            round(shape.top / EMU_PER_INCH, 3),
            round(shape.width / EMU_PER_INCH, 3),
            round(shape.height / EMU_PER_INCH, 3),
        )
        for shape in slide.shapes
        if shape.has_text_frame and shape.text_frame.text == text
    )


def _expected_photo_boxes(count, fields):
    return sorted(
        (
            round(card["portrait"]["bbox"]["x"], 3),
            round(card["portrait"]["bbox"]["y"], 3),
            round(card["portrait"]["bbox"]["w"], 3),
            round(card["portrait"]["bbox"]["h"], 3),
        )
        for card in reference_card_geometry(count, fields, LT20_BBOX, style="lt20")["cards"]
    )


def _expected_caption_boxes(count, fields, field):
    return [
        (
            round(caption["bbox"]["x"], 3),
            round(caption["bbox"]["y"], 3),
            round(caption["bbox"]["w"], 3),
            round(caption["bbox"]["h"], 3),
        )
        for card in reference_card_geometry(count, fields, LT20_BBOX, style="lt20")["cards"]
        for caption in card["text"]
        if caption["field"] == field
    ]


def _no_photo_boxes(slide):
    return _boxes_in_inches(slide, "No Photo")


def _person(index):
    return {
        "name": f"Member {index}",
        "role": f"Role {index}",
        "category": f"Category {index}",
        "company": f"Company {index}",
        "photo": "",
    }


def _assert_text(slide, *values):
    rendered = "\n".join(
        shape.text_frame.text for shape in slide.shapes if shape.has_text_frame
    )
    for value in values:
        assert value in rendered


def _text_shape(slide, value):
    return next(
        shape for shape in slide.shapes
        if shape.has_text_frame and shape.text_frame.text == value
    )


@pytest.mark.parametrize("builder", [
    "single_person",
    "presenter_card",
    "side_by_side",
    "sponsor_card",
    "content_sponsor",
])
def test_r6_single_member_families_share_the_lt20_hero_photo_box(builder):
    """Changing a builder-specific hero coordinate must fail this test."""
    prs = _presentation()
    person = _person(1)
    with theme_build_context(RECT_THEME):
        if builder == "single_person":
            build_single_person_slide(prs, {"title": "Leadership", **person})
        elif builder == "presenter_card":
            build_presenter_card_slide(prs, {"title": "Feature Presentation", **person})
        elif builder == "side_by_side":
            build_side_by_side_slide(prs, {"title": "Leadership", "name": person["name"],
                                            "subtitle": person["role"], "photo": ""})
        elif builder == "sponsor_card":
            build_sponsor_card_slide(prs, {"title": "Gold Sponsor", "name": person["name"],
                                            "subtitle": person["role"], "photo": ""})
        else:
            build_sponsor_slide(prs, {"title": "Title Sponsor", "sponsor_name": person["name"],
                                       "company_name": person["company"], "photo": ""})

    slide = prs.slides[0]
    assert _no_photo_boxes(slide) == _expected_photo_boxes(1, ["category", "company"])
    assert _boxes_in_inches(slide, person["name"]) == _expected_caption_boxes(1, ["category", "company"], "name")
    _assert_text(slide, person["name"])


@pytest.mark.parametrize("count", [1, 2, 4, 8])
def test_r6_multi_person_uses_the_standard_photo_boxes_and_uniform_caption_sizes(count):
    """Changing count-specific positions or one member's scale must fail."""
    prs = _presentation()
    people = [_person(index) for index in range(1, count + 1)]
    with theme_build_context(RECT_THEME):
        build_multi_person_slide(prs, {
            "title": "Training",
            "roleDisplayMode": "ROLE_TITLE",
            "people": people,
        })

    slide = prs.slides[0]
    assert _no_photo_boxes(slide) == _expected_photo_boxes(count, ["role"])
    assert [
        _boxes_in_inches(slide, f"Member {index}")[0]
        for index in range(1, count + 1)
    ] == _expected_caption_boxes(count, ["role"], "name")
    assert [
        _boxes_in_inches(slide, f"Role {index}")[0]
        for index in range(1, count + 1)
    ] == _expected_caption_boxes(count, ["role"], "role")
    name_sizes = {
        _text_shape(slide, f"Member {index}").text_frame.paragraphs[0].font.size.pt
        for index in range(1, count + 1)
    }
    assert len(name_sizes) == 1
    _assert_text(slide, *(person["name"] for person in people), *(person["role"] for person in people))


@pytest.mark.parametrize("count", [2, 4, 8])
def test_r6_multi_person_names_and_details_use_the_standard_lt20_sizes(count):
    """The packet fixes normal-card captions at 16pt / 12pt in rect mode."""
    prs = _presentation()
    people = [_person(index) for index in range(1, count + 1)]
    with theme_build_context(RECT_THEME):
        build_multi_person_slide(prs, {"title": "Event", "people": people})

    slide = prs.slides[0]
    assert {
        _text_shape(slide, f"Member {index}").text_frame.paragraphs[0].font.size.pt
        for index in range(1, count + 1)
    } == {16}
    assert {
        _text_shape(slide, f"Role {index}").text_frame.paragraphs[0].font.size.pt
        for index in range(1, count + 1)
    } == {12}


def test_r6_long_captions_keep_the_full_value_and_use_one_uniform_size_per_role():
    """Removing measured fit or truncating one card must fail this test."""
    people = [_person(index) for index in range(1, 5)]
    people[2]["name"] = "Chandrasekhar Venkataraghavan Subramaniam"
    people[3]["role"] = "Extraordinarily Long Membership Committee Assignment"
    prs = _presentation()
    with theme_build_context(RECT_THEME):
        build_multi_person_slide(prs, {"title": "Training", "people": people})

    slide = prs.slides[0]
    for person in people:
        for value in (person["name"], person["role"]):
            shape = _text_shape(slide, value)
            assert shape.text_frame.text == value
            assert "..." not in value and "…" not in value
    assert len({
        _text_shape(slide, person["name"]).text_frame.paragraphs[0].font.size.pt
        for person in people
    }) == 1
    assert len({
        _text_shape(slide, person["role"]).text_frame.paragraphs[0].font.size.pt
        for person in people
    }) == 1


def test_r6_caption_groups_keep_the_required_tenth_inch_clearance():
    """Moving a caption group into another member's text block must fail."""
    prs = _presentation()
    people = [_person(index) for index in range(1, 9)]
    with theme_build_context(RECT_THEME):
        build_multi_person_slide(prs, {"title": "Training", "people": people})

    blocks = []
    for index in range(1, 9):
        name = _boxes_in_inches(prs.slides[0], f"Member {index}")[0]
        role = _boxes_in_inches(prs.slides[0], f"Role {index}")[0]
        blocks.append((
            min(name[0], role[0]), min(name[1], role[1]),
            max(name[0] + name[2], role[0] + role[2]),
            max(name[1] + name[3], role[1] + role[3]),
        ))
    for left_index, left in enumerate(blocks):
        for right in blocks[left_index + 1:]:
            horizontal_overlap = min(left[2], right[2]) - max(left[0], right[0])
            vertical_overlap = min(left[3], right[3]) - max(left[1], right[1])
            if horizontal_overlap > 0:
                assert abs(right[1] - left[3]) >= 0.10
            if vertical_overlap > 0:
                assert abs(right[0] - left[2]) >= 0.10


def test_r6_rect_mode_pages_nine_people_with_at_most_eight_on_a_page():
    """The standard layout never emits a ninth person on an R6 rect-mode page."""
    prs = _presentation()
    with theme_build_context(RECT_THEME):
        build_multi_person_slide(prs, {"title": "Training", "people": [_person(index) for index in range(1, 10)]})
    assert len(prs.slides) == 2
    assert len(_no_photo_boxes(prs.slides[0])) == 5
    assert len(_no_photo_boxes(prs.slides[1])) == 4
