"""Produce E3 and baseline/candidate geometry receipts using synthetic media.

Run from the worktree: python ppt-service/tests/make_fields_evidence.py
Artifacts deliberately live under ignored .scratch, never in the golden folder.
"""
import hashlib
import json
import subprocess
from pathlib import Path

from pptx import Presentation
from fields_fixtures import BASE_SHA, CHOICES, RECT, reference_document, serialize, synthetic_photo
from test_member_fields_under_photo import explicit_data
from slide_templates import build_full_presentation


def main():
    root = Path(__file__).resolve().parents[2]
    output = root / ".scratch" / "l4-evidence"
    output.mkdir(parents=True, exist_ok=True)
    photo = synthetic_photo(output / "fictional-portrait.png")
    baseline = json.loads((Path(__file__).parent / "fixtures" / "fields_legacy_1e8dc972.json").read_text(encoding="utf-8"))
    configs, docs, keys, labels = [], {}, [], []
    for path in ("standard", "linked_reference"):
        for index, fields in enumerate(CHOICES):
            label = ("Name only", "Name + Role", "Name + Category", "Name + Company", "Name + Category + Company")[index]
            for count in range(1, 9):
                origin = f"{path}-{index}-{count}"
                data = explicit_data("multi_person", count, fields, photo)
                data["subtitle"] = ""
                data["title"] = f"{label} / {count} / {path}"
                configs.append({"template": "multi_person", "_origin_id": origin, "data": data})
                labels.append({"origin": origin, "path": path, "count": count, "fields": fields})
                if path == "linked_reference":
                    docs[origin] = reference_document(); keys.append(origin)
    for count in range(1, 9):
        data = explicit_data("multi_person", count, {"category": True, "company": True}, photo, long=True)
        data["title"] = f"Full 60-char Name / 200-char Company / {count}"
        configs.append({"template": "multi_person", "_origin_id": f"long-{count}", "data": data})
        labels.append({"origin": f"long-{count}", "path": "standard", "count": count, "fields": data["memberFields"]})
    raw = build_full_presentation(configs, chapter_theme=RECT, resolved_layouts=docs, linked_layout_keys=keys)
    deck = output / "fields-matrix.pptx"
    deck.write_bytes(raw.getvalue())
    raw.seek(0)
    shapes_by_slide = serialize(raw)
    geometry = []
    for index, (label, shapes) in enumerate(zip(labels, shapes_by_slide)):
        legacy = baseline["cases"][f"multi_person/{label['count']}/COMPANY_INFO"][0]
        saved_photos = [s["box"] for s in legacy if s["type"] == 13]
        candidate_photos = [s["box"] for s in shapes if s["type"] == 13]
        assert saved_photos == candidate_photos, label
        geometry.append({"slide": index + 1, **label, "baselinePhotoBoxesEMU": saved_photos,
                         "candidatePhotoBoxesEMU": candidate_photos,
                         "captions": [{"text": s["text"], "boxEMU": s["box"]} for s in shapes if s.get("text")]})
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()
    record = {"baselineSHA": BASE_SHA, "candidateHEAD": sha, "candidateState": "uncommitted L4 diff; Astra assigns candidate SHA", "pptxSHA256": hashlib.sha256(deck.read_bytes()).hexdigest(), "slides": geometry}
    (output / "geometry-comparison.json").write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    (output / "geometry-comparison.md").write_text("""# E3 synthetic fields matrix

All names and the solid-color portrait are fictional. This deck is local automated evidence, not staging or PowerPoint acceptance.

- Slides 1-40: standard LT20, five choices in order, counts 1-8 within each choice.
- Slides 41-80: linked LT20 reference, in the same choice/count order. Compare slide n to n+40.
- Slides 81-88: complete 60-character names and 200-character companies, counts 1-8.
- geometry-comparison.json records saved baseline photo boxes and candidate photo boxes in EMU (914400 per inch), plus every text box. All 88 photo comparisons are asserted during generation.
- Company-only is slides 25-32 vs 65-72. Company remains line 3, with line 2 empty. The automated G3 tests compare exact Company coordinates for every count.
- Open fields-matrix.pptx in real PowerPoint: inspect full strings, caption separation, readability, photos and footer. Automated measurement does not establish PowerPoint acceptance.
- Saved v1 master layouts retain their own detail fields; their ordinary output is covered by G2 and overflow preservation by G3.
- See REPORT.md and numbered logs for SHA and red/green receipts. Goldens were captured at baseline before application edits and are never refreshed against the candidate.
""", encoding="utf-8")
    print(f"E3: {len(Presentation(deck).slides)} slides; all photo boxes match baseline; {deck}")
    print(f"SHA256: {record['pptxSHA256']}")


if __name__ == "__main__":
    main()
