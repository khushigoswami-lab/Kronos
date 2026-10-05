"""P2: BASE_LAYOUT paints the theme chrome into the base slide layout.

Layout inventory (kronos_theme.pptx): every slide builder, the linked-layout and
bound-layout paths, and /generate-presentation's chrome slides use layout 11
("1_Title Only"). It is the only layout carrying chrome: two pictures (footer
band, header band) plus a blipFill background. Layout 6 ("Blank", used by
/generate-presentation for slides with their own background) carries none.
"""
import copy
import io
import logging
import os
import sys

import pytest
from lxml import etree
from PIL import Image
from pptx import Presentation
from pptx.oxml.ns import qn

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_runtime
from slide_templates import build_full_presentation
from theme import THEME_PATH, SLIDE_W, SLIDE_H

EMU = 914400
CHROME_LAYOUT = 11


def _deck(*args, **kwargs):
    """build_full_presentation returns a BytesIO without output_path: reopen it."""
    return Presentation(build_full_presentation(*args, **kwargs))


def _png(path, size=(64, 36), color=(10, 20, 30)):
    Image.new("RGB", size, color).save(path, "PNG")
    return str(path)


def _blob(path):
    with open(path, "rb") as fh:
        return fh.read()


@pytest.fixture
def assets(tmp_path):
    files = {
        "bg": _png(tmp_path / "bg.png", (1600, 900), (59, 72, 174)),
        "sq": _png(tmp_path / "square.png", (1000, 1000), (1, 2, 3)),
        "hdr": _png(tmp_path / "hdr.png", (1000, 60), (200, 0, 0)),
        "ftr": _png(tmp_path / "ftr.png", (1000, 40), (0, 200, 0)),
        "logo": _png(tmp_path / "logo.png", (200, 100), (0, 0, 200)),
    }
    return files


def _lookup(assets):
    return {"bg-1": assets["bg"], "sq": assets["sq"], "hdr": assets["hdr"],
            "ftr": assets["ftr"], "logo": assets["logo"]}


def _theme(**kw):
    base = {"id": "p-lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT",
            "background": {"assetId": "bg-1", "fit": "stretch"}}
    base.update(kw)
    return base


def _base_prs():
    prs = Presentation(THEME_PATH)
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    return prs


def _layout_pics(layout):
    return layout._element.xpath("./p:cSld/p:spTree/p:pic")


def _bg(layout):
    found = layout._element.xpath("./p:cSld/p:bg")
    return found[0] if found else None


def _pic_blob(layout, pic):
    rid = pic.xpath(".//a:blip/@r:embed")[0]
    return layout.part.related_part(rid).blob


def _bg_blob(layout):
    rid = _bg(layout).xpath(".//a:blip/@r:embed")[0]
    return layout.part.related_part(rid).blob


def _geom(pic):
    off = pic.xpath(".//a:off")[0]
    ext = pic.xpath(".//a:ext")[0]
    return (int(off.get("x")), int(off.get("y")), int(ext.get("cx")), int(ext.get("cy")))


# ── baseline facts the commit message documents ──────────────────────────────

def test_only_layout_11_carries_chrome_in_the_base_deck():
    prs = _base_prs()
    carriers = [i for i, l in enumerate(prs.slide_layouts)
                if _layout_pics(l) or _bg(l) is not None]
    assert carriers == [CHROME_LAYOUT]


# ── apply_theme_to_base ──────────────────────────────────────────────────────

def test_legacy_and_junk_themes_leave_the_base_untouched(assets):
    for value in (None, {}, {"chromeMode": "LEGACY", "background": {"assetId": "bg-1"}}, "x"):
        prs = _base_prs()
        before = [etree.tostring(l._element) for l in prs.slide_layouts]
        theme_runtime.apply_theme_to_base(prs, value, _lookup(assets))
        assert [etree.tostring(l._element) for l in prs.slide_layouts] == before


def test_background_replaces_old_chrome_pictures_and_background(assets):
    prs = _base_prs()
    theme_runtime.apply_theme_to_base(prs, _theme(), _lookup(assets))
    layout = prs.slide_layouts[CHROME_LAYOUT]
    assert _layout_pics(layout) == []
    assert _bg_blob(layout) == _blob(assets["bg"])
    assert layout._element.xpath("./p:cSld/p:bg/p:bgPr/a:blipFill/a:stretch/a:fillRect")
    assert not layout._element.xpath("./p:cSld/p:bg/p:bgPr/a:blipFill/a:srcRect")
    # p:bg must still precede the shape tree
    children = [etree.QName(c).localname for c in layout._element.xpath("./p:cSld/*")]
    assert children.index("bg") < children.index("spTree")


def test_old_lt19_images_are_dropped_from_the_package(assets, tmp_path):
    prs = _base_prs()
    old_blobs = {rel.target_part.blob for rel in prs.slide_layouts[CHROME_LAYOUT].part.rels.values()
                 if rel.reltype.endswith("/image")}
    assert len(old_blobs) == 3
    theme_runtime.apply_theme_to_base(prs, _theme(), _lookup(assets))
    out = tmp_path / "out.pptx"
    prs.save(out)
    saved = Presentation(str(out))
    blobs = {rel.target_part.blob for l in saved.slide_layouts for rel in l.part.rels.values()
             if rel.reltype.endswith("/image")}
    assert blobs == {_blob(assets["bg"])}
    assert not (blobs & old_blobs)


def test_null_background_becomes_plain_white(assets):
    prs = _base_prs()
    theme_runtime.apply_theme_to_base(prs, _theme(background=None), _lookup(assets))
    layout = prs.slide_layouts[CHROME_LAYOUT]
    assert _layout_pics(layout) == []
    assert not layout._element.xpath("./p:cSld/p:bg//a:blip")
    assert layout._element.xpath("./p:cSld/p:bg/p:bgPr/a:solidFill/a:srgbClr/@val") == ["FFFFFF"]


def test_cover_fit_crops_to_fill_the_slide(assets):
    prs = _base_prs()
    lookup = _lookup(assets)
    lookup["bg-1"] = assets["sq"]          # 1:1 image on a 16:9 slide -> crop top/bottom
    theme_runtime.apply_theme_to_base(
        prs, _theme(background={"assetId": "bg-1", "fit": "cover"}), lookup)
    src = prs.slide_layouts[CHROME_LAYOUT]._element.xpath("//p:bg//a:srcRect")[0]
    visible = (SLIDE_H / SLIDE_W)               # fraction of image height shown
    expected = round((1 - visible) / 2 * 100000)
    assert src.get("l") in (None, "0") and src.get("r") in (None, "0")
    assert abs(int(src.get("t")) - expected) <= 1
    assert abs(int(src.get("b")) - expected) <= 1


def test_cover_fit_of_a_wider_image_crops_left_and_right(assets, tmp_path):
    wide = _png(tmp_path / "wide.png", (3000, 900))
    prs = _base_prs()
    theme_runtime.apply_theme_to_base(
        prs, _theme(background={"assetId": "wide", "fit": "cover"}), {"wide": wide})
    src = prs.slide_layouts[CHROME_LAYOUT]._element.xpath("//p:bg//a:srcRect")[0]
    slide_aspect = SLIDE_W / SLIDE_H
    expected = round((1 - slide_aspect / (3000 / 900)) / 2 * 100000)
    assert abs(int(src.get("l")) - expected) <= 1 and abs(int(src.get("r")) - expected) <= 1
    assert src.get("t") in (None, "0")


def test_header_footer_and_logos_are_placed_and_ordered(assets):
    prs = _base_prs()
    theme = _theme(
        header={"assetId": "hdr", "heightIn": 0.6, "opacity": 1},
        footer={"assetId": "ftr", "heightIn": 0.4, "opacity": 0.5},
        logos=[{"assetId": "logo", "xIn": 11.0, "yIn": 0.2, "widthIn": 2.0, "opacity": 0.25},
               {"assetId": "logo", "xIn": 1.0, "yIn": 2.0, "widthIn": 1.0, "opacity": 1}],
    )
    theme_runtime.apply_theme_to_base(prs, theme, _lookup(assets))
    layout = prs.slide_layouts[CHROME_LAYOUT]
    pics = _layout_pics(layout)
    assert [p.xpath("./p:nvPicPr/p:cNvPr/@name")[0] for p in pics] == [
        "Theme Footer", "Theme Header", "Theme Logo 1", "Theme Logo 2"]
    footer, header, logo1, logo2 = pics
    assert _geom(header) == (0, 0, int(SLIDE_W), int(0.6 * EMU))
    assert _geom(footer) == (0, int(SLIDE_H) - int(0.4 * EMU), int(SLIDE_W), int(0.4 * EMU))
    assert _geom(logo1) == (int(11.0 * EMU), int(0.2 * EMU), int(2.0 * EMU), int(1.0 * EMU))
    assert _geom(logo2) == (int(1.0 * EMU), int(2.0 * EMU), int(1.0 * EMU), int(0.5 * EMU))
    assert _pic_blob(layout, header) == _blob(assets["hdr"])
    assert _pic_blob(layout, footer) == _blob(assets["ftr"])
    # opacity -> alphaModFix only when < 1
    assert header.xpath(".//a:blip/a:alphaModFix") == []
    assert footer.xpath(".//a:blip/a:alphaModFix/@amt") == ["50000"]
    assert logo1.xpath(".//a:blip/a:alphaModFix/@amt") == ["25000"]
    assert logo2.xpath(".//a:blip/a:alphaModFix") == []
    # shape ids unique
    ids = layout._element.xpath("//p:cNvPr/@id")
    assert len(ids) == len(set(ids))


def test_header_and_footer_defaults_when_height_is_unusable(assets):
    prs = _base_prs()
    theme = _theme(header={"assetId": "hdr", "heightIn": "bad", "opacity": 1},
                   footer={"assetId": "ftr", "heightIn": None, "opacity": 1})
    theme_runtime.apply_theme_to_base(prs, theme, _lookup(assets))
    footer, header = _layout_pics(prs.slide_layouts[CHROME_LAYOUT])
    assert _geom(header)[3] == int(0.6 * EMU)
    assert _geom(footer)[3] == int(0.4 * EMU)


def test_other_layouts_are_untouched(assets):
    prs = _base_prs()
    before = [etree.tostring(l._element) for l in prs.slide_layouts]
    theme_runtime.apply_theme_to_base(
        prs, _theme(header={"assetId": "hdr", "heightIn": 0.6, "opacity": 1}), _lookup(assets))
    after = [etree.tostring(l._element) for l in prs.slide_layouts]
    assert [i for i in range(len(before)) if before[i] != after[i]] == [CHROME_LAYOUT]


def test_apply_does_not_mutate_the_theme_file_on_disk(assets):
    prs = _base_prs()
    theme_runtime.apply_theme_to_base(prs, _theme(), _lookup(assets))
    fresh = _base_prs()
    assert len(_layout_pics(fresh.slide_layouts[CHROME_LAYOUT])) == 2


# ── failure behaviour: never raise, never fall back to LT19 artwork ──────────

def test_missing_and_unreadable_assets_are_skipped_with_warnings(assets, tmp_path, caplog):
    garbage = tmp_path / "garbage.png"
    garbage.write_bytes(b"not an image")
    lookup = {"hdr": assets["hdr"], "junk": str(garbage), "gone": str(tmp_path / "gone.png")}
    theme = _theme(
        background={"assetId": "absent-from-lookup", "fit": "stretch"},
        header={"assetId": "hdr", "heightIn": 0.6, "opacity": 1},
        footer={"assetId": "gone", "heightIn": 0.4, "opacity": 1},
        logos=[{"assetId": "junk", "xIn": 1, "yIn": 1, "widthIn": 1, "opacity": 1},
               {"assetId": "nope", "xIn": 1, "yIn": 1, "widthIn": 1, "opacity": 1}],
    )
    prs = _base_prs()
    with caplog.at_level(logging.WARNING):
        theme_runtime.apply_theme_to_base(prs, theme, lookup)
    layout = prs.slide_layouts[CHROME_LAYOUT]
    names = [p.xpath("./p:nvPicPr/p:cNvPr/@name")[0] for p in _layout_pics(layout)]
    assert names == ["Theme Header"]                       # only the valid piece
    assert not layout._element.xpath("./p:cSld/p:bg//a:blip")   # no LT19 raster either
    assert layout._element.xpath("./p:cSld/p:bg/p:bgPr/a:solidFill/a:srgbClr/@val") == ["FFFFFF"]
    warnings = [r.getMessage() for r in caplog.records if r.levelno == logging.WARNING]
    assert len(warnings) == 4      # background, footer, logo 1, logo 2


# ── slides built on the chrome layout ────────────────────────────────────────

def _slide_texts(slide):
    return [s.text_frame.text for s in slide.shapes if s.has_text_frame]


def test_legacy_builder_slides_render_on_the_themed_layout(assets):
    theme = _theme(header={"assetId": "hdr", "heightIn": 0.6, "opacity": 1})
    prs = _deck(
        [{"template": "title_only", "data": {"title": "Chapter Agenda"}, "_origin_id": "t"},
         {"template": "text_content", "data": {"title": "Notes", "body": "Hello"}, "_origin_id": "n"}],
        chapter_theme=theme, asset_lookup=_lookup(assets), chapter_id="k", kronos_chapter_id="k")
    assert len(prs.slides) == 2
    for slide in prs.slides:
        layout = slide.slide_layout
        assert _bg_blob(layout) == _blob(assets["bg"])
        assert [p.xpath("./p:nvPicPr/p:cNvPr/@name")[0] for p in _layout_pics(layout)] == ["Theme Header"]
    assert "Chapter Agenda" in " ".join(_slide_texts(prs.slides[0]))


def test_legacy_mode_builds_keep_the_old_chrome(assets):
    prs = _deck(
        [{"template": "title_only", "data": {"title": "x"}, "_origin_id": "t"}],
        chapter_theme={"id": "c", "name": "LT19", "chromeMode": "LEGACY"},
        asset_lookup=_lookup(assets), chapter_id="k", kronos_chapter_id="k")
    layout = prs.slides[0].slide_layout
    assert len(_layout_pics(layout)) == 2
    assert _bg(layout) is not None


def _weekly_doc():
    def slot(name, kind, box, **kw):
        return {"id": f"slot-{name}", "name": name, "kind": kind,
                "bbox": dict(zip(("x", "y", "w", "h"), box)), **kw}
    return {"version": 1, "templateKey": "weekly_presentation",
            "slots": [slot("title", "title", (0.5, 0.2, 12, 0.8)),
                      slot("photo", "photo_grid", (0.8, 1.5, 4.2, 4.4), photoShape="rect"),
                      slot("name", "names", (5.4, 1.8, 7, 0.8)),
                      slot("category", "body", (5.4, 2.7, 7, 0.7)),
                      slot("company", "body", (5.4, 3.5, 7, 0.7)),
                      slot("next_presenter", "body", (0.5, 6.2, 12.333, 0.6))],
            "background": {"type": "theme"}, "elements": []}


def test_linked_layout_slides_render_on_the_themed_layout(assets):
    theme = _theme(footer={"assetId": "ftr", "heightIn": 0.4, "opacity": 1})
    prs = _deck(
        [{"template": "weekly_presentation",
          "data": {"title": "Weekly", "name": "A B", "business_type": "Loans",
                   "company": "Co", "timer": 30, "next_presenter": "C D"},
          "_origin_id": "weekly"}],
        chapter_theme=theme, asset_lookup=_lookup(assets),
        resolved_layouts={"weekly": _weekly_doc()}, linked_layout_keys=["weekly"],
        chapter_id="chapter-a", kronos_chapter_id="reference")
    layout = prs.slides[0].slide_layout
    assert _bg_blob(layout) == _blob(assets["bg"])
    assert [p.xpath("./p:nvPicPr/p:cNvPr/@name")[0] for p in _layout_pics(layout)] == ["Theme Footer"]


# ── master-document path ─────────────────────────────────────────────────────

def _doc(background, elements=()):
    return {"version": 1, "templateKey": "title_only", "background": background,
            "slots": [], "elements": list(elements)}


def _shape_count_with(background, assets, elements=(), theme=None):
    prs = _deck(
        [{"template": "blank", "data": {}, "_origin_id": "d"}],
        chapter_theme=theme or _theme(), asset_lookup=_lookup(assets),
        resolved_layouts={"d": _doc(background, elements)}, chapter_id="k", kronos_chapter_id="k")
    return prs.slides[0]


def test_theme_background_documents_draw_nothing_over_the_layout_chrome(assets):
    plain = _shape_count_with(None, assets)
    themed = _shape_count_with({"type": "theme"}, assets)
    assert len(themed.shapes) == len(plain.shapes)
    assert [s for s in themed.shapes if s.shape_type == 13] == []   # no PICTURE


def test_seed_chrome_backgrounds_and_elements_are_not_repainted(assets):
    seed_img = {"id": "h", "type": "image", "assetId": "_seed/kronos-header",
                "bbox": {"x": 0, "y": 0, "w": 13.333, "h": 0.6}}
    lookup_doc = _doc({"type": "image", "assetId": "_seed/kronos-bg", "fit": "cover"}, [seed_img])
    prs = _deck(
        [{"template": "blank", "data": {}, "_origin_id": "d"}],
        chapter_theme=_theme(), asset_lookup={**_lookup(assets), "_seed/kronos-bg": assets["bg"],
                                              "_seed/kronos-header": assets["hdr"]},
        resolved_layouts={"d": lookup_doc}, chapter_id="k", kronos_chapter_id="k")
    assert [s for s in prs.slides[0].shapes if s.shape_type == 13] == []


def test_saved_deck_round_trips_with_valid_xml(assets, tmp_path):
    theme = _theme(header={"assetId": "hdr", "heightIn": 0.6, "opacity": 0.8},
                   logos=[{"assetId": "logo", "xIn": 1, "yIn": 1, "widthIn": 1, "opacity": 1}])
    out = tmp_path / "deck.pptx"
    build_full_presentation(
        [{"template": "title_only", "data": {"title": "x"}, "_origin_id": "t"}],
        output_path=str(out), chapter_theme=theme, asset_lookup=_lookup(assets),
        chapter_id="k", kronos_chapter_id="k")
    reopened = Presentation(str(out))
    assert len(reopened.slides) == 1
    layout = reopened.slides[0].slide_layout
    assert len(_layout_pics(layout)) == 2


# ── custom export route ──────────────────────────────────────────────────────

def test_generate_presentation_route_applies_theme_chrome(assets, tmp_path, monkeypatch):
    import app as app_module
    app_module.app.config["TESTING"] = True
    monkeypatch.setattr(app_module, "DOWNLOADS_DIR", str(tmp_path))
    resp = app_module.app.test_client().post("/generate-presentation", json={
        "slides": [{"elements": []}], "asset_lookup": _lookup(assets),
        "chapter_theme": _theme(header={"assetId": "hdr", "heightIn": 0.6, "opacity": 1}),
    })
    assert resp.status_code == 200, resp.get_data(as_text=True)
    prs = Presentation(os.path.join(str(tmp_path), resp.get_json()["filename"]))
    layout = prs.slides[0].slide_layout
    assert [p.xpath("./p:nvPicPr/p:cNvPr/@name")[0] for p in _layout_pics(layout)] == ["Theme Header"]
    assert _bg_blob(layout) == _blob(assets["bg"])
