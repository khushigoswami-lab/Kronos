"""Keep text clear of a chapter theme's keep-out zones (BASE_LAYOUT only).

A theme can name rectangles of the slide that its background artwork occupies
(logos, a tagline) as ``chapter_theme["keepOutZones"]`` (inches).  After the deck
is built and re-fonted, :func:`apply_keepout_zones` walks every slide and, for each
top-level text-bearing shape (autoshape, text box or placeholder -- never pictures,
tables, charts or groups), measures the text INK with the FINAL font (line widths by
alignment, line heights by anchor).  Only a shape whose ink would come within
``INK_MARGIN_IN`` (0.10 in) of a zone is touched; a full-width title box that merely
overlaps a zone while its text stays clear is left exactly as built.  A touched shape:

1. centred text keeps its centre and shrinks to the symmetric span around it (so a
   slide-centred title stays slide-centred), down to ``SYMMETRIC_MIN_SCALE`` (85 %) of
   its size but not below ``SYMMETRIC_MIN_PT`` (28 pt);
2. otherwise (left / right text, or the symmetric span is too small) the box is clipped
   horizontally to the widest zone-free span inside the box over the box's vertical
   extent (``y`` and height are kept) and the paragraph alignment is kept, so a centred
   title is centred in the free span;
3. the text is measured-fitted into the new box: the largest size <= the current one,
   on one line when the text was on one line per hard line, otherwise wrapped inside
   the box height.  The documented 8 pt floor applies; below it the text is wrapped
   (never truncated), down to 1 pt.

If no free span of at least ``MIN_FREE_SPAN_IN`` exists the shape is left unchanged
and a warning is logged.  The text measurement is the round-3 measured-fit helper
in ``templates_weekly`` (called, not duplicated).
"""
from __future__ import annotations

import logging
import math
from typing import Any, List, Optional, Tuple

from pptx.oxml.ns import qn

log = logging.getLogger(__name__)

EMU_PER_INCH = 914400
MIN_FREE_SPAN_IN = 1.0
INK_MARGIN_IN = 0.10            # text ink never comes closer than this to a zone
SYMMETRIC_MIN_SCALE = 0.85      # a slide-centred shrink keeps at least 85 % of the size ...
SYMMETRIC_MIN_PT = 28.0         # ... and never goes below this size (smaller text is not shrunk below itself)
_LINE_HEIGHT_EM = 1.2           # ink band per line (a little taller than the glyphs: conservative)
_DEFAULT_SIZE_PT = 18.0
_DEFAULT_INSETS_EMU = (91440, 45720, 91440, 45720)      # l, t, r, b
_ALIGN_FALLBACK_FAMILY = "Arial"


def _num(value: Any) -> Optional[float]:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        return None
    return float(value)


def parse_zones(chapter_theme: Any) -> List[Tuple[int, int, int, int]]:
    """Valid zones of the theme as ``(left, top, right, bottom)`` in EMU."""
    if not isinstance(chapter_theme, dict):
        return []
    raw = chapter_theme.get("keepOutZones")
    zones = []
    for item in raw if isinstance(raw, list) else []:
        if not isinstance(item, dict):
            continue
        x, y = _num(item.get("xIn")), _num(item.get("yIn"))
        w, h = _num(item.get("widthIn")), _num(item.get("heightIn"))
        if None in (x, y, w, h) or w <= 0 or h <= 0:
            continue
        zones.append((int(round(x * EMU_PER_INCH)), int(round(y * EMU_PER_INCH)),
                      int(round((x + w) * EMU_PER_INCH)), int(round((y + h) * EMU_PER_INCH))))
    return zones


def widest_free_span(left: int, right: int, top: int, bottom: int, zones) -> Optional[Tuple[int, int]]:
    """Widest ``(left, right)`` span of the box free of every zone that overlaps its
    vertical extent, or ``None`` when no zone intersects the box at all."""
    blocked = []
    for z_left, z_top, z_right, z_bottom in zones:
        if z_top < bottom and z_bottom > top and z_left < right and z_right > left:
            blocked.append((max(z_left, left), min(z_right, right)))
    if not blocked:
        return None
    blocked.sort()
    best = (left, left)
    cursor = left
    for b_left, b_right in blocked:
        if b_left - cursor > best[1] - best[0]:
            best = (cursor, b_left)
        cursor = max(cursor, b_right)
    if right - cursor > best[1] - best[0]:
        best = (cursor, right)
    return best


# ── effective run properties (size, bold, family) ───────────────────────────

def _lvl_defrpr(list_style, level: int):
    if list_style is None:
        return None
    ppr = list_style.find(qn("a:lvl%dpPr" % level))
    return ppr.find(qn("a:defRPr")) if ppr is not None else None


def _inherited_sources(shape) -> list:
    """lstStyle / txStyles elements that may supply a placeholder's defaults."""
    sources = []
    element = shape._element
    body = element.find(qn("p:txBody"))
    if body is not None:
        sources.append(body.find(qn("a:lstStyle")))
    ph = element.find(".//" + qn("p:nvPr") + "/" + qn("p:ph"))
    if ph is None:
        return sources
    base = shape
    for _ in range(2):      # layout placeholder, then master placeholder
        try:
            base = base._base_placeholder
        except Exception:   # noqa: BLE001 - python-pptx internals; absence just means "no more defaults"
            base = None
        if base is None:
            break
        base_body = base._element.find(qn("p:txBody"))
        if base_body is not None:
            sources.append(base_body.find(qn("a:lstStyle")))
    try:
        master = shape.part.slide_layout.slide_master
        tx_styles = master._element.find(qn("p:txStyles"))
        ph_type = ph.get("type") or "body"
        group = {"title": "p:titleStyle", "ctrTitle": "p:titleStyle",
                 "body": "p:bodyStyle", "subTitle": "p:bodyStyle"}.get(ph_type, "p:otherStyle")
        if tx_styles is not None:
            sources.append(tx_styles.find(qn(group)))
    except Exception:       # noqa: BLE001
        pass
    return sources


def _resolve_run_props(sources, paragraph_element, run_element) -> Tuple[float, bool]:
    r_pr = run_element.find(qn("a:rPr"))
    size = bold = None
    if r_pr is not None:
        if r_pr.get("sz"):
            size = int(r_pr.get("sz")) / 100.0
        if r_pr.get("b") is not None:
            bold = r_pr.get("b") in ("1", "true")
    p_pr = paragraph_element.find(qn("a:pPr"))
    level = int(p_pr.get("lvl")) + 1 if p_pr is not None and p_pr.get("lvl", "").isdigit() else 1
    if p_pr is not None and (size is None or bold is None):
        d = p_pr.find(qn("a:defRPr"))
        if d is not None:
            if size is None and d.get("sz"):
                size = int(d.get("sz")) / 100.0
            if bold is None and d.get("b") is not None:
                bold = d.get("b") in ("1", "true")
    for source in sources:
        if size is not None and bold is not None:
            break
        d = _lvl_defrpr(source, level)
        if d is None:
            continue
        if size is None and d.get("sz"):
            size = int(d.get("sz")) / 100.0
        if bold is None and d.get("b") is not None:
            bold = d.get("b") in ("1", "true")
    return (size if size is not None else _DEFAULT_SIZE_PT), bool(bold)


def _run_family(run_element, theme_font: Optional[str]) -> str:
    r_pr = run_element.find(qn("a:rPr"))
    latin = r_pr.find(qn("a:latin")) if r_pr is not None else None
    face = latin.get("typeface") if latin is not None else None
    if face and not face.startswith("+"):
        return face
    return theme_font or _ALIGN_FALLBACK_FAMILY


# ── measured fit ────────────────────────────────────────────────────────────

def _insets_in(body_pr) -> Tuple[float, float, float, float]:
    values = []
    for name, default in zip(("lIns", "tIns", "rIns", "bIns"), _DEFAULT_INSETS_EMU):
        raw = body_pr.get(name) if body_pr is not None else None
        values.append((int(raw) if raw not in (None, "") else default) / EMU_PER_INCH)
    return tuple(values)


class _Run:
    __slots__ = ("element", "text", "size", "bold", "family")

    def __init__(self, element, text, size, bold, family):
        self.element, self.text, self.size, self.bold, self.family = element, text, size, bold, family


def _collect_lines(text_body, sources, theme_font):
    """Hard lines (split at ``a:br``) of every paragraph, as lists of ``_Run`` objects."""
    lines: List[List[_Run]] = []
    runs: List[_Run] = []
    for paragraph in text_body.findall(qn("a:p")):
        current: List[_Run] = []
        for child in paragraph:
            if child.tag == qn("a:r"):
                text = (child.findtext(qn("a:t")) or "")
                size, bold = _resolve_run_props(sources, paragraph, child)
                run = _Run(child, text, size, bold, _run_family(child, theme_font))
                current.append(run)
                runs.append(run)
            elif child.tag == qn("a:br"):
                lines.append(current)
                current = []
        lines.append(current)
    return lines, runs


def _scaled(size: float, target: float, largest: float) -> float:
    if target >= largest:
        return size
    return float(max(1, math.floor(size * target / largest + 1e-9)))


def _line_words(line, target, largest):
    """``(word, size, bold, family)`` for each word of a hard line at ``target``."""
    words = []
    for run in line:
        size = _scaled(run.size, target, largest)
        for word in run.text.split(" "):
            if word:
                words.append((word, size, run.bold, run.family))
    return words


def _wrapped_lines(words, width_in, wrap) -> int:
    from templates_weekly import _member_width_in
    if not words or not wrap:
        return 1
    lines, used = 1, 0.0
    for word, size, bold, family in words:
        w = _member_width_in(word, size, family, bold)
        space = _member_width_in(" ", size, family, bold)
        if used == 0.0:
            used = w
        elif used + space + w > width_in:
            lines += 1
            used = w
        else:
            used += space + w
    return lines


def _widest_word_in(words) -> float:
    from templates_weekly import _member_width_in
    return max((_member_width_in(w, s, f, b) for w, s, b, f in words), default=0.0)


def _was_single_line(lines, largest: float, width_in: float, wrap: bool) -> bool:
    return all(_wrapped_lines(_line_words(line, largest, largest), width_in, wrap) == 1 for line in lines)


def fit_text(lines, width_in: float, height_in: float, orig_width_in: float, wrap: bool):
    """Choose the largest size scale that fits; returns ``(target_pt, wrapped)``.

    ``target_pt`` is the new size of the largest run (the others scale with it);
    ``wrapped`` says that lines must wrap (so the shape needs ``wrap="square"``).
    """
    from templates_weekly import _ABSOLUTE_MIN_MEMBER_FONT_PT, _MIN_MEMBER_FONT_PT, _TEXT_LINE_HEIGHT

    sizes = [run.size for line in lines for run in line]
    largest = max(sizes)
    # one line per hard line stays one line; a text that already wrapped may wrap.
    was_single = _was_single_line(lines, largest, orig_width_in, wrap)

    def candidates(low):
        low = int(math.floor(low))
        seen, out = set(), []
        for target in [largest] + list(range(int(math.ceil(largest)) - 1, low - 1, -1)):
            if target not in seen and target <= largest and target >= low:
                seen.add(target)
                out.append(target)
        return out

    def wrapped_fits(target):
        total_height = 0.0
        for line in lines:
            words = _line_words(line, target, largest)
            if words and _widest_word_in(words) > width_in:
                return False
            line_size = max((_scaled(r.size, target, largest) for r in line),
                            default=_scaled(largest, target, largest))
            total_height += _wrapped_lines(words, width_in, True) * line_size * _TEXT_LINE_HEIGHT / 72
        return total_height <= height_in

    floor = min(float(_MIN_MEMBER_FONT_PT), largest)
    if was_single:
        for target in candidates(floor):
            if all(_wrapped_lines(_line_words(line, target, largest), width_in, wrap) == 1
                   for line in lines):
                return target, False
    # wrapped: largest size (any, down to the 1 pt absolute floor) whose wrapped
    # lines fit the height and whose longest word fits the width.
    low = _ABSOLUTE_MIN_MEMBER_FONT_PT
    for target in candidates(low):
        if wrapped_fits(target):
            return target, True
    return float(_ABSOLUTE_MIN_MEMBER_FONT_PT), True


# ── ink measurement ─────────────────────────────────────────────────────────

_ALIGN_NAMES = {"ctr": "center", "r": "right"}


def _wrapped_widths(words, width_in, wrap) -> List[float]:
    """Widths (inches) of the rendered lines of one hard line (greedy wrap)."""
    from templates_weekly import _member_width_in
    if not words:
        return [0.0]
    widths: List[float] = []
    used = 0.0
    for word, size, bold, family in words:
        w = _member_width_in(word, size, family, bold)
        space = _member_width_in(" ", size, family, bold)
        if used == 0.0:
            used = w
        elif wrap and used + space + w > width_in:
            widths.append(used)
            used = w
        else:
            used += space + w
    widths.append(used)
    return widths


def _alignment(body, sources) -> str:
    """``left`` / ``center`` / ``right`` of the first paragraph that carries text."""
    for paragraph in body.findall(qn("a:p")):
        if not any((t.text or "").strip() for t in paragraph.iter(qn("a:t"))):
            continue
        p_pr = paragraph.find(qn("a:pPr"))
        algn = p_pr.get("algn") if p_pr is not None else None
        if algn is None:
            level = int(p_pr.get("lvl")) + 1 if p_pr is not None and p_pr.get("lvl", "").isdigit() else 1
            for source in sources:
                ppr = source.find(qn("a:lvl%dpPr" % level)) if source is not None else None
                if ppr is not None and ppr.get("algn"):
                    algn = ppr.get("algn")
                    break
        return _ALIGN_NAMES.get(algn, "left")
    return "left"


def measure_ink(lines, largest, box, insets, wrap, align, anchor):
    """Ink rectangles ``(x0, x1, y0, y1)`` in inches of the rendered lines.

    ``box`` is ``(left, top, width, height)`` in inches; ``insets`` is ``(l, t, r, b)``.
    The vertical band of a line is its font size x ``_LINE_HEIGHT_EM`` (a little taller
    than the glyphs, so the check errs on the safe side).
    """
    left, top, width, height = box
    text_w = max(0.0, width - insets[0] - insets[2])
    rows = []       # (width, height)
    for line in lines:
        words = _line_words(line, largest, largest)
        size = max((run.size for run in line), default=largest)
        for w in _wrapped_widths(words, text_w, wrap):
            rows.append((w, size * _LINE_HEIGHT_EM / 72))
    total = sum(h for _, h in rows)
    inner_top, inner_bottom = top + insets[1], top + height - insets[3]
    if anchor == "ctr":
        y = (inner_top + inner_bottom) / 2 - total / 2
    elif anchor == "b":
        y = inner_bottom - total
    else:
        y = inner_top
    centre = left + insets[0] + text_w / 2
    rects = []
    for w, h in rows:
        if w > 0:
            if align == "center":
                x0 = centre - w / 2
            elif align == "right":
                x0 = left + width - insets[2] - w
            else:
                x0 = left + insets[0]
            rects.append((x0, x0 + w, y, y + h))
        y += h
    return rects


def ink_hits_zone(rects, zones, margin: float = INK_MARGIN_IN) -> bool:
    for x0, x1, y0, y1 in rects:
        for z_left, z_top, z_right, z_bottom in zones:
            if (x0 - margin < z_right / EMU_PER_INCH and x1 + margin > z_left / EMU_PER_INCH
                    and y0 - margin < z_bottom / EMU_PER_INCH and y1 + margin > z_top / EMU_PER_INCH):
                return True
    return False


def symmetric_half_width(left: int, right: int, band_top: float, band_bottom: float, centre: int, zones):
    """Half width (EMU) of the widest span centred on ``centre`` that is free of every zone
    reaching the ink band (inches) inside ``[left, right]``; ``None`` if ``centre`` is in a zone."""
    lo, hi = left, right
    for z_left, z_top, z_right, z_bottom in zones:
        if not (z_top / EMU_PER_INCH < band_bottom + INK_MARGIN_IN
                and z_bottom / EMU_PER_INCH > band_top - INK_MARGIN_IN
                and z_left < right and z_right > left):
            continue
        if z_left <= centre < z_right:
            return None
        if z_right <= centre:
            lo = max(lo, z_right)
        else:
            hi = min(hi, z_left)
    half = min(centre - lo, hi - centre)
    return half if half > 0 else None


# ── the pass ────────────────────────────────────────────────────────────────

def _text_bearing(shape) -> bool:
    element = shape._element
    if element.tag != qn("p:sp"):
        return False
    body = element.find(qn("p:txBody"))
    if body is None:
        return False
    return any((t.text or "").strip() for t in body.iter(qn("a:t")))


def _set_sizes(runs, target: float, largest: float) -> None:
    if target >= largest:
        return
    for run in runs:
        r_pr = run.element.find(qn("a:rPr"))
        if r_pr is None:
            r_pr = run.element.makeelement(qn("a:rPr"), {})
            run.element.insert(0, r_pr)
        r_pr.set("sz", str(int(round(_scaled(run.size, target, largest) * 100))))


def _apply_to_shape(shape, zones, theme_font) -> bool:
    try:
        left, top, width, height = (int(shape.left), int(shape.top), int(shape.width), int(shape.height))
    except (TypeError, ValueError):
        return False
    if width <= 0 or height <= 0:
        return False
    if getattr(shape, "rotation", 0):
        return False

    body = shape._element.find(qn("p:txBody"))
    body_pr = body.find(qn("a:bodyPr"))
    sources = _inherited_sources(shape)
    lines, runs = _collect_lines(body, sources, theme_font)
    runs_with_text = [r for r in runs if r.text.strip()]
    if not runs_with_text:
        return False
    largest = max(r.size for r in runs_with_text)
    insets = _insets_in(body_pr)
    wrap = not (body_pr is not None and body_pr.get("wrap") == "none")
    orig_width_in = max(0.0, width / EMU_PER_INCH - insets[0] - insets[2])
    height_in = max(0.0, height / EMU_PER_INCH - insets[1] - insets[3])
    align = _alignment(body, sources)
    anchor = (body_pr.get("anchor") if body_pr is not None else None) or "t"

    # R5: act only when the measured ink would come within 0.10 in of a zone
    ink = measure_ink(lines, largest, (left / EMU_PER_INCH, top / EMU_PER_INCH, width / EMU_PER_INCH,
                                       height / EMU_PER_INCH), insets, wrap, align, anchor)
    if not ink_hits_zone(ink, zones):
        return False

    if align == "center" and _fit_symmetric(shape, zones, ink, lines, runs, largest, insets, wrap,
                                           orig_width_in, height_in, (left, top, width, height), body_pr):
        return True

    span = widest_free_span(left, left + width, top, top + height, zones)
    if span is None:
        return False
    if (span[1] - span[0]) / EMU_PER_INCH < MIN_FREE_SPAN_IN:
        log.warning("chapter theme: keep-out zone leaves no %.1f in free span for shape %r (id %s); "
                    "leaving it unchanged", MIN_FREE_SPAN_IN, shape.name, shape.shape_id)
        return False

    # a side bounded by a zone (not by the box) also keeps the 0.10 in ink margin
    extra = 0.0
    if span[0] > left:
        extra += max(0.0, INK_MARGIN_IN - insets[0])
    if span[1] < left + width:
        extra += max(0.0, INK_MARGIN_IN - insets[2])
    new_width_in = max(0.0, (span[1] - span[0]) / EMU_PER_INCH - insets[0] - insets[2] - extra)

    # geometry: set all four so a placeholder's inherited frame becomes explicit
    shape.left, shape.top, shape.width, shape.height = span[0], top, span[1] - span[0], height

    target, wrapped = fit_text(lines, new_width_in, height_in, orig_width_in, wrap)
    _set_sizes(runs, target, largest)
    if wrapped and body_pr is not None and body_pr.get("wrap") == "none":
        body_pr.set("wrap", "square")
    return True


def _fit_symmetric(shape, zones, ink, lines, runs, largest, insets, wrap, orig_width_in, height_in,
                   box, body_pr) -> bool:
    """Keep a centred shape centred and shrink it to the symmetric free span (R5 item 12)."""
    left, top, width, height = box
    centre = left + width // 2
    band_top = min(r[2] for r in ink)
    band_bottom = max(r[3] for r in ink)
    half = symmetric_half_width(left, left + width, band_top, band_bottom, centre, zones)
    if half is None or half * 2 / EMU_PER_INCH < MIN_FREE_SPAN_IN:
        return False
    half_in = half / EMU_PER_INCH
    avail = min(2 * half_in - insets[0] - insets[2], 2 * (half_in - INK_MARGIN_IN))
    if avail <= 0:
        return False
    floor = max(SYMMETRIC_MIN_SCALE * largest, min(SYMMETRIC_MIN_PT, largest))
    target, wrapped = fit_text(lines, avail, height_in, orig_width_in, wrap)
    if target < floor - 1e-9:
        return False
    if wrapped and _was_single_line(lines, largest, orig_width_in, wrap):
        return False        # it would have to wrap where it did not before: use the fallback
    shape.left, shape.top, shape.width, shape.height = centre - half, top, 2 * half, height
    _set_sizes(runs, target, largest)
    if wrapped and body_pr is not None and body_pr.get("wrap") == "none":
        body_pr.set("wrap", "square")
    return True


def apply_keepout_zones(prs, chapter_theme: Any) -> int:
    """Clip and re-fit text that intersects a keep-out zone; returns shapes changed."""
    from theme_runtime import is_base_layout
    if not is_base_layout(chapter_theme):
        return 0
    zones = parse_zones(chapter_theme)
    if not zones:
        return 0
    font = chapter_theme.get("fontFamily")
    theme_font = font.strip() if isinstance(font, str) and font.strip() else None
    changed = 0
    for slide_index, slide in enumerate(prs.slides, start=1):
        for shape in slide.shapes:
            try:
                if _text_bearing(shape) and _apply_to_shape(shape, zones, theme_font):
                    changed += 1
            except Exception as exc:      # a malformed OOXML shape must not abort the deck
                try:
                    name, shape_id = shape.name, shape.shape_id
                except Exception:         # noqa: BLE001 - the shape itself can be malformed
                    name, shape_id = "<unreadable>", "?"
                log.warning("chapter theme: keep-out skipping shape %r (id %s) on slide %d: %s",
                            name, shape_id, slide_index, exc)
    return changed
