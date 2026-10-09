"""Fictional photo-audit inputs and offline evidence for L4 MR389.

Single-member families emit one page per input member, matching the existing
designation selector. Multi/champions accept a list on a page. The sponsor
builder is singular and is exercised with independent one-person pages.
No Node, Git, chapter data, network or native PowerPoint is required.
"""
from __future__ import annotations

import copy
import hashlib
import sys
from pathlib import Path

from PIL import Image
from pptx import Presentation

SERVICE = Path(__file__).resolve().parents[1]
if str(SERVICE) not in sys.path:
    sys.path.insert(0, str(SERVICE))

from slide_templates import build_full_presentation

EMU = 914400
BUILDER_BASE = "ecefed2de3ccc501c3b1916d81107ea9b10d7f6d"
FIXED_DECK_COMMIT = "cdab5b09"
FIXED_DECK_SHA256 = "e8435e925dcc5a017694403ade2a65b893fc57ac101790ebd929cbd0fe927b94"
RECT = {"chromeMode": "BASE_LAYOUT", "photoShape": "rect", "fontFamily": "Arial"}
THEME_A = {**RECT, "photoShape": "pill"}
FAMILIES = ("single_person", "side_by_side", "multi_person", "presenter_card",
            "sponsor_card", "sponsor", "champions_auto")
GRID_FAMILIES = ("multi_person", "champions_auto")
EXPECTED_PHOTO_SIZES = {
    1: (3.25084, 3.979), 2: (3.819, 4.243), 3: (3.081, 3.423),
    4: (2.590, 2.878), 5: (1.466, 1.628), 6: (1.466, 1.628),
    7: (1.466, 1.628), 8: (1.097, 1.218),
}
STATS_DATA = {
    "title": "Ahmedabad Stats ",
    "stats": [{"value": "58", "label": "Chapters"},
              {"value": "3080", "label": "Members"},
              {"value": "200+", "label": "International Awards"}],
}
FIXTURE = Path(__file__).parent / "fixtures" / "l4_person_stats_ecefed2d.json"


def synthetic_photo(path):
    # Same pixel dimensions/aspect as physical slide 38, fictional pixels.
    Image.new("RGB", (474, 474), "#317A80").save(path)
    return path


def stats_config(photo, *, crop=None):
    return {"template": "person_stats", "_origin_id": "synthetic_person_stats",
            "data": {**copy.deepcopy(STATS_DATA), "photo": str(photo), **(crop or {})}}


def family_configs(family, count, photo):
    rows = [dict(name=f"Alex Reed {i}", role="Team Guide", assignment="Team Guide",
                 category="Design", company="Acorn Studio", photo=str(photo))
            for i in range(1, count + 1)]
    common = {"title": "Synthetic Team"}
    if family in GRID_FAMILIES:
        data = {**common, "people" if family == "multi_person" else "members": rows}
        if family == "multi_person":
            data["memberFields"] = {"category": True, "company": True}
        return [{"template": family, "_origin_id": f"synthetic_{family}_{count}", "data": data}]
    configs = []
    for index, row in enumerate(rows, 1):
        data = {**common, **row, "subtitle": "Team Guide"}
        if family == "sponsor":
            data.update(sponsor_name=row["name"], company_name=row["company"])
        elif family in ("single_person", "side_by_side", "sponsor_card"):
            data["memberFields"] = {"category": True, "company": True}
        configs.append({"template": family, "_origin_id": f"synthetic_{family}_{count}_{index}",
                        "data": data})
    return configs


def render(configs, theme=RECT):
    return build_full_presentation(copy.deepcopy(configs), chapter_theme=copy.deepcopy(theme))


def snapshot(raw):
    prs = Presentation(raw)
    return [[{"shape_id": shape.shape_id, "type": int(shape.shape_type),
              "box_emu": [shape.left, shape.top, shape.width, shape.height],
              "text": shape.text if shape.has_text_frame else None,
              "xml": shape._element.xml,
              **({"crop": [shape.crop_left, shape.crop_top, shape.crop_right, shape.crop_bottom]}
                 if shape.shape_type == 13 else {})}
             for shape in slide.shapes] for slide in prs.slides]


def source_hashes():
    return {name: hashlib.sha256((SERVICE / name).read_bytes()).hexdigest()
            for name in ("templates_content.py", "reference_member_cards.py", "standard_people.py",
                         "slide_templates.py", "templates_person.py", "templates_champions.py",
                         "templates_sponsor_card.py")}


def evidence_cases(photo):
    for family in FAMILIES:
        for count in range(1, 9):
            yield f"{family}/{count}", family, count, family_configs(family, count, photo)
    yield "person_stats/1", "person_stats", 1, [stats_config(photo)]
