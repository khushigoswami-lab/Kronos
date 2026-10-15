"""Exact source bindings for the conditional ``champions_auto`` subtitle group."""
from __future__ import annotations

import io
from pathlib import Path
import subprocess
import sys
import types
import zipfile

from pptx import Presentation
from pptx.util import Inches

SERVICE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE))

from linked_bindings import get_bindings
from theme import THEME_PATH
import templates_champions as current


# The marker-only addition must not change any serialized source package part.
BASE = "6e3f543fac65b2a5adbc75bd8f00d974bff309f3"


def _presentation():
    return Presentation(THEME_PATH)


def _slide(members):
    prs = _presentation()
    return current.build_champions_auto_slide(prs, {"members": members})


def _parts(builder, members):
    prs = _presentation()
    builder(prs, {"members": members})
    stream = io.BytesIO()
    prs.save(stream)
    with zipfile.ZipFile(stream) as archive:
        return {name: archive.read(name) for name in archive.namelist()}


def _baseline():
    code = subprocess.check_output(
        ["git", "-c", "safe.directory=" + str(SERVICE.parent),
         "show", BASE + ":ppt-service/templates_champions.py"],
        cwd=SERVICE.parent,
    )
    module = types.ModuleType("frozen_templates_champions_baseline")
    exec(compile(code, "frozen-templates_champions.py", "exec"), module.__dict__)
    return module


def test_single_subtitle_binds_its_conditional_accent_as_one_source_group():
    """Removing the dash from the subtitle group would leave it baked/static."""
    slide = _slide([{
        "name": "SYNTHETIC CHAMPION",
        "role": "SYNTHETIC ROLE",
        "company": "Synthetic Company",
        "photo": "",
    }])

    subtitles = get_bindings(slide)["subtitles"]
    assert len(subtitles) == 2
    subtitle, accent = subtitles
    assert subtitle.has_text_frame
    assert subtitle.text == "SYNTHETIC ROLE · Synthetic Company"
    assert accent.has_text_frame and accent.text == ""
    assert (accent.left, accent.top, accent.width, accent.height) == (
        Inches(5.0), Inches(4.0), Inches(1.5), Inches(0.08),
    )
    assert all(shape in list(slide.shapes) for shape in subtitles)
    assert len({id(shape._element) for shape in subtitles}) == 2


def test_single_without_subtitle_creates_no_conditional_subtitle_group_or_accent():
    """The missing optional data branch must remain absent rather than fabricate chrome."""
    slide = _slide([{"name": "SYNTHETIC CHAMPION", "photo": ""}])
    assert get_bindings(slide).get("subtitles", ()) == ()
    accents = [
        shape for shape in slide.shapes
        if not shape.has_text_frame
        and (shape.left, shape.top, shape.width, shape.height) == (
            Inches(5.0), Inches(4.0), Inches(1.5), Inches(0.08),
        )
    ]
    assert accents == []


def test_grid_subtitles_remain_text_only_source_objects():
    """The single-card accent must not be invented for grid cardinalities."""
    members = [
        {"name": "SYNTHETIC %d" % index, "role": "ROLE %d" % index, "photo": ""}
        for index in range(1, 4)
    ]
    subtitles = get_bindings(_slide(members))["subtitles"]
    assert len(subtitles) == 3
    assert all(shape.has_text_frame for shape in subtitles)


def test_champions_binding_metadata_changes_no_serialized_source_package_part():
    """Binding bookkeeping must remain outside the package XML for unselected output."""
    members = [{
        "name": "SYNTHETIC CHAMPION",
        "role": "SYNTHETIC ROLE",
        "company": "Synthetic Company",
        "photo": "",
    }]
    baseline = _baseline()
    assert _parts(current.build_champions_auto_slide, members) == _parts(
        baseline.build_champions_auto_slide, members,
    )
