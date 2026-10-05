"""Selected source-bound rendering preserves content while replacing static chrome."""
import io
from pathlib import Path
import sys

from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from linked_bindings import get_bindings, register_shape
from slide_templates import build_full_presentation


def document(template="single_person", mode="replace", slots=None):
    return {"templateKey": template, "background": {"type": "color", "value": "#EEEEEE"},
            "meta": {"sourceStaticMode": mode}, "slots": slots or [],
            "elements": [{"id": "saved-band", "type": "rect",
                "bbox": {"x": 0, "y": 0, "w": 13.333, "h": .2},
                "fill": {"type": "solid", "color": "#123456"}}]}


def compose(slide, doc):
    from linked_chrome import apply_selected_bound_layout
    apply_selected_bound_layout(slide, doc, {}, template_key=doc["templateKey"])


@pytest.mark.parametrize("mode", ["overlay", "replace"])
def test_static_replacement_removes_only_unregistered_nodes_and_paints_behind(mode):
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    static = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, Inches(1), Inches(1))
    dynamic = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(2), Inches(1))
    dynamic.text = "Synthetic private field"
    register_shape(slide, "name", dynamic)
    compose(slide, document(mode=mode, slots=[{"name": "name", "kind": "body",
        "bbox": {"x": 3, "y": 2, "w": 4, "h": 1}}]))
    shapes = list(slide.shapes)
    assert (static in shapes) is (mode == "overlay")
    assert shapes[-1] == dynamic
    assert get_bindings(slide)["name"] == (dynamic,)
    assert dynamic.left == Inches(3)
    assert len(shapes) == (4 if mode == "overlay" else 3)
    output = io.BytesIO(); prs.save(output); output.seek(0)
    loaded = Presentation(output)
    assert loaded.slides[0].shapes[-1].text == "Synthetic private field"


def test_selected_person_actual_dispatch_uses_source_groups(tmp_path):
    photo = tmp_path / "synthetic.png"
    Image.new("RGB", (40, 40), "blue").save(photo)
    layout = document(slots=[{"name": "name", "kind": "body", "bbox": {"x": 3, "y": 2, "w": 4, "h": 1}}])
    prs = build_full_presentation([{"template": "single_person", "_origin_id": "origin", "data": {
        "name": "Synthetic", "company": "Synthetic company", "photo": str(photo), "title": "Title"}}],
        str(tmp_path / "selected.pptx"), resolved_layouts={"origin": layout}, linked_layout_keys=["origin"])
    binding = get_bindings(prs.slides[0])
    assert binding["name"][0].left == Inches(3)
    assert binding["photo"][0].image.blob == photo.read_bytes()
    bound_nodes = {id(s._element) for shapes in binding.values() for s in shapes}
    assert len(prs.slides[0].shapes) == len(bound_nodes) + 2


def test_static_i_have_replace_has_no_invented_dynamic_bindings(tmp_path):
    prs = build_full_presentation([{"template": "i_have", "_origin_id": "origin", "data": {}}],
        str(tmp_path / "static.pptx"), resolved_layouts={"origin": document("i_have")}, linked_layout_keys=["origin"])
    assert len(prs.slides[0].shapes) == 2
    assert get_bindings(prs.slides[0]) == {}


def test_external_replacement_rejects_before_touching_imported_content():
    prs = Presentation(); slide = prs.slides.add_slide(prs.slide_layouts[6])
    shape = slide.shapes.add_textbox(0, 0, Inches(2), Inches(1)); shape.text = "Synthetic imported content"
    before = slide._element.xml
    with pytest.raises(ValueError, match="external"):
        compose(slide, document("external_pptx"))
    assert slide._element.xml == before


def test_external_overlay_preserves_source_content_without_dynamic_slots():
    prs = Presentation(); slide = prs.slides.add_slide(prs.slide_layouts[6])
    shape = slide.shapes.add_textbox(0, 0, Inches(2), Inches(1)); shape.text = "Synthetic imported content"
    compose(slide, document("external_pptx", mode="overlay"))
    assert slide.shapes[-1] == shape
    assert len(slide.shapes) == 3


def test_source_slot_outside_registered_capability_fails_closed(tmp_path):
    with pytest.raises(ValueError, match="slot"):
        build_full_presentation([{"template": "single_person", "_origin_id": "origin", "data": {"name": "Synthetic"}}],
            str(tmp_path / "invalid.pptx"), linked_layout_keys=["origin"],
            resolved_layouts={"origin": document(slots=[{"name": "invented_identity", "bbox": {"x": 1, "y": 1, "w": 1, "h": 1}}])})


@pytest.mark.parametrize("template,data,binding", [
    ("welcome", {"chapter_name": "Synthetic", "date": "3 October 2026", "tagline": "Synthetic"}, "chapter_name"),
    ("stats", {"title": "Synthetic", "stats": [{"value": "1", "label": "Synthetic"}]}, "stats"),
    ("person_stats", {"title": "Synthetic", "stats": [{"value": "1", "label": "Synthetic"}]}, "stats"),
    ("ethics", {"title": "Synthetic", "items": ["Synthetic one"], "footnote": "Synthetic footnote"}, "items"),
    ("text_content", {"title": "Synthetic", "content": "Synthetic content"}, "content"),
    ("quote", {"title": "Synthetic", "content": "Synthetic quote"}, "content"),
    ("sponsor", {"title": "Synthetic", "sponsor_name": "Synthetic"}, "sponsor_name"),
    ("champion", {"title": "Synthetic", "achievement": "Synthetic"}, "achievement"),
])
def test_content_and_weekly_registered_families_transform_actual_source_groups(tmp_path, template, data, binding):
    layout = document(template, slots=[{"name": binding, "kind": "body", "bbox": {"x": 2, "y": 2, "w": 5, "h": 2}}])
    prs = build_full_presentation([{"template": template, "data": data, "_origin_id": "origin"}],
        str(tmp_path / (template + ".pptx")), resolved_layouts={"origin": layout}, linked_layout_keys=["origin"])
    shapes = get_bindings(prs.slides[0])[binding]
    assert min(s.left for s in shapes) == Inches(2)
    assert min(s.top for s in shapes) == Inches(2)
    bound_nodes = {id(s._element) for group in get_bindings(prs.slides[0]).values() for s in group}
    assert len(prs.slides[0].shapes) == len(bound_nodes) + 2


@pytest.mark.parametrize("template,data,binding", [
    ("multi_person", {"people": [{"name": "Synthetic one", "role": "Role"}, {"name": "Synthetic two", "role": "Role"}]}, "names"),
    ("presenter_card", {"name": "Synthetic", "company": "Synthetic company"}, "name"),
    ("sponsor_card", {"name": "Synthetic", "subtitle": "Synthetic role"}, "name"),
    ("champions_auto", {"members": [{"name": "Synthetic", "role": "Role", "company": "Company"}]}, "names"),
    ("visitor_welcome", {"visitors": [{"visitor_name": "Synthetic", "invited_by": "Host"}]}, "visitors"),
    ("speaker_rotation", {"slot_list": [{"date": "2026-10-03", "names": "Synthetic"}], "launchpad": "Synthetic"}, "slots"),
    ("big_value", {"stats": [{"value": "123", "label": "Synthetic"}]}, "value"),
    ("core_values", {"values": [{"label": "Synthetic"}]}, "values"),
    ("member_stats", {"name": "Synthetic", "referrals": "1", "oneToOnes": "2", "ceus": "3"}, "stats"),
    ("renewal_columns", {"col2_header": "Synthetic", "col2_names": "Synthetic name"}, "col2_names"),
    ("investment_card", {"left_header": "Synthetic", "left_items": "Synthetic item", "right_items": "Other item"}, "left_items"),
])
def test_misc_and_person_selected_groups_use_actual_source_shapes(tmp_path, template, data, binding):
    photo = tmp_path / "source.png"; Image.new("RGB", (32, 24), "blue").save(photo)
    data["photo"] = str(photo)
    for person in data.get("people", []) + data.get("members", []):
        person["photo"] = str(photo)
    layout = document(template, slots=[{"name": binding, "kind": "body", "bbox": {"x": 2, "y": 2, "w": 5, "h": 2}}])
    prs = build_full_presentation([{"template": template, "data": data, "_origin_id": "origin"}],
        str(tmp_path / (template + ".pptx")), resolved_layouts={"origin": layout}, linked_layout_keys=["origin"])
    shapes = get_bindings(prs.slides[0])[binding]
    assert min(s.left for s in shapes) == Inches(2)
    assert min(s.top for s in shapes) == Inches(2)
    bound_nodes = {id(s._element) for group in get_bindings(prs.slides[0]).values() for s in group}
    assert len(prs.slides[0].shapes) == len(bound_nodes) + 2
    assert len(Presentation(tmp_path / (template + ".pptx")).slides) == len(prs.slides)


def test_chrome_reordering_preserves_nonshape_extension_metadata():
    from pptx.oxml.xmlchemy import OxmlElement
    prs = Presentation(); slide = prs.slides.add_slide(prs.slide_layouts[6])
    shape = slide.shapes.add_textbox(0, 0, Inches(2), Inches(1))
    register_shape(slide, "name", shape)
    extension_list = OxmlElement("p:extLst")
    extension = OxmlElement("p:ext"); extension.set("uri", "synthetic-binding-test")
    extension_list.append(extension); slide.shapes._spTree.append(extension_list)
    compose(slide, document())
    assert slide.shapes._spTree[-1] is extension_list
    assert slide.shapes._spTree[0].tag.endswith("}nvGrpSpPr")
    assert slide.shapes._spTree[1].tag.endswith("}grpSpPr")


def test_all_current_output_types_have_an_explicit_dispatch_capability():
    from linked_chrome import BOUND_TEMPLATE_CAPABILITIES
    from linked_layout import SUPPORTED_TEMPLATES
    actual_current_types = {"welcome", "video", "single_person", "sponsor_card", "multi_person",
        "big_value", "visitor_welcome", "stats", "person_stats", "core_values", "external_pptx",
        "champions_auto", "title_only", "ethics", "text_content", "speaker_rotation", "presenter_card",
        "i_have", "referrals_testimonials", "investment_card", "renewal_columns", "quote"}
    assert actual_current_types <= (set(BOUND_TEMPLATE_CAPABILITIES) | set(SUPPORTED_TEMPLATES))


def role_document():
    return document("multi_person", slots=[{"name": "roles", "kind": "body",
        "bbox": {"x": 9, "y": 6, "w": 3, "h": 1}}])


@pytest.mark.parametrize("count", [0, 2, 6, 10, 11])
def test_multi_person_combined_roles_reject_composition_but_keep_the_builder_output(tmp_path, count, caplog):
    # Composition itself still refuses an unsatisfiable roles placement before
    # touching the slide. The deck pipeline no longer fails the whole job for
    # it (Packet 2 / Task 2.6): it keeps the builder's own multi-person output
    # for that slide and logs a warning.
    import logging
    from templates_person import build_multi_person_slide
    from theme import THEME_PATH
    data = {"title": "Synthetic", "people": [
        {"name": "Synthetic " + str(i), "role": "Synthetic role"} for i in range(count)]}
    prs = Presentation(THEME_PATH)
    build_multi_person_slide(prs, data)
    for slide in prs.slides:
        before = slide._element.xml
        with pytest.raises(ValueError, match="roles.*distinct"):
            compose(slide, role_document())
        assert slide._element.xml == before
    output = tmp_path / "kept.pptx"
    with caplog.at_level(logging.WARNING):
        build_full_presentation([{"template": "multi_person", "_origin_id": "origin", "data": data}],
            str(output), resolved_layouts={"origin": role_document()}, linked_layout_keys=["origin"])
    assert output.exists()
    assert any("bound layout" in record.getMessage().lower() for record in caplog.records)
    text = chr(10).join(s.text_frame.text for slide in Presentation(output).slides
                     for s in slide.shapes if s.has_text_frame)
    for i in range(count):
        assert f"Synthetic {i}" in text


def test_multi_person_single_distinct_role_moves_without_touching_name_rich_runs(tmp_path):
    from templates_person import build_multi_person_slide
    from theme import THEME_PATH
    prs = Presentation(THEME_PATH)
    # Empty records are filtered by the source builder, not counted by a copied
    # dispatcher algorithm. The actual one-card bindings establish the mode.
    build_multi_person_slide(prs, {"people": [{}, {"name": "Synthetic", "role": "Distinct role"}]})
    slide = prs.slides[0]
    bindings = get_bindings(slide)
    name = bindings["names"][0]
    role = bindings["roles"][0]
    name_xml = name._element.xml
    role_text_xml = role.text_frame._txBody.xml
    compose(slide, role_document())
    assert name._element.xml == name_xml
    assert role.text_frame._txBody.xml == role_text_xml
    assert (role.left, role.top, role.width, role.height) == tuple(Inches(v) for v in (9, 6, 3, 1))
    output = tmp_path / "single-role.pptx"; prs.save(output)
    loaded = Presentation(output)
    assert len(loaded.slides) == 1
    assert any(s.has_text_frame and s.text == "Distinct role" and s.left == Inches(9)
               for s in loaded.slides[0].shapes)


def test_multi_person_single_without_role_rejects_role_placement():
    from templates_person import build_multi_person_slide
    from theme import THEME_PATH
    prs = Presentation(THEME_PATH)
    build_multi_person_slide(prs, {"people": [{"name": "Synthetic"}]})
    slide = prs.slides[0]; before = slide._element.xml
    with pytest.raises(ValueError, match="roles.*distinct"):
        compose(slide, role_document())
    assert slide._element.xml == before


def test_multi_person_grid_name_group_moves_rich_name_role_boxes_once():
    from templates_person import build_multi_person_slide
    from theme import THEME_PATH
    prs = Presentation(THEME_PATH)
    build_multi_person_slide(prs, {"people": [
        {"name": "Synthetic one", "role": "Role one"}, {"name": "Synthetic two", "role": "Role two"}]})
    slide = prs.slides[0]
    names = get_bindings(slide)["names"]
    texts = [s.text_frame._txBody.xml for s in names]
    assert all(len(s.text_frame.paragraphs) == 2 for s in names)
    compose(slide, document("multi_person", slots=[{"name": "names", "kind": "body",
        "bbox": {"x": 2, "y": 3, "w": 8, "h": 1}}]))
    assert [s.text_frame._txBody.xml for s in names] == texts
    assert min(s.left for s in names) == Inches(2)
    assert min(s.top for s in names) == Inches(3)
    assert get_bindings(slide).get("roles", ()) == ()


def test_multi_person_roles_are_conditional_not_an_unconditional_capability():
    from linked_chrome import BOUND_TEMPLATE_CAPABILITIES, CONDITIONAL_TEMPLATE_CAPABILITIES, validate_bound_layout
    assert BOUND_TEMPLATE_CAPABILITIES["multi_person"] == frozenset({"title", "photos", "names", "member_cards"})
    assert CONDITIONAL_TEMPLATE_CAPABILITIES["multi_person"] == frozenset({"roles"})
    with pytest.raises(ValueError, match="roles.*distinct"):
        validate_bound_layout("multi_person", role_document())


def test_unselected_multi_modes_keep_every_native_package_part_identical(tmp_path):
    import copy
    import subprocess
    import types
    import zipfile
    service = Path(__file__).resolve().parents[1]
    code = subprocess.check_output(["git", "show",
        "74f946831b9d34d6fbfadfef61fe7de118730762:ppt-service/slide_templates.py"], cwd=service.parent)
    baseline = types.ModuleType("frozen_dispatcher_before_role_contract_fix")
    exec(compile(code, "frozen-slide-templates.py", "exec"), baseline.__dict__)
    configs = [{"template": "multi_person", "_origin_id": "origin-" + str(count), "data": {
        "title": "Synthetic", "people": [{"name": "Synthetic " + str(i), "role": "Role"}
            for i in range(count)]}} for count in (0, 1, 2, 6, 10, 11)]
    # A resolved but unselected role document retains the exact old path.
    layouts = {config["_origin_id"]: role_document() for config in configs}
    old, new = tmp_path / "before.pptx", tmp_path / "after.pptx"
    baseline.build_full_presentation(copy.deepcopy(configs), str(old), resolved_layouts=layouts, linked_layout_keys=[])
    build_full_presentation(copy.deepcopy(configs), str(new), resolved_layouts=layouts, linked_layout_keys=[])
    with zipfile.ZipFile(old) as a, zipfile.ZipFile(new) as b:
        assert a.namelist() == b.namelist()
        assert all(a.read(name) == b.read(name) for name in a.namelist())


def test_unselected_weekly_chrome_keeps_native_member_content(tmp_path):
    """Chrome inherited for another selected layout must not become a Weekly master."""
    inherited_chrome = {
        "templateKey": "weekly_presentation",
        "background": {"type": "image", "assetId": "unresolved-background", "fit": "cover"},
        "meta": {},
        "slots": [],
        "elements": [],
    }
    prs = build_full_presentation(
        [{
            "template": "weekly_presentation",
            "_origin_id": "weekly",
            "data": {
                "title": "Weekly Presentation",
                "name": "Synthetic Weekly Member",
                "business_type": "Synthetic Category",
                "company": "Synthetic Company",
                "next_presenter": "Synthetic Next",
                "photo": "",
            },
        }],
        str(tmp_path / "unselected-weekly.pptx"),
        resolved_layouts={"weekly": inherited_chrome},
        linked_layout_keys=[],
    )
    texts = [shape.text for shape in prs.slides[0].shapes if hasattr(shape, "text")]
    assert "Weekly Presentation" in texts
    assert "Synthetic Weekly Member" in texts


def test_selected_side_by_side_uses_exact_source_groups(tmp_path):
    layout = document("side_by_side", slots=[{"name": "name", "kind": "body",
        "bbox": {"x": 5, "y": 3, "w": 6, "h": 1}}])
    prs = build_full_presentation([{"template": "side_by_side", "_origin_id": "origin",
        "data": {"title": "Synthetic", "name": "Synthetic name", "subtitle": "Synthetic role"}}],
        str(tmp_path / "side.pptx"), resolved_layouts={"origin": layout}, linked_layout_keys=["origin"])
    groups = get_bindings(prs.slides[0])
    assert set(groups) == {"title", "photo", "name", "role"}
    assert groups["name"][0].left == Inches(5)
    assert groups["name"][0].top == Inches(3)
    assert len(Presentation(tmp_path / "side.pptx").slides) == 1
