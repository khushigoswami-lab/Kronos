"""P3: BASE_LAYOUT recolours + re-fonts the finished deck from the theme palette."""
import os
import sys

import pytest
from lxml import etree
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE
from pptx.opc.constants import RELATIONSHIP_TYPE as RT
from pptx.util import Inches, Pt

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_runtime
from slide_templates import build_full_presentation
from theme import THEME_PATH

A = "http://schemas.openxmlformats.org/drawingml/2006/main"
NS = {"a": A, "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
      "c": "http://schemas.openxmlformats.org/drawingml/2006/chart"}

PALETTE = {"primary": "#3B48AE", "text": "#25282B", "muted": "#5D6268",
           "accent": "#E7621B", "background": "#FFFFFF"}


def _theme(palette=PALETTE, font=None, **kw):
    t = {"id": "lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT"}
    if palette is not None:
        t["palette"] = dict(palette)
    if font is not None:
        t["fontFamily"] = font
    t.update(kw)
    return t


def _x(element, path):
    """XPath with explicit prefixes: works for python-pptx and plain lxml elements."""
    return etree._Element.xpath(element, path, namespaces=NS)


def _srgb_vals(element, exclude_blip=False):
    path = ".//a:srgbClr[not(ancestor::a:blip)]" if exclude_blip else ".//a:srgbClr"
    return [e.get("val") for e in _x(element, path)]


def _synthetic_deck():
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    tb = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(4), Inches(1))
    run = tb.text_frame.paragraphs[0].add_run()
    run.text = "Hello"
    run.font.color.rgb = RGBColor(0xC8, 0x10, 0x2E)         # primary
    run.font.name = "Calibri"
    r2 = tb.text_frame.paragraphs[0].add_run()
    r2.text = "World"
    r2.font.color.rgb = RGBColor(0x22, 0x22, 0x22)          # text
    r3 = tb.text_frame.paragraphs[0].add_run()
    r3.text = "Muted"
    r3.font.color.rgb = RGBColor(0x66, 0x66, 0x66)          # muted
    r3.font.name = "Arial"

    box = slide.shapes.add_shape(1, Inches(1), Inches(3), Inches(2), Inches(1))
    box.fill.solid()
    box.fill.fore_color.rgb = RGBColor(0xCF, 0x20, 0x30)    # primary (second red)
    box.line.color.rgb = RGBColor(0x11, 0x18, 0x27)         # text
    box.line.width = Pt(2)

    keep = slide.shapes.add_shape(1, Inches(4), Inches(3), Inches(2), Inches(1))
    keep.fill.solid()
    keep.fill.fore_color.rgb = RGBColor(0xFF, 0x98, 0x00)   # semantic orange: untouched
    keep.line.color.rgb = RGBColor(0xBF, 0xBF, 0xBF)        # light grey: untouched

    rows = slide.shapes.add_table(1, 2, Inches(1), Inches(5), Inches(4), Inches(0.6))
    cell = rows.table.cell(0, 0)
    cell.fill.solid()
    cell.fill.fore_color.rgb = RGBColor(0x33, 0x41, 0x55)   # text
    cell.text_frame.paragraphs[0].add_run().text = "cell"
    cell.text_frame.paragraphs[0].runs[0].font.color.rgb = RGBColor(0x9E, 0x9E, 0x9E)  # muted
    cell2 = rows.table.cell(0, 1)
    cell2.fill.solid()
    cell2.fill.fore_color.rgb = RGBColor(0x4C, 0xAF, 0x50)  # semantic green: untouched

    data = CategoryChartData()
    data.categories = ["a", "b"]
    data.add_series("S", (1, 2))
    chart = slide.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(7), Inches(1),
                                   Inches(4), Inches(3), data).chart
    fill = chart.plots[0].series[0].format.fill
    fill.solid()
    fill.fore_color.rgb = RGBColor(0xC8, 0x10, 0x2E)        # primary in a chart part

    # an image with a duotone recolour effect: srgbClr inside a:blip must survive
    from PIL import Image
    import tempfile
    png = os.path.join(tempfile.mkdtemp(), "x.png")
    Image.new("RGB", (4, 4), "white").save(png)
    pic = slide.shapes.add_picture(png, Inches(8), Inches(5), Inches(1), Inches(1))
    blip = _x(pic._element, ".//a:blip")[0]
    duotone = etree.SubElement(blip, "{%s}duotone" % A)
    for val in ("C8102E", "FFFFFF"):
        etree.SubElement(duotone, "{%s}srgbClr" % A).set("val", val)

    # explicit scheme-colour reference + symbol / theme fonts
    sym = slide.shapes.add_textbox(Inches(1), Inches(6), Inches(3), Inches(0.5))
    p = sym.text_frame.paragraphs[0]
    for typeface in ("Wingdings", "Wingdings 2", "Wingdings3", "Symbol", "Webdings", "Verdana"):
        r = p.add_run()
        r.text = "x"
        rPr = r._r.get_or_add_rPr()
        etree.SubElement(rPr, "{%s}latin" % A).set("typeface", typeface)
    theme_ref = p.add_run()
    theme_ref.text = "t"
    etree.SubElement(theme_ref._r.get_or_add_rPr(), "{%s}latin" % A).set("typeface", "+mn-lt")
    cs = p.add_run()
    cs.text = "c"
    rpr = cs._r.get_or_add_rPr()
    etree.SubElement(rpr, "{%s}cs" % A).set("typeface", "Calibri")
    scheme = p.add_run()
    scheme.text = "s"
    sf = etree.SubElement(scheme._r.get_or_add_rPr(), "{%s}solidFill" % A)
    etree.SubElement(sf, "{%s}schemeClr" % A).set("val", "accent1")
    return prs


def _slide_xml(prs):
    return prs.slides[0]._element


def _chart_xml(prs):
    for rel in prs.slides[0].part.rels.values():
        if rel.reltype == RT.CHART:
            return rel.target_part._element
    raise AssertionError("no chart part")


def _theme_part_xml(prs):
    part = prs.slide_master.part.part_related_by(RT.THEME)
    return etree.fromstring(part.blob)


def test_base_colours_map_to_palette_roles_everywhere():
    prs = _synthetic_deck()
    theme_runtime.apply_theme_palette(prs, _theme())
    vals = _srgb_vals(_slide_xml(prs), exclude_blip=True)
    for old in ("C8102E", "CF2030", "222222", "111827", "334155", "666666", "9E9E9E"):
        assert old not in vals, old
    # primary x2, text x3 (run, line, cell fill), muted x2
    assert vals.count("3B48AE") == 2
    assert vals.count("25282B") == 3
    assert vals.count("5D6268") == 2
    chart_vals = _srgb_vals(_chart_xml(prs))
    assert "C8102E" not in chart_vals and "3B48AE" in chart_vals


def test_other_colours_and_image_recolour_effects_are_untouched():
    prs = _synthetic_deck()
    theme_runtime.apply_theme_palette(prs, _theme())
    vals = _srgb_vals(_slide_xml(prs), exclude_blip=True)
    for kept in ("FF9800", "BFBFBF", "4CAF50"):
        assert kept in vals
    assert _srgb_vals(_x(_slide_xml(prs), ".//a:blip")[0]) == ["C8102E", "FFFFFF"]


def test_matching_is_case_insensitive_and_output_is_uppercase_hex():
    prs = _synthetic_deck()
    for el in _x(_slide_xml(prs), ".//a:srgbClr[@val='C8102E'][not(ancestor::a:blip)]"):
        el.set("val", "c8102e")
    theme_runtime.apply_theme_palette(prs, _theme(palette={"primary": "#3b48ae"}))
    vals = _srgb_vals(_slide_xml(prs), exclude_blip=True)
    assert "c8102e" not in vals and "C8102E" not in vals
    assert "3B48AE" in vals


def test_null_palette_role_leaves_that_role_untouched():
    prs = _synthetic_deck()
    theme_runtime.apply_theme_palette(
        prs, _theme(palette={"primary": None, "text": "#25282B", "muted": None,
                             "accent": None, "background": None}))
    vals = _srgb_vals(_slide_xml(prs), exclude_blip=True)
    assert "C8102E" in vals and "CF2030" in vals          # primary untouched
    assert "666666" in vals and "9E9E9E" in vals          # muted untouched
    assert "222222" not in vals and "25282B" in vals      # text mapped


def test_invalid_palette_values_are_ignored_with_a_warning(caplog):
    prs = _synthetic_deck()
    with caplog.at_level("WARNING"):
        theme_runtime.apply_theme_palette(
            prs, _theme(palette={"primary": "red", "text": "#12", "muted": 5,
                                 "accent": None, "background": None}))
    vals = _srgb_vals(_slide_xml(prs), exclude_blip=True)
    assert "C8102E" in vals and "222222" in vals and "666666" in vals
    assert any("palette" in r.getMessage() for r in caplog.records)


def test_theme_colour_scheme_slots_in_the_map_follow_the_role():
    prs = _synthetic_deck()
    part = prs.slide_master.part.part_related_by(RT.THEME)
    xml = etree.fromstring(part.blob)
    accent1 = xml.find(".//a:clrScheme/a:accent1/a:srgbClr", NS)
    accent1.set("val", "C8102E")
    accent2 = xml.find(".//a:clrScheme/a:accent2/a:srgbClr", NS)
    accent2.set("val", "ED7D31")                       # not in the map: untouched
    part._blob = etree.tostring(xml, xml_declaration=True, encoding="UTF-8", standalone=True)
    theme_runtime.apply_theme_palette(prs, _theme())
    out = _theme_part_xml(prs)
    assert out.find(".//a:clrScheme/a:accent1/a:srgbClr", NS).get("val") == "3B48AE"
    assert out.find(".//a:clrScheme/a:accent2/a:srgbClr", NS).get("val") == "ED7D31"
    # system colours (dk1/lt1) are never touched
    assert out.find(".//a:clrScheme/a:dk1/a:sysClr", NS) is not None


def test_font_family_replaces_latin_and_cs_but_keeps_symbol_fonts_and_theme_refs():
    prs = _synthetic_deck()
    theme_runtime.apply_theme_palette(prs, _theme(font="Arial"))
    root = _slide_xml(prs)
    latin = [e.get("typeface") for e in _x(root, ".//a:latin")]
    assert "Calibri" not in latin and "Verdana" not in latin
    assert set(latin) == {"Arial", "Wingdings", "Wingdings 2", "Wingdings3", "Symbol", "Webdings", "+mn-lt"}
    cs = [e.get("typeface") for e in _x(root, ".//a:cs")]
    assert cs == ["Arial"]
    fonts = _x(_theme_part_xml(prs), ".//a:fontScheme/*[self::a:majorFont or self::a:minorFont]/a:latin")
    assert [f.get("typeface") for f in fonts] == ["Arial", "Arial"]


def test_font_family_also_applies_to_chart_text():
    prs = _synthetic_deck()
    [shape for shape in prs.slides[0].shapes if shape.has_chart][0].chart.font.name = "Calibri"
    assert {e.get("typeface") for e in _x(_chart_xml(prs), ".//a:latin")} == {"Calibri"}
    theme_runtime.apply_theme_palette(prs, _theme(font="Arial"))
    assert {e.get("typeface") for e in _x(_chart_xml(prs), ".//a:latin")} == {"Arial"}


def test_no_font_family_leaves_fonts_alone():
    prs = _synthetic_deck()
    before = [e.get("typeface") for e in _x(_slide_xml(prs), ".//a:latin")]
    theme_runtime.apply_theme_palette(prs, _theme(font=None))
    after = [e.get("typeface") for e in _x(_slide_xml(prs), ".//a:latin")]
    assert before == after
    minor = _theme_part_xml(prs).find(".//a:fontScheme/a:minorFont/a:latin", NS).get("typeface")
    assert minor != "Arial"


def test_legacy_and_junk_themes_are_a_no_op():
    for value in (None, {}, {"chromeMode": "LEGACY", "palette": PALETTE, "fontFamily": "Arial"}, "x"):
        prs = _synthetic_deck()
        before = etree.tostring(_slide_xml(prs))
        theme_blob = prs.slide_master.part.part_related_by(RT.THEME).blob
        theme_runtime.apply_theme_palette(prs, value)
        assert etree.tostring(_slide_xml(prs)) == before
        assert prs.slide_master.part.part_related_by(RT.THEME).blob == theme_blob


def test_empty_deck_and_missing_palette_do_not_fail():
    prs = Presentation(THEME_PATH)
    theme_runtime.apply_theme_palette(prs, _theme())
    theme_runtime.apply_theme_palette(prs, _theme(palette=None, font=None))


def test_lt19_base_roles_is_the_only_place_lt19_colours_are_listed():
    roles = theme_runtime.LT19_BASE_ROLES
    assert roles["primary"] == ("C8102E", "CF2030")
    assert roles["text"] == ("222222", "111827", "334155", "333333")
    assert roles["muted"] == ("666666", "9E9E9E")
    source = open(os.path.join(PPT_SERVICE_DIR, "theme_runtime.py"), encoding="utf8").read()
    for hex_value in ("C8102E", "CF2030", "222222", "111827", "334155", "333333", "666666", "9E9E9E"):
        assert source.count(hex_value) == 1, hex_value


def test_build_full_presentation_applies_the_palette_after_building(tmp_path):
    from PIL import Image
    bg = tmp_path / "bg.png"
    Image.new("RGB", (16, 9), "white").save(bg)
    theme = _theme(font="Arial", background={"assetId": "bg", "fit": "stretch"})
    cfg = [{"template": "title_only", "data": {"title": "Chapter Agenda"}, "_origin_id": "t"}]
    out = tmp_path / "themed.pptx"
    build_full_presentation(cfg, output_path=str(out), chapter_theme=theme,
                            asset_lookup={"bg": str(bg)}, chapter_id="k", kronos_chapter_id="k")
    themed = Presentation(str(out))
    root = themed.slides[0]._element
    assert "C8102E" not in _srgb_vals(root, exclude_blip=True)
    assert "3B48AE" in _srgb_vals(root, exclude_blip=True)
    assert {e.get("typeface") for e in _x(root, ".//a:latin")} <= {"Arial", "+mn-lt", "+mj-lt"}

    # LEGACY: same build keeps the LT19 red
    legacy_out = tmp_path / "legacy.pptx"
    build_full_presentation(cfg, output_path=str(legacy_out),
                            chapter_theme={"id": "x", "name": "x", "chromeMode": "LEGACY",
                                           "palette": PALETTE, "fontFamily": "Arial"},
                            asset_lookup={"bg": str(bg)}, chapter_id="k", kronos_chapter_id="k")
    legacy = Presentation(str(legacy_out))
    assert "C8102E" in _srgb_vals(legacy.slides[0]._element, exclude_blip=True)
