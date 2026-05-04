"""
C28 (2026-05-04): Silver Sponsor A-F card slides should render with the title
"Silver Sponsor" (all 6 identical) — NOT "Silver Sponsor A", "B", etc.

The /designations admin UI and the /slide-manager UI still use the
catalog `label` ("Silver Sponsor A", "B", …) so admins can differentiate
the six slots. Only the rendered slide title is collapsed.

The slide title comes from the `default` value of the `title` field
in MEETING_SLIDES — see app.py's per-slide default-fill loop. So fixing
the default at the catalog level is sufficient.
"""
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from meeting_config import MEETING_SLIDES

EXPECTED_IDS = [f"slide_07{l}_silver_sponsor_{l}" for l in "abcdef"]


def test_silver_sponsor_a_to_f_title_default_is_collapsed():
    """The `title` field default for slide_07a..07f must be 'Silver Sponsor'
    (no per-slot suffix)."""
    catalog_by_id = {s["id"]: s for s in MEETING_SLIDES}
    for sid in EXPECTED_IDS:
        entry = catalog_by_id[sid]
        title_field = next(
            (f for f in entry["fields"] if f.get("key") == "title"),
            None,
        )
        assert title_field is not None, f"{sid}: no `title` field in catalog"
        assert title_field.get("default") == "Silver Sponsor", (
            f"{sid}: title default is "
            f"'{title_field.get('default')}', expected 'Silver Sponsor'"
        )


def test_silver_sponsor_a_to_f_label_keeps_a_b_suffix():
    """The catalog `label` (used in the /slide-manager UI) must keep the
    A/B/C/D/E/F suffix so admins can tell the slots apart."""
    catalog_by_id = {s["id"]: s for s in MEETING_SLIDES}
    for letter in "abcdef":
        sid = f"slide_07{letter}_silver_sponsor_{letter}"
        entry = catalog_by_id[sid]
        expected = f"Silver Sponsor {letter.upper()}"
        assert entry["label"] == expected, (
            f"{sid}: label is '{entry['label']}', expected '{expected}'"
        )
