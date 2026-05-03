"""C14: countdown videos must have an audio stream (880Hz ding at timer expiry)."""
import subprocess
import tempfile
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from theme import generate_countdown_video, FFMPEG


def _has_audio(path):
    """Use the bundled ffmpeg to probe audio streams (ffprobe may not be installed)."""
    r = subprocess.run(
        [FFMPEG, '-i', path],
        capture_output=True, text=True
    )
    # ffmpeg prints stream info to stderr with -i flag
    combined = r.stdout + r.stderr
    return 'Audio:' in combined


def test_15s_countdown_has_audio_stream():
    with tempfile.TemporaryDirectory() as tmpdir:
        path = generate_countdown_video(duration=15, output_dir=tmpdir)
        assert _has_audio(path), "15s countdown has no audio stream"


def test_30s_countdown_has_audio_stream():
    with tempfile.TemporaryDirectory() as tmpdir:
        path = generate_countdown_video(duration=30, output_dir=tmpdir)
        assert _has_audio(path), "30s countdown has no audio stream"
