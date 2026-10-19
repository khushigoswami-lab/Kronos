import json
import os
import sys
import threading
import uuid
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from flask import Flask


PPT_SERVICE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from ppt_jobs.manager import QueueFull, StoragePressure, Submission  # noqa: E402
from ppt_jobs.models import JobRecord, JobStatus, JobWarning  # noqa: E402
from ppt_jobs.routes import create_jobs_blueprint  # noqa: E402


NOW = datetime(2026, 8, 26, 8, 30, tzinfo=timezone.utc)
JOB_ID = "11111111-1111-4111-8111-111111111111"


def test_stats_cards_warning_survives_worker_and_http_status(tmp_path):
    from full_generation import GenerationResult
    from ppt_jobs.manager import PptJobManager
    from ppt_jobs.models import JobRequest
    from ppt_jobs.store import JobStore
    from pptx import Presentation

    counts = {"code": "STATS_CARDS_PRESENT", "slideCount": 1, "cardCount": 2}
    champion = {"code": "CHAMPION_PAGE_CAP_EXCEEDED", "slideKey": "champions",
                "configuredCap": 1, "requiredPages": 2}
    omitted = {"slide_key": "bad", "label": "Test", "reason": "Missing layout."}
    def render(payload, output_path):
        prs = Presentation()
        prs.slides.add_slide(prs.slide_layouts[6])
        prs.save(output_path)
        return GenerationResult(1, ["good"], [omitted])

    store = JobStore(tmp_path / "jobs")
    record, _ = store.create_or_get(JobRequest("d" * 64, "chapter", "deck.zip",
                                              {"warnings": [counts, champion]}, []))
    manager = PptJobManager(store, tmp_path / "downloads", renderer=render,
                            allowed_attachment_roots=[], min_free_bytes=0)
    manager._run_job(record.job_id)
    assert store.load(record.job_id).status is JobStatus.READY
    resumed = PptJobManager(JobStore(tmp_path / "jobs"), tmp_path / "downloads",
                            allowed_attachment_roots=[], min_free_bytes=0)
    app = Flask(__name__)
    app.register_blueprint(create_jobs_blueprint(resumed))
    with app.test_client() as client:
        response = client.get(f"/jobs/{record.job_id}")
        assert response.status_code == 200
        assert response.json["warnings"] == [counts, champion, {
            "code": "SLIDE_OMITTED", "slideKey": "bad", "label": "Test", "reason": "Missing layout.",
        }]


def valid_request(fingerprint="a" * 64):
    return {
        "fingerprint": fingerprint,
        "chapter_id": "chapter-1",
        "download_filename": "weekly-meeting.zip",
        "payload": {"slides": {}, "enabled": {}},
        "attachments": [],
        "contract_version": 1,
    }


def make_record(tmp_path, *, status=JobStatus.QUEUED, filename="weekly-meeting.zip"):
    artifact = tmp_path / f"{JOB_ID}.zip"
    artifact.write_bytes(b"0123456789")
    return JobRecord(
        job_id=JOB_ID,
        fingerprint="a" * 64,
        chapter_id="chapter-1",
        download_filename=filename,
        status=status,
        phase=status.value.lower(),
        created_at=NOW,
        started_at=NOW + timedelta(seconds=1) if status is not JobStatus.QUEUED else None,
        completed_at=NOW + timedelta(seconds=2) if status in {JobStatus.READY, JobStatus.FAILED} else None,
        expires_at=NOW + timedelta(days=1) if status is JobStatus.READY else None,
        slides_count=4 if status is JobStatus.READY else None,
        slide_keys=["welcome", None] if status is JobStatus.READY else [],
        artifact_path=str(artifact) if status is JobStatus.READY else None,
        artifact_size=10 if status is JobStatus.READY else None,
        etag="e" * 64 if status is JobStatus.READY else None,
        error_code="RENDER_FAILED" if status is JobStatus.FAILED else None,
        error_message="Presentation generation failed." if status is JobStatus.FAILED else None,
        diagnostic_id="22222222-2222-4222-8222-222222222222" if status is JobStatus.FAILED else None,
    )


class FakeManager:
    def __init__(self, record, root):
        self.record = record
        self.root = root
        self.submissions = []
        self.acquire_count = 0
        self.release_count = 0
        self.admission_error = None

    def submit(self, request):
        if self.admission_error:
            raise self.admission_error
        deduplicated = bool(self.submissions)
        self.submissions.append(request)
        return Submission(self.record, deduplicated)

    def get(self, job_id):
        if job_id != self.record.job_id:
            raise FileNotFoundError(job_id)
        return self.record

    def queue_position(self, job_id):
        return 1 if job_id == self.record.job_id and self.record.status is JobStatus.QUEUED else None

    def acquire_download(self, job_id):
        record = self.get(job_id)
        if record.status is not JobStatus.READY:
            raise ValueError("job artifact is not ready")
        self.acquire_count += 1
        return record

    def release_download(self, job_id):
        assert job_id == self.record.job_id
        self.release_count += 1

    def health(self):
        return {"workerAlive": True, "queueDepth": 1}


@pytest.fixture
def app_and_manager(tmp_path):
    manager = FakeManager(make_record(tmp_path), tmp_path)
    app = Flask(__name__)
    app.register_blueprint(create_jobs_blueprint(manager))
    return app, manager


@pytest.fixture
def client(app_and_manager):
    return app_and_manager[0].test_client()


def test_submit_returns_202_and_deduplication_flag(client, app_and_manager):
    manager = app_and_manager[1]
    first = client.post("/jobs", json=valid_request())
    second = client.post("/jobs", json=valid_request())

    assert first.status_code == 202
    assert first.json["deduplicated"] is False
    assert second.status_code == 202
    assert second.json["jobId"] == first.json["jobId"]
    assert second.json["deduplicated"] is True
    assert manager.submissions[0].chapter_id == "chapter-1"


@pytest.mark.parametrize(
    "body",
    [
        None,
        {},
        {**valid_request(), "unexpected": True},
        {**valid_request(), "fingerprint": "A" * 64},
        {**valid_request(), "download_filename": "meeting.pptx"},
        {**valid_request(), "attachments": [{"member_name": "../secret.pptx", "source_path": "/secret", "size": 1, "mtime_ns": 1}]},
    ],
)
def test_submit_rejects_malformed_or_non_exact_job_request(client, app_and_manager, body):
    if body is None:
        response = client.post("/jobs", data="{", content_type="application/json")
    else:
        response = client.post("/jobs", json=body)

    assert response.status_code == 400
    assert set(response.json) == {"error"}
    assert app_and_manager[1].submissions == []


@pytest.mark.parametrize(
    ("error", "status", "retry_after"),
    [(QueueFull(7), 429, "7"), (StoragePressure(), 507, None)],
)
def test_submit_maps_admission_errors(client, app_and_manager, error, status, retry_after):
    app_and_manager[1].admission_error = error
    response = client.post("/jobs", json=valid_request())

    assert response.status_code == status
    assert response.headers.get("Retry-After") == retry_after
    assert set(response.json) == {"error"}


def test_status_returns_public_fields_without_private_job_evidence(client, app_and_manager):
    manager = app_and_manager[1]
    manager.record = replace(
        manager.record,
        status=JobStatus.FAILED,
        phase="failed",
        completed_at=NOW + timedelta(seconds=2),
        error_code="RENDER_FAILED",
        error_message="Presentation generation failed.",
        diagnostic_id="22222222-2222-4222-8222-222222222222",
    )
    response = client.get(f"/jobs/{JOB_ID}")

    assert response.status_code == 200
    assert response.json == {
        "jobId": JOB_ID,
        "status": "FAILED",
        "phase": "failed",
        "chapterId": "chapter-1",
        "queuePosition": None,
        "slidesCount": None,
        "slideKeys": [],
        "filename": None,
        "artifactSize": None,
        "etag": None,
        "createdAt": "2026-08-26T08:30:00+00:00",
        "startedAt": None,
        "completedAt": "2026-08-26T08:30:02+00:00",
        "expiresAt": None,
        "warnings": [],
        "error": {
            "code": "RENDER_FAILED",
            "message": "Presentation generation failed.",
            "diagnosticId": "22222222-2222-4222-8222-222222222222",
        },
    }
    serialized = json.dumps(response.json)
    assert "payload" not in serialized
    assert "artifact_path" not in serialized
    assert "traceback" not in serialized
    assert "a" * 64 not in serialized


def test_status_exposes_durable_typed_warnings(client, app_and_manager):
    manager = app_and_manager[1]
    manager.record = replace(
        manager.record,
        warnings=[
            JobWarning(
                code="CHAMPION_PAGE_CAP_EXCEEDED",
                slide_key="slide_37_champions",
                configured_cap=1,
                required_pages=2,
            )
        ],
    )

    response = client.get(f"/jobs/{JOB_ID}")

    assert response.status_code == 200
    assert response.json["warnings"] == [{
        "code": "CHAMPION_PAGE_CAP_EXCEEDED",
        "slideKey": "slide_37_champions",
        "configuredCap": 1,
        "requiredPages": 2,
    }]


def test_unknown_and_expired_statuses_map_to_404_and_410(client, app_and_manager):
    unknown = client.get(f"/jobs/{uuid.uuid4()}")
    app_and_manager[1].record = replace(
        app_and_manager[1].record,
        status=JobStatus.EXPIRED,
        phase="expired",
    )
    expired = client.get(f"/jobs/{JOB_ID}")

    assert unknown.status_code == 404
    assert expired.status_code == 410


def test_not_ready_download_returns_409_without_acquiring(client, app_and_manager):
    response = client.get(f"/jobs/{JOB_ID}/download")

    assert response.status_code == 409
    assert app_and_manager[1].acquire_count == 0
    assert app_and_manager[1].release_count == 0


@pytest.mark.parametrize(
    ("range_header", "expected_status", "expected_body", "content_range"),
    [
        (None, 200, b"0123456789", None),
        ("bytes=2-5", 206, b"2345", "bytes 2-5/10"),
        ("bytes=6-", 206, b"6789", "bytes 6-9/10"),
        ("bytes=-3", 206, b"789", "bytes 7-9/10"),
    ],
)
def test_ready_download_supports_complete_open_and_suffix_ranges(
    app_and_manager, range_header, expected_status, expected_body, content_range
):
    app, manager = app_and_manager
    manager.record = make_record(manager.root, status=JobStatus.READY)
    headers = {"Range": range_header} if range_header else {}

    response = app.test_client().get(f"/jobs/{JOB_ID}/download", headers=headers, buffered=False)
    assert response.status_code == expected_status
    assert response.get_data() == expected_body
    assert response.headers.get("Content-Range") == content_range
    assert response.headers["Content-Length"] == str(len(expected_body))
    assert response.headers["Accept-Ranges"] == "bytes"
    assert response.headers["ETag"] == f'"{"e" * 64}"'
    assert response.headers["Content-Type"] == "application/zip"
    assert response.headers["Cache-Control"] == "private, no-store"
    assert response.headers["Content-Disposition"] == 'attachment; filename=weekly-meeting.zip'
    assert manager.acquire_count == 1
    assert manager.release_count == 0

    response.close()
    response.close()
    assert manager.release_count == 1


def test_ready_download_honors_if_range(app_and_manager):
    app, manager = app_and_manager
    manager.record = make_record(manager.root, status=JobStatus.READY)

    matched = app.test_client().get(
        f"/jobs/{JOB_ID}/download",
        headers={"Range": "bytes=2-5", "If-Range": f'"{"e" * 64}"'},
    )
    mismatched = app.test_client().get(
        f"/jobs/{JOB_ID}/download",
        headers={"Range": "bytes=2-5", "If-Range": '"different"'},
    )

    assert matched.status_code == 206
    assert matched.data == b"2345"
    assert matched.headers["Content-Range"] == "bytes 2-5/10"
    assert mismatched.status_code == 200
    assert mismatched.data == b"0123456789"
    assert "Content-Range" not in mismatched.headers


def test_unsatisfiable_range_returns_416_and_releases_before_response(app_and_manager):
    app, manager = app_and_manager
    manager.record = make_record(manager.root, status=JobStatus.READY)
    response = app.test_client().get(
        f"/jobs/{JOB_ID}/download", headers={"Range": "bytes=20-30"}
    )

    assert response.status_code == 416
    assert response.headers["Content-Range"] == "bytes */10"
    assert response.headers["Content-Length"] == "0"
    assert response.headers["Accept-Ranges"] == "bytes"
    assert response.headers["ETag"] == f'"{"e" * 64}"'
    assert response.headers["Cache-Control"] == "private, no-store"
    assert manager.acquire_count == 1
    assert manager.release_count == 1


def test_download_sanitizes_content_disposition_filename(app_and_manager):
    app, manager = app_and_manager
    manager.record = make_record(
        manager.root,
        status=JobStatus.READY,
        filename='../../customer "secret".zip',
    )
    response = app.test_client().get(f"/jobs/{JOB_ID}/download")

    assert response.headers["Content-Disposition"] == "attachment; filename=customer_secret.zip"


def test_pre_response_file_error_releases_and_returns_no_path_or_traceback(app_and_manager, caplog):
    app, manager = app_and_manager
    manager.record = make_record(manager.root, status=JobStatus.READY)
    secret_path = Path(manager.record.artifact_path)
    secret_path.unlink()
    caplog.set_level("ERROR")

    response = app.test_client().get(f"/jobs/{JOB_ID}/download")

    assert response.status_code == 500
    assert response.json == {"error": "PPT artifact could not be served"}
    assert manager.acquire_count == 1
    assert manager.release_count == 1
    assert str(secret_path) not in caplog.text
    assert "traceback" not in response.get_data(as_text=True).lower()


def test_health_keeps_ok_and_adds_injected_manager_details(app_and_manager):
    import app as app_module

    manager = app_and_manager[1]
    previous = app_module.app.extensions.get("ppt_job_manager")
    app_module.app.extensions["ppt_job_manager"] = manager
    try:
        response = app_module.app.test_client().get("/health")
    finally:
        if previous is None:
            app_module.app.extensions.pop("ppt_job_manager", None)
        else:
            app_module.app.extensions["ppt_job_manager"] = previous

    assert response.json == {
        "status": "ok",
        "pptJobs": {"workerAlive": True, "queueDepth": 1},
    }


def test_job_configuration_is_explicit_validated_and_builds_an_unstarted_manager(tmp_path):
    import app as app_module

    env = {
        "PPT_JOB_ROOT": str(tmp_path / "jobs"),
        "PPT_JOB_WORK_ROOT": str(tmp_path / "work"),
        "PPT_JOB_DOWNLOAD_ROOT": str(tmp_path / "downloads"),
        "PPT_JOB_ALLOWED_ATTACHMENT_ROOTS": ",".join(
            [str(tmp_path / "uploads"), str(tmp_path / "members")]
        ),
        "PPT_JOB_QUEUE_LIMIT": "3",
        "PPT_JOB_RETENTION_SECONDS": "86400",
        "PPT_JOB_MAX_READY": "10",
        "PPT_JOB_MAX_BYTES": "5368709120",
        "PPT_JOB_MIN_FREE_BYTES": "16106127360",
        "PPT_JOB_CLEANUP_INTERVAL_SECONDS": "3600",
    }

    config = app_module.load_ppt_job_config(env)
    manager = app_module.build_ppt_job_manager(config)

    assert manager.store._root == tmp_path / "jobs"
    assert manager.work_dir == tmp_path / "work"
    assert manager.downloads_dir == tmp_path / "downloads"
    assert manager.allowed_attachment_roots == (tmp_path / "uploads", tmp_path / "members")
    assert manager.queue_limit == 3
    assert manager.max_age_seconds == 86400
    assert manager.ready_ttl_seconds == 86400
    assert manager.max_ready == 10
    assert manager.max_bytes == 5368709120
    assert manager.min_free_bytes == 16106127360
    assert manager.cleanup_interval_seconds == 3600
    assert manager.health()["workerAlive"] is False


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("PPT_JOB_ROOT", "relative/jobs"),
        ("PPT_JOB_ALLOWED_ATTACHMENT_ROOTS", ""),
        ("PPT_JOB_QUEUE_LIMIT", "-1"),
        ("PPT_JOB_RETENTION_SECONDS", "0"),
        ("PPT_JOB_MAX_BYTES", "not-an-integer"),
    ],
)
def test_job_configuration_rejects_unsafe_or_invalid_values(tmp_path, name, value):
    import app as app_module

    env = {
        "PPT_JOB_ROOT": str(tmp_path / "jobs"),
        "PPT_JOB_WORK_ROOT": str(tmp_path / "work"),
        "PPT_JOB_DOWNLOAD_ROOT": str(tmp_path / "downloads"),
        "PPT_JOB_ALLOWED_ATTACHMENT_ROOTS": str(tmp_path / "uploads"),
        "PPT_JOB_QUEUE_LIMIT": "3",
        "PPT_JOB_RETENTION_SECONDS": "86400",
        "PPT_JOB_MAX_READY": "10",
        "PPT_JOB_MAX_BYTES": "5368709120",
        "PPT_JOB_MIN_FREE_BYTES": "16106127360",
        "PPT_JOB_CLEANUP_INTERVAL_SECONDS": "3600",
    }
    env[name] = value

    with pytest.raises(ValueError):
        app_module.load_ppt_job_config(env)


def test_importing_app_does_not_start_a_ppt_worker():
    import app  # noqa: F401

    assert all(thread.name != "ppt-job-worker" for thread in threading.enumerate())
