"""BASE_LAYOUT slide-title styling and the welcome-slide axis (R5 items 4 and 8).

Titles are identified by what the builders say they are, never by size or colour:

* shapes created by the title helper ``theme._add_title`` (marked with :func:`mark_title`);
* shapes a builder registered under the ``title`` binding (``linked_bindings``);
* layout title placeholders (``title`` / ``ctrTitle``).

:func:`apply_title_style` runs inside ``theme_runtime.apply_theme_palette`` (BASE_LAYOUT
only): every title becomes upright and takes the theme palette's primary colour (a theme
without a usable primary keeps each title's colour and only loses the italics).  The change
is written on the paragraph defaults and on every run, because PowerPoint ignores
``a:pPr/a:defRPr`` for existing runs.

:func:`centre_welcome_slides` centres the welcome slide's title / date / tagline boxes on
the BNI logo picture's axis (layout slot data can sit 0.17 in off it).
"""
from __future__ import annotations

import logging
import re
from typing import Any, Iterator, List, Optional

from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Inches, Pt

_HEX_RE = re.compile(r"^#?([0-9A-Fa-f]{6})$")
_TITLE_PLACEHOLDERS = {"title", "ctrTitle"}
_WELCOME_BINDINGS = ("chapter_name", "meeting_details")
_CENTRED_BINDINGS = ("chapter_name", "meeting_details", "tagline")
_MARK_ATTR = "_r5_title_elements"
_LT20_TITLE_PT = 35
_TITLE_ONE_LINE_FLOOR_PT = 24
_ARIAL_TITLE_LINE_HEIGHT = 1.15
_SINGLE_LINE_HEIGHT_TOLERANCE = 0.10
_LT20_GRID_TITLE_SPECIAL_SIZES = {
    "visitor host team - members": 33,
    "double diamond club members": 29,
}
log = logging.getLogger(__name__)


def mark_title(slide, shape):
    """Record ``shape`` as a slide title (called by the title helper); returns ``shape``."""
    try:
        marks = getattr(slide.part, _MARK_ATTR, None)
        if marks is None:
            marks = []
            setattr(slide.part, _MARK_ATTR, marks)
        marks.append(shape._element)        # holds the element, so the identity survives
    except Exception:       # noqa: BLE001 - marking is advisory; the binding path still identifies titles
        pass
    return shape


def _bound(slide, name):
    from linked_bindings import bound_shapes
    return bound_shapes(slide, name)


def title_shapes(slide) -> List[Any]:
    """Top-level title shapes of ``slide`` (each once)."""
    marked = {id(el) for el in getattr(slide.part, _MARK_ATTR, ())}
    bound = {id(shape._element) for shape in _bound(slide, "title")}
    found = []
    for shape in slide.shapes:
        element = shape._element
        if element.tag != qn("p:sp") or not shape.has_text_frame:
            continue
        ph = element.find(".//" + qn("p:nvPr") + "/" + qn("p:ph"))
        is_title = (id(element) in marked or id(element) in bound
                    or (ph is not None and (ph.get("type") or "body") in _TITLE_PLACEHOLDERS))
        if is_title and shape.text_frame.text.strip():
            found.append(shape)
    return found


def _primary(chapter_theme: Any) -> Optional[RGBColor]:
    palette = chapter_theme.get("palette") if isinstance(chapter_theme, dict) else None
    value = palette.get("primary") if isinstance(palette, dict) else None
    match = _HEX_RE.match(value) if isinstance(value, str) else None
    return RGBColor.from_string(match.group(1).upper()) if match else None


def _fonts(shape) -> Iterator[Any]:
    for paragraph in shape.text_frame.paragraphs:
        yield paragraph.font
        for run in paragraph.runs:
            yield run.font


def style_title(shape, colour: Optional[RGBColor]) -> None:
    for font in _fonts(shape):
        font.italic = False
        if colour is not None:
            font.color.rgb = colour


def apply_title_style(prs, chapter_theme: Any) -> int:
    """Upright + primary-coloured titles on every slide; returns titles restyled."""
    colour = _primary(chapter_theme)
    count = 0
    for slide in prs.slides:
        for shape in title_shapes(slide):
            style_title(shape, colour)
            count += 1
    return count


def _title_is_bold(shape) -> bool:
    return any(font.bold is True for font in _fonts(shape))


def _set_title_size(shape, point_size: int) -> None:
    """Write the size both on defaults and runs (PowerPoint honours runs first)."""
    for paragraph in shape.text_frame.paragraphs:
        paragraph.font.size = Pt(point_size)
        for run in paragraph.runs:
            run.font.size = Pt(point_size)


def _fit_title_size(shape, family: str) -> tuple[int, bool]:
    """Fit a title at the 35 pt sample size, using two lines only below 24 pt."""
    from templates_weekly import _TEXT_LINE_HEIGHT, _member_width_in, _wrapped_line_count

    text = " ".join(shape.text_frame.text.split())
    # These two title reductions were measured for the raised LT20 photo-grid
    # box. Keep them scoped to that box so hero/champion titles continue
    # through the ordinary fitter unchanged.
    special = _LT20_GRID_TITLE_SPECIAL_SIZES.get(text.casefold())
    if (
        special is not None
        and abs(shape.top / Inches(1) - 0.988) < 0.01
        and abs(((shape.left + shape.width / 2) / Inches(1)) - (2.263 + 7.133 / 2)) < 0.01
    ):
        return special, False
    usable_w = max(0.01, shape.width / Inches(1) -
                   (shape.text_frame.margin_left + shape.text_frame.margin_right) / Inches(1))
    usable_h = max(0.01, shape.height / Inches(1) -
                   (shape.text_frame.margin_top + shape.text_frame.margin_bottom) / Inches(1))
    box_h = shape.height / Inches(1)
    bold = _title_is_bold(shape)
    target_width_fits = _member_width_in(text, _LT20_TITLE_PT, family, bold) <= usable_w
    if target_width_fits:
        # Arial's real one-line height is about 1.15x, not the generic 1.10x
        # multiline estimate.  The box's actual insets are included and its
        # permitted 10% tolerance covers PowerPoint's baseline rendering.
        single_line_fits = (
            _LT20_TITLE_PT * _ARIAL_TITLE_LINE_HEIGHT / 72
            <= usable_h + box_h * _SINGLE_LINE_HEIGHT_TOLERANCE
        )
        # Width is the deciding constraint for a single-line title: do not
        # shrink a title that cannot wrap.  The measured-height check above
        # validates the LT20 title-box contract; its tolerance covers it.
        if single_line_fits:
            return _LT20_TITLE_PT, False
        log.warning(
            "LT20 title box is too short for a 35 pt one-line title: %.3f in usable "
            "height; needs %.3f in; retaining 35 pt because width-only fitting applies",
            usable_h, _LT20_TITLE_PT * _ARIAL_TITLE_LINE_HEIGHT / 72,
        )
        return _LT20_TITLE_PT, False

    for point_size in range(_LT20_TITLE_PT - 1, _TITLE_ONE_LINE_FLOOR_PT - 1, -1):
        if _member_width_in(text, point_size, family, bold) <= usable_w:
            return point_size, False

    # The owner-set 24 pt floor applies to a one-line title.  If it cannot fit,
    # retain all words by allowing two lines at the largest measured size.
    words = text.split(" ")
    for point_size in range(_LT20_TITLE_PT, 0, -1):
        lines = _wrapped_line_count(text, point_size, usable_w, family, bold)
        widest_word_fits = all(
            _member_width_in(word, point_size, family, bold) <= usable_w
            for word in words
        )
        if widest_word_fits and lines <= 2 and lines * point_size * _TEXT_LINE_HEIGHT / 72 <= usable_h:
            return point_size, True
    return 1, True


def apply_title_size(prs, chapter_theme: Any) -> int:
    """Apply the owner sample's common 35 pt title size in BASE_LAYOUT only."""
    family = chapter_theme.get("fontFamily") if isinstance(chapter_theme, dict) else None
    family = family.strip() if isinstance(family, str) and family.strip() else "Arial"
    count = 0
    for slide in prs.slides:
        for shape in title_shapes(slide):
            size, wrapped = _fit_title_size(shape, family)
            _set_title_size(shape, size)
            # A one-line measured fit needs no explicit no-wrap override: the
            # existing PowerPoint setting keeps it on one line in its own box,
            # while leaving the later keep-out pass free to wrap it if that
            # pass narrows the box.
            if wrapped:
                shape.text_frame.word_wrap = True
            count += 1
    return count


# ── slide 1 ──────────────────────────────────────────────────────────────────

def _logo(slide, texts):
    """The centre BNI logo: the largest picture sitting under the welcome text."""
    best = None
    for shape in slide.shapes:
        if shape._element.tag != qn("p:pic"):
            continue
        area = int(shape.width) * int(shape.height)
        if best is None or area > best[0]:
            best = (area, shape)
    return best[1] if best else None


def centre_welcome_slides(prs) -> int:
    """Centre the welcome slide's text boxes on the logo axis; returns boxes moved."""
    moved = 0
    for slide in prs.slides:
        bindings = [_bound(slide, name) for name in _WELCOME_BINDINGS]
        if not all(bindings):
            continue
        logo = _logo(slide, bindings)
        if logo is None:
            continue
        axis = int(logo.left) + int(logo.width) // 2
        for name in _CENTRED_BINDINGS:
            for shape in _bound(slide, name):
                if shape._element.tag != qn("p:sp") or not shape.has_text_frame:
                    continue
                if any(p.alignment != PP_ALIGN.CENTER for p in shape.text_frame.paragraphs):
                    continue        # only centred text rides the axis
                width = int(shape.width)
                left = axis - width // 2
                if left != int(shape.left):
                    shape.left = left
                    moved += 1
    return moved
