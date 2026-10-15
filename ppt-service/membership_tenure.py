"""Membership tenure ("N Years In BNI") line for member presentation cards.

The Node generator already sends ``membership_tenure_text`` on Weekly
Presentation and Referrals & Testimonials cards (see
``src/lib/membership-tenure/formatter.ts``): ``"8 Years In BNI"``,
``"1 Year In BNI"``, or an empty string when the member has under one year or
no known tenure. This module draws that text as one editable box named
``membership_tenure_text``: the number in bold red and the label in grey,
matching the approved PREVIEW-tenure-full-deck.pptx geometry.

The line is purely additive: cards without the field (older payloads, Power
Slot and Fastest Finger First units) render exactly as before, and the box is
skipped when the target area is already occupied by another shape (for
example the red Next Presenter bar of the legacy video layout) or when a
shape with the same name already exists on the slide. Both outcomes produce
structured diagnostics retained by the presentation caller; no layout moves.
"""
import re

from pptx.dml.color import RGBColor
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Emu, Pt

TENURE_SHAPE_NAME = "membership_tenure_text"
TENURE_TEMPLATES = frozenset({"weekly_presentation", "referrals_testimonials"})
_SKIPPED_UNITS = frozenset({"power_slot", "fff"})

# Geometry and styling taken from the approved preview deck.
_LEFT = Emu(4249383)
_TOP = Emu(5869075)
_WIDTH = Emu(1791375)
_HEIGHT = Emu(731520)
_NUMBER_COLOR = RGBColor(0xC8, 0x10, 0x2E)
_LABEL_COLOR = RGBColor(0x5D, 0x62, 0x68)
_FONT = "Arial"

_TEXT_RE = re.compile(r"^(\d+)\s+(Years?\s+In\s+BNI)$")


def membership_tenure_parts(data):
    """Return ``(number, label)`` to draw, or ``None`` to draw nothing.

    ``label`` keeps its leading space (``" Years In BNI"``) so the two runs
    read as one phrase. A non-empty text that does not match the standard
    ``"<n> Year(s) In BNI"`` shape is drawn whole in the label style.
    """
    if not isinstance(data, dict) or data.get("__unit") in _SKIPPED_UNITS:
        return None
    raw = data.get("membership_tenure_text")
    if not isinstance(raw, str) or not raw.strip():
        return None
    text = " ".join(raw.split())
    match = _TEXT_RE.match(text)
    if match:
        return match.group(1), " " + match.group(2)
    return "", text


def _is_background(shape, slide_area):
    try:
        return int(shape.width) * int(shape.height) >= slide_area * 0.5
    except (TypeError, ValueError):
        return True


def _tenure_obstructions(slide, slide_w, slide_h):
    left, top = int(_LEFT), int(_TOP)
    right, bottom = left + int(_WIDTH), top + int(_HEIGHT)
    slide_area = int(slide_w) * int(slide_h)
    existing, collisions = [], []
    for shape in slide.shapes:
        if shape.name == TENURE_SHAPE_NAME:
            existing.append(shape)
            continue
        if shape.left is None or shape.top is None or shape.width is None or shape.height is None:
            continue
        if _is_background(shape, slide_area):
            continue
        s_left, s_top = int(shape.left), int(shape.top)
        s_right, s_bottom = s_left + int(shape.width), s_top + int(shape.height)
        if s_left < right and s_right > left and s_top < bottom and s_bottom > top:
            collisions.append(shape)
    return existing, collisions


def _shape_diagnostic(shape):
    return {'shape_id': shape.shape_id, 'name': shape.name,
            'bounds': [int(shape.left), int(shape.top), int(shape.width), int(shape.height)]}


def add_membership_tenure(slide, data, slide_w, slide_h):
    """Return the drawn shape or None, retaining structured diagnostics on slide.

    No content/artwork moves. Existing tenure is distinguished from a foreign
    collision; the caller must retain ``_membership_tenure_diagnostics``.
    """
    parts = membership_tenure_parts(data)
    if parts is None:
        return None
    existing, collisions = _tenure_obstructions(slide, slide_w, slide_h)
    diagnostics = getattr(slide, '_membership_tenure_diagnostics', None)
    if diagnostics is None:
        diagnostics = slide._membership_tenure_diagnostics = []
    if existing:
        expected = ''.join(parts)
        matching = len(existing) == 1 and existing[0].has_text_frame and existing[0].text == expected
        diagnostics.append({
            'code': 'membership_tenure_existing',
            'status': 'already_present' if matching else 'existing_text_mismatch',
            'severity': 'info' if matching else 'warning',
            'target_bounds': [int(_LEFT), int(_TOP), int(_WIDTH), int(_HEIGHT)],
            'existing_shapes': [_shape_diagnostic(shape) for shape in existing],
        })
    if collisions:
        diagnostics.append({
            'code': 'membership_tenure_collision', 'status': 'blocked', 'severity': 'warning',
            'target_bounds': [int(_LEFT), int(_TOP), int(_WIDTH), int(_HEIGHT)],
            'collisions': [_shape_diagnostic(shape) for shape in collisions],
        })
    if existing or collisions:
        return None

    number, label = parts
    box = slide.shapes.add_textbox(_LEFT, _TOP, _WIDTH, _HEIGHT)
    box.name = TENURE_SHAPE_NAME
    tf = box.text_frame
    tf.word_wrap = False
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    paragraph = tf.paragraphs[0]
    paragraph.alignment = PP_ALIGN.LEFT

    runs = []
    if number:
        runs.append((number, 48, True, _NUMBER_COLOR))
    runs.append((label, 20, False, _LABEL_COLOR))
    for text, size, bold, color in runs:
        run = paragraph.add_run()
        run.text = text
        run.font.size = Pt(size)
        run.font.bold = bold
        run.font.italic = False
        run.font.name = _FONT
        run.font.color.rgb = color
    return box
