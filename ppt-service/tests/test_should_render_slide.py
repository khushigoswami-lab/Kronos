"""Tests for should_render_slide() — the helper that decides whether a slide
should appear in the rendered deck given the `enabled` dict from the Node side.

Why this exists (Task C10): the inline filter at app.py:639-641 used
`enabled.get(slide_id, True)`, which silently rendered any slide_id missing
from the dict. With the Node fix that now sends a complete dict for every
SlideDefinition row, we want Python to refuse to render unknown slide_ids
(strict mode). To preserve backward compatibility with stale meeting-data
files that have an empty `enabled` dict, we keep "render all" as the
fallback when the dict is wholly empty (legacy mode).

Run:
    python -m pytest ppt-service/tests/test_should_render_slide.py -v
"""
import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from full_generation import should_render_slide  # noqa: E402


# ── Strict mode (non-empty dict) ────────────────────────────────────────────


def test_strict_mode_explicit_true_renders():
    enabled = {"slide_01_welcome": True, "slide_02_agenda": False}
    assert should_render_slide("slide_01_welcome", enabled) is True


def test_strict_mode_explicit_false_skips():
    enabled = {"slide_01_welcome": True, "slide_02_agenda": False}
    assert should_render_slide("slide_02_agenda", enabled) is False


def test_strict_mode_unknown_slide_id_skips():
    """The bug: missing slide_ids USED TO render by default. Now they skip."""
    enabled = {"slide_01_welcome": True}  # non-empty → strict mode
    assert should_render_slide("slide_99_mystery", enabled) is False


# ── Legacy mode (empty dict / None) ─────────────────────────────────────────


def test_empty_dict_is_legacy_render_all():
    """Backward compat: stale meeting-data.json with no toggles → render all."""
    assert should_render_slide("slide_01_welcome", {}) is True
    assert should_render_slide("anything", {}) is True


def test_none_is_legacy_render_all():
    assert should_render_slide("slide_01_welcome", None) is True


def test_non_dict_is_legacy_render_all():
    """Defensive: malformed payloads degrade safely."""
    for bad in ("string", 42, [], True):
        assert should_render_slide("slide_01_welcome", bad) is True


# ── Overflow chunk semantics (slide_id__2, slide_id__3, …) ──────────────────


def test_overflow_chunk_inherits_base_enabled_state_disabled():
    """Overflow chunks (e.g. slide_X__2) inherit the base slide's flag.

    The base is the ONLY entry the dict carries — chunks are emitted at
    runtime by Node's distributeEvenly, so they are never in the dict.
    Strict mode would skip them by default. The helper must consult the
    base id when the candidate id matches the overflow naming convention.
    """
    enabled = {"slide_X": False}
    assert should_render_slide("slide_X__2", enabled) is False
    assert should_render_slide("slide_X__3", enabled) is False


def test_overflow_chunk_inherits_base_enabled_state_enabled():
    enabled = {"slide_X": True, "slide_Y": False}
    assert should_render_slide("slide_X__2", enabled) is True
    assert should_render_slide("slide_X__3", enabled) is True


def test_overflow_chunk_with_unknown_base_skips_in_strict_mode():
    """If even the base id isn't in the dict (strict), skip the chunk too."""
    enabled = {"slide_X": True}
    assert should_render_slide("slide_unknown__2", enabled) is False
