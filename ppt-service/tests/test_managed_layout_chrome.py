"""Managed full-slide video PPTX acceptance checks.

These use a generated MP4 and the real Kronos presentation theme.  The
assertions cover the saved slide, rather than a renderer helper in isolation:
an opted-in managed full-slide must hide inherited master graphics, leave no
synthetic chapter chrome or fallback title/subtitle, and still permit an
explicit non-theme overlay.
"""
import copy
import io
from pathlib import Path
import subprocess
import sys
import zipfile

import imageio_ffmpeg
import pytest
from pptx import Presentation


PPT_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))

from slide_templates import build_full_presentation  # noqa: E402
from theme import SLIDE_H, SLIDE_W  # noqa: E402


def _box(shape):
    return tuple(round(float(value) / 914400, 5) for value in (
        shape.left, shape.top, shape.width, shape.height
    ))


def _texts(slide):
    return [shape.text for shape in slide.shapes if shape.has_text_frame and shape.text]


def _full_slide_video_document():
    return {
        "version": 1,
        "templateKey": "video",
        "background": {"type": "theme"},
        "meta": {"managedLayout": {
            "catalogId": "video-full-slide",
            "category": "video",
            "variant": "full-slide",
            "chromeMode": "none",
            "contentBounds": {"x": 0, "y": 0, "w": 13.333, "h": 7.5},
        }},
        "slots": [{
            "id": "video-path",
            "name": "video_path",
            "kind": "photo_grid",
            "bbox": {"x": 0, "y": 0, "w": 13.333, "h": 7.5},
            "mediaType": "video",
            "mediaFit": "cover",
            "emptyState": {"type": "solid", "color": "#000000"},
        }],
        "elements": [
            {
                "id": "chapter-theme-header-text",
                "type": "text",
                "bbox": {"x": .5, "y": .1, "w": 5, "h": .4},
                "text": "Chapter header must not render",
                "font": {"family": "Arial", "size": 14, "weight": 700, "color": "#FFFFFF"},
                "align": "left",
                "verticalAlign": "middle",
            },
            {
                "id": "custom-video-overlay",
                "type": "text",
                "bbox": {"x": .5, "y": 6.8, "w": 3, "h": .3},
                "text": "Deliberate overlay",
                "font": {"family": "Arial", "size": 12, "weight": 700, "color": "#FFFFFF"},
                "align": "left",
                "verticalAlign": "middle",
            },
        ],
    }


def _render(document, video_path):
    raw = build_full_presentation(
        [{
            "template": "video",
            "data": {
                "title": "Fallback title must not render",
                "subtitle": "Fallback subtitle must not render",
                "video_path": str(video_path),
            },
            "_origin_id": "managed-video",
        }],
        chapter_id="kronos",
        kronos_chapter_id="kronos",
        resolved_layouts={"managed-video": document},
        linked_layout_keys=["managed-video"],
    ).getvalue()
    return raw, Presentation(io.BytesIO(raw))


@pytest.fixture
def video(tmp_path):
    output = tmp_path / "managed-full-slide.mp4"
    subprocess.run(
        [
            imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-f", "lavfi",
            "-i", "color=c=red:s=320x180:r=10", "-t", "0.4", "-pix_fmt",
            "yuv420p", "-y", str(output),
        ],
        check=True,
        capture_output=True,
        timeout=20,
    )
    return output


def test_valid_managed_full_slide_video_hides_master_and_chapter_chrome(video):
    raw, prs = _render(_full_slide_video_document(), video)
    slide = prs.slides[0]
    movies = [shape for shape in slide.shapes if shape._element.xpath(".//a:videoFile")]

    assert len(movies) == 1
    assert _box(slide.shapes[0]) == (0, 0, 13.333, 7.5)
    assert str(slide.shapes[0].fill.fore_color.rgb) == "000000"
    assert _box(movies[0]) == (0, 0, 13.333, 7.5)
    assert _texts(slide) == ["Deliberate overlay"]
    assert slide.shapes[-1].text == "Deliberate overlay"

    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        xml = archive.read("ppt/slides/slide1.xml")
    assert b'showMasterSp="0"' in xml
    assert b"Chapter header must not render" not in xml
    assert b"Fallback title must not render" not in xml
    assert b"Fallback subtitle must not render" not in xml


def test_malformed_managed_none_metadata_keeps_existing_chrome(video):
    document = copy.deepcopy(_full_slide_video_document())
    document["meta"]["managedLayout"]["contentBounds"]["w"] = 12
    raw, prs = _render(document, video)

    assert "Chapter header must not render" in _texts(prs.slides[0])
    assert "Fallback title must not render" in _texts(prs.slides[0])
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        xml = archive.read("ppt/slides/slide1.xml")
    assert b'showMasterSp="0"' not in xml


def test_near_full_canvas_metadata_does_not_unlock_chrome_suppression(video):
    document = copy.deepcopy(_full_slide_video_document())
    document["meta"]["managedLayout"]["contentBounds"]["w"] = 13.3330001
    raw, prs = _render(document, video)

    assert "Chapter header must not render" in _texts(prs.slides[0])
    assert "Fallback title must not render" in _texts(prs.slides[0])
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        xml = archive.read("ppt/slides/slide1.xml")
    assert b'showMasterSp="0"' not in xml


def test_noncanonical_managed_catalog_id_keeps_existing_chrome(video):
    document = copy.deepcopy(_full_slide_video_document())
    document["meta"]["managedLayout"]["catalogId"] = "video_full_slide"
    raw, prs = _render(document, video)

    assert "Chapter header must not render" in _texts(prs.slides[0])
    assert "Fallback title must not render" in _texts(prs.slides[0])
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        xml = archive.read("ppt/slides/slide1.xml")
    assert b'showMasterSp="0"' not in xml


def test_managed_none_with_admin_edited_video_slot_keeps_chrome_suppressed(video):
    document = copy.deepcopy(_full_slide_video_document())
    document["slots"][0]["bbox"] = {"x": 2, "y": 1.5, "w": 8, "h": 4.5}
    document["slots"][0]["mediaFit"] = "contain"
    document["slots"][0]["emptyState"] = {"type": "solid", "color": "#101010"}
    raw, prs = _render(document, video)
    slide = prs.slides[0]
    movies = [shape for shape in slide.shapes if shape._element.xpath(".//a:videoFile")]

    assert len(movies) == 1
    assert _box(movies[0]) == (2, 1.5, 8, 4.5)
    assert _texts(slide) == ["Deliberate overlay"]
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        xml = archive.read("ppt/slides/slide1.xml")
    assert b'showMasterSp="0"' in xml
