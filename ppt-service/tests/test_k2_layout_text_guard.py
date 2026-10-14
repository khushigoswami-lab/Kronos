"""K2 guards inspect complete text and actual boxes with independent font metrics."""
import io
import os
import sys
from pathlib import Path

import pytest
from PIL import ImageFont
from pptx import Presentation
from pptx.util import Inches

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from templates_misc import build_speaker_rotation_slide
from templates_content import build_stats_slide, build_person_stats_slide, build_external_pptx_slide
from theme import THEME_PATH
from theme_runtime import theme_build_context, apply_theme_palette
from template_text import refit_template_text_after_layout
from linked_bindings import apply_bound_layout, bound_shapes

LONG_NAME = "Dr. Vishwanath Krishnamurthy & CA Chandrashekhar Subramanian & Dr. Ananthakrishnan Venkataraman & CS Mahalakshmi Ramachandran"
LONG_VALUE = "123,456,789,012,345,678,901,234,567,890 Crores"
LONG_LABEL = "International Members Building Lasting Business Relationships Worldwide " * 6


def _font(family, bold, size, italic=False):
    # Use real font files, independently of the production glyph-width table.
    windows = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
    files = {
        ("Arial", False): [windows / "arial.ttf", Path("/usr/share/fonts/truetype/msttcorefonts/Arial.ttf"), Path("/usr/share/fonts/truetype/msttcorefonts/arial.ttf")],
        ("Arial", True): [windows / "arialbd.ttf", Path("/usr/share/fonts/truetype/msttcorefonts/Arial_Bold.ttf"), Path("/usr/share/fonts/truetype/msttcorefonts/arialbd.ttf")],
        ("Calibri", False): [windows / "calibri.ttf", Path("/usr/share/fonts/truetype/crosextra/Carlito-Regular.ttf")],
        ("Calibri", True): [windows / "calibrib.ttf", Path("/usr/share/fonts/truetype/crosextra/Carlito-Bold.ttf")],
    }
    if italic:
        name = ("arialbi" if bold else "ariali") if family == "Arial" else ("calibriz" if bold else "calibrii")
        linux = ("Arial_Bold_Italic.ttf" if bold else "Arial_Italic.ttf") if family == "Arial" else ("Carlito-BoldItalic.ttf" if bold else "Carlito-Italic.ttf")
        files[(family, bool(bold))] = [windows / f"{name}.ttf", Path("/usr/share/fonts/truetype/msttcorefonts") / linux, Path("/usr/share/fonts/truetype/msttcorefonts") / f"{name}.ttf", Path("/usr/share/fonts/truetype/crosextra") / linux]
    style = "BoldItalic" if bold and italic else "Bold" if bold else "Italic" if italic else "Regular"
    # Independent lookup: explicitly use the installed metric-compatible face,
    # including its style; never borrow production lookup or compiled advances.
    if family == "Arial":
        files[(family, bool(bold))].extend(Path(directory) / f"LiberationSans-{style}.ttf" for directory in
            ("/usr/share/fonts/truetype/liberation", "/usr/share/fonts/truetype/liberation2"))
    else:
        files[(family, bool(bold))].append(Path("/usr/share/fonts/truetype/carlito") / f"Carlito-{style}.ttf")
    for file in files[(family, bool(bold))]:
        if file.is_file():
            return ImageFont.truetype(str(file), round(size * 20))
    pytest.fail(f"Independent {family} metrics require the real font or its metric-compatible replacement")


def assert_fits(shape):
    frame = shape.text_frame
    width = (shape.width - frame.margin_left - frame.margin_right) / Inches(1)
    height = (shape.height - frame.margin_top - frame.margin_bottom) / Inches(1)
    total_height = 0
    for paragraph in frame.paragraphs:
        size = paragraph.font.size.pt
        from test_k2_all_template_guard import independent_inherited_family
        family = paragraph.font.name or independent_inherited_family(shape.part.slide)
        font = _font(family, paragraph.font.bold, size, paragraph.font.italic)
        line_count = 0
        for segment in paragraph.text.split("\v"):
            current, count = "", 1
            for word in segment.split(" "):
                word_width = font.getlength(word) / 20 / 72
                assert word_width <= width + .002, (shape.text, size, word_width, width)
                candidate = word if not current else current + " " + word
                if current and font.getlength(candidate) / 20 / 72 > width:
                    assert frame.word_wrap is True, shape.text
                    count += 1
                    current = word
                else:
                    current = candidate
            line_count += count
        # At single spacing, Arial's first-line native height is 1.09em and
        # further lines are 1.20em (existing native calibration in visitor tests).
        # 1.20em per line is conservative for both Arial and Calibri.
        total_height += line_count * size * 1.2 / 72
    assert total_height <= height + .002, (shape.text, total_height, height)


THEMES = [None, {"id": "legacy", "name": "Legacy", "chromeMode": "LEGACY"},
          {"id": "base", "name": "Base", "chromeMode": "BASE_LAYOUT", "fontFamily": "Arial"},
          {"id": "calibri", "name": "Calibri", "chromeMode": "BASE_LAYOUT", "fontFamily": "Calibri",
           "keepOutZones": [{"xIn": 11.3, "yIn": 6.41, "widthIn": 2, "heightIn": 1.09}]}]


@pytest.mark.parametrize("theme", THEMES, ids=["default", "legacy", "base-arial", "base-calibri-timer"])
@pytest.mark.parametrize("count", [4, 6, 9, 16])
@pytest.mark.parametrize("legacy_input", [False, True], ids=["structured", "textarea"])
def test_rotation_keeps_all_long_names_dates_and_launchpad_above_footer(theme, count, legacy_input):
    names = [f"{LONG_NAME} {i}" for i in range(count)]
    data = {"launchpad": LONG_NAME.upper()}
    if legacy_input:
        data["slots"] = "\n".join(f"{i+1:02}-10-2026: {name.upper()}" for i, name in enumerate(names))
    else:
        data["slot_list"] = [{"date": f"2026-10-{i+1:02}", "names": name.upper()} for i, name in enumerate(names)]
    prs = Presentation(THEME_PATH)
    with theme_build_context(theme):
        build_speaker_rotation_slide(prs, data)
        apply_theme_palette(prs, theme)
    stream = io.BytesIO()
    prs.save(stream)
    shapes = [s for slide in Presentation(stream).slides for s in slide.shapes if s.has_text_frame]
    texts = [s.text for s in shapes]
    for i, name in enumerate(names):
        assert texts.count(name) == 1
        assert texts.count(f"{i+1:02}-Oct-2026") == 1
    assert f"Launchpad: {LONG_NAME}" in texts
    body = [s for s in shapes if s.text != "Speaker Rotation"]
    for shape in body:
        assert shape.top >= Inches(1.35)
        assert shape.top + shape.height <= Inches(6.31) + 1
        assert shape.left >= 0 and shape.left + shape.width <= prs.slide_width + 1
        assert_fits(shape)
    for i, left in enumerate(body):
        for right in body[i+1:]:
            assert (left.left + left.width <= right.left + 1 or right.left + right.width <= left.left + 1
                    or left.top + left.height <= right.top + 1 or right.top + right.height <= left.top + 1)


@pytest.mark.parametrize("theme", THEMES, ids=["default", "legacy", "base-arial", "base-calibri-timer"])
@pytest.mark.parametrize("builder", [build_stats_slide, build_person_stats_slide], ids=["stats", "person-stats"])
@pytest.mark.parametrize("count", [1, 4, 6, 10])
def test_all_stat_values_and_labels_fit_width_height_and_footer(theme, builder, count):
    stats = [{"value": f"{LONG_VALUE} {i}", "label": f"{LONG_LABEL} {i}"} for i in range(count)]
    prs = Presentation(THEME_PATH)
    with theme_build_context(theme):
        slide = builder(prs, {"stats": stats})
        apply_theme_palette(prs, theme)
    texts = [s.text for s in slide.shapes if s.has_text_frame]
    for stat in stats:
        for value in stat.values():
            assert texts.count(value) == 1
            shape = next(s for s in slide.shapes if s.has_text_frame and s.text == value)
            assert shape.top + shape.height <= Inches(6.31) + 1
            assert_fits(shape)


@pytest.mark.parametrize("builder", [build_speaker_rotation_slide, build_stats_slide, build_person_stats_slide, build_external_pptx_slide])
def test_long_titles_preserve_every_character_and_fit_their_actual_box(builder):
    title = "Speaker Rotation and International Chapter Business Statistics " * 5
    slide = builder(Presentation(THEME_PATH), {"title": title})
    shape = next(s for s in slide.shapes if s.has_text_frame and s.text == title)
    assert_fits(shape)


def test_controller_final_fit_hook_handles_real_saved_master_geometry_and_run_overrides():
    """Hook contract only: the unowned layout pass still needs controller wiring."""
    slide = build_speaker_rotation_slide(Presentation(THEME_PATH), {
        "slot_list": [{"date": f"2026-10-{i+1:02}", "names": f"{LONG_NAME} {i}"} for i in range(6)],
        "launchpad": LONG_NAME,
    })
    apply_bound_layout(slide, {"slots": [{"name": "slots", "bbox": {"x": .5, "y": 1.35, "w": 12, "h": 4.3},
                                         "defaultFont": {"family": "Arial", "size": 28}}]}, {})
    shapes = bound_shapes(slide, "slots")
    for shape in shapes:
        text = shape.text
        refit_template_text_after_layout(shape)
        assert shape.text == text
        assert_fits(shape)
        assert all(run.font.size == shape.text_frame.paragraphs[0].font.size
                   for run in shape.text_frame.paragraphs[0].runs)
