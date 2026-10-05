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

import re
from typing import Any, Iterator, List, Optional

from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.oxml.ns import qn

_HEX_RE = re.compile(r"^#?([0-9A-Fa-f]{6})$")
_TITLE_PLACEHOLDERS = {"title", "ctrTitle"}
_WELCOME_BINDINGS = ("chapter_name", "meeting_details")
_CENTRED_BINDINGS = ("chapter_name", "meeting_details", "tagline")
_MARK_ATTR = "_r5_title_elements"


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
