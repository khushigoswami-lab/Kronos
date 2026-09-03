"""Safe construction and atomic publication of ZIP-only PPT downloads."""

from __future__ import annotations

import hashlib
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable
from zipfile import ZIP_STORED, ZipFile

from .models import ExternalAttachment


MAX_ARTIFACT_BYTES = 5 * 1024 * 1024 * 1024
COPY_CHUNK_SIZE = 1024 * 1024
_JOB_ID_RE = re.compile(r"[A-Za-z0-9_-]+\Z")
_ATTACHMENT_MEMBER_RE = re.compile(r"presentations/[A-Za-z0-9_-]+\.pptx\Z")


class BundleValidationError(ValueError):
    """Raised when inputs cannot safely become a downloadable bundle."""


class ArtifactTooLargeError(BundleValidationError):
    """Raised when a complete ZIP exceeds the managed artifact ceiling."""


@dataclass(frozen=True)
class PublishedArtifact:
    path: Path
    size: int
    etag: str


def publish_bundle(
    job_id: str,
    main_pptx: str | Path,
    attachments: Iterable[ExternalAttachment],
    downloads_dir: str | Path,
    *,
    allowed_attachment_roots: Iterable[str | Path] | None = None,
    max_artifact_bytes: int = MAX_ARTIFACT_BYTES,
) -> PublishedArtifact:
    """Build, verify, hash, and atomically publish one ZIP artifact.

    Attachment paths are accepted only when their resolved source sits under an
    explicitly injected mounted root.  No partial or failed final output remains.
    """
    downloads = _prepare_downloads_dir(downloads_dir)
    temp_path, final_path = _output_paths(downloads, job_id)
    try:
        if isinstance(max_artifact_bytes, bool) or not isinstance(max_artifact_bytes, int) or max_artifact_bytes < 1:
            raise ValueError("max_artifact_bytes must be a positive integer")
        expected_attachments = list(attachments)
        _validate_main_pptx(main_pptx)
        allowed_roots = _resolved_roots(allowed_attachment_roots)
        validated_attachments = _validate_attachments(expected_attachments, allowed_roots)
        expected_members = ["main.pptx", *[attachment.member_name for attachment, _ in validated_attachments]]

        with ZipFile(temp_path, "w", compression=ZIP_STORED, allowZip64=True) as archive:
            archive.write(main_pptx, "main.pptx")
            for attachment, source_path in validated_attachments:
                _copy_attachment(archive, attachment, source_path, allowed_roots)

        with ZipFile(temp_path, "r") as archive:
            if archive.testzip() is not None:
                raise BundleValidationError("ZIP integrity verification failed")
            _verify_expected_members(archive, expected_members)
            if archive.getinfo("main.pptx").file_size <= 0:
                raise BundleValidationError("main.pptx must be non-empty")

        size = temp_path.stat().st_size
        if size > max_artifact_bytes:
            raise ArtifactTooLargeError("ZIP artifact exceeds the 5 GiB storage ceiling")
        etag = _sha256_file(temp_path)
        os.replace(temp_path, final_path)
        return PublishedArtifact(path=final_path, size=size, etag=etag)
    except Exception:
        _cleanup_outputs(temp_path, final_path)
        raise


def _prepare_downloads_dir(downloads_dir: str | Path) -> Path:
    downloads = Path(downloads_dir)
    downloads.mkdir(parents=True, exist_ok=True)
    if not downloads.is_dir():
        raise BundleValidationError("downloads_dir must be a directory")
    return downloads.resolve()


def _output_paths(downloads: Path, job_id: str) -> tuple[Path, Path]:
    if not isinstance(job_id, str) or not _JOB_ID_RE.fullmatch(job_id):
        raise BundleValidationError("job_id must be a safe filename component")
    final_path = downloads / f"{job_id}.zip"
    temp_path = downloads / f"{job_id}.zip.tmp"
    return temp_path, final_path


def _validate_main_pptx(main_pptx: str | Path) -> Path:
    source = Path(main_pptx)
    if source.suffix.lower() != ".pptx":
        raise BundleValidationError("main_pptx must be a .pptx file")
    try:
        if not source.is_file() or source.stat().st_size <= 0:
            raise BundleValidationError("main_pptx must be a readable non-empty file")
        with source.open("rb") as handle:
            if not handle.read(1):
                raise BundleValidationError("main_pptx must be a readable non-empty file")
    except OSError as exc:
        raise BundleValidationError("main_pptx must be a readable non-empty file") from exc
    return source


def _validate_attachments(
    attachments: list[ExternalAttachment], allowed_roots: tuple[Path, ...]
) -> list[tuple[ExternalAttachment, Path]]:
    if attachments and not allowed_roots:
        raise BundleValidationError("allowed_attachment_roots is required for attachments")
    member_names: set[str] = set()
    validated: list[tuple[ExternalAttachment, Path]] = []
    for attachment in attachments:
        if not isinstance(attachment, ExternalAttachment):
            raise BundleValidationError("attachments must be ExternalAttachment values")
        if not _ATTACHMENT_MEMBER_RE.fullmatch(attachment.member_name):
            raise BundleValidationError("attachment member_name is not permitted")
        if attachment.member_name in member_names:
            raise BundleValidationError("attachment member_name must be unique")
        member_names.add(attachment.member_name)
        source_path = _validate_attachment_source(attachment, Path(attachment.source_path), allowed_roots)
        validated.append((attachment, source_path))
    return validated


def _resolved_roots(allowed_attachment_roots: Iterable[str | Path] | None) -> tuple[Path, ...]:
    if allowed_attachment_roots is None:
        return ()
    roots: list[Path] = []
    for root in allowed_attachment_roots:
        try:
            resolved = Path(root).resolve(strict=True)
        except (OSError, RuntimeError) as exc:
            raise BundleValidationError("allowed attachment root is unavailable") from exc
        if not resolved.is_dir():
            raise BundleValidationError("allowed attachment root must be a directory")
        roots.append(resolved)
    return tuple(roots)


def _validate_attachment_source(
    attachment: ExternalAttachment, source_path: Path, allowed_roots: tuple[Path, ...]
) -> Path:
    if source_path.suffix.lower() != ".pptx":
        raise BundleValidationError("attachment source must be a .pptx file")
    try:
        resolved = source_path.resolve(strict=True)
        if not resolved.is_file() or not any(resolved.is_relative_to(root) for root in allowed_roots):
            raise BundleValidationError("attachment source is outside allowed mounted roots")
        stat = resolved.stat()
        if stat.st_size != attachment.size or stat.st_mtime_ns != attachment.mtime_ns:
            raise BundleValidationError("attachment source changed after submission")
        if stat.st_size <= 0:
            raise BundleValidationError("attachment source must be non-empty")
        with resolved.open("rb") as handle:
            if not handle.read(1):
                raise BundleValidationError("attachment source must be readable and non-empty")
    except OSError as exc:
        raise BundleValidationError("attachment source is unavailable") from exc
    return resolved


def _copy_attachment(
    archive: ZipFile, attachment: ExternalAttachment, source_path: Path, allowed_roots: tuple[Path, ...]
) -> None:
    """Copy one attachment from one validated descriptor without buffering it whole."""
    source_path = _validate_attachment_source(attachment, source_path, allowed_roots)
    try:
        with source_path.open("rb") as source:
            before = os.fstat(source.fileno())
            if not _matches_attachment_metadata(before, attachment):
                raise BundleValidationError("attachment source changed after submission")
            copied = 0
            with archive.open(attachment.member_name, "w", force_zip64=True) as destination:
                while chunk := source.read(COPY_CHUNK_SIZE):
                    copied += len(chunk)
                    destination.write(chunk)
            after = os.fstat(source.fileno())
        if copied != attachment.size or not _matches_attachment_metadata(after, attachment):
            raise BundleValidationError("attachment source changed during copy")
        if _validate_attachment_source(attachment, Path(attachment.source_path), allowed_roots) != source_path:
            raise BundleValidationError("attachment source changed during copy")
    except OSError as exc:
        raise BundleValidationError("attachment source is unavailable") from exc


def _matches_attachment_metadata(stat: os.stat_result, attachment: ExternalAttachment) -> bool:
    return stat.st_size == attachment.size and stat.st_mtime_ns == attachment.mtime_ns


def _verify_expected_members(archive: ZipFile, expected_members: list[str]) -> None:
    if archive.namelist() != expected_members:
        raise BundleValidationError("ZIP member verification failed")
    for member_name in expected_members:
        if archive.getinfo(member_name).compress_type != ZIP_STORED:
            raise BundleValidationError("ZIP members must use store mode")


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def _cleanup_outputs(temp_path: Path, final_path: Path) -> None:
    for path in (temp_path, final_path):
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass
