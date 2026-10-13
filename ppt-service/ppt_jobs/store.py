"""Atomic on-disk storage for asynchronous PPT generation jobs."""

from __future__ import annotations

import json
import os
import threading
import uuid
from pathlib import Path
from typing import Any

from .models import JobRecord, JobRequest, JobStatus, JobWarning, utc_now


def _atomic_json_write(path: Path, value: dict[str, Any]) -> None:
    """Durably replace one JSON file without exposing partial content."""
    temp = path.with_suffix(path.suffix + ".tmp")
    try:
        with temp.open("w", encoding="utf-8", newline="\n") as handle:
            json.dump(value, handle, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp, path)
        if os.name != "nt":
            directory_fd = os.open(path.parent, os.O_RDONLY)
            try:
                os.fsync(directory_fd)
            finally:
                os.close(directory_fd)
    finally:
        if temp.exists():
            temp.unlink()


def _warnings_from_payload(payload: dict[str, Any]) -> list[JobWarning]:
    raw_warnings = payload.get("warnings", [])
    if not isinstance(raw_warnings, list):
        raise ValueError("payload warnings must be a list")
    return [JobWarning.from_public_dict(warning) for warning in raw_warnings]


class JobStore:
    """A process-local synchronized view of immutable requests and mutable jobs."""

    def __init__(self, root: str | Path, clock: Callable[[], datetime] = utc_now) -> None:
        self._root = Path(root)
        self._clock = clock
        self._lock = threading.RLock()
        with self._lock:
            self._root.mkdir(parents=True, exist_ok=True)

    def create_or_get(self, request: JobRequest) -> tuple[JobRecord, bool]:
        """Return the reusable record or atomically persist a queued new job."""
        with self._lock:
            request.to_dict()
            reusable = self.find_reusable_by_fingerprint(request.fingerprint)
            if reusable is not None:
                return reusable, True

            job_id = str(uuid.uuid4())
            while (self._root / job_id).exists():
                job_id = str(uuid.uuid4())
            job_dir = self._root / job_id
            job_dir.mkdir()
            record = JobRecord(
                job_id=job_id,
                fingerprint=request.fingerprint,
                chapter_id=request.chapter_id,
                download_filename=request.download_filename,
                status=JobStatus.QUEUED,
                phase="queued",
                created_at=self._clock(),
                warnings=_warnings_from_payload(request.payload),
            )
            _atomic_json_write(job_dir / "request.json", request.to_dict())
            _atomic_json_write(job_dir / "job.json", record.to_dict())
            return record, False

    def load(self, job_id: str) -> JobRecord:
        """Load a fully validated record and its immutable request evidence.

        Reads request.json (hundreds of KB per job), so use it only for the one
        job a caller is about to mutate or execute. Listing, status and health
        use :meth:`load_metadata` instead.
        """
        with self._lock:
            job_dir = self._job_dir(job_id)
            request = JobRequest.from_dict(self._read_json_object(job_dir / "request.json"))
            record = JobRecord.from_dict(self._read_json_object(job_dir / "job.json"))
            if (
                record.job_id != job_id
                or record.fingerprint != request.fingerprint
                or record.chapter_id != request.chapter_id
                or record.download_filename != request.download_filename
            ):
                raise ValueError("job record does not match immutable request")
            return record

    def load_metadata(self, job_id: str) -> JobRecord:
        """Load one record from its small job.json without opening request.json.

        job.json already carries the identity fields (job_id, fingerprint,
        chapter_id, download_filename) that load() cross-checks against the
        immutable request, so listing, status polls, health checks and
        admission need nothing from request.json. A job folder whose
        request.json is missing is still treated as incomplete (one stat, no
        read), exactly as load() did. save() keeps the full identity
        cross-check before any mutation is persisted.
        """
        with self._lock:
            job_dir = self._job_dir(job_id)
            if not (job_dir / "request.json").is_file():
                raise FileNotFoundError(f"job request not found: {job_id}")
            record = JobRecord.from_dict(self._read_json_object(job_dir / "job.json"))
            if record.job_id != job_id:
                raise ValueError("job record does not match its job directory")
            return record

    def save(self, record: JobRecord) -> None:
        """Persist mutable job state without modifying request.json."""
        with self._lock:
            record.to_dict()
            job_dir = self._job_dir(record.job_id)
            if not (job_dir / "request.json").is_file():
                raise FileNotFoundError(f"job request not found: {record.job_id}")
            request = JobRequest.from_dict(self._read_json_object(job_dir / "request.json"))
            if (
                record.fingerprint != request.fingerprint
                or record.chapter_id != request.chapter_id
                or record.download_filename != request.download_filename
            ):
                raise ValueError("job record cannot mutate immutable request identity")
            _atomic_json_write(job_dir / "job.json", record.to_dict())

    def list_records(self) -> list[JobRecord]:
        """Return valid records only, isolating incomplete or corrupt job folders.

        Metadata-only: each job costs one small job.json read, never its
        request.json. Production holds ~170 job folders of ~300 KB requests, and
        this runs on every submit, status poll and health check.
        """
        with self._lock:
            records: list[JobRecord] = []
            for job_dir in sorted(self._root.iterdir(), key=lambda path: path.name):
                if not job_dir.is_dir():
                    continue
                try:
                    records.append(self.load_metadata(job_dir.name))
                except (FileNotFoundError, OSError, ValueError, json.JSONDecodeError):
                    continue
            return records

    def find_reusable_by_fingerprint(self, fingerprint: str) -> JobRecord | None:
        """Find the newest non-terminal matching record that remains reusable."""
        with self._lock:
            if not isinstance(fingerprint, str):
                raise ValueError("fingerprint must be a string")
            now = self._clock()
            candidates = [
                record
                for record in self.list_records()
                if record.fingerprint == fingerprint and self._is_reusable(record, now)
            ]
            if not candidates:
                return None
            return max(candidates, key=lambda record: record.created_at)

    def _job_dir(self, job_id: str) -> Path:
        try:
            parsed = uuid.UUID(job_id)
        except (TypeError, ValueError, AttributeError) as exc:
            raise ValueError("job_id must be a UUID") from exc
        if str(parsed) != job_id:
            raise ValueError("job_id must be a canonical UUID")
        return self._root / job_id

    @staticmethod
    def _is_reusable(record: JobRecord, now) -> bool:
        if record.status in {JobStatus.QUEUED, JobStatus.RUNNING}:
            return True
        return record.status is JobStatus.READY and record.expires_at is not None and record.expires_at > now

    @staticmethod
    def _read_json_object(path: Path) -> dict[str, Any]:
        try:
            with path.open("r", encoding="utf-8") as handle:
                value = json.load(handle)
        except json.JSONDecodeError as exc:
            raise ValueError(f"invalid JSON: {path}") from exc
        if not isinstance(value, dict):
            raise ValueError(f"JSON root must be an object: {path}")
        return value
