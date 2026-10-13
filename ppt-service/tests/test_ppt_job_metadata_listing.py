"""Prod HTTP 524 regression: job listing, status and health must stay metadata-only.

Every submit, status poll and health check used to re-parse every historical
request.json (about 300 KB each, ~170 job directories in production) through
``JobStore.list_records()``. These tests build 200 synthetic job directories,
each with a ~250 KB request.json, and prove by counting file opens (never by
wall-clock time) that the hot paths read only the small job.json files.
"""

import builtins
import hashlib
import io
import json
import os
import pathlib
import sys
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from flask import Flask

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from ppt_jobs.manager import PptJobManager  # noqa: E402
from ppt_jobs.models import JobRecord, JobRequest, JobStatus  # noqa: E402
from ppt_jobs.retention import RetentionResult  # noqa: E402
from ppt_jobs.routes import create_jobs_blueprint  # noqa: E402
from ppt_jobs.store import JobStore  # noqa: E402


NOW = datetime(2026, 10, 13, 6, 0, tzinfo=timezone.utc)
JOB_COUNT = 200
REQUEST_BYTES = 250_000


def _fingerprint(index):
    return hashlib.sha256(f"synthetic-{index}".encode()).hexdigest()


def _write_job(root, index, status):
    """Write one job directory straight to disk, like a historical production job."""
    job_id = str(uuid.UUID(int=index + 1, version=4))
    job_dir = root / job_id
    job_dir.mkdir()
    request = JobRequest(
        fingerprint=_fingerprint(index),
        chapter_id="chapter-1",
        download_filename="BNI_Kronos_Meeting.zip",
        payload={"slides": {"padding": "x" * REQUEST_BYTES}, "enabled": {}},
        attachments=[],
    )
    (job_dir / "request.json").write_text(json.dumps(request.to_dict()), encoding="utf-8")
    ready = status is JobStatus.READY
    record = JobRecord(
        job_id=job_id,
        fingerprint=request.fingerprint,
        chapter_id=request.chapter_id,
        download_filename=request.download_filename,
        status=status,
        phase=status.value.lower(),
        created_at=NOW - timedelta(days=3) + timedelta(seconds=index),
        completed_at=NOW if ready else None,
        expires_at=NOW + timedelta(hours=12) if ready else None,
        artifact_path=f"/downloads/{job_id}.zip" if ready else None,
        artifact_size=1024 if ready else None,
        etag="e" * 64 if ready else None,
    )
    (job_dir / "job.json").write_text(json.dumps(record.to_dict()), encoding="utf-8")
    return record


class OpenTracker:
    """Record every read-mode open. pathlib's Path.open/read_text route through io.open."""

    def __init__(self):
        self.reads = []

    def record(self, file, mode):
        if isinstance(file, int):
            return
        if any(flag in str(mode) for flag in "wax+"):
            return
        self.reads.append(pathlib.PurePath(os.fspath(file)))

    def read_names(self):
        return [path.name for path in self.reads]

    def count(self, name):
        return self.read_names().count(name)

    def clear(self):
        self.reads.clear()


@pytest.fixture
def tracker(monkeypatch):
    tracker = OpenTracker()
    real_builtin_open = builtins.open
    real_io_open = io.open

    def tracked_open(file, mode="r", *args, **kwargs):
        tracker.record(file, mode)
        return real_builtin_open(file, mode, *args, **kwargs)

    def tracked_io_open(file, mode="r", *args, **kwargs):
        tracker.record(file, mode)
        return real_io_open(file, mode, *args, **kwargs)

    monkeypatch.setattr(builtins, "open", tracked_open)
    monkeypatch.setattr(io, "open", tracked_io_open)
    return tracker


@pytest.fixture
def jobs_root(tmp_path):
    """200 historical job directories: 1 queued, 4 ready, the rest expired."""
    root = tmp_path / "jobs"
    root.mkdir()
    for index in range(JOB_COUNT):
        if index == 0:
            status = JobStatus.QUEUED
        elif index <= 4:
            status = JobStatus.READY
        else:
            status = JobStatus.EXPIRED
        _write_job(root, index, status)
    return root


@pytest.fixture
def store(jobs_root):
    return JobStore(jobs_root, clock=lambda: NOW)


@pytest.fixture
def manager(store, tmp_path):
    downloads = tmp_path / "downloads"
    return PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        retention_policy=lambda *args, **kwargs: RetentionResult([], 0, True),
        clock=lambda: NOW,
        min_free_bytes=0,
    )


def _first_job_id(store):
    return str(uuid.UUID(int=1, version=4))


def test_tracker_detects_request_json_reads_on_the_full_load_path(store, tracker):
    """Positive control: the legacy per-job full load does open request.json."""
    for job_dir in sorted(store._root.iterdir()):
        store.load(job_dir.name)

    assert tracker.count("request.json") == JOB_COUNT
    assert tracker.count("job.json") == JOB_COUNT


def test_list_records_reads_only_job_json_for_200_large_jobs(store, tracker):
    records = store.list_records()

    assert len(records) == JOB_COUNT
    assert tracker.count("request.json") == 0
    assert set(tracker.read_names()) == {"job.json"}
    assert tracker.count("job.json") == JOB_COUNT


def test_find_reusable_by_fingerprint_never_opens_request_json(store, tracker):
    queued = store.find_reusable_by_fingerprint(_fingerprint(0))
    expired = store.find_reusable_by_fingerprint(_fingerprint(50))
    missing = store.find_reusable_by_fingerprint("f" * 64)

    assert queued is not None and queued.status is JobStatus.QUEUED
    assert expired is None
    assert missing is None
    assert tracker.count("request.json") == 0


def test_manager_status_queue_position_and_health_never_open_request_json(manager, store, tracker):
    job_id = _first_job_id(store)

    record = manager.get(job_id)
    position = manager.queue_position(job_id)
    health = manager.health()

    assert record.status is JobStatus.QUEUED
    assert position == 1
    assert health["queueDepth"] == 1
    assert tracker.count("request.json") == 0
    # get: 1 job.json; queue_position + health: one full metadata listing each.
    assert tracker.count("job.json") == 1 + 2 * JOB_COUNT


def test_manager_submit_admission_and_cleanup_never_open_request_json(manager, tracker):
    deduplicated = manager.submit(
        JobRequest(
            fingerprint=_fingerprint(2),  # READY, unexpired: reusable
            chapter_id="chapter-1",
            download_filename="BNI_Kronos_Meeting_retry.zip",
            payload={"slides": {}, "enabled": {}},
            attachments=[],
        )
    )
    created = manager.submit(
        JobRequest(
            fingerprint=_fingerprint(JOB_COUNT + 10),
            chapter_id="chapter-1",
            download_filename="BNI_Kronos_Meeting_new.zip",
            payload={"slides": {}, "enabled": {}},
            attachments=[],
        )
    )
    manager.run_cleanup(force=True)

    assert deduplicated.deduplicated is True
    assert created.deduplicated is False
    assert tracker.count("request.json") == 0


def test_http_status_and_dedupe_routes_never_open_request_json(manager, store, tracker):
    app = Flask(__name__)
    app.register_blueprint(create_jobs_blueprint(manager))
    client = app.test_client()
    job_id = _first_job_id(store)
    body = {
        "fingerprint": _fingerprint(0),
        "chapter_id": "chapter-1",
        "download_filename": "BNI_Kronos_Meeting_retry.zip",
        "payload": {"slides": {}, "enabled": {}},
        "attachments": [],
        "contract_version": 1,
    }

    status = client.get(f"/jobs/{job_id}")
    resubmitted = client.post("/jobs", json=body)

    assert status.status_code == 200
    assert status.get_json()["queuePosition"] == 1
    assert resubmitted.status_code == 202
    assert resubmitted.get_json()["jobId"] == job_id
    assert resubmitted.get_json()["deduplicated"] is True
    assert tracker.count("request.json") == 0


def test_listing_still_skips_incomplete_and_mismatched_job_directories(store):
    """Metadata-only listing keeps the old isolation of unusable job folders."""
    root = store._root
    first = root / _first_job_id(store)
    mismatched = root / str(uuid.UUID(int=900, version=4))
    mismatched.mkdir()
    for name in ("job.json", "request.json"):
        (mismatched / name).write_text((first / name).read_text(encoding="utf-8"), encoding="utf-8")
    empty = root / str(uuid.UUID(int=901, version=4))
    empty.mkdir()
    record = _write_job(root, 902, JobStatus.QUEUED)
    (root / record.job_id / "request.json").unlink()

    listed = {item.job_id for item in store.list_records()}

    assert len(listed) == JOB_COUNT
    assert mismatched.name not in listed
    assert empty.name not in listed
    assert record.job_id not in listed


def test_load_metadata_rejects_missing_request_and_job_id_mismatch(store):
    root = store._root
    record = _write_job(root, 903, JobStatus.QUEUED)
    (root / record.job_id / "request.json").unlink()
    with pytest.raises(FileNotFoundError):
        store.load_metadata(record.job_id)

    other = str(uuid.UUID(int=5000, version=4))
    (root / other).mkdir()
    for name in ("job.json", "request.json"):
        (root / other / name).write_text(
            (root / _first_job_id(store) / name).read_text(encoding="utf-8"),
            encoding="utf-8",
        )
    with pytest.raises(ValueError):
        store.load_metadata(other)
