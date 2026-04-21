"""Regression tests for build_image_slide full_slide safe-zone clamping.

Pre-fix bug: `full_slide=true` mode used max_h=7.0" anchored at y=0.25",
so a square image rendered at y=0.25" extending to y=7.25" — overlapping
the Kronos footer chrome that starts at y=6.41". Fix clamps all content
to the SAFE_TOP..SAFE_BOTTOM body zone.
"""
import base64
import os
import sys

import pytest
from pptx import Presentation

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_misc import build_image_slide
from theme import (
    SAFE_TOP,
    SAFE_BOTTOM,
    SAFE_LEFT,
    SAFE_RIGHT,
    SLIDE_W,
    SLIDE_H,
)

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def _make_square_jpg(path):
    """Write a 1×1 JPEG (aspect 1.0) — worst case for the square box."""
    jpg_b64 = (
        b"/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a"
        b"HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIy"
        b"MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIA"
        b"AhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQA"
        b"AAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3"
        b"ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWm"
        b"p6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oADAMB"
        b"AAIRAxEAPwD3+iiigD//2Q=="
    )
    with open(path, "wb") as f:
        f.write(base64.b64decode(jpg_b64))


def _make_tall_png(path):
    """Write a minimal 10×40 PNG (aspect 0.25 — tall portrait).
    Uses a hand-built IHDR + IDAT so we don't need PIL/Pillow.
    """
    import struct
    import zlib
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = chunk(b"IHDR", struct.pack('>IIBBBBB', 10, 40, 8, 2, 0, 0, 0))
    # 40 rows of 10 RGB pixels = 40 × (1 filter byte + 30 data bytes)
    raw = b"".join(b"\x00" + b"\xff\xff\xff" * 10 for _ in range(40))
    idat = chunk(b"IDAT", zlib.compress(raw))
    iend = chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(sig + ihdr + idat + iend)


def _make_wide_png(path):
    """Write a minimal 40×10 PNG (aspect 4.0 — wide landscape)."""
    import struct
    import zlib
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = chunk(b"IHDR", struct.pack('>IIBBBBB', 40, 10, 8, 2, 0, 0, 0))
    raw = b"".join(b"\x00" + b"\xff\xff\xff" * 40 for _ in range(10))
    idat = chunk(b"IDAT", zlib.compress(raw))
    iend = chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(sig + ihdr + idat + iend)


def _image_bounds(slide):
    """Return (left, top, right, bottom) in EMU of the first picture on the slide."""
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    for sh in slide.shapes:
        if sh.shape_type == MSO_SHAPE_TYPE.PICTURE:
            return (sh.left, sh.top, sh.left + sh.width, sh.top + sh.height)
    return None


def _assert_inside_safe_zone(bounds, tol_emu=100):
    """Assert the image bounds sit inside SAFE_TOP..SAFE_BOTTOM × SAFE_LEFT..SAFE_RIGHT."""
    left, top, right, bottom = bounds
    # Horizontal: image may be centered so check it fits (not necessarily at SAFE_LEFT).
    assert left >= SAFE_LEFT - tol_emu, f"left {left} < SAFE_LEFT {SAFE_LEFT}"
    assert right <= SAFE_RIGHT + tol_emu, f"right {right} > SAFE_RIGHT {SAFE_RIGHT}"
    # Vertical: must not intrude into header or footer chrome.
    assert top >= SAFE_TOP - tol_emu, f"top {top} < SAFE_TOP {SAFE_TOP} (header collision)"
    assert bottom <= SAFE_BOTTOM + tol_emu, f"bottom {bottom} > SAFE_BOTTOM {SAFE_BOTTOM} (footer collision)"


def test_full_slide_square_image_fits_in_safe_zone(tmp_path):
    prs = _new_prs()
    before = len(prs.slides)
    img = tmp_path / "square.jpg"
    _make_square_jpg(str(img))
    build_image_slide(prs, {"full_slide": "true", "image": str(img)})
    slide = prs.slides[before]
    bounds = _image_bounds(slide)
    assert bounds is not None, "Image should have been placed on the slide"
    _assert_inside_safe_zone(bounds)


def test_full_slide_tall_image_fits_in_safe_zone(tmp_path):
    prs = _new_prs()
    before = len(prs.slides)
    img = tmp_path / "tall.png"
    _make_tall_png(str(img))
    build_image_slide(prs, {"full_slide": "true", "image": str(img)})
    slide = prs.slides[before]
    bounds = _image_bounds(slide)
    assert bounds is not None
    _assert_inside_safe_zone(bounds)


def test_full_slide_wide_image_fits_in_safe_zone(tmp_path):
    prs = _new_prs()
    before = len(prs.slides)
    img = tmp_path / "wide.png"
    _make_wide_png(str(img))
    build_image_slide(prs, {"full_slide": "true", "image": str(img)})
    slide = prs.slides[before]
    bounds = _image_bounds(slide)
    assert bounds is not None
    _assert_inside_safe_zone(bounds)


def test_full_slide_no_image_emits_slide_without_crash():
    """When image file doesn't exist, slide should render cleanly (no picture added)."""
    prs = _new_prs()
    before = len(prs.slides)
    build_image_slide(prs, {"full_slide": "true", "image": "/nonexistent.jpg"})
    slide = prs.slides[before]
    # Slide created but no picture shape
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    pictures = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE]
    assert pictures == []
