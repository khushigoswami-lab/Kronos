"""Weekly photo clips: EXIF orientation, colour modes, unreadable photos."""

import logging
import subprocess
import sys
from pathlib import Path

import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import member_intro_media as mim


def _rotated_jpeg(path: Path) -> str:
    """A 60x40 file whose EXIF orientation 6 displays it as a 40x60 portrait.

    The red marker is at the stored top-left, so an upright render has it at
    the top-right of the portrait; a sideways render leaves it top-left.
    """
    image = Image.new("RGB", (60, 40), (128, 128, 128))
    image.paste((255, 0, 0), (0, 0, 20, 20))
    exif = Image.Exif()
    exif[0x0112] = 6
    image.save(path, "JPEG", quality=95, exif=exif)
    return str(path)


def _frame(video: Path, destination: Path) -> Image.Image:
    subprocess.run(
        [mim.FFMPEG, "-y", "-i", str(video), "-frames:v", "1", str(destination)],
        check=True,
        capture_output=True,
    )
    return Image.open(destination).convert("RGB")


def _red_centre(frame: Image.Image):
    points = [
        (x, y)
        for x in range(frame.width)
        for y in range(frame.height)
        if (lambda p: p[0] > 170 and p[1] < 90 and p[2] < 90)(frame.getpixel((x, y)))
    ]
    assert points, "no red marker found in the frame"
    return sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points)


@pytest.fixture
def small_panel(monkeypatch):
    monkeypatch.setattr(mim, "PANEL_W", 160)
    monkeypatch.setattr(mim, "PANEL_H", 90)


@pytest.mark.parametrize("binary", ["system", "bundled"])
@pytest.mark.parametrize("count", [1, 3], ids=["single", "slideshow"])
def test_exif_rotated_photo_comes_out_upright(tmp_path, monkeypatch, small_panel, count, binary):
    # ffmpeg 7 happens to auto-rotate EXIF stills; the bundled 4.2.2 does not.
    # The result must not depend on which binary the host resolves.
    if binary == "bundled":
        monkeypatch.setattr(mim, "FFMPEG", mim.imageio_ffmpeg.get_ffmpeg_exe())
    photos = [_rotated_jpeg(tmp_path / f"rot{i}.jpg") for i in range(count)]
    out = mim.prepare_intro_media(
        "member-rot", None, photos, 2, str(tmp_path / "cache"), target_width=16, target_height=9
    )
    assert out is not None
    frame = _frame(out, tmp_path / "frame.png")
    assert frame.size == (160, 90)
    # Portrait content is pillarboxed: black side bars, marker top-right.
    assert max(frame.getpixel((5, 45))) < 20
    centre_x, centre_y = _red_centre(frame)
    assert centre_x > 80 and centre_y < 45, (centre_x, centre_y)


def test_ffmpeg_receives_normalised_copies_not_the_original_upload(tmp_path, monkeypatch):
    original = _rotated_jpeg(tmp_path / "rot.jpg")
    seen = []

    def fake_run(cmd):
        inputs = [cmd[i + 1] for i, token in enumerate(cmd) if token == "-i"]
        for path in inputs:
            assert path != original
            assert Path(path).exists()
            with Image.open(path) as image:
                seen.append((image.mode, image.size))
        Path(cmd[-1]).write_bytes(b"fake mp4")

    monkeypatch.setattr(mim, "_run", fake_run)
    out = mim.prepare_intro_media("member-n", None, [original], 2, str(tmp_path / "cache"))
    assert out is not None
    assert seen == [("RGB", (40, 60))]
    assert Path(original).exists()


def test_cmyk_palette_and_alpha_photos_become_rgb(tmp_path):
    cmyk = tmp_path / "cmyk.jpg"
    Image.new("CMYK", (8, 8), (0, 255, 255, 0)).save(cmyk, "JPEG")
    palette = tmp_path / "pal.png"
    Image.new("P", (8, 8), 3).save(palette)
    alpha = tmp_path / "alpha.png"
    Image.new("RGBA", (8, 8), (255, 255, 255, 0)).save(alpha)

    work = tmp_path / "work"
    work.mkdir()
    outputs = [mim._normalise_photo(str(p), str(work), i) for i, p in enumerate((cmyk, palette, alpha))]
    for path in outputs:
        assert Path(path).parent == work
        with Image.open(path) as image:
            assert image.mode == "RGB"
    # A fully transparent pixel is shown on black (the window background),
    # not on whatever colour happens to be stored under the alpha channel.
    with Image.open(outputs[2]) as image:
        assert image.getpixel((0, 0)) == (0, 0, 0)


def test_normalised_high_resolution_photo_is_bounded_to_the_derivative_frame(tmp_path):
    source = tmp_path / "high-resolution.jpg"
    subprocess.run(
        [mim.FFMPEG, "-y", "-f", "lavfi", "-i", "color=c=red:s=6000x4000", "-frames:v", "1", str(source)],
        check=True,
        capture_output=True,
        timeout=60,
    )
    work = tmp_path / "work"
    work.mkdir()

    output = mim._normalise_photo(str(source), str(work), 0)

    with Image.open(output) as image:
        assert image.mode == "RGB"
        assert image.size == (1080, 720)


def test_unreadable_photo_is_skipped_with_a_warning_and_the_rest_play(tmp_path, monkeypatch, caplog):
    good = _rotated_jpeg(tmp_path / "good.jpg")
    bad = tmp_path / "bad.jpg"
    bad.write_bytes(b"not an image")
    seen = []

    def fake_run(cmd):
        seen.append([cmd[i + 1] for i, token in enumerate(cmd) if token == "-i"])
        Path(cmd[-1]).write_bytes(b"fake mp4")

    monkeypatch.setattr(mim, "_run", fake_run)
    with caplog.at_level(logging.WARNING, logger=mim.log.name):
        out = mim.prepare_intro_media("member-bad", None, [str(bad), good], 2, str(tmp_path / "cache"))
    assert out is not None
    assert len(seen[0]) == 1
    text = " ".join(r.getMessage() for r in caplog.records if r.levelno == logging.WARNING)
    assert "member-bad" in text and "bad.jpg" in text


def test_all_photos_unreadable_gives_no_media_and_a_warning(tmp_path, monkeypatch, caplog):
    bad = tmp_path / "bad.jpg"
    bad.write_bytes(b"not an image")
    monkeypatch.setattr(mim, "_run", lambda cmd: pytest.fail("ffmpeg must not run"))
    with caplog.at_level(logging.WARNING, logger=mim.log.name):
        out = mim.prepare_intro_media("member-bad2", None, [str(bad)], 2, str(tmp_path / "cache"))
    assert out is None
    assert "member-bad2" in caplog.text


def test_cache_key_changed_so_previously_cached_sideways_clips_are_rebuilt(tmp_path):
    photo = _rotated_jpeg(tmp_path / "rot.jpg")
    fingerprint = mim._fingerprint("m", 30, "photos", None, [photo], 1280, 720, "contain")
    legacy = mim.hashlib.sha256(
        "|".join([
            "v2|m|30|photos|1280x720|contain",
            f"photo:{photo}:{Path(photo).stat().st_mtime_ns}:{Path(photo).stat().st_size}",
        ]).encode("utf-8")
    ).hexdigest()
    assert fingerprint != legacy


def test_cache_key_rebuilds_v4_photo_reels_before_bounded_normalisation(tmp_path, monkeypatch):
    photo = _rotated_jpeg(tmp_path / "high-res.jpg")
    cache = tmp_path / "cache"
    cache.mkdir()
    legacy_fingerprint = mim.hashlib.sha256(
        "|".join([
            "v4|30|photos|1280x720|contain|landscape",
            f"photo:{mim._source_sha256(photo)}",
        ]).encode("utf-8")
    ).hexdigest()[:16]
    legacy = cache / f"intro_{legacy_fingerprint}.mp4"
    legacy.write_bytes(b"\x00\x00\x00\x14ftypisom\x00\x00\x00\x00")
    stitched = []

    def fake_stitch(photos, timer, out, width, height, fit):
        stitched.append(photos)
        Path(out).write_bytes(b"\x00\x00\x00\x14ftypisom\x00\x00\x00\x00")

    monkeypatch.setattr(mim, "_stitch_photos", fake_stitch)
    output = mim.prepare_intro_media("member", None, [photo], 30, str(cache))

    assert output != legacy
    assert len(stitched) == 1
