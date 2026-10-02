"""R11 M35 — tests for the champions_auto slide template.

Verifies:
  1. templates_champions.py exists and exports build_champions_auto_slide.
  2. 'champions_auto' is registered in slide_templates.TEMPLATE_MAP and resolves
     to the function (TEMPLATE_MAP integrity check — guards the "one bad entry
     breaks dispatch for ALL slides" trap from the plan §Cross-cutting traps).
  3. Branch-by-count geometry:
     - 1 member  → sponsor_card-style: photo at (0.55", 1.5"),
                   name shape at (5.0", 5.0"),
                   subtitle (role/company) at (5.0", 2.5").
     - 2 members → 2 photo shapes + 2 name shapes; same Y, different X
                   (2 cols x 1 row).
     - 4 members → 2x2 grid (2 distinct photo Ys, 2 distinct photo Xs).
     - 6 members → 3x2 grid (2 distinct Ys, 3 distinct Xs); no two photos
                   overlap (bounding-box intersection area = 0).
  4. Title auto-pluralizes: N=1 → "Champion of the Month";
     N>=2 → "Champions of the Month";
     N=0  → "Champions of the Month" (plural placeholder).
  5. Empty placeholder when no members.

Run:
    cd ppt-service && python -m pytest tests/test_champions_auto.py -v
"""
import os
import sys

# Make ppt-service importable when pytest is invoked from worktree root.
THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import pytest
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

from theme import THEME_PATH


# ── helpers ───────────────────────────────────────────────────────────


def _new_prs():
    return Presentation(THEME_PATH) if os.path.exists(THEME_PATH) else Presentation()


def _emu_to_in(emu):
    return float(emu) / 914400.0


def _close(a, b, tol=0.05):
    return abs(a - b) <= tol


def _picture_shapes(slide):
    """Return all Picture-type shapes (the photos + their roundRect masks)."""
    return [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE]


def _autoshape_round_rects(slide):
    """Return roundRect autoshapes used as photo placeholders by
    _add_rounded_photo when no image_path is provided.

    Note: when no photo file exists, _add_rounded_photo emits a roundRect
    autoshape (placeholder); when one does, it emits a Picture. We treat
    EITHER as a "photo slot" for the geometric assertions.
    """
    return [
        s for s in slide.shapes
        if s.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE
        and not s.has_text_frame
    ]


def _photo_slots(slide):
    """All photo slots, regardless of whether they're real Pictures or
    placeholder roundRects."""
    slots = list(_picture_shapes(slide))
    # placeholder roundRects (no text frame, no fill text) -- be lenient:
    # _add_rounded_photo returns a roundRect autoshape when no path.
    for s in slide.shapes:
        if s.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE:
            # Skip the red-dash accent rectangle (used by sponsor_card N=1
            # branch) — it has h<0.10". Skip background image rectangles too.
            try:
                w_in = _emu_to_in(s.width)
                h_in = _emu_to_in(s.height)
            except Exception:
                continue
            # Heuristic: photo slot is roughly square-ish with side >= 1.5"
            if min(w_in, h_in) >= 1.5 and max(w_in, h_in) <= 5.0:
                if s not in slots:
                    slots.append(s)
    return slots


def _find_textbox_containing(slide, needle):
    for shape in slide.shapes:
        if not shape.has_text_frame:
            continue
        if needle in (shape.text_frame.text or ""):
            return shape
    return None


def _all_textboxes(slide):
    return [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.TEXT_BOX]


def _bbox_overlap_area(a, b):
    """Return the overlap area in square EMUs between bounding boxes a, b.
    Each arg must support .left, .top, .width, .height attributes."""
    a_l, a_t = a.left, a.top
    a_r, a_b = a.left + a.width, a.top + a.height
    b_l, b_t = b.left, b.top
    b_r, b_b = b.left + b.width, b.top + b.height
    dx = max(0, min(a_r, b_r) - max(a_l, b_l))
    dy = max(0, min(a_b, b_b) - max(a_t, b_t))
    return dx * dy


# ── import / registration ─────────────────────────────────────────────


def test_champions_auto_imports():
    """Fails until templates_champions.py exists."""
    from templates_champions import build_champions_auto_slide
    assert callable(build_champions_auto_slide)


def test_champions_auto_in_template_map():
    """TEMPLATE_MAP integrity — guards the "one bad entry breaks dispatch"
    trap. champions_auto must resolve to the function from
    templates_champions.
    """
    from slide_templates import TEMPLATE_MAP
    from templates_champions import build_champions_auto_slide
    assert 'champions_auto' in TEMPLATE_MAP
    assert TEMPLATE_MAP['champions_auto'] is build_champions_auto_slide


# ── 0 members: empty placeholder ──────────────────────────────────────


def test_champions_auto_zero_members_placeholder():
    """N=0 → title (plural) + 'No champions assigned this month' centered."""
    from templates_champions import build_champions_auto_slide
    prs = _new_prs()
    build_champions_auto_slide(prs, {'members': []})
    slide = prs.slides[-1]

    # Title is plural even when no members assigned.
    title_tb = _find_textbox_containing(slide, 'Champions of the Month')
    assert title_tb is not None, "Plural title required for N=0"

    # Placeholder copy
    msg = _find_textbox_containing(slide, 'No champions assigned')
    assert msg is not None, "Empty-state copy required for N=0"


# ── 1 member: sponsor_card geometry mirror ────────────────────────────


def test_champions_auto_one_member_sponsor_card_geometry():
    """N=1 mirrors sponsor_card geometry per locked spec:
       photo at (0.55, 1.5);
       subtitle at (5.0, 2.5);
       name shape at (5.0, 5.0).
       Title is SINGULAR ("Champion of the Month").
    """
    from templates_champions import build_champions_auto_slide
    prs = _new_prs()
    build_champions_auto_slide(prs, {
        'members': [
            {'name': 'Raj Shah', 'role': 'Architect', 'company': 'Acme Designs', 'photo': ''},
        ],
    })
    slide = prs.slides[-1]

    # Singular title
    title_tb = _find_textbox_containing(slide, 'Champion of the Month')
    assert title_tb is not None, "Singular title required for N=1"
    # And the plural form must NOT appear (otherwise we'd render both).
    plural_tb = _find_textbox_containing(slide, 'Champions of the Month')
    assert plural_tb is None, "N=1 must use singular title, not plural"

    # Photo at (0.55, 1.5) — when no photo path passed, _add_rounded_photo
    # emits a roundRect placeholder. Either way, exactly ONE photo slot.
    slots = _photo_slots(slide)
    # Filter to slots in the (left, top) bucket of the sponsor_card layout:
    # left ~= 0.55, top ~= 1.5.
    photo_slots = [
        s for s in slots
        if _close(_emu_to_in(s.left), 0.55, tol=0.10)
        and _close(_emu_to_in(s.top), 1.5, tol=0.10)
    ]
    assert len(photo_slots) == 1, (
        f"Expected exactly 1 photo slot at (0.55, 1.5); got {len(photo_slots)}"
    )

    # Name shape: red 36pt at (5.0, 5.0)
    name_tb = _find_textbox_containing(slide, 'Raj Shah')
    assert name_tb is not None, "Name textbox must contain 'Raj Shah'"
    assert _close(_emu_to_in(name_tb.left), 5.0, tol=0.10), (
        f"Name left expected 5.0, got {_emu_to_in(name_tb.left):.2f}"
    )
    assert _close(_emu_to_in(name_tb.top), 5.0, tol=0.10), (
        f"Name top expected 5.0, got {_emu_to_in(name_tb.top):.2f}"
    )

    # Subtitle at (5.0, 2.5)
    sub_tb = _find_textbox_containing(slide, 'Architect')
    assert sub_tb is not None, "Subtitle textbox must contain role/company"
    assert _close(_emu_to_in(sub_tb.left), 5.0, tol=0.10), (
        f"Subtitle left expected 5.0, got {_emu_to_in(sub_tb.left):.2f}"
    )
    assert _close(_emu_to_in(sub_tb.top), 2.5, tol=0.10), (
        f"Subtitle top expected 2.5, got {_emu_to_in(sub_tb.top):.2f}"
    )


# ── 2 members: 2 cols x 1 row ─────────────────────────────────────────


def test_champions_auto_two_members_2x1_grid():
    """N=2 → 2 cols x 1 row: 2 photos at same Y, different X. Two name TBs."""
    from templates_champions import build_champions_auto_slide
    prs = _new_prs()
    members = [
        {'name': 'Raj Shah', 'photo': ''},
        {'name': 'Priya Nair', 'photo': ''},
    ]
    build_champions_auto_slide(prs, {'members': members})
    slide = prs.slides[-1]

    # Plural title
    assert _find_textbox_containing(slide, 'Champions of the Month') is not None

    # Two name textboxes
    raj = _find_textbox_containing(slide, 'Raj Shah')
    priya = _find_textbox_containing(slide, 'Priya Nair')
    assert raj is not None and priya is not None

    # Two photo slots roughly the same size (grid mode -> ~3" square)
    slots = _photo_slots(slide)
    grid_slots = [
        s for s in slots
        if 2.0 <= _emu_to_in(s.width) <= 3.5
    ]
    assert len(grid_slots) == 2, (
        f"Expected 2 grid photo slots; got {len(grid_slots)}"
    )

    ys = sorted(set(round(_emu_to_in(s.top), 2) for s in grid_slots))
    xs = sorted(set(round(_emu_to_in(s.left), 2) for s in grid_slots))
    assert len(ys) == 1, f"2 photos must share same Y; got Ys={ys}"
    assert len(xs) == 2, f"2 photos must have distinct Xs; got Xs={xs}"


# ── 4 members: 2x2 grid ───────────────────────────────────────────────


def test_champions_auto_four_members_2x2_grid():
    """N=4 → 2x2 grid: 2 distinct photo Ys, 2 distinct Xs. No overlap."""
    from templates_champions import build_champions_auto_slide
    prs = _new_prs()
    members = [{'name': f'Member {i}', 'photo': ''} for i in range(1, 5)]
    build_champions_auto_slide(prs, {'members': members})
    slide = prs.slides[-1]

    slots = _photo_slots(slide)
    # 4 photo slots
    grid_slots = [
        s for s in slots
        if 2.0 <= _emu_to_in(s.width) <= 3.5
    ]
    assert len(grid_slots) == 4, f"Expected 4 grid slots; got {len(grid_slots)}"

    ys = sorted(set(round(_emu_to_in(s.top), 2) for s in grid_slots))
    xs = sorted(set(round(_emu_to_in(s.left), 2) for s in grid_slots))
    assert len(ys) == 2, f"2x2 grid needs 2 distinct Ys; got {ys}"
    assert len(xs) == 2, f"2x2 grid needs 2 distinct Xs; got {xs}"

    # No overlap between any pair of photos
    for i in range(len(grid_slots)):
        for j in range(i + 1, len(grid_slots)):
            area = _bbox_overlap_area(grid_slots[i], grid_slots[j])
            assert area == 0, (
                f"photos {i} and {j} overlap by {area} square EMU"
            )


# ── 6 members: 3x2 grid + no overlap ──────────────────────────────────


def test_champions_auto_six_members_3x2_grid_no_overlap():
    """N=6 → 3 cols x 2 rows: 2 Ys, 3 Xs; no two photos overlap."""
    from templates_champions import build_champions_auto_slide
    prs = _new_prs()
    members = [{'name': f'Member {i}', 'photo': ''} for i in range(1, 7)]
    build_champions_auto_slide(prs, {'members': members})
    slide = prs.slides[-1]

    slots = _photo_slots(slide)
    grid_slots = [
        s for s in slots
        if 1.5 <= _emu_to_in(s.width) <= 3.5
    ]
    assert len(grid_slots) == 6, f"Expected 6 grid slots; got {len(grid_slots)}"

    ys = sorted(set(round(_emu_to_in(s.top), 2) for s in grid_slots))
    xs = sorted(set(round(_emu_to_in(s.left), 2) for s in grid_slots))
    assert len(ys) == 2, f"3x2 grid needs 2 distinct Ys; got {ys}"
    assert len(xs) == 3, f"3x2 grid needs 3 distinct Xs; got {xs}"

    # Pairwise no-overlap
    for i in range(len(grid_slots)):
        for j in range(i + 1, len(grid_slots)):
            area = _bbox_overlap_area(grid_slots[i], grid_slots[j])
            assert area == 0, (
                f"photos {i} and {j} overlap by {area} EMU"
            )


def test_champions_auto_rejects_more_than_six_members_instead_of_silently_dropping_them():
    """Pagination must happen before the renderer so no winner disappears."""
    from templates_champions import build_champions_auto_slide

    prs = _new_prs()
    members = [{"name": f"Member {i}", "photo": ""} for i in range(1, 8)]

    with pytest.raises(ValueError, match="at most 6 members"):
        build_champions_auto_slide(prs, {"members": members})
