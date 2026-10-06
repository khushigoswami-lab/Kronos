"""
master_layout — JSON-driven chrome + slot helpers for the Master Slide Editor.

This module is consumed by Python templates after Phase B cutover. In Phase A1
it ships unused at runtime; the test harness exercises it independently of
the existing template code path so we can verify the contract before any UI.

See docs/plans/2026-04-29-ppt-master-slide-editor.md.

Layout document schema is defined in TypeScript at src/lib/ppt/master-layout.ts
and validated server-side via Zod on save. Python deliberately does NOT
re-validate (single source of truth) — it trusts payloads from the Node API
which are already valid.

Dimensions throughout this module are in **inches** unless suffixed `_emu`.
"""

from __future__ import annotations

import logging
import math
import os
import re
from typing import Dict, List, Optional, Tuple

from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE


logger = logging.getLogger(__name__)

_VIDEO_EXTENSIONS = {".m4v", ".mov", ".mp4", ".webm"}


# ── Reference body zone ────────────────────────────────────────────────────
#
# The historic _MULTI_PERSON_LAYOUT numbers in templates_person.py were tuned
# against this zone (between layout 11's header chrome at 1.21" and footer
# chrome at 6.41"). Phase B's seed migration creates default layouts with
# photo_grid slot bbox matching this zone exactly so post-cutover output is
# byte-equivalent to pre-cutover. arrange_photos_in_bbox() linearly scales the
# layout to whatever bbox the slot has — when bbox == REF_BODY, output is
# identical to the existing table.

REF_BODY_X = 0.5
REF_BODY_Y = 1.35
REF_BODY_W = 12.333
REF_BODY_H = 4.96


# Slide dimensions in inches — matches SLIDE_W_INCHES/SLIDE_H_INCHES in
# src/lib/ppt/master-layout.ts. Used by _render_background's placeholder
# path, which doesn't have a per-element bbox to draw into (unlike
# _render_image, which always has el["bbox"]).
SLIDE_W_IN_FALLBACK = 13.333
SLIDE_H_IN_FALLBACK = 7.5


_MANAGED_LAYOUT_ID_RE = re.compile(r"^[a-z][a-z0-9-]{0,63}$")


def is_managed_full_slide_video_document(doc: Optional[dict]) -> bool:
    """Return whether *doc* opts into chrome-free full-slide video mode.

    Layout documents normally rely on server-side schema validation. This
    deliberately validates the small rendering-affecting metadata subset a
    second time because chrome suppression is not a safe default for a stale
    or malformed payload. Every field is required so legacy documents and
    ordinary managed layouts keep their established rendering path.
    """
    if not isinstance(doc, dict) or doc.get("templateKey") != "video":
        return False
    meta = doc.get("meta")
    managed = meta.get("managedLayout") if isinstance(meta, dict) else None
    if not isinstance(managed, dict):
        return False
    if managed.get("category") != "video" or managed.get("chromeMode") != "none":
        return False
    for key in ("catalogId", "variant"):
        value = managed.get(key)
        if not isinstance(value, str) or not _MANAGED_LAYOUT_ID_RE.fullmatch(value):
            return False
    bounds = managed.get("contentBounds")
    if not isinstance(bounds, dict):
        return False
    values = {}
    for key in ("x", "y", "w", "h"):
        value = bounds.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            return False
        values[key] = value
    return (
        values["x"] == 0
        and values["y"] == 0
        and values["w"] == SLIDE_W_IN_FALLBACK
        and values["h"] == SLIDE_H_IN_FALLBACK
    )


def suppress_managed_full_slide_chrome(slide) -> None:
    """Hide inherited master graphics and paint an opaque full-slide base.

    ``showMasterSp`` controls inherited master shapes in PresentationML. The
    opaque base additionally covers layout-11's baked Kronos artwork in PPT
    viewers that retain layout graphics, before the full-slide movie is added.
    """
    slide._element.set("showMasterSp", "0")
    _render_color_background(slide, "#000000")


def is_chapter_theme_element(element: dict) -> bool:
    """Identify synthetic chapter branding injected by the theme composer."""
    return isinstance(element, dict) and isinstance(element.get("id"), str) and element["id"].startswith("chapter-theme-")


# ── Photo grid layout (slide-absolute, copied from _MULTI_PERSON_LAYOUT) ──
#
# Source: ppt-service/templates_person.py:482-492
# Tuned per visual review against BNI PPT 13april.pptx reference.
# Counts 2–10. Counts >10 paginate at the call site (caller's responsibility).
_PHOTO_GRID_LAYOUT: Dict[int, dict] = {
    2:  dict(pw=3.03, ph=3.54, rows=[2],    row_xs=[2.00],         row_ys=[1.66],       gap_x=3.273),
    3:  dict(pw=2.20, ph=2.80, rows=[3],    row_xs=[2.00],         row_ys=[2.03],       gap_x=1.367),
    4:  dict(pw=1.70, ph=2.13, rows=[4],    row_xs=[1.90],         row_ys=[2.36],       gap_x=0.911),
    5:  dict(pw=1.43, ph=1.78, rows=[3, 2], row_xs=[1.90, 3.9255], row_ys=[1.42, 3.90], gap_x=2.622),
    6:  dict(pw=1.43, ph=1.78, rows=[3, 3], row_xs=[1.90, 1.90],   row_ys=[1.42, 3.90], gap_x=2.622),
    7:  dict(pw=1.40, ph=1.78, rows=[4, 3], row_xs=[1.70, 3.1225], row_ys=[1.42, 3.90], gap_x=1.444),
    8:  dict(pw=1.22, ph=1.53, rows=[4, 4], row_xs=[1.70, 1.70],   row_ys=[1.67, 3.90], gap_x=1.684),
    9:  dict(pw=1.20, ph=1.50, rows=[5, 4], row_xs=[1.60, 2.717],  row_ys=[1.70, 3.90], gap_x=1.033),
    10: dict(pw=1.20, ph=1.50, rows=[5, 5], row_xs=[1.60, 1.60],   row_ys=[1.70, 3.90], gap_x=1.033),
}


# ── Slot lookup helpers ────────────────────────────────────────────────────

def slots_of_kind(doc: dict, kind: str) -> List[dict]:
    """Return the ordered list of slots of the given kind. Order matches
    document insertion order — used by bespoke templates (weekly_presentation
    et al.) that consume multiple `body` slots by index."""
    return [s for s in doc.get("slots", []) if s.get("kind") == kind]


def get_slot(doc: dict, kind: str, index: int = 0) -> Optional[dict]:
    """Find the Nth slot of `kind`. Returns None if not found.
    A `body` slot at index 2 of weekly_presentation is `get_slot(doc, "body", 2)`.
    """
    matches = slots_of_kind(doc, kind)
    if 0 <= index < len(matches):
        return matches[index]
    return None


# ── Photo grid arrangement ─────────────────────────────────────────────────

def arrange_photos_in_bbox(
    bbox: dict,
    count: int,
    photo_shape: str = "pill",
    gap: Optional[float] = None,
) -> List[dict]:
    """
    Distribute `count` photos within the slot's bbox. Returns a list of
    {x, y, w, h} dicts (inches), one per photo, in the grid order.

    For byte-equivalence with the legacy hardcoded _MULTI_PERSON_LAYOUT:
    when bbox matches REF_BODY (x=0.5, y=1.35, w=12.333, h=4.96) and `gap`
    is None, output is identical to the existing per-count layout.

    For other bboxes (admin resized the photo_grid slot in the editor),
    positions and dimensions scale linearly from the reference body zone.

    Args:
        bbox: slot bounding box, dict with x,y,w,h in inches
        count: number of photos (1..10). Counts >10 paginate at the caller.
        photo_shape: "pill"|"circle"|"rounded_rect"|"rect" — informs the
            renderer that draws each photo; this function only computes
            placement rectangles. For "circle", caller may want to clamp
            width = height.
        gap: optional override for inter-photo horizontal gap (inches).
            None uses the per-count default.

    Returns:
        List of {x, y, w, h} dicts in inches, in grid order (left-to-right,
        top-to-bottom). Ready to pass into `slide.shapes.add_picture()` after
        Inches() conversion.
    """
    if count < 1:
        raise ValueError(f"arrange_photos_in_bbox: count must be >= 1, got {count}")
    if count == 1:
        # Single photo: center in bbox preserving the reference 3:3.5 aspect.
        ref_aspect = _PHOTO_GRID_LAYOUT[2]["pw"] / _PHOTO_GRID_LAYOUT[2]["ph"]
        max_w = bbox["w"] * 0.7
        max_h = bbox["h"] * 0.85
        if max_w / ref_aspect <= max_h:
            w = max_w
            h = w / ref_aspect
        else:
            h = max_h
            w = h * ref_aspect
        return [{
            "x": bbox["x"] + (bbox["w"] - w) / 2.0,
            "y": bbox["y"] + (bbox["h"] - h) / 2.0,
            "w": w,
            "h": h,
        }]

    if count > 10:
        raise ValueError(
            f"arrange_photos_in_bbox: count={count} exceeds 10. Caller must paginate."
        )

    layout = _PHOTO_GRID_LAYOUT[count]
    sx = bbox["w"] / REF_BODY_W
    sy = bbox["h"] / REF_BODY_H

    out: List[dict] = []
    for row_idx, n_in_row in enumerate(layout["rows"]):
        row_x_abs = layout["row_xs"][row_idx]
        row_y_abs = layout["row_ys"][row_idx]
        gap_x = gap if gap is not None else layout["gap_x"]
        pw = layout["pw"]
        ph = layout["ph"]

        for i in range(n_in_row):
            x_abs = row_x_abs + i * (pw + gap_x)
            y_abs = row_y_abs
            # Translate slide-absolute to bbox-relative, then scale into bbox.
            x_rel = (x_abs - REF_BODY_X) / REF_BODY_W
            y_rel = (y_abs - REF_BODY_Y) / REF_BODY_H
            placed_w = pw * sx
            placed_h = ph * sy
            if photo_shape == "circle":
                # Circle: clamp to square using the smaller dimension.
                d = min(placed_w, placed_h)
                placed_w = placed_h = d
            out.append({
                "x": bbox["x"] + x_rel * bbox["w"],
                "y": bbox["y"] + y_rel * bbox["h"],
                "w": placed_w,
                "h": placed_h,
            })
    return out


# ── Color resolution ───────────────────────────────────────────────────────

def _hex_to_rgb(hex_str: str) -> RGBColor:
    """Convert '#RRGGBB' / 'RRGGBB' to RGBColor. 8-digit hex (with alpha)
    is supported; alpha is ignored (python-pptx doesn't use it)."""
    s = hex_str.strip()
    if s.startswith("#"):
        s = s[1:]
    if len(s) == 8:
        s = s[:6]
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    return RGBColor(int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


# ── Photo shape ───────────────────────────────────────────────────────────

_PHOTO_SHAPE_PRESETS = {
    "pill": "roundRect",
    "rect": "rect",
    "circle": "ellipse",
    "rounded_rect": "roundRect",
    "hexagon": "hexagon",
    "octagon": "octagon",
    "diamond": "diamond",
    "arch": "arc",
    "star": "star5",
}


def apply_photo_shape(picture, shape_name, corner_radius=None) -> None:
    """Set a portrait's preset geometry from a master slot's ``photoShape``.

    ``pill`` is a roundRect with adj 50000 (the house default); unknown names
    leave the shape's existing geometry untouched. ``corner_radius`` (inches)
    only affects ``rounded_rect``.
    """
    from pptx.oxml.ns import qn
    from lxml import etree
    from theme import photo_rect_mode
    if photo_rect_mode():
        # BASE_LAYOUT theme asked for plain rectangular portraits: a slot's pill / circle / rounded_rect
        # (or any other preset) must never re-round a person photo.
        return
    prst = _PHOTO_SHAPE_PRESETS.get(shape_name)
    if prst is None:
        return
    geom = picture._element.spPr.find(qn("a:prstGeom"))
    if geom is None:
        return
    geom.set("prst", prst)
    for child in list(geom):
        geom.remove(child)
    adj = None
    if shape_name == "pill":
        adj = 50000
    elif shape_name == "rounded_rect" and corner_radius:
        min_dim = min(picture.width, picture.height) / 914400.0
        if min_dim > 0:
            adj = int(round(max(0.0, min(0.5, float(corner_radius) / min_dim)) * 100000))
    av_lst = etree.SubElement(geom, qn("a:avLst"))
    if adj is not None:
        gd = etree.SubElement(av_lst, qn("a:gd"))
        gd.set("name", "adj")
        gd.set("fmla", f"val {adj}")


# ── Chrome rendering ──────────────────────────────────────────────────────

# Map MasterLayoutDocument FontSpec.weight (400/500/600/700) to bold flag.
# python-pptx supports bold but not numeric weights; 600+ → bold.
def _font_is_bold(weight: int) -> bool:
    return weight >= 600


def _apply_fill(shape, fill: dict) -> None:
    """Apply a Fill spec to a python-pptx shape's fill property.
    Supports {type: 'solid', color: '#RGB'}. Gradient support is best-effort
    (python-pptx doesn't have first-class gradient API) — for A1 we only
    implement solid; gradient-typed fills fall back to the `from` color.
    """
    if fill["type"] == "solid":
        shape.fill.solid()
        shape.fill.fore_color.rgb = _hex_to_rgb(fill["color"])
    elif fill["type"] == "gradient":
        # python-pptx lacks gradient support; render as solid `from` color.
        shape.fill.solid()
        shape.fill.fore_color.rgb = _hex_to_rgb(fill["from"])


def _apply_stroke(shape, stroke: dict) -> None:
    """Apply a Stroke spec to a shape's line property."""
    line = shape.line
    line.color.rgb = _hex_to_rgb(stroke["color"])
    line.width = Pt(stroke["width"])


def _render_rect(slide, el: dict) -> None:
    bbox = el["bbox"]
    shape = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE if el.get("cornerRadius") else MSO_SHAPE.RECTANGLE,
        left=Inches(bbox["x"]),
        top=Inches(bbox["y"]),
        width=Inches(bbox["w"]),
        height=Inches(bbox["h"]),
    )
    if el.get("cornerRadius"):
        # python-pptx ROUNDED_RECTANGLE corner radius is controlled via adj[0]
        # as a fraction (0..50000 range, 50000 = pill). We approximate from
        # cornerRadius (inches) relative to shape min(w,h).
        try:
            min_dim = min(bbox["w"], bbox["h"])
            frac = max(0.0, min(0.5, el["cornerRadius"] / min_dim))
            shape.adjustments[0] = frac
        except (IndexError, AttributeError):
            pass
    _apply_fill(shape, el["fill"])
    if el.get("stroke"):
        _apply_stroke(shape, el["stroke"])
    else:
        shape.line.fill.background()  # no border by default
    if el.get("opacity") is not None:
        # Alpha goes through fill XML manipulation; punt for A1 (rarely used).
        pass


def _apply_text_frame(tf, spec: dict) -> None:
    """Apply an explicit native text-frame contract without discarding padding."""
    from math import isfinite
    if not isinstance(spec, dict) or spec.get("unit") != "in":
        raise ValueError("native text-frame unit must be in")
    values = {}
    for name, limit in (("marginLeft", 13.333), ("marginRight", 13.333),
                        ("marginTop", 7.5), ("marginBottom", 7.5)):
        value = spec.get(name)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value) or not 0 <= value <= limit:
            raise ValueError("invalid native text-frame padding")
        values[name] = Inches(value)
    wrap = spec.get("wordWrap", True)
    if not isinstance(wrap, bool):
        raise ValueError("invalid native text-frame word wrap")
    tf.margin_left, tf.margin_right = values["marginLeft"], values["marginRight"]
    tf.margin_top, tf.margin_bottom = values["marginTop"], values["marginBottom"]
    tf.word_wrap = wrap


def _render_text(slide, el: dict) -> None:
    bbox = el["bbox"]
    txBox = slide.shapes.add_textbox(
        left=Inches(bbox["x"]),
        top=Inches(bbox["y"]),
        width=Inches(bbox["w"]),
        height=Inches(bbox["h"]),
    )
    if el.get("fill"):
        _apply_fill(txBox, el["fill"])
    if el.get("stroke"):
        _apply_stroke(txBox, el["stroke"])
    tf = txBox.text_frame
    tf.word_wrap = True
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    if el.get("textFrame") is not None:
        _apply_text_frame(tf, el["textFrame"])
    align = el.get("verticalAlign", "top")
    tf.vertical_anchor = {
        "top": MSO_ANCHOR.TOP,
        "middle": MSO_ANCHOR.MIDDLE,
        "bottom": MSO_ANCHOR.BOTTOM,
    }.get(align, MSO_ANCHOR.TOP)

    raw_text = el.get("text", "")
    lines = raw_text.split("\n") if "\n" in raw_text else [raw_text]
    font = el.get("font", {})
    # Optional second-line style (a stat's label under its value).
    label_font = el.get("labelFont") or font
    align_val = {
        "left": PP_ALIGN.LEFT,
        "center": PP_ALIGN.CENTER,
        "right": PP_ALIGN.RIGHT,
    }.get(el.get("align", "left"), PP_ALIGN.LEFT)

    for i, line_text in enumerate(lines):
        line_font = font if i == 0 else label_font
        font_name = line_font.get("family", "Calibri")
        font_size = line_font.get("size", 16)
        font_color = _hex_to_rgb(line_font.get("color", "#000000"))
        font_bold = _font_is_bold(line_font.get("weight", 400))
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.text = line_text
        p.alignment = align_val
        # Paragraph defaults (a:pPr/a:defRPr) alone can be ignored by
        # PowerPoint, so the same style is also written on every run.
        for target in (p.font, *(run.font for run in p.runs)):
            target.size = Pt(font_size)
            target.color.rgb = font_color
            target.bold = font_bold
            target.name = font_name
            if line_font.get("italic"):
                target.italic = True
            if line_font.get("underline"):
                target.underline = True
        if line_font.get("lineSpacing"):
            p.line_spacing = line_font.get("lineSpacing")

    if el.get("rotation"):
        txBox.rotation = el["rotation"]



def _render_missing_asset_placeholder(slide, bbox: dict) -> None:
    """Draws a visible placeholder in place of an element whose image asset
    couldn't be resolved -- so a missing/stale upload produces a visibly
    broken slide instead of a silently blank one. Used by both _render_image
    and _render_background.
    """
    box = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        left=Inches(bbox["x"]),
        top=Inches(bbox["y"]),
        width=Inches(bbox["w"]),
        height=Inches(bbox["h"]),
    )
    box.fill.solid()
    box.fill.fore_color.rgb = RGBColor(0xF3, 0xF4, 0xF6)
    box.line.color.rgb = RGBColor(0xEF, 0x44, 0x44)
    box.line.width = Pt(1.5)
    box.line.dash_style = 4  # MSO_LINE_DASH_STYLE.DASH

    label_h = min(0.3, bbox["h"])
    label = slide.shapes.add_textbox(
        left=Inches(bbox["x"]),
        top=Inches(bbox["y"] + (bbox["h"] - label_h) / 2),
        width=Inches(bbox["w"]),
        height=Inches(label_h),
    )
    tf = label.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = "Image not found"
    p.alignment = PP_ALIGN.CENTER
    p.font.size = Pt(max(8, min(14, bbox["h"] * 20)))
    p.font.color.rgb = RGBColor(0xB9, 0x1C, 0x1C)


def _is_video_asset(path: str) -> bool:
    return os.path.splitext(path)[1].lower() in _VIDEO_EXTENSIONS


def _render_movie(slide, bbox: dict, path: str, *, autoplay: bool = True) -> None:
    """Embed one video in the saved element slot (contain fit) or show its placeholder.

    The video keeps its own aspect ratio and is centred in the saved box
    (never stretched). A video whose display dimensions cannot be read is
    replaced by the saved-slot placeholder rather than stretched to fit it.
    """
    try:
        from theme import _content_video_poster, _video_contain_rect, _video_display_size
        size = _video_display_size(path)
        if size is None:
            logger.warning("skipping video with unavailable display dimensions: %s", path)
            _render_missing_asset_placeholder(slide, bbox)
            return
        fx, fy, fw, fh = _video_contain_rect(
            bbox["x"], bbox["y"], bbox["w"], bbox["h"], *size)
        poster_path = _content_video_poster(path, fw, fh)
        movie = slide.shapes.add_movie(
            path,
            left=Inches(fx),
            top=Inches(fy),
            width=Inches(fw),
            height=Inches(fh),
            mime_type="video/mp4",
            poster_frame_image=poster_path,
        )
        if autoplay:
            from theme import _set_video_autoplay
            _set_video_autoplay(slide, movie)
    except Exception:
        logger.warning("could not render video asset: %s", path, exc_info=True)
        _render_missing_asset_placeholder(slide, bbox)


def _render_image(slide, el: dict, asset_lookup: Dict[str, str]) -> None:
    bbox = el.get("bbox")
    asset_id = el.get("assetId")
    if not isinstance(bbox, dict):
        logger.warning("skipping layout image with invalid bbox: %r", el.get("id"))
        return
    if not isinstance(asset_id, str) or not asset_id.strip():
        logger.warning("skipping layout image without assetId: %r", el.get("id"))
        return

    if asset_id == "_seed/bni-logo":
        from theme import BNI_LOGO
        path = BNI_LOGO
    else:
        path = asset_lookup.get(asset_id)
    if not path or not os.path.exists(path):
        logger.warning("skipping layout image with unavailable asset %r", asset_id)
        return
    if _is_video_asset(path):
        # Older layouts saved uploaded MP4s as generic image elements. Keep
        # their geometry while writing actual movie OOXML rather than asking
        # Pillow to decode video bytes.
        _render_movie(slide, bbox, path, autoplay=True)
        return
    try:
        pic = slide.shapes.add_picture(
            path,
            left=Inches(bbox["x"]),
            top=Inches(bbox["y"]),
            width=Inches(bbox["w"]),
            height=Inches(bbox["h"]),
        )
        if el.get("rotation"):
            pic.rotation = el["rotation"]
    except Exception:
        logger.warning("could not render image asset: %s", path, exc_info=True)
        _render_missing_asset_placeholder(slide, bbox)


def _render_line(slide, el: dict) -> None:
    from pptx.util import Pt as _Pt
    p_from = el["from"]
    p_to = el["to"]
    connector = slide.shapes.add_connector(
        1,  # MSO_CONNECTOR_TYPE.STRAIGHT
        Inches(p_from["x"]),
        Inches(p_from["y"]),
        Inches(p_to["x"]),
        Inches(p_to["y"]),
    )
    line = connector.line
    line.color.rgb = _hex_to_rgb(el["stroke"]["color"])
    line.width = _Pt(el["stroke"]["width"])


def _render_arrow(slide, el: dict) -> None:
    from pptx.util import Pt as _Pt
    from pptx.enum.shapes import MSO_CONNECTOR
    p_from = el["from"]
    p_to = el["to"]
    connector = slide.shapes.add_connector(
        1,  # MSO_CONNECTOR_TYPE.STRAIGHT
        Inches(p_from["x"]),
        Inches(p_from["y"]),
        Inches(p_to["x"]),
        Inches(p_to["y"]),
    )
    line = connector.line
    line.color.rgb = _hex_to_rgb(el["stroke"]["color"])
    line.width = _Pt(el["stroke"]["width"])
    try:
        line.end_arrow_head = MSO_CONNECTOR.TRIANGLE
    except Exception:
        pass


def _render_ellipse(slide, el: dict) -> None:
    bbox = el["bbox"]
    shape = slide.shapes.add_shape(
        MSO_SHAPE.OVAL,
        left=Inches(bbox["x"]),
        top=Inches(bbox["y"]),
        width=Inches(bbox["w"]),
        height=Inches(bbox["h"]),
    )
    _apply_fill(shape, el["fill"])
    if el.get("stroke"):
        _apply_stroke(shape, el["stroke"])
    else:
        shape.line.fill.background()
    if el.get("rotation"):
        shape.rotation = el["rotation"]


def _render_table(slide, el: dict) -> None:
    bbox = el["bbox"]
    rows = el.get("rows", len(el.get("cells", [])))
    cols = el.get("cols", len(el.get("cells", [[]])[0]) if el.get("cells") else 1)
    if rows <= 0 or cols <= 0:
        return
    table_shape = slide.shapes.add_table(
        rows,
        cols,
        Inches(bbox["x"]),
        Inches(bbox["y"]),
        Inches(bbox["w"]),
        Inches(bbox["h"]),
    )
    tbl = table_shape.table
    col_widths = el.get("colWidths")
    if col_widths and len(col_widths) == cols:
        for idx, cw in enumerate(col_widths):
            tbl.columns[idx].width = Inches(cw)
    row_heights = el.get("rowHeights")
    if row_heights and len(row_heights) == rows:
        for idx, rh in enumerate(row_heights):
            tbl.rows[idx].height = Inches(rh)

    cells_data = el.get("cells", [])
    for r_idx in range(min(rows, len(cells_data))):
        row_data = cells_data[r_idx]
        for c_idx in range(min(cols, len(row_data))):
            cell_spec = row_data[c_idx]
            cell = tbl.cell(r_idx, c_idx)
            cell.margin_left = Inches(0.08)
            cell.margin_right = Inches(0.08)
            cell.margin_top = Inches(0.05)
            cell.margin_bottom = Inches(0.05)

            # Fill
            cell_fill = cell_spec.get("fill")
            if cell_fill:
                cell.fill.solid()
                cell.fill.fore_color.rgb = _hex_to_rgb(cell_fill.get("color", "#FFFFFF"))

            # Text
            text = cell_spec.get("text", "")
            tf = cell.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = text
            font = cell_spec.get("font", {})
            p.font.name = font.get("family", "Calibri")
            p.font.size = Pt(font.get("size", 14))
            p.font.bold = _font_is_bold(font.get("weight", 400))
            if font.get("color"):
                p.font.color.rgb = _hex_to_rgb(font["color"])
            if font.get("italic"):
                p.font.italic = True
            align = cell_spec.get("align", "left")
            p.alignment = {
                "left": PP_ALIGN.LEFT,
                "center": PP_ALIGN.CENTER,
                "right": PP_ALIGN.RIGHT,
            }.get(align, PP_ALIGN.LEFT)
            valign = cell_spec.get("verticalAlign", "middle")
            cell.vertical_anchor = {
                "top": MSO_ANCHOR.TOP,
                "middle": MSO_ANCHOR.MIDDLE,
                "bottom": MSO_ANCHOR.BOTTOM,
            }.get(valign, MSO_ANCHOR.MIDDLE)


def _render_media(slide, el: dict, asset_lookup: Dict[str, str]) -> None:
    bbox = el["bbox"]
    asset_id = el.get("assetId") or el.get("url", "")
    path = asset_lookup.get(asset_id) if asset_id else None
    if not path or not os.path.exists(path):
        if el.get("url") and os.path.exists(el["url"]):
            path = el["url"]

    # Check static timer files if assetId is a timer keyword or filename
    if not path or not os.path.exists(path):
        candidate_paths = [
            os.path.join(os.path.dirname(__file__), "static", "assets", asset_id),
            os.path.join(os.path.dirname(__file__), "static", "assets", f"{asset_id}.mp4"),
            os.path.join(os.path.dirname(__file__), "..", "public", asset_id),
            os.path.join(os.path.dirname(__file__), "..", "public", "videos", asset_id),
        ]
        for cp in candidate_paths:
            if os.path.exists(cp):
                path = cp
                break

    if not path or not os.path.exists(path):
        _render_missing_asset_placeholder(slide, bbox)
        return

    _render_movie(
        slide,
        bbox,
        path,
        autoplay=el.get("autoPlay", True),
    )


def render_elements(slide, elements: list, asset_lookup: Optional[Dict[str, str]] = None) -> None:
    """Render an array of elements onto slide in exact array order (Z-order)."""
    asset_lookup = asset_lookup or {}
    for el in elements:
        t = el.get("type")
        if t == "rect":
            _render_rect(slide, el)
        elif t == "text":
            _render_text(slide, el)
        elif t == "image":
            _render_image(slide, el, asset_lookup)
        elif t == "line":
            _render_line(slide, el)
        elif t == "ellipse":
            _render_ellipse(slide, el)
        elif t == "arrow":
            _render_arrow(slide, el)
        elif t == "table":
            _render_table(slide, el)
        elif t == "media":
            _render_media(slide, el, asset_lookup)



def _compute_background_fit_rect(
    fit: str, slide_w: float, slide_h: float, img_w: int, img_h: int
) -> Tuple[float, float, float, float]:
    """Python port of computeBackgroundFitRect (src/app/layouts/lib/background-fit.ts).
    Returns (x, y, w, h) in inches. Keep in sync with the TS version."""
    if fit == "fill" or img_w <= 0 or img_h <= 0:
        return (0.0, 0.0, slide_w, slide_h)

    slide_aspect = slide_w / slide_h
    img_aspect = img_w / img_h

    if fit == "cover":
        if img_aspect > slide_aspect:
            h = slide_h
            w = h * img_aspect
            return ((slide_w - w) / 2.0, 0.0, w, h)
        w = slide_w
        h = w / img_aspect
        return (0.0, (slide_h - h) / 2.0, w, h)

    # contain
    if img_aspect > slide_aspect:
        w = slide_w
        h = w / img_aspect
        return (0.0, (slide_h - h) / 2.0, w, h)
    h = slide_h
    w = h * img_aspect
    return ((slide_w - w) / 2.0, 0.0, w, h)


def _render_color_background(slide, value: str) -> None:
    bg_rect = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, 0, 0, slide.part.package.presentation_part.presentation.slide_width,
        slide.part.package.presentation_part.presentation.slide_height,
    )
    bg_rect.fill.solid()
    bg_rect.fill.fore_color.rgb = _hex_to_rgb(value)
    bg_rect.line.fill.background()
    # Send to back so other elements layer on top.
    bg_rect.element.getparent().remove(bg_rect.element)
    slide.shapes._spTree.insert(2, bg_rect.element)


def _render_background(slide, bg: dict, asset_lookup: Dict[str, str]) -> None:
    """Render the resolved layout-level background.

    Color fills the slide. Image places a picture by fit mode. The bootstrap
    seed background is never treated as a custom slide image if it leaks into
    a payload; TypeScript should already resolve it to white.
    """
    if bg["type"] == "color":
        _render_color_background(slide, bg["value"])
    elif bg["type"] == "theme":
        # Preserve the base presentation theme background (e.g. BNI sunburst in slide_layouts[11])
        return
    elif bg["type"] == "image":
        asset_id = bg.get("assetId") or bg.get("url", "")
        if asset_id == "_seed/kronos-bg":
            # The background and branding are already baked into the presentation master theme.
            # Do not draw any image shape, otherwise it will cover the master layout elements!
            return
        else:
            path = asset_lookup.get(asset_id) if asset_id else None
        if not path or not os.path.exists(path):
            if bg.get("url") and os.path.exists(bg["url"]):
                path = bg["url"]
        if not path or not os.path.exists(path):
            _render_missing_asset_placeholder(
                slide, {"x": 0, "y": 0, "w": SLIDE_W_IN_FALLBACK, "h": SLIDE_H_IN_FALLBACK}
            )
            return
        from PIL import Image as _PILImage
        try:
            with _PILImage.open(path) as im:
                img_w, img_h = im.size
        except Exception:
            img_w, img_h = 0, 0
        fit = bg.get("fit", "cover")
        x_in, y_in, w_in, h_in = _compute_background_fit_rect(
            fit, SLIDE_W_IN_FALLBACK, SLIDE_H_IN_FALLBACK, img_w, img_h
        )
        pic = slide.shapes.add_picture(
            path,
            left=Inches(x_in),
            top=Inches(y_in),
            width=Inches(w_in),
            height=Inches(h_in),
        )
        # Send to back.
        pic.element.getparent().remove(pic.element)
        slide.shapes._spTree.insert(2, pic.element)


# Seed assets that duplicate chrome already baked into kronos_theme.pptx
# (layout 11). Painting them again causes double header/footer/logo.
_SEED_BAKED_CHROME_ASSETS = frozenset({
    "_seed/kronos-bg",
    "_seed/kronos-header",
    "_seed/kronos-footer",
})
_NATIVE_RENEWAL_FRAME_ELEMENT_IDS = frozenset({"lt20-accent-frame"})


def is_empty_or_default_layout(doc: Optional[dict]) -> bool:
    """Return True if doc has no custom elements and has default/theme white background."""
    if not doc or not isinstance(doc, dict):
        return True
    elements = doc.get("elements")
    if elements and len(elements) > 0:
        return False
    bg = doc.get("background")
    if not bg or not isinstance(bg, dict):
        return True
    bg_type = bg.get("type", "color")
    bg_val = str(bg.get("value", "")).upper()
    return bg_type == "theme" or (bg_type == "color" and bg_val in ("#FFFFFF", "WHITE", ""))


def uses_baked_theme_chrome(doc: Optional[dict]) -> bool:
    """True when the slide relies on presentation-master / layout-11 chrome.

    background.type == "theme" preserves the base deck chrome. After
    mergeChapterThemeIntoDocument, that often becomes
    ``{type: image, assetId: _seed/kronos-bg}`` which Python also refuses to
    paint — same baked chrome. In both cases seed header/footer images must
    not be drawn on top.
    """
    if not doc or not isinstance(doc, dict):
        return False
    bg = doc.get("background")
    if not bg or not isinstance(bg, dict):
        return False
    if bg.get("type") == "theme":
        return True
    return bg.get("type") == "image" and bg.get("assetId") == "_seed/kronos-bg"


def _filter_seed_baked_chrome_elements(elements: list) -> list:
    """Drop seed header/footer/bg image elements; keep custom (non-seed) assets."""
    out = []
    for el in elements or []:
        if (
            el.get("type") == "image"
            and el.get("assetId") in _SEED_BAKED_CHROME_ASSETS
        ):
            continue
        out.append(el)
    return out


def render_chrome(slide, doc: dict, asset_lookup: Optional[Dict[str, str]] = None) -> None:
    """Render the document's background + static elements onto `slide`.
    Order: background first, then elements in array order. Slot regions are
    NOT rendered here — Python templates fill them with meeting data.

    `asset_lookup` is a dict mapping LayoutAsset.id to absolute filesystem
    path. When None (or asset missing), image elements are silently skipped.
    """
    asset_lookup = asset_lookup or {}
    if is_managed_full_slide_video_document(doc):
        # The Node compositor omits chapter-theme elements for this mode, but
        # filter them here as a renderer-side boundary too. A deliberately
        # saved, non-theme overlay remains part of the chapter's layout.
        suppress_managed_full_slide_chrome(slide)
        render_elements(
            slide,
            [element for element in doc.get("elements", []) if not is_chapter_theme_element(element)],
            asset_lookup,
        )
        return
    if is_empty_or_default_layout(doc):
        return
    _render_background(slide, doc.get("background", {"type": "theme"}), asset_lookup)
    
    # Do not render Next.js MasterLayout chrome for Welcome Slide,
    # as it is fully handled by templates_content.py's build_welcome_slide.
    if doc.get("templateKey") == "welcome":
        return

    elements = doc.get("elements", [])
    if uses_baked_theme_chrome(doc):
        elements = _filter_seed_baked_chrome_elements(elements)
    if getattr(slide, "_r6b_native_renewal_frames", False):
        elements = [element for element in elements
                    if element.get("id") not in _NATIVE_RENEWAL_FRAME_ELEMENT_IDS]
    render_elements(slide, elements, asset_lookup)


# ── Public API surface ────────────────────────────────────────────────────

__all__ = [
    "REF_BODY_X",
    "REF_BODY_Y",
    "REF_BODY_W",
    "REF_BODY_H",
    "arrange_photos_in_bbox",
    "get_slot",
    "slots_of_kind",
    "render_chrome",
    "render_elements",
    "uses_baked_theme_chrome",
    "is_managed_full_slide_video_document",
    "suppress_managed_full_slide_chrome",
    "is_chapter_theme_element",
]
