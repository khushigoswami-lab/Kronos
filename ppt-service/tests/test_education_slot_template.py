"""Round 7 / M25 — Education Slot multi-asset dispatcher template.

The Education Slot is a single catalog entry whose render path is chosen by
which asset the admin uploaded via /slide-manager:

    - video_path → build_video_slide (full-bleed, like National Anthem)
    - image      → build_image_slide with full_slide='false' override
                   (constrained image; header/footer chrome visible)
    - pptx_path  → build_external_pptx_slide (external pptx merge)
    - nothing    → returns None; deck-build skips emission via
                   slideHasMissingRequiredAsset

These tests use unittest.mock.patch to stub the three delegated builders so
we can assert (a) which one was invoked and (b) what data was passed through.
"""
import os
import sys
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _patch_targets():
    """The dispatcher imports the three builders into its own module; mock
    them on the dispatcher module so the wrapped imports are intercepted.
    """
    return (
        "templates_education_slot.build_video_slide",
        "templates_education_slot.build_image_slide",
        "templates_education_slot.build_external_pptx_slide",
    )


def test_education_slot_video_path_dispatches_to_video_builder():
    """When data has a video_path, dispatcher calls build_video_slide once
    with the same data and returns its result.
    """
    from templates_education_slot import build_education_slot_slide
    prs = MagicMock(name="Presentation")
    sentinel_slide = object()
    target_video, target_image, target_pptx = _patch_targets()
    with patch(target_video, return_value=sentinel_slide) as m_video, \
         patch(target_image) as m_image, \
         patch(target_pptx) as m_pptx:
        out = build_education_slot_slide(prs, {"video_path": "/x.mp4"})
    assert out is sentinel_slide, "should return the video builder's slide"
    m_video.assert_called_once()
    args, _ = m_video.call_args
    assert args[0] is prs
    assert args[1].get("video_path") == "/x.mp4"
    m_image.assert_not_called()
    m_pptx.assert_not_called()


def test_education_slot_image_dispatches_to_image_builder_with_full_slide_false():
    """When data has an image, dispatcher calls build_image_slide with
    full_slide overridden to 'false' (per user spec: image stays inside the
    safe zone with header/footer chrome visible — NOT full-bleed).
    """
    from templates_education_slot import build_education_slot_slide
    prs = MagicMock(name="Presentation")
    sentinel_slide = object()
    target_video, target_image, target_pptx = _patch_targets()
    with patch(target_video) as m_video, \
         patch(target_image, return_value=sentinel_slide) as m_image, \
         patch(target_pptx) as m_pptx:
        out = build_education_slot_slide(prs, {"image": "/x.jpg"})
    assert out is sentinel_slide
    m_image.assert_called_once()
    args, _ = m_image.call_args
    assert args[0] is prs
    payload = args[1]
    assert payload.get("image") == "/x.jpg"
    assert payload.get("full_slide") == "false", (
        "image branch must override full_slide='false' so the image stays "
        "inside the safe zone (header/footer chrome visible)."
    )
    m_video.assert_not_called()
    m_pptx.assert_not_called()


def test_education_slot_pptx_path_dispatches_to_external_pptx_builder():
    """When data has pptx_path, dispatcher calls build_external_pptx_slide."""
    from templates_education_slot import build_education_slot_slide
    prs = MagicMock(name="Presentation")
    sentinel_slide = object()
    target_video, target_image, target_pptx = _patch_targets()
    with patch(target_video) as m_video, \
         patch(target_image) as m_image, \
         patch(target_pptx, return_value=sentinel_slide) as m_pptx:
        out = build_education_slot_slide(prs, {"pptx_path": "/x.pptx"})
    assert out is sentinel_slide
    m_pptx.assert_called_once()
    args, _ = m_pptx.call_args
    assert args[0] is prs
    assert args[1].get("pptx_path") == "/x.pptx"
    m_video.assert_not_called()
    m_image.assert_not_called()


def test_education_slot_empty_data_returns_none():
    """No asset uploaded → dispatcher returns None; no builder called."""
    from templates_education_slot import build_education_slot_slide
    prs = MagicMock(name="Presentation")
    target_video, target_image, target_pptx = _patch_targets()
    with patch(target_video) as m_video, \
         patch(target_image) as m_image, \
         patch(target_pptx) as m_pptx:
        out_empty = build_education_slot_slide(prs, {})
        out_none = build_education_slot_slide(prs, None)
        out_title_only = build_education_slot_slide(prs, {"title": "foo"})
    assert out_empty is None
    assert out_none is None
    assert out_title_only is None, (
        "title alone is not an asset; should still skip emission"
    )
    m_video.assert_not_called()
    m_image.assert_not_called()
    m_pptx.assert_not_called()
