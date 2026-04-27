"""Tests for build_quote_slide — the prose/quote-renderer for slide_92.

Background: slide_92_positive_quote previously used the `text_content`
template, which splits on \\n and renders each line as a red-oval bullet.
Authors writing a quote like:

    The way to get started is to quit talking and begin doing.
    — Walt Disney

ended up with two bullet rows. The new `quote` template renders the entire
content as a single centered prose paragraph with a dynamic font size, no
bullet markers and no decorative quotation marks.
"""
import os
import sys

import pytest
from pptx import Presentation
from pptx.enum.text import PP_ALIGN
from pptx.util import Pt
from pptx.oxml.ns import qn

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_content import build_quote_slide  # noqa: E402
from slide_templates import TEMPLATE_MAP  # noqa: E402
from theme import SAFE_TOP, SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT  # noqa: E402

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def _content_textbox(slide, title_text):
    """Return the textbox shape that holds the quote body (not the title)."""
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    candidates = []
    for sh in slide.shapes:
        # Only plain text-frame shapes (textboxes), not pictures or auto shapes.
        if sh.shape_type != MSO_SHAPE_TYPE.TEXT_BOX:
            continue
        if not sh.has_text_frame:
            continue
        text = sh.text_frame.text
        if not text.strip():
            continue
        if title_text and text.strip() == title_text:
            continue
        candidates.append(sh)
    assert candidates, "Expected at least one body textbox on the quote slide"
    # If multiple, pick the largest by area (the prose body, not a label).
    candidates.sort(key=lambda s: s.width * s.height, reverse=True)
    return candidates[0]


def _has_bullet_marker(text_frame_xml):
    """Walk the textbox XML for ANY visible bullet marker.

    Returns True if <a:buChar> or <a:buAutoNum> elements appear (those are
    the only markers python-pptx / PowerPoint render visibly). <a:buNone>
    is the explicit "no bullet" declaration and is allowed.
    """
    bu_char = text_frame_xml.findall('.//' + qn('a:buChar'))
    bu_auto = text_frame_xml.findall('.//' + qn('a:buAutoNum'))
    return bool(bu_char) or bool(bu_auto)


def test_quote_slide_registered_in_template_map():
    """The 'quote' template must be in TEMPLATE_MAP so meeting_config can use it."""
    assert "quote" in TEMPLATE_MAP, "TEMPLATE_MAP missing 'quote' entry"
    assert TEMPLATE_MAP["quote"] is build_quote_slide


def test_quote_slide_renders_no_bullet_markers(tmp_path):
    """The body textbox must not contain <a:buChar> or <a:buAutoNum>."""
    prs = _new_prs()
    before = len(prs.slides)
    title = "Positive Quote"
    quote = (
        "The way to get started is to quit talking and begin doing.\n"
        "— Walt Disney"
    )
    build_quote_slide(prs, {"title": title, "content": quote})
    out = tmp_path / "quote.pptx"
    prs.save(str(out))

    # Reopen and inspect
    prs2 = Presentation(str(out))
    slide = prs2.slides[before]
    body = _content_textbox(slide, title)
    tf_xml = body.text_frame._txBody  # lxml element

    assert not _has_bullet_marker(tf_xml), (
        "Quote body must have NO visible bullet markers "
        "(no <a:buChar>, no <a:buAutoNum>)"
    )


def test_quote_slide_renders_text_in_single_textbox(tmp_path):
    """Multi-line content stays in ONE textbox (not split per-line as bullets)."""
    prs = _new_prs()
    before = len(prs.slides)
    title = "Positive Quote"
    quote = (
        "Line one of the quote.\n"
        "Line two of the quote.\n"
        "— Author"
    )
    build_quote_slide(prs, {"title": title, "content": quote})
    out = tmp_path / "single_textbox.pptx"
    prs.save(str(out))

    prs2 = Presentation(str(out))
    slide = prs2.slides[before]
    body = _content_textbox(slide, title)
    full_text = body.text_frame.text
    assert "Line one of the quote." in full_text
    assert "Line two of the quote." in full_text
    assert "— Author" in full_text


def test_quote_slide_paragraphs_are_centered(tmp_path):
    """Every paragraph in the body must be center-aligned."""
    prs = _new_prs()
    before = len(prs.slides)
    title = "Positive Quote"
    quote = "Short quote.\n— Someone"
    build_quote_slide(prs, {"title": title, "content": quote})
    out = tmp_path / "center.pptx"
    prs.save(str(out))

    prs2 = Presentation(str(out))
    slide = prs2.slides[before]
    body = _content_textbox(slide, title)
    paragraphs = body.text_frame.paragraphs
    assert paragraphs, "Body textbox should have at least one paragraph"
    for p in paragraphs:
        assert p.alignment == PP_ALIGN.CENTER, (
            f"Expected PP_ALIGN.CENTER, got {p.alignment}"
        )


def test_quote_slide_short_text_uses_large_font():
    """Short quotes should render close to the 32pt cap."""
    prs = _new_prs()
    before = len(prs.slides)
    build_quote_slide(prs, {"title": "Positive Quote", "content": "Be kind."})
    slide = prs.slides[before]
    body = _content_textbox(slide, "Positive Quote")
    p = body.text_frame.paragraphs[0]
    # First run holds the size set in code.
    runs = p.runs
    assert runs, "Paragraph must contain at least one run"
    sz = runs[0].font.size
    assert sz is not None, "Run font size must be explicitly set"
    assert sz >= Pt(28), f"Short quote should use a large font, got {sz.pt}pt"
    assert sz <= Pt(32), f"Short quote should not exceed 32pt cap, got {sz.pt}pt"


def test_quote_slide_long_text_floors_at_18pt():
    """A very long quote should be downsized but never below 18pt."""
    prs = _new_prs()
    before = len(prs.slides)
    long_text = (
        "This is a deliberately long inspirational quote that wraps across "
        "many lines to force the dynamic font sizer to pick its smallest "
        "value. It must remain readable and never collapse below the 18pt "
        "floor we have established for the quote template, regardless of "
        "how many additional words an author chooses to include in their "
        "carefully worded daily message of motivation and uplift."
    )
    build_quote_slide(prs, {"title": "Positive Quote", "content": long_text})
    slide = prs.slides[before]
    body = _content_textbox(slide, "Positive Quote")
    p = body.text_frame.paragraphs[0]
    runs = p.runs
    assert runs
    sz = runs[0].font.size
    assert sz is not None
    assert sz >= Pt(18), f"Long quote font must floor at 18pt, got {sz.pt}pt"
    assert sz <= Pt(24), (
        f"Long quote should be downsized below 24pt, got {sz.pt}pt"
    )


def test_quote_slide_body_inside_safe_zone():
    """Body textbox must sit inside the Kronos safe zone."""
    prs = _new_prs()
    before = len(prs.slides)
    build_quote_slide(prs, {"title": "Positive Quote", "content": "Hello world."})
    slide = prs.slides[before]
    body = _content_textbox(slide, "Positive Quote")
    tol = 100  # EMU tolerance
    assert body.top >= SAFE_TOP - tol, (
        f"Body top {body.top} above SAFE_TOP {SAFE_TOP}"
    )
    assert body.top + body.height <= SAFE_BOTTOM + tol, (
        f"Body bottom {body.top + body.height} below SAFE_BOTTOM {SAFE_BOTTOM}"
    )
    assert body.left >= SAFE_LEFT - tol
    assert body.left + body.width <= SAFE_RIGHT + tol
