"""Silver Sponsors video-sequence slide templates.

The Node generator expands the ``sponsor_video_sequence`` mapping into a flat
list of per-sponsor "units" — each unit is its own slide. Two unit shapes are
emitted; this module dispatches on the ``__unit`` discriminator:

    {"__unit": "name",  "name": ..., "company": ..., "category": ..., "photo": ...}
    {"__unit": "video", "video_path": ...}

Name cards reuse the single-person layout with the title bar suppressed so the
sponsor photo + company/category stack fills the canvas. Video units render
full-bleed (0, 0, SLIDE_W, SLIDE_H) with no title, no border, no chrome — the
movie is the whole slide.
"""
from templates_person import build_single_person_slide
from theme import SLIDE_W, SLIDE_H, _add_video_with_black_bg


def build_sponsor_name_card_slide(prs, data=None):
    """Sponsor name card — thin wrapper over ``build_single_person_slide``.

    Forwards ``name``, ``company``, ``category``, ``photo``. Forces an empty
    ``title`` so the top title bar is omitted (sponsors don't get the red
    "Announcement"-style banner). An explicit ``title`` in the input is
    respected so admins can override if they choose.

    No role/subtitle is emitted — sponsor cards intentionally lack the role
    line that presenter cards carry.
    """
    data = data or {}
    forwarded = {
        'title': data.get('title', ''),
        'name': data.get('name', ''),
        'company': data.get('company', ''),
        'category': data.get('category', ''),
        'photo': data.get('photo', ''),
    }
    return build_single_person_slide(prs, forwarded)


def build_sponsor_video_slide(prs, data=None):
    """Full-bleed sponsor video slide.

    Covers the entire 13.333" x 7.5" canvas with no title, no border, no
    theme background chrome. Uses layout index 11 for consistency with the
    rest of the deck's slide master, then overlays a full-canvas black
    rectangle + embedded movie on top, which visually occludes any layout
    shapes beneath.

    Missing ``video_path`` (empty string or non-existent file) is tolerated —
    ``_add_video_with_black_bg`` renders the black background rectangle as a
    placeholder so the sequence remains navigable even if a sponsor hasn't
    uploaded a video yet.
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    # Deliberately skip _add_bg / _add_title — the video is full-bleed and
    # must be the only visible content.
    video_path = data.get('video_path', '')
    _add_video_with_black_bg(
        slide,
        video_path,
        left=0,
        top=0,
        width=SLIDE_W,
        height=SLIDE_H,
        autoplay=True,
    )
    return slide


from template_text import fit_template_builder_text


@fit_template_builder_text
def build_sponsor_unit(prs, data=None):
    """Dispatcher for one sponsor_video_sequence unit.

    Reads ``data["__unit"]`` and delegates to the appropriate builder.
    When ``__unit`` is absent the slide is enabled in the DB but the role
    has no members assigned yet — skip silently rather than crashing.
    Raises ``ValueError`` only for unrecognised discriminator values.
    """
    if not data or not isinstance(data, dict):
        raise ValueError(
            'build_sponsor_unit requires a dict with a __unit discriminator'
        )
    unit = data.get('__unit')
    if unit is None:
        # Role is enabled but no members are assigned — nothing to render.
        import logging
        logging.getLogger(__name__).warning(
            'build_sponsor_unit: __unit missing — role has no members assigned; skipping slide'
        )
        return None
    if unit == 'name':
        return build_sponsor_name_card_slide(prs, data)
    if unit == 'video':
        return build_sponsor_video_slide(prs, data)
    raise ValueError(
        f'build_sponsor_unit: unknown __unit value {unit!r}; '
        'expected "name" or "video"'
    )
