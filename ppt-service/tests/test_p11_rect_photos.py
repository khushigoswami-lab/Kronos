"""P1.1 rect mode: rectangular person photos and placeholders (BASE_LAYOUT + photoShape == 'rect').

Rect mode is the BASE_LAYOUT chapter theme with ``photoShape: "rect"``, seen through
``theme_runtime.current_chapter_theme()``. Everything here must be invisible to LEGACY builds and to
BASE_LAYOUT themes that do not set ``photoShape``.
"""
import sys
from pathlib import Path

import pytest
from lxml import etree
from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.oxml.ns import qn
from pptx.util import Inches

PPT_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import theme_runtime  # noqa: E402
from linked_bindings import apply_bound_layout  # noqa: E402
from master_layout import apply_photo_shape  # noqa: E402

from theme import (  # noqa: E402
    THEME_PATH, _add_rounded_photo, normalise_portrait_box, photo_rect_mode,
)
import templates_champions  # noqa: E402
import templates_content  # noqa: E402
import templates_person as person  # noqa: E402

EMU = 914400
RECT_THEME = {"id": "t", "name": "t", "chromeMode": "BASE_LAYOUT", "photoShape": "rect", "keepOutZones": []}
BASE_THEME = {"id": "t", "name": "t", "chromeMode": "BASE_LAYOUT"}
LEGACY_THEME = {"id": "t", "name": "t", "chromeMode": "LEGACY"}
RING = "#4CAF50"


def _photo(tmp_path, size=(790, 1000), name="member.png"):
    path = tmp_path / name
    Image.new("RGB", size, "#2457A6").save(path)
    return str(path)


def _slide():
    prs = Presentation(THEME_PATH)
    return prs.slides.add_slide(prs.slide_layouts[11])


def _spPr(shape):
    return shape._element.spPr


def _prst(shape):
    return _spPr(shape).find(qn("a:prstGeom")).get("prst")


def _ln(shape):
    return _spPr(shape).find(qn("a:ln"))


def _distortion(pic):
    src_w, src_h = pic.image.size
    vis_w = src_w * (1 - pic.crop_left - pic.crop_right)
    vis_h = src_h * (1 - pic.crop_top - pic.crop_bottom)
    return abs((pic.width / pic.height) / (vis_w / vis_h) - 1)


def _add(slide, photo, box=(1.0, 1.0, 2.0, 2.5), **kwargs):
    left, top, width, height = box
    return _add_rounded_photo(slide, photo, Inches(left), Inches(top), Inches(width), Inches(height), **kwargs)


# --- mode detection ---------------------------------------------------------------------------------

@pytest.mark.parametrize("theme, expected", [
    (None, False), (LEGACY_THEME, False), ({**LEGACY_THEME, "photoShape": "rect"}, False),
    (BASE_THEME, False), ({**BASE_THEME, "photoShape": None}, False), (RECT_THEME, True),
])
def test_photo_rect_mode_needs_base_layout_and_rect(theme, expected):
    with theme_runtime.theme_build_context(theme):
        assert photo_rect_mode() is expected


# --- P1: picture and placeholder --------------------------------------------------------------------

def test_rect_picture_is_a_plain_rectangle_without_fill_or_outline(tmp_path):
    slide = _slide()
    with theme_runtime.theme_build_context(RECT_THEME):
        pic = _add(slide, _photo(tmp_path))
    assert pic.shape_type == MSO_SHAPE_TYPE.PICTURE
    assert _prst(pic) == "rect"
    assert len(_spPr(pic).find(qn("a:prstGeom")).findall(qn("a:gd"))) == 0
    assert _spPr(pic).find(qn("a:solidFill")) is None
    ln = _ln(pic)
    assert ln.find(qn("a:noFill")) is not None and ln.find(qn("a:solidFill")) is None


def test_rect_picture_with_status_ring_gets_a_6pt_rectangular_border(tmp_path):
    slide = _slide()
    with theme_runtime.theme_build_context(RECT_THEME):
        pic = _add(slide, _photo(tmp_path), ring_color_hex=RING, ring_pt=6)
    assert _prst(pic) == "rect"
    ln = _ln(pic)
    assert ln.get("w") == str(6 * 12700)
    assert ln.find(qn("a:solidFill")).find(qn("a:srgbClr")).get("val") == "4CAF50"
    assert ln.find(qn("a:noFill")) is None


def test_rect_picture_with_malformed_ring_colour_has_no_outline(tmp_path):
    slide = _slide()
    with theme_runtime.theme_build_context(RECT_THEME):
        pic = _add(slide, _photo(tmp_path), ring_color_hex="#12", ring_pt=6)
    assert _ln(pic).find(qn("a:noFill")) is not None


def test_rect_placeholder_is_a_grey_rectangle_with_no_photo_text():
    slide = _slide()
    with theme_runtime.theme_build_context(RECT_THEME):
        ph = _add(slide, "")
    assert ph.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE
    assert _prst(ph) == "rect"
    assert len(list(ph.adjustments)) == 0
    assert str(ph.fill.fore_color.rgb) == "DDDDDD"
    assert ph.text_frame.text == "No Photo"
    assert _ln(ph).find(qn("a:noFill")) is not None


def test_rect_placeholder_with_status_ring_has_a_coloured_6pt_border():
    slide = _slide()
    with theme_runtime.theme_build_context(RECT_THEME):
        ph = _add(slide, "", ring_color_hex=RING, ring_pt=6)
    assert _prst(ph) == "rect"
    assert str(ph.line.color.rgb) == "4CAF50"
    assert ph.line.width == 6 * 12700


def test_rect_placeholder_keeps_the_click_action():
    prs = Presentation(THEME_PATH)
    src = prs.slides.add_slide(prs.slide_layouts[11])
    target = prs.slides.add_slide(prs.slide_layouts[11])
    with theme_runtime.theme_build_context(RECT_THEME):
        ph = _add(src, "", click_target_slide=target)
    xml = etree.tostring(ph._element).decode()
    assert "hlinkClick" in xml and 'action="ppaction://hlinksldjump"' in xml


@pytest.mark.parametrize("theme", [None, LEGACY_THEME, {**LEGACY_THEME, "photoShape": "rect"}, BASE_THEME])
def test_everything_but_rect_mode_keeps_the_pill_picture_and_placeholder(tmp_path, theme):
    slide = _slide()
    with theme_runtime.theme_build_context(theme):
        pic = _add(slide, _photo(tmp_path), ring_color_hex=RING, ring_pt=6)
        ph = _add(slide, "")
    assert _prst(pic) == "roundRect"
    assert _spPr(pic).find(qn("a:prstGeom")).find(qn("a:avLst")).find(qn("a:gd")).get("fmla") == "val 50000"
    assert _ln(pic).get("w") == str(6 * 12700)
    assert _prst(ph) == "roundRect"
    assert ph.adjustments[0] == 0.5
    assert ph.line.width == 2 * 12700 and str(ph.line.color.rgb) == "BFBFBF"
    assert ph.width == Inches(2.0)  # never normalised outside rect mode


# --- P2: a slot cannot re-round a rect photo --------------------------------------------------------

@pytest.mark.parametrize("shape_name", ["pill", "circle", "rounded_rect", "hexagon"])
def test_apply_photo_shape_cannot_re_round_a_rect_picture(tmp_path, shape_name):
    slide = _slide()
    with theme_runtime.theme_build_context(RECT_THEME):
        pic = _add(slide, _photo(tmp_path))
        apply_photo_shape(pic, shape_name, corner_radius=0.3)
    assert _prst(pic) == "rect"
    assert len(_spPr(pic).find(qn("a:prstGeom")).findall(qn("a:gd"))) == 0


def test_apply_photo_shape_still_works_outside_rect_mode(tmp_path):
    slide = _slide()
    pic = _add(slide, _photo(tmp_path))
    apply_photo_shape(pic, "circle")
    assert _prst(pic) == "ellipse"
    with theme_runtime.theme_build_context(BASE_THEME):
        apply_photo_shape(pic, "hexagon")
    assert _prst(pic) == "hexagon"


# --- P3: bound-path crop for the final frame --------------------------------------------------------

def _person_slide(tmp_path, theme, **data):
    prs = Presentation(THEME_PATH)
    photo = _photo(tmp_path)
    with theme_runtime.theme_build_context(theme):
        slide = person.build_single_person_slide(
            prs, {"title": "President", "name": "N", "subtitle": "R", "photo": photo, **data})
        return slide, photo


def _portrait(slide, photo):
    with Image.open(photo) as src:
        size = src.size
    return next(s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE and s.image.size == size)


@pytest.mark.parametrize("theme", [BASE_THEME, RECT_THEME])
def test_bound_slot_recrops_the_portrait_for_the_final_frame(tmp_path, theme):
    slide, photo = _person_slide(tmp_path, theme)
    pic = _portrait(slide, photo)
    with theme_runtime.theme_build_context(theme):
        apply_bound_layout(slide, {"slots": [{"name": "photo", "bbox": {"x": 0.55, "y": 1.5, "w": 3.8, "h": 4.5}}]}, {})
    assert (pic.width, pic.height) == (Inches(3.8), Inches(4.5))
    assert _distortion(pic) <= 0.01


def test_bound_near_square_slot_narrows_a_rect_portrait_to_aspect_090(tmp_path):
    slide, photo = _person_slide(tmp_path, RECT_THEME)
    pic = _portrait(slide, photo)
    with theme_runtime.theme_build_context(RECT_THEME):
        apply_bound_layout(slide, {"slots": [{"name": "photo", "bbox": {"x": 1.0, "y": 1.5, "w": 4.0, "h": 4.0}}]}, {})
    assert pic.height == Inches(4.0)
    assert pic.top == Inches(1.5)
    assert pic.width / pic.height == pytest.approx(0.90, abs=1e-4)
    assert (pic.left + pic.width / 2) == pytest.approx(Inches(3.0), abs=2)
    assert _distortion(pic) <= 0.01
    assert _prst(pic) == "rect"


def test_bound_near_square_slot_keeps_a_non_rect_portrait_square(tmp_path):
    slide, photo = _person_slide(tmp_path, BASE_THEME)
    pic = _portrait(slide, photo)
    with theme_runtime.theme_build_context(BASE_THEME):
        apply_bound_layout(slide, {"slots": [{"name": "photo", "bbox": {"x": 1.0, "y": 1.5, "w": 4.0, "h": 4.0}}]}, {})
    assert pic.width == pic.height == Inches(4.0)
    assert _distortion(pic) <= 0.01


def test_bound_near_square_slot_narrows_a_rect_placeholder(tmp_path):
    prs = Presentation(THEME_PATH)
    with theme_runtime.theme_build_context(RECT_THEME):
        slide = person.build_single_person_slide(prs, {"title": "T", "name": "N", "subtitle": "R", "photo": ""})
        apply_bound_layout(slide, {"slots": [{"name": "photo", "bbox": {"x": 1.0, "y": 1.5, "w": 4.0, "h": 4.0}}]}, {})
    ph = next(s for s in slide.shapes if s.has_text_frame and s.text_frame.text == "No Photo")
    assert ph.height == Inches(4.0) and ph.top == Inches(1.5)
    assert ph.width / ph.height == pytest.approx(0.90, abs=1e-4)
    assert _prst(ph) == "rect"


# --- P4: portrait normalisation ---------------------------------------------------------------------

@pytest.mark.parametrize("w, h, expected_w", [
    (4.0, 4.0, 3.6), (3.8, 4.0, 3.6), (4.2, 4.0, 3.6), (3.76, 4.0, 3.76), (3.0, 4.0, 3.0), (3.2, 4.0, 3.2),
])
def test_normalise_portrait_box_threshold(w, h, expected_w):
    left, width = normalise_portrait_box(2.0, w, h)
    assert width == pytest.approx(expected_w)
    assert left + width / 2 == pytest.approx(2.0 + w / 2)  # horizontal centre kept


def test_normalised_picture_keeps_height_top_and_centre_and_is_cropped_for_the_new_frame(tmp_path):
    slide = _slide()
    with theme_runtime.theme_build_context(RECT_THEME):
        pic = _add(slide, _photo(tmp_path, (1000, 1000)), box=(0.75, 1.35, 4.0, 4.0))
    assert pic.height == Inches(4.0) and pic.top == Inches(1.35)
    assert pic.width == pytest.approx(Inches(3.6), abs=2)
    assert pic.left + pic.width / 2 == pytest.approx(Inches(2.75), abs=2)
    assert _distortion(pic) <= 0.01


def test_narrow_boxes_keep_their_size_in_rect_mode(tmp_path):
    slide = _slide()
    with theme_runtime.theme_build_context(RECT_THEME):
        pic = _add(slide, _photo(tmp_path), box=(1.0, 1.0, 2.0, 2.5))
    assert (pic.left, pic.width, pic.height) == (Inches(1.0), Inches(2.0), Inches(2.5))


def _photos_with_text(slide, text):
    return [s for s in slide.shapes if s.has_text_frame and s.text_frame.text == text]


def test_ahmedabad_stats_person_is_normalised_in_rect_mode(tmp_path):
    for photo, expect in ((_photo(tmp_path, (1000, 1000)), "picture"), ("", "placeholder")):
        prs = Presentation(THEME_PATH)
        with theme_runtime.theme_build_context(RECT_THEME):
            slide = templates_content.build_person_stats_slide(prs, {"title": "Region Stats", "photo": photo, "stats": []})
        if expect == "picture":
            shape = next(s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE and s.image.size == (1000, 1000))
        else:
            (shape,) = _photos_with_text(slide, "No Photo")
        # L4 measured slide 38: this builder now uses the existing hero frame,
        # while generic square-box normalization above still uses aspect 0.90.
        assert shape.top == Inches(1.35)
        assert shape.left == pytest.approx(Inches(1.099), abs=2)
        assert shape.width == pytest.approx(Inches(3.25084), abs=2)
        assert shape.height == Inches(3.979)
        assert shape.width / shape.height == pytest.approx(0.817, abs=1e-4)
        assert _prst(shape) == "rect"


def test_ahmedabad_stats_person_is_unchanged_outside_rect_mode(tmp_path):
    for theme in (None, BASE_THEME):
        prs = Presentation(THEME_PATH)
        with theme_runtime.theme_build_context(theme):
            slide = templates_content.build_person_stats_slide(prs, {"title": "Region Stats", "photo": "", "stats": []})
        (shape,) = _photos_with_text(slide, "No Photo")
        assert shape.width == shape.height == Inches(4.0)
        assert _prst(shape) == "roundRect"


def test_champions_photos_are_rect_and_portrait_in_rect_mode(tmp_path):
    photo = _photo(tmp_path, (1000, 1000))
    for members in ([{"name": "A", "photo": photo}],
                    [{"name": f"M{i}", "photo": photo if i % 2 else ""} for i in range(4)]):
        prs = Presentation(THEME_PATH)
        with theme_runtime.theme_build_context(RECT_THEME):
            slide = templates_champions.build_champions_auto_slide(
                prs, {"title": "Champions", "members": members, "category": "C"})
        frames = [s for s in slide.shapes
                  if (s.shape_type == MSO_SHAPE_TYPE.PICTURE) or (s.has_text_frame and s.text_frame.text == "No Photo")]
        assert len(frames) == len(members)
        for frame in frames:
            assert _prst(frame) == "rect"
            assert frame.width / frame.height <= 0.94
