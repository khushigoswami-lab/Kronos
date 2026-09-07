"""Validate renderer-consumed local asset paths against server-owned roots."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Iterable


_URL_RE = re.compile(r"^(?:https?://|data:|blob:)", re.IGNORECASE)
_OPTIONAL_SCALAR_ASSET_FIELDS = frozenset(
    {
        "photo",
        "image",
        "company_logo",
        "logo",
        "icon_path",
        "video_path",
        "media_path",
        "audio_file",
        "productServiceVideo",
    }
)
_REQUIRED_SCALAR_ASSET_FIELDS = frozenset({"pptx_path"})
_LIST_ASSET_FIELDS = frozenset({"productPhotos"})
_MAPPING_ASSET_FIELDS = frozenset({"sponsor_videos"})


class AssetValidationError(ValueError):
    """A renderer asset is missing, non-regular, or outside configured roots."""


def _is_url(value: str) -> bool:
    return bool(_URL_RE.match(value))


def _missing_path_is_under_allowed_root(
    value: str, allowed_roots: tuple[Path, ...]
) -> bool:
    try:
        parent = Path(value).parent.resolve(strict=True)
    except (OSError, RuntimeError):
        return False
    return any(parent.is_relative_to(root) for root in allowed_roots)


def _validate_local_file(
    value: str,
    allowed_roots: tuple[Path, ...],
    *,
    allow_missing: bool = False,
) -> str | None:
    if _is_url(value):
        return value
    try:
        candidate = Path(value).resolve(strict=True)
    except FileNotFoundError as exc:
        # Optional fields (photos/videos/audio) must not fail the whole deck when
        # a file or parent folder is missing on staging. Required fields (pptx)
        # still raise.
        if allow_missing:
            return None
        raise AssetValidationError("renderer asset is unavailable") from exc
    except (OSError, RuntimeError) as exc:
        if allow_missing:
            return None
        raise AssetValidationError("renderer asset is unavailable") from exc
    if not candidate.is_file():
        if allow_missing:
            return None
        raise AssetValidationError("renderer asset is unavailable")
    for root in allowed_roots:
        try:
            candidate.relative_to(root)
            return str(candidate)
        except ValueError:
            continue
    if allow_missing:
        # Outside allowed roots — blank optional media rather than failing the job.
        return None
    raise AssetValidationError("renderer asset is unavailable")


def validate_renderer_asset_paths(
    payload: dict, allowed_asset_roots: Iterable[str | Path]
) -> dict:
    """Return a payload copy with every supported local asset canonicalized."""
    roots = tuple(Path(root).resolve() for root in allowed_asset_roots)

    def walk(value, field_name: str | None = None):
        if field_name in _REQUIRED_SCALAR_ASSET_FIELDS and isinstance(value, str) and value:
            return _validate_local_file(value, roots)
        if field_name in _OPTIONAL_SCALAR_ASSET_FIELDS and isinstance(value, str) and value:
            return _validate_local_file(value, roots, allow_missing=True) or ""
        if field_name in _LIST_ASSET_FIELDS and isinstance(value, list):
            validated = []
            for item in value:
                result = (
                    _validate_local_file(item, roots, allow_missing=True)
                    if isinstance(item, str) and item
                    else walk(item)
                )
                if result is not None:
                    validated.append(result)
            return validated
        if field_name in _MAPPING_ASSET_FIELDS and isinstance(value, dict):
            validated = {}
            for key, item in value.items():
                result = (
                    _validate_local_file(item, roots, allow_missing=True)
                    if isinstance(item, str) and item
                    else walk(item)
                )
                if result is not None:
                    validated[key] = result
            return validated
        if isinstance(value, dict):
            return {key: walk(item, key) for key, item in value.items()}
        if isinstance(value, list):
            return [walk(item) for item in value]
        return value

    return walk(payload)
