"""CH-EQ: saved PPTX pages of one category share its largest-page grid."""
import copy
import json
import sys
import subprocess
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


def _photo_rows(boxes):
    """Return photo rows in reading order from a saved deck page."""
    by_top = {}
    for box in boxes:
        by_top.setdefault(box[1], []).append(box)
    return [sorted(row) for _, row in sorted(by_top.items())]


def _row_centre(row):
    left = row[0][0]
    right = row[-1][0] + row[-1][2]
    return (left + right) / 2


def _assert_shared_grid_is_centred(pages):
    """Category pages retain the full grid's sizes and row Y coordinates.

    The final occupied row may have fewer cards, but it must still share the
    full grid's horizontal axis.  A renderer that simply zips members to the
    complete grid's first slots leaves that row visibly left-aligned.
    """
    reference_rows = _photo_rows(pages[0])
    reference_tops = [row[0][1] for row in reference_rows]
    reference_sizes = {box[2:] for box in pages[0]}
    reference_axis = _row_centre(reference_rows[0])
    for page in pages:
        rows = _photo_rows(page)
        assert [row[0][1] for row in rows] == reference_tops
        assert {box[2:] for box in page} == reference_sizes
        # python-pptx serializes rect-grid fractional inches to integer EMUs;
        # the measured round-trip drift is at most four EMUs (0.000004 in).
        assert all(abs(_row_centre(row) - reference_axis) <= 4 for row in rows)


def _saved_deck(configs, tmp_path, chapter_theme, **kwargs):
    raw = build_full_presentation(configs, chapter_theme=chapter_theme, **kwargs)
    deck_path = tmp_path / "champions.pptx"
    deck_path.write_bytes(raw.getvalue())
    return Presentation(deck_path)


def _real_designation_configs(count, photo, template="champions_auto", capacity=6, fields=None, crops=False):
    """Run the leased JS core, rather than manufacturing balanced pages."""
    source = """
      import { buildDesignationSlidesCore } from './src/lib/ppt/generators/designation-core.mjs';
      import { buildSlideData, resolveUploadPath } from './src/lib/ppt/types.ts';
      const members = Array.from({ length: Number(process.argv[1]) }, (_, index) => ({
        id: `member-${index}`, firstName: 'Champion', lastName: String(index + 1).padStart(2, '0'),
        company: 'Acorn Studio', category: 'Design', status: 'ACTIVE',
        profile: { memberPhotoUrl: process.argv[2], ...(process.argv[6] === 'true' ? {
          photoCropX: 0.35, photoCropY: 0.6, photoCropZoom: 1.25,
        } : {}) },
      }));
      const slides = {};
      const template = process.argv[3];
      buildDesignationSlidesCore(slides, [{ role: {
        name: 'Fixture Role', maxPerSlide: Number(process.argv[4]),
        fieldsUnderPhoto: JSON.parse(process.argv[5]),
        slideMappings: [{ slideId: 'fixture_role', templateKey: template }],
      }, members }], {
        buildSlideData, resolveUploadPath, lookupCatalogTemplateKey: () => undefined,
      });
      process.stdout.write(JSON.stringify(Object.entries(slides).map(([key, data]) => ({
        template, _origin_id: key, data,
      }))));
    """
    output = subprocess.run(["node", "--input-type=module", "-e", source, str(count), str(photo), template, str(capacity),
                             json.dumps(fields), str(crops).lower()],
                            cwd=SERVICE.parent, capture_output=True, text=True, check=True)
    return json.loads(output.stdout)


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME], ids=["circle", "rect"])
@pytest.mark.parametrize("count,want_counts", [(1, [1]), (2, [2]), (3, [3]), (4, [2, 2]),
                                              (5, [5]), (6, [6]), (7, [4, 3]), (8, [4, 4])])
def test_real_designation_core_1_to_8_pages_keep_existing_photo_geometry(tmp_path, chapter_theme, count, want_counts):
    """Synthetic local PPTX shape proof; no native PowerPoint acceptance."""
    photo = tmp_path / "fictional-role.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    configs = _real_designation_configs(count, photo)
    assert [len(config["data"]["members"]) for config in configs] == want_counts
    deck = _saved_deck(configs, tmp_path, chapter_theme)
    pages = [_photo_boxes(slide) for slide in deck.slides]
    assert [len(page) for page in pages] == want_counts
    # Keep the existing largest-page renderer's photo dimensions on all pages.
    reference = _saved_deck(_manual_category_pages([4 if count == 4 else max(want_counts)], photo),
                            tmp_path, chapter_theme)
    sizes = {box[2:] for box in _photo_boxes(reference.slides[0])}
    assert all({box[2:] for box in page} == sizes for page in pages)
    names = [shape.text for slide in deck.slides for shape in slide.shapes
             if shape.has_text_frame and shape.text.startswith("Champion ")
             and shape.text != "Champion of the Month"]
    assert names == [f"Champion {index:02d}" for index in range(1, count + 1)]


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME], ids=["circle", "rect"])
def test_four_holder_split_preserves_presplit_physical_photo_size(tmp_path, chapter_theme):
    """The designation split retains the old four-person physical portrait."""
    photo = tmp_path / "fictional-role.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    before = _saved_deck(_manual_category_pages([4], photo), tmp_path, chapter_theme)
    after = _saved_deck(_real_designation_configs(4, photo), tmp_path, chapter_theme)
    before_sizes = {box[2:] for box in _photo_boxes(before.slides[0])}
    after_sizes = {box[2:] for slide in after.slides for box in _photo_boxes(slide)}
    assert after_sizes == before_sizes
    pages = [_photo_boxes(slide) for slide in after.slides]
    assert [len(page) for page in pages] == [2, 2]
    reference_axis = _row_centre(_photo_rows(_photo_boxes(before.slides[0]))[0])
    for page in pages:
        assert abs(_row_centre(_photo_rows(page)[0]) - reference_axis) <= 4
    assert not any(shape.has_text_frame and shape.text == ''
                   for slide in after.slides for shape in slide.shapes)


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME], ids=["circle", "rect"])
@pytest.mark.parametrize("mode", ["overlay", "replace"])
def test_real_role_layout_contract_survives_selected_photo_master(tmp_path, chapter_theme, mode):
    photo = tmp_path / "fictional-role.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    document = {"templateKey": "champions_auto", "meta": {"sourceStaticMode": mode},
                "background": {"type": "color", "value": "#EEEEEE"}, "elements": [],
                "slots": [{"name": "photos", "kind": "photo_grid",
                           "bbox": {"x": 1.0, "y": 1.5, "w": 9.0, "h": 3.8}}]}
    kwargs = {"resolved_layouts": {"fixture_role": document},
              "linked_layout_keys": ["fixture_role", "fixture_role__2"]}
    before_config = _manual_category_pages([4], photo)[0]
    before_config['_origin_id'] = 'fixture_role'
    before = _saved_deck([before_config], tmp_path, chapter_theme, **kwargs)
    after = _saved_deck(_real_designation_configs(4, photo), tmp_path, chapter_theme, **kwargs)
    sizes = {box[2:] for box in _photo_boxes(before.slides[0])}
    assert [len(_photo_boxes(slide)) for slide in after.slides] == [2, 2]
    assert all({box[2:] for box in _photo_boxes(slide)} == sizes for slide in after.slides)


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME], ids=["circle", "rect"])
def test_real_role_layout_contract_survives_full_generation(tmp_path, monkeypatch, chapter_theme):
    import full_generation
    photo = tmp_path / "fictional-role.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    configs = _real_designation_configs(4, photo)
    monkeypatch.setattr(full_generation, 'MEETING_SLIDES', [
        {'id': 'fixture_role', 'template': 'champions_auto', 'fields': [], 'order': 1}])
    path = tmp_path / 'full-role.pptx'
    result = full_generation.generate_full_deck({
        'slides': {config['_origin_id']: config['data'] for config in configs},
        'enabled': {'fixture_role': True}, 'slide_order': ['fixture_role'],
        'chapter_theme': chapter_theme,
    }, str(path))
    assert result.slides_count == 2
    deck = Presentation(path)
    assert [len(_photo_boxes(slide)) for slide in deck.slides] == [2, 2]
    before = _saved_deck(_manual_category_pages([4], photo), tmp_path, chapter_theme)
    assert {box[2:] for slide in deck.slides for box in _photo_boxes(slide)} == {
        box[2:] for box in _photo_boxes(before.slides[0])}


def _manual_category_pages(page_counts, photo):
    """One category split into the exact remainder cases under review."""
    member_number = 1
    configs = []
    for page_number, count in enumerate(page_counts, start=1):
        members = []
        for _ in range(count):
            members.append({
                "name": f"Champion {member_number:02d}",
                "company": "Acorn Studio",
                "category": "Design",
                "photo": str(photo),
            })
            member_number += 1
        configs.append({
            "template": "champions_auto",
            "_origin_id": f"manual_champions__{page_number}",
            "data": {"title": "Most Referrals - October 2026", "members": members},
        })
    return configs


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME], ids=["circle", "rect"])
@pytest.mark.parametrize(("page_counts", "row_counts"), [
    # Role slides and category remainder balanced splits:
    # 4 people (capacity 2) -> 2+2, 7 people (capacity 6) -> 4+3, 8 people (capacity 6) -> 4+4
    ([2, 2], [[2], [2]]),
    ([4, 3], [[4], [3]]),
    ([4, 4], [[4], [4]]),
    # A four-person continuation of the 3+2 category grid occupies both
    # existing rows as 2+2.  It must not look like three cards above one.
    ([5, 4], [[3, 2], [2, 2]]),
    ([6, 5], [[3, 3], [3, 2]]),
    ([8, 7], [[4, 4], [4, 3]]),
])
def test_category_remainders_centre_rows_without_changing_shared_grid(
    tmp_path, chapter_theme, page_counts, row_counts,
):
    """The 5+4, 6+5, and 8+7 regression cases keep one shared grid size."""
    photo = tmp_path / "fictional-champion.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    configs = _manual_category_pages(page_counts, photo)
    deck = _saved_deck(configs, tmp_path, chapter_theme)
    pages = [_photo_boxes(slide) for slide in deck.slides]

    assert [len(page) for page in pages] == page_counts
    assert [[len(row) for row in _photo_rows(page)] for page in pages] == row_counts
    _assert_shared_grid_is_centred(pages)

    names = [shape.text for slide in deck.slides for shape in slide.shapes
             if shape.has_text_frame and shape.text.startswith("Champion ")]
    assert names == [f"Champion {number:02d}" for number in range(1, sum(page_counts) + 1)]
    name_sizes = [shape.text_frame.paragraphs[0].font.size.pt
                  for slide in deck.slides for shape in slide.shapes
                  if shape.has_text_frame and shape.text.startswith("Champion ")]
    assert len(set(name_sizes)) == 1


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME, ROUND_THEME], ids=["round", "rect", "theme-round"])
def test_nine_way_tie_keeps_five_person_photo_boxes_and_centres_four_person_remainder(tmp_path, chapter_theme):
    photo = tmp_path / "fictional-champion.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    configs = _planned_configs(9, photo)
    assert [len(cfg["data"]["members"]) for cfg in configs] == [5, 4]
    deck = _saved_deck(configs, tmp_path, chapter_theme)
    pages = [_photo_boxes(slide) for slide in deck.slides]
    assert [len(page) for page in pages] == [5, 4]
    print("saved PPTX photo boxes (EMU):", pages)
    assert len({box[2:] for page in pages for box in page}) == 1, pages
    assert [len(row) for page in pages for row in _photo_rows(page)] == [3, 2, 2, 2]
    _assert_shared_grid_is_centred(pages)
    for cfg, slide in zip(configs, deck.slides):
        text = [s.text for s in slide.shapes if s.has_text_frame]
        assert cfg["data"]["title"] in text
        assert not any("Page " in value for value in text)
        names = [value for value in text if value.startswith("Champion ")]
        assert names == [member["name"] for member in cfg["data"]["members"]]


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME, ROUND_THEME], ids=["round", "rect", "theme-round"])
@pytest.mark.parametrize("count,want_counts", [(13, [7, 6]), (16, [8, 8]), (17, [6, 6, 5]), (25, [7, 6, 6, 6])])
def test_balanced_category_pages_keep_largest_page_grid_centred(count, want_counts, chapter_theme, tmp_path):
    photo = tmp_path / "fictional.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    configs = _planned_configs(count, photo)
    assert [len(cfg["data"]["members"]) for cfg in configs] == want_counts
    deck = _saved_deck(configs, tmp_path, chapter_theme)
    pages = [_photo_boxes(slide) for slide in deck.slides]
    assert [len(page) for page in pages] == want_counts
    assert len({box[2:] for page in pages for box in page}) == 1
    _assert_shared_grid_is_centred(pages)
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
    _assert_shared_grid_is_centred([_photo_boxes(deck.slides[0]), _photo_boxes(deck.slides[1])])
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
    _assert_shared_grid_is_centred(pages)


@pytest.mark.parametrize("chapter_theme", [None, RECT_THEME], ids=["round", "rect"])
def test_direct_one_person_remainder_centres_inside_the_two_person_grid(tmp_path, chapter_theme):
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
    pages = [_photo_boxes(slide) for slide in deck.slides]
    assert [len(page) for page in pages] == [2, 1]
    _assert_shared_grid_is_centred(pages)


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
    _assert_shared_grid_is_centred(pages)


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
