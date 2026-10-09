"""Offline synthetic before/after pack. Original baseline is read-only.

Example (root may export the resulting PPTX files in native PowerPoint):
  python ppt-service/tests/make_l4_photo_evidence.py --phase after \
    --output-dir .scratch/l4-photo --candidate-head <HEAD> --baseline <fixed.pptx>

Run BEFORE once before editing production, then AFTER with the same output
directory. --save-builder-fixture is before-only and refuses an existing file;
it captures the new person_stats regression input, never J06 goldens.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import zipfile
from pathlib import Path

from lxml import etree
from pptx import Presentation

from l4_photo_fixtures import (BUILDER_BASE, EMU, EXPECTED_PHOTO_SIZES, FIXED_DECK_COMMIT,
                               FIXED_DECK_SHA256, FIXTURE, GRID_FAMILIES, THEME_A,
                               evidence_cases, render, snapshot, source_hashes,
                               stats_config, synthetic_photo)


def verify_baseline(path):
    """Hash/read original ZIP only: never hand it to a save operation."""
    raw = path.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if digest != FIXED_DECK_SHA256:
        raise ValueError(f"Fixed baseline SHA mismatch: {digest}")
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        if archive.testzip() is not None:
            raise ValueError("Fixed baseline ZIP integrity failed")
        ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
              "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
        presentation = etree.fromstring(archive.read("ppt/presentation.xml"))
        slides = len(presentation.findall("p:sldIdLst/p:sldId", ns))
        if slides != 256:
            raise ValueError(f"Fixed baseline slide count changed: {slides}")
        slide = etree.fromstring(archive.read("ppt/slides/slide38.xml"))
        pictures = [pic for pic in slide.findall(".//p:pic", ns)
                    if pic.find("p:nvPicPr/p:cNvPr", ns).get("id") == "3"]
        if len(pictures) != 1:
            raise ValueError("Fixed slide 38 picture shape 3 is missing/ambiguous")
        transform = pictures[0].find("p:spPr/a:xfrm", ns)
        off, ext = transform.find("a:off", ns), transform.find("a:ext", ns)
        box = [int(off.get("x")), int(off.get("y")), int(ext.get("cx")), int(ext.get("cy"))]
        if box != [868680, 1234440, 3291840, 3657600]:
            raise ValueError(f"Fixed slide 38 picture geometry changed: {box}")
    return {"path": str(path.resolve()), "sha256": digest, "slides": slides,
            "physical_slide": 38, "shape_id": 3, "box_emu": box, "access": "read_only"}


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def generate(output, phase, head, baseline):
    photo = synthetic_photo(output / "fictional-474.png")
    configs, metadata = [], []
    for key, family, count, case_configs in evidence_cases(photo):
        configs.extend(case_configs)
        metadata.extend([{"case": key, "family": family, "input_count": count,
                          "portraits_per_slide": count if family in GRID_FAMILIES else 1}]
                        * (1 if family in GRID_FAMILIES or family == "person_stats" else count))
    raw = render(configs)
    deck_path = output / f"synthetic-{phase}.pptx"
    deck_path.write_bytes(raw.getvalue())
    shapes = snapshot(raw)
    if len(shapes) != len(metadata):
        raise ValueError("Synthetic case/page metadata does not match renderer output")
    stats_raw = render([stats_config(photo)])
    (output / f"person-stats-{phase}.pptx").write_bytes(stats_raw.getvalue())
    theme_a_raw = render([stats_config(photo)], THEME_A)
    (output / f"person-stats-theme-a-{phase}.pptx").write_bytes(theme_a_raw.getvalue())
    pack = {"schema": 1, "phase": phase, "baseline_commit": FIXED_DECK_COMMIT,
            "baseline_sha256": FIXED_DECK_SHA256, "builder_base": BUILDER_BASE,
            "candidate_head": head, "candidate_state": "working_tree_uncommitted",
            "production_source_sha256": source_hashes(), "baseline_verification": baseline,
            "synthetic_slides": len(shapes), "metadata": metadata, "slides": shapes,
            "theme_a": snapshot(theme_a_raw),
            "person_stats": snapshot(stats_raw),
            "limits": "Synthetic renderer coverage; no full Kronos candidate, staging or PowerPoint acceptance. Real baseline has no count4; synthetic grids cover it."}
    write_json(output / f"{phase}-receipt.json", pack)
    return pack


def compare(output, before, after):
    if before["metadata"] != after["metadata"]:
        raise ValueError("Synthetic input metadata changed between before and after")
    changes, rows, unexpected = [], [], []
    for index, (meta, old, new) in enumerate(zip(after["metadata"], before["slides"], after["slides"]), 1):
        if len(old) != len(new):
            unexpected.append({"slide": index, "case": meta["case"], "reason": "shape_count"})
        old_by_id = {s["shape_id"]: s for s in old}
        for shape in new:
            previous = old_by_id.get(shape["shape_id"])
            changed = previous != shape
            allowed = meta["family"] == "person_stats" and shape["shape_id"] == 3 and shape["type"] == 13
            if changed:
                change = {"slide": index, "case": meta["case"], "shape_id": shape["shape_id"],
                          "before_emu": previous["box_emu"] if previous else None,
                          "after_emu": shape["box_emu"], "measured_outlier": allowed}
                changes.append(change)
                if not allowed:
                    unexpected.append(change)
            if shape["type"] != 13:
                continue
            found = [v / EMU for v in shape["box_emu"]]
            expected = EXPECTED_PHOTO_SIZES[meta["portraits_per_slide"]]
            matched = max(abs(found[2] - expected[0]), abs(found[3] - expected[1])) <= .002
            if meta["portraits_per_slide"] == 1:
                matched = matched and abs(found[0] - 1.099) <= .002
            rows.append({"baseline_commit": FIXED_DECK_COMMIT, "baseline_sha256": FIXED_DECK_SHA256,
                         "builder_base": BUILDER_BASE, "candidate_head": after["candidate_head"],
                         "candidate_state": after["candidate_state"], "case": meta["case"],
                         "synthetic_slide": index, "baseline_physical_slide": 38 if allowed else "",
                         "input_count": meta["input_count"], "portraits_per_slide": meta["portraits_per_slide"],
                         "shape_id": shape["shape_id"],
                         "before_box_in": json.dumps([v / EMU for v in previous["box_emu"]]),
                         "after_box_in": json.dumps(found), "expected_w_in": expected[0],
                         "expected_h_in": expected[1], "size_alignment_status": "PASS" if matched else "FAIL",
                         "shape_changed": changed})
    with (output / "geometry-comparison.csv").open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    proof = {"baseline_commit": FIXED_DECK_COMMIT, "baseline_sha256": FIXED_DECK_SHA256,
             "builder_base": BUILDER_BASE, "candidate_head": after["candidate_head"],
             "candidate_state": after["candidate_state"], "synthetic_slides": after["synthetic_slides"],
             "portrait_rows": len(rows), "changed_shapes": changes,
             "nonoutlier_differences": unexpected, "theme_a_unchanged": before["theme_a"] == after["theme_a"],
             "all_portraits_match": all(row["size_alignment_status"] == "PASS" for row in rows),
             "baseline_verification": after["baseline_verification"], "limits": after["limits"]}
    write_json(output / "geometry-comparison.json", proof)
    if unexpected or not proof["theme_a_unchanged"] or not proof["all_portraits_match"] or len(changes) != 1:
        raise ValueError("Synthetic geometry proof failed; inspect geometry-comparison.json")
    return proof


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phase", required=True, choices=("before", "after"))
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--candidate-head", required=True)
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--save-builder-fixture", action="store_true")
    args = parser.parse_args()
    output = args.output_dir.resolve()
    if args.save_builder_fixture and (args.phase != "before" or FIXTURE.exists()):
        parser.error("New builder fixture can only be captured once, before production edits")
    if (output / f"{args.phase}-receipt.json").exists():
        parser.error("Refusing to overwrite an existing phase receipt")
    before = json.loads((output / "before-receipt.json").read_text(encoding="utf-8")) if args.phase == "after" else None
    baseline = verify_baseline(args.baseline) if args.baseline else None
    output.mkdir(parents=True, exist_ok=True)
    pack = generate(output, args.phase, args.candidate_head, baseline)
    if args.save_builder_fixture:
        photo = output / "fictional-474.png"
        write_json(FIXTURE, {"builder_base": BUILDER_BASE, "baseline_commit": FIXED_DECK_COMMIT,
                            "baseline_sha256": FIXED_DECK_SHA256, "input": {"title": "Ahmedabad Stats ",
                            "image_size_px": [474, 474], "stats": ["58 Chapters", "3080 Members", "200+ International Awards"]},
                            "production_source_sha256": pack["production_source_sha256"],
                            "cases": {"rect": pack["person_stats"], "theme_a": pack["theme_a"],
                                      "legacy": snapshot(render([stats_config(photo)], None))}})
    if before:
        proof = compare(output, before, pack)
        print(json.dumps({key: proof[key] for key in ("synthetic_slides", "portrait_rows", "changed_shapes",
                         "nonoutlier_differences", "theme_a_unchanged", "all_portraits_match")}))
    else:
        print(json.dumps({"phase": "before", "synthetic_slides": pack["synthetic_slides"],
                          "builder_base": BUILDER_BASE, "baseline": baseline}))
    if args.baseline and verify_baseline(args.baseline) != baseline:
        raise ValueError("Original baseline changed during evidence generation")


if __name__ == "__main__":
    main()
