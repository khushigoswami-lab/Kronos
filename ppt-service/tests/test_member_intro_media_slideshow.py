"""Weekly photo slideshows: ffmpeg selection, xfade/concat graphs, exact timer length."""

import logging
import re
import subprocess
import sys
from pathlib import Path

import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import member_intro_media as mim


# --- ffmpeg resolution -----------------------------------------------------


def test_system_ffmpeg_is_preferred_when_present(tmp_path, monkeypatch):
    system = tmp_path / "ffmpeg"
    system.write_text("#!/bin/sh\n")
    system.chmod(0o755)
    monkeypatch.setattr(mim, "SYSTEM_FFMPEG", str(system))
    monkeypatch.setattr(mim.imageio_ffmpeg, "get_ffmpeg_exe", lambda: "/bundled/ffmpeg")
    assert mim._resolve_ffmpeg() == str(system)


def test_bundled_ffmpeg_is_the_fallback_when_there_is_no_system_binary(tmp_path, monkeypatch):
    monkeypatch.setattr(mim, "SYSTEM_FFMPEG", str(tmp_path / "missing"))
    monkeypatch.setattr(mim.imageio_ffmpeg, "get_ffmpeg_exe", lambda: "/bundled/ffmpeg")
    assert mim._resolve_ffmpeg() == "/bundled/ffmpeg"


def test_filter_probe_reads_filter_names_once_per_binary(monkeypatch):
    listing = (
        "Filters:\n"
        "  T.. = Timeline support\n"
        " ... scale             V->V       Scale the input video size.\n"
        " TS. xfade             VV->V      Cross fade one video with another video.\n"
        " ... concat            N->N       Concatenate audio and video streams.\n"
    )
    calls = []

    def fake_run(cmd, **kwargs):
        calls.append(cmd)
        return subprocess.CompletedProcess(cmd, 0, stdout=listing, stderr="")

    mim._filter_names.cache_clear()
    monkeypatch.setattr(mim.subprocess, "run", fake_run)
    names = mim._filter_names("/probe/ffmpeg")
    assert {"scale", "xfade", "concat"} <= names
    assert "Timeline" not in names
    mim._filter_names("/probe/ffmpeg")
    assert len(calls) == 1
    mim._filter_names.cache_clear()


def test_filter_probe_failure_means_no_filters(monkeypatch):
    def boom(cmd, **kwargs):
        raise OSError("no such binary")

    mim._filter_names.cache_clear()
    monkeypatch.setattr(mim.subprocess, "run", boom)
    assert mim._filter_names("/probe/missing") == frozenset()
    mim._filter_names.cache_clear()


# --- graph shape and duration maths (no encoder) ----------------------------


def _capture(monkeypatch, filters):
    captured = []
    monkeypatch.setattr(mim, "_filter_names", lambda ffmpeg: frozenset(filters))
    monkeypatch.setattr(mim, "_run", lambda cmd: captured.append(cmd))
    return captured


def _photos(tmp_path, count):
    paths = []
    for index in range(count):
        path = tmp_path / f"p{index}.png"
        Image.new("RGB", (64, 48), (index * 20, 80, 120)).save(path)
        paths.append(str(path))
    return paths


def _option_values(cmd, flag):
    return [cmd[i + 1] for i, token in enumerate(cmd) if token == flag]


@pytest.mark.parametrize("count", range(2, 9))
def test_xfade_graph_chains_crossfades_and_covers_the_timer(tmp_path, monkeypatch, count):
    captured = _capture(monkeypatch, {"xfade"})
    mim._stitch_photos(_photos(tmp_path, count), 30, tmp_path / "out.mp4", 1280, 720, "contain")
    cmd = captured[0]
    graph = _option_values(cmd, "-filter_complex")[0]
    assert graph.count("xfade=transition=fade") == count - 1
    assert "concat=" not in graph
    lengths = [float(v) for v in _option_values(cmd, "-t")[:count]]
    fade = float(re.search(r"xfade=transition=fade:duration=([0-9.]+)", graph).group(1))
    # Chained crossfades overlap by `fade`; the stitched stream must last at
    # least the timer so the final `-t 30` trims it to exactly 30 s.
    assert sum(lengths) - (count - 1) * fade >= 30 - 1e-6
    assert _option_values(cmd, "-t")[-1] == "30"


@pytest.mark.parametrize("count", range(2, 9))
def test_concat_graph_gives_each_photo_an_equal_timed_segment(tmp_path, monkeypatch, count):
    captured = _capture(monkeypatch, set())
    mim._stitch_photos(_photos(tmp_path, count), 30, tmp_path / "out.mp4", 1280, 720, "contain")
    cmd = captured[0]
    graph = _option_values(cmd, "-filter_complex")[0]
    assert "xfade" not in graph
    assert f"concat=n={count}:v=1:a=0" in graph
    segment_durations = [
        float(value)
        for value in re.findall(r"trim=duration=([0-9.]+)", graph)
    ]
    assert segment_durations == pytest.approx([30 / count] * count)
    assert sum(segment_durations) == pytest.approx(30)
    assert _option_values(cmd, "-t")[-1] == "30"


def test_single_photo_loops_for_the_whole_timer(tmp_path, monkeypatch):
    captured = _capture(monkeypatch, {"xfade"})
    mim._stitch_photos(_photos(tmp_path, 1), 30, tmp_path / "out.mp4", 1280, 720, "contain")
    cmd = captured[0]
    assert "-filter_complex" not in cmd
    assert _option_values(cmd, "-t") == ["30"]


# --- failures are logged, never raised or silent ---------------------------


def test_ffmpeg_failure_logs_a_warning_with_member_and_reason_and_returns_none(tmp_path, monkeypatch, caplog):
    def failing_run(cmd):
        raise subprocess.CalledProcessError(1, cmd, output="", stderr="No such filter: 'xfade'\n")

    monkeypatch.setattr(mim, "_run", failing_run)
    with caplog.at_level(logging.WARNING, logger=mim.log.name):
        result = mim.prepare_intro_media("member-77", None, _photos(tmp_path, 3), 30, str(tmp_path / "cache"))
    assert result is None
    records = [r for r in caplog.records if r.levelno == logging.WARNING]
    assert records, "a swallowed ffmpeg failure must be logged at warning"
    text = records[0].getMessage()
    assert "member-77" in text
    assert "No such filter" in text
    assert not list((tmp_path / "cache").glob("*.tmp"))


def test_unexpected_crash_logs_a_warning_with_member_and_reason(tmp_path, monkeypatch, caplog):
    def crash(cmd):
        raise RuntimeError("encoder exploded")

    monkeypatch.setattr(mim, "_run", crash)
    with caplog.at_level(logging.WARNING, logger=mim.log.name):
        result = mim.prepare_intro_media("member-78", None, _photos(tmp_path, 2), 30, str(tmp_path / "cache"))
    assert result is None
    text = " ".join(r.getMessage() for r in caplog.records if r.levelno == logging.WARNING)
    assert "member-78" in text and "encoder exploded" in text


# --- real encodes: exactly the timer for 1..8 photos ------------------------


def _duration(path):
    result = subprocess.run([mim.FFMPEG, "-hide_banner", "-i", str(path)], capture_output=True, text=True)
    match = re.search(r"Duration: (\d+):(\d+):([\d.]+)", result.stderr)
    assert match, result.stderr
    hours, minutes, seconds = match.groups()
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


@pytest.fixture
def small_panel(monkeypatch):
    monkeypatch.setattr(mim, "PANEL_W", 160)
    monkeypatch.setattr(mim, "PANEL_H", 90)


@pytest.mark.parametrize("use_xfade", [True, False], ids=["xfade", "concat"])
@pytest.mark.parametrize("count", range(1, 9))
def test_real_slideshow_lasts_exactly_the_timer(tmp_path, monkeypatch, small_panel, count, use_xfade):
    if use_xfade and "xfade" not in mim._filter_names(mim.FFMPEG):
        pytest.skip("this ffmpeg has no xfade")
    if not use_xfade:
        monkeypatch.setattr(mim, "_filter_names", lambda ffmpeg: frozenset())
    out = mim.prepare_intro_media(
        "member-real", None, _photos(tmp_path, count), 30, str(tmp_path / "cache"),
        target_width=16, target_height=9,
    )
    assert out is not None and out.exists()
    assert abs(_duration(out) - 30.0) <= 0.1
