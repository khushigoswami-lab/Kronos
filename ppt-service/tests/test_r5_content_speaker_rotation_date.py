"""R5 item 7: a long date on the Speaker Rotation badge shrinks to fit, never truncates.

Root cause of slide 148's "29 July 202": the admin UI's date input was capped at
11 characters (see src/lib/date-format.r5-content.test.ts). The renderer must
also never clip whatever date text it is handed.
"""
import os
import sys

import pytest
from pptx import Presentation

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from templates_misc import build_speaker_rotation_slide  # noqa: E402
from templates_weekly import _member_width_in  # noqa: E402
from theme import THEME_PATH  # noqa: E402


def _badges(slide):
    return [s for s in slide.shapes if s.has_text_frame and s.shape_type is not None
            and "AUTO_SHAPE" in str(s.shape_type)]


def _slide(dates):
    prs = Presentation(THEME_PATH)
    slots = [{"date": d, "names": "A & B"} for d in dates]
    return build_speaker_rotation_slide(prs, {"title": "Speaker Rotation", "slot_list": slots})


def test_full_date_text_is_kept_verbatim():
    slide = _slide(["29 July 2026", "5 Aug 2026"])
    texts = [b.text_frame.text for b in _badges(slide)]
    assert texts == ["29 July 2026", "5 Aug 2026"]


def test_normal_dates_keep_the_designed_24pt():
    slide = _slide(["28-Apr-2026", "29 July 2026"])
    assert [b.text_frame.paragraphs[0].font.size.pt for b in _badges(slide)] == [24, 24]


def test_very_long_date_text_shrinks_to_fit_the_badge():
    text = "29 September 2026 (Launchpad)"
    slide = _slide([text])
    (badge,) = _badges(slide)
    size = badge.text_frame.paragraphs[0].font.size.pt
    assert size < 24
    usable = int(badge.width) / 914400 - 0.2
    assert _member_width_in(text, size, "Arial", True) <= usable + 1e-6
    assert badge.text_frame.text == text
