"""Mutation checks: reconciliation cannot bless arbitrary historical changes."""
import sys
from pathlib import Path

import pytest
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Inches, Pt

sys.path.insert(0, str(Path(__file__).parent))
from typography_contract import assert_typography_transition, clone_shape


def caption(size=45):
    prs = Presentation()
    shape = prs.slides.add_slide(prs.slide_layouts[6]).shapes.add_textbox(
        Inches(5), Inches(3), Inches(6), Inches(.729))
    frame = shape.text_frame
    frame.margin_left = frame.margin_right = frame.margin_top = frame.margin_bottom = 0
    frame.word_wrap = True
    p = frame.paragraphs[0]
    p.font.name, p.font.size, p.font.bold = "Arial", Pt(size), True
    p.alignment = PP_ALIGN.CENTER
    bullet = OxmlElement("a:buChar")
    bullet.set("char", "•")
    p._p.get_or_add_pPr().append(bullet)
    run = p.add_run()
    run.text = "Alex Reed 1"
    run.font.color.rgb = RGBColor.from_string("C8102E")
    run.font.underline = True
    return shape


def corrected():
    old = caption()
    new = clone_shape(old)
    new.text_frame.paragraphs[0].font.size = Pt(43.5)
    return old, new


def test_native_sample_bounded_transition_is_accepted():
    assert_typography_transition(*corrected())


@pytest.mark.parametrize("mutation", ["text", "color", "emphasis", "bullet", "alignment", "geometry", "small", "still_overflowing"])
def test_reconciliation_rejects_lost_meaning_geometry_or_excessive_shrink(mutation):
    old, new = corrected()
    p = new.text_frame.paragraphs[0]
    if mutation == "text":
        p.runs[0].text = "Alex Reed"
    elif mutation == "color":
        p.runs[0].font.color.rgb = RGBColor.from_string("FFFFFF")
    elif mutation == "emphasis":
        p.runs[0].font.underline = False
    elif mutation == "bullet":
        p._p.pPr[-1].set("char", "-")
    elif mutation == "alignment":
        p.alignment = PP_ALIGN.RIGHT
    elif mutation == "geometry":
        new.height = Inches(1)
    else:
        p.font.size = Pt(30 if mutation == "small" else 45)
    with pytest.raises(AssertionError):
        assert_typography_transition(old, new)


def test_fitting_caption_requires_exact_native_xml():
    old = caption(16)
    assert_typography_transition(old, clone_shape(old))
    new = clone_shape(old)
    new.text_frame.paragraphs[0].font.size = Pt(15.5)
    with pytest.raises(AssertionError, match="unnecessary"):
        assert_typography_transition(old, new)


@pytest.mark.parametrize("count,detail", [
    (1, "Team Guide"),
    (4, "Strategic Partnerships and Business Development Coordinator"),
    (5, "Extraordinarily Long Membership Committee Assignment " * 4),
    (8, "Team Guide"),
])
def test_shared_people_engine_fits_after_actual_full_builder_controls(count, detail):
    from fields_fixtures import render, RECT
    from typography_contract import assert_fit, assert_final_footer_clear
    raw = render("multi_person", {"title": "Synthetic Team", "memberFields": {"role": True},
        "people": [{"name": f"Member {i}", "role": detail, "photo": ""} for i in range(count)]}, RECT)
    prs = Presentation(raw)
    assert len(prs.slides) == 1
    text = [s.text for s in prs.slides[0].shapes if s.has_text_frame]
    assert text.count(detail) == count
    for shape in prs.slides[0].shapes:
        if shape.has_text_frame and shape.text:
            assert_fit(shape)
            assert_final_footer_clear(prs.slides[0], shape)


def test_actual_footer_oracle_rejects_collision_and_accepts_plain_layout(tmp_path):
    from PIL import Image
    from typography_contract import assert_final_footer_clear
    shape = caption(16)
    shape.top = Inches(6.7)
    slide = shape.part.slide
    assert_final_footer_clear(slide, shape)  # no footer artwork in this fixture
    path = tmp_path / "synthetic-footer.png"
    Image.new("RGB", (130, 11), "#C8102E").save(path)
    slide.shapes.add_picture(str(path), 0, Inches(6.41), Inches(13.333), Inches(1.09))
    with pytest.raises(AssertionError, match="footer collision"):
        assert_final_footer_clear(slide, shape)
