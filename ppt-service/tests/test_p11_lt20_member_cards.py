"""P1.1 LT20 member-card grid (rect mode): photo sizes for 1-8 people, caption fit, hero layout.

The grid area is the LT20 member-cards master slot: (0.667, 2.15, 10.9 x 4.15). The sizes below are pinned
so a change to the spacing constants is a visible, deliberate edit.
"""
import sys
from pathlib import Path

import pytest
from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.oxml.ns import qn

PPT_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from reference_member_cards import (  # noqa: E402
    lt20_card_width, lt20_grid_shape, lt20_line_height, reference_card_geometry,
)
from slide_templates import build_full_presentation  # noqa: E402
from templates_weekly import _member_width_in, _wrapped_line_count  # noqa: E402

EMU = 914400
BBOX = {"x": 0.667, "y": 2.15, "w": 10.9, "h": 4.15}
GRID_BBOX = {"x": 0.667, "y": 2.00, "w": 10.9, "h": 4.90}
RECT_THEME = {"id": "t", "name": "t", "chromeMode": "BASE_LAYOUT", "photoShape": "rect", "keepOutZones": []}
BASE_THEME = {"id": "t", "name": "t", "chromeMode": "BASE_LAYOUT"}


def lt20(count, fields, **kwargs):
    return reference_card_geometry(count, fields, BBOX, style="lt20", **kwargs)


def photo_size(count, fields, **kwargs):
    box = lt20(count, fields, **kwargs)["cards"][0]["portrait"]["bbox"]
    return round(box["w"], 3), round(box["h"], 3)


# Photo W x H (inches) under the LT20 bbox, aspect 0.90, one line per caption line.
SIZES_ONE_DETAIL = {  # name + one detail (company / assignment): the usual LT20 case
    1: (3.251, 3.979), 2: (3.846, 4.273), 3: (3.513, 3.904), 4: (2.590, 2.878),
    5: (1.596, 1.773), 6: (1.596, 1.773), 7: (1.596, 1.773), 8: (1.596, 1.773),
}
SIZES_NAME_ONLY = {
    1: (3.251, 3.979), 2: (4.080, 4.533), 3: (3.513, 3.904), 4: (2.590, 2.878),
    5: (1.830, 2.033), 6: (1.830, 2.033), 7: (1.830, 2.033), 8: (1.830, 2.033),
}
SIZES_TWO_DETAILS = {
    1: (3.251, 3.979), 2: (3.612, 4.013), 3: (3.513, 3.904), 4: (2.590, 2.878),
    5: (1.362, 1.513), 6: (1.362, 1.513), 7: (1.362, 1.513), 8: (1.362, 1.513),
}

# The P1.1 portrait floors are the owner-approved minimums.  Exercise the
# three-caption path (name + two details), which is where caption spacing
# previously collapsed the faces below their pre-spacing sizes.
P11_PHOTO_FLOORS = {
    2: (3.270, 3.633),
    # The diagonal footer moves the complete grid upward without reducing
    # these owner-approved minimum portrait dimensions.
    3: (2.750, 3.055),
    4: (2.590, 2.878),
    5: (1.357, 1.508), 6: (1.357, 1.508), 7: (1.357, 1.508),
    8: (0.750, 0.833),
}

# Hand-measured from the outer light-gray edge of the diagonal footer band in
# the 1600x900 LT20 chrome background.  At the standard grid's right edge
# (x=11.567in), its top is y=6.18in; cards need an additional 0.10in gap.
# This literal is intentionally independent from the production constants so
# the test catches a restored 6.90in grid bottom.
MEASURED_FOOTER_CLEAR_BOTTOM = 6.08

# Hand-measured from the chrome image.  Keep this independent from the
# production geometry so this test detects a grid that merely obeys a single
# right-edge cutoff while still entering the diagonal band elsewhere.
MEASURED_FOOTER_BAND_TOP_EDGE = (
    (6.00, 8.66), (9.00, 7.31), (11.567, 6.18), (13.333, 5.43),
)
REQUIRED_FOOTER_CLEARANCE = 0.10


def _measured_footer_band_top(right_edge):
    """Return the hand-measured diagonal band top at a box's right edge."""
    for (left_x, left_y), (right_x, right_y) in zip(
        MEASURED_FOOTER_BAND_TOP_EDGE, MEASURED_FOOTER_BAND_TOP_EDGE[1:],
    ):
        if right_edge <= right_x:
            ratio = (right_edge - left_x) / (right_x - left_x)
            return left_y + ratio * (right_y - left_y)
    return MEASURED_FOOTER_BAND_TOP_EDGE[-1][1]


def _assert_boxes_clear_the_diagonal_footer(boxes):
    """Every card artifact must remain 0.10in above its local band boundary."""
    for box in boxes:
        right_edge = box["x"] + box["w"]
        bottom = box["y"] + box["h"]
        limit = _measured_footer_band_top(right_edge) - REQUIRED_FOOTER_CLEARANCE
        assert bottom <= limit + 1e-4, (
            f"box ending at ({right_edge:.3f}, {bottom:.3f}) enters footer; "
            f"local limit is {limit:.3f}"
        )


@pytest.mark.parametrize("fields, table", [
    (["company"], SIZES_ONE_DETAIL), ([], SIZES_NAME_ONLY), (["category", "company"], SIZES_TWO_DETAILS),
])
@pytest.mark.parametrize("count", range(1, 9))
def test_photo_size_table_for_one_to_eight_people(count, fields, table):
    assert photo_size(count, fields) == pytest.approx(table[count], abs=1e-3)


@pytest.mark.parametrize("count", range(2, 9))
def test_three_caption_grid_photos_never_regress_below_the_p11_floors(count):
    """Shrinking a three-caption card below its P1.1 portrait floor is a visible regression."""
    width, height = photo_size(count, ["category", "company"])
    floor_width, floor_height = P11_PHOTO_FLOORS[count]
    assert width >= floor_width
    assert height >= floor_height


@pytest.mark.parametrize("caption_lines, caption_sizes", [
    ([1, 1, 1], [16, 12, 12]),
    ([2, 1, 1], [8, 12, 12]),
])
@pytest.mark.parametrize("count", range(2, 9))
def test_three_caption_grid_one_and_two_line_fallbacks_keep_the_p11_photo_floors(
    count, caption_lines, caption_sizes,
):
    """Photos are sized after each role's fitted caption size is known."""
    width, height = photo_size(
        count, ["category", "company"],
        caption_lines=caption_lines, caption_sizes=caption_sizes,
    )
    floor_width, floor_height = P11_PHOTO_FLOORS[count]
    assert width >= floor_width
    assert height >= floor_height


@pytest.mark.parametrize("count", [3, 8])
def test_band_limited_grid_counts_keep_every_photo_and_caption_above_the_footer(count):
    """The diagonal footer must not obscure the count-3 champions or count-8 cards."""
    for card in lt20(count, ["category", "company"])["cards"]:
        boxes = [card["portrait"]["bbox"], *(entry["bbox"] for entry in card["text"])]
        assert max(box["y"] + box["h"] for box in boxes) <= MEASURED_FOOTER_CLEAR_BOTTOM


@pytest.mark.parametrize("count", range(2, 9))
def test_every_lt20_member_grid_box_clears_its_piecewise_footer_boundary(count):
    """No portrait or caption may enter the diagonal footer at its own x-position."""
    boxes = []
    for card in lt20(count, ["category", "company"])["cards"]:
        boxes.extend((card["portrait"]["bbox"], *(entry["bbox"] for entry in card["text"])))
    _assert_boxes_clear_the_diagonal_footer(boxes)


# --- patterns and spacing ---------------------------------------------------------------------------

@pytest.mark.parametrize("count, rows", [
    (2, [2]), (3, [3]), (4, [4]), (5, [3, 2]), (6, [3, 3]), (7, [4, 3]), (8, [4, 4]),
])
def test_row_patterns_are_unchanged(count, rows):
    assert lt20(count, ["company"])["rows"] == rows
    assert lt20_grid_shape(count)[1] == rows
    # ... and are the same ones the reference style uses.
    assert reference_card_geometry(count, ["company"], BBOX)["rows"] == rows


@pytest.mark.parametrize("count", range(2, 9))
def test_photos_are_aspect_090_inside_the_bbox_with_the_lt20_gaps(count):
    geometry = lt20(count, ["company"])
    cards = geometry["cards"]
    card_w = lt20_card_width(count, BBOX)
    caption_h = 0.10 + lt20_line_height(16) + lt20_line_height(12) + 0.06
    assert len(cards) == count
    for card in cards:
        photo = card["portrait"]["bbox"]
        assert photo["w"] / photo["h"] == pytest.approx(0.90, abs=1e-3)
        assert photo["w"] <= card_w + 1e-4
        assert BBOX["x"] - 1e-4 <= photo["x"] and photo["x"] + photo["w"] <= BBOX["x"] + BBOX["w"] + 1e-4
        # Footer safety may lift the whole grid above its nominal body, but it
        # must retain the title's 0.10in clearance and stay above the footer.
        assert photo["y"] >= 1.15 - 1e-4
        assert card["bbox"]["y"] + card["bbox"]["h"] <= GRID_BBOX["y"] + GRID_BBOX["h"] + 1e-4
        name = card["text"][0]["bbox"]
        assert name["y"] - (photo["y"] + photo["h"]) == pytest.approx(0.10, abs=1e-3)   # photo -> name
        assert name["x"] == pytest.approx(card["bbox"]["x"], abs=1e-4) and name["w"] == pytest.approx(card_w, abs=1e-3)
        assert card["bbox"]["h"] == pytest.approx(photo["h"] + caption_h, abs=1e-3)
    rows = {}
    for card in cards:
        rows.setdefault(round(card["bbox"]["y"], 3), []).append(card)
    ordered = [rows[key] for key in sorted(rows)]
    for row in ordered:  # column gap 0.18 between cards of a row
        for left, right in zip(row, row[1:]):
            assert right["bbox"]["x"] - (left["bbox"]["x"] + left["bbox"]["w"]) == pytest.approx(0.18, abs=1e-3)
    for upper, lower in zip(ordered, ordered[1:]):  # row gap 0.10
        assert lower[0]["bbox"]["y"] - (upper[0]["bbox"]["y"] + upper[0]["bbox"]["h"]) == pytest.approx(0.10, abs=1e-3)


@pytest.mark.parametrize("count", range(2, 9))
def test_caption_boxes_have_visible_clearance_in_every_lt20_grid_count(count):
    """Removing the 0.06in visible-caption clearance contract must fail here."""
    cards = lt20(count, ["category", "company"])["cards"]
    for card in cards:
        photo = card["portrait"]["bbox"]
        captions = [entry["bbox"] for entry in card["text"]]
        assert captions[0]["y"] - (photo["y"] + photo["h"]) >= 0.10 - 1e-4
        for upper, lower in zip(captions, captions[1:]):
            assert lower["y"] - (upper["y"] + upper["h"]) >= 0.06 - 1e-4

    rows = {}
    for card in cards:
        rows.setdefault(round(card["portrait"]["bbox"]["y"], 3), []).append(card)
    ordered = [rows[key] for key in sorted(rows)]
    for upper, lower in zip(ordered, ordered[1:]):
        upper_bottom = max(card["text"][-1]["bbox"]["y"] + card["text"][-1]["bbox"]["h"] for card in upper)
        lower_top = min(card["portrait"]["bbox"]["y"] for card in lower)
        assert lower_top - upper_bottom >= 0.10 - 1e-4


def test_hero_caption_blocks_have_visible_tenth_inch_clearance():
    captions = lt20(1, ["category", "company"])["cards"][0]["text"]
    for upper, lower in zip(captions, captions[1:]):
        upper_box, lower_box = upper["bbox"], lower["bbox"]
        assert lower_box["y"] - (upper_box["y"] + upper_box["h"]) >= 0.10 - 1e-4


@pytest.mark.parametrize("count", range(2, 9))
def test_every_row_is_centred_and_the_grid_keeps_title_clearance(count):
    cards = lt20(count, ["company"])["cards"]
    rows = {}
    for card in cards:
        rows.setdefault(round(card["bbox"]["y"], 3), []).append(card["bbox"])
    centre_x = BBOX["x"] + BBOX["w"] / 2
    for row in rows.values():  # includes the partial last row of 5 and 7
        assert (row[0]["x"] + row[-1]["x"] + row[-1]["w"]) / 2 == pytest.approx(centre_x, abs=2e-3)
    assert min(card["bbox"]["y"] for card in cards) >= 1.15 - 1e-4


def test_partial_rows_are_centred_not_left_aligned():
    five = lt20(5, ["company"])["cards"]
    assert five[3]["bbox"]["x"] > five[0]["bbox"]["x"] + 0.5  # the two on the second row sit between columns
    assert five[3]["bbox"]["x"] == pytest.approx(five[0]["bbox"]["x"] + (five[0]["bbox"]["w"] + 0.18) / 2, abs=2e-3)


def test_reserving_two_caption_lines_shrinks_every_photo_uniformly():
    one = photo_size(6, ["company"])
    two = photo_size(6, ["company"], caption_lines=[1, 2])
    both = photo_size(6, ["company"], caption_lines=[2, 2])
    assert two[1] == pytest.approx(one[1] - lt20_line_height(12), abs=1e-3)
    assert both[1] == pytest.approx(one[1] - lt20_line_height(12) - lt20_line_height(16), abs=1e-3)
    assert {box["portrait"]["bbox"]["h"] for box in lt20(6, ["company"], caption_lines=[1, 2])["cards"]} == {
        lt20(6, ["company"], caption_lines=[1, 2])["cards"][0]["portrait"]["bbox"]["h"]}


def test_hero_geometry_follows_the_sample_slides():
    (card,) = lt20(1, ["category", "company"])["cards"]
    photo = card["portrait"]["bbox"]
    assert photo["x"] == pytest.approx(BBOX["x"] + 0.432, abs=1e-4)
    assert photo["y"] == pytest.approx(BBOX["y"] + 0.048, abs=1e-4)
    assert photo["h"] == pytest.approx(3.979, abs=1e-4)
    assert photo["w"] == pytest.approx(0.817 * 3.979, abs=1e-3)
    text_x = photo["x"] + photo["w"] + 0.755
    name, role, company = card["text"]
    for entry in card["text"]:
        assert entry["bbox"]["x"] == pytest.approx(text_x, abs=1e-3)
        assert entry["bbox"]["x"] + entry["bbox"]["w"] == pytest.approx(BBOX["x"] + BBOX["w"], abs=1e-3)
    assert name["bbox"]["y"] == pytest.approx(3.433, abs=1e-3) and name["max_pt"] == 45
    assert role["bbox"]["y"] == pytest.approx(4.262, abs=1e-3) and role["max_pt"] == 25
    assert company["bbox"]["y"] == pytest.approx(4.904, abs=1e-3) and company["max_pt"] == 30


def test_hero_photo_height_is_capped_by_a_short_body():
    short = reference_card_geometry(1, ["company"], {"x": 0.667, "y": 2.15, "w": 10.9, "h": 3.0}, style="lt20")
    assert short["cards"][0]["portrait"]["bbox"]["h"] == pytest.approx(2.9, abs=1e-3)


def test_default_style_is_the_unchanged_reference_style():
    for count in range(1, 9):
        assert reference_card_geometry(count, ["company"], BBOX) == reference_card_geometry(
            count, ["company"], BBOX, style="reference")
    with pytest.raises(ValueError):
        reference_card_geometry(2, ["company"], BBOX, style="nope")


# --- rendered decks ---------------------------------------------------------------------------------

def _deck(theme, people, *, mode="COMPANY_ONLY", slot_extra=None, photo=""):
    from test_member_card_grid import _member_card_document
    document = _member_card_document(capacity=8, detail_mode="assignment", member_identity=True)
    slot = document["slots"][0]
    slot["framePolicy"]["referenceLayout"] = True
    slot.update({"bbox": dict(BBOX), "nameFont": {"family": "Arial", "size": 16, "weight": 700, "color": "#C8102E"},
                 "detailFont": {"family": "Arial", "size": 12, "weight": 400, "color": "#222222"},
                 **(slot_extra or {})})
    for person in people:
        person.setdefault("photo", photo)
    return Presentation(build_full_presentation(
        [{"template": "multi_person", "_origin_id": "team", "data": {
            "title": "Team", "roleDisplayMode": mode, "people": people}}],
        resolved_layouts={"team": document}, linked_layout_keys=["team"], chapter_theme=theme,
    ))


def _people(count, **overrides):
    return [{"name": f"Member {i}", "assignment": f"Assignment {i}", "company": f"Company {i}",
             "category": f"Category {i}", **overrides} for i in range(1, count + 1)]


def _holders(slide):
    return [s for s in slide.shapes if s.has_text_frame and s.text_frame.text == "No Photo"]


def _text(slide, value):
    return next(s for s in slide.shapes if s.has_text_frame and s.text_frame.text == value)


def _size_pt(shape):
    return shape.text_frame.paragraphs[0].font.size.pt


@pytest.mark.parametrize("count", range(2, 9))
def test_rendered_placeholders_match_the_pinned_sizes(count):
    deck = _deck(RECT_THEME, _people(count))
    holders = _holders(deck.slides[0])
    assert len(holders) == count
    width, height = SIZES_ONE_DETAIL[count]
    for holder in holders:
        assert holder.width / EMU == pytest.approx(width, abs=2e-3)
        assert holder.height / EMU == pytest.approx(height, abs=2e-3)


@pytest.mark.parametrize("count", range(2, 9))
def test_captions_are_arial_16_bold_and_12_regular_when_they_fit(count):
    slide = _deck(RECT_THEME, _people(count)).slides[0]
    for i in range(1, count + 1):
        name, company = _text(slide, f"Member {i}"), _text(slide, f"Company {i}")
        assert (_size_pt(name), name.text_frame.paragraphs[0].font.bold) == (16, True)
        assert _size_pt(company) == 12
        assert name.text_frame.paragraphs[0].font.name == "Arial"


def _assert_nothing_overflows(slide, people_count):
    for shape in slide.shapes:
        if not shape.has_text_frame or not shape.text_frame.text.startswith(("Member", "Company", "Chandra", "Extra")):
            continue
        font = shape.text_frame.paragraphs[0].font
        size, bold, text = font.size.pt, bool(font.bold), shape.text_frame.text
        lines = _wrapped_line_count(text, size, shape.width / EMU, "Arial", bold)
        assert lines * size * 1.10 / 72 <= shape.height / EMU + 1e-6, text
        assert text == text.strip() and "..." not in text and "…" not in text  # never truncated


@pytest.mark.parametrize("count", range(2, 9))
def test_every_lt20_champion_box_clears_its_piecewise_footer_boundary(count):
    """Champion slides use the shared LT20 grid and must meet the same band rule."""
    from templates_champions import build_champions_auto_slide
    from theme import THEME_PATH
    from theme_runtime import theme_build_context

    prs = Presentation(THEME_PATH)
    with theme_build_context(RECT_THEME):
        slide = build_champions_auto_slide(prs, {"members": _people(count)})
    boxes = [
        {"x": shape.left / EMU, "y": shape.top / EMU, "w": shape.width / EMU, "h": shape.height / EMU}
        for shape in slide.shapes
        if shape.has_text_frame
        and shape.text_frame.text.startswith(("Member", "Company", "Category", "No Photo"))
    ]
    assert len(boxes) == count * 4
    _assert_boxes_clear_the_diagonal_footer(boxes)


def test_a_long_caption_shrinks_to_fit_one_line_before_anything_else_changes():
    people = _people(6)
    people[2]["name"] = "Chandrasekhar Venkataraghavan"
    slide = _deck(RECT_THEME, people).slides[0]
    long_name = _text(slide, "Chandrasekhar Venkataraghavan")
    assert 8 <= _size_pt(long_name) < 16
    card_w = lt20_card_width(6, BBOX)
    assert _member_width_in(long_name.text_frame.text, _size_pt(long_name), "Arial", True) <= card_w
    # Fitted one-line captions use their emitted size when sizing the photo.
    expected = photo_size(6, ["company"], caption_sizes=[_size_pt(long_name), 12])[1]
    assert _holders(slide)[0].height / EMU == pytest.approx(expected, abs=2e-3)
    _assert_nothing_overflows(slide, 6)


def test_a_caption_that_cannot_fit_at_the_floor_reserves_two_lines_on_every_card():
    people = _people(6)
    people[1]["company"] = "Extraordinarily Long Company Name Private Limited " * 4
    slide = _deck(RECT_THEME, people).slides[0]
    holders = _holders(slide)
    one_line = SIZES_ONE_DETAIL[6][1]
    long_company = next(s for s in slide.shapes if s.has_text_frame and s.text_frame.text.startswith("Extraordinarily"))
    short_company = _text(slide, "Company 1")
    expected = photo_size(
        6, ["company"], caption_lines=[1, 2], caption_sizes=[16, _size_pt(long_company)],
    )[1]
    assert expected >= P11_PHOTO_FLOORS[6][1]
    assert len({h.height for h in holders}) == 1  # uniform
    assert holders[0].height / EMU == pytest.approx(expected, abs=2e-3)
    assert long_company.height == short_company.height  # every card reserves the same fitted two-line box
    assert long_company.text_frame.text == people[1]["company"]  # whole value kept
    _assert_nothing_overflows(slide, 6)


def test_hero_slide_uses_the_hero_sizes_and_ignores_the_slot_caption_size():
    people = _people(1)
    slide = _deck(RECT_THEME, people, mode="COMPANY_ONLY", slot_extra={
        "nameFont": {"family": "Arial", "size": 16, "weight": 700, "color": "#C8102E"}}).slides[0]
    (holder,) = _holders(slide)
    assert holder.height / EMU == pytest.approx(3.979, abs=2e-3)
    assert holder.width / holder.height == pytest.approx(0.817, abs=1e-3)
    name, company = _text(slide, "Member 1"), _text(slide, "Company 1")
    assert _size_pt(name) == 45 and _size_pt(company) == 30
    assert str(name.text_frame.paragraphs[0].font.color.rgb) == "595959"
    assert str(company.text_frame.paragraphs[0].font.color.rgb) == "C8102E"
    assert name.left == company.left and name.left / EMU == pytest.approx(
        holder.left / EMU + holder.width / EMU + 0.755, abs=2e-3)
    assert name.top / EMU == pytest.approx(3.433, abs=2e-3)
    assert name.text_frame.paragraphs[0].alignment is not None


def test_hero_long_name_shrinks_inside_its_box_without_truncation():
    people = _people(1)
    people[0]["name"] = "Chandrasekhar Venkataraghavan Subramaniam Iyer"
    slide = _deck(RECT_THEME, people).slides[0]
    name = _text(slide, people[0]["name"])
    size = _size_pt(name)
    assert size < 45
    assert _wrapped_line_count(name.text_frame.text, size, name.width / EMU, "Arial", True) * size * 1.1 / 72 <= name.height / EMU + 1e-6


def test_hero_role_and_company_sizes_follow_the_field():
    people = _people(1)
    slide = _deck(RECT_THEME, people, mode="ROLE_TITLE").slides[0]
    assert _size_pt(_text(slide, "Assignment 1")) == 25


@pytest.mark.parametrize("count", [1, 2, 5, 8])
def test_placeholders_are_plain_rectangles_and_slot_shape_border_are_ignored(count):
    deck = _deck(RECT_THEME, _people(count), slot_extra={"photoShape": "circle", "borderColor": "#FF0000", "borderWidth": 4})
    holders = _holders(deck.slides[0])
    assert len(holders) == count
    for holder in holders:
        assert holder._element.spPr.find(qn("a:prstGeom")).get("prst") == "rect"
        assert holder._element.spPr.find(qn("a:ln")).find(qn("a:noFill")) is not None


def test_member_card_pictures_are_rectangles_cropped_for_their_frame(tmp_path):
    path = tmp_path / "p.png"
    Image.new("RGB", (800, 1000), "#2457A6").save(path)
    deck = _deck(RECT_THEME, _people(6), photo=str(path),
                 slot_extra={"photoShape": "circle", "borderColor": "#FF0000", "borderWidth": 4})
    pics = [s for s in deck.slides[0].shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE and s.image.size == (800, 1000)]
    assert len(pics) == 6
    for pic in pics:
        assert pic._element.spPr.find(qn("a:prstGeom")).get("prst") == "rect"
        assert pic._element.spPr.find(qn("a:ln")).find(qn("a:noFill")) is not None
        vis_w = 800 * (1 - pic.crop_left - pic.crop_right)
        vis_h = 1000 * (1 - pic.crop_top - pic.crop_bottom)
        assert abs((pic.width / pic.height) / (vis_w / vis_h) - 1) <= 0.01


def test_slot_photo_shape_and_border_still_apply_outside_rect_mode(tmp_path):
    path = tmp_path / "p.png"
    Image.new("RGB", (800, 1000), "#2457A6").save(path)
    deck = _deck(BASE_THEME, _people(6), photo=str(path),
                 slot_extra={"photoShape": "circle", "borderColor": "#FF0000", "borderWidth": 4})
    pics = [s for s in deck.slides[0].shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE and s.image.size == (800, 1000)]
    assert pics and all(p._element.spPr.find(qn("a:prstGeom")).get("prst") == "ellipse" for p in pics)
    assert all(str(p.line.color.rgb) == "FF0000" for p in pics)


@pytest.mark.parametrize("count", [1, 3, 5, 8])
def test_base_layout_without_photo_shape_keeps_the_reference_grid(count):
    """BASE_LAYOUT without photoShape and plain LEGACY lay the cards out exactly as today."""
    def geometry(theme):
        slide = _deck(theme, _people(count)).slides[0]
        return sorted((s.text_frame.text, s.left, s.top, s.width, s.height)
                      for s in slide.shapes if s.has_text_frame and s.text_frame.text.startswith(("Member", "Company", "No Photo")))
    assert geometry(BASE_THEME) == geometry(None)
