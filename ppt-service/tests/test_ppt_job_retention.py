"""Behavioral tests for managed PPT ZIP retention."""

import os
import sys
from collections import namedtuple
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from ppt_jobs.models import JobRecord, JobStatus  # noqa: E402
from ppt_jobs.retention import enforce_retention  # noqa: E402


Usage = namedtuple("Usage", "total used free")
FIXED_NOW = datetime(2026, 8, 26, 12, 0, tzinfo=timezone.utc)


def make_ready_record(downloads_dir, job_id, size, age_hours):
    artifact = downloads_dir / f"{job_id}.zip"
    artifact.write_bytes(b"x" * size)
    return JobRecord(
        job_id=job_id,
        fingerprint=(job_id[-1] * 64),
        chapter_id="chapter-1",
        download_filename=f"{job_id}.zip",
        status=JobStatus.READY,
        phase="ready",
        created_at=FIXED_NOW - timedelta(hours=age_hours),
        completed_at=FIXED_NOW - timedelta(hours=age_hours),
        expires_at=FIXED_NOW + timedelta(hours=1),
        artifact_path=str(artifact),
        artifact_size=size,
        etag="e" * 64,
    )


def test_cleanup_enforces_age_then_limits_and_rechecks_free_space(tmp_path):
    """A regression to wrong eviction order or stale disk readings deletes the wrong ZIP."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    records = [
        make_ready_record(downloads, "job-a", 100, 25),
        make_ready_record(downloads, "job-b", 200, 2),
        make_ready_record(downloads, "job-c", 300, 1),
    ]
    def dynamic_usage(_):
        deleted = sum(
            record.artifact_size
            for record in records
            if not Path(record.artifact_path).exists()
        )
        return Usage(total=5000, used=4300 - deleted, free=700 + deleted)

    result = enforce_retention(
        records,
        protected_job_ids=set(),
        downloads_dir=downloads,
        now=FIXED_NOW,
        max_age_seconds=86400,
        max_ready=1,
        max_bytes=350,
        min_free_bytes=1000,
        disk_usage=dynamic_usage,
    )

    assert result.expired_job_ids == ["job-a", "job-b"]
    assert result.deleted_bytes == 300
    assert result.storage_available is True
    assert Path(records[2].artifact_path).exists()


def test_cleanup_never_deletes_active_download(tmp_path):
    """A protected job stays present even when its age would otherwise expire it."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    record = make_ready_record(downloads, "job-a", 100, 25)

    result = enforce_retention(
        [record], {record.job_id}, downloads_dir=downloads, now=FIXED_NOW, max_age_seconds=86400
    )

    assert result.expired_job_ids == []
    assert Path(record.artifact_path).exists()


def test_cleanup_never_deletes_path_outside_configured_downloads(tmp_path):
    """A persisted path outside the configured managed directory cannot be removed."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    outside = tmp_path / "outside.zip"
    outside.write_bytes(b"x" * 100)
    record = JobRecord(
        job_id="job-a",
        fingerprint="a" * 64,
        chapter_id="chapter-1",
        download_filename="job-a.zip",
        status=JobStatus.READY,
        phase="ready",
        created_at=FIXED_NOW - timedelta(hours=25),
        artifact_path=str(outside),
        artifact_size=100,
    )

    result = enforce_retention(
        [record], set(), downloads_dir=downloads, now=FIXED_NOW, max_age_seconds=86400
    )

    assert result.expired_job_ids == []
    assert result.storage_available is False
    assert outside.exists()


def test_cleanup_reports_storage_unavailable_when_protected_zip_blocks_limits(tmp_path):
    """The manager can map unfixable managed capacity pressure to a storage failure."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    record = make_ready_record(downloads, "job-a", 100, 1)

    result = enforce_retention(
        [record],
        {record.job_id},
        downloads_dir=downloads,
        now=FIXED_NOW,
        max_ready=0,
        max_bytes=0,
        min_free_bytes=1000,
        disk_usage=lambda _: Usage(total=5000, used=4300, free=700),
    )

    assert result.expired_job_ids == []
    assert result.storage_available is False
    assert Path(record.artifact_path).exists()


def test_cleanup_rejects_managed_artifact_symlink_without_counting_target_bytes(tmp_path):
    """A symlink record cannot expire while its ZIP target remains on disk."""
    downloads = tmp_path / "downloads"
    downloads.mkdir()
    target = downloads / "target.zip"
    target.write_bytes(b"x" * 100)
    link = downloads / "job-a.zip"
    try:
        link.symlink_to(target)
    except OSError as exc:
        pytest.skip(f"symlinks are unavailable in this test environment: {exc}")
    record = JobRecord(
        job_id="job-a",
        fingerprint="a" * 64,
        chapter_id="chapter-1",
        download_filename="job-a.zip",
        status=JobStatus.READY,
        phase="ready",
        created_at=FIXED_NOW - timedelta(hours=25),
        artifact_path=str(link),
        artifact_size=100,
    )

    result = enforce_retention(
        [record], set(), downloads_dir=downloads, now=FIXED_NOW, max_age_seconds=86400, min_free_bytes=0
    )

    assert result.expired_job_ids == []
    assert result.deleted_bytes == 0
    assert result.storage_available is False
    assert link.exists()
    assert target.exists()
