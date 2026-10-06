"""Content-addressed weekly media cache contracts."""

import sys
import subprocess
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import member_intro_media as mim


INVALID_FTYP_PREFIX = b"\x00\x00\x00\x18ftypisom\x00\x00\x00\x00isom"


def _write_valid_mp4(path):
    subprocess.run(
        [
            mim.FFMPEG, "-y", "-f", "lavfi", "-i", "color=c=blue:s=16x16:r=1",
            "-frames:v", "1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-f", "mp4", str(path),
        ],
        check=True,
        capture_output=True,
    )


def test_identical_video_bytes_share_one_cross_member_derivative(tmp_path, monkeypatch):
    first = tmp_path / "one.mp4"
    second = tmp_path / "other" / "two.mp4"
    second.parent.mkdir()
    first.write_bytes(b"same video bytes")
    second.write_bytes(first.read_bytes())
    calls = []

    def render(source, timer, output, width, height, fit):
        calls.append((source, timer, width, height, fit))
        _write_valid_mp4(output)

    monkeypatch.setattr(mim, "_trim_video", render)
    cache = str(tmp_path / "countdown-neighbour" / "intro-media")
    one = mim.prepare_intro_media("member-one", str(first), [], 30, cache, 6, 3, "contain")
    two = mim.prepare_intro_media("member-two", str(second), [], 30, cache, 6, 3, "contain")

    assert one == two
    assert len(calls) == 1


def test_ftyp_prefixed_corrupt_cached_derivative_is_rendered_again(tmp_path, monkeypatch):
    source = tmp_path / "source.mp4"
    source.write_bytes(b"source bytes")
    calls = []

    def render(source, timer, output, width, height, fit):
        calls.append(source)
        _write_valid_mp4(output)

    monkeypatch.setattr(mim, "_trim_video", render)
    cache = str(tmp_path / "cache")
    result = mim.prepare_intro_media("member", str(source), [], 30, cache, 6, 3, "contain")
    result.write_bytes(INVALID_FTYP_PREFIX + b"not a valid ISO-BMFF movie")

    repaired = mim.prepare_intro_media("member", str(source), [], 30, cache, 6, 3, "contain")

    assert repaired == result
    assert len(calls) == 2
