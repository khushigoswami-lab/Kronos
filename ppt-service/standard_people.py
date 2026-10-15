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
from reference_member_cards import lt20_card_width, lt20_line_height, reference_card_geometry
from theme import BLACK, DARK_GRAY, RED, _add_rounded_photo, _add_title, photo_rect_mode, place_lt20_grid_title
from theme_runtime import current_chapter_theme


LT20_PEOPLE_BBOX = {"x": 0.667, "y": 2.15, "w": 10.9, "h": 4.15}
_NAME_PT = 16
_DETAIL_PT = 12
_HERO_NAME_COLOR = "595959"
_CANONICAL_DETAIL_FIELDS = ("detail", "company")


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
    """Option A never adds caption rows: fit text at the font floor instead."""
    return [1] * (1 + len(fields))


def _uniform_sizes(people: Sequence[Mapping[str, Any]], fields: Sequence[str], card_width: float, lines, *, explicit=False):
    """Fit each normal-card role before its text-height box is laid out."""
    from templates_weekly import _fit_member_size

    family = _measure_family()
    sizes = {}
    maximums = [_NAME_PT] + [_DETAIL_PT] * len(fields)
    for field, max_pt, line_count in zip(("name", *fields), maximums, lines):
        # Two-line fallback fitting needs a provisional maximum-height box;
        # geometry is then rebuilt from the emitted fitted size below.
        height = line_count * lt20_line_height(max_pt) if explicit or line_count > 1 else None
        sizes[field] = min(
            _fit_member_size(
                str(person.get(field, "") or ""), max_pt, card_width, field,
                font_family=family, bold=field == "name", slot_height_in=height, max_lines=line_count,
            )
            for person in people
        )
    return sizes


def _hero_uniform_sizes(people: Sequence[Mapping[str, Any]], geometry, *, explicit=False):
    """Keep the separate LT20 hero fitting contract unchanged."""
    from templates_weekly import _fit_member_size

    family = _measure_family()
    return {
        caption["field"]: min(
            _fit_member_size(
                str(person.get(caption["field"], "") or ""), caption["max_pt"], caption["bbox"]["w"],
                caption["field"], font_family=family, bold=caption["field"] == "name",
                **({"slot_height_in": caption["bbox"]["h"], "max_lines": 1} if explicit else {}),
            )
            for person in people
        )
        for caption in geometry["cards"][0]["text"]
    }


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


def render_explicit_member_captions(slide, person, member_fields, bbox, *,
                                    name_pt=28, detail_pt=24, name_color=RED,
                                    detail_color=BLACK, align="left", bindings=None):
    """Fill three fixed caption rows without changing a legacy portrait box."""
    from templates_weekly import _fit_member_size
    bindings = bindings or {}
    detail_key = "role" if member_fields.get("role") else "category"
    values = [("name", person.get("name", "")),
              (detail_key, person.get(detail_key, "") if member_fields.get(detail_key) else ""),
              ("company", person.get("company", "") if member_fields.get("company") else "")]
    row_height = bbox["h"] / 3
    for index, (field, value) in enumerate(values):
        text = str(value or "").strip()
        if not text:
            continue
        row = dict(bbox, y=bbox["y"] + index * row_height, h=row_height)
        size = _fit_member_size(text, name_pt if index == 0 else detail_pt,
                                row["w"], field, font_family=_measure_family(),
                                bold=index == 0, slot_height_in=row_height, max_lines=1)
        shape = _add_caption(slide, text, row, size=size,
                             color=name_color if index == 0 else detail_color,
                             bold=index == 0, align=align)
        key = bindings.get(field, bindings.get("detail", field) if index == 1 else field)
        if key:
            register_shape(slide, key, shape)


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
    member_fields: Mapping[str, bool] | None = None,
    layout_count: int | None = None,
):
    """Render one rect-mode people page through the P1.1 LT20 grid engine.

    ``detail_fields`` may select the role/category and company captions, but
    their geometry is always reserved in that semantic order. Callers that
    formerly displayed both role and category combine them into ``detail``;
    company never shifts into the preceding slot when ``detail`` is blank.
    """
    if not 1 <= len(people) <= 8:
        raise ValueError("standard people slides accept between 1 and 8 members")
    count = len(people) if layout_count is None else layout_count
    if isinstance(count, bool) or not isinstance(count, int) or not len(people) <= count <= 8:
        raise ValueError('standard people layout_count must hold the page and be at most 8')
    if len(detail_fields) > 2 or any(field not in _CANONICAL_DETAIL_FIELDS for field in detail_fields):
        raise ValueError("standard people slides accept only detail and company captions")

    explicit = member_fields is not None
    if explicit:
        # One semantic detail slot; no subtitle fallback and no joined labels.
        people = [{**person,
                   "detail": person.get("role", "") if member_fields.get("role") else (
                       person.get("category", "") if member_fields.get("category") else ""),
                   "company": person.get("company", "") if member_fields.get("company") else ""}
                  for person in people]

    bindings = bindings or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    if title:
        title_shape = _add_title(slide, title, font_size=title_font_size, color=title_color,
                                 top=title_top, italic=title_italic)
        if photo_rect_mode() and 2 <= count <= 8:
            place_lt20_grid_title(title_shape, title)
        if (key := bindings.get("title", "title")):
            register_shape(slide, key, title_shape)

    # Reserve the role/category and company slots for every card, even when a
    # family does not populate one of them. This keeps same-count portraits,
    # names, and semantic caption positions identical across slide families.
    fields = list(_CANONICAL_DETAIL_FIELDS)
    if count == 1:
        geometry = reference_card_geometry(1, fields, LT20_PEOPLE_BBOX, style="lt20")
        sizes = _hero_uniform_sizes(people, geometry, explicit=explicit)
    else:
        card_width = lt20_card_width(count, LT20_PEOPLE_BBOX)
        lines = _caption_lines(people, fields, card_width)
        sizes = _uniform_sizes(people, fields, card_width, lines, explicit=explicit)
        geometry = reference_card_geometry(
            count, fields, LT20_PEOPLE_BBOX, style="lt20",
            name_pt=_NAME_PT, detail_pt=_DETAIL_PT, caption_lines=lines,
            caption_sizes=[sizes[field] for field in ("name", *fields)],
        )

    slots = [(index, 0.) for index in range(len(people))]
    if layout_count is not None and count > 1:
        from templates_champions import _centred_grid_slots, _register_grid_bounds
        from reference_member_cards import LT20_COLUMN_GAP
        groups = {}
        for card in geometry['cards']:
            if (key := bindings.get('photo', 'photo')):
                groups.setdefault(key, []).append(tuple(card['portrait']['bbox'][k] for k in ('x', 'y', 'w', 'h')))
            for caption in card['text']:
                if (key := bindings.get(caption['field'], caption['field'])):
                    groups.setdefault(key, []).append(tuple(caption['bbox'][k] for k in ('x', 'y', 'w', 'h')))
        _register_grid_bounds(slide, groups)
        slots = _centred_grid_slots(count, len(people), card_width + LT20_COLUMN_GAP)

    primary, muted, text_color = _theme_colors()
    caption_groups = {}
    for (index, offset), person in zip(slots, people):
        card = geometry['cards'][index]
        if offset:
            card['portrait']['bbox']['x'] += offset
            for caption in card['text']:
                caption['bbox']['x'] += offset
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
            text = str(person.get(field, "") or "")
            if not text:
                continue
            hero = bool(caption.get("hero"))
            if hero:
                size = sizes[field]
                color = _hex_color(_HERO_NAME_COLOR, text_color) if field == "name" else (
                    primary if field == "company" else text_color
                )
            else:
                size = sizes[field]
                color = primary if field == "name" else muted
            shape = _add_caption(
                slide, text, caption["bbox"], size=size,
                color=color, bold=field == "name", align="left" if hero else "center",
            )
            caption_groups.setdefault(field, []).append(shape.shape_id)
            key = bindings.get(field, field)
            if key:
                register_shape(slide, key, shape)
    slide.part._k2_uniform_caption_groups = list(caption_groups.values())
    return slide
