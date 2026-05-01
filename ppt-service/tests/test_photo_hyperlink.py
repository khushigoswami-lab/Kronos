"""Tests for the A2.10 photo-hyperlink feature.

Verifies that ``_add_rounded_photo`` accepts ``click_target_slide`` and
``click_url`` kwargs and writes the corresponding ``<a:hlinkClick>``
element on the picture's ``cNvPr``. These hyperlinks make the photo
clickable in PowerPoint slideshow mode — used to skip straight to a
member's video / weekly_presentation slide without an interstitial.
"""
import sys
from pathlib import Path

import pytest
from lxml import etree
from pptx import Presentation
from pptx.util import Inches

PPT_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))

from theme import (  # noqa: E402
    _add_rounded_photo,
    _add_shape_internal_slide_link,
    _add_shape_url_link,
    _find_cNvPr,
)


ASSETS_DIR = PPT_SERVICE_DIR / "static" / "assets"
SAMPLE_PHOTO = str(ASSETS_DIR / "bni_logo.png")

NSMAP = {
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
}

SLIDE_REL_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide"
HYPERLINK_REL_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink"


def _hlink_click(shape):
    """Return the <a:hlinkClick> element on the shape, or None."""
    cNvPr = _find_cNvPr(shape._element)
    return None if cNvPr is None else cNvPr.find("a:hlinkClick", NSMAP)


def _two_slide_deck():
    """Produce a fresh deck with two blank slides (source, target)."""
    prs = Presentation()
    layout = prs.slide_layouts[5]  # "Title only"
    src = prs.slides.add_slide(layout)
    tgt = prs.slides.add_slide(layout)
    return prs, src, tgt


def test_add_rounded_photo_returns_shape_with_no_click_args():
    prs, src, _tgt = _two_slide_deck()
    pic = _add_rounded_photo(
        src, SAMPLE_PHOTO,
        left=Inches(1), top=Inches(1),
        width=Inches(2), height=Inches(2),
    )
    assert pic is not None
    # No click action by default — backwards compatibility.
    assert _hlink_click(pic) is None


def test_add_rounded_photo_with_click_target_slide_writes_internal_jump():
    prs, src, tgt = _two_slide_deck()
    pic = _add_rounded_photo(
        src, SAMPLE_PHOTO,
        left=Inches(1), top=Inches(1),
        width=Inches(2), height=Inches(2),
        click_target_slide=tgt,
    )
    h = _hlink_click(pic)
    assert h is not None, "expected a:hlinkClick on the photo's cNvPr"
    assert h.get("action") == "ppaction://hlinksldjump"
    rel_id = h.get(f"{{{NSMAP['r']}}}id")
    assert rel_id, "rel id should be set on hlinkClick"
    # The rel should point at the target slide's part with the "slide" reltype.
    rel = src.part.rels[rel_id]
    assert rel.reltype == SLIDE_REL_TYPE
    assert rel.is_external is False


def test_add_rounded_photo_with_click_url_writes_external_hyperlink():
    prs, src, _tgt = _two_slide_deck()
    pic = _add_rounded_photo(
        src, SAMPLE_PHOTO,
        left=Inches(1), top=Inches(1),
        width=Inches(2), height=Inches(2),
        click_url="https://www.youtube.com/watch?v=demo",
    )
    h = _hlink_click(pic)
    assert h is not None
    # External URL hyperlinks have no ppaction attribute.
    assert h.get("action") is None
    rel_id = h.get(f"{{{NSMAP['r']}}}id")
    assert rel_id
    rel = src.part.rels[rel_id]
    assert rel.reltype == HYPERLINK_REL_TYPE
    assert rel.is_external is True
    assert rel.target_ref == "https://www.youtube.com/watch?v=demo"


def test_click_target_slide_wins_over_click_url_when_both_supplied():
    prs, src, tgt = _two_slide_deck()
    pic = _add_rounded_photo(
        src, SAMPLE_PHOTO,
        left=Inches(1), top=Inches(1),
        width=Inches(2), height=Inches(2),
        click_target_slide=tgt,
        click_url="https://example.com",
    )
    h = _hlink_click(pic)
    assert h.get("action") == "ppaction://hlinksldjump"


def test_click_action_works_on_no_photo_placeholder():
    """When image_path is missing, _add_rounded_photo emits a rounded
    rect placeholder. Click action should still attach to it."""
    prs, src, tgt = _two_slide_deck()
    placeholder = _add_rounded_photo(
        src, "/nonexistent/path.png",
        left=Inches(1), top=Inches(1),
        width=Inches(2), height=Inches(2),
        click_target_slide=tgt,
    )
    h = _hlink_click(placeholder)
    assert h is not None
    assert h.get("action") == "ppaction://hlinksldjump"


def test_internal_slide_link_helper_directly():
    """Direct call to the helper (without _add_rounded_photo) also works."""
    from pptx.util import Pt

    prs, src, tgt = _two_slide_deck()
    txBox = src.shapes.add_textbox(Inches(1), Inches(1), Inches(2), Inches(0.5))
    txBox.text_frame.text = "Click me"
    rel_id = _add_shape_internal_slide_link(txBox, tgt)
    assert rel_id, "helper should return the rel id"
    h = _hlink_click(txBox)
    assert h is not None
    assert h.get("action") == "ppaction://hlinksldjump"
    # Sanity: width 2" still renders normal
    assert txBox.width == Inches(2)


def test_url_link_helper_directly():
    prs, src, _tgt = _two_slide_deck()
    txBox = src.shapes.add_textbox(Inches(1), Inches(1), Inches(2), Inches(0.5))
    rel_id = _add_shape_url_link(txBox, "https://kronos.letsdoitsmartly.com")
    assert rel_id
    h = _hlink_click(txBox)
    assert h is not None
    assert h.get("action") is None  # plain URL hyperlink
    rel = src.part.rels[rel_id]
    assert rel.target_ref == "https://kronos.letsdoitsmartly.com"


def test_replacing_an_existing_click_action_does_not_duplicate():
    """Calling the helper twice on the same shape replaces, not stacks."""
    prs, src, tgt1 = _two_slide_deck()
    layout = prs.slide_layouts[5]
    tgt2 = prs.slides.add_slide(layout)

    txBox = src.shapes.add_textbox(Inches(1), Inches(1), Inches(2), Inches(0.5))
    _add_shape_internal_slide_link(txBox, tgt1)
    _add_shape_internal_slide_link(txBox, tgt2)

    cNvPr = _find_cNvPr(txBox._element)
    hlinks = cNvPr.findall("a:hlinkClick", NSMAP)
    assert len(hlinks) == 1, "expected exactly one hlinkClick after re-tagging"
