"""Validate renderer-consumed local asset paths against server-owned roots."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Iterable


_URL_RE = re.compile(r"^(?:https?://|data:|blob:)", re.IGNORECASE)
_SCALAR_ASSET_FIELDS = frozenset(
    {
        "photo",
        "image",
        "company_logo",
        "logo",
        "icon_path",
        "video_path",
        "media_path",
        "pptx_path",
        "audio_file",
        "productServiceVideo",
    }
)
_LIST_ASSET_FIELDS = frozenset({"productPhotos"})
_MAPPING_ASSET_FIELDS = frozenset({"sponsor_videos"})


class AssetValidationError(ValueError):
    """A renderer asset is missing, non-regular, or outside configured roots."""


def _is_url(value: str) -> bool:
    return bool(_URL_RE.match(value))


def _validate_local_file(value: str, allowed_roots: tuple[Path, ...]) -> str:
    if _is_url(value):
        return value
    try:
        candidate = Path(value).resolve(strict=True)
    except (OSError, RuntimeError) as exc:
        raise AssetValidationError("renderer asset is unavailable") from exc
    if not candidate.is_file():
        raise AssetValidationError("renderer asset is unavailable")
    for root in allowed_roots:
        try:
            candidate.relative_to(root)
            return str(candidate)
        except ValueError:
            continue
    raise AssetValidationError("renderer asset is unavailable")


def validate_renderer_asset_paths(
    payload: dict, allowed_asset_roots: Iterable[str | Path]
) -> dict:
    """Return a payload copy with every supported local asset canonicalized."""
    roots = tuple(Path(root).resolve() for root in allowed_asset_roots)

    def walk(value, field_name: str | None = None):
        if field_name in _SCALAR_ASSET_FIELDS and isinstance(value, str) and value:
            return _validate_local_file(value, roots)
        if field_name in _LIST_ASSET_FIELDS and isinstance(value, list):
            return [
                _validate_local_file(item, roots)
                if isinstance(item, str) and item
                else walk(item)
                for item in value
            ]
        if field_name in _MAPPING_ASSET_FIELDS and isinstance(value, dict):
            return {
                key: _validate_local_file(item, roots)
                if isinstance(item, str) and item
                else walk(item)
                for key, item in value.items()
            }
        if isinstance(value, dict):
            return {key: walk(item, key) for key, item in value.items()}
        if isinstance(value, list):
            return [walk(item) for item in value]
        return value

    return walk(payload)
