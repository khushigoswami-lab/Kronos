"""Isolated Weekly/R&T tenure drawing; never changes existing slide shapes.

The caller must supply the actual, final timer shape after layout application.
This module does not fetch data, infer tenure, adjust timers or render media.
"""
import re

from pptx.dml.color import RGBColor
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.util import Inches, Pt


def draw_membership_tenure(slide, data, *, template_key, timer_shape,
                           slide_width, slide_height):
    """Append one complete label beside a present timer, or return None.

    H supplies exact ``1YearInBNI`` / ``5YearsInBNI`` strings. Unknown and
    under-one-year values are empty upstream; invalid strings draw nothing.
    Content frames (including entire video viewports) are conservative
    obstacles. Full-slide backgrounds and plain rectangular timer backdrops
    are behind the label, not content obstacles. No native paint is inferred.
    A nonempty valid label with no space raises before adding any shape.
    """
    if (template_key not in ("weekly_presentation", "referrals_testimonials")
            or data.get("__unit") in ("fff", "power_slot") or timer_shape is None):
        return None
    label = data.get("membership_tenure_text")
    if not isinstance(label, str):
        return None
    match = re.fullmatch(r"([1-9][0-9]*)Year(s?)InBNI", label)
    if not match or ((match[1] == "1") == bool(match[2])):
        return None
    existing = tuple(slide.shapes)
    if not any(s._element is timer_shape._element for s in existing):
        return None

    # The gap is between the NEW label and its neighbours. It imposes no
    # clearance between the existing timer and the approved photo/ring.
    gap = int(Inches(.04))
    left = int(timer_shape.left + timer_shape.width) + gap
    right = int(slide_width) - gap
    bottom = min(int(slide_height), int(timer_shape.top + timer_shape.height)) - gap
    top = max(int(timer_shape.top) + gap, bottom - int(Inches(.30)))
    intervals = [(left, right)] if left < right and top < bottom else []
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
        start = int(shape.left) - stroke - gap
        end = int(shape.left + shape.width) + stroke + gap
        free = []
        for lo, hi in intervals:
            if end <= lo or start >= hi:
                free.append((lo, hi))
            else:
                if lo < start:
                    free.append((lo, start))
                if end < hi:
                    free.append((end, hi))
        intervals = free
    if not intervals:
        raise ValueError("membership tenure has no clear bottom space beside timer")
    # Prefer the nearest usable interval to the timer, preserving reading order.
    left, right = intervals[0]
    width, height = right - left, bottom - top
    # Every glyph in the restricted ASCII contract is <= 1em in regular Arial.
    # This intentionally overestimates width; 1.5em reserves line-height space.
    # Explicit sizing avoids Office autofit/truncation and platform font probes.
    size = min(18.0, width / (12700 * len(label)), height / (12700 * 1.5))
    size = int(size * 2) / 2  # Round DOWN to half a point, never overflow.
    if size < .5:
        raise ValueError("membership tenure has insufficient font space beside timer")

    shape = slide.shapes.add_textbox(left, top, width, height)
    shape.name = "membership_tenure_text"
    frame = shape.text_frame
    frame.margin_left = frame.margin_right = 0
    frame.margin_top = frame.margin_bottom = 0
    frame.word_wrap = False
    frame.auto_size = MSO_AUTO_SIZE.NONE
    frame.vertical_anchor = MSO_ANCHOR.MIDDLE
    paragraph = frame.paragraphs[0]
    paragraph.text = label
    paragraph.alignment = PP_ALIGN.LEFT
    paragraph.space_before = paragraph.space_after = Pt(0)
    paragraph.font.name = "Arial"
    paragraph.font.size = Pt(size)
    paragraph.font.bold = paragraph.font.italic = False
    paragraph.font.color.rgb = RGBColor(0, 0, 0)
    return shape
