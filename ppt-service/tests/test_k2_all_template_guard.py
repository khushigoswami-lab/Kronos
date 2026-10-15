"""Every actual dispatch template has an explicit, long-value full-builder fixture.

Failures are acceptance findings, including families outside the K447 lease.
This guard never skips, xfails, or uses the production fitting functions.
"""
import copy
import json
from pathlib import Path
import sys
from types import SimpleNamespace

import pytest
from pptx import Presentation
from pptx.util import Inches

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from slide_templates import TEMPLATE_MAP, build_full_presentation
from fields_fixtures import legacy_data, synthetic_photo
from test_k2_layout_text_guard import THEMES, LONG_NAME, LONG_VALUE, LONG_LABEL, _font
from test_linked_layout import media

TITLE = " ".join(["International Business Relationships and Chapter Development Across Generations"] * 2)
NAME = "Dr. Chandrashekhar Subramanian And Associates"
DETAIL = "International Business Development And Relationship Management"


def fixtures(photo, video):
    """Explicit inventory; a new dispatch key must supply its own valid fixture."""
    def person(template):
        result = legacy_data(template, 1, "COMPANY_INFO", photo)
        result.update(title=TITLE, name=NAME, sponsor_name=NAME, company_name=DETAIL,
                      company=DETAIL, subtitle=DETAIL, category=DETAIL)
        return result
    def people(template, key="people"):
        result = legacy_data(template, 6, "MEMBER_NAME", photo)
        result.update(title=TITLE)
        result[key] = [{"name": f"{NAME} {i}", "photo": str(photo)} for i in range(6)]
        return result
    stats = [{"value": f"{LONG_VALUE} {i}", "label": f"{LONG_LABEL} {i}"} for i in range(6)]
    return {
        "welcome": ({"chapter_name": TITLE, "date": "14 October 2026", "tagline": DETAIL}, [TITLE, DETAIL]),
        "traffic_lights": ({"title": TITLE}, [TITLE]),
        "video": ({"title": TITLE, "video_path": str(video)}, [TITLE]),
        "external_pptx": ({"title": TITLE}, [TITLE, "No presentation uploaded"]),
        "single_person": (person("single_person"), [TITLE, NAME, DETAIL]),
        "side_by_side": (person("side_by_side"), [TITLE, NAME, DETAIL]),
        "multi_person": (people("multi_person"), [TITLE] + [f"{NAME} {i}" for i in range(6)]),
        "presenter_card": (person("presenter_card"), [TITLE, NAME]),
        "stats": ({"title": TITLE, "stats": stats}, [TITLE] + [v for row in stats for v in row.values()]),
        "person_stats": ({**person("person_stats"), "stats": stats}, [TITLE] + [v for row in stats for v in row.values()]),
        "ethics": ({"title": TITLE, "items": [f"{DETAIL} {i}" for i in range(6)], "footnote": DETAIL}, [TITLE, DETAIL] + [f"{DETAIL} {i}" for i in range(6)]),
        "weekly_presentation": ({**person("single_person"), "business_type": DETAIL, "one_to_ones": LONG_VALUE,
                                 "referrals": LONG_VALUE, "ceus": LONG_VALUE}, [NAME, DETAIL]),
        "referrals_testimonials": ({**person("single_person"), "business_type": DETAIL}, [NAME, DETAIL]),
        "sponsor": (person("sponsor"), [TITLE, NAME, DETAIL]),
        "text_content": ({"title": TITLE, "content": "\n".join([DETAIL] * 6)}, [TITLE, DETAIL]),
        "quote": ({"title": TITLE, "content": DETAIL * 12}, [TITLE, DETAIL * 12]),
        "champion": ({**person("single_person"), "achievement": DETAIL}, [TITLE, NAME, DETAIL]),
        "champions_auto": (people("champions_auto", "members"), [TITLE] + [f"{NAME} {i}" for i in range(6)]),
        "visitor_welcome": ({"title": TITLE, "visitors": [{"visitor_name": f"{NAME} {i}", "company_name": f"{DETAIL} Company {i}",
                               "category": f"{DETAIL} Category {i}", "invited_by": f"{NAME} Host {i}"} for i in range(6)]},
                            [TITLE] + [value for i in range(6) for value in (f"{NAME} {i}", f"{DETAIL} Company {i}", f"{DETAIL} Category {i}", f"{NAME} Host {i}")]),
        "title_only": ({"title": TITLE, "subtitle": DETAIL}, [TITLE, DETAIL]),
        "i_have": ({"title": TITLE}, ["I have:", "Done ____ 1-2-1s", "____ Referrals", "____ Testimonials", "____ Visitors", "____ Thank you slips"]),
        "speaker_rotation": ({"title": TITLE, "slot_list": [{"date": f"2026-10-{i+1:02}", "names": f"{LONG_NAME} {i}"} for i in range(6)],
                               "launchpad": LONG_NAME}, [TITLE, f"Launchpad: {LONG_NAME}"] + [f"{LONG_NAME} {i}" for i in range(6)] + [f"{i+1:02}-Oct-2026" for i in range(6)]),
        "big_value": ({"title": TITLE, "value": LONG_VALUE, "label": DETAIL}, [TITLE, LONG_VALUE, DETAIL]),
        "core_values": ({"title": TITLE, "values": [{"label": f"{DETAIL} {i}"} for i in range(7)]}, [TITLE] + [f"{DETAIL} {i}" for i in range(7)]),
        "image_slide": ({"title": TITLE, "image": str(photo)}, [TITLE]),
        "member_stats": ({"name": NAME, "company": DETAIL, "referrals": LONG_VALUE, "oneToOnes": LONG_VALUE, "ceus": LONG_VALUE}, [NAME, DETAIL]),
        "renewal_columns": ({"title": TITLE, "subtitle": DETAIL, **{f"col{i}_header": DETAIL for i in range(1, 4)},
                             **{f"col{i}_names": "\n".join(f"{NAME} Column {i} Member {j}" for j in range(6)) for i in range(1, 4)}},
                             [TITLE, DETAIL] + [f"{NAME} Column {i} Member {j}" for i in range(1, 4) for j in range(6)]),
        "investment_card": ({"title": TITLE, "left_header": DETAIL, "right_header": DETAIL,
                              "left_items": "\n".join(f"{DETAIL} Left {i}" for i in range(4)), "right_items": "\n".join(f"{DETAIL} Right {i}" for i in range(4))},
                             [TITLE, DETAIL] + [f"{DETAIL} {side} {i}" for side in ("Left", "Right") for i in range(4)]),
        "sponsor_video_sequence": ({**person("sponsor"), "__unit": "name"}, [TITLE, NAME, DETAIL]),
        "sponsor_card": (person("sponsor_card"), [TITLE, NAME, DETAIL]),
        "blank": ({"title": TITLE, "body_text": DETAIL * 12}, [TITLE, DETAIL * 12]),
        "power_slot": ({"title": TITLE, "media_type": "pptx"}, [TITLE, "No presentation uploaded"]),
        "education_slot": ({"title": TITLE, "image": str(photo)}, [TITLE]),
    }


@pytest.fixture(scope="module")
def fixture_inventory(tmp_path_factory):
    folder = tmp_path_factory.mktemp("all-template-fixtures")
    photo = folder / "portrait.png"
    synthetic_photo(photo)
    # Reuse the existing valid, offline video fixture builder.
    image, video = media.__wrapped__(folder)
    return fixtures(photo, video)


def test_every_template_has_an_explicit_fixture(fixture_inventory):
    assert set(fixture_inventory) == set(TEMPLATE_MAP), {
        "missing": sorted(set(TEMPLATE_MAP) - set(fixture_inventory)),
        "obsolete": sorted(set(fixture_inventory) - set(TEMPLATE_MAP)),
    }


def independent_frame_check(frame, width, height, context, inherited_family="Arial"):
    """Measure actual paragraph/run font advances and spacing using font files."""
    width = (width - frame.margin_left - frame.margin_right) / Inches(1)
    height = (height - frame.margin_top - frame.margin_bottom) / Inches(1)
    total = 0
    for p in frame.paragraphs:
        if not p.text:
            continue
        # These fixtures' builders set paragraph or explicit run typography.
        base = p.font
        from pptx.oxml.ns import qn
        native_runs = iter(p.runs)
        runs = [next(native_runs) if child.tag == qn("a:r")
                else SimpleNamespace(text="\v", font=base)
                for child in p._p if child.tag in (qn("a:r"), qn("a:br"))]
        if not runs:
            runs = [SimpleNamespace(text=p.text, font=base)]
        current = 0
        lines, line_size = 1, 0
        measured = []
        for run in runs:
            size = run.font.size or base.size
            if size is None:
                raise AssertionError((context, "unresolved native font size", p.text))
            size = size.pt
            family = run.font.name or base.name or inherited_family
            bold = run.font.bold if run.font.bold is not None else base.bold
            italic = run.font.italic if run.font.italic is not None else base.italic
            font = _font(family, bold, size, italic)
            line_size = max(line_size, size)
            measured.extend((char, font.getlength(char) / 20 / 72) for char in run.text)
        # A word spanning rich runs is still a single word. Use independently
        # measured unkerned glyph advances and retain actual a:br boundaries.
        import re
        text = "".join(char for char, _ in measured)
        for match in re.finditer(r"[^\s]+|[ \t]+|[\n\v]", text):
            token = match.group()
            if token in ("\n", "\v"):
                lines += 1
                current = 0
                continue
            advance = sum(value for _, value in measured[match.start():match.end()])
            if not token.isspace() and advance > width + .002:
                raise AssertionError((context, "word too wide", p.text, advance, width))
            if current + advance > width + .002 and not token.isspace():
                if frame.word_wrap is False:
                    raise AssertionError((context, "unwrapped overflow", p.text))
                lines += 1
                current = advance
            else:
                current += advance
        spacing = p.line_spacing
        pitch = spacing.pt / 72 if hasattr(spacing, "pt") else line_size * max(1.2, spacing or 1.2) / 72
        total += lines * pitch + (p.space_before.pt if p.space_before else 0) / 72 + (p.space_after.pt if p.space_after else 0) / 72
    if total > height + .002:
        raise AssertionError((context, "height overflow", total, height, frame.text))


def independent_inherited_family(slide):
    """Read the serialized theme face used by non-placeholder text boxes.

    BASE_LAYOUT updates the theme's minor Latin font. Measuring an unset run
    as Arial when that theme says Calibri is not its effective typography.
    """
    from lxml import etree
    from pptx.opc.constants import RELATIONSHIP_TYPE as RT
    from pptx.oxml.ns import qn
    theme = next(r.target_part for r in slide.slide_layout.slide_master.part.rels.values()
                 if r.reltype == RT.THEME)
    face = etree.fromstring(theme.blob).find(".//" + qn("a:minorFont") + "/" + qn("a:latin"))
    assert face is not None and face.get("typeface"), "unresolved theme Latin font"
    return face.get("typeface")


@pytest.mark.parametrize("template", sorted(TEMPLATE_MAP))
@pytest.mark.parametrize("theme", THEMES, ids=["default", "legacy", "base-arial", "base-calibri-timer"])
def test_every_actual_template_long_values_survive_final_builder(template, theme, fixture_inventory):
    data, expected = copy.deepcopy(fixture_inventory[template])
    prs = Presentation(build_full_presentation([{"template": template, "data": data, "_origin_id": "guard"}], chapter_theme=theme))
    assert prs.slides, (template, "no actual output")
    text = "\n".join(s.text if s.has_text_frame else "\n".join(c.text for row in s.table.rows for c in row.cells)
                     for slide in prs.slides for s in slide.shapes if s.has_text_frame or s.has_table)
    findings = []
    for value in expected:
        if value not in text:
            findings.append((template, "lost full text", value, text))
    for slide in prs.slides:
        inherited_family = independent_inherited_family(slide)
        for shape in slide.shapes:
            context = (template, theme, shape.name)
            if shape.has_table:
                if not (shape.left >= 0 and shape.left + shape.width <= prs.slide_width + 2):
                    findings.append((context, "table horizontal bounds"))
                if shape.top < 0 or shape.top + shape.height > Inches(6.41) + 2:
                    findings.append((context, "table footer bounds"))
                for row in shape.table.rows:
                    for i, cell in enumerate(row.cells):
                        try:
                            independent_frame_check(cell.text_frame, shape.table.columns[i].width, row.height, context, inherited_family)
                        except AssertionError as failure:
                            findings.append(failure.args)
            if not shape.has_text_frame or not shape.text.strip():
                continue
            if not (shape.left >= 0 and shape.left + shape.width <= prs.slide_width + 2):
                findings.append((context, "horizontal bounds", shape.text))
            if not (shape.top >= 0 and shape.top + shape.height <= prs.slide_height + 2):
                findings.append((context, "vertical bounds", shape.text))
            try:
                independent_frame_check(shape.text_frame, shape.width, shape.height, context, inherited_family)
            except AssertionError as failure:
                findings.append(failure.args)
            # Source next-presenter captions intentionally live in the footer's
            # left span. All other content must clear the actual footer band.
            if not shape.text.startswith("Next Presenter"):
                if shape.top + shape.height > Inches(6.41) + 2:
                    findings.append((context, "Kronos footer", shape.text))
            else:
                if shape.left + shape.width > Inches(11.2) + 2:
                    findings.append((context, "timer keepout", shape.text))
    if findings:
        pytest.fail(json.dumps(findings, indent=2, ensure_ascii=False))
