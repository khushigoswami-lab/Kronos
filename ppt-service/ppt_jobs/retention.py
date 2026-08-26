"""Bounded, managed-only retention for published PPT ZIP artifacts."""

from __future__ import annotations

import shutil
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from typing import Callable, Iterable

from .models import JobRecord, JobStatus, utc_now


DEFAULT_MAX_AGE_SECONDS = 24 * 60 * 60
DEFAULT_MAX_READY = 10
DEFAULT_MAX_BYTES = 5 * 1024 * 1024 * 1024
DEFAULT_MIN_FREE_BYTES = 15 * 1024 * 1024 * 1024


@dataclass(frozen=True)
class RetentionResult:
    expired_job_ids: list[str]
    deleted_bytes: int
    storage_available: bool


def enforce_retention(
    records: Iterable[JobRecord],
    protected_job_ids: set[str],
    *,
    downloads_dir: str | Path,
    now: datetime | None = None,
    max_age_seconds: int = DEFAULT_MAX_AGE_SECONDS,
    max_ready: int = DEFAULT_MAX_READY,
    max_bytes: int = DEFAULT_MAX_BYTES,
    min_free_bytes: int = DEFAULT_MIN_FREE_BYTES,
    disk_usage: Callable[[str | Path], object] = shutil.disk_usage,
) -> RetentionResult:
    """Expire managed READY artifacts by age, then evict oldest until all limits pass."""
    _validate_limits(max_age_seconds, max_ready, max_bytes, min_free_bytes)
    root = _downloads_root(downloads_dir)
    current_time = now or utc_now()
    ready_records = [record for record in records if record.status is JobStatus.READY]
    protected = set(protected_job_ids)
    expired: list[str] = []
    deleted_bytes = 0
    unsafe_or_unavailable = any(
        record.job_id not in protected and _managed_artifact_size(record, root) is None for record in ready_records
    )

    for record in sorted(ready_records, key=_record_age_key):
        if record.job_id in protected or not _is_older_than(record, current_time, max_age_seconds):
            continue
        deleted = _delete_managed_artifact(record, root)
        if deleted is None:
            unsafe_or_unavailable = True
            continue
        expired.append(record.job_id)
        deleted_bytes += deleted

    remaining = [record for record in ready_records if record.job_id not in set(expired)]
    candidates = [
        record
        for record in sorted(remaining, key=_record_age_key)
        if record.job_id not in protected and _managed_artifact_size(record, root) is not None
    ]
    candidate_index = 0
    while not _limits_pass(remaining, root, max_ready, max_bytes, min_free_bytes, disk_usage):
        if candidate_index >= len(candidates):
            return RetentionResult(expired, deleted_bytes, False)
        record = candidates[candidate_index]
        candidate_index += 1
        if record not in remaining:
            continue
        deleted = _delete_managed_artifact(record, root)
        if deleted is None:
            unsafe_or_unavailable = True
            continue
        expired.append(record.job_id)
        deleted_bytes += deleted
        remaining.remove(record)

    return RetentionResult(expired, deleted_bytes, not unsafe_or_unavailable)


def _validate_limits(max_age_seconds: int, max_ready: int, max_bytes: int, min_free_bytes: int) -> None:
    for value, name in (
        (max_age_seconds, "max_age_seconds"),
        (max_ready, "max_ready"),
        (max_bytes, "max_bytes"),
        (min_free_bytes, "min_free_bytes"),
    ):
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            raise ValueError(f"{name} must be a non-negative integer")


def _downloads_root(downloads_dir: str | Path) -> Path:
    root = Path(downloads_dir).resolve(strict=True)
    if not root.is_dir():
        raise ValueError("downloads_dir must be a directory")
    return root


def _record_age_key(record: JobRecord) -> datetime:
    return record.completed_at or record.created_at


def _is_older_than(record: JobRecord, now: datetime, max_age_seconds: int) -> bool:
    return _record_age_key(record) < now - timedelta(seconds=max_age_seconds)


def _limits_pass(
    records: list[JobRecord],
    root: Path,
    max_ready: int,
    max_bytes: int,
    min_free_bytes: int,
    disk_usage: Callable[[str | Path], object],
) -> bool:
    managed_sizes = [_managed_artifact_size(record, root) for record in records]
    eligible_sizes = [size for size in managed_sizes if size is not None]
    return len(eligible_sizes) <= max_ready and sum(eligible_sizes) <= max_bytes and disk_usage(root).free >= min_free_bytes


def _delete_managed_artifact(record: JobRecord, root: Path) -> int | None:
    if not record.artifact_path:
        return None
    artifact = Path(record.artifact_path)
    try:
        size = _managed_artifact_size(record, root)
        if size is None or artifact.is_symlink():
            return None
        artifact.unlink()
        return size
    except OSError:
        return None


def _managed_artifact_size(record: JobRecord, root: Path) -> int | None:
    """Return a regular managed ZIP's actual bytes without following artifact symlinks."""
    if not record.artifact_path:
        return None
    artifact = Path(record.artifact_path)
    try:
        if artifact.suffix.lower() != ".zip" or artifact.is_symlink():
            return None
        resolved = artifact.resolve(strict=True)
        if not resolved.is_relative_to(root) or not resolved.is_file():
            return None
        return artifact.stat().st_size
    except OSError:
        return None
