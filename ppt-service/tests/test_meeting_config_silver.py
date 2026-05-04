"""
Verify the 6 individual Silver Sponsor A-F slides are present in
MEETING_SLIDES (meeting_config.py).

History:
- C17 (2026-04-30): Introduced as `sponsor_video_sequence` slides.
- MR !149 (2026-05-03): Split into a `presenter_card` name slide +
  a separate STATIC `video` slide per slot
  (slide_07a_silver_sponsor_a + slide_07a_silver_sponsor_a_video, …).
- C28 (2026-05-04): Title default collapsed to "Silver Sponsor" (no per-slot
  letter suffix) so the rendered deck reads as 6 equal sponsor cards.
"""
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from meeting_config import MEETING_SLIDES

EXPECTED_NAME_IDS = [f"slide_07{l}_silver_sponsor_{l}" for l in "abcdef"]
EXPECTED_VIDEO_IDS = [f"slide_07{l}_silver_sponsor_{l}_video" for l in "abcdef"]
EXPECTED_IDS = EXPECTED_NAME_IDS + EXPECTED_VIDEO_IDS


def test_silver_sponsor_catalog_entries_exist():
    catalog_ids = {s["id"] for s in MEETING_SLIDES}
    for sid in EXPECTED_IDS:
        assert sid in catalog_ids, f"{sid} missing from MEETING_SLIDES"


def test_silver_sponsor_name_entries_use_presenter_card():
    """The name-card slides render via presenter_card, with title/name/photo/
    company/category fields. Template is locked at the catalog level (matches
    RoleSlideMapping.templateKey on silver-sponsor-{a..f} roles)."""
    catalog_by_id = {s["id"]: s for s in MEETING_SLIDES}
    for sid in EXPECTED_NAME_IDS:
        entry = catalog_by_id[sid]
        assert entry["template"] == "presenter_card", (
            f"{sid} template must be presenter_card"
        )
        assert entry["section"] == "Announcements & Sponsors", (
            f"{sid} section must be 'Announcements & Sponsors'"
        )
        field_keys = {f["key"] for f in entry["fields"]}
        for required in ("title", "name", "photo", "company", "category"):
            assert required in field_keys, f"{sid} must have {required} field"


def test_silver_sponsor_video_entries_are_static_video_template():
    """The paired video slides are STATIC, video-templated, with a single
    video_path field — admins upload via /slide-manager."""
    catalog_by_id = {s["id"]: s for s in MEETING_SLIDES}
    for sid in EXPECTED_VIDEO_IDS:
        entry = catalog_by_id[sid]
        assert entry["template"] == "video", (
            f"{sid} template must be video"
        )
        assert entry["section"] == "Announcements & Sponsors", (
            f"{sid} section must be 'Announcements & Sponsors'"
        )
        field_keys = {f["key"] for f in entry["fields"]}
        assert "video_path" in field_keys, f"{sid} must have video_path field"


def test_no_duplicate_slide_ids():
    ids = [s["id"] for s in MEETING_SLIDES]
    assert len(ids) == len(set(ids)), "Duplicate slide IDs found in MEETING_SLIDES"
