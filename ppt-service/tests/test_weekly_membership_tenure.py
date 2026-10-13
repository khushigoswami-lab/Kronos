"""Tenure contract and full-renderer preservation regressions."""
import copy
import io
import os
import sys
from pathlib import Path

import pytest
from PIL import ImageFont
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches, Pt

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

REFERENCE = (Path(__file__).resolve().parents[2] / "artifacts" /
             "ppt-tuesday-20261013/daytime/E-COMBINED/reference-member-slides.pptx")
TIMER = (1004925, 5648248, 880567, 1209751)
_REFERENCE_BYTES = None


@pytest.fixture(scope="module", autouse=True)
def portable_reference(tmp_path_factory):
    """CI needs no untracked deck: reconstruct captured frames with real media."""
    global _REFERENCE_BYTES
    if REFERENCE.exists() and os.environ.get("TENURE_REFERENCE_MODE") != "portable":
        _REFERENCE_BYTES = REFERENCE.read_bytes()
        return
    import theme
    import templates_weekly as weekly
    import imageio_ffmpeg
    from test_weekly_ring_clearance import _document, assets, RECT_THEME
    from theme_runtime import theme_build_context
    old_ffmpeg, old_assets = theme.FFMPEG, theme.ASSETS_DIR
    try:
        folder = tmp_path_factory.mktemp("tenure-reference")
        theme.FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
        theme.ASSETS_DIR = str(folder)
        lookup = assets.__wrapped__(folder)
        prs = Presentation(theme.THEME_PATH)
        for key in ("weekly_presentation", "referrals_testimonials"):
            with theme_build_context({**RECT_THEME, "timer": {"shape": "snip-top-left",
                    "bgColor": "#3B48AE", "textColor": "#FFFFFF"}}):
                assert weekly.render_selected_member_master(prs, key, {
                    "name": "Test Member", "photo": lookup["portrait"],
                    "show_timer": True, "timer": 1}, _document(key), lookup)
        stream = io.BytesIO()
        prs.save(stream)
        _REFERENCE_BYTES = stream.getvalue()
    finally:
        theme.FFMPEG, theme.ASSETS_DIR = old_ffmpeg, old_assets


def draw(prs, slide, data, key="weekly_presentation", timer=None):
    # Import inside the test so the RED receipt reports the absent feature.
    from templates_member_tenure import draw_membership_tenure
    return draw_membership_tenure(
        slide, data, template_key=key, timer_shape=timer,
        slide_width=prs.slide_width, slide_height=prs.slide_height)


def reference(index=0):
    prs = Presentation(io.BytesIO(_REFERENCE_BYTES))
    slide = prs.slides[index]
    timer = next(s for s in slide.shapes if s.shape_type == 16)
    assert (timer.left, timer.top, timer.width, timer.height) == TIMER
    return prs, slide, timer


def snapshot(slide):
    return [s._element.xml for s in slide.shapes]


def assert_clear(shape, others):
    for other in others:
        # Full frames, including media viewports, are conservative obstacles.
        assert (shape.left >= other.left + other.width or
                shape.left + shape.width <= other.left or
                shape.top >= other.top + other.height or
                shape.top + shape.height <= other.top), other.name


@pytest.mark.parametrize("index,key", [(0, "weekly_presentation"),
                                       (1, "referrals_testimonials")])
@pytest.mark.parametrize("label", ["1YearInBNI", "5YearsInBNI", "125YearsInBNI"])
def test_reference_movie_is_unchanged_and_complete_tenure_is_clear(index, key, label):
    prs, slide, timer = reference(index)
    old = list(slide.shapes)
    before = snapshot(slide)
    shape = draw(prs, slide, {"membership_tenure_text": label}, key, timer)
    assert shape.text == label
    assert len(slide.shapes) == len(old) + 1
    assert snapshot(slide)[:-1] == before
    assert shape.left > timer.left + timer.width
    assert timer.top <= shape.top < shape.top + shape.height <= timer.top + timer.height
    assert shape.left + shape.width <= prs.slide_width
    assert_clear(shape, old)
    stream = io.BytesIO()
    prs.save(stream)
    stream.seek(0)
    loaded = Presentation(stream).slides[index]
    assert snapshot(loaded)[:-1] == before
    assert loaded.shapes[-1].text == label


@pytest.mark.parametrize("value", [None, "", " ", "unknown", "0YearsInBNI",
                                    "1YearsInBNI", "5YearInBNI", "0.5YearsInBNI", 5])
def test_empty_unknown_and_invalid_contract_add_no_shape(value):
    prs, slide, timer = reference()
    before = snapshot(slide)
    assert draw(prs, slide, {"membership_tenure_text": value}, timer=timer) is None
    assert snapshot(slide) == before


@pytest.mark.parametrize("data,key,has_timer", [
    ({}, "weekly_presentation", True),
    ({"membership_tenure_text": "5YearsInBNI"}, "weekly_presentation", False),
    ({"membership_tenure_text": "5YearsInBNI", "__unit": "fff"}, "referrals_testimonials", True),
    ({"membership_tenure_text": "5YearsInBNI"}, "fastest_finger_first", True),
    ({"membership_tenure_text": "5YearsInBNI"}, "power_slot", True),
    ({"membership_tenure_text": "5YearsInBNI", "__unit": "power_slot"}, "weekly_presentation", True),
])
def test_absent_payload_timerless_fff_and_power_slot_are_shapeless(data, key, has_timer):
    prs, slide, timer = reference()
    if not has_timer:
        slide.shapes._spTree.remove(timer._element)
    before = snapshot(slide)
    assert draw(prs, slide, data, key, timer) is None
    assert snapshot(slide) == before


@pytest.mark.parametrize("kind", ["photo", "no_photo", "intro_video"])
def test_real_shapes_and_six_point_ring_survive_long_label_shrinking(kind):
    prs, slide, timer = reference()
    # Restrict the bottom space to 0.65in without touching reference frames.
    blocker = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE,
        timer.left + timer.width + Inches(.75), timer.top,
        prs.slide_width - timer.left - timer.width - Inches(.75), timer.height)
    if kind == "no_photo":
        photo = next(s for s in slide.shapes if
                     (s.left, s.top, s.width, s.height) == (1004925, 2009851, 2971800, 3638397))
        slide.shapes._spTree.remove(photo._element)
        photo = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE,
            1004925, 2009851, 2971800, 3638397)
        photo.text = "No Photo"
    else:
        photo = next(s for s in slide.shapes if
                     (s.left, s.top, s.width, s.height) == (1004925, 2009851, 2971800, 3638397))
    photo.line.width = Pt(6)
    if kind == "intro_video":
        # A real MEDIA shape using the frozen reference countdown's media.
        from pptx.oxml.ns import qn
        video = timer._element.find('.//' + qn('a:videoFile'))
        media = slide.part.related_part(video.get(qn('r:link')))
        blip = timer._element.find('.//' + qn('a:blip'))
        poster = slide.part.related_part(blip.get(qn('r:embed')))
        slide.shapes.add_movie(io.BytesIO(media.blob), Inches(9), Inches(2),
            Inches(2), Inches(3), poster_frame_image=io.BytesIO(poster.blob), mime_type="video/mp4")
    before = snapshot(slide)
    old = list(slide.shapes)
    short = draw(prs, slide, {"membership_tenure_text": "5YearsInBNI"}, timer=timer)
    slide.shapes._spTree.remove(short._element)
    label = "123456789012345678901234567890YearsInBNI"
    long = draw(prs, slide, {"membership_tenure_text": label}, timer=timer)
    assert long.text == label
    assert long.text_frame.paragraphs[0].font.size < short.text_frame.paragraphs[0].font.size
    assert snapshot(slide)[:-1] == before
    assert photo.line.width == Pt(6)
    assert_clear(long, old)
    # Independently measure actual Arial/Liberation Sans glyph advances.
    paths = [Path("C:/Windows/Fonts/arial.ttf"),
             Path("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"),
             Path("/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf")]
    font_path = next((p for p in paths if p.exists()), None)
    assert font_path is not None, "local Arial-compatible font needed for width proof"
    font = ImageFont.truetype(str(font_path), 720)
    pt = long.text_frame.paragraphs[0].font.size.pt
    measured_pt = font.getlength(label) / 720 * pt
    assert measured_pt * 12700 < long.width
    assert long.text_frame.word_wrap is False


def test_no_room_reports_layout_failure_without_mutations():
    prs, slide, timer = reference()
    slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, timer.left + timer.width,
        timer.top, prs.slide_width - timer.left - timer.width, timer.height)
    before = snapshot(slide)
    with pytest.raises(ValueError, match="tenure.*space"):
        draw(prs, slide, {"membership_tenure_text": "5YearsInBNI"}, timer=timer)
    assert snapshot(slide) == before


def test_full_slide_background_is_not_a_tenure_obstacle():
    prs, slide, timer = reference()
    background = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0,
                                        prs.slide_width, prs.slide_height)
    slide.shapes._spTree.remove(background._element)
    slide.shapes._spTree.insert(2, background._element)
    before = snapshot(slide)
    shape = draw(prs, slide, {"membership_tenure_text": "5YearsInBNI"}, timer=timer)
    assert shape.text == "5YearsInBNI"
    assert snapshot(slide)[:-1] == before


@pytest.fixture
def renderer_assets(tmp_path, monkeypatch):
    import theme
    import templates_weekly as weekly
    import imageio_ffmpeg
    from test_weekly_ring_clearance import assets
    monkeypatch.setattr(theme, "FFMPEG", imageio_ffmpeg.get_ffmpeg_exe())
    monkeypatch.setattr(theme, "ASSETS_DIR", str(tmp_path))
    monkeypatch.setattr(weekly, "_INTRO_CACHE_DIR", str(tmp_path / "intro"))
    return assets.__wrapped__(tmp_path)


@pytest.mark.parametrize("key", ["weekly_presentation", "referrals_testimonials"])
@pytest.mark.parametrize("variant", ["photo", "no_photo", "video", "no_next"])
@pytest.mark.parametrize("label", ["1YearInBNI", "5YearsInBNI",
                                   "123456789012345678901234567890YearsInBNI", ""])
def test_full_renderer_preserves_every_existing_shape_with_and_without_tenure(
        key, variant, label, renderer_assets):
    """Removing a renderer hook must lose the label; any motion changes XML."""
    import theme
    from slide_templates import build_full_presentation
    from test_weekly_ring_clearance import _document, _geometry, _gap, PHOTO, RECT_THEME
    doc = _document(key)
    # Exercise the actual full-slide background path, too.
    doc["background"] = {"type": "color", "value": "#FFFFFF"}
    original_doc = copy.deepcopy(doc)
    styled = {**RECT_THEME, "fontFamily": "Arial", "timer": {
        "shape": "snip-top-left", "bgColor": "#3B48AE", "textColor": "#FFFFFF"}}
    data = {"name": "Test Member", "photo": renderer_assets["portrait"],
            "company": "Test Company", "business_type": "Category",
            "next_presenter": "Next Member", "show_timer": True, "timer": 1,
            "photo_ring_color": "#FF9800", "referrals": "3", "one_to_ones": "2", "ceus": "1"}
    if variant == "no_photo":
        data["photo"] = ""
    if variant == "no_next":
        data["next_presenter"] = ""
    if variant == "video":
        data["video_path"] = theme.generate_countdown_video(duration=1, audio_mode="silent")

    def render(value):
        return Presentation(build_full_presentation(
            [{"template": key, "_origin_id": "member", "data": {
                **data, "membership_tenure_text": value}}],
            chapter_id="chapter", kronos_chapter_id="kronos", chapter_theme=styled,
            resolved_layouts={"member": doc}, linked_layout_keys=["member"],
            asset_lookup=renderer_assets, isolate_slides=False))

    baseline = render("").slides[0]
    slide = render(label).slides[0]
    existing = [s for s in slide.shapes if s.name != "membership_tenure_text"]
    assert [s._element.xml for s in existing] == snapshot(baseline)
    assert [_geometry(s) for s in existing] == [_geometry(s) for s in baseline.shapes]
    timer = next(s for s in slide.shapes if _geometry(s) == TIMER)
    assert timer.shape_type == 16, "static fallback is not real-countdown proof"
    photo = next(s for s in slide.shapes if _geometry(s) == PHOTO)
    assert photo.line.width == Pt(6)
    if variant == "no_photo":
        assert photo.text == "No Photo"
    if variant == "video" and key == "weekly_presentation":
        assert sum(s.shape_type == 16 for s in slide.shapes) == 2
    accents = [s for s in slide.shapes if s.name.startswith("Picture") and
               s.height in (572414, 259689)]
    assert len(accents) == 2
    assert all(_gap(photo, s) > 0 for s in accents)
    labels = [s for s in slide.shapes if s.name == "membership_tenure_text"]
    assert len(labels) == bool(label)
    if label:
        shape = labels[0]
        assert shape.text == label
        assert shape.left > timer.left + timer.width
        assert timer.top <= shape.top < shape.top + shape.height <= timer.top + timer.height
        assert_clear(shape, [s for s in existing if
                     not (s.left <= 0 and s.top <= 0 and s.width >= slide.part.package.presentation_part.presentation.slide_width
                          and s.height >= slide.part.package.presentation_part.presentation.slide_height)])
    assert doc == original_doc


@pytest.mark.parametrize("key", ["weekly_presentation", "referrals_testimonials"])
@pytest.mark.parametrize("variant", ["photo", "video", "no_photo", "no_next"])
def test_legacy_entrypoints_use_final_actual_timer_without_moving_existing_shapes(
        key, variant, renderer_assets):
    import theme
    import templates_weekly as weekly
    from test_weekly_ring_clearance import _geometry
    data = {"name": "Test Member", "photo": renderer_assets["portrait"],
            "show_timer": True, "timer": 1, "next_presenter": "Next Member"}
    if variant == "video":
        data["video_path"] = theme.generate_countdown_video(duration=1, audio_mode="silent")
    if variant == "no_photo":
        data["photo"] = ""
    if variant == "no_next":
        data["next_presenter"] = ""
    builder = (weekly.build_weekly_presentation_slide if key == "weekly_presentation"
               else weekly.build_referrals_testimonials_slide)
    control = Presentation(theme.THEME_PATH)
    baseline = builder(control, data)
    prs = Presentation(theme.THEME_PATH)
    slide = builder(prs, {**data, "membership_tenure_text": "5YearsInBNI"})
    assert snapshot(slide)[:-1] == snapshot(baseline)
    timer = next(s for s in baseline.shapes if s.shape_type == 16 and
                 _geometry(s) == _geometry(next(t for t in slide.shapes if t.shape_type == 16 and
                                            t.width < Inches(2))))
    shape = slide.shapes[-1]
    assert shape.name == "membership_tenure_text" and shape.text == "5YearsInBNI"
    assert shape.left > timer.left + timer.width


def test_linked_compatibility_entrypoint_preserves_real_timer(renderer_assets):
    import theme
    import templates_weekly as weekly
    from test_weekly_ring_clearance import _document
    doc = _document("weekly_presentation")
    doc["background"] = {"type": "color", "value": "#FFFFFF"}
    data = {"name": "Test Member", "show_timer": True, "timer": 1}
    control = Presentation(theme.THEME_PATH)
    baseline = weekly.build_weekly_presentation_slide(control, data, resolved_layout=doc,
                                                      asset_lookup=renderer_assets)
    prs = Presentation(theme.THEME_PATH)
    slide = weekly.build_weekly_presentation_slide(prs, {**data, "membership_tenure_text": "5YearsInBNI"},
                                                  resolved_layout=doc, asset_lookup=renderer_assets)
    assert snapshot(slide)[:-1] == snapshot(baseline)
    assert slide.shapes[-1].text == "5YearsInBNI"


def test_selected_renderer_reports_real_no_space(renderer_assets):
    import theme
    import templates_weekly as weekly
    from test_weekly_ring_clearance import _document, _bbox, RECT_THEME
    from theme_runtime import theme_build_context
    doc = _document("weekly_presentation")
    doc["elements"].append({"id": "blocker", "type": "image", "assetId": "unrelated",
        "bbox": _bbox((TIMER[0] + TIMER[2], TIMER[1], 10200000, TIMER[3]))})
    prs = Presentation(theme.THEME_PATH)
    with theme_build_context(RECT_THEME), pytest.raises(ValueError, match="tenure.*space"):
        weekly.render_selected_member_master(prs, "weekly_presentation", {
            "name": "Test Member", "show_timer": True, "timer": 1,
            "membership_tenure_text": "5YearsInBNI"}, doc, renderer_assets)


@pytest.mark.parametrize("key,data", [
    ("weekly_presentation", {"show_timer": False}),
    ("referrals_testimonials", {"__unit": "fff", "show_timer": True}),
    ("weekly_presentation", {"__unit": "power_slot", "show_timer": True}),
])
def test_selected_renderer_exclusions_add_no_tenure(key, data, renderer_assets):
    import theme
    import templates_weekly as weekly
    from test_weekly_ring_clearance import _document, RECT_THEME
    from theme_runtime import theme_build_context
    prs = Presentation(theme.THEME_PATH)
    with theme_build_context(RECT_THEME):
        assert weekly.render_selected_member_master(prs, key, {
            "name": "Test Member", "timer": 1, "membership_tenure_text": "5YearsInBNI",
            **data}, _document(key), renderer_assets)
    assert all(s.name != "membership_tenure_text" for s in prs.slides[0].shapes)
