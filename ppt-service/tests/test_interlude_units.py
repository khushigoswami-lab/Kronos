"""Focused contracts for static interludes in Weekly and R&T card streams."""
import base64
import copy
import hashlib
import os
import subprocess
import sys
import zipfile

import imageio_ffmpeg
import pytest
from PIL import Image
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


def _slot(name, kind, bbox, **extra):
    return {
        "id": name,
        "name": name,
        "kind": kind,
        "bbox": bbox,
        "defaultFont": {"family": "Arial", "size": 23, "weight": 700, "color": "#123456"},
        "align": "left",
        **extra,
    }


def _complete_weekly_parent_doc(parent_chrome_box):
    return {
        "version": 1,
        "templateKey": "weekly_presentation",
        "background": {"type": "color", "value": "#FFFFFF"},
        "meta": {"sourceStaticMode": "replace"},
        "slots": [
            _slot("title", "title", {"x": .4, "y": .2, "w": 12.4, "h": .75}),
            _slot("photo", "photo_grid", {"x": .7, "y": 1.45, "w": 3.6, "h": 4.4}),
            _slot("name", "names", {"x": 4.55, "y": 1.5, "w": 4.15, "h": .8}),
            _slot("business_type", "body", {"x": 4.55, "y": 2.45, "w": 4.15, "h": .7}),
            _slot("company", "body", {"x": 4.55, "y": 3.3, "w": 4.15, "h": .75}),
            _slot("next_presenter", "body", {"x": 4.55, "y": 4.2, "w": 4.15, "h": .65}),
            _slot("timer", "body", {"x": 11.55, "y": 6, "w": .9, "h": .9}),
        ],
        "elements": [{
            "id": "parent-chrome",
            "type": "rect",
            "bbox": parent_chrome_box,
            "fill": {"type": "solid", "color": "#FF0000"},
        }],
    }


def _interlude_source_doc(template, media_slot, media_box):
    return {
        "version": 1,
        "templateKey": template,
        "background": {"type": "color", "value": "#EEEEEE"},
        "slots": [
            _slot("title", "title", {"x": .6, "y": .25, "w": 8, "h": .6}),
            _slot(media_slot, "photo_grid", media_box, mediaFit="stretch"),
        ],
        "elements": [],
    }


def _bbox_inches(shape):
    return tuple(round(value / 914400, 3) for value in (
        shape.left, shape.top, shape.width, shape.height,
    ))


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
    static_before = copy.deepcopy(source[1]["data"])

    deck = build_full_presentation(
        source,
        str(tmp_path / "interlude.pptx"),
        chapter_id="other-chapter",
        kronos_chapter_id="kronos-chapter",
    )

    assert source[1]["data"] == static_before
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


@pytest.mark.parametrize(
    ("static_template", "media_slot", "source_key", "source_box"),
    [
        ("image_slide", "image_path", "image-source", {"x": 7.1, "y": 1.8, "w": 3.2, "h": 2.4}),
        ("video", "video_path", "video-source", {"x": 1.2, "y": 4.0, "w": 4.4, "h": 2.2}),
    ],
)
def test_flattened_interlude_uses_its_own_selected_source_layout(
    tmp_path, monkeypatch, static_template, media_slot, source_key, source_box,
):
    parent_key = "parent"
    parent_chrome_box = {"x": 12.1, "y": .05, "w": .7, "h": .2}
    monkeypatch.setattr(full_generation, "MEETING_SLIDES", [{
        "id": parent_key,
        "template": "weekly_presentation",
        "fields": [],
        "order": 1,
    }])
    if static_template == "image_slide":
        media_path = tmp_path / "source.png"
        Image.new("RGB", (160, 80), "blue").save(media_path)
        props = {"title": "Image interlude", "image": str(media_path)}
    else:
        media_path = tmp_path / "source.mp4"
        subprocess.run([
            imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-f", "lavfi",
            "-i", "color=c=red:s=160x80:r=10", "-t", "0.4", "-pix_fmt",
            "yuv420p", "-y", str(media_path),
        ], check=True, capture_output=True, timeout=20)
        props = {"title": "Video interlude", "video_path": str(media_path), "full_bleed": False}

    flattened = full_generation.build_slides_config({
        "enabled": {parent_key: True},
        "slides": {parent_key: {"_cards": [
            _static_unit("owned-static", source_key, static_template, props),
        ]}},
    })
    parent_doc = _complete_weekly_parent_doc(parent_chrome_box)
    source_doc = _interlude_source_doc(static_template, media_slot, source_box)
    assert source_doc["templateKey"] != parent_doc["templateKey"]

    output = tmp_path / (static_template + ".pptx")
    deck = build_full_presentation(
        flattened,
        str(output),
        chapter_id="other-chapter",
        kronos_chapter_id="kronos-chapter",
        resolved_layouts={parent_key: parent_doc, source_key: source_doc},
        linked_layout_keys=[parent_key, source_key],
    )

    assert deck._origin_keys == [source_key]
    slide = deck.slides[0]
    if static_template == "image_slide":
        media_shape = next(shape for shape in slide.shapes if shape.shape_type == MSO_SHAPE_TYPE.PICTURE)
        assert hashlib.sha256(media_shape.image.blob).digest() == hashlib.sha256(media_path.read_bytes()).digest()
    else:
        media_shape = next(shape for shape in slide.shapes if shape._element.xpath(".//a:videoFile"))
        with zipfile.ZipFile(output) as deck_zip:
            embedded = [deck_zip.read(name) for name in deck_zip.namelist() if name.startswith("ppt/media/")]
        assert hashlib.sha256(media_path.read_bytes()).digest() in {
            hashlib.sha256(blob).digest() for blob in embedded
        }
    assert _bbox_inches(media_shape) == tuple(source_box.values())
    assert _bbox_inches(media_shape) != tuple(parent_chrome_box.values())
    assert not any(_bbox_inches(shape) == tuple(parent_chrome_box.values()) for shape in slide.shapes)
