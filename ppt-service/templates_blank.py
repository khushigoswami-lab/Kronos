"""Blank slide template — Round 10 / M31.

A flexible, optional-content blank slide. Backwards-compatible with the
M22 baseline (`build_blank_slide(prs)` and `build_blank_slide(prs, {})`
emit theme chrome only) and adds two optional fields driven by the
"Blank + center text" Add Slide option:

- `title`: rendered at the top in 40pt RED (matches the chrome of other
  themed templates like build_video_slide / build_text_content_slide).
- `body_text`: rendered centered (vertically + horizontally) in 24pt
  dark gray, auto-fit downwards via `theme.fit_font_size` so long copy
  remains readable without truncation.

Either field may be empty (or missing) without suppressing the other.
The slide is added to layout 11 — same layout used by all themed
templates so the Kronos chrome bands appear correctly.
"""
from pptx.util import Inches, Pt
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN

from theme import (
    RED, DARK_GRAY,
    SLIDE_W, SLIDE_H,
    SAFE_TOP, SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_W, SAFE_H,
    _add_title, fit_font_size,
)


from template_text import fit_template_builder_text


@fit_template_builder_text
def build_blank_slide(prs, data=None):
    """Render a blank canvas, optionally with a title and/or body text.

    data keys (all optional):
        title (str): centered title at the top, 40pt RED.
        body_text (str): centered body, 24pt dark gray, auto-fit.
    """
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    if data is None:
        return slide

    title = data.get("title") or ""
    body_text = data.get("body_text") or ""

    if title.strip():
        # Match build_video_slide / build_text_content_slide title placement
        # (top=0.15", 40pt RED). _add_title takes a top value in inches.
        _add_title(slide, title, font_size=40, color=RED, top=0.15)

    if body_text.strip():
        # Body box: roughly the slide vertical centre, full safe width with
        # 1" breathing room on either side. With MSO_ANCHOR.MIDDLE and
        # word_wrap=True, the text always sits at the slide vertical centre
        # (the body box is itself vertically centered on the slide).
        body_height = Inches(3.5)
        body_top = (SLIDE_H - body_height) / 2  # 2.0"
        # Defensive: never overlap the title baseline when both are present.
        if title.strip():
            title_clearance_min = SAFE_TOP + Inches(0.4)
            if body_top < title_clearance_min:
                body_top = title_clearance_min
        body_margin = Inches(1.0)
        body_left = SAFE_LEFT + body_margin
        body_width = SAFE_W - 2 * body_margin

        txBox = slide.shapes.add_textbox(
            left=int(body_left), top=int(body_top),
            width=int(body_width), height=int(body_height),
        )
        tf = txBox.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        tf.margin_left = Inches(0.1)
        tf.margin_right = Inches(0.1)
        tf.margin_top = Inches(0.05)
        tf.margin_bottom = Inches(0.05)

        # Auto-fit: 24pt cap → 14pt floor based on length. fit_font_size
        # returns a Pt (already typed), so callers can assign directly.
        font_size = fit_font_size(
            body_text,
            max_pt=24,
            thresholds=[
                (60, 24),
                (140, 22),
                (240, 20),
                (380, 18),
                (560, 16),
                (10_000, 14),
            ],
        )

        lines = body_text.split("\n")
        for idx, line in enumerate(lines):
            if idx == 0:
                p = tf.paragraphs[0]
            else:
                p = tf.add_paragraph()
            p.text = line
            p.alignment = PP_ALIGN.CENTER
            for run in p.runs:
                run.font.size = font_size
                run.font.color.rgb = DARK_GRAY

    return slide
