"""Reference member card page geometry.

Translates the normative TypeScript resolveReferenceMemberCardPageGeometry algorithm
from src/lib/ppt/member-card-layouts.ts into pure Python.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Sequence, Union

DEFAULT_SAFE_CONTENT_BOUNDS: Dict[str, float] = {
    "x": 0.66665,
    "y": 1.35,
    "w": 11.9997,
    "h": 4.95,
}


def _round_coord(value: float) -> float:
    return round(float(value), 5)


def _bounds(x: float, y: float, w: float, h: float) -> Dict[str, float]:
    return {
        "x": _round_coord(x),
        "y": _round_coord(y),
        "w": _round_coord(w),
        "h": _round_coord(h),
    }


def _extract_bounds(content_bounds: Any) -> Dict[str, float]:
    if content_bounds is None:
        return dict(DEFAULT_SAFE_CONTENT_BOUNDS)

    try:
        if isinstance(content_bounds, dict):
            bx = float(content_bounds["x"])
            by = float(content_bounds["y"])
            bw = float(content_bounds["w"])
            bh = float(content_bounds["h"])
        else:
            bx = float(getattr(content_bounds, "x"))
            by = float(getattr(content_bounds, "y"))
            bw = float(getattr(content_bounds, "w"))
            bh = float(getattr(content_bounds, "h"))
    except (KeyError, AttributeError, TypeError, ValueError):
        raise ValueError("Reference body must have positive finite bounds")

    if (
        not (math.isfinite(bx) and math.isfinite(by) and math.isfinite(bw) and math.isfinite(bh))
        or bw <= 0
        or bh <= 0
    ):
        raise ValueError("Reference body must have positive finite bounds")

    return {
        "x": _round_coord(bx),
        "y": _round_coord(by),
        "w": _round_coord(bw),
        "h": _round_coord(bh),
    }


def reference_card_geometry(
    count: int,
    fields: Sequence[str],
    content_bounds: Optional[Union[Dict[str, float], Any]] = None,
) -> Dict[str, Any]:
    """Pure Python implementation of resolveReferenceMemberCardPageGeometry.

    Calculates card bounds, portrait frames, and text bounding boxes for reference
    member cards inside safe body bounds.
    """
    if not isinstance(count, int) or isinstance(count, bool) or count < 1 or count > 8:
        raise ValueError("Reference member count must be between 1 and 8")

    if not isinstance(fields, (list, tuple)):
        raise ValueError("Reference captions require up to two distinct details")

    field_list = list(fields)
    if (
        len(field_list) > 2
        or len(set(field_list)) != len(field_list)
        or any(f == "name" for f in field_list)
    ):
        raise ValueError("Reference captions require up to two distinct details")

    bounds_dict = _extract_bounds(content_bounds)
    bx = bounds_dict["x"]
    by = bounds_dict["y"]
    bw = bounds_dict["w"]
    bh = bounds_dict["h"]

    if count == 1:
        photo_height = min(bh, bw * 0.33 / 0.8)
        photo_width = photo_height * 0.8
        photo = _bounds(bx, by + (bh - photo_height) / 2, photo_width, photo_height)
        text_x = photo["x"] + photo["w"] + 0.45
        text_width = bx + bw - text_x
        text_height = 0.82 + len(field_list) * 0.84
        if text_width <= 0:
            raise ValueError("Reference cards do not fit the selected body")
        text_scale = min(1.0, bh / text_height)
        text_y = by + (bh - text_height * text_scale) / 2
        text = [
            {"field": "name", "bbox": _bounds(text_x, text_y, text_width, 0.82 * text_scale)},
            *[
                {"field": f, "bbox": _bounds(text_x, text_y + (0.94 + idx * 0.84) * text_scale, text_width, 0.72 * text_scale)}
                for idx, f in enumerate(field_list)
            ],
        ]
        return {
            "rows": [1],
            "cards": [
                {
                    "index": 0,
                    "bbox": _bounds(bx, by, bw, bh),
                    "portrait": {"bbox": photo},
                    "text": text,
                }
            ],
        }

    columns = count if count <= 4 else (3 if count <= 6 else 4)
    row_counts = [count] if count <= 4 else [columns, count - columns]
    gap = 0.18
    card_width = (bw - gap * (columns - 1)) / columns
    card_height = (bh - gap * (len(row_counts) - 1)) / len(row_counts)
    caption_height = (len(field_list) + 1) * 0.28 + len(field_list) * 0.035
    photo_height = min(card_height - caption_height - 0.07, card_width * 0.88 / 0.8)

    if photo_height <= 0 or card_width <= 0:
        raise ValueError("Reference cards do not fit the selected body")

    photo_width = photo_height * 0.8
    cards: List[Dict[str, Any]] = []

    for row_idx, row_count in enumerate(row_counts):
        row_width = row_count * card_width + (row_count - 1) * gap
        row_x = bx + (bw - row_width) / 2
        row_y = by + row_idx * (card_height + gap)
        for col in range(row_count):
            card = _bounds(row_x + col * (card_width + gap), row_y, card_width, card_height)
            group_y = card["y"] + max(0.0, (card["h"] - photo_height - caption_height - 0.07) / 2)
            portrait = _bounds(card["x"] + (card["w"] - photo_width) / 2, group_y, photo_width, photo_height)
            caption_y = portrait["y"] + portrait["h"] + 0.07
            all_fields = ["name"] + field_list
            text = [
                {"field": f, "bbox": _bounds(card["x"], caption_y + idx * 0.315, card["w"], 0.28)}
                for idx, f in enumerate(all_fields)
            ]
            cards.append(
                {
                    "index": len(cards),
                    "bbox": card,
                    "portrait": {"bbox": portrait},
                    "text": text,
                }
            )

    return {"rows": row_counts, "cards": cards}
