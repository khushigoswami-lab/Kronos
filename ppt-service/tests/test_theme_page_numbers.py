"""P4: theme page numbers (BASE_LAYOUT only, last build step)."""
import logging
import os
import sys

import pytest
from PIL import Image
from pptx import Presentation

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_runtime
from slide_templates import build_full_presentation
from theme import THEME_PATH

EMU = 914400
NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main",
      "p": "http://schemas.openxmlformats.org/presentationml/2006/main"}


def _page_number(**kw):
    base = {"xIn": 12.062, "yIn": 6.896, "widthIn": 0.573, "heightIn": 0.292, "fontSizePt": 20,
            "color": "#FFFFFF", "bold": False, "align": "right", "minDigits": 2, "icon": None}
    base.update(kw)
    return base


def _theme(page_number=None, **kw):
    t = {"id": "lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT",
         "pageNumber": page_number if page_number is not None else _page_number()}
    t.update(kw)
    return t


def _deck(count):
    prs = Presentation(THEME_PATH)
    for _ in range(count):
        prs.slides.add_slide(prs.slide_layouts[11])
    return prs


def _boxes(slide):
    return [s for s in slide.shapes if s.name == "Page Number"]


def _x(el, path):
    return etree_xpath(el, path)


def etree_xpath(el, path):
    from lxml import etree
    return etree._Element.xpath(el, path, namespaces=NS)


def test_every_slide_gets_a_sequential_zero_padded_number_box():
    prs = _deck(3)
    theme_runtime.add_page_numbers(prs, _theme(), {})
    for index, slide in enumerate(prs.slides, start=1):
        boxes = _boxes(slide)
        assert len(boxes) == 1
        assert boxes[0].text_frame.text == f"{index:02d}"


def test_box_geometry_and_text_style():
    prs = _deck(1)
    theme_runtime.add_page_numbers(
        prs, _theme(_page_number(color="#E7621B", bold=True, fontSizePt=18, align="center")), {})
    box = _boxes(prs.slides[0])[0]
    assert (box.left, box.top, box.width, box.height) == (
        round(12.062 * EMU), round(6.896 * EMU), round(0.573 * EMU), round(0.292 * EMU))
    el = box._element
    body = _x(el, ".//a:bodyPr")[0]
    assert body.get("wrap") == "none"
    assert body.get("anchor") == "ctr"
    assert [body.get(k) for k in ("lIns", "tIns", "rIns", "bIns")] == ["0", "0", "0", "0"]
    assert _x(el, ".//a:bodyPr/a:noAutofit")
    para = _x(el, ".//a:p")[0]
    assert _x(para, "./a:pPr/@algn") == ["ctr"]
    run_props = _x(el, ".//a:r/a:rPr")[0]
    assert run_props.get("sz") == "1800"
    assert run_props.get("b") == "1"
    assert _x(run_props, "./a:solidFill/a:srgbClr/@val") == ["E7621B"]


@pytest.mark.parametrize("align, expected", [("left", "l"), ("center", "ctr"), ("right", "r")])
def test_alignment_values(align, expected):
    prs = _deck(1)
    theme_runtime.add_page_numbers(prs, _theme(_page_number(align=align)), {})
    assert _x(_boxes(prs.slides[0])[0]._element, ".//a:pPr/@algn") == [expected]


def test_bold_false_is_explicit_and_font_defaults_to_the_theme_font():
    prs = _deck(1)
    theme_runtime.add_page_numbers(prs, _theme(), {})
    run_props = _x(_boxes(prs.slides[0])[0]._element, ".//a:r/a:rPr")[0]
    assert run_props.get("b") == "0"
    assert not _x(run_props, "./a:latin")


def test_font_family_is_used_when_the_theme_sets_one():
    prs = _deck(1)
    theme_runtime.add_page_numbers(prs, _theme(fontFamily="Arial"), {})
    run_props = _x(_boxes(prs.slides[0])[0]._element, ".//a:r/a:rPr")[0]
    assert _x(run_props, "./a:latin/@typeface") == ["Arial"]


@pytest.mark.parametrize("digits, slide_no, expected", [(1, 5, "5"), (2, 5, "05"), (3, 5, "005"),
                                                        (2, 120, "120")])
def test_padding_never_truncates(digits, slide_no, expected):
    prs = _deck(slide_no)
    theme_runtime.add_page_numbers(prs, _theme(_page_number(minDigits=digits)), {})
    assert _boxes(prs.slides[slide_no - 1])[0].text_frame.text == expected


def test_three_digit_numbers_fit_the_lt20_box_without_shrinking():
    prs = _deck(100)
    theme_runtime.add_page_numbers(prs, _theme(), {})
    box = _boxes(prs.slides[99])[0]
    assert box.text_frame.text == "100"
    assert _x(box._element, ".//a:r/a:rPr/@sz") == ["2000"]


def test_a_box_too_narrow_for_its_digits_shrinks_the_font_instead_of_wrapping():
    prs = _deck(100)
    theme_runtime.add_page_numbers(prs, _theme(_page_number(widthIn=0.3)), {})
    box = _boxes(prs.slides[99])[0]
    assert box.text_frame.text == "100"
    size = int(_x(box._element, ".//a:r/a:rPr/@sz")[0]) / 100
    assert 6 <= size < 20
    assert 3 * 0.56 * size / 72 <= 0.3 + 1e-6


def test_box_is_the_top_most_shape():
    prs = _deck(1)
    slide = prs.slides[0]
    slide.shapes.add_textbox(0, 0, EMU, EMU)
    theme_runtime.add_page_numbers(prs, _theme(), {})
    assert list(slide.shapes)[-1].name == "Page Number"


def test_icon_is_added_with_its_own_box(tmp_path):
    icon = tmp_path / "arrow.png"
    Image.new("RGBA", (30, 40), (231, 98, 27, 255)).save(icon)
    pn = _page_number(icon={"assetId": "arrow", "xIn": 12.688, "yIn": 6.66, "widthIn": 0.253,
                            "heightIn": 0.333})
    prs = _deck(2)
    theme_runtime.add_page_numbers(prs, _theme(pn), {"arrow": str(icon)})
    for slide in prs.slides:
        icons = [s for s in slide.shapes if s.name == "Page Number Icon"]
        assert len(icons) == 1
        pic = icons[0]
        assert pic.shape_type == 13
        assert (pic.left, pic.top, pic.width, pic.height) == (
            round(12.688 * EMU), round(6.66 * EMU), round(0.253 * EMU), round(0.333 * EMU))
        assert pic.image.blob == icon.read_bytes()
        assert len(_boxes(slide)) == 1


def test_missing_icon_asset_is_skipped_with_a_warning(caplog):
    pn = _page_number(icon={"assetId": "gone", "xIn": 1, "yIn": 1, "widthIn": 1, "heightIn": 1})
    prs = _deck(1)
    with caplog.at_level(logging.WARNING):
        theme_runtime.add_page_numbers(prs, _theme(pn), {"gone": "/nonexistent/arrow.png"})
    assert len(_boxes(prs.slides[0])) == 1
    assert not [s for s in prs.slides[0].shapes if s.name == "Page Number Icon"]
    assert any("icon" in r.getMessage() for r in caplog.records)


def test_unreadable_icon_asset_is_skipped(tmp_path, caplog):
    junk = tmp_path / "junk.png"
    junk.write_bytes(b"nope")
    pn = _page_number(icon={"assetId": "j", "xIn": 1, "yIn": 1, "widthIn": 1, "heightIn": 1})
    prs = _deck(1)
    with caplog.at_level(logging.WARNING):
        theme_runtime.add_page_numbers(prs, _theme(pn), {"j": str(junk)})
    assert len(_boxes(prs.slides[0])) == 1
    assert not [s for s in prs.slides[0].shapes if s.name == "Page Number Icon"]


def test_no_page_numbers_without_settings_or_outside_base_layout():
    for theme in ({"id": "t", "name": "t", "chromeMode": "BASE_LAYOUT", "pageNumber": None},
                  {"id": "t", "name": "t", "chromeMode": "BASE_LAYOUT"},
                  {"id": "t", "name": "t", "chromeMode": "LEGACY", "pageNumber": _page_number()},
                  None, {}, "x"):
        prs = _deck(2)
        before = [len(list(s.shapes)) for s in prs.slides]
        theme_runtime.add_page_numbers(prs, theme, {})
        assert [len(list(s.shapes)) for s in prs.slides] == before


def test_page_number_is_the_last_step_so_its_colour_is_not_recoloured(tmp_path):
    """A page-number colour that equals an LT19 base colour must survive the palette pass."""
    bg = tmp_path / "bg.png"
    Image.new("RGB", (16, 9), "white").save(bg)
    theme = _theme(_page_number(color="#222222"),
                   palette={"primary": "#3B48AE", "text": "#25282B", "muted": "#5D6268",
                            "accent": None, "background": None})
    out = tmp_path / "deck.pptx"
    build_full_presentation(
        [{"template": "title_only", "data": {"title": "A"}, "_origin_id": "a"},
         {"template": "title_only", "data": {"title": "B"}, "_origin_id": "b"}],
        output_path=str(out), chapter_theme=theme, asset_lookup={"bg": str(bg)},
        chapter_id="k", kronos_chapter_id="k")
    deck = Presentation(str(out))
    assert [_boxes(s)[0].text_frame.text for s in deck.slides] == ["01", "02"]
    assert _x(_boxes(deck.slides[0])[0]._element, ".//a:r/a:rPr/a:solidFill/a:srgbClr/@val") == ["222222"]


def test_legacy_build_has_no_page_numbers(tmp_path):
    out = tmp_path / "legacy.pptx"
    build_full_presentation(
        [{"template": "title_only", "data": {"title": "A"}, "_origin_id": "a"}],
        output_path=str(out),
        chapter_theme={"id": "x", "name": "x", "chromeMode": "LEGACY", "pageNumber": _page_number()},
        chapter_id="k", kronos_chapter_id="k")
    assert not _boxes(Presentation(str(out)).slides[0])


def test_generate_presentation_route_adds_page_numbers(tmp_path, monkeypatch):
    import app as app_module
    app_module.app.config["TESTING"] = True
    monkeypatch.setattr(app_module, "DOWNLOADS_DIR", str(tmp_path))
    resp = app_module.app.test_client().post("/generate-presentation", json={
        "slides": [{"elements": []}, {"elements": []}], "chapter_theme": _theme()})
    assert resp.status_code == 200, resp.get_data(as_text=True)
    deck = Presentation(os.path.join(str(tmp_path), resp.get_json()["filename"]))
    assert [_boxes(s)[0].text_frame.text for s in deck.slides] == ["01", "02"]
