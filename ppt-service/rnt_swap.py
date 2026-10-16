"""Exact-name R&T text replacement with byte-preserved package parts."""
from __future__ import annotations

import math
import re
from collections import defaultdict
from html import escape
from io import BytesIO
from pathlib import Path
from typing import Any, Mapping
from zipfile import ZipFile
from xml.parsers import expat

from lxml import etree
from pptx import Presentation
from pptx.oxml import parse_xml
from pptx.util import Inches
from rnt_package import validate_pptx_bytes

A_TEXT = "{http://schemas.openxmlformats.org/drawingml/2006/main}t"
LABELS = {"1-2-1s": "one_to_ones", "1-2-1": "one_to_ones", "referrals": "referrals", "ceus": "ceus"}


def normalize_stat_key(key: str) -> str | None:
    value = key.strip().lower().replace("-", "_").replace(" ", "_")
    for normalized, aliases in {
        "one_to_ones": {"one_to_ones", "onetoones", "1_2_1s", "1_2_1", "onetoonescount", "one_to_one"},
        "referrals": {"referrals", "referral", "referralscount"},
        "ceus": {"ceus", "ceu", "ceuscount"},
    }.items():
        if value in aliases:
            return normalized
    return None


def normalize_member_stats(raw_stats: Mapping[str, Any]) -> dict[str, dict[str, str]]:
    if not isinstance(raw_stats, dict) or len(raw_stats) > 5000:
        raise ValueError("stats must be a bounded member mapping")
    normalized = {}
    for name, stats in raw_stats.items():
        if not isinstance(name, str) or not name or len(name) > 200 or name != name.strip() or not isinstance(stats, dict) or not stats:
            raise ValueError("Invalid member stats")
        entry = {}
        for key, value in stats.items():
            field = normalize_stat_key(key)
            if not field or field in entry or isinstance(value, bool):
                raise ValueError("Invalid stat field")
            if value is None or value == "" or value == "\u2014":
                entry[field] = "\u2014"
                continue
            if not isinstance(value, (int, float, str)) or not re.fullmatch(r"\d+(?:\.\d+)?", str(value)):
                raise ValueError("Stats must be nonnegative numbers")
            number = float(value)
            if not math.isfinite(number) or number > 1000000:
                raise ValueError("Stat value out of range")
            entry[field] = str(value)
        normalized[name] = entry
    return normalized


def _text(shape):
    return shape.text_frame.text.strip() if shape.has_text_frame else ""


def _walk(shapes):
    for shape in shapes:
        yield shape
        if hasattr(shape, "shapes"):
            yield from _walk(shape.shapes)


def _value_paragraphs(slide):
    """Support V1 combined value/label textboxes and current separate textboxes."""
    shapes = [s for s in _walk(slide.shapes) if s.has_text_frame]
    boxes, excluded = {}, set()
    for shape in shapes:
        paragraphs = shape.text_frame.paragraphs
        labels = [(i, LABELS[p.text.strip().lower()]) for i, p in enumerate(paragraphs) if p.text.strip().lower() in LABELS]
        for index, key in labels:
            if key in boxes:
                return None, shapes, set()
            excluded.add(id(shape))
            if index > 0 and len(paragraphs) == 2 and index == 1:
                value = paragraphs[0]
            elif len(paragraphs) == 1:
                paired = [s for s in shapes if s is not shape and abs(s.left-shape.left) <= Inches(0.2) and
                          s.top < shape.top and shape.top-s.top <= Inches(1.5) and
                          len(s.text_frame.paragraphs) == 1 and re.fullmatch(r"(?:\d+(?:\.\d+)?|\u2014|-)", _text(s))]
                paired.sort(key=lambda s: abs(shape.top-(s.top+s.height)))
                if not paired or (len(paired) > 1 and abs(shape.top-(paired[0].top+paired[0].height)) == abs(shape.top-(paired[1].top+paired[1].height))):
                    return None, shapes, set()
                excluded.add(id(paired[0]))
                value = paired[0].text_frame.paragraphs[0]
            else:
                return None, shapes, set()
            if not value.runs or not re.fullmatch(r"(?:\d+(?:\.\d+)?|\u2014|-)", value.text.strip()):
                return None, shapes, set()
            boxes[key] = value
    return boxes if len(boxes) == 3 else None, shapes, excluded


def _member_name(shapes, excluded):
    candidates = []
    for s in shapes:
        text = _text(s)
        lower = text.lower()
        if id(s) in excluded or not text or any(word in lower for word in ("testimonial", "next presenter", "in bni", "no photo", "fastest finger", "category:")) or text.isdigit():
            continue
        p = s.text_frame.paragraphs[0]
        # python-pptx's .font getters create empty style elements on reads.
        # Inspect existing properties so name discovery cannot mutate the tree.
        props = p._p.pPr
        paragraph_bold = props is not None and props.defRPr is not None and props.defRPr.b
        if paragraph_bold or (p.runs and all(r._r.rPr is not None and r._r.rPr.b for r in p.runs)):
            candidates.append(s)
    # Name selection is independent of report keys: company/report-name collisions cannot select a name.
    if not candidates:
        return None
    candidates.sort(key=lambda s: s.top)
    if len(candidates) > 1 and candidates[0].top == candidates[1].top:
        return None
    return _text(candidates[0])


def _patch_text_xml(original, modified):
    """Replace only changed drawing text content, preserving every other XML byte."""
    def parse(raw):
        return etree.fromstring(raw, etree.XMLParser(resolve_entities=False, no_network=True, strip_cdata=False))

    before = parse(original)
    # Byte offsets below are deliberately limited to UTF-8. Never silently
    # write UTF-8 replacement bytes into a differently encoded part.
    if before.getroottree().docinfo.encoding.upper().replace("-", "") != "UTF8":
        raise ValueError("Unsupported XML encoding; expected UTF-8")
    original.decode("utf-8-sig", errors="strict")
    old = list(before.iter(A_TEXT))
    new = list(modified.iter(A_TEXT))
    if len(old) != len(new):
        raise ValueError("Text structure changed")

    # Expat locates actual element tokens, ignoring comments/CDATA and resolving
    # namespace aliases. Scan ONLY a parser-identified start tag for its end;
    # quoted '>' characters are legal in attributes.
    parser = expat.ParserCreate(namespace_separator="}")
    spans, stack = [], []

    def start_element(name, _attrs):
        start = parser.CurrentByteIndex
        end, quote = start, None
        while end < len(original):
            char = original[end]
            if quote is not None:
                if char == quote:
                    quote = None
            elif char in (34, 39):
                quote = char
            elif char == 62:
                break
            end += 1
        if end == len(original):
            raise ValueError("Ambiguous XML start tag")
        span = [start, end + 1, None, original[start:end].rstrip().endswith(b"/")]
        stack.append((name, span))
        if name == A_TEXT[1:]:
            spans.append(span)

    def end_element(name):
        opened, span = stack.pop()
        if opened != name:
            raise ValueError("Ambiguous XML text structure")
        span[2] = parser.CurrentByteIndex

    def reject_doctype(*_args):
        raise ValueError("Unsupported XML doctype")

    parser.StartElementHandler = start_element
    parser.EndElementHandler = end_element
    parser.StartDoctypeDeclHandler = reject_doctype
    parser.Parse(original, True)
    if len(spans) != len(old):
        raise ValueError("Ambiguous text serialization")
    # python-pptx removes blank-only nodes while loading. Build its expectation
    # from the ORIGINAL bytes, before edits; never normalize the modified tree.
    semantic_expected = parse_xml(original)
    semantic_text = list(semantic_expected.iter(A_TEXT))
    if len(semantic_text) != len(old):
        raise ValueError("Text structure changed")
    out, start = [], 0
    for span, a, b, semantic in zip(spans, old, new, semantic_text):
        if len(a) or len(b) or len(semantic):
            raise ValueError("Unsupported nested XML text structure")
        if a.text != semantic.text:
            raise ValueError("Text differs between parser baselines")
        if a.text != b.text:
            opening, content, closing, empty = span
            text = escape(b.text or "", quote=False).encode("utf-8")
            if empty:
                tag = original[opening:content]
                qname = re.match(rb"<([^\s/>]+)", tag).group(1)
                slash = tag.rfind(b"/")
                out.extend([original[start:opening], tag[:slash] + b">" + text + b"</" + qname + b">"])
                start = content
            else:
                out.extend([original[start:content], text])
                start = closing
            a.text = semantic.text = b.text
    out.append(original[start:])
    patched = b"".join(out)
    # Both WHOLE trees must match: only selected text changes may differ from
    # python-pptx's baseline; output must also retain the raw XML's whitespace,
    # comments, namespaces, tails, attributes and ordering exactly.
    if etree.tostring(semantic_expected, method="c14n") != etree.tostring(modified, method="c14n"):
        raise ValueError("Modified XML differs from intended text-only tree")
    if etree.tostring(parse(patched), method="c14n") != etree.tostring(before, method="c14n"):
        raise ValueError("Patched XML differs from intended tree")
    return patched


def swap_rnt_numbers(prs_or_path, member_stats, output_path=None):
    stats = normalize_member_stats(member_stats)
    original = None
    if isinstance(prs_or_path, (str, Path)):
        with open(prs_or_path, "rb") as stream:
            original = stream.read(100 * 1024 * 1024 + 1)
    elif isinstance(prs_or_path, BytesIO):
        original = prs_or_path.getvalue()
    if original is not None:
        validate_pptx_bytes(original)
        prs = Presentation(BytesIO(original))
    else:
        prs = prs_or_path
    by_name = defaultdict(list)
    skipped = []
    for index, slide in enumerate(prs.slides):
        boxes, shapes, excluded = _value_paragraphs(slide)
        if not boxes:
            if any("testimonial" in _text(s).lower() for s in shapes):
                skipped.append({"slideIndex": index, "reason": "Incomplete or ambiguous R&T structure"})
            continue
        name = _member_name(shapes, excluded)
        if not name:
            skipped.append({"slideIndex": index, "reason": "Ambiguous member name"})
            continue
        by_name[name].append((slide, boxes))
    swapped, missing, unchanged, duplicates = [], [], [], []
    changed_parts = set()
    for name, slides in by_name.items():
        if len(slides) > 1:
            duplicates.append(name)
        elif name not in stats:
            missing.append(name)
        else:
            slide, boxes = slides[0]
            changed = False
            for key, target in stats[name].items():
                paragraph = boxes[key]
                if paragraph.text.strip() == target:
                    continue
                paragraph.runs[0].text = target
                for run in paragraph.runs[1:]:
                    run.text = ""
                changed = True
            (swapped if changed else unchanged).append(name)
            if changed:
                changed_parts.add(str(slide.part.partname).lstrip("/"))
    missing.extend(name for name in stats if name not in by_name)
    if output_path:
        if original is None:
            prs.save(output_path)
        else:
            slides = {str(slide.part.partname).lstrip("/"): slide for slide in prs.slides}
            with ZipFile(BytesIO(original)) as source, ZipFile(output_path, "w") as target:
                target.comment = source.comment
                for info in source.infolist():
                    raw = source.read(info)
                    if info.filename in slides:
                        slide = slides[info.filename]
                        # Avoid parsing/serializing any unchanged slide at all.
                        if info.filename in changed_parts:
                            raw = _patch_text_xml(raw, slide._element)
                    target.writestr(info, raw)
    return {"swapped": sorted(set(swapped)), "notFound": sorted(set(missing)), "unchanged": sorted(set(unchanged)), "duplicates": sorted(set(duplicates)), "slidesSkipped": skipped}
