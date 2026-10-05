"""Regression coverage for measured direct-member text fitting."""

import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from templates_weekly import _fit_member_size


def test_wide_weekly_name_slots_keep_their_authored_44pt_size():
    """Wide 8.3in slots must not inherit the old character-count shrink."""
    assert _fit_member_size("Abhishek Mandhania", 44, 8.3, "name", "weekly_presentation", font_family="Calibri", bold=True) == 44
    assert _fit_member_size("Dr. Nitinkumar Rathod", 44, 8.3, "name", "weekly_presentation", font_family="Calibri", bold=True) == 44


def test_rt_name_keeps_at_least_36pt_when_its_measured_width_fits():
    """Slide 181's name was unnecessarily reduced to 28pt by the ladder."""
    assert _fit_member_size("Dr. Kathan Talsania", 44, 4.0, "name", "referrals_testimonials", font_family="Calibri", bold=True) == 37


def test_rt_categories_choose_a_one_line_size_in_the_four_inch_slot():
    """The six staged categories must not wrap into the next R&T field."""
    categories = (
        "Mobile Phone Dealer",
        "Stock Market Advisor",
        "Lighting Manufacture",
        "Electrical Equipment",
        "Alternative Wellness",
        "Employment Agency",
    )
    sizes = [
        _fit_member_size(category, 40, 4.0, "business_type", "referrals_testimonials", font_family="Calibri", bold=True)
        for category in categories
    ]
    assert sizes == [29, 31, 32, 31, 31, 30]
