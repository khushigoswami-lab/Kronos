"""C4 (2026-05-03) — build_big_value_slide must keep long Indian-style numbers
on a single line. Sasha reported "Rs. 5,17,51,08,294/-" rendering across two
lines on slide_54_tyfcb_stats; root cause is tf.word_wrap = True combined with
a 72pt floor for >14-char strings.

These tests pin the regression: word_wrap must be False so the auto-shrunk
font (which bottoms out at a smaller size for very long values) renders on
exactly one paragraph line.
"""

import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from pptx import Presentation
from templates_misc import build_big_value_slide

THEME = os.path.join(
    os.path.dirname(__file__), '..', 'static', 'assets', 'kronos_theme.pptx'
)


def _value_textbox(slide, value_substring):
    """Find the textbox whose text contains the value substring."""
    matches = [
        s for s in slide.shapes
        if s.has_text_frame and value_substring in s.text_frame.text
    ]
    assert len(matches) == 1, (
        f"expected exactly one textbox containing {value_substring!r}, "
        f"found {len(matches)}"
    )
    return matches[0]


@pytest.mark.parametrize(
    "value",
    [
        "5,17,51,08,294",          # Sasha's stripped value (14 chars)
        "Rs. 5,17,51,08,294/-",    # the literal user-entered value (20 chars)
        "1,23,45,67,89,012",        # 17 chars — the new tier
    ],
)
def test_long_value_stays_single_line(value):
    """Long numeric values should render on exactly one line in the value textbox."""
    prs = Presentation(THEME)
    slide = build_big_value_slide(prs, {
        'title': 'Total Business Done',
        'value': value,
    })
    box = _value_textbox(slide, value[:6])
    tf = box.text_frame
    # word_wrap must be False so the value never breaks across multiple lines.
    assert tf.word_wrap is False, (
        "tf.word_wrap should be False to keep value on a single line"
    )
    # Exactly one paragraph (no implicit newlines).
    assert len(tf.paragraphs) == 1, (
        f"expected 1 paragraph, found {len(tf.paragraphs)}"
    )


def test_short_value_still_renders_huge():
    """C4 must not regress short-value rendering (e.g. "152" stays at 200pt)."""
    prs = Presentation(THEME)
    slide = build_big_value_slide(prs, {
        'title': 'Referrals',
        'value': '152',
    })
    box = _value_textbox(slide, '152')
    p = box.text_frame.paragraphs[0]
    # 200pt = 200 * 12700 EMU per Pt
    expected_pt = 200
    actual_pt = p.font.size.pt if p.font.size else None
    assert actual_pt == expected_pt, (
        f"short value should render at {expected_pt}pt, got {actual_pt}pt"
    )
