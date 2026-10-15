"""Durable FIFO admission and single-worker execution for PPT generation jobs."""

from __future__ import annotations

import json
import errno
import hashlib
import logging
import queue
import shutil
import threading
import traceback
import uuid
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable, Iterable
from zipfile import ZIP_STORED, BadZipFile, ZipFile

from full_generation import GenerationResult, generate_full_deck, generation_warnings

from .assets import AssetValidationError, validate_renderer_asset_paths
from .bundle import ArtifactTooLargeError, BundleValidationError, PublishedArtifact, publish_bundle
from .models import JobRecord, JobRequest, JobStatus, JobWarning, utc_now
from .retention import (
    DEFAULT_MAX_AGE_SECONDS,
    DEFAULT_MAX_BYTES,
    DEFAULT_MAX_READY,
    DEFAULT_MIN_FREE_BYTES,
    RetentionResult,
    enforce_retention,
)
from .store import JobStore


LOGGER = logging.getLogger(__name__)
_STOP = object()
_PROCESS_WORKER_LOCK = threading.Lock()


@dataclass(frozen=True)
class Submission:
    record: JobRecord
    deduplicated: bool


class QueueFull(RuntimeError):
    def __init__(self, retry_after_seconds: int = 5) -> None:
        super().__init__("PPT generation queue is full")
        self.retry_after_seconds = retry_after_seconds


class StoragePressure(RuntimeError):
    def __init__(self) -> None:
        super().__init__("PPT generation is temporarily unavailable due to storage pressure")


def _iso(value: datetime | None) -> str | None:
    return value.astimezone(timezone.utc).isoformat() if value is not None else None


def log_job_event(event: str, record: JobRecord | JobRequest | None, **fields: object) -> None:
    """Emit one compact event without serializing the immutable request payload."""
    value = {
        "event": event,
        "jobId": getattr(record, "job_id", None),
        "fingerprintPrefix": getattr(record, "fingerprint", "")[:12] or None,
        "state": getattr(getattr(record, "status", None), "value", None),
        "phase": getattr(record, "phase", None),
        **fields,
    }
    LOGGER.info(json.dumps(value, separators=(",", ":"), sort_keys=True))


def log_exception_diagnostic(
    event: str,
    exc: BaseException,
    *,
    diagnostic_id: str,
    phase: str,
    job_id: str | None = None,
) -> None:
    """Log exception identity and stack locations without exception text or source paths."""
    frames = [
        {
            "file": Path(frame.filename).name,
            "function": frame.name,
            "line": frame.lineno,
        }
        for frame in traceback.extract_tb(exc.__traceback__)
    ]
    LOGGER.error(
        json.dumps(
            {
                "event": event,
                "diagnosticId": diagnostic_id,
                "jobId": job_id,
                "phase": phase,
                "exceptionClass": type(exc).__name__,
                "frames": frames,
            },
            separators=(",", ":"),
            sort_keys=True,
        )
    )


class PptJobManager:
    """Own exactly one daemon worker and persist every job transition."""

    def __init__(
        self,
        store: JobStore,
        downloads_dir: str | Path,
        *,
        allowed_attachment_roots: Iterable[str | Path],
        queue_limit: int = 3,
        renderer: Callable[[dict, str], GenerationResult] = generate_full_deck,
        bundle_publisher: Callable[..., PublishedArtifact] = publish_bundle,
        retention_policy: Callable[..., RetentionResult] = enforce_retention,
        clock: Callable[[], datetime] = utc_now,
        disk_usage: Callable[[str | Path], object] = shutil.disk_usage,
        max_age_seconds: int = DEFAULT_MAX_AGE_SECONDS,
        max_ready: int = DEFAULT_MAX_READY,
        max_bytes: int = DEFAULT_MAX_BYTES,
        min_free_bytes: int = DEFAULT_MIN_FREE_BYTES,
        cleanup_interval_seconds: int = 3600,
        ready_ttl_seconds: int = 24 * 60 * 60,
        worker_poll_seconds: float = 1.0,
        work_dir: str | Path | None = None,
    ) -> None:
        if isinstance(queue_limit, bool) or not isinstance(queue_limit, int) or queue_limit < 0:
            raise ValueError("queue_limit must be a non-negative integer")
        self.store = store
        self.downloads_dir = Path(downloads_dir)
        self.downloads_dir.mkdir(parents=True, exist_ok=True)
        self.work_dir = Path(work_dir) if work_dir is not None else self.downloads_dir / ".ppt-work"
        self.work_dir.mkdir(parents=True, exist_ok=True)
        self.allowed_attachment_roots = tuple(Path(root) for root in allowed_attachment_roots)
        self.queue_limit = queue_limit
        self.renderer = renderer
        self.bundle_publisher = bundle_publisher
        self.retention_policy = retention_policy
        self.clock = clock
        self.disk_usage = disk_usage
        self.max_age_seconds = max_age_seconds
        self.max_ready = max_ready
        self.max_bytes = max_bytes
        self.min_free_bytes = min_free_bytes
        self.cleanup_interval_seconds = cleanup_interval_seconds
        self.ready_ttl_seconds = ready_ttl_seconds
        self.worker_poll_seconds = worker_poll_seconds

        self._admission_lock = threading.RLock()
        self._lifecycle_lock = threading.RLock()
        self._download_lock = threading.RLock()
        self._cleanup_lock = threading.Lock()
        self._state_lock = threading.Lock()
        self._queue: queue.Queue[object] = queue.Queue()
        self._stop = threading.Event()
        self._worker: threading.Thread | None = None
        self._owns_process_worker = False
        self._running_job_id: str | None = None
        self._active_downloads: Counter[str] = Counter()
        self._record_overrides: dict[str, JobRecord] = {}
        self._storage_available = True
        self._last_cleanup_at: datetime | None = None
        self._cleanup_error: str | None = None
        self._ready_count = 0
        self._ready_bytes = 0

    def start(self) -> None:
        with self._lifecycle_lock:
            if self._worker is not None and self._worker.is_alive():
                return
            if not self._owns_process_worker:
                if not _PROCESS_WORKER_LOCK.acquire(blocking=False):
                    raise RuntimeError("a PPT job worker is already active in this process")
                self._owns_process_worker = True
            try:
                with self._admission_lock:
                    self._drain_queue()
                    self._remove_startup_temps()
                    self._recover_records()
                    self.run_cleanup(force=True)
                    queued = sorted(
                        (record for record in self.store.list_records() if record.status is JobStatus.QUEUED),
                        key=lambda record: (record.created_at, record.job_id),
                    )
                    for record in queued:
                        self._queue.put(record.job_id)
                    self._refresh_ready_metrics()
                    self._stop = threading.Event()
                    self._worker = threading.Thread(
                        target=self._worker_loop,
                        name="ppt-job-worker",
                        daemon=True,
                    )
                    self._worker.start()
            except Exception:
                if self._owns_process_worker:
                    self._owns_process_worker = False
                    _PROCESS_WORKER_LOCK.release()
                raise

    def stop(self, timeout: float | None = None) -> bool:
        if timeout is not None and timeout < 0:
            raise ValueError("timeout must be non-negative or null")
        with self._lifecycle_lock:
            worker = self._worker
            if worker is None:
                return True
            self._stop.set()
            self._queue.put(_STOP)
        if worker is threading.current_thread():
            return False
        worker.join(timeout=timeout)
        return not worker.is_alive()

    def submit(self, request: JobRequest) -> Submission:
        request.to_dict()
        with self._admission_lock:
            reusable = self.store.find_reusable_by_fingerprint(request.fingerprint)
            if reusable is not None:
                reusable = self._effective_record(reusable)
                if reusable.status in {JobStatus.QUEUED, JobStatus.RUNNING, JobStatus.READY}:
                    log_job_event("deduplicated", reusable)
                    return Submission(reusable, deduplicated=True)

            self.run_cleanup(force=True)
            if self._queued_distinct_count() >= self.queue_limit:
                log_job_event("queue_rejected", request, reason="queue_full")
                raise QueueFull(retry_after_seconds=5)
            if not self._storage_available:
                log_job_event("queue_rejected", request, reason="storage_pressure")
                raise StoragePressure()

            record, deduplicated = self.store.create_or_get(request)
            if deduplicated:
                log_job_event("deduplicated", record)
                return Submission(record, deduplicated=True)
            self._queue.put(record.job_id)
            log_job_event("submitted", record)
            return Submission(record, deduplicated=False)

    def get(self, job_id: str) -> JobRecord:
        # Status polls and downloads need only job.json; request.json is never read here.
        return self._effective_record(self.store.load_metadata(job_id))

    def queue_position(self, job_id: str) -> int | None:
        """Return the one-based durable FIFO position for a queued job."""
        with self._admission_lock:
            records = [self._effective_record(record) for record in self.store.list_records()]
            queued = sorted(
                (record for record in records if record.status is JobStatus.QUEUED),
                key=lambda record: (record.created_at, record.job_id),
            )
            for position, record in enumerate(queued, start=1):
                if record.job_id == job_id:
                    return position
        return None

    def acquire_download(self, job_id: str) -> JobRecord:
        with self._download_lock:
            record = self.get(job_id)
            if record.status is not JobStatus.READY:
                raise ValueError("job artifact is not ready")
            self._active_downloads[job_id] += 1
            return record

    def release_download(self, job_id: str) -> None:
        with self._download_lock:
            count = self._active_downloads.get(job_id, 0)
            if count <= 1:
                self._active_downloads.pop(job_id, None)
            else:
                self._active_downloads[job_id] = count - 1

    def health(self) -> dict[str, object]:
        worker = self._worker
        with self._state_lock:
            running = self._running_job_id is not None
        return {
            "workerAlive": worker is not None and worker.is_alive(),
            "runningJob": running,
            "queueDepth": self._queued_distinct_count(),
            "readyArtifacts": self._ready_count,
            "readyBytes": self._ready_bytes,
            "freeDiskBytes": self.disk_usage(self.downloads_dir).free,
            "lastCleanupAt": _iso(self._last_cleanup_at),
            "cleanupHealthy": self._cleanup_error is None,
        }

    def run_cleanup(self, *, force: bool = False) -> RetentionResult | None:
        with self._cleanup_lock:
            now = self.clock()
            if (
                not force
                and self._last_cleanup_at is not None
                and (now - self._last_cleanup_at).total_seconds() < self.cleanup_interval_seconds
            ):
                return None
            self._retry_record_overrides()
            try:
                with self._download_lock:
                    protected = {job_id for job_id, count in self._active_downloads.items() if count > 0}
                    result = self.retention_policy(
                        self.store.list_records(),
                        protected,
                        downloads_dir=self.downloads_dir,
                        now=now,
                        max_age_seconds=self.max_age_seconds,
                        max_ready=self.max_ready,
                        max_bytes=self.max_bytes,
                        min_free_bytes=self.min_free_bytes,
                        disk_usage=self.disk_usage,
                    )
                    for job_id in result.expired_job_ids:
                        record = self.store.load(job_id)
                        record.status = JobStatus.EXPIRED
                        record.phase = "expired"
                        self._save_or_overlay(record, phase="retention_persist")
                        log_job_event("expired", record)
            except Exception as exc:
                self._storage_available = False
                self._cleanup_error = type(exc).__name__
                self._last_cleanup_at = now
                log_exception_diagnostic(
                    "cleanup_failed",
                    exc,
                    diagnostic_id=str(uuid.uuid4()),
                    phase="retention",
                )
                self._refresh_ready_metrics()
                return None

            self._retry_record_overrides()
            with self._state_lock:
                persistence_pending = bool(self._record_overrides)
            self._storage_available = result.storage_available and not persistence_pending
            self._cleanup_error = "persistence_pending" if persistence_pending else None
            self._last_cleanup_at = now
            self._refresh_ready_metrics()
            log_job_event("cleanup_finished", None, reclaimedBytes=result.deleted_bytes)
            return result

    def _queued_distinct_count(self) -> int:
        return sum(record.status is JobStatus.QUEUED for record in self._effective_records())

    def _worker_loop(self) -> None:
        worker = threading.current_thread()
        try:
            while not self._stop.is_set():
                try:
                    item = self._queue.get(timeout=self.worker_poll_seconds)
                except queue.Empty:
                    self.run_cleanup(force=False)
                    continue
                try:
                    if item is _STOP:
                        return
                    try:
                        self._run_job(str(item))
                    except Exception as exc:
                        try:
                            self._handle_dispatch_failure(str(item), exc)
                        except Exception as handler_exc:
                            log_exception_diagnostic(
                                "worker_dispatch_handler_failed",
                                handler_exc,
                                diagnostic_id=str(uuid.uuid4()),
                                phase="dispatch_failure_persist",
                                job_id=str(item),
                            )
                finally:
                    self._queue.task_done()
        finally:
            with self._lifecycle_lock:
                if self._worker is worker:
                    self._worker = None
                if self._owns_process_worker:
                    self._owns_process_worker = False
                    _PROCESS_WORKER_LOCK.release()

    def _handle_dispatch_failure(self, job_id: str, exc: Exception) -> None:
        diagnostic_id = str(uuid.uuid4())
        log_exception_diagnostic(
            "worker_dispatch_failed",
            exc,
            diagnostic_id=diagnostic_id,
            phase="dispatch",
            job_id=job_id,
        )
        try:
            record = self.store.load(job_id)
        except Exception:
            return
        if record.status in {JobStatus.READY, JobStatus.FAILED, JobStatus.EXPIRED}:
            return
        self._remove_failed_outputs(job_id)
        record.status = JobStatus.FAILED
        record.phase = "failed"
        record.completed_at = self.clock()
        record.expires_at = None
        self._clear_result_evidence(record)
        record.error_code = "WORKER_DISPATCH_FAILED"
        record.error_message = "Presentation generation could not be started."
        record.diagnostic_id = diagnostic_id
        self._save_or_overlay(record, phase="dispatch_failure_persist")
        log_job_event("failed", record, diagnosticId=diagnostic_id)

    def _run_job(self, job_id: str) -> None:
        record = self.store.load(job_id)
        if record.status is not JobStatus.QUEUED:
            return
        request = self._load_request(job_id)
        started = self.clock()
        record.status = JobStatus.RUNNING
        record.phase = "rendering"
        record.attempt += 1
        record.started_at = started
        record.completed_at = None
        record.expires_at = None
        self._clear_result_evidence(record)
        record.error_code = None
        record.error_message = None
        record.diagnostic_id = None
        self.store.save(record)
        with self._state_lock:
            self._running_job_id = job_id
        log_job_event("render_started", record, attempt=record.attempt)

        intermediate = self.work_dir / f"{job_id}.pptx"
        phase = "rendering"
        ready_persisted = False
        try:
            render_payload = validate_renderer_asset_paths(
                request.payload, self.allowed_attachment_roots
            )
            result = self.renderer(render_payload, str(intermediate))
            record.slides_count = result.slides_count
            record.slide_keys = list(result.slide_keys)
            runtime_warnings = generation_warnings(result)
            for warning in runtime_warnings:
                if warning["code"] == "SLIDE_OMITTED" and render_payload.get("report_cutoff") is not None:
                    warning["cutoffDate"] = render_payload["report_cutoff"]
            record.warnings.extend(
                JobWarning.from_public_dict(warning) for warning in runtime_warnings
            )
            record.phase = "packaging"
            self.store.save(record)
            log_job_event(
                "render_finished",
                record,
                durationMs=int((self.clock() - started).total_seconds() * 1000),
            )
            log_job_event("package_started", record)
            phase = "packaging"
            artifact = self.bundle_publisher(
                job_id,
                intermediate,
                request.attachments,
                self.downloads_dir,
                allowed_attachment_roots=self.allowed_attachment_roots,
            )
            completed = self.clock()
            record.artifact_path = str(artifact.path)
            record.artifact_size = artifact.size
            record.etag = artifact.etag
            record.status = JobStatus.READY
            record.phase = "ready"
            record.completed_at = completed
            record.expires_at = completed + timedelta(seconds=self.ready_ttl_seconds)
            self.store.save(record)
            ready_persisted = True
            self._refresh_ready_metrics()
            log_job_event("ready", record, artifactBytes=artifact.size)
        except Exception as exc:
            self._remove_failed_outputs(job_id)
            self._persist_failure(record, exc, phase)
        finally:
            try:
                intermediate.unlink(missing_ok=True)
            except OSError as exc:
                log_exception_diagnostic(
                    "intermediate_cleanup_failed",
                    exc,
                    diagnostic_id=str(uuid.uuid4()),
                    phase="intermediate_cleanup",
                    job_id=job_id,
                )
            if not ready_persisted:
                self._remove_owned_artifact(job_id)
            with self._state_lock:
                self._running_job_id = None

    def _persist_failure(self, record: JobRecord, exc: Exception, phase: str) -> None:
        diagnostic_id = str(uuid.uuid4())
        if isinstance(exc, AssetValidationError):
            code = "ASSET_VALIDATION_FAILED"
            message = "Presentation assets are unavailable."
        elif isinstance(exc, ArtifactTooLargeError):
            code = "ARTIFACT_TOO_LARGE"
            message = "Generated presentation bundle exceeds the storage limit."
        elif isinstance(exc, OSError) and exc.errno in {errno.ENOSPC, getattr(errno, "EDQUOT", -1)}:
            code = "STORAGE_PRESSURE"
            message = "Presentation generation failed because storage is unavailable."
        elif isinstance(exc, BundleValidationError):
            code = "BUNDLE_VALIDATION_FAILED"
            message = "Presentation bundle could not be created."
        else:
            code = "RENDER_FAILED" if phase == "rendering" else "PACKAGE_FAILED"
            message = "Presentation generation failed."
        record.status = JobStatus.FAILED
        record.phase = "failed"
        record.completed_at = self.clock()
        record.expires_at = None
        record.artifact_path = None
        record.artifact_size = None
        record.etag = None
        record.error_code = code
        record.error_message = message
        record.diagnostic_id = diagnostic_id
        self.store.save(record)
        log_exception_diagnostic(
            "job_execution_failed",
            exc,
            diagnostic_id=diagnostic_id,
            phase=phase,
            job_id=record.job_id,
        )
        log_job_event("failed", record, diagnosticId=diagnostic_id)

    def _load_request(self, job_id: str) -> JobRequest:
        request_path = self.store._root / job_id / "request.json"
        with request_path.open("r", encoding="utf-8") as handle:
            return JobRequest.from_dict(json.load(handle))

    def _drain_queue(self) -> None:
        while True:
            try:
                self._queue.get_nowait()
            except queue.Empty:
                return
            else:
                self._queue.task_done()

    def _remove_startup_temps(self) -> None:
        for pattern, root in (("*.tmp", self.downloads_dir), ("*.tmp", self.work_dir), ("*.pptx", self.work_dir)):
            for path in root.glob(pattern):
                if not path.is_file() or path.is_symlink():
                    continue
                try:
                    path.unlink()
                except OSError as exc:
                    log_exception_diagnostic(
                        "startup_cleanup_failed",
                        exc,
                        diagnostic_id=str(uuid.uuid4()),
                        phase="startup_cleanup",
                    )

    def _recover_records(self) -> None:
        for record in self.store.list_records():
            if record.status is JobStatus.READY:
                if not self._ready_artifact_is_valid(record):
                    self._remove_invalid_ready_artifact(record)
                    self._mark_recovery_failure(
                        record,
                        "ARTIFACT_INVALID",
                        "Generated presentation artifact is unavailable.",
                    )
                continue
            if record.status is not JobStatus.RUNNING:
                continue
            self._remove_owned_artifact(record.job_id)
            if record.attempt < 2:
                record.status = JobStatus.QUEUED
                record.phase = "queued"
                record.started_at = None
                record.completed_at = None
                record.expires_at = None
                self._clear_result_evidence(record)
                record.error_code = None
                record.error_message = None
                record.diagnostic_id = None
                self.store.save(record)
                log_job_event("recovered", record, priorAttempt=record.attempt)
            else:
                self._mark_recovery_failure(
                    record,
                    "INTERRUPTED_TWICE",
                    "Presentation generation was interrupted twice.",
                )

    def _ready_artifact_is_valid(self, record: JobRecord) -> bool:
        if not record.artifact_path or record.artifact_size is None or not record.etag:
            return False
        artifact = Path(record.artifact_path)
        expected = self.downloads_dir / f"{record.job_id}.zip"
        try:
            if artifact.is_symlink() or artifact.resolve(strict=True) != expected.resolve():
                return False
            if not artifact.is_file() or artifact.stat().st_size != record.artifact_size:
                return False
            if self._sha256(artifact) != record.etag:
                return False
            request = self._load_request(record.job_id)
            expected_members = ["main.pptx", *[item.member_name for item in request.attachments]]
            with ZipFile(artifact, "r") as archive:
                if archive.testzip() is not None or archive.namelist() != expected_members:
                    return False
                if archive.getinfo("main.pptx").file_size <= 0:
                    return False
                return all(archive.getinfo(name).compress_type == ZIP_STORED for name in expected_members)
        except (BadZipFile, KeyError, OSError, RuntimeError, ValueError):
            return False

    def _remove_invalid_ready_artifact(self, record: JobRecord) -> None:
        if not record.artifact_path:
            return
        artifact = Path(record.artifact_path)
        expected = self.downloads_dir / f"{record.job_id}.zip"
        try:
            if artifact.is_symlink() or not artifact.is_file():
                return
            if artifact.resolve(strict=True) == expected.resolve():
                artifact.unlink()
        except OSError as exc:
            log_exception_diagnostic(
                "invalid_artifact_cleanup_failed",
                exc,
                diagnostic_id=str(uuid.uuid4()),
                phase="recovery_cleanup",
                job_id=record.job_id,
            )

    @staticmethod
    def _sha256(path: Path) -> str:
        digest = hashlib.sha256()
        with path.open("rb") as handle:
            for block in iter(lambda: handle.read(1024 * 1024), b""):
                digest.update(block)
        return digest.hexdigest()

    def _mark_recovery_failure(self, record: JobRecord, code: str, message: str) -> None:
        diagnostic_id = str(uuid.uuid4())
        record.status = JobStatus.FAILED
        record.phase = "failed"
        record.completed_at = self.clock()
        record.expires_at = None
        self._clear_result_evidence(record)
        record.error_code = code
        record.error_message = message
        record.diagnostic_id = diagnostic_id
        self.store.save(record)
        log_job_event("failed", record, diagnosticId=diagnostic_id)

    def _remove_owned_artifact(self, job_id: str) -> None:
        for path in (self.downloads_dir / f"{job_id}.zip", self.downloads_dir / f"{job_id}.zip.tmp"):
            try:
                path.unlink(missing_ok=True)
            except OSError as exc:
                log_exception_diagnostic(
                    "artifact_cleanup_failed",
                    exc,
                    diagnostic_id=str(uuid.uuid4()),
                    phase="artifact_cleanup",
                    job_id=job_id,
                )

    def _remove_failed_outputs(self, job_id: str) -> None:
        """Remove every job-owned output before publishing a durable failure."""
        first_error: OSError | None = None
        for path in (
            self.work_dir / f"{job_id}.pptx",
            self.downloads_dir / f"{job_id}.zip.tmp",
            self.downloads_dir / f"{job_id}.zip",
        ):
            try:
                path.unlink(missing_ok=True)
            except OSError as exc:
                if first_error is None:
                    first_error = exc
                log_exception_diagnostic(
                    "failed_output_cleanup_failed",
                    exc,
                    diagnostic_id=str(uuid.uuid4()),
                    phase="failed_output_cleanup",
                    job_id=job_id,
                )
        if first_error is not None:
            raise first_error

    def _refresh_ready_metrics(self) -> None:
        ready = [record for record in self._effective_records() if record.status is JobStatus.READY]
        self._ready_count = len(ready)
        self._ready_bytes = sum(record.artifact_size or 0 for record in ready)

    @staticmethod
    def _clone_record(record: JobRecord) -> JobRecord:
        return JobRecord.from_dict(record.to_dict())

    @staticmethod
    def _clear_result_evidence(record: JobRecord) -> None:
        record.slides_count = None
        record.slide_keys = []
        record.artifact_path = None
        record.artifact_size = None
        record.etag = None

    def _effective_record(self, record: JobRecord) -> JobRecord:
        with self._state_lock:
            override = self._record_overrides.get(record.job_id)
            return self._clone_record(override if override is not None else record)

    def _effective_records(self) -> list[JobRecord]:
        records = {record.job_id: record for record in self.store.list_records()}
        with self._state_lock:
            records.update(self._record_overrides)
        return [self._clone_record(record) for record in records.values()]

    def _save_or_overlay(self, record: JobRecord, *, phase: str) -> bool:
        try:
            self.store.save(record)
        except Exception as exc:
            with self._state_lock:
                self._record_overrides[record.job_id] = self._clone_record(record)
            log_exception_diagnostic(
                "job_state_persist_failed",
                exc,
                diagnostic_id=str(uuid.uuid4()),
                phase=phase,
                job_id=record.job_id,
            )
            return False
        with self._state_lock:
            self._record_overrides.pop(record.job_id, None)
        return True

    def _retry_record_overrides(self) -> None:
        with self._state_lock:
            pending = [self._clone_record(record) for record in self._record_overrides.values()]
        for record in pending:
            self._save_or_overlay(record, phase="state_reconciliation")
