"""Shared LT20 rect-mode rendering for non-Weekly person slides.

Builders retain ownership of their title and field selection.  This module owns
the common 1--8 portrait frames and caption slots, so a person shown in a
single announcement, sponsor card, or multi-person row has the same place for
the same member count.
"""
from __future__ import annotations

from typing import Any, Mapping, Sequence

from pptx.dml.color import RGBColor
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.util import Inches, Pt

from linked_bindings import register_shape
from reference_member_cards import lt20_card_width, reference_card_geometry
from theme import DARK_GRAY, RED, _add_rounded_photo, _add_title
from theme_runtime import current_chapter_theme


LT20_PEOPLE_BBOX = {"x": 0.667, "y": 2.15, "w": 10.9, "h": 4.15}
_NAME_PT = 16
_DETAIL_PT = 12
_HERO_NAME_COLOR = "595959"


def _hex_color(value: Any, fallback: RGBColor) -> RGBColor:
    if not isinstance(value, str):
        return fallback
    token = value.lstrip("#")
    if len(token) != 6:
        return fallback
    try:
        return RGBColor.from_string(token.upper())
    except ValueError:
        return fallback


def _theme_colors():
    palette = (current_chapter_theme() or {}).get("palette") or {}
    return (
        _hex_color(palette.get("primary"), RED),
        _hex_color(palette.get("muted"), DARK_GRAY),
        _hex_color(palette.get("text"), DARK_GRAY),
    )


def _measure_family() -> str:
    return (current_chapter_theme() or {}).get("fontFamily") or "Arial"


def _caption_lines(people: Sequence[Mapping[str, Any]], fields: Sequence[str], card_width: float):
    """Reserve two lines for a whole field on every card only when required."""
    from templates_weekly import _MIN_MEMBER_FONT_PT, _member_width_in

    family = _measure_family()
    lines = []
    for field in ("name", *fields):
        bold = field == "name"
        lines.append(2 if any(
            (value := str(person.get(field, "") or ""))
            and _member_width_in(value, _MIN_MEMBER_FONT_PT, family, bold) > card_width
            for person in people
        ) else 1)
    return lines


def _uniform_sizes(people: Sequence[Mapping[str, Any]], fields: Sequence[str], geometry):
    """Return the one measured size used for each normal-card caption role."""
    from templates_weekly import _fit_member_size

    family = _measure_family()
    first_card = geometry["cards"][0]
    sizes = {}
    for caption in first_card["text"]:
        field = caption["field"]
        max_pt = caption["max_pt"]
        height = caption["bbox"]["h"] if caption.get("lines", 1) > 1 else None
        sizes[field] = min(
            _fit_member_size(
                str(person.get(field, "") or ""), max_pt, caption["bbox"]["w"], field,
                font_family=family, bold=field == "name", slot_height_in=height,
            )
            for person in people
        )
    return sizes


def _add_caption(slide, text: str, bbox, *, size: float, color: RGBColor, bold: bool, align: str):
    shape = slide.shapes.add_textbox(
        Inches(bbox["x"]), Inches(bbox["y"]), Inches(bbox["w"]), Inches(bbox["h"]),
    )
    text_frame = shape.text_frame
    text_frame.word_wrap = True
    text_frame.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
    text_frame.margin_left = text_frame.margin_right = 0
    text_frame.margin_top = text_frame.margin_bottom = 0
    text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE if align == "left" else MSO_ANCHOR.TOP
    paragraph = text_frame.paragraphs[0]
    paragraph.text = text
    paragraph.alignment = PP_ALIGN.LEFT if align == "left" else PP_ALIGN.CENTER
    paragraph.font.name = _measure_family()
    paragraph.font.size = Pt(size)
    paragraph.font.color.rgb = color
    paragraph.font.bold = bold
    return shape


def render_standard_people_slide(
    prs,
    *,
    title: str,
    people: Sequence[Mapping[str, Any]],
    detail_fields: Sequence[str],
    title_color=RED,
    title_font_size: int = 40,
    title_top: float = 0.35,
    title_italic: bool = False,
    bindings: Mapping[str, str | None] | None = None,
):
    """Render one rect-mode people page through the P1.1 LT20 grid engine.

    ``detail_fields`` is at most two fields: the first is the assignment or
    category line, the optional second is company.  Callers that formerly
    displayed both role and category combine them before entry; no information
    is discarded and the company retains its separate standard slot.
    """
    if not 1 <= len(people) <= 8:
        raise ValueError("standard people slides accept between 1 and 8 members")
    if len(detail_fields) > 2 or "name" in detail_fields:
        raise ValueError("standard people slides accept at most two detail fields")

    bindings = bindings or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    if title:
        title_shape = _add_title(slide, title, font_size=title_font_size, color=title_color,
                                 top=title_top, italic=title_italic)
        if (key := bindings.get("title", "title")):
            register_shape(slide, key, title_shape)

    fields = list(detail_fields)
    if len(people) == 1:
        geometry = reference_card_geometry(1, fields, LT20_PEOPLE_BBOX, style="lt20")
        sizes = {}
    else:
        card_width = lt20_card_width(len(people), LT20_PEOPLE_BBOX)
        lines = _caption_lines(people, fields, card_width)
        geometry = reference_card_geometry(
            len(people), fields, LT20_PEOPLE_BBOX, style="lt20",
            name_pt=_NAME_PT, detail_pt=_DETAIL_PT, caption_lines=lines,
        )
        sizes = _uniform_sizes(people, fields, geometry)

    primary, muted, text_color = _theme_colors()
    for card, person in zip(geometry["cards"], people):
        photo = _add_rounded_photo(
            slide, person.get("photo", ""),
            Inches(card["portrait"]["bbox"]["x"]), Inches(card["portrait"]["bbox"]["y"]),
            Inches(card["portrait"]["bbox"]["w"]), Inches(card["portrait"]["bbox"]["h"]),
            crop_x=person.get("photo_crop_x"), crop_y=person.get("photo_crop_y"),
            crop_zoom=person.get("photo_crop_zoom"),
        )
        if (key := bindings.get("photo", "photo")):
            register_shape(slide, key, photo)
        for caption in card["text"]:
            field = caption["field"]
            hero = bool(caption.get("hero"))
            if hero:
                size = caption["max_pt"]
                color = _hex_color(_HERO_NAME_COLOR, text_color) if field == "name" else (
                    primary if field == "company" else text_color
                )
            else:
                size = sizes[field]
                color = primary if field == "name" else muted
            shape = _add_caption(
                slide, str(person.get(field, "") or ""), caption["bbox"], size=size,
                color=color, bold=field == "name", align="left" if hero else "center",
            )
            key = bindings.get(field, field)
            if key:
                register_shape(slide, key, shape)
    return slide
