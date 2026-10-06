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

from reference_member_cards import lt20_line_height, reference_card_geometry  # noqa: E402
from standard_people import render_standard_people_slide  # noqa: E402
from templates_person import (  # noqa: E402
    build_multi_person_slide,
    build_presenter_card_slide,
    build_side_by_side_slide,
    build_single_person_slide,
)
from templates_sponsor_card import build_sponsor_card_slide  # noqa: E402
from templates_content import build_sponsor_slide  # noqa: E402
from templates_weekly import _member_width_in, _wrapped_line_count  # noqa: E402
from slide_templates import build_full_presentation  # noqa: E402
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


def _assert_boxes_close(actual, expected):
    """Compare pure-inch grid geometry to PowerPoint's integer-EMU boxes."""
    assert len(actual) == len(expected)
    for actual_box, expected_box in zip(actual, expected):
        assert actual_box == pytest.approx(expected_box, abs=0.002)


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


def _standard_slide(count, detail_fields):
    """Render the common engine with semantic role/category and company data."""
    people = [
        {
            "name": f"Member {index}",
            "detail": f"Role {index}",
            "company": f"Company {index}",
            "photo": "",
        }
        for index in range(1, count + 1)
    ]
    prs = _presentation()
    with theme_build_context(RECT_THEME):
        render_standard_people_slide(
            prs,
            title="People",
            people=people,
            detail_fields=detail_fields,
        )
    return prs.slides[0]


def _font_sizes(slide, values):
    return [
        _text_shape(slide, value).text_frame.paragraphs[0].font.size.pt
        for value in values
    ]


def _selected_single_person_master():
    return {
        "templateKey": "single_person",
        "background": {"type": "color", "value": "#FFFFFF"},
        "meta": {"sourceStaticMode": "overlay"},
        "slots": [
            {"name": "title", "kind": "title", "bbox": {"x": .4, "y": .2, "w": 12.4, "h": .75}},
            {"name": "photo", "kind": "photo_grid", "bbox": {"x": .7, "y": 1.45, "w": 3.6, "h": 4.4}},
            {"name": "name", "kind": "names", "bbox": {"x": 4.55, "y": 1.5, "w": 4.15, "h": .8}},
            {"name": "role", "kind": "body", "bbox": {"x": 4.55, "y": 2.45, "w": 4.15, "h": .7}},
            {"name": "company", "kind": "body", "bbox": {"x": 4.55, "y": 3.3, "w": 4.15, "h": .75}},
        ],
        "elements": [],
    }


def test_r6_rect_selected_person_master_cannot_override_standard_hero_slots():
    """A selected legacy master must not move rect-mode people after R6 builds them."""
    deck = Presentation(build_full_presentation(
        [{"template": "single_person", "_origin_id": "selected-person", "data": {
            "title": "President Announcement", "name": "Member 1", "role": "Role 1", "photo": "",
        }}],
        resolved_layouts={"selected-person": _selected_single_person_master()},
        linked_layout_keys=["selected-person"], chapter_theme=RECT_THEME,
    ))
    slide = deck.slides[0]
    assert _boxes_in_inches(slide, "Member 1") == _expected_caption_boxes(1, ["detail", "company"], "name")
    assert _boxes_in_inches(slide, "Role 1") == _expected_caption_boxes(1, ["detail", "company"], "detail")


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
def test_r6_semantic_detail_slots_keep_same_count_geometry_across_field_families(count):
    """Omitting role/category must not move company or resize same-count cards."""
    detail_only = _standard_slide(count, ["detail"])
    company_only = _standard_slide(count, ["company"])
    both = _standard_slide(count, ["detail", "company"])

    assert _no_photo_boxes(detail_only) == _no_photo_boxes(company_only) == _no_photo_boxes(both)
    assert [
        _boxes_in_inches(detail_only, f"Member {index}")[0]
        for index in range(1, count + 1)
    ] == [
        _boxes_in_inches(company_only, f"Member {index}")[0]
        for index in range(1, count + 1)
    ] == [
        _boxes_in_inches(both, f"Member {index}")[0]
        for index in range(1, count + 1)
    ]
    assert [
        _boxes_in_inches(detail_only, f"Role {index}")[0]
        for index in range(1, count + 1)
    ] == [
        _boxes_in_inches(both, f"Role {index}")[0]
        for index in range(1, count + 1)
    ]
    assert [
        _boxes_in_inches(company_only, f"Company {index}")[0]
        for index in range(1, count + 1)
    ] == [
        _boxes_in_inches(both, f"Company {index}")[0]
        for index in range(1, count + 1)
    ]
    assert _font_sizes(detail_only, [f"Member {index}" for index in range(1, count + 1)]) == _font_sizes(
        company_only, [f"Member {index}" for index in range(1, count + 1)]
    ) == _font_sizes(both, [f"Member {index}" for index in range(1, count + 1)])


def test_r6_company_only_sponsor_uses_the_reserved_company_hero_slot():
    """A sponsor company belongs in the company slot, not the preceding detail slot."""
    person = _person(1)
    company_only = _presentation()
    person_with_both = _presentation()
    with theme_build_context(RECT_THEME):
        build_sponsor_slide(company_only, {
            "title": "Title Sponsor", "sponsor_name": person["name"],
            "company_name": person["company"], "photo": "",
        })
        build_single_person_slide(person_with_both, {
            "title": "Leadership", **person,
        })

    assert _boxes_in_inches(company_only.slides[0], person["company"]) == _boxes_in_inches(
        person_with_both.slides[0], person["company"]
    )


@pytest.mark.parametrize("detail_fields", [["detail", "company"]])
def test_r6_every_two_detail_hero_family_keeps_tenth_inch_clearance(detail_fields):
    """Adjacent hero detail boxes require at least 0.10in clearance."""
    slide = _standard_slide(1, detail_fields)
    first = _boxes_in_inches(slide, "Role 1")[0]
    second = _boxes_in_inches(slide, "Company 1")[0]
    assert second[1] - (first[1] + first[3]) >= 0.10


def test_r6_long_hero_detail_uses_measured_one_line_fit_without_truncation():
    """Hero captions shrink to their measured width rather than relying on text rereads."""
    company = "International Strategic Partnerships and Business Development"
    prs = _presentation()
    with theme_build_context(RECT_THEME):
        render_standard_people_slide(
            prs,
            title="People",
            people=[{"name": "Member 1", "detail": "Role 1", "company": company, "photo": ""}],
            detail_fields=["detail", "company"],
        )

    shape = _text_shape(prs.slides[0], company)
    size = shape.text_frame.paragraphs[0].font.size.pt
    assert shape.text_frame.text == company
    assert _member_width_in(company, size, "Arial", False) <= shape.width / EMU_PER_INCH


def test_r6_long_normal_detail_shrinks_in_one_reserved_caption_line():
    """Option A keeps one fixed caption row and retains every character."""
    detail = "Strategic Partnerships and Business Development Coordinator"
    people = [
        {"name": f"Member {index}", "detail": detail if index == 1 else f"Role {index}", "photo": ""}
        for index in range(1, 5)
    ]
    prs = _presentation()
    with theme_build_context(RECT_THEME):
        render_standard_people_slide(
            prs,
            title="People",
            people=people,
            detail_fields=["detail"],
        )

    shape = _text_shape(prs.slides[0], detail)
    size = shape.text_frame.paragraphs[0].font.size.pt
    width = shape.width / EMU_PER_INCH
    assert shape.text_frame.text == detail
    assert shape.height / EMU_PER_INCH == pytest.approx(lt20_line_height(12), abs=0.002)
    assert size >= 8


def test_r6_fixed_caption_box_keeps_the_12pt_row_height():
    """Content fitting must not change a card's reserved caption geometry."""
    detail = "Extraordinarily Long Membership Committee Assignment " * 4
    people = [
        {"name": f"Member {index}", "detail": detail if index == 1 else f"Role {index}",
         "company": f"Company {index}", "photo": ""}
        for index in range(1, 6)
    ]
    prs = _presentation()
    with theme_build_context(RECT_THEME):
        render_standard_people_slide(
            prs, title="People", people=people, detail_fields=["detail", "company"],
        )

    shape = _text_shape(prs.slides[0], detail)
    size = shape.text_frame.paragraphs[0].font.size.pt
    assert size == 8
    assert shape.height / EMU_PER_INCH == pytest.approx(lt20_line_height(12), abs=0.002)


@pytest.mark.parametrize("count", range(2, 9))
def test_r6_three_caption_two_line_fallback_keeps_the_p11_photo_floor(count):
    """Fitted fallback captions must not shrink n=2..8 portraits below P1.1."""
    long_name = "Chandrasekhar Venkataraghavan Subramaniam Iyer " * 4
    people = [
        {"name": long_name if index == 1 else f"Member {index}", "detail": f"Role {index}",
         "company": f"Company {index}", "photo": ""}
        for index in range(1, count + 1)
    ]
    floors = {
        2: (3.270, 3.633),
        # Counts 3 and 8 are limited by the measured LT20 footer band:
        # y=6.18in at the grid's right edge, less the required 0.10in gap.
        3: (2.750, 3.055),
        4: (2.590, 2.878),
        5: (1.357, 1.508), 6: (1.357, 1.508), 7: (1.357, 1.508),
        8: (0.750, 0.833),
    }
    prs = _presentation()
    with theme_build_context(RECT_THEME):
        render_standard_people_slide(
            prs, title="People", people=people, detail_fields=["detail", "company"],
        )

    photos = _no_photo_boxes(prs.slides[0])
    floor_w, floor_h = floors[count]
    assert len(photos) == count
    assert all(photo[2] >= floor_w and photo[3] >= floor_h for photo in photos)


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
    _assert_boxes_close(_no_photo_boxes(slide), _expected_photo_boxes(count, ["detail", "company"]))
    assert [
        _boxes_in_inches(slide, f"Member {index}")[0]
        for index in range(1, count + 1)
    ] == _expected_caption_boxes(count, ["detail", "company"], "name")
    assert [
        _boxes_in_inches(slide, f"Role {index}")[0]
        for index in range(1, count + 1)
    ] == _expected_caption_boxes(count, ["detail", "company"], "detail")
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


def test_r6_rect_mode_spreads_eighteen_green_smiley_members_evenly_and_in_order():
    """The 8-card Green Smiley grid keeps three pages but renders 6 + 6 + 6."""
    prs = _presentation()
    people = [_person(index) for index in range(1, 19)]
    with theme_build_context(RECT_THEME):
        build_multi_person_slide(prs, {"title": "Green Smiley Members", "people": people})

    assert len(prs.slides) == 3
    for page_index, slide in enumerate(prs.slides):
        start = page_index * 6 + 1
        expected_names = [f"Member {index}" for index in range(start, start + 6)]
        actual_names = [
            shape.text_frame.text
            for shape in slide.shapes
            if shape.has_text_frame and shape.text_frame.text in expected_names
        ]
        assert actual_names == expected_names
