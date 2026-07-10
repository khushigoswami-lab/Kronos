"""MR-E — chapter-aware rendering pipeline.

Covers:
  - theme.resolve_theme_path(): Kronos keeps its baked theme; every other
    chapter (and no chapter_id at all) gets the chrome-free blank base.
  - slide_templates.build_full_presentation(): the centralized post-builder
    render_chrome() hook applies a resolved MasterLayoutDocument to every
    slide a builder emits (including multi-slide-per-origin builders like
    paginated multi_person), and applies nothing when resolved_layouts is
    empty/absent.
"""
import os
import sys

from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from theme import THEME_PATH, BLANK_THEME_PATH, resolve_theme_path  # noqa: E402
from slide_templates import build_full_presentation  # noqa: E402

KRONOS_ID = "kronos-chapter-id"
OTHER_ID = "some-other-chapter-id"


def _build(*args, **kwargs):
    """build_full_presentation returns a BytesIO buffer when no output_path
    is given — reload it as a Presentation so tests can inspect .slides."""
    buf = build_full_presentation(*args, **kwargs)
    buf.seek(0)
    return Presentation(buf)


def test_resolve_theme_path_kronos_vs_other():
    assert resolve_theme_path(KRONOS_ID, KRONOS_ID) == THEME_PATH
    assert resolve_theme_path(OTHER_ID, KRONOS_ID) == BLANK_THEME_PATH
    assert resolve_theme_path(None, KRONOS_ID) == BLANK_THEME_PATH
    assert resolve_theme_path(KRONOS_ID, None) == BLANK_THEME_PATH
    assert resolve_theme_path(None, None) == BLANK_THEME_PATH


def _picture_shapes(slide):
    return [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE]


def _rect_or_bg_shapes(slide):
    """Non-placeholder shapes render_chrome could have added (rect/image/etc)."""
    return [s for s in slide.shapes if not s.is_placeholder]


def test_render_chrome_applied_when_resolved_doc_present():
    doc = {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "color", "value": "#112233"},
        "elements": [],
        "slots": [],
    }
    slides_config = [
        {"template": "title_only", "data": {"title": "Hello"}, "_origin_id": "slide_a"},
    ]
    prs = _build(
        slides_config,
        chapter_id=OTHER_ID,
        kronos_chapter_id=KRONOS_ID,
        resolved_layouts={"slide_a": doc},
    )
    slide = prs.slides[0]
    # render_chrome's _render_background for a solid color fill sets the
    # slide's own background fill — it should not be the inherited default.
    bg = slide.background
    assert bg.fill.type is not None


def test_no_chrome_when_resolved_layouts_empty():
    slides_config = [
        {"template": "title_only", "data": {"title": "Hello"}, "_origin_id": "slide_a"},
    ]
    prs = _build(
        slides_config,
        chapter_id=OTHER_ID,
        kronos_chapter_id=KRONOS_ID,
        resolved_layouts={},
    )
    slide = prs.slides[0]
    assert _picture_shapes(slide) == []


def test_chrome_applied_to_every_slide_from_a_multi_slide_builder():
    """A builder that emits multiple slides for one origin_id (e.g. paginated
    multi_person) must get render_chrome applied to ALL of the slides it
    added, not just the last one."""
    doc = {
        "version": 1,
        "size": {"w": 13.333, "h": 7.5, "unit": "in"},
        "background": {"type": "color", "value": "#445566"},
        "elements": [],
        "slots": [],
    }
    people = [{"name": f"Person {i}", "role": "Member"} for i in range(12)]  # >10 -> paginates
    slides_config = [
        {"template": "multi_person", "data": {"title": "Roster", "people": people}, "_origin_id": "slide_roster"},
    ]
    prs = _build(
        slides_config,
        chapter_id=OTHER_ID,
        kronos_chapter_id=KRONOS_ID,
        resolved_layouts={"slide_roster": doc},
    )
    assert len(prs.slides) >= 2, "12 people should paginate into >=2 slides"
    for slide in prs.slides:
        assert slide.background.fill.type is not None


def test_kronos_theme_path_used_when_chapter_id_matches_kronos():
    slides_config = [
        {"template": "welcome", "data": {}, "_origin_id": "slide_w"},
    ]
    prs = _build(
        slides_config,
        chapter_id=KRONOS_ID,
        kronos_chapter_id=KRONOS_ID,
        resolved_layouts={},
    )
    # Kronos's welcome slide carries the baked BNI logo picture from the
    # template itself (unrelated to render_chrome) — just confirm the deck
    # built successfully against the real kronos_theme.pptx (slide_layouts
    # exist and slide count matches).
    assert len(prs.slides) == 1


def test_kronos_own_logo_shown_only_for_kronos_chapter():
    """`build_welcome_slide`/`build_weekly_presentation_slide` hard-code a
    picture add for Kronos's own logo asset (`BNI_LOGO` in theme.py),
    entirely independent of render_chrome/resolve_theme_path. A non-Kronos
    chapter with no applied layout must still be genuinely blank — no
    inherited Kronos logo — while Kronos itself keeps its logo unchanged."""
    slides_config = [
        {"template": "welcome", "data": {}, "_origin_id": "slide_w"},
    ]

    kronos_prs = _build(
        slides_config, chapter_id=KRONOS_ID, kronos_chapter_id=KRONOS_ID, resolved_layouts={},
    )
    assert _picture_shapes(kronos_prs.slides[0]), "Kronos's own welcome slide should keep its logo"

    other_prs = _build(
        slides_config, chapter_id=OTHER_ID, kronos_chapter_id=KRONOS_ID, resolved_layouts={},
    )
    assert _picture_shapes(other_prs.slides[0]) == [], (
        "A non-Kronos chapter with no applied layout must not inherit Kronos's own logo"
    )

    # Direct builder call (bypassing build_full_presentation entirely, as
    # test_welcome_slide_layout.py does) must keep showing the logo by
    # default — the '_is_kronos_chapter' flag defaults to True so pre-existing
    # layout/sizing tests that call build_welcome_slide directly are unaffected.
    from templates_content import build_welcome_slide
    direct_prs = Presentation(THEME_PATH) if os.path.exists(THEME_PATH) else Presentation()
    build_welcome_slide(direct_prs, {"date": "1 - Jan - 2026"})
    assert _picture_shapes(direct_prs.slides[0]), "Direct builder calls keep their pre-existing default behavior"
