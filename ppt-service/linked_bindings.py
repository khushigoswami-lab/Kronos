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


def register_shapes(slide, name, sequence, *, source_bounds=None):
    if not isinstance(name, str) or not re.fullmatch(r"[a-z0-9][a-z0-9_]{0,63}", name):
        raise ValueError("invalid shape binding name")
    if source_bounds is not None:
        if (len(source_bounds) != 4 or any(isinstance(v, bool) or not isinstance(v, (int, float))
                                         or not math.isfinite(v) for v in source_bounds)
                or source_bounds[2] <= 0 or source_bounds[3] <= 0):
            raise ValueError("invalid source binding bounds")
        bounds = dict(getattr(slide, '_linked_shape_binding_bounds', {}))
        bounds[name] = tuple(source_bounds)
        slide._linked_shape_binding_bounds = bounds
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
    if not isinstance(box, dict) or any(isinstance(box.get(k), bool) or not isinstance(box.get(k), (int, float)) or not math.isfinite(box[k]) for k in ("x", "y", "w", "h")) or box["w"] <= 0 or box["h"] <= 0:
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


def _bound_layout_plans(slide, doc):
    bindings = get_bindings(slide)
    shape_ids = set()
    for group in bindings.values():
        for shape in group:
            if shape._element.getparent() is not slide.shapes._spTree:
                raise ValueError("bound shape belongs to another slide or nested group")
            identity = id(shape._element)
            if identity in shape_ids:
                raise ValueError("duplicate shape in binding groups")
            shape_ids.add(identity)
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
        target = _box(slot)
        preserve_native = False
        if "nativeGeometrySeed" in slot:
            seed = slot["nativeGeometrySeed"]
            _box({"bbox": seed})
            preserve_native = all(slot["bbox"][key] == seed[key] for key in ("x", "y", "w", "h"))
        shapes = bindings.get(name, ())
        if not shapes:
            continue
        left, top = min(s.left for s in shapes), min(s.top for s in shapes)
        width = max(s.left + s.width for s in shapes) - left
        height = max(s.top + s.height for s in shapes) - top
        left, top, width, height = getattr(slide, '_linked_shape_binding_bounds', {}).get(
            name, (left, top, width, height))
        if width <= 0 or height <= 0:
            raise ValueError("bound shape group has zero geometry")
        plans.append((shapes, slot, target, (left, top, width, height), preserve_native))
    return plans


def validate_bound_layout_geometry(slide, doc):
    """Validate actual memberships and every slot/seed before chrome mutation."""
    _bound_layout_plans(slide, doc)


def apply_bound_layout(slide, doc, asset_lookup):
    """Apply explicit slot controls, preserving source flow for untouched seeds.

    A synthetic future slot's initial bbox is not a fixed-size source content
    region. Matching nativeGeometrySeed keeps the actual generated coordinates;
    editing any bbox value enables the existing affine transform. Font and
    text-frame controls remain explicit and apply independently of geometry.
    """
    plans = _bound_layout_plans(slide, doc)
    for shapes, slot, (x, y, w, h), (left, top, width, height), preserve_native in plans:
        for shape in shapes:
            if not preserve_native:
                shape.left = round(x + (shape.left - left) * w / width)
                shape.top = round(y + (shape.top - top) * h / height)
                shape.width = round(shape.width * w / width)
                shape.height = round(shape.height * h / height)
                # A resized portrait must be cropped for its final frame.
                from theme import refit_portrait_crop, renormalise_person_photo
                # Rect mode only: a near-square slot narrows the person photo to aspect 0.90 first.
                renormalise_person_photo(slide, shape)
                refit_portrait_crop(slide, shape)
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
            # Source template fitting must run after final geometry, margins,
            # paragraph controls and explicit run overrides from the saved slot.
            if shape.shape_id in getattr(shape.part, "_k2_template_text_fit_ids", set()):
                from template_text import refit_template_text_after_layout
                refit_template_text_after_layout(shape)
