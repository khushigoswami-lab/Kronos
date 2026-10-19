"""Fit complete template text against its rendered shape and explicit line pitch."""
import math
import re
from copy import deepcopy
from functools import wraps
from functools import lru_cache
from pathlib import Path
from types import SimpleNamespace

from pptx.util import Inches, Pt


@lru_cache(maxsize=256)
def _installed_font(family, bold, italic, size):
    """Use the installed face, including hinting at the candidate point size.

    Font lookup is local only. Linux aliases are the metric-compatible faces
    installed by CI and the renderer image; no font command/service is invoked.
    """
    from PIL import ImageFont
    import os
    windows = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
    if family.lower() == "arial":
        stem = "arialbi" if bold and italic else "arialbd" if bold else "ariali" if italic else "arial"
        suffix = "Bold_Italic" if bold and italic else "Bold" if bold else "Italic" if italic else "Regular"
        paths = [windows / (stem + ".ttf"),
                 Path("/usr/share/fonts/truetype/msttcorefonts") / (stem + ".ttf"),
                 Path("/usr/share/fonts/truetype/msttcorefonts") / ("Arial.ttf" if suffix == "Regular" else f"Arial_{suffix}.ttf")]
        liberation_style = "BoldItalic" if bold and italic else "Bold" if bold else "Italic" if italic else "Regular"
        paths.extend(Path(directory) / f"LiberationSans-{liberation_style}.ttf" for directory in
                     ("/usr/share/fonts/truetype/liberation", "/usr/share/fonts/truetype/liberation2"))
    elif family.lower() == "calibri":
        stem = "calibriz" if bold and italic else "calibrib" if bold else "calibrii" if italic else "calibri"
        suffix = "BoldItalic" if bold and italic else "Bold" if bold else "Italic" if italic else "Regular"
        paths = [windows / (stem + ".ttf")]
        paths.extend(Path(directory) / f"Carlito-{suffix}.ttf" for directory in
                     ("/usr/share/fonts/truetype/crosextra", "/usr/share/fonts/truetype/carlito"))
    else:
        return None
    for path in paths:
        if path.is_file():
            return ImageFont.truetype(str(path), max(1, round(size * 20)))
    return None


@lru_cache(maxsize=32768)
def _glyph_width(char, size, family, bold, italic):
    font = _installed_font(family, bool(bold), bool(italic), size)
    if font is not None:
        try:
            return font.getlength(char) / 20 / 72
        except Exception:
            pass
    from templates_weekly import _member_width_in
    # Preserve the existing compiled-font fallback when a renderer image does
    # not contain a face. Its 1% reserve covers width-table rounding only.
    return _member_width_in(char, size, family, bold) * 1.01


def fit_template_text(shape, max_pt, *, bold=False, italic=False, font_family="Arial", apply=True, only_if_needed=False):
    """Keep every character, fitting width, insets, hard breaks and wrapped height.

    Use explicit single spacing and a conservative 1.20em line envelope instead
    of inheriting template/master spacing. Arial and Calibri measured advances
    come from the existing shared font tables; theme font replacement is included.
    """
    from templates_weekly import _measure_family, _member_width_in
    frame = shape.text_frame
    family = _measure_family(font_family)
    width = (shape.width - frame.margin_left - frame.margin_right) / Inches(1) * (.97 if italic else .99)
    height = (shape.height - frame.margin_top - frame.margin_bottom) / Inches(1)
    if width <= 0 or height <= 0:
        raise ValueError("Template text has no usable space")

    def fits(size, native=False):
        total_height = 0
        for paragraph in frame.paragraphs:
            lines = 0
            for segment in re.split(r"[\n\v]", paragraph.text):
                if native and frame.word_wrap is False and _member_width_in(segment, size, family, bold) > width:
                    return False
                used = ""
                lines += 1
                for word in segment.split(" "):
                    if _member_width_in(word, size, family, bold) > width:
                        return False
                    candidate = word if not used else used + " " + word
                    if used and _member_width_in(candidate, size, family, bold) > width:
                        lines += 1
                        used = word
                    else:
                        used = candidate
            spacing = paragraph.line_spacing if native else 1.0
            pitch = spacing.pt / 72 if hasattr(spacing, "pt") else size * max(1.2, spacing or 1.2) / 72
            total_height += lines * pitch
            if native:
                total_height += ((paragraph.space_before.pt if paragraph.space_before else 0) +
                                 (paragraph.space_after.pt if paragraph.space_after else 0)) / 72
        return total_height <= height

    if only_if_needed and fits(max_pt, native=True):
        return max_pt

    # Half-point steps also respect compact slots whose ceiling is below 8pt.
    ceiling = max(1, math.floor(max_pt * 2))
    size = next((step / 2 for step in range(ceiling, 1, -1) if fits(step / 2)), None)
    if size is None:
        raise ValueError("Complete template text cannot fit its shape")
    if not apply:
        return size
    frame.word_wrap = True
    for paragraph in frame.paragraphs:
        paragraph.font.name = family
        paragraph.font.size = Pt(size)
        paragraph.font.bold = bold
        paragraph.font.italic = italic
        paragraph.line_spacing = 1.0
        paragraph.space_before = paragraph.space_after = Pt(0)
        # Saved master controls can put an explicit size on runs. A refit must
        # update those overrides too, otherwise the paragraph size is ignored.
        for run in paragraph.runs:
            run.font.name = family
            run.font.size = Pt(size)
            run.font.bold = bold
            run.font.italic = italic
    shape._k2_template_text_fit = True
    # bind_new_shapes creates fresh python-pptx wrappers. Keep opt-in identity
    # on the stable slide part as well, outside serialized drawing XML.
    marked = getattr(shape.part, "_k2_template_text_fit_ids", set())
    marked.add(shape.shape_id)
    shape.part._k2_template_text_fit_ids = marked
    return size


def _normalize_stats_text(text):
    return text.replace("\r\n", "\n").replace("\r", "\n")


def _stats_text_supported(text):
    return all(ord(c) == 10 or 0x20 <= ord(c) <= 0x7e or
               (0xa0 <= ord(c) <= 0xff and ord(c) != 0xad) or
               ord(c) in (0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2026, 0x20b9)
               for c in _normalize_stats_text(text))


def register_stats_text(slide, shape, field, text):
    """Retain normalized literal source through layout and the final theme pass."""
    if not isinstance(text, str):
        raise ValueError(f"Stats unsupported glyph/text in {field}")
    normalized = _normalize_stats_text(text)
    if not _stats_text_supported(normalized):
        raise ValueError(f"Stats unsupported glyph/text in {field}")
    if normalized != text:
        # Stats builders use one paragraph with paragraph-level typography.
        # Replace from source: python-pptx has already escaped CR as _x000D_.
        # Replacing that escape in rendered text would damage literal input.
        shape.text_frame.paragraphs[0].text = normalized
    fields = getattr(slide.part, "_k61_stats_fields", {})
    fields[shape.shape_id] = (field, normalized)
    slide.part._k61_stats_fields = fields


@lru_cache(maxsize=256)
def _stats_font(family, bold, italic, size):
    from PIL import ImageFont
    if family.lower() not in ("arial", "calibri", "noto sans", "liberation sans", "carlito", "nimbus sans"):
        raise ValueError("Stats font has no verified metrics/coverage")
    installed = _installed_font(family, bold, italic, size)
    if installed is not None:
        return installed
    # The renderer image installs Noto Sans. Keep both its actual metrics and
    # the declared Arial/Calibri metric envelope below, for native PowerPoint.
    suffix = "BoldItalic" if bold and italic else "Bold" if bold else "Italic" if italic else "Regular"
    path = Path("/usr/share/fonts/truetype/noto") / f"NotoSans-{suffix}.ttf"
    if path.is_file():
        return ImageFont.truetype(str(path), max(1, round(size * 20)))
    installed = _installed_font(family, bold, italic, size)
    if installed is not None:
        return installed
    raise ValueError("Stats font coverage cannot be established")


@lru_cache(maxsize=32)
def _stats_font_codepoints(path):
    """Read OpenType cmap formats 4/12 without an optional font dependency."""
    import struct
    data = Path(path).read_bytes()
    u16 = lambda offset: struct.unpack_from(">H", data, offset)[0]
    u32 = lambda offset: struct.unpack_from(">I", data, offset)[0]
    cmap = next((u32(12 + i * 16 + 8) for i in range(u16(4))
                 if data[12 + i * 16:16 + i * 16] == b"cmap"), None)
    if cmap is None:
        raise ValueError("Stats font has no Unicode glyph map")
    supported = set()
    for i in range(u16(cmap + 2)):
        entry = cmap + 4 + i * 8
        platform, encoding = u16(entry), u16(entry + 2)
        if platform != 0 and not (platform == 3 and encoding in (1, 10)):
            continue
        table = cmap + u32(entry + 4)
        fmt = u16(table)
        if fmt == 12:
            for group in range(u32(table + 12)):
                offset = table + 16 + group * 12
                start, end, glyph = u32(offset), u32(offset + 4), u32(offset + 8)
                supported.update(range(start + (glyph == 0), min(end, 0x10ffff) + 1))
        elif fmt == 4:
            count = u16(table + 6) // 2
            ends, starts = table + 14, table + 16 + count * 2
            deltas, offsets = starts + count * 2, starts + count * 4
            for segment in range(count):
                start, end = u16(starts + 2 * segment), u16(ends + 2 * segment)
                delta, offset = u16(deltas + 2 * segment), u16(offsets + 2 * segment)
                for code in range(start, min(end, 0xfffe) + 1):
                    glyph = u16(offsets + segment * 2 + offset + (code - start) * 2) if offset else code
                    if (glyph + delta) % 65536 if glyph else 0:
                        supported.add(code)
    return frozenset(supported)


@lru_cache(maxsize=4096)
def _stats_font_for_text(text, size, family, bold, italic):
    font = _stats_font(family, bool(bold), bool(italic), size)
    required = {ord(c) for c in text if c not in ("\n", "\v")}
    if required <= _stats_font_codepoints(str(font.path)):
        return font
    # Explicitly measure the renderer's fallback face for missing glyphs (e.g.
    # rupee in older Liberation). Never substitute a replacement character.
    fallback = _stats_font("Noto Sans", bool(bold), bool(italic), size)
    if required <= _stats_font_codepoints(str(fallback.path)):
        return fallback
    raise ValueError("Stats glyph missing from installed font")


def _stats_check_font(text, size, family, bold, italic):
    _stats_font_for_text(text, size, family, bool(bold), bool(italic))


def _stats_advance(parts):
    from templates_weekly import _member_width_in, _measure_family
    advance, text, previous = 0, "", None
    for char, size, family, bold, italic, reserve in parts:
        key = (size, family, bold, italic, reserve)
        if previous is not None and key != previous:
            advance += _stats_word_advance(text, previous)
            text = ""
        text += char
        previous = key
    if previous is not None:
        advance += _stats_word_advance(text, previous)
    return advance


def _stats_word_advance(text, key):
    from templates_weekly import _member_width_in, _measure_family
    size, family, bold, italic, reserve = key
    actual = _stats_font_for_text(text, size, family, bold, italic).getlength(text) / 20 / 72
    declared = _member_width_in(text, size, _measure_family(family), bold)
    return max(actual, declared) * reserve * 1.05


def _fit_overflowing_frame(shape):
    """Scale only overflowing typography, retaining rich runs and paragraph meaning.

    Geometry, insets, colours, emphasis, bullets, alignment and run order stay
    intact. Absolute spacing scales with type; relative line spacing is retained.
    Already-fitting frames keep their serialized formatting byte for byte.
    """
    from templates_weekly import _measure_family, _member_width_in
    from pptx.oxml.ns import qn
    from pptx.text.text import TextFrame

    stats = shape.shape_id in getattr(shape.part, "_k61_stats_fields", {})
    if not shape.text_frame.text.strip():
        return
    marked = getattr(shape.part, "_k2_template_text_fit_ids", set())
    marked.add(shape.shape_id)
    shape.part._k2_template_text_fit_ids = marked
    original_frame = shape.text_frame
    # Font getters create absent rPr/defRPr nodes in python-pptx. Measure a
    # private XML copy so even reading an already-fitting frame is a no-op.
    frame = TextFrame(deepcopy(original_frame._txBody), original_frame._parent)
    width = (shape.width - frame.margin_left - frame.margin_right) / Inches(1)
    height = (shape.height - frame.margin_top - frame.margin_bottom) / Inches(1)
    if width <= 0 or height <= 0:
        raise ValueError("Template text has no usable space")
    paragraphs, sizes = [], []
    for p in frame.paragraphs:
        fallback_size = p.font.size or next((r.font.size for r in p.runs if r.font.size), None)
        if fallback_size is None:
            raise ValueError("Template text has no explicit font size")
        tokens, word, word_parts = [], "", []
        maximum = fallback_size.pt
        runs = iter(p.runs)
        for child in p._p:
            if child.tag == qn("a:br"):
                if word:
                    tokens.append((word, word_parts))
                    word, word_parts = "", []
                tokens.append(("\v", []))
                continue
            if child.tag != qn("a:r"):
                continue
            run = next(runs)
            font = run.font
            size = (font.size or fallback_size).pt
            sizes.append(size)
            maximum = max(maximum, size)
            requested_family = font.name or p.font.name or "Arial"
            family = requested_family if stats else _measure_family(requested_family)
            bold = font.bold if font.bold is not None else p.font.bold
            italic = font.italic if font.italic is not None else p.font.italic
            # Reserve native italic overhang in addition to measured advances.
            reserve = 1.03 if italic else 1.0
            # DrawingML escapes XML-forbidden controls as _xHHHH_. Measure
            # their rendered characters, without changing the stored text.
            rendered = run.text if stats else re.sub(r"_x([0-9A-Fa-f]{4})_", lambda match: chr(int(match[1], 16)), run.text)
            if stats:
                _stats_check_font(rendered, size, family, bold, italic)
            for char in rendered:
                metric = (char, size, family, bool(bold), bool(italic), reserve)
                if char.isspace() and (not stats or char != "\u00a0"):
                    if word:
                        tokens.append((word, word_parts))
                        word, word_parts = "", []
                    tokens.append((char, [metric]))
                else:
                    word += char
                    word_parts.append(metric)
        if word:
            tokens.append((word, word_parts))
        sizes.append(fallback_size.pt)
        paragraphs.append((p, tokens, maximum))

    def fits(scale, wrapping):
        total = 0
        for p, tokens, maximum in paragraphs:
            current, lines = 0, 1
            for token, parts in tokens:
                if token in ("\n", "\v"):
                    current, lines = 0, lines + 1
                    continue
                scaled_parts = [(char, max(1, round(size * scale, 2)), family, bold, italic, reserve)
                                for char, size, family, bold, italic, reserve in parts]
                advance = (_stats_advance(scaled_parts) if stats else
                           sum(_glyph_width(char, size, family, bold, italic) * reserve
                               for char, size, family, bold, italic, reserve in scaled_parts))
                breakable_space = token.isspace() and (not stats or token == " ")
                if not breakable_space and advance > width:
                    return False
                if current + advance > width and not breakable_space:
                    if not wrapping:
                        return False
                    current, lines = advance, lines + 1
                else:
                    current += advance
            spacing = p.line_spacing
            pitch = (spacing.pt * scale / 72 if hasattr(spacing, "pt")
                     else maximum * scale * max(1.2, spacing or 1.2) / 72)
            if stats:
                for _, parts in tokens:
                    for char, size, family, bold, italic, _ in parts:
                        measured = _stats_font_for_text(char, max(1, round(size * scale, 2)), family, bold, italic)
                        pitch = max(pitch, sum(measured.getmetrics()) / 20 / 72)
            total += lines * pitch
            total += sum(v.pt * scale / 72 for v in (p.space_before, p.space_after) if v is not None)
        # Reference geometry rounds inches to five decimals, then truncates
        # to integer EMU. Compare the required height through that same path,
        # retaining exact unrounded fits too. No box or margin is changed.
        return (total <= height or
                Inches(round(total, 5)) <= shape.height - frame.margin_top - frame.margin_bottom)

    if fits(1, frame.word_wrap is not False):
        return
    ceiling = max(sizes)
    candidates = [step / (ceiling * 2) for step in range(math.ceil(ceiling * 2) - 1, 0, -1)
                  if min(sizes) * step / (ceiling * 2) >= 1]
    # Fractional inherited/run sizes can straddle a half-point step at 1pt.
    # Include the exact supported floor rather than reject a feasible frame.
    candidates.append(1 / min(sizes))
    scale = next((value for value in sorted(set(candidates), reverse=True)
                  if value < 1 and fits(value, True)), None)
    if scale is None:
        raise ValueError("Complete template text cannot fit its shape")
    original_frame.word_wrap = True
    for original, (p, _, _) in zip(original_frame.paragraphs, paragraphs):
        if p.font.size is not None:
            original.font.size = Pt(max(1, round(p.font.size.pt * scale, 2)))
        for run, measured in zip(original.runs, p.runs):
            if measured.font.size is not None:
                run.font.size = Pt(max(1, round(measured.font.size.pt * scale, 2)))
        if hasattr(p.line_spacing, "pt"):
            original.line_spacing = Pt(p.line_spacing.pt * scale)
        for attr in ("space_before", "space_after"):
            value = getattr(p, attr)
            if value is not None:
                setattr(original, attr, Pt(value.pt * scale))
    return ceiling * scale


def fit_slide_text(slide, *, marked_only=False):
    """Shared boundary for completed source text, including actual table cells."""
    fields = getattr(slide.part, "_k61_stats_fields", {})
    shapes_by_id = {shape.shape_id: shape for shape in slide.shapes}
    page = getattr(slide.part, "_k61_stats_page", None)
    rectangles = []
    for identity, (field, expected) in fields.items():
        shape = shapes_by_id.get(identity)
        if shape is None or not shape.has_text_frame or shape.text_frame.text.replace("\v", "\n") != expected:
            raise ValueError(f"Stats complete text changed or missing: {field}")
        if page and (shape.left < 0 or shape.top < 0 or shape.left + shape.width > page[0] or shape.top + shape.height > page[1]):
            raise ValueError(f"Stats text box is outside slide: {field}")
        box = (shape.left, shape.top, shape.left + shape.width, shape.top + shape.height)
        for other in rectangles:
            if box[0] < other[2] and other[0] < box[2] and box[1] < other[3] and other[1] < box[3]:
                raise ValueError("Stats complete text boxes overlap")
        rectangles.append(box)
    for shape in slide.shapes:
        if marked_only and shape.shape_id not in getattr(slide.part, "_k2_template_text_fit_ids", set()):
            continue
        if shape.has_text_frame:
            _fit_overflowing_frame(shape)
        elif shape.has_table:
            for row in shape.table.rows:
                for i, cell in enumerate(row.cells):
                    _fit_overflowing_frame(SimpleNamespace(
                        text_frame=cell.text_frame, width=shape.table.columns[i].width,
                        height=row.height, part=slide.part, shape_id=shape.shape_id))
    # Standard member cards have an established uniform size per semantic role.
    # Retain that relationship if one member requires a further final refit.
    by_id = {s.shape_id: s for s in slide.shapes}
    for group in getattr(slide.part, "_k2_uniform_caption_groups", ()):
        shapes = [by_id[i] for i in group if i in by_id]
        if len(shapes) < 2:
            continue
        sizes = [s.text_frame.paragraphs[0].font.size.pt for s in shapes]
        smallest = min(sizes)
        for shape, size in zip(shapes, sizes):
            if size != smallest:
                from pptx.text.text import TextFrame
                frame = shape.text_frame
                measured = TextFrame(deepcopy(frame._txBody), frame._parent)
                scale = smallest / size
                for original, paragraph in zip(frame.paragraphs, measured.paragraphs):
                    if paragraph.font.size is not None:
                        original.font.size = Pt(max(1, round(paragraph.font.size.pt * scale, 2)))
                    for run, sample in zip(original.runs, paragraph.runs):
                        if sample.font.size is not None:
                            run.font.size = Pt(max(1, round(sample.font.size.pt * scale, 2)))


def fit_template_builder_text(builder):
    """Guard leased template builders' complete text without touching pictures.

    Uses each source box's geometry and font ceiling, including table cells.
    Short values retain their existing XML and styles. Overflowing text opts
    into the final saved-layout refit, rather than a test-only font adjustment.
    """
    @wraps(builder)
    def guarded(prs, *args, **kwargs):
        before = len(prs.slides)
        result = builder(prs, *args, **kwargs)
        for slide in list(prs.slides)[before:]:
            fit_slide_text(slide)
        return result
    return guarded


def refit_template_text_after_layout(shape):
    """Refit source-marked text after saved master placement and controls.

    Source builders mark only the K2 boxes; photo and birthday shapes are never
    affected. Called by the actual final bound-layout pass.
    """
    if (not shape.has_text_frame or
            shape.shape_id not in getattr(shape.part, "_k2_template_text_fit_ids", set())):
        return
    return _fit_overflowing_frame(shape)
