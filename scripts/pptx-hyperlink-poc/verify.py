"""
Inspector: unzip each generated main.pptx, pull slide1's rels + shape XML,
and report exactly what python-pptx wrote out.

This is the part we can verify WITHOUT PowerPoint — if the Target came out
as an absolute path or TargetMode != "External", we know the approach is
broken before anyone opens a file.

Run:   python scripts/pptx-hyperlink-poc/inspect.py
"""
from __future__ import annotations

import zipfile
from pathlib import Path

from lxml import etree


HERE = Path(__file__).parent
OUT = HERE / "output"


def extract_from_pptx(pptx_path: Path, member: str) -> str | None:
    with zipfile.ZipFile(pptx_path) as zf:
        try:
            return zf.read(member).decode("utf-8")
        except KeyError:
            return None


def pretty(xml_str: str) -> str:
    try:
        root = etree.fromstring(xml_str.encode("utf-8"))
        return etree.tostring(root, pretty_print=True, encoding="unicode")
    except Exception:
        return xml_str


def hlink_summary(rels_xml: str) -> list[dict]:
    """Parse slide rels XML and return any hyperlink-type rels."""
    root = etree.fromstring(rels_xml.encode("utf-8"))
    ns = {"r": "http://schemas.openxmlformats.org/package/2006/relationships"}
    results = []
    for rel in root.findall("r:Relationship", ns):
        reltype = rel.get("Type", "")
        if "hyperlink" in reltype.lower():
            results.append({
                "Id": rel.get("Id"),
                "Target": rel.get("Target"),
                "TargetMode": rel.get("TargetMode"),
                "Type": reltype,
            })
    return results


def shape_hlinks(slide_xml: str) -> list[dict]:
    """Find <a:hlinkClick> elements on shapes in the slide."""
    root = etree.fromstring(slide_xml.encode("utf-8"))
    ns = {
        "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
        "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
        "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    }
    found = []
    for sp in root.iter("{http://schemas.openxmlformats.org/presentationml/2006/main}sp"):
        name_elem = sp.find("p:nvSpPr/p:cNvPr", ns)
        shape_name = name_elem.get("name") if name_elem is not None else "(unnamed)"
        hlinks = sp.findall(".//a:hlinkClick", ns)
        for h in hlinks:
            found.append({
                "shape": shape_name,
                "r:id": h.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"),
                "action": h.get("action"),
            })
    return found


PASS = "[PASS]"
FAIL = "[FAIL]"
WARN = "[WARN]"


def expected_target(variant_name: str) -> str:
    if "nodotslash" in variant_name:
        return "presentations/demo.pptx"
    if "two-buttons" in variant_name:
        return "./presentations/demo.pptx"  # first button
    return "./presentations/demo.pptx"


def check_variant(variant_dir: Path) -> dict:
    name = variant_dir.name
    pptx = variant_dir / "main.pptx"
    if not pptx.exists():
        return {"name": name, "status": FAIL, "detail": "main.pptx missing"}

    rels = extract_from_pptx(pptx, "ppt/slides/_rels/slide1.xml.rels")
    slide = extract_from_pptx(pptx, "ppt/slides/slide1.xml")

    if not rels or not slide:
        return {"name": name, "status": FAIL, "detail": "missing slide1 parts"}

    hrels = hlink_summary(rels)
    hclicks = shape_hlinks(slide)
    expected = expected_target(name)

    issues = []
    if not hrels:
        issues.append("no hyperlink rel found in slide1.xml.rels")
    else:
        for r in hrels:
            if r.get("TargetMode") != "External":
                issues.append(f"rel {r['Id']} TargetMode={r.get('TargetMode')!r}, expected 'External'")
            target = r.get("Target") or ""
            if ":" in target or target.startswith("file:") or target.startswith("/") or target.startswith("\\"):
                issues.append(f"rel {r['Id']} Target looks absolute: {target!r}")

    if not hclicks:
        issues.append("no <a:hlinkClick> found on any shape")

    # For variant 5, expect TWO hyperlinks + TWO hlinkClick
    if "two-buttons" in name:
        if len(hrels) < 2:
            issues.append(f"variant 5 expected 2 hyperlink rels, found {len(hrels)}")
        if len(hclicks) < 2:
            issues.append(f"variant 5 expected 2 hlinkClick, found {len(hclicks)}")

    status = PASS if not issues else FAIL
    return {
        "name": name,
        "status": status,
        "rels": hrels,
        "hclicks": hclicks,
        "issues": issues,
        "expected_target": expected,
    }


def main() -> None:
    variants = sorted(p for p in OUT.iterdir() if p.is_dir() and p.name.startswith("variant-"))
    print(f"Inspecting {len(variants)} variant(s) in {OUT}\n")
    any_fail = False
    for v in variants:
        r = check_variant(v)
        print(f"== {r['name']} ==  {r['status']}")
        if "rels" in r:
            for rel in r["rels"]:
                print(f"  rel: Id={rel['Id']}  Target={rel['Target']!r}  TargetMode={rel['TargetMode']}")
            for h in r["hclicks"]:
                print(f"  hlinkClick: shape={h['shape']}  r:id={h['r:id']}  action={h['action']!r}")
        for issue in r.get("issues", []):
            print(f"  -> {issue}")
        print()
        if r["status"] == FAIL:
            any_fail = True

    print("=" * 60)
    print("Summary:", "all programmatic checks passed" if not any_fail else "one or more variants have issues")
    print("Still requires manual PowerPoint test: does clicking in slideshow mode")
    print("launch the child deck in slideshow and return on exit?")


if __name__ == "__main__":
    main()
