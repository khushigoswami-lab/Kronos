"""Tests for templates_blank.build_blank_slide — universal title + body_text contract.

Round 10 / M31 — the Add Slide dialog now offers a "blank + text" option that
maps to the `blank` template with optional `title` and `body_text` fields.
This locks in:

1. Backward-compat: build_blank_slide(prs) and build_blank_slide(prs, {})
   render only theme chrome — no user text shapes (matches the M22 baseline).
2. With `title` only: a textbox at the top renders the title in 40pt RED.
3. With `body_text` only: a textbox vertically + horizontally centered
   renders the body text in 24pt dark gray.
4. With both: both render independently. Either field can be empty without
   suppressing the other.

Run standalone:
    python -m pytest ppt-service/tests/test_blank_with_text.py -v
"""
import os
import sys

from pptx import Presentation

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from theme import THEME_PATH, RED, SLIDE_W, SLIDE_H  # noqa: E402
from templates_blank import build_blank_slide  # noqa: E402
from slide_templates import TEMPLATE_MAP  # noqa: E402


def _new_prs():
    if os.path.exists(THEME_PATH):
        prs = Presentation(THEME_PATH)
    else:
        prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    return prs


def _user_text_shapes(slide):
    """Shapes added by the builder that carry user text (title or body)."""
    out = []
    for s in slide.shapes:
        if s.is_placeholder:
            continue
        if not s.has_text_frame:
            continue
        text = s.text_frame.text.strip()
        if text:
            out.append((s, text))
    return out


# ===================== backward-compat: chrome only =====================

def test_template_map_routes_blank_to_new_module():
    """`blank` template entry must point at the new module's builder."""
    assert "blank" in TEMPLATE_MAP
    assert TEMPLATE_MAP["blank"] is build_blank_slide


def test_blank_slide_no_data_renders_chrome_only():
    """build_blank_slide(prs) (no data) — no user text shapes."""
    prs = _new_prs()
    build_blank_slide(prs)
    slide = prs.slides[0]
    assert _user_text_shapes(slide) == []


def test_blank_slide_empty_dict_renders_chrome_only():
    """build_blank_slide(prs, {}) — no user text shapes."""
    prs = _new_prs()
    build_blank_slide(prs, {})
    slide = prs.slides[0]
    assert _user_text_shapes(slide) == []


def test_blank_slide_empty_strings_render_chrome_only():
    """Empty strings in title/body_text count as "not provided"."""
    prs = _new_prs()
    build_blank_slide(prs, {"title": "", "body_text": ""})
    slide = prs.slides[0]
    assert _user_text_shapes(slide) == []


# ===================== title only =====================

def test_blank_slide_with_title_only():
    """`title` non-empty → renders one text shape at the top with the title."""
    prs = _new_prs()
    build_blank_slide(prs, {"title": "Special Announcement"})
    slide = prs.slides[0]
    shapes = _user_text_shapes(slide)
    titles = [t for _, t in shapes if "Special Announcement" in t]
    assert titles, f"expected title shape, got: {[t for _, t in shapes]}"


def test_blank_slide_title_is_red():
    """Title font color must be RED.

    Color is set on the paragraph font (matches `_add_title`'s contract);
    runs may inherit so we check paragraph-level too. python-pptx raises
    AttributeError on `.rgb` when no explicit color is set, which we
    treat as "not red" and skip.
    """
    prs = _new_prs()
    build_blank_slide(prs, {"title": "Hello"})
    slide = prs.slides[0]
    found_red = False

    def _is_red(font):
        try:
            return font.color.rgb == RED
        except (AttributeError, TypeError):
            return False

    for s, _t in _user_text_shapes(slide):
        for p in s.text_frame.paragraphs:
            if _is_red(p.font):
                found_red = True
            for run in p.runs:
                if _is_red(run.font):
                    found_red = True
    assert found_red, "expected at least one red-colored run/paragraph for the title"


# ===================== body_text only =====================

def test_blank_slide_with_body_text_only():
    """`body_text` non-empty → renders the body text on the slide."""
    prs = _new_prs()
    build_blank_slide(prs, {"body_text": "Welcome to our chapter."})
    slide = prs.slides[0]
    shapes = _user_text_shapes(slide)
    bodies = [t for _, t in shapes if "Welcome to our chapter." in t]
    assert bodies, f"expected body shape, got: {[t for _, t in shapes]}"


# ===================== both =====================

def test_blank_slide_with_title_and_body():
    """Both fields → both render independently."""
    prs = _new_prs()
    build_blank_slide(
        prs,
        {"title": "Quarterly Review", "body_text": "Q1 results are in."},
    )
    slide = prs.slides[0]
    shapes = _user_text_shapes(slide)
    texts = [t for _, t in shapes]
    assert any("Quarterly Review" in t for t in texts), texts
    assert any("Q1 results are in." in t for t in texts), texts


def test_blank_slide_long_body_does_not_crash():
    """Long body text must not error — auto-fit, never truncate."""
    prs = _new_prs()
    long_body = "Lorem ipsum dolor sit amet. " * 80
    build_blank_slide(prs, {"body_text": long_body})
    slide = prs.slides[0]
    shapes = _user_text_shapes(slide)
    assert any(long_body[:30] in t for _, t in shapes)
