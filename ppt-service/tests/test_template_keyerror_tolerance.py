"""Regression tests for the template-KeyError tolerance fix.

Background: when slide_49b_silver_sponsor_video flipped from DATA_DRIVEN
(template=video) → DESIGNATION (no template; comes from RoleSlideMapping)
in MR !70 / C13, the meeting_config.py entry intentionally omitted the
'template' key. But two readers in app.py — /slide-schemas (line 552) and
/generate-full's slide loop (~line 682) — read slide_def['template'] with
bracket access, raising KeyError: 'template' for any DESIGNATION slide
without a static template.

User-visible symptoms:
  - /slide-manager → "Could not load schema: Failed to load slide schemas"
  - /ppt-builder → click Auto Generate → 500 with body containing 'template'

The fix uses .get('template') in both readers + adds a `continue` guard
in the render loop when neither static nor `_template_key` is available.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def test_meeting_config_includes_at_least_one_designation_with_no_template():
    """Confirms the DESIGNATION-without-template pattern actually exists in
    meeting_config — these are the slides that the fix protects.
    """
    from meeting_config import MEETING_SLIDES
    no_template = [s for s in MEETING_SLIDES if 'template' not in s]
    assert len(no_template) > 0, (
        "Expected at least one MEETING_SLIDES entry with no 'template' key "
        "(DESIGNATION slides supply template via RoleSlideMapping). If this "
        "regresses, the test still passes harmlessly — but if no such slide "
        "exists today, the protection is dormant."
    )


def test_slide_schemas_serializer_uses_get_for_template():
    """/slide-schemas serializer must use s.get('template') so MEETING_SLIDES
    entries without a static template don't blow up the endpoint.

    We grep app.py source for the canonical pattern. The forbidden pattern
    `s['template']` would KeyError on the DESIGNATION-without-template rows.
    """
    here = os.path.dirname(os.path.abspath(__file__))
    app_py = os.path.join(os.path.dirname(here), 'app.py')
    with open(app_py, encoding='utf-8') as f:
        src = f.read()
    # Allowed: 'template': s.get('template'),
    # Forbidden: 'template': s['template'],
    assert "'template': s['template']" not in src, (
        "/slide-schemas must not bracket-access slide_def['template'] — "
        "DESIGNATION slides may omit it. Use s.get('template')."
    )
    assert "'template': s.get('template')" in src, (
        "Expected /slide-schemas to serialize template via s.get('template')."
    )


def test_full_generation_loop_uses_get_for_template():
    """The extracted slide-iteration loop must use .get()
    AND skip slides where neither static nor _template_key is set.
    """
    here = os.path.dirname(os.path.abspath(__file__))
    full_generation_py = os.path.join(os.path.dirname(here), 'full_generation.py')
    with open(full_generation_py, encoding='utf-8') as f:
        src = f.read()
    assert "default_template = slide_def['template']" not in src, (
        "Render loop must not bracket-access slide_def['template'] — "
        "use .get('template')."
    )
    assert "default_template = slide_def.get('template')" in src, (
        "Expected render loop to read default_template via .get('template')."
    )
    # The skip guard ensures we don't crash further down on `template = None`
    assert "if not template:" in src, (
        "Render loop must skip slides where neither static nor "
        "_template_key is set (otherwise downstream renderers KeyError)."
    )


def test_generate_full_renders_designation_slide_without_static_template():
    """End-to-end: generate-full payload with a DESIGNATION slide whose
    config omits 'template' but whose data carries `_template_key` should
    render the slide using the injected template.
    """
    import json
    from app import app as flask_app

    payload = {
        'slides': {
            # Mimic Node's emission for a DESIGNATION slide:
            # `_template_key` is set on the data dict by emitDesignation.
            'slide_49b_silver_sponsor_video': {
                '_template_key': 'multi_person',
                'title': 'Silver Sponsor 3',
                'people': [
                    {'name': 'Test One', 'photo': ''},
                    {'name': 'Test Two', 'photo': ''},
                ],
            },
        },
        'enabled': {},
        'slide_order': ['slide_49b_silver_sponsor_video'],
    }
    client = flask_app.test_client()
    res = client.post('/generate-full', json=payload)
    # The endpoint should NOT 500 with KeyError: 'template'. It should
    # either return 200 with a generated file OR a graceful error — but
    # not the KeyError signature.
    body = res.get_data(as_text=True)
    assert "KeyError" not in body, (
        f"generate-full leaked a KeyError for a DESIGNATION slide without "
        f"static template:\n{body[:500]}"
    )
    assert "'template'" not in body or res.status_code == 200, (
        f"Unexpected response: status={res.status_code} body={body[:500]}"
    )


def test_generate_full_skips_slide_with_no_template_anywhere():
    """If a slide has no static template AND Node sent no `_template_key`,
    skip it silently rather than KeyError'ing further down in the renderer.
    """
    from app import app as flask_app

    payload = {
        'slides': {
            'slide_49b_silver_sponsor_video': {
                # No _template_key, no nothing — should skip cleanly.
                'title': 'Silver Sponsor 3',
            },
        },
        'enabled': {},
        'slide_order': ['slide_49b_silver_sponsor_video'],
    }
    client = flask_app.test_client()
    res = client.post('/generate-full', json=payload)
    body = res.get_data(as_text=True)
    assert "KeyError" not in body, (
        f"Skip path leaked an exception:\n{body[:500]}"
    )
