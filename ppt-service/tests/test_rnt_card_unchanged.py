"""R11 M38 regression: non-FFF R&T cards must keep rendering Category,
Company, and Stats at their existing R&T PHOTO MODE coordinates.

Coordinates (R16 fix: title spans full banner band):
  - Title: top=0.27, left=3.0, w=7.0, h=0.94  (R16 fix: was top=0.55, h=0.75)
  - Photo: left=0.55, top=1.5, w=3.8, h=4.5
  - Name:  left=5.0, top=1.55, w=4.0, h=0.95
  - Category (business_type): top=2.60
  - Company:  top=3.40
  - Next Presenter: top=4.30
  - Stats column: left=9.3 (1-2-1s / Referrals / CEUs labels)
"""
import os
import subprocess
import sys

import imageio_ffmpeg

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from pptx import Presentation
from pptx.util import Inches

from templates_weekly import build_referrals_testimonials_slide
from theme import THEME_PATH


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def _find_textbox_containing(slide, needle):
    for shape in slide.shapes:
        if not shape.has_text_frame:
            continue
        if needle in (shape.text_frame.text or ""):
            return shape
    return None


def _find_picture(slide):
    for shape in slide.shapes:
        if getattr(shape, "shape_type", None) == 13:
            return shape
    return None


def _approx_emu(actual, expected_inches, tol_inches=0.02):
    expected = int(Inches(expected_inches))
    tol = int(Inches(tol_inches))
    return abs(actual - expected) <= tol


def _build_full_rnt_card(prs):
    """Render a non-FFF R&T card with all fields populated."""
    return build_referrals_testimonials_slide(prs, {
        "title": "Member Referrals & Testimonials",
        "name": "Vipul Prajapati",
        "business_type": "Finance > Banking",
        "company": "Acme Corp",
        "photo": "",
        "next_presenter": "Ravi Patel",
        "referrals": "5",
        "one_to_ones": "3",
        "ceus": "2",
        "timer": 15,
    })


# ── Title at original R&T coords ──────────────────────────────────────────
def test_rnt_title_unchanged():
    prs = _new_prs()
    _build_full_rnt_card(prs)
    slide = prs.slides[-1]

    title_box = _find_textbox_containing(slide, "Member Referrals & Testimonials")
    assert title_box is not None, "R&T title textbox not found"

    assert _approx_emu(title_box.top, 0.27)
    assert _approx_emu(title_box.left, 3.0)
    assert _approx_emu(title_box.width, 7.0)


# ── Photo at original R&T coords ──────────────────────────────────────────
def test_rnt_photo_unchanged():
    prs = _new_prs()
    _build_full_rnt_card(prs)
    slide = prs.slides[-1]

    pic = _find_picture(slide)
    if pic is None:
        # No real photo file in test → placeholder shape at photo coords
        candidates = [
            s for s in slide.shapes
            if hasattr(s, "left") and s.left is not None
            and _approx_emu(s.left, 0.55, tol_inches=0.05)
            and _approx_emu(s.top, 1.5, tol_inches=0.05)
        ]
        assert candidates, "No picture/placeholder at R&T photo coords"
        pic = candidates[0]

    assert _approx_emu(pic.left, 0.55)
    assert _approx_emu(pic.top, 1.5)
    assert _approx_emu(pic.width, 3.8)
    assert _approx_emu(pic.height, 4.5)


# ── Name at original R&T coords ───────────────────────────────────────────
def test_rnt_name_unchanged():
    prs = _new_prs()
    _build_full_rnt_card(prs)
    slide = prs.slides[-1]

    name_box = _find_textbox_containing(slide, "Vipul Prajapati")
    assert name_box is not None, "R&T name textbox not found"

    assert _approx_emu(name_box.left, 5.0)
    assert _approx_emu(name_box.top, 1.55)
    assert _approx_emu(name_box.width, 4.0)


# ── Category (business_type) STILL rendered at top≈2.60 ──────────────────
def test_rnt_category_still_rendered():
    prs = _new_prs()
    _build_full_rnt_card(prs)
    slide = prs.slides[-1]

    # business_type "Finance > Banking" → short_biz "Banking"
    cat_box = _find_textbox_containing(slide, "Banking")
    assert cat_box is not None, (
        "R&T category (business_type tail) should render — found no 'Banking' textbox"
    )
    assert _approx_emu(cat_box.top, 2.60)
    assert _approx_emu(cat_box.left, 5.0)


# ── Company STILL rendered at top≈3.55 (R16: was 3.40) ──────────────────
def test_rnt_company_still_rendered():
    prs = _new_prs()
    _build_full_rnt_card(prs)
    slide = prs.slides[-1]

    comp_box = _find_textbox_containing(slide, "Acme Corp")
    assert comp_box is not None, "R&T company textbox not found"
    assert _approx_emu(comp_box.top, 3.55)
    assert _approx_emu(comp_box.left, 5.0)


# ── Next Presenter at R16 coords (top 4.70, was 4.30) ────────────────────
def test_rnt_next_presenter_unchanged():
    prs = _new_prs()
    _build_full_rnt_card(prs)
    slide = prs.slides[-1]

    next_box = _find_textbox_containing(slide, "Next Presenter")
    assert next_box is not None
    assert _approx_emu(next_box.top, 4.70)
    assert _approx_emu(next_box.left, 5.0)
    assert _approx_emu(next_box.width, 4.0)


# ── Stats column STILL rendered at left≈9.3 ──────────────────────────────
def test_rnt_stats_column_still_rendered():
    prs = _new_prs()
    _build_full_rnt_card(prs)
    slide = prs.slides[-1]

    # All three labels present in the slide text
    all_text = []
    for shape in slide.shapes:
        if shape.has_text_frame:
            t = (shape.text_frame.text or "").strip()
            if t:
                all_text.append(t)

    for label in ("Referrals", "1-2-1s", "CEUs"):
        assert any(label == t for t in all_text), (
            f"R&T card should still render stats label {label!r}; got: {all_text}"
        )

    # At least one shape sits at the stats column origin (left=9.3)
    stat_col_shapes = [
        s for s in slide.shapes
        if hasattr(s, "left") and s.left is not None
        and _approx_emu(s.left, 9.3, tol_inches=0.05)
    ]
    assert stat_col_shapes, (
        "R&T card should render shapes at the stats column (left=9.3); none found"
    )


def test_legacy_rnt_stat_values_and_labels_start_with_one_to_ones():
    """The legacy photo card keeps each stat value with its swapped label."""
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, {
        "name": "Legacy Stat Order",
        "photo": "",
        "referrals": "7",
        "one_to_ones": "3",
        "ceus": "2",
    })
    slide = prs.slides[-1]

    stat_texts = ("3", "1-2-1s", "7", "Referrals", "2", "CEUs")
    ordered = sorted(
        (
            (shape.top, shape.text_frame.text.strip())
            for shape in slide.shapes
            if shape.has_text_frame and shape.text_frame.text.strip() in stat_texts
        ),
        key=lambda item: item[0],
    )

    assert [text for _, text in ordered] == ["3", "1-2-1s", "7", "Referrals", "2", "CEUs"]


def test_legacy_video_rnt_stats_run_left_to_right_from_one_to_ones(tmp_path):
    """The LEGACY video card keeps the swapped stat pairs in its three columns."""
    video = tmp_path / "rnt.mp4"
    created = subprocess.run([
        imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-f", "lavfi", "-i", "color=c=0x203080:s=64x36:r=2:d=1",
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(video),
    ], capture_output=True, text=True, timeout=30)
    assert created.returncode == 0

    prs = _new_prs()
    build_referrals_testimonials_slide(prs, {
        "name": "Legacy Video Stat Order",
        "photo": "",
        "video_path": str(video),
        "referrals": "7",
        "one_to_ones": "3",
        "ceus": "2",
    })
    slide = prs.slides[-1]

    stat_texts = ("3", "1-2-1s", "7", "Referrals", "2", "CEUs")
    ordered = sorted(
        (
            shape for shape in slide.shapes
            if shape.has_text_frame and shape.text_frame.text.strip() in stat_texts
        ),
        key=lambda shape: (shape.left, shape.top),
    )

    assert [shape.text_frame.text.strip() for shape in ordered] == [
        "3", "1-2-1s", "7", "Referrals", "2", "CEUs",
    ]
