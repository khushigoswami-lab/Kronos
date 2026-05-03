"""
C19: Tests for the Fastest Finger First slide template.
Verifies that _build_fff_slide produces a single_person slide with:
  - Title "Fastest Finger First"
  - No role/subtitle text under the name (MEMBER_NAME mode)
  - next_presenter line rendered when provided
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from pptx import Presentation
from templates_weekly import _build_fff_slide, build_referrals_testimonials_slide

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def _all_text(slide):
    """Collect all text from all shapes on a slide."""
    texts = []
    for shape in slide.shapes:
        if shape.has_text_frame:
            for para in shape.text_frame.paragraphs:
                t = para.text.strip()
                if t:
                    texts.append(t)
    return texts


def test_fff_slide_added():
    """_build_fff_slide adds one slide to the presentation."""
    prs = _new_prs()
    initial_count = len(prs.slides)
    _build_fff_slide(prs, {
        "title": "Fastest Finger First",
        "name": "Ravi Patel",
        "photo": None,
        "__unit": "fff",
    })
    assert len(prs.slides) == initial_count + 1, "Should add exactly one slide"


def test_fff_slide_title_text():
    """Slide contains 'Fastest Finger First' as title text."""
    prs = _new_prs()
    _build_fff_slide(prs, {
        "title": "Fastest Finger First",
        "name": "Gaurang Shah",
        "photo": None,
        "__unit": "fff",
    })
    slide = prs.slides[-1]
    texts = _all_text(slide)
    assert any("Fastest Finger First" in t for t in texts), (
        f"Expected 'Fastest Finger First' in slide text, got: {texts}"
    )


def test_fff_slide_no_role_subtitle():
    """Slide does not render role/subtitle under the name (MEMBER_NAME mode)."""
    prs = _new_prs()
    _build_fff_slide(prs, {
        "title": "Fastest Finger First",
        "name": "Ravi Patel",
        "photo": None,
        "__unit": "fff",
        # These should NOT appear — MEMBER_NAME mode omits them
    })
    slide = prs.slides[-1]
    texts = _all_text(slide)
    # Name should be present; role/company strings we did NOT pass should not appear
    name_present = any("Ravi Patel" in t for t in texts)
    assert name_present, f"Member name should appear on FFF slide, got: {texts}"
    # With no company/category passed, the legacy subtitle section is skipped
    # (no "President", "Director" etc.)
    bad = [t for t in texts if t in ("President", "Director", "Acme Corp", "ROLE_TITLE")]
    assert bad == [], f"Unexpected role/company text on FFF slide: {bad}"


def test_fff_slide_with_next_presenter():
    """next_presenter line appears when provided."""
    prs = _new_prs()
    _build_fff_slide(prs, {
        "title": "Fastest Finger First",
        "name": "Ravi Patel",
        "photo": None,
        "__unit": "fff",
        "next_presenter": "Gaurang Shah",
    })
    slide = prs.slides[-1]
    texts = _all_text(slide)
    assert any("Gaurang Shah" in t for t in texts), (
        f"Expected next_presenter 'Gaurang Shah' in slide text, got: {texts}"
    )


def test_fff_slide_no_next_presenter_when_empty():
    """No 'Next Presenter' line when next_presenter is empty."""
    prs = _new_prs()
    _build_fff_slide(prs, {
        "title": "Fastest Finger First",
        "name": "Ravi Patel",
        "photo": None,
        "__unit": "fff",
        "next_presenter": "",
    })
    slide = prs.slides[-1]
    texts = _all_text(slide)
    assert not any("Next Presenter" in t for t in texts), (
        f"Should not have 'Next Presenter' line when empty, got: {texts}"
    )


def test_rt_slide_dispatches_to_fff():
    """build_referrals_testimonials_slide dispatches __unit='fff' to _build_fff_slide."""
    prs = _new_prs()
    initial_count = len(prs.slides)
    build_referrals_testimonials_slide(prs, {
        "__unit": "fff",
        "title": "Fastest Finger First",
        "name": "Test Member",
        "photo": None,
    })
    assert len(prs.slides) == initial_count + 1, "Dispatch should produce one slide"
