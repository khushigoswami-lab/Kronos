"""E2 isolated drawing tests; frozen reference slides are not renderer proof."""
import io
import sys
from pathlib import Path

import pytest
from PIL import ImageFont
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches, Pt

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

REFERENCE = (Path(__file__).resolve().parents[2] / "artifacts" /
             "ppt-tuesday-20261013/daytime/E2/reference-member-slides.pptx")
TIMER = (1004925, 5648248, 880567, 1209751)


def draw(prs, slide, data, key="weekly_presentation", timer=None):
    # Import inside the test so the RED receipt reports the absent feature.
    from templates_member_tenure import draw_membership_tenure
    return draw_membership_tenure(
        slide, data, template_key=key, timer_shape=timer,
        slide_width=prs.slide_width, slide_height=prs.slide_height)


def reference(index=0):
    prs = Presentation(REFERENCE)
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
        photo = slide.shapes[3]
        slide.shapes._spTree.remove(photo._element)
        photo = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE,
            1004925, 2009851, 2971800, 3638397)
        photo.text = "No Photo"
    else:
        photo = slide.shapes[3]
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
