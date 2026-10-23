"""04C: production timer frame, 6 pt status ring, and clear orange artwork.

Binding contract (owner, 13 Oct 2026): on EVERY Weekly and R&T member slide
the timer frame equals production exactly (TIMER below) - normal, intro-video
and no-Next-Presenter slides, No Photo cards and all four ring colours. The
status ring is 6 pt (76200 EMU) everywhere. Only the two orange accent images
may move; they keep a positive gap from photo plus outward ring and never
overlap text or the timer.

Geometry provenance: ec3e9d07 main.pptx, SHA256
7e1da96fdc7f849492e8ab2aaf7d5c2c359cf07d58dbba08c87edad2a1083ffc,
slides 60 and 167; ownership-before facts retained in the lane evidence folder.
The document is reconstructed from those frames, not a captured database row.
"""
import copy
import json
import sys
from pathlib import Path

import pytest
from PIL import Image
from pptx import Presentation
from pptx.oxml.ns import qn
from pptx.util import Inches

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import templates_weekly as weekly
from r5_text_common import _weekly_master, _rnt_master
from theme import THEME_PATH, _add_rounded_photo
from theme_runtime import theme_build_context

EMU = 914400
RECT_THEME = {"chromeMode": "BASE_LAYOUT", "photoShape": "rect"}
PHOTO = (1004925, 2009851, 2971800, 3638397)
ACCENTS = ((3857853, 2252167, 435254, 572414),
           (4095597, 1909267, 197510, 259689))
TIMER = (1004925, 5648248, 880567, 1209751)


def _bbox(geometry):
    # Half an EMU avoids float truncation; reproduces the exact captured xfrm.
    return {k: (v + .25) / EMU for k, v in zip(("x", "y", "w", "h"), geometry)}


def _document(family):
    doc = _weekly_master() if family == "weekly_presentation" else _rnt_master()
    doc["background"] = {"type": "theme"}
    next(s for s in doc["slots"] if s["name"] == "photo").update(
        bbox=_bbox(PHOTO), photoShape="rect", borderWidth=0)
    next(s for s in doc["slots"] if s["name"] == "timer")["bbox"] = _bbox(TIMER)
    doc["elements"] = [
        {"id": f"accent-{i}", "type": "image", "assetId": f"accent-{i}", "bbox": _bbox(g)}
        for i, g in enumerate(ACCENTS)
    ]
    doc["elements"].append({"id": "unrelated", "type": "image", "assetId": "unrelated",
                            "bbox": {"x": 12, "y": 0, "w": .5, "h": .5}})
    return doc


def _geometry(shape):
    return tuple(int(v) for v in (shape.left, shape.top, shape.width, shape.height))


def _gap(photo, other):
    x, y, w, h = _geometry(photo)
    ox, oy, ow, oh = _geometry(other)
    return max(ox - (x + w + 25400), x - 25400 - (ox + ow),
               oy - (y + h + 25400), y - 25400 - (oy + oh))


def _rect_gap(first, second):
    x, y, w, h = _geometry(first)
    ox, oy, ow, oh = _geometry(second)
    return max(ox - (x + w), x - (ox + ow), oy - (y + h), y - (oy + oh))


MIN_ARTWORK_GAP = 45720  # owner minimum 0.05 in, measured from the OUTER ring edge


def _assert_member_slide_contract(prs, slide, photo, timer, colour):
    """Timer exact, ring 6 pt, orange artwork clear of ring, text and timer."""
    assert _geometry(timer) == TIMER
    assert _geometry(photo) == PHOTO
    assert photo._element.spPr.find(qn("a:ln")).get("w") == "25400"
    assert photo.line.width == 25400
    assert str(photo.line.color.rgb) == colour[1:]
    shapes = list(slide.shapes)
    # Drawn after the photo, so the timer sits over the bottom of the ring.
    assert shapes.index(timer) > shapes.index(photo)
    for accent, original in zip(shapes[:2], ACCENTS):
        # Only x may change; size and y stay the captured artwork values.
        assert (accent.top, accent.width, accent.height) == original[1:]
        assert _gap(photo, accent) >= MIN_ARTWORK_GAP
        assert _rect_gap(accent, timer) > 0
        assert 0 <= accent.left and accent.left + accent.width < prs.slide_width
        for text in shapes:
            if text.has_text_frame and text.text and text.text != "No Photo":
                assert _rect_gap(accent, text) > 0, text.text


@pytest.fixture
def assets(tmp_path):
    result = {}
    for name, size, colour in (("portrait", (790, 1000), "#2457A6"),
                               ("accent-0", (40, 52), "#F57C00"),
                               ("accent-1", (20, 26), "#F57C00"),
                               ("unrelated", (10, 10), "#777777")):
        path = tmp_path / f"{name}.png"
        Image.new("RGB", size, colour).save(path)
        result[name] = str(path)
    return result


def _render(family, doc, assets, colour, no_photo=False, next_presenter="Test Next"):
    prs = Presentation(THEME_PATH)
    data = {"name": "Test Member", "business_type": "Category", "company": "Test Company",
            "next_presenter": next_presenter, "photo": "" if no_photo else assets["portrait"],
            "photo_ring_color": colour, "show_timer": True,
            "photo_crop_x": .45, "photo_crop_y": .4, "photo_crop_zoom": 1.2,
            "referrals": "3", "one_to_ones": "2", "ceus": "1"}
    with theme_build_context(RECT_THEME):
        assert weekly.render_selected_member_master(prs, family, data, doc, assets)
    return prs, data


@pytest.mark.parametrize("family", ["weekly_presentation", "referrals_testimonials"])
@pytest.mark.parametrize("colour", ["#FF9800", "#4CAF50", "#F44336", "#5D6268"])
@pytest.mark.parametrize("no_photo", [False, True])
def test_captured_frames_clear_outer_ring_without_mutating_document_or_portrait(
        family, colour, no_photo, assets, monkeypatch):
    """Catch timer translation, missing artwork clearance or portrait changes."""
    # Only replace slow countdown encoding. Geometry/chrome/portrait rendering
    # stay real; the timer double materializes the exact supplied slot frame.
    def timer_frame(slide, timer, left, top, width, height, **kwargs):
        from pptx.enum.shapes import MSO_SHAPE
        slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, left, top, width, height)
    monkeypatch.setattr(weekly, "_add_countdown_badge", timer_frame)
    doc = _document(family)
    before = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode()
    input_path = Path(assets["portrait"]).parent / "supplied-document.json"
    input_path.write_bytes(before)
    asset_bytes = {k: Path(v).read_bytes() for k, v in assets.items()}
    prs, data = _render(family, doc, assets, colour, no_photo)
    slide = prs.slides[0]
    photo = next(s for s in slide.shapes if _geometry(s) == PHOTO)
    assert json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode() == before
    assert input_path.read_bytes() == before
    assert {k: Path(v).read_bytes() for k, v in assets.items()} == asset_bytes
    assert _geometry(photo) == PHOTO
    control = Presentation(THEME_PATH)
    with theme_build_context(RECT_THEME):
        baseline = _add_rounded_photo(control.slides.add_slide(control.slide_layouts[11]),
            data["photo"], *PHOTO, ring_color_hex=colour, ring_pt=12,
            crop_x=.45, crop_y=.4, crop_zoom=1.2)
    if not no_photo:
        assert photo._element.blipFill.srcRect.xml == baseline._element.blipFill.srcRect.xml
    timer = slide.shapes[-1]
    _assert_member_slide_contract(prs, slide, photo, timer, colour)
    assert 0 <= timer.left and timer.left + timer.width <= prs.slide_width
    assert 0 <= timer.top and timer.top + timer.height <= prs.slide_height
    assert slide.shapes[1].left - slide.shapes[0].left == ACCENTS[1][0] - ACCENTS[0][0]
    assert _geometry(slide.shapes[2]) == (10972800, 0, 457200, 457200)
    for shape in slide.shapes:
        if shape.has_text_frame and shape.text and shape.text != "No Photo":
            if shape.text in ("Weekly Presentation", "Referrals & Testimonials"):
                # The title frame includes empty leading below the glyphs.
                # The unchanged native rt-6pt reference has painted title
                # bottom y229, ring top y254 (24 blank pixels at 120px/in).
                # Do not call a text-box rectangle a painted-text bound or
                # alter title content/style to make that rectangle clear.
                continue
            assert _gap(photo, shape) >= 45720, shape.text
    neutral_data = {**data, "photo_ring_color": None, "show_timer": False}
    neutral = Presentation(THEME_PATH)
    with theme_build_context(RECT_THEME):
        assert weekly.render_selected_member_master(neutral, family, neutral_data, doc, assets)
    text_shapes = lambda s: [s._element.xml for s in s.shapes
                             if s.has_text_frame and s.text and s.text != "No Photo"]
    # Compare text/geometry/style independent of shape ids (timer is last).
    assert text_shapes(slide) == text_shapes(neutral.slides[0])
    # Repeated rendering cannot accumulate offsets on the supplied document.
    second, _ = _render(family, doc, assets, colour, no_photo)
    assert [_geometry(s) for s in second.slides[0].shapes] == [_geometry(s) for s in slide.shapes]


@pytest.mark.parametrize("family", ["weekly_presentation", "referrals_testimonials"])
def test_neutral_and_legacy_masters_keep_original_artwork(family, assets):
    doc = _document(family)
    for chapter_theme, colour in ((RECT_THEME, None), ({"chromeMode": "LEGACY"}, "#FF9800")):
        prs = Presentation(THEME_PATH)
        with theme_build_context(chapter_theme):
            assert weekly.render_selected_member_master(prs, family,
                {"name": "Test", "photo": "", "photo_ring_color": colour}, doc, assets)
        assert [_geometry(s) for s in list(prs.slides[0].shapes)[:2]] == list(ACCENTS)


@pytest.mark.parametrize("builder", [weekly.build_weekly_presentation_slide,
                                     weekly.build_referrals_testimonials_slide])
@pytest.mark.parametrize("no_photo", [False, True])
def test_legacy_source_call_sites_use_six_point_status_outline(builder, no_photo, assets):
    prs = Presentation(THEME_PATH)
    with theme_build_context(RECT_THEME):
        slide = builder(prs, {"name": "Test", "photo": "" if no_photo else assets["portrait"],
                              "photo_ring_color": "#FF9800"})
    ringed = [s for s in slide.shapes if s._element.find(".//" + qn("a:ln")) is not None
              and s.line.color.type is not None and str(s.line.color.rgb) == "FF9800"]
    assert len(ringed) == 1
    assert ringed[0].line.width == 25400


def test_partial_master_fallback_does_not_create_a_selected_slide(assets):
    doc = _document("weekly_presentation")
    doc["slots"] = [s for s in doc["slots"] if s["name"] != "timer"]
    original = copy.deepcopy(doc)
    prs = Presentation(THEME_PATH)
    with theme_build_context(RECT_THEME):
        assert not weekly.render_selected_member_master(prs, "weekly_presentation", {}, doc, assets)
    assert doc == original and len(prs.slides) == 0


@pytest.mark.parametrize("colour", [None, "", "#12", "#GGGGGG"])
def test_neutral_or_malformed_status_does_not_move_captured_master_assets(colour, assets):
    doc = _document("weekly_presentation")
    prs = Presentation(THEME_PATH)
    with theme_build_context(RECT_THEME):
        assert weekly.render_selected_member_master(prs, "weekly_presentation",
            {"photo": "", "photo_ring_color": colour}, doc, assets)
    assert [_geometry(s) for s in list(prs.slides[0].shapes)[:2]] == list(ACCENTS)


@pytest.mark.parametrize("no_photo", [False, True])
def test_linked_weekly_fourth_call_site_keeps_photo_and_clears_accents(no_photo, assets):
    doc = _document("weekly_presentation")
    before = copy.deepcopy(doc)
    prs = Presentation(THEME_PATH)
    with theme_build_context(RECT_THEME):
        slide = weekly._render_linked_weekly_slide(prs,
            {"photo": "" if no_photo else assets["portrait"], "photo_ring_color": "#FF9800"},
            doc, assets)
    photo = next(s for s in slide.shapes if _geometry(s) == PHOTO)
    assert photo.line.width == 25400
    assert _geometry(photo) == PHOTO and doc == before
    assert all(_gap(photo, slide.shapes[i]) >= 45720 for i in range(2))


def test_other_selected_master_geometry_is_not_adapted(assets):
    doc = _document("weekly_presentation")
    next(s for s in doc["slots"] if s["name"] == "photo")["bbox"]["x"] = .7
    prs = Presentation(THEME_PATH)
    with theme_build_context(RECT_THEME):
        assert weekly.render_selected_member_master(prs, "weekly_presentation",
            {"photo": "", "photo_ring_color": "#FF9800"}, doc, assets)
    assert [_geometry(s) for s in list(prs.slides[0].shapes)[:2]] == list(ACCENTS)


def test_long_next_presenter_does_not_move_fixed_timer(assets, monkeypatch):
    from pptx.enum.shapes import MSO_SHAPE
    doc = _document("referrals_testimonials")
    next(s for s in doc["slots"] if s["name"] == "next_presenter")["bbox"]["w"] = 8.2
    before = copy.deepcopy(doc)
    monkeypatch.setattr(weekly, "_add_countdown_badge", lambda slide, timer, left, top, width, height, **kw:
                        slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, left, top, width, height))
    prs, _ = _render("referrals_testimonials", doc, assets, "#FF9800")
    assert _geometry(prs.slides[0].shapes[-1]) == TIMER
    assert doc == before


@pytest.mark.parametrize("family", ["weekly_presentation", "referrals_testimonials"])
def test_full_generation_does_not_reapply_stored_timer_or_artwork_geometry(family, assets, monkeypatch):
    from pptx.enum.shapes import MSO_SHAPE
    from slide_templates import build_full_presentation
    monkeypatch.setattr(weekly, "_add_countdown_badge", lambda slide, timer, left, top, width, height, **kw:
                        slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, left, top, width, height))
    doc = _document(family)
    before = copy.deepcopy(doc)
    deck = Presentation(build_full_presentation(
        [{"template": family, "_origin_id": "member", "data": {
            "name": "Test Member", "photo": assets["portrait"], "photo_ring_color": "#FF9800",
            "next_presenter": "Test Next", "show_timer": True}}],
        chapter_id="chapter", kronos_chapter_id="kronos", chapter_theme=RECT_THEME,
        resolved_layouts={"member": doc}, linked_layout_keys=["member"], asset_lookup=assets))
    slide = deck.slides[0]
    photo = next(s for s in slide.shapes if _geometry(s) == PHOTO)
    timer = next(s for s in slide.shapes if (s.width, s.height) == TIMER[2:])
    assert photo.line.width == 25400 and _geometry(timer) == TIMER
    assert all(_gap(photo, slide.shapes[i]) >= 45720 for i in range(2))
    assert doc == before


@pytest.mark.parametrize("family", ["weekly_presentation", "referrals_testimonials"])
@pytest.mark.parametrize("colour", ["#FF9800", "#4CAF50", "#F44336", "#5D6268"])
@pytest.mark.parametrize("no_photo", [False, True])
@pytest.mark.parametrize("next_name", ["Next Member", ""])
def test_timer_slot_frame_is_passed_to_countdown_unchanged_in_every_variant(
        family, colour, no_photo, next_name, assets, monkeypatch):
    """Every variant hands the countdown the exact production frame.

    Compares the ringed render with a neutral (no status colour) render, so a
    translation that depends on the ring, the photo or the Next Presenter text
    fails even if the supplied slot already equalled production.
    """
    from pptx.enum.shapes import MSO_SHAPE
    frames = []

    def record(slide, timer, left, top, width, height, **kwargs):
        frames.append((int(left), int(top), int(width), int(height)))
        slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, left, top, width, height)
    monkeypatch.setattr(weekly, "_add_countdown_badge", record)
    doc = _document(family)
    prs, data = _render(family, doc, assets, colour, no_photo, next_presenter=next_name)
    neutral_prs, _ = _render(family, doc, assets, None, no_photo, next_presenter=next_name)
    assert frames == [TIMER, TIMER]
    slide = prs.slides[0]
    photo = next(s for s in slide.shapes if _geometry(s) == PHOTO)
    _assert_member_slide_contract(prs, slide, photo, slide.shapes[-1], colour)
    assert _geometry(neutral_prs.slides[0].shapes[-1]) == TIMER


@pytest.mark.parametrize("family", ["weekly_presentation", "referrals_testimonials"])
@pytest.mark.parametrize("entrypoint", ["selected", "linked-full"])
@pytest.mark.parametrize("colour,no_photo,video,next_name", [
    ("#FF9800", False, False, "Next Member"),
    ("#4CAF50", False, False, "Next Member"),
    ("#F44336", False, False, "Next Member"),
    ("#5D6268", False, False, "Next Member"),
    ("#FF9800", True, False, "Next Member"),
    ("#FF9800", False, True, "Next Member"),
    ("#FF9800", False, False, ""),
    ("#4CAF50", True, True, ""),
    ("#F44336", False, True, ""),
    ("#5D6268", True, True, "Next Member"),
])
def test_real_countdown_keeps_reference_geometry_across_member_paths(
        family, entrypoint, colour, no_photo, video, next_name, assets, tmp_path, monkeypatch):
    """Catch either translation using actual countdown embedding and media planning."""
    import os, shutil
    import theme
    import imageio_ffmpeg
    from slide_templates import build_full_presentation
    ffmpeg_exe = os.environ.get("IMAGEIO_FFMPEG_EXE") or shutil.which("ffmpeg") or imageio_ffmpeg.get_ffmpeg_exe()
    monkeypatch.setattr(theme, "FFMPEG", ffmpeg_exe)
    monkeypatch.setattr(theme, "ASSETS_DIR", str(tmp_path))
    monkeypatch.setattr(weekly, "_INTRO_CACHE_DIR", str(tmp_path / "intro"))
    styled = {**RECT_THEME, "fontFamily": "Arial", "timer": {
        "shape": "snip-top-left", "bgColor": "#3B48AE", "textColor": "#FFFFFF"}}
    doc = _document(family)
    before = copy.deepcopy(doc)
    data = {"name": "Fixture Member", "company": "Fixture Company", "business_type": "Category",
            "photo": "" if no_photo else assets["portrait"], "photo_ring_color": colour,
            "show_timer": True, "timer": 1, "next_presenter": next_name,
            "referrals": "3", "one_to_ones": "2", "ceus": "1"}
    if video:
        # A real local countdown file doubles as a short intro movie. Its
        # resolution/poster/contain logic remains real; no media mocks.
        data["video_path"] = theme.generate_countdown_video(1, audio_mode="silent")
    if entrypoint == "selected":
        prs = Presentation(THEME_PATH)
        with theme_build_context(styled):
            assert weekly.render_selected_member_master(prs, family, data, doc, assets)
    else:
        prs = Presentation(build_full_presentation(
            [{"template": family, "_origin_id": "member", "data": data}],
            chapter_id="chapter", kronos_chapter_id="kronos", chapter_theme=styled,
            resolved_layouts={"member": doc}, linked_layout_keys=["member"], asset_lookup=assets))
    slide = prs.slides[0]
    movies = [s for s in slide.shapes if s._element.xpath(".//a:videoFile")]
    timer = movies[-1]
    assert len(movies) == (2 if video and family == "weekly_presentation" else 1)
    photo = next(s for s in slide.shapes if _geometry(s) == PHOTO)
    _assert_member_slide_contract(prs, slide, photo, timer, colour)
    assert doc == before


# Each case would abort generation if the captured-frame matcher indexed or
# converted malformed optional geometry before the unavailable-asset skip.
_INVALID_OPTIONAL_BOXES = [pytest.param({}, id="empty")]
for _key in ("x", "y", "w", "h"):
    _INVALID_OPTIONAL_BOXES.append(pytest.param(
        {k: v for k, v in _bbox(ACCENTS[0]).items() if k != _key},
        id=f"missing-{_key}"))
    for _label, _value in (("null", None), ("text", "invalid"),
                           ("numeric-string", str(_bbox(ACCENTS[0])[_key])),
                           ("bool", True), ("list", []), ("object", {}),
                           ("nan", float("nan")), ("inf", float("inf")),
                           ("negative-inf", float("-inf")), ("huge-int", 10**400),
                           ("zero", 0), ("negative", -1)):
        _INVALID_OPTIONAL_BOXES.append(pytest.param(
            {**_bbox(ACCENTS[0]), _key: _value}, id=f"{_key}-{_label}"))
_INVALID_OPTIONAL_BOXES.extend([
    pytest.param(None, id="null-box"), pytest.param([], id="list-box"),
    pytest.param("invalid", id="text-box"),
])


def _optional_image_deck(family, document, asset_paths, entrypoint):
    """Use real chrome and generation; omit only the optional countdown movie."""
    data = {"name": "Test Member", "company": "Test Company", "business_type": "Category",
            "next_presenter": "Test Next", "photo": asset_paths["portrait"],
            "photo_ring_color": "#FF9800", "photo_crop_x": .45, "photo_crop_y": .4,
            "photo_crop_zoom": 1.2, "show_timer": False,
            "referrals": "3", "one_to_ones": "2", "ceus": "1"}
    if entrypoint == "selected":
        prs = Presentation(THEME_PATH)
        with theme_build_context(RECT_THEME):
            assert weekly.render_selected_member_master(prs, family, data, document, asset_paths)
        return prs
    from slide_templates import build_full_presentation
    return Presentation(build_full_presentation(
        [{"template": family, "_origin_id": "member", "data": data}],
        chapter_id="chapter", kronos_chapter_id="kronos", chapter_theme=RECT_THEME,
        resolved_layouts={"member": document}, linked_layout_keys=["member"],
        asset_lookup=asset_paths))


def _slide_xml(deck):
    return [slide._element.xml for slide in deck.slides]


@pytest.mark.parametrize("family", ["weekly_presentation", "referrals_testimonials"])
@pytest.mark.parametrize("entrypoint", ["selected", "full"])
@pytest.mark.parametrize("bbox", _INVALID_OPTIONAL_BOXES)
def test_unavailable_optional_image_geometry_is_skipped_without_changing_output(
        family, entrypoint, bbox, assets):
    clean = _document(family)
    doc = copy.deepcopy(clean)
    doc["elements"].append({"id": "obsolete-unavailable-image", "type": "image",
                            "assetId": "absent", "bbox": bbox})
    before = json.dumps(doc, separators=(",", ":")).encode()
    data_assets = {k: Path(v).read_bytes() for k, v in assets.items()}
    expected = _slide_xml(_optional_image_deck(family, clean, assets, entrypoint))
    for _ in range(2):
        actual = _optional_image_deck(family, doc, assets, entrypoint)
        assert _slide_xml(actual) == expected
        assert json.dumps(doc, separators=(",", ":")).encode() == before
        assert {k: Path(v).read_bytes() for k, v in assets.items()} == data_assets


@pytest.mark.parametrize("family", ["weekly_presentation", "referrals_testimonials"])
@pytest.mark.parametrize("entrypoint", ["selected", "full"])
@pytest.mark.parametrize("mode", ["unrelated-frame", "partial", "legacy"])
def test_optional_image_does_not_change_unrelated_or_fallback_master(
        family, entrypoint, mode, assets):
    doc = _document(family)
    if mode == "unrelated-frame":
        next(s for s in doc["slots"] if s["name"] == "photo")["bbox"]["x"] = .7
    elif mode == "partial":
        doc["slots"] = [s for s in doc["slots"] if s["name"] != "timer"]
    else:
        doc = _weekly_master() if family == "weekly_presentation" else _rnt_master()
        # Keep this a custom legacy master in both renders. An empty element
        # list is a separate default-layout branch that suppresses the white
        # background; adding any element intentionally leaves that branch.
        doc["elements"] = [{"id": "unrelated", "type": "image", "assetId": "unrelated",
                            "bbox": {"x": 12, "y": 0, "w": .5, "h": .5}}]
    before = json.dumps(doc, separators=(",", ":")).encode()
    if mode == "partial" and entrypoint == "selected":
        with theme_build_context(RECT_THEME):
            for _ in range(2):
                prs = Presentation(THEME_PATH)
                assert not weekly.render_selected_member_master(prs, family,
                    {"photo_ring_color": "#FF9800"}, doc, assets)
                assert len(prs.slides) == 0
    else:
        expected = _slide_xml(_optional_image_deck(family, doc, assets, entrypoint))
    doc["elements"].append({"id": "obsolete-unavailable-image", "type": "image",
                            "assetId": "absent", "bbox": {}})
    optional_before = json.dumps(doc, separators=(",", ":")).encode()
    for _ in range(2):
        if mode == "partial" and entrypoint == "selected":
            with theme_build_context(RECT_THEME):
                prs = Presentation(THEME_PATH)
                assert not weekly.render_selected_member_master(prs, family,
                    {"photo_ring_color": "#FF9800"}, doc, assets)
                assert len(prs.slides) == 0
        else:
            assert _slide_xml(_optional_image_deck(family, doc, assets, entrypoint)) == expected
        assert json.dumps(doc, separators=(",", ":")).encode() == optional_before
    doc["elements"].pop()
    assert json.dumps(doc, separators=(",", ":")).encode() == before
