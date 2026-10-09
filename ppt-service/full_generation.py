"""Full-deck presentation generation shared by synchronous and job callers."""
import json
import re
from dataclasses import dataclass, field
from typing import Any, Mapping

from meeting_config import MEETING_SLIDES
from slide_templates import build_full_presentation


OVERFLOW_KEY_RE = re.compile(r'^(?P<base>.+)__(?P<idx>\d+)$')


@dataclass(frozen=True)
class GenerationResult:
    slides_count: int
    slide_keys: list[str | None]
    omitted: list[dict] = field(default_factory=list)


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
    slide_data = payload.get('slides', {})
    enabled = payload.get('enabled', {})

    custom_slides = payload.get('custom_slides', [])
    all_slides = list(MEETING_SLIDES)
    for custom_slide in custom_slides:
        all_slides.append(custom_slide)

    custom_defs = payload.get('custom_slide_defs', []) if isinstance(payload, dict) else []
    if isinstance(custom_defs, list):
        known_ids = {slide['id'] for slide in all_slides}
        for custom_def in custom_defs:
            if not isinstance(custom_def, dict):
                continue
            custom_id = custom_def.get('id')
            if not custom_id or custom_id in known_ids:
                continue
            all_slides.append({
                'id': custom_id,
                'label': custom_def.get('label', custom_id),
                'section': custom_def.get('section', 'Custom'),
                'template': custom_def.get('template') or 'title_only',
                'fields': custom_def.get('fields', []),
                'order': 10_000,
            })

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
    for definition in payload.get('custom_slide_defs', []) + payload.get('custom_slides', []):
        if isinstance(definition, dict) and isinstance(definition.get('id'), str):
            labels[definition['id']] = definition.get('label', definition['id'])
    if isinstance(payload.get('slide_labels'), dict):
        labels.update(payload['slide_labels'])
    for config in slides_config:
        origin = config.get('_origin_id')
        key = OVERFLOW_KEY_RE.sub(r'\g<base>', origin) if isinstance(origin, str) else origin
        config['label'] = labels.get(key, key)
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
    return GenerationResult(len(presentation.slides), slide_keys, omitted)
