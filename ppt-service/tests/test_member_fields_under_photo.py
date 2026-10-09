"""G3: exact captions, unchanged geometry, company slot, measured full text."""
import sys
import json
from functools import lru_cache
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import pytest
from pptx import Presentation
from fields_fixtures import CHOICES, people, render, synthetic_photo
from reference_member_cards import LT20_FIXED_PHOTO_SIZES
from templates_weekly import _member_width_in, _TEXT_LINE_HEIGHT


def text_shapes(raw):
    return [s for slide in Presentation(raw).slides for s in slide.shapes if s.has_text_frame and s.text]


def photos(raw):
    return [[s.left, s.top, s.width, s.height] for slide in Presentation(raw).slides for s in slide.shapes if s.shape_type == 13]


@lru_cache(maxsize=1)
def saved_baseline():
    return json.loads((Path(__file__).parent / "fixtures" / "fields_legacy_1e8dc972.json").read_text(encoding="utf-8"))["cases"]


def saved_photos(builder, count):
    return [s["box"] for slide in saved_baseline()[f"{builder}/{count}/COMPANY_INFO"] for s in slide if s["type"] == 13]


def box(s):
    return [s.left, s.top, s.width, s.height]


def explicit_data(builder, count, fields, photo, long=False):
    rows = people(count, photo)
    if long:
        for index, p in enumerate(rows):
            # Inputs already follow the existing deck-wide title-case rule.
            p.update(name=("W" + "w" * 58 + str(index)), company="M" + "m" * 199)
    data = {"title": "Synthetic Team", "roleDisplayMode": "COMPANY_INFO", "memberFields": fields}
    if builder in ("standard", "multi_person", "linked_reference", "linked_v1"):
        return {**data, "people": rows}
    return {**data, **rows[0], "subtitle": "Forbidden Legacy Subtitle", "sponsor_name": rows[0]["name"], "company_name": rows[0]["company"]}


@pytest.mark.parametrize("builder", ["standard", "multi_person", "linked_reference"])
@pytest.mark.parametrize("count", range(1, 9))
@pytest.mark.parametrize("fields", CHOICES)
def test_five_choices_exact_text_and_fixed_photos(builder, count, fields, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = explicit_data(builder, count, fields, photo)
    result = render(builder, data)
    expected = ["Synthetic Team"]
    for row in data["people"]:
        expected += [row["name"]]
        expected += [row[k] for k in ("role", "category", "company") if fields.get(k)]
    assert sorted(s.text for s in text_shapes(result)) == sorted(expected)
    assert photos(result) == saved_photos(builder, count)
    if count > 1:
        for _, _, w, h in photos(result):
            assert (w / 914400, h / 914400) == pytest.approx(LT20_FIXED_PHOTO_SIZES[count], abs=2e-6)
    # Exactly one shape per requested nonempty caption; never a fourth box.
    assert len(text_shapes(result)) == 1 + count * (1 + sum(fields.values()))
    assert sum(s.has_text_frame for slide in Presentation(result).slides for s in slide.shapes) == len(expected)


@pytest.mark.parametrize("builder", ["single_person", "side_by_side", "sponsor_card", "sponsor"])
@pytest.mark.parametrize("fields", CHOICES)
def test_single_builders_use_selected_slots(builder, fields, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = explicit_data(builder, 1, fields, photo)
    result = render(builder, data)
    assert sorted(s.text for s in text_shapes(result)) == sorted(["Synthetic Team", "Alex Reed 1"] + [data[k] for k in ("role", "category", "company") if fields.get(k)])
    assert photos(result) == saved_photos(builder, 1)


@pytest.mark.parametrize("count", range(1, 9))
def test_company_only_standard_and_linked_coordinates(count, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = explicit_data("multi_person", count, {"company": True}, photo)
    standard = text_shapes(render("multi_person", data))
    linked = text_shapes(render("linked_reference", data))
    assert [box(s) for s in standard if s.text == "Acorn Studio"] == [box(s) for s in linked if s.text == "Acorn Studio"]
    # Empty company must not fall back to category in COMPANY_INFO mode.
    for p in data["people"]:
        p["company"] = ""
    assert sorted(s.text for s in text_shapes(render("linked_reference", data))) == sorted(["Synthetic Team"] + [p["name"] for p in data["people"]])


@pytest.mark.parametrize("builder", ["standard", "multi_person", "linked_reference"])
@pytest.mark.parametrize("count", range(1, 9))
def test_long_caption_complete_and_measured_to_fit_own_slot(builder, count, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = explicit_data(builder, count, {"category": True, "company": True}, photo, long=True)
    shapes = text_shapes(render(builder, data))
    assert len(shapes) == 1 + count * 3
    for row in data["people"]:
        assert any(s.text == row["name"] for s in shapes)
        assert any(s.text == row["company"] for s in shapes)
    for s in shapes:
        if s.text == "Synthetic Team":
            continue
        font = s.text_frame.paragraphs[0].font
        assert font.size.pt >= 1
        assert "…" not in s.text
        assert _member_width_in(s.text, font.size.pt, "Arial", bool(font.bold)) <= s.width / 914400
        assert font.size.pt * _TEXT_LINE_HEIGHT / 72 <= s.height / 914400
    assert photos(render(builder, data)) == saved_photos(builder, count)


def test_v1_master_owns_fields_but_long_text_is_never_cut(tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = explicit_data("linked_v1", 4, {}, photo, long=True)
    shapes = text_shapes(render("linked_v1", data))
    # Renderer-only check of supplied facts, not evidence that Node supplies
    # them. test_l4_review_regressions exercises that generator boundary.
    assert any(s.text == "Team Guide" for s in shapes)
    assert sum(s.text == "M" + "m" * 199 for s in shapes) == 4
    for row in data["people"]:
        assert any(s.text == row["name"] for s in shapes)


def test_linked_fitting_keeps_ordinary_legacy_size_and_replaces_ellipsis():
    from linked_layout import _fitted_card_text
    fit = {"maxLines": 1, "preferredFontSizePt": 12, "minFontSizePt": 8}
    assert _fitted_card_text("Acorn", {"w": 2, "h": .2}, fit) == ("Acorn", 12)
    value, size = _fitted_card_text("M" * 200, {"w": 2, "h": .2}, fit)
    assert value == "M" * 200
    assert 1 <= size < 8
