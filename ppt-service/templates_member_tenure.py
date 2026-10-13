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
* Placement: the WHOLE label is centred horizontally in the free band that runs
  from the timer's right edge to the left edge of the theme's footer artwork
  (measured from the layout/master artwork over the label's own rows, so the
  diagonal swoosh counts where it really is), with at least 0.20 in free on both
  sides. Other slide frames (Next Presenter, video, ...) shorten the band.
* Never truncated. When space is short the WORDS shrink first (to a 10 pt
  floor); only then does the number shrink, and that is logged.

The caller must supply the actual, final timer shape after layout application.
This module does not fetch data, infer tenure, adjust timers or render media.
"""
import hashlib
import io
import logging
import math
import re

from PIL import Image, ImageChops, ImageStat
from pptx.dml.color import RGBColor
from pptx.oxml.ns import qn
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

MIN_GAP = int(Inches(.20))         # least free space each side of the centred label
CLEAR_OF_SHAPES = int(Inches(.04))
NO_ART_MARGIN = int(Inches(.50))   # right bound when the layout has no artwork there
INK_DELTA = 14                     # per-channel difference from the page that counts as artwork
ALPHA_INK = 24                     # alpha above which a picture pixel counts as artwork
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


_RASTERS = {}


def _raster(blob):
    key = hashlib.sha1(blob).hexdigest()
    if key not in _RASTERS:
        if len(_RASTERS) > 32:
            _RASTERS.clear()
        _RASTERS[key] = Image.open(io.BytesIO(blob)).convert("RGBA")
    return _RASTERS[key]


def _background_blob(layout):
    """Image bytes of the layout's (else the master's) picture background, or None."""
    for owner in (layout, layout.slide_master):
        blips = owner._element.xpath("./p:cSld/p:bg//a:blip")
        if blips:
            rid = blips[0].get(qn("r:embed"))
            crop = owner._element.xpath("./p:cSld/p:bg//a:srcRect")
            box = tuple(int(crop[0].get(k, "0")) / 100000 for k in "ltrb") if crop else (0, 0, 0, 0)
            return owner.part.related_part(rid).blob, box
        if owner._element.xpath("./p:cSld/p:bg"):
            return None
    return None


def _ink_left(image, box, rect, top, bottom, lo, slide_w, slide_h, reference=None):
    """Leftmost x >= lo (EMU) where ``image`` has artwork across rows top..bottom.

    ``image`` is stretched over ``rect`` = (x, y, w, h) EMU after cropping the
    fractional ``box`` (l, t, r, b). Opaque pixels count when they differ from the
    page colour (``reference`` or the median of the first 0.4 in right of ``lo``);
    pictures with transparency count where alpha is set. None when there is none.
    """
    x, y, w, h = rect
    iw, ih = image.size
    cl, ct, cr, cb = (int(iw * box[0]), int(ih * box[1]), iw - int(iw * box[2]), ih - int(ih * box[3]))
    cw, ch = cr - cl, cb - ct
    if cw <= 0 or ch <= 0 or w <= 0 or h <= 0:
        return None
    y0, y1 = max(top, y), min(bottom, y + h)
    if y1 <= y0 or x + w <= lo:
        return None
    px0 = max(0, int((max(lo, x) - x) / w * cw) - 1)
    py0 = max(0, int((y0 - y) / h * ch))
    py1 = min(ch, int(math.ceil((y1 - y) / h * ch)) + 1)
    if px0 >= cw or py1 <= py0:
        return None
    region = image.crop((cl + px0, ct + py0, cr, ct + py1))
    alpha = region.getchannel("A")
    transparent = alpha.getextrema()[0] < 250
    if transparent:
        mask = alpha.point(lambda v: 255 if v > ALPHA_INK else 0)
    else:
        rgb = region.convert("RGB")
        strip = rgb.crop((0, 0, max(1, min(rgb.width, int(0.4 * 914400 / w * cw))), rgb.height))
        ref = reference or tuple(int(v) for v in ImageStat.Stat(strip).median)
        diff = ImageChops.difference(rgb, Image.new("RGB", rgb.size, ref))
        r, g, b = diff.split()
        mask = ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda v: 255 if v > INK_DELTA else 0)
    found = mask.getbbox()
    if not found:
        return None
    # One source pixel of safety against resampling and anti-aliasing.
    return x + int((px0 + found[0] - 1) / cw * w)


def layout_art_left(slide, top, bottom, lo, slide_w, slide_h):
    """Left edge (EMU) of the theme artwork over rows top..bottom, right of ``lo``.

    Reads the real layout and master: the picture background is analysed pixel by
    pixel (a swoosh's diagonal edge is found where it is on those rows), pictures
    by their bounds (alpha respected), other visible shapes by their bounds.
    Returns ``slide_w`` when nothing is there.
    """
    layout = slide.slide_layout
    edges = []
    found = _background_blob(layout)
    if found:
        blob, box = found
        try:
            edge = _ink_left(_raster(blob), box, (0, 0, slide_w, slide_h), top, bottom, lo,
                             slide_w, slide_h)
        except (OSError, ValueError):
            edge = None
        if edge is not None:
            edges.append(edge)
    for owner in (layout, layout.slide_master):
        for shape in owner.shapes:
            if shape.is_placeholder:
                continue
            x, y, w, h = int(shape.left or 0), int(shape.top or 0), int(shape.width or 0), int(shape.height or 0)
            if y + h <= top or y >= bottom or x + w <= lo or w <= 0 or h <= 0:
                continue
            if shape.shape_type == 13:                       # picture
                try:
                    pic = _raster(shape.image.blob)
                    crop = (shape.crop_left, shape.crop_top, shape.crop_right, shape.crop_bottom)
                    edge = _ink_left(pic, crop, (x, y, w, h), top, bottom, lo, slide_w, slide_h)
                    if edge is None and pic.getchannel("A").getextrema()[0] >= 250:
                        edge = max(x, lo)                    # opaque picture: its bounds
                except (OSError, ValueError, AttributeError):
                    edge = max(x, lo)                        # unreadable: its bounds
                if edge is not None:
                    edges.append(edge)
            else:
                visible = (shape.has_text_frame and shape.text.strip()) or \
                    shape._element.xpath(".//a:solidFill|.//a:gradFill|.//a:blipFill|.//a:ln[not(a:noFill)]")
                if visible:
                    edges.append(max(x, lo))
    return max(lo, min(edges)) if edges else int(slide_w)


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

    # The band: from the timer's right edge to the left edge of the layout artwork
    # on the label's own rows (never past the slide), then shortened by other
    # slide frames. The timer itself is the band's left boundary, not an obstacle.
    lo = timer_right
    art = layout_art_left(slide, top, bottom, lo, int(slide_width), int(slide_height))
    hi = min(art, int(slide_width) - NO_ART_MARGIN) if art >= slide_width else art
    intervals = [(lo, hi)] if lo < hi else []
    for shape in existing:
        if shape._element is timer_shape._element:
            continue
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
        budget = max(0, b - a - 2 * MIN_GAP) / per_pt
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
    width = min(right - left - 2 * MIN_GAP, math.ceil(_width_emu(number, words, number_pt, words_pt)))
    # Centre the whole label (number + words) in the band; both gaps are >= MIN_GAP.
    left = left + (right - left - width) // 2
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
