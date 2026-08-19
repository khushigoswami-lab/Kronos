"""Welcome slide metadata: chapter name, tagline, meeting number."""
import os
import sys

from pptx import Presentation

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_content import build_welcome_slide  # noqa: E402

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def _all_text(slide):
    return " ".join(
        sh.text_frame.text
        for sh in slide.shapes
        if sh.has_text_frame
    )


def test_welcome_includes_chapter_tagline_and_meeting_number():
    prs = _new_prs()
    before = len(prs.slides)
    build_welcome_slide(prs, {
        "date": "19 - August - 2026",
        "chapter_name": "BNI Kronos",
        "tagline": "Givers Gain",
        "meeting_number": 12,
    })
    text = _all_text(prs.slides[before])
    assert "BNI Kronos" in text
    assert "Givers Gain" in text
    assert "Meeting 12" in text
    assert "19 - August - 2026" in text
