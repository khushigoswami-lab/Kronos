"""C6 (2026-05-03) — Positive Quote slide should auto-cascade lines one-by-one
with a 1.5s delay between lines. python-pptx has no animation API, so we
inject the <p:timing> XML element directly into the slide.

Tests verify:
- Multi-line quote produces a <p:timing> element with one effect per line
- Single-line quote produces no animation (nothing to cascade)
- The resulting .pptx still opens cleanly via python-pptx (XML well-formed)
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from pptx import Presentation
from templates_content import build_quote_slide

THEME = os.path.join(
    os.path.dirname(__file__), '..', 'static', 'assets', 'kronos_theme.pptx'
)
P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"


def _timing_elements(slide):
    return slide._element.findall(f".//{{{P_NS}}}timing")


def _per_paragraph_effects(slide):
    """Count <p:par> nodes that wrap a per-paragraph appear effect."""
    timings = _timing_elements(slide)
    if not timings:
        return []
    # Each per-line effect contains a <p:tgtEl><p:spTgt><p:txEl><p:pRg> targeting one paragraph.
    return timings[0].findall(f".//{{{P_NS}}}pRg")


def test_multi_line_quote_has_per_paragraph_animation():
    prs = Presentation(THEME)
    quote = "Be the change you wish to see in the world.\n— Mahatma Gandhi"
    slide = build_quote_slide(prs, {'title': 'Positive Quote', 'content': quote})
    effects = _per_paragraph_effects(slide)
    assert len(effects) == 2, (
        f"expected 2 per-paragraph effects (one per line), got {len(effects)}"
    )
    # Each pRg targets a single paragraph index (st == end)
    for prg in effects:
        st = prg.get('st')
        end = prg.get('end')
        assert st == end, f"each effect should target one paragraph; got st={st} end={end}"


def test_three_line_quote_has_three_effects():
    prs = Presentation(THEME)
    slide = build_quote_slide(prs, {
        'title': 'Positive Quote',
        'content': 'Line one\nLine two\nLine three',
    })
    effects = _per_paragraph_effects(slide)
    assert len(effects) == 3, f"expected 3 effects, got {len(effects)}"
    # Indices should be 0, 1, 2 in order
    indices = sorted(int(p.get('st')) for p in effects)
    assert indices == [0, 1, 2], f"expected paragraph indices [0,1,2], got {indices}"


def test_single_line_quote_has_no_animation():
    prs = Presentation(THEME)
    slide = build_quote_slide(prs, {
        'title': 'Positive Quote',
        'content': 'Just one line, no cascade needed',
    })
    effects = _per_paragraph_effects(slide)
    assert len(effects) == 0, f"single line should have no animation effects, got {len(effects)}"


def test_quote_slide_pptx_round_trips_through_python_pptx(tmp_path):
    """XML injection must produce a file python-pptx can re-open cleanly.

    This catches malformed XML / namespace mistakes that would corrupt the
    deck — the test would fail to load otherwise.
    """
    prs = Presentation(THEME)
    build_quote_slide(prs, {
        'title': 'Positive Quote',
        'content': 'First line\nSecond line\nThird line',
    })
    out = tmp_path / "quote_test.pptx"
    prs.save(str(out))
    # Re-open the saved file
    reopened = Presentation(str(out))
    # Should have at least one slide (theme + our added slide)
    assert len(reopened.slides) >= 1


def test_animation_delay_is_1500ms():
    """Each cascading line should appear 1500ms after the previous."""
    prs = Presentation(THEME)
    slide = build_quote_slide(prs, {
        'title': 'Positive Quote',
        'content': 'A\nB\nC',
    })
    timings = _timing_elements(slide)
    assert len(timings) == 1
    # Find all <p:cond delay="..."> nodes that have a parent stCondLst
    conds = timings[0].findall(f".//{{{P_NS}}}stCondLst/{{{P_NS}}}cond")
    delays = [int(c.get('delay', '0')) for c in conds]
    # First line: delay=0; subsequent lines: delay=1500
    assert 1500 in delays, f"expected at least one 1500ms delay; got {delays}"
