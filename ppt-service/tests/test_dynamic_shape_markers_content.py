from pathlib import Path

from PIL import Image
from pptx import Presentation

from linked_bindings import get_bindings
from theme import THEME_PATH
from templates_content import (
    build_champion_slide,
    build_ethics_slide,
    build_person_stats_slide,
    build_quote_slide,
    build_sponsor_slide,
    build_stats_slide,
    build_text_content_slide,
    build_welcome_slide,
)


def _image(tmp_path, name):
    path = Path(tmp_path) / name
    Image.new("RGB", (24, 18), (30, 90, 150)).save(path)
    return str(path)


def _assert_direct_slide_shapes(slide, bindings):
    owned = {id(shape._element) for shape in slide.shapes}
    claimed = []
    for shapes in bindings.values():
        for shape in shapes:
            assert id(shape._element) in owned
            claimed.append(id(shape._element))
    assert len(claimed) == len(set(claimed))


def test_welcome_registers_source_constructed_chapter_tagline_and_meeting_shapes():
    prs = Presentation(THEME_PATH)
    slide = build_welcome_slide(prs, {
        "chapter_name": "Marker Chapter",
        "tagline": "Marker Tagline",
        "date": "17 April 2099",
        "meeting_number": "44",
    })

    bindings = get_bindings(slide)

    assert set(bindings) == {"chapter_name", "meeting_details", "tagline"}
    assert bindings["chapter_name"][0].text == "WELCOME TO Marker Chapter"
    assert bindings["meeting_details"][0].text == "17 April 2099  ·  Meeting 44"
    assert bindings["tagline"][0].text == "Marker Tagline"
    _assert_direct_slide_shapes(slide, bindings)


def test_stats_and_person_stats_register_dynamic_groups_without_claiming_static_chrome(tmp_path):
    prs = Presentation(THEME_PATH)
    stats = build_stats_slide(prs, {
        "title": "Marker Stats",
        "stats": [{"value": "71", "label": "First"}, {"value": "72", "label": "Second"}],
    })
    person_stats = build_person_stats_slide(prs, {
        "title": "Marker Person Stats",
        "photo": _image(tmp_path, "person.png"),
        "stats": [{"value": "81", "label": "One"}, {"value": "82", "label": "Two"}],
    })

    stats_bindings = get_bindings(stats)
    person_bindings = get_bindings(person_stats)

    assert set(stats_bindings) == {"title", "stats"}
    assert len(stats_bindings["stats"]) == 4
    assert set(person_bindings) == {"title", "photo", "stats"}
    assert len(person_bindings["photo"]) >= 1
    assert len(person_bindings["stats"]) == 6
    _assert_direct_slide_shapes(stats, stats_bindings)
    _assert_direct_slide_shapes(person_stats, person_bindings)


def test_ethics_text_and_quote_keep_their_actual_rich_body_objects_grouped():
    prs = Presentation(THEME_PATH)
    ethics = build_ethics_slide(prs, {
        "title": "Marker Ethics",
        "items": ["Marker ethics one", "Marker ethics two"],
        "footnote": "Marker footnote",
    })
    content = build_text_content_slide(prs, {
        "title": "Marker Content",
        "content": "Marker line one\nMarker line two",
    })
    quote = build_quote_slide(prs, {
        "title": "Marker Quote",
        "content": "Marker quote\nMarker attribution",
    })

    ethics_bindings = get_bindings(ethics)
    content_bindings = get_bindings(content)
    quote_bindings = get_bindings(quote)

    assert set(ethics_bindings) == {"title", "items", "footnote"}
    assert len(ethics_bindings["items"]) == 4
    assert set(content_bindings) == {"title", "content"}
    assert len(content_bindings["content"]) == 4
    assert set(quote_bindings) == {"title", "content"}
    assert quote_bindings["content"][0].text == "Marker quote\nMarker attribution"
    _assert_direct_slide_shapes(ethics, ethics_bindings)
    _assert_direct_slide_shapes(content, content_bindings)
    _assert_direct_slide_shapes(quote, quote_bindings)


def test_sponsor_and_champion_register_their_media_and_source_text_groups(tmp_path):
    prs = Presentation(THEME_PATH)
    sponsor = build_sponsor_slide(prs, {
        "title": "Marker Sponsor",
        "logo": _image(tmp_path, "logo.png"),
        "photo": _image(tmp_path, "sponsor.png"),
        "sponsor_name": "Marker Sponsor Name",
        "company_name": "Marker Company",
    })
    champion = build_champion_slide(prs, {
        "title": "Marker Champion",
        "achievement": "Marker Achievement",
        "photo": _image(tmp_path, "champion.png"),
        "name": "Marker Champion Name",
    })

    sponsor_bindings = get_bindings(sponsor)
    champion_bindings = get_bindings(champion)

    assert set(sponsor_bindings) == {"title", "logo", "photo", "sponsor_name", "company_name"}
    assert set(champion_bindings) == {"title", "achievement", "photo", "name"}
    assert champion_bindings["achievement"][0].text == "Marker Achievement"
    _assert_direct_slide_shapes(sponsor, sponsor_bindings)
    _assert_direct_slide_shapes(champion, champion_bindings)