"""R6 item 1: BASE_LAYOUT renewal columns use centred, non-overlapping frames."""
import copy
import io
import os
import sys
from pathlib import Path

import pytest
from PIL import ImageFont
from pptx import Presentation
from pptx.enum.shapes import MSO_AUTO_SHAPE_TYPE

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_runtime  # noqa: E402
from linked_bindings import bound_shapes, validate_bound_layout_geometry  # noqa: E402
from linked_chrome import BoundPlacementUnavailable, apply_selected_bound_layout, validate_bound_layout  # noqa: E402
from master_layout import render_chrome  # noqa: E402
from templates_misc import build_renewal_columns_slide  # noqa: E402
from theme import THEME_PATH  # noqa: E402
from slide_templates import build_full_presentation  # noqa: E402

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
            *[{"name": f"col{column}_{part}", "bbox": {"x": x + inset, "y": y, "w": w, "h": h}}
              for column, x in ((1, 0.7), (2, 4.911), (3, 9.122))
              for part, inset, y, w, h in (("header", 0, 2.3, 3.511, 0.55), ("names", 0.1, 2.95, 3.311, 3.25))],
        ],
    })
    return document


FROZEN_RENEWALS = {
    "title": "Secretary Treasurer\u2019s Report", "subtitle": "Upcoming Renewals:",
    "col1_header": "Members who Renewed",
    "col1_names": "Swapnil Shah\nDiya Shah\nNandesh Sampat",
    "col2_header": "November",
    "col2_names": "Dr. Ronak Patel\nJigar Shah\nMalay Shah\nKamlesh Tiwari\nCA Saharsh Gandhi",
}


def _assert_owned_columns(slide, data, numbers, *, serialized=False):
    frames = _frame_shapes(slide)
    assert len(frames) == len(numbers)
    subtitle = next(shape for shape in slide.shapes if shape.has_text_frame and shape.text == data["subtitle"])
    title = next(shape for shape in slide.shapes if shape.has_text_frame and shape.text == data["title"])
    assert title.top + title.height <= subtitle.top
    for first, second in zip(frames, frames[1:]):
        assert _in(second.left - first.left - first.width) >= 0.30
    for frame, number in zip(frames, numbers):
        header = data[f"col{number}_header"]
        expected_names = data[f"col{number}_names"].splitlines()
        if serialized:
            header_shapes = [shape for shape in slide.shapes if shape.has_text_frame and shape.text == header]
            name_shapes = [shape for shape in slide.shapes if shape.has_text_frame
                           and shape.text and shape.text.splitlines()[0] in expected_names]
        else:
            header_shapes = list(bound_shapes(slide, f"col{number}_header"))
            name_shapes = list(bound_shapes(slide, f"col{number}_names"))
        assert [shape.text.replace("\v", "\n") for shape in header_shapes] == [header]
        assert [name for shape in name_shapes for name in shape.text.splitlines()] == expected_names
        for shape in header_shapes + name_shapes:
            assert frame.left <= shape.left
            assert shape.left + shape.width <= frame.left + frame.width
            assert frame.top <= shape.top
            assert shape.top >= subtitle.top + subtitle.height
            assert shape.top + shape.height <= frame.top + frame.height
        assert all(shape.top >= header_shapes[0].top + header_shapes[0].height for shape in name_shapes)


def test_selected_lt20_frozen_two_columns_keep_all_text_in_its_own_frame_below_subtitle():
    slide = _build(FROZEN_RENEWALS, LT20)
    document = _lt20_bound_renewals_document()
    original = copy.deepcopy(document)
    apply_selected_bound_layout(slide, document, {}, template_key="renewal_columns")
    _assert_owned_columns(slide, FROZEN_RENEWALS, (1, 2))
    assert document == original


def test_selected_lt20_frozen_november_header_and_names_stay_in_the_right_frame():
    slide = _build(FROZEN_RENEWALS, LT20)
    apply_selected_bound_layout(slide, _lt20_bound_renewals_document(), {}, template_key="renewal_columns")
    right_frame = _frame_shapes(slide)[1]
    for shape in (*bound_shapes(slide, "col2_header"), *bound_shapes(slide, "col2_names")):
        assert shape.left >= right_frame.left
        assert shape.left + shape.width <= right_frame.left + right_frame.width


@pytest.mark.parametrize("numbers", [(1,), (2,), (3,), (1, 2), (1, 3), (2, 3), (1, 2, 3)])
def test_selected_lt20_keeps_populated_and_sparse_source_columns_in_their_frames(numbers):
    data = {"title": "Secretary Treasurer's Report", "subtitle": "Upcoming Renewals:"}
    for number in numbers:
        data.update({f"col{number}_header": f"Renewal for November group {number}",
                     f"col{number}_names": f"Dr. Prathamesh Chandrakant Deshmukh {number}\nCA Saharsh Gandhi {number}"})
    slide = _build(data, LT20)
    apply_selected_bound_layout(slide, _lt20_bound_renewals_document(), {}, template_key="renewal_columns")
    _assert_owned_columns(slide, data, numbers)
    for number in set((1, 2, 3)) - set(numbers):
        assert not bound_shapes(slide, f"col{number}_header")
        assert not bound_shapes(slide, f"col{number}_names")


def test_selected_lt20_header_only_column_is_below_subtitle_and_inside_frame():
    data = {"title": "Secretary Treasurer's Report", "subtitle": "Upcoming Renewals:",
            "col3_header": "Members who Renewed", "col3_names": ""}
    slide = _build(data, LT20)
    apply_selected_bound_layout(slide, _lt20_bound_renewals_document(), {}, template_key="renewal_columns")
    _assert_owned_columns(slide, data, (3,))


def _assert_text_fits_with_font_metrics(shape):
    """Independent Arial-compatible font advances, including margins and wraps."""
    font_path = next(path for path in (
        Path("C:/Windows/Fonts/arialbd.ttf"),
        Path("/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf"),
        Path("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"),
    ) if path.exists())
    font = ImageFont.truetype(str(font_path), 1024)
    tf = shape.text_frame
    usable_width = _in(shape.width - tf.margin_left - tf.margin_right) * 72
    usable_height = _in(shape.height - tf.margin_top - tf.margin_bottom) * 72
    height = 0
    for paragraph in tf.paragraphs:
        size = paragraph.font.size.pt
        lines = 0
        for explicit_line in paragraph.text.split("\v"):
            lines += 1
            current = ""
            for word in explicit_line.split(" "):
                assert font.getlength(word) * size / 1024 <= usable_width
                candidate = word if not current else current + " " + word
                if current and font.getlength(candidate) * size / 1024 > usable_width:
                    lines += 1
                    current = word
                else:
                    current = candidate
        spacing = paragraph.line_spacing
        if isinstance(spacing, float):
            leading = size * spacing * font.font.height / 1024
        elif spacing is not None:
            leading = spacing.pt
        else:
            leading = size * font.font.height / 1024
        height += lines * leading + (paragraph.space_after.pt if paragraph.space_after else 0)
    assert height <= usable_height


@pytest.mark.parametrize("count", [13, 24, 34])
@pytest.mark.parametrize("numbers", [(1, 3), (1, 2, 3)])
def test_selected_lt20_long_names_and_multiline_headers_fit_without_truncation(count, numbers):
    data = {"title": "Secretary Treasurer's Report", "subtitle": "Upcoming Renewals:"}
    for number in numbers:
        data[f"col{number}_header"] = f"Members who Renewed\nNovember group {number}"
        data[f"col{number}_names"] = "\n".join(
            f"Dr. Prathamesh Chandrakant Deshmukh {number}-{index:02d}" for index in range(count))
    slide = _build(data, LT20)
    apply_selected_bound_layout(slide, _lt20_bound_renewals_document(), {}, template_key="renewal_columns")
    _assert_owned_columns(slide, data, numbers)
    for number in numbers:
        for shape in (*bound_shapes(slide, f"col{number}_header"), *bound_shapes(slide, f"col{number}_names")):
            _assert_text_fits_with_font_metrics(shape)


def test_selected_lt20_full_pipeline_serializes_coherent_renewal_frames_and_text():
    result = build_full_presentation(
        [{"template": "renewal_columns", "data": copy.deepcopy(FROZEN_RENEWALS), "_origin_id": "renewals"}],
        chapter_theme=LT20, resolved_layouts={"renewals": _lt20_bound_renewals_document()},
        asset_lookup={}, linked_layout_keys=["renewals"],
    )
    slide = Presentation(io.BytesIO(result.getvalue())).slides[-1]
    _assert_owned_columns(slide, FROZEN_RENEWALS, (1, 2), serialized=True)


@pytest.mark.parametrize("subtitle_y", [4.7, 4.9, 5.3, 6.0])
@pytest.mark.parametrize("header_only", [False, True])
@pytest.mark.parametrize("isolate_slides", [False, True])
def test_selected_lt20_low_subtitle_keeps_intact_builder_slide(
        subtitle_y, header_only, isolate_slides, tmp_path, caplog):
    """Valid saved headings with no body room must neither corrupt nor omit a slide."""
    data = (dict(FROZEN_RENEWALS) if not header_only else {
        "title": FROZEN_RENEWALS["title"], "subtitle": FROZEN_RENEWALS["subtitle"],
        "col3_header": "Members who Renewed", "col3_names": "",
    })
    document = _lt20_bound_renewals_document()
    document["slots"][1]["bbox"]["y"] = subtitle_y
    original = copy.deepcopy(document)
    source = _build(data, LT20)
    assert validate_bound_layout("renewal_columns", document) == "replace"
    validate_bound_layout_geometry(source, document)
    config = [{"template": "renewal_columns", "data": data, "_origin_id": "renewals"}]
    baseline = build_full_presentation(
        copy.deepcopy(config), chapter_theme=LT20, output_path=str(tmp_path / "builder.pptx"),
    )
    caplog.clear()
    result = build_full_presentation(
        copy.deepcopy(config), chapter_theme=LT20, resolved_layouts={"renewals": document},
        asset_lookup={}, linked_layout_keys=["renewals"], isolate_slides=isolate_slides,
        output_path=str(tmp_path / "selected.pptx"),
    )
    assert result._origin_keys == ["renewals"]
    assert result._omitted_slides == []
    slide = Presentation(tmp_path / "selected.pptx").slides[-1]
    builder = Presentation(tmp_path / "builder.pptx").slides[-1]
    assert len(result.slides) == len(baseline.slides) == 1
    # All shape geometry, full ordered text, fonts, colours and chrome survive.
    assert slide._element.xml == builder._element.xml
    assert [shape.text for shape in slide.shapes if shape.has_text_frame and shape.text] == (
        [data["title"], data["subtitle"], data["col3_header"]] if header_only else
        [data["title"], data["subtitle"], data["col1_header"], data["col1_names"],
         data["col2_header"], data["col2_names"]]
    )
    assert all(shape.top >= 0 and shape.left >= 0 and shape.width > 0 and shape.height > 0
               for shape in slide.shapes)
    _assert_owned_columns(slide, data, (3,) if header_only else (1, 2), serialized=True)
    assert document == original
    messages = [record.getMessage() for record in caplog.records]
    assert len(messages) == 1
    assert messages[0].startswith("Bound layout skipped for renewals")
    assert "keeping the builder's own output" in messages[0]


@pytest.mark.parametrize("header_only", [False, True])
def test_selected_lt20_insufficient_room_raises_before_any_slide_mutation(header_only):
    data = (dict(FROZEN_RENEWALS) if not header_only else {
        "col3_header": "Members who Renewed", "col3_names": "",
    })
    slide = _build(data, LT20)
    document = _lt20_bound_renewals_document()
    document["slots"][1]["bbox"]["y"] = 4.9
    original_document = copy.deepcopy(document)
    original_slide = slide._element.xml
    with pytest.raises(BoundPlacementUnavailable):
        apply_selected_bound_layout(slide, document, {}, template_key="renewal_columns")
    assert slide._element.xml == original_slide
    assert document == original_document


def test_selected_lt20_low_matching_heading_seeds_keep_native_geometry(caplog):
    """A low saved seed is not an applied heading position until its bbox changes."""
    document = _lt20_bound_renewals_document()
    document["slots"][1]["bbox"]["y"] = 4.9
    for slot in document["slots"][:2]:
        slot["nativeGeometrySeed"] = copy.deepcopy(slot["bbox"])
    original = copy.deepcopy(document)
    result = build_full_presentation(
        [{"template": "renewal_columns", "data": copy.deepcopy(FROZEN_RENEWALS), "_origin_id": "renewals"}],
        chapter_theme=LT20, resolved_layouts={"renewals": document},
        asset_lookup={}, linked_layout_keys=["renewals"],
    )
    slide = Presentation(io.BytesIO(result.getvalue())).slides[-1]
    _assert_owned_columns(slide, FROZEN_RENEWALS, (1, 2), serialized=True)
    subtitle = next(shape for shape in slide.shapes if shape.has_text_frame and shape.text == FROZEN_RENEWALS["subtitle"])
    assert _in(subtitle.top) == pytest.approx(1.1)
    assert _in(_frame_shapes(slide)[0].top) == pytest.approx(2.15)
    assert not any("Bound layout skipped" in record.getMessage() for record in caplog.records)
    assert document == original


@pytest.mark.parametrize("theme", [None, LT20])
def test_selected_empty_renewals_retain_saved_accent_and_original_slot_behavior(theme):
    slide = _build({}, theme)
    document = _lt20_bound_renewals_document()
    apply_selected_bound_layout(slide, document, {}, template_key="renewal_columns")
    (frame,) = _frame_shapes(slide)
    assert _in(frame.left) == pytest.approx(4.8667, abs=0.001)
    assert _in(frame.top) == pytest.approx(2.15)
    for number in (1, 2, 3):
        (header,) = bound_shapes(slide, f"col{number}_header")
        (names,) = bound_shapes(slide, f"col{number}_names")
        assert not header.text and not names.text
        assert _in(header.top) == pytest.approx(2.30)
        assert _in(names.top) == pytest.approx(2.95)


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
