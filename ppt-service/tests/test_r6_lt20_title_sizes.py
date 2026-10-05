"""R6 item 3: all BASE_LAYOUT titles use the 35 pt owner-sample size or fit below it."""
import os
import sys

import pytest
from pptx import Presentation
from pptx.util import Inches, Pt

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_runtime  # noqa: E402
from linked_bindings import register_shape  # noqa: E402
from templates_weekly import _member_width_in, _wrapped_line_count  # noqa: E402
from theme import THEME_PATH  # noqa: E402

LT20 = {"id": "lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT", "fontFamily": "Arial",
        "palette": {"primary": "#3B48AE"}}


def _title(slide, text, left=0.5, width=12.333, height=0.9):
    shape = slide.shapes.add_textbox(Inches(left), Inches(0.15), Inches(width), Inches(height))
    paragraph = shape.text_frame.paragraphs[0]
    paragraph.text = text
    paragraph.font.size = Pt(48)
    paragraph.font.bold = True
    register_shape(slide, "title", shape)
    return shape


def _size(shape):
    paragraph = shape.text_frame.paragraphs[0]
    return (paragraph.runs[0].font.size or paragraph.font.size).pt


def test_lt20_title_is_reset_to_the_35pt_mode_from_the_owner_sample():
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    title = _title(slide, "Short Title")
    theme_runtime.apply_theme_palette(prs, LT20)
    assert _size(title) == 35


def test_lt20_single_line_title_keeps_35pt_within_the_allowed_height_tolerance():
    """A width-fitting one-line title may use up to 10% of its box as real-font tolerance."""
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    title = _title(slide, "Success Story", width=6.0, height=0.634)

    theme_runtime.apply_theme_palette(prs, LT20)

    assert _size(title) == 35


def test_lt20_title_shrinks_on_one_line_before_using_two_lines():
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    title = _title(slide, "Measured Title Sizing", width=4.0)
    theme_runtime.apply_theme_palette(prs, LT20)
    size = _size(title)
    usable = title.width / Inches(1) - (title.text_frame.margin_left + title.text_frame.margin_right) / Inches(1)
    assert 24 <= size < 35
    assert _member_width_in(title.text, size, "Arial", True) <= usable
    assert _wrapped_line_count(title.text, size, usable, "Arial", True) == 1


def test_lt20_title_uses_two_lines_without_truncating_when_24pt_one_line_cannot_fit():
    text = "A Title Whose Separate Words Need A Second Line In This Narrow Box"
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    title = _title(slide, text, width=2.5, height=0.9)
    before = (title.left, title.top, title.width, title.height)
    theme_runtime.apply_theme_palette(prs, LT20)
    size = _size(title)
    usable = title.width / Inches(1) - (title.text_frame.margin_left + title.text_frame.margin_right) / Inches(1)
    assert title.text == text
    assert (title.left, title.top, title.width, title.height) == before
    assert title.text_frame.word_wrap is True
    assert _wrapped_line_count(text, size, usable, "Arial", True) <= 2
    assert size <= 35


def test_lt20_title_shrinks_an_unbroken_word_to_the_measured_box_width():
    """The two-line fallback must not treat an overwide unbroken word as fitting."""
    text = "Pneumonoultramicroscopicsilicovolcanoconiosis"
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    title = _title(slide, text, width=2.5, height=0.9)
    theme_runtime.apply_theme_palette(prs, LT20)
    size = _size(title)
    usable = title.width / Inches(1) - (title.text_frame.margin_left + title.text_frame.margin_right) / Inches(1)

    assert title.text == text
    assert title.text_frame.word_wrap is True
    assert _member_width_in(text, size, "Arial", True) <= usable
