"""Exact source-created bindings for the legacy ``side_by_side`` family."""
from __future__ import annotations

import hashlib
import io
from pathlib import Path
import subprocess
import sys
import types
import zipfile

import pytest
from PIL import Image
from pptx import Presentation


SERVICE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE))

from linked_bindings import get_bindings
from theme import BLACK, RED, THEME_PATH, compute_crop_fractions
import templates_person as current


# The source-binding family was frozen at this person-template checkpoint.
# Bindings live only on the Python slide instance, so every serialized part
# must remain byte-identical to this actual legacy source.
BASE = "222a55ad5ac6a27b0531625f1f4abb863f0c94cf"


@pytest.fixture(scope="module")
def baseline():
    code = subprocess.check_output(
        ["git", "show", BASE + ":ppt-service/templates_person.py"],
        cwd=SERVICE.parent,
    )
    module = types.ModuleType("frozen_side_by_side_baseline")
    exec(compile(code, "frozen-templates_person.py", "exec"), module.__dict__)
    return module


def _presentation():
    return Presentation(THEME_PATH)


def _package_parts(builder, data):
    prs = _presentation()
    builder(prs, data)
    stream = io.BytesIO()
    prs.save(stream)
    with zipfile.ZipFile(stream) as archive:
        return {name: archive.read(name) for name in archive.namelist()}


def _photo(tmp_path):
    path = tmp_path / "side-by-side-member.png"
    Image.new("RGB", (96, 48), "#2457A6").save(path)
    return path


def _only(shape_group):
    assert len(shape_group) == 1
    return shape_group[0]


def test_side_by_side_binds_only_the_actual_dynamic_source_objects(tmp_path):
    photo = _photo(tmp_path)
    data = {
        "title": "SIDE TITLE 01",
        "italic_title": True,
        "name": "SIDE NAME 01",
        "subtitle": "SIDE ROLE 01",
        "photo": str(photo),
        "photo_crop_x": 0.7,
        "photo_crop_y": 0.4,
        "photo_crop_zoom": 1.25,
    }
    prs = _presentation()
    slide = current.build_side_by_side_slide(prs, data)

    groups = get_bindings(slide)
    assert set(groups) == {"title", "photo", "role", "name"}
    assert [shape.text for shape in groups["title"]] == ["SIDE TITLE 01"]
    assert [shape.text for shape in groups["role"]] == ["SIDE ROLE 01"]
    assert [shape.text for shape in groups["name"]] == ["SIDE NAME 01"]

    title = _only(groups["title"])
    title_run = title.text_frame.paragraphs[0].font
    assert title_run.size.pt == 38
    assert title_run.color.rgb == RED
    assert title_run.bold is True
    assert title_run.italic is True

    role = _only(groups["role"])
    role_run = role.text_frame.paragraphs[0].font
    assert role_run.size.pt == 32
    assert role_run.color.rgb == BLACK
    assert role_run.bold is True

    name = _only(groups["name"])
    name_run = name.text_frame.paragraphs[0].font
    assert name_run.size.pt == 28
    assert name_run.color.rgb == BLACK
    assert name_run.bold is True

    picture = _only(groups["photo"])
    assert hashlib.sha256(picture.image.blob).digest() == hashlib.sha256(photo.read_bytes()).digest()
    expected_crop = compute_crop_fractions(
        src_w=96,
        src_h=48,
        crop_x=0.7,
        crop_y=0.4,
        zoom=1.25,
        target_aspect=3.5 / 4.2,
    )
    # python-pptx serializes crop fractions to five decimal places.
    assert (picture.crop_left, picture.crop_top, picture.crop_right, picture.crop_bottom) == pytest.approx(
        expected_crop,
        abs=1e-5,
    )

    bound_ids = [id(shape._element) for shapes in groups.values() for shape in shapes]
    assert len(bound_ids) == len(set(bound_ids))
    assert {id(shape._element) for shape in slide.shapes}.issuperset(bound_ids)


def test_side_by_side_omits_groups_for_source_objects_that_were_not_created(tmp_path):
    photo = _photo(tmp_path)
    prs = _presentation()
    slide = current.build_side_by_side_slide(prs, {
        "title": "SIDE TITLE 02",
        "name": "",
        "subtitle": "",
        "photo": str(photo),
    })

    groups = get_bindings(slide)
    assert set(groups) == {"title", "photo"}
    assert groups["title"][0].text == "SIDE TITLE 02"
    assert groups["photo"][0].image.blob == photo.read_bytes()


def test_side_by_side_binding_metadata_changes_no_serialized_package_part(baseline, tmp_path):
    photo = _photo(tmp_path)
    data = {
        "title": "SIDE TITLE 03",
        "italic_title": True,
        "name": "SIDE NAME 03",
        "subtitle": "SIDE ROLE 03",
        "photo": str(photo),
        "photo_crop_x": 0.7,
        "photo_crop_y": 0.4,
        "photo_crop_zoom": 1.25,
    }

    assert _package_parts(current.build_side_by_side_slide, data) == _package_parts(
        baseline.build_side_by_side_slide,
        data,
    )
