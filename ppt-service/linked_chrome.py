"""Selected master composition for explicitly registered source-template families."""
from linked_bindings import apply_bound_layout, get_bindings, validate_bound_layout_geometry
from master_layout import render_chrome


# Enable a family only after its source bindings and representative output have
# been tested. These names are a contract, not inference from shape text/order.
BOUND_TEMPLATE_CAPABILITIES = {
    "single_person": frozenset({"title", "photo", "name", "role", "category", "company"}),
    "side_by_side": frozenset({"title", "photo", "name", "role"}),
    "multi_person": frozenset({"title", "photos", "names"}),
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
    for slot in doc.get("slots", []):
        name = slot.get("name")
        conditional = name in CONDITIONAL_TEMPLATE_CAPABILITIES.get(template_key, ())
        if name not in BOUND_TEMPLATE_CAPABILITIES[template_key] and not conditional:
            raise ValueError("slot is not supported by the selected source template")
        if name in seen:
            raise ValueError("duplicate selected source slot")
        seen.add(name)
        if conditional and not defer_source_mode:
            bindings = source_bindings or {}
            names, roles = bindings.get("names", ()), bindings.get("roles", ())
            if len(names) != 1 or len(roles) != 1 or names[0]._element is roles[0]._element:
                raise ValueError("multi_person roles placement requires a distinct single-card role shape")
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
