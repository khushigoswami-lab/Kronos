"""Exact source-field bindings; producer XML/content/styles stay unchanged."""
import io
from pathlib import Path
import subprocess
import sys
import types
import zipfile

from PIL import Image
from pptx import Presentation
from pptx.parts.slide import SlideLayoutPart
from pptx.opc.packuri import PackURI
from pptx.opc.constants import CONTENT_TYPE as CT, RELATIONSHIP_TYPE as RT
import pytest

SERVICE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE))
from linked_bindings import get_bindings
from typography_contract import assert_fit, fits
import templates_misc as current

BASE = "c2b387dbbaad196e6a82c87798c34c9d3d9a37e9"

@pytest.fixture(scope="module")
def baseline():
    code = subprocess.check_output(["git", "show", BASE + ":ppt-service/templates_misc.py"], cwd=SERVICE.parent)
    module = types.ModuleType("frozen_misc_baseline")
    exec(compile(code, "frozen-c2b-templates-misc.py", "exec"), module.__dict__)
    return module

def presentation():
    prs = Presentation()
    # Owned blank layout12 is a distinct OPC part, valid in native PowerPoint.
    layout_ids = prs.slide_master._element.sldLayoutIdLst
    blank = SlideLayoutPart.load(PackURI("/ppt/slideLayouts/slideLayout12.xml"),
        CT.PML_SLIDE_LAYOUT, prs.part.package, prs.slide_layouts[6].part.blob)
    blank.relate_to(prs.slide_master.part, RT.SLIDE_MASTER)
    relationship_id = prs.slide_master.part.relate_to(blank, RT.SLIDE_LAYOUT)
    layout_ids._add_sldLayoutId(
        id=str(max(int(item.get("id")) for item in layout_ids) + 1), rId=relationship_id)
    prs.slide_width = current.SLIDE_W
    prs.slide_height = current.SLIDE_H
    return prs

def build(symbol, data, module=current):
    prs = presentation()
    getattr(module, symbol)(prs, data)
    return prs

def package_parts(prs):
    output = io.BytesIO()
    prs.save(output)
    with zipfile.ZipFile(output) as package:
        return {name: package.read(name) for name in package.namelist()}

def binding_keys(slide):
    return set(get_bindings(slide))

def assert_one_owner_per_bound_shape(slide):
    shapes = [shape for sequence in get_bindings(slide).values() for shape in sequence]
    assert len(shapes) == len({id(shape) for shape in shapes})
    assert all(shape._element in [existing._element for existing in slide.shapes] for shape in shapes)

@pytest.mark.parametrize("data,expected", [
    ({}, set()), ({"title":"OWNED TITLE"},{"title"}),
    ({"title":"OWNED TITLE","subtitle":"OWNED SUBTITLE"},{"title","subtitle"}),
])
def test_title_subtitle_bind_only_actual_created_shapes(data, expected):
    slide = build("build_title_only_slide",data).slides[0]
    assert binding_keys(slide) == expected
    assert_one_owner_per_bound_shape(slide)
    for name in expected:
        assert get_bindings(slide)[name][0].text == data[name]

@pytest.mark.parametrize("count",[0,1,7,13])
def test_visitors_bind_actual_four_column_table_per_page(count):
    visitors=[{"visitor_name":f"OWNED VISITOR {i}","invited_by":f"OWNED HOST {i}"} for i in range(1,count+1)]
    prs=build("build_visitor_welcome_slide",{"title":"OWNED VISITORS","visitors":visitors})
    assert len(prs.slides) == max(1,(count+3)//4)
    for page,slide in enumerate(prs.slides):
        assert binding_keys(slide) == ({"title","visitors"} if count else {"title"})
        assert_one_owner_per_bound_shape(slide)
        if count:
            table=get_bindings(slide)["visitors"][0].table
            assert len(table.columns) == 4
            assert table.cell(1,0).text == visitors[page*4]["visitor_name"]

def test_speaker_source_formatted_date_and_names_group_keeps_every_slot_beyond_four():
    # K2.1: a fifth slot is no longer dropped; it shrinks into a denser grid.
    data={"title":"OWNED ROTATION","slot_list":[{"date":"2026-10-03","names":f"OWNED NAME {i}"} for i in range(5)],"launchpad":"OWNED LAUNCH"}
    slide=build("build_speaker_rotation_slide",data).slides[0]
    assert binding_keys(slide)=={"title","slots","launchpad"}
    assert len(get_bindings(slide)["slots"])==10
    assert get_bindings(slide)["slots"][0].text=="03-Oct-2026"
    assert any("Owned Name 4" in shape.text for shape in get_bindings(slide)["slots"])
    assert_one_owner_per_bound_shape(slide)

def test_renewal_filtered_column_keeps_original_source_field_identity():
    data={"title":"OWNED RENEWALS","subtitle":"OWNED NEXT","col2_header":"OWNED SECOND","col2_names":"OWNED A\nOWNED B"}
    slide=build("build_renewal_columns_slide",data).slides[0]
    assert binding_keys(slide)=={"title","subtitle","col2_header","col2_names"}
    assert get_bindings(slide)["col2_names"][0].text=="OWNED A\nOWNED B"
    assert_one_owner_per_bound_shape(slide)

def test_investment_header_pill_text_and_item_groups_keep_source_styles():
    data={"title":"OWNED INVESTMENT","left_header":"OWNED LEFT","left_items":"OWNED ITEM A\nOWNED ITEM B","right_header":"OWNED RIGHT","right_items":"OWNED ITEM C"}
    slide=build("build_investment_card_slide",data).slides[0]
    assert binding_keys(slide)=={"title","left_header","right_header","left_items","right_items"}
    assert len(get_bindings(slide)["left_header"])==2
    assert get_bindings(slide)["left_items"][0].text==data["left_items"]
    assert get_bindings(slide)["left_header"][1].text_frame.paragraphs[0].font.color.rgb == current.WHITE
    assert_one_owner_per_bound_shape(slide)

def test_core_value_icon_fallback_and_label_are_one_exact_dynamic_group():
    slide=build("build_core_values_slide",{"title":"OWNED VALUES","values":[{"label":"OWNED VALUE"}]}).slides[0]
    assert binding_keys(slide)=={"title","values"}
    assert len(get_bindings(slide)["values"])==2
    assert get_bindings(slide)["values"][0].text=="O"
    assert get_bindings(slide)["values"][1].text=="OWNED VALUE"
    assert_one_owner_per_bound_shape(slide)

def test_big_value_fallback_and_member_stats_bind_only_consumed_source_fields():
    slide=build("build_big_value_slide",{"title":"OWNED BIG","stats":[{"value":"1234","label":"OWNED LABEL"}]}).slides[0]
    assert binding_keys(slide)=={"title","value","label"}
    assert get_bindings(slide)["value"][0].text=="1234"
    member=build("build_member_stats_slide",{"name":"OWNED MEMBER","company":"OWNED COMPANY","referrals":"7","oneToOnes":"8","ceus":"9","photo":"unconsumed-input"}).slides[0]
    assert binding_keys(member)=={"name","company","stats"}
    assert len(get_bindings(member)["stats"])==9
    assert "photo" not in get_bindings(member)
    assert_one_owner_per_bound_shape(member)

@pytest.mark.parametrize("full_slide",[False,True])
def test_image_binding_is_actual_fixture_picture_and_respects_full_slide_branch(tmp_path,full_slide):
    fixture=tmp_path/"owned.png"
    Image.new("RGB",(12,8),(80,40,20)).save(fixture)
    slide=build("build_image_slide",{"title":"OWNED IMAGE","image":str(fixture),"full_slide":full_slide}).slides[0]
    assert binding_keys(slide)==({"image"} if full_slide else {"title","image"})
    assert get_bindings(slide)["image"][0].image.blob==fixture.read_bytes()
    assert_one_owner_per_bound_shape(slide)

def test_static_i_have_never_invents_input_binding():
    slide=build("build_i_have_slide",{"title":"DO NOT BIND","content":"DO NOT BIND"}).slides[0]
    assert get_bindings(slide)=={}
    assert slide.shapes[0].text=="Referrals & Testimonials"

# Speaker Rotation intentionally changes casing, fit and footer geometry in K2;
# its output is covered by test_k2_layout_text_guard, not the frozen XML baseline.
@pytest.mark.parametrize("symbol,data",[
    ("build_title_only_slide",{"title":"OWNED TITLE","subtitle":"OWNED SUBTITLE"}),
    ("build_big_value_slide",{"stats":[{"value":"1234","label":"OWNED VALUE"}]}),
    ("build_core_values_slide",{"values":[{"label":"OWNED VALUE"}]}),
    ("build_image_slide",{"title":"OWNED IMAGE"}),
    ("build_member_stats_slide",{"name":"OWNED NAME","company":"OWNED COMPANY","referrals":"5"}),
    ("build_renewal_columns_slide",{"col2_header":"OWNED H","col2_names":"OWNED NAME"}),
    ("build_investment_card_slide",{"left_header":"OWNED H","left_items":"OWNED ITEM","right_items":"OWNED OTHER"}),
    ("build_i_have_slide",{}),
])
def test_registration_changes_no_serialized_xml_content_geometry_style_or_other_parts(baseline,symbol,data):
    actual, original = build(symbol,data), build(symbol,data,module=baseline)
    if symbol == "build_big_value_slide":
        # The short 200pt value originally overflowed its 3.3in frame. Only
        # its upper edge moves; bottom, label clearance and every package
        # byte apart from those exact geometry attributes remain protected.
        value = get_bindings(actual.slides[0])["value"][0]
        old_value = next(s for s in original.slides[0].shapes if s.has_text_frame and s.text == value.text)
        assert not fits(old_value), "fixture must prove the historical overflow"
        assert_fit(value)
        assert value.text_frame._txBody.xml == old_value.text_frame._txBody.xml
        assert value.left == old_value.left and value.width == old_value.width
        assert (old_value.top, old_value.height) == (current.Inches(1.8), current.Inches(3.3))
        assert (value.top, value.height) == (current.Inches(1.65), current.Inches(3.45))
        assert abs(value.top + value.height - current.Inches(5.1)) <= 2
        label = get_bindings(actual.slides[0])["label"][0]
        assert label.top - value.top - value.height >= current.Inches(.1) - 2
        assert label.top + label.height < current.Inches(6.41)
        # Restore only the two asserted intentional geometry attributes in
        # this test copy, then retain the full serialized package comparison.
        value.top, value.height = old_value.top, old_value.height
    assert package_parts(actual) == package_parts(original)


def test_owned_fixture_has_distinct_serialized_blank_layout_part():
    prs = presentation()
    assert len(prs.slide_layouts) == 12
    assert len({str(layout.part.partname) for layout in prs.slide_layouts}) == 12
    assert prs.slide_layouts[11].part is not prs.slide_layouts[6].part
    prs.slides.add_slide(prs.slide_layouts[11])
    parts = package_parts(prs)
    assert "ppt/slideLayouts/slideLayout12.xml" in parts
    assert b'slideLayout12.xml' in parts["ppt/slideMasters/_rels/slideMaster1.xml.rels"]
