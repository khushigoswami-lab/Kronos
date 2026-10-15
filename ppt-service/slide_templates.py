"""
BNI Kronos PPT Maker -- Slide Templates
Entry point: TEMPLATE_MAP and build_full_presentation.
"""
import io
import logging
import os
import re
from uuid import uuid4

from pptx import Presentation
from theme import SLIDE_W, SLIDE_H, photo_rect_mode, title_case, resolve_theme_path
from master_layout import render_chrome
from theme_runtime import (
    add_page_numbers, apply_theme_palette, apply_theme_to_base, theme_build_context, is_base_layout,
)

# Import all template builders
from templates_person import (
    build_single_person_slide, build_side_by_side_slide,
    build_multi_person_slide, build_presenter_card_slide,
)
from templates_content import (
    build_welcome_slide, build_video_slide, build_stats_slide,
    build_traffic_lights_slide,
    build_person_stats_slide, build_ethics_slide,
    build_text_content_slide, build_quote_slide, build_sponsor_slide,
    build_champion_slide, build_external_pptx_slide,
)
from templates_weekly import (
    build_weekly_presentation_slide, build_referrals_testimonials_slide,
)
from templates_power_slot import build_power_slot_slide
from templates_education_slot import build_education_slot_slide
from templates_misc import (
    build_visitor_welcome_slide, build_title_only_slide,
    build_i_have_slide, build_speaker_rotation_slide,
    build_big_value_slide, build_core_values_slide,
    build_image_slide, build_member_stats_slide,
    build_renewal_columns_slide, build_investment_card_slide,
)
from templates_blank import build_blank_slide
from templates_sponsors import build_sponsor_unit
from templates_sponsor_card import build_sponsor_card_slide
from templates_champions import build_champions_auto_slide, champion_page_layout_counts
from membership_tenure import TENURE_TEMPLATES, add_membership_tenure

TEMPLATE_MAP = {
    'welcome': build_welcome_slide,
    'traffic_lights': build_traffic_lights_slide,
    'video': build_video_slide,
    'external_pptx': build_external_pptx_slide,
    'single_person': build_single_person_slide,
    'side_by_side': build_side_by_side_slide,
    'multi_person': build_multi_person_slide,
    'presenter_card': build_presenter_card_slide,
    'stats': build_stats_slide,
    'person_stats': build_person_stats_slide,
    'ethics': build_ethics_slide,
    'weekly_presentation': build_weekly_presentation_slide,
    'referrals_testimonials': build_referrals_testimonials_slide,
    'sponsor': build_sponsor_slide,
    'text_content': build_text_content_slide,
    'quote': build_quote_slide,
    'champion': build_champion_slide,
    'champions_auto': build_champions_auto_slide,
    'visitor_welcome': build_visitor_welcome_slide,
    'title_only': build_title_only_slide,
    'i_have': build_i_have_slide,
    'speaker_rotation': build_speaker_rotation_slide,
    'big_value': build_big_value_slide,
    'core_values': build_core_values_slide,
    'image_slide': build_image_slide,
    'member_stats': build_member_stats_slide,
    'renewal_columns': build_renewal_columns_slide,
    'investment_card': build_investment_card_slide,
    'sponsor_video_sequence': build_sponsor_unit,
    'sponsor_card': build_sponsor_card_slide,
    'blank': build_blank_slide,
    'power_slot': build_power_slot_slide,
    'education_slot': build_education_slot_slide,
}


OVERFLOW_KEY_RE = re.compile(r'^(?P<base>.+)__(?P<idx>\d+)$')
_RECT_STANDARD_PERSON_TEMPLATES = frozenset({
    "single_person", "side_by_side", "multi_person", "presenter_card", "sponsor_card", "sponsor",
})


def _remove_slides_from(prs, index, relationship_ids):
    """Remove every page and presentation relationship created by one entry."""
    for slide_id in list(prs.slides._sldIdLst)[index:]:
        prs.part.drop_rel(slide_id.rId)
        prs.slides._sldIdLst.remove(slide_id)
    for relationship_id in set(prs.part.rels) - relationship_ids:
        prs.part.drop_rel(relationship_id)


def _omission_reason(exc):
    # Never publish exception text: image libraries include private file paths.
    if isinstance(exc, ValueError):
        if str(exc) == "selected linked layout document is missing":
            return "Its layout is missing."
        if str(exc) == "unsupported selected layout template":
            return "Its layout does not fit this kind of slide."
    if isinstance(exc, OSError):
        return "A photo or file could not be read."
    return "The slide could not be built."


def _plain_slide_label(value, fallback):
    if not isinstance(value, str) or not value.strip():
        return fallback
    # Labels come from slide definitions, never from exceptions or file names.
    if re.search(r"(?:[A-Za-z]:[\\/]|(?:^|\s)/\S+|\\\\|Traceback)", value, re.IGNORECASE):
        return fallback
    return re.sub(r"[\x00-\x1f\x7f]", " ", value).strip()


def build_full_presentation(slides_config, output_path=None, chapter_id=None,
                             kronos_chapter_id=None, resolved_layouts=None,
                             asset_lookup=None, linked_layout_keys=None,
                             chapter_theme=None, *, isolate_slides=False):
    """Build a complete BNI Kronos presentation from a list of slide configs.

    `chapter_theme` is the optional `ChapterThemePayload` dict. Absent, or any
    `chromeMode` other than "BASE_LAYOUT", builds exactly as before; the theme
    is made visible to the template builders for the duration of the build via
    `theme_runtime.theme_build_context` (a ContextVar, never a module global).
    See `_build_full_presentation` for the full contract.
    """
    with theme_build_context(chapter_theme):
        return _build_full_presentation(
            slides_config, output_path, chapter_id=chapter_id,
            kronos_chapter_id=kronos_chapter_id, resolved_layouts=resolved_layouts,
            asset_lookup=asset_lookup, linked_layout_keys=linked_layout_keys,
            chapter_theme=chapter_theme,
            isolate_slides=isolate_slides,
        )


def _build_full_presentation(slides_config, output_path=None, chapter_id=None,
                              kronos_chapter_id=None, resolved_layouts=None,
                              asset_lookup=None, linked_layout_keys=None,
                              chapter_theme=None, *, isolate_slides=False):
    """Build a complete BNI Kronos presentation from a list of slide configs.

    Each entry in `slides_config` may carry an `_origin_id` (the SlideDefinition
    slideKey it came from) so the caller can map rendered slides back to their
    /slide-manager rows. We track len(prs.slides) before/after every builder
    call and stamp each rendered slide with its origin in `prs._origin_keys`,
    a list aligned 1:1 with `prs.slides`. /generate-full reads this list to
    return slide_keys_per_position to Node, which caches it on the Chapter
    row and serves it as the authoritative numbering for /slide-manager.

    `chapter_id` / `kronos_chapter_id` select the base theme file via
    `resolve_theme_path()` — Kronos keeps its baked `kronos_theme.pptx`;
    every other chapter (or no chapter_id at all) gets the chrome-free
    `blank_theme.pptx`.

    `resolved_layouts` is an optional `{origin_id: MasterLayoutDocument | None}`
    dict, keyed the same way as `_origin_id` above. Immediately after each
    `builder_fn` call, `render_chrome()` is applied to every slide that
    builder just added (a single origin_id can produce more than one slide —
    e.g. paginated multi_person or visitor-welcome slides — all of them get
    the same resolved chrome) when a non-null document is resolved for that
    origin_id. `asset_lookup` (LayoutAsset.id -> filesystem path) is forwarded
    to `render_chrome()` for any `image` elements in the resolved documents.
    """
    theme_path = resolve_theme_path(chapter_id, kronos_chapter_id)
    prs = Presentation(theme_path) if os.path.exists(theme_path) else Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H

    resolved_layouts = resolved_layouts or {}
    asset_lookup = asset_lookup or {}
    # BASE_LAYOUT only (no-op otherwise): paint the theme's chrome into the
    # base slide layout so every slide added below inherits it.
    apply_theme_to_base(prs, chapter_theme, asset_lookup)
    linked_layout_contract_supplied = linked_layout_keys is not None
    linked_layout_keys = set(linked_layout_keys or [])

    # Same identity check as resolve_theme_path(): whether this deck is being
    # built for Kronos's own chapter. A few templates (welcome, weekly
    # presentation) hard-code Kronos's own logo image (`BNI_LOGO` in
    # theme.py) independent of the render_chrome/theme-file mechanism above —
    # gate those on this flag too, so a non-Kronos chapter with no applied
    # layout is genuinely blank, not just chrome-free. Defaults to True (via
    # `data.get('_is_kronos_chapter', True)` at each call site) so direct
    # unit-test calls to a builder function, bypassing this loop entirely,
    # keep their existing pre-chapter-branding behavior.
    is_kronos_chapter = bool(chapter_id) and bool(kronos_chapter_id) and chapter_id == kronos_chapter_id

    NAME_KEYS = {'name', 'sponsor_name', 'next_presenter', 'company', 'business_type', 'subtitle'}

    # Aligned 1:1 with prs.slides — for each rendered slide, the slideKey of
    # the SlideDefinition it came from. Builders that emit multiple slides
    # for one slides_config entry (weekly_presentation interleaving, R&T with
    # FFF, multi-card variants) get the same origin repeated.
    origin_keys = []

    prs._omitted_slides = []
    prs._generation_diagnostics = []
    slides_config = list(slides_config)
    champion_layout_counts = champion_page_layout_counts(slides_config)
    for config_index, slide_cfg in enumerate(slides_config):
        entry_start = len(prs.slides)
        relationship_ids = set(prs.part.rels) if isolate_slides else set()
        try:
            template_name = slide_cfg.get('template', 'welcome')
            data = slide_cfg.get('data', {})
            origin_id = slide_cfg.get('_origin_id')

            # The R&T Power Slot is an optional person-list insertion.  Its
            # generic multi-person builder deliberately creates a titled slide
            # for an empty list, which is useful for some configured slides but
            # wrong for an enabled Power Slot with no actual presenters.  Do not
            # manufacture a title-only placeholder; populated Power Slots retain
            # the normal multi-person path below.
            if origin_id == 'slide_66b_power_slot' and template_name == 'multi_person':
                people = data.get('people')
                has_presenter = isinstance(people, list) and any(
                    isinstance(person, dict)
                    and (person.get('name') or person.get('photo') or person.get('role'))
                    for person in people
                )
                if not has_presenter:
                    continue

            data['_is_kronos_chapter'] = is_kronos_chapter

            # K3.3: Recognition club slides and Green Smiley strictly display photos plus
            # names only, sorted A-Z. Never allow company or role text to appear.
            base_origin_id = (origin_id or '').split('__')[0]
            if base_origin_id in {
                'slide_18_silver_club',
                'slide_18b_gold_club',
                'slide_19_vilfredo_club',
                'slide_20_double_diamond_club',
                'slide_20a_triple_diamond_club',
                'slide_20b_four_diamonds_club',
                'slide_21_green_smiley',
            }:
                data['roleDisplayMode'] = 'MEMBER_NAME'
                data['memberFields'] = {'role': False, 'company': False, 'category': False}
                if 'people' in data and isinstance(data['people'], list):
                    for person in data['people']:
                        if isinstance(person, dict):
                            person['role'] = ''
                            person['company'] = ''
                            person['category'] = ''
                            person['subtitle'] = ''

            # Title-case name fields
            for key in NAME_KEYS:
                val = data.get(key)
                if val and isinstance(val, str):
                    data[key] = title_case(val)
            if 'people' in data and isinstance(data['people'], list):
                for person in data['people']:
                    if isinstance(person, dict):
                        for key in NAME_KEYS:
                            val = person.get(key)
                            if val and isinstance(val, str):
                                person[key] = title_case(val)
            if 'rows' in data and isinstance(data['rows'], list):
                for row in data['rows']:
                    if isinstance(row, list):
                        for person in row:
                            if isinstance(person, dict):
                                for key in NAME_KEYS:
                                    val = person.get(key)
                                    if val and isinstance(val, str):
                                        person[key] = title_case(val)
            if '_cards' in data and isinstance(data['_cards'], list):
                for card in data['_cards']:
                    if isinstance(card, dict):
                        for key in NAME_KEYS:
                            val = card.get(key)
                            if val and isinstance(val, str):
                                card[key] = title_case(val)
            resolved_doc = None
            if resolved_layouts and origin_id in resolved_layouts:
                resolved_doc = resolved_layouts[origin_id]
            elif (
                origin_id
                and origin_id in linked_layout_keys
                and isinstance(origin_id, str)
                and resolved_layouts
            ):
                overflow_match = OVERFLOW_KEY_RE.match(origin_id)
                if overflow_match:
                    base_origin = overflow_match.group('base')
                    if base_origin in linked_layout_keys and resolved_layouts.get(base_origin) is not None:
                        resolved_doc = resolved_layouts[base_origin]

            if origin_id in linked_layout_keys and resolved_doc is None:
                raise ValueError("selected linked layout document is missing")
            if resolved_doc:
                for slot in resolved_doc.get("slots", []):
                    if slot.get("kind") == "photo_grid" and isinstance(slot.get("overrideImages"), list):
                        overrides = slot.get("overrideImages", [])
                        if overrides:
                            override_paths = [asset_lookup.get(img_id) if asset_lookup else None for img_id in overrides]
                            if "people" not in data or not isinstance(data["people"], list) or len(data["people"]) == 0:
                                data["people"] = [{"name": "", "photo": p} for p in override_paths if p]
                            else:
                                for idx_p, p_path in enumerate(override_paths):
                                    if p_path and idx_p < len(data["people"]):
                                        if isinstance(data["people"][idx_p], dict):
                                            data["people"][idx_p]["photo"] = p_path

            builder_fn = TEMPLATE_MAP.get(template_name)
            if origin_id in linked_layout_keys and builder_fn is None:
                raise ValueError("unsupported selected layout template")
            if builder_fn:
                before = len(prs.slides)
                linked_rendered = False
                linked_bound = False
                selected_member_legacy_fallback = False
                if origin_id in linked_layout_keys and resolved_doc is not None:
                    from linked_layout import render_linked_template
                    linked_rendered = render_linked_template(
                        prs, template_name, data, resolved_layout=resolved_doc,
                        asset_lookup=asset_lookup,
                    )
                    if not linked_rendered:
                        if template_name in ("weekly_presentation", "referrals_testimonials"):
                            # A partial recovered one-member master must not move
                            # one source field and drop the others.  Keep the
                            # exact source deck until a complete named master is
                            # attached and the direct renderer accepts it.
                            selected_member_legacy_fallback = True
                        elif not (photo_rect_mode() and template_name in _RECT_STANDARD_PERSON_TEMPLATES):
                            from linked_chrome import validate_bound_layout
                            # Structural preflight only. The source producer determines
                            # one-card versus combined grid bindings; composition checks
                            # conditional slots against those objects before mutation.
                            try:
                                validate_bound_layout(template_name, resolved_doc, defer_source_mode=True)
                                linked_bound = True
                            except ValueError as exc:
                                if str(exc) != "linked layout template does not match runtime template":
                                    raise
                                logging.getLogger(__name__).warning(
                                    "Bound layout skipped for %s (%s): keeping the builder's own output",
                                    origin_id, exc,
                                )
                # Weekly member media must paint after its resolved layout chrome
                # so the saved product-media slot stays visible. Reference-chapter
                # and interleaved Power Slot cards retain their existing builders.
                linked_weekly = (
                    template_name == "weekly_presentation"
                    and resolved_doc is not None
                    # New jobs name selected origins explicitly. Older queued
                    # payloads supplied only resolved layouts, so retain their
                    # established selected-Weekly behavior.
                    and (origin_id in linked_layout_keys or not linked_layout_contract_supplied)
                    and not is_kronos_chapter
                    and data.get("__unit") != "power_slot"
                    and not selected_member_legacy_fallback
                )
                if linked_rendered:
                    pass
                elif linked_weekly and not linked_bound:
                    builder_fn(prs, data, resolved_layout=resolved_doc, asset_lookup=asset_lookup)
                elif template_name == 'champions_auto':
                    builder_fn(prs, data, layout_count=champion_layout_counts.get(config_index))
                else:
                    builder_fn(prs, data)
                after = len(prs.slides)
                if linked_bound:
                    from linked_chrome import BoundPlacementUnavailable, apply_selected_bound_layout
                    for slide_index in range(before, after):
                        try:
                            apply_selected_bound_layout(prs.slides[slide_index], resolved_doc,
                                                        asset_lookup, template_key=template_name)
                        except BoundPlacementUnavailable as exc:
                            # The preflight runs before any mutation, so the builder's
                            # own multi-person output stays intact. A member count the
                            # selected master cannot place must not fail the deck.
                            logging.getLogger(__name__).warning(
                                "Bound layout skipped for %s (%s): keeping the builder's own output",
                                origin_id, exc,
                            )

                # A single slides_config entry can yield more than one slide
                # (pagination — e.g. build_multi_person_slide chunking >10
                # people, build_visitor_welcome_slide chunking visitors). Every
                # slide the builder just added shares this entry's origin_id, so
                # the resolved chrome (if any) applies to all of them uniformly.
                if (resolved_doc is not None and not linked_weekly and not linked_rendered
                        and not linked_bound and not selected_member_legacy_fallback):
                    for slide_index in range(before, after):
                        render_chrome(prs.slides[slide_index], resolved_doc, asset_lookup=asset_lookup)

                # Selected member-card grids create fresh text shapes instead
                # of using the source builder's marked captions. Fit after the
                # actual saved controls, and mark for the final theme-font pass.
                if linked_rendered and any(slot.get("kind") == "member_card_grid"
                                           for slot in resolved_doc.get("slots", [])):
                    from template_text import fit_slide_text
                    for slide_index in range(before, after):
                        slide = prs.slides[slide_index]
                        if is_base_layout(chapter_theme):
                            # BASE_LAYOUT will replace title sizes and fonts.
                            # Mark now, measure once those final controls apply.
                            marked = getattr(slide.part, "_k2_template_text_fit_ids", set())
                            marked.update(shape.shape_id for shape in slide.shapes
                                          if shape.has_text_frame or shape.has_table)
                            slide.part._k2_template_text_fit_ids = marked
                        else:
                            fit_slide_text(slide)

                # "N Years In BNI" on member cards. Additive only: a card with
                # no years_in_bni (or a Power Slot / FFF unit) is untouched.
                if template_name in TENURE_TEMPLATES and after > before:
                    add_membership_tenure(prs.slides[before], data, prs.slide_width, prs.slide_height)
                    prs._generation_diagnostics.extend({
                        **diagnostic, 'origin_id': origin_id, 'template': template_name,
                        'slide_index': before, 'member_name': data.get('name'),
                    } for diagnostic in getattr(prs.slides[before], '_membership_tenure_diagnostics', []))

                for _ in range(after - before):
                    origin_keys.append(origin_id)

        except Exception as exc:
            if not isolate_slides:
                raise
            _remove_slides_from(prs, entry_start, relationship_ids)
            del origin_keys[entry_start:]
            origin_id = slide_cfg.get('_origin_id')
            slide_key = OVERFLOW_KEY_RE.sub(r'\g<base>', origin_id) if isinstance(origin_id, str) else 'unknown_slide'
            safe_key = slide_key if re.fullmatch(r'[A-Za-z0-9_-]+', slide_key) else 'unknown_slide'
            template = slide_cfg.get('template')
            safe_template = template if isinstance(template, str) and re.fullmatch(r'[A-Za-z0-9_-]+', template) else 'unknown'
            diagnostic_id = uuid4().hex[:12]
            reason = _omission_reason(exc)
            logging.getLogger(__name__).warning(
                'slide_omitted slide_key=%s template=%s diagnostic_id=%s reason=%s',
                safe_key, safe_template, diagnostic_id, reason,
            )
            prs._omitted_slides.append({
                'slide_key': safe_key, 'origin_id': origin_id if safe_key == slide_key else safe_key,
                'template': safe_template, 'label': _plain_slide_label(slide_cfg.get('label'), safe_key),
                'reason': reason, 'diagnostic_id': diagnostic_id,
            })

    # Stash the per-slide origin list on the Presentation so the caller can
    # read it without re-parsing. Custom attribute — python-pptx ignores it.
    prs._origin_keys = origin_keys

    # BASE_LAYOUT only (no-op otherwise): recolour / re-font the finished deck
    # from the theme palette.
    apply_theme_palette(prs, chapter_theme)
    # BASE_LAYOUT + pageNumber only: very last step, so the palette pass above
    # cannot recolour the numbers.
    add_page_numbers(prs, chapter_theme, asset_lookup)

    if output_path:
        prs.save(output_path)
        return prs
    else:
        buf = io.BytesIO()
        buf._generation_diagnostics = list(prs._generation_diagnostics)
        prs.save(buf)
        buf.seek(0)
        return buf
