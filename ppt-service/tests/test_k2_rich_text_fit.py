"""A final fit changes size, never the meaning of rich text or native geometry."""
import copy
from pathlib import Path
import sys

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Inches, Pt

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from template_text import _fit_overflowing_frame
from test_k2_all_template_guard import independent_frame_check


def meaning(frame):
    root = copy.deepcopy(frame._txBody)
    for element in root.iter():
        element.attrib.pop("sz", None)
        # Size-relative paragraph spacing may shrink together with the fonts.
        if element.tag.endswith("}spcPts"):
            element.attrib.pop("val", None)
    body = root.find("{http://schemas.openxmlformats.org/drawingml/2006/main}bodyPr")
    body.attrib.pop("wrap", None)
    # python-pptx setters restore schema order; property order carries no meaning.
    for properties in root.iter("{http://schemas.openxmlformats.org/drawingml/2006/main}pPr"):
        properties[:] = sorted(properties, key=lambda element: element.tag)
    from lxml import etree
    return etree.tostring(root)


def rich_box(width=3, height=.65):
    prs = Presentation()
    shape = prs.slides.add_slide(prs.slide_layouts[6]).shapes.add_textbox(Inches(1), Inches(1), Inches(width), Inches(height))
    frame = shape.text_frame
    frame.margin_left = frame.margin_right = Inches(.05)
    frame.margin_top = frame.margin_bottom = Inches(.02)
    frame.word_wrap = True
    p = frame.paragraphs[0]
    p.font.name, p.font.size = "Arial", Pt(28)
    p.alignment = PP_ALIGN.RIGHT
    p.line_spacing = 1.3
    p.space_after = Pt(3)
    p._p.get_or_add_pPr().append(OxmlElement("a:buChar"))
    p._p.pPr[-1].set("char", "•")
    for text, size, bold, italic, color in [("Complete ", 28, True, False, "FF0000"),
                                           ("International Business Relationships", 24, False, True, "0000FF")]:
        run = p.add_run()
        run.text = text
        run.font.name, run.font.size = "Arial", Pt(size)
        run.font.bold, run.font.italic = bold, italic
        run.font.color.rgb = RGBColor.from_string(color)
        run.font.underline = True
    return shape


def test_overflow_refit_preserves_rich_meaning_and_actual_requested_bounds():
    shape = rich_box()
    before, text = meaning(shape.text_frame), shape.text
    bounds = (shape.left, shape.top, shape.width, shape.height)
    _fit_overflowing_frame(shape)
    assert shape.text == text
    assert meaning(shape.text_frame) == before
    assert (shape.left, shape.top, shape.width, shape.height) == bounds
    independent_frame_check(shape.text_frame, shape.width, shape.height, "rich edited box")


def test_already_fitting_rich_box_has_exact_text_format_identity():
    shape = rich_box(12, 2)
    before = shape._element.xml
    _fit_overflowing_frame(shape)
    assert shape._element.xml == before


def test_already_fitting_inherited_runs_do_not_gain_empty_font_overrides():
    shape = rich_box(12, 2)
    shape.text_frame.paragraphs[0].text = "Short inherited run"
    before = shape._element.xml
    _fit_overflowing_frame(shape)
    assert shape._element.xml == before


def test_independent_oracle_measures_serialized_hard_line_breaks():
    import pytest
    shape = rich_box(8, .65)
    p = shape.text_frame.paragraphs[0]
    p.clear()
    p.text = "Complete\vSecond Line"
    with pytest.raises(AssertionError, match="height overflow"):
        independent_frame_check(shape.text_frame, shape.width, shape.height, "hard breaks")


def test_uniform_caption_roles_retain_explicit_saved_run_sizes_and_full_text():
    from template_text import fit_slide_text
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    boxes = []
    for text in ("Short Role", "International Chapter Business Development And Relationship Management"):
        shape = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(3), Inches(.65))
        p = shape.text_frame.paragraphs[0]
        p.font.name, p.font.size = "Arial", Pt(28)
        run = p.add_run()
        run.text, run.font.name, run.font.size = text, "Arial", Pt(28)
        run.font.bold, run.font.underline = True, True
        run.font.color.rgb = RGBColor.from_string("123456")
        boxes.append(shape)
    slide.part._k2_uniform_caption_groups = [[s.shape_id for s in boxes]]
    texts = [s.text for s in boxes]
    fit_slide_text(slide)
    assert [s.text for s in boxes] == texts
    assert len({s.text_frame.paragraphs[0].font.size for s in boxes}) == 1
    assert len({s.text_frame.paragraphs[0].runs[0].font.size for s in boxes}) == 1
    for shape in boxes:
        run = shape.text_frame.paragraphs[0].runs[0]
        assert run.font.bold and run.font.underline
        assert run.font.color.rgb == RGBColor.from_string("123456")
        independent_frame_check(shape.text_frame, shape.width, shape.height, "saved uniform role")
