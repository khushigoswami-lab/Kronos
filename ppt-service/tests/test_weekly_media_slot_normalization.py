"""Regression coverage for Weekly layout media metadata defaults."""
import pytest

import templates_weekly


@pytest.mark.parametrize(
    "raw_slot",
    [
        {"mediaFit": None, "mediaType": None},
        {},
        {"mediaFit": "", "mediaType": None},
        {"mediaFit": "stretch", "mediaType": None},
    ],
    ids=["json-null", "missing", "empty", "invalid"],
)
def test_weekly_media_slot_defaults_unusable_fit_to_contain_and_null_type_to_video(raw_slot):
    """Removing the fit/type normalization must reintroduce the LT19 media drop."""
    normalise = getattr(templates_weekly, "_normalise_weekly_media_slot", lambda slot: dict(slot))
    normalised = normalise(raw_slot)

    assert normalised["mediaFit"] == "contain"
    assert normalised["mediaType"] == "video"
    assert raw_slot.get("mediaFit") != "contain" or raw_slot is not normalised
