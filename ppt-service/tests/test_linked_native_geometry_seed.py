"""Synthetic future slots preserve real source flow until their bbox is edited."""
import copy
from pathlib import Path
import sys

from pptx import Presentation
from pptx.util import Inches
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from linked_bindings import get_bindings, apply_bound_layout
from linked_chrome import apply_selected_bound_layout
from templates_content import build_ethics_slide, build_text_content_slide
from templates_misc import build_speaker_rotation_slide
from theme import THEME_PATH
from test_k2_rich_text_fit import meaning
from test_k2_all_template_guard import independent_frame_check, independent_inherited_family


def source(family, count):
    prs = Presentation(THEME_PATH)
    if family == "ethics":
        build_ethics_slide(prs, {"title": "Synthetic", "items": ["Synthetic item " + str(i) for i in range(count)], "footnote": "Synthetic footnote"})
        name = "items"
    elif family == "speaker_rotation":
        build_speaker_rotation_slide(prs, {"title": "Synthetic", "slot_list": [
            {"date": "2026-10-" + str(i + 10), "names": "Synthetic speaker " + str(i)} for i in range(count)], "launchpad": "Synthetic launchpad"})
        name = "slots"
    else:
        build_text_content_slide(prs, {"title": "Synthetic", "content": "\n".join("Synthetic paragraph " + str(i) for i in range(count))})
        name = "content"
    return prs.slides[0], name


def bbox(shapes):
    x, y = min(s.left for s in shapes), min(s.top for s in shapes)
    return {"x": x / 914400, "y": y / 914400,
            "w": (max(s.left + s.width for s in shapes) - x) / 914400,
            "h": (max(s.top + s.height for s in shapes) - y) / 914400}


def layout(family, name, box):
    return {"templateKey": family, "background": {"type": "color", "value": "#FFFFFF"},
            "elements": [], "slots": [{"name": name, "kind": "body", "bbox": copy.deepcopy(box),
                                        "nativeGeometrySeed": copy.deepcopy(box)}]}


@pytest.mark.parametrize("family", ["ethics", "speaker_rotation", "text_content"])
def test_three_item_seed_preserves_seven_item_source_flow_until_bbox_edit(family):
    sample, name = source(family, 3)
    actual, _ = source(family, 7)
    doc = layout(family, name, bbox(get_bindings(sample)[name]))
    before = [s._element.xml for s in actual.shapes]
    original_shapes = list(actual.shapes)
    apply_selected_bound_layout(actual, doc, {}, template_key=family)
    # Includes source footnote/date badge positions and native rich paragraphs.
    assert [s._element.xml for s in original_shapes] == before
    changed, _ = source(family, 7)
    doc["slots"][0]["bbox"] = {"x": 2, "y": 2, "w": 8, "h": 2}
    groups = get_bindings(changed)[name]
    text_before = [(s.text, meaning(s.text_frame)) for s in groups if s.has_text_frame]
    apply_selected_bound_layout(changed, doc, {}, template_key=family)
    assert bbox(groups) == pytest.approx(doc["slots"][0]["bbox"], abs=2 / 914400)
    # Edited compressed slots intentionally fit complete text. Their font sizes
    # and absolute spacing may change; rich meaning and requested bounds may not.
    assert [(s.text, meaning(s.text_frame)) for s in groups if s.has_text_frame] == text_before
    for shape in groups:
        if shape.has_text_frame:
            independent_frame_check(shape.text_frame, shape.width, shape.height, family,
                                    independent_inherited_family(changed))


def test_native_geometry_still_applies_explicit_font_and_text_frame():
    slide, name = source("ethics", 7)
    shapes = get_bindings(slide)[name]
    positions = [(s.left, s.top, s.width, s.height) for s in shapes]
    doc = layout("ethics", name, {"x": 1, "y": 1, "w": 2, "h": 1})
    doc["slots"][0].update({"defaultFont": {"size": 19},
        "textFrame": {"unit": "in", "marginLeft": .12, "marginTop": 0,
                      "marginRight": 0, "marginBottom": 0, "wordWrap": False}})
    apply_bound_layout(slide, doc, {})
    assert [(s.left, s.top, s.width, s.height) for s in shapes] == positions
    for shape in shapes:
        if shape.has_text_frame:
            assert shape.text_frame.margin_left == Inches(.12)
            assert shape.text_frame.word_wrap is False
            assert all(p.font.size.pt == 19 for p in shape.text_frame.paragraphs)


@pytest.mark.parametrize("family", ["ethics", "speaker_rotation", "text_content"])
def test_already_fitting_edited_slot_keeps_native_text_formatting(family):
    slide, name = source(family, 3)
    shapes = get_bindings(slide)[name]
    original = bbox(shapes)
    target = {**original, "w": original["w"] * 1.1, "h": original["h"] * 1.1}
    saved = layout(family, name, original)
    saved["slots"][0]["bbox"] = target
    text_before = [s.text_frame._txBody.xml for s in shapes if s.has_text_frame]
    apply_selected_bound_layout(slide, saved, {}, template_key=family)
    assert bbox(shapes) == pytest.approx(target, abs=2 / 914400)
    assert [s.text_frame._txBody.xml for s in shapes if s.has_text_frame] == text_before
    for shape in shapes:
        if shape.has_text_frame:
            independent_frame_check(shape.text_frame, shape.width, shape.height, family,
                                    independent_inherited_family(slide))


@pytest.mark.parametrize("seed", [None, [], {"x": 0, "y": 0, "w": 0, "h": 1},
    {"x": float("nan"), "y": 0, "w": 1, "h": 1}, {"x": True, "y": 0, "w": 1, "h": 1}])
@pytest.mark.parametrize("has_group", [True, False])
def test_invalid_native_seed_rejects_before_any_chrome_or_removal(seed, has_group):
    slide, name = source("ethics", 3 if has_group else 0)
    doc = layout("ethics", name, {"x": 1, "y": 1, "w": 2, "h": 1})
    doc["meta"] = {"sourceStaticMode": "replace"}
    doc["slots"][0]["nativeGeometrySeed"] = seed
    before = slide._element.xml
    with pytest.raises(ValueError, match="geometry"):
        apply_selected_bound_layout(slide, doc, {}, template_key="ethics")
    assert slide._element.xml == before


def test_unknown_seeded_name_rejects_before_chrome():
    slide, _ = source("ethics", 7)
    doc = layout("ethics", "unknown", {"x": 1, "y": 1, "w": 2, "h": 1})
    before = slide._element.xml
    with pytest.raises(ValueError, match="slot"):
        apply_selected_bound_layout(slide, doc, {}, template_key="ethics")
    assert slide._element.xml == before


def test_native_seed_does_not_bypass_live_shape_membership_validation():
    slide, name = source("ethics", 3)
    foreign, _ = source("ethics", 3)
    slide._linked_shape_bindings[name] = (get_bindings(foreign)[name][0],)
    doc = layout("ethics", name, {"x": 1, "y": 1, "w": 2, "h": 1})
    before = slide._element.xml
    with pytest.raises(ValueError, match="slide|binding"):
        apply_bound_layout(slide, doc, {})
    assert slide._element.xml == before


def test_native_seed_does_not_bypass_duplicate_slots_or_binding_aliases():
    for alias in (False, True):
        slide, name = source("ethics", 3)
        doc = layout("ethics", name, {"x": 1, "y": 1, "w": 2, "h": 1})
        if alias:
            slide._linked_shape_bindings["footnote"] = get_bindings(slide)[name]
        else:
            doc["slots"].append(copy.deepcopy(doc["slots"][0]))
        before = slide._element.xml
        with pytest.raises(ValueError, match="duplicate"):
            apply_selected_bound_layout(slide, doc, {}, template_key="ethics")
        assert slide._element.xml == before
