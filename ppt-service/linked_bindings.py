"""Explicit source-created shape groups, kept outside serialized PPTX/XML."""
import math
import re

from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt


def get_bindings(slide):
    """Return a snapshot; shape objects remain the original source objects."""
    return {name: tuple(shapes) for name, shapes in getattr(slide, "_linked_shape_bindings", {}).items()}


def bound_shapes(slide, name):
    return get_bindings(slide).get(name, ())


def register_shapes(slide, name, sequence):
    if not isinstance(name, str) or not re.fullmatch(r"[a-z0-9][a-z0-9_]{0,63}", name):
        raise ValueError("invalid shape binding name")
    shapes = tuple(sequence)
    if not shapes:
        return sequence
    bindings = get_bindings(slide)
    seen = {id(shape._element) for group in bindings.values() for shape in group}
    for shape in shapes:
        if shape._element.getparent() is not slide.shapes._spTree:
            raise ValueError("bound shape belongs to another slide or nested group")
        identity = id(shape._element)
        if identity in seen:
            raise ValueError("shape already registered in a binding group")
        seen.add(identity)
    bindings[name] = bindings.get(name, ()) + shapes
    slide._linked_shape_bindings = bindings
    return sequence


def register_shape(slide, name, shape):
    register_shapes(slide, name, (shape,))
    return shape


def bind_new_shapes(slide, name, start_index):
    if isinstance(start_index, bool) or not isinstance(start_index, int) or not 0 <= start_index <= len(slide.shapes):
        raise ValueError("invalid new-shape start index")
    shapes = tuple(list(slide.shapes)[start_index:])
    register_shapes(slide, name, shapes)
    return shapes


def _box(slot):
    box = slot.get("bbox", {})
    if any(isinstance(box.get(k), bool) or not isinstance(box.get(k), (int, float)) or not math.isfinite(box[k]) for k in ("x", "y", "w", "h")) or box["w"] <= 0 or box["h"] <= 0:
        raise ValueError("invalid bound layout geometry")
    return tuple(Inches(box[k]) for k in ("x", "y", "w", "h"))


def _font(target, spec):
    # Only explicit controls override native styling. Unspecified run-specific
    # bold/italic/size/family/color is retained, never reconstructed from text.
    if "family" in spec:
        target.name = spec["family"]
    if "size" in spec:
        target.size = Pt(spec["size"])
    if "weight" in spec:
        target.bold = spec["weight"] >= 600
    for name in ("italic", "underline"):
        if name in spec:
            setattr(target, name, spec[name])
    if "color" in spec:
        from master_layout import _hex_to_rgb
        target.color.rgb = _hex_to_rgb(spec["color"])


def apply_bound_layout(slide, doc, asset_lookup):
    """Transform explicitly bound groups, preserving relationships/media/timing.

    This helper does not render static chrome or resolve replacement assets.
    Unbound optional slots add no content; family adapters prove their named
    capabilities before the dispatcher can enable them.
    """
    bindings = get_bindings(slide)
    slots, seen = [], set()
    for slot in doc.get("slots", []):
        name = slot.get("name")
        if not name:
            continue
        if name in seen:
            raise ValueError("duplicate named bound-layout slot")
        seen.add(name)
        slots.append((name, slot))
    plans = []
    for name, slot in slots:
        shapes = bindings.get(name, ())
        if not shapes:
            continue
        target = _box(slot)
        left, top = min(s.left for s in shapes), min(s.top for s in shapes)
        width = max(s.left + s.width for s in shapes) - left
        height = max(s.top + s.height for s in shapes) - top
        if width <= 0 or height <= 0:
            raise ValueError("bound shape group has zero geometry")
        plans.append((shapes, slot, target, (left, top, width, height)))
    for shapes, slot, (x, y, w, h), (left, top, width, height) in plans:
        for shape in shapes:
            shape.left = round(x + (shape.left - left) * w / width)
            shape.top = round(y + (shape.top - top) * h / height)
            shape.width = round(shape.width * w / width)
            shape.height = round(shape.height * h / height)
            if not shape.has_text_frame:
                continue
            tf = shape.text_frame
            if "textFrame" in slot:
                from master_layout import _apply_text_frame
                _apply_text_frame(tf, slot["textFrame"])
            if "verticalAlign" in slot:
                tf.vertical_anchor = {"top": MSO_ANCHOR.TOP, "middle": MSO_ANCHOR.MIDDLE, "bottom": MSO_ANCHOR.BOTTOM}[slot["verticalAlign"]]
            for paragraph in tf.paragraphs:
                if "align" in slot:
                    paragraph.alignment = {"left": PP_ALIGN.LEFT, "center": PP_ALIGN.CENTER, "right": PP_ALIGN.RIGHT}[slot["align"]]
                if "defaultFont" in slot:
                    _font(paragraph.font, slot["defaultFont"])
                    for run in paragraph.runs:
                        _font(run.font, slot["defaultFont"])
