"""Warning union and durable omitted-slide lifecycle, with a real ZIP download."""
import os
import sys
from zipfile import ZipFile

import pytest
from flask import Flask
from pptx import Presentation

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from full_generation import GenerationResult
from ppt_jobs.manager import PptJobManager
from ppt_jobs.models import JobRecord, JobRequest, JobStatus, JobWarning
from ppt_jobs.routes import create_jobs_blueprint
from ppt_jobs.store import JobStore


CODES = ["SLIDE_OMITTED", "SLIDE_SKIPPED_MISSING_MEDIA", "SLIDE_NOT_IN_DECK_ORDER", "ATTACHMENT_MISSING", "MEMBERSHIP_TENURE_BLOCKED"]


def test_stats_cards_warning_strict_round_trip():
    public = {"code": "STATS_CARDS_PRESENT", "slideCount": 2, "cardCount": 0}
    warning = JobWarning.from_public_dict(public)
    assert warning.to_public_dict() == public
    assert warning.to_dict() == public
    assert JobWarning.from_dict(public) == warning
    for decode in (JobWarning.from_dict, JobWarning.from_public_dict):
        for field in ("slideCount", "cardCount"):
            for invalid in (None, True, False, -1, 1.5, "2", [], {}):
                with pytest.raises(ValueError):
                    decode({**public, field: invalid})
            with pytest.raises(ValueError):
                decode({k: v for k, v in public.items() if k != field})
        for field in ("slideKey", "slide_key", "stats", "label", "member", "privatePath"):
            with pytest.raises(ValueError):
                decode({**public, field: "private content"})


def test_legacy_warning_schemas_remain_unchanged(tmp_path):
    legacy = [{"code": "CHAMPION_PAGE_CAP_EXCEEDED", "slideKey": "champions",
               "configuredCap": 1, "requiredPages": 2}]
    legacy += [{"code": code, "slideKey": "test", "label": "Test", "reason": "Missing",
                **({"cutoffDate": "2026-10-18"} if cutoff else {})}
               for code in CODES for cutoff in (False, True)]
    for public in legacy:
        warning = JobWarning.from_public_dict(public)
        assert warning.to_public_dict() == public
        assert JobWarning.from_dict(warning.to_dict()) == warning
        with pytest.raises(ValueError):
            JobWarning.from_public_dict({**public, "cardCount": 1})
        with pytest.raises(ValueError):
            JobWarning.from_dict({**warning.to_dict(), "slideCount": 1})
        missing = dict(public)
        del missing["slideKey"]
        with pytest.raises(ValueError):
            JobWarning.from_public_dict(missing)
    for invalid in (True, 0, -1, "1", None):
        with pytest.raises(ValueError):
            JobWarning.from_public_dict({**legacy[0], "configuredCap": invalid})
    with pytest.raises(ValueError):
        JobWarning.from_public_dict({**legacy[0], "requiredPages": 1})
    store = JobStore(tmp_path)
    record, _ = store.create_or_get(JobRequest("a" * 64, "chapter", "deck.zip", {}, []))
    old = record.to_dict()
    del old["warnings"]
    assert JobRecord.from_dict(old).warnings == []


@pytest.mark.parametrize("code", CODES)
def test_owned_warning_union_round_trips_strictly(code):
    public = {"code": code, "slideKey": "test_slide", "label": "Test Slide", "reason": "Its layout is missing."}
    warning = JobWarning.from_public_dict(public)
    assert warning.to_public_dict() == public
    assert JobWarning.from_dict(warning.to_dict()) == warning
    with pytest.raises(ValueError, match="schema"):
        JobWarning.from_public_dict({**public, "privatePath": "/private/photo.jpg"})
    with pytest.raises(ValueError):
        JobWarning.from_public_dict({**public, "reason": None})


def test_old_records_and_champion_warning_remain_loadable(tmp_path):
    store = JobStore(tmp_path / "jobs")
    record, _ = store.create_or_get(JobRequest("a" * 64, "chapter", "deck.zip", {}, []))
    legacy = record.to_dict()
    del legacy["warnings"]
    assert JobRecord.from_dict(legacy).warnings == []
    champion = JobWarning("CHAMPION_PAGE_CAP_EXCEEDED", "champions", 1, 2)
    assert JobWarning.from_dict(champion.to_dict()) == champion


@pytest.mark.parametrize("code", [None, [], {}, 42])
def test_non_string_warning_tag_is_rejected_as_invalid_input(code):
    with pytest.raises(ValueError):
        JobWarning.from_public_dict({"code": code, "slideKey": "test", "label": "Test", "reason": "Reason"})


def test_runtime_omissions_append_before_ready_and_survive_reload_status_download(tmp_path):
    champion = {"code": "CHAMPION_PAGE_CAP_EXCEEDED", "slideKey": "champions", "configuredCap": 1, "requiredPages": 2}
    pre = {"code": "ATTACHMENT_MISSING", "slideKey": "attachment", "label": "Test Attachment", "reason": "Its linked PowerPoint file is missing."}
    omitted = {"slide_key": "bad", "label": "Test Broken Slide", "reason": "Its layout is missing.", "diagnostic_id": "abcdef123456"}
    snapshots = []

    class ObservedStore(JobStore):
        def save(self, record):
            super().save(record)
            snapshots.append(JobRecord.from_dict(record.to_dict()))

    def render(payload, output_path):
        prs = Presentation()
        prs.slides.add_slide(prs.slide_layouts[6])
        prs.save(output_path)
        return GenerationResult(1, ["good"], [omitted])

    store = ObservedStore(tmp_path / "jobs")
    request = JobRequest("b" * 64, "chapter", "deck.zip", {"warnings": [champion, pre]}, [])
    record, _ = store.create_or_get(request)
    manager = PptJobManager(store, tmp_path / "downloads", renderer=render,
                            allowed_attachment_roots=[], min_free_bytes=0)
    manager._run_job(record.job_id)
    ready = store.load(record.job_id)
    expected = [champion, pre, {"code": "SLIDE_OMITTED", "slideKey": "bad", "label": "Test Broken Slide", "reason": "Its layout is missing."}]
    assert ready.status is JobStatus.READY
    assert [w.to_public_dict() for w in ready.warnings] == expected
    assert all(len(r.warnings) == 3 for r in snapshots if r.phase in {"packaging", "ready"})

    reloaded = PptJobManager(JobStore(tmp_path / "jobs"), tmp_path / "downloads",
                             allowed_attachment_roots=[], min_free_bytes=0)
    app = Flask(__name__)
    app.register_blueprint(create_jobs_blueprint(reloaded))
    with app.test_client() as client:
        status = client.get(f"/jobs/{record.job_id}")
        assert status.status_code == 200
        assert status.json["warnings"] == expected
        assert "diagnostic_id" not in str(status.json)
        download = client.get(f"/jobs/{record.job_id}/download")
        assert download.status_code == 200
        import io
        with ZipFile(io.BytesIO(download.data)) as archive:
            assert archive.testzip() is None
        download.close()
        assert client.get(f"/jobs/{record.job_id}").json["warnings"] == expected


@pytest.mark.parametrize("fixture_kind", ["malformed_photo", "invalid_title"])
def test_data_only_fixture_reaches_isolation_after_asset_validation(tmp_path, fixture_kind):
    """Actual fixture contract: existing allowed bytes, not a missing path or a hook."""
    image = tmp_path / "test-invalid-image.jpg"
    image.write_bytes(b"fixture bytes that are not an image")
    payload = {
        "custom_slide_defs": [
            {"id": "fixture_before", "template": "title_only", "label": "Before"},
            {"id": "fixture_bad", "template": "single_person" if fixture_kind == "malformed_photo" else "title_only", "label": "Test Broken Slide"},
            {"id": "fixture_after", "template": "title_only", "label": "After"},
        ],
        "slides": {"fixture_before": {"title": "Before"},
                   "fixture_bad": ({"name": "Fixture Person", "photo": str(image)} if fixture_kind == "malformed_photo" else {"title": {"fixture": "N01"}}),
                   "fixture_after": {"title": "After"}},
        "enabled": {"fixture_before": True, "fixture_bad": True, "fixture_after": True},
        "slide_order": ["fixture_before", "fixture_bad", "fixture_after"],
    }
    store = JobStore(tmp_path / "jobs")
    record, _ = store.create_or_get(JobRequest("c" * 64, "chapter", "deck.zip", payload, []))
    manager = PptJobManager(store, tmp_path / "downloads", allowed_attachment_roots=[tmp_path], min_free_bytes=0)
    manager._run_job(record.job_id)
    ready = store.load(record.job_id)
    assert ready.status is JobStatus.READY
    assert ready.slide_keys == ["fixture_before", "fixture_after"]
    assert [warning.to_public_dict() for warning in ready.warnings] == [{
        "code": "SLIDE_OMITTED", "slideKey": "fixture_bad", "label": "Test Broken Slide",
        "reason": "A photo or file could not be read." if fixture_kind == "malformed_photo" else "The slide could not be built.",
    }]
    with ZipFile(ready.artifact_path) as archive:
        import io
        deck = Presentation(io.BytesIO(archive.read("main.pptx")))
        assert len(deck.slides) == 2


@pytest.mark.parametrize('cutoff,expected_cutoff', [
    (None, None), ('', None), ('2026-08-25', None), ('2026-02-30T16:00:00Z', None),
    ('2026-08-25T16:00:00', None), ('Traceback C:\\private\\member.jpg', None),
    ('2026-08-25T16:00:00Z /private/member.jpg', None), (42, None), ({}, None),
    ('2026-08-25T21:30:00+05:30', '2026-08-25T21:30:00+05:30'),
])
def test_runtime_omission_only_persists_valid_explicit_cutoff(tmp_path, cutoff, expected_cutoff):
    """Async enrichment must use the same safe cutoff policy as synchronous rendering."""
    import json
    from pathlib import Path
    fixture = Path(__file__).parent / 'fixtures' / 'renderer_exception_fixture.json'
    payload = json.loads(fixture.read_text(encoding='utf-8'))
    payload.update(report_cutoff=cutoff, meetingDate='2026-12-31')
    store = JobStore(tmp_path / 'jobs')
    record, _ = store.create_or_get(JobRequest('e' * 64, 'chapter', 'deck.zip', payload, []))
    manager = PptJobManager(store, tmp_path / 'downloads', allowed_attachment_roots=[], min_free_bytes=0)
    manager._run_job(record.job_id)
    ready = store.load(record.job_id)
    assert ready.status is JobStatus.READY
    assert ready.slide_keys == ['fixture_before', 'fixture_after']
    assert [warning.to_public_dict() for warning in ready.warnings] == [{
        'code': 'SLIDE_OMITTED', 'slideKey': 'fixture_exception',
        'label': 'Broken Slide With Exception', 'reason': 'The slide could not be built.',
        **({'cutoffDate': expected_cutoff} if expected_cutoff is not None else {}),
    }]


def test_warning_with_report_cutoff_date_round_trips():
    """SC1: A slide warning with report cutoff date round trips and preserves the cutoff date."""
    public = {
        "code": "SLIDE_SKIPPED_MISSING_MEDIA",
        "slideKey": "weekly_video",
        "label": "Weekly Presenter Video",
        "reason": "Its required media is missing.",
        "cutoffDate": "2026-08-26",
    }
    warning = JobWarning.from_public_dict(public)
    assert warning.to_public_dict() == public
    assert warning.cutoff_date == "2026-08-26"
    assert JobWarning.from_dict(warning.to_dict()) == warning


@pytest.mark.parametrize("cutoff", [None, "2026-12-31T16:00:00.000Z", "2026-12-31T16:11:00.000Z"])
def test_renderer_exception_fixture_skips_slide_and_builds_rest_of_deck(tmp_path, cutoff):
    """SC2: A renderer exception on one slide skips that slide and the rest of the deck is built (proved with fixture)."""
    import json
    fixture_path = os.path.join(os.path.dirname(__file__), "fixtures", "renderer_exception_fixture.json")
    assert os.path.isfile(fixture_path), "Fixture must exist on disk"
    with open(fixture_path, "r", encoding="utf-8") as f:
        payload = json.load(f)
    if cutoff is not None:
        payload["report_cutoff"] = cutoff

    store = JobStore(tmp_path / "jobs")
    record, _ = store.create_or_get(JobRequest("d" * 64, "chapter", "deck.zip", payload, []))
    manager = PptJobManager(store, tmp_path / "downloads", allowed_attachment_roots=[tmp_path], min_free_bytes=0)
    manager._run_job(record.job_id)
    ready = store.load(record.job_id)

    assert ready.status is JobStatus.READY
    # Failing slide 'fixture_exception' is safely skipped; 'fixture_before' and 'fixture_after' are preserved
    assert ready.slide_keys == ["fixture_before", "fixture_after"]
    warnings = [w.to_public_dict() for w in ready.warnings]
    expected = {
        "code": "SLIDE_OMITTED", "slideKey": "fixture_exception",
        "label": "Broken Slide With Exception", "reason": "The slide could not be built.",
        **({"cutoffDate": cutoff} if cutoff is not None else {}),
    }
    assert warnings == [expected]
    assert ready.warnings[0].cutoff_date == cutoff

    # Read the actual durable record using a new manager, then the real status
    # route. Runtime omissions must retain the effective cutoff across restart.
    reloaded = PptJobManager(JobStore(tmp_path / "jobs"), tmp_path / "downloads",
                             allowed_attachment_roots=[], min_free_bytes=0)
    app = Flask(__name__)
    app.register_blueprint(create_jobs_blueprint(reloaded))
    with app.test_client() as client:
        status = client.get(f"/jobs/{record.job_id}")
        assert status.status_code == 200
        assert status.json["status"] == "READY"
        assert status.json["slideKeys"] == ["fixture_before", "fixture_after"]
        assert status.json["warnings"] == [expected]

    with ZipFile(ready.artifact_path) as archive:
        import io
        deck = Presentation(io.BytesIO(archive.read("main.pptx")))
        assert len(deck.slides) == 2

