"""C2 (2026-05-03) — /transcode-video must respond immediately (HTTP 202)
and run ffmpeg in a daemon thread so the Node upload route's fire-and-forget
fetch doesn't block on a 5+ minute encode.

Strategy: monkeypatch subprocess.run inside transcode_video's helper to
sleep 500ms before returning a successful result. Then assert the HTTP
response returns in well under 500ms. The thread will continue work in the
background; we don't need to wait for it.
"""

import os
import sys
import time
import threading

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

import app as app_module


@pytest.fixture
def client():
    app_module.app.config['TESTING'] = True
    with app_module.app.test_client() as c:
        yield c


@pytest.fixture
def fake_video(tmp_path):
    """Create a small fake .mp4 inside SLIDE_CONTENT_ROOT so the path-injection
    guard is satisfied. We point SLIDE_CONTENT_ROOT at tmp_path for the test."""
    fake = tmp_path / "fake_video.mp4"
    fake.write_bytes(b"\x00" * 1024)
    return str(fake)


def test_transcode_video_returns_202_immediately(client, fake_video, monkeypatch):
    """The endpoint must respond in <300ms even if ffmpeg would take 500ms+."""
    # Allow tmp_path under the path-safety guard.
    monkeypatch.setattr(
        app_module, '_path_under_allowed_root', lambda p: True
    )

    # Stub subprocess.run inside the helper module to simulate slow ffmpeg.
    import subprocess as _subprocess

    class _FakeResult:
        returncode = 0
        stderr = ''
        stdout = ''

    def slow_run(*args, **kwargs):
        time.sleep(0.5)
        # Create the tmp_out file the route expects so the swap logic doesn't error.
        cmd = args[0]
        tmp_out = cmd[-1]
        # Make tmp_out smaller than original so the atomic replace runs cleanly.
        with open(tmp_out, 'wb') as f:
            f.write(b"\x00" * 100)
        return _FakeResult()

    monkeypatch.setattr(_subprocess, 'run', slow_run)

    start = time.monotonic()
    response = client.post('/transcode-video', json={'path': fake_video})
    elapsed = time.monotonic() - start

    # Response must be 202 (accepted, processing) and arrive immediately
    assert response.status_code == 202, (
        f"expected 202, got {response.status_code}: {response.get_data(as_text=True)}"
    )
    assert elapsed < 0.3, (
        f"transcode-video should return in <300ms (fire-and-forget); "
        f"took {elapsed*1000:.0f}ms"
    )

    body = response.get_json()
    assert body.get('status') in ('transcoding', 'queued', 'accepted'), (
        f"expected status='transcoding'/'queued'/'accepted', got {body}"
    )

    # Allow the daemon thread time to finish so it doesn't bleed into the
    # next test (defensive — daemon threads die with the process anyway).
    time.sleep(0.7)


def test_transcode_video_validates_payload_synchronously(client):
    """Payload validation must still happen on the request thread, returning
    400/404 etc. — only the actual ffmpeg work is moved to the background."""
    # Missing path → 400
    response = client.post('/transcode-video', json={})
    assert response.status_code == 400


def test_transcode_video_404_for_nonexistent_file(client):
    """File-not-found check must run synchronously (otherwise the daemon
    thread fails silently with no caller signal)."""
    response = client.post('/transcode-video', json={'path': '/nonexistent/path.mp4'})
    assert response.status_code == 404
