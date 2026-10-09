"""Atomic member-card grid contract tests.

A selected `multi_person` master can opt into this path with one
`member_card_grid` slot.  Legacy `photos`/`names` layouts deliberately retain
existing rendering and composition behavior.
"""
from pathlib import Path
import sys

from pptx import Presentation

PPT_SERVICE = Path(__file__).resolve().parents[1]
if str(PPT_SERVICE) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE))

from slide_templates import build_full_presentation


def _member_card_frame_policy(detail_mode: str, capacity: int, *, member_identity: bool = False):
    """A serialized member_card_grid.v1 internal policy.

    The renderer must use these relative frames directly.  They deliberately
    differ from the old renderer's inferred vertical-stack formula so this
    fixture proves the master, rather than renderer heuristics, owns caption
    placement.
    """
    policy = {
        "version": "member_card_grid.v1",
        "coordinateSpace": "card_fraction",
        "detailMode": detail_mode,
        "capacity": capacity,
        **({"contentProfile": "member_identity"} if member_identity else {}),
        "portrait": {"frame": {"x": .05, "y": .10, "w": .32, "h": .70}, "crop": "cover"},
        "name": {
            "field": "name",
            "frame": {"x": .43, "y": .12, "w": .50, "h": .20},
            "fit": {
                "maxLines": 2, "preferredFontSizePt": 14, "minFontSizePt": 9,
                "overflow": "shrink_then_clamp", "horizontalAlign": "left", "verticalAlign": "middle",
            },
        },
    }
    if detail_mode != "name_only":
        policy["primaryDetail"] = {
            "field": "category" if member_identity else detail_mode,
            "frame": {"x": .43, "y": .40, "w": .50, "h": .24},
            "fit": {
                "maxLines": 2, "preferredFontSizePt": 12, "minFontSizePt": 8,
                "overflow": "shrink_then_clamp", "horizontalAlign": "left", "verticalAlign": "top",
            },
        }
    if detail_mode == "assignment":
        policy["secondaryDetail"] = {
            "field": "company",
            "frame": {"x": .43, "y": .70, "w": .50, "h": .18},
            "fit": {
                "maxLines": 1, "preferredFontSizePt": 11, "minFontSizePt": 8,
                "overflow": "shrink_then_clamp", "horizontalAlign": "left", "verticalAlign": "top",
            },
        }
    return policy


def _member_card_document(*, capacity: int, detail_mode: str, member_identity: bool = False):
    return {
        "templateKey": "multi_person",
        "background": {"type": "color", "value": "#FFFFFF"},
        "meta": {"sourceStaticMode": "replace"},
        "slots": [
            {
                "name": "member_cards",
                "kind": "member_card_grid",
                "bbox": {"x": 0.66665, "y": 1.35, "w": 11.9997, "h": 4.95},
                "capacity": capacity,
                "detailMode": detail_mode,
                "framePolicy": _member_card_frame_policy(
                    detail_mode, capacity, member_identity=member_identity
                ),
            }
        ],
        "elements": [],
    }


def _people(count: int):
    return [
        {
            "name": f"Member {index}",
            "assignment": f"Assignment {index}",
            "company": f"Company {index}",
            "category": f"Category {index}",
            "photo": "",
        }
        for index in range(1, count + 1)
    ]


def _texts(slide):
    return [shape.text_frame.text for shape in slide.shapes if shape.has_text_frame]


def test_selected_assignment_grid_balances_five_members_across_two_pages():
    output = build_full_presentation(
        [{
            "template": "multi_person",
            "_origin_id": "assignment-grid",
            "data": {"title": "Membership Team", "people": _people(5)},
        }],
        resolved_layouts={"assignment-grid": _member_card_document(
            capacity=4, detail_mode="assignment", member_identity=True
        )},
        linked_layout_keys=["assignment-grid"],
    )

    deck = Presentation(output)
    assert len(deck.slides) == 2
    assert [text for text in _texts(deck.slides[0]) if text.startswith("Member ")] == [
        "Member 1", "Member 2", "Member 3"
    ]
    assert [text for text in _texts(deck.slides[1]) if text.startswith("Member ")] == ["Member 4", "Member 5"]


def test_member_identity_grid_renders_category_and_company_without_assignment():
    output = build_full_presentation(
        [{
            "template": "multi_person",
            "_origin_id": "member-identity-grid",
            "data": {"title": "Membership Team", "people": _people(1)},
        }],
        resolved_layouts={"member-identity-grid": _member_card_document(
            capacity=4, detail_mode="assignment", member_identity=True
        )},
        linked_layout_keys=["member-identity-grid"],
    )

    texts = _texts(Presentation(output).slides[0])
    assert "Member 1" in texts
    assert "Category 1" in texts
    assert "Company 1" in texts
    assert "Assignment 1" not in texts


def test_legacy_unmarked_assignment_card_renders_assignment_and_company():
    output = build_full_presentation(
        [{
            "template": "multi_person",
            "_origin_id": "legacy-assignment-hero",
            "data": {"title": "Membership Team", "people": _people(1)},
        }],
        resolved_layouts={"legacy-assignment-hero": _member_card_document(
            capacity=1, detail_mode="assignment"
        )},
        linked_layout_keys=["legacy-assignment-hero"],
    )

    texts = _texts(Presentation(output).slides[0])
    assert "Member 1" in texts
    assert "Assignment 1" in texts
    assert "Company 1" in texts
    assert "Category 1" not in texts

import pytest
from linked_bindings import get_bindings


@pytest.mark.parametrize(
    "capacity, detail_mode, count, expected_sizes, expected_detail",
    [
        (6, "company", 7, [4, 3], "Company 7"),
        (8, "name_only", 9, [5, 4], None),
        (6, "category", 7, [4, 3], "Category 7"),
        (8, "name_only", 18, [6, 6, 6], None),
    ],
)
def test_member_card_grid_uses_its_selected_capacity_and_detail_mode(
    capacity, detail_mode, count, expected_sizes, expected_detail
):
    output = build_full_presentation(
        [{
            "template": "multi_person",
            "_origin_id": f"cards-{capacity}-{detail_mode}",
            "data": {"title": "Selected cards", "people": _people(count)},
        }],
        resolved_layouts={f"cards-{capacity}-{detail_mode}": _member_card_document(
            capacity=capacity, detail_mode=detail_mode
        )},
        linked_layout_keys=[f"cards-{capacity}-{detail_mode}"],
    )

    deck = Presentation(output)
    assert len(deck.slides) == len(expected_sizes)
    offset = 0
    for slide, size in zip(deck.slides, expected_sizes):
        texts = _texts(slide)
        assert [text for text in texts if text.startswith("Member ")] == [
            f"Member {index}" for index in range(offset + 1, offset + size + 1)
        ]
        offset += size
    final_texts = _texts(deck.slides[-1])
    if expected_detail is None:
        assert not any(text.startswith("Assignment ") or text.startswith("Company ") or text.startswith("Category ") for text in final_texts)
    else:
        assert expected_detail in final_texts
        hidden = {"assignment", "company", "category", "name_only"} - {detail_mode, "name_only"}
        assert all(not any(text.startswith(prefix.title() + " ") for text in final_texts) for prefix in hidden)


def test_member_card_grid_keeps_each_long_caption_inside_its_own_card():
    people = _people(6)
    people[0].update({
        "name": "Name that is intentionally much too long for a three column member card",
        "company": "Company name that is intentionally much too long for a three column member card",
    })
    # These source labels contain no special prefixes; the existing deck-wide
    # title-case pass capitalizes every word and must retain every character.
    full_name = people[0]["name"].title()
    full_company = people[0]["company"].title()
    output = build_full_presentation(
        [{
            "template": "multi_person",
            "_origin_id": "long-company-cards",
            "data": {"title": "Recognition", "people": people},
        }],
        resolved_layouts={"long-company-cards": _member_card_document(capacity=6, detail_mode="company")},
        linked_layout_keys=["long-company-cards"],
    )

    deck = Presentation(output)
    slide = deck.slides[0]
    name_box = next(shape for shape in slide.shapes if shape.has_text_frame and shape.text == full_name)
    detail_box = next(shape for shape in slide.shapes if shape.has_text_frame and shape.text == full_company)
    # Both labels are bounded below their source portrait and inside the first
    # member-card rectangle, never in an independently transformed aggregate.
    first_card = next(shape for shape in slide.shapes if abs(shape.left / 914400 - .66665) < .03 and abs(shape.top / 914400 - 1.35) < .03)
    right = first_card.left + first_card.width
    bottom = first_card.top + first_card.height
    for label in (name_box, detail_box):
        assert first_card.left <= label.left
        assert label.left + label.width <= right
        assert first_card.top <= label.top
        assert label.top + label.height <= bottom

    # Fitting changes the font, never the saved card or caption rectangles.
    assert tuple(value / 914400 for value in (first_card.left, first_card.top, first_card.width, first_card.height)) == pytest.approx(
        (.66665, 1.35, 3.8799, 2.385), abs=2e-6
    )
    from templates_weekly import _TEXT_LINE_HEIGHT, _member_width_in, _wrapped_line_count

    for label, expected_box in (
        (name_box, (2.335007, 1.6362, 1.93995, .477)),
        (detail_box, (2.335007, 2.304, 1.93995, .5724)),
    ):
        assert tuple(value / 914400 for value in (label.left, label.top, label.width, label.height)) == pytest.approx(expected_box, abs=2e-6)
        frame = label.text_frame
        width = (label.width - frame.margin_left - frame.margin_right) / 914400
        height = (label.height - frame.margin_top - frame.margin_bottom) / 914400
        font = frame.paragraphs[0].font
        size = font.size.pt
        assert size >= 1
        assert all(_member_width_in(word, size, font.name, bool(font.bold)) <= width for word in label.text.split())
        lines = _wrapped_line_count(label.text, size, width, font.name, bool(font.bold))
        assert lines <= 2
        assert lines * size * _TEXT_LINE_HEIGHT / 72 <= height


def test_member_card_grid_centers_a_single_card_and_uses_its_serialized_relative_caption_frames():
    """A one-member master centers the complete card in its safe grid.

    The internal portrait/name/detail positions still come only from the
    persisted policy.  This prevents a single assignee from being stranded at
    the top of a two-row master while also proving its captions remain within
    its own card.
    """
    output = build_full_presentation(
        [{
            "template": "multi_person",
            "_origin_id": "policy-driven-cards",
            "data": {"title": "Policy", "people": _people(1)},
        }],
        resolved_layouts={"policy-driven-cards": _member_card_document(
            capacity=4, detail_mode="assignment", member_identity=True
        )},
        linked_layout_keys=["policy-driven-cards"],
    )

    slide = Presentation(output).slides[0]
    expected_card_top = 1.35 + (4.95 - ((4.95 - .18) / 2)) / 2
    card = next(
        shape for shape in slide.shapes
        if abs(shape.top / 914400 - expected_card_top) < .03 and shape.width / 914400 > 4
    )
    name = next(shape for shape in slide.shapes if shape.has_text_frame and shape.text == "Member 1")
    category = next(shape for shape in slide.shapes if shape.has_text_frame and shape.text == "Category 1")
    assert abs(name.left / 914400 - (card.left / 914400 + card.width / 914400 * .43)) < .002
    assert abs(name.top / 914400 - (card.top / 914400 + card.height / 914400 * .12)) < .002
    assert abs(category.top / 914400 - (card.top / 914400 + card.height / 914400 * .40)) < .002


def test_member_card_grid_registers_each_photo_name_detail_stack_as_one_card():
    from linked_layout import render_linked_template
    from linked_chrome import validate_bound_layout
    from theme import THEME_PATH

    presentation = Presentation(THEME_PATH)
    document = _member_card_document(capacity=6, detail_mode="company")
    assert validate_bound_layout("multi_person", document) == "replace"
    assert render_linked_template(
        presentation,
        "multi_person",
        {"title": "Recognition", "people": _people(6)},
        resolved_layout=document,
        asset_lookup={},
    ) is True

    bindings = get_bindings(presentation.slides[0])
    assert set(bindings) == {"title", "member_card_1", "member_card_2", "member_card_3", "member_card_4", "member_card_5", "member_card_6"}
    seen = set()
    for index in range(1, 7):
        shapes = bindings[f"member_card_{index}"]
        assert any(shape.has_text_frame and shape.text == f"Member {index}" for shape in shapes)
        assert any(shape.has_text_frame and shape.text == f"Company {index}" for shape in shapes)
        shape_ids = {id(shape._element) for shape in shapes}
        assert seen.isdisjoint(shape_ids)
        seen.update(shape_ids)


def test_member_card_grid_rejects_unsafe_capacity_mode_pairs():
    from linked_layout import render_linked_template
    from theme import THEME_PATH

    document = _member_card_document(capacity=7, detail_mode="company")
    with pytest.raises(ValueError, match="capacity or detail mode"):
        render_linked_template(
            Presentation(THEME_PATH),
            "multi_person",
            {"title": "Recognition", "people": _people(1)},
            resolved_layout=document,
            asset_lookup={},
        )


def test_member_card_grid_rejects_missing_or_invalid_serialized_frame_policy():
    from linked_layout import render_linked_template
    from theme import THEME_PATH

    document = _member_card_document(capacity=6, detail_mode="company")
    document["slots"][0].pop("framePolicy")
    with pytest.raises(ValueError, match="frame policy"):
        render_linked_template(
            Presentation(THEME_PATH), "multi_person", {"people": _people(1)},
            resolved_layout=document, asset_lookup={},
        )


def test_member_card_grid_consumes_schema_valid_optional_detail_frames_as_written():
    """The renderer must not invent detail placement absent from framePolicy."""
    from linked_layout import render_linked_template
    from theme import THEME_PATH

    document = _member_card_document(capacity=4, detail_mode="assignment", member_identity=True)
    document["slots"][0]["framePolicy"].pop("primaryDetail")
    document["slots"][0]["framePolicy"].pop("secondaryDetail")
    presentation = Presentation(THEME_PATH)
    assert render_linked_template(
        presentation, "multi_person", {"people": _people(1)},
        resolved_layout=document, asset_lookup={},
    ) is True
    texts = _texts(presentation.slides[0])
    assert "Member 1" in texts
    assert "Category 1" not in texts
    assert "Company 1" not in texts


def test_member_card_grid_rejects_mixed_legacy_photo_and_name_slots():
    from linked_layout import render_linked_template
    from theme import THEME_PATH

    document = _member_card_document(capacity=6, detail_mode="company")
    document["slots"].append({
        "name": "photos", "kind": "photo_grid",
        "bbox": {"x": 1, "y": 1, "w": 2, "h": 2},
    })
    with pytest.raises(ValueError, match="cannot mix"):
        render_linked_template(
            Presentation(THEME_PATH),
            "multi_person",
            {"title": "Recognition", "people": _people(1)},
            resolved_layout=document,
            asset_lookup={},
        )


def test_member_card_grid_rejects_geometry_that_enters_chrome():
    from linked_layout import render_linked_template
    from theme import THEME_PATH

    document = _member_card_document(capacity=6, detail_mode="company")
    document["slots"][0]["bbox"] = {"x": 0.5, "y": 1.35, "w": 12.333, "h": 5.1}
    with pytest.raises(ValueError, match="safe content area"):
        render_linked_template(
            Presentation(THEME_PATH),
            "multi_person",
            {"title": "Recognition", "people": _people(1)},
            resolved_layout=document,
            asset_lookup={},
        )
