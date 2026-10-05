"""R5 item 6: stats slides 42/43 - spacing between icon, number and label, and icon aspect.

The hero stat's big number touched the icon circle and the "Chapters" label, and
icons were squeezed into square boxes (14-25 % distortion).
"""
import os
import sys

import pytest
from PIL import Image
from pptx import Presentation
from pptx.util import Inches

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import templates_content  # noqa: E402
from templates_content import build_stats_slide  # noqa: E402
from templates_weekly import _member_width_in  # noqa: E402
from theme import THEME_PATH  # noqa: E402

MIN_GAP_IN = 0.10
ICON_SIZES = {"round": (200, 200), "wide": (259, 194), "tall": (192, 165), "narrow": (150, 260),
              "sq2": (166, 166)}


@pytest.fixture
def icons(tmp_path, monkeypatch):
    for name, size in ICON_SIZES.items():
        Image.new("RGBA", size, (0, 0, 0, 255)).save(tmp_path / f"{name}_icon.png")
    monkeypatch.setattr(templates_content, "ICONS_DIR", str(tmp_path))
    return tmp_path


def _slide(stats, title="Global: 12 Months"):
    return build_stats_slide(Presentation(THEME_PATH), {"title": title, "stats": stats})


def _in(value):
    return int(value) / 914400


def _box(shape):
    return (_in(shape.left), _in(shape.top), _in(shape.left) + _in(shape.width), _in(shape.top) + _in(shape.height))


def _groups(slide):
    """(icon, value, label) per stat; icon None when absent. Skips the title."""
    shapes = list(slide.shapes)[1:]
    out, i = [], 0
    while i < len(shapes):
        icon = None
        if shapes[i].shape_type is not None and "PICTURE" in str(shapes[i].shape_type):
            icon, i = shapes[i], i + 1
        out.append((icon, shapes[i], shapes[i + 1]))
        i += 2
    return out


def _stats(n=5):
    names = list(ICON_SIZES)
    values = ["11812", "76", "356824", "17.8 Million", "26.09 Bn", "1,533"]
    labels = ["Chapters", "Countries", "Members", "Referrals", "Business", "Cities"]
    return [{"value": values[k], "label": labels[k], "icon": names[k % len(names)]} for k in range(n)]


def _gap(a, b):
    """Smallest axis gap between two boxes (negative when they overlap)."""
    ax0, ay0, ax1, ay1 = a
    bx0, by0, bx1, by1 = b
    return max(bx0 - ax1, ax0 - bx1, by0 - ay1, ay0 - by1)


def test_value_icon_and_label_never_touch_in_any_stat(icons):
    for count in (1, 2, 3, 4, 5, 6):
        for icon, value, label in _groups(_slide(_stats(count))):
            vb, lb = _box(value), _box(label)
            assert lb[1] - vb[3] >= MIN_GAP_IN - 1e-6, f"value/label gap with {count} stats"
            if icon is not None:
                ib = _box(icon)
                assert _gap(ib, vb) >= MIN_GAP_IN - 1e-6, f"icon/value gap with {count} stats"
                assert _gap(ib, lb) >= MIN_GAP_IN - 1e-6, f"icon/label gap with {count} stats"


def test_no_two_stat_groups_overlap_each_other_or_the_title(icons):
    slide = _slide(_stats(6))
    title = _box(list(slide.shapes)[0])
    boxes = []
    for icon, value, label in _groups(slide):
        for shape in (icon, value, label):
            if shape is not None:
                boxes.append((id(shape), _box(shape)))
    groups = _groups(slide)
    for a in range(len(groups)):
        for b in range(a + 1, len(groups)):
            for sa in groups[a]:
                for sb in groups[b]:
                    if sa is not None and sb is not None:
                        assert _gap(_box(sa), _box(sb)) > 0, (a, b)
    for _, box in boxes:
        assert box[1] >= title[3] - 1e-6 or box[1] >= 1.05  # below the title box
        assert box[2] <= 13.333 and box[3] <= 7.5


@pytest.mark.parametrize("name,size", sorted(ICON_SIZES.items()))
def test_icons_keep_their_aspect_ratio(icons, name, size):
    slide = _slide([{"value": "1", "label": "One", "icon": name}])
    (icon, _, _), = _groups(slide)
    assert icon is not None
    assert _in(icon.width) / _in(icon.height) == pytest.approx(size[0] / size[1], rel=0.01)
    # still the same visual footprint: contained in the (1.0 or 1.2 in) icon box
    assert max(_in(icon.width), _in(icon.height)) <= 1.2 + 1e-6


def test_big_value_is_measured_fit_inside_its_box(icons):
    long_value = "1,234,567,890,123 Cr."
    slide = _slide([{"value": long_value, "label": "Business", "icon": "round"},
                    {"value": long_value, "label": "Business", "icon": "round"}])
    for _, value, _label in _groups(slide):
        size = value.text_frame.paragraphs[0].font.size.pt
        assert size < 40
        usable = _in(value.width) - 0.2  # default 0.1 in left/right insets
        assert _member_width_in(long_value, size, "Arial", True) <= usable + 1e-6


def test_short_values_keep_the_designed_sizes(icons):
    slide = _slide(_stats(5))
    sizes = [v.text_frame.paragraphs[0].font.size.pt for _, v, _l in _groups(slide)]
    assert sizes == [52, 40, 40, 40, 40]


def test_stats_without_icons_still_render_value_and_label(icons):
    slide = _slide([{"value": "7", "label": "Seven"}, {"value": "8", "label": "Eight"}])
    assert [g[0] for g in _groups(slide)] == [None, None]
