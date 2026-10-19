"""Validated, JSON-serializable models for PPT generation jobs."""

from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from enum import Enum
from pathlib import PurePosixPath
from typing import Any, ClassVar


_FINGERPRINT_RE = re.compile(r"[0-9a-f]{64}\Z")
_DRIVE_PREFIX_RE = re.compile(r"[A-Za-z]:")


def utc_now() -> datetime:
    """Return an aware timestamp normalized to UTC."""
    return datetime.now(timezone.utc)


def _require_string(value: object, name: str) -> str:
    if not isinstance(value, str) or not value:
        raise ValueError(f"{name} must be a non-empty string")
    return value


def _require_fingerprint(value: object) -> str:
    value = _require_string(value, "fingerprint")
    if not _FINGERPRINT_RE.fullmatch(value):
        raise ValueError("fingerprint must be 64 lowercase hexadecimal characters")
    return value


def _require_zip_filename(value: object) -> str:
    value = _require_string(value, "download_filename")
    if not value.lower().endswith(".zip"):
        raise ValueError("download_filename must name a ZIP file")
    return value


def _require_optional_string(value: object, name: str) -> str | None:
    if value is not None and not isinstance(value, str):
        raise ValueError(f"{name} must be a string or null")
    return value


def _require_non_negative_int(
    value: object, name: str, *, nullable: bool = False
) -> int | None:
    if value is None and nullable:
        return value
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        suffix = " or null" if nullable else ""
        raise ValueError(f"{name} must be a non-negative integer{suffix}")
    return value


def _require_timestamp(value: object, name: str) -> datetime:
    if not isinstance(value, datetime) or value.tzinfo is None:
        raise ValueError(f"{name} must be an aware datetime")
    return value.astimezone(timezone.utc)


def _timestamp_from_json(value: object, name: str) -> datetime:
    if not isinstance(value, str):
        raise ValueError(f"{name} must be an ISO-8601 timestamp")
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError as exc:
        raise ValueError(f"{name} must be an ISO-8601 timestamp") from exc
    return _require_timestamp(parsed, name)


def _validate_archive_member_name(value: object) -> str:
    value = _require_string(value, "member_name")
    if "\\" in value or value.startswith("/") or _DRIVE_PREFIX_RE.match(value):
        raise ValueError("member_name must be a relative POSIX archive path")
    parts = value.split("/")
    if any(part in {"", ".", ".."} for part in parts):
        raise ValueError("member_name must not contain empty or traversal segments")
    path = PurePosixPath(value)
    if path.is_absolute() or ".." in path.parts:
        raise ValueError("member_name must be a safe relative archive path")
    return value


def _validate_json_payload(payload: object) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ValueError("payload must be a JSON object")
    try:
        json.dumps(payload, ensure_ascii=False, allow_nan=False)
    except (TypeError, ValueError) as exc:
        raise ValueError("payload must be JSON-compatible") from exc
    return payload


@dataclass(frozen=True)
class ExternalAttachment:
    member_name: str
    source_path: str
    size: int
    mtime_ns: int

    def __post_init__(self) -> None:
        _validate_archive_member_name(self.member_name)
        _require_string(self.source_path, "source_path")
        if isinstance(self.size, bool) or not isinstance(self.size, int) or self.size < 0:
            raise ValueError("size must be a non-negative integer")
        if isinstance(self.mtime_ns, bool) or not isinstance(self.mtime_ns, int) or self.mtime_ns < 0:
            raise ValueError("mtime_ns must be a non-negative integer")

    def to_dict(self) -> dict[str, Any]:
        self.__post_init__()
        return asdict(self)

    @classmethod
    def from_dict(cls, value: object) -> ExternalAttachment:
        if not isinstance(value, dict):
            raise ValueError("attachment must be an object")
        _require_keys(value, {"member_name", "source_path", "size", "mtime_ns"}, "attachment")
        return cls(**value)


@dataclass(frozen=True)
class JobRequest:
    fingerprint: str
    chapter_id: str
    download_filename: str
    payload: dict[str, Any]
    attachments: list[ExternalAttachment]
    contract_version: int = 1

    def __post_init__(self) -> None:
        _require_fingerprint(self.fingerprint)
        _require_string(self.chapter_id, "chapter_id")
        _require_zip_filename(self.download_filename)
        _validate_json_payload(self.payload)
        if not isinstance(self.attachments, list) or not all(
            isinstance(attachment, ExternalAttachment) for attachment in self.attachments
        ):
            raise ValueError("attachments must be a list of ExternalAttachment values")
        if isinstance(self.contract_version, bool) or not isinstance(self.contract_version, int) or self.contract_version < 1:
            raise ValueError("contract_version must be a positive integer")

    def to_dict(self) -> dict[str, Any]:
        self.__post_init__()
        return {
            "fingerprint": self.fingerprint,
            "chapter_id": self.chapter_id,
            "download_filename": self.download_filename,
            "payload": self.payload,
            "attachments": [attachment.to_dict() for attachment in self.attachments],
            "contract_version": self.contract_version,
        }

    @classmethod
    def from_dict(cls, value: object) -> JobRequest:
        if not isinstance(value, dict):
            raise ValueError("request must be an object")
        _require_keys(
            value,
            {"fingerprint", "chapter_id", "download_filename", "payload", "attachments", "contract_version"},
            "request",
        )
        attachments = value["attachments"]
        if not isinstance(attachments, list):
            raise ValueError("attachments must be a list")
        return cls(
            fingerprint=value["fingerprint"],
            chapter_id=value["chapter_id"],
            download_filename=value["download_filename"],
            payload=value["payload"],
            attachments=[ExternalAttachment.from_dict(item) for item in attachments],
            contract_version=value["contract_version"],
        )


class JobStatus(str, Enum):
    QUEUED = "QUEUED"
    RUNNING = "RUNNING"
    READY = "READY"
    FAILED = "FAILED"
    EXPIRED = "EXPIRED"


@dataclass(frozen=True)
class JobWarning:
    """Tagged warning union; each code owns an exact serialized schema."""

    code: str
    slide_key: str | None = None
    configured_cap: int | None = None
    required_pages: int | None = None
    label: str | None = None
    reason: str | None = None
    cutoff_date: str | None = None
    slide_count: int | None = None
    card_count: int | None = None

    SLIDE_CODES: ClassVar[frozenset[str]] = frozenset({
        "SLIDE_OMITTED", "SLIDE_SKIPPED_MISSING_MEDIA",
        "SLIDE_NOT_IN_DECK_ORDER", "ATTACHMENT_MISSING",
        "MEMBERSHIP_TENURE_BLOCKED",
    })

    def __post_init__(self) -> None:
        _require_string(self.code, "warning code")
        if self.code == "STATS_CARDS_PRESENT":
            if any(value is not None for value in (
                self.slide_key, self.configured_cap, self.required_pages,
                self.label, self.reason, self.cutoff_date,
            )):
                raise ValueError("stats cards warning has an invalid schema")
            _require_non_negative_int(self.slide_count, "warning slideCount")
            _require_non_negative_int(self.card_count, "warning cardCount")
            return
        if self.slide_count is not None or self.card_count is not None:
            raise ValueError("legacy warning has an invalid schema")
        _require_string(self.slide_key, "warning slide_key")
        if self.code in self.SLIDE_CODES:
            _require_string(self.label, "warning label")
            _require_string(self.reason, "warning reason")
            if self.cutoff_date is not None and not isinstance(self.cutoff_date, str):
                raise ValueError("warning cutoff_date must be a string")
            if self.configured_cap is not None or self.required_pages is not None:
                raise ValueError("slide warning has an invalid schema")
            return
        if self.code != "CHAMPION_PAGE_CAP_EXCEEDED":
            raise ValueError("warning code is not recognized")
        if self.label is not None or self.reason is not None or self.cutoff_date is not None:
            raise ValueError("champion warning has an invalid schema")
        _require_non_negative_int(self.configured_cap, "warning configured_cap")
        _require_non_negative_int(self.required_pages, "warning required_pages")
        if self.configured_cap < 1:
            raise ValueError("warning configured_cap must be positive")
        if self.required_pages <= self.configured_cap:
            raise ValueError("warning required_pages must exceed configured_cap")

    def to_dict(self) -> dict[str, Any]:
        self.__post_init__()
        if self.code == "STATS_CARDS_PRESENT":
            return {"code": self.code, "slideCount": self.slide_count, "cardCount": self.card_count}
        if self.code in self.SLIDE_CODES:
            res: dict[str, Any] = {
                "code": self.code, "slide_key": self.slide_key,
                "label": self.label, "reason": self.reason,
            }
            if self.cutoff_date is not None:
                res["cutoff_date"] = self.cutoff_date
            return res
        return {
            "code": self.code,
            "slide_key": self.slide_key,
            "configured_cap": self.configured_cap,
            "required_pages": self.required_pages,
        }

    def to_public_dict(self) -> dict[str, Any]:
        self.__post_init__()
        if self.code == "STATS_CARDS_PRESENT":
            return {"code": self.code, "slideCount": self.slide_count, "cardCount": self.card_count}
        if self.code in self.SLIDE_CODES:
            res: dict[str, Any] = {
                "code": self.code, "slideKey": self.slide_key,
                "label": self.label, "reason": self.reason,
            }
            if self.cutoff_date is not None:
                res["cutoffDate"] = self.cutoff_date
            return res
        return {
            "code": self.code,
            "slideKey": self.slide_key,
            "configuredCap": self.configured_cap,
            "requiredPages": self.required_pages,
        }

    @classmethod
    def from_dict(cls, value: object) -> JobWarning:
        if not isinstance(value, dict):
            raise ValueError("warning must be an object")
        _require_string(value.get("code"), "warning code")
        if value["code"] == "STATS_CARDS_PRESENT":
            _require_keys(value, {"code", "slideCount", "cardCount"}, "warning")
            return cls(code=value["code"], slide_count=value["slideCount"], card_count=value["cardCount"])
        if value.get("code") in cls.SLIDE_CODES:
            actual = set(value)
            if not (actual == {"code", "slide_key", "label", "reason"} or actual == {"code", "slide_key", "label", "reason", "cutoff_date"}):
                raise ValueError("warning has an invalid schema")
        else:
            _require_keys(value, {"code", "slide_key", "configured_cap", "required_pages"}, "warning")
        return cls(**value)

    @classmethod
    def from_public_dict(cls, value: object) -> JobWarning:
        if not isinstance(value, dict):
            raise ValueError("public warning must be an object")
        _require_string(value.get("code"), "warning code")
        if value["code"] == "STATS_CARDS_PRESENT":
            _require_keys(value, {"code", "slideCount", "cardCount"}, "public warning")
            return cls(code=value["code"], slide_count=value["slideCount"], card_count=value["cardCount"])
        if value.get("code") in cls.SLIDE_CODES:
            actual = set(value)
            if not (actual == {"code", "slideKey", "label", "reason"} or actual == {"code", "slideKey", "label", "reason", "cutoffDate"}):
                raise ValueError("public warning has an invalid schema")
            return cls(code=value["code"], slide_key=value["slideKey"],
                       label=value["label"], reason=value["reason"],
                       cutoff_date=value.get("cutoffDate"))
        _require_keys(value, {"code", "slideKey", "configuredCap", "requiredPages"}, "public warning")
        return cls(
            code=value["code"],
            slide_key=value["slideKey"],
            configured_cap=value["configuredCap"],
            required_pages=value["requiredPages"],
        )


@dataclass
class JobRecord:
    job_id: str
    fingerprint: str
    chapter_id: str
    download_filename: str
    status: JobStatus
    phase: str
    created_at: datetime
    attempt: int = 0
    started_at: datetime | None = None
    completed_at: datetime | None = None
    expires_at: datetime | None = None
    slides_count: int | None = None
    slide_keys: list[str | None] = field(default_factory=list)
    artifact_path: str | None = None
    artifact_size: int | None = None
    etag: str | None = None
    error_code: str | None = None
    error_message: str | None = None
    diagnostic_id: str | None = None
    warnings: list[JobWarning] = field(default_factory=list)

    _TIMESTAMP_FIELDS: ClassVar[tuple[str, ...]] = (
        "created_at",
        "started_at",
        "completed_at",
        "expires_at",
    )

    def __post_init__(self) -> None:
        _require_string(self.job_id, "job_id")
        _require_fingerprint(self.fingerprint)
        _require_string(self.chapter_id, "chapter_id")
        _require_zip_filename(self.download_filename)
        if not isinstance(self.status, JobStatus):
            raise ValueError("status must be a known JobStatus")
        _require_string(self.phase, "phase")
        _require_timestamp(self.created_at, "created_at")
        for name in self._TIMESTAMP_FIELDS[1:]:
            value = getattr(self, name)
            if value is not None:
                _require_timestamp(value, name)
        _require_non_negative_int(self.attempt, "attempt")
        for name in ("slides_count", "artifact_size"):
            _require_non_negative_int(getattr(self, name), name, nullable=True)
        if not isinstance(self.slide_keys, list) or not all(
            key is None or isinstance(key, str) for key in self.slide_keys
        ):
            raise ValueError("slide_keys must be a list of strings or null values")
        if not isinstance(self.warnings, list) or not all(
            isinstance(warning, JobWarning) for warning in self.warnings
        ):
            raise ValueError("warnings must be a list of JobWarning values")
        for name in (
            "artifact_path",
            "etag",
            "error_code",
            "error_message",
            "diagnostic_id",
        ):
            _require_optional_string(getattr(self, name), name)

    def to_dict(self) -> dict[str, Any]:
        self.__post_init__()
        value = asdict(self)
        value.pop("_TIMESTAMP_FIELDS", None)
        value["status"] = self.status.value
        value["warnings"] = [warning.to_dict() for warning in self.warnings]
        for name in self._TIMESTAMP_FIELDS:
            timestamp = getattr(self, name)
            value[name] = timestamp.astimezone(timezone.utc).isoformat() if timestamp else None
        return value

    @classmethod
    def from_dict(cls, value: object) -> JobRecord:
        if not isinstance(value, dict):
            raise ValueError("job record must be an object")
        values = dict(value)
        values.setdefault("warnings", [])
        _require_keys(values, set(cls.__dataclass_fields__) - {"_TIMESTAMP_FIELDS"}, "job record")
        try:
            values["status"] = JobStatus(values["status"])
        except (TypeError, ValueError) as exc:
            raise ValueError("status must be a known JobStatus") from exc
        for name in cls._TIMESTAMP_FIELDS:
            timestamp = values[name]
            values[name] = _timestamp_from_json(timestamp, name) if timestamp is not None else None
        raw_warnings = values["warnings"]
        if not isinstance(raw_warnings, list):
            raise ValueError("warnings must be a list")
        values["warnings"] = [JobWarning.from_dict(warning) for warning in raw_warnings]
        return cls(**values)


def _require_keys(value: dict[str, Any], expected: set[str], name: str) -> None:
    actual = set(value)
    if actual != expected:
        raise ValueError(f"{name} has an invalid schema")
