"""Selected master composition for explicitly registered source-template families."""
import logging

from linked_bindings import apply_bound_layout, get_bindings, validate_bound_layout_geometry
from master_layout import render_chrome


# Enable a family only after its source bindings and representative output have
# been tested. These names are a contract, not inference from shape text/order.
logger = logging.getLogger(__name__)


class BoundPlacementUnavailable(ValueError):
    """The selected master binds shapes the builder's output cannot supply.

    Raised before any slide mutation, so the caller may keep the builder's own
    output for that slide instead of failing the whole deck.
    """


BOUND_TEMPLATE_CAPABILITIES = {
    "single_person": frozenset({"title", "photo", "name", "role", "category", "company"}),
    "side_by_side": frozenset({"title", "photo", "name", "role"}),
    "multi_person": frozenset({"title", "photos", "names", "member_cards"}),
    "presenter_card": frozenset({"title", "photo", "name", "company", "category"}),
    "sponsor_card": frozenset({"title", "photo", "subtitle", "name"}),
    "champions_auto": frozenset({"title", "photos", "names", "subtitles"}),
    "visitor_welcome": frozenset({"title", "visitors"}),
    "speaker_rotation": frozenset({"title", "slots", "launchpad"}),
    "big_value": frozenset({"title", "value", "label"}),
    "core_values": frozenset({"title", "values"}),
    "member_stats": frozenset({"name", "company", "stats"}),
    "renewal_columns": frozenset({"title", "subtitle", "col1_header", "col1_names", "col2_header", "col2_names", "col3_header", "col3_names"}),
    "investment_card": frozenset({"title", "left_header", "right_header", "left_items", "right_items"}),
    "i_have": frozenset(),
    "external_pptx": frozenset(),
    "welcome": frozenset({"chapter_name", "meeting_details", "tagline"}),
    "stats": frozenset({"title", "stats"}),
    "person_stats": frozenset({"title", "photo", "stats"}),
    "ethics": frozenset({"title", "items", "footnote"}),
    "text_content": frozenset({"title", "content"}),
    "quote": frozenset({"title", "content"}),
    "sponsor": frozenset({"title", "logo", "photo", "sponsor_name", "company_name"}),
    "champion": frozenset({"title", "achievement", "photo", "name"}),
    "weekly_presentation": frozenset({"title", "photo", "name", "company_logo", "company", "business_type", "member_intro_media", "video_path", "timer", "next_presenter"}),
    "referrals_testimonials": frozenset({"title", "photo", "name", "company", "business_type", "member_intro_media", "video_path", "timer", "next_presenter", "referrals", "one_to_ones", "ceus"}),
}

# Grid cards keep name and role paragraphs in the same rich textbox. Only the
# source's one-card branch creates a separate roles object; never alias or split
# its grid names group to advertise independent role placement.
CONDITIONAL_TEMPLATE_CAPABILITIES = {"multi_person": frozenset({"roles"})}

_MEMBER_CARD_MODE_CAPACITY = {
    "assignment": 4,
    "company": 6,
    "category": 6,
    "name_only": 8,
}

_MEMBER_CARD_TEXT_FIELDS = frozenset({"name", "assignment", "company", "category"})


def _member_card_frame(value, label):
    """Validate a frame normalized within one atomic card."""
    if not isinstance(value, dict):
        raise ValueError(f"invalid member-card {label} frame")
    numbers = []
    for key in ("x", "y", "w", "h"):
        number = value.get(key)
        if isinstance(number, bool) or not isinstance(number, (int, float)):
            raise ValueError(f"invalid member-card {label} frame")
        if not 0 <= number <= 1:
            raise ValueError(f"invalid member-card {label} frame")
        numbers.append(number)
    x, y, w, h = numbers
    if w <= 0 or h <= 0 or x + w > 1 or y + h > 1:
        raise ValueError(f"invalid member-card {label} frame")
    return x, y, w, h


def _member_card_text_policy(value, label, expected_field=None):
    if (
        not isinstance(value, dict)
        or value.get("field") not in _MEMBER_CARD_TEXT_FIELDS
        or (expected_field is not None and value.get("field") != expected_field)
    ):
        raise ValueError(f"invalid member-card {label} frame policy")
    frame = _member_card_frame(value.get("frame"), label)
    fit = value.get("fit")
    if not isinstance(fit, dict):
        raise ValueError(f"invalid member-card {label} text fit")
    max_lines = fit.get("maxLines")
    preferred = fit.get("preferredFontSizePt")
    minimum = fit.get("minFontSizePt")
    if (
        isinstance(max_lines, bool) or not isinstance(max_lines, int) or not 1 <= max_lines <= 4
        or isinstance(preferred, bool) or not isinstance(preferred, (int, float)) or not 1 <= preferred <= 96
        or isinstance(minimum, bool) or not isinstance(minimum, (int, float)) or not 1 <= minimum <= preferred
        or fit.get("overflow") != "shrink_then_clamp"
        or fit.get("horizontalAlign") not in ("left", "center")
        or fit.get("verticalAlign") not in ("top", "middle")
    ):
        raise ValueError(f"invalid member-card {label} text fit")
    return frame


def _member_card_frames_overlap(first, second):
    return (
        first[0] < second[0] + second[2]
        and first[0] + first[2] > second[0]
        and first[1] < second[1] + second[3]
        and first[1] + first[3] > second[1]
    )


def _validate_member_card_frame_policy(slot):
    """Validate the serialized ``member_card_grid.v1`` policy fail-closed."""
    policy = slot.get("framePolicy")
    mode = slot.get("detailMode")
    if isinstance(policy, dict) and "referenceLayout" in policy and policy["referenceLayout"] is not True:
        raise ValueError("invalid member-card reference layout flag")
    if (
        not isinstance(policy, dict)
        or policy.get("version") != "member_card_grid.v1"
        or policy.get("coordinateSpace") != "card_fraction"
        or policy.get("detailMode") != mode
        or policy.get("capacity") != slot.get("capacity")
    ):
        raise ValueError("invalid member-card frame policy")
    portrait = policy.get("portrait")
    if not isinstance(portrait, dict) or portrait.get("crop") != "cover":
        raise ValueError("invalid member-card portrait frame policy")
    frames = [_member_card_frame(portrait.get("frame"), "portrait")]
    frames.append(_member_card_text_policy(policy.get("name"), "name", "name"))
    for key in ("primaryDetail", "secondaryDetail"):
        value = policy.get(key)
        if value is None:
            continue
        frames.append(_member_card_text_policy(value, key))
    for index, frame in enumerate(frames):
        if any(_member_card_frames_overlap(frame, other) for other in frames[index + 1:]):
            raise ValueError("member-card frame policy contains overlapping owned frames")
    return policy


def validate_member_card_grid_slot(slot):
    """Fail closed for the atomic multi-person card contract.

    The database schema validates persisted documents, while this guard keeps
    selected-layout composition from accepting a hand-built or stale payload
    that looks like a generic bound slot but cannot be rendered safely.
    """
    if slot.get("name") != "member_cards" or slot.get("kind") != "member_card_grid":
        raise ValueError("invalid member-card grid slot")
    capacity = slot.get("capacity")
    mode = slot.get("detailMode")
    if (
        isinstance(capacity, bool)
        or not isinstance(capacity, int)
        or mode not in _MEMBER_CARD_MODE_CAPACITY
        or not 1 <= capacity <= (8 if (slot.get("framePolicy") or {}).get("referenceLayout") is True else _MEMBER_CARD_MODE_CAPACITY[mode])
    ):
        raise ValueError("invalid member-card grid capacity or detail mode")
    _validate_member_card_frame_policy(slot)
    return slot


def validate_bound_layout(template_key, doc, *, source_bindings=None, defer_source_mode=False):
    if template_key not in BOUND_TEMPLATE_CAPABILITIES:
        raise ValueError("unsupported selected layout template")
    if doc.get("templateKey") != template_key:
        raise ValueError("linked layout template does not match runtime template")
    mode = (doc.get("meta") or {}).get("sourceStaticMode", "overlay")
    if mode not in ("overlay", "replace"):
        raise ValueError("unsupported source static mode")
    if template_key == "external_pptx" and mode == "replace":
        raise ValueError("external presentation content cannot use static replacement")
    seen = set()
    member_cards_seen = False
    for slot in doc.get("slots", []):
        name = slot.get("name")
        conditional = name in CONDITIONAL_TEMPLATE_CAPABILITIES.get(template_key, ())
        if name not in BOUND_TEMPLATE_CAPABILITIES[template_key] and not conditional:
            raise ValueError("slot is not supported by the selected source template")
        if name in seen:
            raise ValueError("duplicate selected source slot")
        seen.add(name)
        if name == "member_cards":
            validate_member_card_grid_slot(slot)
            member_cards_seen = True
        if conditional and not defer_source_mode:
            bindings = source_bindings or {}
            names, roles = bindings.get("names", ()), bindings.get("roles", ())
            if len(names) != 1 or len(roles) != 1 or names[0]._element is roles[0]._element:
                raise BoundPlacementUnavailable("multi_person roles placement requires a distinct single-card role shape")
    if member_cards_seen and seen.intersection({"photos", "names", "roles"}):
        raise ValueError("member-card grid cannot mix with legacy multi-person slots")
    return mode


def apply_selected_bound_layout(slide, doc, asset_lookup, *, template_key):
    """Paint saved static content below retained source nodes, then bind geometry.

    Replacement removes only unregistered slide-level shapes. It never removes
    inherited master/layout content or guesses whether text belongs to a person.
    XML metadata/extLst nodes are retained outside the shape-node operations.
    """
    bindings = get_bindings(slide)
    # Validate the actual producer mode before removing or painting any nodes.
    # This also rejects optional role placement when a one-card role is absent.
    mode = validate_bound_layout(template_key, doc, source_bindings=bindings)
    validate_bound_layout_geometry(slide, doc)
    if template_key == "renewal_columns" and getattr(slide, "_r6b_native_renewal_frames", False):
        from templates_misc import native_renewal_columns_top
        native_renewal_columns_top(slide, doc)
    source_shapes = tuple(slide.shapes)
    source_ids = {id(shape._element) for shape in source_shapes}
    bound_ids = {id(shape._element) for shapes in bindings.values() for shape in shapes}
    if not bound_ids.issubset(source_ids):
        raise ValueError("source binding refers to a shape outside this slide")
    tree = slide.shapes._spTree
    if mode == "replace":
        for shape in source_shapes:
            if id(shape._element) not in bound_ids:
                tree.remove(shape._element)
    retained_nodes = tuple(shape._element for shape in source_shapes if shape._element.getparent() is tree)
    # Retain actual lxml node wrappers, including non-shape metadata; numeric
    # Python IDs alone could be reused after an unreferenced wrapper is freed.
    before = set(tree)
    # Legacy Welcome paints its own static content and render_chrome skips its
    # elements. An explicitly selected master owns those saved elements here.
    chrome_doc = doc
    if template_key == "welcome":
        chrome_doc = dict(doc)
        chrome_doc.pop("templateKey", None)
    render_chrome(slide, chrome_doc, asset_lookup=asset_lookup)
    new_nodes = [node for node in tree if node not in before]
    for node in new_nodes:
        tree.remove(node)
    if retained_nodes:
        insertion = list(tree).index(retained_nodes[0])
    else:
        insertion = next((i for i, node in enumerate(tree) if node.tag.endswith("}extLst")), len(tree))
    for offset, node in enumerate(new_nodes):
        tree.insert(insertion + offset, node)
    apply_bound_layout(slide, doc, asset_lookup)
    if template_key == "renewal_columns" and getattr(slide, "_r6b_native_renewal_frames", False):
        from templates_misc import reflow_native_renewal_columns
        reflow_native_renewal_columns(slide)
