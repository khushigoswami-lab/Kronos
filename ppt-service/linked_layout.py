"""Dynamic slots for explicitly selected layouts; no asset or identity inference."""
import copy
import math
import os
import subprocess
import tempfile

import imageio_ffmpeg
from PIL import Image
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.util import Inches

from linked_bindings import register_shape, register_shapes
from linked_chrome import validate_bound_layout
from master_layout import (
    _hex_to_rgb,
    apply_photo_shape,
    _apply_text_frame,
    _render_text,
    is_chapter_theme_element,
    is_managed_full_slide_video_document,
    render_chrome,
    render_elements,
    suppress_managed_full_slide_chrome,
)
from theme import _add_rounded_photo, _content_video_poster, _set_video_autoplay, photo_rect_mode, place_lt20_grid_title
from reference_member_cards import lt20_card_width, lt20_line_height, reference_card_geometry


SUPPORTED_TEMPLATES = frozenset({
    "video", "image_slide", "title_only", "multi_person",
    "weekly_presentation", "referrals_testimonials",
})

_MEMBER_CARD_COLUMNS = {"assignment": 2, "company": 3, "category": 3, "name_only": 4}
# The all-chapter masters retain the reference deck's header at 1.21" and
# footer starting at 6.41". A small gap on both sides is part of the card
# contract, not a visual suggestion, so a saved grid cannot consume chrome.
_MEMBER_CARD_SAFE_AREA = {"x": 0.66665, "y": 1.35, "w": 11.9997, "h": 4.95}


def _slot(doc, name, kind=None):
    matches = [s for s in doc.get("slots", []) if s.get("name") == name]
    if not matches and kind:
        matches = [s for s in doc.get("slots", []) if not s.get("name") and s.get("kind") == kind]
    if len(matches) > 1:
        raise ValueError("duplicate linked layout slot")
    if not matches:
        return None
    slot = matches[0]
    box = slot.get("bbox", {})
    if any(not isinstance(box.get(k), (int, float)) or not math.isfinite(box[k]) for k in ("x", "y", "w", "h")) or box["w"] <= 0 or box["h"] <= 0:
        raise ValueError("invalid linked layout slot geometry")
    return slot


def _text(slide, value, slot, fallback):
    if value is None or value == "":
        return None
    config = slot or fallback
    before = len(slide.shapes)
    _render_text(slide, {"text": str(value), "bbox": config["bbox"],
                         "font": config.get("defaultFont", fallback.get("defaultFont", {})),
                         "align": config.get("align", "center"),
                         "verticalAlign": config.get("verticalAlign", "middle"),
                         **({"textFrame": config["textFrame"]} if "textFrame" in config else {})})
    return slide.shapes[before]


def _path(value, lookup):
    if not isinstance(value, str) or not value:
        return None
    path = lookup.get(value, value)
    return path if isinstance(path, str) and os.path.isfile(path) else None


def _contain(box, width, height):
    scale = min(box["w"] / width, box["h"] / height)
    w, h = width * scale, height * scale
    return dict(x=box["x"] + (box["w"] - w) / 2,
                y=box["y"] + (box["h"] - h) / 2, w=w, h=h)


def _coords(box):
    return [Inches(box[k]) for k in ("x", "y", "w", "h")]


def _member_card_grid_slot(doc):
    """Return the one typed card-grid slot, or ``None`` for a legacy master.

    ``multi_person`` has two deliberately different contracts. Existing
    ``photos`` plus ``names`` documents retain their source-binding path. A
    selected document opts into atomic cards only by adding this exact slot;
    no geometry, shape order, or text label is inferred as a card grid.
    """
    matches = [slot for slot in doc.get("slots", []) if slot.get("kind") == "member_card_grid"]
    if not matches:
        return None
    if len(matches) != 1:
        raise ValueError("duplicate member-card grid slot")
    slot = matches[0]
    if slot.get("name") != "member_cards":
        raise ValueError("member-card grid slot must be named member_cards")
    checked = _slot(doc, "member_cards")
    box = checked["bbox"]
    epsilon = 0.000001
    if (
        box["x"] < _MEMBER_CARD_SAFE_AREA["x"] - epsilon
        or box["y"] < _MEMBER_CARD_SAFE_AREA["y"] - epsilon
        or box["x"] + box["w"] > _MEMBER_CARD_SAFE_AREA["x"] + _MEMBER_CARD_SAFE_AREA["w"] + epsilon
        or box["y"] + box["h"] > _MEMBER_CARD_SAFE_AREA["y"] + _MEMBER_CARD_SAFE_AREA["h"] + epsilon
    ):
        raise ValueError("member-card grid must stay inside the safe content area")
    validate_bound_layout("multi_person", doc)
    return slot


def _relative_card_box(card_box, relative_frame):
    """Resolve a validated card-fraction frame without inferring placement."""
    return {
        "x": card_box["x"] + card_box["w"] * relative_frame["x"],
        "y": card_box["y"] + card_box["h"] * relative_frame["y"],
        "w": card_box["w"] * relative_frame["w"],
        "h": card_box["h"] * relative_frame["h"],
    }


def _fitted_card_text(value, box, fit, *, family="Calibri", bold=False):
    """Retain ordinary legacy sizes; fit overflow without cutting any label."""
    text = " ".join(str(value or "").split())
    max_lines = fit["maxLines"]
    preferred = fit["preferredFontSizePt"]
    minimum = fit["minFontSizePt"]

    def capacity_for(size):
        # A deliberately conservative Calibri-like width estimate.  It is a
        # clamp threshold, not a substitute for the serialized frame.
        return max(1, int(box["w"] * 12 * (12 / size)) * max_lines)

    preferred_capacity = capacity_for(preferred)
    if len(text) <= preferred_capacity:
        return text, preferred
    minimum_capacity = capacity_for(minimum)
    if len(text) <= minimum_capacity:
        return text, minimum
    from templates_weekly import _fit_member_size
    return text, _fit_member_size(text, minimum, box["w"], "detail", font_family=family,
                                  bold=bold, slot_height_in=box["h"], max_lines=max_lines)


def _card_textbox(slide, text, box, *, font_size, color, bold=False, family="Calibri",
                  align="center", vertical_align="middle", text_frame=None):
    """Add one fixed-height, no-grow text box inside a member-card rectangle."""
    shape = slide.shapes.add_textbox(*_coords(box))
    frame = shape.text_frame
    frame.word_wrap = True
    frame.auto_size = MSO_AUTO_SIZE.NONE
    frame.vertical_anchor = MSO_ANCHOR.MIDDLE
    frame.margin_left = 0
    frame.margin_right = 0
    frame.margin_top = 0
    frame.margin_bottom = 0
    if text_frame is not None:
        _apply_text_frame(frame, text_frame)
    frame.vertical_anchor = {
        "top": MSO_ANCHOR.TOP,
        "middle": MSO_ANCHOR.MIDDLE,
        "bottom": MSO_ANCHOR.BOTTOM,
    }.get(vertical_align, MSO_ANCHOR.MIDDLE)
    paragraph = frame.paragraphs[0]
    paragraph.text = text
    paragraph.alignment = {
        "left": PP_ALIGN.LEFT,
        "center": PP_ALIGN.CENTER,
        "right": PP_ALIGN.RIGHT,
    }.get(align, PP_ALIGN.CENTER)
    paragraph.font.name = family
    from pptx.util import Pt
    paragraph.font.size = Pt(font_size)
    paragraph.font.color.rgb = color
    paragraph.font.bold = bold
    return shape


def _member_card_background(slide, box):
    card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, *_coords(box))
    card.adjustments[0] = 0.08
    card.fill.solid()
    card.fill.fore_color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    card.line.color.rgb = RGBColor(0xDE, 0xDE, 0xDE)
    from pptx.util import Pt
    card.line.width = Pt(0.75)
    return card


def _balanced_member_card_pages(people, capacity):
    """Split people into ordered pages that differ in size by at most one."""
    if not people:
        return [[]]
    page_count = math.ceil(len(people) / capacity)
    base_size, larger_page_count = divmod(len(people), page_count)
    chunks = []
    start = 0
    for page_index in range(page_count):
        size = base_size + (page_index < larger_page_count)
        chunks.append(people[start:start + size])
        start += size
    return chunks


def _render_member_card_grid(prs, data, document, asset_lookup, slot):
    """Render independently paginated portrait-and-caption cards.

    The card background, portrait, name, and selected detail are registered as
    one shape group.  This prevents any later selected-master transform from
    moving captions separately from their associated portrait.
    """
    people = data.get("people", [])
    if not isinstance(people, list):
        raise ValueError("member-card grid requires a people list")
    # Only the validated saved v1 policy consumes these parallel source facts.
    # Standard/reference builders continue using selected-only person fields.
    facts = data.get("memberCardFacts")
    if (data.get("memberFields") is not None and facts is not None
            and slot["framePolicy"].get("version") == "member_card_grid.v1"
            and slot["framePolicy"].get("referenceLayout") is not True):
        fields = {"assignment", "category", "company"}
        if (not isinstance(facts, list) or len(facts) != len(people)
                or any(not isinstance(p, dict) for p in people)
                or any(not isinstance(f, dict) or set(f) != fields
                       or any(not isinstance(f[k], str) for k in fields) for f in facts)):
            raise ValueError("member-card source facts must match each person")
        from theme import title_case
        people = [{**p, **f, "company": title_case(f["company"])} for p, f in zip(people, facts)]
    people = [person for person in people if isinstance(person, dict) and any(
        person.get(field) for field in ("name", "photo", "assignment", "company", "category")
    )]
    if slot["framePolicy"].get("referenceLayout") is True:
        return _render_reference_member_cards(prs, data, document, asset_lookup, slot, people)
    box = slot["bbox"]
    capacity = slot["capacity"]
    columns = _MEMBER_CARD_COLUMNS[slot["detailMode"]]
    policy = slot["framePolicy"]
    # Outer grid spacing remains a master-level choice; all inner geometry is
    # resolved solely from framePolicy's card-fraction frames.
    gap = slot.get("gap", 0.18)
    if isinstance(gap, bool) or not isinstance(gap, (int, float)) or not math.isfinite(gap) or gap < 0:
        raise ValueError("invalid member-card grid gap")
    rows = 2
    card_width = (box["w"] - gap * (columns - 1)) / columns
    card_height = (box["h"] - gap * (rows - 1)) / rows
    if card_width < 0.75 or card_height < 1.05:
        raise ValueError("member-card grid does not fit selected slot")

    title_slot = _slot(document, "title", "title")
    title_fallback = {"bbox": {"x": 0.5, "y": 0.15, "w": 12.333, "h": 0.9}}
    # Keep a title-only empty state equivalent to the old multi_person
    # builder. Overflow pages use the same balanced, ordered page sizes as
    # the legacy multi-person renderer: 11 at capacity 8 -> 6 + 5.
    chunks = _balanced_member_card_pages(people, capacity)
    for chunk in chunks:
        slide = prs.slides.add_slide(prs.slide_layouts[11])
        render_chrome(slide, document, asset_lookup=asset_lookup)
        title_value = data.get("title")
        if title_value:
            config = title_slot or title_fallback
            title_font = config.get("defaultFont") or {}
            title_text, title_size = _fitted_card_text(title_value, config["bbox"], {
                "maxLines": 1, "preferredFontSizePt": title_font.get("size", 36),
                "minFontSizePt": min(12, title_font.get("size", 36)),
            }, family=title_font.get("family", "Calibri"), bold=title_font.get("weight", 700) >= 600)
            # Complete legacy titles retained their configured size even
            # when the fitter suggested a smaller font. Only replace cutoff.
            if data.get("memberFields") is None:
                preferred = title_font.get("size", 36)
                minimum = min(12, preferred)
                cutoff_capacity = max(1, int(config["bbox"]["w"] * 12 * (12 / minimum)))
                if len(title_text) <= cutoff_capacity:
                    title_size = preferred
            title_shape = _card_textbox(
                slide,
                title_text,
                config["bbox"],
                font_size=title_size,
                color=_hex_to_rgb(title_font.get("color", "#C8102E")),
                bold=title_font.get("weight", 700) >= 600,
                family=title_font.get("family", "Calibri"),
                align=config.get("align", "center"),
                vertical_align=config.get("verticalAlign", "middle"),
                text_frame=config.get("textFrame"),
            )
            register_shape(slide, "title", title_shape)

        # Card height is specified for the selected master at two rows.  Keep
        # that readable card size for a partial one-row page and center the
        # whole row vertically in the master grid rather than pinning it to
        # the header.  Two-row pages retain their saved top/bottom geometry.
        row_origin_y = (
            box["y"]
            if len(chunk) > columns
            else box["y"] + (box["h"] - card_height) / 2
        )
        for offset, person in enumerate(chunk):
            row, column = divmod(offset, columns)
            # A partial last row stays centered inside the selected grid.
            row_count = min(columns, len(chunk) - row * columns)
            row_start = box["x"] + (box["w"] - (row_count * card_width + (row_count - 1) * gap)) / 2
            card_box = {
                "x": row_start + column * (card_width + gap),
                "y": row_origin_y + row * (card_height + gap),
                "w": card_width,
                "h": card_height,
            }
            first_shape = len(slide.shapes)
            _member_card_background(slide, card_box)
            photo_box = _relative_card_box(card_box, policy["portrait"]["frame"])
            _add_rounded_photo(
                slide,
                _path(person.get("photo"), asset_lookup),
                *_coords(photo_box),
                crop_x=person.get("photo_crop_x"),
                crop_y=person.get("photo_crop_y"),
                crop_zoom=person.get("photo_crop_zoom"),
            )
            name_policy = policy["name"]
            name_box = _relative_card_box(card_box, name_policy["frame"])
            name_font = slot.get("nameFont") or {}
            name_text, name_size = _fitted_card_text(person.get(name_policy["field"]), name_box, name_policy["fit"],
                                                     family=name_font.get("family", "Calibri"), bold=name_font.get("weight", 700) >= 600)
            _card_textbox(
                slide, name_text, name_box,
                font_size=name_size,
                color=_hex_to_rgb(name_font.get("color", "#C8102E")),
                bold=name_font.get("weight", 700) >= 600,
                family=name_font.get("family", "Calibri"),
                align=name_policy["fit"]["horizontalAlign"],
                vertical_align=name_policy["fit"]["verticalAlign"],
            )
            detail_font = slot.get("detailFont") or {}
            for detail_key in ("primaryDetail", "secondaryDetail"):
                detail_policy = policy.get(detail_key)
                if detail_policy is None:
                    continue
                detail_box = _relative_card_box(card_box, detail_policy["frame"])
                detail_text, detail_size = _fitted_card_text(
                    person.get(detail_policy["field"]), detail_box, detail_policy["fit"],
                    family=detail_font.get("family", "Calibri"), bold=detail_font.get("weight", 400) >= 600,
                )
                _card_textbox(
                    slide,
                    detail_text,
                    detail_box,
                    font_size=detail_size,
                    color=_hex_to_rgb(detail_font.get("color", "#555555")),
                    bold=detail_font.get("weight", 400) >= 600,
                    family=detail_font.get("family", "Calibri"),
                    align=detail_policy["fit"]["horizontalAlign"],
                    vertical_align=detail_policy["fit"]["verticalAlign"],
                )
            # Every direct descendant created for this card is exclusive to it.
            register_shapes(slide, f"member_card_{offset + 1}", list(slide.shapes)[first_shape:])
    return True


def _reference_member_details(data, policy):
    """An assignment's subtitle choice controls captions for the whole page.

    Automatic recognition payloads have no assignment mode; their explicit
    selected-master fields remain authoritative.
    """
    flags = data.get("memberFields")
    if flags is not None:
        # Always reserve both semantic slots, including the hero's row 2.
        return ["role" if flags.get("role") else "category" if flags.get("category") else "detail", "company"]
    mode = data.get("roleDisplayMode")
    if mode == "ROLE_TITLE":
        return ["assignment"]
    if mode in ("MEMBER_NAME", "BLANK"):
        return []
    if mode in ("COMPANY_INFO", "COMPANY_ONLY"):
        return ["company"]
    return [p["field"] for key in ("primaryDetail", "secondaryDetail")
            if (p := policy.get(key)) is not None]


def _reference_member_value(person, field, mode, member_fields=None):
    if member_fields is not None:
        return (person.get(field) or "") if field == "name" or member_fields.get(field) else ""
    if field == "company" and mode == "COMPANY_INFO":
        return person.get("company") or person.get("category") or ""
    return person.get(field) or ""


# LT20 (BASE_LAYOUT rect mode) captions: Arial 16 bold name, Arial 12 detail unless the slot says otherwise.
_LT20_NAME_PT = 16
_LT20_DETAIL_PT = 12
_LT20_HERO_NAME_COLOR = "#595959"


def _caption_measure_family(declared):
    """The font a caption is measured with: the theme font when the BASE_LAYOUT theme replaces fonts, else the slot's."""
    from theme_runtime import current_chapter_theme
    chapter_theme = current_chapter_theme()
    return (chapter_theme or {}).get("fontFamily") or declared


def _lt20_caption_style(slot, field):
    """``(is_name, font spec, bold)`` of a caption field in LT20 rect mode."""
    is_name = field == "name"
    font = slot.get("nameFont" if is_name else "detailFont") or {}
    return is_name, font, font.get("weight", 700 if is_name else 400) >= 600


def _lt20_caption_plan(chunk, fields, data, slot, card_width):
    """Reserve exactly one line per caption; long text shrinks instead of moving a photo."""
    return [1] * (1 + len(fields))


def _lt20_caption_size(text, caption, family, bold, *, explicit=False):
    """Largest size <= the caption's maximum at which its text fits (one line; wrapped inside the box when it must)."""
    from templates_weekly import _fit_member_size
    box = caption["bbox"]
    height = box["h"] if (explicit or caption.get("hero") or caption.get("lines", 1) > 1) else None
    return _fit_member_size(text, caption["max_pt"], box["w"], caption["field"],
                            font_family=family, bold=bold, slot_height_in=height,
                            **({"max_lines": 1} if explicit else {}))


def _lt20_caption_sizes(chunk, fields, data, slot, card_width, caption_lines):
    """Return uniform fitted sizes before geometry turns them into caption boxes."""
    from templates_weekly import _fit_member_size

    sizes = {}
    for field, line_count in zip(["name", *fields], caption_lines):
        _, font, bold = _lt20_caption_style(slot, field)
        maximum = font.get("size", _LT20_NAME_PT if field == "name" else _LT20_DETAIL_PT)
        provisional_height = line_count * lt20_line_height(maximum) if data.get("memberFields") is not None or line_count > 1 else None
        family = _caption_measure_family(font.get("family", "Arial"))
        sizes[field] = min(
            _fit_member_size(
                str(_reference_member_value(person, field, data.get("roleDisplayMode"), data.get("memberFields"))), maximum, card_width,
                field, font_family=family, bold=bold, slot_height_in=provisional_height, max_lines=line_count,
            )
            for person in chunk
        )
    return sizes


def _render_reference_member_cards(prs, data, document, asset_lookup, slot, people):
    """Source-style portraits and paired captions, using the actual page count.

    This is opt-in; existing saved v1 frame policies keep their exact geometry.
    Full labels remain in the PPT text, and PowerPoint shrinks inside fixed
    frames rather than moving captions outside their member's column.
    """
    policy = slot["framePolicy"]
    fields = _reference_member_details(data, policy)
    chunks = _balanced_member_card_pages(people, slot["capacity"])
    for chunk in chunks:
        slide = prs.slides.add_slide(prs.slide_layouts[11])
        render_chrome(slide, document, asset_lookup=asset_lookup)
        title_slot = _slot(document, "title", "title")
        title_default = {"bbox": {"x": .5, "y": .15, "w": 12.333, "h": .9},
                         "defaultFont": {"size": 36, "weight": 700, "color": "#C8102E"}}
        start = len(slide.shapes)
        _text(slide, data.get("title"), title_slot, title_default)
        rect_mode = photo_rect_mode()
        for shape in list(slide.shapes)[start:]:
            if shape.has_text_frame:
                shape.text_frame.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
                if rect_mode and 2 <= len(chunk) <= 8:
                    place_lt20_grid_title(shape, data.get("title"))
            register_shape(slide, "title", shape)
        if not chunk:
            continue
        if rect_mode:
            # LT20: plain 0.90 portrait rectangles; 1 person is the hero layout. The caption plan fixes how
            # many lines every card reserves BEFORE the portraits are sized.
            lt20_args = {}
            caption_sizes = None
            if len(chunk) > 1:
                card_width = lt20_card_width(len(chunk), slot["bbox"])
                caption_lines = _lt20_caption_plan(chunk, fields, data, slot, card_width)
                caption_sizes = _lt20_caption_sizes(chunk, fields, data, slot, card_width, caption_lines)
                lt20_args = {
                    "name_pt": (slot.get("nameFont") or {}).get("size", _LT20_NAME_PT),
                    "detail_pt": (slot.get("detailFont") or {}).get("size", _LT20_DETAIL_PT),
                    "caption_lines": caption_lines,
                    "caption_sizes": [caption_sizes[field] for field in ["name", *fields]],
                }
            geometry = reference_card_geometry(len(chunk), fields, slot["bbox"], style="lt20", **lt20_args)
        else:
            geometry = reference_card_geometry(len(chunk), fields, slot["bbox"])
        for card, person in zip(geometry["cards"], chunk):
            start = len(slide.shapes)
            portrait = _add_rounded_photo(slide, _path(person.get("photo"), asset_lookup),
                               *_coords(card["portrait"]["bbox"]),
                               crop_x=person.get("photo_crop_x"), crop_y=person.get("photo_crop_y"),
                               crop_zoom=person.get("photo_crop_zoom"))
            # Rect mode: the placeholder (no ``image``) and the picture are already plain rectangles with no
            # outline, and a slot's photoShape / border must not re-round or re-frame either of them.
            if not rect_mode and portrait is not None and hasattr(portrait, "image"):
                shape_name = slot.get("photoShape", "pill")
                if shape_name != "pill":
                    apply_photo_shape(portrait, shape_name)
                if slot.get("borderColor"):
                    portrait.line.color.rgb = _hex_to_rgb(slot["borderColor"])
                if slot.get("borderWidth") is not None:
                    from pptx.util import Pt
                    portrait.line.width = Pt(slot["borderWidth"])
            for caption in card["text"]:
                if rect_mode:
                    is_name, font, bold = _lt20_caption_style(slot, caption["field"])
                    text = str(_reference_member_value(person, caption["field"], data.get("roleDisplayMode"), data.get("memberFields")))
                    if data.get("memberFields") is not None and not text:
                        continue
                    family = font.get("family", "Arial")
                    size = caption_sizes[caption["field"]] if caption_sizes is not None else _lt20_caption_size(
                        text, caption, _caption_measure_family(family), bold, explicit=data.get("memberFields") is not None,
                    )
                    if caption.get("hero"):
                        # Hero: fixed LT20 sizes; name in grey, company in the primary colour, role in text colour.
                        if is_name:
                            color = _LT20_HERO_NAME_COLOR
                        elif caption["field"] == "company":
                            color = (slot.get("nameFont") or {}).get("color", "#C8102E")
                        else:
                            color = font.get("color", "#222222")
                    else:
                        color = font.get("color", "#C8102E" if is_name else "#222222")
                    shape = _card_textbox(
                        slide, text, caption["bbox"], font_size=size, color=_hex_to_rgb(color), bold=bold,
                        family=family, align="left" if caption.get("hero") else "center",
                        vertical_align="middle" if caption.get("hero") else "top",
                    )
                    shape.text_frame.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
                    continue
                is_name = caption["field"] == "name"
                font = slot.get("nameFont" if is_name else "detailFont") or {}
                size = font.get("size", (32 if is_name else 26) if len(chunk) == 1 else (18 if is_name else 16))
                text = str(_reference_member_value(person, caption["field"], data.get("roleDisplayMode"), data.get("memberFields")))
                if data.get("memberFields") is not None:
                    if not text:
                        continue
                    from templates_weekly import _fit_member_size
                    size = _fit_member_size(
                        text, size, caption["bbox"]["w"], caption["field"],
                        font_family=_caption_measure_family(font.get("family", "Arial")),
                        bold=font.get("weight", 700 if is_name else 400) >= 600,
                        slot_height_in=caption["bbox"]["h"], max_lines=1,
                    )
                shape = _card_textbox(
                    slide, text,
                    caption["bbox"], font_size=size,
                    color=_hex_to_rgb(font.get("color", "#C8102E" if is_name else "#222222")),
                    bold=font.get("weight", 700 if is_name else 400) >= 600,
                    family=font.get("family", "Arial"), align="left" if len(chunk) == 1 else "center",
                )
                shape.text_frame.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
            register_shapes(slide, f"member_card_{card['index'] + 1}", list(slide.shapes)[start:])
    return True


def _missing(slide, box, label, empty_state=None):
    from pptx.enum.shapes import MSO_SHAPE
    from pptx.dml.color import RGBColor
    shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, *_coords(box))
    shape.fill.solid()
    if empty_state:
        from master_layout import _hex_to_rgb
        shape.fill.fore_color.rgb = _hex_to_rgb(empty_state["color"])
    else:
        shape.fill.fore_color.rgb = RGBColor(0, 0, 0)
    shape.line.fill.background()
    if empty_state:
        return
    _render_text(slide, {"text": label, "bbox": box, "align": "center",
                         "verticalAlign": "middle", "font": {"size": 16, "color": "#FFFFFF"}})


def _image(slide, path, box, fit, empty_state=None):
    if not path:
        _missing(slide, box, "Image unavailable", empty_state)
        return
    try:
        with Image.open(path) as source:
            width, height = source.size
        target = _contain(box, width, height) if fit == "contain" else box
        picture = slide.shapes.add_picture(path, *_coords(target))
        if fit == "cover":
            source_ratio, target_ratio = width / height, box["w"] / box["h"]
            if source_ratio > target_ratio:
                picture.crop_left = picture.crop_right = (1 - target_ratio / source_ratio) / 2
            else:
                picture.crop_top = picture.crop_bottom = (1 - source_ratio / target_ratio) / 2
    except (OSError, ValueError):
        _missing(slide, box, "Image unavailable", empty_state)


def _video(slide, path, box, fit, autoplay=True, empty_state=None):
    if not path:
        _missing(slide, box, "Video unavailable", empty_state)
        return
    try:
        reader = imageio_ffmpeg.read_frames(path)
        try:
            width, height = next(reader)["size"]
        finally:
            reader.close()
        # A content video must retain its aspect ratio.  Old layout records
        # can still say stretch/fill, but those display modes are image-only.
        target = _contain(box, width, height) if fit in ("contain", "stretch", "fill") else box
        # Contain embeds original bytes; cover crops actual playback frames,
        # not merely the poster XML. The poster is a bounded real frame with a
        # black fallback and the same aspect as the displayed movie.
        with tempfile.TemporaryDirectory(prefix="ppt-linked-media-") as folder:
            prepared = path
            if fit == "cover" and abs(width / height - box["w"] / box["h"]) > .0001:
                from member_intro_media import _target_dimensions, _fit_filter
                output_width, output_height = _target_dimensions(box["w"], box["h"])
                prepared = os.path.join(folder, "cover.mp4")
                subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", path,
                                "-vf", _fit_filter(output_width, output_height, "cover"),
                                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
                                "-y", prepared], check=True, capture_output=True, timeout=180)
            poster = _content_video_poster(prepared, target["w"], target["h"])
            movie = slide.shapes.add_movie(prepared, *_coords(target), mime_type="video/mp4",
                                           poster_frame_image=poster)
            if autoplay:
                _set_video_autoplay(slide, movie)
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError):
        _missing(slide, box, "Video unavailable", empty_state)


def render_linked_template(prs, template_key, data, *, resolved_layout, asset_lookup):
    """Render one supported linked slide; return False without side effects otherwise.

    The dispatcher supplies only server-selected documents. Names bind data;
    static element text, extracted shape order and filenames never bind data.
    """
    if template_key not in SUPPORTED_TEMPLATES:
        return False
    if resolved_layout.get("templateKey") != template_key:
        raise ValueError("linked layout template does not match runtime template")
    if template_key in ("weekly_presentation", "referrals_testimonials"):
        # Direct one-member masters are deliberately opt-in.  A recovered
        # partial document returns False before it mutates the presentation,
        # allowing the dispatcher to retain the established source renderer.
        from linked_chrome import validate_bound_layout
        from templates_weekly import _selected_member_master_slots, render_selected_member_master
        # Check the dedicated master contract before generic bound-layout
        # validation. Recovered documents can retain obsolete named slots;
        # when they are incomplete for this renderer they must take the
        # source fallback instead of failing validation and blanking a run.
        if _selected_member_master_slots(template_key, resolved_layout) is None:
            return False
        validate_bound_layout(template_key, resolved_layout, defer_source_mode=True)
        return render_selected_member_master(
            prs, template_key, data, resolved_layout, asset_lookup=asset_lookup
        )
    if template_key == "multi_person":
        member_cards = _member_card_grid_slot(resolved_layout)
        if member_cards is None:
            # Retain aggregate photos/names masters on the legacy builder and
            # selected-source binding path. They must never be reinterpreted
            # as card geometry merely because this renderer now supports it.
            return False
        return _render_member_card_grid(prs, data, resolved_layout, asset_lookup, member_cards)
    title = _slot(resolved_layout, "title", "title")
    subtitle = _slot(resolved_layout, "subtitle", "subtitle")
    media = _slot(resolved_layout, "video_path") if template_key == "video" else None
    if template_key == "image_slide":
        # Canonical source binding is image. These two exact legacy names are
        # supported only for this template, never guessed from arbitrary data.
        candidates = [_slot(resolved_layout, name) for name in ("image", "image_path", "photo")]
        candidates = [candidate for candidate in candidates if candidate is not None]
        if len(candidates) > 1:
            raise ValueError("conflicting image slot aliases")
        media = candidates[0] if candidates else None
    media_type = (media or {}).get("mediaType", "video" if template_key == "video" else "image")
    if media_type not in ("image", "video"):
        raise ValueError("invalid linked media type")
    fit = (media or {}).get("mediaFit", "contain")
    valid_fits = ("contain", "cover", "stretch", "fill") if media_type == "video" else ("contain", "cover", "stretch")
    if fit not in valid_fits:
        raise ValueError("invalid linked media fit")
    autoplay = (media or {}).get("autoPlay", True)
    if not isinstance(autoplay, bool):
        raise ValueError("invalid linked media autoplay")
    empty_state = (media or {}).get("emptyState")
    if empty_state is not None and (not isinstance(empty_state, dict) or empty_state.get("type") != "solid" or not isinstance(empty_state.get("color"), str)):
        raise ValueError("invalid linked media empty state")
    doc = copy.deepcopy(resolved_layout)
    managed_full_slide = (
        template_key == "video"
        and is_managed_full_slide_video_document(doc)
    )
    if template_key == "video" and media:
        # Exact old seeded orphan, replaced by the explicit dynamic media slot.
        # Other static media (including supplied video.mp4 assets) remains intact.
        doc["elements"] = [e for e in doc.get("elements", []) if not (
            e.get("id") == "video-frame" and e.get("type") == "media"
            and e.get("assetId") == "video.mp4" and not e.get("url")
            and not _path("video.mp4", asset_lookup)
            and not any(os.path.isfile(p) for p in (
                os.path.join(os.path.dirname(__file__), "static", "assets", "video.mp4"),
                os.path.join(os.path.dirname(__file__), "static", "assets", "video.mp4.mp4"),
                os.path.join(os.path.dirname(__file__), "..", "public", "video.mp4"),
                os.path.join(os.path.dirname(__file__), "..", "public", "videos", "video.mp4"))))]
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    if managed_full_slide:
        suppress_managed_full_slide_chrome(slide)
    else:
        render_chrome(slide, doc, asset_lookup=asset_lookup)
        title_fallback = {"bbox": {"x": .5, "y": .15, "w": 12.333, "h": .9},
                          "defaultFont": {"size": 40, "weight": 700, "color": "#C8102E"}}
        if template_key == "title_only":
            title_fallback["bbox"] = {"x": 1, "y": .8 if data.get("subtitle") else 1.5, "w": 11, "h": 1.5}
        title_shape = _text(slide, data.get("title"), title, title_fallback)
        if title_shape is not None:
            register_shape(slide, "title", title_shape)
        _text(slide, data.get("subtitle"), subtitle,
              {"bbox": {"x": 1, "y": 2.5, "w": 11, "h": 1.5}, "defaultFont": {"size": 38, "color": "#C8102E"}})
        for name, kind in (("body", "body"), ("name", "names")):
            bound = _slot(resolved_layout, name, kind)
            if bound:
                _text(slide, data.get(name), bound, bound)
    if template_key == "video":
        raw_full_bleed = data.get("full_bleed")
        full_bleed = not bool(data.get("title")) if raw_full_bleed is None else str(raw_full_bleed).lower() in ("true", "1", "yes")
        default_box = {"x": 0, "y": 0, "w": 13.333, "h": 7.5} if full_bleed else {"x": 2, "y": 1.35, "w": 9.333, "h": 5}
        path = _path(data.get("video_path"), asset_lookup)
        box = (media or {}).get("bbox", default_box)
        if media_type == "video":
            _video(slide, path, box, fit, autoplay, empty_state)
        else:
            _image(slide, path, box, fit, empty_state)
    elif template_key == "image_slide":
        path = _path(data.get("image") or data.get("photo"), asset_lookup)
        box = (media or {}).get("bbox", {"x": 2.1665, "y": 1.3, "w": 9, "h": 5})
        if media_type == "video":
            _video(slide, path, box, fit, autoplay, empty_state)
        else:
            _image(slide, path, box, fit, empty_state)
    if managed_full_slide:
        # No fallback boxes are allowed in a chrome-free full-slide layout:
        # text appears only when the saved managed document contains its own
        # typed slot, and deliberate non-brand overlays remain above media.
        if title:
            title_shape = _text(slide, data.get("title"), title, title)
            if title_shape is not None:
                register_shape(slide, "title", title_shape)
        if subtitle:
            _text(slide, data.get("subtitle"), subtitle, subtitle)
        for name, kind in (("body", "body"), ("name", "names")):
            bound = _slot(resolved_layout, name, kind)
            if bound:
                _text(slide, data.get(name), bound, bound)
        render_elements(
            slide,
            [element for element in doc.get("elements", []) if not is_chapter_theme_element(element)],
            asset_lookup,
        )
    return True
