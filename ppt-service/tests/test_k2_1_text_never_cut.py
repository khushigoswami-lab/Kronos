"""K2.1: text is never silently cut. Extra slots/stats shrink onto the same slide."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from pptx import Presentation  # noqa: E402
from pptx.util import Emu  # noqa: E402

from theme import THEME_PATH  # noqa: E402
from templates_misc import build_speaker_rotation_slide  # noqa: E402
from templates_content import build_stats_slide, build_person_stats_slide  # noqa: E402


def _texts(slide):
    return [s.text_frame.text for s in slide.shapes if s.has_text_frame and s.text_frame.text]


def _assert_inside_slide(prs, slide):
    for shape in slide.shapes:
        assert shape.top >= 0 and shape.left >= 0, shape.name
        assert shape.top + shape.height <= prs.slide_height + Emu(10), shape.name
        assert shape.left + shape.width <= prs.slide_width + Emu(10), shape.name


def _rotation(n, launchpad=''):
    return {
        'title': 'Speaker Rotation',
        'launchpad': launchpad,
        'slot_list': [{'date': f'{i + 1:02d}-04-2026', 'names': f'Member {i} & Partner {i}'}
                      for i in range(n)],
    }


def test_six_speaker_rotation_dates_all_appear():
    prs = Presentation(THEME_PATH)
    slide = build_speaker_rotation_slide(prs, _rotation(6, 'Dr. Kathan Talsania'))
    texts = _texts(slide)
    for i in range(6):
        assert f'{i + 1:02d}-04-2026' in ' '.join(texts) or any(f'{i + 1:02d}' in t for t in texts)
        assert f'Member {i} & Partner {i}' in texts
    assert any('Launchpad' in t for t in texts)
    _assert_inside_slide(prs, slide)


def test_ten_speaker_rotation_slots_all_appear():
    prs = Presentation(THEME_PATH)
    slide = build_speaker_rotation_slide(prs, _rotation(10))
    texts = _texts(slide)
    for i in range(10):
        assert f'Member {i} & Partner {i}' in texts
    _assert_inside_slide(prs, slide)


def test_four_speaker_rotation_slots_keep_original_font():
    prs = Presentation(THEME_PATH)
    slide = build_speaker_rotation_slide(prs, _rotation(4))
    sizes = [s.text_frame.paragraphs[0].font.size.pt for s in slide.shapes
             if s.has_text_frame and s.text_frame.text.startswith('Member')]
    assert sizes == [28.0] * 4


def test_six_stats_all_appear():
    prs = Presentation(THEME_PATH)
    stats = [{'value': str(100 + i), 'label': f'Label {i}'} for i in range(6)]
    slide = build_stats_slide(prs, {'title': 'Stats', 'stats': stats})
    texts = _texts(slide)
    for i in range(6):
        assert str(100 + i) in texts and f'Label {i}' in texts


def test_nine_stats_all_appear_inside_slide():
    prs = Presentation(THEME_PATH)
    stats = [{'value': str(100 + i), 'label': f'Label {i}'} for i in range(9)]
    slide = build_stats_slide(prs, {'title': 'Stats', 'stats': stats})
    texts = _texts(slide)
    for i in range(9):
        assert str(100 + i) in texts and f'Label {i}' in texts
    _assert_inside_slide(prs, slide)


def test_person_stats_six_all_appear_inside_slide():
    prs = Presentation(THEME_PATH)
    stats = [{'value': f'{i}00+', 'label': f'Label {i}'} for i in range(6)]
    slide = build_person_stats_slide(prs, {'title': 'Region Stats', 'stats': stats})
    texts = _texts(slide)
    for i in range(6):
        assert f'{i}00+' in texts and f'Label {i}' in texts
    _assert_inside_slide(prs, slide)
