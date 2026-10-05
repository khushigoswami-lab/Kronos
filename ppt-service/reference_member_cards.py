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
    *,
    style: str = "reference",
    name_pt: float = 16,
    detail_pt: float = 12,
    caption_lines: Optional[Sequence[int]] = None,
    caption_sizes: Optional[Sequence[float]] = None,
) -> Dict[str, Any]:
    """Pure Python implementation of resolveReferenceMemberCardPageGeometry.

    Calculates card bounds, portrait frames, and text bounding boxes for reference
    member cards inside safe body bounds.

    ``style="lt20"`` (BASE_LAYOUT rect mode only, see ``_lt20_card_geometry``) swaps in the LT20 sizes:
    0.90-aspect portrait rectangles, tighter gaps and Arial 16 / 12 captions. ``name_pt`` / ``detail_pt`` are
    the largest caption sizes and ``caption_lines`` the number of lines (1 or 2) reserved for the name and each
    detail; both are used by the lt20 style only. The default ``"reference"`` style is unchanged.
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
    if style == "lt20":
        return _lt20_card_geometry(count, field_list, bounds_dict, name_pt, detail_pt, caption_lines, caption_sizes)
    if style != "reference":
        raise ValueError("Unknown reference card style")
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


# -- LT20 style (BASE_LAYOUT rect mode) ------------------------------------------------------------------
# Plain 0.90-aspect portrait rectangles, tighter gaps, Arial 16 bold name / Arial 12 detail captions. The row
# patterns are the reference ones: hero (1), 2, 3, 4 in one row; 3+2, 3+3, 4+3, 4+4 with a partial row centred.
LT20_PHOTO_ASPECT = 0.90
LT20_COLUMN_GAP = 0.18
LT20_ROW_GAP = 0.10
LT20_PHOTO_NAME_GAP = 0.10
# Caption boxes hug their measured text height; 0.06in is the owner-approved
# visible clearance between consecutive caption boxes.
LT20_CAPTION_GAP = 0.06
LT20_LINE_FACTOR = 1.2  # text line box height as a multiple of the font size

# The LT20 background is clear from x=0.667..11.567 through y=6.90.  The
# standard grid master begins at y=2.15, but moving its top to 2.00 lets a
# two-row, three-caption page retain the P1.1 portrait floor without entering
# the footer wedge (x > 11.6, y > 5.6).  The n=1 hero deliberately keeps its
# measured sample geometry.
LT20_GRID_TOP = 2.00
LT20_GRID_BOTTOM = 6.90

# Measured from the outer light-gray edge of the diagonal navy/orange footer
# band in the LT20 chrome asset 6e397d60-a6d2-4ca4-b857-83b73a75ff49
# (1600x900, ``BNI PPT_05_OCT.pptx`` / ppt/media/image2.jpeg).  Across the
# right-most standard grid edge (x=11.567in), the band starts at y=6.18in.
# It is diagonal, so each card artifact must reserve a full 0.10in before the
# band height at its own right edge.
LT20_FOOTER_BAND_TOP_EDGE = (
    (6.00, 8.66), (9.00, 7.31), (11.567, 6.18), (13.333, 5.43),
)
LT20_FOOTER_BAND_CLEARANCE = 0.10

# Hero (n = 1), measured from the owner's sample slides 3 and 6 (13.333 x 7.5 in) against the 0.667 / 2.15 slot.
LT20_HERO_ASPECT = 0.817
LT20_HERO_PHOTO_DX = 0.432
LT20_HERO_PHOTO_DY = 0.048
LT20_HERO_PHOTO_MAX_H = 3.979
LT20_HERO_PHOTO_VERTICAL_MARGIN = 0.10
LT20_HERO_TEXT_GAP = 0.755
LT20_HERO_NAME = {"dy": 1.283, "h": 0.729, "pt": 45}
# Detail lines in order: (offset from the slot top, box height). Size follows the field, not the position.
LT20_HERO_DETAILS = ((2.112, 0.542), (2.754, 0.542))
LT20_HERO_DETAIL_PT = {"company": 30}
LT20_HERO_DETAIL_PT_DEFAULT = 25


def lt20_line_height(point_size: float) -> float:
    return float(point_size) * LT20_LINE_FACTOR / 72.0


def lt20_grid_shape(count: int):
    """``(columns, row_counts)`` of the LT20 grid for 2..8 people (same patterns as the reference style)."""
    columns = count if count <= 4 else (3 if count <= 6 else 4)
    row_counts = [count] if count <= 4 else [columns, count - columns]
    return columns, row_counts


def lt20_card_width(count: int, bounds: Dict[str, float]) -> float:
    """Width of one card (and of its captions) for 2..8 people inside ``bounds``."""
    columns, _ = lt20_grid_shape(count)
    return (bounds["w"] - LT20_COLUMN_GAP * (columns - 1)) / columns


def _lt20_footer_band_top_at(right_edge: float) -> float:
    """Measured footer-band height at ``right_edge`` for the standard LT20 master."""
    for (left_x, left_y), (right_x, right_y) in zip(
        LT20_FOOTER_BAND_TOP_EDGE, LT20_FOOTER_BAND_TOP_EDGE[1:],
    ):
        if right_edge <= right_x:
            ratio = (right_edge - left_x) / (right_x - left_x)
            return left_y + ratio * (right_y - left_y)
    return LT20_FOOTER_BAND_TOP_EDGE[-1][1]


def _shift_lt20_grid_above_footer(cards: Sequence[Dict[str, Any]]) -> None:
    """Move a standard LT20 grid upward only as far as its diagonal footer requires."""
    shift_y = 0.0
    for card in cards:
        for box in (card["portrait"]["bbox"], *(entry["bbox"] for entry in card["text"])):
            limit = _lt20_footer_band_top_at(box["x"] + box["w"]) - LT20_FOOTER_BAND_CLEARANCE
            shift_y = min(shift_y, limit - (box["y"] + box["h"]))
    if shift_y >= 0:
        return
    for card in cards:
        card["bbox"]["y"] = _round_coord(card["bbox"]["y"] + shift_y)
        card["portrait"]["bbox"]["y"] = _round_coord(card["portrait"]["bbox"]["y"] + shift_y)
        for entry in card["text"]:
            entry["bbox"]["y"] = _round_coord(entry["bbox"]["y"] + shift_y)


def _lt20_hero_geometry(field_list, b):
    photo_h = min(LT20_HERO_PHOTO_MAX_H, b["h"] - LT20_HERO_PHOTO_VERTICAL_MARGIN)
    photo_w = LT20_HERO_ASPECT * photo_h
    photo = _bounds(b["x"] + LT20_HERO_PHOTO_DX, b["y"] + LT20_HERO_PHOTO_DY, photo_w, photo_h)
    text_x = photo["x"] + photo["w"] + LT20_HERO_TEXT_GAP
    text_w = b["x"] + b["w"] - text_x
    if photo_h <= 0 or text_w <= 0:
        raise ValueError("Reference cards do not fit the selected body")
    text = [{"field": "name", "bbox": _bounds(text_x, b["y"] + LT20_HERO_NAME["dy"], text_w, LT20_HERO_NAME["h"]),
             "max_pt": LT20_HERO_NAME["pt"], "lines": 1, "hero": True}]
    for idx, field in enumerate(field_list[:len(LT20_HERO_DETAILS)]):
        dy, height = LT20_HERO_DETAILS[idx]
        text.append({"field": field, "bbox": _bounds(text_x, b["y"] + dy, text_w, height),
                     "max_pt": LT20_HERO_DETAIL_PT.get(field, LT20_HERO_DETAIL_PT_DEFAULT), "lines": 1, "hero": True})
    return {"rows": [1], "cards": [{"index": 0, "bbox": _bounds(b["x"], b["y"], b["w"], b["h"]),
                                    "portrait": {"bbox": photo}, "text": text}]}


def _lt20_card_geometry(count, field_list, b, name_pt, detail_pt, caption_lines, caption_sizes):
    if count == 1:
        return _lt20_hero_geometry(field_list, b)
    # All rect-mode member-grid families share the measured LT20 master body.
    # Expand that body only vertically, keeping its x/width and every custom
    # layout's non-standard bounds intact.
    standard_lt20_body = (
        abs(b["x"] - 0.667) <= 0.001
        and abs(b["y"] - 2.15) <= 0.001
        and abs(b["w"] - 10.9) <= 0.001
        and abs(b["h"] - 4.15) <= 0.001
    )
    if standard_lt20_body:
        b = _bounds(b["x"], LT20_GRID_TOP, b["w"], LT20_GRID_BOTTOM - LT20_GRID_TOP)
    maximum_sizes = [float(name_pt)] + [float(detail_pt)] * len(field_list)
    point_sizes = list(caption_sizes) if caption_sizes is not None else maximum_sizes
    lines = list(caption_lines) if caption_lines is not None else [1] * len(point_sizes)
    if (
        len(lines) != len(point_sizes)
        or any(n not in (1, 2) for n in lines)
        or any(not isinstance(size, (int, float)) or not math.isfinite(size) or size <= 0 for size in point_sizes)
    ):
        raise ValueError("caption sizes and lines must describe every name and detail caption")
    caption_h = (
        LT20_PHOTO_NAME_GAP
        + sum(n * lt20_line_height(pt) for n, pt in zip(lines, point_sizes))
        + LT20_CAPTION_GAP * (len(point_sizes) - 1)
    )
    columns, row_counts = lt20_grid_shape(count)
    card_w = lt20_card_width(count, b)
    row_h_avail = (b["h"] - LT20_ROW_GAP * (len(row_counts) - 1)) / len(row_counts)
    photo_h = min(row_h_avail - caption_h, card_w / LT20_PHOTO_ASPECT)
    if photo_h <= 0 or card_w <= 0:
        raise ValueError("Reference cards do not fit the selected body")
    photo_w = photo_h * LT20_PHOTO_ASPECT
    block_h = len(row_counts) * (photo_h + caption_h) + (len(row_counts) - 1) * LT20_ROW_GAP
    top = b["y"] + (b["h"] - block_h) / 2
    cards: List[Dict[str, Any]] = []
    for row_idx, row_count in enumerate(row_counts):
        row_w = row_count * card_w + (row_count - 1) * LT20_COLUMN_GAP
        row_x = b["x"] + (b["w"] - row_w) / 2
        row_y = top + row_idx * (photo_h + caption_h + LT20_ROW_GAP)
        for col in range(row_count):
            card_x = row_x + col * (card_w + LT20_COLUMN_GAP)
            portrait = _bounds(card_x + (card_w - photo_w) / 2, row_y, photo_w, photo_h)
            y = row_y + photo_h + LT20_PHOTO_NAME_GAP
            text = []
            for field, pt, n in zip(["name"] + list(field_list), point_sizes, lines):
                height = n * lt20_line_height(pt)
                text.append({"field": field, "bbox": _bounds(card_x, y, card_w, height), "max_pt": pt, "lines": n})
                y += height + LT20_CAPTION_GAP
            cards.append({"index": len(cards), "bbox": _bounds(card_x, row_y, card_w, photo_h + caption_h),
                          "portrait": {"bbox": portrait}, "text": text})
    if standard_lt20_body:
        _shift_lt20_grid_above_footer(cards)
    return {"rows": row_counts, "cards": cards}
