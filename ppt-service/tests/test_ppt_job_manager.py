"""Behavioral tests for the durable single-worker PPT job manager."""

import errno
import hashlib
import json
import os
import sys
import threading
import uuid
from collections import namedtuple
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from full_generation import GenerationResult  # noqa: E402
from ppt_jobs.bundle import ArtifactTooLargeError, PublishedArtifact  # noqa: E402
from ppt_jobs.manager import PptJobManager, QueueFull, StoragePressure  # noqa: E402
from ppt_jobs.models import JobRequest, JobStatus  # noqa: E402
from ppt_jobs.retention import RetentionResult  # noqa: E402
from ppt_jobs.store import JobStore  # noqa: E402


FIXED_NOW = datetime(2026, 8, 26, 12, 0, tzinfo=timezone.utc)


class ObservedJobStore(JobStore):
    """Real disk store with a condition used only to await persisted states."""

    def __init__(self, root, clock=lambda: FIXED_NOW):
        super().__init__(root, clock=clock)
        self.changed = threading.Condition()
        self.history = []

    def save(self, record):
        super().save(record)
        self.history.append(type(record).from_dict(record.to_dict()))
        with self.changed:
            self.changed.notify_all()

    def wait_for_terminal(self, job_ids, timeout=3):
        terminal = {JobStatus.READY, JobStatus.FAILED, JobStatus.EXPIRED}
        with self.changed:
            assert self.changed.wait_for(
                lambda: all(self.load(job_id).status in terminal for job_id in job_ids),
                timeout=timeout,
            )


class FailureOrderStore(ObservedJobStore):
    """Record owned outputs present immediately before FAILED is persisted."""

    def __init__(self, root, downloads, work_dir):
        super().__init__(root)
        self.downloads = downloads
        self.work_dir = work_dir
        self.outputs_present_when_failed_saved = []

    def save(self, record):
        if record.status is JobStatus.FAILED:
            owned_paths = (
                self.work_dir / f"{record.job_id}.pptx",
                self.downloads / f"{record.job_id}.zip.tmp",
                self.downloads / f"{record.job_id}.zip",
            )
            self.outputs_present_when_failed_saved.append(
                [path.name for path in owned_paths if path.exists()]
            )
        super().save(record)


class RenderProbe:
    def __init__(self):
        self.call_count = 0
        self.maximum_simultaneous = 0
        self.started_job_ids = []
        self._active = 0
        self._lock = threading.Lock()

    def __call__(self, payload, output_path):
        with self._lock:
            self.call_count += 1
            self._active += 1
            self.maximum_simultaneous = max(self.maximum_simultaneous, self._active)
            self.started_job_ids.append(payload["job_id"])
        Path(output_path).write_bytes(b"pptx")
        with self._lock:
            self._active -= 1
        return GenerationResult(slides_count=1, slide_keys=[payload["job_id"]])


class BlockingRenderProbe(RenderProbe):
    def __init__(self):
        super().__init__()
        self.started = threading.Event()
        self.release = threading.Event()

    def __call__(self, payload, output_path):
        with self._lock:
            self.call_count += 1
            self._active += 1
            self.maximum_simultaneous = max(self.maximum_simultaneous, self._active)
            self.started_job_ids.append(payload["job_id"])
        self.started.set()
        assert self.release.wait(timeout=3)
        Path(output_path).write_bytes(b"pptx")
        with self._lock:
            self._active -= 1
        return GenerationResult(slides_count=1, slide_keys=[payload["job_id"]])


class FakeClock:
    def __init__(self, now=FIXED_NOW):
        self.now = now

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += timedelta(seconds=seconds)


def make_request(fingerprint, download_filename="meeting.zip"):
    return JobRequest(
        fingerprint=fingerprint,
        chapter_id="chapter-1",
        download_filename=download_filename,
        payload={"job_id": fingerprint[0]},
        attachments=[],
    )


def make_publisher(downloads):
    def publish(job_id, main_pptx, attachments, downloads_dir, **kwargs):
        artifact = downloads / f"{job_id}.zip"
        artifact.write_bytes(b"zip")
        return PublishedArtifact(path=artifact, size=3, etag="e" * 64)

    return publish


def make_manager(tmp_path, render):
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    store = ObservedJobStore(tmp_path / "jobs")
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        renderer=render,
        bundle_publisher=make_publisher(downloads),
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )
    manager.start()
    return manager, store


def test_identical_concurrent_submissions_render_once(tmp_path):
    """Removing atomic deduplication would admit multiple renders for one fingerprint."""
    render = RenderProbe()
    manager, store = make_manager(tmp_path, render)
    try:
        with ThreadPoolExecutor(max_workers=5) as pool:
            submissions = list(pool.map(lambda _: manager.submit(make_request("a" * 64)), range(5)))

        assert len({item.record.job_id for item in submissions}) == 1
        assert sum(item.deduplicated for item in submissions) == 4
        store.wait_for_terminal([submissions[0].record.job_id])
        assert render.call_count == 1
    finally:
        manager.stop()


def test_resubmit_after_client_timeout_returns_same_job_without_second_render(tmp_path):
    """A browser retry after its submit timed out (AbortSignal) must not render twice.

    The Next.js route can abandon its POST /jobs after 60 s while this service still
    accepts the job. The retry carries the same fingerprint but a different
    per-call, timestamped download filename (the filename is not part of the
    fingerprint), so it must attach to the existing job both while it is still
    running and after it is READY.
    """
    render = BlockingRenderProbe()
    manager, store = make_manager(tmp_path, render)
    try:
        first = manager.submit(
            make_request("a" * 64, "BNI_Kronos_Meeting_2026-10-13_11-19-51.zip")
        )
        assert render.started.wait(timeout=3)
        job_id = first.record.job_id

        # The caller's fetch aborted here: nothing server side is told, the job goes on.
        retry_while_running = manager.submit(
            make_request("a" * 64, "BNI_Kronos_Meeting_2026-10-13_11-21-25.zip")
        )
        assert retry_while_running.deduplicated is True
        assert retry_while_running.record.job_id == job_id

        render.release.set()
        store.wait_for_terminal([job_id])
        retry_when_ready = manager.submit(
            make_request("a" * 64, "BNI_Kronos_Meeting_2026-10-13_11-23-02.zip")
        )

        assert retry_when_ready.deduplicated is True
        assert retry_when_ready.record.job_id == job_id
        assert retry_when_ready.record.status is JobStatus.READY
        assert render.call_count == 1
        assert render.started_job_ids == ["a"]
        assert len([path for path in (tmp_path / "jobs").iterdir() if path.is_dir()]) == 1
    finally:
        render.release.set()
        manager.stop()


def test_status_get_uses_job_metadata_and_reflects_persisted_state(tmp_path):
    """get() answers from job.json: it survives an unreadable request.json."""
    render = RenderProbe()
    manager, store = make_manager(tmp_path, render)
    try:
        submission = manager.submit(make_request("a" * 64))
        store.wait_for_terminal([submission.record.job_id])
        (tmp_path / "jobs" / submission.record.job_id / "request.json").write_text(
            "{not json", encoding="utf-8"
        )

        record = manager.get(submission.record.job_id)

        assert record.status is JobStatus.READY
        assert record.fingerprint == "a" * 64
    finally:
        manager.stop()


def test_distinct_jobs_never_overlap_and_preserve_fifo(tmp_path):
    """Adding another worker or a LIFO queue would overlap or reorder distinct renders."""
    render = RenderProbe()
    manager, store = make_manager(tmp_path, render)
    try:
        submissions = [manager.submit(make_request(char * 64)) for char in "abc"]
        ids = [submission.record.job_id for submission in submissions]
        store.wait_for_terminal(ids)

        assert render.maximum_simultaneous == 1
        assert render.started_job_ids == list("abc")
    finally:
        manager.stop()


def test_queue_limit_counts_distinct_queued_jobs_but_deduplicates_first(tmp_path):
    """Moving capacity checks before deduplication would reject reusable work."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    store = ObservedJobStore(tmp_path / "jobs")
    render = BlockingRenderProbe()
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        queue_limit=1,
        renderer=render,
        bundle_publisher=make_publisher(downloads),
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )
    manager.start()
    try:
        running = manager.submit(make_request("a" * 64))
        assert render.started.wait(timeout=3)
        queued = manager.submit(make_request("b" * 64))

        assert manager.submit(make_request("a" * 64)).record.job_id == running.record.job_id
        assert manager.submit(make_request("b" * 64)).record.job_id == queued.record.job_id
        with pytest.raises(QueueFull) as rejected:
            manager.submit(make_request("c" * 64))
        assert rejected.value.retry_after_seconds == 5
    finally:
        render.release.set()
        manager.stop()


def test_storage_pressure_is_checked_only_after_deduplication_and_cleanup(tmp_path):
    """A reusable job remains available when retention cannot restore capacity."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    store = ObservedJobStore(tmp_path / "jobs")
    existing, _ = store.create_or_get(make_request("a" * 64))
    cleanup_calls = []

    def unavailable(*args, **kwargs):
        cleanup_calls.append(kwargs["downloads_dir"])
        return RetentionResult([], 0, False)

    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        retention_policy=unavailable,
        clock=lambda: FIXED_NOW,
    )

    duplicate = manager.submit(make_request("a" * 64))
    assert duplicate.record.job_id == existing.job_id
    assert duplicate.deduplicated is True
    assert cleanup_calls == []
    with pytest.raises(StoragePressure):
        manager.submit(make_request("b" * 64))
    assert cleanup_calls == [downloads]


def test_success_persists_running_packaging_and_ready_metadata(tmp_path):
    """Skipping an intermediate save would lose durable phase or slide evidence."""
    render = RenderProbe()
    manager, store = make_manager(tmp_path, render)
    try:
        submission = manager.submit(make_request("a" * 64))
        store.wait_for_terminal([submission.record.job_id])

        transitions = [item for item in store.history if item.job_id == submission.record.job_id]
        assert [(item.status, item.phase) for item in transitions] == [
            (JobStatus.RUNNING, "rendering"),
            (JobStatus.RUNNING, "packaging"),
            (JobStatus.READY, "ready"),
        ]
        assert transitions[0].attempt == 1
        assert transitions[0].started_at == FIXED_NOW
        assert transitions[1].slides_count == 1
        assert transitions[1].slide_keys == ["a"]
        assert transitions[2].artifact_size == 3
        assert transitions[2].etag == "e" * 64
        assert transitions[2].completed_at == FIXED_NOW
        assert transitions[2].expires_at == FIXED_NOW + timedelta(hours=24)
    finally:
        manager.stop()


def test_renderer_failure_is_sanitized_and_removes_intermediate(tmp_path):
    """A renderer exception cannot leak diagnostics to clients or leave a PPTX behind."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    work_dir = tmp_path / "work"
    store = FailureOrderStore(tmp_path / "jobs", downloads, work_dir)

    def fail(payload, output_path):
        Path(output_path).write_bytes(b"partial")
        raise ValueError("TOP-SECRET renderer diagnostic")

    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        renderer=fail,
        bundle_publisher=make_publisher(downloads),
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
        work_dir=work_dir,
    )
    manager.start()
    try:
        job_id = manager.submit(make_request("a" * 64)).record.job_id
        store.wait_for_terminal([job_id])
        failed = store.load(job_id)

        assert failed.status is JobStatus.FAILED
        assert failed.error_code == "RENDER_FAILED"
        assert failed.error_message == "Presentation generation failed."
        assert "TOP-SECRET" not in failed.error_message
        assert str(uuid.UUID(failed.diagnostic_id)) == failed.diagnostic_id
        assert store.outputs_present_when_failed_saved == [[]]
        assert not (manager.work_dir / f"{job_id}.pptx").exists()
    finally:
        manager.stop()


def test_ready_persistence_failure_removes_published_zip_and_intermediate(tmp_path):
    """A ZIP cannot remain orphaned when the authoritative READY write fails."""

    class FailReadyOnceStore(FailureOrderStore):
        def __init__(self, root, downloads, work_dir):
            super().__init__(root, downloads, work_dir)
            self.failed_ready_save = False

        def save(self, record):
            if record.status is JobStatus.READY and not self.failed_ready_save:
                self.failed_ready_save = True
                raise OSError("job metadata write failed")
            super().save(record)

    downloads = tmp_path / "downloads"
    downloads.mkdir()
    work_dir = tmp_path / "work"
    store = FailReadyOnceStore(tmp_path / "jobs", downloads, work_dir)
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        renderer=RenderProbe(),
        bundle_publisher=make_publisher(downloads),
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
        work_dir=work_dir,
    )
    manager.start()
    try:
        job_id = manager.submit(make_request("a" * 64)).record.job_id
        store.wait_for_terminal([job_id])

        assert store.load(job_id).status is JobStatus.FAILED
        assert store.outputs_present_when_failed_saved == [[]]
        assert not (downloads / f"{job_id}.zip").exists()
        assert not (manager.work_dir / f"{job_id}.pptx").exists()
    finally:
        manager.stop()


@pytest.mark.parametrize(
    ("failure", "expected_code"),
    [
        (ArtifactTooLargeError("too large"), "ARTIFACT_TOO_LARGE"),
        (OSError(errno.ENOSPC, "disk full"), "STORAGE_PRESSURE"),
    ],
)
def test_packaging_storage_failures_have_stable_codes_and_no_outputs(tmp_path, failure, expected_code):
    """Storage failures must not become generic client errors or retain owned outputs."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    store = ObservedJobStore(tmp_path / "jobs")

    def fail_publish(job_id, *args, **kwargs):
        (downloads / f"{job_id}.zip.tmp").write_bytes(b"partial")
        raise failure

    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        renderer=RenderProbe(),
        bundle_publisher=fail_publish,
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )
    manager.start()
    try:
        job_id = manager.submit(make_request("a" * 64)).record.job_id
        store.wait_for_terminal([job_id])
        failed = store.load(job_id)

        assert failed.error_code == expected_code
        assert failed.artifact_path is None
        assert not (downloads / f"{job_id}.zip.tmp").exists()
        assert not (downloads / f"{job_id}.zip").exists()
        assert not (manager.work_dir / f"{job_id}.pptx").exists()
    finally:
        manager.stop()


def test_startup_recovers_fifo_and_fails_a_second_interruption(tmp_path):
    """Restart cannot reorder queued jobs or loop a twice-interrupted render forever."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    store = ObservedJobStore(tmp_path / "jobs")
    records = {}
    for char, age in [("a", 3), ("b", 5), ("c", 4), ("d", 2)]:
        record, _ = store.create_or_get(make_request(char * 64))
        record.created_at = FIXED_NOW - timedelta(minutes=age)
        records[char] = record
    records["c"].status = JobStatus.RUNNING
    records["c"].phase = "rendering"
    records["c"].attempt = 1
    records["c"].started_at = FIXED_NOW - timedelta(minutes=3)
    records["d"].status = JobStatus.RUNNING
    records["d"].phase = "packaging"
    records["d"].attempt = 2
    records["d"].started_at = FIXED_NOW - timedelta(minutes=1)
    interrupted_output = downloads / f"{records['d'].job_id}.zip"
    interrupted_output.write_bytes(b"published-before-crash")
    for record in records.values():
        store.save(record)

    render = RenderProbe()
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        renderer=render,
        bundle_publisher=make_publisher(downloads),
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )
    manager.start()
    try:
        store.wait_for_terminal([record.job_id for record in records.values()])

        assert render.started_job_ids == ["b", "c", "a"]
        assert store.load(records["c"].job_id).attempt == 2
        failed = store.load(records["d"].job_id)
        assert failed.status is JobStatus.FAILED
        assert failed.error_code == "INTERRUPTED_TWICE"
        assert failed.error_message == "Presentation generation was interrupted twice."
        assert str(uuid.UUID(failed.diagnostic_id)) == failed.diagnostic_id
        assert not interrupted_output.exists()
    finally:
        manager.stop()


def test_recovered_retry_clears_stale_result_evidence_before_render(tmp_path):
    """A restarted attempt cannot expose slides or artifact metadata from its interrupted run."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    store = ObservedJobStore(tmp_path / "jobs")
    record, _ = store.create_or_get(make_request("a" * 64))
    record.status = JobStatus.RUNNING
    record.phase = "packaging"
    record.attempt = 1
    record.started_at = FIXED_NOW - timedelta(minutes=5)
    record.slides_count = 7
    record.slide_keys = ["stale-slide"]
    record.artifact_path = str(downloads / f"{record.job_id}.zip")
    record.artifact_size = 99
    record.etag = "f" * 64
    store.save(record)
    history_start = len(store.history)
    render = BlockingRenderProbe()
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        renderer=render,
        bundle_publisher=make_publisher(downloads),
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )

    manager.start()
    try:
        assert render.started.wait(timeout=3)
        retry_history = store.history[history_start:]
        recovered = next(item for item in retry_history if item.status is JobStatus.QUEUED)
        running = store.load(record.job_id)
        for item in (recovered, running):
            assert item.slides_count is None
            assert item.slide_keys == []
            assert item.artifact_path is None
            assert item.artifact_size is None
            assert item.etag is None
    finally:
        render.release.set()
        manager.stop()


def test_startup_validates_ready_artifacts_and_removes_owned_temps(tmp_path):
    """A missing/corrupt ZIP cannot remain READY after restart, while a valid ZIP survives."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    work = tmp_path / "work"
    work.mkdir()
    store = ObservedJobStore(tmp_path / "jobs")
    valid, _ = store.create_or_get(make_request("a" * 64))
    missing, _ = store.create_or_get(make_request("b" * 64))
    artifact = downloads / f"{valid.job_id}.zip"
    with ZipFile(artifact, "w", compression=ZIP_STORED) as archive:
        archive.writestr("main.pptx", b"pptx")
    valid.status = JobStatus.READY
    valid.phase = "ready"
    valid.completed_at = FIXED_NOW
    valid.expires_at = FIXED_NOW + timedelta(hours=24)
    valid.artifact_path = str(artifact)
    valid.artifact_size = artifact.stat().st_size
    valid.etag = hashlib.sha256(artifact.read_bytes()).hexdigest()
    missing.status = JobStatus.READY
    missing.phase = "ready"
    missing.completed_at = FIXED_NOW
    missing.expires_at = FIXED_NOW + timedelta(hours=24)
    missing.artifact_path = str(downloads / f"{missing.job_id}.zip")
    missing.artifact_size = 100
    missing.etag = "f" * 64
    Path(missing.artifact_path).write_bytes(b"not-a-zip")
    store.save(valid)
    store.save(missing)
    (downloads / "orphan.zip.tmp").write_bytes(b"partial")
    (work / "orphan.pptx").write_bytes(b"partial")
    (work / "keep.txt").write_text("unowned", encoding="utf-8")

    manager = PptJobManager(
        store,
        downloads,
        work_dir=work,
        allowed_attachment_roots=[],
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )
    manager.start()
    try:
        assert store.load(valid.job_id).status is JobStatus.READY
        failed = store.load(missing.job_id)
        assert failed.status is JobStatus.FAILED
        assert failed.error_code == "ARTIFACT_INVALID"
        assert not Path(missing.artifact_path).exists()
        assert not (downloads / "orphan.zip.tmp").exists()
        assert not (work / "orphan.pptx").exists()
        assert (work / "keep.txt").exists()
    finally:
        manager.stop()


def test_active_download_counter_protects_until_final_release(tmp_path):
    """Nested downloads must keep an old artifact protected until every response releases it."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    store = ObservedJobStore(tmp_path / "jobs")
    record, _ = store.create_or_get(make_request("a" * 64))
    artifact = downloads / f"{record.job_id}.zip"
    artifact.write_bytes(b"zip")
    record.status = JobStatus.READY
    record.phase = "ready"
    record.completed_at = FIXED_NOW - timedelta(hours=25)
    record.expires_at = FIXED_NOW - timedelta(hours=1)
    record.artifact_path = str(artifact)
    record.artifact_size = 3
    record.etag = "e" * 64
    store.save(record)
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )

    assert manager.acquire_download(record.job_id).job_id == record.job_id
    manager.acquire_download(record.job_id)
    manager.run_cleanup(force=True)
    assert artifact.exists()
    manager.release_download(record.job_id)
    manager.run_cleanup(force=True)
    assert artifact.exists()
    manager.release_download(record.job_id)
    manager.run_cleanup(force=True)
    assert store.load(record.job_id).status is JobStatus.EXPIRED
    assert not artifact.exists()


def test_cleanup_save_failure_uses_tombstone_until_persistence_recovers(tmp_path):
    """Deleted ZIP metadata cannot remain publicly READY when EXPIRED persistence fails."""

    class FailExpiredSavesStore(ObservedJobStore):
        def __init__(self, root):
            super().__init__(root)
            self.expired_failures_remaining = 2

        def save(self, record):
            if record.status is JobStatus.EXPIRED and self.expired_failures_remaining:
                self.expired_failures_remaining -= 1
                raise OSError("SECRET-SOURCE-PATH expired metadata failure")
            super().save(record)

    downloads = tmp_path / "downloads"
    downloads.mkdir()
    store = FailExpiredSavesStore(tmp_path / "jobs")
    record, _ = store.create_or_get(make_request("a" * 64))
    artifact = downloads / f"{record.job_id}.zip"
    artifact.write_bytes(b"zip")
    record.status = JobStatus.READY
    record.phase = "ready"
    record.completed_at = FIXED_NOW - timedelta(hours=25)
    record.expires_at = FIXED_NOW - timedelta(hours=1)
    record.artifact_path = str(artifact)
    record.artifact_size = 3
    record.etag = "e" * 64
    store.save(record)
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )

    manager.acquire_download(record.job_id)
    manager.run_cleanup(force=True)
    assert manager.health()["readyArtifacts"] == 1
    manager.release_download(record.job_id)
    manager.run_cleanup(force=True)

    assert not artifact.exists()
    assert manager.get(record.job_id).status is JobStatus.EXPIRED
    failed_cleanup_health = manager.health()
    assert failed_cleanup_health["readyArtifacts"] == 0
    assert failed_cleanup_health["readyBytes"] == 0
    assert failed_cleanup_health["cleanupHealthy"] is False

    replacement = manager.submit(make_request("a" * 64))
    assert replacement.deduplicated is False
    assert replacement.record.job_id != record.job_id
    assert store.load(record.job_id).status is JobStatus.EXPIRED
    assert manager.health()["cleanupHealthy"] is True


def test_cleanup_schedule_health_and_lifecycle_are_deterministic(tmp_path):
    """Cleanup cadence, health counters, and repeated start/stop cannot drift with wall sleeps."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    store = ObservedJobStore(tmp_path / "jobs")
    clock = FakeClock()
    cleanup_times = []

    def retain(*args, **kwargs):
        cleanup_times.append(kwargs["now"])
        return RetentionResult([], 0, True)

    Usage = namedtuple("Usage", "total used free")
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        retention_policy=retain,
        clock=clock,
        disk_usage=lambda _: Usage(1000, 600, 400),
        worker_poll_seconds=60,
    )

    manager.start()
    first_worker = manager._worker
    manager.start()
    try:
        assert manager._worker is first_worker
        assert cleanup_times == [FIXED_NOW]
        assert manager.run_cleanup(force=False) is None
        clock.advance(3599)
        assert manager.run_cleanup(force=False) is None
        clock.advance(1)
        manager.run_cleanup(force=False)
        assert cleanup_times == [FIXED_NOW, FIXED_NOW + timedelta(hours=1)]
        assert manager.health() == {
            "workerAlive": True,
            "runningJob": False,
            "queueDepth": 0,
            "readyArtifacts": 0,
            "readyBytes": 0,
            "freeDiskBytes": 400,
            "lastCleanupAt": (FIXED_NOW + timedelta(hours=1)).isoformat(),
            "cleanupHealthy": True,
        }
    finally:
        manager.stop()
        manager.stop()
    assert first_worker.is_alive() is False


def test_process_allows_only_one_live_worker_owner(tmp_path):
    """Two manager instances in one service process cannot start competing workers."""
    first_downloads = tmp_path / "first-downloads"
    second_downloads = tmp_path / "second-downloads"
    first_downloads.mkdir()
    second_downloads.mkdir()
    first = PptJobManager(
        ObservedJobStore(tmp_path / "first-jobs"),
        first_downloads,
        allowed_attachment_roots=[],
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )
    second = PptJobManager(
        ObservedJobStore(tmp_path / "second-jobs"),
        second_downloads,
        allowed_attachment_roots=[],
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )

    try:
        first.start()
        with pytest.raises(RuntimeError, match="already active"):
            second.start()
    finally:
        first.stop()
        second.stop()
    try:
        second.start()
    finally:
        first.stop()
        second.stop()


def test_queue_position_uses_durable_fifo_records_and_ignores_nonqueued_jobs(tmp_path):
    """Status polling cannot drift with stale in-memory queue entries after recovery."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    store = ObservedJobStore(tmp_path / "jobs")
    later, _ = store.create_or_get(make_request("b" * 64))
    running, _ = store.create_or_get(make_request("c" * 64))
    earlier, _ = store.create_or_get(make_request("a" * 64))
    later.created_at = FIXED_NOW - timedelta(minutes=1)
    running.created_at = FIXED_NOW - timedelta(minutes=3)
    running.status = JobStatus.RUNNING
    running.phase = "rendering"
    earlier.created_at = FIXED_NOW - timedelta(minutes=2)
    for record in (later, running, earlier):
        store.save(record)
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )

    assert manager.queue_position(earlier.job_id) == 1
    assert manager.queue_position(later.job_id) == 2
    assert manager.queue_position(running.job_id) is None
    assert manager.queue_position("99999999-9999-4999-8999-999999999999") is None


def test_pre_dispatch_failure_does_not_stop_later_jobs(tmp_path, monkeypatch):
    """A request-load exception for one item cannot terminate the durable worker loop."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    work_dir = tmp_path / "work"
    store = FailureOrderStore(tmp_path / "jobs", downloads, work_dir)
    render = RenderProbe()
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        renderer=render,
        bundle_publisher=make_publisher(downloads),
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
        work_dir=work_dir,
    )
    failed_id = manager.submit(make_request("a" * 64)).record.job_id
    succeeding_id = manager.submit(make_request("b" * 64)).record.job_id
    (downloads / f"{failed_id}.zip").write_bytes(b"stale")
    original_load_request = manager._load_request

    def fail_one_request(job_id):
        if job_id == failed_id:
            raise RuntimeError("SECRET-SOURCE-PATH request load failed")
        return original_load_request(job_id)

    monkeypatch.setattr(manager, "_load_request", fail_one_request)
    manager.start()
    try:
        store.wait_for_terminal([failed_id, succeeding_id])
        failed = manager.get(failed_id)
        assert failed.status is JobStatus.FAILED
        assert failed.error_code == "WORKER_DISPATCH_FAILED"
        assert "SECRET-SOURCE-PATH" not in failed.error_message
        assert store.outputs_present_when_failed_saved == [[]]
        assert manager.get(succeeding_id).status is JobStatus.READY
        assert manager.health()["workerAlive"] is True
    finally:
        manager.stop()


def test_worker_exit_finalizer_releases_process_owner(tmp_path):
    """A genuinely exited worker cannot permanently block another manager in the process."""
    first_downloads = tmp_path / "first-downloads"
    second_downloads = tmp_path / "second-downloads"
    first_downloads.mkdir()
    second_downloads.mkdir()
    first = PptJobManager(
        ObservedJobStore(tmp_path / "first-jobs"),
        first_downloads,
        allowed_attachment_roots=[],
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
        worker_poll_seconds=60,
    )
    second = PptJobManager(
        ObservedJobStore(tmp_path / "second-jobs"),
        second_downloads,
        allowed_attachment_roots=[],
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )

    try:
        first.start()
        worker = first._worker
        first._stop.set()
        first._queue.put("wake-worker")
        worker.join(timeout=3)
        assert worker.is_alive() is False
        second.start()
        assert second.health()["workerAlive"] is True
    finally:
        first.stop()
        second.stop()


def test_stop_timeout_keeps_owner_until_blocked_worker_exits(tmp_path):
    """A timed-out stop cannot release ownership while renderer code is still running."""
    first_downloads = tmp_path / "first-downloads"
    second_downloads = tmp_path / "second-downloads"
    first_downloads.mkdir()
    second_downloads.mkdir()
    render = BlockingRenderProbe()
    first = PptJobManager(
        ObservedJobStore(tmp_path / "first-jobs"),
        first_downloads,
        allowed_attachment_roots=[],
        renderer=render,
        bundle_publisher=make_publisher(first_downloads),
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )
    second = PptJobManager(
        ObservedJobStore(tmp_path / "second-jobs"),
        second_downloads,
        allowed_attachment_roots=[],
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )

    try:
        first.start()
        first.submit(make_request("a" * 64))
        assert render.started.wait(timeout=3)
        worker = first._worker
        assert first.stop(timeout=0) is False
        with pytest.raises(RuntimeError, match="already active"):
            second.start()
        render.release.set()
        worker.join(timeout=3)
        second.start()
    finally:
        render.release.set()
        try:
            first.stop(timeout=3)
            second.stop(timeout=3)
        except TypeError:
            first.stop()
            second.stop()


def test_failure_diagnostics_redact_exception_text_and_source_path(tmp_path, caplog):
    """Diagnostic logs retain class/frames without raw exception tokens or full source paths."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    store = ObservedJobStore(tmp_path / "jobs")
    secret = "SECRET-SOURCE-PATH-CUSTOMER-42"

    def fail(payload, output_path):
        raise ValueError(f"renderer opened C:/uploads/{secret}/private.pptx")

    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        renderer=fail,
        bundle_publisher=make_publisher(downloads),
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )
    caplog.set_level("ERROR", logger="ppt_jobs.manager")
    manager.start()
    try:
        job_id = manager.submit(make_request("a" * 64)).record.job_id
        store.wait_for_terminal([job_id])
    finally:
        manager.stop()

    combined = caplog.text
    assert secret not in combined
    assert "C:/uploads" not in combined
    diagnostic = next(json.loads(message) for message in caplog.messages if message.startswith("{"))
    assert diagnostic["exceptionClass"] == "ValueError"
    assert diagnostic["phase"] == "rendering"
    assert diagnostic["frames"]


def test_required_pipeline_events_are_json_and_never_include_payload(tmp_path, caplog):
    """Structured job logs cannot regress to payload-bearing free-form lifecycle events."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    store = ObservedJobStore(tmp_path / "jobs")
    render = RenderProbe()
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[],
        renderer=render,
        bundle_publisher=make_publisher(downloads),
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )
    request = JobRequest(
        fingerprint="a" * 64,
        chapter_id="chapter-1",
        download_filename="meeting.zip",
        payload={"job_id": "a", "secret": "TOP-SECRET-PAYLOAD"},
        attachments=[],
    )
    caplog.set_level("INFO", logger="ppt_jobs.manager")
    manager.start()
    try:
        job_id = manager.submit(request).record.job_id
        store.wait_for_terminal([job_id])
    finally:
        manager.stop()

    json_lines = [json.loads(message) for message in caplog.messages if message.startswith("{")]
    events = {line["event"] for line in json_lines}
    assert {"cleanup_finished", "submitted", "render_started", "render_finished", "package_started", "ready"} <= events
    assert all({"jobId", "fingerprintPrefix", "state", "phase"} <= set(line) for line in json_lines)
    assert "TOP-SECRET-PAYLOAD" not in "\n".join(caplog.messages)


@pytest.mark.parametrize("escape_kind", ["traversal", "symlink"])
def test_renderer_rejects_asset_root_escape_before_render(tmp_path, escape_kind):
    """Persisted payload paths cannot escape the server-configured upload roots."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    allowed = tmp_path / "uploads"
    allowed.mkdir()
    outside = tmp_path / "private.png"
    outside.write_bytes(b"private")
    if escape_kind == "traversal":
        escaped_path = allowed / ".." / outside.name
    else:
        escaped_path = allowed / "linked.png"
        try:
            escaped_path.symlink_to(outside)
        except OSError as exc:
            pytest.skip(f"symlinks unavailable: {type(exc).__name__}")

    render = RenderProbe()
    store = ObservedJobStore(tmp_path / "jobs")
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[allowed],
        renderer=render,
        bundle_publisher=make_publisher(downloads),
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )
    request = JobRequest(
        fingerprint="d" * 64,
        chapter_id="chapter-1",
        download_filename="meeting.zip",
        payload={"job_id": "d", "slides": {"member": {"photo": str(escaped_path)}}},
        attachments=[],
    )
    manager.start()
    try:
        job_id = manager.submit(request).record.job_id
        store.wait_for_terminal([job_id])
        record = manager.get(job_id)
    finally:
        manager.stop()

    assert record.status is JobStatus.FAILED
    assert record.error_code == "ASSET_VALIDATION_FAILED"
    assert record.error_message == "Presentation assets are unavailable."
    assert str(outside) not in record.error_message
    assert render.call_count == 0


def test_renderer_validates_all_supported_local_asset_fields_and_preserves_urls(tmp_path):
    """Every renderer-consumed filesystem field is validated and canonicalized."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    allowed = tmp_path / "uploads"
    allowed.mkdir()
    asset = allowed / "asset.bin"
    asset.write_bytes(b"asset")
    captured = []

    def render(payload, output_path):
        captured.append(payload)
        Path(output_path).write_bytes(b"pptx")
        return GenerationResult(slides_count=1, slide_keys=["slide"])

    local = str(allowed / "." / asset.name)
    payload = {
        "slides": {
            "all-assets": {
                "photo": local,
                "image": local,
                "company_logo": local,
                "logo": local,
                "icon_path": local,
                "video_path": "https://cdn.example.test/video.mp4",
                "media_path": local,
                "pptx_path": local,
                "audio_file": local,
                "productServiceVideo": local,
                "productPhotos": [local],
                "sponsor_videos": {"member-1": local},
            }
        }
    }
    store = ObservedJobStore(tmp_path / "jobs")
    manager = PptJobManager(
        store,
        downloads,
        allowed_attachment_roots=[allowed],
        renderer=render,
        bundle_publisher=make_publisher(downloads),
        clock=lambda: FIXED_NOW,
        min_free_bytes=0,
    )
    request = JobRequest(
        fingerprint="e" * 64,
        chapter_id="chapter-1",
        download_filename="meeting.zip",
        payload=payload,
        attachments=[],
    )
    manager.start()
    try:
        job_id = manager.submit(request).record.job_id
        store.wait_for_terminal([job_id])
        record = manager.get(job_id)
    finally:
        manager.stop()

    assert record.status is JobStatus.READY
    assert len(captured) == 1
    values = captured[0]["slides"]["all-assets"]
    canonical = str(asset.resolve(strict=True))
    for key in (
        "photo",
        "image",
        "company_logo",
        "logo",
        "icon_path",
        "media_path",
        "pptx_path",
        "audio_file",
        "productServiceVideo",
    ):
        assert values[key] == canonical
    assert values["productPhotos"] == [canonical]
    assert values["sponsor_videos"] == {"member-1": canonical}
    assert values["video_path"] == "https://cdn.example.test/video.mp4"
