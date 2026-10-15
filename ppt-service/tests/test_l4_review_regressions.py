"""Real-generator contract fixtures dispatched by Python, without Node or Git.

The standard Node Vitest suite independently rebuilds every complete input in
l4_generator_contract.json and requires exact equality with its actual outputs.
Only the fictional photo token is replaced with a local synthetic image here.
"""
import copy
import json
import sys
from pathlib import Path

import pytest
from pptx import Presentation

sys.path.insert(0, str(Path(__file__).parent))
from fields_fixtures import CHOICES, RECT, THEME_A, BASE_SHA, render, serialize, synthetic_photo

FIXTURES = Path(__file__).parent / "fixtures"
CONTRACT = json.loads((FIXTURES / "l4_generator_contract.json").read_text(encoding="utf-8"))


def generated_payload(template, fields, photo, count=1, long=False, mode="BLANK", vary=False):
    parameters = dict(template=template, fields=fields, count=count, long=long, mode=mode, vary=vary)
    matches = [case for case in CONTRACT["cases"] if case["parameters"] == parameters]
    assert len(matches) == 1, f"Missing or ambiguous real-generator contract: {parameters}"
    data = copy.deepcopy(matches[0]["output"]["slides"]["synthetic"])
    for person in data.get("people", [data]):
        assert person["photo"] == CONTRACT["photoToken"]
        person["photo"] = str(photo)
    return data


def captions(raw):
    return [s for slide in Presentation(raw).slides for s in slide.shapes
            if s.has_text_frame and s.text]


def photo_boxes(raw):
    return [[s.left, s.top, s.width, s.height] for slide in Presentation(raw).slides
            for s in slide.shapes if s.shape_type == 13]


@pytest.mark.parametrize("template,count", [
    ("sponsor_card", 1), ("side_by_side", 1), ("single_person", 1),
    ("multi_person", 1), ("multi_person", 4), ("multi_person", 8),
])
@pytest.mark.parametrize("fields", CHOICES)
def test_theme_a_real_node_payload_preserves_selected_rows(template, count, fields, baseline_photos, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload(template, fields, photo, count)
    actual = render(template, data, THEME_A)
    expected = [f"Alex Reed {i + 1}" for i in range(count)]
    values = {"role": "Team Guide", "category": "Design", "company": "Acorn Studio"}
    expected += [values[k] for k in values if fields.get(k)] * count
    # Single builders receive their catalog title outside the person payload.
    texts = [s.text for s in captions(actual)]
    assert sorted(t for t in texts if t not in ("Announcement", "Leadership Team", "Synthetic Team")) == sorted(expected)
    for i in range(count):
        name = next(s for s in captions(actual) if s.text == f"Alex Reed {i + 1}")
        details = [min((s for s in captions(actual) if s.text == values[k] and s.left == name.left),
                       key=lambda s: abs(s.top - name.top)) for k in values if fields.get(k)]
        assert all(s.top > name.top for s in details)
        if fields.get("company"):
            company = next(s for s in details if s.text == values["company"])
            # Company retains row 3 even when row 2 is empty.
            category_data = generated_payload(template, {"category": True, "company": True}, photo, count)
            both = render(template, category_data, THEME_A)
            both_company = min((s for s in captions(both) if s.text == values["company"] and s.left == company.left),
                               key=lambda s: abs(s.top - name.top))
            assert company.top == both_company.top
    assert len(captions(actual)) <= count * (1 + sum(fields.values())) + 1
    # Every selection retains its pre-fix portrait geometry.
    # Single-person business captions choose its pre-existing top-weighted
    # portrait. All other inputs use the ordinary BLANK geometry. Both branches
    # were captured in the immutable starting-source G1/G2 fixture.
    mode = "COMPANY_INFO" if template == "single_person" and (fields.get("category") or fields.get("company")) else "BLANK"
    baseline = baseline_photos[f"ThemeA/{template}/{count}/{mode}"]
    assert photo_boxes(actual) == [shape["box"] for slide in baseline for shape in slide if shape["type"] == 13]


@pytest.mark.parametrize("template,count", [("sponsor_card", 1), ("side_by_side", 1),
                                           ("single_person", 1), ("multi_person", 1), ("multi_person", 8)])
def test_theme_a_long_selected_text_fits_and_hidden_facts_stay_hidden(template, count, tmp_path):
    from templates_weekly import _member_width_in, _TEXT_LINE_HEIGHT
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload(template, {"company": True}, photo, count, long=True)
    people = data.get("people", [data])
    for p in people:
        p.update(category="Forbidden Category", role="Forbidden Role", subtitle="Forbidden Subtitle")
    actual = render(template, data, THEME_A)
    shapes = captions(actual)
    assert not any("Forbidden" in s.text for s in shapes)
    for p in people:
        for field in ("name", "company"):
            shape = next(s for s in shapes if s.text == p[field])
            font = shape.text_frame.paragraphs[0].font
            assert "\u2026" not in shape.text
            assert _member_width_in(shape.text, font.size.pt, "Arial", bool(font.bold)) <= shape.width / 914400
            assert font.size.pt * _TEXT_LINE_HEIGHT / 72 <= shape.height / 914400


@pytest.mark.parametrize("template", ["sponsor_card", "side_by_side", "single_person", "multi_person"])
def test_theme_a_null_flags_equal_absent(template, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload(template, None, photo)
    absent = render(template, data, THEME_A)
    data["memberFields"] = None
    assert serialize(render(template, data, THEME_A)) == serialize(absent)


@pytest.mark.parametrize("count", [1, 4, 8])
@pytest.mark.parametrize("fields", CHOICES)
def test_theme_a_linked_reference_has_no_explicit_company_fallback(count, fields, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload("multi_person", fields, photo, count, mode="COMPANY_INFO")
    actual = render("linked_reference", data, THEME_A)
    expected = ["Synthetic Team"] + [p["name"] for p in data["people"]]
    expected += [p[k] for p in data["people"] for k in ("role", "category", "company") if fields.get(k)]
    assert sorted(s.text for s in captions(actual)) == sorted(expected)
    assert sum(s.has_text_frame for slide in Presentation(actual).slides for s in slide.shapes) == len(expected)


@pytest.fixture(scope="module")
def baseline_photos():
    snapshot = json.loads((FIXTURES / "fields_legacy_1e8dc972.json").read_text(encoding="utf-8"))
    assert snapshot["sha"] == BASE_SHA
    return snapshot["cases"]


@pytest.fixture(scope="module")
def baseline_linked():
    snapshot = json.loads((FIXTURES / "l4_title_baseline_1e8dc972.json").read_text(encoding="utf-8"))
    assert snapshot["provenance"]["sourceSha"] == BASE_SHA
    assert snapshot["provenance"]["sourceSha256"] == "d54ef121390070ec6a82e3d7b9076569b293cde5b181fb9dc8e3fe59c2aa14e3"
    return snapshot["cases"]


@pytest.mark.parametrize("length", [50, 100, 147])
@pytest.mark.parametrize("fields", ["absent", None])
@pytest.mark.parametrize("theme", [None, {"chromeMode": "LEGACY"}])
def test_v1_complete_legacy_title_matches_actual_baseline(length, fields, theme, baseline_linked, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload("multi_person", None, photo, 1)
    data["title"] = "A" + "a" * (length - 1)
    if fields is None:
        data["memberFields"] = None
    candidate = render("linked_v1", copy.deepcopy(data), theme)
    key = f'{length}/{"null" if fields is None else "absent"}/{"LEGACY" if theme else "none"}'
    baseline = baseline_linked[key]
    title = next(s for s in captions(candidate) if s.text == data["title"])
    # The frozen Calibri Bold 36pt paragraphs overflow these unbroken titles.
    # Keep the reference immutable and permit only independently minimal fitting.
    _assert_legacy_title_contract(candidate, baseline, photo)


def test_v1_title_removes_only_baseline_cutoff(baseline_linked, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload("multi_person", None, photo)
    data["title"] = "A" + "a" * 199
    candidate = render("linked_v1", copy.deepcopy(data), None)
    baseline = baseline_linked["200/absent/none"]
    assert any("\u2026" in shape.get("text", "") for slide in baseline for shape in slide)
    title = next(s for s in captions(candidate) if s.text == data["title"])
    assert 1 <= title.text_frame.paragraphs[0].font.size.pt < 36


@pytest.mark.parametrize("fields", CHOICES)
def test_v1_own_fields_receive_real_generator_facts(fields, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload("multi_person", fields, photo, 4)
    selected = {k for k in ("role", "category", "company") if fields.get(k)}
    assert all(set(p) == {"name", "photo", "photo_crop_x", "photo_crop_y", "photo_crop_zoom", "subtitle"} | selected
               for p in data["people"])
    texts = [s.text for s in captions(render("linked_v1", data))]
    assert texts.count("Team Guide") == 4
    assert texts.count("Acorn Studio") == 4


@pytest.mark.parametrize("builder", ["multi_person", "linked_reference"])
@pytest.mark.parametrize("fields", CHOICES)
def test_rect_standard_paths_ignore_master_source_facts(builder, fields, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload("multi_person", fields, photo, 4)
    expected = ["Synthetic Team"] + [p["name"] for p in data["people"]]
    expected += [p[k] for p in data["people"] for k in ("role", "category", "company") if fields.get(k)]
    assert sorted(s.text for s in captions(render(builder, data, RECT))) == sorted(expected)


def test_real_v1_facts_remain_with_their_member(tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload("multi_person", {}, photo, 4, vary=True)
    shapes = captions(render("linked_v1", data, None))
    for index in range(1, 5):
        name = next(s for s in shapes if s.text == f"Alex Reed {index}")
        for text in (f"Team Guide {index}", f"Acorn Studio {index}"):
            detail = next(s for s in shapes if s.text == text)
            assert detail.left == name.left
            assert name.top < detail.top < name.top + 2 * 914400


@pytest.mark.parametrize("broken", ["count", "photo_override"])
def test_v1_facts_cannot_shift_member_order_or_override_photos(broken, tmp_path):
    from linked_layout import _render_member_card_grid
    from test_member_card_grid import _member_card_document
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload("multi_person", {}, photo, 4)
    if broken == "count":
        data["memberCardFacts"].pop()
    else:
        data["memberCardFacts"][0]["photo"] = "forbidden.png"
    doc = _member_card_document(capacity=4, detail_mode="assignment")
    with pytest.raises(ValueError, match="source facts must match"):
        _render_member_card_grid(None, data, doc, {}, doc["slots"][0])


def _assert_legacy_title_contract(raw, baseline, photo):
    import hashlib
    from typography_contract import assert_caption_snapshot
    actual = serialize(raw)
    assert_caption_snapshot(raw, actual, baseline)
    # Only the title's overflowing typography may differ from this reference.
    assert actual[0][1:] == baseline[0][1:]
    prs = Presentation(raw)
    title = prs.slides[0].shapes[0]
    frame = title.text_frame
    assert (frame.margin_left, frame.margin_top, frame.margin_right, frame.margin_bottom) == (0, 0, 0, 0)
    pictures = [s for s in prs.slides[0].shapes if s.shape_type == 13]
    assert len(pictures) == 1
    assert pictures[0].image.sha1 == hashlib.sha1(photo.read_bytes()).hexdigest()


@pytest.mark.parametrize("mutation", ["text", "small", "photo", "image", "crop", "geometry", "margins", "style"])
def test_legacy_title_contract_rejects_unrelated_changes(mutation, baseline_linked, tmp_path):
    import io
    from pptx.util import Pt
    from pptx.dml.color import RGBColor
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload("multi_person", None, photo, 1)
    data["title"] = "A" + "a" * 99
    raw = render("linked_v1", data, None)
    baseline = baseline_linked["100/absent/none"]
    _assert_legacy_title_contract(raw, baseline, photo)
    prs = Presentation(raw)
    title = prs.slides[0].shapes[0]
    picture = next(s for s in prs.slides[0].shapes if s.shape_type == 13)
    if mutation == "text":
        title.text_frame.paragraphs[0].runs[0].text = title.text[:-1]
    elif mutation == "small":
        title.text_frame.paragraphs[0].font.size = Pt(8)
    elif mutation == "photo":
        picture.width -= 91440
    elif mutation == "image":
        from PIL import Image
        replacement = io.BytesIO()
        Image.new("RGB", (20, 20), "red").save(replacement, format="PNG")
        picture.part.related_part(picture._element.blipFill.blip.rEmbed)._blob = replacement.getvalue()
    elif mutation == "crop":
        picture.crop_left += .05
    elif mutation == "geometry":
        title.height += 91440
    elif mutation == "margins":
        title.text_frame.margin_top = 12700
    else:
        title.text_frame.paragraphs[0].font.color.rgb = RGBColor.from_string("FFFFFF")
    changed = io.BytesIO()
    prs.save(changed)
    changed.seek(0)
    with pytest.raises(AssertionError):
        _assert_legacy_title_contract(changed, baseline, photo)
