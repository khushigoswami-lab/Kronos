"""
C17 (2026-05-04): Verify the 6 individual Silver Sponsor A-F slides
are present in MEETING_SLIDES (meeting_config.py).
"""
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from meeting_config import MEETING_SLIDES

EXPECTED_IDS = [f"slide_07{l}_silver_sponsor_{l}" for l in "abcdef"]


def test_silver_sponsor_catalog_entries_exist():
    catalog_ids = {s["id"] for s in MEETING_SLIDES}
    for sid in EXPECTED_IDS:
        assert sid in catalog_ids, f"{sid} missing from MEETING_SLIDES"


def test_silver_sponsor_entries_have_correct_fields():
    catalog_by_id = {s["id"]: s for s in MEETING_SLIDES}
    for sid in EXPECTED_IDS:
        entry = catalog_by_id[sid]
        assert entry["template"] == "sponsor_video_sequence", (
            f"{sid} template must be sponsor_video_sequence"
        )
        assert entry["section"] == "Announcements & Sponsors", (
            f"{sid} section must be 'Announcements & Sponsors'"
        )
        field_keys = {f["key"] for f in entry["fields"]}
        assert "sponsor_videos" in field_keys, f"{sid} must have sponsor_videos field"
        assert "people" in field_keys, f"{sid} must have people field"


def test_no_duplicate_slide_ids():
    ids = [s["id"] for s in MEETING_SLIDES]
    assert len(ids) == len(set(ids)), "Duplicate slide IDs found in MEETING_SLIDES"
