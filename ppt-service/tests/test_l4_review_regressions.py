"""Review regressions through real Node generation and Python deck dispatch."""
import copy
import json
import subprocess
import sys
import types
from pathlib import Path

import pytest
from pptx import Presentation

sys.path.insert(0, str(Path(__file__).parent))
from fields_fixtures import CHOICES, RECT, THEME_A, BASE_SHA, render, serialize, synthetic_photo

ROOT = Path(__file__).resolve().parents[2]


def generated_payload(template, fields, photo, count=1, long=False, mode="BLANK", vary=False):
    # Real generator + real buildSlideData, with fictional pre-grouped DB rows.
    source = """
import { buildSlideData } from './src/lib/ppt/types.ts';
import { buildDesignationSlidesCore } from './src/lib/ppt/generators/designation-core.mjs';
const [template, fields, photo, count, long, mode, vary] = JSON.parse(process.argv[1]);
const members = Array.from({length: count}, (_, i) => ({
  firstName: long ? 'W' + 'w'.repeat(59) : 'Alex', lastName: `Reed ${i + 1}`,
  company: long ? 'M' + 'm'.repeat(199) : vary ? `Acorn Studio ${i + 1}` : 'Acorn Studio',
  category: 'Design', subRoleTitle: vary ? `Team Guide ${i + 1}` : 'Team Guide', profile: {memberPhotoUrl: photo}
}));
const slides = {};
buildDesignationSlidesCore(slides, [{role: {name: 'Synthetic Team', maxPerSlide: 8,
  fieldsUnderPhoto: fields, displayMode: mode,
  slideMappings: [{slideId: 'synthetic', templateKey: template}]}, members}],
  {buildSlideData, resolveUploadPath: x => x, lookupCatalogTemplateKey: () => undefined});
process.stdout.write(JSON.stringify(slides.synthetic));
"""
    return json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", source,
         json.dumps([template, fields, str(photo), count, long, mode, vary])], cwd=ROOT, text=True))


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
def test_theme_a_real_node_payload_preserves_selected_rows(template, count, fields, baseline_builders, monkeypatch, tmp_path):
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
    import slide_templates
    with monkeypatch.context() as patch:
        patch.setitem(slide_templates.TEMPLATE_MAP, template, baseline_builders[template])
        baseline = render(template, data, THEME_A)
    assert photo_boxes(actual) == photo_boxes(baseline)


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
def baseline_builders():
    result = {}
    for filename, names in [("templates_person.py", ["single_person", "side_by_side", "multi_person"]),
                            ("templates_sponsor_card.py", ["sponsor_card"])]:
        source = subprocess.check_output(["git", "--no-optional-locks", "show",
                                          f"99eb41e9:ppt-service/{filename}"], cwd=ROOT, encoding="utf-8")
        module = types.ModuleType("l4_review_baseline_" + filename)
        exec(compile(source, filename, "exec"), module.__dict__)
        for name in names:
            result[name] = getattr(module, f"build_{name}_slide")
    return result


@pytest.fixture(scope="module")
def baseline_linked():
    source = subprocess.check_output(["git", "--no-optional-locks", "show",
                                      f"{BASE_SHA}:ppt-service/linked_layout.py"], cwd=ROOT, encoding="utf-8")
    module = types.ModuleType("l4_title_baseline")
    exec(compile(source, "linked_layout_at_1e8dc972.py", "exec"), module.__dict__)
    return module


@pytest.mark.parametrize("length", [50, 100, 147])
@pytest.mark.parametrize("fields", ["absent", None])
@pytest.mark.parametrize("theme", [None, {"chromeMode": "LEGACY"}])
def test_v1_complete_legacy_title_matches_actual_baseline(length, fields, theme, baseline_linked, monkeypatch, tmp_path):
    import linked_layout
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload("multi_person", None, photo, 1)
    data["title"] = "A" + "a" * (length - 1)
    if fields is None:
        data["memberFields"] = None
    candidate = render("linked_v1", copy.deepcopy(data), theme)
    with monkeypatch.context() as patch:
        patch.setattr(linked_layout, "_render_member_card_grid", baseline_linked._render_member_card_grid)
        baseline = render("linked_v1", copy.deepcopy(data), theme)
    title = next(s for s in captions(baseline) if s.text == data["title"])
    assert title.text_frame.paragraphs[0].font.size.pt == 36
    assert serialize(candidate) == serialize(baseline)


def test_v1_title_removes_only_baseline_cutoff(baseline_linked, monkeypatch, tmp_path):
    import linked_layout
    photo = synthetic_photo(tmp_path / "fictional.png")
    data = generated_payload("multi_person", None, photo)
    data["title"] = "A" + "a" * 199
    candidate = render("linked_v1", copy.deepcopy(data), None)
    with monkeypatch.context() as patch:
        patch.setattr(linked_layout, "_render_member_card_grid", baseline_linked._render_member_card_grid)
        baseline = render("linked_v1", copy.deepcopy(data), None)
    assert any("\u2026" in s.text for s in captions(baseline))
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
