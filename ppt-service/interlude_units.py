"""Expand trusted static interlude units before the PPT renderer dispatches them."""
from copy import deepcopy


_ELIGIBLE_PARENT_TEMPLATES = frozenset({
    "weekly_presentation",
    "referrals_testimonials",
})
_STATIC_UNIT = "static_interlude"
_STATIC_TEMPLATES = frozenset({"image_slide", "video"})


def _static_interlude_config(unit):
    """Return the ordinary renderer config for a valid static unit, if any."""
    if not isinstance(unit, dict) or unit.get("__unit") != _STATIC_UNIT:
        return None

    unit_id = unit.get("id")
    source_slide_key = unit.get("sourceSlideKey")
    template = unit.get("template")
    props = unit.get("props")
    if not isinstance(unit_id, str) or not unit_id:
        raise ValueError("invalid static_interlude id")
    if not isinstance(source_slide_key, str) or not source_slide_key:
        raise ValueError("invalid static_interlude sourceSlideKey")
    if template not in _STATIC_TEMPLATES:
        raise ValueError("invalid static_interlude template")
    if not isinstance(props, dict):
        raise ValueError("invalid static_interlude props")

    return {
        "template": template,
        "data": deepcopy(props),
        "_origin_id": source_slide_key,
    }


def _parent_segment(parent, parent_data, cards):
    """Copy a parent config while replacing its card run with one segment."""
    segment = deepcopy(parent)
    data = deepcopy(parent_data)
    data["_cards"] = deepcopy(cards)
    segment["data"] = data
    return segment


def _expand_card_segments(parent, data):
    cards = data.get("_cards")
    if not isinstance(cards, list):
        return [parent]

    expanded = []
    ordinary_cards = []
    found_static_unit = False
    for card in cards:
        static_config = _static_interlude_config(card)
        if static_config is None:
            ordinary_cards.append(card)
            continue
        found_static_unit = True
        if ordinary_cards:
            expanded.append(_parent_segment(parent, data, ordinary_cards))
            ordinary_cards = []
        expanded.append(static_config)
    if not found_static_unit:
        return [parent]
    if ordinary_cards:
        expanded.append(_parent_segment(parent, data, ordinary_cards))
    return expanded


def expand_interlude_units(slides_config):
    """Return a config sequence with Weekly/R&T static units expanded.

    ``build_slides_config`` usually flattens ``_cards`` before rendering, while
    direct renderer callers can still supply the parent form. Supporting both
    shapes keeps the source ordering contract in one pure pre-dispatch step.
    """
    expanded = []
    for slide_config in slides_config:
        if not isinstance(slide_config, dict):
            expanded.append(slide_config)
            continue

        template = slide_config.get("template")
        data = slide_config.get("data")
        if template not in _ELIGIBLE_PARENT_TEMPLATES or not isinstance(data, dict):
            expanded.append(slide_config)
            continue

        static_config = _static_interlude_config(data)
        if static_config is not None:
            expanded.append(static_config)
            continue

        expanded.extend(_expand_card_segments(slide_config, data))
    return expanded
