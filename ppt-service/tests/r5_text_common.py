"""Shared fixtures for the R5 text-lane tests (items 1, 2 and 13): real LT20 Weekly / R&T master geometry.

The LT20 Weekly / R&T geometry below is the real staging master geometry (07 Oct deck): its slot boxes
overlap or abut, which is what produced text blocks that "just miss one another by like 1 thread".
"""
import os
import sys

from pptx import Presentation
from pptx.util import Inches

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from slide_templates import build_full_presentation
from templates_weekly import _wrapped_line_count

LINE = 1.22                      # PowerPoint line box (BoundHeight) / point size: Arial 1.2, Calibri 1.22
MIN_GAP_IN = 0.10                # owner requirement, measured on PowerPoint's own text bounds
NEXT_PRESENTER = "Next Presenter – Hegins Christian"


def _slot(name, kind, bbox, font=None, align="left", valign="middle"):
    slot = {"name": name, "kind": kind, "bbox": dict(zip(("x", "y", "w", "h"), bbox))}
    if font:
        slot["defaultFont"] = {"family": "Arial", "size": font[0], "weight": font[1], "color": "#3B48AE"}
        slot["align"] = align
        slot["verticalAlign"] = valign
    return slot


def _weekly_master(with_media=True):
    slots = [
        _slot("title", "title", (1.099, 1.373, 8.0, 0.677), (35, 700)),
        _slot("photo", "photo_grid", (1.099, 2.198, 3.25, 3.979)),
        _slot("name", "names", (5.104, 2.938, 4.55, 1.2), (50, 700)),
        _slot("company", "body", (5.104, 4.323, 4.55, 1.1), (50, 400)),
        _slot("business_type", "body", (5.104, 3.923, 4.55, 0.5), (30, 400)),
        _slot("next_presenter", "body", (5.104, 5.56, 4.55, 0.6), (20, 400)),
        _slot("timer", "body", (1.099, 6.177, 0.963, 1.323)),
    ]
    if with_media:
        slots.append(_slot("video_path", "photo_grid", (9.839, 1.596, 2.955, 3.979)))
    return {"templateKey": "weekly_presentation", "meta": {"sourceStaticMode": "replace"},
            "background": {"type": "color", "value": "#FFFFFF"}, "slots": slots, "elements": []}


def _rnt_master():
    slots = [
        _slot("title", "title", (1.099, 1.393, 8.0, 0.677), (40, 700)),
        _slot("photo", "photo_grid", (1.099, 2.198, 3.25, 3.979)),
        _slot("name", "names", (5.104, 2.46, 6.771, 0.729), (50, 700)),
        _slot("company", "body", (5.104, 3.71, 6.771, 0.9), (50, 400)),
        _slot("business_type", "body", (5.104, 3.21, 6.771, 0.5), (30, 400)),
        _slot("next_presenter", "body", (5.104, 5.942, 6.771, 0.458), (20, 400)),
        _slot("timer", "body", (1.099, 6.177, 0.963, 1.323)),
        _slot("referrals", "body", (5.104, 4.62, 1.562, 1.1), (45, 700), valign="top"),
        _slot("one_to_ones", "body", (6.927, 4.62, 1.562, 1.1), (45, 700), valign="top"),
        _slot("ceus", "body", (8.75, 4.62, 1.562, 1.1), (45, 700), valign="top"),
    ]
    for slot in slots:
        if slot["name"] in ("referrals", "one_to_ones", "ceus"):
            slot["labelFont"] = {"family": "Arial", "size": 20, "weight": 400, "color": "#5D6268"}
    return {"templateKey": "referrals_testimonials", "meta": {"sourceStaticMode": "replace"},
            "background": {"type": "color", "value": "#FFFFFF"}, "slots": slots, "elements": []}


def _theme(**kw):
    base = {"id": "t", "name": "t", "chromeMode": "BASE_LAYOUT", "fontFamily": "Arial"}
    base.update(kw)
    return base


def _deck(template, master, data, theme=None):
    full = {"name": "Chirag Parekh", "photo": "", "business_type": "Real Estate Development",
            "company": "Dream Buildcon", "next_presenter": "Hegins Christian", "show_timer": False,
            "referrals": "12", "one_to_ones": "34", "ceus": "5"}
    full.update(data)
    return Presentation(build_full_presentation(
        [{"template": template, "_origin_id": "m", "data": full}],
        chapter_id="other-chapter", kronos_chapter_id="kronos",
        resolved_layouts={"m": master}, linked_layout_keys=["m"], chapter_theme=theme))


def _blocks(slide):
    """Text blocks as PowerPoint bounds them: (text, x0, x1, top, bottom) in inches."""
    out = []
    for shape in slide.shapes:
        if not shape.has_text_frame or not shape.text_frame.text.strip() or shape.text_frame.text == "No Photo":
            continue
        frame = shape.text_frame
        paragraphs = [p for p in frame.paragraphs if p.runs]
        if not paragraphs or any(p.runs[0].font.size is None for p in paragraphs):
            continue
        mt, mb = frame.margin_top / Inches(1), frame.margin_bottom / Inches(1)
        ml, mr = frame.margin_left / Inches(1), frame.margin_right / Inches(1)
        usable = shape.width / Inches(1) - ml - mr
        height = sum(
            _wrapped_line_count(p.text, p.runs[0].font.size.pt, usable, p.runs[0].font.name, bool(p.runs[0].font.bold))
            * p.runs[0].font.size.pt * LINE / 72
            for p in paragraphs
        )
        top0, h0 = shape.top / Inches(1), shape.height / Inches(1)
        anchor = frame._txBody.bodyPr.get("anchor", "t")
        if anchor == "ctr":
            top = top0 + mt + (h0 - mt - mb - height) / 2
        elif anchor == "b":
            top = top0 + h0 - mb - height
        else:
            top = top0 + mt
        x0 = shape.left / Inches(1)
        out.append((frame.text, x0, x0 + shape.width / Inches(1), top, top + height))
    return out


def _min_vertical_gap(slide):
    blocks = _blocks(slide)
    worst = None
    for i, a in enumerate(blocks):
        for b in blocks[i + 1:]:
            if min(a[2], b[2]) - max(a[1], b[1]) <= 0:
                continue
            gap = max(b[3] - a[4], a[3] - b[4])
            if worst is None or gap < worst[0]:
                worst = (gap, a[0][:20], b[0][:20])
    return worst


def _shape(slide, text):
    return next(s for s in slide.shapes if s.has_text_frame and s.text_frame.text == text)


def _right_edge(shape):
    return (shape.left + shape.width) / Inches(1)


