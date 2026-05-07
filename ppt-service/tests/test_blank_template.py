"""R6 / M22 — minimal contract tests for the `blank` template.

The fuller suite lives in `test_blank_slide.py` (it predates this MR and
was added when the blank template was introduced as a clone source). The
two cases below are the two the M22 brief explicitly asked for, written
fresh so the file name matches the plan; they overlap with `test_blank_slide`
on purpose so a regression in `build_blank_slide` lights up here too.
"""
import os
import sys

from pptx import Presentation

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_blank import build_blank_slide  # noqa: E402

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def test_build_blank_slide_uses_layout_11_for_chrome():
    """The slide returned by build_blank_slide must be backed by Layout 11
    of the master theme — that's where the baked-in header/footer chrome
    + background image live (see scripts/bake-theme-background.py).

    Earlier prototypes called `_add_bg` to stamp the background as a
    Picture shape on every slide. After 2026-04 the bg got baked into the
    layout and `_add_bg` became a no-op (theme.py:374). The contract that
    matters now is "uses Layout 11"; if a future refactor switches layouts
    by accident the slide will visually break.
    """
    prs = _new_prs()
    before = len(prs.slides)
    slide = build_blank_slide(prs)
    assert len(prs.slides) == before + 1

    expected_layout = prs.slide_layouts[11]
    assert slide.slide_layout is expected_layout, (
        "build_blank_slide must use slide_layouts[11] — that layout owns "
        "the theme background + header/footer chrome."
    )


def test_build_blank_slide_has_no_user_text_in_safe_zone():
    """build_blank_slide must not add any text-bearing shapes of its own.

    Layout 11 itself carries the header/footer chrome as placeholders, so
    we only count NON-placeholder shapes the function added on top. The
    only allowed addition is the bg Picture.
    """
    prs = _new_prs()
    before = len(prs.slides)
    slide = build_blank_slide(prs)
    added_shapes = [s for s in slide.shapes if not s.is_placeholder]
    text_shapes_with_content = [
        s for s in added_shapes
        if s.has_text_frame and s.text_frame.text.strip()
    ]
    assert text_shapes_with_content == [], (
        "Blank slide should not add any text-bearing shapes inside the "
        "safe zone — got: "
        f"{[s.text_frame.text for s in text_shapes_with_content]}"
    )
    # Sanity: at least one slide was actually added.
    assert len(prs.slides) == before + 1
