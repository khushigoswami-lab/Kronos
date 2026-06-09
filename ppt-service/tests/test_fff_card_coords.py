"""R11 M38: FFF cards must align coordinates with R&T PHOTO MODE.

User feedback: "title is a bit low; next presenter and name should be at
proper coordinates". Per the locked baseline (R16 fix: title centered in banner):

  - Title: top=0.27, left=3.0, w=7.0, h=0.94  (R16 fix: was top=0.55, h=0.75)
  - Photo: left=0.55, top=1.5,  w=3.8, h=4.5
  - Name:  left=5.0, top=1.55, w=4.0, h=0.95
  - Next:  left=5.0, top=4.30, w=4.0, h=0.70

FFF intentionally OMITS Category (top=2.60), Company (top=3.40), and the
Stats column (left=9.3 with Referrals / 1-2-1s / CEUs).
"""
import os
import sys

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
        # python-pptx: shape_type == 13 for pictures (MSO_SHAPE_TYPE.PICTURE)
        if getattr(shape, "shape_type", None) == 13:
            return shape
    return None


def _approx_emu(actual, expected_inches, tol_inches=0.02):
    """Compare an EMU value to an expected Inches value with a small tolerance."""
    expected = int(Inches(expected_inches))
    tol = int(Inches(tol_inches))
    return abs(actual - expected) <= tol


def _build_fff_card(prs):
    """Helper: render a single FFF card into a fresh slide."""
    return build_referrals_testimonials_slide(prs, {
        "__unit": "fff",
        "title": "Fastest Finger First",
        "name": "Ravi Patel",
        "photo": "",
        "next_presenter": "Gaurang Shah",
        # Intentionally omit business_type, company, referrals, etc.
    })


# ── Title coords ──────────────────────────────────────────────────────────
def test_fff_title_at_top_027_left_3_w_7():
    """R16 fix: FFF title box moved to top=0.27" to span full banner band."""
    prs = _new_prs()
    _build_fff_card(prs)
    slide = prs.slides[-1]

    title_box = _find_textbox_containing(slide, "Fastest Finger First")
    assert title_box is not None, "FFF title textbox not found on slide"

    assert _approx_emu(title_box.top, 0.27), (
        f"FFF title top should be ~Inches(0.27), got {title_box.top} "
        f"(={title_box.top / 914400:.3f}\")"
    )
    assert _approx_emu(title_box.left, 3.0), (
        f"FFF title left should be ~Inches(3.0), got {title_box.left} "
        f"(={title_box.left / 914400:.3f}\")"
    )
    assert _approx_emu(title_box.width, 7.0), (
        f"FFF title width should be ~Inches(7.0), got {title_box.width}"
    )


# ── Photo coords ──────────────────────────────────────────────────────────
def test_fff_photo_at_left_055_top_15_w_38_h_45():
    prs = _new_prs()
    _build_fff_card(prs)
    slide = prs.slides[-1]

    pic = _find_picture(slide)
    # Without a real photo file _add_rounded_photo draws a placeholder shape.
    # Tolerate either a picture or a placeholder shape at the photo coords.
    if pic is None:
        # Fall back: any shape whose left/top match the photo origin.
        candidates = [
            s for s in slide.shapes
            if hasattr(s, "left") and hasattr(s, "top") and s.left is not None
            and _approx_emu(s.left, 0.55, tol_inches=0.05)
            and _approx_emu(s.top, 1.5, tol_inches=0.05)
        ]
        assert candidates, (
            "No picture or placeholder shape found at FFF photo coords "
            "(left=0.55, top=1.5)"
        )
        pic = candidates[0]

    assert _approx_emu(pic.left, 0.55), (
        f"FFF photo left should be ~Inches(0.55), got {pic.left}"
    )
    assert _approx_emu(pic.top, 1.5), (
        f"FFF photo top should be ~Inches(1.5), got {pic.top}"
    )
    assert _approx_emu(pic.width, 3.8), (
        f"FFF photo width should be ~Inches(3.8), got {pic.width}"
    )
    assert _approx_emu(pic.height, 4.5), (
        f"FFF photo height should be ~Inches(4.5), got {pic.height}"
    )


# ── Name coords ───────────────────────────────────────────────────────────
def test_fff_name_at_left_5_top_155_w_4_h_095():
    prs = _new_prs()
    _build_fff_card(prs)
    slide = prs.slides[-1]

    name_box = _find_textbox_containing(slide, "Ravi Patel")
    assert name_box is not None, "FFF name textbox not found on slide"

    assert _approx_emu(name_box.left, 5.0), (
        f"FFF name left should be ~Inches(5.0), got {name_box.left}"
    )
    assert _approx_emu(name_box.top, 1.55), (
        f"FFF name top should be ~Inches(1.55), got {name_box.top}"
    )
    assert _approx_emu(name_box.width, 4.0), (
        f"FFF name width should be ~Inches(4.0), got {name_box.width}"
    )
    assert _approx_emu(name_box.height, 0.95), (
        f"FFF name height should be ~Inches(0.95), got {name_box.height}"
    )


# ── Next Presenter coords ─────────────────────────────────────────────────
def test_fff_next_presenter_at_left_5_top_47_w_4_h_07():
    """R16: top 4.30"→4.70" (cascade from taller R&T company box)."""
    prs = _new_prs()
    _build_fff_card(prs)
    slide = prs.slides[-1]

    next_box = _find_textbox_containing(slide, "Next Presenter")
    assert next_box is not None, "FFF next-presenter textbox not found"

    assert _approx_emu(next_box.left, 5.0), (
        f"FFF next-presenter left should be ~Inches(5.0), got {next_box.left}"
    )
    assert _approx_emu(next_box.top, 4.70), (
        f"FFF next-presenter top should be ~Inches(4.70), got {next_box.top}"
    )
    assert _approx_emu(next_box.width, 4.0), (
        f"FFF next-presenter width should be ~Inches(4.0), got {next_box.width}"
    )
    assert _approx_emu(next_box.height, 0.70), (
        f"FFF next-presenter height should be ~Inches(0.70), got {next_box.height}"
    )


# ── Negative assertions: Category / Company / Stats absent ───────────────
def test_fff_omits_category_company_and_stats():
    """FFF cards must NOT render Category (top=2.60), Company (top=3.40),
    or any of the 3 stat boxes (left=9.3, labels Referrals / 1-2-1s / CEUs).
    """
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, {
        "__unit": "fff",
        "title": "Fastest Finger First",
        "name": "Ravi Patel",
        "photo": "",
        "next_presenter": "Gaurang Shah",
        # Even if these are passed, FFF rendering must drop them.
        "business_type": "Finance",
        "company": "Acme Corp",
        "referrals": "5",
        "one_to_ones": "3",
        "ceus": "2",
    })
    slide = prs.slides[-1]

    texts = []
    for shape in slide.shapes:
        if shape.has_text_frame:
            t = (shape.text_frame.text or "").strip()
            if t:
                texts.append(t)

    # Stats labels should not appear
    forbidden_labels = ["Referrals", "1-2-1s", "CEUs"]
    for label in forbidden_labels:
        assert not any(label == t for t in texts), (
            f"FFF card must not render stats label {label!r}; got texts: {texts}"
        )

    # Category & Company textboxes (Finance / Acme Corp) should not appear
    assert not any("Finance" in t for t in texts), (
        f"FFF card must not render business_type 'Finance'; got: {texts}"
    )
    assert not any("Acme Corp" in t for t in texts), (
        f"FFF card must not render company 'Acme Corp'; got: {texts}"
    )

    # No textbox should be at left ~9.3 (the stats column)
    stat_col_shapes = [
        s for s in slide.shapes
        if hasattr(s, "left") and s.left is not None
        and _approx_emu(s.left, 9.3, tol_inches=0.05)
    ]
    assert not stat_col_shapes, (
        f"FFF card must not render any shapes at the stats column (left=9.3); "
        f"found {len(stat_col_shapes)} shape(s)."
    )
