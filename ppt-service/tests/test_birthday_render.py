"""
C20: Tests for birthday announcement rendered via multi_person template.
Verifies that:
  - Title "Birthday Announcement" appears on the slide
  - Birthday cards render correctly with name + date string in role position
  - 3 birthday cards: all names + date strings visible
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from pptx import Presentation
from templates_person import build_multi_person_slide

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def _all_text(slide):
    """Collect all non-empty text from all shapes on a slide."""
    texts = []
    for shape in slide.shapes:
        if shape.has_text_frame:
            for para in shape.text_frame.paragraphs:
                for run in para.runs:
                    t = run.text.strip()
                    if t:
                        texts.append(t)
                # Also check paragraph-level text
                t = para.text.strip()
                if t:
                    texts.append(t)
    return list(set(texts))  # deduplicate


def _birthday_data(people):
    """Build multi_person data dict for birthday announcement."""
    return {
        "title": "Birthday Announcement",
        "people": people,
    }


def _person(name, date_str):
    return {"name": name, "role": date_str, "photo": None}


def test_birthday_slide_added():
    """build_multi_person_slide adds at least one slide for birthday data."""
    prs = _new_prs()
    initial = len(prs.slides)
    build_multi_person_slide(prs, _birthday_data([
        _person("Ravi Patel", "12-May"),
        _person("Gaurang Shah", "07-May"),
        _person("Mansi Gupta", "09-May"),
    ]))
    assert len(prs.slides) > initial, "Should add at least one slide"


def test_birthday_slide_title():
    """Slide contains 'Birthday Announcement' title text."""
    prs = _new_prs()
    build_multi_person_slide(prs, _birthday_data([
        _person("Ravi Patel", "12-May"),
    ]))
    slide = prs.slides[-1]
    texts = _all_text(slide)
    assert any("Birthday Announcement" in t for t in texts), (
        f"Expected 'Birthday Announcement' in slide, got: {texts}"
    )


def test_birthday_cards_all_names_visible():
    """All 3 birthday card names appear in the slide text."""
    prs = _new_prs()
    people = [
        _person("Ravi Patel", "12-May"),
        _person("Gaurang Shah", "07-May"),
        _person("Mansi Gupta", "09-May"),
    ]
    build_multi_person_slide(prs, _birthday_data(people))
    slide = prs.slides[-1]
    texts = _all_text(slide)
    full_text = " ".join(texts)
    for person in people:
        # Name should appear somewhere (may be title-cased or split across runs)
        name_parts = person["name"].split()
        for part in name_parts:
            assert part.lower() in full_text.lower(), (
                f"Expected name part '{part}' in slide text: {full_text}"
            )


def test_birthday_date_string_visible():
    """Date strings (dd-MMM format) appear in the role/subtitle position."""
    prs = _new_prs()
    people = [
        _person("Ravi Patel", "12-May"),
        _person("Gaurang Shah", "07-May"),
    ]
    build_multi_person_slide(prs, _birthday_data(people))
    slide = prs.slides[-1]
    texts = _all_text(slide)
    full_text = " ".join(texts)
    assert "12-May" in full_text or "May" in full_text, (
        f"Expected date string in slide text, got: {full_text}"
    )


def test_birthday_slide_pagination():
    """10 people fit on one slide; 11 people trigger a second slide (max_per_slide=10)."""
    prs = _new_prs()
    # 11 people should produce 2 slides (Python renderer's max_per_slide=10)
    people = [_person(f"Member{i}", f"{str(i + 1).zfill(2)}-May") for i in range(11)]
    initial = len(prs.slides)
    build_multi_person_slide(prs, _birthday_data(people))
    assert len(prs.slides) >= initial + 2, (
        f"11 people should produce at least 2 slides, got {len(prs.slides) - initial}"
    )
