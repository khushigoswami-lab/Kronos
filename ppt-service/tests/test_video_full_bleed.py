"""Tests for templates_content.build_video_slide — explicit `full_bleed` flag.

Round 10 / M31 — the Add Slide dialog now lets the user pick a `full_bleed`
toggle when adding a video slide. The Python side must honour the flag:

1. `full_bleed=True` (regardless of title): video covers the entire canvas
   (0,0,SLIDE_W,SLIDE_H) — no title textbox, no theme chrome.
2. `full_bleed=False` with a title (default for new video slides): keeps the
   legacy themed render — red title + inset video frame.
3. Backward-compat: data without a `full_bleed` key → behaves exactly like
   today (with-title → inset, no-title → full-bleed). Guards against silent
   regressions in the existing meeting_config callers.

Run standalone:
    python -m pytest ppt-service/tests/test_video_full_bleed.py -v
"""
import os
import sys

import pytest
from pptx import Presentation

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from theme import SLIDE_W, SLIDE_H, THEME_PATH  # noqa: E402
from templates_content import build_video_slide  # noqa: E402


def _new_prs():
    if os.path.exists(THEME_PATH):
        prs = Presentation(THEME_PATH)
    else:
        prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    return prs


def _make_fake_mp4(path):
    data = b"\x00\x00\x00\x14ftypisom\x00\x00\x00\x00isom"
    with open(path, "wb") as f:
        f.write(data)


def _iter_all_text(slide):
    for shape in slide.shapes:
        if shape.has_text_frame:
            for paragraph in shape.text_frame.paragraphs:
                for run in paragraph.runs:
                    yield run.text


def _full_bleed_shapes(slide):
    return [
        s for s in slide.shapes
        if s.left == 0 and s.top == 0
        and int(s.width) == int(SLIDE_W) and int(s.height) == int(SLIDE_H)
    ]


@pytest.fixture
def tmp_video(tmp_path):
    vid = tmp_path / "sample.mp4"
    _make_fake_mp4(str(vid))
    return str(vid)


# ===================== full_bleed=True overrides title =====================

def test_full_bleed_true_with_title_skips_title_chrome(tmp_video):
    """full_bleed=True: even with a title, no title textbox is emitted."""
    prs = _new_prs()
    build_video_slide(
        prs,
        {"title": "Anthem", "video_path": tmp_video, "full_bleed": True},
    )
    slide = prs.slides[0]
    texts = [t for t in _iter_all_text(slide) if t.strip()]
    assert "Anthem" not in " ".join(texts), (
        f"full_bleed=True must drop the title chrome; got texts={texts!r}"
    )


def test_full_bleed_true_unreadable_video_keeps_canvas_backdrop(tmp_video):
    """full_bleed=True keeps its backdrop when the supplied fixture is unreadable."""
    prs = _new_prs()
    build_video_slide(
        prs,
        {"title": "Anthem", "video_path": tmp_video, "full_bleed": True},
    )
    slide = prs.slides[0]
    full_bleed = _full_bleed_shapes(slide)
    assert len(full_bleed) == 1, (
        "expected only the black backdrop for unreadable media; got: "
        + ", ".join(
            f"({s.left},{s.top},{s.width},{s.height})" for s in slide.shapes
        )
    )


def test_full_bleed_true_no_video_renders_full_bleed_black():
    """full_bleed=True without a video: still full-bleed black fallback."""
    prs = _new_prs()
    build_video_slide(prs, {"title": "Whatever", "full_bleed": True})
    slide = prs.slides[0]
    full_bleed = _full_bleed_shapes(slide)
    assert len(full_bleed) >= 1


# ===================== full_bleed=False with title: themed render =====================

def test_full_bleed_false_with_title_keeps_title(tmp_video):
    """full_bleed=False with title: title textbox is emitted (themed render)."""
    prs = _new_prs()
    build_video_slide(
        prs,
        {"title": "National Anthem", "video_path": tmp_video, "full_bleed": False},
    )
    slide = prs.slides[0]
    texts = [t for t in _iter_all_text(slide) if t.strip()]
    assert "National Anthem" in " ".join(texts), (
        f"full_bleed=False with title must keep title chrome; got texts={texts!r}"
    )


def test_full_bleed_false_with_title_video_inset(tmp_video):
    """full_bleed=False with title: video sits inset (top > 0)."""
    prs = _new_prs()
    build_video_slide(
        prs,
        {"title": "National Anthem", "video_path": tmp_video, "full_bleed": False},
    )
    slide = prs.slides[0]
    movie_shapes = [
        s for s in slide.shapes
        if not s.has_text_frame or not s.text_frame.text.strip()
    ]
    assert movie_shapes
    for s in movie_shapes:
        assert s.top > 0, (
            f"full_bleed=False with title should keep video inset, "
            f"got top={s.top}"
        )


# ===================== backward-compat: missing flag =====================

def test_no_full_bleed_key_with_title_renders_themed(tmp_video):
    """data without `full_bleed` key + title → legacy themed render."""
    prs = _new_prs()
    build_video_slide(
        prs,
        {"title": "Legacy", "video_path": tmp_video},
    )
    slide = prs.slides[0]
    texts = [t for t in _iter_all_text(slide) if t.strip()]
    assert "Legacy" in " ".join(texts)


def test_no_full_bleed_key_no_title_with_unreadable_video_keeps_backdrop(tmp_video):
    """The legacy no-title path retains its backdrop without embedding unreadable media."""
    prs = _new_prs()
    build_video_slide(prs, {"video_path": tmp_video})
    slide = prs.slides[0]
    full_bleed = _full_bleed_shapes(slide)
    assert len(full_bleed) == 1
