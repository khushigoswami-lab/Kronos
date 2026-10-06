"""Content-video posters use a real frame with the contained movie's aspect."""

import io
import os
import sys
from zipfile import ZipFile

from PIL import Image
from pptx import Presentation
from pptx.util import Inches

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from member_intro_media import FFMPEG  # noqa: E402
from master_layout import _render_movie, render_elements  # noqa: E402
from theme import _add_video_with_black_bg  # noqa: E402


def _portrait_video(path):
    import subprocess

    subprocess.run(
        [
            FFMPEG, "-y", "-f", "lavfi", "-i", "color=c=red:s=90x160:r=10:d=1.5",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", str(path),
        ],
        check=True,
        capture_output=True,
    )
    return str(path)


def test_content_video_poster_is_a_real_contained_frame(tmp_path):
    video = _portrait_video(tmp_path / "portrait-red.mp4")
    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    movie = _add_video_with_black_bg(
        slide, video, Inches(1), Inches(1), Inches(8), Inches(4), autoplay=True,
    )
    output = io.BytesIO()
    presentation.save(output)

    with ZipFile(output) as archive:
        poster_name = next(name for name in archive.namelist() if name.startswith("ppt/media/image"))
        poster = Image.open(io.BytesIO(archive.read(poster_name))).convert("RGB")

    assert poster.getpixel((poster.width // 2, poster.height // 2))[0] > 150
    assert poster.width / poster.height == movie.width / movie.height


def test_managed_layout_video_uses_a_real_contained_poster(tmp_path):
    video = _portrait_video(tmp_path / "managed-layout-portrait-red.mp4")
    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    _render_movie(slide, {"x": 1, "y": 1, "w": 8, "h": 4}, video)
    output = io.BytesIO()
    presentation.save(output)

    with ZipFile(output) as archive:
        poster_name = next(name for name in archive.namelist() if name.startswith("ppt/media/image"))
        poster = Image.open(io.BytesIO(archive.read(poster_name))).convert("RGB")

    assert poster.getpixel((poster.width // 2, poster.height // 2))[0] > 150
    movies = [shape for shape in slide.shapes if shape._element.xpath(".//a:videoFile")]
    assert len(movies) == 1
    assert poster.width / poster.height == movies[0].width / movies[0].height


def test_managed_layout_ignores_a_black_poster_asset_and_uses_a_video_frame(tmp_path):
    """A saved poster must not bypass the real-frame poster contract."""
    video = _portrait_video(tmp_path / "managed-layout-red.mp4")
    supplied_poster = tmp_path / "saved-black-poster.png"
    Image.new("RGB", (8, 8), "black").save(supplied_poster)
    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])

    render_elements(
        slide,
        [{
            "type": "media", "assetId": "video", "posterAssetId": "saved-poster",
            "bbox": {"x": 1, "y": 1, "w": 8, "h": 4},
        }],
        {"video": video, "saved-poster": str(supplied_poster)},
    )

    movie = next(shape for shape in slide.shapes if shape._element.xpath(".//a:videoFile"))
    from pptx.oxml.ns import qn
    poster_rid = movie._element.xpath(".//a:blip")[0].get(qn("r:embed"))
    poster = Image.open(io.BytesIO(slide.part.related_part(poster_rid).blob)).convert("RGB")
    assert poster.getpixel((poster.width // 2, poster.height // 2))[0] > 150
    assert poster.width / poster.height == movie.width / movie.height


def test_content_video_with_unavailable_dimensions_keeps_only_theme_backdrop(tmp_path, monkeypatch):
    """A failed probe must not create a full-slot, stretched movie."""
    video = tmp_path / "probe-timeout.mp4"
    video.write_bytes(b"unreadable")
    import theme
    monkeypatch.setattr(theme, "_video_display_size", lambda path: None)
    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])

    assert _add_video_with_black_bg(slide, str(video), Inches(1), Inches(1), Inches(8), Inches(4)) is None
    assert not slide._element.xpath(".//a:videoFile")
    assert len(slide.shapes) == 1


def test_managed_video_with_unavailable_dimensions_uses_placeholder(tmp_path, monkeypatch):
    """Managed layouts must not embed a movie whose dimensions cannot be probed."""
    video = tmp_path / "managed-probe-timeout.mp4"
    video.write_bytes(b"unreadable")
    import theme
    monkeypatch.setattr(theme, "_video_display_size", lambda path: None)
    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])

    _render_movie(slide, {"x": 1, "y": 1, "w": 8, "h": 4}, str(video))

    assert not slide._element.xpath(".//a:videoFile")
    assert any(shape.has_text_frame and shape.text == "Image not found" for shape in slide.shapes)
