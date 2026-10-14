"""
BNI Kronos — R&T Swap Engine
Replaces the 1-2-1s, Referrals, and CEUs stat numbers on Referrals & Testimonials slides.

Success Criteria:
  SC1: numbers change on matched slides only.
  SC2: a misspelled name is listed in notFound and not changed.
  SC3: a name appearing twice goes to duplicates and is not changed.
  SC4: fonts, sizes and positions are unchanged (shape-by-shape compare).
  SC5: the timer video, photo, category, company and tenure stay intact.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from io import BytesIO
from pathlib import Path
from typing import Any, Mapping

from pptx import Presentation
from pptx.util import Inches

log = logging.getLogger(__name__)

STAT_LABEL_121 = {"1-2-1s", "1-2-1", "1:2:1", "1-to-1s", "1 to 1s", "1-2-1's"}
STAT_LABEL_REF = {"referrals", "referral"}
STAT_LABEL_CEU = {"ceus", "ceu"}


def normalize_stat_key(key: str) -> str | None:
    """Normalize stat key to one of 'one_to_ones', 'referrals', 'ceus'."""
    k = key.strip().lower().replace("-", "_").replace(" ", "_")
    if k in {"one_to_ones", "onetoones", "1_2_1s", "1_2_1", "onetoonescount", "one_to_one"}:
        return "one_to_ones"
    if k in {"referrals", "referral", "referralscount"}:
        return "referrals"
    if k in {"ceus", "ceu", "ceuscount"}:
        return "ceus"
    return None


def normalize_member_stats(raw_stats: Mapping[str, Any]) -> dict[str, dict[str, str]]:
    """Normalize user-provided member_stats dictionary."""
    normalized: dict[str, dict[str, str]] = {}
    for name, stats in raw_stats.items():
        if not isinstance(name, str) or not isinstance(stats, dict):
            continue
        exact_name = name.strip()
        entry: dict[str, str] = {}
        for raw_k, val in stats.items():
            norm_k = normalize_stat_key(str(raw_k))
            if norm_k:
                if val is None or str(val).strip() == "" or str(val).strip() == "\u2014":
                    entry[norm_k] = "\u2014"
                else:
                    entry[norm_k] = str(val).strip()
        normalized[exact_name] = entry
    return normalized


def _get_shape_text(shape) -> str:
    """Safely extract full stripped text from a shape with text_frame."""
    if not shape or not getattr(shape, "has_text_frame", False):
        return ""
    return shape.text_frame.text.strip()


def _is_stat_label(text: str) -> str | None:
    """Return '1-2-1s', 'referrals', or 'ceus' if text matches a stat label."""
    clean = text.strip().lower()
    if clean in STAT_LABEL_121:
        return "1-2-1s"
    if clean in STAT_LABEL_REF:
        return "referrals"
    if clean in STAT_LABEL_CEU:
        return "ceus"
    return None


def _find_paired_value_shape(lbl_shape, all_text_shapes):
    """
    Find the numeric value shape paired with a stat label shape.
    In both Photo Mode and Video Mode:
    - The value textbox is directly above the label textbox.
    - They share virtually the same horizontal position (left) and width.
    """
    candidates = []
    for shape in all_text_shapes:
        if shape is lbl_shape:
            continue
        # Check horizontal alignment (within 0.5 inches)
        if abs(shape.left - lbl_shape.left) > Inches(0.5):
            continue
        # Value box is located above the label box
        if shape.top < lbl_shape.top and (lbl_shape.top - shape.top) <= Inches(1.5):
            # Distance from bottom of value box to top of label box
            dist = lbl_shape.top - (shape.top + shape.height)
            candidates.append((dist, shape))

    if candidates:
        # Pick the candidate closest to the label box
        candidates.sort(key=lambda item: abs(item[0]))
        return candidates[0][1]

    return None


def _update_box_value(shape, new_value: str) -> None:
    """
    Update text in the value box run while keeping font, color, bold, and size intact.
    """
    if not shape or not getattr(shape, "has_text_frame", False):
        return
    tf = shape.text_frame
    if not tf.paragraphs:
        p = tf.add_paragraph()
    else:
        p = tf.paragraphs[0]

    # If runs already exist, update the first run and clear others
    if p.runs:
        p.runs[0].text = str(new_value)
        for r in p.runs[1:]:
            r.text = ""
    else:
        # Preserve font attributes from paragraph level
        font_name = p.font.name
        font_size = p.font.size
        font_bold = p.font.bold
        font_color = p.font.color.rgb if p.font.color and getattr(p.font.color, "type", None) == 1 else None
        p.text = str(new_value)
        if font_name:
            p.font.name = font_name
        if font_size:
            p.font.size = font_size
        if font_bold is not None:
            p.font.bold = font_bold
        if font_color:
            p.font.color.rgb = font_color


def swap_rnt_numbers(
    prs_or_path: Presentation | str | Path | BytesIO,
    member_stats: Mapping[str, Any],
    output_path: str | Path | None = None,
) -> dict[str, Any]:
    """
    Swap 1-2-1s, Referrals, and CEUs numbers on R&T slides.

    Parameters:
      prs_or_path: python-pptx Presentation instance, file path, or BytesIO.
      member_stats: mapping of { exactMemberName: { oneToOnes, referrals, ceus } }
      output_path: optional destination path to save the modified presentation.

    Returns:
      dict with keys:
        - swapped: list of member names whose numbers changed
        - notFound: list of member names on R&T slides with no report row
        - unchanged: list of member names whose numbers already matched or report names not in deck
        - duplicates: list of member names appearing on more than one R&T slide
        - slidesSkipped: list of dicts { slideIndex, reason } for skipped slides
    """
    if isinstance(prs_or_path, (str, Path, BytesIO)):
        prs = Presentation(prs_or_path)
    else:
        prs = prs_or_path

    stats_map = normalize_member_stats(member_stats)

    swapped: list[str] = []
    not_found: list[str] = []
    unchanged: list[str] = []
    duplicates: list[str] = []
    slides_skipped: list[dict[str, Any]] = []

    # Map member_name -> list of slide info dicts
    slides_by_name: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for slide_idx, slide in enumerate(prs.slides):
        # 1. Collect all shapes with text frames
        text_shapes = [s for s in slide.shapes if getattr(s, "has_text_frame", False)]
        if not text_shapes:
            continue

        # 2. Check for stat label boxes
        label_boxes: dict[str, Any] = {}
        for s in text_shapes:
            label_type = _is_stat_label(_get_shape_text(s))
            if label_type:
                label_boxes[label_type] = s

        # Must contain all 3 stat labels to be an R&T slide
        if len(label_boxes) < 3:
            # Check if this slide attempted to be an R&T slide (e.g. title is R&T)
            title_text = ""
            for s in text_shapes:
                txt = _get_shape_text(s).lower()
                if "testimonials" in txt or "referrals & testimonials" in txt:
                    title_text = txt
                    break
            if title_text and len(label_boxes) > 0:
                slides_skipped.append({
                    "slideIndex": slide_idx,
                    "reason": f"Incomplete stat labels found ({list(label_boxes.keys())})",
                })
            continue

        # 3. Find paired value boxes for the 3 labels
        val_box_121 = _find_paired_value_shape(label_boxes["1-2-1s"], text_shapes)
        val_box_ref = _find_paired_value_shape(label_boxes["referrals"], text_shapes)
        val_box_ceu = _find_paired_value_shape(label_boxes["ceus"], text_shapes)

        if not val_box_121 or not val_box_ref or not val_box_ceu:
            slides_skipped.append({
                "slideIndex": slide_idx,
                "reason": "Could not pair all stat label boxes with value boxes",
            })
            continue

        excluded_shape_ids = {
            id(val_box_121),
            id(val_box_ref),
            id(val_box_ceu),
            *(id(s) for s in label_boxes.values()),
        }

        # 4. Identify member name shape on this R&T slide
        candidate_shapes = []
        for s in text_shapes:
            if id(s) in excluded_shape_ids:
                continue
            txt = _get_shape_text(s)
            if not txt:
                continue
            lower_txt = txt.lower()
            # Exclude known slide elements
            if "testimonials" in lower_txt:
                continue
            if "no photo" in lower_txt or lower_txt in {"photo", "no picture", "placeholder"}:
                continue
            if lower_txt.startswith("next presenter") or "next presenter" in lower_txt:
                continue
            if lower_txt.startswith("category:"):
                continue
            if lower_txt.endswith("in bni") or "years in bni" in lower_txt or "year in bni" in lower_txt:
                continue
            if "fastest finger first" in lower_txt:
                continue
            if txt.isdigit():
                continue
            candidate_shapes.append(s)

        matched_name_shape = None
        # First priority: check if any candidate text exactly equals a name in stats_map
        for s in candidate_shapes:
            txt = _get_shape_text(s)
            if txt in stats_map:
                matched_name_shape = s
                break

        # Second priority: if no exact match in stats_map, find member name shape by layout
        if not matched_name_shape and candidate_shapes:
            # Filter candidates with bold text and/or top position
            bold_candidates = []
            for s in candidate_shapes:
                tf = s.text_frame
                if tf.paragraphs and (tf.paragraphs[0].font.bold or tf.paragraphs[0].font.color.rgb):
                    bold_candidates.append(s)

            pool = bold_candidates if bold_candidates else candidate_shapes
            # In both Photo Mode (top ~ 1.55") and Video Mode (top ~ 3.85"),
            # the member name is the uppermost candidate in the block
            pool.sort(key=lambda s: s.top)
            matched_name_shape = pool[0]

        if not matched_name_shape:
            slides_skipped.append({
                "slideIndex": slide_idx,
                "reason": "No member name textbox found on R&T slide",
            })
            continue

        member_name = _get_shape_text(matched_name_shape)
        slides_by_name[member_name].append({
            "slideIndex": slide_idx,
            "slide": slide,
            "boxes": {
                "one_to_ones": val_box_121,
                "referrals": val_box_ref,
                "ceus": val_box_ceu,
            },
        })

    # 5. Process matched slides & detect duplicates
    seen_matched_report_names = set()

    for name, slide_list in slides_by_name.items():
        if len(slide_list) > 1:
            # SC3: Name appears more than once -> duplicates; do not change any of them
            duplicates.append(name)
            continue

        entry = slide_list[0]
        if name not in stats_map:
            # SC2: Name in deck not found in report (or misspelled)
            not_found.append(name)
            continue

        seen_matched_report_names.add(name)
        new_stats = stats_map[name]
        boxes = entry["boxes"]

        current_121 = _get_shape_text(boxes["one_to_ones"])
        current_ref = _get_shape_text(boxes["referrals"])
        current_ceu = _get_shape_text(boxes["ceus"])

        target_121 = new_stats.get("one_to_ones", current_121)
        target_ref = new_stats.get("referrals", current_ref)
        target_ceu = new_stats.get("ceus", current_ceu)

        # Check if already identical
        if current_121 == target_121 and current_ref == target_ref and current_ceu == target_ceu:
            unchanged.append(name)
        else:
            # SC1 & SC4: Swap values while preserving fonts
            if "one_to_ones" in new_stats:
                _update_box_value(boxes["one_to_ones"], target_121)
            if "referrals" in new_stats:
                _update_box_value(boxes["referrals"], target_ref)
            if "ceus" in new_stats:
                _update_box_value(boxes["ceus"], target_ceu)
            swapped.append(name)

    # 6. Report names in member_stats that were not on any R&T slide in the deck
    for report_name in stats_map:
        if report_name not in seen_matched_report_names and report_name not in duplicates:
            if report_name not in unchanged:
                unchanged.append(report_name)

    if output_path:
        prs.save(output_path)

    return {
        "swapped": sorted(list(set(swapped))),
        "notFound": sorted(list(set(not_found))),
        "unchanged": sorted(list(set(unchanged))),
        "duplicates": sorted(list(set(duplicates))),
        "slidesSkipped": slides_skipped,
    }
