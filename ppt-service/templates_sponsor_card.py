"""Sponsor card slide template — bottom-weighted layout for individual role slides.

Reuses the bottom-weighted layout block from templates_person.py:
  - Photo LEFT at (0.63", 1.32"), size 3.62" x 4.87"
  - Subtitle (configurable text) in BLACK bold at (4.79", 2.85")
  - Red accent rectangle at (4.90", 4.50"), size 0.84" x 0.05"
  - Member name in RED bold at (4.79", 4.62")
  - Slide title at top via _add_title helper (matches other templates)

Used by:
  - President Announcement slides (C22) — displayMode=ROLE_TITLE → subtitle="President"
  - Vice President (C23)              — displayMode=ROLE_TITLE → subtitle="Vice President"
  - Leadership Team (C24)             — displayMode=ROLE_TITLE → subtitle=role name
  - Networking Education (C24)        — displayMode=ROLE_TITLE → subtitle=role name
  - Title Sponsor (C22)               — displayMode=COMPANY_INFO → subtitle=company name

data keys:
    title    (str): slide title rendered at top (RED centered)
    name     (str): member name — RED bold at bottom-right
    photo    (str): absolute path to member photo (may be None or empty)
    subtitle (str): configurable text — BLACK bold at top-right (may be empty)
    photo_crop_x, photo_crop_y, photo_crop_zoom: optional crop coords
"""

from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.enum.text import MSO_AUTO_SIZE
from pptx.enum.shapes import MSO_SHAPE

from theme import (
    RED, BLACK, SLIDE_W,
    _add_rounded_photo, _add_title, photo_rect_mode,
)
from linked_bindings import register_shape
from standard_people import render_standard_people_slide, render_explicit_member_captions


from template_text import fit_template_builder_text


@fit_template_builder_text
def build_sponsor_card_slide(prs, data=None):
    """
    Build a single sponsor-card slide using the bottom-weighted layout.

    data = {
        "title": str,              # slide title at top (RED centered)
        "name": str,               # member name — RED bold at bottom-right
        "photo": str | None,       # absolute path to photo file (may be empty/None)
        "subtitle": str,           # configurable text — BLACK bold at top-right (may be empty)
        "photo_crop_x": float,     # optional
        "photo_crop_y": float,     # optional
        "photo_crop_zoom": float,  # optional
    }
    """
    data = data or {}

    if photo_rect_mode():
        subtitle = (data.get('subtitle', '') or '').strip()
        return render_standard_people_slide(
            prs, title=(data.get('title', '') or '').strip(),
            people=[{
                'name': data.get('name', ''), 'detail': subtitle,
                'photo': data.get('photo', ''), 'photo_crop_x': data.get('photo_crop_x'),
                'photo_crop_y': data.get('photo_crop_y'), 'photo_crop_zoom': data.get('photo_crop_zoom'),
                **({key: data.get(key, '') for key in ('role', 'category', 'company')} if data.get('memberFields') is not None else {}),
            }],
            detail_fields=['detail'] if subtitle else [],
            title_color=RED, title_font_size=40, title_top=0.35,
            bindings={'title': 'title', 'photo': 'photo', 'name': 'name', 'detail': 'subtitle'},
            member_fields=data.get('memberFields'),
        )

    slide = prs.slides.add_slide(prs.slide_layouts[11])

    # ── Slide title ───────────────────────────────────────────────────
    title = (data.get('title', '') or '').strip()
    if title:
        register_shape(slide, 'title', _add_title(slide, title, font_size=40, color=RED, top=0.35))

    # ── Photo LEFT at (0.63", 1.32"), size 3.62" x 4.87" ─────────────
    photo_path = data.get('photo', '') or ''
    register_shape(slide, 'photo', _add_rounded_photo(
        slide, photo_path,
        left=Inches(0.63), top=Inches(1.32),
        width=Inches(3.62), height=Inches(4.87),
        crop_x=data.get('photo_crop_x'),
        crop_y=data.get('photo_crop_y'),
        crop_zoom=data.get('photo_crop_zoom'),
    ))

    # ── Subtitle textbox — BLACK bold at (4.79", 2.85") ──────────────
    if data.get('memberFields') is not None:
        render_explicit_member_captions(
            slide, data, data['memberFields'],
            {'x': 4.79, 'y': 2.85, 'w': 7.5, 'h': 2.85},
            bindings={'detail': 'subtitle'},
        )
        return slide

    subtitle = (data.get('subtitle', '') or '').strip()
    if subtitle:
        subtitle_box = slide.shapes.add_textbox(
            left=int(Inches(4.79)), top=int(Inches(2.85)),
            width=int(Inches(7.5)), height=int(Inches(1.2)),
        )
        tf = subtitle_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = subtitle
        p.font.size = Pt(32)
        p.font.color.rgb = BLACK
        p.font.bold = True
        p.alignment = PP_ALIGN.LEFT
        register_shape(slide, 'subtitle', subtitle_box)

        # ── Red accent rectangle at (4.90", 4.50"), 0.84" x 0.05" ───
        accent = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=int(Inches(4.90)), top=int(Inches(4.50)),
            width=int(Inches(0.84)), height=int(Inches(0.05)),
        )
        accent.fill.solid()
        accent.fill.fore_color.rgb = RED
        accent.line.fill.background()

    # ── Member name — RED bold at (4.79", 4.62") ─────────────────────
    name = (data.get('name', '') or '').strip()
    if name:
        name_box = slide.shapes.add_textbox(
            left=int(Inches(4.79)), top=int(Inches(4.62)),
            width=int(Inches(7.5)), height=int(Inches(0.60)),
        )
        tf = name_box.text_frame
        tf.word_wrap = True
        tf.auto_size = MSO_AUTO_SIZE.NONE
        p = tf.paragraphs[0]
        p.text = name
        p.font.size = Pt(28)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.LEFT
        register_shape(slide, 'name', name_box)

    return slide
