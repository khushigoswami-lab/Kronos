"""Actual FFmpeg coverage for product-media derivative fitting."""

import subprocess
import sys
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageDraw
import pytest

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


def _gray_video(tmp_path: Path, width: int, height: int) -> Path:
    video = tmp_path / f"gray-{width}x{height}.mp4"
    subprocess.run(
        [
            FFMPEG, "-y", "-f", "lavfi", "-i", f"color=c=0x888888:s={width}x{height}:d=1:r=10",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", str(video),
        ],
        check=True,
        capture_output=True,
    )
    return video


def _gray_photo(tmp_path: Path, width: int, height: int) -> Path:
    path = tmp_path / f"gray-{width}x{height}.png"
    Image.new("RGB", (width, height), "#888888").save(path)
    return path


def _corners(frame: Image.Image):
    right, bottom = frame.width - 2, frame.height - 2
    return [frame.getpixel(point) for point in ((1, 1), (right, 1), (1, bottom), (right, bottom))]


def test_media_within_two_percent_of_the_slot_fills_it_without_bars(tmp_path):
    # Slot 6 x 1.8 in = 1280 x 384 (aspect 3.333). 1260x384 is 1.6% narrower.
    cache = str(tmp_path / "cache")
    for kind, source in (
        ("photo", _gray_photo(tmp_path, 1260, 384)),
        ("video", _gray_video(tmp_path, 1260, 384)),
    ):
        video = str(source) if kind == "video" else None
        photos = [str(source)] if kind == "photo" else []
        clip = prepare_intro_media(f"near-{kind}", video, photos, 1, cache, target_width=6, target_height=1.8)
        frame = _frame(clip, tmp_path / f"near-{kind}.png")
        assert frame.size == (1280, 384)
        assert min(min(pixel) for pixel in _corners(frame)) > 100, f"{kind} left bars: {_corners(frame)}"


def test_media_outside_the_two_percent_window_stays_whole_on_black(tmp_path):
    # 1200x384 is 6% narrower than the slot: contain on black, never stretched.
    cache = str(tmp_path / "cache")
    clip = prepare_intro_media("far", None, [str(_gray_photo(tmp_path, 1200, 384))], 1, cache,
                               target_width=6, target_height=1.8)
    frame = _frame(clip, tmp_path / "far.png")
    assert frame.size == (1280, 384)
    assert max(frame.getpixel((2, 192))) < 20 and max(frame.getpixel((1277, 192))) < 20
    assert frame.getpixel((640, 192))[0] > 100
    # The picture keeps its own aspect: 1200 px wide, centred (40 px bars).
    assert max(frame.getpixel((30, 192))) < 20 and frame.getpixel((60, 192))[0] > 100


def test_photos_are_contained_whole_inside_the_slot_aspect(tmp_path):
    # A portrait photo in a wide slot: pillarboxed, all four edges kept.
    photo = Image.new("RGB", (300, 400), "#888888")
    draw = ImageDraw.Draw(photo)
    draw.rectangle((0, 0, 299, 19), fill="#ffff00")
    draw.rectangle((0, 380, 299, 399), fill="#0000ff")
    path = tmp_path / "portrait.png"
    photo.save(path)
    clip = prepare_intro_media("portrait", None, [str(path)], 1, str(tmp_path / "cache"),
                               target_width=6, target_height=1.8)
    frame = _frame(clip, tmp_path / "portrait-frame.png")
    assert frame.size == (1280, 384)
    assert max(frame.getpixel((5, 192))) < 20
    assert frame.getpixel((640, 3))[0] > 180 and frame.getpixel((640, 3))[2] < 100
    assert frame.getpixel((640, 380))[2] > 150


def _high_resolution_photo(tmp_path: Path, color: str) -> Path:
    photo = tmp_path / "camera-original-6000x4000.jpg"
    subprocess.run(
        [FFMPEG, "-y", "-f", "lavfi", "-i", f"color=c={color}:s=6000x4000", "-frames:v", "1", str(photo)],
        check=True,
        capture_output=True,
        timeout=60,
    )
    return photo


def _video_metadata(video: Path) -> dict:
    reader = imageio_ffmpeg.read_frames(str(video))
    try:
        return next(reader)
    finally:
        reader.close()


@pytest.mark.parametrize("count", [10, 20])
def test_high_resolution_photo_reel_shows_every_photo_for_at_least_one_second(tmp_path, count):
    colors = [(220, 40, 40), (40, 180, 40), (40, 80, 220), (210, 190, 40), (180, 40, 180)]
    high_resolution = _high_resolution_photo(tmp_path, "0xDC2828")
    photos = [str(high_resolution)]
    expected = [colors[0]]
    for index in range(1, count):
        color = colors[index % len(colors)]
        photo = tmp_path / f"photo-{index}.png"
        Image.new("RGB", (320, 180), color).save(photo)
        photos.append(str(photo))
        expected.append(color)

    reel = prepare_intro_media("high-resolution-reel", None, photos, 30, str(tmp_path / "cache"),
                               target_width=16, target_height=9)

    assert reel is not None
    metadata = _video_metadata(reel)
    assert metadata["duration"] == pytest.approx(30, abs=.1)
    assert 30 / count >= 1
    for index, color in enumerate(expected):
        frame_path = tmp_path / f"frame-{index}.png"
        subprocess.run(
            [FFMPEG, "-y", "-ss", f"{index * (30 / count) + .75:.3f}", "-i", str(reel), "-frames:v", "1", str(frame_path)],
            check=True,
            capture_output=True,
            timeout=30,
        )
        actual = Image.open(frame_path).convert("RGB").getpixel((640, 360))
        assert actual == pytest.approx(color, abs=45), (index, actual, color)
