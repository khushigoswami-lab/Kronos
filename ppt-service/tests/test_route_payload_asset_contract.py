"""Real Node POST captures consumed by the real renderer validator, without Node."""

from copy import deepcopy
import json
from pathlib import Path
import subprocess

import pytest

from ppt_jobs.assets import AssetValidationError, validate_renderer_asset_paths


_FIXTURE = (
    Path(__file__).resolve().parents[2]
    / "tests/fixtures/ppt-unused-assets-route-payloads.json"
)
_CASES = json.loads(_FIXTURE.read_text(encoding="utf-8"))["cases"]


@pytest.fixture(autouse=True)
def forbid_subprocesses(monkeypatch):
    """The Python CI job has no Node; this contract must need no subprocess."""
    def forbidden(*_args, **_kwargs):
        raise AssertionError("Python payload contract tests must not invoke subprocesses")

    for name in ("Popen", "run", "call", "check_call", "check_output"):
        monkeypatch.setattr(subprocess, name, forbidden)


@pytest.mark.parametrize("case", _CASES, ids=lambda case: case["id"])
def test_actual_route_payload_validates_without_unused_assets(case, tmp_path):
    payload = deepcopy(case["payload"])

    validated = validate_renderer_asset_paths(payload, [tmp_path])

    assert validated == case["payload"]
    assert "unused_root" not in validated["slides"]
    assert "unused_copy" not in validated["slides"]
    assert validated["enabled"]["unused_root"] is False
    assert validated["enabled"]["unused_copy"] is False
    assert validated["warnings"] == ([] if case["selected"] else [{
        "code": "SLIDE_NOT_IN_DECK_ORDER",
        "slideKey": "unused_copy",
        "label": "unused_copy",
        "reason": "It is not in the selected deck order.",
    }])


@pytest.mark.parametrize("case", _CASES, ids=lambda case: case["id"])
def test_validator_rejects_reintroduced_unused_original_asset(case, tmp_path):
    """A leaked disabled/unselected root would still reject the entire payload."""
    uploads = tmp_path / "uploads"
    uploads.mkdir()
    # Materialize only this explicit synthetic input path. The malformed case
    # points to an existing file outside the owned root; the others stay absent.
    asset = tmp_path / case["asset"].removeprefix("/")
    if ".." in asset.parts:
        (tmp_path / "foreign.pptx").write_bytes(b"synthetic outside-root asset")
        assert asset.is_file()
    else:
        assert not asset.exists()
    payload = deepcopy(case["payload"])
    payload["slides"]["unused_root"] = {"pptx_path": str(asset)}

    with pytest.raises(AssetValidationError):
        validate_renderer_asset_paths(payload, [uploads])
