"""
C18 — Power Slot slide template.
Renders a single interleaved media card (video / image / pptx) between
weekly_presentation slides.

All three types share:
  - Theme background (baked into the layout for Kronos; centrally applied
    via render_chrome() in build_full_presentation() for other chapters)
  - Header: title caption just below top edge (RED, Calibri, 36pt)
  - Footer: "Next Presenter" line at the bottom (NEXT_GRAY, 20pt)

Media zone: approx left=0.5", top=1.35", width=12.33", height=5.0"
(same inset region used by the titled-video template in templates_content.py)
"""
import os

from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

from theme import (
    RED, DARK_RED, BLACK, WHITE, GRAY, DARK_GRAY, NEXT_GRAY,
    SLIDE_W, SLIDE_H,
    _add_title, _add_label,
    _add_video_with_black_bg,
    fit_font_size,
)

# ── Content area constants ────────────────────────────────────────────────────
# Mirrors the titled-video inset from templates_content.py:
#   vid_left=2.0", vid_top=1.35", vid_w=9.333", vid_h=5.0"
# For power slots we use a wider zone that fills the content area:
_MEDIA_LEFT = Inches(0.5)
_MEDIA_TOP = Inches(1.35)
_MEDIA_W = Inches(12.33)
_MEDIA_H = Inches(4.9)

# Footer "Next Presenter" line position
_NEXT_TOP = Inches(6.45)
_NEXT_H = Inches(0.75)


def _add_next_presenter_line(slide, next_pres: str):
    """Add the 'Next Presenter – NAME' line at the bottom of the slide."""
    if not next_pres:
        return
    full_next = f"Next Presenter – {next_pres}"
    box = slide.shapes.add_textbox(
        left=int(Inches(0.5)),
        top=int(_NEXT_TOP),
        width=int(SLIDE_W - Inches(1.0)),
        height=int(_NEXT_H),
    )
    tf = box.text_frame
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.text = full_next
    p.font.size = fit_font_size(
        full_next, 20,
        [(30, 20), (40, 18), (55, 17), (70, 16), (90, 15), (120, 14)],
    )
    p.font.color.rgb = NEXT_GRAY
    p.font.bold = False
    p.font.name = "Calibri"
    p.alignment = PP_ALIGN.LEFT


def build_power_slot_slide(prs, data=None):
    """
    Build a Power Slot slide for one media item (video / image / pptx).

    Per-item interleave shape (templates_weekly.py:174):
        __unit (str): must be "power_slot"
        title (str): caption shown in the header area
        media_path (str): absolute path to the media file
        media_type (str): "video" | "image" | "pptx"
        next_presenter (str): name shown in the footer line

    Catalog standalone-dispatch shape (slide_46a_power_slots.config):
        power_slots (list): array of {order, title, media_path, media_type}.

    Round 7 M26 — defense-in-depth null guard. The slide's items are normally
    consumed by the weekly_presentation interleave (Round 4 M8); standalone
    catalog dispatch with empty data would otherwise emit a blank slide. This
    guard is the structural fix for the Round 6 C34 'blank slide between Did
    We Skip and Visitor Introductions' bug, replacing M21's enabled-dict skip
    in bundle + auto-generate paths (which had the side effect of breaking
    media embedding — Round 7 C41).

    Returns:
        None when called with empty data, OR with a 'power_slots' array key
        whose array is empty (catalog dispatch with no slots configured).
        Otherwise returns the rendered Slide object.
    """
    data = data or {}
    # Catalog standalone shape carries 'power_slots' (an array). Empty array →
    # nothing to render → skip. Non-empty array falls through to the existing
    # standalone-render logic.
    if "power_slots" in data:
        if not data.get("power_slots"):
            return None
    # Per-item interleave shape carries flat media keys. With NEITHER a
    # 'power_slots' array NOR any media metadata, there's nothing to render —
    # return None so app.py's None-skip kicks in instead of emitting a blank.
    elif not data.get("media_path") and not data.get("media_type"):
        return None
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = (data.get("title") or "Power Slot").strip()
    media_path = data.get("media_path") or ""
    media_type = (data.get("media_type") or "video").lower()
    next_pres = data.get("next_presenter") or ""

    # Header title
    _add_title(slide, title, font_size=36, color=RED, top=0.2)

    # ── Media zone dispatch ───────────────────────────────────────────────────

    if media_type == "image":
        _build_image_zone(slide, media_path)

    elif media_type == "video":
        _build_video_zone(slide, media_path)

    else:
        # pptx — "Start Presentation" hyperlink button (external_pptx pattern)
        _build_pptx_zone(slide, media_path)

    # Footer next-presenter line
    _add_next_presenter_line(slide, next_pres)

    return slide


# ── Zone builders ─────────────────────────────────────────────────────────────

def _build_image_zone(slide, image_path: str):
    """Center an image in the content area. Falls back to a grey placeholder."""
    if image_path and os.path.exists(image_path):
        # Add picture and let python-pptx clip/fit naturally within the zone.
        slide.shapes.add_picture(
            image_path,
            left=int(_MEDIA_LEFT),
            top=int(_MEDIA_TOP),
            width=int(_MEDIA_W),
            height=int(_MEDIA_H),
        )
    else:
        # Placeholder rectangle when no image is uploaded
        ph = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=int(_MEDIA_LEFT), top=int(_MEDIA_TOP),
            width=int(_MEDIA_W), height=int(_MEDIA_H),
        )
        ph.fill.solid()
        ph.fill.fore_color.rgb = RGBColor(0x33, 0x33, 0x33)
        ph.line.fill.background()
        _add_label(
            slide, "No image uploaded",
            left=_MEDIA_LEFT, top=_MEDIA_TOP + (_MEDIA_H - Inches(0.5)) / 2,
            width=_MEDIA_W, font_size=20, color=GRAY, bold=False,
        )


def _build_video_zone(slide, video_path: str):
    """Embed a centered video in the content area with autoplay."""
    _add_video_with_black_bg(
        slide, video_path,
        left=_MEDIA_LEFT, top=_MEDIA_TOP,
        width=_MEDIA_W, height=_MEDIA_H,
        autoplay=True,
    )


def _build_pptx_zone(slide, pptx_path: str):
    """Render a 'Start Presentation' hyperlink button, mirroring external_pptx."""
    from theme import _add_pptx_hyperlink

    pptx_rel_target = ""
    if pptx_path:
        pptx_rel_target = f"./presentations/{os.path.basename(pptx_path)}"

    btn_w = Inches(8.0)
    btn_h = Inches(3.0)
    btn_left = int((SLIDE_W - btn_w) / 2)
    btn_top = int(_MEDIA_TOP + (_MEDIA_H - btn_h) / 2)

    btn = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        left=btn_left, top=btn_top,
        width=int(btn_w), height=int(btn_h),
    )
    btn.fill.solid()
    if pptx_rel_target:
        btn.fill.fore_color.rgb = RED
        btn_label = "▶  Start Presentation"
    else:
        btn.fill.fore_color.rgb = GRAY
        btn_label = "No presentation uploaded"
    btn.line.fill.background()

    tf = btn.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.text = btn_label
    p.font.size = Pt(40)
    p.font.bold = True
    p.font.color.rgb = WHITE
    p.alignment = PP_ALIGN.CENTER

    if pptx_rel_target:
        _add_pptx_hyperlink(btn, pptx_rel_target)

    _add_label(
        slide,
        "Click to play in slideshow mode",
        left=Inches(0.5),
        top=btn_top + btn_h + Inches(0.2),
        width=SLIDE_W - Inches(1.0),
        font_size=14, color=GRAY, bold=False,
    )
