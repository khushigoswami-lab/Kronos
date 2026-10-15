import os
import sys

from pptx import Presentation

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from templates_person import build_multi_person_slide
from slide_templates import build_full_presentation
from theme import THEME_PATH


def _new_presentation():
    return Presentation(THEME_PATH)


def test_build_multi_person_slide_preserves_custom_captions_despite_recognition_title():
    prs = _new_presentation()
    data = {
        "title": "Gold Club Sponsor Committee",
        "people": [
            {
                "name": "Alice Adams",
                "role": "Forbidden Role",
                "company": "Forbidden Company",
                "category": "Forbidden Category",
                "photo": "",
            },
            {
                "name": "Bob Baker",
                "role": "Forbidden Role 2",
                "company": "Forbidden Company 2",
                "photo": "",
            },
        ],
    }

    slide = build_multi_person_slide(prs, data)
    texts = []
    for shape in slide.shapes:
        if shape.has_text_frame:
            for p in shape.text_frame.paragraphs:
                t = p.text.strip()
                if t:
                    texts.append(t)

    assert "Alice Adams" in texts
    assert "Bob Baker" in texts
    assert "Gold Club Sponsor Committee" in texts
    assert "Forbidden Role" in texts


def test_custom_deck_entry_preserves_captions_and_recognition_title():
    result = build_full_presentation([{
        "_origin_id": "custom_sponsor_committee", "template": "multi_person",
        "data": {"title": "Gold Club Sponsor Committee", "people": [
            {"name": "Alice Adams", "role": "Sponsor Lead", "photo": ""},
        ]},
    }])
    prs = Presentation(result)
    text = "\n".join(shape.text for slide in prs.slides for shape in slide.shapes if shape.has_text_frame)
    assert "Gold Club Sponsor Committee" in text
    assert "Sponsor Lead" in text


def test_build_full_presentation_strips_company_for_all_recognition_slide_keys():
    recognition_keys = [
        "slide_18_silver_club",
        "slide_18b_gold_club",
        "slide_19_vilfredo_club",
        "slide_20_double_diamond_club",
        "slide_20a_triple_diamond_club",
        "slide_20b_four_diamonds_club",
        "slide_21_green_smiley",
    ]

    for key in recognition_keys:
        slides_config = [
            {
                "id": key,
                "_origin_id": key,
                "template": "multi_person",
                "data": {
                    "title": f"Test {key}",
                    "people": [
                        {
                            "name": "John Doe",
                            "role": "Acme Role",
                            "company": "Acme Corp",
                            "category": "Widgets",
                            "photo": "",
                        }
                    ],
                },
            }
        ]

        result = build_full_presentation(slides_config)
        prs = Presentation(result)

        all_texts = []
        for slide in prs.slides:
            for shape in slide.shapes:
                if shape.has_text_frame:
                    for p in shape.text_frame.paragraphs:
                        t = p.text.strip()
                        if t:
                            all_texts.append(t)

        assert "John Doe" in all_texts
        for t in all_texts:
            assert "Acme Role" not in t
            assert "Acme Corp" not in t
            assert "Widgets" not in t
