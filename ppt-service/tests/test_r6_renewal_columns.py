"""R6 item 1: BASE_LAYOUT renewal columns use centred, non-overlapping frames."""
import os
import sys

import pytest
from pptx import Presentation
from pptx.enum.shapes import MSO_AUTO_SHAPE_TYPE

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_runtime  # noqa: E402
from linked_bindings import bound_shapes  # noqa: E402
from linked_chrome import apply_selected_bound_layout  # noqa: E402
from master_layout import render_chrome  # noqa: E402
from templates_misc import build_renewal_columns_slide  # noqa: E402
from theme import THEME_PATH  # noqa: E402

EMU = 914400.0
LT20 = {"id": "lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT"}


def _in(value):
    return value / EMU


def _build(data, theme=None):
    prs = Presentation(THEME_PATH)
    with theme_runtime.theme_build_context(theme):
        build_renewal_columns_slide(prs, data)
    return prs.slides[-1]


def _frame_shapes(slide):
    frames = []
    for shape in slide.shapes:
        try:
            if shape.auto_shape_type == MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE:
                frames.append(shape)
        except ValueError:
            pass
    return frames


def _lt20_renewals_accent_document():
    return {
        "background": {"type": "theme"},
        "elements": [{
            "id": "lt20-accent-frame", "type": "rect",
            "bbox": {"x": 4.8667, "y": 2.15, "w": 3.6, "h": 4.25},
            "fill": {"type": "solid", "color": "#FFFFFF"},
            "stroke": {"color": "#3B48AE", "width": 2}, "cornerRadius": 0.5,
        }],
    }


def _lt20_bound_renewals_document():
    document = _lt20_renewals_accent_document()
    document.update({
        "templateKey": "renewal_columns", "meta": {"sourceStaticMode": "replace"},
        "slots": [
            {"name": "title", "bbox": {"x": 0.8, "y": 1.4, "w": 11.2, "h": 0.55}},
            {"name": "subtitle", "bbox": {"x": 0.8, "y": 2.05, "w": 11.2, "h": 0.45}},
            *[{"name": f"col{column}_{part}", "bbox": {"x": x, "y": y, "w": w, "h": h}}
              for column, x in ((1, 0.7), (2, 4.911), (3, 9.122))
              for part, y, w, h in (("header", 2.3, 3.511, 0.55), ("names", 2.95, 3.311, 3.25))],
        ],
    })
    return document


def test_lt20_two_populated_columns_are_centred_and_clear_below_title():
    slide = _build({
        "col1_header": "Members who Renewed", "col1_names": "Asha\nBhavin",
        "col2_header": "Renewal for June", "col2_names": "Chirag\nDev",
    }, LT20)
    frames = _frame_shapes(slide)
    assert len(frames) == 2
    assert _in(frames[0].top) >= 2.15
    assert _in(frames[1].left) - _in(frames[0].left + frames[0].width) >= 0.30
    assert _in((frames[0].left + frames[1].left + frames[1].width) / 2) == pytest.approx(13.333 / 2, abs=0.01)
    assert _in(frames[0].left) >= 0
    assert _in(frames[-1].left + frames[-1].width) <= 13.333
    assert [shape.text for shape in bound_shapes(slide, "col1_names")] == ["Asha\nBhavin"]
    assert [shape.text for shape in bound_shapes(slide, "col2_names")] == ["Chirag\nDev"]


def test_lt20_populated_renewal_columns_skip_the_saved_accent_frame():
    """The layout chrome must not add a second frame over native BASE_LAYOUT frames."""
    slide = _build({
        "col1_header": "Members who Renewed", "col1_names": "Asha\nBhavin",
        "col2_header": "Renewal for June", "col2_names": "Chirag\nDev",
    }, LT20)

    render_chrome(slide, _lt20_renewals_accent_document())

    assert len(_frame_shapes(slide)) == 2


def test_lt20_populated_renewal_frames_survive_selected_layout_replacement():
    slide = _build({"col1_header": "Members who Renewed", "col1_names": "Asha\nBhavin"}, LT20)

    apply_selected_bound_layout(slide, _lt20_bound_renewals_document(), {}, template_key="renewal_columns")

    assert len(_frame_shapes(slide)) == 1


def test_lt20_empty_renewals_keep_the_saved_accent_frame():
    """The historic all-empty state has no native frames to replace the layout frame."""
    slide = _build({}, LT20)

    render_chrome(slide, _lt20_renewals_accent_document())

    assert any(
        _in(shape.left) == pytest.approx(4.8667, abs=0.001)
        and _in(shape.top) == pytest.approx(2.15, abs=0.001)
        for shape in _frame_shapes(slide)
    )


def test_lt20_long_names_flow_to_two_bound_columns_inside_one_frame():
    names = [f"Long Member Name {number}" for number in range(1, 25)]
    slide = _build({"col1_header": "Members who Renewed", "col1_names": "\n".join(names)}, LT20)
    (frame,) = _frame_shapes(slide)
    name_shapes = list(bound_shapes(slide, "col1_names"))
    assert len(name_shapes) == 2
    assert "\n".join(shape.text for shape in name_shapes).splitlines() == names
    assert all(frame.left <= shape.left and shape.left + shape.width <= frame.left + frame.width for shape in name_shapes)
    assert _in(name_shapes[1].left) - _in(name_shapes[0].left + name_shapes[0].width) >= 0.10


def test_lt20_thirty_four_renewal_names_fit_each_rendered_names_frame_vertically():
    """A 17-row two-column chunk must include each row's line and paragraph spacing."""
    names = [f"Member {number:02d}" for number in range(1, 35)]
    slide = _build({"col1_header": "Members who Renewed", "col1_names": "\n".join(names)}, LT20)
    name_shapes = list(bound_shapes(slide, "col1_names"))

    assert len(name_shapes) == 2
    for shape in name_shapes:
        rendered_height_pt = sum(
            paragraph.font.size.pt * 1.2 + paragraph.space_after.pt
            for paragraph in shape.text_frame.paragraphs
        )
        assert rendered_height_pt <= shape.height / 12700


def test_lt20_header_only_column_keeps_its_frame_without_failing():
    slide = _build({"col1_header": "Members who Renewed", "col1_names": ""}, LT20)
    (frame,) = _frame_shapes(slide)
    assert _in(frame.top) >= 2.15
    assert [shape.text for shape in bound_shapes(slide, "col1_header")] == ["Members who Renewed"]


def test_legacy_and_empty_lt20_keep_the_existing_three_empty_frames():
    legacy = _build({}, None)
    lt20 = _build({}, LT20)
    assert len(_frame_shapes(legacy)) == len(_frame_shapes(lt20)) == 3
    assert _in(_frame_shapes(legacy)[0].top) == _in(_frame_shapes(lt20)[0].top) == pytest.approx(1.9)
