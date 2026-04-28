"""Layout tests for build_speaker_rotation_slide() (Task C7).

Verifies that:
- date textbox font size is at least 24pt (was 14pt)
- names textbox font size is at least 28pt (was 20pt)
- names box is at least 6.0" wide so longer names don't overlap
- no team_label textbox is rendered (the field is dropped from the slide)

Run:
    python -m pytest ppt-service/tests/test_speaker_rotation_layout.py -v
"""
import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from pptx import Presentation
from pptx.util import Inches

from templates_misc import build_speaker_rotation_slide
from theme import THEME_PATH


# ── helpers ──────────────────────────────────────────────────────────


def _new_prs():
    return Presentation(THEME_PATH)


def _emu_to_in(emu):
    return float(emu) / 914400.0


def _find_textboxes_with_text(slide, predicate):
    """Yield shapes whose text frame contains text matching predicate(str) -> bool."""
    out = []
    for shape in slide.shapes:
        if not shape.has_text_frame:
            continue
        text = (shape.text_frame.text or "").strip()
        if text and predicate(text):
            out.append(shape)
    return out


def _max_font_pt(shape):
    """Return the largest paragraph[0] font size (in pt) across runs/paragraphs.
    Some shapes set sz on the paragraph and not the run; we check both.
    """
    if not shape.has_text_frame:
        return 0
    best = 0
    for para in shape.text_frame.paragraphs:
        size = para.font.size
        if size:
            best = max(best, int(size.pt))
        for run in para.runs:
            rs = run.font.size
            if rs:
                best = max(best, int(rs.pt))
    return best


SAMPLE_DATA = {
    "title": "Speaker Rotation",
    "slot_list": [
        {"date": "01-Apr-2026", "names": "Dr. Vishwanath Krishnamurthy & Mehul Patel"},
        {"date": "08-Apr-2026", "names": "Alice Smith & Bob Jones"},
        {"date": "15-Apr-2026", "names": "Charlie Davis"},
        {"date": "22-Apr-2026", "names": "Erin Adams"},
    ],
    "launchpad": "Dr. Kathan Talsania",
}


# ── tests ────────────────────────────────────────────────────────────


def test_date_font_size_at_least_24pt():
    """C7: date badge font bumped from 14pt -> >=24pt."""
    prs = _new_prs()
    slide = build_speaker_rotation_slide(prs, SAMPLE_DATA)

    # Find date textboxes — they contain the date strings.
    date_shapes = _find_textboxes_with_text(slide, lambda t: "01-Apr-2026" in t)
    assert date_shapes, "expected a textbox containing the first date"
    pt = _max_font_pt(date_shapes[0])
    assert pt >= 24, f"date font should be >=24pt, got {pt}pt"


def test_names_font_size_at_least_28pt():
    """C7: names font bumped from 20pt -> >=28pt."""
    prs = _new_prs()
    slide = build_speaker_rotation_slide(prs, SAMPLE_DATA)

    names_shapes = _find_textboxes_with_text(
        slide, lambda t: "Vishwanath" in t or "Alice Smith" in t
    )
    assert names_shapes, "expected a textbox containing presenter names"
    pt = _max_font_pt(names_shapes[0])
    assert pt >= 28, f"names font should be >=28pt, got {pt}pt"


def test_names_box_width_at_least_6_inches():
    """C7: names column widened 5.0\" -> >=6.0\" so long names don't overlap."""
    prs = _new_prs()
    slide = build_speaker_rotation_slide(prs, SAMPLE_DATA)

    names_shapes = _find_textboxes_with_text(
        slide, lambda t: "Vishwanath" in t
    )
    assert names_shapes, "expected names textbox"
    width_in = _emu_to_in(names_shapes[0].width)
    assert width_in >= 6.0, f"names box width should be >=6.0\", got {width_in:.3f}\""


def test_no_team_label_rendered():
    """C7: team_label is dropped — even if data legacy-includes it, nothing is rendered."""
    prs = _new_prs()
    legacy_data = dict(SAMPLE_DATA)
    legacy_data["slot_list"] = [
        {"date": "01-04-2026", "names": "Alice", "team_label": "Power Team"},
        {"date": "08-04-2026", "names": "Bob", "team_label": "Eagle Squad"},
        {"date": "15-04-2026", "names": "Charlie", "team_label": "Phoenix"},
        {"date": "22-04-2026", "names": "Diana", "team_label": "Hawks"},
    ]
    slide = build_speaker_rotation_slide(prs, legacy_data)

    # No shape may render any of the team_label values.
    forbidden = {"Power Team", "Eagle Squad", "Phoenix", "Hawks"}
    for shape in slide.shapes:
        if not shape.has_text_frame:
            continue
        text = (shape.text_frame.text or "").strip()
        for label in forbidden:
            assert label not in text, (
                f"team_label '{label}' should not be rendered, but found in text: {text!r}"
            )


def test_no_overlap_between_left_and_right_columns():
    """C7: with widened columns (>=6.0\"), left & right columns must still fit on a 13.333\" wide slide."""
    prs = _new_prs()
    slide = build_speaker_rotation_slide(prs, SAMPLE_DATA)

    # Find left and right names boxes by text content.
    left_box = _find_textboxes_with_text(slide, lambda t: "Vishwanath" in t)
    right_box = _find_textboxes_with_text(slide, lambda t: "Alice Smith" in t)
    assert left_box and right_box, "expected both left and right column names boxes"

    left_right_edge = _emu_to_in(left_box[0].left + left_box[0].width)
    right_left_edge = _emu_to_in(right_box[0].left)
    # Right box must start at or after where the left box ends.
    assert right_left_edge >= left_right_edge, (
        f"columns overlap: left ends at {left_right_edge:.3f}\", right starts at {right_left_edge:.3f}\""
    )


def test_iso_date_input_rendered_as_dd_mmm_yyyy():
    """Stored yyyy-mm-dd must render as dd-MMM-yyyy on the slide."""
    prs = _new_prs()
    iso_data = {
        "title": "Speaker Rotation",
        "slot_list": [
            {"date": "2026-04-01", "names": "Alice"},
            {"date": "2026-04-08", "names": "Bob"},
            {"date": "2026-04-15", "names": "Charlie"},
            {"date": "2026-04-22", "names": "Diana"},
        ],
    }
    slide = build_speaker_rotation_slide(prs, iso_data)

    expected = {"01-Apr-2026", "08-Apr-2026", "15-Apr-2026", "22-Apr-2026"}
    forbidden_iso = {"2026-04-01", "2026-04-08", "2026-04-15", "2026-04-22"}
    rendered = set()
    for shape in slide.shapes:
        if not shape.has_text_frame:
            continue
        text = (shape.text_frame.text or "").strip()
        for iso in forbidden_iso:
            assert iso not in text, f"raw ISO date {iso!r} leaked onto slide: {text!r}"
        for dmy in expected:
            if dmy in text:
                rendered.add(dmy)
    assert rendered == expected, f"missing reformatted dates: expected {expected}, found {rendered}"


def test_legacy_dd_mm_yyyy_rendered_as_dd_mmm_yyyy():
    """Pre-existing DD-MM-YYYY entries (legacy free text) must be reformatted to dd-MMM-yyyy on the slide."""
    prs = _new_prs()
    legacy_data = {
        "title": "Speaker Rotation",
        "slot_list": [
            {"date": "01-04-2026", "names": "Alice"},
            {"date": "08-04-2026", "names": "Bob"},
            {"date": "15-04-2026", "names": "Charlie"},
            {"date": "22-04-2026", "names": "Diana"},
        ],
    }
    slide = build_speaker_rotation_slide(prs, legacy_data)
    rendered_text = " ".join(
        (s.text_frame.text or "") for s in slide.shapes if s.has_text_frame
    )
    assert "01-Apr-2026" in rendered_text
    assert "08-Apr-2026" in rendered_text
    # Raw legacy ISO/numeric forms must not leak.
    assert "01-04-2026" not in rendered_text
    assert "2026-04-01" not in rendered_text


def test_canonical_dd_mmm_yyyy_passes_through_unchanged():
    """dd-MMM-yyyy is the canonical storage format and must render verbatim."""
    prs = _new_prs()
    slide = build_speaker_rotation_slide(prs, SAMPLE_DATA)
    rendered_text = " ".join(
        (s.text_frame.text or "") for s in slide.shapes if s.has_text_frame
    )
    assert "01-Apr-2026" in rendered_text
    # No accidental ISO leak from a double-pass.
    assert "2026-04-01" not in rendered_text


# ── _format_slot_date() unit tests ────────────────────────────────────


def test_format_slot_date_accepts_yyyy_mm_dd():
    from templates_misc import _format_slot_date
    assert _format_slot_date("2026-04-28") == "28-Apr-2026"


def test_format_slot_date_accepts_legacy_dd_mm_yyyy():
    from templates_misc import _format_slot_date
    assert _format_slot_date("28-04-2026") == "28-Apr-2026"


def test_format_slot_date_accepts_canonical_dd_mmm_yyyy():
    from templates_misc import _format_slot_date
    assert _format_slot_date("28-Apr-2026") == "28-Apr-2026"


def test_format_slot_date_normalises_mixed_case_dd_mmm_yyyy():
    from templates_misc import _format_slot_date
    # Title-case the month abbreviation regardless of input casing.
    assert _format_slot_date("28-APR-2026") == "28-Apr-2026"
    assert _format_slot_date("28-apr-2026") == "28-Apr-2026"


def test_format_slot_date_handles_empty_input():
    from templates_misc import _format_slot_date
    assert _format_slot_date("") == ""
    assert _format_slot_date(None) == ""


def test_format_slot_date_returns_input_for_garbage():
    """Garbage strings fail open (returned as-is) so render doesn't crash."""
    from templates_misc import _format_slot_date
    assert _format_slot_date("not a date") == "not a date"
