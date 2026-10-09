"""Fictional, deterministic G1/G2/G3 inputs; no chapter media or network."""
import copy
import io
import sys
from pathlib import Path

from PIL import Image
from pptx import Presentation

SERVICE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE))
from slide_templates import build_full_presentation
from test_member_card_grid import _member_card_document

BASE_SHA = "1e8dc9720ca5c37f4086fb922ffc2ea7e586a69d"
MODES = ("ROLE_TITLE", "COMPANY_INFO", "MEMBER_NAME", "COMPANY_ONLY", "BLANK")
CHOICES = ({}, {"role": True}, {"category": True}, {"company": True}, {"category": True, "company": True})
RECT = {"chromeMode": "BASE_LAYOUT", "photoShape": "rect", "fontFamily": "Arial"}
THEME_A = {"chromeMode": "BASE_LAYOUT", "photoShape": "pill", "fontFamily": "Arial"}


def people(count, photo):
    return [dict(name=f"Alex Reed {i}", assignment="Team Guide", role="Team Guide",
                 category="Design", company="Acorn Studio", photo=str(photo)) for i in range(1, count + 1)]


def legacy_data(builder, count, mode, photo):
    rows = people(count, photo)
    for row in rows:
        row["role"] = "Team Guide" if mode == "ROLE_TITLE" else "Acorn Studio" if mode in ("COMPANY_INFO", "COMPANY_ONLY") else ""
    data = {"title": "Synthetic Team", "roleDisplayMode": mode}
    if builder in ("multi_person", "linked_reference", "linked_v1", "standard"):
        return {**data, "people": rows}
    if builder == "champions_auto":
        return {**data, "members": rows}
    row = rows[0]
    company = "Acorn Studio" if mode in ("COMPANY_INFO", "COMPANY_ONLY") else ""
    category = "Design" if mode == "COMPANY_INFO" else ""
    subtitle = row["role"] if mode not in ("MEMBER_NAME", "BLANK", "COMPANY_ONLY") else ""
    if builder == "sponsor":
        return {**data, "sponsor_name": row["name"], "company_name": company, "photo": str(photo)}
    if builder == "sponsor_card":
        return {**data, "name": row["name"], "photo": str(photo), "subtitle": subtitle}
    return {**data, "name": row["name"], "photo": str(photo), "role": "Team Guide" if mode == "ROLE_TITLE" else "",
            "subtitle": subtitle, "category": category, "company": company}


def reference_document():
    doc = _member_card_document(capacity=6, detail_mode="assignment")
    slot = doc["slots"][0]
    slot.update(capacity=8, bbox={"x": .667, "y": 2.15, "w": 10.9, "h": 4.15})
    slot["framePolicy"].update(referenceLayout=True, capacity=8)
    return doc


def render(builder, data, theme=RECT):
    if builder == "standard":
        from standard_people import render_standard_people_slide
        from theme import resolve_theme_path
        from theme_runtime import theme_build_context
        from theme import SLIDE_W, SLIDE_H
        prs = Presentation(resolve_theme_path(None, None))
        prs.slide_width, prs.slide_height = SLIDE_W, SLIDE_H
        rows = [{**p, "detail": p.get("role", "")} for p in data["people"]]
        flags = {"member_fields": data["memberFields"]} if data.get("memberFields") is not None else {}
        with theme_build_context(theme):
            render_standard_people_slide(prs, title=data["title"], people=rows, detail_fields=["detail", "company"], **flags)
        raw = io.BytesIO()
        prs.save(raw)
        raw.seek(0)
        return raw
    template = "multi_person" if builder.startswith("linked_") else builder
    kwargs = {}
    if builder.startswith("linked_"):
        doc = reference_document() if builder == "linked_reference" else _member_card_document(capacity=4, detail_mode="assignment")
        kwargs = dict(resolved_layouts={"synthetic": doc}, linked_layout_keys=["synthetic"])
    return build_full_presentation([{"template": template, "_origin_id": "synthetic", "data": copy.deepcopy(data)}], chapter_theme=theme, **kwargs)


def serialize(raw):
    """Serialize saved shapes, text, frame flags, paragraph/run fonts and photos."""
    prs = Presentation(raw)
    slides = []
    for slide in prs.slides:
        shapes = []
        for s in slide.shapes:
            record = {"type": int(s.shape_type), "box": [s.left, s.top, s.width, s.height]}
            if s.has_text_frame:
                f = s.text_frame
                record.update(text=s.text, wrap=f.word_wrap, auto=int(f.auto_size) if f.auto_size is not None else None,
                              paragraphs=[p._p.xml for p in f.paragraphs])
            if s.shape_type == 13:
                record["crop"] = [s.crop_left, s.crop_top, s.crop_right, s.crop_bottom]
            shapes.append(record)
        slides.append(shapes)
    return slides


def cases():
    for builder in ("standard", "single_person", "side_by_side", "multi_person", "sponsor_card", "sponsor", "presenter_card", "champions_auto", "linked_reference", "linked_v1"):
        for count in (range(1, 9) if builder in ("standard", "multi_person", "champions_auto", "linked_reference", "linked_v1") else [1]):
            for mode in MODES:
                yield f"{builder}/{count}/{mode}", builder, count, mode, RECT
    for builder in ("single_person", "side_by_side", "multi_person", "sponsor_card", "sponsor", "presenter_card", "champions_auto"):
        for count in (range(1, 9) if builder in ("multi_person", "champions_auto") else [1]):
            for mode in MODES:
                yield f"ThemeA/{builder}/{count}/{mode}", builder, count, mode, THEME_A


def synthetic_photo(path):
    Image.new("RGB", (90, 100), "#317A80").save(path)
    return path
