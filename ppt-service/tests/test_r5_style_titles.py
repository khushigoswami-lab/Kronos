"""R5 items 4 and 8: LT20 (BASE_LAYOUT) titles are blue and upright; slide 1 is centred on the logo axis.

Titles are identified by the title helper (``theme._add_title``), the builders' ``title``
binding and layout title placeholders -- never by font size or colour.  LEGACY output is
byte-identical.
"""
import io
import os
import sys

import pytest
from lxml import etree
from pptx import Presentation
from pptx.oxml.ns import qn
from pptx.util import Inches, Pt

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_runtime
from slide_templates import build_full_presentation
from theme import THEME_PATH, SLIDE_W, SLIDE_H

EMU = 914400
PRIMARY = "3B48AE"
PALETTE = {"primary": "#" + PRIMARY, "text": "#25282B", "muted": "#5D6268"}


def _lt20(**kw):
    t = {"id": "lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT", "fontFamily": "Arial",
         "palette": dict(PALETTE)}
    t.update(kw)
    return t


LEGACY = {"id": "lt19", "name": "LT19", "chromeMode": "LEGACY"}


def _build(template, data, theme):
    stream = build_full_presentation(
        [{"template": template, "data": data, "_origin_id": "x"}],
        chapter_theme=theme, chapter_id="k", kronos_chapter_id="k")
    return Presentation(stream)


def _xml(prs):
    return [etree.tostring(s._element) for s in prs.slides]


# the real slides of the 07 Oct deck: (slide numbers, template, data)
TITLE_CASES = [
    ("44 Seat Value", "big_value", {"title": "Average Value of a Seat", "value": "Rs. 78,44,000/-",
                                    "label": "Per Annum", "italic_title": "true"}),
    ("45 Ahmedabad stats", "person_stats", {"title": "Ahmedabad Region Stats (Till Date)",
                                            "stats": [{"value": "3090+", "label": "Members"}]}),
    ("46 Core values", "core_values", {"title": "Our Core Values", "values": [{"label": "Givers Gain"}]}),
    ("140 Referral stats", "big_value", {"title": "Total Referral Passed Till Date", "value": "11812",
                                         "label": "Referrals"}),
    ("141 TYFCB", "big_value", {"title": "Total Business Done (TYFCB)", "value": "1,14,48,808", "label": "Rs"}),
    ("142 Avg referral", "big_value", {"title": "Average Value of one Referral", "value": "9,000",
                                       "label": "Rs"}),
    ("143 Visitors", "big_value", {"title": "Total Visitors Till Date", "value": "1533", "label": "Visitors"}),
    ("144 Last month", "big_value", {"title": "Referral Passed Last Month", "value": "118", "label": "Ref"}),
    ("237 Monthly investment", "big_value", {"title": "Total Monthly Investment", "value": "4,000",
                                             "label": "Rs"}),
    ("239 121 this week", "big_value", {"title": "Total Number of 1-2-1 This Week", "value": "37",
                                        "label": "1-2-1"}),
    ("240 Referrals this week", "big_value", {"title": "Total Number of Referrals This Week",
                                              "value": "37", "label": "Referrals"}),
    ("241 TYFCB this week", "big_value", {"title": "Total Number of TYFCB This Week", "value": "37",
                                          "label": "TYFCB"}),
    ("40 Purpose (black)", "image_slide", {"title": "Purpose & Overview", "title_color": "black"}),
    ("136 Visitor introductions (black)", "image_slide", {"title": "Visitor Introductions",
                                                          "title_color": "black"}),
    ("244 Door prizes (black)", "image_slide", {"title": "Door Prizes", "title_color": "black"}),
    ("234 Annual investment", "investment_card", {"title": "TOTAL ANNUAL INVESTMENT", "left_header": "New",
                                                  "left_items": "Fee: INR 25,000", "right_header": "Renew",
                                                  "right_items": "Fee: INR 20,000"}),
    ("236 Renewals", "renewal_columns", {"title": "Secretary Treasurer's Report"}),
    ("title only black", "title_only", {"title": "Networking Education", "title_color": "black",
                                        "italic_title": "true"}),
    ("leadership italic", "single_person", {"title": "Leadership Team", "name": "A B", "subtitle": "President",
                                            "italic_title": True}),
]


_NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}


def _x(element, path):
    return etree._Element.xpath(element, path, namespaces=_NS)


def _title_text(data):
    return data["title"]


def _shape_with_text(slide, text):
    for shape in slide.shapes:
        if shape.has_text_frame and shape.text_frame.text.strip() == text.strip():
            return shape
    raise AssertionError("no shape with text %r" % text)


def _effective(shape):
    """(italic values, colours) found on a shape: pPr defRPr, runs and endParaRPr."""
    italics, colours = [], []
    for el in _x(shape._element, ".//a:pPr/a:defRPr | .//a:r/a:rPr | .//a:endParaRPr"):
        italics.append(el.get("i"))
        fill = el.find(qn("a:solidFill"))
        clr = fill.find(qn("a:srgbClr")) if fill is not None else None
        colours.append(clr.get("val").upper() if clr is not None else None)
    return italics, colours


@pytest.mark.parametrize("label,template,data", TITLE_CASES, ids=[c[0] for c in TITLE_CASES])
def test_lt20_titles_are_primary_and_upright(label, template, data):
    prs = _build(template, data, _lt20())
    title = _shape_with_text(prs.slides[0], _title_text(data))
    italics, colours = _effective(title)
    assert italics and all(i in (None, "0", "false") for i in italics), (label, italics)
    runs = [c for c in colours]
    # every run-level and paragraph-level fill that exists is the theme primary
    assert runs and all(c == PRIMARY for c in runs), (label, colours)
    # a run carries the formatting itself (PowerPoint ignores a:pPr/a:defRPr on existing runs)
    for r_pr in _x(title._element, ".//a:r/a:rPr"):
        fill = r_pr.find(qn("a:solidFill"))
        assert fill is not None and fill.find(qn("a:srgbClr")).get("val").upper() == PRIMARY


@pytest.mark.parametrize("label,template,data", TITLE_CASES, ids=[c[0] for c in TITLE_CASES])
def test_legacy_titles_are_byte_identical_to_a_theme_less_build(label, template, data):
    assert _xml(_build(template, data, LEGACY)) == _xml(_build(template, data, None))


def test_non_title_text_is_untouched_italic_footnote_and_label_colours_stay():
    data = {"title": "Our Ethics", "items": ["One"], "footnote": "A footnote that stays italic"}
    prs = _build("ethics", data, _lt20())
    foot = _shape_with_text(prs.slides[0], "A footnote that stays italic")
    italics, _ = _effective(foot)
    assert "1" in italics                # a footnote is not a title: it stays italic


def test_big_value_value_and_label_keep_their_colours():
    data = {"title": "Seat Value", "value": "Rs. 78,44,000/-", "label": "Per Annum", "italic_title": "true"}
    prs = _build("big_value", data, _lt20())
    # only the title is forced to the primary; the value stays the text colour, the label its own
    assert set(_effective(_shape_with_text(prs.slides[0], "Rs. 78,44,000/-"))[1]) == {"25282B"}
    assert set(_effective(_shape_with_text(prs.slides[0], "Per Annum"))[1]) == {PRIMARY}


def test_theme_without_a_usable_primary_still_de_italicises_and_keeps_the_colour():
    prs = _build("big_value", {"title": "Seat Value", "value": "1", "label": "x"}, _lt20(palette={}))
    title = _shape_with_text(prs.slides[0], "Seat Value")
    italics, colours = _effective(title)
    assert all(i in (None, "0", "false") for i in italics)
    assert all(c is not None for c in colours[:1])


def test_layout_title_placeholder_is_restyled():
    prs = Presentation(THEME_PATH)
    prs.slide_width, prs.slide_height = SLIDE_W, SLIDE_H
    slide = prs.slides.add_slide(prs.slide_layouts[5])          # Title Only: a real title placeholder
    slide.shapes.title.text_frame.text = "Placeholder Title"
    slide.shapes.title.text_frame.paragraphs[0].runs[0].font.italic = True
    theme_runtime.apply_theme_palette(prs, _lt20())
    run = slide.shapes.title.text_frame.paragraphs[0].runs[0]
    assert run.font.italic is False
    assert str(run.font.color.rgb) == PRIMARY


def test_bound_title_binding_is_restyled_even_without_the_helper():
    from linked_bindings import register_shape
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    box = slide.shapes.add_textbox(Inches(0.5), Inches(0.15), Inches(12), Inches(0.9))
    p = box.text_frame.paragraphs[0]
    p.text = "Bound title"
    p.font.italic = True
    register_shape(slide, "title", box)
    other = slide.shapes.add_textbox(Inches(0.5), Inches(3), Inches(12), Inches(0.9))
    other.text_frame.paragraphs[0].text = "Body"
    other.text_frame.paragraphs[0].font.italic = True
    theme_runtime.apply_theme_palette(prs, _lt20())
    assert box.text_frame.paragraphs[0].runs[0].font.italic is False
    assert other.text_frame.paragraphs[0].font.italic is True        # not a title: untouched


# -- item 8: slide 1 -------------------------------------------------------------------

def _logo_centre(slide):
    for shape in slide.shapes:
        if shape.shape_type == 13:
            return (shape.left + shape.width / 2) / EMU
    raise AssertionError("no logo")


def _welcome_prs(data):
    from templates_content import build_welcome_slide
    prs = Presentation(THEME_PATH)
    prs.slide_width, prs.slide_height = SLIDE_W, SLIDE_H
    build_welcome_slide(prs, data)
    return prs


def _displace(slide):
    """Emulate layout slot data that puts both boxes 0.167 in right of the logo."""
    for shape in slide.shapes:
        if shape.has_text_frame and shape.text_frame.text.strip():
            shape.left = int(Inches(2.834))
            shape.width = int(Inches(8.0))


def test_welcome_title_and_date_are_centred_on_the_logo_axis():
    prs = _welcome_prs({"chapter_name": "Kronos", "date": "07 October 2026", "meeting_number": 1})
    slide = prs.slides[0]
    axis = _logo_centre(slide)
    _displace(slide)
    theme_runtime.apply_theme_palette(prs, _lt20())
    texts = [s for s in slide.shapes if s.has_text_frame and s.text_frame.text.strip()]
    assert len(texts) == 2
    for shape in texts:
        assert (shape.left + shape.width / 2) / EMU == pytest.approx(axis, abs=0.003)
        assert shape.width == int(Inches(8.0))                         # width kept


def test_welcome_builder_output_stays_centred_on_the_logo():
    prs = _build("welcome", {"chapter_name": "Kronos", "date": "07 October 2026", "tagline": "Ek Dor Ek Udaan"},
                 _lt20())
    slide = prs.slides[0]
    axis = _logo_centre(slide)
    for shape in slide.shapes:
        if shape.has_text_frame and shape.text_frame.text.strip():
            assert (shape.left + shape.width / 2) / EMU == pytest.approx(axis, abs=0.003)


def test_welcome_legacy_is_byte_identical():
    prs = _welcome_prs({"chapter_name": "Kronos", "date": "07 October 2026"})
    _displace(prs.slides[0])
    before = _xml(prs)
    theme_runtime.apply_theme_palette(prs, LEGACY)
    assert _xml(prs) == before


def test_other_slides_with_text_and_a_picture_are_not_recentred():
    prs = _build("image_slide", {"title": "Door Prizes", "title_color": "black"}, _lt20())
    title = _shape_with_text(prs.slides[0], "Door Prizes")
    assert title.left == int(Inches(0.5))
