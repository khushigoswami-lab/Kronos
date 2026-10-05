"""Focused contracts for static interludes in Weekly and R&T card streams."""
import base64
import copy
import os
import sys

import pytest
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.util import Inches


THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from interlude_units import expand_interlude_units  # noqa: E402
import full_generation  # noqa: E402
from slide_templates import build_full_presentation  # noqa: E402


def _static_unit(unit_id="static-id", source="static-source", template="image_slide", props=None):
    return {
        "__unit": "static_interlude",
        "id": unit_id,
        "sourceSlideKey": source,
        "template": template,
        "props": {"title": unit_id} if props is None else props,
    }


def _parent(template, cards, origin="parent-origin"):
    return {
        "template": template,
        "data": {"title": "Parent title", "_cards": cards, "parent_data": {"stable": True}},
        "_origin_id": origin,
        "parent_marker": "preserve-me",
    }


def test_hundred_card_stream_splits_at_static_units_without_duplicates():
    ordinary = [{"ordinal": index} for index in range(100)]
    cards = [
        _static_unit("opening", "static-opening", "image_slide", {"title": "Opening"}),
        *ordinary[:50],
        _static_unit("middle", "static-middle", "video", {"video_path": ""}),
        *ordinary[50:],
    ]

    expanded = expand_interlude_units([_parent("weekly_presentation", cards)])

    assert [item["template"] for item in expanded] == [
        "image_slide", "weekly_presentation", "video", "weekly_presentation",
    ]
    assert expanded[0] == {
        "template": "image_slide",
        "data": {"title": "Opening"},
        "_origin_id": "static-opening",
    }
    assert expanded[2] == {
        "template": "video",
        "data": {"video_path": ""},
        "_origin_id": "static-middle",
    }
    normal_segments = [item for item in expanded if item["template"] == "weekly_presentation"]
    assert all(item["_origin_id"] == "parent-origin" for item in normal_segments)
    assert all(item["parent_marker"] == "preserve-me" for item in normal_segments)
    assert all(item["data"]["parent_data"] == {"stable": True} for item in normal_segments)
    assert [
        card["ordinal"]
        for item in normal_segments
        for card in item["data"]["_cards"]
    ] == list(range(100))


@pytest.mark.parametrize(
    ("template", "builtin_marker"),
    [("weekly_presentation", "power_slot"), ("referrals_testimonials", "fff")],
)
def test_builtin_units_remain_in_ordinary_segments(template, builtin_marker):
    expanded = expand_interlude_units([_parent(template, [
        {"__unit": builtin_marker, "name": "Builtin"},
        _static_unit("interlude", "interlude-source", "video", {"video_path": ""}),
        {"name": "After interlude"},
    ])])

    assert [item["template"] for item in expanded] == [template, "video", template]
    assert expanded[0]["data"]["_cards"] == [{"__unit": builtin_marker, "name": "Builtin"}]
    assert expanded[2]["data"]["_cards"] == [{"name": "After interlude"}]


def test_expansion_is_stable_and_does_not_mutate_nested_input():
    source = [_parent("weekly_presentation", [
        {"name": "ordinary", "nested": {"value": "keep"}},
        _static_unit(props={"title": "interlude", "nested": {"value": "separate"}}),
    ])]
    before = copy.deepcopy(source)

    first = expand_interlude_units(source)
    second = expand_interlude_units(source)
    assert source == before
    assert first == second

    first[0]["data"]["_cards"][0]["nested"]["value"] = "changed"
    first[1]["data"]["nested"]["value"] = "changed"
    assert source == before
    assert expand_interlude_units(source) == second


def test_unrelated_templates_remain_unexpanded():
    source = [_parent("title_only", [_static_unit()])]

    assert expand_interlude_units(source) == source


@pytest.mark.parametrize("invalid", [
    {"__unit": "static_interlude", "sourceSlideKey": "source", "template": "image_slide", "props": {}},
    _static_unit(unit_id="", props={}),
    _static_unit(source="", props={}),
    _static_unit(template="blank", props={}),
    _static_unit(props=[]),
])
def test_invalid_static_contracts_fail_closed(invalid):
    with pytest.raises(ValueError, match="static_interlude"):
        expand_interlude_units([_parent("weekly_presentation", [invalid])])


def test_actual_build_slides_config_flattening_replaces_static_entry(monkeypatch):
    monkeypatch.setattr(full_generation, "MEETING_SLIDES", [{
        "id": "weekly-source",
        "template": "weekly_presentation",
        "fields": [],
        "order": 1,
    }])
    flattened = full_generation.build_slides_config({
        "enabled": {"weekly-source": True},
        "slides": {"weekly-source": {"_cards": [
            {"name": "Ordinary before", "show_timer": False},
            _static_unit("image", "image-source", "image_slide", {"title": "Interlude"}),
            {"name": "Ordinary after", "show_timer": False},
        ]}},
    })

    assert [item["data"].get("__unit") for item in flattened] == [None, "static_interlude", None]
    expanded = expand_interlude_units(flattened)
    assert [item["template"] for item in expanded] == [
        "weekly_presentation", "image_slide", "weekly_presentation",
    ]
    assert [item["_origin_id"] for item in expanded] == [
        "weekly-source", "image-source", "weekly-source",
    ]
    assert [item["data"].get("name") for item in (expanded[0], expanded[2])] == [
        "Ordinary before", "Ordinary after",
    ]


def test_full_presentation_hook_keeps_source_origin_and_image_geometry(tmp_path):
    image_path = tmp_path / "interlude.png"
    image_path.write_bytes(base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL6owAAAABJRU5ErkJggg=="
    ))
    source = [
        {
            "template": "weekly_presentation",
            "_origin_id": "weekly-source",
            "data": {
                "title": "Weekly",
                "name": "ordinary member",
                "business_type": "Software",
                "company": "Example Company",
                "next_presenter": "",
                "photo": "",
                "show_timer": False,
            },
        },
        {
            "template": "weekly_presentation",
            "_origin_id": "flattened-parent",
            "data": _static_unit(
                "image", "image-source", "image_slide",
                {"title": "Static image", "image": str(image_path)},
            ),
        },
    ]
    before = copy.deepcopy(source)

    deck = build_full_presentation(
        source,
        str(tmp_path / "interlude.pptx"),
        chapter_id="other-chapter",
        kronos_chapter_id="kronos-chapter",
    )

    assert source == before
    assert deck._origin_keys == ["weekly-source", "image-source"]
    assert any(
        shape.has_text_frame and shape.text == "Ordinary Member"
        for shape in deck.slides[0].shapes
    )
    assert not any(
        shape.shape_type == MSO_SHAPE_TYPE.MEDIA
        for slide in deck.slides
        for shape in slide.shapes
    )
    picture = next(shape for shape in deck.slides[1].shapes if shape.shape_type == MSO_SHAPE_TYPE.PICTURE)
    assert abs(picture.width - Inches(5.0)) <= Inches(0.02)
    assert abs(picture.height - Inches(5.0)) <= Inches(0.02)
    assert abs(picture.left - Inches((13.333333 - 5.0) / 2)) <= Inches(0.02)
    assert abs(picture.top - Inches(1.30)) <= Inches(0.02)
