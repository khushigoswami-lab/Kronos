"""Five-decimal geometry must not cause unnecessary type shrink.

Literal EMU boundaries are hand-derived from inch rounding followed by integer
conversion. No production measurement computes the expected fitting decision.
"""
from pathlib import Path
import sys

import pytest
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Inches, Pt

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import template_text
from typography_contract import clone_shape, fits, assert_typography_transition
from test_k2_rich_text_fit import meaning


def _box(size, inner_height, *, margin=0, width=9144000, spacing=1.0):
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    shape = slide.shapes.add_textbox(Inches(1), Inches(1), width, inner_height + 2 * margin)
    frame = shape.text_frame
    frame.margin_left = frame.margin_right = 0
    frame.margin_top = frame.margin_bottom = margin
    frame.word_wrap = False
    p = frame.paragraphs[0]
    p.font.name, p.font.size, p.font.bold = "Arial", Pt(size), True
    p.alignment, p.line_spacing = PP_ALIGN.RIGHT, spacing
    p.space_before = p.space_after = Pt(0)
    run = p.add_run()
    run.text = "Member 1"
    run.font.name, run.font.size, run.font.bold = "Arial", Pt(size), True
    run.font.color.rgb = RGBColor.from_string("C8102E")
    return shape


@pytest.mark.parametrize("size,minimum_height", [
    (10, 152400), (11, 167636), (12, 182880), (13, 198120),
    (14, 213356), (15, 228600), (20, 304796),
])
@pytest.mark.parametrize("offset,unchanged", [(-1, False), (0, True), (1, True)])
def test_single_line_exact_quantized_boundary(size, minimum_height, offset, unchanged):
    # At 14pt a blanket six-EMU reserve wrongly accepts 213355 (and 213354).
    # Rounded-up geometries (10/13pt) must still retain an exact unrounded fit.
    shape = _box(size, minimum_height + offset)
    before = shape._element.xml
    bounds = (shape.left, shape.top, shape.width, shape.height)
    template_text._fit_overflowing_frame(shape)
    assert (shape.left, shape.top, shape.width, shape.height) == bounds
    if unchanged:
        assert shape._element.xml == before
    else:
        assert shape.text_frame.paragraphs[0].font.size.pt == size - .5
        assert shape.text == "Member 1"


@pytest.mark.parametrize("inner_height,unchanged", [(213355, False), (213356, True)])
def test_rounding_uses_inner_height_without_discounting_margins(inner_height, unchanged):
    shape = _box(14, inner_height, margin=12700)
    before = shape._element.xml
    bounds = (shape.left, shape.top, shape.width, shape.height)
    template_text._fit_overflowing_frame(shape)
    assert (shape.left, shape.top, shape.width, shape.height) == bounds
    assert shape.text_frame.margin_top == shape.text_frame.margin_bottom == 12700
    assert (shape._element.xml == before) is unchanged
    assert shape.text_frame.paragraphs[0].font.size.pt == (14 if unchanged else 13.5)


def test_real_six_card_caption_retains_native_14pt_xml_and_all_geometry(monkeypatch):
    from test_p11_lt20_member_cards import _deck, _people, _text, RECT_THEME
    actual_fit = template_text._fit_overflowing_frame
    captures = []

    def check(shape):
        before = clone_shape(shape)
        actual_fit(shape)
        if before.text == "Member 1":
            assert before.height == 213356
            assert before.text_frame.paragraphs[0].font.size.pt == 14
            assert fits(before)
            assert_typography_transition(before, shape)
            assert shape._element.xml == before._element.xml
            captures.append(shape.shape_id)

    monkeypatch.setattr(template_text, "_fit_overflowing_frame", check)
    deck = _deck(RECT_THEME, _people(6), slot_extra={
        "nameFont": dict(family="Arial", size=14, weight=700, color="#C8102E")})
    assert captures
    assert _text(deck.slides[0], "Member 1").text_frame.paragraphs[0].font.size.pt == 14


@pytest.mark.parametrize("height,unchanged", [(640079, False), (640080, True), (640081, True)])
def test_hard_breaks_quantize_total_height_once(height, unchanged):
    shape = _box(14, height)
    shape.text_frame.paragraphs[0].text = "One\vTwo\vThree"
    before = shape._element.xml
    template_text._fit_overflowing_frame(shape)
    assert (shape._element.xml == before) is unchanged
    assert shape.text_frame.paragraphs[0].font.size.pt == (14 if unchanged else 13.5)
    assert shape.height == height


def test_rounding_does_not_relax_width_overflow():
    shape = _box(14, 213356, width=500000)
    shape.text_frame.paragraphs[0].runs[0].text = "InternationalBusinessRelationships"
    before = clone_shape(shape)
    assert not fits(before)
    template_text._fit_overflowing_frame(shape)
    assert_typography_transition(before, shape)
    assert shape.width == 500000


def test_genuine_one_line_hero_still_requires_43_5pt():
    from test_p11_lt20_member_cards import _deck, _people, _text, RECT_THEME
    shape = _text(_deck(RECT_THEME, _people(1)).slides[0], "Member 1")
    assert shape.text_frame.paragraphs[0].font.size.pt == 43.5
    assert shape.height == 666597


def test_fitting_rich_runs_keep_exact_xml_at_rounding_boundary():
    shape = _box(14, 213356)
    p = shape.text_frame.paragraphs[0]
    bullet = OxmlElement("a:buChar")
    bullet.set("char", "\u2022")
    p._p.get_or_add_pPr().insert_element_before(bullet, "a:tabLst", "a:defRPr", "a:extLst")
    run = p.add_run()
    run.text, run.font.size, run.font.italic = " Value", Pt(7), True
    run.font.name, run.font.underline = "Calibri", True
    before = shape._element.xml
    template_text._fit_overflowing_frame(shape)
    assert shape._element.xml == before


def test_real_overflow_preserves_rich_ratios_bullets_and_spacing():
    shape = _box(14, 200000)
    p = shape.text_frame.paragraphs[0]
    p.line_spacing = Pt(18)
    p.space_before, p.space_after = Pt(2), Pt(3)
    bullet = OxmlElement("a:buChar")
    bullet.set("char", "\u2022")
    p._p.get_or_add_pPr().insert_element_before(bullet, "a:tabLst", "a:defRPr", "a:extLst")
    run = p.add_run()
    run.text, run.font.size, run.font.italic = " Value", Pt(7), True
    run.font.name, run.font.underline = "Calibri", True
    before, original_meaning = clone_shape(shape), meaning(shape.text_frame)
    template_text._fit_overflowing_frame(shape)
    assert_typography_transition(before, shape)
    assert meaning(shape.text_frame) == original_meaning
    p = shape.text_frame.paragraphs[0]
    assert p.runs[0].font.size.pt == pytest.approx(2 * p.runs[1].font.size.pt, abs=.01)
    scale = p.font.size.pt / 14
    assert p.line_spacing.pt == pytest.approx(18 * scale, abs=.01)
    assert p.space_before.pt == pytest.approx(2 * scale, abs=.01)
    assert p.space_after.pt == pytest.approx(3 * scale, abs=.01)
