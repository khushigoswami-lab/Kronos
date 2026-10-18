"""Behavioral tests for durable PPT generation job persistence."""

import json
import os
import sys
import threading
from datetime import timedelta
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import Mock

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from ppt_jobs.models import (  # noqa: E402
    ExternalAttachment,
    JobRecord,
    JobRequest,
    JobStatus,
    JobWarning,
    utc_now,
)
from ppt_jobs.store import JobStore  # noqa: E402


def request(fingerprint="a" * 64):
    return JobRequest(
        fingerprint=fingerprint,
        chapter_id="chapter-1",
        download_filename="meeting.zip",
        payload={"slides": {}, "enabled": {}},
        attachments=[],
        contract_version=1,
    )


def test_stats_cards_warning_survives_store_reload_and_reuse(tmp_path):
    public = {"code": "STATS_CARDS_PRESENT", "slideCount": 3, "cardCount": 5}
    prepared = request()
    prepared.payload["warnings"] = [public]
    record, reused = JobStore(tmp_path).create_or_get(prepared)
    assert reused is False
    fresh = JobStore(tmp_path)
    assert [w.to_public_dict() for w in fresh.load(record.job_id).warnings] == [public]
    assert [w.to_public_dict() for w in fresh.load_metadata(record.job_id).warnings] == [public]
    assert [w.to_public_dict() for w in fresh.list_records()[0].warnings] == [public]
    again, reused = fresh.create_or_get(prepared)
    assert reused is True
    assert again.job_id == record.job_id
    assert [w.to_public_dict() for w in again.warnings] == [public]


def test_create_or_get_reuses_unexpired_ready_job(tmp_path):
    """A completed artifact remains deduplicable until its expiry."""
    store = JobStore(tmp_path)
    first, _ = store.create_or_get(request())
    first.status = JobStatus.READY
    first.expires_at = utc_now() + timedelta(hours=1)
    store.save(first)

    second, deduplicated = store.create_or_get(request())

    assert deduplicated is True
    assert second.job_id == first.job_id


def test_save_uses_replace_and_never_leaves_partial_json(tmp_path, monkeypatch):
    """Saving state atomically replaces job.json and leaves readable JSON."""
    store = JobStore(tmp_path)
    record, _ = store.create_or_get(request())
    replace = Mock(wraps=os.replace)
    monkeypatch.setattr(os, "replace", replace)

    store.save(record)

    assert replace.call_count == 1
    assert not list(tmp_path.rglob("*.tmp"))
    assert store.load(record.job_id).fingerprint == "a" * 64


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("fingerprint", "A" * 64),
        ("fingerprint", "a" * 63),
        ("download_filename", "meeting.pptx"),
    ],
)
def test_request_construction_rejects_invalid_public_contract(field, value):
    """Malformed request identifiers cannot reach on-disk serialization."""
    values = {
        "fingerprint": "a" * 64,
        "chapter_id": "chapter-1",
        "download_filename": "meeting.zip",
        "payload": {"slides": {}, "enabled": {}},
        "attachments": [],
    }
    values[field] = value

    with pytest.raises(ValueError):
        JobRequest(**values)


@pytest.mark.parametrize("member_name", ["../report.pdf", "/report.pdf", r"C:\\report.pdf"])
def test_attachment_construction_rejects_unsafe_archive_member_name(member_name):
    """Archive traversal or absolute names cannot be persisted."""
    with pytest.raises(ValueError):
        ExternalAttachment(
            member_name=member_name,
            source_path=r"C:\\server-side\\report.pdf",
            size=42,
            mtime_ns=1,
        )


def test_attachment_construction_allows_server_side_source_reference():
    """source_path is a later worker reference, not an archive member name."""
    attachment = ExternalAttachment(
        member_name="reports/report.pdf",
        source_path=r"C:\\server-side\\reports\\report.pdf",
        size=42,
        mtime_ns=1,
    )
    assert attachment.source_path == r"C:\\server-side\\reports\\report.pdf"


def test_attachment_construction_rejects_negative_size_or_mtime():
    """Negative external-file metadata cannot become a ZIP manifest."""
    for size, mtime_ns in [(-1, 1), (1, -1)]:
        with pytest.raises(ValueError):
            ExternalAttachment(
                member_name="report.pdf",
                source_path="server-ref",
                size=size,
                mtime_ns=mtime_ns,
            )


def test_record_serialization_round_trip_preserves_utc_timestamp():
    """Persisted records serialize and restore their observable job state."""
    created_at = utc_now()
    record = JobRecord(
        job_id="job-1",
        fingerprint="b" * 64,
        chapter_id="chapter-1",
        download_filename="meeting.zip",
        status=JobStatus.QUEUED,
        phase="queued",
        created_at=created_at,
    )

    restored = JobRecord.from_dict(record.to_dict())

    assert restored == record
    assert restored.to_dict()["created_at"].endswith("+00:00")


def test_record_warnings_round_trip_and_old_records_default_to_empty():
    """Champion cap warnings survive a durable reload without breaking old jobs."""
    record = JobRecord(
        job_id="job-1",
        fingerprint="b" * 64,
        chapter_id="chapter-1",
        download_filename="meeting.zip",
        status=JobStatus.READY,
        phase="ready",
        created_at=utc_now(),
        warnings=[
            JobWarning(
                code="CHAMPION_PAGE_CAP_EXCEEDED",
                slide_key="slide_37_champions",
                configured_cap=1,
                required_pages=2,
            )
        ],
    )

    serialized = record.to_dict()
    restored = JobRecord.from_dict(serialized)
    old_serialized = dict(serialized)
    old_serialized.pop("warnings")

    assert restored.warnings == record.warnings
    assert restored.warnings[0].to_public_dict() == {
        "code": "CHAMPION_PAGE_CAP_EXCEEDED",
        "slideKey": "slide_37_champions",
        "configuredCap": 1,
        "requiredPages": 2,
    }
    assert JobRecord.from_dict(old_serialized).warnings == []


def test_create_or_get_persists_public_champion_warning_from_generation_payload(tmp_path):
    """The initial queued status retains warnings from the preparation result."""
    store = JobStore(tmp_path)
    prepared = request()
    prepared.payload["warnings"] = [{
        "code": "CHAMPION_PAGE_CAP_EXCEEDED",
        "slideKey": "slide_37_champions",
        "configuredCap": 1,
        "requiredPages": 2,
    }]

    record, deduplicated = store.create_or_get(prepared)

    assert deduplicated is False
    assert record.warnings[0].to_public_dict()["requiredPages"] == 2
    assert store.load(record.job_id).warnings == record.warnings


@pytest.mark.parametrize(
    "patch",
    [
        {"status": "NOT_A_STATUS"},
        {"created_at": "not-a-timestamp"},
        {"created_at": "2026-08-26T12:00:00"},
    ],
)
def test_record_loading_rejects_unknown_status_and_malformed_timestamps(patch):
    """Corrupt persisted status/timestamps fail closed rather than guessing."""
    values = JobRecord(
        job_id="job-1",
        fingerprint="b" * 64,
        chapter_id="chapter-1",
        download_filename="meeting.zip",
        status=JobStatus.QUEUED,
        phase="queued",
        created_at=utc_now(),
    ).to_dict()
    values.update(patch)

    with pytest.raises(ValueError):
        JobRecord.from_dict(values)


@pytest.mark.parametrize(
    ("field", "malformed_value"),
    [
        ("download_filename", "not-a-zip.pptx"),
        ("artifact_path", {"bad": "shape"}),
        ("error_code", 7),
    ],
)
def test_load_rejects_and_listing_isolates_malformed_persisted_typed_fields(
    tmp_path, field, malformed_value
):
    """Typed job.json fields fail closed instead of reaching later consumers."""
    store = JobStore(tmp_path)
    record, _ = store.create_or_get(request())
    job_path = tmp_path / record.job_id / "job.json"
    serialized = json.loads(job_path.read_text(encoding="utf-8"))
    serialized[field] = malformed_value
    job_path.write_text(json.dumps(serialized), encoding="utf-8")

    with pytest.raises(ValueError):
        store.load(record.job_id)
    assert store.list_records() == []
    assert store.find_reusable_by_fingerprint(record.fingerprint) is None


def test_save_does_not_change_immutable_request_json(tmp_path):
    """State saves update job.json only; request.json remains original evidence."""
    store = JobStore(tmp_path)
    record, _ = store.create_or_get(request())
    request_path = tmp_path / record.job_id / "request.json"
    original_request = request_path.read_bytes()
    record.status = JobStatus.RUNNING

    store.save(record)

    assert request_path.read_bytes() == original_request


def test_save_rejects_mutating_request_identity_fields(tmp_path):
    """Mutable state cannot be saved under a different immutable request identity."""
    store = JobStore(tmp_path)
    record, _ = store.create_or_get(request())
    record.chapter_id = "different-chapter"

    with pytest.raises(ValueError, match="immutable request"):
        store.save(record)


def test_create_or_get_does_not_reuse_expired_ready_job(tmp_path):
    """An expired download creates a new work item even with the same input."""
    store = JobStore(tmp_path)
    first, _ = store.create_or_get(request())
    first.status = JobStatus.READY
    first.expires_at = utc_now() - timedelta(seconds=1)
    store.save(first)

    second, deduplicated = store.create_or_get(request())

    assert deduplicated is False
    assert second.job_id != first.job_id


@pytest.mark.parametrize("terminal_status", [JobStatus.FAILED, JobStatus.EXPIRED])
def test_create_or_get_never_reuses_terminal_job(tmp_path, terminal_status):
    """Failed and explicitly expired jobs never suppress a fresh submission."""
    store = JobStore(tmp_path)
    first, _ = store.create_or_get(request())
    first.status = terminal_status
    store.save(first)

    second, deduplicated = store.create_or_get(request())

    assert deduplicated is False
    assert second.job_id != first.job_id


def test_listing_and_deduplication_isolate_corrupt_job_files(tmp_path):
    """One malformed job is ignored without hiding a separately valid job."""
    store = JobStore(tmp_path)
    good, _ = store.create_or_get(request("b" * 64))
    bad, _ = store.create_or_get(request("a" * 64))
    (tmp_path / bad.job_id / "job.json").write_text("{not json", encoding="utf-8")

    assert [record.job_id for record in store.list_records()] == [good.job_id]
    assert store.find_reusable_by_fingerprint("a" * 64) is None
    assert store.find_reusable_by_fingerprint("b" * 64).job_id == good.job_id


def test_listing_is_metadata_only_but_agrees_with_full_load(tmp_path):
    """list_records()/load_metadata() return exactly what the full load() validates."""
    store = JobStore(tmp_path)
    first, _ = store.create_or_get(request("a" * 64))
    second, _ = store.create_or_get(request("b" * 64))
    second.status = JobStatus.RUNNING
    store.save(second)

    listed = store.list_records()

    assert [record.job_id for record in listed] == sorted([first.job_id, second.job_id])
    for record in listed:
        assert record == store.load(record.job_id)
        assert record == store.load_metadata(record.job_id)


def test_listing_survives_unreadable_request_json_but_load_does_not(tmp_path):
    """Corrupt request evidence is caught where it matters: by load() and save()."""
    store = JobStore(tmp_path)
    record, _ = store.create_or_get(request())
    (tmp_path / record.job_id / "request.json").write_text("{not json", encoding="utf-8")

    assert [item.job_id for item in store.list_records()] == [record.job_id]
    with pytest.raises(ValueError):
        store.load(record.job_id)
    with pytest.raises(ValueError):
        store.save(record)


def test_listing_skips_job_folder_missing_request_json(tmp_path):
    """A job.json without its immutable request is still an incomplete folder."""
    store = JobStore(tmp_path)
    record, _ = store.create_or_get(request())
    (tmp_path / record.job_id / "request.json").unlink()

    assert store.list_records() == []
    assert store.find_reusable_by_fingerprint(record.fingerprint) is None
    with pytest.raises(FileNotFoundError):
        store.load_metadata(record.job_id)


def test_create_or_get_serializes_concurrent_same_fingerprint_submissions(tmp_path):
    """Concurrent equal requests observe one shared UUID under the store lock."""
    store = JobStore(tmp_path)
    barrier = threading.Barrier(8)

    def submit():
        barrier.wait()
        return store.create_or_get(request())

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: submit(), range(8)))

    assert {record.job_id for record, _ in results} == {results[0][0].job_id}
    assert sum(deduplicated for _, deduplicated in results) == 7
