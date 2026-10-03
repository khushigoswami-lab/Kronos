"""Actual FFmpeg coverage for product-media derivative fitting."""

import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from member_intro_media import FFMPEG, prepare_intro_media, prepare_intro_poster


def _frame(video: Path, destination: Path) -> Image.Image:
    subprocess.run(
        [FFMPEG, "-y", "-i", str(video), "-frames:v", "1", str(destination)],
        check=True,
        capture_output=True,
    )
    return Image.open(destination).convert("RGB")


def _edge_clip(tmp_path: Path) -> Path:
    frame = Image.new("RGB", (400, 300), "#888888")
    draw = ImageDraw.Draw(frame)
    draw.rectangle((0, 0, 399, 23), fill="#ffff00")
    draw.rectangle((0, 276, 399, 299), fill="#0000ff")
    draw.rectangle((0, 0, 23, 299), fill="#ff0000")
    draw.rectangle((376, 0, 399, 299), fill="#00ff00")
    png = tmp_path / "four-edges.png"
    frame.save(png)
    video = tmp_path / "four-edges.mp4"
    subprocess.run(
        [
            FFMPEG, "-y", "-loop", "1", "-t", "1", "-i", str(png),
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "10", str(video),
        ],
        check=True,
        capture_output=True,
    )
    return video


def test_fit_uses_actual_contain_or_cover_derivatives_and_a_matching_poster(tmp_path):
    source = _edge_clip(tmp_path)
    cache = tmp_path / "cache"

    contain = prepare_intro_media(
        "member-a", str(source), [], 1, str(cache), target_width=6, target_height=1.8, fit="contain"
    )
    cover = prepare_intro_media(
        "member-a", str(source), [], 1, str(cache), target_width=6, target_height=1.8, fit="cover"
    )

    assert contain is not None and cover is not None and contain != cover
    contain_frame = _frame(contain, tmp_path / "contain.png")
    cover_frame = _frame(cover, tmp_path / "cover.png")
    assert contain_frame.size == cover_frame.size == (1280, 384)

    # Contain keeps all source edges and pads the left/right overflow black.
    assert max(contain_frame.getpixel((5, 192))) < 10
    assert contain_frame.getpixel((640, 5))[0] > 180
    assert contain_frame.getpixel((640, 378))[2] > 150
    assert contain_frame.getpixel((390, 192))[0] > 180
    assert contain_frame.getpixel((890, 192))[1] > 120

    # Cover fills the target width but crops the nonmatching source top/bottom.
    assert cover_frame.getpixel((640, 5))[0] < 180
    assert cover_frame.getpixel((640, 378))[2] < 150
    assert cover_frame.getpixel((5, 192))[0] > 180
    assert cover_frame.getpixel((1275, 192))[1] > 120

    poster = prepare_intro_poster(contain, str(cache))
    assert poster is not None
    poster_frame = Image.open(poster).convert("RGB")
    assert poster_frame.size == contain_frame.size
    assert max(poster_frame.getpixel((5, 192))) < 10


def test_old_callers_keep_the_1280_by_720_compatibility_derivative(tmp_path):
    source = _edge_clip(tmp_path)
    result = prepare_intro_media("member-a", str(source), [], 1, str(tmp_path / "cache"))
    assert result is not None
    assert _frame(result, tmp_path / "legacy.png").size == (1280, 720)
