"""C2 (2026-05-03) — /transcode-video must respond immediately (HTTP 202)
and run ffmpeg in a daemon thread so the Node upload route's fire-and-forget
fetch doesn't block on a 5+ minute encode.

Strategy: monkeypatch subprocess.run inside transcode_video's helper to
sleep 500ms before returning a successful result. Then assert the HTTP
response returns in well under 500ms. The thread will continue work in the
background; we don't need to wait for it.
"""

import hashlib
import json
import os
import sys
import time
import threading
import types

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

import app as app_module


@pytest.fixture(autouse=True)
def isolated_transcode_data_root(tmp_path, monkeypatch):
    """No test may write receipts or derivatives beside repository fixtures."""
    monkeypatch.setattr(
        app_module, "TRANSCODE_DATA_ROOT", str(tmp_path / "ppt-data" / "transcodes")
    )
    monkeypatch.setattr(app_module, "_transcode_workers", set())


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
    assert body.get('status') == 'QUEUED', (
        f"expected status='QUEUED', got {body}"
    )
    assert body['source_path'] == os.path.realpath(fake_video)
    assert body['derived_path'] != body['source_path']
    assert os.path.basename(body['derived_path']) == 'derivative.mp4'

    # Allow the daemon thread time to finish so it doesn't bleed into the
    # next test (defensive — daemon threads die with the process anyway).
    time.sleep(0.7)
    receipt = client.get(
        f"/transcode-video/{body['jobId']}",
        query_string={'path': fake_video},
    )
    assert receipt.status_code == 200
    ready = receipt.get_json()
    assert ready['status'] == 'READY'
    assert ready['source_sha256'] == hashlib.sha256(b"\x00" * 1024).hexdigest()
    assert ready['derived_sha256'] == hashlib.sha256(b"\x00" * 100).hexdigest()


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


def test_transcode_receipt_and_derivative_use_writable_data_root_for_readonly_source(
    client, tmp_path, monkeypatch
):
    """P08: profile source may be /app/uploads:ro; job state cannot be a sidecar."""
    source = tmp_path / "readonly-profile" / "member-a" / "video-v1.mp4"
    source.parent.mkdir(parents=True)
    source_bytes = b"immutable-source" * 256
    source.write_bytes(source_bytes)
    data_root = tmp_path / "ppt-data" / "transcodes"
    monkeypatch.setattr(app_module, "TRANSCODE_DATA_ROOT", str(data_root))
    monkeypatch.setattr(app_module, "_path_under_allowed_root", lambda _path: True)

    monkeypatch.setitem(
        sys.modules,
        "imageio_ffmpeg",
        types.SimpleNamespace(get_ffmpeg_exe=lambda: "/fake/ffmpeg"),
    )
    import subprocess as _subprocess

    class _FakeResult:
        returncode = 0
        stderr = ""
        stdout = ""

    def create_derivative(cmd, **_kwargs):
        with open(cmd[-1], "wb") as output:
            output.write(b"derived")
        return _FakeResult()

    monkeypatch.setattr(_subprocess, "run", create_derivative)
    response = client.post("/transcode-video", json={"path": str(source)})
    assert response.status_code == 202
    queued = response.get_json()
    assert queued["status"] == "QUEUED"
    assert os.path.realpath(queued["derived_path"]).startswith(os.path.realpath(data_root) + os.sep)

    ready = None
    for _ in range(50):
        receipt_response = client.get(
            f"/transcode-video/{queued['jobId']}", query_string={"path": str(source)}
        )
        assert receipt_response.status_code == 200
        ready = receipt_response.get_json()
        if ready.get("status") in {"READY", "FAILED"}:
            break
        time.sleep(0.05)
    assert ready is not None
    assert ready["status"] == "READY"
    assert source.read_bytes() == source_bytes
    assert os.path.exists(ready["derived_path"])


def test_transcode_restart_marks_queued_receipt_retryable(tmp_path, monkeypatch):
    """A daemon lost at restart must not strand a durable QUEUED receipt."""
    source = tmp_path / "source.mp4"
    source.write_bytes(b"source")
    data_root = tmp_path / "ppt-data" / "transcodes"
    monkeypatch.setattr(app_module, "TRANSCODE_DATA_ROOT", str(data_root))
    job_id = "00000000-0000-4000-8000-000000000091"
    receipt_path = app_module._transcode_receipt_path(str(source), job_id)
    os.makedirs(os.path.dirname(receipt_path), exist_ok=True)
    with open(receipt_path, "w", encoding="utf-8") as receipt_file:
        json.dump({
            "jobId": job_id, "status": "QUEUED", "source_path": str(source),
            "source_size": source.stat().st_size,
            "source_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
            "derived_path": app_module._transcoded_video_path(str(source), job_id),
            "derived_size": None, "derived_sha256": None,
        }, receipt_file)

    app_module._recover_pending_transcodes()
    assert app_module._read_transcode_receipt(receipt_path)["status"] == "RETRYABLE"


def test_transcode_receipt_rejects_malformed_job_id(client, fake_video, monkeypatch):
    monkeypatch.setattr(app_module, "_path_under_allowed_root", lambda _path: True)
    response = client.get("/transcode-video/not-a-uuid", query_string={"path": fake_video})
    assert response.status_code == 400


def test_transcode_file_serves_only_a_ready_derivative_bound_to_current_source(
    client, tmp_path, monkeypatch
):
    source = tmp_path / "readonly-profile" / "member-a" / "video-v1.mp4"
    source.parent.mkdir(parents=True)
    source_bytes = b"original-video" * 64
    source.write_bytes(source_bytes)
    monkeypatch.setattr(app_module, "_path_under_allowed_root", lambda _path: True)
    job_id = "00000000-0000-4000-8000-000000000092"
    derived_path = app_module._transcoded_video_path(str(source), job_id)
    os.makedirs(os.path.dirname(derived_path), exist_ok=True)
    derived_bytes = b"playable-derived-video"
    with open(derived_path, "wb") as derivative:
        derivative.write(derived_bytes)
    app_module._write_transcode_receipt(
        app_module._transcode_receipt_path(str(source), job_id),
        {
            "jobId": job_id,
            "status": "READY",
            "source_path": str(source),
            "source_size": len(source_bytes),
            "source_sha256": hashlib.sha256(source_bytes).hexdigest(),
            "derived_path": derived_path,
            "derived_size": len(derived_bytes),
            "derived_sha256": hashlib.sha256(derived_bytes).hexdigest(),
        },
    )

    ready = client.get(f"/transcode-video/{job_id}/file", query_string={"path": str(source)})
    assert ready.status_code == 200
    assert ready.data == derived_bytes

    source.write_bytes(b"newer-source-version")
    stale = client.get(f"/transcode-video/{job_id}/file", query_string={"path": str(source)})
    assert stale.status_code == 409


def test_transcode_keeps_original_bytes_and_records_a_distinct_derived_file(tmp_path, monkeypatch):
    """P08: an optimization may add an immutable derivative, never replace
    the source URL bytes that a submitted/snapshotted profile still references."""
    source = tmp_path / "member-video-v1.mp4"
    source_bytes = b"approved-original-video" * 64
    source.write_bytes(source_bytes)

    monkeypatch.setitem(
        sys.modules,
        "imageio_ffmpeg",
        types.SimpleNamespace(get_ffmpeg_exe=lambda: "/fake/ffmpeg"),
    )
    import subprocess as _subprocess

    class _FakeResult:
        returncode = 0
        stderr = ""
        stdout = ""

    def write_smaller_derivative(cmd, **_kwargs):
        with open(cmd[-1], "wb") as output:
            output.write(b"derived-video")
        return _FakeResult()

    monkeypatch.setattr(_subprocess, "run", write_smaller_derivative)

    record = app_module._transcode_video_in_background(str(source))

    assert source.read_bytes() == source_bytes
    assert record["source_path"] == str(source)
    assert record["derived_path"] != str(source)
    assert os.path.exists(record["derived_path"])
    assert os.path.getsize(record["derived_path"]) == len(b"derived-video")
    assert record["source_sha256"] == hashlib.sha256(source_bytes).hexdigest()
    assert record["derived_sha256"] == hashlib.sha256(b"derived-video").hexdigest()
