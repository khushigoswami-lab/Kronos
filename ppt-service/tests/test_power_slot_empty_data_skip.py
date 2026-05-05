"""
Round 7 M26 — Python-side null-guard for build_power_slot_slide.

Defense-in-depth replacement for the M21 enabled-dict skip in bundle +
auto-generate paths (which had the side effect of breaking media embedding —
Round 7 C41). The standalone-catalog dispatch passes the full
SlideDefinition.config which contains a 'power_slots' array key; the per-item
interleave dispatch (templates_weekly.py:174) passes a flat single-item dict
with 'media_path' / 'media_type' / 'next_presenter' / etc. These tests cover
both shapes.

Plan reference: docs/plans/2026-05-08-ppt-round7-fixes.md (M26).
"""
import os
import sys

from pptx import Presentation

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from templates_power_slot import build_power_slot_slide  # noqa: E402

THEME_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "static", "assets", "kronos_theme.pptx",
)


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


# ── Empty-data guard: catalog standalone dispatch with no media ─────────────
def test_returns_none_when_data_is_none():
    """build_power_slot_slide(prs, None) returns None (no slide added)."""
    prs = _new_prs()
    initial_count = len(prs.slides)
    result = build_power_slot_slide(prs, None)
    assert result is None, "expected None when data is None"
    assert len(prs.slides) == initial_count, (
        "no slide must be added when guard rejects the call"
    )


def test_returns_none_when_data_is_empty_dict():
    """build_power_slot_slide(prs, {}) returns None — no media at all."""
    prs = _new_prs()
    initial_count = len(prs.slides)
    result = build_power_slot_slide(prs, {})
    assert result is None, "expected None when data is empty dict"
    assert len(prs.slides) == initial_count


def test_returns_none_when_power_slots_array_is_empty():
    """build_power_slot_slide(prs, {'power_slots': []}) returns None.

    This is the catalog standalone-dispatch shape with an empty array — i.e.
    admin enabled the slide but uploaded no slots. The C34 blank-slide bug.
    """
    prs = _new_prs()
    initial_count = len(prs.slides)
    result = build_power_slot_slide(prs, {"power_slots": []})
    assert result is None, "expected None when power_slots array is empty"
    assert len(prs.slides) == initial_count


# ── Renders when data carries a power_slots array (catalog dispatch) ─────────
def test_returns_slide_when_power_slots_array_has_items():
    """Catalog dispatch with at least one power_slot entry → renders a slide."""
    prs = _new_prs()
    initial_count = len(prs.slides)
    result = build_power_slot_slide(prs, {
        "power_slots": [
            {"order": 1, "media_path": "/x.mp4", "media_type": "video"},
        ],
    })
    assert result is not None, "expected a non-None slide object"
    assert len(prs.slides) == initial_count + 1


# ── Regression: per-item interleave dispatch (Round 4 M8) ────────────────────
# templates_weekly.py:174 calls build_power_slot_slide with a flat dict that
# carries 'media_path' / 'media_type' / 'next_presenter' but NO 'power_slots'
# key. The guard MUST NOT short-circuit these calls — that would re-break
# the C41 fix.
def test_interleave_image_call_renders_slide():
    """Per-item interleave shape (image): renders even with empty media_path."""
    prs = _new_prs()
    initial_count = len(prs.slides)
    result = build_power_slot_slide(prs, {
        "__unit": "power_slot",
        "title": "Slot A",
        "media_path": "",
        "media_type": "image",
        "next_presenter": "Alice",
    })
    assert result is not None
    assert len(prs.slides) == initial_count + 1


def test_interleave_video_call_renders_slide():
    """Per-item interleave shape (video): renders with media_path set."""
    prs = _new_prs()
    initial_count = len(prs.slides)
    result = build_power_slot_slide(prs, {
        "__unit": "power_slot",
        "title": "Slot B",
        "media_path": "/some/video.mp4",
        "media_type": "video",
        "next_presenter": "Bob",
    })
    assert result is not None
    assert len(prs.slides) == initial_count + 1
