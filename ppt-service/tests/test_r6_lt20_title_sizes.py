"""R6 item 3: all BASE_LAYOUT titles use the 35 pt owner-sample size or fit below it."""
import copy
import logging
import os
import sys

import pytest
from pptx import Presentation
from pptx.util import Inches, Pt

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_runtime  # noqa: E402
from full_generation import build_slides_config  # noqa: E402
from linked_bindings import register_shape  # noqa: E402
from slide_templates import build_full_presentation  # noqa: E402
from templates_weekly import _member_width_in, _wrapped_line_count  # noqa: E402
from theme import THEME_PATH  # noqa: E402
from typography_contract import assert_typography_transition, clone_shape, fits  # noqa: E402

LT20 = {"id": "lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT", "fontFamily": "Arial",
        "palette": {"primary": "#3B48AE"}}

JOB03_TITLE_REPLAY = {
    "slides": {
        "slide_02_national_anthem": {"video_path": ""},
        "slide_47_did_we_skip": {},
        "slide_93_thank_you": {},
    },
    "enabled": {
        "slide_02_national_anthem": True,
        "slide_47_did_we_skip": True,
        "slide_93_thank_you": True,
    },
}

JOB03_LINKED_TITLES = {
    "slide_02_national_anthem": {
        "templateKey": "video",
        "slots": [{
            "name": "title", "kind": "title",
            "bbox": {"x": 0.5, "y": 0.15, "w": 12.333, "h": 0.9},
            "defaultFont": {"family": "Arial", "size": 40, "weight": 700},
            "textFrame": {"marginLeft": 0.1, "marginRight": 0.1,
                          "marginTop": 0.05, "marginBottom": 0.05,
                          "unit": "in", "wordWrap": True},
        }],
    },
    "slide_47_did_we_skip": {
        "templateKey": "title_only",
        "slots": [{
            "name": "title", "kind": "title",
            "bbox": {"x": 1.0, "y": 0.8, "w": 11.0, "h": 1.5},
            "defaultFont": {"family": "Arial", "size": 40, "weight": 700},
            "textFrame": {"marginLeft": 0.1, "marginRight": 0.1,
                          "marginTop": 0.05, "marginBottom": 0.05,
                          "unit": "in", "wordWrap": True},
        }],
    },
    "slide_93_thank_you": {
        "templateKey": "title_only",
        "slots": [{
            "name": "title", "kind": "title",
            "bbox": {"x": 1.0, "y": 1.5, "w": 11.0, "h": 1.5},
            "defaultFont": {"family": "Arial", "size": 40, "weight": 700},
            "textFrame": {"marginLeft": 0.1, "marginRight": 0.1,
                          "marginTop": 0.05, "marginBottom": 0.05,
                          "unit": "in", "wordWrap": True},
        }],
    },
}

JOB03_SHORT_TITLE_REPLAY = {
    "slides": {
        "slide_03_success_story": {"name": "Krunal Machchhar", "title": "Success Story"},
    },
    "enabled": {"slide_03_success_story": True},
}

JOB03_SHORT_TITLE_LAYOUT = {
    "slide_03_success_story": {
        "templateKey": "single_person",
        "slots": [{
            "name": "title", "kind": "title",
            "bbox": {"x": 0.8, "y": 1.4, "w": 11.2, "h": 0.55},
            "defaultFont": {"family": "Arial", "size": 35, "weight": 700},
            "textFrame": {"marginLeft": 0.1, "marginRight": 0.1,
                          "marginTop": 0.05, "marginBottom": 0.05,
                          "unit": "in", "wordWrap": True},
        }],
    },
}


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


def _shape_with_text(prs, text):
    for slide in prs.slides:
        for shape in slide.shapes:
            if shape.has_text_frame and shape.text == text:
                return shape
    raise AssertionError(f"missing replay title: {text}")


def test_job03_width_fitting_titles_are_all_35pt_after_full_generation():
    """The real job03 defaults must reach the title-size pass, not just synthetic bindings."""
    configs = build_slides_config(copy.deepcopy(JOB03_TITLE_REPLAY))
    prs = Presentation(build_full_presentation(
        configs,
        chapter_theme=LT20,
        resolved_layouts=JOB03_LINKED_TITLES,
        linked_layout_keys=set(JOB03_LINKED_TITLES),
    ))

    for text in ("National Anthem", "Members Weekly Presentation", "Thank You"):
        title = _shape_with_text(prs, text)
        usable = title.width / Inches(1) - (
            title.text_frame.margin_left + title.text_frame.margin_right
        ) / Inches(1)
        assert _member_width_in(text, 35, "Arial", True) <= usable
        assert _size(title) == 35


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


def test_lt20_width_fitting_title_diagnoses_a_box_too_short_for_35pt(caplog):
    """A width-valid one-line title logs its invalid box instead of silently accepting it."""
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    title = _title(slide, "Success Story", width=6.0, height=0.50)

    with caplog.at_level(logging.WARNING, logger="theme_titles"):
        theme_runtime.apply_theme_palette(prs, LT20)

    assert _size(title) == 35
    assert "too short for a 35 pt one-line title" in caplog.text


def test_job03_short_bound_title_warns_without_logging_payload_text(caplog):
    """The real 0.55-in job03 bound-title path stays generable and redacts its text."""
    configs = build_slides_config(copy.deepcopy(JOB03_SHORT_TITLE_REPLAY))
    with caplog.at_level(logging.WARNING, logger="theme_titles"):
        prs = Presentation(build_full_presentation(
            configs,
            chapter_theme=LT20,
            resolved_layouts=JOB03_SHORT_TITLE_LAYOUT,
            linked_layout_keys=set(JOB03_SHORT_TITLE_LAYOUT),
        ))

    title = _shape_with_text(prs, "Success Story")
    assert (title.left, title.top, title.width, title.height) == (
        Inches(.8), Inches(1.4), Inches(11.2), Inches(.55))
    original = clone_shape(title)
    for paragraph in original.text_frame.paragraphs:
        paragraph.font.size = Pt(35)
        for run in paragraph.runs:
            run.font.size = Pt(35)
    assert not fits(original), "the historical 35pt box really overflows"
    assert title.text == "Success Story"
    assert_typography_transition(original, title)
    assert title.top + title.height < Inches(6.41)
    assert "Success Story" not in caplog.text
    assert "too short for a 35 pt one-line title" in caplog.text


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
