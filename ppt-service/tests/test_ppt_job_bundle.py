"""Behavioral tests for safe, ZIP-only PPT job downloads."""

import hashlib
import os
import sys
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from ppt_jobs.bundle import ArtifactTooLargeError, BundleValidationError, publish_bundle  # noqa: E402
from ppt_jobs.models import ExternalAttachment  # noqa: E402


def test_publish_without_attachments_stores_only_main_pptx(tmp_path):
    """A regression to compressed or non-ZIP main downloads is observable in the archive."""
    source = tmp_path / "source.pptx"
    source.write_bytes(b"pptx-bytes")

    artifact = publish_bundle("job-1", source, [], tmp_path / "downloads")

    with ZipFile(artifact.path) as archive:
        assert archive.namelist() == ["main.pptx"]
        assert archive.getinfo("main.pptx").compress_type == ZIP_STORED
        assert archive.testzip() is None
    assert artifact.size == artifact.path.stat().st_size
    assert artifact.etag == hashlib.sha256(artifact.path.read_bytes()).hexdigest()


def test_publish_with_attachment_preserves_validated_relative_member_name(tmp_path):
    """A regression that rewrites or drops an approved mounted attachment is caught."""
    allowed_root = tmp_path / "mounted"
    allowed_root.mkdir()
    main = tmp_path / "main.pptx"
    main.write_bytes(b"main")
    attachment_path = allowed_root / "guest.pptx"
    attachment_path.write_bytes(b"guest")
    attachment = ExternalAttachment(
        "presentations/slide_12.pptx",
        str(attachment_path),
        5,
        attachment_path.stat().st_mtime_ns,
    )

    artifact = publish_bundle(
        "job-2",
        main,
        [attachment],
        tmp_path / "downloads",
        allowed_attachment_roots=[allowed_root],
    )

    with ZipFile(artifact.path) as archive:
        assert archive.namelist() == ["main.pptx", "presentations/slide_12.pptx"]


def test_publish_accepts_a_generator_of_allowed_attachment_roots(tmp_path):
    """A one-shot root iterable still authorizes the validated mounted attachment."""
    allowed_root = tmp_path / "mounted"
    allowed_root.mkdir()
    main = tmp_path / "main.pptx"
    main.write_bytes(b"main")
    attachment_path = allowed_root / "guest.pptx"
    attachment_path.write_bytes(b"guest")
    attachment = ExternalAttachment(
        "presentations/slide_12.pptx", str(attachment_path), 5, attachment_path.stat().st_mtime_ns
    )

    artifact = publish_bundle(
        "job-generator-roots",
        main,
        [attachment],
        tmp_path / "downloads",
        allowed_attachment_roots=(root for root in [allowed_root]),
    )

    assert artifact.path.exists()


def test_publish_rejects_attachment_changed_during_bounded_copy_and_cleans_outputs(tmp_path, monkeypatch):
    """A source changed after validation cannot produce a downloadable ZIP."""
    allowed_root = tmp_path / "mounted"
    allowed_root.mkdir()
    main = tmp_path / "main.pptx"
    main.write_bytes(b"main")
    attachment_path = allowed_root / "guest.pptx"
    original_content = b"a" * 16_384
    attachment_path.write_bytes(original_content)
    attachment = ExternalAttachment(
        "presentations/slide_12.pptx",
        str(attachment_path),
        len(original_content),
        attachment_path.stat().st_mtime_ns,
    )
    original_open = ZipFile.open
    mutated = False

    class MutatingDestination:
        def __init__(self, handle):
            self._handle = handle

        def __enter__(self):
            self._handle.__enter__()
            return self

        def __exit__(self, *args):
            return self._handle.__exit__(*args)

        def write(self, data):
            nonlocal mutated
            written = self._handle.write(data)
            if not mutated:
                attachment_path.write_bytes(b"b" * len(original_content))
                os.utime(
                    attachment_path,
                    ns=(attachment_path.stat().st_atime_ns, attachment.mtime_ns + 10_000_000_000),
                )
                assert attachment_path.stat().st_mtime_ns != attachment.mtime_ns
                mutated = True
            return written

        def __getattr__(self, name):
            return getattr(self._handle, name)

    def mutate_during_archive_write(archive, name, mode="r", pwd=None, *, force_zip64=False):
        handle = original_open(archive, name, mode, pwd, force_zip64=force_zip64)
        member_name = getattr(name, "filename", name)
        return MutatingDestination(handle) if mode == "w" and member_name == attachment.member_name else handle

    monkeypatch.setattr(ZipFile, "open", mutate_during_archive_write)
    downloads = tmp_path / "downloads"

    with pytest.raises(BundleValidationError, match="changed"):
        publish_bundle("job-mutated", main, [attachment], downloads, allowed_attachment_roots=[allowed_root])

    assert mutated is True
    assert not (downloads / "job-mutated.zip.tmp").exists()
    assert not (downloads / "job-mutated.zip").exists()


def test_publish_rejects_attachment_symlink_escaping_allowed_root(tmp_path):
    """A mounted-root symlink cannot redirect an attachment to an arbitrary file."""
    allowed_root = tmp_path / "mounted"
    allowed_root.mkdir()
    outside_root = tmp_path / "outside"
    outside_root.mkdir()
    main = tmp_path / "main.pptx"
    main.write_bytes(b"main")
    outside_source = outside_root / "guest.pptx"
    outside_source.write_bytes(b"guest")
    attachment_path = allowed_root / "linked-guest.pptx"
    try:
        attachment_path.symlink_to(outside_source)
    except OSError as exc:
        pytest.skip(f"symlinks are unavailable in this test environment: {exc}")
    attachment = ExternalAttachment(
        "presentations/slide_12.pptx", str(attachment_path), 5, attachment_path.stat().st_mtime_ns
    )

    with pytest.raises(BundleValidationError, match="outside"):
        publish_bundle(
            "job-symlink-source", main, [attachment], tmp_path / "downloads", allowed_attachment_roots=[allowed_root]
        )


@pytest.mark.parametrize(
    "member_name",
    [
        "../escape.pptx",
        "presentations/../escape.pptx",
        "presentations/bad.name.pptx",
        "presentations/slide/c2xpZGVfMzRfZWR1Y2F0aW9uX3Nsb3Q.pptx",
        "presentations/power/c2xpZGVfNDZfd2Vla2x5X3ByZXNlbnRhdGlvbg-0.pptx",
    ],
)
def test_publish_rejects_unsafe_attachment_member_and_cleans_outputs(tmp_path, member_name):
    """A traversal or non-contract member cannot leave a downloadable artifact behind."""
    allowed_root = tmp_path / "mounted"
    allowed_root.mkdir()
    main = tmp_path / "main.pptx"
    main.write_bytes(b"main")
    attachment_path = allowed_root / "guest.pptx"
    attachment_path.write_bytes(b"guest")
    attachment = ExternalAttachment(
        "presentations/slide_1.pptx", str(attachment_path), 5, attachment_path.stat().st_mtime_ns
    )
    object.__setattr__(attachment, "member_name", member_name)
    downloads = tmp_path / "downloads"

    with pytest.raises(BundleValidationError):
        publish_bundle("job-3", main, [attachment], downloads, allowed_attachment_roots=[allowed_root])

    assert not (downloads / "job-3.zip.tmp").exists()
    assert not (downloads / "job-3.zip").exists()


def test_publish_accepts_flat_education_and_power_members(tmp_path):
    """The exact flat names emitted by TS satisfy the worker bundle contract."""
    allowed_root = tmp_path / "mounted"
    allowed_root.mkdir()
    main = tmp_path / "main.pptx"
    main.write_bytes(b"main")
    attachments = []
    for member_name, filename in [
        ("presentations/slide_34_education_slot.pptx", "education.pptx"),
        ("presentations/power-slide_46_weekly_presentation-0.pptx", "power.pptx"),
        ("presentations/power-slide_46_weekly_presentation-0-1.pptx", "power-collision.pptx"),
    ]:
        source = allowed_root / filename
        source.write_bytes(b"pptx")
        attachments.append(
            ExternalAttachment(member_name, str(source), source.stat().st_size, source.stat().st_mtime_ns)
        )

    artifact = publish_bundle(
        "job-flat-members",
        main,
        attachments,
        tmp_path / "downloads",
        allowed_attachment_roots=[allowed_root],
    )

    with ZipFile(artifact.path) as archive:
        assert archive.namelist() == ["main.pptx", *(attachment.member_name for attachment in attachments)]


@pytest.mark.parametrize("change", ["missing", "size", "mtime", "outside-root", "empty", "not-pptx"])
def test_publish_rejects_changed_or_untrusted_attachment_and_cleans_outputs(tmp_path, change):
    """A later worker cannot archive a stale, unreadable, empty, or unmounted source."""
    allowed_root = tmp_path / "mounted"
    allowed_root.mkdir()
    outside_root = tmp_path / "outside"
    outside_root.mkdir()
    main = tmp_path / "main.pptx"
    main.write_bytes(b"main")
    attachment_path = allowed_root / "guest.pptx"
    attachment_path.write_bytes(b"guest")
    attachment = ExternalAttachment(
        "presentations/slide_12.pptx",
        str(attachment_path),
        5,
        attachment_path.stat().st_mtime_ns,
    )
    if change == "missing":
        attachment_path.unlink()
    elif change == "size":
        attachment_path.write_bytes(b"changed")
    elif change == "mtime":
        os.utime(attachment_path, ns=(attachment_path.stat().st_atime_ns, attachment.mtime_ns + 10_000_000))
    elif change == "outside-root":
        attachment_path = outside_root / "guest.pptx"
        attachment_path.write_bytes(b"guest")
        attachment = ExternalAttachment(
            "presentations/slide_12.pptx", str(attachment_path), 5, attachment_path.stat().st_mtime_ns
        )
    elif change == "empty":
        attachment_path.write_bytes(b"")
        attachment = ExternalAttachment(
            "presentations/slide_12.pptx", str(attachment_path), 0, attachment_path.stat().st_mtime_ns
        )
    elif change == "not-pptx":
        attachment_path = allowed_root / "guest.pdf"
        attachment_path.write_bytes(b"guest")
        attachment = ExternalAttachment(
            "presentations/slide_12.pptx", str(attachment_path), 5, attachment_path.stat().st_mtime_ns
        )
    downloads = tmp_path / "downloads"

    with pytest.raises(BundleValidationError):
        publish_bundle("job-4", main, [attachment], downloads, allowed_attachment_roots=[allowed_root])

    assert not (downloads / "job-4.zip.tmp").exists()
    assert not (downloads / "job-4.zip").exists()


def test_publish_rejects_duplicate_members_and_cleans_outputs(tmp_path):
    """A duplicate ZIP member is rejected instead of creating an ambiguous download."""
    allowed_root = tmp_path / "mounted"
    allowed_root.mkdir()
    main = tmp_path / "main.pptx"
    main.write_bytes(b"main")
    first = allowed_root / "first.pptx"
    second = allowed_root / "second.pptx"
    first.write_bytes(b"one")
    second.write_bytes(b"two")
    attachments = [
        ExternalAttachment("presentations/slide_1.pptx", str(first), 3, first.stat().st_mtime_ns),
        ExternalAttachment("presentations/slide_1.pptx", str(second), 3, second.stat().st_mtime_ns),
    ]
    downloads = tmp_path / "downloads"

    with pytest.raises(BundleValidationError):
        publish_bundle("job-5", main, attachments, downloads, allowed_attachment_roots=[allowed_root])

    assert not (downloads / "job-5.zip.tmp").exists()
    assert not (downloads / "job-5.zip").exists()


def test_publish_removes_outputs_when_archive_integrity_check_fails(tmp_path, monkeypatch):
    """An archive reported corrupt by the ZIP reader is never published READY."""
    source = tmp_path / "source.pptx"
    source.write_bytes(b"pptx-bytes")
    downloads = tmp_path / "downloads"
    monkeypatch.setattr(ZipFile, "testzip", lambda _: "main.pptx")

    with pytest.raises(BundleValidationError, match="integrity"):
        publish_bundle("job-6", source, [], downloads)

    assert not (downloads / "job-6.zip.tmp").exists()
    assert not (downloads / "job-6.zip").exists()


def test_publish_rejects_new_zip_over_hard_ceiling_and_cleans_outputs(tmp_path):
    """A newly-built ZIP beyond capacity is not atomically promoted to READY."""
    source = tmp_path / "source.pptx"
    source.write_bytes(b"pptx-bytes")
    downloads = tmp_path / "downloads"

    with pytest.raises(ArtifactTooLargeError):
        publish_bundle("job-7", source, [], downloads, max_artifact_bytes=1)

    assert not (downloads / "job-7.zip.tmp").exists()
    assert not (downloads / "job-7.zip").exists()
