"""Tenure contract and full-renderer preservation regressions."""
import copy
import io
import os
import sys
from pathlib import Path

import pytest
from PIL import Image, ImageFont
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.dml import MSO_FILL
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches, Pt

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

REFERENCE = (Path(__file__).resolve().parents[2] / "artifacts" /
             "ppt-tuesday-20261013/daytime/E-COMBINED/reference-member-slides.pptx")
TIMER = (1004925, 5648248, 880567, 1209751)
_REFERENCE_BYTES = None
# The REAL production layout background (footer swoosh, logos): layout "1_Title Only" of the
# 12 Oct production deck is empty apart from this one picture background.
LT20_BG = Path(__file__).resolve().parent / "fixtures" / "lt20_layout_background.jpg"
LT20_THEME = {"chromeMode": "BASE_LAYOUT", "background": {"assetId": "lt20-bg", "fit": "stretch"}}


def install_lt20_chrome(prs):
    """Paint the production background into the base layout with the production function."""
    from theme_runtime import apply_theme_to_base
    assert apply_theme_to_base(prs, LT20_THEME, {"lt20-bg": str(LT20_BG)})


def independent_footer_left(prs, timer_right, top, bottom):
    """Footer artwork left edge (EMU) on rows top..bottom, read straight from the image
    file with a plain pixel scan (separate code from the drawing's own detection)."""
    image = Image.open(LT20_BG).convert("L")
    w, h = image.size
    rows = range(int(top / prs.slide_height * h), int(bottom / prs.slide_height * h) + 1)
    x0 = int(timer_right / prs.slide_width * w)
    first = min((x for y in rows for x in range(x0, w) if image.getpixel((x, y)) < 238), default=w)
    return first / w * prs.slide_width


def assert_centred_in_band(prs, timer, shape, min_gap=Inches(.20), tol=Inches(.02)):
    """Centred in [timer right edge, footer art left edge] on the label's own rows, with
    at least 0.20 in free either side (slides here have no frame to the right)."""
    timer_right = timer.left + timer.width
    centre_y = shape.top + shape.height // 2
    half = round(1.2 * 48 * 12700) // 2
    footer = independent_footer_left(prs, timer_right, centre_y - half, centre_y + half)
    band_centre = (timer_right + footer) / 2
    assert abs(shape.left + shape.width / 2 - band_centre) <= tol
    assert shape.left - timer_right >= min_gap
    assert footer - (shape.left + shape.width) >= min_gap
    return timer_right, footer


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
        install_lt20_chrome(prs)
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


def draw(prs, slide, data, key="weekly_presentation", timer=None, **kwargs):
    # Import inside the test so the RED receipt reports the absent feature.
    from templates_member_tenure import draw_membership_tenure
    return draw_membership_tenure(
        slide, data, template_key=key, timer_shape=timer,
        slide_width=prs.slide_width, slide_height=prs.slide_height, **kwargs)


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


def font_for(bold, size_pt):
    """Real Arial (or metric-identical Liberation Sans) at 10x the point size."""
    names = (("arialbd.ttf", "LiberationSans-Bold.ttf") if bold
             else ("arial.ttf", "LiberationSans-Regular.ttf"))
    folders = [Path("C:/Windows/Fonts"),
               Path("/usr/share/fonts/truetype/liberation"),
               Path("/usr/share/fonts/truetype/liberation2")]
    path = next((f / n for n in names for f in folders if (f / n).exists()), None)
    assert path is not None, "local Arial-compatible font needed for width proof"
    return ImageFont.truetype(str(path), int(size_pt * 10))


def runs_of(shape):
    paragraphs = shape.text_frame.paragraphs
    assert len(paragraphs) == 1
    return paragraphs[0].runs


def measured_width(shape):
    """Independently measured advance of both runs, in EMU."""
    total = 0.0
    for run in runs_of(shape):
        pt = run.font.size.pt
        total += font_for(bool(run.font.bold), pt).getlength(run.text) / 10 * 12700
    return total


def assert_ratio_kept(shape):
    number, words = runs_of(shape)
    assert number.font.size.pt >= 1.8 * words.font.size.pt
    assert number.font.bold is True and not words.font.bold


def assert_clear_of_outer_ring(shape, photo, stroke=76200):
    assert (shape.left >= photo.left + photo.width + stroke or
            shape.left + shape.width <= photo.left - stroke or
            shape.top >= photo.top + photo.height + stroke or
            shape.top + shape.height <= photo.top - stroke)


@pytest.mark.parametrize("index,key", [(0, "weekly_presentation"),
                                       (1, "referrals_testimonials")])
@pytest.mark.parametrize("label", ["1 Year In BNI", "5 Years In BNI", "125 Years In BNI"])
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


BNI_RED, SLIDE_GREY = "C8102E", "5D6268"


@pytest.mark.parametrize("index,key", [(0, "weekly_presentation"),
                                       (1, "referrals_testimonials")])
@pytest.mark.parametrize("years,words", [(2, " Years In BNI"), (5, " Years In BNI"),
                                         (12, " Years In BNI"), (27, " Years In BNI"),
                                         (1, " Year In BNI")])
def test_big_bold_number_with_small_words_in_the_slide_style(index, key, years, words):
    prs, slide, timer = reference(index)
    label = f"{years}{words}"
    shape = draw(prs, slide, {"membership_tenure_text": label}, key, timer)
    number, caption = runs_of(shape)
    assert (number.text, caption.text) == (str(years), words)
    assert shape.text == label
    # Big bold red number at the countdown digits' size, small regular words.
    assert (number.font.size.pt, number.font.bold) == (48, True)
    assert (caption.font.size.pt, caption.font.bold) == (20, False)
    assert str(number.font.color.rgb) == BNI_RED
    assert str(caption.font.color.rgb) == SLIDE_GREY
    assert number.font.name == caption.font.name == "Arial"
    assert not number.font.italic and not caption.font.italic
    assert shape.text_frame.word_wrap is False
    # No box, no fill, no outline: just text.
    assert shape.fill.type in (None, MSO_FILL.BACKGROUND)  # python-pptx textbox = noFill
    assert shape.line.fill.type in (None, MSO_FILL.BACKGROUND)
    # Sits to the right of the unchanged timer, centred on its height.
    assert shape.left > timer.left + timer.width
    # Centred on the timer, lifted ~0.02in so the baselines line up natively.
    lift = (timer.top + timer.height / 2) - (shape.top + shape.height / 2)
    assert 0 <= lift <= Inches(.02) + 1
    assert measured_width(shape) < shape.width
    assert shape.left + shape.width < prs.slide_width
    assert_centred_in_band(prs, timer, shape)


def test_singular_one_year_reads_one_year_in_bni():
    prs, slide, timer = reference()
    shape = draw(prs, slide, {"membership_tenure_text": "1 Year In BNI"}, timer=timer)
    assert shape.text == "1 Year In BNI"
    assert [r.text for r in runs_of(shape)] == ["1", " Year In BNI"]


@pytest.mark.parametrize("value", ["", None])
@pytest.mark.parametrize("index,key", [(0, "weekly_presentation"),
                                       (1, "referrals_testimonials")])
def test_under_one_year_or_unknown_draws_no_shape_and_no_empty_box(value, index, key):
    prs, slide, timer = reference(index)
    before = snapshot(slide)
    assert draw(prs, slide, {"membership_tenure_text": value}, key, timer) is None
    assert snapshot(slide) == before
    assert len(slide.shapes) == len(before)


@pytest.mark.parametrize("sent", ["1 Year In BNI", "2 Years In BNI", "12 Years In BNI",
                                  "27 Years In BNI", "41 Years In BNI"])
def test_payload_contract_is_exactly_what_the_import_branch_formats(sent):
    """src/lib/membership-tenure/formatter.ts on fix/day-tenure-data-20261013 sends
    `${years} ${years === 1 ? "Year" : "Years"} In BNI`, or "" under 12 months."""
    prs, slide, timer = reference()
    shape = draw(prs, slide, {"membership_tenure_text": sent}, timer=timer)
    assert shape is not None and shape.text == sent


@pytest.mark.parametrize("old_form", ["1YearInBNI", "5YearsInBNI", "5 years in bni",
                                       "5 Years in BNI", "5  Years In BNI", " 5 Years In BNI",
                                       "5 Years In BNI ", "05 Years In BNI"])
def test_forms_the_data_branch_never_sends_draw_nothing(old_form):
    prs, slide, timer = reference()
    before = snapshot(slide)
    assert draw(prs, slide, {"membership_tenure_text": old_form}, timer=timer) is None
    assert snapshot(slide) == before


@pytest.mark.parametrize("index,key", [(0, "weekly_presentation"),
                                       (1, "referrals_testimonials")])
def test_normal_values_keep_full_size_and_never_touch_next_presenter_or_artwork(index, key):
    prs, slide, timer = reference(index)
    old = list(slide.shapes)
    shape = draw(prs, slide, {"membership_tenure_text": "27 Years In BNI"}, key, timer)
    assert [r.font.size.pt for r in runs_of(shape)] == [48, 20]
    assert_clear(shape, old)
    photo = next(s for s in old if
                 (s.left, s.top, s.width, s.height) == (1004925, 2009851, 2971800, 3638397))
    assert_clear_of_outer_ring(shape, photo)
    # Centred between the timer and the footer swoosh, clear of both by >= 0.20 in.
    assert_centred_in_band(prs, timer, shape)
    assert (timer.left, timer.top, timer.width, timer.height) == TIMER


@pytest.mark.parametrize("index,key", [(0, "weekly_presentation"),
                                       (1, "referrals_testimonials")])
@pytest.mark.parametrize("band_in,words_shrink,number_shrinks", [
    (3.6, False, False), (2.6, True, False), (2.0, True, True), (1.6, True, True)])
def test_narrow_band_shrinks_words_first_then_the_number_never_truncating(
        index, key, band_in, words_shrink, number_shrinks, caplog):
    prs, slide, timer = reference(index)
    timer_right = timer.left + timer.width
    blocker = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, int(timer_right + Inches(band_in)),
        timer.top, prs.slide_width - int(timer_right + Inches(band_in)), timer.height)
    old = list(slide.shapes)
    with caplog.at_level("WARNING"):
        shape = draw(prs, slide, {"membership_tenure_text": "27 Years In BNI"}, key, timer)
    number, caption = runs_of(shape)
    assert shape.text == "27 Years In BNI"
    assert (caption.font.size.pt < 20) == words_shrink and caption.font.size.pt >= 10
    if number_shrinks:
        # Words are already at their floor before the number moves; it is reported.
        assert caption.font.size.pt == 10 and number.font.size.pt < 48
        assert "number shrunk" in caplog.text
    else:
        assert number.font.size.pt == 48 and "number shrunk" not in caplog.text
    assert number.font.size.pt > caption.font.size.pt and number.font.bold is True
    # Centred in the shortened band with >= 0.20 in either side; never overlapping the blocker.
    assert shape.left - timer_right >= Inches(.20)
    assert blocker.left - (shape.left + shape.width) >= Inches(.20)
    band_centre = (timer_right + blocker.left - Inches(.04)) / 2
    assert abs(shape.left + shape.width / 2 - band_centre) <= Inches(.02)
    assert measured_width(shape) < shape.width
    assert_clear(shape, old)


def test_smaller_band_gives_smaller_words():
    sizes = []
    for band in (2.9, 2.6):
        prs, slide, timer = reference()
        timer_right = timer.left + timer.width
        slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, int(timer_right + Inches(band)), timer.top,
            prs.slide_width - int(timer_right + Inches(band)), timer.height)
        shape = draw(prs, slide, {"membership_tenure_text": "27 Years In BNI"}, timer=timer)
        sizes.append(runs_of(shape)[1].font.size.pt)
    assert sizes[1] < sizes[0] < 20


def test_three_digit_value_stays_full_size_and_clear_of_every_frame():
    prs, slide, timer = reference(1)
    old = list(slide.shapes)
    shape = draw(prs, slide, {"membership_tenure_text": "125 Years In BNI"},
                 "referrals_testimonials", timer)
    assert shape.text == "125 Years In BNI"
    assert [r.font.size.pt for r in runs_of(shape)] == [48, 20]
    assert measured_width(shape) < shape.width
    assert_clear(shape, old)
    assert_centred_in_band(prs, timer, shape)


def reference_timer_video_size():
    """Pixel size of the real countdown movie inside the reference timer."""
    import re
    import subprocess
    import tempfile
    import imageio_ffmpeg
    from pptx.oxml.ns import qn
    prs, slide, timer = reference()
    video = timer._element.find('.//' + qn('a:videoFile'))
    media = slide.part.related_part(video.get(qn('r:link')))
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "timer.mp4"
        path.write_bytes(media.blob)
        out = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-i", str(path)],
                             capture_output=True, text=True).stderr
    width, height = map(int, re.search(r"Video:.*?, (\d+)x(\d+)", out).groups())
    return width, height


@pytest.mark.parametrize("index,key", [(0, "weekly_presentation"),
                                       (1, "referrals_testimonials")])
def test_number_is_exactly_the_countdown_digit_size_of_the_production_timer(index, key):
    """The digits live in the timer MOVIE: drawtext fontsize = int(0.7 * min(w, h)) px
    on a movie `h` px tall shown 1209751 EMU high -> 48.0 pt. Measured from the file."""
    video_w, video_h = reference_timer_video_size()
    font_px = int(min(video_w, video_h) * 0.7)
    digit_pt = font_px * TIMER[3] / video_h / 12700
    assert (video_w, video_h, font_px) == (174, 240, 121)
    assert abs(digit_pt - 48.0) < .05
    prs, slide, timer = reference(index)
    shape = draw(prs, slide, {"membership_tenure_text": "5 Years In BNI"}, key, timer)
    assert runs_of(shape)[0].font.size.pt == 48.0
    from templates_member_tenure import timer_digit_pt
    assert timer_digit_pt(timer) == 48.0


def test_number_is_the_theme_red_and_words_are_grey_or_red():
    from theme import RED
    prs, slide, timer = reference()
    shape = draw(prs, slide, {"membership_tenure_text": "5 Years In BNI"}, timer=timer)
    assert str(RED) == "C8102E"
    assert [str(r.font.color.rgb) for r in runs_of(shape)] == ["C8102E", "5D6268"]
    prs, slide, timer = reference()
    shape = draw(prs, slide, {"membership_tenure_text": "5 Years In BNI"}, timer=timer,
                 words_rgb=RGBColor(0xC8, 0x10, 0x2E))
    assert [str(r.font.color.rgb) for r in runs_of(shape)] == ["C8102E", "C8102E"]
    assert [r.font.size.pt for r in runs_of(shape)] == [48, 20]


def test_a_shorter_timer_caps_the_number_and_reports_it(caplog):
    prs, slide, timer = reference()
    timer.height = int(Inches(.6))
    timer.top = prs.slide_height - timer.height
    timer.width = int(timer.height * .72)
    with caplog.at_level("WARNING"):
        shape = draw(prs, slide, {"membership_tenure_text": "5 Years In BNI"}, timer=timer)
    assert shape is not None
    assert runs_of(shape)[0].font.size.pt < 48
    assert shape.top >= timer.top and shape.top + shape.height <= timer.top + timer.height


def test_the_drawing_never_touches_the_timer():
    for index, key in ((0, "weekly_presentation"), (1, "referrals_testimonials")):
        prs, slide, timer = reference(index)
        before = timer._element.xml
        draw(prs, slide, {"membership_tenure_text": "12 Years In BNI"}, key, timer)
        assert timer._element.xml == before
        assert (timer.left, timer.top, timer.width, timer.height) == TIMER


@pytest.mark.parametrize("value", [None, "", " ", "unknown", "0 Years In BNI",
                                    "1 Years In BNI", "5 Year In BNI", "0.5 Years In BNI", 5])
def test_empty_unknown_and_invalid_contract_add_no_shape(value):
    prs, slide, timer = reference()
    before = snapshot(slide)
    assert draw(prs, slide, {"membership_tenure_text": value}, timer=timer) is None
    assert snapshot(slide) == before


@pytest.mark.parametrize("data,key,has_timer", [
    ({}, "weekly_presentation", True),
    ({"membership_tenure_text": "5 Years In BNI"}, "weekly_presentation", False),
    ({"membership_tenure_text": "5 Years In BNI", "__unit": "fff"}, "referrals_testimonials", True),
    ({"membership_tenure_text": "5 Years In BNI"}, "fastest_finger_first", True),
    ({"membership_tenure_text": "5 Years In BNI"}, "power_slot", True),
    ({"membership_tenure_text": "5 Years In BNI", "__unit": "power_slot"}, "weekly_presentation", True),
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
    # Restrict the band right of the timer to 2.4in without touching reference frames.
    blocker = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE,
        timer.left + timer.width + Inches(2.4), timer.top,
        prs.slide_width - timer.left - timer.width - Inches(2.4), timer.height)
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
    short = draw(prs, slide, {"membership_tenure_text": "5 Years In BNI"}, timer=timer)
    slide.shapes._spTree.remove(short._element)
    label = "125 Years In BNI"
    long = draw(prs, slide, {"membership_tenure_text": label}, timer=timer)
    assert long.text == label
    assert runs_of(long)[0].font.size < runs_of(short)[0].font.size
    assert snapshot(slide)[:-1] == before
    assert photo.line.width == Pt(6)
    assert_clear(long, old)
    assert long.text_frame.word_wrap is False
    assert measured_width(long) < long.width
    assert_ratio_kept(long)


def test_no_room_omits_the_whole_label_logs_and_never_aborts_the_deck(caplog):
    prs, slide, timer = reference()
    slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, timer.left + timer.width,
        timer.top, prs.slide_width - timer.left - timer.width, timer.height)
    before = snapshot(slide)
    with caplog.at_level("WARNING"):
        assert draw(prs, slide, {"membership_tenure_text": "5 Years In BNI"}, timer=timer) is None
    assert "omitted" in caplog.text and "5 Years In BNI" in caplog.text
    assert snapshot(slide) == before


def test_room_below_the_legible_minimum_omits_rather_than_truncates():
    prs, slide, timer = reference()
    timer_right = timer.left + timer.width
    slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, int(timer_right + Inches(1.4)), timer.top,
        prs.slide_width - int(timer_right + Inches(1.4)), timer.height)
    before = snapshot(slide)
    assert draw(prs, slide, {"membership_tenure_text": "27 Years In BNI"}, timer=timer) is None
    assert snapshot(slide) == before


def test_invalid_label_is_logged_not_silent(caplog):
    prs, slide, timer = reference()
    with caplog.at_level("WARNING"):
        assert draw(prs, slide, {"membership_tenure_text": "5YearsInBNI"}, timer=timer) is None
    assert "not a valid tenure label" in caplog.text


def test_full_slide_background_is_not_a_tenure_obstacle():
    prs, slide, timer = reference()
    background = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0,
                                        prs.slide_width, prs.slide_height)
    slide.shapes._spTree.remove(background._element)
    slide.shapes._spTree.insert(2, background._element)
    before = snapshot(slide)
    shape = draw(prs, slide, {"membership_tenure_text": "5 Years In BNI"}, timer=timer)
    assert shape.text == "5 Years In BNI"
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
    result = assets.__wrapped__(tmp_path)
    result["lt20-bg"] = str(LT20_BG)
    return result


@pytest.mark.parametrize("key", ["weekly_presentation", "referrals_testimonials"])
@pytest.mark.parametrize("variant", ["photo", "no_photo", "video", "no_next"])
@pytest.mark.parametrize("label", ["1 Year In BNI", "5 Years In BNI",
                                   "125 Years In BNI", ""])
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
    styled = {**RECT_THEME, "fontFamily": "Arial", "background": LT20_THEME["background"], "timer": {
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
    deck = render(label)
    slide = deck.slides[0]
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
        assert_clear_of_outer_ring(shape, photo)
        assert_centred_in_band(deck, timer, shape)
        assert measured_width(shape) < shape.width
        assert_ratio_kept(shape)
        # Full size whenever the space allows it (every real variant does).
        if len(label) < 17:
            assert [r.font.size.pt for r in runs_of(shape)] == [48, 20]
    assert doc == original_doc


@pytest.mark.parametrize("key", ["weekly_presentation", "referrals_testimonials"])
@pytest.mark.parametrize("variant", ["photo", "video", "no_photo", "no_next"])
def test_legacy_entrypoints_omit_tenure_over_their_own_footer_art_without_moving_shapes(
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
    slide = builder(prs, {**data, "membership_tenure_text": "5 Years In BNI"})
    assert snapshot(slide)[:len(baseline.shapes)] == snapshot(baseline)
    # The legacy builders park the timer on the layout's own footer artwork (bottom-right):
    # there is no clear band right of it, so nothing is drawn and nothing moves.
    assert all(s.name != "membership_tenure_text" for s in slide.shapes)
    assert len(slide.shapes) == len(baseline.shapes)


def test_linked_compatibility_entrypoint_preserves_real_timer_and_omits_for_lack_of_room(renderer_assets):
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
    slide = weekly.build_weekly_presentation_slide(prs, {**data, "membership_tenure_text": "5 Years In BNI"},
                                                  resolved_layout=doc, asset_lookup=renderer_assets)
    # The compat layout parks a 0.65in timer at the far bottom-right: no room.
    assert snapshot(slide) == snapshot(baseline)
    assert all(s.name != "membership_tenure_text" for s in slide.shapes)


def test_selected_renderer_omits_label_for_real_no_space(renderer_assets):
    import theme
    import templates_weekly as weekly
    from test_weekly_ring_clearance import _document, _bbox, RECT_THEME
    from theme_runtime import theme_build_context
    doc = _document("weekly_presentation")
    doc["elements"].append({"id": "blocker", "type": "image", "assetId": "unrelated",
        "bbox": _bbox((TIMER[0] + TIMER[2], TIMER[1], 10200000, TIMER[3]))})
    prs = Presentation(theme.THEME_PATH)
    with theme_build_context(RECT_THEME):
        assert weekly.render_selected_member_master(prs, "weekly_presentation", {
            "name": "Test Member", "show_timer": True, "timer": 1,
            "membership_tenure_text": "5 Years In BNI"}, doc, renderer_assets)
    assert all(s.name != "membership_tenure_text" for s in prs.slides[0].shapes)
    # The countdown itself is still drawn, where the layout put it.
    assert any(s.shape_type == 16 and s.left == TIMER[0] for s in prs.slides[0].shapes)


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
            "name": "Test Member", "timer": 1, "membership_tenure_text": "5 Years In BNI",
            **data}, _document(key), renderer_assets)
    assert all(s.name != "membership_tenure_text" for s in prs.slides[0].shapes)
