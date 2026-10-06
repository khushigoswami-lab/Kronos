"""Source-created bindings for dynamic person, sponsor, and champion layouts."""
from __future__ import annotations

import hashlib
import os
import sys

import pytest
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Inches

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from linked_bindings import bound_shapes, get_bindings
from templates_champions import build_champions_auto_slide
from templates_person import (
    build_multi_person_slide,
    build_presenter_card_slide,
    build_single_person_slide,
)
from templates_sponsor_card import build_sponsor_card_slide
from theme import THEME_PATH, title_case


def _new_prs():
    return Presentation(THEME_PATH)


def _photo(tmp_path, index: int) -> tuple[str, str]:
    path = tmp_path / f"member-{index}.png"
    Image.new("RGB", (32 + index, 24 + index), (index * 19 % 255, index * 43 % 255, index * 71 % 255)).save(path)
    return str(path), hashlib.sha256(path.read_bytes()).hexdigest()


def _photo_sha256(shape) -> str:
    return hashlib.sha256(shape.image.blob).hexdigest()


def _texts(shapes) -> list[str]:
    return [shape.text_frame.text for shape in shapes]


def _assert_disjoint_bindings(slide):
    bindings = get_bindings(slide)
    identities = [id(shape._element) for shapes in bindings.values() for shape in shapes]
    assert len(identities) == len(set(identities))
    assert all(shape in slide.shapes for shapes in bindings.values() for shape in shapes)


def test_single_person_marks_each_source_created_dynamic_shape_without_style_rewrite(tmp_path):
    photo, photo_sha = _photo(tmp_path, 1)
    prs = _new_prs()
    slide = build_single_person_slide(prs, {
        "title": "TITLE-EXACT-01",
        "title_color": "black",
        "italic_title": "true",
        "name": "NAME-EXACT-01",
        "role": "ROLE-EXACT-01",
        "category": "CATEGORY-EXACT-01",
        "company": "COMPANY-EXACT-01",
        "photo": photo,
    })

    assert _texts(bound_shapes(slide, "title")) == ["TITLE-EXACT-01"]
    assert _texts(bound_shapes(slide, "name")) == ["NAME-EXACT-01"]
    assert _texts(bound_shapes(slide, "role")) == ["ROLE-EXACT-01"]
    assert _texts(bound_shapes(slide, "category")) == ["CATEGORY-EXACT-01"]
    assert _texts(bound_shapes(slide, "company")) == ["COMPANY-EXACT-01"]
    assert [_photo_sha256(shape) for shape in bound_shapes(slide, "photo")] == [photo_sha]
    title = bound_shapes(slide, "title")[0]
    assert title.text_frame.paragraphs[0].font.italic is True
    _assert_disjoint_bindings(slide)


def test_presenter_card_uses_its_own_source_groups_without_a_role_alias(tmp_path):
    photo, photo_sha = _photo(tmp_path, 2)
    prs = _new_prs()
    slide = build_presenter_card_slide(prs, {
        "title": "PRESENTER-TITLE-02",
        "name": "PRESENTER-NAME-02",
        "company": "PRESENTER-COMPANY-02",
        "category": "PRESENTER-CATEGORY-02",
        "photo": photo,
    })

    assert _texts(bound_shapes(slide, "title")) == ["PRESENTER-TITLE-02"]
    assert _texts(bound_shapes(slide, "name")) == ["PRESENTER-NAME-02"]
    assert _texts(bound_shapes(slide, "company")) == ["PRESENTER-COMPANY-02"]
    assert _texts(bound_shapes(slide, "category")) == ["PRESENTER-CATEGORY-02"]
    assert [_photo_sha256(shape) for shape in bound_shapes(slide, "photo")] == [photo_sha]
    assert bound_shapes(slide, "role") == ()
    _assert_disjoint_bindings(slide)


@pytest.mark.parametrize("count, expected_chunk_sizes", [
    (1, [1]),
    (2, [2]),
    (3, [3]),
    (6, [6]),
    (10, [10]),
    (11, [6, 5]),
])
def test_multi_person_marks_complete_source_grids_for_each_count_and_overflow(tmp_path, count, expected_chunk_sizes):
    people = []
    expected_hashes = []
    for index in range(1, count + 1):
        photo, photo_sha = _photo(tmp_path, 100 + index)
        expected_hashes.append(photo_sha)
        people.append({
            "name": f"MULTI-NAME-{index:02d}",
            "role": f"MULTI-ROLE-{index:02d}",
            "photo": photo,
        })

    prs = _new_prs()
    build_multi_person_slide(prs, {"title": "MULTI-TITLE", "people": people})

    assert len(prs.slides) == len(expected_chunk_sizes)
    offset = 0
    for slide, chunk_size in zip(prs.slides, expected_chunk_sizes):
        expected_names = [f"MULTI-NAME-{index:02d}" for index in range(offset + 1, offset + chunk_size + 1)]
        expected_roles = [f"MULTI-ROLE-{index:02d}" for index in range(offset + 1, offset + chunk_size + 1)]
        assert _texts(bound_shapes(slide, "title")) == ["MULTI-TITLE"]
        assert [_photo_sha256(shape) for shape in bound_shapes(slide, "photos")] == expected_hashes[offset:offset + chunk_size]
        labels = _texts(bound_shapes(slide, "names"))
        assert len(labels) == chunk_size
        if chunk_size == 1:
            assert labels == expected_names
            assert _texts(bound_shapes(slide, "roles")) == expected_roles
        else:
            assert all(name in label and role in label for name, role, label in zip(expected_names, expected_roles, labels))
            assert bound_shapes(slide, "roles") == ()
        _assert_disjoint_bindings(slide)
        offset += chunk_size


@pytest.mark.parametrize("count", [0, 1, 2, 3, 6])
def test_champions_marks_exact_title_and_member_groups_by_source_count(tmp_path, count):
    members = []
    expected_hashes = []
    for index in range(1, count + 1):
        photo, photo_sha = _photo(tmp_path, 200 + index)
        expected_hashes.append(photo_sha)
        members.append({
            "name": f"CHAMP-NAME-{index:02d}",
            "role": f"CHAMP-ROLE-{index:02d}",
            "company": f"CHAMP-COMPANY-{index:02d}",
            "photo": photo,
        })

    prs = _new_prs()
    slide = build_champions_auto_slide(prs, {"title": f"CHAMP-TITLE-{count}", "members": members})

    assert _texts(bound_shapes(slide, "title")) == [f"CHAMP-TITLE-{count}"]
    assert [_photo_sha256(shape) for shape in bound_shapes(slide, "photos")] == expected_hashes
    assert _texts(bound_shapes(slide, "names")) == [f"CHAMP-NAME-{index:02d}" for index in range(1, count + 1)]
    expected_subtitles = [
        f"CHAMP-ROLE-{index:02d} · {title_case(f'CHAMP-COMPANY-{index:02d}')}"
        for index in range(1, count + 1)
    ]
    subtitles = bound_shapes(slide, "subtitles")
    if count == 1:
        # The one-card creator binds the subtitle together with its red accent;
        # both objects must remain available to move as one dynamic group.
        assert _texts(subtitles) == [expected_subtitles[0], ""]
        subtitle, accent = subtitles
        assert subtitle.has_text_frame is True
        assert accent.has_text_frame is True
        assert (accent.left, accent.top, accent.width, accent.height) == (
            Inches(5), Inches(4), Inches(1.5), Inches(0.08),
        )
        assert accent.fill.fore_color.rgb == RGBColor(0xC8, 0x10, 0x2E)
    else:
        assert _texts(subtitles) == expected_subtitles
    _assert_disjoint_bindings(slide)


@pytest.mark.parametrize("subtitle", ["SPONSOR-SUBTITLE", ""])
def test_sponsor_card_marks_only_source_created_dynamic_shapes(tmp_path, subtitle):
    photo, photo_sha = _photo(tmp_path, 300)
    prs = _new_prs()
    slide = build_sponsor_card_slide(prs, {
        "title": "SPONSOR-TITLE",
        "name": "SPONSOR-NAME",
        "subtitle": subtitle,
        "photo": photo,
    })

    assert _texts(bound_shapes(slide, "title")) == ["SPONSOR-TITLE"]
    assert _texts(bound_shapes(slide, "name")) == ["SPONSOR-NAME"]
    assert [_photo_sha256(shape) for shape in bound_shapes(slide, "photo")] == [photo_sha]
    assert _texts(bound_shapes(slide, "subtitle")) == ([subtitle] if subtitle else [])
    _assert_disjoint_bindings(slide)
