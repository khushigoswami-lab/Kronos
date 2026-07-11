"""M36: countdown audio re-edit — trailing-cue + silent modes.

Trailing mode = end-of-timer dual-cue:
  - 0.3s ding at t=(D-2.3)s   (timer reads "2"; -9 dBFS peak)
  - 1.0s loud beep at t=(D-1.0)s (timer reads "1"; -1 dBFS peak)
  - 1.0s gap of silence between the two cues

Silent mode = identical visuals, no audio stream (-an).

Cache key includes audio_mode so 30s_trailing and 15s_silent don't collide.
"""
import os
import re
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from theme import generate_countdown_video, FFMPEG


def _probe_streams(path):
    """Use bundled ffmpeg to dump stream info to stderr (ffprobe not on PATH)."""
    r = subprocess.run([FFMPEG, '-i', path], capture_output=True, text=True)
    return r.stdout + r.stderr


def _has_audio(path):
    return 'Audio:' in _probe_streams(path)


def _silencedetect(path):
    """Run ffmpeg silencedetect filter; return stderr text containing
    silence_start / silence_end / silence_duration markers."""
    r = subprocess.run(
        [FFMPEG, '-i', path, '-af', 'silencedetect=noise=-30dB:d=0.3', '-f', 'null', '-'],
        capture_output=True, text=True,
    )
    return r.stdout + r.stderr


def test_trailing_has_one_audio_stream():
    """Default audio_mode='trailing' — exactly one audio stream."""
    with tempfile.TemporaryDirectory() as tmpdir:
        path = generate_countdown_video(duration=30, audio_mode='trailing', output_dir=tmpdir)
        assert _has_audio(path), "trailing mode should have an audio stream"


def test_silent_has_no_audio_stream():
    """audio_mode='silent' — no audio stream at all (R&T countdown)."""
    with tempfile.TemporaryDirectory() as tmpdir:
        path = generate_countdown_video(duration=30, audio_mode='silent', output_dir=tmpdir)
        assert not _has_audio(path), "silent mode must NOT have an audio stream"


def test_trailing_default_audio_mode():
    """Backwards compat: omitting audio_mode defaults to 'trailing'."""
    with tempfile.TemporaryDirectory() as tmpdir:
        path = generate_countdown_video(duration=30, output_dir=tmpdir)
        assert _has_audio(path), "default mode (trailing) must have audio"


def test_trailing_30s_beep_timing():
    """Trailing mode at D=30s: silence ends at ~27.7s (ding fires) and the
    1.0s gap silence shows up between the two cues."""
    with tempfile.TemporaryDirectory() as tmpdir:
        path = generate_countdown_video(duration=30, audio_mode='trailing', output_dir=tmpdir)
        out = _silencedetect(path)
        # Leading silence ends at the ding start (D-2.3 = 27.7s, allow ±0.1s).
        m = re.search(r'silence_end:\s*(\d+\.\d+)', out)
        assert m, f"silencedetect produced no silence_end markers; output:\n{out[-500:]}"
        ends = [float(x) for x in re.findall(r'silence_end:\s*(\d+\.\d+)', out)]
        assert any(27.5 <= e <= 27.9 for e in ends), \
            f"expected a silence_end near 27.7s, got: {ends}"
        # The 1.0s gap between ding (ends ~28.0s) and loud beep (starts ~29.0s)
        # should produce a silence_duration ~1.0s. Allow a wide tolerance because
        # silencedetect's threshold/duration timing is approximate.
        durations = [float(x) for x in re.findall(r'silence_duration:\s*(\d+\.\d+)', out)]
        assert any(0.7 <= d <= 1.3 for d in durations), \
            f"expected a ~1.0s silence (the gap between ding and loud beep); got: {durations}"


def test_trailing_15s_works_for_rt_duration():
    """Sanity: D=15 (R&T duration) should also render without error.
    R&T callers use silent mode in production, but the trailing-mode pipeline
    must still be valid for any D so adelay offsets compute correctly."""
    with tempfile.TemporaryDirectory() as tmpdir:
        path = generate_countdown_video(duration=15, audio_mode='trailing', output_dir=tmpdir)
        assert _has_audio(path)


def test_cache_key_separates_modes():
    """Calling generate_countdown_video with two different audio_modes for the
    same duration must produce two distinct files (cache key includes mode)."""
    with tempfile.TemporaryDirectory() as tmpdir:
        p_trail = generate_countdown_video(duration=30, audio_mode='trailing', output_dir=tmpdir)
        p_silent = generate_countdown_video(duration=30, audio_mode='silent', output_dir=tmpdir)
        assert p_trail != p_silent, \
            f"trailing and silent must cache to distinct paths; got both = {p_trail}"
        assert os.path.exists(p_trail) and os.path.exists(p_silent)


def test_countdown_with_audio_file_has_audio_stream():
    """When audio_file is provided, the countdown video must contain an audio stream."""
    with tempfile.TemporaryDirectory() as tmpdir:
        tone_path = os.path.join(tmpdir, 'test_tone.mp3')
        subprocess.run([
            FFMPEG, '-y', '-f', 'lavfi',
            '-i', 'sine=frequency=440:duration=5:sample_rate=44100',
            '-c:a', 'mp3', tone_path,
        ], check=True)

        path = generate_countdown_video(duration=10, size=240, output_dir=tmpdir,
                                        audio_file=tone_path)
        assert _has_audio(path), "Countdown with audio_file must have audio stream"


def test_countdown_audio_is_trimmed_to_duration():
    """Mixed audio must not exceed countdown duration (long audio gets trimmed)."""
    with tempfile.TemporaryDirectory() as tmpdir:
        tone_path = os.path.join(tmpdir, 'test_tone_long.mp3')
        subprocess.run([
            FFMPEG, '-y', '-f', 'lavfi',
            '-i', 'sine=frequency=440:duration=60:sample_rate=44100',
            '-c:a', 'mp3', tone_path,
        ], check=True)

        path = generate_countdown_video(duration=10, size=240, output_dir=tmpdir,
                                        audio_file=tone_path)
        result = subprocess.run(
            [FFMPEG, '-i', path, '-v', 'quiet', '-show_entries', 'format=duration',
             '-of', 'default=noprint_wrappers=1:nokey=1', '-f', 'ffprobe_pipe', '-'],
            capture_output=True, text=True
        )
        # Use -show_format via ffprobe-style flags — fall back to stream probe
        r2 = subprocess.run([FFMPEG, '-i', path], capture_output=True, text=True)
        info = r2.stderr
        import re
        m = re.search(r'Duration:\s*(\d+):(\d+):(\d+\.\d+)', info)
        assert m, f"Could not parse duration from: {info[:500]}"
        total = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
        assert total <= 11, f"Video must be ~10s, got {total}s"


def test_countdown_without_audio_file_stays_silent():
    """audio_mode='silent' with no audio_file stays silent (no audio stream).

    Silence is controlled by audio_mode, not by whether audio_file is passed —
    omitting audio_mode defaults to 'trailing', which always has a ding/beep
    audio stream regardless of audio_file (see test_trailing_default_audio_mode)."""
    with tempfile.TemporaryDirectory() as tmpdir:
        path = generate_countdown_video(duration=10, size=240, output_dir=tmpdir,
                                        audio_mode='silent', audio_file=None)
        assert not _has_audio(path), "No audio_file → no audio stream"


def test_weekly_presentation_countdown_is_silent():
    """All _add_countdown_badge calls in templates_weekly.py must pass
    audio_mode='silent' explicitly — no implicit 'trailing' default allowed.
    Regression guard: adding a new countdown badge without audio_mode='silent'
    would reintroduce ding/beep sounds in Weekly Presentation slides."""
    import ast as ast_mod
    src_path = os.path.join(os.path.dirname(__file__), '..', 'templates_weekly.py')
    with open(src_path) as f:
        code = f.read()
    tree = ast_mod.parse(code)
    violations = []
    for node in ast_mod.walk(tree):
        if isinstance(node, ast_mod.Call):
            func = node.func
            if isinstance(func, ast_mod.Name) and func.id == '_add_countdown_badge':
                has_silent = any(
                    kw.arg == 'audio_mode' and
                    isinstance(kw.value, ast_mod.Constant) and
                    kw.value.value == 'silent'
                    for kw in node.keywords
                )
                if not has_silent:
                    violations.append(f"Line {node.lineno}: missing audio_mode='silent'")
    assert not violations, (
        "Weekly template has _add_countdown_badge calls without explicit "
        "audio_mode='silent' — countdown will produce ding/beep sounds:\n"
        + '\n'.join(violations)
    )
