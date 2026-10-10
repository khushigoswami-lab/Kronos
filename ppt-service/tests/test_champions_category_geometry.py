"""CH-EQ: saved PPTX pages of one category share its largest-page grid."""
import copy
import json
import sys
from pathlib import Path

import pytest
from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

SERVICE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE))

from slide_templates import build_full_presentation
from templates_champions import build_champions_auto_slide
from theme import THEME_PATH
from theme_runtime import theme_build_context

RECT_THEME = {"chromeMode": "BASE_LAYOUT", "photoShape": "rect", "fontFamily": "Arial"}
ROUND_THEME = {"chromeMode": "BASE_LAYOUT", "photoShape": "pill", "fontFamily": "Arial"}


def _planned_configs(count, photo, designation_capacity=None):
    # Actual planner captures; the Node unit guard checks every input/output.
    # Python CI renders these pages without executing or reimplementing Node.
    fixture = json.loads((SERVICE / "tests" / "fixtures" /
                          "champion_category_page_plans.json").read_text(encoding="utf-8"))
    case_id = (f"designation-{count}-capacity-{designation_capacity}"
               if designation_capacity else f"palms-{count}")
    pages = fixture["cases"][case_id]["plan"]["pages"]
    return [{"template": "champions_auto", "_origin_id": page["key"], "data": {
        "title": f'{page["category"]} - {page["monthLabel"]}',
        "members": [{**member, "photo": str(photo)} for member in page["members"]],
    }} for page in pages]


def _photo_boxes(slide):
    return [(s.left, s.top, s.width, s.height) for s in slide.shapes
            if s.shape_type == MSO_SHAPE_TYPE.PICTURE]


def _card_boxes(slide):
    """Photo and caption boxes in member order, excluding the category title."""
    return [(s.left, s.top, s.width, s.height) for s in slide.shapes
            if s.shape_type == MSO_SHAPE_TYPE.PICTURE or (
                s.has_text_frame and (s.text.startswith("Champion ") or
                s.text.replace("\v", "\n") in {"Design", "Acorn Studio", "Acorn Studio\nDesign"}))]


def _assert_card_prefixes(deck, counts):
    first = _card_boxes(deck.slides[0])
    boxes_per_card = len(first) // counts[0]
    assert boxes_per_card >= 2
    for slide, count in zip(deck.slides, counts):
        assert _card_boxes(slide) == first[:count * boxes_per_card]


def _saved_deck(configs, tmp_path, chapter_theme, **kwargs):
    raw = build_full_presentation(configs, chapter_theme=chapter_theme, **kwargs)
    deck_path = tmp_path / "champions.pptx"
    deck_path.write_bytes(raw.getvalue())
    return Presentation(deck_path)


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME, ROUND_THEME], ids=["round", "rect", "theme-round"])
def test_nine_way_tie_keeps_five_person_photo_boxes_and_first_four_slots(tmp_path, chapter_theme):
    photo = tmp_path / "fictional-champion.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    configs = _planned_configs(9, photo)
    assert [len(cfg["data"]["members"]) for cfg in configs] == [5, 4]
    deck = _saved_deck(configs, tmp_path, chapter_theme)
    pages = [_photo_boxes(slide) for slide in deck.slides]
    assert [len(page) for page in pages] == [5, 4]
    print("saved PPTX photo boxes (EMU):", pages)
    assert len({box[2:] for page in pages for box in page}) == 1, pages
    assert pages[1] == pages[0][:4], pages
    _assert_card_prefixes(deck, [5, 4])
    for cfg, slide in zip(configs, deck.slides):
        text = [s.text for s in slide.shapes if s.has_text_frame]
        assert cfg["data"]["title"] in text
        assert not any("Page " in value for value in text)
        names = [value for value in text if value.startswith("Champion ")]
        assert names == [member["name"] for member in cfg["data"]["members"]]


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME, ROUND_THEME], ids=["round", "rect", "theme-round"])
@pytest.mark.parametrize("count,want_counts", [(13, [7, 6]), (16, [8, 8]), (17, [6, 6, 5]), (25, [7, 6, 6, 6])])
def test_balanced_category_pages_keep_largest_page_slots(count, want_counts, chapter_theme, tmp_path):
    photo = tmp_path / "fictional.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    configs = _planned_configs(count, photo)
    assert [len(cfg["data"]["members"]) for cfg in configs] == want_counts
    deck = _saved_deck(configs, tmp_path, chapter_theme)
    pages = [_photo_boxes(slide) for slide in deck.slides]
    assert [len(page) for page in pages] == want_counts
    assert len({box[2:] for page in pages for box in page}) == 1
    for page in pages:
        assert page == pages[0][:len(page)]
    _assert_card_prefixes(deck, want_counts)
    names = [s.text for slide in deck.slides for s in slide.shapes
             if s.has_text_frame and s.text.startswith("Champion ")]
    assert names == [f"Champion {i:02d}" for i in range(1, count + 1)]


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME], ids=["round", "rect"])
def test_other_category_month_and_origin_keep_their_independent_four_person_grid(tmp_path, chapter_theme):
    photo = tmp_path / "fictional.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    configs = _planned_configs(9, photo)
    other = []
    for title, origin in [("Most Visitors - September 2026", "slide_37_champions__3"),
                          ("Most Referrals - October 2026", "slide_37_champions__4"),
                          ("Most Referrals - September 2026", "another_champions")]:
        cfg = copy.deepcopy(configs[1])
        cfg["data"]["title"] = title
        cfg["_origin_id"] = origin
        other.append(cfg)
    standalone = _saved_deck([copy.deepcopy(other[0])], tmp_path, chapter_theme)
    expected = _photo_boxes(standalone.slides[0])
    deck = _saved_deck(configs + other, tmp_path, chapter_theme)
    assert _photo_boxes(deck.slides[1]) == _photo_boxes(deck.slides[0])[:4]
    assert all(_photo_boxes(slide) == expected for slide in list(deck.slides)[2:])


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME], ids=["round", "rect"])
@pytest.mark.parametrize("count,capacity", [(3, 2), (9, None), (17, None)])
@pytest.mark.parametrize("mode", ["overlay", "replace"])
def test_selected_bound_champion_photo_group_keeps_category_geometry(tmp_path, chapter_theme, count, capacity, mode):
    photo = tmp_path / "fictional.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    configs = _planned_configs(count, photo, capacity)
    document = {"templateKey": "champions_auto", "meta": {"sourceStaticMode": mode},
                "background": {"type": "color", "value": "#EEEEEE"}, "elements": [],
                "slots": [{"name": "photos", "kind": "photo_grid",
                           "bbox": {"x": 1.0, "y": 1.5, "w": 9.0, "h": 3.8}},
                          {"name": "names", "kind": "body",
                           "bbox": {"x": 1.0, "y": 5.4, "w": 9.0, "h": 0.4}},
                          {"name": "subtitles", "kind": "body",
                           "bbox": {"x": 1.0, "y": 5.9, "w": 9.0, "h": 0.5}}]}
    deck = _saved_deck(configs, tmp_path, chapter_theme,
                       resolved_layouts={"slide_37_champions": document},
                       linked_layout_keys=[cfg["_origin_id"] for cfg in configs])
    pages = [_photo_boxes(slide) for slide in deck.slides]
    assert [len(page) for page in pages] == [len(cfg["data"]["members"]) for cfg in configs]
    assert len({box[2:] for page in pages for box in page}) == 1
    assert all(page == pages[0][:len(page)] for page in pages)
    _assert_card_prefixes(deck, [len(page) for page in pages])


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME], ids=["round", "rect"])
def test_direct_one_person_remainder_uses_first_slot_of_two_person_grid(tmp_path, chapter_theme):
    photo = tmp_path / "fictional.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    members = _planned_configs(2, photo)[0]["data"]["members"]
    prs = Presentation(THEME_PATH)
    with theme_build_context(chapter_theme):
        build_champions_auto_slide(prs, {"members": members}, layout_count=2)
        build_champions_auto_slide(prs, {"members": members[:1]}, layout_count=2)
    path = tmp_path / "remainder.pptx"
    prs.save(path)
    deck = Presentation(path)
    assert _photo_boxes(deck.slides[1]) == _photo_boxes(deck.slides[0])[:1]


@pytest.mark.parametrize("layout_count", [True, 1, 9, 2.5, "5"])
def test_direct_renderer_rejects_layout_counts_that_cannot_hold_the_page(layout_count):
    prs = Presentation(THEME_PATH)
    with pytest.raises(ValueError, match="layout_count"):
        build_champions_auto_slide(prs, {"members": [{"name": "A"}, {"name": "B"}]}, layout_count=layout_count)
    assert len(prs.slides) == 0


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME], ids=["round", "rect"])
@pytest.mark.parametrize("count,want_counts", [(9, [5, 4]), (17, [6, 6, 5])])
def test_full_generation_preserves_balanced_category_geometry_and_origin_keys(tmp_path, monkeypatch, chapter_theme, count, want_counts):
    import full_generation

    photo = tmp_path / "fictional.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    configs = _planned_configs(count, photo)
    monkeypatch.setattr(full_generation, "MEETING_SLIDES", [
        {"id": "slide_37_champions", "template": "champion", "fields": [], "order": 1}])
    path = tmp_path / "full-champions.pptx"
    result = full_generation.generate_full_deck({
        "slides": {cfg["_origin_id"]: {**cfg["data"], "_template_key": "champions_auto"} for cfg in configs},
        "enabled": {"slide_37_champions": True}, "slide_order": ["slide_37_champions"],
        "chapter_theme": chapter_theme,
    }, str(path))
    assert result.slides_count == len(want_counts)
    assert result.slide_keys == ["slide_37_champions"] * len(want_counts)
    deck = Presentation(path)
    pages = [_photo_boxes(slide) for slide in deck.slides]
    assert [len(page) for page in pages] == want_counts
    assert len({box[2:] for page in pages for box in page}) == 1
    assert all(page == pages[0][:len(page)] for page in pages)
    _assert_card_prefixes(deck, want_counts)


@pytest.mark.parametrize("bad_data", [
    {"title": 42, "members": [{"name": "Invalid title"}]},
    {"title": "Most Referrals - September 2026", "members": [{"name": "Over cap"}] * 9},
], ids=["invalid-title", "over-cap"])
def test_invalid_champion_page_does_not_change_or_block_a_valid_page(tmp_path, bad_data):
    photo = tmp_path / "fictional.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    configs = _planned_configs(4, photo)
    configs.insert(0, {"template": "champions_auto", "_origin_id": "slide_37_champions__2", "data": bad_data})
    path = tmp_path / "isolated.pptx"
    result = build_full_presentation(configs, str(path), isolate_slides=True)
    assert len(result._omitted_slides) == 1
    deck = Presentation(path)
    assert len(deck.slides) == 1
    assert len(_photo_boxes(deck.slides[0])) == 4
