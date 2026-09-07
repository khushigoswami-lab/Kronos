from pathlib import Path

import pytest

from ppt_jobs.assets import AssetValidationError, validate_renderer_asset_paths


def test_missing_optional_assets_inside_allowed_root_fall_back_to_empty(tmp_path):
    """Deleted optional media must not prevent the remaining deck from rendering."""
    uploads = tmp_path / "uploads"
    member_dir = uploads / "chapter-1" / "member-1"
    member_dir.mkdir(parents=True)
    missing = str(member_dir / "logo-v1.png")
    optional_scalar_fields = (
        "photo",
        "image",
        "company_logo",
        "logo",
        "icon_path",
        "video_path",
        "media_path",
        "audio_file",
        "productServiceVideo",
    )
    payload = {
        "slides": {
            "member": {
                **{field: missing for field in optional_scalar_fields},
                "productPhotos": [missing],
                "sponsor_videos": {"member-1": missing},
            }
        }
    }

    validated = validate_renderer_asset_paths(payload, [uploads])

    values = validated["slides"]["member"]
    for field in optional_scalar_fields:
        assert values[field] == ""
    assert values["productPhotos"] == []
    assert values["sponsor_videos"] == {}


def test_missing_external_pptx_inside_allowed_root_remains_a_hard_failure(tmp_path):
    """An absent attached deck cannot be silently omitted from the ZIP contract."""
    uploads = tmp_path / "uploads"
    uploads.mkdir()
    payload = {"slides": {"external": {"pptx_path": str(uploads / "removed.pptx")}}}

    with pytest.raises(AssetValidationError):
        validate_renderer_asset_paths(payload, [uploads])


def test_missing_optional_asset_outside_allowed_root_is_blanked(tmp_path):
    """Missing optional media outside owned roots blanks instead of failing the deck."""
    uploads = tmp_path / "uploads"
    uploads.mkdir()
    payload = {"slides": {"member": {"company_logo": str(tmp_path / "private.png")}}}

    validated = validate_renderer_asset_paths(payload, [uploads])

    assert validated["slides"]["member"]["company_logo"] == ""
