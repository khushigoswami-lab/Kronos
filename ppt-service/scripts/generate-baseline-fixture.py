"""Generate the chapter-branding regression baseline fixture.

Builds a fixed, representative `slides_config` covering the template
families flagged in docs/plans/2026-07-10-chapter-branding-layouts.md's
Regression Protection Protocol (welcome, single_person, multi_person,
stats, title_only — plus a couple of extra templates for broader
coverage) and renders it with `build_full_presentation`.

Usage (from ppt-service/):
    python scripts/generate-baseline-fixture.py <output-path> [--chapter-id ID --kronos-chapter-id ID]

Before MR-E's Python pipeline changes land, `build_full_presentation` only
accepts `(slides_config, output_path=None)` — the extra chapter-identity
kwargs are accepted here but simply ignored by `build_full_presentation`
until that signature changes. After the changes land, passing the same
--chapter-id/--kronos-chapter-id (equal to each other) exercises the
Kronos code path exactly as today.

Re-run this script, unzip both `.pptx` outputs, and diff `ppt/slides/slide*.xml`
to verify the Kronos regression bar (Hard Rule #3) — see
ppt-service/tests/fixtures/baseline/chapter-branding-pre.pptx for the
locked pre-change baseline.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from slide_templates import build_full_presentation  # noqa: E402


def _slides_config():
    return [
        {
            'template': 'welcome',
            'data': {'date': '10 - July - 2026'},
            '_origin_id': 'slide_welcome',
        },
        {
            'template': 'title_only',
            'data': {'title': 'Weekly Meeting', 'subtitle': 'Kronos Chapter'},
            '_origin_id': 'slide_title_only',
        },
        {
            'template': 'single_person',
            'data': {
                'title': "President's Address",
                'name': 'Sasha Mehta',
                'role': 'President',
                'company': 'TechnoDoc Solutions',
                'category': 'Documentation Services',
                'photo': '',
            },
            '_origin_id': 'slide_single_person',
        },
        {
            'template': 'multi_person',
            'data': {
                'title': 'Leadership Team',
                'people': [
                    {'name': 'Asha Patel', 'role': 'VP'},
                    {'name': 'Rahul Shah', 'role': 'Secretary'},
                    {'name': 'Meera Joshi', 'role': 'Treasurer'},
                    {'name': 'Kiran Desai', 'role': 'Membership Chair'},
                ],
            },
            '_origin_id': 'slide_multi_person',
        },
        {
            'template': 'stats',
            'data': {
                'title': 'Global Stats - Last 12 Months',
                'stats': [
                    {'value': '11,707', 'label': 'Chapters'},
                    {'value': '340,000+', 'label': 'Members'},
                    {'value': '$18.4B', 'label': 'Referrals'},
                ],
            },
            '_origin_id': 'slide_stats',
        },
        {
            'template': 'blank',
            'data': {},
            '_origin_id': 'slide_blank',
        },
    ]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('output_path')
    parser.add_argument('--chapter-id', default=None)
    parser.add_argument('--kronos-chapter-id', default=None)
    args = parser.parse_args()

    kwargs = {}
    if args.chapter_id is not None or args.kronos_chapter_id is not None:
        kwargs['chapter_id'] = args.chapter_id
        kwargs['kronos_chapter_id'] = args.kronos_chapter_id

    build_full_presentation(_slides_config(), args.output_path, **kwargs)
    print(f'Wrote {args.output_path}')


if __name__ == '__main__':
    main()
