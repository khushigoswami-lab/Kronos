"""Crop transport must survive delegation and real catalog _cards expansion.

These regressions render and reopen PPTX files, comparing persisted srcRect
with the canonical renderer. Removing a crop key at any delegation boundary
breaks the shifted/zero-coordinate cases; a truthiness copy breaks zero too.
"""
from copy import deepcopy
from pathlib import Path
import sys

from lxml import etree
from PIL import Image, ImageDraw
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.oxml.ns import qn
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from full_generation import build_slides_config, generate_full_deck
from templates_person import (build_multi_person_slide, build_presenter_card_slide,
                              build_single_person_slide)
from theme import THEME_PATH
from theme_runtime import theme_build_context


CROP_KEYS = ("photo_crop_x", "photo_crop_y", "photo_crop_zoom")
CROPS = [
    pytest.param(dict(zip(CROP_KEYS, (.3, .65, 2))), id="shifted-zoom"),
    pytest.param(dict(zip(CROP_KEYS, (0, 0, 2))), id="zero-coordinates"),
    pytest.param(dict(zip(CROP_KEYS, (.3, .65, 0))), id="zero-zoom"),
    pytest.param(dict.fromkeys(CROP_KEYS), id="null-defaults"),
    pytest.param({}, id="missing-defaults"),
    pytest.param(dict(zip(CROP_KEYS, (None, .65, 2))), id="partial-null"),
    pytest.param(dict(zip(CROP_KEYS, (.3, .65, None))), id="null-zoom"),
]
THEMES = [
    pytest.param({"chromeMode": "LEGACY", "photoShape": "rect"}, id="legacy"),
    pytest.param({"chromeMode": "BASE_LAYOUT", "photoShape": "circle",
                  "fontFamily": "Arial"}, id="circle"),
]
BIRTHDAY = "slide_03a_birthdays"


@pytest.fixture
def photo(tmp_path):
    path = tmp_path / "crop-grid.png"
    image = Image.new("RGB", (1000, 1000), "#2457A6")
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 499, 499), fill="#E3BA52")
    draw.rectangle((500, 500, 999, 999), fill="#39836D")
    image.save(path)
    return str(path)


def _pictures(slide):
    return [shape for shape in slide.shapes
            if shape.shape_type == MSO_SHAPE_TYPE.PICTURE
            and shape.image.size == (1000, 1000)]


def _crop(pic):
    rect = pic._element.find(".//" + qn("a:srcRect"))
    assert rect is not None, "Expected a persisted OOXML source rectangle"
    return tuple(int(rect.get(side, "0")) for side in ("l", "t", "r", "b"))


def _without_crop(slide):
    """Crop transport must leave every shape, text run and frame unchanged."""
    root = deepcopy(slide._element)
    for rect in root.iter(qn("a:srcRect")):
        rect.getparent().remove(rect)
    return etree.tostring(root)


def _render_route(prs, route, person):
    if route.startswith("presenter"):
        data = {**person, "title": "Feature Presentation"}
        if route == "presenter-company":
            data.update(company="Fixture Company", category="Fixture Category")
        build_presenter_card_slide(prs, data)
    else:
        data = {"title": "Birthday Announcement", "people": [person]}
        if route == "explicit-member-fields":
            data["memberFields"] = {"role": True}
        build_multi_person_slide(prs, data)


@pytest.mark.parametrize("chapter_theme", THEMES)
@pytest.mark.parametrize("crop", CROPS)
@pytest.mark.parametrize("route", ["birthday", "explicit-member-fields",
                                   "presenter-plain", "presenter-company"])
def test_delegated_portrait_persists_canonical_crop_without_other_slide_changes(
        tmp_path, photo, chapter_theme, crop, route):
    person = {"name": "Ada Fixture", "role": "16-Oct", "photo": photo, **crop}
    canonical = {**person, "title": "Canonical Portrait", "subtitle": person["role"]}
    if route == "presenter-company":
        canonical.update(company="Fixture Company", category="Fixture Category")
    prs = Presentation(THEME_PATH)
    start = len(prs.slides)
    with theme_build_context(chapter_theme):
        build_single_person_slide(prs, canonical)
        _render_route(prs, route, person)
        _render_route(prs, route, {k: v for k, v in person.items() if k not in CROP_KEYS})
    assert len(prs.slides) == start + 3
    path = tmp_path / "delegation.pptx"
    prs.save(path)
    reference, actual, default = list(Presentation(path).slides)[-3:]
    (expected_pic,), (actual_pic,) = _pictures(reference), _pictures(actual)
    # An independent, hand-derived check anchors the canonical comparison:
    # square source, zoom 2 => visible height .5, centred at y=.65 => t=.4,b=.1.
    if crop == dict(zip(CROP_KEYS, (.3, .65, 2))):
        assert _crop(expected_pic)[1::2] == (40000, 10000)
        assert _crop(expected_pic) != _crop(_pictures(default)[0])
    assert _without_crop(actual) == _without_crop(default)
    assert _crop(actual_pic) == _crop(expected_pic)


def _payload(people, chapter_theme, *, nested=False):
    cards = [{"people": people}] if nested else people
    return {"slides": {BIRTHDAY: {"_cards": cards}},
            "enabled": {"__strict__": True, BIRTHDAY: True},
            "slide_order": [BIRTHDAY], "chapter_theme": chapter_theme}


@pytest.mark.parametrize("chapter_theme", THEMES)
@pytest.mark.parametrize("crop", CROPS)
def test_catalog_person_list_cards_keep_each_crop_in_real_full_deck(
        tmp_path, photo, chapter_theme, crop):
    people = [
        {"name": "Ada Fixture", "role": "16-Oct", "photo": photo, **crop},
        {"name": "Grace Fixture", "role": "17-Oct", "photo": photo,
         "photo_crop_x": 0, "photo_crop_y": 0, "photo_crop_zoom": 2},
    ]
    payload = _payload(people, chapter_theme)
    original = deepcopy(payload)
    configs = build_slides_config(payload)
    assert len(configs) == 1
    assert configs[0]["template"] == "multi_person"
    # Use the actual catalog's person_list schema and actual full generation;
    # do not replace MEETING_SLIDES or spy on a delegated builder.
    actual_path, reference_path = tmp_path / "cards.pptx", tmp_path / "direct.pptx"
    result = generate_full_deck(payload, str(actual_path))
    direct = {**payload, "slides": {BIRTHDAY: {"people": people}}}
    reference_result = generate_full_deck(direct, str(reference_path))
    assert payload == original
    assert result.omitted == reference_result.omitted == []
    assert result.slides_count == reference_result.slides_count == 1
    assert result.slide_keys == reference_result.slide_keys == [BIRTHDAY]
    actual, reference = Presentation(actual_path).slides[0], Presentation(reference_path).slides[0]
    actual_pics, reference_pics = _pictures(actual), _pictures(reference)
    assert len(actual_pics) == len(reference_pics) == 2
    assert _without_crop(actual) == _without_crop(reference)
    assert [_crop(pic) for pic in actual_pics] == [_crop(pic) for pic in reference_pics]
    for source, expanded in zip(people, configs[0]["data"]["people"]):
        assert {key: expanded[key] for key in CROP_KEYS if key in source} == {
            key: source[key] for key in CROP_KEYS if key in source}
        assert all(key not in expanded for key in CROP_KEYS if key not in source)


@pytest.mark.parametrize("chapter_theme", THEMES)
def test_single_nested_person_list_card_reaches_single_member_delegation(
        tmp_path, photo, chapter_theme):
    people = [{"name": "Ada Fixture", "role": "16-Oct", "photo": photo,
               "photo_crop_x": .3, "photo_crop_y": .65, "photo_crop_zoom": 2}]
    output = tmp_path / "nested.pptx"
    result = generate_full_deck(_payload(people, chapter_theme, nested=True), str(output))
    assert result.omitted == []
    assert result.slides_count == 1
    (pic,) = _pictures(Presentation(output).slides[0])
    # Legacy single-person frame 3.62 x 4.87; visible width=(3.62/4.87)/2.
    assert _crop(pic) == (11417, 40000, 51417, 10000)
