"""Tests for templates_content.build_video_slide — full-bleed contract.

The ``video`` template is used by:

- slide_02_national_anthem (has ``title`` -> retains an inset frame so the
  title sits above the video)
- slide_26_video (no title -> the comment in meeting_config.py says
  "full-screen video per PLAN.md")
- slide_05b_title_sponsor_video, slide_40_gold_sponsor_video,
  slide_49b_silver_sponsor_video (no title -> sponsor branding video that
  must cover the entire canvas)

Contract under test (no-title path):

1. With a video file: the embedded movie + black bg both cover (0, 0,
   SLIDE_W, SLIDE_H) — no inset, no theme chrome, no title textbox.
2. Without a video file (empty string or missing): the placeholder black
   rectangle covers the full canvas (no centered "in the middle" placeholder).
3. With a title: the legacy inset behaviour is preserved so National Anthem
   keeps its red title bar above the video frame.

Run standalone:
    python -m pytest ppt-service/tests/test_video_slide_full_bleed.py -v
"""
import os
import sys

import pytest
from pptx import Presentation

# Make ppt-service/ importable when pytest is invoked from the repo root.
PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from theme import SLIDE_W, SLIDE_H, THEME_PATH  # noqa: E402
from templates_content import build_video_slide  # noqa: E402


# ---------- helpers ----------

def _new_prs():
    if os.path.exists(THEME_PATH):
        prs = Presentation(THEME_PATH)
    else:
        prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    return prs


def _make_fake_mp4(path):
    """Minimal ftyp box so os.path.exists() and add_movie() succeed."""
    data = b'\x00\x00\x00\x14ftypisom\x00\x00\x00\x00isom'
    with open(path, 'wb') as f:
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
    vid = tmp_path / 'sample.mp4'
    _make_fake_mp4(str(vid))
    return str(vid)


# ========== no-title path: full-bleed ==========

def test_video_slide_no_title_with_video_is_full_bleed(tmp_video):
    """With a real video and no title, the movie + black bg fill the canvas."""
    prs = _new_prs()
    build_video_slide(prs, {'video_path': tmp_video})
    slide = prs.slides[0]

    full_bleed = _full_bleed_shapes(slide)
    # Expect at least the black bg + the embedded movie, both at full canvas.
    assert len(full_bleed) >= 2, (
        f'expected black bg + movie at (0,0,{int(SLIDE_W)},{int(SLIDE_H)}); '
        f'got shapes: '
        + ', '.join(
            f'({s.left},{s.top},{s.width},{s.height})' for s in slide.shapes
        )
    )


def test_video_slide_no_title_no_video_renders_full_bleed_black(tmp_path):
    """Empty video_path must produce a full-bleed black rectangle (no inset)."""
    prs = _new_prs()
    build_video_slide(prs, {'video_path': ''})
    slide = prs.slides[0]

    full_bleed = _full_bleed_shapes(slide)
    assert len(full_bleed) >= 1, (
        'no-video fallback must cover the canvas, not appear "in the middle"; '
        f'got shapes: '
        + ', '.join(
            f'({s.left},{s.top},{s.width},{s.height})' for s in slide.shapes
        )
    )


def test_video_slide_no_title_no_video_has_no_text_chrome():
    """No-title sponsor-video slide must not emit any title/text chrome."""
    prs = _new_prs()
    build_video_slide(prs, {'video_path': ''})
    slide = prs.slides[0]
    texts = [t for t in _iter_all_text(slide) if t.strip()]
    assert texts == [], f'expected no text chrome, got {texts!r}'


def test_video_slide_missing_video_file_renders_full_bleed_black(tmp_path):
    """Non-existent file path is treated like no video (graceful fallback)."""
    prs = _new_prs()
    bogus = str(tmp_path / 'does_not_exist.mp4')
    assert not os.path.exists(bogus)
    build_video_slide(prs, {'video_path': bogus})
    slide = prs.slides[0]

    full_bleed = _full_bleed_shapes(slide)
    assert len(full_bleed) >= 1


def test_video_slide_no_data_renders_full_bleed_black():
    """build_video_slide(prs) (no data dict) must not crash."""
    prs = _new_prs()
    build_video_slide(prs, None)
    slide = prs.slides[0]

    full_bleed = _full_bleed_shapes(slide)
    assert len(full_bleed) >= 1


# ========== with-title path: legacy inset preserved ==========

def test_video_slide_with_title_renders_title_textbox(tmp_video):
    """slide_02_national_anthem still gets its red title — not regressed."""
    prs = _new_prs()
    build_video_slide(prs, {'title': 'National Anthem', 'video_path': tmp_video})
    slide = prs.slides[0]

    texts = [t for t in _iter_all_text(slide) if t.strip()]
    assert 'National Anthem' in ' '.join(texts)


def test_video_slide_with_title_video_is_inset_not_full_bleed(tmp_video):
    """With a title, video stays inset so title remains visible above it."""
    prs = _new_prs()
    build_video_slide(prs, {'title': 'National Anthem', 'video_path': tmp_video})
    slide = prs.slides[0]

    # Title path intentionally does NOT cover the canvas — the title needs
    # vertical room above the video. Assert the rectangles are inset.
    movie_shapes = [
        s for s in slide.shapes
        if not s.has_text_frame or not s.text_frame.text.strip()
    ]
    assert movie_shapes, 'expected at least one non-text shape (movie/bg)'
    for s in movie_shapes:
        # Must NOT start at (0,0) — we keep a top margin for the title.
        assert s.top > 0, (
            f'with-title path should keep video inset, got top={s.top}'
        )
