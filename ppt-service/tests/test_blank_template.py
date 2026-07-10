"""R6 / M22 — minimal contract tests for the `blank` template.

The fuller suite lives in `test_blank_slide.py` (it predates this MR and
was added when the blank template was introduced as a clone source). The
two cases below are the two the M22 brief explicitly asked for, written
fresh so the file name matches the plan; they overlap with `test_blank_slide`
on purpose so a regression in `build_blank_slide` lights up here too.

MR-E (2026-07-10, chapter branding) update: chrome is no longer baked into
"blank" via a fixed Layout 11 identity check. Since `render_chrome()` is now
wired centrally in `build_full_presentation()` (not inside `build_blank_slide`
itself), and non-Kronos chapters open the chrome-free `blank_theme.pptx`,
"blank" means *zero* chrome — no picture/background shapes at all — unless a
chapter's resolved layout document actually supplies one. The old assertion
("uses slide_layouts[11], which owns Kronos's baked chrome") only ever held
for Kronos and is no longer the right contract for every other chapter, so
it's rewritten below rather than left alongside the new coverage.
"""
import os
import sys

from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_blank import build_blank_slide  # noqa: E402
from slide_templates import build_full_presentation  # noqa: E402

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)

KRONOS_ID = "kronos-chapter-id"
OTHER_ID = "some-other-chapter-id"


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def test_build_blank_slide_uses_layout_11():
    """The slide returned by build_blank_slide must be backed by Layout 11
    of whatever theme `prs` was opened against — every template builder
    shares this layout index (see slide_templates.py's TEMPLATE_MAP).
    """
    prs = _new_prs()
    before = len(prs.slides)
    slide = build_blank_slide(prs)
    assert len(prs.slides) == before + 1

    expected_layout = prs.slide_layouts[11]
    assert slide.slide_layout is expected_layout, (
        "build_blank_slide must use slide_layouts[11] — every slide "
        "template builder shares this layout."
    )


def test_blank_slide_has_no_chrome_for_a_non_kronos_chapter_with_no_layout():
    """A brand-new (non-Kronos) chapter with no applied layout gets a true
    blank slide: `build_full_presentation` opens `blank_theme.pptx` (via
    `resolve_theme_path`) and, with an empty `resolved_layouts`, never
    calls `render_chrome()` — so no picture/background shape is added.
    """
    buf = build_full_presentation(
        [{"template": "blank", "data": {}, "_origin_id": "slide_blank"}],
        chapter_id=OTHER_ID,
        kronos_chapter_id=KRONOS_ID,
        resolved_layouts={},
    )
    buf.seek(0)
    prs = Presentation(buf)
    slide = prs.slides[0]
    picture_shapes = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE]
    assert picture_shapes == [], (
        "A non-Kronos chapter with no active layout must render a truly "
        f"blank slide — found picture shapes: {picture_shapes}"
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
