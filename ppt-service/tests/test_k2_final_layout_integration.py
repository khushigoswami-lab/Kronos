"""Exercise fitting through the real full builder, after saved layout controls."""
import copy
from pathlib import Path
import sys

import pytest
from PIL import Image
from pptx import Presentation
from pptx.util import Inches
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from slide_templates import build_full_presentation
from test_k2_layout_text_guard import LONG_NAME, LONG_VALUE, LONG_LABEL, THEMES, assert_fits
from test_linked_layout import doc, slot


@pytest.mark.parametrize("theme", THEMES)
@pytest.mark.parametrize("family", ["Arial", "Calibri"])
@pytest.mark.parametrize("native_seed", [False, True], ids=["edited-slot", "native-seed"])
@pytest.mark.parametrize("template,count", [("speaker_rotation", 4), ("speaker_rotation", 6),
                                          ("stats", 6), ("person_stats", 6)])
def test_actual_final_builder_fits_saved_geometry_fonts_frames_and_full_content(theme, family, native_seed, template, count):
    title = "International Speaker Rotation and Business Statistics " * 4
    if template == "speaker_rotation":
        data = {"title": title, "launchpad": LONG_NAME.upper(), "slot_list": [
            {"date": f"2026-10-{i+1:02}", "names": f"{LONG_NAME} {i}".upper()} for i in range(count)]}
        expected = [title, f"Launchpad: {LONG_NAME}"] + [f"{LONG_NAME} {i}" for i in range(count)] + [f"{i+1:02}-Oct-2026" for i in range(count)]
        groups = [("slots", "body", {"x": .5, "y": 1.35, "w": 12, "h": 3.95}),
                  ("launchpad", "body", {"x": .5, "y": 5.6, "w": 12, "h": .65})]
    else:
        data = {"title": title, "stats": [{"value": f"{LONG_VALUE} {i}", "label": f"{LONG_LABEL} {i}"} for i in range(count)]}
        expected = [title] + [value for stat in data["stats"] for value in stat.values()]
        groups = [("stats", "body", {"x": 5.5 if template == "person_stats" else .5,
                                      "y": 1.5, "w": 7 if template == "person_stats" else 12, "h": 4.7})]
    layout = doc(template)
    layout["slots"] = [slot("title", "title", {"x": .5, "y": .3, "w": 12, "h": .8})] + [slot(*group) for group in groups]
    for saved in layout["slots"]:
        if native_seed:
            saved["nativeGeometrySeed"] = copy.deepcopy(saved["bbox"])
        saved.update(defaultFont={"family": family, "size": 42, "weight": 700, "italic": True, "underline": True, "color": "#123456"},
                     textFrame={"unit": "in", "marginLeft": .08, "marginRight": .08, "marginTop": .01, "marginBottom": .01, "wordWrap": False},
                     align="right", verticalAlign="middle")
    raw = build_full_presentation([{"template": template, "_origin_id": "origin", "data": data}],
                                  resolved_layouts={"origin": layout}, linked_layout_keys=["origin"], chapter_theme=theme)
    prs = Presentation(raw)
    assert len(prs.slides) == 1
    shapes = [s for s in prs.slides[0].shapes if s.has_text_frame and s.text in expected]
    assert sorted(s.text for s in shapes) == sorted(expected)
    for shape in shapes:
        assert_fits(shape)
        assert shape.left >= 0 and shape.left + shape.width <= prs.slide_width
        assert shape.top >= 0 and shape.top + shape.height <= Inches(6.31) + 1
        frame = shape.text_frame
        assert frame.margin_left == Inches(.08) and frame.margin_right == Inches(.08)
        assert frame.vertical_anchor == MSO_ANCHOR.MIDDLE
        for paragraph in frame.paragraphs:
            assert paragraph.alignment == PP_ALIGN.RIGHT
            assert paragraph.font.underline
            for run in paragraph.runs:
                assert run.font.size == paragraph.font.size
                assert run.font.underline


def test_actual_native_seed_preserves_picture_crop_and_source_geometry(tmp_path):
    photo = tmp_path / "portrait.png"
    Image.new("RGB", (300, 600), "blue").save(photo)
    data = {"title": "Statistics", "name": "Alex Reed", "photo": str(photo),
            "photo_crop_x": .2, "photo_crop_y": .6, "photo_crop_zoom": 1.4,
            "stats": [{"value": LONG_VALUE, "label": LONG_LABEL}]}
    configs = [{"template": "person_stats", "_origin_id": "origin", "data": data}]
    native = Presentation(build_full_presentation(copy.deepcopy(configs)))
    layout = doc("person_stats")
    layout["slots"] = []
    for name, box in [("stats", {"x": 5, "y": 1.5, "w": 7, "h": 4}),
                      ("photo", {"x": 1, "y": 2, "w": 3, "h": 4})]:
        layout["slots"].append({"name": name, "kind": "body", "bbox": box, "nativeGeometrySeed": copy.deepcopy(box)})
    selected = Presentation(build_full_presentation(copy.deepcopy(configs), resolved_layouts={"origin": layout}, linked_layout_keys=["origin"]))
    def photos(prs):
        return [(s.left, s.top, s.width, s.height, s.crop_left, s.crop_top, s.crop_right, s.crop_bottom, s.image.blob)
                for s in prs.slides[0].shapes if s.shape_type == 13]
    assert photos(native) and photos(native) == photos(selected)
    def stats(prs):
        return [(s.text, s.left, s.top, s.width, s.height, s.text_frame._txBody.xml)
                for s in prs.slides[0].shapes if s.has_text_frame and s.text in (LONG_VALUE, LONG_LABEL)]
    assert stats(native) == stats(selected)
