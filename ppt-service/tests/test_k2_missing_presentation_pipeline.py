"""Actual worker validation/model/rendering for intentional empty presentations."""
import io
import json
from pathlib import Path
import sys
from zipfile import ZipFile

import pytest
from pptx import Presentation

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ppt_jobs.assets import validate_renderer_asset_paths, AssetValidationError
from ppt_jobs.manager import PptJobManager
from ppt_jobs.models import JobRequest, JobStatus
from ppt_jobs.store import JobStore


def run_worker(payload, folder):
    store = JobStore(folder / "jobs")
    request = JobRequest("d" * 64, "fixture-chapter", "deck.zip", payload, [])
    record, _ = store.create_or_get(JobRequest.from_dict(request.to_dict()))
    manager = PptJobManager(store, folder / "downloads", allowed_attachment_roots=[folder], min_free_bytes=0)
    manager._run_job(record.job_id)
    ready = store.load(record.job_id)
    assert ready.status is JobStatus.READY, (ready.error_code, ready.error_message)
    with ZipFile(ready.artifact_path) as archive:
        assert archive.testzip() is None
        prs = Presentation(io.BytesIO(archive.read("main.pptx")))
    links = [rel.target_ref for slide in prs.slides for rel in slide.part.rels.values()
             if rel.is_external and rel.reltype.endswith("/hyperlink")]
    return ready, prs, links


def test_empty_external_page_copies_and_interleaved_cards_survive_actual_worker(tmp_path):
    warnings = [{"code": "ATTACHMENT_MISSING", "slideKey": key, "label": label,
                 "reason": "No presentation uploaded."} for key, label in
                [("linked", "Linked Deck"), ("repeat", "Linked Again"), ("weekly", "Weekly Members (Power Slot)")]]
    payload = {
        "custom_slide_defs": [{"id": "before", "template": "title_only"},
                              {"id": "linked", "template": "external_pptx", "label": "Linked Deck"},
                              {"id": "weekly", "template": "weekly_presentation"},
                              {"id": "after", "template": "title_only"},
                              {"id": "off", "template": "external_pptx"}],
        "slide_copies": [{"id": "repeat", "copy_of": "linked", "label": "Linked Again"}],
        "slides": {"before": {"title": "Before"}, "linked": {"title": "Linked Deck"},
                   "weekly": {"_cards": [{"name": "Member Before"},
                                           {"__unit": "power_slot", "title": "Power Slot", "media_type": "pptx"},
                                           {"name": "Member After"}]},
                   "after": {"title": "After"}, "off": {}},
        "enabled": {"before": True, "linked": True, "repeat": True, "weekly": True, "after": True, "off": False},
        "slide_order": ["before", "linked", "repeat", "weekly", "after", "off"],
        "warnings": warnings,
    }
    assert validate_renderer_asset_paths(payload, [tmp_path]) == payload
    ready, prs, links = run_worker(payload, tmp_path)
    assert ready.slide_keys == ["before", "linked", "repeat", "weekly", "weekly", "weekly", "after"]
    assert [w.to_public_dict() for w in ready.warnings] == warnings
    assert not links
    texts = ["\n".join(s.text for s in slide.shapes if s.has_text_frame) for slide in prs.slides]
    assert "Before" in texts[0] and "After" in texts[-1]
    assert "Member Before" in texts[3] and "Member After" in texts[5]
    for index in (1, 2, 4):
        assert "No presentation uploaded" in texts[index]
        assert "Start Presentation" not in texts[index]


def test_absent_required_path_is_still_rejected_when_not_reconciled(tmp_path):
    with pytest.raises(AssetValidationError):
        validate_renderer_asset_paths({"slides": {"linked": {"pptx_path": str(tmp_path / "missing.pptx")}}}, [tmp_path])


if __name__ == "__main__":
    # Offline bridge: consume the exact route-submitted payload captured by
    # Vitest. No HTTP worker/service, staging, or production is involved.
    import tempfile
    captured = Path(sys.argv[1])
    with tempfile.TemporaryDirectory(prefix="worker-probe-", dir=captured.parent) as folder:
        payload = json.loads(captured.read_text(encoding="utf-8"))
        ready, prs, links = run_worker(payload, Path(folder))
        warnings = [w.to_public_dict() for w in ready.warnings]
        assert warnings == payload["warnings"]
        assert not links
        text = "\n".join(s.text for slide in prs.slides for s in slide.shapes if s.has_text_frame)
        assert "No presentation uploaded" in text and "Start Presentation" not in text
        proof = {"source": captured.name, "status": ready.status.value, "slideKeys": ready.slide_keys,
                 "warnings": warnings, "emptyPresentationPages": text.count("No presentation uploaded"), "hyperlinks": links}
        captured.with_name(captured.stem + "-worker-proof.json").write_text(json.dumps(proof, indent=2), encoding="utf-8")
        print(json.dumps(proof))
