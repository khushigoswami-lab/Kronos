"""Full-deck presentation generation shared by synchronous and job callers."""
import json
import re
from copy import deepcopy
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Mapping

from meeting_config import MEETING_SLIDES
from slide_templates import build_full_presentation, _plain_slide_label


OVERFLOW_KEY_RE = re.compile(r'^(?P<base>.+)__(?P<idx>\d+)$')
_REPORT_CUTOFF_RE = re.compile(
    r'[0-9]{4}-[0-9]{2}-[0-9]{2}T(?:[01][0-9]|2[0-3]):[0-5][0-9]'
    r'(?::[0-5][0-9](?:\.[0-9]+)?)?(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])'
)


@dataclass(frozen=True)
class GenerationResult:
    slides_count: int
    slide_keys: list[str | None]
    omitted: list[dict] = field(default_factory=list)
    diagnostics: list[dict] = field(default_factory=list)


MEMBERSHIP_TENURE_COLLISION_REASON = 'The membership tenure could not be shown because its area is occupied.'
MEMBERSHIP_TENURE_MISMATCH_REASON = 'The existing membership tenure does not match the current member tenure.'


def _valid_report_cutoff(value: object) -> str | None:
    """Match the public ISO datetime-with-offset contract, retaining its exact text."""
    if not isinstance(value, str) or not _REPORT_CUTOFF_RE.fullmatch(value):
        return None
    try:
        datetime.fromisoformat(value)
    except ValueError:
        return None
    return value


def generation_warnings(result: GenerationResult, report_cutoff: str | None = None) -> list[dict]:
    """Public tagged warnings; raw renderer diagnostics remain private."""
    cutoff = _valid_report_cutoff(report_cutoff)
    warnings = [{
        'code': 'SLIDE_OMITTED', 'slideKey': item['slide_key'],
        'label': item['label'], 'reason': item['reason'],
        **({'cutoffDate': cutoff} if cutoff is not None else {}),
    } for item in result.omitted]
    seen = set()
    for diagnostic in result.diagnostics:
        if diagnostic.get('severity') != 'warning':
            continue
        classification = (diagnostic.get('code'), diagnostic.get('status'))
        if classification == ('membership_tenure_collision', 'blocked'):
            reason = MEMBERSHIP_TENURE_COLLISION_REASON
        elif classification == ('membership_tenure_existing', 'existing_text_mismatch'):
            reason = MEMBERSHIP_TENURE_MISMATCH_REASON
        else:
            continue
        origin = diagnostic.get('origin_id')
        base = OVERFLOW_KEY_RE.sub(r'\g<base>', origin) if isinstance(origin, str) else ''
        key = base if re.fullmatch(r'[A-Za-z0-9_-]+', base) else 'unknown_slide'
        member_name = _plain_slide_label(diagnostic.get('member_name'), '')
        slide_index = diagnostic.get('slide_index')
        # One warning per affected physical member card; repeated diagnostics
        # on that card still collapse. A base Weekly/R&T key covers many people.
        identity = (key, reason, origin if isinstance(origin, str) else None,
                    slide_index if isinstance(slide_index, int) else None, member_name)
        if identity in seen:
            continue
        seen.add(identity)
        label = _plain_slide_label(diagnostic.get('label'), key)
        if member_name:
            label = f'{label}: {member_name}'
        warnings.append({
            'code': 'MEMBERSHIP_TENURE_BLOCKED', 'slideKey': key,
            'label': label, 'reason': reason,
        })
    return warnings


class NoRenderableSlidesError(ValueError):
    """Raised only when payload filtering leaves no slides to render."""


class AllSlidesFailedError(ValueError):
    """Every requested slide failed; an empty deck is not a usable result."""


def _collect_overflow_keys(slide_data, base_id):
    """Return overflow keys for base_id sorted by chunk index ascending."""
    matches = []
    for key in slide_data.keys():
        match = OVERFLOW_KEY_RE.match(key)
        if match and match.group('base') == base_id:
            matches.append((int(match.group('idx')), key))
    matches.sort(key=lambda item: item[0])
    return [key for _, key in matches]


def should_render_slide(slide_id, enabled):
    """Apply the existing strict-enabled and overflow inheritance contract."""
    if not isinstance(enabled, dict) or len(enabled) == 0:
        return True
    if slide_id in enabled:
        return bool(enabled[slide_id])
    match = OVERFLOW_KEY_RE.match(slide_id)
    if match:
        base = match.group('base')
        if base in enabled:
            return bool(enabled[base])
    return False


def _apply_defaults(data, fields):
    for field in fields:
        key = field['key']
        if key not in data or not data[key]:
            default = field.get('default', '')
            if default:
                data[key] = default
        if field.get('type') in ('stat_list', 'person_list', 'slot_list'):
            defaults_list = field.get('defaults')
            if defaults_list and not data.get(key):
                data[key] = list(defaults_list)


def build_slides_config(payload: Mapping[str, Any]) -> list[dict[str, Any]]:
    """Build the ordered render configuration using the legacy route semantics."""
    slide_data = deepcopy(payload.get('slides', {}))
    enabled = payload.get('enabled', {})

    custom_slides = payload.get('custom_slides', [])
    all_slides = deepcopy(MEETING_SLIDES)
    for custom_slide in custom_slides:
        all_slides.append(custom_slide)

    custom_defs = payload.get('custom_slide_defs', []) if isinstance(payload, dict) else []
    available_custom_defs = []
    if isinstance(custom_defs, list):
        for custom_def in custom_defs:
            if not isinstance(custom_def, dict) or not isinstance(custom_def.get('id'), str):
                continue
            available_custom_defs.append({
                'id': custom_def['id'], 'label': custom_def.get('label', custom_def['id']),
                'section': custom_def.get('section', 'Custom'),
                'template': custom_def.get('template') or 'title_only',
                'fields': custom_def.get('fields', []), 'order': custom_def.get('order', 10_000),
            })

    # Linked copies include catalog ids as well as new ids. Preserve the root's
    # exact renderer/field shape; custom_slide_defs deliberately ignores known ids.
    copy_entries = payload.get('slide_copies', [])
    copy_by_id = {entry['id']: entry for entry in copy_entries
                  if isinstance(entry, dict) and isinstance(entry.get('id'), str)} if isinstance(copy_entries, list) else {}
    definitions = {slide['id']: slide for slide in all_slides}
    for custom_def in available_custom_defs:
        definitions.setdefault(custom_def['id'], custom_def)
    resolved_copies = {}
    for copy_id, entry in copy_by_id.items():
        root_id = entry.get('copy_of')
        seen = {copy_id}
        while isinstance(root_id, str) and root_id in copy_by_id and root_id not in seen:
            seen.add(root_id)
            root_id = copy_by_id[root_id].get('copy_of')
        root_def = definitions.get(root_id) if isinstance(root_id, str) and root_id not in seen else None
        if not root_def or root_id in copy_by_id:
            # Invalid links never use stale copy payloads or a catalog fallback.
            all_slides = [slide for slide in all_slides if slide['id'] != copy_id]
            continue
        copy_def = deepcopy(root_def)
        copy_def.update(id=copy_id, label=entry.get('label', root_def.get('label')),
                        section=entry.get('section', root_def.get('section')),
                        order=entry.get('order', root_def.get('order', 10_000)))
        copy_def.pop('recurring_group', None)
        all_slides = [slide for slide in all_slides if slide['id'] != copy_id]
        all_slides.append(copy_def)
        resolved_copies[copy_id] = root_id

    # Process slide_copies BEFORE the known-id custom definition filter. Built-in
    # copies retain their root's renderer, and custom copies can use custom roots.
    known_ids = {slide['id'] for slide in all_slides} | set(copy_by_id)
    for custom_def in available_custom_defs:
        if custom_def['id'] not in known_ids:
            all_slides.append(custom_def)
            known_ids.add(custom_def['id'])

    slide_order = payload.get('slide_order', []) if isinstance(payload, dict) else []
    if isinstance(slide_order, list) and slide_order:
        order_index = {slide_id: index for index, slide_id in enumerate(slide_order)}
        all_slides.sort(
            key=lambda slide: (
                order_index.get(slide['id'], 10_000 + slide.get('order', 999))
            )
        )
    else:
        all_slides.sort(key=lambda slide: slide.get('order', 999))

    recurring_groups = {}
    for slide_def in all_slides:
        group = slide_def.get('recurring_group')
        if group:
            if group not in recurring_groups:
                recurring_groups[group] = []
            recurring_groups[group].append(slide_def['id'])

    for slide_ids in recurring_groups.values():
        source_data = None
        for slide_id in slide_ids:
            data = slide_data.get(slide_id, {})
            if not isinstance(data, dict):
                continue
            if data and any(value for key, value in data.items() if key not in ('title',)):
                source_data = data
                break
        if source_data:
            for slide_id in slide_ids:
                existing = slide_data.get(slide_id, {})
                if not isinstance(existing, dict):
                    slide_data[slide_id] = dict(source_data)
                elif not any(value for key, value in existing.items() if key not in ('title',)):
                    slide_data[slide_id] = dict(source_data)

    # Recurring originals may acquire their legacy source above. Resolve copies
    # afterwards so disabled roots still feed enabled repeats with current data.
    for copy_id, root_id in resolved_copies.items():
        for key in [copy_id] + _collect_overflow_keys(slide_data, copy_id):
            slide_data.pop(key, None)
        slide_data[copy_id] = deepcopy(slide_data.get(root_id, {}))
        for key in _collect_overflow_keys(slide_data, root_id):
            slide_data[copy_id + key[len(root_id):]] = deepcopy(slide_data[key])

    slides_config = []
    for slide_def in all_slides:
        slide_id = slide_def['id']
        if not should_render_slide(slide_id, enabled):
            continue

        default_template = slide_def.get('template')
        rendered_ids = [slide_id] + _collect_overflow_keys(slide_data, slide_id)
        for render_id in rendered_ids:
            data = slide_data.get(render_id, {})
            if not isinstance(data, dict):
                data = {}

            template = data.get('_template_key') or default_template
            if not template:
                continue

            if '_cards' in data:
                cards = data['_cards']
                person_field = next(
                    (
                        field for field in slide_def.get('fields', [])
                        if field.get('type') in ('person_list', 'committee_rows')
                    ),
                    None,
                )

                if person_field:
                    person_key = person_field['key']
                    if len(cards) == 1:
                        card = dict(cards[0])
                        if isinstance(card.get(person_key), str):
                            try:
                                card[person_key] = json.loads(card[person_key])
                            except (json.JSONDecodeError, TypeError):
                                card[person_key] = []
                    else:
                        people = []
                        for card_data in cards:
                            person = {}
                            for person_field_key in (
                                person_field.get('person_fields') or ['name', 'photo']
                            ):
                                if card_data.get(person_field_key):
                                    person[person_field_key] = card_data[person_field_key]
                            if person_field.get('type') == 'person_list':
                                for crop_key in ('photo_crop_x', 'photo_crop_y', 'photo_crop_zoom'):
                                    if crop_key in card_data:
                                        person[crop_key] = card_data[crop_key]
                            if person.get('name'):
                                people.append(person)
                        card = {person_key: people}

                    _apply_defaults(card, slide_def.get('fields', []))
                    slides_config.append({
                        'template': template,
                        'data': card,
                        '_origin_id': render_id,
                    })
                else:
                    for card_data in cards:
                        card = dict(card_data)
                        _apply_defaults(card, slide_def.get('fields', []))
                        slides_config.append({
                            'template': template,
                            'data': card,
                            '_origin_id': render_id,
                        })
                continue

            _apply_defaults(data, slide_def.get('fields', []))
            if template == 'ethics' and 'items' in data and isinstance(data['items'], str):
                data['items'] = [
                    line.strip() for line in data['items'].split('\n') if line.strip()
                ]
            slides_config.append({
                'template': template,
                'data': data,
                '_origin_id': render_id,
            })

    return slides_config


def generate_full_deck(payload: Mapping[str, Any], output_path: str) -> GenerationResult:
    """Render a full deck at the caller-selected path."""
    slides_config = build_slides_config(payload)
    if not slides_config:
        raise NoRenderableSlidesError('No slides to generate')
    labels = {slide['id']: slide.get('label', slide['id']) for slide in MEETING_SLIDES}
    for definition in payload.get('custom_slide_defs', []) + payload.get('custom_slides', []) + payload.get('slide_copies', []):
        if isinstance(definition, dict) and isinstance(definition.get('id'), str):
            labels[definition['id']] = definition.get('label', definition['id'])
    if isinstance(payload.get('slide_labels'), dict):
        labels.update(payload['slide_labels'])
    for config in slides_config:
        origin = config.get('_origin_id')
        key = OVERFLOW_KEY_RE.sub(r'\g<base>', origin) if isinstance(origin, str) else origin
        config['label'] = labels.get(key, labels.get(origin, key))
    kwargs = {'isolate_slides': True}
    if 'chapter_id' in payload:
        kwargs['chapter_id'] = payload['chapter_id']
    if 'kronos_chapter_id' in payload:
        kwargs['kronos_chapter_id'] = payload['kronos_chapter_id']
    if 'resolved_layouts' in payload:
        kwargs['resolved_layouts'] = payload['resolved_layouts']
    if 'asset_lookup' in payload:
        kwargs['asset_lookup'] = payload['asset_lookup']
    if 'linked_layout_keys' in payload:
        kwargs['linked_layout_keys'] = payload['linked_layout_keys']
    if 'chapter_theme' in payload:
        kwargs['chapter_theme'] = payload['chapter_theme']
    presentation = build_full_presentation(slides_config, output_path, **kwargs)
    omitted = list(getattr(presentation, '_omitted_slides', []))
    if not presentation.slides and omitted:
        raise AllSlidesFailedError('All slides failed to generate')
    slide_keys = [
        OVERFLOW_KEY_RE.sub(r'\g<base>', key) if isinstance(key, str) else key
        for key in list(getattr(presentation, '_origin_keys', []))
    ]
    labels_by_origin = {config.get('_origin_id'): config.get('label') for config in slides_config}
    # An origin can expand to many member cards; keep each renderer-bound name.
    diagnostics = [{**diagnostic, 'label': labels_by_origin.get(diagnostic.get('origin_id'))}
                   for diagnostic in getattr(presentation, '_generation_diagnostics', [])]
    return GenerationResult(len(presentation.slides), slide_keys, omitted, diagnostics)
