"""R5 item 5: every embedded video is placed with contain fit.

A 1080x1920 portrait sponsor video in a full-bleed 16:9 frame was stretched
(PowerPoint scales the movie to the shape box). The movie shape must keep the
video's aspect ratio and be centred in its slot; the black rectangle behind it
keeps the full slot so the bars stay black.
"""
import os
import subprocess
import sys

import pytest
from pptx import Presentation
from pptx.util import Inches

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from member_intro_media import FFMPEG  # noqa: E402
from theme import SLIDE_W, SLIDE_H, THEME_PATH, _video_contain_rect  # noqa: E402
from templates_content import build_video_slide  # noqa: E402
from templates_sponsors import build_sponsor_video_slide  # noqa: E402


def _prs():
    prs = Presentation(THEME_PATH) if os.path.exists(THEME_PATH) else Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    return prs


def _make_video(path, width, height, extra=()):
    subprocess.run(
        [FFMPEG, '-y', '-f', 'lavfi', '-i', f'color=c=red:s={width}x{height}:d=0.5:r=10',
         '-c:v', 'libx264', '-pix_fmt', 'yuv420p', *extra, str(path)],
        check=True, capture_output=True,
    )
    return str(path)


def _movie(slide):
    movies = [s for s in slide.shapes if s._element.xpath('.//a:videoFile')]
    assert len(movies) == 1
    return movies[0]


def _boxes(slide):
    return [(int(s.left), int(s.top), int(s.width), int(s.height)) for s in slide.shapes]


def test_portrait_video_is_contained_not_stretched_in_full_bleed_slide(tmp_path):
    video = _make_video(tmp_path / 'portrait.mp4', 108, 192)
    slide = build_sponsor_video_slide(_prs(), {'video_path': video})
    movie = _movie(slide)
    assert movie.width / movie.height == pytest.approx(1080 / 1920, rel=0.01)
    assert int(movie.height) == int(SLIDE_H)
    # centred on the slide's vertical axis
    assert int(movie.left) + int(movie.width) / 2 == pytest.approx(int(SLIDE_W) / 2, abs=2)
    # the black backdrop still covers the whole canvas
    assert (0, 0, int(SLIDE_W), int(SLIDE_H)) in _boxes(slide)


def test_landscape_video_wider_than_slot_is_letterboxed(tmp_path):
    video = _make_video(tmp_path / 'wide.mp4', 200, 50)  # 4:1 in a 16:9 slot
    slide = build_sponsor_video_slide(_prs(), {'video_path': video})
    movie = _movie(slide)
    assert movie.width / movie.height == pytest.approx(4.0, rel=0.01)
    assert int(movie.width) == int(SLIDE_W)
    assert int(movie.top) + int(movie.height) / 2 == pytest.approx(int(SLIDE_H) / 2, abs=2)


def test_national_anthem_inset_slot_contains_portrait_video(tmp_path):
    video = _make_video(tmp_path / 'portrait.mp4', 108, 192)
    slide = build_video_slide(_prs(), {'title': 'National Anthem', 'video_path': video})
    movie = _movie(slide)
    slot = (Inches(2.0), Inches(1.35), Inches(9.333), Inches(5.0))
    assert movie.width / movie.height == pytest.approx(1080 / 1920, rel=0.01)
    assert int(movie.height) == int(slot[3])
    assert int(movie.left) + int(movie.width) / 2 == pytest.approx(slot[0] + slot[2] / 2, abs=2)
    assert int(movie.top) == int(slot[1])


def test_exact_aspect_video_fills_the_slot_exactly(tmp_path):
    video = _make_video(tmp_path / 'wide.mp4', 160, 90)
    slide = build_sponsor_video_slide(_prs(), {'video_path': video})
    movie = _movie(slide)
    assert int(movie.left) == pytest.approx(0, abs=1000)
    assert int(movie.top) == pytest.approx(0, abs=1000)
    assert int(movie.width) == pytest.approx(int(SLIDE_W), abs=1000)
    assert int(movie.height) == pytest.approx(int(SLIDE_H), abs=1000)


def test_rotated_phone_video_uses_displayed_orientation(tmp_path):
    # Stored 192x108 landscape pixels with a 90 degree display rotation = portrait.
    plain = _make_video(tmp_path / 'plain.mp4', 192, 108)
    video = str(tmp_path / 'rot.mp4')
    subprocess.run([FFMPEG, '-y', '-display_rotation:v', '90', '-i', plain, '-c', 'copy', video],
                   check=True, capture_output=True)
    if not _probe_reports_rotation(video):
        pytest.skip('this ffmpeg build does not write/report display rotation')
    slide = build_sponsor_video_slide(_prs(), {'video_path': video})
    movie = _movie(slide)
    assert movie.width < movie.height


def _probe_reports_rotation(video):
    out = subprocess.run([FFMPEG, '-i', video], capture_output=True, text=True).stderr
    return 'rotat' in out.lower()


def test_unreadable_video_keeps_only_the_safe_full_slot_backdrop(tmp_path):
    fake = tmp_path / 'fake.mp4'
    fake.write_bytes(b'\x00\x00\x00\x14ftypisom\x00\x00\x00\x00isom')
    slide = build_sponsor_video_slide(_prs(), {'video_path': str(fake)})
    full = [b for b in _boxes(slide) if b == (0, 0, int(SLIDE_W), int(SLIDE_H))]
    assert len(full) == 1  # backdrop only: an unprobed video must never stretch.
    assert not slide._element.xpath('.//a:videoFile')


def test_contain_rect_math():
    left, top, w, h = _video_contain_rect(0, 0, 1000, 500, 1080, 1920)
    assert h == pytest.approx(500) and w == pytest.approx(500 * 1080 / 1920, abs=1)
    assert left == pytest.approx((1000 - w) / 2, abs=1) and top == pytest.approx(0, abs=1e-6)
    assert _video_contain_rect(0, 0, 1000, 500, 0, 0) == (0, 0, 1000, 500)


def test_saved_layout_media_element_contains_portrait_video(tmp_path):
    from master_layout import render_elements

    video = _make_video(tmp_path / 'portrait.mp4', 108, 192)
    prs = _prs()
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    render_elements(slide, [{"type": "media", "assetId": "v", "bbox": {"x": 1, "y": 1, "w": 8, "h": 4}}],
                    {"v": video})
    movie = _movie(slide)
    assert movie.width / movie.height == pytest.approx(1080 / 1920, rel=0.01)
    assert int(movie.height) == int(Inches(4))
    assert int(movie.left) + int(movie.width) / 2 == pytest.approx(int(Inches(5)), abs=2)
