"""Round 7 LT20 grid contracts: status rings, fixed cards, and raised titles."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest
from pptx import Presentation
from pptx.oxml.ns import qn
from pptx.util import Inches


PPT_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))

from templates_weekly import render_selected_member_master  # noqa: E402
from theme import THEME_PATH  # noqa: E402
from theme_runtime import theme_build_context  # noqa: E402
from theme_runtime import apply_theme_palette  # noqa: E402
from reference_member_cards import reference_card_geometry  # noqa: E402
from standard_people import render_standard_people_slide  # noqa: E402


EMU_PER_PT = 12700
RECT_THEME = {
    "id": "lt20-test",
    "name": "LT20 test",
    "chromeMode": "BASE_LAYOUT",
    "photoShape": "rect",
}
LEGACY_THEME = {"id": "legacy-test", "name": "Legacy test", "chromeMode": "LEGACY"}
NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}


def _slot(name, kind, x, y, w, h, **extra):
    return {"name": name, "kind": kind, "bbox": {"x": x, "y": y, "w": w, "h": h}, **extra}


def _member_master(template_key):
    slots = [
        _slot("title", "title", 1.0, 0.5, 8.0, 0.6),
        _slot("photo", "photo_grid", 1.099, 2.198, 3.25, 3.979, photoShape="rect", borderWidth=0),
        _slot("name", "names", 5.1, 2.5, 6.0, 0.6),
        _slot("business_type", "body", 5.1, 3.2, 6.0, 0.5),
        _slot("company", "body", 5.1, 3.8, 6.0, 0.5),
        _slot("next_presenter", "body", 5.1, 4.4, 6.0, 0.5),
        _slot("timer", "body", 1.099, 6.177, 0.963, 1.323),
    ]
    if template_key == "referrals_testimonials":
        slots.extend([
            _slot("referrals", "body", 5.1, 5.0, 1.0, 0.4),
            _slot("one_to_ones", "body", 6.3, 5.0, 1.0, 0.4),
            _slot("ceus", "body", 7.5, 5.0, 1.0, 0.4),
        ])
    return {"templateKey": template_key, "background": {"type": "color", "value": "#FFFFFF"},
            "elements": [], "slots": slots}


def _photo_line(slide):
    photo = next(shape for shape in slide.shapes if shape.has_text_frame and shape.text == "No Photo")
    return photo._element.spPr.find("a:ln", NS)


def _presentation():
    return Presentation(THEME_PATH)


def _ring_data(colour):
    return {
        "name": "Member", "photo": "", "business_type": "Category", "company": "Company",
        "next_presenter": "Next", "photo_ring_color": colour,
        "referrals": "1", "one_to_ones": "2", "ceus": "3",
    }


@pytest.mark.parametrize("template_key", ["weekly_presentation", "referrals_testimonials"])
@pytest.mark.parametrize("colour", ["#4CAF50", "#FF9800", "#F44336", "#5D6268"])
def test_lt20_member_status_ring_is_12pt_inside_even_when_master_has_zero_border(template_key, colour):
    """A zero neutral frame must not erase a BASE_LAYOUT status border."""
    prs = _presentation()
    with theme_build_context(RECT_THEME):
        assert render_selected_member_master(prs, template_key, _ring_data(colour), _member_master(template_key))
    line = _photo_line(prs.slides[0])
    assert line.get("w") == str(12 * EMU_PER_PT)
    assert line.get("algn") == "in"
    assert line.find("a:solidFill/a:srgbClr", NS).get("val") == colour[1:]


@pytest.mark.parametrize("template_key", ["weekly_presentation", "referrals_testimonials"])
def test_lt20_member_without_status_has_no_neutral_border(template_key):
    prs = _presentation()
    with theme_build_context(RECT_THEME):
        assert render_selected_member_master(prs, template_key, _ring_data(None), _member_master(template_key))
    line = _photo_line(prs.slides[0])
    assert line.get("w") is None
    assert line.find("a:noFill", NS) is not None


def test_legacy_member_master_keeps_the_zero_width_slot_override():
    """The LT20 status-ring exception is not allowed to change LEGACY XML."""
    prs = _presentation()
    with theme_build_context(LEGACY_THEME):
        assert render_selected_member_master(
            prs, "weekly_presentation", _ring_data("#4CAF50"), _member_master("weekly_presentation")
        )
    assert _photo_line(prs.slides[0]).get("w") is None


LT20_BODY = {"x": 0.667, "y": 2.15, "w": 10.9, "h": 4.15}
FIXED_PHOTO_SIZES = {
    2: (3.819, 4.243),
    3: (3.081, 3.423),
    4: (2.590, 2.878),
    5: (1.466, 1.628),
    6: (1.466, 1.628),
    7: (1.466, 1.628),
    8: (1.097, 1.218),
}


@pytest.mark.parametrize("count", range(2, 9))
def test_lt20_photo_size_is_fixed_per_count_despite_caption_content(count):
    """Changing caption values or requested detail fields must not resize photos."""
    sparse = reference_card_geometry(count, [], LT20_BODY, style="lt20")
    crowded = reference_card_geometry(
        count, ["assignment", "company"], LT20_BODY, style="lt20",
        caption_lines=[2, 2, 2], caption_sizes=[8, 8, 8],
    )
    expected = FIXED_PHOTO_SIZES[count]
    for geometry in (sparse, crowded):
        assert len(geometry["cards"]) == count
        assert all(
            card["portrait"]["bbox"]["w"] == pytest.approx(expected[0], abs=0.002)
            and card["portrait"]["bbox"]["h"] == pytest.approx(expected[1], abs=0.002)
            for card in geometry["cards"]
        )


def test_lt20_fixed_cards_reserve_three_caption_rows_when_a_detail_is_empty():
    """A company-only card keeps its company on row three, below an empty role row."""
    both = reference_card_geometry(6, ["assignment", "company"], LT20_BODY, style="lt20")
    company_only = reference_card_geometry(6, ["company"], LT20_BODY, style="lt20")
    both_company = both["cards"][0]["text"][2]["bbox"]
    only_company = company_only["cards"][0]["text"][1]["bbox"]
    assert only_company == both_company


@pytest.mark.parametrize(("title", "size"), [
    ("Chapter Partners", 35),
    ("Visitor Host team - Members", 33),
    ("Double Diamond Club Members", 29),
])
def test_lt20_multi_member_grid_title_uses_the_raised_sample_position(title, size):
    """Photo-grid titles sit above the header art and leave room for the fixed grid."""
    prs = _presentation()
    people = [{"name": "A", "detail": "Role", "company": "Company", "photo": ""},
              {"name": "B", "detail": "Role", "company": "Company", "photo": ""}]
    with theme_build_context(RECT_THEME):
        render_standard_people_slide(prs, title=title, people=people, detail_fields=["detail", "company"])
    title_shape = next(shape for shape in prs.slides[0].shapes if shape.has_text_frame and shape.text == title)
    assert title_shape.top == Inches(0.988)
    assert title_shape.height == Inches(0.677)
    assert title_shape.left + title_shape.width / 2 == pytest.approx(Inches(5.8295), abs=2)
    assert title_shape.left / Inches(1) >= 2.688
    assert (title_shape.left + title_shape.width) / Inches(1) <= 9.795
    assert title_shape.text_frame.paragraphs[0].font.size.pt == size


@pytest.mark.parametrize(("title", "size"), [
    ("Visitor Host team - Members", 33),
    ("Double Diamond Club Members", 29),
])
def test_lt20_grid_title_special_fit_survives_the_final_theme_title_pass(title, size):
    """The global title fitter must not overwrite the owner-approved reductions."""
    prs = _presentation()
    people = [{"name": "A", "detail": "Role", "company": "Company", "photo": ""},
              {"name": "B", "detail": "Role", "company": "Company", "photo": ""}]
    with theme_build_context(RECT_THEME):
        render_standard_people_slide(prs, title=title, people=people, detail_fields=["detail", "company"])
    apply_theme_palette(prs, {**RECT_THEME, "fontFamily": "Arial"})
    title_shape = next(shape for shape in prs.slides[0].shapes if shape.has_text_frame and shape.text == title)
    assert title_shape.text_frame.paragraphs[0].font.size.pt == size
