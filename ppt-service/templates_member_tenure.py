"""Isolated Weekly/R&T tenure drawing; never changes existing slide shapes.

Design (owner, 13 Oct 2026): a LARGE bold RED number with the words smaller
next to it, e.g. a big "5" and a small "Years In BNI" ("1 Year In BNI" for
one), placed to the right of the unchanged production timer.

* Number: bold Arial, BNI red (``theme.RED``, C8102E), and EXACTLY the size of
  the countdown digits. Those are burned into the timer video by
  ``theme.generate_countdown_video`` (drawtext fontsize = int(0.7 * min(video
  w, h)) px on a 240 px tall movie), so their point size is derived from the
  timer shape itself: 121 px x (1209751 EMU / 240 px) = 48.0 pt on the
  production timer.
* Words: Arial regular 20 pt (the R&T stat captions / Next Presenter size) in
  the slide's secondary text grey (5D6268); ``words_rgb`` selects red instead.
* Never truncated. When space is short the WORDS shrink first (to a 10 pt
  floor); only then does the number shrink, and that is logged.

The caller must supply the actual, final timer shape after layout application.
This module does not fetch data, infer tenure, adjust timers or render media.
"""
import logging
import math
import re

from pptx.dml.color import RGBColor
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.util import Inches, Pt

from theme import RED
from theme_runtime import COUNTDOWN_PX_HEIGHT

log = logging.getLogger(__name__)

FONT = "Arial"
WORDS_PT = 20.0
WORDS_FLOOR_PT = 10.0              # words shrink to here before the number does
MIN_NUMBER_PT = 14.0               # below this the whole label is omitted
NUMBER_RGB = RED                   # BNI red already used by the theme (C8102E)
WORDS_RGB = RGBColor(0x5D, 0x62, 0x68)   # the slide's secondary text colour
_COUNTDOWN_FONT_FACTOR = 0.7       # theme.generate_countdown_video: fontsize

CLEAR_OF_TIMER = int(Inches(.20))  # blank space between timer and number
CLEAR_OF_SHAPES = int(Inches(.04))
MAX_WIDTH = int(Inches(3.2))       # keeps the label in the left column
LINE_HEIGHT_EM = 1.2               # Arial line box (1.15 em) plus headroom
# Native PowerPoint puts the number's baseline ~2.4 px (1600 px export) below the
# countdown digits' baseline when both are centred; this lifts it onto the same line.
BASELINE_NUDGE = -int(Inches(.02))
SAFETY = 1.04                      # headroom over exact Arial advances

# The ONLY string the data side sends (src/lib/membership-tenure/formatter.ts):
# "<years> Year In BNI" for exactly one, "<years> Years In BNI" otherwise;
# the empty string for unknown or under one year. Anything else draws nothing.
_LABEL = re.compile(r"([1-9][0-9]*) (Year|Years) In BNI")

# Arial advance widths per 1000 em (Liberation Sans is metric-identical).
# Digits are 556 in both Regular and Bold; the words are Regular.
_DIGIT = 556
_WORDS = {" ": 278, "Y": 667, "e": 556, "a": 556, "r": 333, "s": 500,
          "I": 278, "n": 556, "B": 667, "N": 722}


def parse_tenure_label(label):
    """Return ``(number_text, words_text)`` for the contract string, else None."""
    if not isinstance(label, str):
        return None
    match = _LABEL.fullmatch(label)
    if not match or ((match[1] == "1") == (match[2] == "Years")):
        return None
    return match[1], label[len(match[1]):]


def _floor_half(value):
    """Round DOWN to half a point, tolerating float noise (47.9999999 -> 48.0)."""
    return math.floor(value * 2 + 1e-3) / 2


def timer_digit_pt(timer_shape):
    """Point size of the countdown digits drawn inside ``timer_shape``'s movie.

    Mirrors ``theme_runtime.countdown_style`` + ``generate_countdown_video``:
    the movie is COUNTDOWN_PX_HEIGHT px tall and as wide as the slot's aspect
    ratio gives; the digits are int(0.7 * min(width, height)) px. Rounded down
    to half a point (48.02 -> 48.0 on the production timer).
    """
    width, height = int(timer_shape.width), int(timer_shape.height)
    if width <= 0 or height <= 0:
        return None
    video_w = max(2, int(round(COUNTDOWN_PX_HEIGHT * width / height / 2.0)) * 2)
    font_px = int(min(video_w, COUNTDOWN_PX_HEIGHT) * _COUNTDOWN_FONT_FACTOR)
    return _floor_half(font_px * height / COUNTDOWN_PX_HEIGHT / 12700)


def _width_emu(number, words, number_pt, words_pt):
    units = len(number) * _DIGIT * number_pt + sum(_WORDS[c] for c in words) * words_pt
    return units / 1000 * 12700 * SAFETY


def draw_membership_tenure(slide, data, *, template_key, timer_shape,
                           slide_width, slide_height, words_rgb=None):
    """Append one complete label right of a present timer, or return None.

    Unknown and under-one-year values arrive as the empty string and draw
    nothing (no shape, no empty box); invalid strings draw nothing and are
    logged. Content frames (including entire video viewports) and outward
    picture outlines are conservative obstacles. Full-slide backgrounds are
    behind the label, not content obstacles. No native paint is inferred.
    A valid label with no room even at the minimum legible size is omitted
    whole (and logged): it must never overlap or truncate, and a decorative
    label must never abort the generation of a whole deck.
    ``words_rgb`` overrides the words colour (default: the slide's grey).
    """
    if (template_key not in ("weekly_presentation", "referrals_testimonials")
            or data.get("__unit") in ("fff", "power_slot") or timer_shape is None):
        return None
    label = data.get("membership_tenure_text")
    parsed = parse_tenure_label(label)
    if parsed is None:
        if label not in (None, ""):
            log.warning("membership_tenure_text %r is not a valid tenure label; "
                        "drawing nothing", label)
        return None
    number, words = parsed
    existing = tuple(slide.shapes)
    if not any(s._element is timer_shape._element for s in existing):
        return None

    number_max = timer_digit_pt(timer_shape)
    if number_max is None:
        return None
    timer_right = int(timer_shape.left + timer_shape.width)
    # Vertical band: the timer's own height (clipped to the slide), centred on
    # the timer so the number lines up with the countdown digits.
    timer_bottom = min(int(slide_height), int(timer_shape.top + timer_shape.height))
    room = timer_bottom - int(timer_shape.top) - 2 * CLEAR_OF_SHAPES
    centre = (int(timer_shape.top) + timer_bottom) // 2 + BASELINE_NUDGE
    band_h = min(round(LINE_HEIGHT_EM * number_max * 12700), room)
    if band_h <= 0:
        log.warning("membership tenure %r omitted: timer leaves no vertical room", label)
        return None
    top = centre - band_h // 2
    bottom = top + band_h

    lo = timer_right + CLEAR_OF_TIMER
    hi = min(int(slide_width) - CLEAR_OF_SHAPES, lo + MAX_WIDTH)
    intervals = [(lo, hi)] if lo < hi else []
    for shape in existing:
        # Layout backgrounds intentionally sit behind all foreground content.
        # A full-slide picture is also a background; never ignore a media
        # viewport or a foreground textbox just because its frame is large.
        plain = not shape.has_text_frame or not shape.text
        if plain and shape.shape_type != 16 and (
                shape.left <= 0 and shape.top <= 0
                and shape.left + shape.width >= slide_width
                and shape.top + shape.height >= slide_height):
            continue
        # Legacy builders identify their own decorative footer explicitly.
        # Never infer that an arbitrary overlapping content box is a backdrop.
        if any(shape._element is element for element in
               getattr(slide, "_membership_tenure_backdrops", ())):
            continue
        # Outward picture outlines need their full width, not an inward half.
        line = shape._element.find(".//{http://schemas.openxmlformats.org/drawingml/2006/main}ln")
        stroke = int(line.get("w", "0")) if line is not None else 0
        if shape.top - stroke >= bottom or shape.top + shape.height + stroke <= top:
            continue
        start = int(shape.left) - stroke - CLEAR_OF_SHAPES
        end = int(shape.left + shape.width) + stroke + CLEAR_OF_SHAPES
        free = []
        for a, b in intervals:
            if end <= a or start >= b:
                free.append((a, b))
            else:
                if a < start:
                    free.append((a, start))
                if end < b:
                    free.append((end, b))
        intervals = free

    # Prefer the interval nearest the timer that holds the label; shrink
    # (never truncate) to fit it: the words first, the number only after that.
    digits, units = len(number) * _DIGIT, sum(_WORDS[c] for c in words)
    per_pt = 12700 * SAFETY / 1000      # EMU per (1/1000 em x pt)
    # The line box must stay inside the band; this caps the number only when
    # the timer leaves less vertical room than a full-size line needs.
    number_cap = min(number_max, _floor_half(band_h / (LINE_HEIGHT_EM * 12700)))
    for a, b in intervals:
        budget = (b - a) / per_pt
        number_pt = number_cap
        words_pt = min(WORDS_PT, _floor_half((budget - digits * number_pt) / units))
        if words_pt < WORDS_FLOOR_PT:
            words_pt = WORDS_FLOOR_PT
            number_pt = min(number_cap, _floor_half((budget - units * words_pt) / digits))
        if number_pt >= MIN_NUMBER_PT and number_pt >= words_pt:
            left, right = a, b
            break
    else:
        log.warning("membership tenure %r omitted: no clear space right of the timer", label)
        return None
    if number_pt < number_max:
        log.warning("membership tenure %r: number shrunk from %.1f to %.1f pt to avoid overlap",
                    label, number_max, number_pt)
    width = min(right - left, math.ceil(_width_emu(number, words, number_pt, words_pt)))
    height = min(band_h, math.ceil(LINE_HEIGHT_EM * number_pt * 12700))
    top = centre - height // 2

    shape = slide.shapes.add_textbox(left, top, width, height)
    shape.name = "membership_tenure_text"
    frame = shape.text_frame
    frame.margin_left = frame.margin_right = 0
    frame.margin_top = frame.margin_bottom = 0
    frame.word_wrap = False
    frame.auto_size = MSO_AUTO_SIZE.NONE
    frame.vertical_anchor = MSO_ANCHOR.MIDDLE
    paragraph = frame.paragraphs[0]
    paragraph.alignment = PP_ALIGN.LEFT
    paragraph.line_spacing = 1.0
    paragraph.space_before = paragraph.space_after = Pt(0)
    for text, size, bold, colour in ((number, number_pt, True, NUMBER_RGB),
                                     (words, words_pt, False, words_rgb or WORDS_RGB)):
        run = paragraph.add_run()
        run.text = text
        run.font.name = FONT
        run.font.size = Pt(size)
        run.font.bold = bold
        run.font.italic = False
        run.font.color.rgb = colour
    return shape
